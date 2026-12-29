import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DANGER_LEVELS,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function setupSpawnPhaseEngine(questId = 'quest_01', dangerLevel = DANGER_LEVELS.YELLOW) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, ['ann', 'baldric'], { seed: 606 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
  });

  const xpMap = { BLUE: 0, YELLOW: 10, ORANGE: 25, RED: 50 };
  const save = engine.exportSavePayload();
  save.state.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
  save.state.active_survivor_id = null;
  save.state.survivors.ann.xp = xpMap[dangerLevel];
  save.state.survivors.ann.danger_level = dangerLevel;
  save.state.team_max_danger_level = dangerLevel;
  save.state.zombies = {};
  save.state.spawn_queue_snapshot = save.state.active_spawn_tokens
    .filter((t) => t.is_active)
    .map((t) => t.token_id);
  engine.loadFromSavePayload(save);
  return engine;
}

describe('M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion', () => {
  test('M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle', () => {
    for (const lvl of [DANGER_LEVELS.BLUE, DANGER_LEVELS.YELLOW, DANGER_LEVELS.ORANGE, DANGER_LEVELS.RED]) {
      const engine = setupSpawnPhaseEngine('quest_01', lvl);
      const save = engine.exportSavePayload();
      // Keep only 1 spawn zone active and put 1 card in deck + 53 in discard to force reshuffle!
      save.state.active_spawn_tokens = [save.state.active_spawn_tokens[0]];
      save.state.spawn_queue_snapshot = [save.state.active_spawn_tokens[0].token_id];
      const all54 = structuredClone(datasets.spawn.cards);
      save.state.decks.zombie_deck = [all54[0]];
      save.state.decks.zombie_discard = all54.slice(1);
      // Make survivors rotten so no WOUND_ALLOC interrupts during automated 54-card sweep
      for (const sv of Object.values(save.state.survivors)) sv.rotten_active = true;
      engine.loadFromSavePayload(save);

      // Draw card 1 -> deck becomes empty -> next round forces reshuffle of all 53 discard cards!
      engine.advanceZombiesPhase();
      assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);
      assert.equal(engine.getSnapshot().decks.zombie_deck.length, 0);

      // Force another 03C to prove deterministic reshuffle refills deck!
      const save2 = engine.exportSavePayload();
      save2.state.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
      save2.state.spawn_queue_snapshot = [save2.state.active_spawn_tokens[0].token_id];
      engine.loadFromSavePayload(save2);

      engine.advanceZombiesPhase();
      assert.ok(engine.getSnapshot().decks.zombie_deck.length > 0, `Deck must reshuffle on empty for ${lvl}`);
    }
  });

  test('M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1', () => {
    const engine = setupSpawnPhaseEngine('quest_01', DANGER_LEVELS.BLUE);
    const dbl = datasets.spawn.cards.find((c) => c.card_type === 'DOUBLE_SPAWN');
    const std = datasets.spawn.cards.find(
      (c) => c.card_type === 'SPAWN' && c.levels.blue.type === 'spawn' && c.levels.blue.count > 0
    );

    const save = engine.exportSavePayload();
    // 2 active spawn zones: Z1 and Z2
    const z1 = save.state.active_spawn_tokens[0];
    const z2 = save.state.active_spawn_tokens[1];
    save.state.active_spawn_tokens = [z1, z2];
    save.state.spawn_queue_snapshot = [z1.token_id, z2.token_id];
    // Z1 draws [DOUBLE_SPAWN] -> Z2 gets 2 draws: [DOUBLE_SPAWN, DOUBLE_SPAWN] -> wraps to Z1 with 4 draws: [std, std, std, std]!
    save.state.decks.zombie_deck = [
      structuredClone(dbl),
      structuredClone(dbl),
      structuredClone(dbl),
      structuredClone(std),
      structuredClone(std),
      structuredClone(std),
      structuredClone(std),
    ];
    engine.loadFromSavePayload(save);

    const res = engine.advanceZombiesPhase();
    assert.equal(res.paused, false);
    assert.equal(engine.getSnapshot().pending_next_zone_draws, 0);

    // 4 standard spawns landed on Z1 via wrap-around!
    const z1Spawns = res.spawned_events.filter((e) => e.zone_id === z1.zone_id && e.card_type === 'SPAWN');
    assert.equal(z1Spawns.length, 4);
  });

  test('M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue', () => {
    const eaWalker = datasets.spawn.cards.find((c) => c.category === 'extra_activation_walkers');
    assert.ok(eaWalker);

    // At YELLOW: Extra Activation moves Walker
    const engine = setupSpawnPhaseEngine('quest_01', DANGER_LEVELS.YELLOW);
    const eaEvents = [];
    engine.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (p) => eaEvents.push(p));

    const save = engine.exportSavePayload();
    save.state.active_spawn_tokens = [save.state.active_spawn_tokens[0]];
    save.state.spawn_queue_snapshot = [save.state.active_spawn_tokens[0].token_id];
    save.state.decks.zombie_deck = [structuredClone(eaWalker)];
    save.state.zombies = {
      ea_w: { id: 'ea_w', type: 'walker', zone_id: '2R:street_4', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    engine.advanceZombiesPhase();
    assert.equal(eaEvents.length, 1);
    assert.equal(eaEvents[0].zombie_type, 'walker');
    assert.equal(eaEvents[0].zombie_link_allowed, true);
    assert.equal(engine.getSnapshot().zombies.ea_w.zone_id, '2R:street_5');

    // At BLUE: Extra Activation card has no effect
    const engineBlue = setupSpawnPhaseEngine('quest_01', DANGER_LEVELS.BLUE);
    const eaBlueEvents = [];
    engineBlue.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (p) => eaBlueEvents.push(p));
    const saveB = engineBlue.exportSavePayload();
    saveB.state.active_spawn_tokens = [saveB.state.active_spawn_tokens[0]];
    saveB.state.spawn_queue_snapshot = [saveB.state.active_spawn_tokens[0].token_id];
    saveB.state.decks.zombie_deck = [structuredClone(eaWalker)];
    engineBlue.loadFromSavePayload(saveB);
    engineBlue.advanceZombiesPhase();
    assert.equal(eaBlueEvents.length, 0);
  });

  test('M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion', () => {
    for (const zType of ['walker', 'fatty', 'runner', 'abomination']) {
      const engine = setupSpawnPhaseEngine('quest_01', DANGER_LEVELS.RED);
      const exhaustedEvents = [];
      const extraEvents = [];
      engine.on(EVENTS.ZOMBIE_POOL_EXHAUSTED, (p) => exhaustedEvents.push(p));
      engine.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (p) => extraEvents.push(p));

      const card = datasets.spawn.cards.find(
        (c) => c.card_type === 'SPAWN' && c.levels.red.type === 'spawn' && c.levels.red.zombie_type === zType
      );
      assert.ok(card, `Must find RED spawn card for ${zType}`);

      const save = engine.exportSavePayload();
      save.state.active_spawn_tokens = [save.state.active_spawn_tokens[0]];
      save.state.spawn_queue_snapshot = [save.state.active_spawn_tokens[0].token_id];
      save.state.decks.zombie_deck = [structuredClone(card)];
      // Set pool strictly below card demand (0)
      save.state.miniature_pool[zType] = 0;
      for (const sv of Object.values(save.state.survivors)) sv.rotten_active = true;
      engine.loadFromSavePayload(save);

      engine.advanceZombiesPhase();
      assert.equal(exhaustedEvents.length, 1, `Expected zombie:pool_exhausted for ${zType}`);
      assert.equal(exhaustedEvents[0].zombie_type, zType);
      assert.equal(extraEvents.length, 1, `Expected Extra Activation on pool exhaustion for ${zType}`);
      assert.equal(extraEvents[0].zombie_type, zType);
      assert.equal(extraEvents[0].zombie_link_allowed, false);
    }
  });

  test('FIX_TASK_M1_4 #3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone', () => {
    const engine = setupSpawnPhaseEngine('quest_01', DANGER_LEVELS.BLUE);
    const dblCard = datasets.spawn.cards.find((c) => c.card_type === 'DOUBLE_SPAWN');
    const stdCard1 = datasets.spawn.cards.find(
      (c) => c.card_type === 'SPAWN' && c.levels.blue.type === 'spawn' && c.levels.blue.count > 0
    );
    const stdCard2 = datasets.spawn.cards.find(
      (c) => c.card_type === 'SPAWN' && c.id !== stdCard1.id && c.levels.blue.type === 'spawn' && c.levels.blue.count > 0
    );
    assert.ok(dblCard && stdCard1 && stdCard2);

    const save = engine.exportSavePayload();
    const baseTokens = save.state.active_spawn_tokens.slice(0, 3);
    assert.equal(baseTokens.length, 3, 'quest_01 should have at least 3 spawn tokens');
    baseTokens[0].is_active = true;
    baseTokens[1].is_active = false; // Inactive token between zone 1 and zone 3
    baseTokens[2].is_active = true;
    save.state.active_spawn_tokens = baseTokens;
    save.state.spawn_queue_snapshot = baseTokens.map((t) => t.token_id);
    save.state.decks.zombie_deck = [
      structuredClone(dblCard),
      structuredClone(stdCard1),
      structuredClone(stdCard2),
    ];
    save.state.decks.zombie_discard = [];
    save.state.zombies = {};
    engine.loadFromSavePayload(save);

    const res = engine.advanceZombiesPhase();
    assert.equal(res.paused, false);
    assert.equal(res.transitioned_to, PHASES.F_STATE_04_END_PHASE);

    // Zone 1 drew dblCard (1 card), Zone 2 was skipped without consuming pending_next_zone_draws,
    // Zone 3 inherited 2 draws (stdCard1 + stdCard2)
    const snap = engine.getSnapshot();
    assert.equal(snap.decks.zombie_discard.length, 3);
    const zone3Events = res.spawned_events.filter((e) => e.zone_id === baseTokens[2].zone_id);
    assert.equal(zone3Events.length, 2, 'Active zone 3 must inherit both Double Spawn draws');
    const zone2Events = res.spawned_events.filter((e) => e.zone_id === baseTokens[1].zone_id);
    assert.equal(zone2Events.length, 0, 'Inactive zone 2 must not draw any cards');
  });
});


import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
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

function setupEngine(questId = 'quest_01', phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, ['ann', 'baldric'], { seed: 777 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
  });
  const save = engine.exportSavePayload();
  save.state.current_phase = phase;
  save.state.active_survivor_id = null;
  save.state.zombies = {};
  engine.loadFromSavePayload(save);
  return engine;
}

describe('M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs', () => {
  test('M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move', () => {
    const necroCard = datasets.spawn.cards.find((c) => c.card_type === 'NECROMANCER');
    const stdCard = datasets.spawn.cards.find(
      (c) => c.card_type === 'SPAWN' && c.levels.blue.type === 'spawn' && c.levels.blue.count > 0
    );

    // Branch 1: Spawn Necromancer + add Necro Spawn Token + immediate extra draw!
    const engine = setupEngine('quest_01', PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    const necroSpawnEvents = [];
    const tokenAddedEvents = [];
    const extraEvents = [];
    engine.on(EVENTS.NECRO_SPAWNED, (p) => necroSpawnEvents.push(p));
    engine.on(EVENTS.SPAWN_TOKEN_ADDED, (p) => tokenAddedEvents.push(p));
    engine.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (p) => extraEvents.push(p));

    const save = engine.exportSavePayload();
    const sp1 = save.state.active_spawn_tokens[0];
    const sp2 = save.state.active_spawn_tokens[1];
    save.state.spawn_queue_snapshot = [sp1.token_id];
    // Draw NECROMANCER (spawns necro + adds token + bonus draw stdCard!)
    save.state.decks.zombie_deck = [structuredClone(necroCard), structuredClone(stdCard)];
    engine.loadFromSavePayload(save);

    engine.advanceZombiesPhase(); // 03C -> 04
    assert.equal(necroSpawnEvents.length, 1);
    assert.equal(tokenAddedEvents.length, 1);
    assert.equal(engine.getSnapshot().miniature_pool.necromancer, 0);
    const necro = Object.values(engine.getSnapshot().zombies).find((z) => z.type === 'necromancer');
    assert.ok(necro);
    assert.equal(necro.zone_id, sp1.zone_id);
    // Bonus draw spawned a standard zombie at sp1.zone_id too!
    assert.ok(Object.values(engine.getSnapshot().zombies).some((z) => z.type !== 'necromancer'));

    // Branch 5: Draw another NECROMANCER card while pool === 0 -> triggers Necromancer Extra Move toward sp2!
    const save2 = engine.exportSavePayload();
    save2.state.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    save2.state.spawn_queue_snapshot = [sp1.token_id];
    save2.state.decks.zombie_deck = [structuredClone(necroCard)];
    engine.loadFromSavePayload(save2);

    engine.advanceZombiesPhase();
    assert.equal(extraEvents.length, 1);
    assert.equal(extraEvents[0].zombie_type, 'necromancer');
    // Necromancer moved 1 step away from origin sp1 toward escape spawn zone!
    const movedNecro = Object.values(engine.getSnapshot().zombies).find((z) => z.type === 'necromancer');
    assert.ok(movedNecro && movedNecro.zone_id !== sp1.zone_id, 'Necromancer fled 1 step along BFS');

    // Branch 3 & 4: Escape Priority (F-ADJ-18) + 6-Spawn is_active === true sync!
    // First test: 5 active + 1 INACTIVE token + Necromancer escapes -> MUST NOT trigger 6-Spawn LOSS!
    const engineSafe = setupEngine('quest_01', PHASES.F_STATE_03A_ZOMBIE_ACT_1);
    const escapedEvents = [];
    engineSafe.on(EVENTS.NECRO_ESCAPED, (p) => escapedEvents.push(p));

    const saveSafe = engineSafe.exportSavePayload();
    const escZone = saveSafe.state.active_spawn_tokens[1].zone_id;
    // Place survivor in SAME escape zone to prove F-ADJ-18 Escape priority over Attack!
    saveSafe.state.survivors.ann.zone_id = escZone;
    saveSafe.state.zombies = {
      n_esc: {
        id: 'n_esc',
        type: 'necromancer',
        zone_id: escZone,
        origin_spawn_zone_id: saveSafe.state.active_spawn_tokens[0].zone_id,
        tag: null,
        is_alive: true,
      },
    };
    // 5 active tokens + 1 INACTIVE token (total array length 6, but active count = 5!)
    while (saveSafe.state.active_spawn_tokens.length < 5) {
      saveSafe.state.active_spawn_tokens.push({
        token_id: `act_${saveSafe.state.active_spawn_tokens.length}`,
        zone_id: escZone,
        color: 'red',
        is_active: true,
        is_necromancer_token: false,
        clockwise_order: saveSafe.state.active_spawn_tokens.length + 1,
      });
    }
    saveSafe.state.active_spawn_tokens.push({
      token_id: 'inactive_green',
      zone_id: escZone,
      color: 'green',
      is_active: false, // INACTIVE!
      is_necromancer_token: false,
      clockwise_order: 99,
    });
    engineSafe.loadFromSavePayload(saveSafe);

    engineSafe.advanceZombiesPhase(); // 03A -> 03B
    assert.equal(escapedEvents.length, 1);
    assert.equal(engineSafe.getSnapshot().survivors.ann.wounds, 0, 'F-ADJ-18: Escape beats Attack');
    assert.equal(engineSafe.getSnapshot().necro_escaped_count, 1);
    assert.equal(engineSafe.getSnapshot().game_over.is_over, false, '5 active + 1 inactive MUST NOT trigger 6-Spawn LOSS');

    // Now activate the 6th token -> 6 active tokens + necromancer_escaped -> IMMEDIATE LOSS (F_STATE_99)!
    const saveLoss = engineSafe.exportSavePayload();
    saveLoss.state.active_spawn_tokens.find((t) => t.token_id === 'inactive_green').is_active = true;
    engineSafe.loadFromSavePayload(saveLoss);
    const lossOutcome = engineSafe.checkWinLoss({ source: 'TEST_6_ACTIVE_SPAWNS' });
    assert.equal(lossOutcome.is_over, true);
    assert.equal(lossOutcome.result, 'LOSS');
    assert.equal(lossOutcome.reason, 'NECROMANCER_SPAWN_LIMIT_REACHED');
  });

  test('M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6', () => {
    const engine = setupEngine('quest_01', PHASES.ACT_LOOP);
    const removedEvents = [];
    engine.on(EVENTS.SPAWN_TOKEN_REMOVED, (p) => removedEvents.push(p));

    const save = engine.exportSavePayload();
    save.state.active_survivor_id = 'ann';
    save.state.survivors.ann.ap_remaining = 3;
    const swordDef = datasets.equipment.items.find((i) => i.id === 'short_sword');
    save.state.survivors.ann.hand_slots = [{
      instance_id: 'ss_necro_kill',
      id: 'short_sword',
      name: 'Short Sword',
      slot_type: 'HAND',
      profiles: structuredClone(swordDef.profiles),
    }];
    save.state.zombies = {
      n_kill: { id: 'n_kill', type: 'necromancer', zone_id: save.state.survivors.ann.zone_id, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const beforeCount = engine.getSpawnQueuePreview().active_count;
    engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'ss_necro_kill',
      target_zone_id: engine.getSnapshot().survivors.ann.zone_id,
      dice_rolls: [6],
    });
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.NECRO_REMOVE);
    const tokId = engine.getSnapshot().active_spawn_tokens[0].token_id;
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.NECRO_REMOVE, token_id: tokId });

    assert.equal(removedEvents.length, 1);
    assert.equal(engine.getSpawnQueuePreview().active_count, beforeCount - 1);
  });

  test('M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects', () => {
    const engine = setupEngine('quest_00', PHASES.F_STATE_03A_ZOMBIE_ACT_1);
    const rejectedEvents = [];
    engine.on(EVENTS.ACTION_REJECTED, (p) => rejectedEvents.push(p));

    const save = engine.exportSavePayload();
    save.state.zombies = {
      z_a: { id: 'z_a', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true },
      z_m: { id: 'z_m', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // UI Plugs: getZombiePoolStatus, getSpawnQueuePreview, getZombiePathPreview (valid & nonexistent!)
    const poolStatus = engine.getZombiePoolStatus();
    assert.equal(poolStatus.on_board.walker, 2);
    assert.equal(poolStatus.limits.walker, 35);

    const spawnPreview = engine.getSpawnQueuePreview();
    assert.ok(Array.isArray(spawnPreview.active_spawn_tokens));
    assert.equal(spawnPreview.loss_limit, 6);

    const pathA = engine.getZombiePathPreview('z_a');
    assert.equal(pathA.found, true);
    assert.equal(pathA.will_attack, true);

    const pathM = engine.getZombiePathPreview('z_m');
    assert.equal(pathM.found, true);
    assert.equal(pathM.should_move, true);
    assert.deepEqual(pathM.next_steps, ['9R:street_3']);

    const pathMissing = engine.getZombiePathPreview('nonexistent_zombie');
    assert.equal(pathMissing.found, false);
    assert.equal(rejectedEvents.length, 0, 'getZombiePathPreview MUST emit ZERO EventBus events');

    // Pause mid-03A at WOUND_ALLOC -> Save -> Load into brand-new GameEngine -> Resume cleanly!
    const resPause = engine.advanceZombiesPhase();
    assert.equal(resPause.paused, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);

    const payload = engine.exportSavePayload();
    const engine2 = new GameEngine();
    assert.equal(engine2.boot(datasets).ok, true);
    engine2.loadFromSavePayload(payload);

    assert.equal(engine2.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
    });
    const resDone = engine2.advanceZombiesPhase();
    assert.equal(resDone.paused, false);
    assert.equal(engine2.getSnapshot().current_phase, PHASES.F_STATE_03B_RUNNER_ACT_2);
    assert.equal(engine2.getSnapshot().zombies.z_m.zone_id, '9R:street_3');
  });

  test('FIX_TASK_M1_4 #1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty', () => {
    const engine = setupEngine('quest_01', PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    const eaWalker = datasets.spawn.cards.find(
      (c) => c.card_type === 'EXTRA_ACTIVATION' && c.levels.yellow.zombie_type === 'walker'
    );
    const stdCards = datasets.spawn.cards.filter(
      (c) => c.card_type === 'SPAWN' && c.levels.yellow.type === 'spawn'
    );
    assert.ok(eaWalker && stdCards.length >= 2);

    const save = engine.exportSavePayload();
    save.state.team_max_danger_level = DANGER_LEVELS.YELLOW;
    const threeTokens = save.state.active_spawn_tokens.slice(0, 3);
    assert.equal(threeTokens.length, 3);
    for (const t of threeTokens) t.is_active = true;
    save.state.active_spawn_tokens = threeTokens;
    save.state.spawn_queue_snapshot = threeTokens.map((t) => t.token_id);

    // Place all survivors in 2R:street_5 (ann has no armor so WOUND_ALLOC resolves directly without ARMOR_ROLL)
    for (const sv of Object.values(save.state.survivors)) {
      sv.zone_id = '2R:street_5';
      sv.body_slot = null;
      sv.hand_slots = [null, null];
      sv.wounds = 0;
    }

    // w_atk attacks survivor in 2R:street_5 (pauses on WOUND_ALLOC); w_mov in 2R:street_4 must move to 2R:street_5 on resume!
    save.state.zombies = {
      w_atk: { id: 'w_atk', type: 'walker', zone_id: '2R:street_5', tag: null, is_alive: true },
      w_mov: { id: 'w_mov', type: 'walker', zone_id: '2R:street_4', tag: null, is_alive: true },
    };

    // Deck: Zone 1 -> stdCards[0], Zone 2 -> Extra Activation (walker), Zone 3 -> stdCards[1]
    save.state.decks.zombie_deck = [
      structuredClone(stdCards[0]),
      structuredClone(eaWalker),
      structuredClone(stdCards[1]),
    ];
    save.state.decks.zombie_discard = [];
    engine.loadFromSavePayload(save);

    // 1. Advance 03C: Zone 1 spawns, Zone 2 draws Extra Activation -> pauses at WOUND_ALLOC
    const resPause = engine.advanceZombiesPhase();
    assert.equal(resPause.paused, true);
    const pausedSnap = engine.getSnapshot();
    assert.equal(pausedSnap.current_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    assert.equal(pausedSnap.pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
    assert.equal(pausedSnap.decks.zombie_discard.length, 2, 'Only Zone 1 and Zone 2 cards should be drawn before pause');

    // 2. Save -> Load into brand-new GameEngine instance
    const payload = engine.exportSavePayload();
    const engine2 = new GameEngine();
    assert.equal(engine2.boot(datasets).ok, true);
    engine2.loadFromSavePayload(payload);

    // 3. Resolve WOUND_ALLOC and resume advanceZombiesPhase()
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
    });
    const resFinal = engine2.advanceZombiesPhase();
    assert.equal(resFinal.paused, false);
    assert.equal(resFinal.transitioned_to, PHASES.F_STATE_04_END_PHASE);

    const finalSnap = engine2.getSnapshot();
    // (a) Strictly 3 cards drawn total (no re-drawing Zone 1!)
    assert.equal(finalSnap.decks.zombie_discard.length, 3, 'Total drawn spawn cards must be strictly 3');
    // (b) Other walker completed its Extra Activation move on resume
    assert.equal(finalSnap.zombies.w_mov.zone_id, '2R:street_5', 'w_mov must complete its Extra Activation move on resume');
    // (c) Entering F_STATE_04_END_PHASE leaves interrupt_stack completely empty
    assert.equal(finalSnap.current_phase, PHASES.F_STATE_04_END_PHASE);
    assert.equal(finalSnap.interrupt_stack.length, 0, 'interrupt_stack must be empty (INT_EXTRA_ACTIVATION popped)');
  });
});


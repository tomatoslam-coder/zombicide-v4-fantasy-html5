/**
 * tests/m1_6_saveload_full_roundtrip.test.js
 * M1-6 Part C2: Full JSON Save/Load Round-Trip Verification across 4 high-difficulty breakpoints:
 *   1. ACT_LOOP mid-turn (AP, 71-card uniqueness, skill_usage_this_turn, noise, XP)
 *   2. INT_PENDING mid-interrupt (BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE, DESTINY_AAAHH_CHOICE)
 *   3. ZOMBIE_ACT / SPAWN_PHASE mid-phase (Necromancer Spawn, Double Spawn, quest_09 dual red tokens)
 *   4. Quest progress mid-quest (unlocked doors/vaults, Boss kill records, quest_10_boss_abomination tag, ordered Step 1)
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const REAL_DATASETS = loadDatasetsFromDir(DATA_DIR);

function roundTripToFreshEngine(sourceEngine) {
  const rawJson = JSON.stringify(sourceEngine.exportSavePayload());
  const parsed = JSON.parse(rawJson);
  const fresh = new GameEngine();
  fresh.boot(REAL_DATASETS);
  fresh.loadFromSavePayload(parsed);
  return fresh;
}

function bootQuest(questId, survivors = ['ann', 'clovis'], seed = 700) {
  const engine = new GameEngine();
  engine.boot(REAL_DATASETS);
  engine.startQuest(questId, survivors, { seed });
  const grey = engine.getSnapshot().decks.starting_grey_pool;
  const allocations = {};
  survivors.forEach((id, idx) => {
    allocations[id] = [grey[idx].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  engine.activateSurvivor(survivors[0]);
  return engine;
}

describe('M1-6 Part C2: Full Save/Load Round-Trip (4 High-Difficulty Breakpoints)', () => {
  test('Breakpoint 1 (ACT_LOOP mid-turn): preserves AP, 71-card conservation, skill_usage_this_turn, noise & XP across fresh engine', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 701);
    const p = engine.exportSavePayload();
    const ann = p.state.survivors.ann;
    ann.unlocked_skills.push('loud');
    ann.ap_remaining = 3;
    ann.xp = 5;
    engine.loadFromSavePayload(p);

    // Spend 1 AP on MAKE_NOISE + trigger once-per-turn LOUD (free)
    engine.performAction({ type: ACTION_TYPES.MAKE_NOISE });
    engine.performAction({ type: ACTION_TYPES.LOUD, target_zone_id: '9R:street_2' });

    const beforeSnap = engine.getSnapshot();
    assert.equal(beforeSnap.survivors.ann.ap_remaining, 2);
    assert.equal(beforeSnap.survivors.ann.skill_usage_this_turn.loud, 1);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(beforeSnap), 71);

    // Full JSON round-trip into brand new GameEngine
    const fresh = roundTripToFreshEngine(engine);
    const afterSnap = fresh.getSnapshot();
    assert.equal(afterSnap.current_phase, PHASES.ACT_LOOP);
    assert.equal(afterSnap.active_survivor_id, 'ann');
    assert.equal(afterSnap.survivors.ann.ap_remaining, 2);
    assert.equal(afterSnap.survivors.ann.xp, 5);
    assert.equal(afterSnap.survivors.ann.skill_usage_this_turn.loud, 1);
    assert.equal(afterSnap.loud_zone_id, '9R:street_2');
    assert.equal(afterSnap.zones[afterSnap.survivors.ann.zone_id].noise_tokens, 1);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(afterSnap), 71);

    // Once-per-turn LOUD must remain blocked after load!
    assert.throws(
      () => fresh.performAction({ type: ACTION_TYPES.LOUD, target_zone_id: '9R:street_1' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('Breakpoint 2 (INT_PENDING mid-interrupt): BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE & DESTINY_AAAHH_CHOICE all resume cleanly after load', () => {
    // 2A. LEVEL_UP_CHOICE mid-interrupt (crossing 19 XP Orange)
    const engLvl = bootQuest('quest_00', ['ann', 'clovis'], 702);
    const pLvl = engLvl.exportSavePayload();
    pLvl.state.survivors.ann.zone_id = '9R:room_3';
    pLvl.state.survivors.ann.xp = 16; // +5 XP from objective -> 21 XP (ORANGE -> LEVEL_UP_CHOICE)
    engLvl.loadFromSavePayload(pLvl);

    engLvl.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(engLvl.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);

    const freshLvl = roundTripToFreshEngine(engLvl);
    assert.equal(freshLvl.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);
    const choiceSkill = freshLvl.getSnapshot().pending_input.payload.options[0];
    freshLvl.resolvePendingInput({
      type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      skill_id: choiceSkill,
    });
    assert.equal(freshLvl.getSnapshot().pending_input, null);
    assert.ok(freshLvl.getSnapshot().survivors.ann.unlocked_skills.includes(choiceSkill));

    // 2B. DESTINY_AAAHH_CHOICE mid-interrupt (equipment_deck draws from index 0 via shift)
    const engDest = bootQuest('quest_00', ['ann', 'clovis'], 703);
    const pDest = engDest.exportSavePayload();
    pDest.state.survivors.ann.zone_id = '9R:room_3';
    pDest.state.survivors.ann.unlocked_skills.push('destiny');
    const aaahhIdx = pDest.state.decks.equipment_deck.findIndex((c) => c.id === 'aaahh');
    const [aaahhCard] = pDest.state.decks.equipment_deck.splice(aaahhIdx, 1);
    pDest.state.decks.equipment_deck.unshift(aaahhCard); // index 0 = top of deck
    engDest.loadFromSavePayload(pDest);

    engDest.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(engDest.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);

    const freshDest = roundTripToFreshEngine(engDest);
    freshDest.resolvePendingInput({
      type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
      discard_and_redraw: true,
    });
    assert.equal(freshDest.getSnapshot().pending_input, null);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(freshDest.getSnapshot()), 71);

    // 2C. BACKPACK_OVERFLOW_CHOICE mid-interrupt
    const engOv = bootQuest('quest_00', ['ann', 'clovis'], 704);
    const pOv = engOv.exportSavePayload();
    const ann = pOv.state.survivors.ann;
    ann.zone_id = '9R:room_3';
    while (ann.hand_slots.length < 2) {
      const idx = pOv.state.decks.equipment_deck.findIndex((c) => c.slot_type === 'HAND');
      ann.hand_slots.push(pOv.state.decks.equipment_deck.splice(idx, 1)[0]);
    }
    while (ann.backpack_slots.length < 5) {
      const idx = pOv.state.decks.equipment_deck.findIndex((c) => c.id !== 'aaahh' && c.slot_type !== 'BODY');
      ann.backpack_slots.push(pOv.state.decks.equipment_deck.splice(idx, 1)[0]);
    }
    const nonAaahhIdx = pOv.state.decks.equipment_deck.findIndex((c) => c.id !== 'aaahh' && c.slot_type !== 'BODY');
    const [topCard] = pOv.state.decks.equipment_deck.splice(nonAaahhIdx, 1);
    pOv.state.decks.equipment_deck.unshift(topCard); // index 0 = top of deck
    engOv.loadFromSavePayload(pOv);

    engOv.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(engOv.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);

    const freshOv = roundTripToFreshEngine(engOv);
    assert.equal(freshOv.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);
    freshOv.resolvePendingInput({
      type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
      action: 'DISCARD_NEW',
    });
    assert.equal(freshOv.getSnapshot().pending_input, null);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(freshOv.getSnapshot()), 71);
  });

  test('Breakpoint 3 (ZOMBIE_ACT / SPAWN_PHASE mid-phase): preserves quest_09 dual red tokens, Necromancer Spawn & Double Spawn across load', () => {
    const engine = bootQuest('quest_09', ['ann', 'clovis'], 705);
    const p = engine.exportSavePayload();
    const s = p.state;
    // Use clean standard SPAWN cards so 03C completes deterministically into 04 End Phase
    const stdCards = REAL_DATASETS.spawn.cards.filter((c) => c.card_type === 'SPAWN' && c.levels.blue.count === 1).slice(0, 10);
    s.decks.zombie_deck = [...stdCards];
    // Add a Necromancer spawn token + set pending_next_zone_draws = 2 mid-03C
    s.active_spawn_tokens.push({
      token_id: 'necro_spawn_saved',
      spawn_id: 'necro_spawn_saved',
      zone_id: '6V:street_5',
      color: 'necromancer',
      is_active: true,
      activation_trigger: null,
      is_necromancer_token: true,
      clockwise_order: 99,
    });
    s.pending_next_zone_draws = 2;
    s.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    s.spawn_queue_snapshot = s.active_spawn_tokens.filter((t) => t.is_active).map((t) => t.token_id);
    s.active_survivor_id = null;
    engine.loadFromSavePayload(p);

    const fresh = roundTripToFreshEngine(engine);
    const snap = fresh.getSnapshot();
    assert.equal(snap.quest_id, 'quest_09');
    assert.equal(snap.active_spawn_tokens.filter((t) => t.zone_id === '1V:room_1').length, 2, 'Q09 dual red tokens preserved');
    assert.ok(snap.active_spawn_tokens.some((t) => t.token_id === 'necro_spawn_saved' && t.is_necromancer_token));
    assert.equal(snap.pending_next_zone_draws, 2);

    // Resume 03C cleanly into 04 End Phase
    fresh.advanceZombiesPhase();
    assert.equal(fresh.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);
  });

  test('Breakpoint 4 (Quest progression mid-quest): preserves unlocked doors/vaults, quest_10_boss_abomination tag & ordered Step 1 completion across load', () => {
    // 4A. Quest 10 boss tag + unlocked violet vault preserved
    const eng10 = bootQuest('quest_10', ['ann', 'clovis'], 706);
    const p10 = eng10.exportSavePayload();
    p10.state.survivors.ann.zone_id = '8V:room_1';
    p10.state.survivors.ann.ap_remaining = 4;
    eng10.loadFromSavePayload(p10);
    eng10.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });

    const fresh10 = roundTripToFreshEngine(eng10);
    const snap10 = fresh10.getSnapshot();
    assert.ok(
      Object.values(snap10.zombies).some((z) => z.tag === 'quest_10_boss_abomination' && z.is_alive),
      'quest_10_boss_abomination tag preserved after load'
    );
    assert.equal(fresh10.getQuestProgress().quest_id, 'quest_10');

    // 4B. Quest 07 unlocked vaults + ordered Step 1 preserved -> immediate exit win after load
    const eng07 = bootQuest('quest_07', ['ann', 'clovis'], 707);
    const p07 = eng07.exportSavePayload();
    p07.state.survivors.ann.zone_id = '3V:room_2';
    p07.state.survivors.ann.ap_remaining = 4;
    eng07.loadFromSavePayload(p07);
    eng07.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    const p07b = eng07.exportSavePayload();
    for (const o of Object.values(p07b.state.objectives)) o.is_taken = true;
    p07b.state.zones['vault:yellow'].vault_artifacts = [];
    p07b.state.zones['vault:violet'].vault_artifacts = [];
    eng07.loadFromSavePayload(p07b);
    eng07.checkWinLoss(); // records ordered Step 1 in quest_runtime

    const fresh07 = roundTripToFreshEngine(eng07);
    const prog07 = fresh07.getQuestProgress();
    assert.ok(prog07.unlocked_vaults.includes('violet'));
    assert.equal(prog07.conditions[0].satisfied, true, 'Ordered Step 1 preserved across Save/Load');
    assert.equal(prog07.conditions[1].satisfied, false);

    // Move survivors to exit 3V:street_4 after load -> WIN!
    const pFin = fresh07.exportSavePayload();
    pFin.state.survivors.ann.zone_id = '3V:street_4';
    pFin.state.survivors.clovis.zone_id = '3V:street_4';
    fresh07.loadFromSavePayload(pFin);
    assert.equal(fresh07.checkWinLoss().result, 'WIN');
  });
});

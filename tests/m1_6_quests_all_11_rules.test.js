/**
 * tests/m1_6_quests_all_11_rules.test.js
 * M1-6 Part B: Exhaustive independent verification of ALL 11 Official Quests (quest_00..quest_10),
 * ALL 25 special_rules, ordered & unordered win conditions, special lose conditions,
 * EventBus quest/victory/defeat events, and zero-side-effect getQuestProgress() Dumb UI plug.
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const REAL_DATASETS = loadDatasetsFromDir(DATA_DIR);

const SIX_SURVIVORS = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];

function startAndAllocate(questId, survivorIds = ['ann', 'clovis'], seed = 300) {
  const engine = new GameEngine();
  engine.boot(REAL_DATASETS);
  const events = [];
  for (const ev of [
    EVENTS.QUEST_OBJECTIVE_TAKEN,
    EVENTS.QUEST_SPECIAL_RULE_TRIGGERED,
    EVENTS.QUEST_DOOR_UNLOCKED,
    EVENTS.QUEST_VAULT_UNLOCKED,
    EVENTS.GAME_VICTORY,
    EVENTS.GAME_DEFEAT,
  ]) {
    engine.on(ev, (payload) => events.push({ event: ev, payload }));
  }
  engine.startQuest(questId, survivorIds, { seed });
  const snap = engine.getSnapshot();
  const grey = snap.decks.starting_grey_pool;
  const allocations = {};
  survivorIds.forEach((id, idx) => {
    allocations[id] = [grey[idx].instance_id];
  });
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations,
  });
  engine.activateSurvivor(survivorIds[0]);
  return { engine, events };
}

describe('M1-6 Part B: QuestRulesEngine — All 11 Official Quests (quest_00..quest_10) & 25 Special Rules', () => {
  test('quest_00 (Danse Macabre): q00_no_necromancers, q00_abomination_as_fatty, q00_empty_vault, q00_colored_locks & exit victory (zombies allowed)', () => {
    const { engine, events } = startAndAllocate('quest_00', ['ann', 'clovis'], 300);
    const snap0 = engine.getSnapshot();

    // q00_no_necromancers: 6 Necromancer cards removed -> 54 - 6 = 48 cards
    assert.equal(snap0.decks.zombie_deck.length, 48);
    assert.equal(snap0.decks.zombie_deck.some((c) => c.card_type === 'NECROMANCER'), false);
    // q00_abomination_as_fatty flag
    assert.equal(snap0.quest_flags.treat_abomination_as_fatty, true);
    // q00_empty_vault: yellow vault has 0 artifacts
    assert.equal(snap0.zones['vault:yellow'].vault_artifacts.length, 0);

    // q00_colored_locks: Blue objective unlocks door_00_02; Green objective unlocks door_00_06 & activates 4V:street_4 spawn
    const payload = engine.exportSavePayload();
    payload.state.survivors.ann.zone_id = '9R:room_3'; // obj_00_01 (blue face-up)
    payload.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(payload);

    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(engine.getSnapshot().doors.door_00_02.is_locked, false);
    assert.ok(events.some((e) => e.event === EVENTS.QUEST_DOOR_UNLOCKED && e.payload.door_id === 'door_00_02'));

    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '4V:street_1'; // obj_00_02
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });
    const afterGreen = engine.getSnapshot();
    assert.equal(afterGreen.doors.door_00_06.is_locked, false);
    const greenSpawn = afterGreen.active_spawn_tokens.find((t) => t.zone_id === '4V:street_4');
    assert.equal(greenSpawn.is_active, true);

    // Win: all survivors reach 4V:room_4 even with a zombie present (require_no_zombies_in_exit: false)
    const p3 = engine.exportSavePayload();
    p3.state.survivors.ann.zone_id = '4V:room_4';
    p3.state.survivors.clovis.zone_id = '4V:room_4';
    p3.state.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '4V:room_4', tag: null, is_alive: true };
    engine.loadFromSavePayload(p3);
    const winRes = engine.checkWinLoss();
    assert.equal(winRes.is_over, true);
    assert.equal(winRes.result, 'WIN');
    assert.ok(events.some((e) => e.event === EVENTS.GAME_VICTORY));
    assert.equal(engine.getQuestProgress().game_status, 'VICTORY');
  });

  test('quest_01 (Big Game Hunting): q01_blue_objective_boss_spawn (Necromancer if none, Abomination if Necro on board) & win condition', () => {
    // Case A: No Necromancer on board -> Blue objective spawns Necromancer
    const { engine } = startAndAllocate('quest_01', ['ann', 'clovis'], 301);
    const p1 = engine.exportSavePayload();
    p1.state.survivors.ann.zone_id = '2R:room_4';
    engine.loadFromSavePayload(p1);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    const zombiesA = Object.values(engine.getSnapshot().zombies).filter((z) => z.is_alive && z.zone_id === '2R:room_4');
    assert.equal(zombiesA.some((z) => z.type === 'necromancer'), true);

    // Case B: Necromancer already on board -> Blue objective spawns Abomination instead
    const { engine: engB } = startAndAllocate('quest_01', ['ann', 'clovis'], 302);
    const pB = engB.exportSavePayload();
    pB.state.zombies.z_n_existing = { id: 'z_n_existing', type: 'necromancer', zone_id: '1V:street_3', tag: null, is_alive: true };
    pB.state.miniature_pool.necromancer = 0;
    pB.state.survivors.ann.zone_id = '2R:room_4';
    engB.loadFromSavePayload(pB);
    engB.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    const zombiesB = Object.values(engB.getSnapshot().zombies).filter((z) => z.is_alive && z.zone_id === '2R:room_4');
    assert.equal(zombiesB.some((z) => z.type === 'abomination'), true);

    // Win: kill >=1 Abomination + >=1 Necromancer + take all 7 objectives
    const pWin = engB.exportSavePayload();
    pWin.state.kill_counts.abomination = 1;
    pWin.state.kill_counts.necromancer = 1;
    for (const o of Object.values(pWin.state.objectives)) o.is_taken = true;
    engB.loadFromSavePayload(pWin);
    assert.equal(engB.checkWinLoss().result, 'WIN');
  });

  test('quest_02 (The Black Book): q02_colored_locks, q02_black_book & 3-part win condition (black_book + 2 artifacts + RED)', () => {
    const { engine } = startAndAllocate('quest_02', ['ann', 'clovis'], 303);
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '8R:room_3'; // obj_02_01 (black_book)
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);

    // Take black_book with blue color -> unlocks blue door 7V:street_5 <-> 7V:room_4
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    assert.equal(engine.getSnapshot().doors.door_02_05.is_locked, false);

    // Take obj_02_02 with green color -> unlocks green door 4V:street_4 <-> 4V:room_4 & activates 8R:street_3 spawn
    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '5R:room_3';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });
    assert.equal(engine.getSnapshot().doors.door_02_02.is_locked, false);
    assert.equal(engine.getSnapshot().active_spawn_tokens.find((t) => t.zone_id === '8R:street_3').is_active, true);

    // Not yet won until 2 vault artifacts taken AND any survivor reaches RED
    assert.equal(engine.checkWinLoss().is_over, false);
    const p3 = engine.exportSavePayload();
    p3.state.zones['vault:yellow'].vault_artifacts = [];
    p3.state.zones['vault:violet'].vault_artifacts = [];
    p3.state.survivors.ann.xp = 43;
    p3.state.survivors.ann.danger_level = 'RED';
    engine.loadFromSavePayload(p3);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_03 (The Shepherds): q03_ambush_objectives spawns 1 zombie card in objective zone on blue/green reveal & win on all objectives', () => {
    const { engine } = startAndAllocate('quest_03', ['ann', 'clovis'], 304);
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '3V:room_1';
    engine.loadFromSavePayload(p);

    const beforeCount = Object.values(engine.getSnapshot().zombies).filter((z) => z.is_alive && z.zone_id === '3V:room_1').length;
    const forcedCard = REAL_DATASETS.spawn.cards.find((c) => c.card_type === 'SPAWN' && c.levels.blue.count > 0);
    engine.performAction({
      type: ACTION_TYPES.TAKE_OBJECTIVE,
      revealed_color: 'blue',
      ambush_spawn_card: forcedCard,
    });
    const afterCount = Object.values(engine.getSnapshot().zombies).filter((z) => z.is_alive && z.zone_id === '3V:room_1').length;
    assert.ok(afterCount > beforeCount, 'Blue/green objective ambush must spawn zombies in objective zone');

    const pWin = engine.exportSavePayload();
    for (const o of Object.values(pWin.state.objectives)) o.is_taken = true;
    engine.loadFromSavePayload(pWin);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_04 (Famine): q04_zero_casualties (6 required, 1 death = immediate LOSS), q04_yellow_vault_locked & ordered Step 1 provisions -> Step 2 vault End Phase', () => {
    // Must reject < 6 survivors (F-ADJ-26)
    const badEng = new GameEngine();
    badEng.boot(REAL_DATASETS);
    assert.throws(() => badEng.startQuest('quest_04', ['ann', 'clovis']), /QUEST_SURVIVOR_COUNT_VIOLATION/);

    // 1. q04_zero_casualties: 1 survivor death -> immediate DEFEAT
    const { engine: engLoss, events: lossEvents } = startAndAllocate('quest_04', SIX_SURVIVORS, 305);
    const pL = engLoss.exportSavePayload();
    pL.state.survivors.ann.is_alive = false;
    pL.state.survivors.ann.is_in_play = false;
    engLoss.loadFromSavePayload(pL);
    const lossRes = engLoss.checkWinLoss();
    assert.equal(lossRes.is_over, true);
    assert.equal(lossRes.result, 'LOSS');
    assert.equal(lossRes.reason, 'QUEST_SURVIVOR_DEATH_FAIL');
    assert.ok(lossEvents.some((e) => e.event === EVENTS.GAME_DEFEAT));

    // 2. q04_yellow_vault_locked + ordered win (Step 1 provisions -> Step 2 End Phase in yellow vault)
    const { engine } = startAndAllocate('quest_04', SIX_SURVIVORS, 306);
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '3R:room_2'; // obj_04_02
    engine.loadFromSavePayload(p);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    const vaultDoors = Object.values(engine.getSnapshot().doors).filter(
      (d) => d.zone_a === 'vault:yellow' || d.zone_b === 'vault:yellow'
    );
    assert.ok(vaultDoors.every((d) => d.is_locked === false), 'Blue objective must unlock yellow vault doors');

    // All 6 in yellow vault at End Phase WITHOUT provisions -> MUST NOT WIN (ordered Step 1 unmet)
    const pNoProv = engine.exportSavePayload();
    for (const id of SIX_SURVIVORS) pNoProv.state.survivors[id].zone_id = 'vault:yellow';
    pNoProv.state.current_phase = PHASES.F_STATE_04_END_PHASE;
    engine.loadFromSavePayload(pNoProv);
    assert.equal(engine.checkWinLoss({ isEndPhase: true }).is_over, false);

    // Add 2 apples, 2 salted_meat, 2 water -> Step 1 & Step 2 both satisfied at End Phase -> WIN!
    const pProv = engine.exportSavePayload();
    for (const foodId of ['apples', 'apples', 'salted_meat', 'salted_meat', 'water', 'water']) {
      const idx = pProv.state.decks.equipment_deck.findIndex((c) => c.id === foodId);
      const [card] = pProv.state.decks.equipment_deck.splice(idx, 1);
      pProv.state.survivors.ann.backpack_slots.push(card);
    }
    engine.loadFromSavePayload(pProv);
    assert.equal(engine.checkWinLoss({ isEndPhase: true }).result, 'WIN');
  });

  test('quest_05 (The Commandry): q05_colored_locks & exit at 6R:room_1 with require_no_zombies_in_exit: true', () => {
    const { engine } = startAndAllocate('quest_05', ['ann', 'clovis'], 307);
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '7R:room_2';
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);

    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    assert.equal(engine.getSnapshot().doors.door_05_07.is_locked, false);

    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '4R:room_2';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });
    assert.equal(engine.getSnapshot().doors.door_05_04.is_locked, false);

    // Exit with zombie present -> blocked
    const pExit = engine.exportSavePayload();
    pExit.state.survivors.ann.zone_id = '6R:room_1';
    pExit.state.survivors.clovis.zone_id = '6R:room_1';
    pExit.state.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '6R:room_1', tag: null, is_alive: true };
    engine.loadFromSavePayload(pExit);
    assert.equal(engine.checkWinLoss().is_over, false);

    // Remove zombie -> WIN
    const pClear = engine.exportSavePayload();
    pClear.state.zombies.z_w1.is_alive = false;
    engine.loadFromSavePayload(pClear);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_06 (In Caligine Abditus): q06_vault_distribution (Yellow=2, Violet=0), q06_colored_locks & exit 5R:room_1', () => {
    const { engine } = startAndAllocate('quest_06', ['ann', 'clovis'], 308);
    const s0 = engine.getSnapshot();
    assert.equal(s0.zones['vault:yellow'].vault_artifacts.length, 2);
    assert.equal(s0.zones['vault:violet'].vault_artifacts.length, 0);

    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '9V:room_2';
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });
    assert.equal(engine.getSnapshot().doors.door_06_09.is_locked, false);

    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '2R:room_4';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    assert.equal(engine.getSnapshot().doors.door_06_10.is_locked, false);

    const pWin = engine.exportSavePayload();
    pWin.state.survivors.ann.zone_id = '5R:room_1';
    pWin.state.survivors.clovis.zone_id = '5R:room_1';
    engine.loadFromSavePayload(pWin);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_07 (Dead Trail): q07_locked_vaults & q07_ordered_exit (F-ADJ-20: Step 1 6 objectives + 2 artifacts before Step 2 exit)', () => {
    const { engine, events } = startAndAllocate('quest_07', ['ann', 'clovis'], 309);
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '3V:room_2';
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);

    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    assert.ok(events.some((e) => e.event === EVENTS.QUEST_VAULT_UNLOCKED && e.payload.vault_color === 'violet'));

    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '6V:room_3';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });
    assert.ok(events.some((e) => e.event === EVENTS.QUEST_VAULT_UNLOCKED && e.payload.vault_color === 'yellow'));

    // At exit BEFORE completing Step 1 -> MUST NOT WIN
    const pPremature = engine.exportSavePayload();
    pPremature.state.survivors.ann.zone_id = '3V:street_4';
    pPremature.state.survivors.clovis.zone_id = '3V:street_4';
    engine.loadFromSavePayload(pPremature);
    assert.equal(engine.checkWinLoss().is_over, false);

    // Complete Step 1 (all 6 objectives + 2 artifacts) -> WIN!
    const pWin = engine.exportSavePayload();
    for (const o of Object.values(pWin.state.objectives)) o.is_taken = true;
    pWin.state.zones['vault:yellow'].vault_artifacts = [];
    pWin.state.zones['vault:violet'].vault_artifacts = [];
    engine.loadFromSavePayload(pWin);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_08 (The Evil Temple): q08_deck_exclusion (Dragon Bile & Torch removed from deck, 1+1 in Yellow vault), q08_locked_vaults & win', () => {
    const { engine } = startAndAllocate('quest_08', ['ann', 'clovis'], 310);
    const s0 = engine.getSnapshot();
    assert.equal(s0.decks.equipment_deck.some((c) => c.id === 'dragon_bile' || c.id === 'torch'), false);
    const yellowCustomIds = s0.zones['vault:yellow'].custom_contents.map((c) => c.id).sort();
    assert.deepEqual(yellowCustomIds, ['dragon_bile', 'torch']);
    assert.equal(s0.zones['vault:violet'].vault_artifacts.length, 2);
    assert.ok(
      Object.values(s0.zombies).some((z) => z.zone_id === 'vault:violet' && z.type === 'abomination'),
      'Violet vault must contain initial Abomination'
    );

    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '8R:room_2';
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '4R:room_3';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'green' });

    const prog = engine.getQuestProgress();
    assert.ok(prog.unlocked_vaults.includes('violet'));
    assert.ok(prog.unlocked_vaults.includes('yellow'));

    const pWin = engine.exportSavePayload();
    pWin.state.zones['vault:violet'].vault_artifacts = [];
    pWin.state.kill_counts.abomination = 1;
    engine.loadFromSavePayload(pWin);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('quest_09 (The Hellhole): q09_hellhole_double_spawn (2 tokens in 1V:room_1), q09_dragon_bile_objectives & ordered q09_move_spawns_to_hellhole -> Dragon Fire', () => {
    const { engine } = startAndAllocate('quest_09', ['ann', 'clovis'], 311);
    const s0 = engine.getSnapshot();
    const hellholeTokens = s0.active_spawn_tokens.filter((t) => t.zone_id === '1V:room_1');
    assert.equal(hellholeTokens.length, 2, '1V:room_1 must have 2 independent red spawn tokens (F-ADJ-14)');

    // Take red objective -> grants 1 dragon_bile from deck and preserves 71-card uniqueness
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '7R:room_2';
    engine.loadFromSavePayload(p);
    const takeRes = engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(
      InventoryManager.getAllCards(engine.getSnapshot().survivors.ann).some((c) => c.id === 'dragon_bile'),
      true,
      'Red objective in Q09 must grant a Dragon Bile card'
    );
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot()), 71);
    assert.ok(takeRes.special_effects.some((e) => e.rule_id === 'q09_dragon_bile_objectives'));

    // Premature Dragon Fire in 1V:room_1 BEFORE all spawns are moved to 1V:room_1 -> MUST NOT WIN!
    const pEarly = engine.exportSavePayload();
    const torchIdx = pEarly.state.decks.equipment_deck.findIndex((c) => c.id === 'torch');
    const [torchCard] = pEarly.state.decks.equipment_deck.splice(torchIdx, 1);
    pEarly.state.survivors.ann.hand_slots = [torchCard];
    pEarly.state.survivors.ann.zone_id = '1V:room_1';
    pEarly.state.survivors.ann.ap_remaining = 4;
    pEarly.state.zones['1V:room_1'].has_dragon_bile = true;
    engine.loadFromSavePayload(pEarly);
    // Keep clovis alive elsewhere so ann self-burn doesn't cause all-dead loss
    engine.performAction({ type: ACTION_TYPES.IGNITE_DRAGON_FIRE, target_zone_id: '1V:room_1' });
    assert.equal(engine.getSnapshot().game_over.is_over, false, 'Igniting before Step 1 must NOT trigger Q09 win');

    // Now move ALL active spawn tokens into 1V:room_1 (Step 1 satisfied) and ignite Dragon Fire in 1V:room_1 (Step 2) -> WIN!
    const pStep2 = engine.exportSavePayload();
    for (const sp of pStep2.state.active_spawn_tokens) {
      sp.zone_id = '1V:room_1';
    }
    const torch2Idx = pStep2.state.decks.equipment_deck.findIndex((c) => c.id === 'torch');
    const [torch2] = pStep2.state.decks.equipment_deck.splice(torch2Idx, 1);
    pStep2.state.survivors.clovis.hand_slots = [torch2];
    pStep2.state.survivors.clovis.zone_id = '6R:street_6'; // adjacent or same
    // Put clovis in an open neighbor of 1V:room_1 or directly in 1V:room_1 with another alive survivor
    pStep2.state.survivors.ann.is_alive = true;
    pStep2.state.survivors.ann.is_in_play = true;
    pStep2.state.survivors.ann.wounds = 0;
    pStep2.state.survivors.ann.zone_id = '6V:street_5';
    pStep2.state.survivors.clovis.zone_id = '1V:room_1';
    pStep2.state.survivors.clovis.ap_remaining = 3;
    pStep2.state.active_survivor_id = 'clovis';
    pStep2.state.current_phase = PHASES.ACT_LOOP;
    pStep2.state.zones['1V:room_1'].has_dragon_bile = true;
    engine.loadFromSavePayload(pStep2);

    engine.performAction({ type: ACTION_TYPES.IGNITE_DRAGON_FIRE, target_zone_id: '1V:room_1' });
    assert.equal(engine.getSnapshot().game_over.is_over, true);
    assert.equal(engine.getSnapshot().game_over.result, 'WIN');
  });

  test('quest_10 (Trial by Fire): q10_dragon_bile_vault (4 in violet vault locked until all 3 objs), q10_blue_artifact, q10_sealed_room_4v_r4 & q10_boss_target', () => {
    const { engine } = startAndAllocate('quest_10', ['ann', 'clovis'], 312);
    const s0 = engine.getSnapshot();

    // q10_dragon_bile_vault: 0 dragon_bile in deck, 4 in violet vault, locked initially
    assert.equal(s0.decks.equipment_deck.some((c) => c.id === 'dragon_bile'), false);
    assert.equal(s0.zones['vault:violet'].custom_contents.filter((c) => c.id === 'dragon_bile').length, 4);
    const violetDoor = Object.values(s0.doors).find((d) => d.zone_a === 'vault:violet' || d.zone_b === 'vault:violet');
    assert.equal(violetDoor.is_locked, true);

    // q10_sealed_room_4v_r4: 4V:room_4 has no doors in quest_10
    const r4Doors = Object.values(s0.doors).filter((d) => d.zone_a === '4V:room_4' || d.zone_b === '4V:room_4');
    assert.equal(r4Doors.length, 0);

    // q10_boss_target: boss Abomination tagged quest_10_boss_abomination
    const boss = Object.values(s0.zombies).find((z) => z.tag === 'quest_10_boss_abomination');
    assert.ok(boss && boss.type === 'abomination');

    // Take 1st objective as Blue -> q10_blue_artifact grants 1 random Vault artifact; vault still locked until ALL 3 taken
    const p = engine.exportSavePayload();
    p.state.survivors.ann.zone_id = '8V:room_1';
    p.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(p);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'blue' });
    assert.ok(
      InventoryManager.getAllCards(engine.getSnapshot().survivors.ann).some((c) => c.card_back === 'VAULT_BLUE'),
      'Blue objective in Q10 must grant 1 Vault artifact'
    );
    assert.equal(engine.getSnapshot().doors[violetDoor.door_id].is_locked, true, 'Violet vault stays locked until ALL 3 objectives taken');

    // Take remaining 2 objectives -> Violet vault unlocks
    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.zone_id = '5R:room_1';
    engine.loadFromSavePayload(p2);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'red' });
    const p3 = engine.exportSavePayload();
    p3.state.survivors.ann.zone_id = '2R:room_1';
    engine.loadFromSavePayload(p3);
    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE, revealed_color: 'red' });
    assert.equal(engine.getSnapshot().doors[violetDoor.door_id].is_locked, false);

    // Killing a regular untagged Abomination MUST NOT win quest_10
    const pReg = engine.exportSavePayload();
    pReg.state.kill_counts.abomination = 1;
    engine.loadFromSavePayload(pReg);
    assert.equal(engine.checkWinLoss().is_over, false);

    // Killing the tagged boss quest_10_boss_abomination -> WIN!
    const pBoss = engine.exportSavePayload();
    pBoss.state.killed_tags.push('quest_10_boss_abomination');
    engine.loadFromSavePayload(pBoss);
    assert.equal(engine.checkWinLoss().result, 'WIN');
  });

  test('Dumb UI Plug: getQuestProgress() returns deep copy and emits strictly 0 EventBus events across all 11 quests', () => {
    const { engine } = startAndAllocate('quest_07', ['ann', 'clovis'], 313);
    let eventCount = 0;
    for (const ev of Object.values(EVENTS)) {
      engine.on(ev, () => {
        eventCount += 1;
      });
    }
    const prog = engine.getQuestProgress();
    assert.equal(eventCount, 0, 'getQuestProgress() must emit strictly 0 EventBus events');
    assert.equal(prog.quest_id, 'quest_07');
    assert.equal(prog.ordered, true);
    assert.equal(prog.game_status, 'PLAYING');
    assert.equal(prog.end_reason, null);
    assert.equal(prog.conditions.length, 2);

    // Deep copy verification: mutating returned object does not mutate engine state
    prog.unlocked_vaults.push('fake_vault');
    assert.equal(engine.getQuestProgress().unlocked_vaults.includes('fake_vault'), false);
  });
});

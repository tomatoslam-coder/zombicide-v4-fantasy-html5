/**
 * tests/m2_1_ui_adapter_smoke.test.js
 * M2-1 Automated Smoke Verification:
 *  1. AssetRegistry unified exports (getZombieAsset, getSurvivorAsset, getCardAsset, getTileAsset, getTokenAsset)
 *     + zero-throw fallback on unknown/missing IDs
 *  2. MapRenderer 5-to-1 Big Token grouping helper
 *  3. SaveManager zombicide_fantasy_ prefix & Fantasy 1.0.0 payload round-trip
 *  4. FantasyUiAdapter full E2E chain:
 *       boot() -> getQuestList() -> startQuest('quest_04', 6 survivors)
 *       -> open door_04_10 & walk into 8R:room_1
 *       -> open door_04_11 & walk into 3R:room_4
 *       -> SEARCH -> ATTACK_MELEE (with getCombatPreview) -> endSurvivorActivation()
 *       -> advanceZombiesPhase() -> exportSavePayload() / loadFromSavePayload()
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { ACTION_TYPES, PENDING_INPUT_TYPES, PHASES } from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { AssetRegistry } from '../src/ui/AssetRegistry.js';
import { FantasyUiAdapter } from '../src/ui/app.js';
import { computeFiveToOneGroups } from '../src/ui/MapRenderer.js';
import { SaveManager, STORAGE_KEY, STORAGE_PREFIX } from '../src/ui/SaveManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const REAL_DATASETS = loadDatasetsFromDir(DATA_DIR);
const SIX_SURVIVORS = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];

describe('M2-1 UI Adapter, AssetRegistry Fallback & Quest 4 Door Smoke Tests', () => {
  test('AssetRegistry exposes all 5 unified methods and returns safe SVG fallbacks with 0 throws on unknown IDs', () => {
    assert.equal(typeof AssetRegistry.getZombieAsset, 'function');
    assert.equal(typeof AssetRegistry.getSurvivorAsset, 'function');
    assert.equal(typeof AssetRegistry.getCardAsset, 'function');
    assert.equal(typeof AssetRegistry.getTileAsset, 'function');
    assert.equal(typeof AssetRegistry.getTokenAsset, 'function');

    // Valid Fantasy assets
    const necro = AssetRegistry.getZombieAsset('necromancer');
    assert.equal(necro.isRealAsset, true);
    assert.match(necro.src, /Sprite\/zombie_standee\/necromancer_standee\.png/);

    const clovis = AssetRegistry.getSurvivorAsset('clovis');
    assert.equal(clovis.isRealAsset, true);
    assert.match(clovis.src, /standtee\/CLOVIS\.png/);

    const aaahh = AssetRegistry.getCardAsset('aaahh');
    assert.equal(aaahh.isRealAsset, true);
    assert.equal(aaahh.src, './Card/aaahh.png');

    const tile1R = AssetRegistry.getTileAsset('1R');
    assert.equal(tile1R.isRealAsset, true);
    assert.equal(tile1R.src, './fan_bp_framed/1R_BP.jpg');

    const bileToken = AssetRegistry.getTokenAsset('dragon_bile');
    assert.equal(bileToken.isRealAsset, true);

    // Unknown/missing IDs MUST NOT throw and MUST return valid inline SVG data URI
    const origWarn = console.warn;
    let warnCount = 0;
    console.warn = () => {
      warnCount += 1;
    };
    try {
      for (const res of [
        AssetRegistry.getZombieAsset('unknown_boss_999'),
        AssetRegistry.getSurvivorAsset('unknown_hero_999'),
        AssetRegistry.getCardAsset('unknown_card_999'),
        AssetRegistry.getTileAsset('99Z'),
        AssetRegistry.getTokenAsset('unknown_token_999'),
      ]) {
        assert.equal(res.isRealAsset, false);
        assert.ok(res.src.startsWith('data:image/svg+xml'));
        assert.ok(res.fallback.startsWith('data:image/svg+xml'));
      }
      assert.equal(warnCount, 5, 'Each unknown asset lookup logs a warning without throwing');
    } finally {
      console.warn = origWarn;
    }
  });

  test('MapRenderer 5-to-1 Big Token grouping helper merges every 5 zombies into 1 Big Token', () => {
    assert.deepEqual(computeFiveToOneGroups(0), { bigCount: 0, smallCount: 0 });
    assert.deepEqual(computeFiveToOneGroups(4), { bigCount: 0, smallCount: 4 });
    assert.deepEqual(computeFiveToOneGroups(5), { bigCount: 1, smallCount: 0 });
    assert.deepEqual(computeFiveToOneGroups(7), { bigCount: 1, smallCount: 2 });
    assert.deepEqual(computeFiveToOneGroups(12), { bigCount: 2, smallCount: 2 });
  });

  test('SaveManager uses zombicide_fantasy_ prefix and validates Fantasy 1.0.0 payload round-trip', () => {
    assert.equal(STORAGE_PREFIX, 'zombicide_fantasy_');
    assert.equal(STORAGE_KEY, 'zombicide_fantasy_autosave');

    const adapter = new FantasyUiAdapter();
    adapter.boot(REAL_DATASETS);
    adapter.startQuest('quest_00', ['ann', 'clovis'], { seed: 901 });
    const payload = adapter.exportSavePayload();

    const parsed = SaveManager.parseUploadedJson(JSON.stringify(payload));
    assert.equal(parsed.schema_version, '1.0.0');
    assert.equal(parsed.state.quest_id, 'quest_00');
  });

  test('FantasyUiAdapter full E2E smoke chain on quest_04 (door_04_10 -> 8R:room_1, door_04_11 -> 3R:room_4, Search, Attack, Zombie Phase, Save/Load)', () => {
    const adapter = new FantasyUiAdapter();
    const seenEvents = [];
    adapter.subscribeAll((evName) => seenEvents.push(evName));

    // 1. boot() & getQuestList()
    const bootRes = adapter.boot(REAL_DATASETS);
    assert.equal(bootRes.ok, true);
    const quests = adapter.getQuestList();
    assert.equal(quests.length, 11);

    // 2. startQuest('quest_04', 6 survivors) + START_EQUIP_ALLOC
    adapter.startQuest('quest_04', SIX_SURVIVORS, { seed: 902 });
    const snap0 = adapter.getSnapshot();
    assert.ok(snap0.doors.door_04_10, 'door_04_10 must exist in quest_04');
    assert.ok(snap0.doors.door_04_11, 'door_04_11 must exist in quest_04');

    const grey = snap0.decks.starting_grey_pool;
    const allocations = {};
    SIX_SURVIVORS.forEach((id, idx) => {
      allocations[id] = [grey[idx].instance_id];
    });
    adapter.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations,
    });

    // 3. Activate Ann, open door_04_10 from 6R:street_1 and walk into 8R:room_1
    adapter.activateSurvivor('ann');
    const p1 = adapter.exportSavePayload();
    const axeCard = p1.state.decks.equipment_deck.find((c) => c.id === 'axe') || p1.state.survivors.ann.hand_slots[0];
    p1.state.survivors.ann.zone_id = '6R:street_1';
    p1.state.survivors.ann.ap_remaining = 4;
    if (axeCard && !p1.state.survivors.ann.hand_slots.some((c) => c.instance_id === axeCard.instance_id)) {
      p1.state.survivors.ann.hand_slots[0] = axeCard;
    }
    // Use clean zombie_deck top so building spawn resolves deterministically
    const stdCard = REAL_DATASETS.spawn.cards.find((c) => c.card_type === 'SPAWN' && c.levels.blue.count === 1);
    p1.state.decks.zombie_deck = [stdCard, stdCard, stdCard, stdCard, stdCard, stdCard, stdCard, stdCard];
    adapter.loadFromSavePayload(p1);

    const open10 = adapter.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: 'door_04_10',
      weapon_instance_id: adapter.getSnapshot().survivors.ann.hand_slots[0].instance_id,
      dice_rolls: [6, 6, 6],
    });
    assert.equal(open10.opened, true);
    // Resolve ROOM_ORDER_CHOICE if multi-room building opened
    if (adapter.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
      const rooms = adapter.getSnapshot().pending_input.payload.room_zone_ids;
      adapter.resolvePendingInput({ type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE, room_order: [...rooms] });
    }
    assert.ok(adapter.getLegalMoves('6R:street_1').includes('8R:room_1'), 'Opening door_04_10 must connect 6R:street_1 -> 8R:room_1');
    adapter.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '8R:room_1' });
    assert.equal(adapter.getSnapshot().survivors.ann.zone_id, '8R:room_1');

    // 4. Open door_04_11 from 2R:street_5 and walk into 3R:room_4
    const p2 = adapter.exportSavePayload();
    p2.state.survivors.ann.zone_id = '2R:street_5';
    p2.state.survivors.ann.ap_remaining = 4;
    p2.state.zombies = {};
    adapter.loadFromSavePayload(p2);

    const open11 = adapter.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: 'door_04_11',
      weapon_instance_id: adapter.getSnapshot().survivors.ann.hand_slots[0].instance_id,
      dice_rolls: [6, 6, 6],
    });
    assert.equal(open11.opened, true);
    if (adapter.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
      const rooms = adapter.getSnapshot().pending_input.payload.room_zone_ids;
      adapter.resolvePendingInput({ type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE, room_order: [...rooms] });
    }
    assert.ok(adapter.getLegalMoves('2R:street_5').includes('3R:room_4'), 'Opening door_04_11 must connect 2R:street_5 -> 3R:room_4');
    adapter.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '3R:room_4' });
    assert.equal(adapter.getSnapshot().survivors.ann.zone_id, '3R:room_4');

    // 5. SEARCH + ATTACK_MELEE + Read-only UI plugs (getCombatPreview, getAvailableActions, getSurvivorDashboard, getQuestProgress)
    const p3 = adapter.exportSavePayload();
    p3.state.survivors.ann.ap_remaining = 4;
    p3.state.zombies = {};
    const nonAaahh = p3.state.decks.equipment_deck.find((c) => c.id !== 'aaahh');
    p3.state.decks.equipment_deck = [nonAaahh];
    adapter.loadFromSavePayload(p3);

    const searchRes = adapter.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(searchRes.drawn_cards.length, 1);

    const p4 = adapter.exportSavePayload();
    p4.state.zombies.z_smoke = { id: 'z_smoke', type: 'walker', zone_id: '3R:room_4', tag: null, is_alive: true };
    adapter.loadFromSavePayload(p4);

    const preview = adapter.getCombatPreview('ann', { targetZoneId: '3R:room_4', mode: 'melee' });
    assert.equal(preview.can_attack, true);
    const atkRes = adapter.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: adapter.getSnapshot().survivors.ann.hand_slots[0].instance_id,
      dice_rolls: [6, 6, 6],
    });
    assert.equal(atkRes.kills.length, 1);

    const avail = adapter.getAvailableActions('ann');
    assert.equal(avail.is_active_turn, true);
    const dash = adapter.getSurvivorDashboard('ann');
    assert.equal(dash.total_slots, 8);
    assert.ok(Array.isArray(dash.backpack));
    const prog = adapter.getQuestProgress();
    assert.equal(prog.quest_id, 'quest_04');
    assert.equal(prog.game_status, 'PLAYING');

    // 6. End activation -> advanceZombiesPhase() -> Save/Load round-trip
    adapter.endSurvivorActivation();
    const pZ = adapter.exportSavePayload();
    pZ.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    pZ.state.active_survivor_id = null;
    pZ.state.zombies = {};
    adapter.loadFromSavePayload(pZ);

    adapter.advanceZombiesPhase(); // 03A -> 03B
    adapter.advanceZombiesPhase(); // 03B -> 03C
    adapter.advanceZombiesPhase(); // 03C -> 04
    assert.equal(adapter.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);

    // Save/Load round-trip into fresh FantasyUiAdapter
    const savedPayload = JSON.parse(JSON.stringify(adapter.exportSavePayload()));
    const freshAdapter = new FantasyUiAdapter();
    freshAdapter.boot(REAL_DATASETS);
    freshAdapter.loadFromSavePayload(savedPayload);
    assert.equal(freshAdapter.getSnapshot().quest_id, 'quest_04');
    assert.equal(freshAdapter.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);

    // Clean unsubscribe via engine.off
    adapter.unsubscribeAll();
    assert.ok(seenEvents.length > 0);
  });
});

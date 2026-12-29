import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  APP_STATES,
  DATA_EXPECTATIONS,
  EVENTS,
  RULE_PRIORITY,
  resolveRulePriority,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { validateAllDatasets } from '../src/core/DataValidator.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');

function cloneDatasets(ds) {
  return structuredClone(ds);
}

describe('M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY', () => {
  const realDatasets = loadDatasetsFromDir(DATA_DIR);

  test('DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts', () => {
    assert.equal(realDatasets._load_errors.length, 0);
    const validation = validateAllDatasets(realDatasets);
    assert.equal(validation.valid, true, JSON.stringify(validation.errors));

    // 18 tiles & 138 zones
    const tiles = Object.values(realDatasets.tiles.tiles);
    assert.equal(tiles.length, DATA_EXPECTATIONS.TILE_COUNT);
    const totalZones = tiles.reduce((sum, t) => sum + t.zones.length, 0);
    assert.equal(totalZones, DATA_EXPECTATIONS.TOTAL_ZONES);

    // 71 equipment cards / 33 types (63 standard + 6 starting grey + 2 vault blue)
    const items = realDatasets.equipment.items;
    assert.equal(items.length, DATA_EXPECTATIONS.EQUIPMENT_TOTAL_TYPES);
    const totalCards = items.reduce((s, i) => s + i.count, 0);
    const stdCards = items.reduce((s, i) => s + (i.standard_count || 0), 0);
    const greyCards = items.reduce((s, i) => s + (i.starting_count || 0), 0);
    const blueCards = items.reduce((s, i) => s + (i.vault_count || 0), 0);
    assert.equal(totalCards, 71);
    assert.equal(stdCards, 63);
    assert.equal(greyCards, 6);
    assert.equal(blueCards, 2);

    // 54 spawn cards (36 SPAWN + 4 EXTRA_ACTIVATION + 6 NECROMANCER + 8 DOUBLE_SPAWN)
    const spawnCards = realDatasets.spawn.cards;
    assert.equal(spawnCards.length, 54);
    assert.equal(spawnCards.filter((c) => c.card_type === 'SPAWN').length, 36);
    assert.equal(spawnCards.filter((c) => c.card_type === 'EXTRA_ACTIVATION').length, 4);
    assert.equal(spawnCards.filter((c) => c.card_type === 'NECROMANCER').length, 6);
    assert.equal(spawnCards.filter((c) => c.card_type === 'DOUBLE_SPAWN').length, 8);

    // 6 official survivors + 4 custom slots
    assert.equal(realDatasets.survivors.survivors.length, 6);
    assert.equal(realDatasets.survivors.custom_slots.length, 4);

    // 11 quests (quest_00..quest_10)
    assert.equal(realDatasets.quests.quests.length, 11);
    const expectedQuestIds = Array.from({ length: 11 }, (_, i) => `quest_${String(i).padStart(2, '0')}`);
    assert.deepEqual(
      realDatasets.quests.quests.map((q) => q.quest_id),
      expectedQuestIds
    );
  });

  test('APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs', () => {
    const engine = new GameEngine();
    const events = [];
    engine.on(EVENTS.APP_BOOT_READY, (p) => events.push(p));

    const res = engine.boot(realDatasets);
    assert.equal(res.ok, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].app_state, APP_STATES.APP_TITLE);

    const snap = engine.getSnapshot();
    assert.equal(snap.app_state, APP_STATES.APP_TITLE);
    assert.equal(snap.boot_errors.length, 0);

    const quests = engine.getQuestList();
    assert.equal(quests.length, 11);
    const roster = engine.getSurvivorRoster();
    assert.equal(roster.official.length, 6);
    assert.equal(roster.custom_slots.length, 4);
    const catalog = engine.getEquipmentCatalog();
    assert.equal(catalog.items.length, 33);
    assert.equal(catalog.meta.total_cards, 71);
  });

  test('RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)', () => {
    assert.ok(RULE_PRIORITY.QUEST_SPECIAL > RULE_PRIORITY.SKILL_OR_EQUIP);
    assert.ok(RULE_PRIORITY.SKILL_OR_EQUIP > RULE_PRIORITY.CORE);
    assert.ok(RULE_PRIORITY.CORE > RULE_PRIORITY.SUMMARY);

    const winner = resolveRulePriority([
      { layer: 'SUMMARY', value: 'summary_rule' },
      { layer: 'CORE', value: 'core_rule' },
      { layer: 'SKILL_OR_EQUIP', value: 'skill_rule' },
      { layer: 'QUEST_SPECIAL', value: 'quest_rule' },
    ]);
    assert.equal(winner.layer, 'QUEST_SPECIAL');
    assert.equal(winner.value, 'quest_rule');

    const skillBeatsCore = resolveRulePriority([
      { layer: 'CORE', value: 'core_rule' },
      { layer: 'SKILL_OR_EQUIP', value: 'skill_rule' },
    ]);
    assert.equal(skillBeatsCore.layer, 'SKILL_OR_EQUIP');
  });

  test('APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest', () => {
    const missingDs = loadDatasetsFromDir(path.resolve(__dirname, '../nonexistent_data_dir'));
    assert.ok(missingDs._load_errors.length > 0);

    const engine = new GameEngine();
    const errEvents = [];
    engine.on(EVENTS.APP_BOOT_ERROR, (p) => errEvents.push(p));

    const res = engine.boot(missingDs);
    assert.equal(res.ok, false);
    assert.equal(errEvents.length, 1);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.throws(() => engine.startQuest('quest_00', ['ann', 'baldric']), /ENGINE_NOT_BOOTED/);
  });

  test('APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR', () => {
    const bad = cloneDatasets(realDatasets);
    bad.equipment.items[0].count -= 1;
    bad.equipment.items[0].standard_count -= 1;

    const engine = new GameEngine();
    const res = engine.boot(bad);
    assert.equal(res.ok, false);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.ok(res.errors.some((e) => e.file === 'equipment_bp.json' && e.code === 'EQUIPMENT_TOTAL_MISMATCH'));
  });

  test('APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR', () => {
    const bad = cloneDatasets(realDatasets);
    bad.spawn.cards.pop();

    const engine = new GameEngine();
    const res = engine.boot(bad);
    assert.equal(res.ok, false);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.ok(res.errors.some((e) => e.file === 'spawn_bp.json' && e.code === 'SPAWN_COUNT_MISMATCH'));
  });

  test('APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR', () => {
    const bad = cloneDatasets(realDatasets);
    delete bad.tiles.tiles['9V'];

    const engine = new GameEngine();
    const res = engine.boot(bad);
    assert.equal(res.ok, false);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.ok(res.errors.some((e) => e.file === 'zombicide_bp_tiles.json' && e.code === 'TILE_COUNT_MISMATCH'));
  });

  test('APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR', () => {
    const bad = cloneDatasets(realDatasets);
    bad.quests.quests[0].tiles[0].tile_id = '99Z';

    const engine = new GameEngine();
    const res = engine.boot(bad);
    assert.equal(res.ok, false);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.ok(res.errors.some((e) => e.file === 'fantasy_quests.json' && e.code === 'UNKNOWN_TILE_REF'));
  });

  test('APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly', () => {
    const bad = cloneDatasets(realDatasets);
    bad.quests.quests[0].doors[0].zone_b.global_zone_id = '9R:nonexistent_zone';

    const engine = new GameEngine();
    const errEvents = [];
    const readyEvents = [];
    engine.on(EVENTS.APP_BOOT_ERROR, (p) => errEvents.push(p));
    engine.on(EVENTS.APP_BOOT_READY, (p) => readyEvents.push(p));

    const failRes = engine.boot(bad);
    assert.equal(failRes.ok, false);
    assert.equal(errEvents.length, 1);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_ERROR);
    assert.ok(failRes.errors.some((e) => e.file === 'fantasy_quests.json' && e.code === 'INVALID_ZONE_REF'));
    assert.throws(() => engine.startQuest('quest_00', ['ann', 'baldric']), /ENGINE_NOT_BOOTED/);

    // Recover via retryBoot()
    const okRes = engine.retryBoot(realDatasets);
    assert.equal(okRes.ok, true);
    assert.equal(readyEvents.length, 1);
    assert.equal(engine.getSnapshot().app_state, APP_STATES.APP_TITLE);
    assert.equal(engine.getSnapshot().boot_errors.length, 0);
  });
});

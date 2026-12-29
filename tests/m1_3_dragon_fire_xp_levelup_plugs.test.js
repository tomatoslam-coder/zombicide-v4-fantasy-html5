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

function makeItem(id, suffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === id);
  assert.ok(def);
  return {
    instance_id: `${id}_df_${suffix}`,
    id: def.id,
    name: def.name,
    slot_type: def.slot_type,
    card_back: 'STANDARD',
    categories: structuredClone(def.categories || []),
    reload: Boolean(def.reload),
    is_loaded: true,
    dual: Boolean(def.dual),
    profiles: structuredClone(def.profiles || []),
    armor_value: def.armor_value ?? null,
    keywords: structuredClone(def.keywords || []),
  };
}

function setupActiveGame(questId = 'quest_01', survivors = ['ann', 'baldric']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 808 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivors.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  engine.activateSurvivor(survivors[0]);
  return engine;
}

describe('M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview', () => {
  test('M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor', () => {
    const engine = setupActiveGame('quest_01', ['ann', 'baldric']);
    const bileEvents = [];
    const fireEvents = [];
    engine.on(EVENTS.DRAGON_BILE_PLACED, (p) => bileEvents.push(p));
    engine.on(EVENTS.DRAGON_FIRE_IGNITED, (p) => fireEvents.push(p));

    const bile = makeItem('dragon_bile', '1');
    const torch = makeItem('torch', '1');
    const plate = makeItem('plate_armor', '1');

    const save = engine.exportSavePayload();
    const startZ = save.state.survivors.ann.zone_id; // 2R:street_5
    save.state.survivors.ann.hand_slots = [bile, torch];
    save.state.survivors.ann.body_slot = plate;
    save.state.survivors.ann.rotten_active = true;
    save.state.survivors.ann.ap_remaining = 4;
    // Move Baldric away so Ann's self-burn does not cause all-dead Game Over
    save.state.survivors.baldric.zone_id = '2R:street_4';
    // Pre-fill 4 Dragon Bile pools on other zones to test F-ADJ-04 4-pool cap!
    const existing4 = ['2R:street_1', '2R:street_2', '2R:street_3', '2R:street_4'];
    for (const z of existing4) save.state.zones[z].has_dragon_bile = true;
    save.state.dragon_bile_zones = [...existing4];
    // Place an Abomination in Ann's zone (startZ)
    save.state.zombies.df_abom = { id: 'df_abom', type: 'abomination', zone_id: startZ, tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    // 5th Dragon Bile triggers COMBAT_TACTIC_CHOICE (DRAGON_BILE_POOL_LIMIT)
    const tRes = engine.performAction({
      type: ACTION_TYPES.THROW_DRAGON_BILE,
      target_zone_id: startZ,
    });
    assert.equal(tRes.paused, true);
    assert.equal(engine.getSnapshot().pending_input.payload.subtype, 'DRAGON_BILE_POOL_LIMIT');

    // Relocate from 2R:street_1 to startZ
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
      relocate_from_zone_id: '2R:street_1',
    });
    assert.equal(engine.getSnapshot().zones['2R:street_1'].has_dragon_bile, false);
    assert.equal(engine.getSnapshot().zones[startZ].has_dragon_bile, true);
    assert.equal(engine.getSnapshot().dragon_bile_zones.length, 4);
    assert.equal(bileEvents.length, 1);

    // Ignite Dragon Fire at Range 0: 0 noise, kills Abomination (+5 XP), AND self-burns Ann (bypassing Plate Armor)!
    engine.performAction({
      type: ACTION_TYPES.IGNITE_DRAGON_FIRE,
      target_zone_id: startZ,
    });

    const after = engine.getSnapshot();
    assert.equal(fireEvents.length, 1);
    assert.equal(fireEvents[0].noisy, false);
    assert.equal(after.zones[startZ].noise_tokens, 0, 'Dragon Fire MUST produce 0 noise');
    assert.equal(after.zones[startZ].has_dragon_bile, false);
    assert.equal(after.zombies.df_abom, undefined, 'Dragon Fire kills Abomination ignoring HP/armor');
    assert.equal(after.survivors.ann.is_alive, false, 'F-ADJ-10: Range 0 self-burn kills caster bypassing Plate Armor');
    assert.equal(after.current_phase, PHASES.F_STATE_02_PLAYERS_PHASE, 'Active survivor died -> ended into F_STATE_02 for Baldric');
  });

  test('M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state', () => {
    const engine = setupActiveGame('quest_01', ['ann', 'baldric']);
    const lvlEvents = [];
    engine.on(EVENTS.SURVIVOR_LEVELED_UP, (p) => lvlEvents.push(p));

    const torch = makeItem('torch', '1');
    const save = engine.exportSavePayload();
    const startZ = save.state.survivors.ann.zone_id; // 2R:street_5
    const targetZ = '2R:street_4'; // Range 1 & in LOS
    save.state.survivors.ann.hand_slots = [torch];
    save.state.survivors.ann.xp = 15; // Yellow
    save.state.zones[targetZ].has_dragon_bile = true;
    save.state.dragon_bile_zones = [targetZ];
    // Place 6 Abominations (30 XP) + 1 Necromancer (1 XP) in targetZ -> 15 + 31 = 46 XP (crosses BOTH 19 & 43!)
    for (let i = 1; i <= 6; i += 1) {
      save.state.zombies[`ab_${i}`] = { id: `ab_${i}`, type: 'abomination', zone_id: targetZ, tag: null, is_alive: true };
    }
    save.state.zombies.boss_necro = { id: 'boss_necro', type: 'necromancer', zone_id: targetZ, tag: null, is_alive: true };
    // Add a Necromancer spawn token to verify flip-to-red when another token is removed
    save.state.active_spawn_tokens.push({
      token_id: 'necro_spawn_test',
      spawn_id: 'necro_spawn_test',
      zone_id: targetZ,
      color: 'necro',
      is_active: true,
      is_necromancer_token: true,
      clockwise_order: 99,
    });
    engine.loadFromSavePayload(save);

    engine.performAction({
      type: ACTION_TYPES.IGNITE_DRAGON_FIRE,
      target_zone_id: targetZ,
    });

    // 1. First opens LEVEL_UP_CHOICE for ORANGE (19 XP)
    assert.equal(engine.getSnapshot().survivors.ann.xp, 46);
    assert.equal(engine.getSnapshot().survivors.ann.danger_level, DANGER_LEVELS.RED);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.tier, DANGER_LEVELS.ORANGE);

    // M1-3-13: Save/Load mid-LEVEL_UP_CHOICE into a brand new GameEngine!
    const persisted = engine.exportSavePayload();
    const engine2 = new GameEngine();
    assert.equal(engine2.boot(datasets).ok, true);
    engine2.loadFromSavePayload(persisted);

    const orangeSkill = engine2.getSnapshot().pending_input.payload.options[0];
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      skill_id: orangeSkill,
    });

    // 2. Automatically chains to LEVEL_UP_CHOICE for RED (43 XP) — never skipped!
    assert.equal(engine2.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);
    assert.equal(engine2.getSnapshot().pending_input.payload.tier, DANGER_LEVELS.RED);
    const redSkill = engine2.getSnapshot().pending_input.payload.options[1];
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      skill_id: redSkill,
    });
    assert.ok(engine2.getSnapshot().survivors.ann.unlocked_skills.includes(orangeSkill));
    assert.ok(engine2.getSnapshot().survivors.ann.unlocked_skills.includes(redSkill));

    // 3. Automatically chains to NECRO_REMOVE because a Necromancer was killed!
    assert.equal(engine2.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.NECRO_REMOVE);
    const firstNonNecro = engine2.getSnapshot().active_spawn_tokens.find((t) => !t.is_necromancer_token);
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.NECRO_REMOVE,
      token_id: firstNonNecro.token_id,
    });

    // Remaining Necromancer spawn token flipped to standard red!
    const flipped = engine2.getSnapshot().active_spawn_tokens.find((t) => t.token_id === 'necro_spawn_test');
    assert.ok(flipped);
    assert.equal(flipped.is_necromancer_token, false);
    assert.equal(flipped.color, 'red');
    assert.equal(engine2.getSnapshot().pending_input, null);
    assert.equal(engine2.getSnapshot().quest_flags.ultrared_enabled, false);
  });

  test('M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const xbow = makeItem('crossbow', '1');
    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [xbow];
    save.state.survivors.baldric.zone_id = '9R:street_2';
    save.state.zombies.p_fatty = { id: 'p_fatty', type: 'fatty', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    const preview = engine.getCombatPreview('ann', {
      weaponInstanceIds: [xbow.instance_id],
      targetZoneId: '9R:street_2',
    });
    assert.equal(preview.can_attack, true);
    assert.equal(preview.attack_mode, 'ranged');
    assert.equal(preview.total_dice, 2);
    assert.equal(preview.accuracy, 4);
    assert.equal(preview.damage, 2);
    assert.equal(preview.will_trigger_friendly_fire, true);
    assert.deepEqual(preview.friendly_fire_targets, ['baldric']);
    assert.equal(preview.priority_tiers[2].length, 1);

    const avail = engine.getAvailableActions('ann');
    assert.ok(avail.actions.some((a) => a.type === ACTION_TYPES.ATTACK_RANGED));
  });

  test('REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const lvlEvents = [];
    engine.on(EVENTS.SURVIVOR_LEVELED_UP, (p) => lvlEvents.push(p));

    // Part A: 16 XP -> 21 XP (Orange 19 XP threshold) via obj_00_01 in 9R:room_3
    const save1 = engine.exportSavePayload();
    save1.state.survivors.ann.zone_id = '9R:room_3';
    save1.state.survivors.ann.xp = 16;
    save1.state.survivors.ann.ap_remaining = 3;
    engine.loadFromSavePayload(save1);

    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(engine.getSnapshot().survivors.ann.xp, 21);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.tier, DANGER_LEVELS.ORANGE);

    const orangeChoice = engine.getSnapshot().pending_input.payload.options[0];
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      skill_id: orangeChoice,
    });
    assert.ok(engine.getSnapshot().survivors.ann.unlocked_skills.includes(orangeChoice));
    assert.equal(engine.getSnapshot().pending_input, null);

    // Part B: 40 XP -> 45 XP (Red 43 XP threshold) via obj_00_02 in 4V:street_1
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.zone_id = '4V:street_1';
    save2.state.survivors.ann.xp = 40;
    engine.loadFromSavePayload(save2);

    engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(engine.getSnapshot().survivors.ann.xp, 45);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.tier, DANGER_LEVELS.RED);

    const redChoice = engine.getSnapshot().pending_input.payload.options[2];
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      skill_id: redChoice,
    });
    assert.ok(engine.getSnapshot().survivors.ann.unlocked_skills.includes(redChoice));
    assert.equal(engine.getSnapshot().pending_input, null);
    assert.equal(lvlEvents.length, 2);
  });

  test('REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const rejectedEvents = [];
    engine.on(EVENTS.ACTION_REJECTED, (p) => rejectedEvents.push(p));

    const xbow = makeItem('crossbow', 'prev1'); // Range 1..2
    const hc = makeItem('hand_crossbow', 'prev2');
    hc.is_loaded = false;
    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [xbow, hc];
    engine.loadFromSavePayload(save);

    // 1. Nonexistent target zone
    const p1 = engine.getCombatPreview('ann', { weaponInstanceIds: [xbow.instance_id], targetZoneId: '9R:fake_zone' });
    assert.equal(p1.can_attack, false);
    assert.equal(p1.block_reason, 'INVALID_TARGET_ZONE');

    // 2. Out of range (Crossbow Range 1..2 queried at Range 0)
    const p2 = engine.getCombatPreview('ann', { weaponInstanceIds: [xbow.instance_id], targetZoneId: '9R:street_3' });
    assert.equal(p2.can_attack, false);
    assert.equal(p2.block_reason, 'OUT_OF_RANGE');

    // 3. No LOS (behind walls/doors)
    const p3 = engine.getCombatPreview('ann', { weaponInstanceIds: [xbow.instance_id], targetZoneId: '4V:room_4' });
    assert.equal(p3.can_attack, false);
    assert.equal(p3.block_reason, 'TARGET_NOT_IN_LOS');

    // 4. Unloaded reloadable weapon
    const p4 = engine.getCombatPreview('ann', { weaponInstanceIds: [hc.instance_id], targetZoneId: '9R:street_2' });
    assert.equal(p4.can_attack, false);
    assert.equal(p4.block_reason, 'WEAPON_NOT_LOADED');

    // Strictly ZERO EventBus ACTION_REJECTED events fired!
    assert.equal(rejectedEvents.length, 0);
  });
});

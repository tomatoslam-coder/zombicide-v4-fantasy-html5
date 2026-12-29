/**
 * tests/m1_6_equipment_fixes_and_hook_registry.test.js
 * M1-6 Part A1–A4:
 *   - A1: plenty_of_arrows & plenty_of_bolts ranged reroll + strict isolation + getCombatPreview() 0 side effects
 *   - A2: CONSUME_FOOD 0 AP discard for +1 XP (apples, salted_meat, water), 71-card conservation, Rotten preserved, getAvailableActions()
 *   - A3: #handleOpenDoor() reads raw weapon melee profile (great_sword 5d 5+, sword 2d 4+) without combat skill bonuses
 *   - A4: Strict Hook Registry (17 equipment hooks, 25 quest rules, 12 win conditions) + fail-fast [BOOT_HOOK_AUDIT_FAILED]
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  APP_STATES,
  EQUIPMENT_HOOK_REGISTRY,
  EVENTS,
  PENDING_INPUT_TYPES,
  QUEST_RULE_REGISTRY,
  QUEST_WIN_CONDITION_REGISTRY,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { deepClone } from '../src/core/GameState.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const REAL_DATASETS = loadDatasetsFromDir(DATA_DIR);

const EQUIP_BY_ID = new Map(REAL_DATASETS.equipment.items.map((it) => [it.id, it]));

function makeCardFromDataset(itemId, suffix = '1') {
  const def = EQUIP_BY_ID.get(itemId);
  assert.ok(def, `Missing item "${itemId}" in equipment_bp.json`);
  return {
    instance_id: `${itemId}_test_${suffix}`,
    id: def.id,
    name: def.name,
    slot_type: def.slot_type,
    card_back: 'STANDARD',
    categories: deepClone(def.categories || []),
    reload: Boolean(def.reload),
    is_loaded: true,
    dual: Boolean(def.dual),
    can_open_door: Boolean(def.can_open_door),
    open_door_requires_roll: Boolean(def.open_door_requires_roll),
    open_door_noisy: Boolean(def.open_door_noisy),
    attack_noisy: Boolean(def.attack_noisy),
    once_per_turn: Boolean(def.once_per_turn),
    special_effect_hook: def.special_effect_hook || null,
    profiles: deepClone(def.profiles || []),
    armor_value: def.armor_value ?? null,
    keywords: deepClone(def.keywords || []),
  };
}

function bootQuest00(seed = 101) {
  const engine = new GameEngine();
  const res = engine.boot(REAL_DATASETS);
  assert.equal(res.ok, true);
  engine.startQuest('quest_00', ['ann', 'clovis'], { seed });
  const snap = engine.getSnapshot();
  const grey = snap.decks.starting_grey_pool;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: {
      ann: [grey[0].instance_id],
      clovis: [grey[1].instance_id],
    },
  });
  engine.activateSurvivor('ann');
  return engine;
}

describe('M1-6 Part A: Equipment Fixes (A1–A3) & Strict Hook Registry (A4)', () => {
  test('A1-1: plenty_of_arrows in backpack enables reroll for ARROWS ranged weapons, applies +1 roll & Roll 6, and preview has 0 EventBus side effects', () => {
    const engine = bootQuest00(201);
    const payload = engine.exportSavePayload();
    const s = payload.state;
    const ann = s.survivors.ann;
    ann.zone_id = '9R:street_3';
    ann.unlocked_skills.push('plus_1_to_dice_roll_ranged', 'roll_6_plus_1_die_ranged');
    const bow = makeCardFromDataset('longbow', 'a1');
    const quiver = makeCardFromDataset('plenty_of_arrows', 'a1');
    ann.hand_slots = [bow];
    ann.backpack_slots = [quiver];
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_w2 = { id: 'z_w2', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(payload);

    let eventCount = 0;
    for (const ev of Object.values(EVENTS)) {
      engine.on(ev, () => {
        eventCount += 1;
      });
    }
    const preview = engine.getCombatPreview('ann', {
      weaponInstanceIds: [bow.instance_id],
      targetZoneId: '9R:street_2',
    });
    assert.equal(eventCount, 0, 'getCombatPreview must emit 0 EventBus events');
    assert.equal(preview.can_attack, true);
    assert.equal(preview.can_reroll_via_equipment, true);
    assert.equal(preview.reroll_equipment_id, 'plenty_of_arrows');

    // Original roll [1] misses; ammo reroll [5] -> +1 roll = 6 -> triggers Roll 6 extra die [3] -> +1 = 4 (both hit 3+!)
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: bow.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [1],
      use_ammo_reroll: true,
      ammo_reroll_dice: [5, 3],
    });
    assert.equal(res.ammo_rerolled, true);
    assert.equal(res.ammo_reroll_equipment_id, 'plenty_of_arrows');
    assert.deepEqual(res.raw_rolls, [5, 3]);
    assert.deepEqual(res.rolls, [6, 4]);
    assert.equal(res.exploding_dice_added, 1);
    assert.equal(res.hits, 2);
    assert.equal(res.kills.length, 2);
  });

  test('A1-2: plenty_of_bolts works for BOLTS ranged weapons, strictly isolated from ARROWS & orcish_crossbow melee mode; missing quiver safely ignored', () => {
    const engine = bootQuest00(202);
    const payload = engine.exportSavePayload();
    const s = payload.state;
    const ann = s.survivors.ann;
    ann.zone_id = '9R:street_3';
    const orcXbow = makeCardFromDataset('orcish_crossbow', 'b1');
    const shortBow = makeCardFromDataset('short_bow', 'b1');
    const bolts = makeCardFromDataset('plenty_of_bolts', 'b1');
    ann.hand_slots = [orcXbow, shortBow];
    ann.backpack_slots = [bolts];
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true };
    s.zombies.z_w2 = { id: 'z_w2', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(payload);

    // 1. Orcish Crossbow in MELEE mode must NOT use plenty_of_bolts
    const meleePrev = engine.getCombatPreview('ann', {
      weaponInstanceIds: [orcXbow.instance_id],
      targetZoneId: '9R:street_3',
      mode: 'melee',
    });
    assert.equal(meleePrev.can_reroll_via_equipment, false);
    assert.equal(meleePrev.reroll_equipment_id, null);

    // 2. Short Bow (ARROWS) must NOT use plenty_of_bolts
    const bowPrev = engine.getCombatPreview('ann', {
      weaponInstanceIds: [shortBow.instance_id],
      targetZoneId: '9R:street_2',
      mode: 'ranged',
    });
    assert.equal(bowPrev.can_reroll_via_equipment, false);
    assert.equal(bowPrev.reroll_equipment_id, null);

    const bowAttack = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: shortBow.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [1],
      use_ammo_reroll: true,
      ammo_reroll_dice: [6],
    });
    assert.equal(bowAttack.ammo_rerolled, false, 'use_ammo_reroll without matching quiver must be safely ignored');
    assert.deepEqual(bowAttack.raw_rolls, [1]);

    // 3. Orcish Crossbow in RANGED mode DOES use plenty_of_bolts
    const xbowPrev = engine.getCombatPreview('ann', {
      weaponInstanceIds: [orcXbow.instance_id],
      targetZoneId: '9R:street_2',
      mode: 'ranged',
    });
    assert.equal(xbowPrev.can_reroll_via_equipment, true);
    assert.equal(xbowPrev.reroll_equipment_id, 'plenty_of_bolts');

    const xbowAttack = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: orcXbow.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [1, 1],
      use_ammo_reroll: true,
      ammo_reroll_dice: [5, 5],
    });
    assert.equal(xbowAttack.ammo_rerolled, true);
    assert.equal(xbowAttack.ammo_reroll_equipment_id, 'plenty_of_bolts');
    assert.equal(xbowAttack.hits, 2);
  });

  test('A2: CONSUME_FOOD (0 AP, 0 noise, preserves Rotten) works at 0 AP, preserves 71-card conservation, triggers XP level-up, and rejects non-food atomically', () => {
    const engine = bootQuest00(203);
    const payload = engine.exportSavePayload();
    const s = payload.state;
    const ann = s.survivors.ann;

    // Pull a real apples card from equipment_deck to preserve exact 71-card global conservation
    const appleIdx = s.decks.equipment_deck.findIndex((c) => c.id === 'apples');
    assert.ok(appleIdx >= 0, 'apples card must exist in equipment_deck');
    const [appleCard] = s.decks.equipment_deck.splice(appleIdx, 1);
    ann.backpack_slots.push(appleCard);
    ann.ap_remaining = 0; // 0 AP remaining!
    ann.xp = 6; // +1 XP will cross 7 -> YELLOW (+1 AP immediately!)
    ann.rotten_active = true;
    engine.loadFromSavePayload(payload);

    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot()), 71);

    // getAvailableActions exposes CONSUME_FOOD at 0 AP with 0 EventBus side effects
    let availEvents = 0;
    const unsub = engine.on(EVENTS.ACTION_REJECTED, () => {
      availEvents += 1;
    });
    const avail = engine.getAvailableActions('ann');
    unsub();
    assert.equal(availEvents, 0);
    const foodAction = avail.actions.find((a) => a.type === ACTION_TYPES.CONSUME_FOOD);
    assert.ok(foodAction, 'CONSUME_FOOD must be exposed in getAvailableActions when holding food');
    assert.equal(foodAction.ap_cost, 0);
    assert.equal(foodAction.food_cards[0].instance_id, appleCard.instance_id);

    // Reject non-food card atomically
    const nonFoodId = engine.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.CONSUME_FOOD, card_instance_id: nonFoodId }),
      /NOT_A_FOOD_CARD/
    );
    assert.equal(engine.getSnapshot().survivors.ann.xp, 6);

    // Execute CONSUME_FOOD at 0 AP
    const beforeNoise = engine.getZoneNoise(engine.getSnapshot().survivors.ann.zone_id).noise_tokens;
    const res = engine.performAction({
      type: ACTION_TYPES.CONSUME_FOOD,
      card_instance_id: appleCard.instance_id,
    });
    assert.equal(res.ap_spent, 0);
    assert.equal(res.xp_gained, 1);
    assert.equal(res.new_xp, 7);
    assert.equal(res.new_danger_level, 'YELLOW');

    const after = engine.getSnapshot();
    assert.equal(after.survivors.ann.rotten_active, true, 'CONSUME_FOOD must NOT break Rotten');
    assert.equal(engine.getZoneNoise(after.survivors.ann.zone_id).noise_tokens, beforeNoise, '0 noise');
    assert.equal(after.survivors.ann.ap_remaining, 1, 'Crossing 7 XP Yellow must immediately grant +1 AP');
    assert.ok(
      after.decks.equipment_discard.some((c) => c.instance_id === appleCard.instance_id),
      'Consumed food card must move to equipment_discard'
    );
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(after), 71);
  });

  test('A3: #handleOpenDoor() reads raw weapon melee profile dice/accuracy (great_sword 5d 5+, sword 2d 4+) and ignores combat skill bonuses', () => {
    const engine = bootQuest00(204);
    const payload = engine.exportSavePayload();
    const s = payload.state;
    const ann = s.survivors.ann;
    // Move ann next to closed standard door door_00_03 (or unlock door_00_02)
    const closedDoor = Object.values(s.doors).find((d) => !d.is_open && !d.is_locked);
    assert.ok(closedDoor, 'Quest 00 must have a closed unlocked door');
    ann.zone_id = closedDoor.zone_a;
    ann.ap_remaining = 4;
    // Give combat skills that MUST NOT affect door opening rolls (NODE_FH2_03)
    ann.unlocked_skills.push('plus_1_die_melee', 'plus_1_to_dice_roll_melee');

    // Construct great_sword WITHOUT door_dice / door_accuracy fields (pure equipment_bp.json shape)
    const gs = makeCardFromDataset('great_sword', 'a3');
    assert.equal(gs.door_dice, undefined);
    assert.equal(gs.door_accuracy, undefined);
    ann.hand_slots = [gs];
    engine.loadFromSavePayload(payload);

    // Great Sword is 5 dice 5+. Roll [4, 4, 4, 4, 4]:
    // - If +1 to dice roll wrongly applied, 4+1=5 would open it -> MUST stay closed!
    // - Must roll exactly 5 dice (not 1, not 6 from +1 die: Melee)!
    const failRes = engine.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: closedDoor.door_id,
      weapon_instance_id: gs.instance_id,
      dice_rolls: [4, 4, 4, 4, 4, 6],
    });
    assert.equal(failRes.opened, false);
    assert.deepEqual(failRes.rolls, [4, 4, 4, 4, 4], 'Great Sword must roll exactly 5 raw dice');

    // Now roll [1, 1, 1, 1, 5] -> 5th die hits 5+ and opens the door!
    const okRes = engine.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: closedDoor.door_id,
      weapon_instance_id: gs.instance_id,
      dice_rolls: [1, 1, 1, 1, 5],
    });
    assert.equal(okRes.opened, true);
    assert.deepEqual(okRes.rolls, [1, 1, 1, 1, 5]);
  });

  test('A4: Strict Hook Registry audits 17 equipment hooks, 25 quest rules, 12 win conditions and throws [BOOT_HOOK_AUDIT_FAILED] on any orphan hook', () => {
    assert.equal(EQUIPMENT_HOOK_REGISTRY.length, 17);
    assert.equal(QUEST_RULE_REGISTRY.length, 25);
    assert.equal(QUEST_WIN_CONDITION_REGISTRY.length, 12);

    // 1. Real datasets boot cleanly
    const cleanEngine = new GameEngine();
    const bootRes = cleanEngine.boot(REAL_DATASETS);
    assert.equal(bootRes.ok, true);
    assert.equal(bootRes.hook_audit.equipment_hooks_audited, 17);
    assert.equal(bootRes.hook_audit.quest_rules_audited, 25);
    assert.equal(bootRes.hook_audit.win_conditions_audited, 12);

    // 2. Orphan equipment hook -> throws [BOOT_HOOK_AUDIT_FAILED] & locks APP_ERROR
    const badEquipDs = deepClone(REAL_DATASETS);
    badEquipDs.equipment.items[0].special_effect_hook = 'ORPHAN_MYSTERY_HOOK';
    const e1 = new GameEngine();
    assert.throws(() => e1.boot(badEquipDs), /\[BOOT_HOOK_AUDIT_FAILED\]/);
    assert.equal(e1.getSnapshot().app_state, APP_STATES.APP_ERROR);

    // 3. Orphan quest special_rule -> throws [BOOT_HOOK_AUDIT_FAILED]
    const badRuleDs = deepClone(REAL_DATASETS);
    badRuleDs.quests.quests[0].special_rules.push({ rule_id: 'q99_unregistered_rule', description: 'orphan' });
    const e2 = new GameEngine();
    assert.throws(() => e2.boot(badRuleDs), /\[BOOT_HOOK_AUDIT_FAILED\]/);
    assert.equal(e2.getSnapshot().app_state, APP_STATES.APP_ERROR);

    // 4. Orphan quest win_condition -> throws [BOOT_HOOK_AUDIT_FAILED]
    const badWinDs = deepClone(REAL_DATASETS);
    badWinDs.quests.quests[0].win_conditions.conditions.push({ type: 'unregistered_win_type' });
    const e3 = new GameEngine();
    assert.throws(() => e3.boot(badWinDs), /\[BOOT_HOOK_AUDIT_FAILED\]/);
    assert.equal(e3.getSnapshot().app_state, APP_STATES.APP_ERROR);
  });
});

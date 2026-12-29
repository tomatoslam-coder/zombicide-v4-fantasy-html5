/**
 * m1_5b_skills_80_matrix_and_stacking.test.js — 80/80 Full Roster Verification,
 * Multi-Skill Stacking & Conflict Matrix, and 80-Skill Zero-Side-Effect UI Plug Verification.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  ZONE_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function makeItem(itemId, suffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === itemId);
  assert.ok(def, `Missing equipment item "${itemId}"`);
  return {
    ...structuredClone(def),
    instance_id: `${itemId}_mx_${suffix}`,
    is_loaded: true,
  };
}

function setupMatrixEngine({ skills = [], weapons = [], bodyArmor = null, zombies = {} } = {}) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 580 });
  const pool = engine.getSnapshot().pending_input.payload.available_cards;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
  });

  const save = engine.exportSavePayload();
  save.state.zones = {
    z0: { zone_id: 'z0', zone_type: ZONE_TYPES.STREET, searchable: false, x: 0, y: 0 },
    z1: { zone_id: 'z1', zone_type: ZONE_TYPES.STREET, searchable: false, x: 1, y: 0 },
    z2: { zone_id: 'z2', zone_type: ZONE_TYPES.STREET, searchable: false, x: 2, y: 0 },
  };
  save.state.edges = [
    { from: 'z0', to: 'z1', direction: 'E', edge_type: 'OPEN', is_open: true },
    { from: 'z1', to: 'z0', direction: 'W', edge_type: 'OPEN', is_open: true },
    { from: 'z1', to: 'z2', direction: 'E', edge_type: 'OPEN', is_open: true },
    { from: 'z2', to: 'z1', direction: 'W', edge_type: 'OPEN', is_open: true },
  ];
  save.state.survivors.ann.zone_id = 'z0';
  save.state.survivors.baldric.zone_id = 'z1';
  save.state.survivors.ann.unlocked_skills = [...skills];
  for (const c of [
    ...save.state.survivors.ann.hand_slots,
    ...save.state.survivors.ann.backpack_slots,
    ...(save.state.survivors.ann.body_slot ? [save.state.survivors.ann.body_slot] : []),
  ]) {
    if (c) save.state.decks.equipment_discard.push(c);
  }
  save.state.survivors.ann.hand_slots = weapons.slice(0, 2);
  save.state.survivors.ann.body_slot = bodyArmor;
  save.state.survivors.ann.backpack_slots = [];
  save.state.zombies = zombies;
  engine.loadFromSavePayload(save);
  engine.activateSurvivor('ann');
  return engine;
}

describe('M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix', () => {
  test('ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json', () => {
    const engine = setupMatrixEngine();
    const catalog = engine.getSkillCatalog();
    assert.equal(catalog.length, 80, 'Must register strictly 80 official skills');

    const idSet = new Set(catalog.map((s) => s.id));
    assert.equal(idSet.size, 80, 'All 80 skill_ids must be strictly unique');
    assert.ok(catalog.every((s) => s.implemented === true), 'Every single skill must have implemented === true');

    // Verify 100% coverage of all 6 base survivors (Ann, Baldric, Clovis, Nelly, Samson, Silas)
    const missing = [];
    for (const surv of datasets.survivors.survivors) {
      for (const tierList of Object.values(surv.skills || {})) {
        for (const sk of tierList) {
          const id = typeof sk === 'string' ? sk : sk.id;
          if (!idSet.has(id)) missing.push(`${surv.id}:${id}`);
        }
      }
    }
    assert.deepEqual(missing, [], `Missing survivor skills from catalog: ${missing.join(', ')}`);
  });

  test('MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)', () => {
    const engine = setupMatrixEngine({
      skills: ['plus_1_die_combat', 'plus_1_die_melee'],
      weapons: [makeItem('dagger', '1'), makeItem('dagger', '2')],
    });
    const preview = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['dagger_mx_1', 'dagger_mx_2'],
      targetZoneId: 'z0',
      mode: 'melee',
    });
    // Dual daggers: 1 + 1 + 2 (offhand bonuses) = 4; +2 (plus_1_die_combat for 2 weapons) +2 (plus_1_die_melee for 2 weapons) = 8 dice
    assert.equal(preview.total_dice, 8);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_ids: ['dagger_mx_1', 'dagger_mx_2'],
      dice_rolls: [4, 4, 4, 4, 4, 4, 4, 4],
    });
    assert.equal(res.rolls.length, 8);
  });

  test('MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper', () => {
    // 1. Barbarian + plus_1_die_melee (ignored) + plus_1_to_dice_roll_melee + plus_1_damage_melee + roll_6_plus_1_die_melee + reaper_melee
    const engBarb = setupMatrixEngine({
      skills: [
        'barbarian',
        'plus_1_die_melee',
        'plus_1_to_dice_roll_melee',
        'plus_1_damage_melee',
        'roll_6_plus_1_die_melee',
        'reaper_melee',
      ],
      weapons: [makeItem('short_sword', '1')], // acc 4, dmg 1
      zombies: {
        f1: { id: 'f1', type: 'fatty', zone_id: 'z0', tag: null, is_alive: true },
        f2: { id: 'f2', type: 'fatty', zone_id: 'z0', tag: null, is_alive: true },
      },
    });
    // 2 zombies -> 2 base Barbarian dice (ignoring +1 die); rolls [6, 3] -> natural 6 explodes +1 die [3] -> all 3 dice get +1 roll ([6, 4, 4] = 3 hits!) -> dmg 2 kills f1 + Reaper kills f2!
    const rBarb = engBarb.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_mx_1',
      use_barbarian: true,
      dice_rolls: [6, 3, 3],
    });
    assert.deepEqual(rBarb.raw_rolls, [6, 3, 3]);
    assert.equal(rBarb.exploding_dice_added, 1);
    assert.deepEqual(rBarb.rolls, [6, 4, 4]);
    assert.equal(rBarb.damage, 2);
    assert.equal(rBarb.kills.length, 2);

    // 2. Iron Rain + plus_1_die_ranged (ignored) + plus_1_to_dice_roll_ranged + plus_1_damage_ranged + roll_6_plus_1_die_ranged + reaper_ranged
    const engIron = setupMatrixEngine({
      skills: [
        'iron_rain',
        'plus_1_die_ranged',
        'plus_1_to_dice_roll_ranged',
        'plus_1_damage_ranged',
        'roll_6_plus_1_die_ranged',
        'reaper_ranged',
      ],
      weapons: [makeItem('longbow', '1')], // acc 3, dmg 1
      zombies: {
        f1: { id: 'f1', type: 'fatty', zone_id: 'z1', tag: null, is_alive: true },
        f2: { id: 'f2', type: 'fatty', zone_id: 'z1', tag: null, is_alive: true },
      },
    });
    const rIron = engIron.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_mx_1',
      target_zone_id: 'z1',
      use_iron_rain: true,
      dice_rolls: [6, 2, 2],
    });
    assert.deepEqual(rIron.raw_rolls, [6, 2, 2]);
    assert.equal(rIron.exploding_dice_added, 1);
    assert.deepEqual(rIron.rolls, [6, 3, 3]);
    assert.equal(rIron.damage, 2);
    assert.equal(rIron.kills.length, 2);
  });

  test('MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix', () => {
    // Unarmored: 4 fails, 5 saves
    const eng1 = setupMatrixEngine({ skills: ['iron_hide'] });
    eng1.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 2, zombieType: 'fatty' });
    eng1.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 2 },
      armor_rolls: { ann: [4, 5] },
    });
    assert.equal(eng1.getSnapshot().survivors.ann.wounds, 1);

    // Chainmail (4+) + Iron Hide (+1 roll): 2 fails, 3 saves!
    const eng2 = setupMatrixEngine({ skills: ['iron_hide'], bodyArmor: makeItem('chainmail_armor', '1') });
    eng2.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 2, zombieType: 'fatty' });
    eng2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 2 },
      armor_rolls: { ann: [2, 3] },
    });
    assert.equal(eng2.getSnapshot().survivors.ann.wounds, 1);

    // Abomination ignores Layer 3 completely (even roll 6 fails)
    const eng3 = setupMatrixEngine({ skills: ['iron_hide'], bodyArmor: makeItem('chainmail_armor', '1') });
    eng3.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, isAbomination: true, zombieType: 'abomination' });
    eng3.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
      armor_rolls: { ann: [6] },
    });
    assert.equal(eng3.getSnapshot().survivors.ann.wounds, 1);
  });

  test('MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order', () => {
    const engine = setupMatrixEngine({
      skills: ['spellcaster', 'plus_1_free_magic_action'],
      weapons: [makeItem('mana_blast', '1'), makeItem('healing', '1')],
    });

    // 1st Magic Combat consumes specific plus_1_free_magic_action first, preserving spellcaster!
    const r1 = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_mx_1',
      target_zone_id: 'z0',
      dice_rolls: [1],
    });
    assert.equal(r1.ap_spent, 0);
    assert.equal(r1.free_skill_id, 'plus_1_free_magic_action');
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.magic, 0);
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.spellcaster, 1);

    // Next Enchantment consumes preserved spellcaster slot (0 AP)!
    const r2 = engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'healing_mx_1',
      target_survivor_id: 'ann',
    });
    assert.equal(r2.ap_spent, 0);
    assert.equal(r2.free_skill_id, 'spellcaster');
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.spellcaster, 0);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);
  });

  test('MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events', () => {
    const bootstrapEngine = new GameEngine();
    assert.equal(bootstrapEngine.boot(datasets).ok, true);
    const all80Ids = bootstrapEngine.getSkillCatalog().map((s) => s.id);
    assert.equal(all80Ids.length, 80);

    const engine = setupMatrixEngine({
      skills: all80Ids,
      weapons: [makeItem('longbow', '1'), makeItem('short_sword', '1')],
      bodyArmor: makeItem('chainmail_armor', '1'),
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z0', tag: null, is_alive: true },
        f1: { id: 'f1', type: 'fatty', zone_id: 'z1', tag: null, is_alive: true },
      },
    });

    const emittedEvents = [];
    for (const evName of Object.values(EVENTS)) {
      engine.on(evName, (payload) => emittedEvents.push({ evName, payload }));
    }

    // Call every read-only UI plug with all 80 skills active
    const catalog = engine.getSkillCatalog();
    const skState = engine.getSurvivorSkillState('ann');
    const turnFlags = engine.getTurnOrderFlags('ann');
    const avail = engine.getAvailableActions('ann');
    const prevMelee = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['short_sword_mx_1'],
      targetZoneId: 'z0',
      mode: 'melee',
      useBarbarian: true,
    });
    const prevRanged = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['longbow_mx_1'],
      targetZoneId: 'z1',
      mode: 'ranged',
      useIronRain: true,
    });
    const prevInvalid = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['longbow_mx_1'],
      targetZoneId: 'nonexistent_zone',
      mode: 'ranged',
    });

    assert.equal(catalog.length, 80);
    assert.equal(skState.unlocked_skills.length, 80);
    assert.equal(turnFlags.tactician, true);
    assert.ok(avail.actions.length > 0);
    assert.equal(prevMelee.can_attack, true);
    assert.equal(prevRanged.can_attack, true);
    assert.equal(prevInvalid.can_attack, false);
    assert.equal(emittedEvents.length, 0, 'ALL read-only UI plugs MUST emit strictly ZERO EventBus events under 80/80 skills');
  });

  test('FIX_TASK_M1_5B #1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects', () => {
    const engine = setupMatrixEngine({
      skills: ['bloodlust_melee'],
      weapons: [makeItem('short_sword', '1')],
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true } },
    });

    const events = [];
    for (const evName of Object.values(EVENTS)) {
      engine.on(evName, (p) => events.push({ evName, p }));
    }

    const avail = engine.getAvailableActions('ann');
    const bloodlustEntry = avail.actions.find((a) => a.type === ACTION_TYPES.BLOODLUST);
    assert.ok(bloodlustEntry, 'getAvailableActions must expose ACTION_TYPES.BLOODLUST');
    assert.deepEqual(bloodlustEntry.modes, ['melee']);
    assert.equal(bloodlustEntry.ap_cost, 1);
    assert.equal(events.length, 0, 'getAvailableActions must emit strictly 0 EventBus events');

    // After spending bloodlust_melee, BLOODLUST must no longer appear
    engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'melee',
      move_target_zone_id: 'z1',
      dice_rolls: [5],
    });
    const availAfter = engine.getAvailableActions('ann');
    assert.equal(availAfter.actions.some((a) => a.type === ACTION_TYPES.BLOODLUST), false);
  });

  test('FIX_TASK_M1_5B #2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness', () => {
    // 1. Without Destiny: Aaahh!! is discarded, spawns 1 Walker, never enters hand/body/backpack, 71 cards conserved
    const engine = new GameEngine();
    assert.equal(engine.boot(datasets).ok, true);
    engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 582 });
    const pool = engine.getSnapshot().pending_input.payload.available_cards;
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
    });

    const save = engine.exportSavePayload();
    save.state.survivors.ann.unlocked_skills = ['transmutation'];
    const aaahhIdx = save.state.decks.equipment_deck.findIndex((c) => c.id === 'aaahh');
    assert.ok(aaahhIdx >= 0);
    const [aaahhCard] = save.state.decks.equipment_deck.splice(aaahhIdx, 1);
    save.state.decks.equipment_deck.unshift(aaahhCard);
    const zombiesBefore = Object.values(save.state.zombies).filter((z) => z.is_alive).length;
    engine.loadFromSavePayload(save);
    engine.activateSurvivor('ann');

    const ownedId = engine.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    const res = engine.performAction({ type: ACTION_TYPES.TRANSMUTATION, card_instance_id: ownedId });
    assert.equal(res.aaahh_triggered, true);
    assert.equal(res.drawn_card.id, 'aaahh');
    assert.equal(res.drawn_card.slot, null, 'Aaahh!! must NEVER be placed in any inventory slot');

    const snap = engine.getSnapshot();
    const annCards = InventoryManager.getAllCards(snap.survivors.ann);
    assert.equal(annCards.some((c) => c.id === 'aaahh'), false, 'Aaahh!! must NEVER appear in survivor inventory');
    assert.ok(
      snap.decks.equipment_discard.some((c) => c.instance_id === aaahhCard.instance_id),
      'Aaahh!! must be placed in equipment_discard'
    );
    const zombiesAfter = Object.values(snap.zombies).filter((z) => z.is_alive).length;
    assert.equal(zombiesAfter, zombiesBefore + 1, 'Aaahh!! must spawn 1 Walker in survivor zone');
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(snap), 71, 'Global 71-card uniqueness must hold');

    // 2. With Destiny: opens DESTINY_AAAHH_CHOICE -> discard_and_redraw draws safe replacement card & 0 Walker spawned
    const engineD = new GameEngine();
    assert.equal(engineD.boot(datasets).ok, true);
    engineD.startQuest('quest_00', ['ann', 'baldric'], { seed: 583 });
    const poolD = engineD.getSnapshot().pending_input.payload.available_cards;
    engineD.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: { ann: [poolD[0].instance_id], baldric: [poolD[1].instance_id] },
    });
    const saveD = engineD.exportSavePayload();
    saveD.state.survivors.ann.unlocked_skills = ['transmutation', 'destiny'];
    const aIdx = saveD.state.decks.equipment_deck.findIndex((c) => c.id === 'aaahh');
    const [aCard] = saveD.state.decks.equipment_deck.splice(aIdx, 1);
    const sIdx = saveD.state.decks.equipment_deck.findIndex((c) => c.id !== 'aaahh');
    const [sCard] = saveD.state.decks.equipment_deck.splice(sIdx, 1);
    saveD.state.decks.equipment_deck.unshift(aCard, sCard);
    const zBeforeD = Object.values(saveD.state.zombies).filter((z) => z.is_alive).length;
    engineD.loadFromSavePayload(saveD);
    engineD.activateSurvivor('ann');

    const ownedIdD = engineD.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    const resD = engineD.performAction({ type: ACTION_TYPES.TRANSMUTATION, card_instance_id: ownedIdD });
    assert.equal(resD.paused, true);
    assert.equal(resD.pending_type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);

    engineD.resolvePendingInput({ type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE, discard_and_redraw: true });
    const snapD = engineD.getSnapshot();
    assert.equal(Object.values(snapD.zombies).filter((z) => z.is_alive).length, zBeforeD);
    assert.equal(InventoryManager.getAllCards(snapD.survivors.ann).some((c) => c.id === 'aaahh'), false);
    assert.ok(InventoryManager.getAllCards(snapD.survivors.ann).some((c) => c.instance_id === sCard.instance_id));
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(snapD), 71);
  });

  test('FIX_TASK_M1_5B #3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use', () => {
    const engine = setupMatrixEngine({
      skills: ['bloodlust_melee', 'bloodlust_combat'],
      weapons: [makeItem('short_sword', '1')],
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
        w2: { id: 'w2', type: 'walker', zone_id: 'z2', tag: null, is_alive: true },
        w3: { id: 'w3', type: 'walker', zone_id: 'z2', tag: null, is_alive: true },
      },
    });

    // 1st Melee Bloodlust -> consumes bloodlust_melee
    const r1 = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'melee',
      move_target_zone_id: 'z1',
      dice_rolls: [5],
    });
    assert.equal(r1.skill_id, 'bloodlust_melee');
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z1');

    // getAvailableActions still shows BLOODLUST (since bloodlust_combat is unused!)
    assert.equal(
      engine.getAvailableActions('ann').actions.some((a) => a.type === ACTION_TYPES.BLOODLUST),
      true
    );

    // 2nd Melee Bloodlust -> automatically falls back to bloodlust_combat!
    const r2 = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'melee',
      move_target_zone_id: 'z2',
      dice_rolls: [5],
    });
    assert.equal(r2.skill_id, 'bloodlust_combat');
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z2');

    // 3rd Melee Bloodlust -> both exhausted -> rejected with SKILL_ALREADY_USED_THIS_TURN
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.BLOODLUST,
          mode: 'melee',
          move_target_zone_id: 'z2',
          dice_rolls: [5],
        }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });
});


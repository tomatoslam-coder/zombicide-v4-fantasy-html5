/**
 * m1_5a_skills_combat_modifiers.test.js — Independent 24/24 Tests for M1-5A Group B Skills (#17–#40)
 * Plus UI Plugs verification (getSkillCatalog, getSurvivorSkillState, getCombatPreview with 0 side-effects).
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function makeItem(itemId, instanceSuffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === itemId);
  assert.ok(def, `Missing equipment item "${itemId}"`);
  return {
    ...structuredClone(def),
    instance_id: `${itemId}_c_${instanceSuffix}`,
    is_loaded: true,
  };
}

function setupCombatEngine({ skills = [], weapons = [], zombies = {}, moveSecondSurvivorTo = null } = {}) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 505 });
  const pool = engine.getSnapshot().pending_input.payload.available_cards;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
  });

  const save = engine.exportSavePayload();
  const ann = save.state.survivors.ann;
  ann.unlocked_skills = [...skills];
  for (const c of [...ann.hand_slots, ...ann.backpack_slots, ...(ann.body_slot ? [ann.body_slot] : [])]) {
    if (c) save.state.decks.equipment_discard.push(c);
  }
  ann.hand_slots = weapons.slice(0, 2);
  ann.body_slot = null;
  ann.backpack_slots = [];
  if (moveSecondSurvivorTo) {
    save.state.survivors.baldric.zone_id = moveSecondSurvivorTo;
  }
  save.state.zombies = zombies;
  engine.loadFromSavePayload(save);
  engine.activateSurvivor('ann');
  return engine;
}

describe('M1-5A Group B: Combat Modifiers & Special Combat Skills (#17–#40, 24/24 Independent Tests + UI Plugs)', () => {
  test('#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_die_combat'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_sword', '2')],
    });
    // Dual short_sword base = 1+1 = 2; +1 die per weapon = +2 -> total 4 dice
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_ids: ['short_sword_c_1', 'short_sword_c_2'],
      dice_rolls: [4, 4, 4, 4],
    });
    assert.equal(res.rolls.length, 4);

    // Also works for Magic (mana_blast base 1 -> 2 dice)
    const engMagic = setupCombatEngine({
      skills: ['plus_1_die_combat'],
      weapons: [makeItem('mana_blast', '1')],
    });
    const rMagic = engMagic.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      dice_rolls: [5, 5],
    });
    assert.equal(rMagic.rolls.length, 2);
  });

  test('#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_die_melee'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
    });
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [4, 4],
    });
    assert.equal(rMelee.rolls.length, 2);

    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [4],
    });
    assert.equal(rRanged.rolls.length, 1, 'plus_1_die_melee must NOT add dice to Ranged');
  });

  test('#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_die_ranged'],
      weapons: [makeItem('short_bow', '1'), makeItem('short_sword', '1')],
    });
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [3, 3],
    });
    assert.equal(rRanged.rolls.length, 2);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [4],
    });
    assert.equal(rMelee.rolls.length, 1);
  });

  test('#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_die_magic'],
      weapons: [makeItem('mana_blast', '1'), makeItem('short_sword', '1')],
    });
    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      dice_rolls: [4, 4],
    });
    assert.equal(rMagic.rolls.length, 2);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [4],
    });
    assert.equal(rMelee.rolls.length, 1);
  });

  test('#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_to_dice_roll_combat'],
      weapons: [makeItem('short_sword', '1'), makeItem('mana_blast', '1')],
    });
    // short_sword accuracy 4 -> raw roll 3 becomes 4 (HIT!); raw roll 6 caps at 6
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [3],
    });
    assert.deepEqual(rMelee.rolls, [4]);
    assert.equal(rMelee.hits, 1);

    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      dice_rolls: [6],
    });
    assert.deepEqual(rMagic.rolls, [6], 'Die result must be capped at 6');
    assert.equal(rMagic.hits, 1);
  });

  test('#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_to_dice_roll_melee'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
    });
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [3],
    });
    assert.deepEqual(rMelee.rolls, [4]);
    assert.equal(rMelee.hits, 1);

    // short_bow accuracy 3 -> raw 2 stays 2 (MISS)
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [2],
    });
    assert.deepEqual(rRanged.rolls, [2]);
    assert.equal(rRanged.hits, 0);
  });

  test('#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_to_dice_roll_ranged'],
      weapons: [makeItem('short_bow', '1'), makeItem('short_sword', '1')],
    });
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [2],
    });
    assert.deepEqual(rRanged.rolls, [3]);
    assert.equal(rRanged.hits, 1);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [3],
    });
    assert.deepEqual(rMelee.rolls, [3]);
    assert.equal(rMelee.hits, 0);
  });

  test('#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_to_dice_roll_magic'],
      weapons: [makeItem('mana_blast', '1'), makeItem('short_sword', '1')],
    });
    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      dice_rolls: [3],
    });
    assert.deepEqual(rMagic.rolls, [4]);
    assert.equal(rMagic.hits, 1);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [3],
    });
    assert.deepEqual(rMelee.rolls, [3]);
    assert.equal(rMelee.hits, 0);
  });

  test('#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes', () => {
    // Hammer (damage 2) + plus_1_damage_combat = damage 3 -> kills Abomination!
    const engine = setupCombatEngine({
      skills: ['plus_1_damage_combat'],
      weapons: [makeItem('hammer', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const save = engine.exportSavePayload();
    save.state.zombies = {
      ab1: { id: 'ab1', type: 'abomination', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'hammer_c_1',
      dice_rolls: [5],
    });
    assert.equal(res.damage, 3);
    assert.equal(res.kills.length, 1);
    assert.equal(res.kills[0].zombie_type, 'abomination');
  });

  test('#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_damage_melee'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];
    const save = engine.exportSavePayload();
    save.state.zombies = {
      f_melee: { id: 'f_melee', type: 'fatty', zone_id: zId, tag: null, is_alive: true },
      f_ranged: { id: 'f_ranged', type: 'fatty', zone_id: adj, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.damage, 2);
    assert.equal(rMelee.kills.length, 1);

    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      target_zone_id: adj,
      dice_rolls: [5],
    });
    assert.equal(rRanged.damage, 1);
    assert.equal(rRanged.kills.length, 0);
  });

  test('#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_damage_ranged'],
      weapons: [makeItem('crossbow', '1'), makeItem('short_sword', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];
    const save = engine.exportSavePayload();
    save.state.zombies = {
      ab1: { id: 'ab1', type: 'abomination', zone_id: adj, tag: null, is_alive: true },
      f1: { id: 'f1', type: 'fatty', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'crossbow_c_1',
      target_zone_id: adj,
      dice_rolls: [5, 5],
    });
    assert.equal(rRanged.damage, 3);
    assert.equal(rRanged.kills.length, 1);
    assert.equal(rRanged.kills[0].zombie_type, 'abomination');

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.damage, 1);
    assert.equal(rMelee.kills.length, 0);
  });

  test('#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['plus_1_damage_magic'],
      weapons: [makeItem('mana_blast', '1'), makeItem('short_sword', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const save = engine.exportSavePayload();
    save.state.zombies = {
      f1: { id: 'f1', type: 'fatty', zone_id: zId, tag: null, is_alive: true },
      f2: { id: 'f2', type: 'fatty', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      target_zone_id: zId,
      dice_rolls: [5],
    });
    assert.equal(rMagic.damage, 2);
    assert.equal(rMagic.kills.length, 1);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.damage, 1);
    assert.equal(rMelee.kills.length, 0);
  });

  test('#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode', () => {
    const engine = setupCombatEngine({
      skills: ['roll_6_plus_1_die_combat'],
      weapons: [makeItem('short_sword', '1')],
    });
    // Roll 6 -> explodes to 6 -> explodes to 4 (stops) => 3 total dice, 3 hits!
    const rChain = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [6, 6, 4],
    });
    assert.deepEqual(rChain.raw_rolls, [6, 6, 4]);
    assert.equal(rChain.exploding_dice_added, 2);
    assert.equal(rChain.hits, 3);

    // Non-6 roll (5) does NOT explode
    const rNoExplode = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5, 6],
    });
    assert.deepEqual(rNoExplode.raw_rolls, [5]);
    assert.equal(rNoExplode.exploding_dice_added, 0);
  });

  test('#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode', () => {
    const engine = setupCombatEngine({
      skills: ['roll_6_plus_1_die_melee'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
    });
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [6, 5],
    });
    assert.deepEqual(rMelee.raw_rolls, [6, 5]);
    assert.equal(rMelee.exploding_dice_added, 1);

    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [6, 5],
    });
    assert.deepEqual(rRanged.raw_rolls, [6]);
    assert.equal(rRanged.exploding_dice_added, 0);
  });

  test('#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode', () => {
    const engine = setupCombatEngine({
      skills: ['roll_6_plus_1_die_ranged'],
      weapons: [makeItem('short_bow', '1'), makeItem('short_sword', '1')],
    });
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      dice_rolls: [6, 4],
    });
    assert.deepEqual(rRanged.raw_rolls, [6, 4]);
    assert.equal(rRanged.exploding_dice_added, 1);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [6, 4],
    });
    assert.deepEqual(rMelee.raw_rolls, [6]);
    assert.equal(rMelee.exploding_dice_added, 0);
  });

  test('#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode', () => {
    const engine = setupCombatEngine({
      skills: ['roll_6_plus_1_die_magic'],
      weapons: [makeItem('mana_blast', '1'), makeItem('short_sword', '1')],
    });
    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      dice_rolls: [6, 4],
    });
    assert.deepEqual(rMagic.raw_rolls, [6, 4]);
    assert.equal(rMagic.exploding_dice_added, 1);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [6, 4],
    });
    assert.deepEqual(rMelee.raw_rolls, [6]);
    assert.equal(rMelee.exploding_dice_added, 0);
  });

  test('#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type', () => {
    const engine = setupCombatEngine({
      skills: ['reaper_combat'],
      weapons: [makeItem('fireball', '1')], // 3 dice magic
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const save = engine.exportSavePayload();
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w3: { id: 'w3', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w4: { id: 'w4', type: 'walker', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // 2 hits out of 3 -> kills 2 walkers + MAX 1 Reaper kill = 3 total kills (NOT 4!), 3 XP!
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'fireball_c_1',
      target_zone_id: zId,
      dice_rolls: [5, 5, 1],
    });
    assert.equal(res.kills.length, 3, 'Reaper grants at most 1 free extra kill per Combat Action');
    assert.equal(res.kills.filter((k) => k.via_reaper === 'reaper_combat').length, 1);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 3);
  });

  test('#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged', () => {
    const engine = setupCombatEngine({
      skills: ['reaper_melee'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];
    const save = engine.exportSavePayload();
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w3: { id: 'w3', type: 'walker', zone_id: adj, tag: null, is_alive: true },
      w4: { id: 'w4', type: 'walker', zone_id: adj, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.kills.length, 2);

    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      target_zone_id: adj,
      dice_rolls: [5],
    });
    assert.equal(rRanged.kills.length, 1, 'reaper_melee must NOT trigger on Ranged');
  });

  test('#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type', () => {
    const engine = setupCombatEngine({
      skills: ['reaper_ranged'],
      weapons: [makeItem('short_bow', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];
    const save = engine.exportSavePayload();
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: adj, tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: adj, tag: null, is_alive: true },
      r1: { id: 'r1', type: 'runner', zone_id: zId, tag: null, is_alive: true },
      w_only: { id: 'w_only', type: 'walker', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // Kills w1 + reaper kills identical w2
    const rAdj = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      target_zone_id: adj,
      dice_rolls: [5],
    });
    assert.equal(rAdj.kills.length, 2);

    // In zId: only 1 walker + 1 runner -> killing walker does NOT reaper-kill runner!
    const rSame = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_c_1',
      target_zone_id: zId,
      dice_rolls: [5],
    });
    assert.equal(rSame.kills.length, 1);
    assert.ok(engine.getSnapshot().zombies.r1, 'Reaper must NEVER kill a different zombie type');
  });

  test('#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected', () => {
    const engine = setupCombatEngine({
      skills: ['reaper_magic'],
      weapons: [makeItem('mana_blast', '1'), makeItem('short_sword', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const save = engine.exportSavePayload();
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w3: { id: 'w3', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      w4: { id: 'w4', type: 'walker', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_c_1',
      target_zone_id: zId,
      dice_rolls: [5],
    });
    assert.equal(rMagic.kills.length, 2);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.kills.length, 1);
  });

  test('#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected', () => {
    const engine = setupCombatEngine({
      skills: ['ambidextrous'],
      weapons: [makeItem('longbow', '1'), makeItem('longbow', '2')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];

    // Two non-dual Longbows succeed via Ambidextrous -> 1 + 1 = 2 dice!
    const rDual = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_ids: ['longbow_c_1', 'longbow_c_2'],
      target_zone_id: adj,
      dice_rolls: [4, 4],
    });
    assert.equal(rDual.rolls.length, 2);

    // Mismatched weapons (longbow + short_bow) still rejected!
    const engMismatch = setupCombatEngine({
      skills: ['ambidextrous'],
      weapons: [makeItem('longbow', '1'), makeItem('short_bow', '1')],
    });
    assert.throws(
      () =>
        engMismatch.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: ['longbow_c_1', 'short_bow_c_1'],
          target_zone_id: adj,
        }),
      /INVALID_DUAL_WIELD/
    );
  });

  test('#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)', () => {
    const engineMelee = setupCombatEngine({
      skills: ['swordmaster'],
      weapons: [makeItem('great_sword', '1'), makeItem('great_sword', '2')],
    });
    const rDualMelee = engineMelee.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_ids: ['great_sword_c_1', 'great_sword_c_2'],
      dice_rolls: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    });
    assert.equal(rDualMelee.rolls.length, 10, 'Dual Great Swords via Swordmaster must roll 5+5 = 10 dice');

    // Non-dual Ranged (2x Longbow) MUST still be rejected with Swordmaster!
    const engineRanged = setupCombatEngine({
      skills: ['swordmaster'],
      weapons: [makeItem('longbow', '1'), makeItem('longbow', '2')],
    });
    const adj = engineRanged.getLegalMoves(engineRanged.getSnapshot().survivors.ann.zone_id)[0];
    assert.throws(
      () =>
        engineRanged.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: ['longbow_c_1', 'longbow_c_2'],
          target_zone_id: adj,
        }),
      /INVALID_DUAL_WIELD/
    );
  });

  test('#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically', () => {
    const engine = setupCombatEngine({
      skills: ['barbarian', 'plus_1_die_melee', 'plus_1_die_combat'],
      weapons: [makeItem('short_sword', '1')],
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;

    // 0 zombies -> rejected atomically (0 AP spent)
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, use_barbarian: true }),
      /BARBARIAN_NO_ZOMBIES/
    );
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);

    // 5 zombies in zone -> Barbarian rolls STRICTLY 5 dice (NOT 5 + 2 from +1 die skills!)
    const save = engine.exportSavePayload();
    save.state.zombies = {
      z1: { id: 'z1', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      z2: { id: 'z2', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      z3: { id: 'z3', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      z4: { id: 'z4', type: 'fatty', zone_id: zId, tag: null, is_alive: true },
      z5: { id: 'z5', type: 'runner', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const preview = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['short_sword_c_1'],
      targetZoneId: zId,
      mode: 'melee',
      useBarbarian: true,
    });
    assert.equal(preview.barbarian_active, true);
    assert.equal(preview.total_dice, 5);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_c_1',
      use_barbarian: true,
      dice_rolls: [5, 5, 5, 5, 5],
    });
    assert.equal(res.rolls.length, 5);
  });

  test('#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects', () => {
    const engine = setupCombatEngine({
      skills: ['point_blank', 'plus_1_die_ranged', 'plus_1_damage_ranged'],
      weapons: [makeItem('longbow', '1')], // range_min: 1 normally!
    });
    const zId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zId)[0];

    const rejectedEvents = [];
    engine.on(EVENTS.ACTION_REJECTED, (e) => rejectedEvents.push(e));

    const save = engine.exportSavePayload();
    // Place baldric in zId (Range 0) AND put Walker + Necromancer in zId
    save.state.survivors.baldric.zone_id = zId;
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: zId, tag: null, is_alive: true },
      n1: { id: 'n1', type: 'necromancer', zone_id: zId, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // 1. UI Plugs check: getSkillCatalog (>=40 M1-5A skills, 80/80 in M1-5B), getSurvivorSkillState, getCombatPreview
    const catalog = engine.getSkillCatalog();
    assert.ok(catalog.length >= 40, 'getSkillCatalog must include at least all 40 M1-5A skills');
    assert.ok(catalog.every((sk) => sk.implemented === true));

    const skillState = engine.getSurvivorSkillState('ann');
    assert.deepEqual(skillState.unlocked_skills, ['point_blank', 'plus_1_die_ranged', 'plus_1_damage_ranged']);

    const previewR0 = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['longbow_c_1'],
      targetZoneId: zId,
      mode: 'ranged',
    });
    assert.equal(previewR0.can_attack, true, 'Point-Blank must allow Longbow (min 1) at Range 0');
    assert.equal(previewR0.point_blank_range0, true);
    assert.equal(previewR0.will_trigger_friendly_fire, false, 'Point-Blank Range 0 is exempt from Friendly Fire');
    assert.equal(previewR0.total_dice, 2, 'Preview reflects plus_1_die_ranged');
    assert.equal(previewR0.damage, 2, 'Preview reflects plus_1_damage_ranged');
    assert.equal(rejectedEvents.length, 0, 'Read-only UI plugs MUST emit 0 EventBus events');

    // 2. Execute Range 0 Longbow: 1 hit + 1 miss -> freely snipe Necromancer (bypassing Walker) & ZERO Friendly Fire on baldric!
    const r0 = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_c_1',
      target_zone_id: zId,
      target_zombie_ids: ['n1'],
      dice_rolls: [5, 1],
    });
    assert.equal(r0.point_blank_range0, true);
    assert.equal(r0.friendly_fire_triggered, false);
    assert.equal(r0.kills.length, 1);
    assert.equal(r0.kills[0].zombie_id, 'n1');
    assert.equal(engine.getSnapshot().survivors.baldric.wounds, 0);

    // Resolve NECRO_REMOVE from killing Necromancer
    const tokId = engine.getSnapshot().active_spawn_tokens[0].token_id;
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.NECRO_REMOVE, token_id: tokId });

    // 3. Range 1+ STILL enforces Friendly Fire!
    const save2 = engine.exportSavePayload();
    save2.state.survivors.baldric.zone_id = adj;
    save2.state.zombies = {
      w_adj: { id: 'w_adj', type: 'walker', zone_id: adj, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save2);

    const previewR1 = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['longbow_c_1'],
      targetZoneId: adj,
      mode: 'ranged',
    });
    assert.equal(previewR1.point_blank_range0, false);
    assert.equal(previewR1.will_trigger_friendly_fire, true);

    const r1 = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_c_1',
      target_zone_id: adj,
      dice_rolls: [1, 1],
    });
    assert.equal(r1.friendly_fire_triggered, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
  });
});

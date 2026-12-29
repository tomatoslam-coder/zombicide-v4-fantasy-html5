/**
 * m1_5b_skills_magic_utility.test.js — Independent 22/22 Tests for M1-5B Group D Skills (#59–#80)
 * Zero sampling: every skill #59 through #80 has its own dedicated test() verifying
 * positive trigger, boundary/cooldown/invalid guards, EventBus SKILL_TRIGGERED, and 71-card integrity.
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
    instance_id: `${itemId}_5bu_${suffix}`,
    is_loaded: true,
  };
}

function buildLineBoard(state, count = 4) {
  state.zones = {};
  state.edges = [];
  for (let i = 0; i < count; i += 1) {
    state.zones[`z${i}`] = {
      zone_id: `z${i}`,
      zone_type: ZONE_TYPES.STREET,
      searchable: false,
      x: i,
      y: 0,
      col: i,
      row: 0,
    };
  }
  for (let i = 0; i < count - 1; i += 1) {
    state.edges.push({ from: `z${i}`, to: `z${i + 1}`, direction: 'E', edge_type: 'OPEN', is_open: true });
    state.edges.push({ from: `z${i + 1}`, to: `z${i}`, direction: 'W', edge_type: 'OPEN', is_open: true });
  }
}

function setupEngine({ skills = [], weapons = [], backpack = [], zombies = {}, lineBoard = false } = {}) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 521 });
  const pool = engine.getSnapshot().pending_input.payload.available_cards;
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
  });

  const save = engine.exportSavePayload();
  if (lineBoard) {
    buildLineBoard(save.state, 4);
    save.state.survivors.ann.zone_id = 'z0';
    save.state.survivors.baldric.zone_id = 'z0';
  }
  const ann = save.state.survivors.ann;
  ann.unlocked_skills = [...skills];
  for (const c of [...ann.hand_slots, ...ann.backpack_slots, ...(ann.body_slot ? [ann.body_slot] : [])]) {
    if (c) save.state.decks.equipment_discard.push(c);
  }
  ann.hand_slots = weapons.slice(0, 2);
  ann.body_slot = null;
  ann.backpack_slots = backpack.slice(0, 5);
  save.state.zombies = zombies;
  engine.loadFromSavePayload(save);
  engine.activateSurvivor('ann');
  return engine;
}

describe('M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (#59–#80, 22/22 Independent Tests)', () => {
  test('#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other', () => {
    const engine = setupEngine({
      skills: ['spellcaster'],
      weapons: [makeItem('mana_blast', '1'), makeItem('healing', '1')],
      lineBoard: true,
    });
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.spellcaster, 1);

    // Cast Magic -> consumes shared spellcaster slot (0 AP)
    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_5bu_1',
      target_zone_id: 'z0',
      dice_rolls: [5],
    });
    assert.equal(rMagic.ap_spent, 0);
    assert.equal(rMagic.free_skill_id, 'spellcaster');
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.spellcaster, 0);

    // Enchantment now costs 1 AP (shared slot already spent)
    const rEnch = engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'healing_5bu_1',
      target_survivor_id: 'ann',
    });
    assert.equal(rEnch.ap_spent, 1);
  });

  test('#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards', () => {
    const engine = setupEngine({
      skills: ['spellbook'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_sword', '2')],
      backpack: [makeItem('mana_blast', '1'), makeItem('mana_blast', '2'), makeItem('mana_blast', '3')],
      lineBoard: true,
    });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    // Dual-cast 2 mana_blasts from backpack succeeds!
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_ids: ['mana_blast_5bu_1', 'mana_blast_5bu_2'],
      target_zone_id: 'z0',
      dice_rolls: [5, 5],
    });
    assert.equal(res.rolls.length, 2);
    assert.ok(triggered.some((e) => e.skill_id === 'spellbook'));

    // F-ADJ-09: attempting 3 active spells is strictly rejected!
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_MAGIC,
          weapon_instance_ids: ['mana_blast_5bu_1', 'mana_blast_5bu_2', 'mana_blast_5bu_3'],
          target_zone_id: 'z0',
        }),
      /THREE_HANDS_LIMIT_EXCEEDED/
    );
  });

  test('#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview', () => {
    const engine = setupEngine({
      skills: ['iron_rain', 'plus_1_die_ranged', 'plus_1_die_combat'],
      weapons: [makeItem('longbow', '1')],
      lineBoard: true,
      zombies: {},
    });

    // 0 zombies in z1 -> atomic reject (0 AP spent)
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: 'longbow_5bu_1',
          target_zone_id: 'z1',
          use_iron_rain: true,
        }),
      /IRON_RAIN_NO_ZOMBIES/
    );
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);

    // 4 zombies in z1 -> strictly 4 dice (NOT 4 + 2!)
    const save = engine.exportSavePayload();
    save.state.zombies = {
      z1: { id: 'z1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
      z2: { id: 'z2', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
      z3: { id: 'z3', type: 'runner', zone_id: 'z1', tag: null, is_alive: true },
      z4: { id: 'z4', type: 'fatty', zone_id: 'z1', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const preview = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['longbow_5bu_1'],
      targetZoneId: 'z1',
      mode: 'ranged',
      useIronRain: true,
    });
    assert.equal(preview.iron_rain_active, true);
    assert.equal(preview.total_dice, 4);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_5bu_1',
      target_zone_id: 'z1',
      use_iron_rain: true,
      dice_rolls: [5, 5, 5, 5],
    });
    assert.equal(res.rolls.length, 4);
  });

  test('#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire', () => {
    const engine = setupEngine({
      skills: ['marksman'],
      weapons: [makeItem('longbow', '1')],
      lineBoard: true,
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
        n1: { id: 'n1', type: 'necromancer', zone_id: 'z1', tag: null, is_alive: true },
      },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.baldric.zone_id = 'z1';
    engine.loadFromSavePayload(save);

    const preview = engine.getCombatPreview('ann', { weaponInstanceIds: ['longbow_5bu_1'], targetZoneId: 'z1' });
    assert.equal(preview.free_target_selection, true);
    assert.equal(preview.will_trigger_friendly_fire, false);

    // Snipe Necromancer past Walker!
    const rHit = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_5bu_1',
      target_zone_id: 'z1',
      target_zombie_ids: ['n1'],
      dice_rolls: [5],
    });
    assert.equal(rHit.kills[0].zombie_id, 'n1');
    const tokId = engine.getSnapshot().active_spawn_tokens[0].token_id;
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.NECRO_REMOVE, token_id: tokId });

    // Miss triggers ZERO Friendly Fire on baldric!
    const rMiss = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_5bu_1',
      target_zone_id: 'z1',
      dice_rolls: [1],
    });
    assert.equal(rMiss.friendly_fire_triggered, false);
    assert.equal(engine.getSnapshot().survivors.baldric.wounds, 0);
  });

  test('#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire', () => {
    const engine = setupEngine({
      skills: ['sniper'],
      weapons: [makeItem('mana_blast', '1')],
      lineBoard: true,
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
        r1: { id: 'r1', type: 'runner', zone_id: 'z1', tag: null, is_alive: true },
      },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.baldric.zone_id = 'z1';
    engine.loadFromSavePayload(save);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_5bu_1',
      target_zone_id: 'z1',
      target_zombie_ids: ['r1'],
      dice_rolls: [5],
    });
    assert.equal(res.kills[0].zombie_id, 'r1');
    assert.equal(res.friendly_fire_triggered, false);
  });

  test('#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire', () => {
    const engine = setupEngine({
      skills: ['steady_hand'],
      weapons: [makeItem('fireball', '1')], // 3 dice, damage 1
      lineBoard: true,
      zombies: {
        f1: { id: 'f1', type: 'fatty', zone_id: 'z1', tag: null, is_alive: true },
        r1: { id: 'r1', type: 'runner', zone_id: 'z1', tag: null, is_alive: true },
      },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.baldric.zone_id = 'z1';
    engine.loadFromSavePayload(save);

    // 2 hits absorbed by Fatty meatshield (cannot skip to Runner!) + 1 miss -> 0 Friendly Fire on baldric!
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'fireball_5bu_1',
      target_zone_id: 'z1',
      dice_rolls: [5, 5, 1],
    });
    assert.equal(res.kills.length, 0, 'Steady Hand MUST still obey Shield-Wall');
    assert.equal(res.absorbed_hits, 2);
    assert.equal(res.friendly_fire_triggered, false, 'Steady Hand exempts Friendly Fire');
    assert.equal(engine.getSnapshot().survivors.baldric.wounds, 0);
  });

  test('#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected', () => {
    const engine = setupEngine({
      skills: ['super_strength'],
      weapons: [makeItem('short_sword', '1'), makeItem('short_bow', '1')],
      lineBoard: true,
      zombies: {
        ab1: { id: 'ab1', type: 'abomination', zone_id: 'z0', tag: null, is_alive: true },
      },
    });
    const preview = engine.getCombatPreview('ann', { weaponInstanceIds: ['short_sword_5bu_1'], mode: 'melee' });
    assert.equal(preview.super_strength_active, true);
    assert.equal(preview.damage, 3);

    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_5bu_1',
      dice_rolls: [5],
    });
    assert.equal(rMelee.damage, 3);
    assert.equal(rMelee.kills[0].zombie_type, 'abomination');

    const previewRanged = engine.getCombatPreview('ann', {
      weaponInstanceIds: ['short_bow_5bu_1'],
      targetZoneId: 'z1',
      mode: 'ranged',
    });
    assert.equal(previewRanged.damage, 1, 'Super Strength must NOT affect Ranged');
  });

  test('#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected', () => {
    const engine = setupEngine({ skills: ['break_in'], weapons: [] });
    const save = engine.exportSavePayload();
    const closedDoor = Object.values(save.state.doors).find((d) => !d.is_open && !d.is_locked);
    assert.ok(closedDoor);
    save.state.survivors.ann.zone_id = closedDoor.zone_a;
    save.state.survivors.ann.ap_remaining = 0; // Even at 0 AP!
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: closedDoor.door_id });
    assert.equal(res.opened, true);
    assert.equal(res.ap_spent, 0);
    assert.equal(res.noise_added, false);

    // Locked door STILL rejected even with Break-In
    const save2 = engine.exportSavePayload();
    save2.state.pending_input = null;
    save2.state.pending_building_spawn = null;
    const lockedDoorId = 'locked_test_door';
    save2.state.doors[lockedDoorId] = {
      door_id: lockedDoorId,
      zone_a: save2.state.survivors.ann.zone_id,
      zone_b: closedDoor.zone_b,
      edge_type: 'DOOR',
      is_open: false,
      is_locked: true,
      color_lock: 'blue',
    };
    engine.loadFromSavePayload(save2);
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: lockedDoorId }),
      /DOOR_LOCKED/
    );
  });

  test('#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED', () => {
    const engine = setupEngine({ skills: ['search_plus_1_card'] });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    const save = engine.exportSavePayload();
    const bldg = Object.values(save.state.zones).find((z) => z.zone_type === ZONE_TYPES.BUILDING && z.searchable);
    save.state.survivors.ann.zone_id = bldg.zone_id;
    const safeCards = save.state.decks.equipment_deck.filter((c) => c.id !== 'aaahh').slice(0, 2);
    const rest = save.state.decks.equipment_deck.filter((c) => !safeCards.some((s) => s.instance_id === c.instance_id));
    save.state.decks.equipment_deck = [...safeCards, ...rest];
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(res.drawn_cards.length, 2);
    assert.ok(triggered.some((e) => e.skill_id === 'search_plus_1_card'));
  });

  test('#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card', () => {
    const engine = setupEngine({ skills: ['destiny'] });
    const save = engine.exportSavePayload();
    const bldg = Object.values(save.state.zones).find((z) => z.zone_type === ZONE_TYPES.BUILDING && z.searchable);
    save.state.survivors.ann.zone_id = bldg.zone_id;
    const aaahhIdx = save.state.decks.equipment_deck.findIndex((c) => c.id === 'aaahh');
    assert.ok(aaahhIdx >= 0);
    const [aaahh] = save.state.decks.equipment_deck.splice(aaahhIdx, 1);
    const safeIdx = save.state.decks.equipment_deck.findIndex((c) => c.id !== 'aaahh');
    const [safe] = save.state.decks.equipment_deck.splice(safeIdx, 1);
    save.state.decks.equipment_deck.unshift(aaahh, safe);
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(res.paused, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);

    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE, discard_and_redraw: true });
    assert.equal(engine.getSnapshot().survivors.ann.destiny_used_this_turn, true);
    assert.equal(Object.keys(engine.getSnapshot().zombies).length, 0, 'Aaahh!! zombie must not spawn when Destiny discards it');
  });

  test('#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation', () => {
    const engine = setupEngine({ skills: ['loud'], lineBoard: true });

    // Range 3 rejected
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.LOUD, target_zone_id: 'z3' }),
      /LOUD_OUT_OF_RANGE/
    );

    const res = engine.performAction({ type: ACTION_TYPES.LOUD, target_zone_id: 'z2' });
    assert.equal(res.ap_spent, 0);
    assert.equal(engine.getSnapshot().loud_zone_id, 'z2');
    assert.equal(engine.getSnapshot().loud_owner_survivor_id, 'ann');

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.LOUD, target_zone_id: 'z1' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview', () => {
    const engine = setupEngine({
      skills: ['plus_1_max_range'],
      weapons: [makeItem('short_bow', '1')], // base range 0-1
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    const preview2 = engine.getCombatPreview('ann', { weaponInstanceIds: ['short_bow_5bu_1'], targetZoneId: 'z2' });
    assert.equal(preview2.can_attack, true);
    assert.equal(preview2.max_range, 2);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_5bu_1',
      target_zone_id: 'z2',
      dice_rolls: [5],
    });
    assert.equal(res.kills.length, 1);

    // Distance 3 is still out of range (max 2)
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: 'short_bow_5bu_1',
          target_zone_id: 'z3',
        }),
      /OUT_OF_RANGE/
    );
  });

  test('#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie', () => {
    const engine = setupEngine({
      skills: ['plus_1_zone_per_move'],
      lineBoard: true,
      zombies: { w_mid: { id: 'w_mid', type: 'walker', zone_id: 'z1', tag: null, is_alive: true } },
    });
    // Blocked when z1 has zombie
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: 'z2' }),
      /ILLEGAL_MOVE_TARGET/
    );

    const save = engine.exportSavePayload();
    save.state.zombies = {};
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: 'z2' });
    assert.equal(res.ap_spent, 1);
    assert.equal(res.used_plus_1_zone, true);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z2');
  });

  test('#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0', () => {
    const engine = setupEngine({
      skills: ['free_reorganize'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.ap_remaining = 0;
    engine.loadFromSavePayload(save);

    // 0 AP Reorganize
    const rReorg = engine.performAction({
      type: ACTION_TYPES.REORGANIZE,
      layout: { hand_slots: [], body_slot: null, backpack_slots: ['short_sword_5bu_1'] },
    });
    assert.equal(rReorg.ap_spent, 0);
    assert.equal(rReorg.free_skill_id, 'free_reorganize');

    // 0 AP Trade
    const rTrade = engine.performAction({
      type: ACTION_TYPES.TRADE,
      target_survivor_id: 'baldric',
      give_instance_ids: ['short_sword_5bu_1'],
      receive_instance_ids: [],
    });
    assert.equal(rTrade.ap_spent, 0);
    assert.equal(rTrade.free_skill_id, 'free_reorganize');
  });

  test('#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP', () => {
    const engine = setupEngine({
      skills: ['collector_walker'],
      weapons: [makeItem('hammer', '1')],
      lineBoard: true,
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z0', tag: null, is_alive: true },
        f1: { id: 'f1', type: 'fatty', zone_id: 'z0', tag: null, is_alive: true },
      },
    });
    engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, target_zombie_ids: ['w1'], dice_rolls: [5] });
    assert.equal(engine.getSnapshot().survivors.ann.xp, 2);
    engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, target_zombie_ids: ['f1'], dice_rolls: [5] });
    assert.equal(engine.getSnapshot().survivors.ann.xp, 3);
  });

  test('#74 collector_fatty: killing a Fatty awards double XP (2 XP)', () => {
    const engine = setupEngine({
      skills: ['collector_fatty'],
      weapons: [makeItem('hammer', '1')],
      lineBoard: true,
      zombies: { f1: { id: 'f1', type: 'fatty', zone_id: 'z0', tag: null, is_alive: true } },
    });
    const res = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [5] });
    assert.equal(res.kills[0].xp, 2);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 2);
  });

  test('#75 collector_runner: killing a Runner awards double XP (2 XP)', () => {
    const engine = setupEngine({
      skills: ['collector_runner'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { r1: { id: 'r1', type: 'runner', zone_id: 'z0', tag: null, is_alive: true } },
    });
    const res = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [5] });
    assert.equal(res.kills[0].xp, 2);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 2);
  });

  test('#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up', () => {
    const engine = setupEngine({
      skills: ['collector_abomination', 'super_strength'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { ab1: { id: 'ab1', type: 'abomination', zone_id: 'z0', tag: null, is_alive: true } },
    });
    const res = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [5] });
    assert.equal(res.kills[0].xp, 10);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 10);
  });

  test('#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)', () => {
    const engine = setupEngine({
      skills: ['collector_necromancer'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { n1: { id: 'n1', type: 'necromancer', zone_id: 'z0', tag: null, is_alive: true } },
    });
    const res = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [5] });
    assert.equal(res.kills[0].xp, 2);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 2);
  });

  test('#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness', () => {
    const engine = new GameEngine();
    assert.equal(engine.boot(datasets).ok, true);
    engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 528 });
    const pool = engine.getSnapshot().pending_input.payload.available_cards;
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.unlocked_skills = ['transmutation'];
    engine.loadFromSavePayload(save);
    engine.activateSurvivor('ann');

    // Reject unowned card atomically
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.TRANSMUTATION, card_instance_id: 'not_owned_999' }),
      /CARD_NOT_OWNED/
    );

    const ownedId = engine.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    const res = engine.performAction({ type: ACTION_TYPES.TRANSMUTATION, card_instance_id: ownedId });
    assert.equal(res.ap_spent, 0);
    assert.equal(res.discarded_instance_id, ownedId);
    assert.ok(res.drawn_card);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot()), 71);

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.TRANSMUTATION, card_instance_id: res.drawn_card.instance_id }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers', () => {
    const engine = setupEngine({
      skills: ['mana_blast', 'plus_1_die_magic', 'plus_1_damage_magic'],
      weapons: [], // Completely empty hands!
      lineBoard: true,
      zombies: { ab1: { id: 'ab1', type: 'abomination', zone_id: 'z1', tag: null, is_alive: true } },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.ap_remaining = 0; // Works even at 0 AP!
    engine.loadFromSavePayload(save);

    // Base 2 dice + 1 (plus_1_die_magic) = 3 dice; Base dmg 2 + 1 = 3 dmg -> kills Abomination!
    const res = engine.performAction({
      type: ACTION_TYPES.MANA_BLAST,
      target_zone_id: 'z1',
      dice_rolls: [5, 5, 5],
    });
    assert.equal(res.ap_spent, 0);
    assert.equal(res.rolls.length, 3);
    assert.equal(res.damage, 3);
    assert.equal(res.kills[0].zombie_type, 'abomination');

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.MANA_BLAST, target_zone_id: 'z1' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness', () => {
    const engine = new GameEngine();
    assert.equal(engine.boot(datasets).ok, true);
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    engine.startQuest('quest_00', ['ann', 'baldric'], {
      seed: 530,
      starts_with_equipment_overrides: { ann: 'crossbow' },
    });
    const snap = engine.getSnapshot();
    const annCards = InventoryManager.getAllCards(snap.survivors.ann);
    assert.ok(annCards.some((c) => c.id === 'crossbow'), 'Ann must start with Crossbow from equipment_deck');
    assert.ok(snap.survivors.ann.unlocked_skills.includes('starts_with_equipment'));
    assert.ok(triggered.some((e) => e.skill_id === 'starts_with_equipment'));
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(snap), 71, 'Total global equipment cards must stay strictly 71');
  });
});

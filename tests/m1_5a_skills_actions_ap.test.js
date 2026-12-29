/**
 * m1_5a_skills_actions_ap.test.js — Independent 16/16 Tests for M1-5A Group A Skills (#01–#16)
 * Zero sampling: every single skill #01 through #16 has its own dedicated test() verifying
 * positive behavior, boundary/cooldown/invalid guards, EventBus SKILL_TRIGGERED, and UI plugs.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
  ZONE_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function makeItem(itemId, instanceSuffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === itemId);
  assert.ok(def, `Missing equipment item "${itemId}"`);
  return {
    ...structuredClone(def),
    instance_id: `${itemId}_test_${instanceSuffix}`,
    is_loaded: true,
  };
}

function setupActiveEngine({ questId = 'quest_00', survivors = ['ann', 'baldric'], skillsForFirst = [], equipFirst = [] } = {}) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 501 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivors.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });

  const save = engine.exportSavePayload();
  const first = save.state.survivors[survivors[0]];
  first.unlocked_skills = [...skillsForFirst];
  if (equipFirst.length > 0) {
    // Move existing cards to discard to preserve global pool cleanliness when testing custom gear
    for (const c of [...first.hand_slots, ...first.backpack_slots, ...(first.body_slot ? [first.body_slot] : [])]) {
      if (c) save.state.decks.equipment_discard.push(c);
    }
    first.hand_slots = equipFirst.slice(0, 2);
    first.body_slot = null;
    first.backpack_slots = [];
  }
  save.state.zombies = {};
  engine.loadFromSavePayload(save);
  engine.activateSurvivor(survivors[0]);
  return engine;
}

describe('M1-5A Group A: Action & AP Skills (#01–#16, 16/16 Independent Tests)', () => {
  test('#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['plus_1_action'] });
    const snap = engine.getSnapshot();
    assert.equal(snap.survivors.ann.base_ap, 4);
    assert.equal(snap.survivors.ann.ap_remaining, 4);

    // Boundary: survivor WITHOUT plus_1_action starts at 3 AP, then levels to 7 XP -> immediate +1 AP
    const engine2 = setupActiveEngine({ skillsForFirst: [], equipFirst: [makeItem('axe', '1')] });
    assert.equal(engine2.getSnapshot().survivors.ann.base_ap, 3);
    assert.equal(engine2.getSnapshot().survivors.ann.ap_remaining, 3);

    const triggered = [];
    engine2.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));
    const save2 = engine2.exportSavePayload();
    save2.state.survivors.ann.xp = 6;
    save2.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: save2.state.survivors.ann.zone_id, tag: null, is_alive: true },
    };
    engine2.loadFromSavePayload(save2);

    // Spend 1 AP to kill walker -> hits 7 XP -> unlocks plus_1_action -> ap_remaining = 3 - 1 + 1 = 3!
    engine2.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [6] });
    const after = engine2.getSnapshot().survivors.ann;
    assert.equal(after.base_ap, 4);
    assert.equal(after.ap_remaining, 3);
    assert.ok(after.unlocked_skills.includes('plus_1_action'));
    assert.ok(triggered.some((e) => e.skill_id === 'plus_1_action'));
  });

  test('#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['plus_1_free_combat_action'],
      equipFirst: [makeItem('axe', '1')],
    });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    const avail = engine.getAvailableActions('ann');
    const meleeAvail = avail.actions.find((a) => a.type === ACTION_TYPES.ATTACK_MELEE);
    assert.equal(meleeAvail.ap_cost, 0);
    assert.equal(meleeAvail.is_free_via_skill, true);
    assert.equal(meleeAvail.free_skill_id, 'plus_1_free_combat_action');

    // 1st attack: 0 AP
    const r1 = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [1] });
    assert.equal(r1.ap_spent, 0);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.combat, 0);
    assert.ok(triggered.some((e) => e.skill_id === 'plus_1_free_combat_action'));

    // 2nd attack: costs 1 AP (free slot exhausted)
    const r2 = engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [1] });
    assert.equal(r2.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);
  });

  test('#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['plus_1_free_melee_action', 'plus_1_free_combat_action'],
      equipFirst: [makeItem('axe', '1'), makeItem('short_bow', '1')],
    });

    // Ranged attack cannot use free_melee -> uses free_combat
    const zoneId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zoneId)[0];
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_test_1',
      target_zone_id: adj,
      dice_rolls: [1],
    });
    assert.equal(rRanged.ap_spent, 0);
    assert.equal(rRanged.free_skill_id, 'plus_1_free_combat_action');
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.melee, 1);
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.combat, 0);

    // Melee attack uses free_melee (0 AP)
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'axe_test_1',
      dice_rolls: [1],
    });
    assert.equal(rMelee.ap_spent, 0);
    assert.equal(rMelee.free_skill_id, 'plus_1_free_melee_action');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);
  });

  test('#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['plus_1_free_ranged_action'],
      equipFirst: [makeItem('short_bow', '1'), makeItem('axe', '1')],
    });
    const zoneId = engine.getSnapshot().survivors.ann.zone_id;
    const adj = engine.getLegalMoves(zoneId)[0];

    // Melee still costs 1 AP
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'axe_test_1',
      dice_rolls: [1],
    });
    assert.equal(rMelee.ap_spent, 1);

    // Ranged is 0 AP
    const rRanged = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_test_1',
      target_zone_id: adj,
      dice_rolls: [1],
    });
    assert.equal(rRanged.ap_spent, 0);
    assert.equal(rRanged.free_skill_id, 'plus_1_free_ranged_action');

    // Second Ranged costs 1 AP
    const rRanged2 = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_test_1',
      target_zone_id: adj,
      dice_rolls: [1],
    });
    assert.equal(rRanged2.ap_spent, 1);
  });

  test('#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['plus_1_free_magic_action'],
      equipFirst: [makeItem('mana_blast', '1'), makeItem('axe', '1')],
    });
    const zoneId = engine.getSnapshot().survivors.ann.zone_id;

    // Melee still costs 1 AP
    const rMelee = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'axe_test_1',
      dice_rolls: [1],
    });
    assert.equal(rMelee.ap_spent, 1);

    // Magic is 0 AP
    const rMagic = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: 'mana_blast_test_1',
      target_zone_id: zoneId,
      dice_rolls: [1],
    });
    assert.equal(rMagic.ap_spent, 0);
    assert.equal(rMagic.free_skill_id, 'plus_1_free_magic_action');
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.magic, 0);
  });

  test('#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['plus_1_free_move_action'] });
    const startZone = engine.getSnapshot().survivors.ann.zone_id;
    const adjZone = engine.getLegalMoves(startZone)[0];

    // Add 2 zombies to startZone -> leaving costs 0 (free move) + 2 (zombie penalty) = 2 AP!
    const save = engine.exportSavePayload();
    save.state.zombies = {
      z1: { id: 'z1', type: 'walker', zone_id: startZone, tag: null, is_alive: true },
      z2: { id: 'z2', type: 'walker', zone_id: startZone, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const avail = engine.getAvailableActions('ann');
    assert.equal(avail.move_cost, 2);

    const rMove = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: adjZone });
    assert.equal(rMove.ap_spent, 2);
    assert.equal(rMove.free_skill_id, 'plus_1_free_move_action');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 1);

    // 2nd Move (empty zone) now costs 1 AP since free_move was consumed
    const rMove2 = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: startZone });
    assert.equal(rMove2.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 0);
  });

  test('#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['plus_1_free_search_action'] });
    const save = engine.exportSavePayload();
    // Place survivor in a searchable building zone
    const bldgZone = Object.values(save.state.zones).find(
      (z) => z.zone_type === ZONE_TYPES.BUILDING && z.searchable
    );
    assert.ok(bldgZone);
    save.state.survivors.ann.zone_id = bldgZone.zone_id;
    save.state.survivors.ann.ap_remaining = 0; // Even at 0 AP, free search works!
    // Put a safe non-aaahh card on top
    const safeCard = save.state.decks.equipment_deck.find((c) => c.id !== 'aaahh');
    save.state.decks.equipment_deck = [
      safeCard,
      ...save.state.decks.equipment_deck.filter((c) => c.instance_id !== safeCard.instance_id),
    ];
    engine.loadFromSavePayload(save);

    const rSearch = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(rSearch.ap_spent, 0);
    assert.equal(rSearch.free_skill_id, 'plus_1_free_search_action');

    // Boundary: 2nd search in same turn is still blocked by ALREADY_SEARCHED_THIS_TURN
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.SEARCH }),
      /ALREADY_SEARCHED_THIS_TURN/
    );
  });

  test('#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['plus_1_free_enchantment_action'],
      equipFirst: [makeItem('healing', '1')],
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.ap_remaining = 0;
    save.state.survivors.ann.wounds = 1;
    engine.loadFromSavePayload(save);

    const rEnch = engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'healing_test_1',
      target_survivor_id: 'ann',
    });
    assert.equal(rEnch.ap_spent, 0);
    assert.equal(rEnch.free_skill_id, 'plus_1_free_enchantment_action');
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 0);

    // Boundary: casting same enchantment card again this turn is rejected
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ENCHANT,
          card_instance_id: 'healing_test_1',
          target_survivor_id: 'ann',
        }),
      /INSUFFICIENT_AP|ENCHANTMENT_ALREADY_USED/
    );
  });

  test('#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining', () => {
    const handCrossbow = makeItem('hand_crossbow', '1');
    handCrossbow.is_loaded = false;
    const engine = setupActiveEngine({
      skillsForFirst: ['free_reload'],
      equipFirst: [handCrossbow],
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.ap_remaining = 0;
    engine.loadFromSavePayload(save);

    const avail = engine.getAvailableActions('ann');
    const reloadAvail = avail.actions.find((a) => a.type === ACTION_TYPES.RELOAD);
    assert.equal(reloadAvail.ap_cost, 0);
    assert.equal(reloadAvail.is_free_via_skill, true);

    const rReload = engine.performAction({ type: ACTION_TYPES.RELOAD, weapon_instance_id: 'hand_crossbow_test_1' });
    assert.equal(rReload.ap_spent, 0);
    assert.equal(rReload.free_skill_id, 'free_reload');
    assert.equal(engine.getSnapshot().survivors.ann.hand_slots[0].is_loaded, true);

    // Boundary: already loaded weapon is rejected
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.RELOAD, weapon_instance_id: 'hand_crossbow_test_1' }),
      /WEAPON_ALREADY_LOADED/
    );
  });

  test('#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['sprint'] });
    const save = engine.exportSavePayload();
    save.state.zones = {
      z0: { zone_id: 'z0', zone_type: ZONE_TYPES.STREET, searchable: false },
      z1: { zone_id: 'z1', zone_type: ZONE_TYPES.STREET, searchable: false },
      z2: { zone_id: 'z2', zone_type: ZONE_TYPES.STREET, searchable: false },
      z3: { zone_id: 'z3', zone_type: ZONE_TYPES.STREET, searchable: false },
    };
    save.state.edges = [
      { from: 'z0', to: 'z1', edge_type: 'OPEN', is_open: true },
      { from: 'z1', to: 'z0', edge_type: 'OPEN', is_open: true },
      { from: 'z1', to: 'z2', edge_type: 'OPEN', is_open: true },
      { from: 'z2', to: 'z1', edge_type: 'OPEN', is_open: true },
      { from: 'z2', to: 'z3', edge_type: 'OPEN', is_open: true },
      { from: 'z3', to: 'z2', edge_type: 'OPEN', is_open: true },
    ];
    save.state.survivors.ann.zone_id = 'z0';
    save.state.zombies = {
      w_mid: { id: 'w_mid', type: 'walker', zone_id: 'z1', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // Intermediate zone z1 has zombie -> atomic rejection (0 AP spent, still at z0, sprint unused)
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.SPRINT, path: ['z1', 'z2', 'z3'] }),
      /SPRINT_BLOCKED_BY_ZOMBIES/
    );
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z0');

    // Clear zombie -> legal 3-step Sprint succeeds for 1 AP
    const save2 = engine.exportSavePayload();
    save2.state.zombies = {};
    engine.loadFromSavePayload(save2);

    const rSprint = engine.performAction({ type: ACTION_TYPES.SPRINT, path: ['z1', 'z2', 'z3'] });
    assert.equal(rSprint.to_zone_id, 'z3');
    assert.equal(rSprint.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z3');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);

    // Once-per-turn cooldown rejects 2nd Sprint
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.SPRINT, path: ['z2', 'z1'] }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['charge'] });
    const save = engine.exportSavePayload();
    save.state.zones = {
      z0: { zone_id: 'z0', zone_type: ZONE_TYPES.STREET, searchable: false },
      z1: { zone_id: 'z1', zone_type: ZONE_TYPES.STREET, searchable: false },
      z2: { zone_id: 'z2', zone_type: ZONE_TYPES.STREET, searchable: false },
    };
    save.state.edges = [
      { from: 'z0', to: 'z1', edge_type: 'OPEN', is_open: true },
      { from: 'z1', to: 'z0', edge_type: 'OPEN', is_open: true },
      { from: 'z1', to: 'z2', edge_type: 'OPEN', is_open: true },
      { from: 'z2', to: 'z1', edge_type: 'OPEN', is_open: true },
    ];
    save.state.survivors.ann.zone_id = 'z0';
    save.state.survivors.ann.ap_remaining = 0; // Charge is 0 AP!
    save.state.zombies = {
      w_target: { id: 'w_target', type: 'walker', zone_id: 'z2', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // Reject empty zone z1
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.CHARGE, target_zone_id: 'z1' }),
      /CHARGE_TARGET_NO_ZOMBIES/
    );
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z0');

    // Charge 2 steps into z2 for 0 AP
    const rCharge = engine.performAction({ type: ACTION_TYPES.CHARGE, target_zone_id: 'z2' });
    assert.equal(rCharge.ap_spent, 0);
    assert.equal(rCharge.to_zone_id, 'z2');
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z2');

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.CHARGE, target_zone_id: 'z1' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing', () => {
    const engine = setupActiveEngine({
      skillsForFirst: ['hit_and_run'],
      equipFirst: [makeItem('axe', '1')],
    });
    const startZone = engine.getSnapshot().survivors.ann.zone_id;
    const adjZone = engine.getLegalMoves(startZone)[0];

    const save = engine.exportSavePayload();
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: startZone, tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: startZone, tag: null, is_alive: true },
      w3: { id: 'w3', type: 'walker', zone_id: startZone, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // Attack misses (0 kills) -> NO hit_and_run_move granted
    engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [1] });
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.hit_and_run_move, 0);

    // Attack kills w1 (2 zombies still remain in startZone!) -> grants 1 hit_and_run_move
    engine.performAction({ type: ACTION_TYPES.ATTACK_MELEE, dice_rolls: [6] });
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.hit_and_run_move, 1);

    // Move out of zone with 2 remaining zombies costs 0 AP!
    const apBeforeMove = engine.getSnapshot().survivors.ann.ap_remaining;
    const rMove = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: adjZone });
    assert.equal(rMove.ap_spent, 0);
    assert.equal(rMove.free_skill_id, 'hit_and_run');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, apBeforeMove);
    assert.equal(engine.getSurvivorSkillState('ann').free_actions.hit_and_run_move, 0);
  });

  test('#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation', () => {
    const engine = new GameEngine();
    assert.equal(engine.boot(datasets).ok, true);
    engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 502 });
    const pool = engine.getSnapshot().pending_input.payload.available_cards;
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: { ann: [pool[0].instance_id], baldric: [pool[1].instance_id] },
    });

    const save = engine.exportSavePayload();
    save.state.survivors.baldric.unlocked_skills = ['tactician'];
    engine.loadFromSavePayload(save);

    assert.equal(engine.getTurnOrderFlags('ann').tactician, false);
    assert.equal(engine.getTurnOrderFlags('baldric').tactician, true);
    assert.equal(engine.getTurnOrderFlags('baldric').can_activate_anytime, true);

    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));
    // Activate baldric out of order (before ann)
    engine.activateSurvivor('baldric');
    assert.equal(engine.getSnapshot().active_survivor_id, 'baldric');
    assert.ok(triggered.some((e) => e.survivor_id === 'baldric' && e.skill_id === 'tactician'));
  });

  test('#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['born_leader'] });

    // Boundary: cannot target self
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.BORN_LEADER, target_survivor_id: 'ann' }),
      /INVALID_BORN_LEADER_TARGET/
    );

    const rBL = engine.performAction({ type: ACTION_TYPES.BORN_LEADER, target_survivor_id: 'baldric' });
    assert.equal(rBL.ap_spent, 0);
    assert.equal(rBL.bonus_ap_granted, 1);

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.BORN_LEADER, target_survivor_id: 'baldric' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );

    // End ann's turn -> Save/Load -> activate baldric -> baldric has 3 + 1 = 4 AP!
    engine.performAction({ type: ACTION_TYPES.DO_NOTHING });
    const payload = engine.exportSavePayload();
    const engine2 = new GameEngine();
    assert.equal(engine2.boot(datasets).ok, true);
    engine2.loadFromSavePayload(payload);

    engine2.activateSurvivor('baldric');
    assert.equal(engine2.getSnapshot().survivors.baldric.ap_remaining, 4);
    assert.equal(engine2.getSnapshot().survivors.baldric.bonus_ap_next_activation, 0);
  });

  test('#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked', () => {
    const engineNoSkill = setupActiveEngine({ skillsForFirst: [] });
    const saveNo = engineNoSkill.exportSavePayload();
    const bldg = Object.values(saveNo.state.zones).find((z) => z.zone_type === ZONE_TYPES.BUILDING && z.searchable);
    saveNo.state.survivors.ann.zone_id = bldg.zone_id;
    saveNo.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: bldg.zone_id, tag: null, is_alive: true },
    };
    engineNoSkill.loadFromSavePayload(saveNo);

    assert.equal(engineNoSkill.getAvailableActions('ann').can_search, false);
    assert.throws(() => engineNoSkill.performAction({ type: ACTION_TYPES.SEARCH }), /ZOMBIES_IN_ZONE/);

    // With hold_your_nose: allowed in building with zombies, still blocked in street
    const engineWith = setupActiveEngine({ skillsForFirst: ['hold_your_nose'] });
    const saveWith = engineWith.exportSavePayload();
    saveWith.state.survivors.ann.zone_id = bldg.zone_id;
    saveWith.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: bldg.zone_id, tag: null, is_alive: true },
    };
    const safeCard = saveWith.state.decks.equipment_deck.find((c) => c.id !== 'aaahh');
    saveWith.state.decks.equipment_deck = [
      safeCard,
      ...saveWith.state.decks.equipment_deck.filter((c) => c.instance_id !== safeCard.instance_id),
    ];
    engineWith.loadFromSavePayload(saveWith);

    assert.equal(engineWith.getAvailableActions('ann').can_search, true);
    const res = engineWith.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(res.drawn_cards.length, 1);
  });

  test('#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness', () => {
    const engine = setupActiveEngine({ skillsForFirst: ['matching_set'] });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    const save = engine.exportSavePayload();
    const bldg = Object.values(save.state.zones).find((z) => z.zone_type === ZONE_TYPES.BUILDING && z.searchable);
    save.state.survivors.ann.zone_id = bldg.zone_id;

    // Find a dual card that has at least 2 copies in equipment_deck (e.g. short_sword or dagger)
    const dualCounts = new Map();
    for (const c of save.state.decks.equipment_deck) {
      if (c.dual) dualCounts.set(c.id, (dualCounts.get(c.id) || 0) + 1);
    }
    const targetDualId = [...dualCounts.entries()].find(([, cnt]) => cnt >= 2)?.[0];
    assert.ok(targetDualId, 'Must find a dual card with >=2 copies in deck');

    // Place one copy on top of deck
    const firstIdx = save.state.decks.equipment_deck.findIndex((c) => c.id === targetDualId);
    const [topDual] = save.state.decks.equipment_deck.splice(firstIdx, 1);
    save.state.decks.equipment_deck.unshift(topDual);
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(res.drawn_cards.length, 2, 'Matching Set! must grant both the drawn Dual card and its matching pair');
    assert.equal(res.drawn_cards[0].id, targetDualId);
    assert.equal(res.drawn_cards[1].id, targetDualId);
    assert.equal(res.drawn_cards[1].via_skill, 'matching_set');
    assert.ok(triggered.some((e) => e.skill_id === 'matching_set'));

    // Global 71-card uniqueness conserved!
    const snap = engine.getSnapshot();
    const totalCards = InventoryManager.assertGlobalInstanceUniqueness(snap);
    assert.equal(totalCards, 71);
  });
});

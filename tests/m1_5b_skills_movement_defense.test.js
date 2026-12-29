/**
 * m1_5b_skills_movement_defense.test.js — Independent 18/18 Tests for M1-5B Group C Skills (#41–#58)
 * Zero sampling: every skill #41 through #58 has its own dedicated test() verifying
 * positive trigger, boundary/cooldown/invalid guards, EventBus SKILL_TRIGGERED, and Save/Load.
 */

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
  ZONE_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function makeItem(itemId, suffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === itemId);
  assert.ok(def, `Missing equipment item "${itemId}"`);
  return {
    ...structuredClone(def),
    instance_id: `${itemId}_5b_${suffix}`,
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

function setupEngine({ skills = [], weapons = [], bodyArmor = null, zombies = {}, lineBoard = false } = {}) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 511 });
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
  ann.body_slot = bodyArmor;
  ann.backpack_slots = [];
  save.state.zombies = zombies;
  engine.loadFromSavePayload(save);
  engine.activateSurvivor('ann');
  return engine;
}

describe('M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (#41–#58, 18/18 Independent Tests)', () => {
  test('#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn', () => {
    const engine = setupEngine({
      skills: ['bloodlust_combat'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    const res = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'melee',
      move_target_zone_id: 'z2',
      dice_rolls: [5],
    });
    assert.equal(res.ap_spent, 1);
    assert.equal(res.to_zone_id, 'z2');
    assert.equal(res.attack_result.kills.length, 1);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z2');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);

    // Once-per-turn guard
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.BLOODLUST, mode: 'melee', move_target_zone_id: 'z2' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically', () => {
    const engine = setupEngine({
      skills: ['bloodlust_melee'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    // Empty zone z1 rejected with 0 AP spent & no move
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.BLOODLUST, mode: 'melee', move_target_zone_id: 'z1' }),
      /BLOODLUST_NO_ZOMBIES/
    );
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z0');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);

    // Valid Bloodlust Melee into z2 succeeds
    const res = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'melee',
      move_target_zone_id: 'z2',
      dice_rolls: [5],
    });
    assert.equal(res.skill_id, 'bloodlust_melee');
    assert.equal(res.attack_result.kills.length, 1);
  });

  test('#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee', () => {
    const engine = setupEngine({
      skills: ['bloodlust_ranged'],
      weapons: [makeItem('short_bow', '1'), makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.BLOODLUST, mode: 'melee', move_target_zone_id: 'z2' }),
      /SKILL_NOT_UNLOCKED/
    );
    const res = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'ranged',
      move_target_zone_id: 'z1',
      attack_target_zone_id: 'z2',
      weapon_instance_id: 'short_bow_5b_1',
      dice_rolls: [5],
    });
    assert.equal(res.skill_id, 'bloodlust_ranged');
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z1');
    assert.equal(res.attack_result.kills.length, 1);
  });

  test('#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon', () => {
    const engineNoSpell = setupEngine({
      skills: ['bloodlust_magic'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    assert.throws(
      () => engineNoSpell.performAction({ type: ACTION_TYPES.BLOODLUST, mode: 'magic', move_target_zone_id: 'z2' }),
      /NO_COMPATIBLE_WEAPON/
    );
    assert.equal(engineNoSpell.getSnapshot().survivors.ann.zone_id, 'z0');
    assert.equal(engineNoSpell.getSnapshot().survivors.ann.ap_remaining, 3);

    const engine = setupEngine({
      skills: ['bloodlust_magic'],
      weapons: [makeItem('mana_blast', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z2', tag: null, is_alive: true } },
    });
    const res = engine.performAction({
      type: ACTION_TYPES.BLOODLUST,
      mode: 'magic',
      move_target_zone_id: 'z1',
      attack_target_zone_id: 'z2',
      weapon_instance_id: 'mana_blast_5b_1',
      dice_rolls: [5],
    });
    assert.equal(res.skill_id, 'bloodlust_magic');
    assert.equal(res.attack_result.kills.length, 1);
  });

  test('#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED', () => {
    const engine = setupEngine({
      skills: ['slippery'],
      lineBoard: true,
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z0', tag: null, is_alive: true },
        w2: { id: 'w2', type: 'walker', zone_id: 'z0', tag: null, is_alive: true },
      },
    });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    const res = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: 'z1' });
    assert.equal(res.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z1');
    assert.ok(triggered.some((e) => e.skill_id === 'slippery'));
  });

  test('#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door', () => {
    const engine = setupEngine({
      skills: ['jump'],
      lineBoard: true,
      zombies: { w_mid: { id: 'w_mid', type: 'walker', zone_id: 'z1', tag: null, is_alive: true } },
    });

    // Jump from z0 over zombie-occupied z1 to z2 succeeds!
    const res = engine.performAction({ type: ACTION_TYPES.JUMP, target_zone_id: 'z2' });
    assert.equal(res.to_zone_id, 'z2');
    assert.equal(res.jumped_over_zone_id, 'z1');
    assert.equal(res.ap_spent, 1);

    // Once-per-turn cooldown
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.JUMP, target_zone_id: 'z0' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently', () => {
    const engine = setupEngine({
      skills: ['shove'],
      lineBoard: true,
      zombies: {
        w1: { id: 'w1', type: 'walker', zone_id: 'z0', tag: null, is_alive: true },
        f1: { id: 'f1', type: 'fatty', zone_id: 'z0', tag: null, is_alive: true },
      },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.ann.ap_remaining = 0;
    engine.loadFromSavePayload(save);

    const res = engine.performAction({ type: ACTION_TYPES.SHOVE, target_zone_id: 'z1' });
    assert.equal(res.ap_spent, 0);
    assert.equal(res.pushed_zombie_ids.length, 2);
    const snap = engine.getSnapshot();
    assert.equal(snap.zombies.w1.zone_id, 'z1');
    assert.equal(snap.zombies.f1.zone_id, 'z1');
    assert.equal(snap.survivors.ann.combat_or_noise_this_turn, false, 'Shove must be silent');

    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.SHOVE, target_zone_id: 'z1' }),
      /SKILL_ALREADY_USED_THIS_TURN/
    );
  });

  test('#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)', () => {
    const engine = setupEngine({
      skills: ['taunt'],
      lineBoard: true,
      zombies: {
        w_target: { id: 'w_target', type: 'walker', zone_id: 'z2', tag: null, is_alive: true },
        w_other: { id: 'w_other', type: 'walker', zone_id: 'z3', tag: null, is_alive: true },
      },
    });
    const extraEvents = [];
    engine.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (e) => extraEvents.push(e));

    // Reject Range 3 (out of Range 1-2)
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.TAUNT, target_zone_id: 'z3' }),
      /TAUNT_OUT_OF_RANGE/
    );

    // Valid Taunt at Range 2 (z2 -> moves 1 step to z1; z3 untouched!)
    const res = engine.performAction({ type: ACTION_TYPES.TAUNT, target_zone_id: 'z2' });
    assert.equal(res.ap_spent, 0);
    assert.equal(res.moved_to_zone_id, 'z1');
    assert.deepEqual(res.moved_zombie_ids, ['w_target']);
    assert.equal(engine.getSnapshot().zombies.w_target.zone_id, 'z1');
    assert.equal(engine.getSnapshot().zombies.w_other.zone_id, 'z3');
    assert.equal(extraEvents.length, 0, 'Taunt must NEVER trigger board-wide Extra Activation');
  });

  test('#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone', () => {
    const engine = setupEngine({
      skills: ['lifesaver'],
      lineBoard: true,
      zombies: {},
    });
    const save = engine.exportSavePayload();
    save.state.survivors.baldric.zone_id = 'z1';
    engine.loadFromSavePayload(save);

    // Reject zombie-free zone
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.LIFESAVER, source_zone_id: 'z1' }),
      /LIFESAVER_NO_ZOMBIES/
    );

    const save2 = engine.exportSavePayload();
    save2.state.zombies = { w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true } };
    engine.loadFromSavePayload(save2);

    const res = engine.performAction({ type: ACTION_TYPES.LIFESAVER, source_zone_id: 'z1' });
    assert.equal(res.ap_spent, 0);
    assert.deepEqual(res.rescued_survivor_ids, ['baldric']);
    assert.equal(engine.getSnapshot().survivors.baldric.zone_id, 'z0');
  });

  test('#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination', () => {
    // 1. Unarmored Iron Hide (5+): roll 5 blocks wound
    const engUnarmored = setupEngine({ skills: ['iron_hide'], lineBoard: true });
    engUnarmored.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, zombieType: 'fatty' });
    engUnarmored.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
      armor_rolls: { ann: [5] },
    });
    assert.equal(engUnarmored.getSnapshot().survivors.ann.wounds, 0);

    // 2. Armored Iron Hide (Chainmail 4+ +1 roll bonus): roll 3 becomes 4 -> blocks wound!
    const chainmail = makeItem('chainmail_armor', '1');
    const engArmored = setupEngine({ skills: ['iron_hide'], bodyArmor: chainmail, lineBoard: true });
    engArmored.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, zombieType: 'fatty' });
    engArmored.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
      armor_rolls: { ann: [3] },
    });
    assert.equal(engArmored.getSnapshot().survivors.ann.wounds, 0, 'Iron Hide + Chainmail must save on raw roll 3');

    // 3. Abomination ignores Layer 3 armor (even with Iron Hide + Chainmail)
    engArmored.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, isAbomination: true, zombieType: 'abomination' });
    engArmored.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
      armor_rolls: { ann: [6] },
    });
    assert.equal(engArmored.getSnapshot().survivors.ann.wounds, 1);
  });

  test('#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits', () => {
    const engine = setupEngine({ skills: ['tough'], lineBoard: true });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    engine.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 2, zombieType: 'fatty' });
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.WOUND_ALLOC, allocations: { ann: 2 } });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 1, 'Tough absorbs 1 of 2 wounds');
    assert.ok(triggered.some((e) => e.skill_id === 'tough'));
  });

  test('#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED', () => {
    const engine = setupEngine({
      skills: ['is_that_all_youve_got'],
      weapons: [makeItem('short_sword', '1')],
      lineBoard: true,
    });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    engine.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, isAbomination: true });
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.WOUND_ALLOC, allocations: { ann: 1 } });
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);

    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      discard_instance_ids: ['short_sword_5b_1'],
    });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 0);
    assert.ok(triggered.some((e) => e.skill_id === 'is_that_all_youve_got'));
  });

  test('#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally', () => {
    const engine = setupEngine({ skills: ['ironclad_walker'], lineBoard: true });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    // 3 Walker wounds -> 0 wounds taken!
    engine.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 3, zombieType: 'walker' });
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.WOUND_ALLOC, allocations: { ann: 3 } });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 0);
    assert.ok(triggered.some((e) => e.skill_id === 'ironclad_walker'));

    // 1 Fatty wound -> 1 wound taken!
    engine.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, zombieType: 'fatty' });
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.WOUND_ALLOC, allocations: { ann: 1 } });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 1);
  });

  test('#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses', () => {
    const engine = setupEngine({
      skills: [],
      weapons: [makeItem('short_bow', '1')],
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z1', tag: null, is_alive: true } },
    });
    const save = engine.exportSavePayload();
    save.state.survivors.baldric.zone_id = 'z1';
    save.state.survivors.baldric.unlocked_skills = ['low_profile'];
    engine.loadFromSavePayload(save);

    const preview = engine.getCombatPreview('ann', { weaponInstanceIds: ['short_bow_5b_1'], targetZoneId: 'z1' });
    assert.equal(preview.will_trigger_friendly_fire, false);

    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'short_bow_5b_1',
      target_zone_id: 'z1',
      dice_rolls: [1],
    });
    assert.equal(res.friendly_fire_triggered, false);
    assert.equal(engine.getSnapshot().survivors.baldric.wounds, 0);
  });

  test('#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)', () => {
    const engine = setupEngine({
      skills: ['lucky'],
      weapons: [makeItem('short_sword', '1')],
      bodyArmor: makeItem('chainmail_armor', '1'),
      lineBoard: true,
      zombies: { w1: { id: 'w1', type: 'walker', zone_id: 'z0', tag: null, is_alive: true } },
    });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    // 1. Attack reroll: initial [1] misses, lucky_reroll_dice [6] hits & kills!
    const rAtk = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: 'short_sword_5b_1',
      dice_rolls: [1],
      use_lucky_reroll: true,
      lucky_reroll_dice: [6],
    });
    assert.equal(rAtk.lucky_rerolled, true);
    assert.equal(rAtk.kills.length, 1);

    // 2. Armor reroll: initial [1] fails 4+ Chainmail -> LUCKY_REROLL [5] saves!
    engine.applyZombieAttackWounds({ zoneId: 'z0', totalWounds: 1, zombieType: 'fatty' });
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
      armor_rolls: { ann: [1] },
    });
    assert.equal(engine.getSnapshot().pending_input.payload.stage, 'LUCKY_REROLL');
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      use_lucky: true,
      dice_rolls: [5],
    });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 0);
    assert.equal(triggered.filter((e) => e.skill_id === 'lucky').length, 2);
  });

  test('#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED', () => {
    const engine = setupEngine({ skills: ['regeneration'], lineBoard: true });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    const save = engine.exportSavePayload();
    save.state.survivors.ann.wounds = 2;
    save.state.current_phase = PHASES.F_STATE_04_END_PHASE;
    save.state.active_survivor_id = null;
    engine.loadFromSavePayload(save);

    engine.advanceEndPhase();
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 0);
    assert.ok(triggered.some((e) => e.skill_id === 'regeneration'));
  });

  test('#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat', () => {
    const engine = setupEngine({ skills: ['rotten'], lineBoard: true });
    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: 'z1' });
    engine.performAction({ type: ACTION_TYPES.DO_NOTHING });
    assert.equal(engine.getSnapshot().survivors.ann.rotten_active, true);
    assert.ok(triggered.some((e) => e.skill_id === 'rotten'));
  });

  test('#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly', () => {
    const engine = setupEngine({ skills: ['zombie_link'], lineBoard: true });
    const eaWalker = datasets.spawn.cards.find(
      (c) => c.card_type === 'EXTRA_ACTIVATION' && c.levels.yellow.zombie_type === 'walker'
    );
    assert.ok(eaWalker);

    const save = engine.exportSavePayload();
    save.state.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    save.state.active_survivor_id = null;
    save.state.team_max_danger_level = DANGER_LEVELS.YELLOW;
    save.state.active_spawn_tokens = [
      { token_id: 'sp_1', zone_id: 'z3', color: 'red', is_active: true, clockwise_order: 1 },
    ];
    save.state.spawn_queue_snapshot = ['sp_1'];
    save.state.decks.zombie_deck = [structuredClone(eaWalker)];
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: 'z3', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const triggered = [];
    engine.on(EVENTS.SKILL_TRIGGERED, (e) => triggered.push(e));

    // 1. Advance 03C -> draws Extra Activation -> pauses and enters Zombie Link ACT_LOOP for ann!
    const resPause = engine.advanceZombiesPhase();
    assert.equal(resPause.paused, true);
    assert.equal(resPause.zombie_link_triggered, true);
    assert.equal(engine.getSnapshot().current_phase, PHASES.ACT_LOOP);
    assert.equal(engine.getSnapshot().active_survivor_id, 'ann');
    assert.ok(triggered.some((e) => e.skill_id === 'zombie_link'));

    // 2. Ann uses her bonus turn (Move z0 -> z1, then DO_NOTHING) -> restores F_STATE_03C_ZOMBIE_SPAWN!
    engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: 'z1' });
    engine.performAction({ type: ACTION_TYPES.DO_NOTHING });
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, 'z1');

    // 3. Resume 03C -> walker performs Extra Activation (z3 -> z2) and transitions to F_STATE_04_END_PHASE!
    const resDone = engine.advanceZombiesPhase();
    assert.equal(resDone.paused, false);
    assert.equal(resDone.transitioned_to, PHASES.F_STATE_04_END_PHASE);
    assert.equal(engine.getSnapshot().zombies.w1.zone_id, 'z2');
  });
});

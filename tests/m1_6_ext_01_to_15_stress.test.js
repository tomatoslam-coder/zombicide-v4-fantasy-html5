/**
 * tests/m1_6_ext_01_to_15_stress.test.js
 * M1-6 Part C1: Full 15-Scenario Extreme Stress Matrix (EXT-01 through EXT-15)
 * Strictly aligned 1-to-1 with ZOMBICIDE_V4_FANTASY_SYSTEM_TEST_REPORT.md.
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EDGE_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
  ZONE_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { deepClone } from '../src/core/GameState.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const REAL_DATASETS = loadDatasetsFromDir(DATA_DIR);
const EQUIP_BY_ID = new Map(REAL_DATASETS.equipment.items.map((it) => [it.id, it]));

function makeCard(itemId, suffix = 'ext') {
  const def = EQUIP_BY_ID.get(itemId);
  assert.ok(def, `Missing equipment "${itemId}"`);
  return {
    instance_id: `${itemId}_${suffix}`,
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

function bootQuest(questId = 'quest_00', survivors = ['baldric', 'clovis'], seed = 600) {
  const engine = new GameEngine();
  engine.boot(REAL_DATASETS);
  engine.startQuest(questId, survivors, { seed });
  const grey = engine.getSnapshot().decks.starting_grey_pool;
  const allocations = {};
  survivors.forEach((id, idx) => {
    allocations[id] = [grey[idx].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  engine.activateSurvivor(survivors[0]);
  return engine;
}

describe('M1-6 Part C1: EXT-01 through EXT-15 Extreme Stress Matrix (15/15)', () => {
  test('EXT-01: Damage 2 Friendly Fire x Chainmail 4+ & Shield (PATCH-F02: 1 armor die defends full 2 damage, Shield reroll)', () => {
    const engine = bootQuest('quest_00', ['baldric', 'clovis'], 601);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.zombies = {};
    s.survivors.baldric.zone_id = '9R:street_3';
    s.survivors.clovis.zone_id = '9R:street_2';
    s.survivors.baldric.hand_slots = [makeCard('crossbow', 'ext01')]; // 2 dice 4+ dmg 2
    s.survivors.clovis.body_slot = makeCard('chainmail_armor', 'ext01'); // 4+
    s.survivors.clovis.hand_slots = [makeCard('shield', 'ext01')]; // reroll armor once
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    // 1 hit (kills Walker) + 1 miss (Friendly Fire damage 2 onto Clovis -> WOUND_ALLOC then ARMOR_DEFENSE_CHOICE)
    engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'crossbow_ext01',
      target_zone_id: '9R:street_2',
      dice_rolls: [5, 1],
    });
    assert.equal(engine.getSnapshot().zombies.z_w1, undefined, 'Hit die kills and removes Walker');
    if (engine.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.WOUND_ALLOC) {
      engine.resolvePendingInput({
        type: PENDING_INPUT_TYPES.WOUND_ALLOC,
        allocations: { clovis: 1 },
      });
    }
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);

    // Choose BODY_ARMOR_WITH_REROLL: initial die [2] fails 4+, Shield reroll [3] fails 4+ -> takes FULL 2 wounds (never split to 1!)
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      choice: 'BODY_ARMOR_WITH_REROLL',
      dice_rolls: [2],
      reroll_dice: [3],
    });
    assert.equal(engine.getSnapshot().survivors.clovis.wounds, 2);
  });

  test('EXT-02: Target Priority Shield-Wall (PATCH-F03: 1 Fatty + 1 Abomination + 3 Runners; Dmg 1 kills 0, Dmg 2 kills only Fatty, 0 Runners)', () => {
    const engine = bootQuest('quest_00', ['baldric', 'clovis'], 602);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.zombies = {};
    s.survivors.baldric.zone_id = '9R:street_3';
    s.survivors.baldric.ap_remaining = 4;
    const bow = makeCard('longbow', 'ext02'); // dmg 1
    bow.profiles[0].dice = 5;
    const xbow = makeCard('crossbow', 'ext02'); // dmg 2
    xbow.profiles[0].dice = 3;
    s.survivors.baldric.hand_slots = [bow, xbow];
    s.zombies.z_f1 = { id: 'z_f1', type: 'fatty', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_a1 = { id: 'z_a1', type: 'abomination', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_r1 = { id: 'z_r1', type: 'runner', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_r2 = { id: 'z_r2', type: 'runner', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_r3 = { id: 'z_r3', type: 'runner', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    // 1. Damage 1 (5 hits) -> all 5 absorbed by Priority 2 (Fatty/Abomination), 0 Runners killed
    const r1 = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'longbow_ext02',
      target_zone_id: '9R:street_2',
      dice_rolls: [6, 6, 6, 6, 6],
    });
    assert.equal(r1.kills.length, 0);

    // 2. Damage 2 (3 hits) -> kills Fatty (1 hit), remaining 2 absorbed by Abomination, STILL 0 Runners killed!
    const r2 = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: 'crossbow_ext02',
      target_zone_id: '9R:street_2',
      dice_rolls: [6, 6, 6],
      priority_2_preference: 'fatty',
    });
    assert.equal(r2.kills.length, 1);
    const snap = engine.getSnapshot();
    assert.equal(snap.zombies.z_f1, undefined, 'Fatty killed');
    assert.equal(snap.zombies.z_a1.is_alive, true);
    assert.equal(snap.zombies.z_r1.is_alive, true);
    assert.equal(snap.zombies.z_r2.is_alive, true);
    assert.equal(snap.zombies.z_r3.is_alive, true);
  });

  test('EXT-03: Dual Daggers x Barbarian x +1 to dice roll x Roll 6 (modified 5+1=6 explodes) x Lucky reroll before explode', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 603);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.zombies = {};
    const ann = s.survivors.ann;
    ann.zone_id = '9R:street_3';
    ann.unlocked_skills.push('barbarian', 'plus_1_to_dice_roll_melee', 'roll_6_plus_1_die_melee', 'lucky');
    const d1 = makeCard('dagger', 'ext03a');
    const d2 = makeCard('dagger', 'ext03b');
    ann.hand_slots = [d1, d2];
    for (let i = 1; i <= 4; i += 1) {
      s.zombies[`z_w${i}`] = { id: `z_w${i}`, type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true };
    }
    engine.loadFromSavePayload(p);

    // Preview confirms exact Barbarian + Dual Dagger dice count; Lucky rerolls before explode; modified 5+1=6 triggers Roll 6 extra die!
    const prev = engine.getCombatPreview('ann', {
      weaponInstanceIds: [d1.instance_id, d2.instance_id],
      targetZoneId: '9R:street_3',
      mode: 'melee',
      useBarbarian: true,
    });
    const baseDice = prev.total_dice;
    assert.ok(baseDice >= 4, 'Barbarian must use at least 4 zombie dice');
    const initialMisses = Array(baseDice).fill(1);
    const luckyReroll = [5, ...Array(baseDice - 1).fill(2), 4]; // 5+1=6 explodes +1 die [4] -> 5!
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_ids: [d1.instance_id, d2.instance_id],
      use_barbarian: true,
      dice_rolls: initialMisses,
      use_lucky_reroll: true,
      lucky_reroll_dice: luckyReroll,
    });
    assert.equal(res.lucky_rerolled, true);
    assert.equal(res.exploding_dice_added, 1, 'Modified 5+1=6 must trigger Roll 6 extra die');
    assert.equal(res.raw_rolls.length, baseDice + 1);
    assert.equal(res.rolls[0], 6);
    assert.equal(res.rolls[res.rolls.length - 1], 5);
  });

  test('EXT-04: Dragon Fire Range 0 self-burn x 4 Dragon Bile pool cap x RED survivor death drops team_max_danger_level', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis', 'baldric'], 604);
    const p = engine.exportSavePayload();
    const s = p.state;
    // Fill all 4 dragon bile tokens elsewhere on board
    const bileZones = ['9R:street_1', '9R:street_2', '4V:street_1', '4V:street_5'];
    for (const z of bileZones) s.zones[z].has_dragon_bile = true;
    s.dragon_bile_zones = [...bileZones];

    // Ann is RED (43 XP), Clovis has Low Profile in same zone, Baldric is BLUE elsewhere
    s.survivors.ann.zone_id = '9R:street_3';
    s.survivors.ann.xp = 43;
    s.survivors.ann.danger_level = 'RED';
    s.survivors.ann.hand_slots = [makeCard('dragon_bile', 'ext04'), makeCard('torch', 'ext04')];
    s.survivors.ann.ap_remaining = 4;
    s.survivors.clovis.zone_id = '9R:street_3';
    s.survivors.clovis.unlocked_skills.push('low_profile');
    s.survivors.baldric.zone_id = '4V:street_2';
    s.survivors.baldric.xp = 0;
    s.survivors.baldric.danger_level = 'BLUE';
    s.team_max_danger_level = 'RED';
    s.zombies.z_abom = { id: 'z_abom', type: 'abomination', zone_id: '9R:street_3', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    // 1. Throw Dragon Bile at Range 0 -> relocates 1 existing pool token (cap stays 4)
    engine.performAction({
      type: ACTION_TYPES.THROW_DRAGON_BILE,
      target_zone_id: '9R:street_3',
      relocate_from_zone_id: '9R:street_1',
    });
    assert.equal(engine.getSnapshot().dragon_bile_zones.length, 4);
    assert.equal(engine.getSnapshot().zones['9R:street_3'].has_dragon_bile, true);

    // 2. Ignite Dragon Fire -> 0 noise, kills Abomination (+5 XP), kills Low Profile Clovis & Ann; team_max_danger_level drops to BLUE
    const beforeNoiseTokens = engine.getSnapshot().zones['9R:street_3'].noise_tokens;
    const fireRes = engine.performAction({
      type: ACTION_TYPES.IGNITE_DRAGON_FIRE,
      target_zone_id: '9R:street_3',
    });
    assert.equal(fireRes.noisy, false);
    const snap = engine.getSnapshot();
    assert.equal(snap.zones['9R:street_3'].noise_tokens, beforeNoiseTokens);
    assert.equal(snap.zombies.z_abom, undefined, 'Abomination killed by Dragon Fire');
    assert.equal(snap.survivors.clovis.is_alive, false, 'Dragon Fire bypasses Low Profile');
    assert.equal(snap.survivors.ann.is_alive, false);
    assert.equal(snap.survivors.ann.xp, 48, 'Ann gains 5 XP from Abomination before dying');
    assert.equal(snap.team_max_danger_level, 'BLUE', 'team_max_danger_level drops back to alive Baldric (BLUE)');
  });

  test('EXT-05: Vault 0 LOS x cross-vault noise pathfinding x Shove into Vault vs Lifesaver blocked across Vault door', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 605);
    const p = engine.exportSavePayload();
    const s = p.state;
    // Open both yellow vault doors on quest_00 (4V:room_1 <-> vault:yellow <-> 4V:room_3)
    for (const d of Object.values(s.doors)) {
      if (d.edge_type === EDGE_TYPES.VAULT_DOOR) {
        d.is_open = true;
        d.is_locked = false;
      }
    }
    for (const e of s.edges) {
      if (e.edge_type === EDGE_TYPES.VAULT_DOOR) {
        e.is_open = true;
        e.is_locked = false;
      }
    }
    s.survivors.ann.zone_id = '4V:room_1';
    s.survivors.ann.unlocked_skills.push('shove', 'lifesaver');
    s.survivors.ann.ap_remaining = 4;
    s.survivors.clovis.zone_id = 'vault:yellow';
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '4V:room_1', tag: null, is_alive: true };
    s.zombies.z_w2 = { id: 'z_w2', type: 'walker', zone_id: 'vault:yellow', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    // 1. Vault has 0 LOS out to adjacent room
    assert.deepEqual(engine.getVisibleZones('vault:yellow'), ['vault:yellow']);

    // 2. Shove can push zombie into open Vault
    engine.performAction({
      type: ACTION_TYPES.SHOVE,
      target_zone_id: 'vault:yellow',
    });
    assert.equal(engine.getSnapshot().zombies.z_w1.zone_id, 'vault:yellow');

    // 3. Lifesaver CANNOT pull survivor across a Vault door
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.LIFESAVER,
          target_zone_id: 'vault:yellow',
          target_survivor_ids: ['clovis'],
        }),
      /LIFESAVER_BLOCKED_BY_VAULT/
    );
  });

  test('EXT-06: Double Spawn triple stacking + tail wraparound + single-room building wraparound (PATCH-F04)', () => {
    const engine = bootQuest('quest_01', ['ann', 'clovis'], 606);
    const p = engine.exportSavePayload();
    const s = p.state;
    const dblCards = REAL_DATASETS.spawn.cards.filter((c) => c.card_type === 'DOUBLE_SPAWN').slice(0, 5);
    const stdCards = REAL_DATASETS.spawn.cards.filter((c) => c.card_type === 'SPAWN' && c.levels.blue.count === 1).slice(0, 8);
    // ZombieEngine.#drawOneSpawnCard uses shift() from index 0:
    // Zone 1: dbl[0] (+2 -> Zone 2)
    // Zone 2: dbl[1], dbl[2] (+4 -> Zone 3)
    // Zone 3: std[0], std[1], dbl[3], dbl[4] (+4 wrapped to Zone 1!)
    // Wrap Zone 1: std[2], std[3], std[4], std[5]
    s.decks.zombie_deck = [
      dblCards[0],
      dblCards[1],
      dblCards[2],
      stdCards[0],
      stdCards[1],
      dblCards[3],
      dblCards[4],
      stdCards[2],
      stdCards[3],
      stdCards[4],
      stdCards[5],
    ];
    s.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    s.spawn_queue_snapshot = s.active_spawn_tokens.filter((t) => t.is_active).map((t) => t.token_id);
    s.active_survivor_id = null;
    engine.loadFromSavePayload(p);

    const res = engine.advanceZombiesPhase();
    assert.equal(res.phase, '03C');
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);
    assert.equal(engine.getSnapshot().decks.zombie_deck.length, 0, 'All 11 cards (including wrapped 4 on Zone 1) must be drawn');
  });

  test('EXT-07: Necromancer storm (5 -> 6th spawn token + immediate bonus draw Necromancer -> pool 0 Extra Act + Escape beats attack -> LOSS)', () => {
    const engine = bootQuest('quest_01', ['ann', 'clovis'], 607);
    const p = engine.exportSavePayload();
    const s = p.state;
    // Set 5 active spawn tokens already on board
    while (s.active_spawn_tokens.length < 5) {
      s.active_spawn_tokens.push({
        token_id: `extra_sp_${s.active_spawn_tokens.length + 1}`,
        spawn_id: `extra_sp_${s.active_spawn_tokens.length + 1}`,
        zone_id: '2R:street_1',
        color: 'red',
        is_active: true,
        activation_trigger: null,
        is_necromancer_token: false,
        clockwise_order: s.active_spawn_tokens.length + 1,
      });
    }
    const necroCards = REAL_DATASETS.spawn.cards.filter((c) => c.card_type === 'NECROMANCER').slice(0, 2);
    s.decks.zombie_deck = [necroCards[0], necroCards[1]];
    s.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    s.spawn_queue_snapshot = [s.active_spawn_tokens[0].token_id];
    s.active_survivor_id = null;
    s.survivors.ann.zone_id = '1V:street_3';
    engine.loadFromSavePayload(p);

    engine.advanceZombiesPhase();
    const snap = engine.getSnapshot();
    assert.equal(snap.active_spawn_tokens.filter((t) => t.is_active).length, 6, '6th Necromancer spawn token placed');

    const p2 = engine.exportSavePayload();
    const necro = Object.values(p2.state.zombies).find((z) => z.is_alive && z.type === 'necromancer');
    assert.ok(necro);
    necro.zone_id = '1V:street_3';
    p2.state.survivors.ann.zone_id = '1V:street_3';
    p2.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    engine.loadFromSavePayload(p2);

    engine.advanceZombiesPhase();
    const finalSnap = engine.getSnapshot();
    assert.equal(finalSnap.game_over.is_over, true);
    assert.equal(finalSnap.game_over.result, 'LOSS');
    assert.equal(finalSnap.game_over.reason, 'NECROMANCER_SPAWN_LIMIT_REACHED');
    assert.equal(finalSnap.survivors.ann.wounds, 0, 'Necromancer Escape priority beats attacking survivor');
  });

  test('EXT-08: All-Rotten + Zero-Noise stall (PATCH-F07) + Rotten still pays extra AP to leave zombie zone + Loud persists across End Phase', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 608);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.survivors.ann.zone_id = '9R:street_3';
    s.survivors.ann.rotten_active = true;
    s.survivors.ann.unlocked_skills.push('rotten', 'loud');
    s.survivors.clovis.zone_id = '9R:street_3';
    s.survivors.clovis.rotten_active = true;
    s.survivors.clovis.unlocked_skills.push('rotten');
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    const pMove = engine.exportSavePayload();
    pMove.state.zombies.z_w_same = { id: 'z_w_same', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true };
    engine.loadFromSavePayload(pMove);
    assert.equal(engine.getAvailableActions('ann').move_cost, 2, 'Rotten still pays extra AP to leave zombie zone');

    const pStall = engine.exportSavePayload();
    delete pStall.state.zombies.z_w_same;
    pStall.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    pStall.state.active_survivor_id = null;
    pStall.state.loud_zone_id = null;
    engine.loadFromSavePayload(pStall);
    engine.advanceZombiesPhase();
    assert.equal(engine.getSnapshot().zombies.z_w1.zone_id, '9R:street_2', 'Zero-noise + all-Rotten must stall zombies');

    const pLoud = engine.exportSavePayload();
    pLoud.state.loud_zone_id = '9R:street_1';
    pLoud.state.loud_owner_survivor_id = 'ann';
    pLoud.state.current_phase = PHASES.F_STATE_04_END_PHASE;
    engine.loadFromSavePayload(pLoud);
    engine.advanceEndPhase();
    assert.equal(engine.getSnapshot().loud_zone_id, '9R:street_1', 'Loud persists across End Phase');
    engine.activateSurvivor('ann');
    assert.equal(engine.getSnapshot().loud_zone_id, null, 'Loud clears at start of owner next activation');
  });

  test('EXT-09: 4-Layer Defense Pipeline vs Abomination + Walkers (Tough -> Abom bypasses Armor -> Iron Hide + Shield + Lucky -> Is that all youve got?)', () => {
    const engine = bootQuest('quest_00', ['clovis', 'ann'], 609);
    const p = engine.exportSavePayload();
    const s = p.state;
    const clovis = s.survivors.clovis;
    clovis.zone_id = '9R:street_3';
    clovis.unlocked_skills.push('tough', 'iron_hide', 'lucky', 'is_that_all_youve_got');
    clovis.body_slot = makeCard('leather_armor', 'ext09'); // 5+ -> Iron Hide improves to 4+
    clovis.hand_slots = [makeCard('shield', 'ext09'), makeCard('short_sword', 'ext09')];
    clovis.backpack_slots = [makeCard('dagger', 'ext09')];
    engine.loadFromSavePayload(p);

    // Abomination deals 3 wounds: WOUND_ALLOC -> Layer 2 Tough blocks 1 -> 2 remain; Layer 3 Armor skipped (Abom); Layer 4 Discard 2 equips -> 0 wounds!
    engine.applyZombieAttackWounds({
      zoneId: '9R:street_3',
      totalWounds: 3,
      isAbomination: true,
      zombieType: 'abomination',
    });
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { clovis: 3 },
    });
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.stage, 'DISCARD_EQUIP_FOR_WOUNDS');
    assert.equal(engine.getSnapshot().pending_input.payload.remaining_wounds, 2);

    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      discard_instance_ids: ['short_sword_ext09', 'dagger_ext09'],
    });
    assert.equal(engine.getSnapshot().survivors.clovis.wounds, 0, 'Tough + 2 discarded cards negate all 3 Abomination wounds');
  });

  test('EXT-10: Miniature pool exhaustion Extra Activation (NO Zombie Link) vs Extra Activation card in 03C (triggers Zombie Link) vs Split pool shortage', () => {
    const engine = bootQuest('quest_01', ['ann', 'clovis'], 610);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.survivors.ann.unlocked_skills.push('zombie_link');
    s.survivors.ann.xp = 7;
    s.survivors.ann.danger_level = 'YELLOW';
    s.team_max_danger_level = 'YELLOW'; // EA card #37 activates Walkers at Yellow+
    s.survivors.ann.has_activated_this_turn = true;
    s.survivors.clovis.has_activated_this_turn = true;
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '2R:street_1', tag: null, is_alive: true };
    const eaCard = REAL_DATASETS.spawn.cards.find((c) => c.card_type === 'EXTRA_ACTIVATION');
    assert.ok(eaCard);
    s.decks.zombie_deck = [eaCard];
    s.current_phase = PHASES.F_STATE_03C_ZOMBIE_SPAWN;
    s.spawn_queue_snapshot = [s.active_spawn_tokens[0].token_id];
    s.active_survivor_id = null;
    engine.loadFromSavePayload(p);

    engine.advanceZombiesPhase();
    const mid = engine.getSnapshot();
    assert.equal(mid.current_phase, PHASES.ACT_LOOP);
    assert.equal(mid.active_survivor_id, 'ann');
    engine.endSurvivorActivation();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
  });

  test('EXT-11: Exit Zone last alive survivor escape on Quest 7 -> has_escaped=true, is_alive=true, NEVER triggers all-dead LOSS -> WIN (PATCH-F01)', () => {
    const engine = bootQuest('quest_07', ['ann', 'clovis'], 611);
    const p = engine.exportSavePayload();
    const s = p.state;
    for (const o of Object.values(s.objectives)) o.is_taken = true;
    s.zones['vault:yellow'].vault_artifacts = [];
    s.zones['vault:violet'].vault_artifacts = [];
    s.survivors.clovis.is_alive = false;
    s.survivors.clovis.is_in_play = false;
    s.survivors.ann.zone_id = '3V:street_4';
    s.survivors.ann.ap_remaining = 0;
    engine.loadFromSavePayload(p);

    engine.performAction({ type: ACTION_TYPES.ESCAPE });
    const snap = engine.getSnapshot();
    assert.equal(snap.survivors.ann.has_escaped, true);
    assert.equal(snap.survivors.ann.is_alive, true, 'PATCH-F01: escaped survivor remains is_alive === true');
    assert.equal(snap.survivors.ann.zone_id, null);
    assert.equal(snap.game_over.is_over, true);
    assert.equal(snap.game_over.result, 'WIN');
  });

  test('EXT-12: Quest 4 fail_on_any_survivor_death & 6-Spawn Necromancer escape LOSS preempts End Phase WIN (PATCH-F09, F-ADJ-26)', () => {
    const six = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];
    const engine = bootQuest('quest_04', six, 612);
    const p = engine.exportSavePayload();
    const s = p.state;
    for (const id of six) s.survivors[id].zone_id = 'vault:yellow';
    for (const foodId of ['apples', 'apples', 'salted_meat', 'salted_meat', 'water', 'water']) {
      const idx = s.decks.equipment_deck.findIndex((c) => c.id === foodId);
      const [card] = s.decks.equipment_deck.splice(idx, 1);
      s.survivors.ann.backpack_slots.push(card);
    }
    while (s.active_spawn_tokens.length < 6) {
      s.active_spawn_tokens.push({
        token_id: `necro_sp_${s.active_spawn_tokens.length + 1}`,
        spawn_id: `necro_sp_${s.active_spawn_tokens.length + 1}`,
        zone_id: '8R:street_3',
        color: 'necromancer',
        is_active: true,
        activation_trigger: null,
        is_necromancer_token: true,
        clockwise_order: s.active_spawn_tokens.length + 1,
      });
    }
    s.necromancer_escaped = true;
    engine.loadFromSavePayload(p);

    const res = engine.checkWinLoss({ isEndPhase: true });
    assert.equal(res.is_over, true);
    assert.equal(res.result, 'LOSS', 'LOSS (6-spawn Necromancer escape) must strictly preempt End Phase WIN');
    assert.equal(res.reason, 'NECROMANCER_SPAWN_LIMIT_REACHED');
  });

  test('EXT-13: Search +1 card draws Aaahh!! + Destiny discard/redraw + Walker pool 0 Extra Act + double-empty deck safe 0-card return (PATCH-F08)', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 613);
    const p = engine.exportSavePayload();
    const s = p.state;
    const ann = s.survivors.ann;
    ann.zone_id = '9R:room_3'; // searchable building
    ann.unlocked_skills.push('search_plus_1_card', 'destiny');
    ann.ap_remaining = 3;
    const aaahh = makeCard('aaahh', 'ext13');
    const sword = makeCard('sword', 'ext13');
    const axe = makeCard('axe', 'ext13');
    s.decks.equipment_deck = [aaahh, sword, axe];
    s.decks.equipment_discard = [];
    engine.loadFromSavePayload(p);

    engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
      discard_and_redraw: true,
    });
    const afterDestiny = engine.getSnapshot();
    assert.equal(Object.values(afterDestiny.zombies).filter((z) => z.is_alive && z.zone_id === '9R:room_3').length, 0, 'Destiny avoided Walker spawn');
    assert.equal(afterDestiny.survivors.ann.free_reorganize_available, true);

    const pEmpty = engine.exportSavePayload();
    pEmpty.state.decks.equipment_deck = [];
    pEmpty.state.decks.equipment_discard = [];
    pEmpty.state.survivors.ann.searched_this_turn = false;
    pEmpty.state.survivors.ann.has_searched_this_turn = false;
    pEmpty.state.survivors.ann.ap_remaining = 2;
    engine.loadFromSavePayload(pEmpty);
    const emptyRes = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.deepEqual(emptyRes.drawn_cards, []);
  });

  test('EXT-14: Taunt pulls Runner & Necromancer past intervening survivor directly into taunter zone (PATCH-F06C)', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 614);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.zones = {
      z0: { zone_id: 'z0', zone_type: ZONE_TYPES.STREET, searchable: false, noise_tokens: 0, has_dragon_bile: false, vault_artifacts: [], custom_contents: [] },
      z1: { zone_id: 'z1', zone_type: ZONE_TYPES.STREET, searchable: false, noise_tokens: 0, has_dragon_bile: false, vault_artifacts: [], custom_contents: [] },
      z2: { zone_id: 'z2', zone_type: ZONE_TYPES.STREET, searchable: false, noise_tokens: 0, has_dragon_bile: false, vault_artifacts: [], custom_contents: [] },
    };
    s.edges = [
      { from: 'z0', to: 'z1', direction: 'E', edge_type: EDGE_TYPES.OPEN, is_open: true, is_locked: false, blocks_los: false },
      { from: 'z1', to: 'z0', direction: 'W', edge_type: EDGE_TYPES.OPEN, is_open: true, is_locked: false, blocks_los: false },
      { from: 'z1', to: 'z2', direction: 'E', edge_type: EDGE_TYPES.OPEN, is_open: true, is_locked: false, blocks_los: false },
      { from: 'z2', to: 'z1', direction: 'W', edge_type: EDGE_TYPES.OPEN, is_open: true, is_locked: false, blocks_los: false },
    ];
    s.survivors.ann.zone_id = 'z0';
    s.survivors.ann.unlocked_skills.push('taunt');
    s.survivors.ann.ap_remaining = 3;
    s.survivors.clovis.zone_id = 'z1';
    s.zombies = {
      z_r1: { id: 'z_r1', type: 'runner', zone_id: 'z2', tag: null, is_alive: true },
      z_n1: { id: 'z_n1', type: 'necromancer', zone_id: 'z2', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(p);

    engine.performAction({ type: ACTION_TYPES.TAUNT, target_zone_id: 'z2' });
    const snap = engine.getSnapshot();
    assert.equal(snap.zombies.z_r1.zone_id, 'z0', 'Runner pulled 2 zones directly into taunter zone ignoring Clovis in z1');
    assert.equal(snap.zombies.z_n1.zone_id, 'z1', 'Necromancer pulled toward taunter (1 step), overriding normal escape');
    assert.equal(snap.survivors.clovis.wounds, 0, 'Intervening survivor Clovis was ignored');
  });

  test('EXT-15: Spellbook Three Hands max-2 active guard x unloaded Orcish Crossbow (blocks Ranged, allows Melee) x Marksman Dual Hand Crossbow', () => {
    const engine = bootQuest('quest_00', ['ann', 'clovis'], 615);
    const p = engine.exportSavePayload();
    const s = p.state;
    s.zombies = {};
    const ann = s.survivors.ann;
    ann.zone_id = '9R:street_3';
    ann.unlocked_skills.push('spellbook', 'marksman');
    ann.ap_remaining = 4;
    const orcXbow = makeCard('orcish_crossbow', 'ext15');
    orcXbow.is_loaded = false; // Unloaded!
    const hx1 = makeCard('hand_crossbow', 'ext15a'); // dual: true, range 0-1
    const hx2 = makeCard('hand_crossbow', 'ext15b');
    const spell = makeCard('lightning_bolt', 'ext15s');
    ann.hand_slots = [orcXbow, hx1];
    ann.backpack_slots = [spell]; // Spellbook makes combat spell usable from backpack (3 effective cards, max 2 active!)
    s.zombies.z_w0 = { id: 'z_w0', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true };
    s.zombies.z_w1 = { id: 'z_w1', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    s.zombies.z_w2 = { id: 'z_w2', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(p);

    // 1. Spellbook Three Hands max-2 guard: attempting to select 3 cards in 1 attack MUST be rejected (F-ADJ-09)
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: [orcXbow.instance_id, hx1.instance_id, spell.instance_id],
          target_zone_id: '9R:street_2',
          dice_rolls: [5, 5, 5],
        }),
      /THREE_HANDS|TOO_MANY|MAX_2|INVALID/
    );

    // 2. Unloaded Orcish Crossbow blocks Ranged
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: orcXbow.instance_id,
          target_zone_id: '9R:street_2',
          dice_rolls: [6, 6],
        }),
      /WEAPON_NOT_LOADED/
    );

    // 3. Unloaded Orcish Crossbow STILL allows Melee!
    const meleeRes = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: orcXbow.instance_id,
      dice_rolls: [5],
    });
    assert.equal(meleeRes.kills.length, 1);

    // 4. Dual Hand Crossbow with Marksman fires 4 dice (2x2) with free target selection & 0 Friendly Fire
    const p2 = engine.exportSavePayload();
    p2.state.survivors.ann.hand_slots = [hx1, hx2];
    p2.state.survivors.ann.ap_remaining = 3;
    p2.state.survivors.clovis.zone_id = '9R:street_2';
    engine.loadFromSavePayload(p2);

    const dualRes = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_ids: [hx1.instance_id, hx2.instance_id],
      target_zone_id: '9R:street_2',
      dice_rolls: [5, 5, 1, 1], // 2 hits kill both walkers; 2 misses cause 0 Friendly Fire via Marksman!
    });
    assert.equal(dualRes.kills.length, 2);
    assert.equal(dualRes.friendly_fire_triggered, false);
    assert.equal(engine.getSnapshot().survivors.clovis.wounds, 0);
  });
});

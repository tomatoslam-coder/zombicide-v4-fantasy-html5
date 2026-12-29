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

function makeItem(id, suffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === id);
  assert.ok(def, `Equipment ${id} must exist in equipment_bp.json`);
  return {
    instance_id: `${id}_m13_${suffix}`,
    id: def.id,
    name: def.name,
    slot_type: def.slot_type,
    card_back: 'STANDARD',
    categories: structuredClone(def.categories || []),
    reload: Boolean(def.reload),
    is_loaded: true,
    dual: Boolean(def.dual),
    can_open_door: Boolean(def.can_open_door),
    open_door_requires_roll: Boolean(def.open_door_requires_roll),
    open_door_noisy: Boolean(def.open_door_noisy),
    attack_noisy: Boolean(def.attack_noisy),
    once_per_turn: Boolean(def.once_per_turn),
    profiles: structuredClone(def.profiles || []),
    armor_value: def.armor_value ?? null,
    keywords: structuredClone(def.keywords || []),
  };
}

function setupActiveGame(questId = 'quest_00', survivors = ['ann', 'baldric']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 909 });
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

describe('M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload', () => {
  test('M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects', () => {
    const engine = setupActiveGame();
    const save = engine.exportSavePayload();
    const bow = makeItem('crossbow', '1'); // Range 1..2
    const hc = makeItem('hand_crossbow', '1');
    hc.is_loaded = false;
    const dagger = makeItem('dagger', 'body');
    save.state.survivors.ann.hand_slots = [bow, hc];
    save.state.survivors.ann.body_slot = dagger; // Ann body_special_equipment -> Three Hands
    save.state.survivors.ann.ap_remaining = 3;
    save.state.survivors.ann.rotten_active = true;
    save.state.zones['9R:street_3'].noise_tokens = 0;
    engine.loadFromSavePayload(save);

    // 1. Out of range (crossbow is Range 1..2; Range 0 same zone is in LOS but < range_min)
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: bow.instance_id,
          target_zone_id: '9R:street_3',
        }),
      /OUT_OF_RANGE/
    );
    // 2. Out of LOS (4V:room_4 behind walls/doors)
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: bow.instance_id,
          target_zone_id: '4V:room_4',
        }),
      /TARGET_NOT_IN_LOS/
    );
    // 3. Unloaded reloadable weapon
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: hc.instance_id,
          target_zone_id: '9R:street_3',
        }),
      /WEAPON_NOT_LOADED/
    );
    // 4. Three Hands > 2 active cards rejected
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: [bow.instance_id, hc.instance_id, dagger.instance_id],
          target_zone_id: '9R:street_3',
        }),
      /THREE_HANDS_LIMIT_EXCEEDED/
    );

    // Verify 100% atomic ZERO state corruption
    const snap = engine.getSnapshot();
    assert.equal(snap.survivors.ann.ap_remaining, 3);
    assert.equal(snap.survivors.ann.rotten_active, true);
    assert.equal(snap.zones['9R:street_3'].noise_tokens, 0);
  });

  test('M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty', () => {
    const engine = setupActiveGame();
    const killedEvents = [];
    engine.on(EVENTS.ZOMBIE_KILLED, (p) => killedEvents.push(p));

    const d1 = makeItem('dagger', '1');
    const d2 = makeItem('dagger', '2');
    const lb1 = makeItem('longbow', '1');
    const lb2 = makeItem('longbow', '2');

    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [d1, d2];
    save.state.survivors.ann.ap_remaining = 4;
    // Place 1 Fatty (hp 2) and 1 Runner (hp 1) in Ann's zone 9R:street_3
    save.state.zombies.m_fatty = { id: 'm_fatty', type: 'fatty', zone_id: '9R:street_3', tag: null, is_alive: true };
    save.state.zombies.m_runner = { id: 'm_runner', type: 'runner', zone_id: '9R:street_3', tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    const poolBefore = engine.getSnapshot().miniature_pool.runner;

    // Dual daggers roll 4 dice (1+1 base + 2 dagger bonus)!
    // 4 hits of Damage 1: can freely target & kill Runner, CANNOT stack 3 remaining Damage 1 hits to kill Fatty!
    const res = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_ids: [d1.instance_id, d2.instance_id],
      target_zone_id: '9R:street_3',
      target_zombie_ids: ['m_runner', 'm_fatty'],
      dice_rolls: [6, 5, 4, 5],
    });
    assert.equal(res.rolls.length, 4);
    assert.equal(res.hits, 4);
    assert.equal(res.kills.length, 1);
    assert.equal(res.kills[0].zombie_id, 'm_runner');

    const after = engine.getSnapshot();
    assert.equal(after.zombies.m_runner, undefined);
    assert.ok(after.zombies.m_fatty, 'Two+ Damage 1 hits MUST NOT stack to kill Fatty (HP 2)');
    assert.equal(after.miniature_pool.runner, poolBefore + 1);
    assert.equal(after.survivors.ann.killed_zombie_this_round, true);
    assert.equal(after.survivors.ann.xp, 1);
    assert.equal(killedEvents.length, 1);

    // Non-dual weapon pair (2x Longbow) MUST be rejected
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.hand_slots = [lb1, lb2];
    engine.loadFromSavePayload(save2);
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: [lb1.instance_id, lb2.instance_id],
          target_zone_id: '9R:street_2',
        }),
      /INVALID_DUAL_WIELD/
    );
  });

  test('M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present', () => {
    const engine = setupActiveGame();

    // Case A: Damage 1 Fireball (Magic, noisy) into [Fatty, Runner, Necromancer] -> Fatty absorbs ALL 3 hits, Runner & Necro UNTOUCHED!
    const fireball = makeItem('fireball', '1');
    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [fireball];
    save.state.survivors.ann.ap_remaining = 3;
    // Clear existing zombies in 9R:street_2 and place Fatty + Runner + Necromancer
    for (const [k, z] of Object.entries(save.state.zombies)) {
      if (z.zone_id === '9R:street_2') delete save.state.zombies[k];
    }
    save.state.zombies.sw_fatty = { id: 'sw_fatty', type: 'fatty', zone_id: '9R:street_2', tag: null, is_alive: true };
    save.state.zombies.sw_runner = { id: 'sw_runner', type: 'runner', zone_id: '9R:street_2', tag: null, is_alive: true };
    save.state.zombies.sw_necro = { id: 'sw_necro', type: 'necromancer', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    const fbRes = engine.performAction({
      type: ACTION_TYPES.ATTACK_MAGIC,
      weapon_instance_id: fireball.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [6, 5, 4], // 3 hits of Damage 1
    });
    assert.equal(fbRes.kills.length, 0);
    assert.equal(fbRes.absorbed_hits, 3);
    assert.ok(engine.getSnapshot().zombies.sw_fatty);
    assert.ok(engine.getSnapshot().zombies.sw_runner, 'Shield-Wall: Runner MUST NOT be hit behind Fatty');
    assert.ok(engine.getSnapshot().zombies.sw_necro, 'Shield-Wall: Necromancer MUST NOT be hit behind Fatty');
    // Magic spell is noisy
    assert.equal(engine.getSnapshot().zones['9R:street_3'].noise_tokens, 1);

    // Case B: Damage 2 Crossbow into [Fatty, Abomination, Runner] -> triggers COMBAT_TACTIC_CHOICE (Priority 2: fatty vs abomination)
    const xbow = makeItem('crossbow', '1');
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.hand_slots = [xbow];
    save2.state.zombies.sw_abom = { id: 'sw_abom', type: 'abomination', zone_id: '9R:street_2', tag: null, is_alive: true };
    engine.loadFromSavePayload(save2);

    const xRes = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: xbow.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [5, 6], // 2 hits of Damage 2
    });
    assert.equal(xRes.paused, true);
    assert.equal(xRes.pending_type, PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE);

    // Player chooses 'fatty' -> kills Fatty with hit 1, then hit 2 is absorbed by Abomination (never skips to Runner!)
    const resolved = engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
      target_type: 'fatty',
    });
    assert.equal(resolved.combat.kills.length, 1);
    assert.equal(resolved.combat.kills[0].zombie_type, 'fatty');
    assert.equal(resolved.combat.absorbed_hits, 1);
    assert.equal(engine.getSnapshot().zombies.sw_fatty, undefined);
    assert.ok(engine.getSnapshot().zombies.sw_abom);
    assert.ok(engine.getSnapshot().zombies.sw_runner, 'Abomination absorbs hit 2, Runner untouched!');
  });

  test('M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)', () => {
    const engine = setupActiveGame();
    const hc1 = makeItem('hand_crossbow', '1');
    const hc2 = makeItem('hand_crossbow', '2');
    const orc = makeItem('orcish_crossbow', '1');

    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [hc1, hc2];
    save.state.survivors.ann.ap_remaining = 4;
    engine.loadFromSavePayload(save);

    // Dual fire consumes both Hand Crossbows
    engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_ids: [hc1.instance_id, hc2.instance_id],
      target_zone_id: '9R:street_2',
      dice_rolls: [4, 4, 4, 4],
    });
    assert.equal(engine.getSnapshot().survivors.ann.hand_slots[0].is_loaded, false);
    assert.equal(engine.getSnapshot().survivors.ann.hand_slots[1].is_loaded, false);

    // Firing again while unloaded rejected
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_ids: [hc1.instance_id, hc2.instance_id],
          target_zone_id: '9R:street_2',
        }),
      /WEAPON_NOT_LOADED/
    );

    // Orcish Crossbow unloaded: Ranged blocked, Melee ALLOWED (F-ADJ-11)
    const save2 = engine.exportSavePayload();
    orc.is_loaded = false;
    save2.state.survivors.ann.hand_slots = [orc];
    save2.state.zombies.orc_w = { id: 'orc_w', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true };
    engine.loadFromSavePayload(save2);

    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ATTACK_RANGED,
          weapon_instance_id: orc.instance_id,
          target_zone_id: '9R:street_2',
        }),
      /WEAPON_NOT_LOADED/
    );
    const meleeRes = engine.performAction({
      type: ACTION_TYPES.ATTACK_MELEE,
      weapon_instance_id: orc.instance_id,
      target_zone_id: '9R:street_3',
      dice_rolls: [5, 2],
    });
    assert.equal(meleeRes.kills.length, 1);
  });
});

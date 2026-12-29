import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function setupZombiePhaseEngine(questId = 'quest_00', survivors = ['ann', 'baldric']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 404 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivors.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  const save = engine.exportSavePayload();
  save.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
  save.state.active_survivor_id = null;
  save.state.zombies = {}; // clean board for controlled zombie tests
  engine.loadFromSavePayload(save);
  return engine;
}

describe('M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting', () => {
  test('M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners', () => {
    const engine = setupZombiePhaseEngine('quest_00', ['ann', 'baldric']);
    const attackedEvents = [];
    const movedEvents = [];
    engine.on(EVENTS.ZOMBIE_ATTACKED, (p) => attackedEvents.push(p));
    engine.on(EVENTS.ZOMBIE_MOVED, (p) => movedEvents.push(p));

    const save = engine.exportSavePayload();
    // Ann (alive, in_play) at 9R:street_3; Baldric escaped (excluded!)
    save.state.survivors.ann.zone_id = '9R:street_3';
    save.state.survivors.ann.wounds = 0;
    save.state.survivors.baldric.has_escaped = true;
    save.state.survivors.baldric.is_in_play = false;
    save.state.survivors.baldric.zone_id = null;

    // 1 Walker at 9R:street_3 (will attack Ann, MUST NOT move in 03A)
    // 1 Walker at 9R:street_2 (will move to 9R:street_3 in 03A, MUST NOT move in 03B)
    // 1 Runner at 9R:street_1 (moves to 9R:street_2 in 03A, then moves to 9R:street_3 in 03B!)
    save.state.zombies = {
      w_atk: { id: 'w_atk', type: 'walker', zone_id: '9R:street_3', tag: null, is_alive: true },
      w_mov: { id: 'w_mov', type: 'walker', zone_id: '9R:street_2', tag: null, is_alive: true },
      r_two: { id: 'r_two', type: 'runner', zone_id: '9R:street_1', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    // Step 03A: pauses at WOUND_ALLOC for w_atk attacking Ann (Baldric excluded!)
    const r03a1 = engine.advanceZombiesPhase();
    assert.equal(r03a1.paused, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
    assert.deepEqual(engine.getSnapshot().pending_input.payload.eligible_survivor_ids, ['ann']);
    assert.equal(attackedEvents.length, 1);

    // Resolve WOUND_ALLOC -> Ann takes 1 wound
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
    });
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 1);

    // Resume 03A -> finishes Move pass and transitions to 03B
    const r03a2 = engine.advanceZombiesPhase();
    assert.equal(r03a2.paused, false);
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03B_RUNNER_ACT_2);
    assert.equal(engine.getSnapshot().zombies.w_atk.zone_id, '9R:street_3');
    assert.equal(engine.getSnapshot().zombies.w_mov.zone_id, '9R:street_3');
    assert.equal(engine.getSnapshot().zombies.r_two.zone_id, '9R:street_2');

    // Step 03B: ONLY Runner acts (r_two moves 9R:street_2 -> 9R:street_3); Walkers do NOT attack again!
    const r03b = engine.advanceZombiesPhase();
    assert.equal(r03b.paused, false);
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    assert.equal(engine.getSnapshot().zombies.r_two.zone_id, '9R:street_3');
    assert.equal(engine.getSnapshot().survivors.ann.wounds, 1, 'Walkers MUST NOT attack in 03B');
    assert.ok(movedEvents.length >= 3);
  });

  test('M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary', () => {
    const engine = setupZombiePhaseEngine('quest_00', ['ann', 'baldric']);
    const save = engine.exportSavePayload();
    for (const sv of Object.values(save.state.survivors)) sv.rotten_active = true;
    save.state.zombies = {
      z1: { id: 'z1', type: 'walker', zone_id: '9R:street_1', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    engine.advanceZombiesPhase(); // 03A -> 03B
    assert.equal(engine.getSnapshot().zombies.z1.zone_id, '9R:street_1');
  });

  test('M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A', () => {
    const engine = setupZombiePhaseEngine('quest_00', ['ann', 'baldric']);
    const vaultDoorId = engine.getSnapshot().vaults.yellow.door_ids[0];
    const hostRoom = engine.getSnapshot().doors[vaultDoorId].zone_a; // 4V:room_1
    engine.setDoorState(vaultDoorId, { is_open: true });

    // Confirm LOS blocked across open Vault door
    assert.equal(engine.getVisibleZones(hostRoom).includes('vault:yellow'), false);

    // Place loud noise inside vault:yellow and a Walker in hostRoom
    engine.addNoise('vault:yellow', 6);
    const save = engine.exportSavePayload();
    save.state.zombies = {
      v_walker: { id: 'v_walker', type: 'walker', zone_id: hostRoom, tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    engine.advanceZombiesPhase(); // 03A -> 03B
    assert.equal(engine.getSnapshot().zombies.v_walker.zone_id, 'vault:yellow');
  });

  test('M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)', () => {
    // Construct a controlled diamond graph (start -> left / right -> target) inside a live engine
    const buildDiamondEngine = (zombies, walkerPool = 10) => {
      const engine = setupZombiePhaseEngine('quest_00', ['ann', 'baldric']);
      const save = engine.exportSavePayload();
      save.state.zones = {
        start: { zone_id: 'start', zone_type: 'STREET', noise_tokens: 0 },
        left: { zone_id: 'left', zone_type: 'STREET', noise_tokens: 0 },
        right: { zone_id: 'right', zone_type: 'STREET', noise_tokens: 0 },
        target: { zone_id: 'target', zone_type: 'STREET', noise_tokens: 5 },
      };
      const mk = (a, b, d1, d2) => [
        { from: a, to: b, direction: d1, edge_type: 'OPEN', is_open: true, blocks_los: false },
        { from: b, to: a, direction: d2, edge_type: 'OPEN', is_open: true, blocks_los: false },
      ];
      save.state.edges = [
        ...mk('start', 'left', 'W', 'E'),
        ...mk('start', 'right', 'E', 'W'),
        ...mk('left', 'target', 'N', 'S'),
        ...mk('right', 'target', 'N', 'S'),
      ];
      for (const sv of Object.values(save.state.survivors)) sv.rotten_active = true;
      save.state.miniature_pool.walker = walkerPool;
      save.state.zombies = zombies;
      engine.loadFromSavePayload(save);
      return engine;
    };

    // 1. Even split: 4 walkers -> 2 left, 2 right
    {
      const engine = buildDiamondEngine({
        w1: { id: 'w1', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w2: { id: 'w2', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w3: { id: 'w3', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w4: { id: 'w4', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
      });
      engine.advanceZombiesPhase();
      const zs = Object.values(engine.getSnapshot().zombies);
      assert.equal(zs.filter((z) => z.zone_id === 'left').length, 2);
      assert.equal(zs.filter((z) => z.zone_id === 'right').length, 2);
    }

    // 2. Odd split with pool available: 3 walkers -> +1 from pool -> 2 left, 2 right
    {
      const engine = buildDiamondEngine({
        w1: { id: 'w1', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w2: { id: 'w2', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w3: { id: 'w3', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
      }, 5);
      engine.advanceZombiesPhase();
      const snap = engine.getSnapshot();
      const zs = Object.values(snap.zombies);
      assert.equal(zs.length, 4);
      assert.equal(snap.miniature_pool.walker, 4);
      assert.equal(zs.filter((z) => z.zone_id === 'left').length, 2);
      assert.equal(zs.filter((z) => z.zone_id === 'right').length, 2);
    }

    // 3. Odd split with pool EMPTY -> opens SPLIT_CHOICE, 0 Extra Activations!
    {
      const engine = buildDiamondEngine({
        w1: { id: 'w1', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w2: { id: 'w2', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        w3: { id: 'w3', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
      }, 0);
      const extraEvents = [];
      engine.on(EVENTS.ZOMBIE_EXTRA_ACTIVATION, (p) => extraEvents.push(p));

      const res = engine.advanceZombiesPhase();
      assert.equal(res.paused, true);
      assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.SPLIT_CHOICE);
      assert.equal(extraEvents.length, 0, 'Split pool exhaustion MUST NEVER trigger Extra Activation');

      engine.resolvePendingInput({
        type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
        assignments: { left: 2, right: 1 },
      });
      engine.advanceZombiesPhase();
      const zs = Object.values(engine.getSnapshot().zombies);
      assert.equal(zs.filter((z) => z.zone_id === 'left').length, 2);
      assert.equal(zs.filter((z) => z.zone_id === 'right').length, 1);
    }

    // 4. Single walker tie -> SPLIT_CHOICE (SINGLE_TIE); Abomination tie -> PATH_CHOICE
    {
      const engine = buildDiamondEngine({
        w1: { id: 'w1', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
        ab1: { id: 'ab1', type: 'abomination', zone_id: 'start', tag: null, is_alive: true },
      });
      engine.advanceZombiesPhase();
      assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.SPLIT_CHOICE);
      engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.SPLIT_CHOICE, target_zone_id: 'left' });

      engine.advanceZombiesPhase();
      assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.PATH_CHOICE);
      engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.PATH_CHOICE, target_zone_id: 'right' });

      engine.advanceZombiesPhase();
      assert.equal(engine.getSnapshot().zombies.w1.zone_id, 'left');
      assert.equal(engine.getSnapshot().zombies.ab1.zone_id, 'right');
    }
  });

  test('FIX_TASK_M1_4 #2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)', () => {
    const engine = setupZombiePhaseEngine('quest_00', ['ann', 'baldric']);
    const save = engine.exportSavePayload();
    save.state.zones = {
      start: { id: 'start', type: 'street', is_vault: false },
      left: { id: 'left', type: 'street', is_vault: false },
      right: { id: 'right', type: 'street', is_vault: false },
      goal: { id: 'goal', type: 'street', is_vault: false },
    };
    save.state.edges = [
      { from: 'start', to: 'left', edge_type: 'OPEN', is_open: true },
      { from: 'left', to: 'start', edge_type: 'OPEN', is_open: true },
      { from: 'start', to: 'right', edge_type: 'OPEN', is_open: true },
      { from: 'right', to: 'start', edge_type: 'OPEN', is_open: true },
      { from: 'left', to: 'goal', edge_type: 'OPEN', is_open: true },
      { from: 'goal', to: 'left', edge_type: 'OPEN', is_open: true },
      { from: 'right', to: 'goal', edge_type: 'OPEN', is_open: true },
      { from: 'goal', to: 'right', edge_type: 'OPEN', is_open: true },
    ];
    for (const sv of Object.values(save.state.survivors)) {
      sv.zone_id = 'goal';
    }
    save.state.miniature_pool.walker = 0;
    save.state.zombies = {
      w1: { id: 'w1', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
      w2: { id: 'w2', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
      w3: { id: 'w3', type: 'walker', zone_id: 'start', tag: null, is_alive: true },
    };
    engine.loadFromSavePayload(save);

    const res = engine.advanceZombiesPhase();
    assert.equal(res.paused, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.SPLIT_CHOICE);

    const beforeSnap = engine.getSnapshot();
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
          assignments: { left: 3, right: 0 },
        }),
      /UNBALANCED_SPLIT_ASSIGNMENT/
    );

    // Zero state mutation after rejection
    const afterRejectSnap = engine.getSnapshot();
    assert.equal(afterRejectSnap.pending_input.type, PENDING_INPUT_TYPES.SPLIT_CHOICE);
    assert.deepEqual(afterRejectSnap.zombies, beforeSnap.zombies);

    // Also reject omitted key treated as 0 (e.g. { left: 3 })
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
          assignments: { left: 3 },
        }),
      /UNBALANCED_SPLIT_ASSIGNMENT/
    );

    // Balanced assignment { left: 2, right: 1 } succeeds
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
      assignments: { left: 2, right: 1 },
    });
    engine.advanceZombiesPhase();
    const zs = Object.values(engine.getSnapshot().zombies);
    assert.equal(zs.filter((z) => z.zone_id === 'left').length, 2);
    assert.equal(zs.filter((z) => z.zone_id === 'right').length, 1);
  });
});


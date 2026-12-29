import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DIRECTIONS,
  EDGE_TYPES,
  EVENTS,
  NOISE_TOKEN_POOL_MAX,
  ZONE_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { TopologyEngine, oppositeDirection } from '../src/core/TopologyEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');

const datasets = loadDatasetsFromDir(DATA_DIR);
const ALL_SIX_SURVIVORS = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];

function setupStartedEngine(questId, survivorIds = ['ann', 'baldric']) {
  const engine = new GameEngine();
  const bootRes = engine.boot(datasets);
  assert.equal(bootRes.ok, true);
  engine.startQuest(questId, survivorIds, { seed: 42 });
  const snap = engine.getSnapshot();
  const cards = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivorIds.forEach((id, idx) => {
    allocations[id] = [cards[idx].instance_id];
  });
  engine.resolvePendingInput({ type: 'START_EQUIP_ALLOC', allocations });
  return engine;
}

describe('M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity', () => {
  let aggregateDoorCount = 0;

  for (const quest of datasets.quests.quests) {
    test(`TOPOLOGY_NOISE [${quest.quest_id}] ${quest.title}: tiles, zones, bidirectional doors, vaults, spawns & objectives`, () => {
      const survivors = quest.required_survivor_count === 6 ? ALL_SIX_SURVIVORS : ['ann', 'baldric'];
      const engine = setupStartedEngine(quest.quest_id, survivors);
      const snap = engine.getSnapshot();

      // 1. Exact tile count
      assert.equal(snap.placed_tiles.length, quest.tiles.length);

      // 2. Exact zone count (sum of placed tile zones + vault zones)
      const expectedTileZones = quest.tiles.reduce(
        (sum, tp) => sum + datasets.tiles.tiles[tp.tile_id].zones.length,
        0
      );
      const expectedVaultZones = (quest.vaults || []).length;
      assert.equal(Object.keys(snap.zones).length, expectedTileZones + expectedVaultZones);

      // 3. Every quest door exists and has bidirectional opposite-direction edges
      const questDoorIds = (quest.doors || []).map((d) => d.door_id);
      aggregateDoorCount += questDoorIds.length;
      for (const d of quest.doors || []) {
        const doorObj = snap.doors[d.door_id];
        assert.ok(doorObj, `Missing door ${d.door_id}`);
        const edgeAB = snap.edges.find(
          (e) => e.door_id === d.door_id && e.from === d.zone_a.global_zone_id && e.to === d.zone_b.global_zone_id
        );
        const edgeBA = snap.edges.find(
          (e) => e.door_id === d.door_id && e.from === d.zone_b.global_zone_id && e.to === d.zone_a.global_zone_id
        );
        assert.ok(edgeAB && edgeBA, `Door ${d.door_id} must have bidirectional edges`);
        assert.ok(DIRECTIONS.includes(edgeAB.direction), `Door ${d.door_id} must be orthogonal`);
        assert.equal(edgeBA.direction, oppositeDirection(edgeAB.direction));
      }

      // 4. Every Vault door connects host zone <-> vault:<color> with blocks_los === true (F-ADJ-05)
      for (const v of quest.vaults || []) {
        const vaultZoneId = `vault:${v.vault_color}`;
        assert.ok(snap.zones[vaultZoneId], `Missing vault zone ${vaultZoneId}`);
        assert.equal(snap.zones[vaultZoneId].zone_type, ZONE_TYPES.VAULT);
        assert.equal(snap.zones[vaultZoneId].searchable, false);

        const vaultRecord = snap.vaults[v.vault_color];
        assert.equal(vaultRecord.door_ids.length, v.doors.length);
        for (const vdId of vaultRecord.door_ids) {
          const vd = snap.doors[vdId];
          assert.equal(vd.edge_type, EDGE_TYPES.VAULT_DOOR);
          assert.equal(vd.blocks_los, true);
          const vEdges = snap.edges.filter((e) => e.door_id === vdId);
          assert.equal(vEdges.length, 2);
          for (const ve of vEdges) {
            assert.equal(ve.blocks_los, true);
          }
        }
      }

      // 5. Player start, exit (if any), spawns, objectives, and initial zombies all sit in valid zones
      assert.ok(snap.zones[quest.player_start_zone.global_zone_id]);
      if (quest.exit_zone) {
        assert.ok(snap.zones[quest.exit_zone.global_zone_id]);
      }
      for (const sp of quest.spawn_zones || []) {
        assert.ok(snap.zones[sp.global_zone_id]);
      }
      for (const obj of quest.objectives?.tokens || []) {
        assert.ok(snap.zones[obj.global_zone_id]);
      }

      // 6. Strict no-diagonal guarantee: every edge in the graph is N/E/S/W or VAULT
      for (const e of snap.edges) {
        assert.ok(
          DIRECTIONS.includes(e.direction) || e.direction === 'VAULT',
          `Invalid non-orthogonal direction "${e.direction}" on edge ${e.from} -> ${e.to}`
        );
      }

      // 7. Cross-tile street stitching exists on multi-tile maps
      const crossTileOpenEdges = snap.edges.filter(
        (e) =>
          e.edge_type === EDGE_TYPES.OPEN &&
          snap.zones[e.from].tile_id !== null &&
          snap.zones[e.to].tile_id !== null &&
          snap.zones[e.from].tile_id !== snap.zones[e.to].tile_id
      );
      if (quest.tiles.length >= 2) {
        assert.ok(crossTileOpenEdges.length > 0, `Quest ${quest.quest_id} should have cross-tile stitched edges`);
      }
    });
  }

  test('TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 106', () => {
    assert.equal(aggregateDoorCount, 106);
  });
});

describe('M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard', () => {
  test('LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door', () => {
    // Construct a controlled synthetic board via TopologyEngine methods to assert every LOS branch deterministically
    const state = {
      zones: {
        s1: { zone_id: 's1', zone_type: ZONE_TYPES.STREET, noise_tokens: 0 },
        s2: { zone_id: 's2', zone_type: ZONE_TYPES.STREET, noise_tokens: 0 },
        s3: { zone_id: 's3', zone_type: ZONE_TYPES.STREET, noise_tokens: 0 },
        s4_corner: { zone_id: 's4_corner', zone_type: ZONE_TYPES.STREET, noise_tokens: 0 },
        r1: { zone_id: 'r1', zone_type: ZONE_TYPES.BUILDING, noise_tokens: 0 },
        r2: { zone_id: 'r2', zone_type: ZONE_TYPES.BUILDING, noise_tokens: 0 },
      },
      edges: [
        // Straight street s1 -E-> s2 -E-> s3
        { from: 's1', to: 's2', direction: 'E', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        { from: 's2', to: 's1', direction: 'W', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        { from: 's2', to: 's3', direction: 'E', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        { from: 's3', to: 's2', direction: 'W', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        // Corner turn s3 -S-> s4_corner (must NOT be visible from s1)
        { from: 's3', to: 's4_corner', direction: 'S', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        { from: 's4_corner', to: 's3', direction: 'N', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        // Door between s2 and r1 (starts closed)
        { from: 's2', to: 'r1', direction: 'N', edge_type: EDGE_TYPES.DOOR, door_id: 'd1', is_open: false, blocks_los: false },
        { from: 'r1', to: 's2', direction: 'S', edge_type: EDGE_TYPES.DOOR, door_id: 'd1', is_open: false, blocks_los: false },
        // Open doorway between r1 and r2
        { from: 'r1', to: 'r2', direction: 'N', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
        { from: 'r2', to: 'r1', direction: 'S', edge_type: EDGE_TYPES.OPEN, is_open: true, blocks_los: false },
      ],
      doors: {
        d1: { door_id: 'd1', zone_a: 's2', zone_b: 'r1', edge_type: EDGE_TYPES.DOOR, is_open: false, is_locked: false, blocks_los: false },
      },
      survivors: {},
    };

    // Street straight LOS: s1 sees s1, s2, s3 (unlimited straight), NOT s4_corner (turn), NOT r1 (closed door)
    const losS1 = TopologyEngine.getVisibleZones(state, 's1');
    assert.deepEqual(new Set(losS1), new Set(['s1', 's2', 's3']));

    // Closed door blocks LOS from s2 to r1
    assert.equal(TopologyEngine.getVisibleZones(state, 's2').includes('r1'), false);

    // Open door d1: now s2 sees r1 (1 building zone), but NOT r2 (depth 2 inside building)
    TopologyEngine.setDoorState(state, 'd1', { is_open: true });
    const losS2 = TopologyEngine.getVisibleZones(state, 's2');
    assert.equal(losS2.includes('r1'), true);
    assert.equal(losS2.includes('r2'), false);

    // Building interior LOS: r1 sees r1, r2 (1 zone N), and s2 (1 zone S), NOT s1 or s3 (2 zones away)
    const losR1 = TopologyEngine.getVisibleZones(state, 'r1');
    assert.deepEqual(new Set(losR1), new Set(['r1', 'r2', 's2']));
  });

  test('F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door', () => {
    const engine = setupStartedEngine('quest_00', ['ann', 'baldric']);
    const snap = engine.getSnapshot();
    const yellowVault = snap.vaults.yellow;
    assert.ok(yellowVault);
    const door1Id = yellowVault.door_ids[0];
    const door2Id = yellowVault.door_ids[1];
    const hostRoom1 = snap.doors[door1Id].zone_a;
    const hostRoom2 = snap.doors[door2Id].zone_a;
    const vaultZoneId = yellowVault.vault_zone_id;

    // Open both yellow Vault doors
    engine.setDoorState(door1Id, { is_open: true });
    engine.setDoorState(door2Id, { is_open: true });

    // Legal movement across open Vault door works
    assert.equal(engine.getLegalMoves(hostRoom1).includes(vaultZoneId), true);
    assert.equal(engine.getLegalMoves(vaultZoneId).includes(hostRoom2), true);

    // LOS is ALWAYS blocked across open Vault door (F-ADJ-05)
    assert.equal(engine.getVisibleZones(hostRoom1).includes(vaultZoneId), false);
    assert.deepEqual(engine.getVisibleZones(vaultZoneId), [vaultZoneId]);

    // Place loud noise inside the Vault (exceeding survivors' start zone noise of 2)
    engine.addNoise(vaultZoneId, 5);
    assert.equal(engine.getZoneNoise(vaultZoneId), 5);

    // Zombie in hostRoom1 has no LOS to vault, but BFS routes through open Vault door (distance 1)!
    const pathFromRoom1 = engine.computeZombiePaths(hostRoom1);
    assert.equal(pathFromRoom1.should_move, true);
    assert.equal(pathFromRoom1.reason, 'NOISE');
    assert.deepEqual(pathFromRoom1.next_steps, [vaultZoneId]);
    assert.equal(pathFromRoom1.distance, 1);
  });

  test('F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated', () => {
    const engine = setupStartedEngine('quest_00', ['ann', 'baldric']);
    const noiseEvents = [];
    engine.on(EVENTS.NOISE_UPDATED, (p) => noiseEvents.push(p));

    const targetZone = '9R:street_1';
    const res18 = engine.addNoise(targetZone, 18);
    assert.equal(res18.added, 18);
    assert.equal(res18.used, 18);
    assert.equal(res18.remaining, 0);
    assert.equal(res18.is_exhausted, true);

    const res19 = engine.addNoise(targetZone, 1);
    assert.equal(res19.added, 0);
    assert.equal(res19.pool_exhausted, true);
    assert.equal(res19.used, NOISE_TOKEN_POOL_MAX);
    assert.equal(res19.remaining, 0);

    const status = engine.getNoisePoolStatus();
    assert.equal(status.max, 18);
    assert.equal(status.used, 18);
    assert.equal(status.remaining, 0);
    assert.equal(noiseEvents.length, 2);
  });

  test('PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false', () => {
    const engine = setupStartedEngine('quest_00', ['ann', 'baldric']);
    // Make both survivors Rotten via save payload round-trip so 0 survivor noise & 0 visible non-Rotten survivors
    const payload = engine.exportSavePayload();
    for (const sv of Object.values(payload.state.survivors)) {
      sv.rotten_active = true;
    }
    engine.loadFromSavePayload(payload);

    assert.equal(engine.getZoneNoise('9R:street_3'), 0);
    const result = engine.computeZombiePaths('9R:street_1');
    assert.equal(result.should_move, false);
    assert.equal(result.reason, 'ZERO_NOISE_NO_LOS');
    assert.deepEqual(result.next_steps, []);
  });
});

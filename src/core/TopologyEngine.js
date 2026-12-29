/**
 * TopologyEngine.js — Board Tile Stitching, Rotation, Orthogonal LOS, Vaults, Noise Pool & Zombie BFS
 * Implements HOOK-F01, F-ADJ-04, F-ADJ-05, F-ADJ-06, PATCH-F07 with zero hardcoded map data.
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  DIRECTIONS,
  EDGE_TYPES,
  NOISE_TOKEN_POOL_MAX,
  VALID_ROTATIONS,
  ZONE_TYPES,
} from './Constants.js';

const OPPOSITE_DIR = Object.freeze({
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E',
});

export function rotatePointNorm(x, y, rotationDeg) {
  switch (rotationDeg) {
    case 0:
      return [x, y];
    case 90:
      return [1 - y, x];
    case 180:
      return [1 - x, 1 - y];
    case 270:
      return [y, 1 - x];
    default:
      throw new Error(`Invalid rotation_deg: ${rotationDeg}`);
  }
}

export function rotateBBoxNorm(bbox, rotationDeg) {
  const [x1, y1, x2, y2] = bbox;
  const corners = [
    rotatePointNorm(x1, y1, rotationDeg),
    rotatePointNorm(x2, y1, rotationDeg),
    rotatePointNorm(x1, y2, rotationDeg),
    rotatePointNorm(x2, y2, rotationDeg),
  ];
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function rotateDirection(dir, rotationDeg) {
  const idx = DIRECTIONS.indexOf(dir);
  if (idx === -1) throw new Error(`Invalid direction: ${dir}`);
  const steps = ((rotationDeg / 90) % 4 + 4) % 4;
  return DIRECTIONS[(idx + steps) % 4];
}

export function oppositeDirection(dir) {
  return OPPOSITE_DIR[dir] || null;
}

function inferOrthogonalDirection(fromCenter, toCenter, orientHint = null) {
  const dx = toCenter[0] - fromCenter[0];
  const dy = toCenter[1] - fromCenter[1];
  if (orientHint === 'V') {
    return dx >= 0 ? 'E' : 'W';
  }
  if (orientHint === 'H') {
    return dy >= 0 ? 'S' : 'N';
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

function rotateOrient(orient, rotationDeg) {
  if (!orient) return null;
  if (rotationDeg === 90 || rotationDeg === 270) {
    return orient === 'H' ? 'V' : 'H';
  }
  return orient;
}

export class TopologyEngine {
  /**
   * Build the full stitched board graph for a Quest from zombicide_bp_tiles.json + quest definition.
   * @param {object} tilesDataset
   * @param {object} quest
   * @returns {{ grid_size, placed_tiles, zones, edges, doors, vaults, buildings }}
   */
  static buildQuestTopology(tilesDataset, quest) {
    const tileMap = tilesDataset.tiles;
    const zones = {};
    const edges = [];
    const doors = {};
    const vaults = {};
    const placedTiles = [];
    const grid = new Map();

    // 1. Place and rotate all tiles and zones
    for (const tp of quest.tiles) {
      const tileDef = tileMap[tp.tile_id];
      if (!tileDef) {
        throw new Error(`TopologyEngine: Unknown tile_id "${tp.tile_id}" in quest "${quest.quest_id}".`);
      }
      if (!VALID_ROTATIONS.includes(tp.rotation_deg)) {
        throw new Error(`TopologyEngine: Invalid rotation_deg ${tp.rotation_deg} on tile "${tp.tile_id}".`);
      }

      const placed = {
        tile_id: tp.tile_id,
        col: tp.col,
        row: tp.row,
        rotation_deg: tp.rotation_deg,
      };
      placedTiles.push(placed);
      grid.set(`${tp.col},${tp.row}`, placed);

      for (const z of tileDef.zones) {
        const globalId = `${tp.tile_id}:${z.id}`;
        const [rx, ry] = rotatePointNorm(z.center_norm[0], z.center_norm[1], tp.rotation_deg);
        const rBBox = rotateBBoxNorm(z.bbox_norm, tp.rotation_deg);
        const rotatedEdges = (z.tile_edges || []).map((d) => rotateDirection(d, tp.rotation_deg));

        zones[globalId] = {
          zone_id: globalId,
          tile_id: tp.tile_id,
          local_zone_id: z.id,
          zone_type: z.type === 'street' ? ZONE_TYPES.STREET : ZONE_TYPES.BUILDING,
          label: z.label || z.id,
          col: tp.col,
          row: tp.row,
          center_global: [tp.col + rx, tp.row + ry],
          bbox_local_rotated: rBBox,
          rotated_tile_edges: rotatedEdges,
          building_id: null,
          vault_color: null,
          searchable: z.type === 'building',
          noise_tokens: 0,
          has_dragon_bile: false,
          vault_artifacts: [],
          custom_contents: [],
        };
      }
    }

    // 2. Create off-board Vault zones for this Quest
    for (const v of quest.vaults || []) {
      const vaultZoneId = `vault:${v.vault_color}`;
      zones[vaultZoneId] = {
        zone_id: vaultZoneId,
        tile_id: null,
        local_zone_id: vaultZoneId,
        zone_type: ZONE_TYPES.VAULT,
        label: `${v.vault_color.toUpperCase()} Vault`,
        col: null,
        row: null,
        center_global: null,
        bbox_local_rotated: null,
        rotated_tile_edges: [],
        building_id: null,
        vault_color: v.vault_color,
        searchable: false,
        noise_tokens: 0,
        has_dragon_bile: false,
        vault_artifacts: [],
        custom_contents: [],
      };

      vaults[v.vault_color] = {
        vault_color: v.vault_color,
        vault_zone_id: vaultZoneId,
        artifact_count: v.artifact_count || 0,
        custom_contents: structuredClone(v.custom_contents || []),
        door_ids: [],
        connected_zone_ids: (v.doors || []).map((d) => d.global_zone_id),
      };
    }

    // Helper to manage deduplicated bidirectional edges
    const edgeIndex = new Map();
    const setBidirectionalEdge = (aId, bId, dirAtoB, dirBtoA, props) => {
      const keyAB = `${aId}|${bId}`;
      const keyBA = `${bId}|${aId}`;
      const edgeAB = {
        from: aId,
        to: bId,
        direction: dirAtoB,
        edge_type: props.edge_type,
        is_open: props.is_open,
        is_locked: Boolean(props.is_locked),
        color_lock: props.color_lock || null,
        unlock_trigger: props.unlock_trigger || null,
        door_id: props.door_id || null,
        blocks_los: Boolean(props.blocks_los),
      };
      const edgeBA = {
        from: bId,
        to: aId,
        direction: dirBtoA,
        edge_type: props.edge_type,
        is_open: props.is_open,
        is_locked: Boolean(props.is_locked),
        color_lock: props.color_lock || null,
        unlock_trigger: props.unlock_trigger || null,
        door_id: props.door_id || null,
        blocks_los: Boolean(props.blocks_los),
      };
      edgeIndex.set(keyAB, edgeAB);
      edgeIndex.set(keyBA, edgeBA);
    };

    // Index explicit quest doors so we know which pairs are door-controlled
    const questDoorPairSet = new Set();
    for (const d of quest.doors || []) {
      const a = d.zone_a.global_zone_id;
      const b = d.zone_b.global_zone_id;
      questDoorPairSet.add(`${a}|${b}`);
      questDoorPairSet.add(`${b}|${a}`);
    }

    // 3. Add intra-tile internal_connections (street_adjacent & fixed_opening)
    for (const tp of placedTiles) {
      const tileDef = tileMap[tp.tile_id];
      for (const conn of tileDef.internal_connections || []) {
        const aId = `${tp.tile_id}:${conn.from}`;
        const bId = `${tp.tile_id}:${conn.to}`;
        if (!zones[aId] || !zones[bId]) continue;
        if (questDoorPairSet.has(`${aId}|${bId}`)) continue;

        const orientHint = conn.type === 'fixed_opening' ? rotateOrient(conn.orient, tp.rotation_deg) : null;
        const dirAB = inferOrthogonalDirection(zones[aId].center_global, zones[bId].center_global, orientHint);
        const dirBA = oppositeDirection(dirAB);
        setBidirectionalEdge(aId, bId, dirAB, dirBA, {
          edge_type: EDGE_TYPES.OPEN,
          is_open: true,
          blocks_los: false,
        });
      }
    }

    // 4. Add cross-tile connections (street-to-street & matched tile_edge_openings)
    const neighborPairs = [
      { dc: 1, dr: 0, dirA: 'E', dirB: 'W', overlapAxis: 1 },
      { dc: 0, dr: 1, dirA: 'S', dirB: 'N', overlapAxis: 0 },
    ];

    for (const tp of placedTiles) {
      const tileA = tileMap[tp.tile_id];
      for (const { dc, dr, dirA, dirB, overlapAxis } of neighborPairs) {
        const nb = grid.get(`${tp.col + dc},${tp.row + dr}`);
        if (!nb) continue;
        const tileB = tileMap[nb.tile_id];

        // 4a. Street-to-Street stitching across tile borders
        const streetAs = tileA.zones
          .map((z) => zones[`${tp.tile_id}:${z.id}`])
          .filter((z) => z.zone_type === ZONE_TYPES.STREET && z.rotated_tile_edges.includes(dirA));
        const streetBs = tileB.zones
          .map((z) => zones[`${nb.tile_id}:${z.id}`])
          .filter((z) => z.zone_type === ZONE_TYPES.STREET && z.rotated_tile_edges.includes(dirB));

        for (const zA of streetAs) {
          const [a0, a1] = overlapAxis === 1
            ? [zA.bbox_local_rotated[1], zA.bbox_local_rotated[3]]
            : [zA.bbox_local_rotated[0], zA.bbox_local_rotated[2]];
          for (const zB of streetBs) {
            const [b0, b1] = overlapAxis === 1
              ? [zB.bbox_local_rotated[1], zB.bbox_local_rotated[3]]
              : [zB.bbox_local_rotated[0], zB.bbox_local_rotated[2]];
            const overlap = Math.min(a1, b1) - Math.max(a0, b0);
            if (overlap > 0.05 && !questDoorPairSet.has(`${zA.zone_id}|${zB.zone_id}`)) {
              setBidirectionalEdge(zA.zone_id, zB.zone_id, dirA, dirB, {
                edge_type: EDGE_TYPES.OPEN,
                is_open: true,
                blocks_los: false,
              });
            }
          }
        }

        // 4b. Building-to-Building matched tile_edge_openings across tile borders
        const opAs = (tileA.tile_edge_openings || []).filter(
          (o) => rotateDirection(o.edge, tp.rotation_deg) === dirA
        );
        const opBs = (tileB.tile_edge_openings || []).filter(
          (o) => rotateDirection(o.edge, nb.rotation_deg) === dirB
        );
        for (const oA of opAs) {
          const posA = rotatePointNorm(oA.pos_norm[0], oA.pos_norm[1], tp.rotation_deg)[overlapAxis];
          for (const oB of opBs) {
            const posB = rotatePointNorm(oB.pos_norm[0], oB.pos_norm[1], nb.rotation_deg)[overlapAxis];
            if (Math.abs(posA - posB) < 0.15) {
              const gA = `${tp.tile_id}:${oA.zone_id}`;
              const gB = `${nb.tile_id}:${oB.zone_id}`;
              if (!questDoorPairSet.has(`${gA}|${gB}`) && zones[gA] && zones[gB]) {
                setBidirectionalEdge(gA, gB, dirA, dirB, {
                  edge_type: EDGE_TYPES.OPEN,
                  is_open: true,
                  blocks_los: false,
                });
              }
            }
          }
        }
      }
    }

    // 5. Add explicit Quest Doors (bidirectional)
    for (const d of quest.doors || []) {
      const aId = d.zone_a.global_zone_id;
      const bId = d.zone_b.global_zone_id;
      const zA = zones[aId];
      const zB = zones[bId];
      if (!zA || !zB) {
        throw new Error(`TopologyEngine: Door "${d.door_id}" references missing zone (${aId}, ${bId}).`);
      }

      let dirAB;
      if (zA.tile_id !== zB.tile_id) {
        const dc = zB.col - zA.col;
        const dr = zB.row - zA.row;
        if (dc === 1 && dr === 0) dirAB = 'E';
        else if (dc === -1 && dr === 0) dirAB = 'W';
        else if (dc === 0 && dr === 1) dirAB = 'S';
        else if (dc === 0 && dr === -1) dirAB = 'N';
        else dirAB = inferOrthogonalDirection(zA.center_global, zB.center_global);
      } else {
        dirAB = inferOrthogonalDirection(zA.center_global, zB.center_global);
      }
      const dirBA = oppositeDirection(dirAB);
      const isOpen = d.initial_state === 'open';
      const isLocked = d.initial_state === 'locked';
      const colorLock = d.color && d.color !== 'standard' ? d.color : null;

      setBidirectionalEdge(aId, bId, dirAB, dirBA, {
        edge_type: EDGE_TYPES.DOOR,
        is_open: isOpen,
        is_locked: isLocked,
        color_lock: colorLock,
        unlock_trigger: d.unlock_trigger || null,
        door_id: d.door_id,
        blocks_los: false,
      });

      doors[d.door_id] = {
        door_id: d.door_id,
        zone_a: aId,
        zone_b: bId,
        edge_type: EDGE_TYPES.DOOR,
        color: d.color || 'standard',
        color_lock: colorLock,
        is_open: isOpen,
        is_locked: isLocked,
        unlock_trigger: d.unlock_trigger || null,
        blocks_los: false,
      };
    }

    // 6. Add Vault Doors (ALWAYS blocks_los = true per F-ADJ-05!)
    for (const v of quest.vaults || []) {
      const vaultZoneId = `vault:${v.vault_color}`;
      (v.doors || []).forEach((vd, idx) => {
        const hostZoneId = vd.global_zone_id;
        if (!zones[hostZoneId]) {
          throw new Error(`TopologyEngine: Vault "${v.vault_color}" door references missing zone "${hostZoneId}".`);
        }
        const doorId = `vault_door_${v.vault_color}_${idx + 1}`;
        const isLocked = Boolean(vd.locked_until);

        setBidirectionalEdge(hostZoneId, vaultZoneId, 'VAULT', 'VAULT', {
          edge_type: EDGE_TYPES.VAULT_DOOR,
          is_open: false,
          is_locked: isLocked,
          color_lock: v.vault_color,
          unlock_trigger: vd.locked_until || null,
          door_id: doorId,
          blocks_los: true,
        });

        doors[doorId] = {
          door_id: doorId,
          zone_a: hostZoneId,
          zone_b: vaultZoneId,
          edge_type: EDGE_TYPES.VAULT_DOOR,
          color: v.vault_color,
          color_lock: v.vault_color,
          is_open: false,
          is_locked: isLocked,
          unlock_trigger: vd.locked_until || null,
          blocks_los: true,
        };
        vaults[v.vault_color].door_ids.push(doorId);
      });
    }

    for (const edge of edgeIndex.values()) {
      edges.push(edge);
    }

    // 7. Group connected BUILDING rooms into buildings (via OPEN edges between buildings)
    const buildings = {};
    const visitedRooms = new Set();
    let buildingSeq = 0;

    for (const z of Object.values(zones)) {
      if (z.zone_type !== ZONE_TYPES.BUILDING || visitedRooms.has(z.zone_id)) continue;
      buildingSeq += 1;
      const bId = `building_${buildingSeq}`;
      const roomIds = [];
      const queue = [z.zone_id];
      visitedRooms.add(z.zone_id);

      while (queue.length > 0) {
        const curr = queue.shift();
        roomIds.push(curr);
        zones[curr].building_id = bId;

        for (const e of edges) {
          if (e.from !== curr) continue;
          if (e.edge_type !== EDGE_TYPES.OPEN) continue;
          const target = zones[e.to];
          if (target && target.zone_type === ZONE_TYPES.BUILDING && !visitedRooms.has(e.to)) {
            visitedRooms.add(e.to);
            queue.push(e.to);
          }
        }
      }

      buildings[bId] = {
        building_id: bId,
        room_zone_ids: roomIds,
        is_revealed: false,
      };
    }

    return {
      grid_size: structuredClone(quest.grid_size),
      placed_tiles: placedTiles,
      zones,
      edges,
      doors,
      vaults,
      buildings,
    };
  }

  /**
   * Update door open/locked state in both state.doors and bidirectional state.edges.
   * Note: VAULT_DOOR always keeps blocks_los = true (F-ADJ-05).
   */
  static setDoorState(state, doorId, { is_open, is_locked } = {}) {
    const door = state.doors[doorId];
    if (!door) {
      throw new Error(`TopologyEngine.setDoorState: Unknown door_id "${doorId}".`);
    }
    if (typeof is_locked === 'boolean') {
      door.is_locked = is_locked;
    }
    if (typeof is_open === 'boolean') {
      if (is_open && door.is_locked) {
        throw new Error(`TopologyEngine.setDoorState: Cannot open locked door "${doorId}".`);
      }
      door.is_open = is_open;
    }
    // F-ADJ-05 invariant: VAULT_DOOR always blocks_los = true
    if (door.edge_type === EDGE_TYPES.VAULT_DOOR) {
      door.blocks_los = true;
    }

    for (const e of state.edges) {
      if (e.door_id === doorId) {
        e.is_open = door.is_open;
        e.is_locked = door.is_locked;
        if (e.edge_type === EDGE_TYPES.VAULT_DOOR) {
          e.blocks_los = true;
        }
      }
    }
    return door;
  }

  /**
   * Return all neighbor zone IDs legally reachable in 1 orthogonal step (or open Vault door).
   * Strictly prohibits diagonal movement (HOOK-F01 / NODE_FH1_03).
   */
  static getLegalMoves(state, zoneId) {
    if (!state.zones[zoneId]) {
      throw new Error(`TopologyEngine.getLegalMoves: Unknown zone "${zoneId}".`);
    }
    const moves = [];
    for (const e of state.edges) {
      if (e.from !== zoneId) continue;
      if (e.edge_type === EDGE_TYPES.OPEN && e.is_open) {
        moves.push(e.to);
      } else if ((e.edge_type === EDGE_TYPES.DOOR || e.edge_type === EDGE_TYPES.VAULT_DOOR) && e.is_open) {
        moves.push(e.to);
      }
    }
    return moves;
  }

  /**
   * Compute all visible zone IDs from fromZoneId (HOOK-F01 / NODE_FH1_02 / F-ADJ-05):
   * - Always includes own zone (Range 0).
   * - N/S/E/W straight orthogonal lines only (no turns, no diagonals).
   * - Street -> unlimited Street zones, plus at most 1 Building zone through an open door/opening.
   * - Building -> at most 1 adjacent zone through an open door/opening (in any N/S/E/W direction).
   * - Closed doors and walls block LOS.
   * - VAULT_DOOR ALWAYS has blocks_los = true (even when open!).
   */
  static getVisibleZones(state, fromZoneId) {
    const startZone = state.zones[fromZoneId];
    if (!startZone) {
      throw new Error(`TopologyEngine.getVisibleZones: Unknown zone "${fromZoneId}".`);
    }

    const visible = new Set([fromZoneId]);

    // Vault interior: all exits are VAULT_DOOR with blocks_los = true
    if (startZone.zone_type === ZONE_TYPES.VAULT) {
      return Array.from(visible);
    }

    const isPassableForLos = (edge) => {
      if (edge.blocks_los) return false;
      if (edge.edge_type === EDGE_TYPES.VAULT_DOOR) return false;
      if (edge.edge_type === EDGE_TYPES.WALL) return false;
      if (!edge.is_open) return false;
      return DIRECTIONS.includes(edge.direction);
    };

    if (startZone.zone_type === ZONE_TYPES.BUILDING) {
      // Inside a building: can see 1 Zone away through any open doorway/opening
      for (const e of state.edges) {
        if (e.from !== fromZoneId) continue;
        if (!isPassableForLos(e)) continue;
        visible.add(e.to);
      }
      return Array.from(visible);
    }

    // Starting in a STREET: cast straight rays along N, E, S, W
    for (const dir of DIRECTIONS) {
      const visitedOnRay = new Set([fromZoneId]);
      let frontier = [fromZoneId];

      while (frontier.length > 0) {
        const nextFrontier = [];
        for (const currId of frontier) {
          const currZone = state.zones[currId];
          if (currZone.zone_type !== ZONE_TYPES.STREET) continue;

          for (const e of state.edges) {
            if (e.from !== currId || e.direction !== dir) continue;
            if (!isPassableForLos(e)) continue;
            if (visitedOnRay.has(e.to)) continue;

            visitedOnRay.add(e.to);
            visible.add(e.to);

            const targetZone = state.zones[e.to];
            // Ray continues only through STREET zones; stops after seeing 1 BUILDING zone
            if (targetZone && targetZone.zone_type === ZONE_TYPES.STREET) {
              nextFrontier.push(e.to);
            }
          }
        }
        frontier = nextFrontier;
      }
    }

    return Array.from(visible);
  }

  /**
   * Compute total noise in a Zone (NODE_FH1_04):
   * total_noise = zone.noise_tokens + count(alive, in_play, non-rotten survivors in zone).
   */
  static getZoneNoise(state, zoneId) {
    const zone = state.zones[zoneId];
    if (!zone) {
      throw new Error(`TopologyEngine.getZoneNoise: Unknown zone "${zoneId}".`);
    }
    let survivorNoise = 0;
    for (const s of Object.values(state.survivors)) {
      if (s.is_alive && s.is_in_play && !s.rotten_active && s.zone_id === zoneId) {
        survivorNoise += 1;
      }
    }
    return (zone.noise_tokens || 0) + survivorNoise;
  }

  /**
   * Report physical 18-token noise pool status (F-ADJ-04).
   */
  static getNoisePoolStatus(state) {
    const max = state.noise_token_pool_max ?? NOISE_TOKEN_POOL_MAX;
    let used = 0;
    for (const z of Object.values(state.zones)) {
      used += z.noise_tokens || 0;
    }
    const remaining = Math.max(0, max - used);
    return {
      max,
      used,
      remaining,
      is_exhausted: remaining === 0,
    };
  }

  /**
   * Add noise tokens to a Zone respecting the 18-token physical pool cap (F-ADJ-04).
   */
  static addNoiseTokens(state, zoneId, count = 1) {
    const zone = state.zones[zoneId];
    if (!zone) {
      throw new Error(`TopologyEngine.addNoiseTokens: Unknown zone "${zoneId}".`);
    }
    if (count <= 0) {
      return { added: 0, requested: count, pool_exhausted: false, ...TopologyEngine.getNoisePoolStatus(state) };
    }
    const pool = TopologyEngine.getNoisePoolStatus(state);
    const added = Math.min(count, pool.remaining);
    zone.noise_tokens = (zone.noise_tokens || 0) + added;
    const updatedPool = TopologyEngine.getNoisePoolStatus(state);
    return {
      zone_id: zoneId,
      added,
      requested: count,
      pool_exhausted: added < count || updatedPool.is_exhausted,
      zone_noise_tokens: zone.noise_tokens,
      zone_total_noise: TopologyEngine.getZoneNoise(state, zoneId),
      ...updatedPool,
    };
  }

  /**
   * Clear all normal noise tokens across the board (F_STATE_04).
   * Preserves state.loud_zone_id across End Phase (PATCH-F06B).
   */
  static clearNormalNoiseTokens(state) {
    let clearedCount = 0;
    for (const z of Object.values(state.zones)) {
      if (z.noise_tokens > 0) {
        clearedCount += z.noise_tokens;
        z.noise_tokens = 0;
      }
    }
    return {
      cleared_tokens: clearedCount,
      preserved_loud_zone_id: state.loud_zone_id,
      pool: TopologyEngine.getNoisePoolStatus(state),
    };
  }

  /**
   * Compute optimal Zombie movement next step(s) via BFS (NODE_FH4_02, F-ADJ-05, F-ADJ-06, PATCH-F07).
   * - Priority 1: Visible alive non-Rotten survivors (if multiple visible zones, pick highest total_noise).
   * - Priority 2: state.loud_zone_id if active.
   * - Priority 3: Highest total_noise zone(s) across the entire board (including Vaults).
   * - Guard (PATCH-F07): If no visible non-Rotten survivors, no loud_zone_id, and max(total_noise) === 0,
   *   zombies stay put (should_move: false, next_steps: []).
   * - Vault doors participate in BFS when open (distance = 1), even though blocks_los = true.
   */
  static computeZombiePaths(state, fromZoneId) {
    if (!state.zones[fromZoneId]) {
      throw new Error(`TopologyEngine.computeZombiePaths: Unknown zone "${fromZoneId}".`);
    }

    // 1. Check visible zones for alive, in-play, non-Rotten survivors
    const visibleZones = TopologyEngine.getVisibleZones(state, fromZoneId);
    const visibleSurvivorZones = [];
    for (const zId of visibleZones) {
      const hasVisibleSurvivor = Object.values(state.survivors).some(
        (s) => s.is_alive && s.is_in_play && !s.rotten_active && s.zone_id === zId
      );
      if (hasVisibleSurvivor) {
        visibleSurvivorZones.push(zId);
      }
    }

    let targetZones = [];
    let reason = 'NOISE';

    if (visibleSurvivorZones.length > 0) {
      reason = 'LOS';
      let maxNoise = -1;
      for (const zId of visibleSurvivorZones) {
        const n = TopologyEngine.getZoneNoise(state, zId);
        if (n > maxNoise) {
          maxNoise = n;
          targetZones = [zId];
        } else if (n === maxNoise) {
          targetZones.push(zId);
        }
      }
    } else if (state.loud_zone_id && state.zones[state.loud_zone_id]) {
      reason = 'LOUD_SKILL';
      targetZones = [state.loud_zone_id];
    } else {
      let maxNoise = 0;
      for (const zId of Object.keys(state.zones)) {
        const n = TopologyEngine.getZoneNoise(state, zId);
        if (n > maxNoise) {
          maxNoise = n;
          targetZones = [zId];
        } else if (n === maxNoise && maxNoise > 0) {
          targetZones.push(zId);
        }
      }
      // PATCH-F07 Zero-noise guard: no visible non-Rotten survivor & max noise === 0 -> stay put
      if (maxNoise === 0) {
        return {
          should_move: false,
          reason: 'ZERO_NOISE_NO_LOS',
          target_zones: [],
          next_steps: [],
          distance: 0,
          blocked_by_closed_door: false,
        };
      }
    }

    if (targetZones.includes(fromZoneId)) {
      return {
        should_move: false,
        reason: 'ALREADY_AT_TARGET',
        target_zones: targetZones,
        next_steps: [],
        distance: 0,
        blocked_by_closed_door: false,
      };
    }

    // BFS helper returning { distance, firstSteps } to targetSet
    const runBfs = (allowClosedDoors) => {
      const targetSet = new Set(targetZones);
      const dist = new Map([[fromZoneId, 0]]);
      const firstStepsMap = new Map([[fromZoneId, new Set()]]);
      const queue = [fromZoneId];
      let bestDist = Infinity;
      const winningFirstSteps = new Set();

      while (queue.length > 0) {
        const curr = queue.shift();
        const d = dist.get(curr);
        if (d >= bestDist) continue;

        for (const e of state.edges) {
          if (e.from !== curr) continue;
          const passable =
            e.edge_type === EDGE_TYPES.OPEN ||
            ((e.edge_type === EDGE_TYPES.DOOR || e.edge_type === EDGE_TYPES.VAULT_DOOR) &&
              (e.is_open || allowClosedDoors));
          if (!passable) continue;

          const next = e.to;
          const nd = d + 1;
          const prevBest = dist.get(next);

          if (prevBest === undefined || nd < prevBest) {
            dist.set(next, nd);
            const steps = new Set(d === 0 ? [next] : firstStepsMap.get(curr));
            firstStepsMap.set(next, steps);
            if (targetSet.has(next)) {
              bestDist = nd;
              for (const fs of steps) winningFirstSteps.add(fs);
            } else {
              queue.push(next);
            }
          } else if (nd === prevBest) {
            const steps = firstStepsMap.get(next);
            const incoming = d === 0 ? [next] : firstStepsMap.get(curr);
            for (const fs of incoming) steps.add(fs);
            if (targetSet.has(next) && nd === bestDist) {
              for (const fs of incoming) winningFirstSteps.add(fs);
            }
          }
        }
      }

      return {
        found: bestDist < Infinity,
        distance: bestDist < Infinity ? bestDist : null,
        next_steps: Array.from(winningFirstSteps),
      };
    };

    // Pass 1: Open paths only (includes open Vault doors per F-ADJ-05 / F-ADJ-06)
    const openResult = runBfs(false);
    if (openResult.found) {
      return {
        should_move: true,
        reason,
        target_zones: targetZones,
        next_steps: openResult.next_steps,
        distance: openResult.distance,
        blocked_by_closed_door: false,
      };
    }

    // Pass 2: Fallback assuming closed doors are open; stop if first step hits a closed door
    const closedResult = runBfs(true);
    if (closedResult.found) {
      const openNeighbors = new Set(TopologyEngine.getLegalMoves(state, fromZoneId));
      const openFirstSteps = closedResult.next_steps.filter((step) => openNeighbors.has(step));
      if (openFirstSteps.length > 0) {
        return {
          should_move: true,
          reason,
          target_zones: targetZones,
          next_steps: openFirstSteps,
          distance: closedResult.distance,
          blocked_by_closed_door: false,
        };
      }
      return {
        should_move: false,
        reason: 'BLOCKED_BY_CLOSED_DOOR',
        target_zones: targetZones,
        next_steps: [],
        distance: closedResult.distance,
        blocked_by_closed_door: true,
      };
    }

    return {
      should_move: false,
      reason: 'UNREACHABLE',
      target_zones: targetZones,
      next_steps: [],
      distance: null,
      blocked_by_closed_door: false,
    };
  }
}

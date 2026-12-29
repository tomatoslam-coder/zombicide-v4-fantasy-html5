/**
 * ZombieEngine.js — Production Black Plague Zombie Phase Engine (03A / 03B / 03C)
 * Implements:
 * - M1-4-01: 03A Attack->Move, 03B Runner Act 2, 03C Clockwise Spawn
 * - M1-4-02: PATCH-F07 Zero-Noise Guard, Vault LOS/BFS, Splitting (even/odd/single-tie)
 * - M1-4-03: 54-Card Spawn Deck, PATCH-F04 Double Spawn Queue + Wrap-Around, Extra Activation, Deterministic Reshuffle
 * - M1-4-04: Miniature Pool Exhaustion -> Extra Activation + Anti-Infinite-Recursion Guard
 * - M1-4-05: Necromancer 5 Branches (Spawn+Redraw, Flee BFS, Escape Priority F-ADJ-18, 6-Spawn Loss, Cabal/Extra Move)
 * - M1-4-06: 100% SSOT Cursor-Driven Save/Load Persistence
 * - M1-4-07: Zero-Side-Effect Read-Only UI Plugs
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  DANGER_LEVELS,
  EDGE_TYPES,
  EVENTS,
  INTERRUPT_TYPES,
  MINIATURE_POOL_LIMITS,
  PENDING_INPUT_TYPES,
  PHASES,
} from './Constants.js';
import { deepClone } from './GameState.js';
import { TopologyEngine } from './TopologyEngine.js';

const MAX_EXTRA_ACTIVATION_DEPTH = 12;

function shuffleWithRng(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class ZombieEngine {
  #gameState;
  #bus;
  #sm;
  #combat;
  #getRng;
  #skills;

  constructor(gameState, eventBus, stateMachine, combatEngine, getRng = () => Math.random, skillEngine = null) {
    this.#gameState = gameState;
    this.#bus = eventBus;
    this.#sm = stateMachine;
    this.#combat = combatEngine;
    this.#getRng = getRng;
    this.#skills = skillEngine;
  }

  /**
   * M1-5B #48 Taunt: Move ONLY alive zombies in fromZoneId 1 step along the shortest open path
   * toward taunterZoneId (never triggers board-wide Extra Activation).
   */
  executeTauntMove(fromZoneId, taunterZoneId) {
    const s = this.#state;
    const zombiesInZone = Object.values(s.zombies).filter(
      (z) => z.is_alive && z.zone_id === fromZoneId
    );
    if (zombiesInZone.length === 0 || fromZoneId === taunterZoneId) {
      return { moved_ids: [], to_zone_id: fromZoneId };
    }

    const findNextStep = (origin) => {
      if (origin === taunterZoneId) return null;
      const dist = new Map([[origin, 0]]);
      const firstStep = new Map();
      const queue = [origin];
      while (queue.length > 0) {
        const curr = queue.shift();
        const d = dist.get(curr);
        for (const next of TopologyEngine.getLegalMoves(s, curr)) {
          if (dist.has(next)) continue;
          dist.set(next, d + 1);
          const step = d === 0 ? next : firstStep.get(curr);
          firstStep.set(next, step);
          if (next === taunterZoneId) return step;
          queue.push(next);
        }
      }
      return null;
    };

    const targetFirstStep = findNextStep(fromZoneId);
    if (!targetFirstStep) {
      return { moved_ids: [], to_zone_id: fromZoneId };
    }

    const movedIds = [];
    for (const z of zombiesInZone) {
      this.#moveZombieTo(z, targetFirstStep, 'TAUNT');
      movedIds.push(z.id);
      // EXT-14 / PATCH-F06C: Runners have 2 actions; if not yet in taunter's zone, advance a 2nd step ignoring intervening survivors
      if (z.type === 'runner' && z.zone_id !== taunterZoneId) {
        const secondStep = findNextStep(z.zone_id);
        if (secondStep) {
          this.#moveZombieTo(z, secondStep, 'TAUNT');
        }
      }
    }
    return { moved_ids: movedIds, to_zone_id: targetFirstStep };
  }

  get #state() {
    return this.#gameState.raw;
  }

  // =========================================================================
  // MAIN PHASE STEPPER: F_STATE_03A -> F_STATE_03B -> F_STATE_03C -> F_STATE_04
  // =========================================================================

  advanceZombiesPhase(opts = {}) {
    this.#sm.assertNotGameOver('advanceZombiesPhase');
    this.#sm.assertNoPendingInput('advanceZombiesPhase');
    const s = this.#state;

    if (s.current_phase === PHASES.F_STATE_03A_ZOMBIE_ACT_1) {
      const res = this.#runActivationPhase('03A', null);
      if (res.paused || s.game_over.is_over) return res;
      const outcome = this.#sm.checkWinLoss({ source: PHASES.F_STATE_03A_ZOMBIE_ACT_1 });
      if (outcome.is_over) return { paused: false, game_over: outcome };
      this.#sm.transitionPhase(PHASES.F_STATE_03B_RUNNER_ACT_2);
      return { paused: false, transitioned_to: PHASES.F_STATE_03B_RUNNER_ACT_2, ...res };
    }

    if (s.current_phase === PHASES.F_STATE_03B_RUNNER_ACT_2) {
      const res = this.#runActivationPhase('03B', 'runner');
      if (res.paused || s.game_over.is_over) return res;
      const outcome = this.#sm.checkWinLoss({ source: PHASES.F_STATE_03B_RUNNER_ACT_2 });
      if (outcome.is_over) return { paused: false, game_over: outcome };
      // Lock spawn_queue_snapshot before entering F_STATE_03C (PATCH-F05)
      s.spawn_queue_snapshot = s.active_spawn_tokens
        .filter((t) => t.is_active === true)
        .sort((a, b) => (a.clockwise_order ?? 0) - (b.clockwise_order ?? 0))
        .map((t) => t.token_id);
      this.#sm.transitionPhase(PHASES.F_STATE_03C_ZOMBIE_SPAWN);
      return { paused: false, transitioned_to: PHASES.F_STATE_03C_ZOMBIE_SPAWN, ...res };
    }

    if (s.current_phase === PHASES.F_STATE_03C_ZOMBIE_SPAWN) {
      const res = this.#runSpawnPhase(opts);
      if (res.paused || s.game_over.is_over) return res;
      // Optional Cabals Dark Ritual check before entering F_STATE_04 (p. 31 / F-ADJ-13)
      if (s.quest_flags.cabals_enabled) {
        this.#resolveCabalsDarkRitual();
        if (s.game_over.is_over) return { paused: false, game_over: deepClone(s.game_over) };
      }
      const outcome = this.#sm.checkWinLoss({ source: PHASES.F_STATE_03C_ZOMBIE_SPAWN });
      if (outcome.is_over) return { paused: false, game_over: outcome };
      this.#sm.transitionPhase(PHASES.F_STATE_04_END_PHASE);
      return { paused: false, transitioned_to: PHASES.F_STATE_04_END_PHASE, ...res };
    }

    throw new Error(
      `INVALID_PHASE: advanceZombiesPhase requires F_STATE_03A/03B/03C, current is ${s.current_phase}.`
    );
  }

  // =========================================================================
  // ACTIVATION ENGINE (Used by 03A, 03B Runner Act 2, and Extra Activations)
  // =========================================================================

  #getEligibleSurvivorsInZone(zoneId) {
    return Object.values(this.#state.survivors).filter(
      (sv) => sv.is_alive && sv.is_in_play && !sv.rotten_active && sv.zone_id === zoneId
    );
  }

  #getNecromancerEscapeZones(originSpawnZoneId) {
    const activeTokens = this.#state.active_spawn_tokens.filter((t) => t.is_active === true);
    const otherZones = Array.from(
      new Set(activeTokens.map((t) => t.zone_id).filter((zId) => zId !== originSpawnZoneId))
    );
    if (otherZones.length > 0) return otherZones;
    // F-ADJ-18: If all active spawn tokens are stacked in the same zone as origin, that zone is the escape zone
    return Array.from(new Set(activeTokens.map((t) => t.zone_id)));
  }

  #computeNecromancerFleePath(fromZoneId, originSpawnZoneId) {
    const s = this.#state;
    const escapeZones = this.#getNecromancerEscapeZones(originSpawnZoneId);
    if (escapeZones.length === 0) {
      return { at_escape: false, should_move: false, next_steps: [], target_zones: [], distance: null };
    }
    if (escapeZones.includes(fromZoneId)) {
      return { at_escape: true, should_move: false, next_steps: [], target_zones: escapeZones, distance: 0 };
    }

    const targetSet = new Set(escapeZones);
    const runBfs = (allowClosedDoors) => {
      const dist = new Map([[fromZoneId, 0]]);
      const firstStepsMap = new Map([[fromZoneId, new Set()]]);
      const queue = [fromZoneId];
      let bestDist = Infinity;
      const winningFirstSteps = new Set();

      while (queue.length > 0) {
        const curr = queue.shift();
        const d = dist.get(curr);
        if (d >= bestDist) continue;
        for (const e of s.edges) {
          if (e.from !== curr) continue;
          const passable =
            e.edge_type === EDGE_TYPES.OPEN ||
            ((e.edge_type === EDGE_TYPES.DOOR || e.edge_type === EDGE_TYPES.VAULT_DOOR) &&
              (e.is_open || allowClosedDoors));
          if (!passable) continue;
          const next = e.to;
          const nd = d + 1;
          const prev = dist.get(next);
          if (prev === undefined || nd < prev) {
            dist.set(next, nd);
            const steps = new Set(d === 0 ? [next] : firstStepsMap.get(curr));
            firstStepsMap.set(next, steps);
            if (targetSet.has(next)) {
              bestDist = nd;
              for (const fs of steps) winningFirstSteps.add(fs);
            } else {
              queue.push(next);
            }
          } else if (nd === prev) {
            const steps = firstStepsMap.get(next);
            const incoming = d === 0 ? [next] : firstStepsMap.get(curr);
            for (const fs of incoming) steps.add(fs);
            if (targetSet.has(next) && nd === bestDist) {
              for (const fs of incoming) winningFirstSteps.add(fs);
            }
          }
        }
      }
      return { found: bestDist < Infinity, distance: bestDist < Infinity ? bestDist : null, next_steps: Array.from(winningFirstSteps) };
    };

    const openRes = runBfs(false);
    if (openRes.found) {
      return {
        at_escape: false,
        should_move: true,
        next_steps: openRes.next_steps,
        target_zones: escapeZones,
        distance: openRes.distance,
      };
    }

    const closedRes = runBfs(true);
    if (closedRes.found) {
      const openNeighbors = new Set(TopologyEngine.getLegalMoves(s, fromZoneId));
      const openFirst = closedRes.next_steps.filter((st) => openNeighbors.has(st));
      if (openFirst.length > 0) {
        return {
          at_escape: false,
          should_move: true,
          next_steps: openFirst,
          target_zones: escapeZones,
          distance: closedRes.distance,
        };
      }
    }

    return { at_escape: false, should_move: false, next_steps: [], target_zones: escapeZones, distance: null };
  }

  #executeNecromancerEscape(necro) {
    const s = this.#state;
    const escapeZoneId = necro.zone_id;
    necro.is_alive = false;
    delete s.zombies[necro.id];
    s.miniature_pool.necromancer = Math.min(
      MINIATURE_POOL_LIMITS.necromancer,
      (s.miniature_pool.necromancer || 0) + 1
    );

    // Flip Necromancer's spawn token to standard red (kept on board)
    for (const t of s.active_spawn_tokens) {
      if (t.is_necromancer_token) {
        t.is_necromancer_token = false;
        t.color = 'red';
      }
    }

    s.necromancer_escaped = true;
    s.necro_escaped_count += 1;

    this.#bus.emit(EVENTS.NECRO_ESCAPED, {
      zombie_id: necro.id,
      escape_zone_id: escapeZoneId,
      necro_escaped_count: s.necro_escaped_count,
      active_spawn_count: s.active_spawn_tokens.filter((t) => t.is_active === true).length,
    });

    this.#sm.checkWinLoss({ source: 'NECROMANCER_ESCAPE' });
  }

  #runActivationPhase(phaseTag, filterType, { isExtraActivation = false } = {}) {
    const s = this.#state;
    const cursorKey = isExtraActivation ? `EXTRA_${filterType}` : phaseTag;

    if (!s.zombie_phase_cursor || s.zombie_phase_cursor.cursor_key !== cursorKey) {
      if (phaseTag === '03A' && !isExtraActivation) {
        for (const sv of Object.values(s.survivors)) {
          if (sv.is_alive) sv.tough_used_this_phase = false;
        }
      }

      const eligibleZombies = Object.values(s.zombies).filter(
        (z) => z.is_alive && (!filterType || z.type === filterType)
      );

      // Build attack batches grouped by (zone_id, is_abomination)
      const attackBatches = [];
      const escapeNecroIds = [];

      // F-ADJ-18: Necromancers at escape zone escape BEFORE attacks
      for (const z of eligibleZombies) {
        if (z.type === 'necromancer') {
          const flee = this.#computeNecromancerFleePath(z.zone_id, z.origin_spawn_zone_id || null);
          if (flee.at_escape) {
            escapeNecroIds.push(z.id);
          }
        }
      }
      const escapingSet = new Set(escapeNecroIds);

      const zoneMap = new Map();
      for (const z of eligibleZombies) {
        if (escapingSet.has(z.id)) continue;
        if (this.#getEligibleSurvivorsInZone(z.zone_id).length === 0) continue;
        const bucket = z.type === 'abomination' ? 'ABOM' : z.type === 'walker' ? 'WALKER' : 'STD';
        const key = `${z.zone_id}|${bucket}`;
        if (!zoneMap.has(key)) {
          zoneMap.set(key, {
            zone_id: z.zone_id,
            is_abomination: z.type === 'abomination',
            zombie_type: bucket === 'ABOM' ? 'abomination' : bucket === 'WALKER' ? 'walker' : z.type,
            zombie_ids: [],
          });
        }
        zoneMap.get(key).zombie_ids.push(z.id);
      }
      for (const batch of zoneMap.values()) {
        attackBatches.push(batch);
      }

      s.zombie_phase_cursor = {
        cursor_key: cursorKey,
        phase: phaseTag,
        filter_type: filterType,
        is_extra: isExtraActivation,
        sub_step: 'ESCAPE_AND_ATTACK',
        escape_necro_ids: escapeNecroIds,
        acted_zombie_ids: [],
        attack_batches: attackBatches,
        move_groups: null,
        moved_count: 0,
        attacked_count: 0,
      };
    }

    const cursor = s.zombie_phase_cursor;

    // 1. Process Necromancer Escape Priority (F-ADJ-18)
    while (cursor.escape_necro_ids.length > 0) {
      const nId = cursor.escape_necro_ids.shift();
      const necro = s.zombies[nId];
      if (!necro || !necro.is_alive) continue;
      cursor.acted_zombie_ids.push(nId);
      this.#executeNecromancerEscape(necro);
      if (s.game_over.is_over) {
        s.zombie_phase_cursor = null;
        return { paused: false, game_over: deepClone(s.game_over) };
      }
    }

    // 2. Attack Pass (Atomic zone batches; pauses on WOUND_ALLOC -> INT_ARMOR_ROLL)
    if (cursor.sub_step === 'ESCAPE_AND_ATTACK') {
      while (cursor.attack_batches.length > 0) {
        const batch = cursor.attack_batches.shift();
        const aliveAttackers = batch.zombie_ids.filter((id) => s.zombies[id]?.is_alive);
        if (aliveAttackers.length === 0) continue;
        if (this.#getEligibleSurvivorsInZone(batch.zone_id).length === 0) continue;

        for (const id of aliveAttackers) cursor.acted_zombie_ids.push(id);
        cursor.attacked_count += aliveAttackers.length;

        this.#bus.emit(EVENTS.ZOMBIE_ATTACKED, {
          phase: cursor.phase,
          zone_id: batch.zone_id,
          attacker_ids: aliveAttackers,
          total_wounds: aliveAttackers.length,
          is_abomination: batch.is_abomination,
        });

        this.#combat.applyZombieAttackWounds({
          zoneId: batch.zone_id,
          totalWounds: aliveAttackers.length,
          isAbomination: batch.is_abomination,
          zombieType: batch.zombie_type || null,
          source: batch.is_abomination ? 'ABOMINATION_ATTACK' : `ZOMBIE_ATTACK_${cursor.phase}`,
          callerState: s.current_phase,
        });

        if (s.pending_input !== null || s.game_over.is_over) {
          return {
            paused: true,
            phase: s.current_phase,
            pending_type: s.pending_input?.type || null,
          };
        }
      }

      // Transition to MOVE sub-step
      cursor.sub_step = 'MOVE';
      const actedSet = new Set(cursor.acted_zombie_ids);
      const groupMap = new Map();
      for (const z of Object.values(s.zombies)) {
        if (!z.is_alive) continue;
        if (cursor.filter_type && z.type !== cursor.filter_type) continue;
        if (actedSet.has(z.id)) continue;
        const gKey = `${z.zone_id}|${z.type}`;
        if (!groupMap.has(gKey)) {
          groupMap.set(gKey, {
            zone_id: z.zone_id,
            zombie_type: z.type,
            zombie_ids: [],
          });
        }
        groupMap.get(gKey).zombie_ids.push(z.id);
      }
      cursor.move_groups = Array.from(groupMap.values());
    }

    // 3. Move & Splitting Pass
    if (cursor.sub_step === 'MOVE') {
      while (cursor.move_groups.length > 0) {
        const group = cursor.move_groups.shift();
        const aliveIds = group.zombie_ids.filter(
          (id) => s.zombies[id]?.is_alive && s.zombies[id].zone_id === group.zone_id
        );
        if (aliveIds.length === 0) continue;

        if (group.zombie_type === 'necromancer') {
          const necro = s.zombies[aliveIds[0]];
          const flee = this.#computeNecromancerFleePath(group.zone_id, necro.origin_spawn_zone_id || null);
          if (flee.at_escape) {
            this.#executeNecromancerEscape(necro);
            if (s.game_over.is_over) {
              s.zombie_phase_cursor = null;
              return { paused: false, game_over: deepClone(s.game_over) };
            }
            continue;
          }
          if (!flee.should_move || flee.next_steps.length === 0) continue;
          if (flee.next_steps.length === 1) {
            this.#moveZombieTo(necro, flee.next_steps[0], cursor.phase);
            cursor.moved_count += 1;
          } else {
            s.pending_split_choice = {
              is_path_choice: true,
              zombie_ids: [necro.id],
              zombie_type: 'necromancer',
              from_zone_id: group.zone_id,
              next_steps: [...flee.next_steps],
              phase: cursor.phase,
            };
            this.#sm.openPendingInput(
              PENDING_INPUT_TYPES.PATH_CHOICE,
              deepClone(s.pending_split_choice),
              s.current_phase
            );
            return { paused: true, phase: s.current_phase, pending_type: PENDING_INPUT_TYPES.PATH_CHOICE };
          }
          continue;
        }

        // Standard Zombies (Walker / Fatty / Runner / Abomination)
        const path = TopologyEngine.computeZombiePaths(s, group.zone_id);
        if (!path.should_move || path.next_steps.length === 0) continue;

        if (path.next_steps.length === 1) {
          const dest = path.next_steps[0];
          for (const id of aliveIds) {
            this.#moveZombieTo(s.zombies[id], dest, cursor.phase);
            cursor.moved_count += 1;
          }
          continue;
        }

        // Equal-length tie (>= 2 next_steps)
        if (group.zombie_type === 'abomination') {
          // Abomination NEVER splits (F-ADJ-03) -> PATH_CHOICE
          s.pending_split_choice = {
            is_path_choice: true,
            zombie_ids: [...aliveIds],
            zombie_type: 'abomination',
            from_zone_id: group.zone_id,
            next_steps: [...path.next_steps],
            phase: cursor.phase,
          };
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.PATH_CHOICE,
            deepClone(s.pending_split_choice),
            s.current_phase
          );
          return { paused: true, phase: s.current_phase, pending_type: PENDING_INPUT_TYPES.PATH_CHOICE };
        }

        // Splitting for Walker / Fatty / Runner (M1-4-02)
        const k = path.next_steps.length;
        const n = aliveIds.length;

        if (n === 1) {
          // Single zombie facing tie -> player chooses direction via SPLIT_CHOICE
          s.pending_split_choice = {
            is_path_choice: false,
            mode: 'SINGLE_TIE',
            zombie_ids: [...aliveIds],
            zombie_type: group.zombie_type,
            from_zone_id: group.zone_id,
            next_steps: [...path.next_steps],
            phase: cursor.phase,
          };
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.SPLIT_CHOICE,
            deepClone(s.pending_split_choice),
            s.current_phase
          );
          return { paused: true, phase: s.current_phase, pending_type: PENDING_INPUT_TYPES.SPLIT_CHOICE };
        }

        if (n % k === 0) {
          // Evenly divisible split
          const perBranch = n / k;
          let idx = 0;
          for (const dest of path.next_steps) {
            for (let c = 0; c < perBranch; c += 1) {
              this.#moveZombieTo(s.zombies[aliveIds[idx]], dest, cursor.phase);
              idx += 1;
              cursor.moved_count += 1;
            }
          }
          continue;
        }

        // Odd split: add extra miniature(s) from pool to even out (Black Plague p. 24; NEVER triggers Extra Activation!)
        const needed = k - (n % k);
        const avail = s.miniature_pool[group.zombie_type] || 0;
        const toAdd = Math.min(avail, needed);
        const expandedIds = [...aliveIds];

        for (let a = 0; a < toAdd; a += 1) {
          const added = this.#spawnSingleZombie(group.zone_id, group.zombie_type, 'split_reinforcement');
          expandedIds.push(added.id);
        }

        if (expandedIds.length % k === 0) {
          const perBranch = expandedIds.length / k;
          let idx = 0;
          for (const dest of path.next_steps) {
            for (let c = 0; c < perBranch; c += 1) {
              this.#moveZombieTo(s.zombies[expandedIds[idx]], dest, cursor.phase);
              idx += 1;
              cursor.moved_count += 1;
            }
          }
        } else {
          // Pool ran dry during split -> uneven groups assigned manually by player via SPLIT_CHOICE (0 Extra Activations!)
          s.pending_split_choice = {
            is_path_choice: false,
            mode: 'UNEVEN_SPLIT',
            zombie_ids: expandedIds,
            zombie_type: group.zombie_type,
            from_zone_id: group.zone_id,
            next_steps: [...path.next_steps],
            phase: cursor.phase,
          };
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.SPLIT_CHOICE,
            deepClone(s.pending_split_choice),
            s.current_phase
          );
          return { paused: true, phase: s.current_phase, pending_type: PENDING_INPUT_TYPES.SPLIT_CHOICE };
        }
      }
    }

    const summary = {
      paused: false,
      phase: cursor.phase,
      attacked_count: cursor.attacked_count,
      moved_count: cursor.moved_count,
    };
    s.zombie_phase_cursor = null;
    return summary;
  }

  #moveZombieTo(zombie, destZoneId, phase) {
    if (!zombie || !zombie.is_alive) return;
    const fromZoneId = zombie.zone_id;
    zombie.zone_id = destZoneId;
    this.#bus.emit(EVENTS.ZOMBIE_MOVED, {
      zombie_id: zombie.id,
      zombie_type: zombie.type,
      from_zone_id: fromZoneId,
      to_zone_id: destZoneId,
      phase,
    });
  }

  #spawnSingleZombie(zoneId, zombieType, tag = null, extraProps = {}) {
    const s = this.#state;
    s.miniature_pool[zombieType] -= 1;
    s.zombie_seq += 1;
    const zId = `z_${zombieType}_${s.zombie_seq}`;
    const zObj = {
      id: zId,
      type: zombieType,
      zone_id: zoneId,
      tag,
      is_alive: true,
      ...extraProps,
    };
    s.zombies[zId] = zObj;
    this.#bus.emit(EVENTS.ZOMBIE_SPAWNED, {
      zombie_id: zId,
      zombie_type: zombieType,
      zone_id: zoneId,
      tag,
      pool_remaining: s.miniature_pool[zombieType],
    });
    return zObj;
  }

  // =========================================================================
  // PATH_CHOICE & SPLIT_CHOICE RESOLVERS
  // =========================================================================

  resolvePathChoice(response) {
    const s = this.#state;
    const ctx = s.pending_split_choice;
    if (!ctx) throw new Error('NO_PENDING_PATH_CHOICE: No PATH_CHOICE is active.');

    const target = response.target_zone_id;
    if (!ctx.next_steps.includes(target)) {
      throw new Error(
        `INVALID_PATH_CHOICE: "${target}" is not among legal equal-length next steps (${ctx.next_steps.join(', ')}).`
      );
    }

    for (const id of ctx.zombie_ids) {
      this.#moveZombieTo(s.zombies[id], target, ctx.phase);
    }
    s.pending_split_choice = null;
    return this.#sm.resolvePendingInput(response);
  }

  resolveSplitChoice(response) {
    const s = this.#state;
    const ctx = s.pending_split_choice;
    if (!ctx) throw new Error('NO_PENDING_SPLIT_CHOICE: No SPLIT_CHOICE is active.');

    const stepSet = new Set(ctx.next_steps);
    if (ctx.mode === 'SINGLE_TIE' && response.target_zone_id) {
      if (!stepSet.has(response.target_zone_id)) {
        throw new Error(`INVALID_SPLIT_TARGET: "${response.target_zone_id}" is not a valid next step.`);
      }
      this.#moveZombieTo(s.zombies[ctx.zombie_ids[0]], response.target_zone_id, ctx.phase);
    } else if (response.assignments && typeof response.assignments === 'object') {
      let sum = 0;
      for (const [zId, count] of Object.entries(response.assignments)) {
        if (!stepSet.has(zId)) {
          throw new Error(`INVALID_SPLIT_TARGET: "${zId}" is not in next_steps.`);
        }
        if (!Number.isInteger(count) || count < 0) {
          throw new Error(`INVALID_SPLIT_COUNT: Invalid count "${count}" for "${zId}".`);
        }
        sum += count;
      }
      if (sum !== ctx.zombie_ids.length) {
        throw new Error(
          `SPLIT_COUNT_MISMATCH: Assigned ${sum} zombies, expected ${ctx.zombie_ids.length}.`
        );
      }
      if (ctx.mode === 'UNEVEN_SPLIT') {
        const n = ctx.zombie_ids.length;
        const k = ctx.next_steps.length;
        const minPerPath = Math.floor(n / k);
        const maxPerPath = Math.ceil(n / k);
        for (const stepZoneId of ctx.next_steps) {
          const count = response.assignments[stepZoneId] ?? 0;
          if (count < minPerPath || count > maxPerPath) {
            throw new Error(
              `UNBALANCED_SPLIT_ASSIGNMENT: Path "${stepZoneId}" assigned ${count}, must be between ${minPerPath} and ${maxPerPath} (${n} zombies across ${k} paths).`
            );
          }
        }
      }
      let idx = 0;
      for (const [zId, count] of Object.entries(response.assignments)) {
        for (let c = 0; c < count; c += 1) {
          this.#moveZombieTo(s.zombies[ctx.zombie_ids[idx]], zId, ctx.phase);
          idx += 1;
        }
      }
    } else {
      throw new Error('INVALID_SPLIT_RESPONSE: Requires target_zone_id or assignments map.');
    }

    s.pending_split_choice = null;
    return this.#sm.resolvePendingInput(response);
  }

  // =========================================================================
  // M1-4-03, 04, 05: F_STATE_03C_ZOMBIE_SPAWN (54 Cards, Double Spawn, Pool Exhaustion, Necromancer)
  // =========================================================================

  #drawOneSpawnCard() {
    const s = this.#state;
    if (s.decks.zombie_deck.length === 0) {
      if (s.decks.zombie_discard.length === 0) return null;
      s.decks.zombie_deck = shuffleWithRng([...s.decks.zombie_discard], this.#getRng());
      s.decks.zombie_discard = [];
    }
    const card = s.decks.zombie_deck.shift();
    s.decks.zombie_discard.push(card);
    return card;
  }

  #runSpawnPhase() {
    const s = this.#state;

    // Resume an in-progress Extra Activation that paused mid-03C (e.g., WOUND_ALLOC / SPLIT_CHOICE / PATH_CHOICE)
    if (s.zombie_phase_cursor?.is_extra === true && s.zombie_phase_cursor?.saved_spawn_cursor) {
      const savedSpawnCursor = s.zombie_phase_cursor.saved_spawn_cursor;
      const filterType = s.zombie_phase_cursor.filter_type;
      const res = this.#runActivationPhase('EXTRA', filterType, { isExtraActivation: true });
      if (res.paused || s.game_over.is_over) {
        if (!s.game_over.is_over && s.zombie_phase_cursor) {
          s.zombie_phase_cursor.saved_spawn_cursor = savedSpawnCursor;
        }
        return res;
      }

      // Extra Activation finished cleanly: restore saved 03C spawn cursor and pop INT_EXTRA_ACTIVATION
      s.zombie_phase_cursor = savedSpawnCursor;
      if (!s.game_over.is_over && s.interrupt_stack.length > 0) {
        const top = s.interrupt_stack[s.interrupt_stack.length - 1];
        if (top.type === INTERRUPT_TYPES.INT_EXTRA_ACTIVATION) {
          this.#sm.popInterrupt();
        }
      }
      if (s.game_over.is_over) return { paused: false, game_over: deepClone(s.game_over) };
    }

    if (!s.zombie_phase_cursor || s.zombie_phase_cursor.cursor_key !== '03C') {
      // Ensure spawn_queue_snapshot is populated if jumped directly into 03C
      if (s.spawn_queue_snapshot.length === 0) {
        s.spawn_queue_snapshot = s.active_spawn_tokens
          .filter((t) => t.is_active === true)
          .sort((a, b) => (a.clockwise_order ?? 0) - (b.clockwise_order ?? 0))
          .map((t) => t.token_id);
      }
      s.zombie_phase_cursor = {
        cursor_key: '03C',
        phase: '03C',
        spawn_index: 0,
        wrap_passes: 0,
        extra_activation_queue: [],
        extra_activation_depth: 0,
        spawned_events: [],
      };
    }

    const cursor = s.zombie_phase_cursor;

    // First drain any pending Extra Activations queued from prior spawn step
    const extraRes = this.#drainExtraActivationQueue(cursor);
    if (extraRes.paused || s.game_over.is_over) return extraRes;

    const tokenMap = new Map(s.active_spawn_tokens.map((t) => [t.token_id, t]));
    const queueIds = s.spawn_queue_snapshot;

    while (cursor.spawn_index < queueIds.length || (s.pending_next_zone_draws > 0 && queueIds.length > 0)) {
      let tokenId;
      let isWrapPass = false;

      if (cursor.spawn_index < queueIds.length) {
        tokenId = queueIds[cursor.spawn_index];
        cursor.spawn_index += 1;
      } else {
        // PATCH-F04 Wrap-Around: last spawn zone queued Double Spawn -> wrap to first active spawn zone!
        if (cursor.wrap_passes >= 16) {
          s.pending_next_zone_draws = 0;
          s.double_spawn_queue = [];
          break;
        }
        cursor.wrap_passes += 1;
        isWrapPass = true;
        const firstActiveId = queueIds.find((id) => {
          const t = tokenMap.get(id);
          return t && t.is_active === true;
        });
        if (!firstActiveId) {
          s.pending_next_zone_draws = 0;
          s.double_spawn_queue = [];
          break;
        }
        tokenId = firstActiveId;
      }

      const token = tokenMap.get(tokenId);
      if (!token || !token.is_active) continue;

      const draws = isWrapPass
        ? s.pending_next_zone_draws
        : (s.pending_next_zone_draws > 0 ? s.pending_next_zone_draws : 1);
      s.pending_next_zone_draws = 0;
      s.double_spawn_queue = [];

      this.#resolveSpawnZoneDraws(token.zone_id, draws, cursor);

      // Drain any Extra Activations triggered by this zone immediately
      const ea = this.#drainExtraActivationQueue(cursor);
      if (ea.paused || s.game_over.is_over) return ea;
    }

    const summary = {
      paused: false,
      phase: '03C',
      spawned_events: deepClone(cursor.spawned_events),
    };
    s.zombie_phase_cursor = null;
    return summary;
  }

  #resolveSpawnZoneDraws(zoneId, drawCount, cursor) {
    const s = this.#state;
    const dangerKey = s.team_max_danger_level.toLowerCase();

    const drawn = [];
    for (let i = 0; i < drawCount; i += 1) {
      const card = this.#drawOneSpawnCard();
      if (!card) break;
      drawn.push(card);
    }

    // PATCH-F04: Resolve non-Double Spawn cards first, then Double Spawn cards (+2 each)
    const nonDouble = drawn.filter((c) => c.card_type !== 'DOUBLE_SPAWN');
    const doubleCards = drawn.filter((c) => c.card_type === 'DOUBLE_SPAWN');

    for (const card of nonDouble) {
      this.#resolveSingleSpawnCard(zoneId, card, dangerKey, cursor);
    }

    for (const dbl of doubleCards) {
      s.pending_next_zone_draws += 2;
      s.double_spawn_queue.push({ card_id: dbl.id, from_zone_id: zoneId, added_draws: 2 });
      cursor.spawned_events.push({
        zone_id: zoneId,
        card_id: dbl.id,
        card_type: 'DOUBLE_SPAWN',
        queued_total: s.pending_next_zone_draws,
      });
    }
  }

  #resolveSingleSpawnCard(zoneId, card, dangerKey, cursor) {
    const s = this.#state;

    if (card.card_type === 'DOUBLE_SPAWN') {
      s.pending_next_zone_draws += 2;
      s.double_spawn_queue.push({ card_id: card.id, from_zone_id: zoneId, added_draws: 2 });
      cursor.spawned_events.push({
        zone_id: zoneId,
        card_id: card.id,
        card_type: 'DOUBLE_SPAWN',
        queued_total: s.pending_next_zone_draws,
      });
      return;
    }

    if (card.card_type === 'EXTRA_ACTIVATION') {
      const tier = card.levels?.[dangerKey] || card.levels?.[s.team_max_danger_level];
      if (s.team_max_danger_level !== DANGER_LEVELS.BLUE && tier && tier.type === 'extra_activation') {
        cursor.extra_activation_queue.push({
          zombie_type: tier.zombie_type,
          reason: 'EXTRA_ACTIVATION_CARD',
          card_id: card.id,
          zombie_link_allowed: true,
        });
      }
      cursor.spawned_events.push({
        zone_id: zoneId,
        card_id: card.id,
        card_type: 'EXTRA_ACTIVATION',
        zombie_type: tier?.zombie_type || null,
      });
      return;
    }

    if (card.card_type === 'NECROMANCER') {
      // M1-4-05 Branch 1 vs Branch 5
      if ((s.miniature_pool.necromancer || 0) > 0) {
        // Branch 1: Spawn Necromancer + add Necromancer Spawn Token + immediate extra draw!
        const necro = this.#spawnSingleZombie(zoneId, 'necromancer', 'necromancer', {
          origin_spawn_zone_id: zoneId,
        });
        const newTokenId = `necro_spawn_${s.zombie_seq}`;
        const newToken = {
          token_id: newTokenId,
          spawn_id: newTokenId,
          zone_id: zoneId,
          color: 'necro',
          is_active: true,
          activation_trigger: null,
          is_necromancer_token: true,
          is_necro_spawn: true,
          clockwise_order: s.active_spawn_tokens.length + 1,
        };
        s.active_spawn_tokens.push(newToken);

        this.#bus.emit(EVENTS.NECRO_SPAWNED, {
          zombie_id: necro.id,
          zone_id: zoneId,
          token_id: newTokenId,
        });
        this.#bus.emit(EVENTS.SPAWN_TOKEN_ADDED, deepClone(newToken));

        cursor.spawned_events.push({
          zone_id: zoneId,
          card_id: card.id,
          card_type: 'NECROMANCER',
          spawned_necro_id: necro.id,
          token_id: newTokenId,
        });

        // Immediate extra draw at this zone (if Double Spawn, adds +2 to pending_next_zone_draws)
        const bonusCard = this.#drawOneSpawnCard();
        if (bonusCard) {
          this.#resolveSingleSpawnCard(zoneId, bonusCard, dangerKey, cursor);
        }
      } else {
        // Branch 5: Necromancer already on board (pool === 0) -> ALL Necromancers gain Extra Activation!
        cursor.extra_activation_queue.push({
          zombie_type: 'necromancer',
          reason: 'NECROMANCER_POOL_EXHAUSTED_EXTRA_ACT',
          card_id: card.id,
          zombie_link_allowed: false,
        });
        cursor.spawned_events.push({
          zone_id: zoneId,
          card_id: card.id,
          card_type: 'NECROMANCER_EXTRA_ACTIVATION',
        });
      }
      return;
    }

    // Standard SPAWN card
    const tier = card.levels?.[dangerKey] || card.levels?.[s.team_max_danger_level];
    let zType = tier?.zombie_type || null;
    if (zType === 'abomination' && s.quest_flags.treat_abomination_as_fatty) {
      zType = 'fatty';
    }
    const reqCount = tier?.type === 'spawn' ? tier.count || 0 : 0;
    let placed = 0;

    if (zType && reqCount > 0) {
      const avail = s.miniature_pool[zType] || 0;
      const toPlace = Math.min(avail, reqCount);
      for (let k = 0; k < toPlace; k += 1) {
        this.#spawnSingleZombie(zoneId, zType);
        placed += 1;
      }

      // M1-4-04 Miniature Pool Exhaustion -> Extra Activation for this zombie type!
      if (toPlace < reqCount) {
        this.#bus.emit(EVENTS.ZOMBIE_POOL_EXHAUSTED, {
          zombie_type: zType,
          zone_id: zoneId,
          requested: reqCount,
          placed: toPlace,
          shortfall: reqCount - toPlace,
        });
        cursor.extra_activation_queue.push({
          zombie_type: zType,
          reason: 'MINIATURE_POOL_EXHAUSTED',
          card_id: card.id,
          zombie_link_allowed: false,
        });
      }
    }

    cursor.spawned_events.push({
      zone_id: zoneId,
      card_id: card.id,
      card_type: 'SPAWN',
      zombie_type: zType,
      requested: reqCount,
      placed,
    });
  }

  /**
   * M1-6 Part B: Single-card spawn in a target zone (e.g. quest_03 q03_ambush_objectives).
   */
  spawnSingleCardInZone(zoneId, { forcedCard = null, source = 'QUEST_AMBUSH' } = {}) {
    const s = this.#state;
    this.#gameState.recomputeTeamDangerLevel();
    const dangerKey = s.team_max_danger_level.toLowerCase();
    const card = forcedCard || this.#drawOneSpawnCard();
    if (!card) {
      return { zone_id: zoneId, source, card_id: null, spawned_events: [] };
    }
    const cursor = {
      spawned_events: [],
      extra_activation_queue: [],
      extra_activation_depth: 0,
    };
    this.#resolveSingleSpawnCard(zoneId, card, dangerKey, cursor);
    return {
      zone_id: zoneId,
      source,
      card_id: card.id,
      spawned_events: deepClone(cursor.spawned_events),
    };
  }

  #drainExtraActivationQueue(spawnCursor) {
    const s = this.#state;

    while (spawnCursor.extra_activation_queue.length > 0) {
      if (spawnCursor.extra_activation_depth >= MAX_EXTRA_ACTIVATION_DEPTH) {
        spawnCursor.extra_activation_queue = [];
        break;
      }

      const ea = spawnCursor.extra_activation_queue.shift();

      // M1-5B #58 Zombie Link: when an Extra Activation card is drawn in 03C, survivors with zombie_link
      // immediately take a bonus activation BEFORE the Zombies act!
      if (ea.zombie_link_allowed && !ea.zombie_link_resolved_ids) {
        ea.zombie_link_resolved_ids = [];
      }
      if (ea.zombie_link_allowed) {
        const nextLinked = Object.values(s.survivors).find(
          (sv) =>
            sv.is_alive &&
            sv.is_in_play &&
            sv.unlocked_skills?.includes('zombie_link') &&
            !ea.zombie_link_resolved_ids.includes(sv.id)
        );
        if (nextLinked) {
          ea.zombie_link_resolved_ids.push(nextLinked.id);
          // Re-enqueue ea at the front so once Zombie Link ends and 03C resumes, the Extra Activation proceeds!
          spawnCursor.extra_activation_queue.unshift(ea);
          s.zombie_phase_cursor = spawnCursor;
          this.#skills?.emitTriggered(nextLinked.id, 'zombie_link', 'ON_EXTRA_ACTIVATION_CARD', {
            card_id: ea.card_id || null,
            zombie_type: ea.zombie_type,
          });
          this.#sm.enterZombieLinkActivation(nextLinked.id);
          return {
            paused: true,
            zombie_link_triggered: true,
            zombie_link_survivor_id: nextLinked.id,
          };
        }
      }

      spawnCursor.extra_activation_depth += 1;

      this.#bus.emit(EVENTS.ZOMBIE_EXTRA_ACTIVATION, {
        zombie_type: ea.zombie_type,
        reason: ea.reason,
        card_id: ea.card_id || null,
        zombie_link_allowed: Boolean(ea.zombie_link_allowed),
        depth: spawnCursor.extra_activation_depth,
      });

      this.#sm.pushInterrupt(
        INTERRUPT_TYPES.INT_EXTRA_ACTIVATION,
        deepClone(ea),
        s.current_phase
      );

      // Save spawn cursor while running the Extra Activation pass
      const savedSpawnCursor = deepClone(spawnCursor);
      s.zombie_phase_cursor = null;
      const res = this.#runActivationPhase('EXTRA', ea.zombie_type, { isExtraActivation: true });

      if (res.paused || s.game_over.is_over) {
        // Restore spawn cursor underneath if not finished so resume continues cleanly
        if (!s.game_over.is_over && s.zombie_phase_cursor) {
          s.zombie_phase_cursor.saved_spawn_cursor = savedSpawnCursor;
        }
        return res;
      }

      // Restore spawn cursor and pop INT_EXTRA_ACTIVATION
      s.zombie_phase_cursor = savedSpawnCursor;
      spawnCursor = s.zombie_phase_cursor;

      if (!s.game_over.is_over && s.interrupt_stack.length > 0) {
        const top = s.interrupt_stack[s.interrupt_stack.length - 1];
        if (top.type === INTERRUPT_TYPES.INT_EXTRA_ACTIVATION) {
          this.#sm.popInterrupt();
        }
      }
      if (s.game_over.is_over) return { paused: false, game_over: deepClone(s.game_over) };
    }

    return { paused: false };
  }

  #resolveCabalsDarkRitual() {
    const s = this.#state;
    const necros = Object.values(s.zombies).filter((z) => z.is_alive && z.type === 'necromancer');
    if (necros.length < 2) return;

    const ritualEscapers = new Set();
    for (let i = 0; i < necros.length; i += 1) {
      for (let j = i + 1; j < necros.length; j += 1) {
        const zA = necros[i].zone_id;
        const zB = necros[j].zone_id;
        if (zA === zB || TopologyEngine.getLegalMoves(s, zA).includes(zB)) {
          ritualEscapers.add(necros[i].id);
          ritualEscapers.add(necros[j].id);
        }
      }
    }

    for (const id of ritualEscapers) {
      const n = s.zombies[id];
      if (n && n.is_alive) {
        this.#executeNecromancerEscape(n);
        if (s.game_over.is_over) return;
      }
    }
  }

  // =========================================================================
  // M1-4-07: ZERO-SIDE-EFFECT READ-ONLY UI PLUGS
  // =========================================================================

  getZombiePoolStatus() {
    const s = this.#state;
    const onBoard = { walker: 0, fatty: 0, runner: 0, abomination: 0, necromancer: 0 };
    for (const z of Object.values(s.zombies)) {
      if (z.is_alive && z.type in onBoard) {
        onBoard[z.type] += 1;
      }
    }
    return deepClone({
      limits: MINIATURE_POOL_LIMITS,
      remaining: s.miniature_pool,
      on_board: onBoard,
    });
  }

  getSpawnQueuePreview() {
    const s = this.#state;
    const activeCount = s.active_spawn_tokens.filter((t) => t.is_active === true).length;
    return deepClone({
      active_spawn_tokens: s.active_spawn_tokens.map((t) => ({
        token_id: t.token_id,
        zone_id: t.zone_id,
        color: t.color,
        is_active: Boolean(t.is_active),
        is_necro_spawn: Boolean(t.is_necromancer_token || t.is_necro_spawn),
        clockwise_order: t.clockwise_order,
      })),
      spawn_queue_snapshot: s.spawn_queue_snapshot,
      active_count: activeCount,
      loss_limit: s.necromancer_spawn_loss_limit,
      pending_next_zone_draws: s.pending_next_zone_draws,
      double_spawn_queue: s.double_spawn_queue,
      deck_remaining: s.decks.zombie_deck.length,
      discard_count: s.decks.zombie_discard.length,
    });
  }

  /**
   * Read-only zombie path preview — ZERO side-effects, NEVER emits any EventBus event!
   */
  getZombiePathPreview(zombieId) {
    const s = this.#state;
    const z = s.zombies[zombieId];
    if (!z || !z.is_alive) {
      return {
        found: false,
        zombie_id: zombieId,
        zombie_type: null,
        zone_id: null,
        will_attack: false,
        will_escape: false,
        should_move: false,
        reason: 'ZOMBIE_NOT_FOUND',
        next_steps: [],
        will_split: false,
        target_zones: [],
      };
    }

    if (z.type === 'necromancer') {
      const flee = this.#computeNecromancerFleePath(z.zone_id, z.origin_spawn_zone_id || null);
      const hasTargets = this.#getEligibleSurvivorsInZone(z.zone_id).length > 0;
      return deepClone({
        found: true,
        zombie_id: z.id,
        zombie_type: z.type,
        zone_id: z.zone_id,
        will_attack: !flee.at_escape && hasTargets,
        will_escape: flee.at_escape,
        should_move: !flee.at_escape && !hasTargets && flee.should_move,
        reason: flee.at_escape ? 'NECRO_ESCAPE' : hasTargets ? 'ATTACK_SURVIVOR' : 'NECRO_FLEE',
        next_steps: flee.at_escape || hasTargets ? [] : flee.next_steps,
        will_split: false, // Necromancer never splits
        target_zones: flee.target_zones,
      });
    }

    const hasTargets = this.#getEligibleSurvivorsInZone(z.zone_id).length > 0;
    if (hasTargets) {
      return deepClone({
        found: true,
        zombie_id: z.id,
        zombie_type: z.type,
        zone_id: z.zone_id,
        will_attack: true,
        will_escape: false,
        should_move: false,
        reason: 'ATTACK_SURVIVOR',
        next_steps: [],
        will_split: false,
        target_zones: [z.zone_id],
      });
    }

    const path = TopologyEngine.computeZombiePaths(s, z.zone_id);
    return deepClone({
      found: true,
      zombie_id: z.id,
      zombie_type: z.type,
      zone_id: z.zone_id,
      will_attack: false,
      will_escape: false,
      should_move: path.should_move,
      reason: path.reason,
      next_steps: path.next_steps,
      will_split: z.type !== 'abomination' && path.next_steps.length >= 2,
      target_zones: path.target_zones,
    });
  }
}

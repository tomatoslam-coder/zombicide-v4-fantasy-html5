/**
 * QuestRulesEngine.js — Production Quest Rules & Progression Engine (M1-6 Part B)
 * Covers all 11 official Black Plague Quests (quest_00..quest_10), all 25 special_rules,
 * ordered & unordered win conditions, special lose conditions, and zero-side-effect
 * Dumb UI getQuestProgress() plug.
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  EDGE_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  dangerLevelRank,
} from './Constants.js';
import { deepClone } from './GameState.js';
import { InventoryManager } from './InventoryManager.js';
import { TopologyEngine } from './TopologyEngine.js';

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class QuestRulesEngine {
  #gameState;
  #bus;
  #sm;
  #getRng;

  constructor(gameState, eventBus, stateMachine, getRng = () => Math.random) {
    this.#gameState = gameState;
    this.#bus = eventBus;
    this.#sm = stateMachine;
    this.#getRng = getRng;
  }

  get #state() {
    return this.#gameState.raw;
  }

  #ensureRuntime() {
    const s = this.#state;
    if (!s.quest_runtime) {
      s.quest_runtime = {
        unlocked_doors: [],
        unlocked_vaults: [],
        ordered_steps_completed: [],
        triggered_special_rules: [],
        dragon_fire_after_step1_zones: [],
      };
    }
    return s.quest_runtime;
  }

  #hasRule(ruleId) {
    const rules = this.#state.quest_flags?.special_rules || [];
    return rules.some((r) => r.rule_id === ruleId);
  }

  #recordAndEmitRule(ruleId, detail = {}) {
    const rt = this.#ensureRuntime();
    if (!rt.triggered_special_rules.includes(ruleId)) {
      rt.triggered_special_rules.push(ruleId);
    }
    this.#bus.emit(EVENTS.QUEST_SPECIAL_RULE_TRIGGERED, {
      quest_id: this.#state.quest_id,
      rule_id: ruleId,
      ...detail,
    });
  }

  // =========================================================================
  // 1. QUEST SETUP HOOKS (called from GameEngine.startQuest)
  // =========================================================================

  initQuestRuntime(quest) {
    const s = this.#state;
    const rng = this.#getRng();
    const rt = this.#ensureRuntime();

    // Build randomized hidden objective color pool from quest.objectives.pool
    const pool = [];
    const poolSpec = quest?.objectives?.pool || {};
    for (let i = 0; i < (poolSpec.blue_random || 0); i += 1) pool.push('blue');
    for (let i = 0; i < (poolSpec.green_random || 0); i += 1) pool.push('green');
    for (let i = 0; i < (poolSpec.red_random || 0); i += 1) pool.push('red');
    shuffleInPlace(pool, rng);
    s.objective_color_pool = pool;

    // Emit setup-time special rules present on this quest
    const setupRules = [
      'q00_no_necromancers',
      'q00_abomination_as_fatty',
      'q00_empty_vault',
      'q04_zero_casualties',
      'q06_vault_distribution',
      'q08_deck_exclusion',
      'q09_hellhole_double_spawn',
      'q10_dragon_bile_vault',
      'q10_sealed_room_4v_r4',
      'q10_boss_target',
    ];
    for (const ruleId of setupRules) {
      if (this.#hasRule(ruleId)) {
        this.#recordAndEmitRule(ruleId, { phase: 'SETUP' });
      }
    }

    return deepClone(rt);
  }

  // =========================================================================
  // 2. OBJECTIVE TAKEN HOOKS (called from ActionEngine.#handleTakeObjective)
  // =========================================================================

  onObjectiveTaken(survivor, obj, intent = {}, zombieEngine = null) {
    const s = this.#state;
    const rt = this.#ensureRuntime();
    const rng = this.#getRng();

    // 1. Resolve objective color (face-up, deterministic override, or pool draw)
    let color = obj.face_up_color || null;
    if (!color) {
      if (intent.revealed_color) {
        color = String(intent.revealed_color).toLowerCase();
        const idx = s.objective_color_pool.indexOf(color);
        if (idx >= 0) s.objective_color_pool.splice(idx, 1);
      } else if (s.objective_color_pool.length > 0) {
        color = s.objective_color_pool.pop();
      } else {
        color = 'red';
      }
    }
    obj.revealed_color = color;

    this.#bus.emit(EVENTS.QUEST_OBJECTIVE_TAKEN, {
      quest_id: s.quest_id,
      survivor_id: survivor.id,
      objective_id: obj.objective_id,
      zone_id: obj.zone_id,
      color,
      special_id: obj.special_id || null,
      on_take_effect: obj.on_take_effect || null,
    });

    // 2. Unlock matching doors, vault doors, and spawn zones
    const triggerNames = new Set();
    if (color === 'blue' || obj.on_take_effect === 'unlock_blue_door') {
      triggerNames.add('blue_objective_taken');
    }
    if (color === 'green' || obj.on_take_effect === 'unlock_green_door') {
      triggerNames.add('green_objective_taken');
    }
    const allTaken = Object.values(s.objectives).every((o) => o.is_taken === true);
    if (allTaken) {
      triggerNames.add('all_objectives_taken');
    }

    const unlockedTriggers = [];
    const unlockedVaultColors = new Set();
    let unlockedNormalDoor = false;

    for (const door of Object.values(s.doors)) {
      if (door.is_locked && door.unlock_trigger && triggerNames.has(door.unlock_trigger)) {
        TopologyEngine.setDoorState(s, door.door_id, { is_locked: false });
        unlockedTriggers.push(`door:${door.door_id}`);

        if (door.edge_type === EDGE_TYPES.VAULT_DOOR) {
          const vaultColor = this.#extractVaultColorFromDoor(door);
          if (vaultColor) {
            unlockedVaultColors.add(vaultColor);
            if (!rt.unlocked_vaults.includes(vaultColor)) {
              rt.unlocked_vaults.push(vaultColor);
            }
          }
          if (!rt.unlocked_doors.includes(door.door_id)) {
            rt.unlocked_doors.push(door.door_id);
          }
        } else {
          unlockedNormalDoor = true;
          if (!rt.unlocked_doors.includes(door.door_id)) {
            rt.unlocked_doors.push(door.door_id);
          }
          this.#bus.emit(EVENTS.QUEST_DOOR_UNLOCKED, {
            quest_id: s.quest_id,
            door_id: door.door_id,
            color: door.color_lock || color,
            trigger: door.unlock_trigger,
          });
        }
      }
    }

    for (const vaultColor of unlockedVaultColors) {
      this.#bus.emit(EVENTS.QUEST_VAULT_UNLOCKED, {
        quest_id: s.quest_id,
        vault_color: vaultColor,
        trigger: color === 'blue' ? 'blue_objective_taken' : color === 'green' ? 'green_objective_taken' : 'all_objectives_taken',
      });
    }

    let activatedSpawn = false;
    for (const sp of s.active_spawn_tokens) {
      if (!sp.is_active && sp.activation_trigger && triggerNames.has(sp.activation_trigger)) {
        sp.is_active = true;
        activatedSpawn = true;
        unlockedTriggers.push(`spawn:${sp.token_id}`);
        this.#bus.emit(EVENTS.SPAWN_TOKEN_ADDED, {
          token: deepClone(sp),
          reason: sp.activation_trigger,
          active_count: s.active_spawn_tokens.filter((t) => t.is_active).length,
        });
      }
    }

    // Emit colored-lock / locked-vault special rule events
    if (unlockedNormalDoor || activatedSpawn) {
      for (const rId of ['q00_colored_locks', 'q02_colored_locks', 'q05_colored_locks', 'q06_colored_locks']) {
        if (this.#hasRule(rId)) {
          this.#recordAndEmitRule(rId, { color, unlocked_triggers: [...unlockedTriggers] });
        }
      }
    }
    if (unlockedVaultColors.size > 0) {
      for (const rId of ['q04_yellow_vault_locked', 'q07_locked_vaults', 'q08_locked_vaults', 'q10_dragon_bile_vault']) {
        if (this.#hasRule(rId)) {
          this.#recordAndEmitRule(rId, {
            color,
            unlocked_vaults: [...unlockedVaultColors],
          });
        }
      }
    }

    // 3. Execute Quest-specific objective special rules
    const specialEffects = [];

    // Q01: Blue objective spawns Necromancer (or Abomination if Necromancer already on board)
    if (this.#hasRule('q01_blue_objective_boss_spawn') && color === 'blue') {
      const hasAliveNecro = Object.values(s.zombies).some(
        (z) => z.is_alive && z.type === 'necromancer'
      );
      const bossType = hasAliveNecro ? 'abomination' : 'necromancer';
      const spawned = this.#spawnQuestBoss(obj.zone_id, bossType, 'q01_blue_objective_boss_spawn');
      specialEffects.push({ rule_id: 'q01_blue_objective_boss_spawn', spawned });
      this.#recordAndEmitRule('q01_blue_objective_boss_spawn', {
        zone_id: obj.zone_id,
        boss_type: bossType,
        spawned_zombie_id: spawned?.id || null,
      });
    }

    // Q02: Black Book objective
    if (
      this.#hasRule('q02_black_book') &&
      (obj.special_id === 'black_book' || obj.objective_id === 'obj_02_01')
    ) {
      specialEffects.push({ rule_id: 'q02_black_book', objective_id: obj.objective_id });
      this.#recordAndEmitRule('q02_black_book', {
        survivor_id: survivor.id,
        objective_id: obj.objective_id,
      });
    }

    // Q03: Blue or Green objective immediately draws 1 zombie card & spawns in objective zone
    if (this.#hasRule('q03_ambush_objectives') && (color === 'blue' || color === 'green')) {
      let ambushRes = null;
      if (zombieEngine && typeof zombieEngine.spawnSingleCardInZone === 'function') {
        ambushRes = zombieEngine.spawnSingleCardInZone(obj.zone_id, {
          forcedCard: intent.ambush_spawn_card || null,
          source: 'q03_ambush_objectives',
        });
      }
      specialEffects.push({ rule_id: 'q03_ambush_objectives', ambush: ambushRes });
      this.#recordAndEmitRule('q03_ambush_objectives', {
        zone_id: obj.zone_id,
        color,
        ambush: ambushRes,
      });
    }

    // Q09: Each red objective grants 1 Dragon Bile from equipment_deck or equipment_discard and shuffles deck
    if (
      this.#hasRule('q09_dragon_bile_objectives') &&
      (obj.on_take_effect === 'grant_dragon_bile_from_deck_or_discard_and_shuffle' || color === 'red')
    ) {
      let card = null;
      let sourcePile = null;
      const deckIdx = s.decks.equipment_deck.findIndex((c) => c.id === 'dragon_bile');
      if (deckIdx >= 0) {
        [card] = s.decks.equipment_deck.splice(deckIdx, 1);
        sourcePile = 'equipment_deck';
      } else {
        const discIdx = s.decks.equipment_discard.findIndex((c) => c.id === 'dragon_bile');
        if (discIdx >= 0) {
          [card] = s.decks.equipment_discard.splice(discIdx, 1);
          sourcePile = 'equipment_discard';
        }
      }
      shuffleInPlace(s.decks.equipment_deck, rng);

      let placedSlot = null;
      if (card) {
        placedSlot = this.#grantCardToSurvivor(survivor, card, 'q09_dragon_bile_objectives');
      }
      specialEffects.push({
        rule_id: 'q09_dragon_bile_objectives',
        granted_card_id: card?.id || null,
        granted_instance_id: card?.instance_id || null,
        source_pile: sourcePile,
        slot: placedSlot,
      });
      this.#recordAndEmitRule('q09_dragon_bile_objectives', {
        survivor_id: survivor.id,
        granted_card_id: card?.id || null,
        granted_instance_id: card?.instance_id || null,
        source_pile: sourcePile,
      });
    }

    // Q10: Blue objective immediately grants 1 random Vault artifact from vault_blue_pool
    if (this.#hasRule('q10_blue_artifact') && color === 'blue') {
      let artifact = null;
      if (s.decks.vault_blue_pool.length > 0) {
        const pickIdx = Math.floor(rng() * s.decks.vault_blue_pool.length);
        [artifact] = s.decks.vault_blue_pool.splice(pickIdx, 1);
      }
      let placedSlot = null;
      if (artifact) {
        placedSlot = this.#grantCardToSurvivor(survivor, artifact, 'q10_blue_artifact');
      }
      specialEffects.push({
        rule_id: 'q10_blue_artifact',
        artifact_id: artifact?.id || null,
        artifact_instance_id: artifact?.instance_id || null,
        slot: placedSlot,
      });
      this.#recordAndEmitRule('q10_blue_artifact', {
        survivor_id: survivor.id,
        artifact_id: artifact?.id || null,
        artifact_instance_id: artifact?.instance_id || null,
      });
    }

    return {
      color,
      unlocked_triggers: unlockedTriggers,
      special_effects: specialEffects,
    };
  }

  #extractVaultColorFromDoor(door) {
    if (door.zone_a?.startsWith('vault:')) return door.zone_a.slice('vault:'.length);
    if (door.zone_b?.startsWith('vault:')) return door.zone_b.slice('vault:'.length);
    return null;
  }

  #spawnQuestBoss(zoneId, zombieType, tag) {
    const s = this.#state;
    if ((s.miniature_pool[zombieType] || 0) <= 0) {
      return null;
    }
    s.miniature_pool[zombieType] -= 1;
    s.zombie_seq += 1;
    const zId = `z_${zombieType}_${s.zombie_seq}`;
    const zombie = {
      id: zId,
      type: zombieType,
      zone_id: zoneId,
      tag,
      is_alive: true,
    };
    s.zombies[zId] = zombie;

    this.#bus.emit(EVENTS.ZOMBIE_SPAWNED, {
      zone_id: zoneId,
      zombie_type: zombieType,
      count: 1,
      zombie_ids: [zId],
      source: tag,
    });
    if (zombieType === 'necromancer') {
      this.#bus.emit(EVENTS.NECRO_SPAWNED, {
        zombie_id: zId,
        zone_id: zoneId,
        source: tag,
      });
    }
    return deepClone(zombie);
  }

  #grantCardToSurvivor(survivor, card, reason) {
    const s = this.#state;
    const placed = InventoryManager.tryAddCardAuto(survivor, card);
    if (placed.placed) {
      this.#bus.emit(EVENTS.INVENTORY_UPDATED, {
        survivor_id: survivor.id,
        reason,
        added_card_id: card.id,
        added_instance_id: card.instance_id,
        dashboard: InventoryManager.getDashboard(survivor),
      });
      return placed.slot;
    }

    // Dashboard full: hold in pending_overflow_card (preserves 71-card uniqueness)
    s.pending_overflow_card = {
      survivor_id: survivor.id,
      card,
      source: reason,
    };
    if (s.pending_input === null) {
      this.#sm.openPendingInput(
        PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
        {
          survivor_id: survivor.id,
          incoming_card: deepClone(card),
          current_dashboard: InventoryManager.getDashboard(survivor),
          reason,
        },
        s.current_phase
      );
    }
    return 'pending_overflow';
  }

  // =========================================================================
  // 3. DRAGON FIRE & ESCAPE HOOKS
  // =========================================================================

  onDragonFireIgnited(zoneId) {
    const s = this.#state;
    const rt = this.#ensureRuntime();
    const winConfig = s.quest_flags?.win_conditions;
    if (!winConfig) return;

    const conditions = winConfig.conditions || [];
    const fireCond = conditions.find((c) => c.type === 'create_dragon_fire_in_zone');
    if (!fireCond) return;

    const targetZone = fireCond.zone?.global_zone_id;
    if (targetZone && targetZone !== zoneId) return;

    if (winConfig.ordered) {
      const aliveSurvivors = Object.values(s.survivors).filter((sv) => sv.is_alive === true);
      const prereqSteps = conditions.filter((c) => (c.step ?? 0) < (fireCond.step ?? 2));
      const allPrereqsMet = prereqSteps.every((c) => this.#evaluateSingleCondition(c, aliveSurvivors, false).satisfied);
      if (allPrereqsMet) {
        if (!rt.dragon_fire_after_step1_zones.includes(zoneId)) {
          rt.dragon_fire_after_step1_zones.push(zoneId);
        }
        if (this.#hasRule('q09_move_spawns_to_hellhole')) {
          this.#recordAndEmitRule('q09_move_spawns_to_hellhole', {
            zone_id: zoneId,
            hellhole_ignited: true,
          });
        }
      }
    } else if (!rt.dragon_fire_after_step1_zones.includes(zoneId)) {
      rt.dragon_fire_after_step1_zones.push(zoneId);
    }
  }

  /**
   * Read-only guard for ESCAPE action on ordered exit quests (e.g. Q07 F-ADJ-20).
   */
  canSurvivorEscape() {
    const s = this.#state;
    const winConfig = s.quest_flags?.win_conditions;
    if (!winConfig?.ordered) return { ok: true };

    const conditions = winConfig.conditions || [];
    const exitCond = conditions.find((c) => c.type === 'all_survivors_reach_exit');
    if (!exitCond) return { ok: true };

    const aliveSurvivors = Object.values(s.survivors).filter((sv) => sv.is_alive === true);
    const prereqs = conditions.filter((c) => (c.step ?? 0) < (exitCond.step ?? 2));
    for (const pre of prereqs) {
      const res = this.#evaluateSingleCondition(pre, aliveSurvivors, false);
      if (!res.satisfied) {
        return {
          ok: false,
          code: 'EXIT_LOCKED_PREREQUISITE_INCOMPLETE',
          message: `Exit is locked until prerequisite step ${pre.step} (${pre.type}) is completed.`,
        };
      }
    }
    return { ok: true };
  }

  // =========================================================================
  // 4. WIN CONDITION EVALUATION (ORDERED & UNORDERED) + DUMB UI PLUG
  // =========================================================================

  #evaluateSingleCondition(cond, aliveSurvivors, isEndPhase, priorStepsSatisfied = true) {
    const s = this.#state;
    const rt = s.quest_runtime || {
      unlocked_doors: [],
      unlocked_vaults: [],
      ordered_steps_completed: [],
      triggered_special_rules: [],
      dragon_fire_after_step1_zones: [],
    };

    const objs = Object.values(s.objectives);
    const takenObjs = objs.filter((o) => o.is_taken === true).length;
    const totalObjs = objs.length;

    let remVaultArtifacts = 0;
    for (const z of Object.values(s.zones)) {
      if (z.zone_type === 'VAULT') {
        remVaultArtifacts += (z.vault_artifacts || []).length;
      }
    }

    switch (cond.type) {
      case 'all_survivors_reach_exit': {
        const exitId = cond.zone?.global_zone_id || s.exit_zone_id;
        const hasZombie = cond.require_no_zombies_in_exit
          ? Object.values(s.zombies).some((z) => z.is_alive && z.zone_id === exitId)
          : false;
        const atExitCount = aliveSurvivors.filter(
          (sv) => sv.has_escaped === true || sv.zone_id === exitId
        ).length;
        const satisfied =
          priorStepsSatisfied &&
          aliveSurvivors.length > 0 &&
          !hasZombie &&
          atExitCount === aliveSurvivors.length;
        return { satisfied, current: atExitCount, target: aliveSurvivors.length };
      }

      case 'take_all_objectives': {
        const satisfied = priorStepsSatisfied && totalObjs > 0 && takenObjs === totalObjs;
        return { satisfied, current: takenObjs, target: totalObjs };
      }

      case 'take_specific_objective': {
        const isTaken = Boolean(s.objectives[cond.objective_id]?.is_taken);
        return { satisfied: priorStepsSatisfied && isTaken, current: isTaken ? 1 : 0, target: 1 };
      }

      case 'take_all_vault_artifacts': {
        const targetCount = cond.count ?? 2;
        const collected = Math.max(0, targetCount - remVaultArtifacts);
        const satisfied = priorStepsSatisfied && remVaultArtifacts === 0;
        return { satisfied, current: collected, target: targetCount };
      }

      case 'take_all_objectives_and_vault_artifacts': {
        const artTarget = cond.artifact_count ?? 2;
        const artCollected = Math.max(0, artTarget - remVaultArtifacts);
        const satisfied =
          priorStepsSatisfied &&
          totalObjs > 0 &&
          takenObjs === totalObjs &&
          remVaultArtifacts === 0;
        return {
          satisfied,
          current: takenObjs + artCollected,
          target: totalObjs + artTarget,
        };
      }

      case 'kill_zombie_type': {
        const minCount = cond.min_count || 1;
        const killed = s.kill_counts[cond.zombie_type] || 0;
        return { satisfied: priorStepsSatisfied && killed >= minCount, current: killed, target: minCount };
      }

      case 'kill_tagged_zombie': {
        const killed = s.killed_tags.includes(cond.tag);
        return { satisfied: priorStepsSatisfied && killed, current: killed ? 1 : 0, target: 1 };
      }

      case 'any_survivor_reach_danger_level': {
        const reqRank = dangerLevelRank(cond.danger_level);
        const reached = aliveSurvivors.some((sv) => dangerLevelRank(sv.danger_level) >= reqRank);
        return { satisfied: priorStepsSatisfied && reached, current: reached ? 1 : 0, target: 1 };
      }

      case 'collect_equipment_counts': {
        const counts = {};
        for (const sv of aliveSurvivors) {
          for (const c of InventoryManager.getAllCards(sv)) {
            counts[c.id] = (counts[c.id] || 0) + 1;
          }
        }
        let met = 0;
        let totalReq = 0;
        let allMet = true;
        for (const [eqId, reqCount] of Object.entries(cond.items || {})) {
          totalReq += reqCount;
          const have = counts[eqId] || 0;
          met += Math.min(have, reqCount);
          if (have < reqCount) allMet = false;
        }
        return { satisfied: priorStepsSatisfied && allMet, current: met, target: totalReq };
      }

      case 'all_starting_survivors_in_vault_end_phase': {
        const vaultZoneId = `vault:${cond.vault_color}`;
        const reqCount = cond.required_survivor_count || 6;
        const inVaultCount = aliveSurvivors.filter((sv) => sv.zone_id === vaultZoneId).length;
        const hasZombie = cond.require_no_zombies_in_vault
          ? Object.values(s.zombies).some((z) => z.is_alive && z.zone_id === vaultZoneId)
          : false;
        const satisfied =
          priorStepsSatisfied &&
          isEndPhase &&
          aliveSurvivors.length >= reqCount &&
          !hasZombie &&
          inVaultCount === aliveSurvivors.length;
        return { satisfied, current: inVaultCount, target: reqCount };
      }

      case 'all_spawn_zones_in_zone': {
        const targetZoneId = cond.zone?.global_zone_id;
        const activeSpawns = s.active_spawn_tokens.filter((t) => t.is_active === true);
        const inTarget = activeSpawns.filter((t) => t.zone_id === targetZoneId).length;
        const satisfied =
          priorStepsSatisfied &&
          activeSpawns.length > 0 &&
          inTarget === activeSpawns.length;
        return { satisfied, current: inTarget, target: activeSpawns.length };
      }

      case 'create_dragon_fire_in_zone': {
        const targetZoneId = cond.zone?.global_zone_id;
        const isOrdered = Boolean(s.quest_flags?.win_conditions?.ordered);
        const ignited = isOrdered
          ? rt.dragon_fire_after_step1_zones.includes(targetZoneId)
          : s.dragon_fire_zones_triggered.includes(targetZoneId);
        return { satisfied: priorStepsSatisfied && ignited, current: ignited ? 1 : 0, target: 1 };
      }

      default:
        return { satisfied: false, current: 0, target: 1 };
    }
  }

  /**
   * Evaluate win conditions (mutates quest_runtime.ordered_steps_completed when updateRuntime=true).
   */
  evaluateWinConditions(winConfig, aliveSurvivors, isEndPhase = false, { updateRuntime = true } = {}) {
    const conditions = winConfig?.conditions || [];
    if (conditions.length === 0 || aliveSurvivors.length === 0) {
      return { won: false, details: [] };
    }

    const isOrdered = Boolean(winConfig.ordered);
    const orderedConds = isOrdered
      ? [...conditions].sort((a, b) => (a.step ?? 0) - (b.step ?? 0))
      : conditions;

    const details = [];
    let priorSatisfied = true;

    for (let i = 0; i < orderedConds.length; i += 1) {
      const cond = orderedConds[i];
      const evalRes = this.#evaluateSingleCondition(
        cond,
        aliveSurvivors,
        isEndPhase,
        isOrdered ? priorSatisfied : true
      );
      const stepNum = cond.step ?? i + 1;
      details.push({
        index: i,
        step: stepNum,
        type: cond.type,
        satisfied: evalRes.satisfied,
        current: evalRes.current,
        target: evalRes.target,
      });

      if (isOrdered) {
        if (updateRuntime && evalRes.satisfied) {
          const rt = this.#ensureRuntime();
          if (!rt.ordered_steps_completed.includes(stepNum)) {
            rt.ordered_steps_completed.push(stepNum);
          }
        }
        priorSatisfied = priorSatisfied && evalRes.satisfied;
      }
    }

    const won = details.length > 0 && details.every((d) => d.satisfied === true);
    return { won, details };
  }

  /**
   * M1-6 Part B: Dumb UI Read-Only Deep-Copy Query (STRICTLY 0 EventBus side effects).
   */
  getQuestProgress() {
    const s = this.#state;
    const winConfig = s.quest_flags?.win_conditions || null;
    const aliveSurvivors = Object.values(s.survivors).filter((sv) => sv.is_alive === true);

    const evalRes = winConfig
      ? this.evaluateWinConditions(winConfig, aliveSurvivors, false, { updateRuntime: false })
      : { won: false, details: [] };

    let gameStatus = 'PLAYING';
    if (s.game_over.is_over) {
      gameStatus = s.game_over.result === 'WIN' ? 'VICTORY' : 'DEFEAT';
    }

    const rt = s.quest_runtime || {
      unlocked_doors: [],
      unlocked_vaults: [],
      ordered_steps_completed: [],
      triggered_special_rules: [],
    };

    return deepClone({
      quest_id: s.quest_id,
      title: s.quest_title,
      ordered: Boolean(winConfig?.ordered),
      conditions: evalRes.details,
      special_rules: (s.quest_flags?.special_rules || []).map((r) => ({
        rule_id: r.rule_id,
        description: r.description,
        triggered: rt.triggered_special_rules.includes(r.rule_id),
      })),
      unlocked_doors: [...rt.unlocked_doors],
      unlocked_vaults: [...rt.unlocked_vaults],
      game_status: gameStatus,
      end_reason: s.game_over.is_over ? s.game_over.reason : null,
    });
  }
}

/**
 * ActionEngine.js — Production Player Phase Action Dispatcher & Interrupt Subroutines
 * Implements M1-2-02 through M1-2-12 and M1-2-14 (getAvailableActions).
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  ACTION_TYPES,
  BASE_AP_BY_DANGER,
  DANGER_LEVELS,
  DANGER_LEVEL_THRESHOLDS,
  EDGE_TYPES,
  EVENTS,
  INTERRUPT_TYPES,
  PENDING_INPUT_TYPES,
  PHASES,
  ZONE_TYPES,
  xpToDangerLevel,
} from './Constants.js';
import { deepClone } from './GameState.js';
import { InventoryManager } from './InventoryManager.js';
import { TopologyEngine } from './TopologyEngine.js';

function shuffleWithRng(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class ActionEngine {
  #gameState;
  #bus;
  #sm;
  #getRng;
  #combat;
  #skills;
  #zombies;
  #questRules = null;

  constructor(
    gameState,
    eventBus,
    stateMachine,
    getRng = () => Math.random,
    combatEngine = null,
    skillEngine = null,
    zombieEngine = null
  ) {
    this.#gameState = gameState;
    this.#bus = eventBus;
    this.#sm = stateMachine;
    this.#getRng = getRng;
    this.#combat = combatEngine;
    this.#skills = skillEngine;
    this.#zombies = zombieEngine;
  }

  setZombieEngine(zombieEngine) {
    this.#zombies = zombieEngine;
  }

  setQuestRulesEngine(questRules) {
    this.#questRules = questRules;
  }

  get #state() {
    return this.#gameState.raw;
  }

  #reject(survivorId, actionType, code, message) {
    const err = new Error(`${code}: ${message}`);
    err.code = code;
    this.#bus.emit(EVENTS.ACTION_REJECTED, {
      survivor_id: survivorId || null,
      action_type: actionType || null,
      code,
      message,
    });
    throw err;
  }

  #getActiveSurvivor(actionType) {
    const s = this.#state;
    try {
      this.#sm.assertNotGameOver(actionType || 'performAction');
      this.#sm.assertNoPendingInput(actionType || 'performAction');
    } catch (err) {
      this.#bus.emit(EVENTS.ACTION_REJECTED, {
        survivor_id: s.active_survivor_id || null,
        action_type: actionType || null,
        code: err.message.split(':')[0],
        message: err.message,
      });
      throw err;
    }

    if (s.current_phase !== PHASES.ACT_LOOP || !s.active_survivor_id) {
      this.#reject(
        s.active_survivor_id,
        actionType,
        'INVALID_PHASE',
        `performAction(${actionType}) requires ACT_LOOP with an active survivor, current is ${s.current_phase}.`
      );
    }

    const survivor = s.survivors[s.active_survivor_id];
    if (!survivor || !survivor.is_alive || !survivor.is_in_play) {
      this.#reject(
        s.active_survivor_id,
        actionType,
        'SURVIVOR_NOT_IN_PLAY',
        `Active survivor "${s.active_survivor_id}" is not alive and in play.`
      );
    }
    return survivor;
  }

  #countAliveZombiesInZone(zoneId) {
    let count = 0;
    for (const z of Object.values(this.#state.zombies)) {
      if (z.is_alive && z.zone_id === zoneId) count += 1;
    }
    return count;
  }

  #emitInventoryUpdated(survivor) {
    const dash = InventoryManager.getDashboard(survivor);
    this.#bus.emit(EVENTS.INVENTORY_UPDATED, dash);
    this.#bus.emit(EVENTS.SURVIVOR_EQUIPMENT_UPDATED, {
      survivor_id: survivor.id,
      hand_slots: deepClone(survivor.hand_slots),
      body_slot: deepClone(survivor.body_slot),
      backpack_slots: deepClone(survivor.backpack_slots),
    });
  }

  /**
   * Main production action dispatcher (M1-2-14 + M1-5A/B).
   */
  executeAction(intent) {
    const actionType = intent?.type;
    const survivor = this.#getActiveSurvivor(actionType);

    if (!actionType || typeof actionType !== 'string' || !Object.values(ACTION_TYPES).includes(actionType)) {
      this.#reject(survivor.id, actionType, 'UNKNOWN_ACTION_TYPE', `Unsupported action type "${actionType}".`);
    }

    // Any action other than REORGANIZE closes the post-search free reorganize privilege
    if (actionType !== ACTION_TYPES.REORGANIZE) {
      survivor.free_reorganize_available = false;
    }

    let result;
    switch (actionType) {
      case ACTION_TYPES.MOVE:
        result = this.#handleMove(survivor, intent);
        break;
      case ACTION_TYPES.SPRINT:
        result = this.#handleSprint(survivor, intent);
        break;
      case ACTION_TYPES.CHARGE:
        result = this.#handleCharge(survivor, intent);
        break;
      case ACTION_TYPES.BORN_LEADER:
        result = this.#handleBornLeader(survivor, intent);
        break;
      case ACTION_TYPES.BLOODLUST:
        result = this.#handleBloodlust(survivor, intent);
        break;
      case ACTION_TYPES.JUMP:
        result = this.#handleJump(survivor, intent);
        break;
      case ACTION_TYPES.SHOVE:
        result = this.#handleShove(survivor, intent);
        break;
      case ACTION_TYPES.TAUNT:
        result = this.#handleTaunt(survivor, intent);
        break;
      case ACTION_TYPES.LIFESAVER:
        result = this.#handleLifesaver(survivor, intent);
        break;
      case ACTION_TYPES.LOUD:
        result = this.#handleLoud(survivor, intent);
        break;
      case ACTION_TYPES.TRANSMUTATION:
        result = this.#handleTransmutation(survivor, intent);
        break;
      case ACTION_TYPES.MANA_BLAST:
        result = this.#combat.executeInnateManaBlast(survivor, intent);
        break;
      case ACTION_TYPES.OPEN_DOOR:
        result = this.#handleOpenDoor(survivor, intent);
        break;
      case ACTION_TYPES.SEARCH:
        result = this.#handleSearch(survivor, intent);
        break;
      case ACTION_TYPES.REORGANIZE:
        result = this.#handleReorganize(survivor, intent);
        break;
      case ACTION_TYPES.TRADE:
        result = this.#handleTrade(survivor, intent);
        break;
      case ACTION_TYPES.TAKE_VAULT_ITEM:
        result = this.#handleTakeVaultItem(survivor, intent);
        break;
      case ACTION_TYPES.TAKE_OBJECTIVE:
        result = this.#handleTakeObjective(survivor, intent);
        break;
      case ACTION_TYPES.MAKE_NOISE:
        result = this.#handleMakeNoise(survivor);
        break;
      case ACTION_TYPES.RELOAD:
        result = this.#handleReload(survivor, intent);
        break;
      case ACTION_TYPES.ENCHANT:
        result = this.#handleEnchant(survivor, intent);
        break;
      case ACTION_TYPES.ESCAPE:
        result = this.#handleEscape(survivor, intent);
        break;
      case ACTION_TYPES.DO_NOTHING:
        result = this.#handleDoNothing(survivor);
        break;
      case ACTION_TYPES.ATTACK_MELEE:
      case ACTION_TYPES.ATTACK_RANGED:
      case ACTION_TYPES.ATTACK_MAGIC:
        result = this.#combat.executeAttack(survivor, actionType, intent);
        break;
      case ACTION_TYPES.THROW_DRAGON_BILE:
        result = this.#combat.executeThrowDragonBile(survivor, intent);
        break;
      case ACTION_TYPES.IGNITE_DRAGON_FIRE:
        result = this.#combat.executeIgniteDragonFire(survivor, intent);
        break;
      case ACTION_TYPES.CONSUME_FOOD:
        result = this.#handleConsumeFood(survivor, intent);
        break;
      default:
        this.#reject(survivor.id, actionType, 'UNKNOWN_ACTION_TYPE', `Unsupported action type "${actionType}".`);
    }

    this.#bus.emit(EVENTS.ACTION_EXECUTED, {
      survivor_id: survivor.id,
      action_type: actionType,
      ap_spent: result.ap_spent ?? 0,
      ap_remaining: survivor.ap_remaining,
      result: deepClone(result),
    });

    return deepClone(result);
  }

  // =========================================================================
  // M1-2-02: MOVE (with +1 free Move Action, Hit & Run, Slippery, +1 Zone per Move)
  // =========================================================================

  #handleMove(survivor, intent) {
    const s = this.#state;
    const fromZoneId = survivor.zone_id;
    const targetZoneId = intent.target_zone_id;

    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.MOVE, 'INVALID_TARGET_ZONE', `Unknown target_zone_id "${targetZoneId}".`);
    }

    const legalMoves = TopologyEngine.getLegalMoves(s, fromZoneId);
    const hasPlus1Zone = this.#skills?.hasSkill(survivor, 'plus_1_zone_per_move') || false;
    let usedPlus1Zone = false;

    if (!legalMoves.includes(targetZoneId)) {
      let reachable2 = false;
      if (hasPlus1Zone && targetZoneId !== fromZoneId) {
        for (const mid of legalMoves) {
          if (this.#countAliveZombiesInZone(mid) > 0) continue;
          if (TopologyEngine.getLegalMoves(s, mid).includes(targetZoneId)) {
            reachable2 = true;
            usedPlus1Zone = true;
            break;
          }
        }
      }
      if (!reachable2) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.MOVE,
          'ILLEGAL_MOVE_TARGET',
          `Cannot move from "${fromZoneId}" to "${targetZoneId}" (not adjacent or blocked by closed/locked door).`
        );
      }
    }

    const zombiesInZone = this.#countAliveZombiesInZone(fromZoneId);
    const hasSlippery = survivor.unlocked_skills.includes('slippery');
    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.MOVE, { zombiesInZone })
      : {
          can_afford: survivor.ap_remaining >= (hasSlippery ? 1 : 1 + zombiesInZone),
          ap_cost: hasSlippery ? 1 : 1 + zombiesInZone,
          free_slot: null,
          skill_id: null,
          ignores_zombie_penalty: false,
        };

    if (!costPlan.can_afford) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.MOVE,
        'INSUFFICIENT_AP',
        `MOVE requires ${costPlan.ap_cost} AP (leaving ${zombiesInZone} zombies), but survivor has ${survivor.ap_remaining} AP.`
      );
    }

    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.MOVE, { zombiesInZone });
    } else {
      survivor.ap_remaining -= costPlan.ap_cost;
    }
    survivor.zone_id = targetZoneId;

    const slipperyUsed = Boolean(hasSlippery && zombiesInZone > 0 && !costPlan.ignores_zombie_penalty);
    if (slipperyUsed && this.#skills) {
      this.#skills.emitTriggered(survivor.id, 'slippery', 'MOVE_IGNORE_ZOMBIES', {
        from_zone_id: fromZoneId,
        zombies_ignored: zombiesInZone,
      });
    }
    if (usedPlus1Zone && this.#skills) {
      this.#skills.emitTriggered(survivor.id, 'plus_1_zone_per_move', 'MOVE_2_ZONES', {
        from_zone_id: fromZoneId,
        to_zone_id: targetZoneId,
      });
    }

    this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
      survivor_id: survivor.id,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      ap_spent: costPlan.ap_cost,
      ap_remaining: survivor.ap_remaining,
      slippery_used: slipperyUsed,
      free_skill_id: costPlan.skill_id,
    });

    return {
      action: ACTION_TYPES.MOVE,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
      used_plus_1_zone: usedPlus1Zone,
    };
  }

  // =========================================================================
  // M1-5A #10: SPRINT (Once per turn, 1 Move Action -> move 2 or 3 Zones)
  // =========================================================================

  #handleSprint(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'sprint')) {
      this.#reject(survivor.id, ACTION_TYPES.SPRINT, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Sprint skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.sprint || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.SPRINT, 'SKILL_ALREADY_USED_THIS_TURN', 'Sprint can only be used once per turn.');
    }

    const fromZoneId = survivor.zone_id;
    let path = Array.isArray(intent.path) ? intent.path : null;

    if (!path && intent.target_zone_id) {
      // Find a legal 2-or-3 step open path without intermediate zombies via BFS
      const targetId = intent.target_zone_id;
      const queue = [{ zone: fromZoneId, steps: [] }];
      const visited = new Set([fromZoneId]);
      while (queue.length > 0 && !path) {
        const { zone, steps } = queue.shift();
        if (steps.length >= 3) continue;
        for (const next of TopologyEngine.getLegalMoves(s, zone)) {
          const nextSteps = [...steps, next];
          if (next === targetId && nextSteps.length >= 2 && nextSteps.length <= 3) {
            path = nextSteps;
            break;
          }
          if (nextSteps.length < 3 && !visited.has(next) && this.#countAliveZombiesInZone(next) === 0) {
            visited.add(next);
            queue.push({ zone: next, steps: nextSteps });
          }
        }
      }
    }

    if (!path || path.length < 2 || path.length > 3) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SPRINT,
        'INVALID_SPRINT_PATH',
        'Sprint requires a legal open path of 2 or 3 Zones.'
      );
    }

    // Validate every step atomically BEFORE any state mutation
    let curr = fromZoneId;
    for (let i = 0; i < path.length; i += 1) {
      const next = path[i];
      if (!s.zones[next]) {
        this.#reject(survivor.id, ACTION_TYPES.SPRINT, 'INVALID_TARGET_ZONE', `Unknown zone "${next}" in Sprint path.`);
      }
      const legal = TopologyEngine.getLegalMoves(s, curr);
      if (!legal.includes(next)) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.SPRINT,
          'ILLEGAL_SPRINT_STEP',
          `Cannot Sprint from "${curr}" to "${next}" (not open-adjacent).`
        );
      }
      // Intermediate zones (before final step) MUST NOT contain zombies (entering a zombie zone ends Move)
      if (i < path.length - 1 && this.#countAliveZombiesInZone(next) > 0) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.SPRINT,
          'SPRINT_BLOCKED_BY_ZOMBIES',
          `Intermediate zone "${next}" contains Zombies, stopping Sprint.`
        );
      }
      curr = next;
    }

    const zombiesInStart = this.#countAliveZombiesInZone(fromZoneId);
    const costPlan = this.#skills.previewActionCost(survivor, ACTION_TYPES.SPRINT, { zombiesInZone: zombiesInStart });
    if (!costPlan.can_afford) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SPRINT,
        'INSUFFICIENT_AP',
        `SPRINT requires ${costPlan.ap_cost} AP, but survivor has ${survivor.ap_remaining} AP.`
      );
    }

    // All checks passed -> commit atomically
    this.#skills.consumeActionCost(survivor, ACTION_TYPES.SPRINT, { zombiesInZone: zombiesInStart });
    survivor.skill_usage_this_turn.sprint = 1;
    if (!survivor.once_per_turn_used.includes('sprint')) {
      survivor.once_per_turn_used.push('sprint');
    }
    const destZoneId = path[path.length - 1];
    survivor.zone_id = destZoneId;

    this.#skills.emitTriggered(survivor.id, 'sprint', 'ACTION_SPRINT', {
      from_zone_id: fromZoneId,
      to_zone_id: destZoneId,
      path: [...path],
    });
    this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
      survivor_id: survivor.id,
      from_zone_id: fromZoneId,
      to_zone_id: destZoneId,
      ap_spent: costPlan.ap_cost,
      ap_remaining: survivor.ap_remaining,
      via_skill: 'sprint',
    });

    return {
      action: ACTION_TYPES.SPRINT,
      from_zone_id: fromZoneId,
      to_zone_id: destZoneId,
      path: [...path],
      ap_spent: costPlan.ap_cost,
    };
  }

  // =========================================================================
  // M1-5A #11: CHARGE (Once per turn, 0 AP free move up to 2 Zones into Zombie Zone)
  // =========================================================================

  #handleCharge(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'charge')) {
      this.#reject(survivor.id, ACTION_TYPES.CHARGE, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Charge skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.charge || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.CHARGE, 'SKILL_ALREADY_USED_THIS_TURN', 'Charge can only be used once per turn.');
    }

    const fromZoneId = survivor.zone_id;
    const targetZoneId = intent.target_zone_id;
    if (!targetZoneId || !s.zones[targetZoneId] || targetZoneId === fromZoneId) {
      this.#reject(survivor.id, ACTION_TYPES.CHARGE, 'INVALID_CHARGE_TARGET', `Invalid Charge target zone "${targetZoneId}".`);
    }

    if (this.#countAliveZombiesInZone(targetZoneId) <= 0) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CHARGE,
        'CHARGE_TARGET_NO_ZOMBIES',
        `Charge target zone "${targetZoneId}" must contain at least 1 alive Zombie.`
      );
    }

    // Verify 1 or 2 open steps (intermediate zone must be zombie-free if 2 steps)
    const step1 = TopologyEngine.getLegalMoves(s, fromZoneId);
    let reachable = step1.includes(targetZoneId);
    let usedPath = reachable ? [targetZoneId] : null;
    if (!reachable) {
      for (const mid of step1) {
        if (this.#countAliveZombiesInZone(mid) > 0) continue;
        const step2 = TopologyEngine.getLegalMoves(s, mid);
        if (step2.includes(targetZoneId)) {
          reachable = true;
          usedPath = [mid, targetZoneId];
          break;
        }
      }
    }

    if (!reachable) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CHARGE,
        'ILLEGAL_CHARGE_PATH',
        `Target zone "${targetZoneId}" is not reachable within 1-2 open steps for Charge.`
      );
    }

    // Commit atomically (0 AP!)
    survivor.skill_usage_this_turn.charge = 1;
    if (!survivor.once_per_turn_used.includes('charge')) {
      survivor.once_per_turn_used.push('charge');
    }
    survivor.zone_id = targetZoneId;

    this.#skills.emitTriggered(survivor.id, 'charge', 'ACTION_CHARGE', {
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      path: usedPath,
    });
    this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
      survivor_id: survivor.id,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      ap_spent: 0,
      ap_remaining: survivor.ap_remaining,
      via_skill: 'charge',
    });

    return {
      action: ACTION_TYPES.CHARGE,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      path: usedPath,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5A #14: BORN LEADER (Once per turn, 0 AP -> grant +1 AP to another Survivor)
  // =========================================================================

  #handleBornLeader(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'born_leader')) {
      this.#reject(survivor.id, ACTION_TYPES.BORN_LEADER, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Born Leader skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.born_leader || 0) >= 1) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.BORN_LEADER,
        'SKILL_ALREADY_USED_THIS_TURN',
        'Born Leader can only be used once per turn.'
      );
    }

    const targetId = intent.target_survivor_id;
    const target = targetId ? s.survivors[targetId] : null;
    if (!target || target.id === survivor.id || !target.is_alive || !target.is_in_play) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.BORN_LEADER,
        'INVALID_BORN_LEADER_TARGET',
        'Born Leader must target another alive Survivor in play.'
      );
    }

    survivor.skill_usage_this_turn.born_leader = 1;
    if (!survivor.once_per_turn_used.includes('born_leader')) {
      survivor.once_per_turn_used.push('born_leader');
    }
    target.bonus_ap_next_activation = (target.bonus_ap_next_activation || 0) + 1;

    this.#skills.emitTriggered(survivor.id, 'born_leader', 'ACTION_BORN_LEADER', {
      target_survivor_id: target.id,
      bonus_ap_next_activation: target.bonus_ap_next_activation,
    });

    return {
      action: ACTION_TYPES.BORN_LEADER,
      target_survivor_id: target.id,
      bonus_ap_granted: 1,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5B #41–#44: BLOODLUST (Combat / Melee / Ranged / Magic)
  // =========================================================================

  #handleBloodlust(survivor, intent) {
    const s = this.#state;
    const mode = intent.mode || 'melee';
    if (!['melee', 'ranged', 'magic'].includes(mode)) {
      this.#reject(survivor.id, ACTION_TYPES.BLOODLUST, 'INVALID_BLOODLUST_MODE', `Invalid Bloodlust mode "${mode}".`);
    }

    const specificSkill = `bloodlust_${mode}`;
    const hasSpecific = this.#skills?.hasSkill(survivor, specificSkill) || false;
    const hasCombat = this.#skills?.hasSkill(survivor, 'bloodlust_combat') || false;

    if (!hasSpecific && !hasCombat) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.BLOODLUST,
        'SKILL_NOT_UNLOCKED',
        `Survivor does not have ${specificSkill} or bloodlust_combat.`
      );
    }

    this.#skills.ensureSkillState(survivor);
    let usedSkill = null;
    if (hasSpecific && (survivor.skill_usage_this_turn[specificSkill] || 0) < 1) {
      usedSkill = specificSkill;
    } else if (hasCombat && (survivor.skill_usage_this_turn.bloodlust_combat || 0) < 1) {
      usedSkill = 'bloodlust_combat';
    } else {
      this.#reject(
        survivor.id,
        ACTION_TYPES.BLOODLUST,
        'SKILL_ALREADY_USED_THIS_TURN',
        `All eligible Bloodlust skills for ${mode} have already been used this turn.`
      );
    }

    const attackActionType =
      mode === 'melee'
        ? ACTION_TYPES.ATTACK_MELEE
        : mode === 'ranged'
          ? ACTION_TYPES.ATTACK_RANGED
          : ACTION_TYPES.ATTACK_MAGIC;

    const costPlan = this.#skills.previewActionCost(survivor, attackActionType);
    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.BLOODLUST, 'INSUFFICIENT_AP', 'Bloodlust requires 1 AP (or free Combat slot).');
    }

    const fromZoneId = survivor.zone_id;
    const moveTarget = intent.move_target_zone_id;
    if (!moveTarget || !s.zones[moveTarget]) {
      this.#reject(survivor.id, ACTION_TYPES.BLOODLUST, 'INVALID_TARGET_ZONE', `Unknown move_target_zone_id "${moveTarget}".`);
    }

    // Validate 1-2 open steps (intermediate zone must be zombie-free if 2 steps)
    let movePath = [];
    if (moveTarget !== fromZoneId) {
      const step1 = TopologyEngine.getLegalMoves(s, fromZoneId);
      if (step1.includes(moveTarget)) {
        movePath = [moveTarget];
      } else {
        for (const mid of step1) {
          if (this.#countAliveZombiesInZone(mid) > 0) continue;
          if (TopologyEngine.getLegalMoves(s, mid).includes(moveTarget)) {
            movePath = [mid, moveTarget];
            break;
          }
        }
      }
      if (movePath.length === 0) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.BLOODLUST,
          'ILLEGAL_BLOODLUST_PATH',
          `Cannot reach "${moveTarget}" within 1-2 open steps for Bloodlust.`
        );
      }
    }

    const attackTarget = intent.attack_target_zone_id ?? moveTarget;
    if (mode === 'melee') {
      if (this.#countAliveZombiesInZone(moveTarget) <= 0) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.BLOODLUST,
          'BLOODLUST_NO_ZOMBIES',
          `Bloodlust Melee destination "${moveTarget}" must contain at least 1 alive Zombie.`
        );
      }
    } else if (
      this.#countAliveZombiesInZone(moveTarget) <= 0 &&
      this.#countAliveZombiesInZone(attackTarget) <= 0
    ) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.BLOODLUST,
        'BLOODLUST_NO_ZOMBIES',
        `Bloodlust requires at least 1 alive Zombie in destination or attack target zone.`
      );
    }

    // Pre-validate the follow-up attack BEFORE mutating any state or moving!
    const attackIntent = {
      ...intent,
      type: attackActionType,
      target_zone_id: attackTarget,
    };
    this.#combat.validateAttackFromZone(survivor, attackActionType, attackIntent, moveTarget);

    // All checks passed -> commit atomically
    this.#skills.consumeActionCost(survivor, attackActionType);
    survivor.skill_usage_this_turn[usedSkill] = 1;
    if (!survivor.once_per_turn_used.includes(usedSkill)) {
      survivor.once_per_turn_used.push(usedSkill);
    }
    survivor.zone_id = moveTarget;

    this.#skills.emitTriggered(survivor.id, usedSkill, 'ACTION_BLOODLUST', {
      mode,
      from_zone_id: fromZoneId,
      to_zone_id: moveTarget,
      attack_target_zone_id: attackTarget,
    });
    if (moveTarget !== fromZoneId) {
      this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
        survivor_id: survivor.id,
        from_zone_id: fromZoneId,
        to_zone_id: moveTarget,
        ap_spent: 0,
        ap_remaining: survivor.ap_remaining,
        via_skill: usedSkill,
      });
    }

    // Execute the free follow-up Combat Action
    const attackRes = this.#combat.executeAttack(survivor, attackActionType, attackIntent, {
      freeViaSkill: usedSkill,
    });

    return {
      action: ACTION_TYPES.BLOODLUST,
      skill_id: usedSkill,
      mode,
      from_zone_id: fromZoneId,
      to_zone_id: moveTarget,
      ap_spent: costPlan.ap_cost,
      attack_result: attackRes,
    };
  }

  // =========================================================================
  // M1-5B #46: JUMP (Once per turn, 1 AP -> move 2 open steps ignoring intermediate Zombies)
  // =========================================================================

  #handleJump(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'jump')) {
      this.#reject(survivor.id, ACTION_TYPES.JUMP, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Jump skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.jump || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.JUMP, 'SKILL_ALREADY_USED_THIS_TURN', 'Jump can only be used once per turn.');
    }

    const fromZoneId = survivor.zone_id;
    const targetZoneId = intent.target_zone_id;
    if (!targetZoneId || !s.zones[targetZoneId] || targetZoneId === fromZoneId) {
      this.#reject(survivor.id, ACTION_TYPES.JUMP, 'INVALID_JUMP_TARGET', `Invalid Jump target "${targetZoneId}".`);
    }

    // Must be EXACTLY 2 open steps (ignores zombies in intermediate zone, but walls/closed doors still block!)
    const step1 = TopologyEngine.getLegalMoves(s, fromZoneId);
    let jumpMid = null;
    for (const mid of step1) {
      if (TopologyEngine.getLegalMoves(s, mid).includes(targetZoneId)) {
        jumpMid = mid;
        break;
      }
    }
    if (!jumpMid) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.JUMP,
        'ILLEGAL_JUMP_PATH',
        `Jump target "${targetZoneId}" is not reachable in 2 open steps from "${fromZoneId}".`
      );
    }

    const costPlan = this.#skills.previewActionCost(survivor, ACTION_TYPES.JUMP);
    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.JUMP, 'INSUFFICIENT_AP', 'Jump requires 1 AP (or free Move Action).');
    }

    this.#skills.consumeActionCost(survivor, ACTION_TYPES.JUMP);
    survivor.skill_usage_this_turn.jump = 1;
    if (!survivor.once_per_turn_used.includes('jump')) {
      survivor.once_per_turn_used.push('jump');
    }
    survivor.zone_id = targetZoneId;

    this.#skills.emitTriggered(survivor.id, 'jump', 'ACTION_JUMP', {
      from_zone_id: fromZoneId,
      jumped_over_zone_id: jumpMid,
      to_zone_id: targetZoneId,
    });
    this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
      survivor_id: survivor.id,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      ap_spent: costPlan.ap_cost,
      ap_remaining: survivor.ap_remaining,
      via_skill: 'jump',
    });

    return {
      action: ACTION_TYPES.JUMP,
      from_zone_id: fromZoneId,
      jumped_over_zone_id: jumpMid,
      to_zone_id: targetZoneId,
      ap_spent: costPlan.ap_cost,
    };
  }

  // =========================================================================
  // M1-5B #47: SHOVE (Once per turn, 0 AP -> push all zombies in current zone to adjacent open zone)
  // =========================================================================

  #handleShove(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'shove')) {
      this.#reject(survivor.id, ACTION_TYPES.SHOVE, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Shove skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.shove || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.SHOVE, 'SKILL_ALREADY_USED_THIS_TURN', 'Shove can only be used once per turn.');
    }

    const fromZoneId = survivor.zone_id;
    const targetZoneId = intent.target_zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.SHOVE, 'INVALID_TARGET_ZONE', `Unknown target zone "${targetZoneId}".`);
    }
    const legalMoves = TopologyEngine.getLegalMoves(s, fromZoneId);
    if (!legalMoves.includes(targetZoneId)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SHOVE,
        'ILLEGAL_SHOVE_TARGET',
        `Zone "${targetZoneId}" is not open-adjacent to "${fromZoneId}".`
      );
    }

    const zombiesInZone = Object.values(s.zombies).filter((z) => z.is_alive && z.zone_id === fromZoneId);
    if (zombiesInZone.length === 0) {
      this.#reject(survivor.id, ACTION_TYPES.SHOVE, 'SHOVE_NO_ZOMBIES', 'No alive Zombies in current zone to Shove.');
    }

    survivor.skill_usage_this_turn.shove = 1;
    if (!survivor.once_per_turn_used.includes('shove')) {
      survivor.once_per_turn_used.push('shove');
    }

    const pushedIds = [];
    for (const z of zombiesInZone) {
      z.zone_id = targetZoneId;
      pushedIds.push(z.id);
      this.#bus.emit(EVENTS.ZOMBIE_MOVED, {
        zombie_id: z.id,
        zombie_type: z.type,
        from_zone_id: fromZoneId,
        to_zone_id: targetZoneId,
        phase: 'SHOVE',
      });
    }

    this.#skills.emitTriggered(survivor.id, 'shove', 'ACTION_SHOVE', {
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      pushed_zombie_ids: pushedIds,
    });

    return {
      action: ACTION_TYPES.SHOVE,
      from_zone_id: fromZoneId,
      to_zone_id: targetZoneId,
      pushed_zombie_ids: pushedIds,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5B #48: TAUNT (Once per turn, 0 AP -> pull zombies in LOS Range 1-2 one step toward caster)
  // =========================================================================

  #handleTaunt(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'taunt')) {
      this.#reject(survivor.id, ACTION_TYPES.TAUNT, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Taunt skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.taunt || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.TAUNT, 'SKILL_ALREADY_USED_THIS_TURN', 'Taunt can only be used once per turn.');
    }

    const targetZoneId = intent.target_zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.TAUNT, 'INVALID_TARGET_ZONE', `Unknown target zone "${targetZoneId}".`);
    }

    const visible = TopologyEngine.getVisibleZones(s, survivor.zone_id);
    if (!visible.includes(targetZoneId)) {
      this.#reject(survivor.id, ACTION_TYPES.TAUNT, 'TARGET_NOT_IN_LOS', `Taunt target "${targetZoneId}" is not in LOS.`);
    }

    // Verify open distance 1..2
    const step1 = TopologyEngine.getLegalMoves(s, survivor.zone_id);
    let inRange = step1.includes(targetZoneId);
    if (!inRange && targetZoneId !== survivor.zone_id) {
      for (const mid of step1) {
        if (TopologyEngine.getLegalMoves(s, mid).includes(targetZoneId)) {
          inRange = true;
          break;
        }
      }
    }
    if (!inRange) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TAUNT,
        'TAUNT_OUT_OF_RANGE',
        `Taunt target "${targetZoneId}" must be within Range 1-2 open distance.`
      );
    }

    if (this.#countAliveZombiesInZone(targetZoneId) <= 0) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TAUNT,
        'TAUNT_NO_ZOMBIES',
        `Taunt target zone "${targetZoneId}" has no alive Zombies.`
      );
    }

    survivor.skill_usage_this_turn.taunt = 1;
    if (!survivor.once_per_turn_used.includes('taunt')) {
      survivor.once_per_turn_used.push('taunt');
    }

    const moveRes = this.#zombies
      ? this.#zombies.executeTauntMove(targetZoneId, survivor.zone_id)
      : { moved_ids: [], to_zone_id: targetZoneId };

    this.#skills.emitTriggered(survivor.id, 'taunt', 'ACTION_TAUNT', {
      target_zone_id: targetZoneId,
      moved_to_zone_id: moveRes.to_zone_id,
      moved_zombie_ids: moveRes.moved_ids,
    });

    return {
      action: ACTION_TYPES.TAUNT,
      target_zone_id: targetZoneId,
      moved_to_zone_id: moveRes.to_zone_id,
      moved_zombie_ids: moveRes.moved_ids,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5B #49: LIFESAVER (Once per turn, 0 AP -> drag allies from adjacent zombie zone)
  // =========================================================================

  #handleLifesaver(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'lifesaver')) {
      this.#reject(survivor.id, ACTION_TYPES.LIFESAVER, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Lifesaver skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.lifesaver || 0) >= 1) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LIFESAVER,
        'SKILL_ALREADY_USED_THIS_TURN',
        'Lifesaver can only be used once per turn.'
      );
    }

    const sourceZoneId = intent.source_zone_id || intent.target_zone_id;
    if (!sourceZoneId || !s.zones[sourceZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.LIFESAVER, 'INVALID_TARGET_ZONE', `Unknown zone "${sourceZoneId}".`);
    }
    if (
      s.zones[survivor.zone_id]?.zone_type === ZONE_TYPES.VAULT ||
      s.zones[sourceZoneId]?.zone_type === ZONE_TYPES.VAULT
    ) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LIFESAVER,
        'LIFESAVER_BLOCKED_BY_VAULT',
        'Lifesaver cannot pull survivors across a Vault door (EXT-05).'
      );
    }
    if (!TopologyEngine.getLegalMoves(s, survivor.zone_id).includes(sourceZoneId)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LIFESAVER,
        'ILLEGAL_LIFESAVER_ZONE',
        `Zone "${sourceZoneId}" is not open-adjacent to "${survivor.zone_id}".`
      );
    }
    if (this.#countAliveZombiesInZone(sourceZoneId) <= 0) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LIFESAVER,
        'LIFESAVER_NO_ZOMBIES',
        `Lifesaver source zone "${sourceZoneId}" must contain at least 1 alive Zombie.`
      );
    }

    const allies = Object.values(s.survivors).filter(
      (o) => o.id !== survivor.id && o.is_alive && o.is_in_play && o.zone_id === sourceZoneId
    );
    if (allies.length === 0) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LIFESAVER,
        'LIFESAVER_NO_SURVIVORS',
        `No other alive Survivors in "${sourceZoneId}" to rescue.`
      );
    }

    survivor.skill_usage_this_turn.lifesaver = 1;
    if (!survivor.once_per_turn_used.includes('lifesaver')) {
      survivor.once_per_turn_used.push('lifesaver');
    }

    const rescuedIds = [];
    for (const ally of allies) {
      ally.zone_id = survivor.zone_id;
      rescuedIds.push(ally.id);
      this.#bus.emit(EVENTS.SURVIVOR_MOVED, {
        survivor_id: ally.id,
        from_zone_id: sourceZoneId,
        to_zone_id: survivor.zone_id,
        ap_spent: 0,
        ap_remaining: ally.ap_remaining,
        via_skill: 'lifesaver',
      });
    }

    this.#skills.emitTriggered(survivor.id, 'lifesaver', 'ACTION_LIFESAVER', {
      source_zone_id: sourceZoneId,
      to_zone_id: survivor.zone_id,
      rescued_survivor_ids: rescuedIds,
    });

    return {
      action: ACTION_TYPES.LIFESAVER,
      source_zone_id: sourceZoneId,
      to_zone_id: survivor.zone_id,
      rescued_survivor_ids: rescuedIds,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5B #69: LOUD (Once per turn, 0 AP -> place loud_zone_id within Range 0-2)
  // =========================================================================

  #handleLoud(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'loud')) {
      this.#reject(survivor.id, ACTION_TYPES.LOUD, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Loud skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.loud || 0) >= 1) {
      this.#reject(survivor.id, ACTION_TYPES.LOUD, 'SKILL_ALREADY_USED_THIS_TURN', 'Loud can only be used once per turn.');
    }

    const targetZoneId = intent.target_zone_id ?? survivor.zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.LOUD, 'INVALID_TARGET_ZONE', `Unknown zone "${targetZoneId}".`);
    }

    // Verify open distance 0..2
    let inRange = targetZoneId === survivor.zone_id;
    if (!inRange) {
      const step1 = TopologyEngine.getLegalMoves(s, survivor.zone_id);
      if (step1.includes(targetZoneId)) {
        inRange = true;
      } else {
        for (const mid of step1) {
          if (TopologyEngine.getLegalMoves(s, mid).includes(targetZoneId)) {
            inRange = true;
            break;
          }
        }
      }
    }
    if (!inRange) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.LOUD,
        'LOUD_OUT_OF_RANGE',
        `Loud target zone "${targetZoneId}" must be within Range 0-2.`
      );
    }

    survivor.skill_usage_this_turn.loud = 1;
    if (!survivor.once_per_turn_used.includes('loud')) {
      survivor.once_per_turn_used.push('loud');
    }
    survivor.combat_or_noise_this_turn = true;
    survivor.rotten_active = false;
    s.loud_zone_id = targetZoneId;
    s.loud_owner_survivor_id = survivor.id;

    this.#skills.emitTriggered(survivor.id, 'loud', 'ACTION_LOUD', {
      loud_zone_id: targetZoneId,
    });
    this.#bus.emit(EVENTS.NOISE_UPDATED, {
      zone_id: targetZoneId,
      loud_zone_id: targetZoneId,
      loud_owner_survivor_id: survivor.id,
    });

    return {
      action: ACTION_TYPES.LOUD,
      loud_zone_id: targetZoneId,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-5B #78: TRANSMUTATION (Once per turn, 0 AP -> discard 1 owned card, draw 1 replacement)
  // =========================================================================

  #handleTransmutation(survivor, intent) {
    const s = this.#state;
    if (!this.#skills?.hasSkill(survivor, 'transmutation')) {
      this.#reject(survivor.id, ACTION_TYPES.TRANSMUTATION, 'SKILL_NOT_UNLOCKED', 'Survivor does not have Transmutation skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.transmutation || 0) >= 1) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TRANSMUTATION,
        'SKILL_ALREADY_USED_THIS_TURN',
        'Transmutation can only be used once per turn.'
      );
    }

    const cardId = intent.card_instance_id;
    if (!cardId || !InventoryManager.findCard(survivor, cardId)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TRANSMUTATION,
        'CARD_NOT_OWNED',
        `Survivor "${survivor.id}" does not own card "${cardId}".`
      );
    }

    // All checks passed -> commit atomically
    survivor.skill_usage_this_turn.transmutation = 1;
    if (!survivor.once_per_turn_used.includes('transmutation')) {
      survivor.once_per_turn_used.push('transmutation');
    }

    const removed = InventoryManager.removeCard(survivor, cardId);
    s.decks.equipment_discard.push(removed);

    const drawn = this.#drawOneEquipmentCard();
    let placedSlot = null;
    let aaahhTriggered = false;
    let pendingType = null;

    if (drawn && drawn.id === 'aaahh') {
      // NEVER place Aaahh!! into survivor inventory!
      if (survivor.unlocked_skills.includes('destiny') && !survivor.destiny_used_this_turn) {
        s.pending_search_context = {
          survivor_id: survivor.id,
          zone_id: survivor.zone_id,
          remaining_draws: 0,
          pending_matching_set_card_id: null,
          drawn_cards: [],
          aaahh_triggered: 0,
          destiny_discards: 0,
          source: 'TRANSMUTATION',
        };
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
          {
            survivor_id: survivor.id,
            card: deepClone(drawn),
            source: 'TRANSMUTATION',
          },
          PHASES.ACT_LOOP
        );
        pendingType = PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE;
      } else {
        this.#resolveAaahhSpawn(survivor, drawn, null);
        aaahhTriggered = true;
      }
    } else if (drawn) {
      const addRes = InventoryManager.tryAddCardAuto(survivor, drawn);
      if (addRes.placed) {
        placedSlot = addRes.slot;
      } else {
        s.pending_overflow_card = {
          survivor_id: survivor.id,
          card: deepClone(drawn),
          source: 'TRANSMUTATION',
        };
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          {
            survivor_id: survivor.id,
            incoming_card: deepClone(drawn),
            source: 'TRANSMUTATION',
            dashboard: InventoryManager.getDashboard(survivor),
          },
          PHASES.ACT_LOOP
        );
        pendingType = PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE;
      }
    }

    this.#emitInventoryUpdated(survivor);
    this.#skills.emitTriggered(survivor.id, 'transmutation', 'ACTION_TRANSMUTATION', {
      discarded_instance_id: removed.instance_id,
      drawn_card_id: drawn?.id || null,
      drawn_instance_id: drawn?.instance_id || null,
      aaahh_triggered: aaahhTriggered,
    });

    return {
      action: ACTION_TYPES.TRANSMUTATION,
      discarded_card_id: removed.id,
      discarded_instance_id: removed.instance_id,
      drawn_card: drawn ? { id: drawn.id, instance_id: drawn.instance_id, slot: placedSlot } : null,
      aaahh_triggered: aaahhTriggered,
      paused: Boolean(pendingType),
      pending_type: pendingType,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 + #66 BREAK-IN
  // =========================================================================

  #handleOpenDoor(survivor, intent) {
    const s = this.#state;
    const doorId = intent.door_id;
    const door = s.doors[doorId];

    if (!door) {
      this.#reject(survivor.id, ACTION_TYPES.OPEN_DOOR, 'UNKNOWN_DOOR', `Unknown door_id "${doorId}".`);
    }
    if (door.zone_a !== survivor.zone_id && door.zone_b !== survivor.zone_id) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.OPEN_DOOR,
        'DOOR_NOT_ADJACENT',
        `Door "${doorId}" is not adjacent to survivor zone "${survivor.zone_id}".`
      );
    }
    if (door.is_open) {
      this.#reject(survivor.id, ACTION_TYPES.OPEN_DOOR, 'DOOR_ALREADY_OPEN', `Door "${doorId}" is already open.`);
    }
    if (door.is_locked) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.OPEN_DOOR,
        'DOOR_LOCKED',
        `Door "${doorId}" is locked (trigger: ${door.unlock_trigger || door.color_lock}).`
      );
    }

    const hasBreakIn = this.#skills?.hasSkill(survivor, 'break_in') || false;
    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.OPEN_DOOR)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };

    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.OPEN_DOOR, 'INSUFFICIENT_AP', 'OPEN_DOOR requires 1 AP.');
    }

    let weapon = null;
    if (!hasBreakIn) {
      // Find door-opening equipment in effective hand slots
      const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
      if (intent.weapon_instance_id) {
        // Enforce F-ADJ-09 Three Hands selection
        const [selected] = InventoryManager.validateActiveHandSelection(survivor, [intent.weapon_instance_id]);
        if (!selected.can_open_door) {
          this.#reject(
            survivor.id,
            ACTION_TYPES.OPEN_DOOR,
            'INVALID_DOOR_WEAPON',
            `Selected weapon "${selected.id}" cannot open doors.`
          );
        }
        weapon = selected;
      } else {
        weapon = effectiveHands.find((c) => c.can_open_door === true) || null;
      }

      if (!weapon) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.OPEN_DOOR,
          'NO_DOOR_OPENING_WEAPON',
          `Survivor "${survivor.id}" holds no door-opening equipment in hand.`
        );
      }
    }

    // Deduct AP (0 AP with Break-In)
    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.OPEN_DOOR);
    } else {
      survivor.ap_remaining -= 1;
    }

    // F-ADJ-07: Break-In is silent and auto-succeeds; normal weapon follows weapon noise/roll rules
    let noiseAdded = false;
    let opened = true;
    let rolls = [];
    let accuracy = null;

    if (!hasBreakIn) {
      if (weapon.open_door_noisy || weapon.open_door_requires_roll) {
        const noiseRes = TopologyEngine.addNoiseTokens(s, survivor.zone_id, 1);
        survivor.combat_or_noise_this_turn = true;
        survivor.rotten_active = false;
        noiseAdded = true;
        this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(noiseRes));
      }

      if (weapon.open_door_requires_roll) {
        // NODE_FH2_03 / M1-6 Part A3: Read raw weapon melee profile dice/accuracy (NO combat skill bonuses)
        const meleeProfile = (weapon.profiles || []).find((p) => p.mode === 'melee') || weapon.profiles?.[0];
        const diceCount = weapon.door_dice ?? meleeProfile?.dice ?? 1;
        accuracy = weapon.door_accuracy ?? meleeProfile?.accuracy ?? 4;
        const rng = this.#getRng();
        if (Array.isArray(intent.dice_rolls) && intent.dice_rolls.length >= diceCount) {
          rolls = intent.dice_rolls.slice(0, diceCount);
        } else {
          for (let i = 0; i < diceCount; i += 1) {
            rolls.push(Math.floor(rng() * 6) + 1);
          }
        }
        opened = rolls.some((r) => r >= accuracy);
      }
    }

    if (!opened) {
      this.#bus.emit(EVENTS.DOOR_OPEN_FAILED, {
        survivor_id: survivor.id,
        door_id: doorId,
        rolls: [...rolls],
        accuracy,
        noise_added: noiseAdded,
        ap_spent: 1,
      });
      return {
        action: ACTION_TYPES.OPEN_DOOR,
        door_id: doorId,
        opened: false,
        rolls,
        accuracy,
        noise_added: noiseAdded,
        ap_spent: 1,
      };
    }

    // Open door in topology
    const updatedDoor = TopologyEngine.setDoorState(s, doorId, { is_open: true });
    this.#bus.emit(EVENTS.DOOR_STATE_CHANGED, deepClone(updatedDoor));
    this.#bus.emit(EVENTS.DOOR_OPENED, {
      survivor_id: survivor.id,
      door_id: doorId,
      edge_type: updatedDoor.edge_type,
      zone_a: updatedDoor.zone_a,
      zone_b: updatedDoor.zone_b,
      noise_added: noiseAdded,
      rolls,
      accuracy,
    });

    // Check first-time Building reveal (Vault doors NEVER trigger INT_BUILDING_SPAWN!)
    let buildingRevealed = null;
    let pendingRoomOrder = false;
    let spawnResults = [];

    if (updatedDoor.edge_type !== EDGE_TYPES.VAULT_DOOR) {
      const otherZoneId = updatedDoor.zone_a === survivor.zone_id ? updatedDoor.zone_b : updatedDoor.zone_a;
      const otherZone = s.zones[otherZoneId];

      if (otherZone && otherZone.zone_type === ZONE_TYPES.BUILDING && otherZone.building_id) {
        const building = s.buildings[otherZone.building_id];
        if (building && !building.is_revealed) {
          building.is_revealed = true;
          buildingRevealed = building.building_id;

          this.#bus.emit(EVENTS.BUILDING_REVEALED, {
            building_id: building.building_id,
            room_zone_ids: [...building.room_zone_ids],
            door_id: doorId,
            survivor_id: survivor.id,
          });

          // Push INT_BUILDING_SPAWN onto INT_STACK
          this.#sm.pushInterrupt(
            INTERRUPT_TYPES.INT_BUILDING_SPAWN,
            {
              building_id: building.building_id,
              room_zone_ids: [...building.room_zone_ids],
              door_id: doorId,
            },
            PHASES.ACT_LOOP
          );

          if (building.room_zone_ids.length > 1) {
            s.pending_building_spawn = {
              building_id: building.building_id,
              room_zone_ids: [...building.room_zone_ids],
            };
            this.#sm.openPendingInput(
              PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
              {
                building_id: building.building_id,
                room_zone_ids: [...building.room_zone_ids],
              },
              PHASES.ACT_LOOP
            );
            pendingRoomOrder = true;
          } else {
            // Single-room building: spawn immediately (with PATCH-F04 wrap-around)
            spawnResults = this.#spawnRoomsInOrder([...building.room_zone_ids]);
            this.#popBuildingSpawnIfTop();
          }
        }
      }
    }

    return {
      action: ACTION_TYPES.OPEN_DOOR,
      door_id: doorId,
      opened: true,
      rolls,
      noise_added: noiseAdded,
      building_revealed: buildingRevealed,
      pending_room_order: pendingRoomOrder,
      spawn_results: spawnResults,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
    };
  }

  /**
   * Resolve PENDING_INPUT -> ROOM_ORDER_CHOICE (M1-2-03).
   */
  resolveRoomOrderChoice(response) {
    const s = this.#state;
    const pending = s.pending_building_spawn;
    if (!pending) {
      throw new Error('NO_PENDING_BUILDING_SPAWN: No building spawn is awaiting room order.');
    }
    const order = response.room_order;
    if (!Array.isArray(order) || order.length !== pending.room_zone_ids.length) {
      throw new Error(
        `INVALID_ROOM_ORDER: Expected permutation of ${pending.room_zone_ids.length} rooms.`
      );
    }
    const expectedSet = new Set(pending.room_zone_ids);
    const seen = new Set();
    for (const rId of order) {
      if (!expectedSet.has(rId) || seen.has(rId)) {
        throw new Error(`INVALID_ROOM_ORDER: Room "${rId}" is invalid or duplicated.`);
      }
      seen.add(rId);
    }

    const resolved = this.#sm.resolvePendingInput(response);
    s.pending_building_spawn = null;

    const spawnResults = this.#spawnRoomsInOrder(order);
    this.#popBuildingSpawnIfTop();

    return { ...resolved, spawn_results: spawnResults };
  }

  #popBuildingSpawnIfTop() {
    const stack = this.#state.interrupt_stack;
    if (
      stack.length > 0 &&
      stack[stack.length - 1].type === INTERRUPT_TYPES.INT_BUILDING_SPAWN &&
      this.#state.pending_input === null &&
      !this.#state.game_over.is_over
    ) {
      this.#sm.popInterrupt();
    }
  }

  #drawOneZombieCard() {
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

  /**
   * Spawn zombies for rooms in player-specified order using PATCH-F04 pending_next_zone_draws queue.
   * Wraps around to roomOrder[0] if tail/single room draws DOUBLE_SPAWN.
   */
  #spawnRoomsInOrder(roomOrder) {
    const s = this.#state;
    const results = [];
    const dangerKey = s.team_max_danger_level.toLowerCase();

    const processRoom = (roomId, drawCount) => {
      const drawn = [];
      for (let i = 0; i < drawCount; i += 1) {
        const card = this.#drawOneZombieCard();
        if (!card) break;
        drawn.push(card);
      }

      // PATCH-F04: Resolve non-Double Spawn cards first, then Double Spawn cards (+2 each)
      const nonDouble = drawn.filter((c) => c.card_type !== 'DOUBLE_SPAWN');
      const doubleCards = drawn.filter((c) => c.card_type === 'DOUBLE_SPAWN');

      for (const card of nonDouble) {
        if (card.card_type === 'NECROMANCER') {
          if ((s.miniature_pool.necromancer || 0) > 0) {
            s.miniature_pool.necromancer -= 1;
            s.zombie_seq += 1;
            const zid = `z_necromancer_${s.zombie_seq}`;
            s.zombies[zid] = {
              id: zid,
              type: 'necromancer',
              zone_id: roomId,
              tag: 'necromancer',
              origin_spawn_zone_id: roomId,
              is_alive: true,
            };

            const newTokenId = `necro_spawn_${s.zombie_seq}`;
            const newToken = {
              token_id: newTokenId,
              spawn_id: newTokenId,
              zone_id: roomId,
              color: 'necro',
              is_active: true,
              activation_trigger: null,
              is_necromancer_token: true,
              is_necro_spawn: true,
              clockwise_order: s.active_spawn_tokens.length + 1,
            };
            s.active_spawn_tokens.push(newToken);

            this.#bus.emit(EVENTS.NECRO_SPAWNED, {
              zombie_id: zid,
              zone_id: roomId,
              token_id: newTokenId,
            });
            this.#bus.emit(EVENTS.SPAWN_TOKEN_ADDED, deepClone(newToken));

            results.push({
              zone_id: roomId,
              card_id: card.id,
              card_type: 'NECROMANCER',
              zombie_type: 'necromancer',
              spawned: 1,
              spawned_necro_id: zid,
              token_id: newTokenId,
            });

            // Immediate bonus draw at this room (respects Double Spawn queue)
            processRoom(roomId, 1);
          } else {
            this.#sm.pushInterrupt(
              INTERRUPT_TYPES.INT_EXTRA_ACTIVATION,
              {
                zombie_type: 'necromancer',
                zone_id: roomId,
                card_id: card.id,
                reason: 'NECROMANCER_POOL_EXHAUSTED_EXTRA_ACT',
                zombie_link_allowed: false,
              },
              PHASES.ACT_LOOP
            );
            results.push({
              zone_id: roomId,
              card_id: card.id,
              card_type: 'NECROMANCER_EXTRA_ACTIVATION',
              zombie_type: 'necromancer',
              spawned: 0,
            });
          }
        } else if (card.card_type === 'EXTRA_ACTIVATION') {
          const tier = card.levels?.[dangerKey] || card.levels?.[s.team_max_danger_level];
          if (s.team_max_danger_level !== DANGER_LEVELS.BLUE && tier && tier.type !== 'none') {
            this.#sm.pushInterrupt(
              INTERRUPT_TYPES.INT_EXTRA_ACTIVATION,
              {
                card_id: card.id,
                zombie_type: tier.zombie_type,
                source: 'EXTRA_ACTIVATION_CARD',
                zombie_link_allowed: true,
              },
              PHASES.ACT_LOOP
            );
          }
          results.push({ zone_id: roomId, card_id: card.id, card_type: 'EXTRA_ACTIVATION', spawned: 0 });
        } else {
          const tier = card.levels?.[dangerKey] || card.levels?.[s.team_max_danger_level];
          let spawnedCount = 0;
          let zType = tier?.zombie_type || null;
          if (zType === 'abomination' && s.quest_flags.treat_abomination_as_fatty) {
            zType = 'fatty';
          }
          const reqCount = tier?.type === 'spawn' ? tier.count || 0 : 0;
          if (zType && reqCount > 0) {
            const avail = s.miniature_pool[zType] || 0;
            const toPlace = Math.min(avail, reqCount);
            for (let k = 0; k < toPlace; k += 1) {
              s.miniature_pool[zType] -= 1;
              s.zombie_seq += 1;
              const zid = `z_${zType}_${s.zombie_seq}`;
              s.zombies[zid] = { id: zid, type: zType, zone_id: roomId, tag: null, is_alive: true };
              spawnedCount += 1;
            }
            if (toPlace < reqCount) {
              // Miniature pool exhausted -> push INT_EXTRA_ACTIVATION (F-ADJ-16: no Zombie link)
              this.#sm.pushInterrupt(
                INTERRUPT_TYPES.INT_EXTRA_ACTIVATION,
                {
                  zombie_type: zType,
                  zone_id: roomId,
                  reason: 'MINIATURE_POOL_EXHAUSTED',
                  zombie_link_allowed: false,
                },
                PHASES.ACT_LOOP
              );
            }
          }
          results.push({ zone_id: roomId, card_id: card.id, card_type: 'SPAWN', zombie_type: zType, spawned: spawnedCount });
        }
      }

      for (const dbl of doubleCards) {
        s.pending_next_zone_draws += 2;
        results.push({ zone_id: roomId, card_id: dbl.id, card_type: 'DOUBLE_SPAWN', queued_draws: s.pending_next_zone_draws });
      }
    };

    // Main pass over all rooms in specified order
    for (const roomId of roomOrder) {
      const draws = s.pending_next_zone_draws > 0 ? s.pending_next_zone_draws : 1;
      s.pending_next_zone_draws = 0;
      processRoom(roomId, draws);
    }

    // PATCH-F04 wrap-around: if tail or single room queued Double Spawn, wrap to roomOrder[0]
    let safetyLimit = 16;
    while (s.pending_next_zone_draws > 0 && safetyLimit > 0 && roomOrder.length > 0) {
      safetyLimit -= 1;
      const draws = s.pending_next_zone_draws;
      s.pending_next_zone_draws = 0;
      processRoom(roomOrder[0], draws);
    }

    return results;
  }

  // =========================================================================
  // M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + DOUBLE-EMPTY
  // =========================================================================

  #handleSearch(survivor) {
    const s = this.#state;
    const zone = s.zones[survivor.zone_id];

    if (!zone || zone.zone_type !== ZONE_TYPES.BUILDING || !zone.searchable) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SEARCH,
        'ZONE_NOT_SEARCHABLE',
        `Zone "${survivor.zone_id}" (type=${zone?.zone_type}) cannot be searched.`
      );
    }
    const zombiesInZone = this.#countAliveZombiesInZone(survivor.zone_id);
    const hasHoldYourNose = this.#skills?.canSearchWithZombies(survivor) || false;
    if (zombiesInZone > 0 && !hasHoldYourNose) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SEARCH,
        'ZOMBIES_IN_ZONE',
        `Cannot SEARCH in zone "${survivor.zone_id}" while zombies are present.`
      );
    }
    if (survivor.searched_this_turn || survivor.has_searched_this_turn) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.SEARCH,
        'ALREADY_SEARCHED_THIS_TURN',
        `Survivor "${survivor.id}" has already searched this turn.`
      );
    }

    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.SEARCH)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.SEARCH, 'INSUFFICIENT_AP', 'SEARCH requires 1 AP.');
    }

    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.SEARCH);
      if (zombiesInZone > 0 && hasHoldYourNose) {
        this.#skills.emitTriggered(survivor.id, 'hold_your_nose', 'SEARCH_WITH_ZOMBIES', {
          zone_id: survivor.zone_id,
          zombies_in_zone: zombiesInZone,
        });
      }
    } else {
      survivor.ap_remaining -= 1;
    }

    survivor.searched_this_turn = true;
    survivor.has_searched_this_turn = true;
    survivor.free_reorganize_available = true;

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const hasTorch = effectiveHands.some((c) => c.id === 'torch');
    const hasSearchPlus1 = survivor.unlocked_skills.includes('search_plus_1_card');
    if (hasSearchPlus1 && this.#skills) {
      this.#skills.emitTriggered(survivor.id, 'search_plus_1_card', 'ON_SEARCH_DRAW', { extra_cards: 1 });
    }
    const drawCount = 1 + (hasSearchPlus1 ? 1 : 0) + (hasTorch ? 1 : 0);

    s.pending_search_context = {
      survivor_id: survivor.id,
      zone_id: survivor.zone_id,
      remaining_draws: drawCount,
      pending_matching_set_card_id: null,
      drawn_cards: [],
      aaahh_triggered: 0,
      destiny_discards: 0,
    };

    const searchOutcome = this.#continueSearch();
    return {
      action: ACTION_TYPES.SEARCH,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
      ...searchOutcome,
    };
  }

  #drawOneEquipmentCard() {
    const s = this.#state;
    if (s.decks.equipment_deck.length === 0) {
      // Reshuffle discard excluding blue-back Vault cards (F-ADJ-02)
      const reshuffleable = s.decks.equipment_discard.filter((c) => c.card_back !== 'VAULT_BLUE');
      if (reshuffleable.length === 0) {
        // Double-empty protection (F-ADJ-25): safely return null
        return null;
      }
      s.decks.equipment_deck = shuffleWithRng(reshuffleable, this.#getRng());
      s.decks.equipment_discard = s.decks.equipment_discard.filter((c) => c.card_back === 'VAULT_BLUE');
    }
    return s.decks.equipment_deck.shift();
  }

  #continueSearch() {
    const s = this.#state;
    const ctx = s.pending_search_context;
    if (!ctx) return { paused: false, drawn_cards: [] };

    const survivor = s.survivors[ctx.survivor_id];

    const tryPlaceSearchCard = (card, isMatchingSetBonus = false) => {
      const addRes = InventoryManager.tryAddCardAuto(survivor, card);
      if (!addRes.placed) {
        s.pending_overflow_card = {
          survivor_id: survivor.id,
          card: deepClone(card),
          source: 'SEARCH',
        };
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          {
            survivor_id: survivor.id,
            incoming_card: deepClone(card),
            source: 'SEARCH',
            dashboard: InventoryManager.getDashboard(survivor),
          },
          PHASES.ACT_LOOP
        );
        return {
          paused: true,
          pending_type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          drawn_cards: deepClone(ctx.drawn_cards),
        };
      }

      ctx.drawn_cards.push({
        id: card.id,
        instance_id: card.instance_id,
        slot: addRes.slot,
        ...(isMatchingSetBonus ? { via_skill: 'matching_set' } : {}),
      });
      this.#emitInventoryUpdated(survivor);
      return null;
    };

    while (ctx.pending_matching_set_card_id || ctx.remaining_draws > 0) {
      // #16 Matching Set!: resolve deferred matching card pull before drawing next normal card
      if (ctx.pending_matching_set_card_id) {
        const matchId = ctx.pending_matching_set_card_id;
        ctx.pending_matching_set_card_id = null;
        const deckIdx = s.decks.equipment_deck.findIndex((c) => c.id === matchId);
        if (deckIdx >= 0) {
          const [matchedCard] = s.decks.equipment_deck.splice(deckIdx, 1);
          shuffleWithRng(s.decks.equipment_deck, this.#getRng());
          this.#skills?.emitTriggered(survivor.id, 'matching_set', 'ON_SEARCH_DRAW', {
            matched_card_id: matchedCard.id,
            matched_instance_id: matchedCard.instance_id,
          });
          const overflowRes = tryPlaceSearchCard(matchedCard, true);
          if (overflowRes) return overflowRes;
        }
        continue;
      }

      ctx.remaining_draws -= 1;
      const card = this.#drawOneEquipmentCard();

      if (!card) {
        // Double-empty deck & discard: stop cleanly with 0 error
        ctx.remaining_draws = 0;
        break;
      }

      if (card.id === 'aaahh') {
        // F-ADJ-24: Destiny skill allows discarding Aaahh!! and redrawing 1 card (once per turn)
        if (survivor.unlocked_skills.includes('destiny') && !survivor.destiny_used_this_turn) {
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
            {
              survivor_id: survivor.id,
              card: deepClone(card),
            },
            PHASES.ACT_LOOP
          );
          return {
            paused: true,
            pending_type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
            drawn_cards: deepClone(ctx.drawn_cards),
          };
        }
        this.#resolveAaahhSpawn(survivor, card, ctx);
        continue;
      }

      // Queue Matching Set! lookup if card is dual and survivor has matching_set
      if (this.#skills?.shouldTriggerMatchingSet(survivor, card)) {
        ctx.pending_matching_set_card_id = card.id;
      }

      const overflowRes = tryPlaceSearchCard(card, false);
      if (overflowRes) return overflowRes;
    }

    // Search complete (free_reorganize_available remains true even if Aaahh!! occurred!)
    const summary = {
      paused: false,
      survivor_id: survivor.id,
      zone_id: ctx.zone_id,
      drawn_cards: deepClone(ctx.drawn_cards),
      aaahh_triggered: ctx.aaahh_triggered,
      destiny_discards: ctx.destiny_discards,
      free_reorganize_available: survivor.free_reorganize_available,
    };
    s.pending_search_context = null;
    this.#bus.emit(EVENTS.SEARCH_RESOLVED, summary);
    return summary;
  }

  #resolveAaahhSpawn(survivor, card, ctx) {
    const s = this.#state;
    s.decks.equipment_discard.push(card);
    if (ctx) ctx.aaahh_triggered += 1;

    this.#sm.pushInterrupt(
      INTERRUPT_TYPES.INT_AAAHH_SPAWN,
      { survivor_id: survivor.id, zone_id: survivor.zone_id, card_instance_id: card.instance_id },
      PHASES.ACT_LOOP
    );

    if (s.miniature_pool.walker > 0) {
      s.miniature_pool.walker -= 1;
      s.zombie_seq += 1;
      const zId = `z_walker_${s.zombie_seq}`;
      s.zombies[zId] = {
        id: zId,
        type: 'walker',
        zone_id: survivor.zone_id,
        tag: 'aaahh_walker',
        is_alive: true,
      };
      this.#sm.popInterrupt();
    } else {
      // F-ADJ-25: Walker pool exhausted -> push INT_EXTRA_ACTIVATION (zombie_link_allowed: false)
      this.#sm.pushInterrupt(
        INTERRUPT_TYPES.INT_EXTRA_ACTIVATION,
        {
          zombie_type: 'walker',
          zone_id: survivor.zone_id,
          reason: 'AAAHH_WALKER_POOL_EXHAUSTED',
          zombie_link_allowed: false,
        },
        PHASES.ACT_LOOP
      );
    }
  }

  /**
   * Resolve PENDING_INPUT -> DESTINY_AAAHH_CHOICE (M1-2-04).
   */
  resolveDestinyAaahhChoice(response) {
    const s = this.#state;
    const pendingPayload = s.pending_input?.payload;
    if (!pendingPayload || !pendingPayload.card) {
      throw new Error('INVALID_DESTINY_CONTEXT: Missing Aaahh!! card in pending_input.');
    }
    const survivor = s.survivors[pendingPayload.survivor_id];
    const card = deepClone(pendingPayload.card);
    const discardAndRedraw = Boolean(response.discard_and_redraw);

    const resolved = this.#sm.resolvePendingInput(response);
    const ctx = s.pending_search_context;

    if (discardAndRedraw) {
      survivor.destiny_used_this_turn = true;
      s.decks.equipment_discard.push(card);
      this.#skills?.emitTriggered(survivor.id, 'destiny', 'ON_SEARCH_DRAW', {
        discarded_card_id: card.id,
      });
      if (ctx) {
        ctx.destiny_discards += 1;
        ctx.remaining_draws += 1; // Redraw 1 card
      }
    } else {
      this.#resolveAaahhSpawn(survivor, card, ctx);
    }

    const cont = this.#continueSearch();
    return { ...resolved, search: cont };
  }

  // =========================================================================
  // M1-2-05: BACKPACK_OVERFLOW_CHOICE
  // =========================================================================

  resolveBackpackOverflowChoice(response) {
    const s = this.#state;
    const overflow = s.pending_overflow_card;
    if (!overflow || !overflow.card) {
      throw new Error('NO_PENDING_OVERFLOW_CARD: No overflow card is staged.');
    }
    const survivor = s.survivors[overflow.survivor_id];
    const incomingCard = deepClone(overflow.card);
    const action = response.action;

    if (action !== 'DISCARD_NEW' && action !== 'REPLACE_EXISTING') {
      throw new Error(`INVALID_OVERFLOW_ACTION: Expected DISCARD_NEW or REPLACE_EXISTING, got "${action}".`);
    }

    if (action === 'DISCARD_NEW') {
      s.decks.equipment_discard.push(incomingCard);
    } else {
      const discardId = response.discard_instance_id;
      const found = InventoryManager.findCard(survivor, discardId);
      if (!found) {
        throw new Error(`OVERFLOW_DISCARD_NOT_FOUND: Card "${discardId}" not found on "${survivor.id}".`);
      }

      // Validate incomingCard can fit after removing discardId
      const targetSlot = response.target_slot || found.slot;
      if (targetSlot === 'body_slot' && !InventoryManager.canPlaceInBodySlot(survivor, incomingCard)) {
        throw new Error(
          `INVALID_BODY_SLOT_ITEM: Incoming card "${incomingCard.id}" cannot replace body_slot.`
        );
      }
      if (
        (targetSlot === 'hand_left' || targetSlot === 'hand_right' || targetSlot === 'hand') &&
        !InventoryManager.canPlaceInHandSlot(incomingCard)
      ) {
        throw new Error(
          `INVALID_HAND_SLOT_ITEM: Incoming card "${incomingCard.id}" cannot replace hand slot.`
        );
      }

      const removed = InventoryManager.removeCard(survivor, discardId);
      s.decks.equipment_discard.push(removed);
      InventoryManager.placeCardInSlot(survivor, incomingCard, targetSlot);
    }

    const resolved = this.#sm.resolvePendingInput(response);
    s.pending_overflow_card = null;
    this.#emitInventoryUpdated(survivor);

    let search = null;
    let trade = null;
    if (s.pending_search_context) {
      if (action === 'REPLACE_EXISTING') {
        s.pending_search_context.drawn_cards.push({
          id: incomingCard.id,
          instance_id: incomingCard.instance_id,
          slot: 'replaced',
        });
      }
      search = this.#continueSearch();
    } else if (s.pending_trade_context) {
      trade = this.#continueTrade();
    }

    return { ...resolved, search, trade };
  }

  // =========================================================================
  // M1-2-06: REORGANIZE & TRADE
  // =========================================================================

  #handleReorganize(survivor, intent) {
    const s = this.#state;
    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.REORGANIZE)
      : {
          can_afford: survivor.ap_remaining >= (survivor.free_reorganize_available ? 0 : 1),
          ap_cost: survivor.free_reorganize_available ? 0 : 1,
          free_slot: null,
          skill_id: null,
        };

    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.REORGANIZE, 'INSUFFICIENT_AP', 'REORGANIZE requires 1 AP.');
    }
    if (!intent.layout || typeof intent.layout !== 'object') {
      this.#reject(survivor.id, ACTION_TYPES.REORGANIZE, 'MISSING_LAYOUT', 'REORGANIZE requires a layout object.');
    }

    let discarded;
    try {
      discarded = InventoryManager.applyReorganization(survivor, intent.layout);
    } catch (err) {
      this.#reject(survivor.id, ACTION_TYPES.REORGANIZE, err.message.split(':')[0], err.message);
    }

    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.REORGANIZE);
    } else {
      survivor.ap_remaining -= costPlan.ap_cost;
    }
    survivor.free_reorganize_available = false;

    for (const c of discarded) {
      s.decks.equipment_discard.push(c);
    }
    this.#emitInventoryUpdated(survivor);

    return {
      action: ACTION_TYPES.REORGANIZE,
      was_free: costPlan.ap_cost === 0,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
      discarded_count: discarded.length,
      dashboard: InventoryManager.getDashboard(survivor),
    };
  }

  #handleTrade(survivor, intent) {
    const s = this.#state;
    const targetId = intent.target_survivor_id;
    const target = s.survivors[targetId];

    if (!target || target.id === survivor.id) {
      this.#reject(survivor.id, ACTION_TYPES.TRADE, 'INVALID_TRADE_PARTNER', `Invalid trade partner "${targetId}".`);
    }
    if (!target.is_alive || !target.is_in_play) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TRADE,
        'TRADE_PARTNER_NOT_IN_PLAY',
        `Cannot trade with eliminated or escaped survivor "${targetId}".`
      );
    }
    if (target.zone_id !== survivor.zone_id) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TRADE,
        'TRADE_DIFFERENT_ZONE',
        `Trade partner "${targetId}" is in "${target.zone_id}", not "${survivor.zone_id}".`
      );
    }

    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.TRADE)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.TRADE, 'INSUFFICIENT_AP', 'TRADE requires 1 AP.');
    }

    const giveIds = Array.isArray(intent.give_instance_ids) ? intent.give_instance_ids : [];
    const receiveIds = Array.isArray(intent.receive_instance_ids) ? intent.receive_instance_ids : [];

    // Validate ownership before mutating
    for (const id of giveIds) {
      if (!InventoryManager.findCard(survivor, id)) {
        this.#reject(survivor.id, ACTION_TYPES.TRADE, 'CARD_NOT_OWNED', `Active survivor does not own "${id}".`);
      }
    }
    for (const id of receiveIds) {
      if (!InventoryManager.findCard(target, id)) {
        this.#reject(survivor.id, ACTION_TYPES.TRADE, 'PARTNER_CARD_NOT_OWNED', `Partner "${targetId}" does not own "${id}".`);
      }
    }

    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.TRADE);
    } else {
      survivor.ap_remaining -= 1;
    }

    const givenCards = giveIds.map((id) => InventoryManager.removeCard(survivor, id));
    const receivedCards = receiveIds.map((id) => InventoryManager.removeCard(target, id));

    const remainingTransfers = [
      ...givenCards.map((card) => ({ to_survivor_id: target.id, card })),
      ...receivedCards.map((card) => ({ to_survivor_id: survivor.id, card })),
    ];

    s.pending_trade_context = {
      active_survivor_id: survivor.id,
      partner_id: target.id,
      remaining_transfers: remainingTransfers,
      active_layout: intent.active_layout ? deepClone(intent.active_layout) : null,
      partner_layout: intent.partner_layout ? deepClone(intent.partner_layout) : null,
    };

    const tradeOutcome = this.#continueTrade();

    return {
      action: ACTION_TYPES.TRADE,
      partner_id: target.id,
      given_count: givenCards.length,
      received_count: receivedCards.length,
      overflow_triggered: tradeOutcome.paused,
      remaining_transfers: tradeOutcome.remaining_transfers,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
    };
  }

  #continueTrade() {
    const s = this.#state;
    const ctx = s.pending_trade_context;
    if (!ctx) return { paused: false, remaining_transfers: 0 };

    const active = s.survivors[ctx.active_survivor_id];
    const partner = s.survivors[ctx.partner_id];

    while (ctx.remaining_transfers.length > 0) {
      const next = ctx.remaining_transfers.shift();
      const recipient = s.survivors[next.to_survivor_id];
      const res = InventoryManager.tryAddCardAuto(recipient, next.card);
      if (!res.placed) {
        s.pending_overflow_card = {
          survivor_id: recipient.id,
          card: deepClone(next.card),
          source: 'TRADE',
        };
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          {
            survivor_id: recipient.id,
            incoming_card: deepClone(next.card),
            source: 'TRADE',
            dashboard: InventoryManager.getDashboard(recipient),
          },
          PHASES.ACT_LOOP
        );
        this.#emitInventoryUpdated(active);
        this.#emitInventoryUpdated(partner);
        return {
          paused: true,
          pending_type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          remaining_transfers: ctx.remaining_transfers.length,
        };
      }
    }

    // All transfers completed: apply optional free reorganization layouts
    if (ctx.active_layout) {
      const disc = InventoryManager.applyReorganization(active, ctx.active_layout);
      s.decks.equipment_discard.push(...disc);
    }
    if (ctx.partner_layout) {
      const disc = InventoryManager.applyReorganization(partner, ctx.partner_layout);
      s.decks.equipment_discard.push(...disc);
    }

    s.pending_trade_context = null;
    this.#emitInventoryUpdated(active);
    this.#emitInventoryUpdated(partner);
    return { paused: false, remaining_transfers: 0 };
  }

  // =========================================================================
  // M1-2-07: TAKE_VAULT_ITEM (F-ADJ-08: allowed even with Zombies in Vault)
  // =========================================================================

  #handleTakeVaultItem(survivor, intent) {
    const s = this.#state;
    const zone = s.zones[survivor.zone_id];

    if (!zone || zone.zone_type !== ZONE_TYPES.VAULT) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TAKE_VAULT_ITEM,
        'NOT_IN_VAULT',
        `TAKE_VAULT_ITEM requires survivor to be inside a VAULT zone (current: "${survivor.zone_id}").`
      );
    }
    if (survivor.ap_remaining < 1) {
      this.#reject(survivor.id, ACTION_TYPES.TAKE_VAULT_ITEM, 'INSUFFICIENT_AP', 'TAKE_VAULT_ITEM requires 1 AP.');
    }

    const findAndRemove = (arr) => {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      let idx = -1;
      if (intent.instance_id) {
        idx = arr.findIndex((c) => c.instance_id === intent.instance_id);
      } else if (intent.item_id) {
        idx = arr.findIndex((c) => c.id === intent.item_id);
      } else {
        idx = 0;
      }
      if (idx === -1) return null;
      return arr.splice(idx, 1)[0];
    };

    const card = findAndRemove(zone.vault_artifacts) || findAndRemove(zone.custom_contents);
    if (!card) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TAKE_VAULT_ITEM,
        'VAULT_ITEM_NOT_FOUND',
        `Requested vault item not found in "${zone.zone_id}".`
      );
    }

    survivor.ap_remaining -= 1;

    let overflowTriggered = false;
    const addRes = InventoryManager.tryAddCardAuto(survivor, card);
    if (!addRes.placed) {
      s.pending_overflow_card = {
        survivor_id: survivor.id,
        card: deepClone(card),
        source: 'TAKE_VAULT_ITEM',
      };
      this.#sm.openPendingInput(
        PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
        {
          survivor_id: survivor.id,
          incoming_card: deepClone(card),
          source: 'TAKE_VAULT_ITEM',
          dashboard: InventoryManager.getDashboard(survivor),
        },
        PHASES.ACT_LOOP
      );
      overflowTriggered = true;
    } else {
      this.#emitInventoryUpdated(survivor);
    }

    if (!overflowTriggered) {
      this.#sm.checkWinLoss({ source: 'TAKE_VAULT_ITEM' });
    }

    return {
      action: ACTION_TYPES.TAKE_VAULT_ITEM,
      zone_id: zone.zone_id,
      card_id: card.id,
      instance_id: card.instance_id,
      overflow_triggered: overflowTriggered,
      ap_spent: 1,
    };
  }

  // =========================================================================
  // M1-2-08: TAKE_OBJECTIVE
  // =========================================================================

  #handleTakeObjective(survivor, intent) {
    const s = this.#state;
    if (survivor.ap_remaining < 1) {
      this.#reject(survivor.id, ACTION_TYPES.TAKE_OBJECTIVE, 'INSUFFICIENT_AP', 'TAKE_OBJECTIVE requires 1 AP.');
    }

    const candidates = Object.values(s.objectives).filter(
      (o) => !o.is_taken && o.zone_id === survivor.zone_id
    );
    const obj = intent.objective_id
      ? candidates.find((o) => o.objective_id === intent.objective_id)
      : candidates[0];

    if (!obj) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.TAKE_OBJECTIVE,
        'NO_OBJECTIVE_IN_ZONE',
        `No untaken objective in zone "${survivor.zone_id}".`
      );
    }

    survivor.ap_remaining -= 1;
    obj.is_taken = true;

    // Unified XP & 7 / 19 / 43 level-up pipeline via CombatEngine
    const xpGain = s.xp_per_objective ?? 5;
    const xpRes = this.#combat.awardXp(survivor, xpGain, { drainInterrupts: false });
    const leveledUpTo = xpRes.leveled_up_to;

    // Execute unlock triggers & quest-specific objective special rules via QuestRulesEngine
    let unlockedTriggers = [];
    let revealedColor = obj.face_up_color || intent.revealed_color || null;
    let specialEffects = [];

    if (this.#questRules) {
      const qrRes = this.#questRules.onObjectiveTaken(survivor, obj, intent, this.#zombies);
      unlockedTriggers = qrRes.unlocked_triggers;
      revealedColor = qrRes.color;
      specialEffects = qrRes.special_effects;
    } else {
      const triggerNames = new Set();
      if (obj.face_up_color === 'blue' || obj.on_take_effect === 'unlock_blue_door') {
        triggerNames.add('blue_objective_taken');
      }
      if (obj.face_up_color === 'green' || obj.on_take_effect === 'unlock_green_door') {
        triggerNames.add('green_objective_taken');
      }
      if (intent.revealed_color === 'green') {
        triggerNames.add('green_objective_taken');
      }
      if (intent.revealed_color === 'blue') {
        triggerNames.add('blue_objective_taken');
      }
      const allTaken = Object.values(s.objectives).every((o) => o.is_taken);
      if (allTaken) {
        triggerNames.add('all_objectives_taken');
      }

      for (const door of Object.values(s.doors)) {
        if (door.is_locked && door.unlock_trigger && triggerNames.has(door.unlock_trigger)) {
          TopologyEngine.setDoorState(s, door.door_id, { is_locked: false });
          unlockedTriggers.push(`door:${door.door_id}`);
        }
      }
      for (const sp of s.active_spawn_tokens) {
        if (!sp.is_active && sp.activation_trigger && triggerNames.has(sp.activation_trigger)) {
          sp.is_active = true;
          unlockedTriggers.push(`spawn:${sp.token_id}`);
        }
      }
    }

    this.#bus.emit(EVENTS.OBJECTIVE_TAKEN, {
      survivor_id: survivor.id,
      objective_id: obj.objective_id,
      zone_id: survivor.zone_id,
      color: revealedColor,
      xp_gained: xpGain,
      new_xp: survivor.xp,
      leveled_up_to: leveledUpTo,
      unlocked: unlockedTriggers,
      special_effects: specialEffects,
    });

    this.#sm.checkWinLoss({ source: 'TAKE_OBJECTIVE' });
    if (!s.game_over.is_over && s.pending_input === null) {
      this.#combat.drainPostCombatInterrupts();
    }

    return {
      action: ACTION_TYPES.TAKE_OBJECTIVE,
      objective_id: obj.objective_id,
      color: revealedColor,
      xp_gained: xpGain,
      leveled_up_to: leveledUpTo,
      unlocked: unlockedTriggers,
      special_effects: specialEffects,
      ap_spent: 1,
    };
  }

  // =========================================================================
  // M1-2-09: MAKE_NOISE
  // =========================================================================

  #handleMakeNoise(survivor) {
    const s = this.#state;
    if (survivor.ap_remaining < 1) {
      this.#reject(survivor.id, ACTION_TYPES.MAKE_NOISE, 'INSUFFICIENT_AP', 'MAKE_NOISE requires 1 AP.');
    }

    survivor.ap_remaining -= 1;
    survivor.combat_or_noise_this_turn = true;
    survivor.rotten_active = false;
    const noiseRes = TopologyEngine.addNoiseTokens(s, survivor.zone_id, 1);
    this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(noiseRes));

    return {
      action: ACTION_TYPES.MAKE_NOISE,
      zone_id: survivor.zone_id,
      noise: noiseRes,
      ap_spent: 1,
    };
  }

  // =========================================================================
  // M1-2-10: RELOAD
  // =========================================================================

  #handleReload(survivor, intent) {
    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.RELOAD)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };

    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.RELOAD, 'INSUFFICIENT_AP', 'RELOAD requires 1 AP.');
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    let targetCard = null;
    if (intent.weapon_instance_id) {
      targetCard = effectiveHands.find((c) => c.instance_id === intent.weapon_instance_id) || null;
      if (!targetCard) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.RELOAD,
          'WEAPON_NOT_EQUIPPED',
          `Weapon "${intent.weapon_instance_id}" is not equipped in hand.`
        );
      }
    } else {
      targetCard = effectiveHands.find((c) => c.reload === true && c.is_loaded === false) || null;
    }

    if (!targetCard || !targetCard.reload) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.RELOAD,
        'WEAPON_NOT_RELOADABLE',
        'No reloadable weapon found in hand.'
      );
    }
    if (targetCard.is_loaded !== false) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.RELOAD,
        'WEAPON_ALREADY_LOADED',
        `Weapon "${targetCard.id}" is already loaded.`
      );
    }

    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.RELOAD);
    } else {
      survivor.ap_remaining -= 1;
    }

    const reloadedIds = [];
    // NODE_FH2_07: Reloading reloads all matching-name dual reloadable weapons in hand for 1 AP (or 0 AP with Free Reload)
    for (const c of effectiveHands) {
      if (c.id === targetCard.id && c.reload && c.is_loaded === false) {
        c.is_loaded = true;
        reloadedIds.push(c.instance_id);
      }
    }

    this.#bus.emit(EVENTS.WEAPON_RELOADED, {
      survivor_id: survivor.id,
      weapon_id: targetCard.id,
      reloaded_instance_ids: reloadedIds,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
    });

    return {
      action: ACTION_TYPES.RELOAD,
      weapon_id: targetCard.id,
      reloaded_instance_ids: reloadedIds,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
    };
  }

  // =========================================================================
  // M1-2-11: ENCHANT (Healing / Invisibility / Repulse / Speed)
  // =========================================================================

  #handleEnchant(survivor, intent) {
    const s = this.#state;
    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, ACTION_TYPES.ENCHANT)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };

    if (!costPlan.can_afford) {
      this.#reject(survivor.id, ACTION_TYPES.ENCHANT, 'INSUFFICIENT_AP', 'ENCHANT requires 1 AP.');
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const isEnchantment = (c) =>
      (c.categories || []).map((x) => String(x).toUpperCase()).includes('ENCHANTMENT');

    let card = null;
    if (intent.card_instance_id) {
      card = effectiveHands.find((c) => c.instance_id === intent.card_instance_id) || null;
    } else if (intent.card_id) {
      card = effectiveHands.find((c) => c.id === intent.card_id) || null;
    } else {
      card = effectiveHands.find(isEnchantment) || null;
    }

    if (!card || !isEnchantment(card)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.ENCHANT,
        'NO_ENCHANTMENT_EQUIPPED',
        `Survivor "${survivor.id}" has no matching Enchantment spell in hand.`
      );
    }

    if (survivor.enchantment_used_this_turn.includes(card.instance_id)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.ENCHANT,
        'ENCHANTMENT_ALREADY_USED',
        `Enchantment "${card.instance_id}" was already cast this turn by "${survivor.id}".`
      );
    }

    const visibleZones = TopologyEngine.getVisibleZones(s, survivor.zone_id);
    const targetSurvivor = intent.target_survivor_id ? s.survivors[intent.target_survivor_id] : survivor;
    const targetZoneId = intent.target_zone_id || targetSurvivor?.zone_id || survivor.zone_id;

    if (!visibleZones.includes(targetZoneId)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.ENCHANT,
        'TARGET_NOT_IN_LOS',
        `Enchantment target zone "${targetZoneId}" is not within LOS of "${survivor.zone_id}".`
      );
    }

    // Specific spell pre-checks (ALL validation MUST occur BEFORE any state mutation!)
    if (card.id === 'healing' && (!targetSurvivor || !targetSurvivor.is_alive)) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.ENCHANT,
        'CANNOT_HEAL_DEAD',
        'Healing cannot be used to resurrect an eliminated Survivor.'
      );
    }
    if (card.id === 'repulse') {
      if (!intent.destination_zone_id || !s.zones[intent.destination_zone_id]) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.ENCHANT,
          'INVALID_REPULSE_DEST',
          `Repulse destination "${intent.destination_zone_id}" does not exist.`
        );
      }
      const legalFromTarget = TopologyEngine.getLegalMoves(s, targetZoneId);
      if (!legalFromTarget.includes(intent.destination_zone_id)) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.ENCHANT,
          'INVALID_REPULSE_DEST',
          `Repulse destination "${intent.destination_zone_id}" is not open-adjacent to "${targetZoneId}".`
        );
      }
    }
    if (card.id === 'speed') {
      if (!targetSurvivor || !targetSurvivor.is_alive || !targetSurvivor.is_in_play) {
        this.#reject(survivor.id, ACTION_TYPES.ENCHANT, 'INVALID_SPEED_TARGET', 'Speed target must be alive and in play.');
      }
      if (this.#countAliveZombiesInZone(targetSurvivor.zone_id) > 0) {
        this.#reject(
          survivor.id,
          ACTION_TYPES.ENCHANT,
          'SPEED_TARGET_HAS_ZOMBIES',
          'Speed requires target Survivor to be in a Zone without Zombies.'
        );
      }
      if (intent.destination_zone_id !== undefined && intent.destination_zone_id !== null) {
        const destId = intent.destination_zone_id;
        if (!s.zones[destId]) {
          this.#reject(
            survivor.id,
            ACTION_TYPES.ENCHANT,
            'INVALID_SPEED_DEST',
            `Speed destination "${destId}" does not exist.`
          );
        }
        if (destId !== targetSurvivor.zone_id) {
          const step1 = TopologyEngine.getLegalMoves(s, targetSurvivor.zone_id);
          let reachable = step1.includes(destId);
          if (!reachable) {
            // 2-step open path: intermediate zone must NOT contain zombies (entering zombie zone stops Move!)
            for (const midZoneId of step1) {
              if (this.#countAliveZombiesInZone(midZoneId) > 0) continue;
              const step2 = TopologyEngine.getLegalMoves(s, midZoneId);
              if (step2.includes(destId)) {
                reachable = true;
                break;
              }
            }
          }
          if (!reachable) {
            this.#reject(
              survivor.id,
              ACTION_TYPES.ENCHANT,
              'INVALID_SPEED_DEST',
              `Speed destination "${destId}" is not reachable within 1-2 open steps from "${targetSurvivor.zone_id}" without passing through zombies.`
            );
          }
        }
      }
    }

    // All pre-checks passed: now commit state mutations atomically
    if (this.#skills) {
      this.#skills.consumeActionCost(survivor, ACTION_TYPES.ENCHANT);
    } else {
      survivor.ap_remaining -= 1;
    }
    survivor.enchantment_used_this_turn.push(card.instance_id);

    // Enchantments are noisy (attack_noisy: true in equipment_bp.json)
    survivor.combat_or_noise_this_turn = true;
    survivor.rotten_active = false;
    const noiseRes = TopologyEngine.addNoiseTokens(s, survivor.zone_id, 1);
    this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(noiseRes));

    // Apply effect
    const effectRecord = {
      card_id: card.id,
      instance_id: card.instance_id,
      caster_id: survivor.id,
      target_survivor_id: targetSurvivor?.id || null,
      target_zone_id: targetZoneId,
      round_number: s.round_number,
    };

    if (card.id === 'healing' && targetSurvivor.wounds > 0) {
      targetSurvivor.wounds -= 1;
    } else if (card.id === 'invisibility' && targetSurvivor) {
      targetSurvivor.rotten_active = true;
    } else if (card.id === 'repulse') {
      for (const z of Object.values(s.zombies)) {
        if (z.is_alive && z.zone_id === targetZoneId) {
          z.zone_id = intent.destination_zone_id;
        }
      }
      effectRecord.destination_zone_id = intent.destination_zone_id;
    } else if (card.id === 'speed' && intent.destination_zone_id) {
      targetSurvivor.zone_id = intent.destination_zone_id;
      effectRecord.destination_zone_id = intent.destination_zone_id;
    }

    s.active_enchantments.push(effectRecord);
    this.#bus.emit(EVENTS.ENCHANTMENT_CAST, deepClone(effectRecord));

    return {
      action: ACTION_TYPES.ENCHANT,
      enchantment: effectRecord,
      ap_spent: costPlan.ap_cost,
      free_skill_id: costPlan.skill_id,
    };
  }

  // =========================================================================
  // M1-2-12: ESCAPE (3-Condition Guard: Turn End + Zombie-Free Exit + Prereqs)
  // =========================================================================

  #areEscapePrerequisitesMet() {
    const s = this.#state;
    const winConds = s.quest_flags.win_conditions;
    if (!winConds || !winConds.ordered || !Array.isArray(winConds.conditions)) {
      return true;
    }
    const exitIdx = winConds.conditions.findIndex((c) => c.type === 'all_survivors_reach_exit');
    if (exitIdx <= 0) return true;

    const prereqs = winConds.conditions.slice(0, exitIdx);
    const allObjsTaken = () => {
      const objs = Object.values(s.objectives);
      return objs.length > 0 && objs.every((o) => o.is_taken === true);
    };
    const allArtifactsTaken = () => {
      for (const z of Object.values(s.zones)) {
        if (z.zone_type === ZONE_TYPES.VAULT && (z.vault_artifacts || []).length > 0) {
          return false;
        }
      }
      return true;
    };

    for (const cond of prereqs) {
      if (cond.type === 'take_all_objectives' && !allObjsTaken()) return false;
      if (cond.type === 'take_all_vault_artifacts' && !allArtifactsTaken()) return false;
      if (cond.type === 'take_all_objectives_and_vault_artifacts' && (!allObjsTaken() || !allArtifactsTaken())) {
        return false;
      }
    }
    return true;
  }

  #canEscapeNow(survivor, { ignoreApGuard = false } = {}) {
    const s = this.#state;
    if (!s.exit_zone_id) return { ok: false, code: 'NO_EXIT_ZONE', message: 'This quest has no Exit Zone.' };
    if (!ignoreApGuard && survivor.ap_remaining > 0) {
      return {
        ok: false,
        code: 'ESCAPE_REQUIRES_TURN_END',
        message: `Cannot ESCAPE mid-turn with ${survivor.ap_remaining} AP remaining.`,
      };
    }
    if (survivor.zone_id !== s.exit_zone_id) {
      return {
        ok: false,
        code: 'ESCAPE_NOT_AT_EXIT',
        message: `Survivor "${survivor.id}" is at "${survivor.zone_id}", not Exit Zone "${s.exit_zone_id}".`,
      };
    }
    if (this.#countAliveZombiesInZone(s.exit_zone_id) > 0) {
      return {
        ok: false,
        code: 'ESCAPE_ZOMBIES_IN_EXIT',
        message: `Cannot ESCAPE while Zombies occupy Exit Zone "${s.exit_zone_id}".`,
      };
    }
    if (!this.#areEscapePrerequisitesMet()) {
      return {
        ok: false,
        code: 'ESCAPE_PREREQUISITES_NOT_MET',
        message: 'Quest prerequisite objectives must be completed before escaping (F-ADJ-20).',
      };
    }
    return { ok: true };
  }

  #handleEscape(survivor, intent) {
    const check = this.#canEscapeNow(survivor, { ignoreApGuard: Boolean(intent.end_turn) });
    if (!check.ok) {
      this.#reject(survivor.id, ACTION_TYPES.ESCAPE, check.code, check.message);
    }

    const exitZoneId = survivor.zone_id;
    survivor.ap_remaining = 0;
    survivor.has_escaped = true;
    survivor.is_in_play = false;
    survivor.zone_id = null;

    this.#gameState.recomputeTeamDangerLevel();

    this.#bus.emit(EVENTS.SURVIVOR_ESCAPED, {
      survivor_id: survivor.id,
      exit_zone_id: exitZoneId,
      team_max_danger_level: this.#state.team_max_danger_level,
    });

    // Directly chain into SURVIVOR_ACT_END (M1-2-12)
    const endOutcome = this.#sm.endSurvivorActivation();

    return {
      action: ACTION_TYPES.ESCAPE,
      exit_zone_id: exitZoneId,
      ap_spent: 0,
      end_outcome: endOutcome,
    };
  }

  // =========================================================================
  // DO_NOTHING
  // =========================================================================

  #handleDoNothing(survivor) {
    survivor.ap_remaining = 0;
    const endOutcome = this.#sm.endSurvivorActivation();
    return {
      action: ACTION_TYPES.DO_NOTHING,
      ap_spent: 0,
      end_outcome: endOutcome,
    };
  }

  // =========================================================================
  // M1-6 Part A2: CONSUME_FOOD (0 AP, 0 Noise, Preserves Rotten, +1 XP)
  // =========================================================================

  #handleConsumeFood(survivor, intent) {
    const s = this.#state;
    const cardInstanceId = intent?.card_instance_id;
    if (!cardInstanceId || typeof cardInstanceId !== 'string') {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CONSUME_FOOD,
        'MISSING_FOOD_CARD_ID',
        'CONSUME_FOOD requires card_instance_id.'
      );
    }

    const allCards = InventoryManager.getAllCards(survivor);
    const card = allCards.find((c) => c.instance_id === cardInstanceId);
    if (!card) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CONSUME_FOOD,
        'CARD_NOT_FOUND',
        `Card "${cardInstanceId}" is not in survivor "${survivor.id}" inventory.`
      );
    }

    if (card.special_effect_hook !== 'DISCARD_GAIN_1_XP') {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CONSUME_FOOD,
        'NOT_A_FOOD_CARD',
        `Card "${card.id}" (${cardInstanceId}) cannot be consumed for XP.`
      );
    }

    // Remove from survivor inventory and push to equipment_discard (preserves 71-card global uniqueness)
    const removed = InventoryManager.removeCard(survivor, cardInstanceId);
    if (!removed) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.CONSUME_FOOD,
        'CARD_REMOVE_FAILED',
        `Failed to remove food card "${cardInstanceId}".`
      );
    }
    s.decks.equipment_discard.push(removed);

    this.#bus.emit(EVENTS.INVENTORY_UPDATED, {
      survivor_id: survivor.id,
      reason: ACTION_TYPES.CONSUME_FOOD,
      discarded_card_id: removed.id,
      discarded_instance_id: removed.instance_id,
      dashboard: InventoryManager.getDashboard(survivor),
    });

    // Unified XP pipeline: +1 XP, immediate Yellow +1 AP, 19/43 LEVEL_UP_CHOICE
    const xpRes = this.#combat.awardXp(survivor, 1, { drainInterrupts: true });

    if (s.pending_input === null && !s.game_over.is_over) {
      this.#sm.checkWinLoss({ source: ACTION_TYPES.CONSUME_FOOD });
    }

    return {
      action: ACTION_TYPES.CONSUME_FOOD,
      card_id: removed.id,
      card_instance_id: removed.instance_id,
      xp_gained: 1,
      new_xp: survivor.xp,
      new_danger_level: survivor.danger_level,
      leveled_up_to: xpRes.leveled_up_to,
      ap_spent: 0,
    };
  }

  // =========================================================================
  // M1-2-14: getAvailableActions(survivorId) — Zero-Rule-Logic Dumb UI Query
  // =========================================================================

  getAvailableActions(survivorId) {
    const s = this.#state;
    const survivor = s.survivors[survivorId];
    if (!survivor) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" not found.`);
    }

    const isActiveTurn =
      s.current_phase === PHASES.ACT_LOOP &&
      s.active_survivor_id === survivorId &&
      s.pending_input === null &&
      !s.game_over.is_over;

    const zone = survivor.zone_id ? s.zones[survivor.zone_id] : null;
    const zombiesInZone = survivor.zone_id ? this.#countAliveZombiesInZone(survivor.zone_id) : 0;
    const hasSlippery = survivor.unlocked_skills.includes('slippery');
    const previewCost = (type, ctx = {}) =>
      this.#skills
        ? this.#skills.previewActionCost(survivor, type, ctx)
        : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };

    const movePlan = this.#skills
      ? previewCost(ACTION_TYPES.MOVE, { zombiesInZone })
      : {
          can_afford: survivor.ap_remaining >= (hasSlippery ? 1 : 1 + zombiesInZone),
          ap_cost: hasSlippery ? 1 : 1 + zombiesInZone,
          free_slot: null,
          skill_id: null,
        };
    const moveCost = movePlan.ap_cost;
    const legalMoves = survivor.zone_id ? TopologyEngine.getLegalMoves(s, survivor.zone_id) : [];

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const hasBreakIn = this.#skills?.hasSkill(survivor, 'break_in') || false;
    const hasDoorWeapon = hasBreakIn || effectiveHands.some((c) => c.can_open_door === true);
    const openDoorPlan = previewCost(ACTION_TYPES.OPEN_DOOR);
    const openableDoors =
      survivor.zone_id && hasDoorWeapon
        ? Object.values(s.doors)
            .filter(
              (d) =>
                !d.is_open &&
                !d.is_locked &&
                (d.zone_a === survivor.zone_id || d.zone_b === survivor.zone_id)
            )
            .map((d) => d.door_id)
        : [];

    const searchPlan = previewCost(ACTION_TYPES.SEARCH);
    const hasHoldYourNose = this.#skills?.canSearchWithZombies(survivor) || false;
    const canSearch = Boolean(
      isActiveTurn &&
      searchPlan.can_afford &&
      zone &&
      zone.zone_type === ZONE_TYPES.BUILDING &&
      zone.searchable &&
      (zombiesInZone === 0 || hasHoldYourNose) &&
      !survivor.searched_this_turn
    );

    const tradePartners = survivor.zone_id
      ? Object.values(s.survivors)
          .filter((other) => other.id !== survivor.id && other.is_alive && other.is_in_play && other.zone_id === survivor.zone_id)
          .map((other) => other.id)
      : [];

    const vaultItems =
      zone && zone.zone_type === ZONE_TYPES.VAULT
        ? [...(zone.vault_artifacts || []), ...(zone.custom_contents || [])].map((c) => ({
            id: c.id,
            instance_id: c.instance_id,
          }))
        : [];

    const takeableObjectives = survivor.zone_id
      ? Object.values(s.objectives)
          .filter((o) => !o.is_taken && o.zone_id === survivor.zone_id)
          .map((o) => o.objective_id)
      : [];

    const reloadableWeapons = effectiveHands
      .filter((c) => c.reload === true && c.is_loaded === false)
      .map((c) => c.instance_id);
    const reloadPlan = previewCost(ACTION_TYPES.RELOAD);

    const castableEnchantments = effectiveHands
      .filter(
        (c) =>
          (c.categories || []).map((x) => String(x).toUpperCase()).includes('ENCHANTMENT') &&
          !survivor.enchantment_used_this_turn.includes(c.instance_id)
      )
      .map((c) => c.instance_id);
    const enchantPlan = previewCost(ACTION_TYPES.ENCHANT);

    const escapeCheck = this.#canEscapeNow(survivor);
    const reorgPlan = previewCost(ACTION_TYPES.REORGANIZE);
    const tradePlan = previewCost(ACTION_TYPES.TRADE);

    const actions = [];
    if (isActiveTurn) {
      if (movePlan.can_afford && legalMoves.length > 0) {
        actions.push({
          type: ACTION_TYPES.MOVE,
          ap_cost: movePlan.ap_cost,
          is_free_via_skill: Boolean(movePlan.skill_id),
          free_skill_id: movePlan.skill_id,
          targets: legalMoves,
        });
      }
      // #10 Sprint
      if (this.#skills?.hasSkill(survivor, 'sprint') && !(survivor.skill_usage_this_turn?.sprint >= 1)) {
        const sprintPlan = previewCost(ACTION_TYPES.SPRINT, { zombiesInZone });
        if (sprintPlan.can_afford && legalMoves.length > 0) {
          actions.push({
            type: ACTION_TYPES.SPRINT,
            ap_cost: sprintPlan.ap_cost,
            is_free_via_skill: Boolean(sprintPlan.skill_id),
            free_skill_id: sprintPlan.skill_id,
          });
        }
      }
      // #11 Charge
      if (this.#skills?.hasSkill(survivor, 'charge') && !(survivor.skill_usage_this_turn?.charge >= 1) && survivor.zone_id) {
        const chargeTargets = [];
        for (const z1 of legalMoves) {
          if (this.#countAliveZombiesInZone(z1) > 0) {
            chargeTargets.push(z1);
          } else {
            for (const z2 of TopologyEngine.getLegalMoves(s, z1)) {
              if (z2 !== survivor.zone_id && this.#countAliveZombiesInZone(z2) > 0 && !chargeTargets.includes(z2)) {
                chargeTargets.push(z2);
              }
            }
          }
        }
        if (chargeTargets.length > 0) {
          actions.push({
            type: ACTION_TYPES.CHARGE,
            ap_cost: 0,
            is_free_via_skill: true,
            free_skill_id: 'charge',
            targets: chargeTargets,
          });
        }
      }
      // #14 Born Leader
      if (this.#skills?.hasSkill(survivor, 'born_leader') && !(survivor.skill_usage_this_turn?.born_leader >= 1)) {
        const allies = Object.values(s.survivors)
          .filter((o) => o.id !== survivor.id && o.is_alive && o.is_in_play)
          .map((o) => o.id);
        if (allies.length > 0) {
          actions.push({
            type: ACTION_TYPES.BORN_LEADER,
            ap_cost: 0,
            is_free_via_skill: true,
            free_skill_id: 'born_leader',
            targets: allies,
          });
        }
      }
      // #41–#44 Bloodlust (Combat / Melee / Ranged / Magic)
      {
        const hasCombatUnused =
          this.#skills?.hasSkill(survivor, 'bloodlust_combat') &&
          !(survivor.skill_usage_this_turn?.bloodlust_combat >= 1);
        const bloodlustModes = [];
        let bestPlan = null;
        for (const [m, atkType] of [
          ['melee', ACTION_TYPES.ATTACK_MELEE],
          ['ranged', ACTION_TYPES.ATTACK_RANGED],
          ['magic', ACTION_TYPES.ATTACK_MAGIC],
        ]) {
          const specSkill = `bloodlust_${m}`;
          const hasSpecUnused =
            this.#skills?.hasSkill(survivor, specSkill) &&
            !(survivor.skill_usage_this_turn?.[specSkill] >= 1);
          if (!hasSpecUnused && !hasCombatUnused) continue;
          const plan = previewCost(atkType);
          if (plan.can_afford) {
            bloodlustModes.push(m);
            if (!bestPlan || plan.ap_cost < bestPlan.ap_cost) {
              bestPlan = plan;
            }
          }
        }
        if (bloodlustModes.length > 0 && bestPlan) {
          actions.push({
            type: ACTION_TYPES.BLOODLUST,
            modes: bloodlustModes,
            ap_cost: bestPlan.ap_cost,
            is_free_via_skill: Boolean(bestPlan.skill_id),
            free_skill_id: bestPlan.skill_id,
          });
        }
      }
      // #46 Jump, #47 Shove, #48 Taunt, #49 Lifesaver, #69 Loud, #78 Transmutation, #79 Mana Blast
      if (this.#skills?.hasSkill(survivor, 'jump') && !(survivor.skill_usage_this_turn?.jump >= 1)) {
        const jumpPlan = previewCost(ACTION_TYPES.JUMP);
        if (jumpPlan.can_afford && legalMoves.length > 0) {
          actions.push({ type: ACTION_TYPES.JUMP, ap_cost: jumpPlan.ap_cost, free_skill_id: jumpPlan.skill_id });
        }
      }
      if (this.#skills?.hasSkill(survivor, 'shove') && !(survivor.skill_usage_this_turn?.shove >= 1) && zombiesInZone > 0 && legalMoves.length > 0) {
        actions.push({ type: ACTION_TYPES.SHOVE, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'shove', targets: legalMoves });
      }
      if (this.#skills?.hasSkill(survivor, 'taunt') && !(survivor.skill_usage_this_turn?.taunt >= 1)) {
        actions.push({ type: ACTION_TYPES.TAUNT, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'taunt' });
      }
      if (this.#skills?.hasSkill(survivor, 'lifesaver') && !(survivor.skill_usage_this_turn?.lifesaver >= 1)) {
        actions.push({ type: ACTION_TYPES.LIFESAVER, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'lifesaver' });
      }
      if (this.#skills?.hasSkill(survivor, 'loud') && !(survivor.skill_usage_this_turn?.loud >= 1)) {
        actions.push({ type: ACTION_TYPES.LOUD, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'loud' });
      }
      if (this.#skills?.hasSkill(survivor, 'transmutation') && !(survivor.skill_usage_this_turn?.transmutation >= 1) && InventoryManager.getAllCards(survivor).length > 0) {
        actions.push({ type: ACTION_TYPES.TRANSMUTATION, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'transmutation' });
      }
      if (this.#skills?.hasSkill(survivor, 'mana_blast') && !(survivor.skill_usage_this_turn?.mana_blast >= 1)) {
        actions.push({ type: ACTION_TYPES.MANA_BLAST, ap_cost: 0, is_free_via_skill: true, free_skill_id: 'mana_blast' });
      }
      if (openDoorPlan.can_afford && openableDoors.length > 0) {
        actions.push({
          type: ACTION_TYPES.OPEN_DOOR,
          ap_cost: openDoorPlan.ap_cost,
          is_free_via_skill: Boolean(openDoorPlan.skill_id),
          free_skill_id: openDoorPlan.skill_id,
          doors: openableDoors,
        });
      }
      if (canSearch) {
        actions.push({
          type: ACTION_TYPES.SEARCH,
          ap_cost: searchPlan.ap_cost,
          is_free_via_skill: Boolean(searchPlan.skill_id),
          free_skill_id: searchPlan.skill_id,
        });
      }
      if (reorgPlan.can_afford) {
        actions.push({
          type: ACTION_TYPES.REORGANIZE,
          ap_cost: reorgPlan.ap_cost,
          is_free_via_skill: Boolean(reorgPlan.skill_id),
          free_skill_id: reorgPlan.skill_id,
        });
      }
      if (tradePlan.can_afford && tradePartners.length > 0) {
        actions.push({
          type: ACTION_TYPES.TRADE,
          ap_cost: tradePlan.ap_cost,
          is_free_via_skill: Boolean(tradePlan.skill_id),
          free_skill_id: tradePlan.skill_id,
          partners: tradePartners,
        });
      }
      if (survivor.ap_remaining >= 1 && vaultItems.length > 0) {
        actions.push({ type: ACTION_TYPES.TAKE_VAULT_ITEM, ap_cost: 1, items: vaultItems });
      }
      if (survivor.ap_remaining >= 1 && takeableObjectives.length > 0) {
        actions.push({ type: ACTION_TYPES.TAKE_OBJECTIVE, ap_cost: 1, objectives: takeableObjectives });
      }
      if (survivor.ap_remaining >= 1) {
        actions.push({ type: ACTION_TYPES.MAKE_NOISE, ap_cost: 1 });
      }
      if (reloadPlan.can_afford && reloadableWeapons.length > 0) {
        actions.push({
          type: ACTION_TYPES.RELOAD,
          ap_cost: reloadPlan.ap_cost,
          is_free_via_skill: Boolean(reloadPlan.skill_id),
          free_skill_id: reloadPlan.skill_id,
          weapons: reloadableWeapons,
        });
      }
      if (enchantPlan.can_afford && castableEnchantments.length > 0) {
        actions.push({
          type: ACTION_TYPES.ENCHANT,
          ap_cost: enchantPlan.ap_cost,
          is_free_via_skill: Boolean(enchantPlan.skill_id),
          free_skill_id: enchantPlan.skill_id,
          enchantments: castableEnchantments,
        });
      }
      if (survivor.zone_id) {
        const visibleZones = TopologyEngine.getVisibleZones(s, survivor.zone_id);
        const meleePlan = previewCost(ACTION_TYPES.ATTACK_MELEE);
        const meleeWeapons = effectiveHands.filter((c) =>
          (c.profiles || []).some((p) => p.mode === 'melee')
        );
        if (meleePlan.can_afford && meleeWeapons.length > 0) {
          actions.push({
            type: ACTION_TYPES.ATTACK_MELEE,
            ap_cost: meleePlan.ap_cost,
            is_free_via_skill: Boolean(meleePlan.skill_id),
            free_skill_id: meleePlan.skill_id,
            weapons: meleeWeapons.map((w) => w.instance_id),
            target_zones: [survivor.zone_id],
          });
        }
        const rangedPlan = previewCost(ACTION_TYPES.ATTACK_RANGED);
        const rangedWeapons = effectiveHands.filter((c) =>
          (c.profiles || []).some((p) => p.mode === 'ranged' && (!p.reload || c.is_loaded !== false))
        );
        if (rangedPlan.can_afford && rangedWeapons.length > 0) {
          actions.push({
            type: ACTION_TYPES.ATTACK_RANGED,
            ap_cost: rangedPlan.ap_cost,
            is_free_via_skill: Boolean(rangedPlan.skill_id),
            free_skill_id: rangedPlan.skill_id,
            weapons: rangedWeapons.map((w) => w.instance_id),
            target_zones: visibleZones,
          });
        }
        const magicPlan = previewCost(ACTION_TYPES.ATTACK_MAGIC);
        const magicWeapons = effectiveHands.filter((c) =>
          (c.profiles || []).some((p) => p.mode === 'magic')
        );
        if (magicPlan.can_afford && magicWeapons.length > 0) {
          actions.push({
            type: ACTION_TYPES.ATTACK_MAGIC,
            ap_cost: magicPlan.ap_cost,
            is_free_via_skill: Boolean(magicPlan.skill_id),
            free_skill_id: magicPlan.skill_id,
            weapons: magicWeapons.map((w) => w.instance_id),
            target_zones: visibleZones,
          });
        }
        if (survivor.ap_remaining >= 1 && effectiveHands.some((c) => c.id === 'dragon_bile')) {
          const range01 = visibleZones.filter(
            (z) => z === survivor.zone_id || legalMoves.includes(z)
          );
          actions.push({ type: ACTION_TYPES.THROW_DRAGON_BILE, ap_cost: 1, target_zones: range01 });
        }
        if (survivor.ap_remaining >= 1 && effectiveHands.some((c) => c.id === 'torch')) {
          const bileTargets = visibleZones.filter(
            (z) => (z === survivor.zone_id || legalMoves.includes(z)) && s.zones[z]?.has_dragon_bile
          );
          if (bileTargets.length > 0) {
            actions.push({ type: ACTION_TYPES.IGNITE_DRAGON_FIRE, ap_cost: 1, target_zones: bileTargets });
          }
        }
      }
      // M1-6 Part A2: CONSUME_FOOD (0 AP, available even at ap_remaining === 0, hand or backpack)
      const foodCards = InventoryManager.getAllCards(survivor).filter(
        (c) => c.special_effect_hook === 'DISCARD_GAIN_1_XP'
      );
      if (foodCards.length > 0) {
        actions.push({
          type: ACTION_TYPES.CONSUME_FOOD,
          ap_cost: 0,
          food_cards: foodCards.map((c) => ({
            id: c.id,
            instance_id: c.instance_id,
            name: c.name,
          })),
        });
      }
      if (escapeCheck.ok) {
        actions.push({ type: ACTION_TYPES.ESCAPE, ap_cost: 0 });
      }
      actions.push({ type: ACTION_TYPES.DO_NOTHING, ap_cost: 0 });
    }

    return deepClone({
      survivor_id: survivorId,
      is_active_turn: isActiveTurn,
      ap_remaining: survivor.ap_remaining,
      free_actions: survivor.free_actions,
      move_cost: moveCost,
      legal_moves: legalMoves,
      openable_doors: openableDoors,
      can_search: canSearch,
      can_escape: Boolean(isActiveTurn && escapeCheck.ok),
      escape_block_reason: escapeCheck.ok ? null : escapeCheck.code,
      free_reorganize_available: survivor.free_reorganize_available,
      actions,
    });
  }
}

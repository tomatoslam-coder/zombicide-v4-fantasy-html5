/**
 * StateMachine.js — Master State Loop, LIFO INT_STACK, PENDING_INPUT Guard,
 * CHECK_WIN_LOSS Global Arbiter, and F_STATE_99 Hard Stop.
 * Authoritative Source: SPEC_LOCK_V4_FANTASY.md & ZOMBICIDE_FANTASY_v3.1.md
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  ALL_PENDING_INPUT_TYPES,
  APP_STATES,
  BASE_AP_BY_DANGER,
  EVENTS,
  INTERRUPT_TYPES,
  PHASES,
  dangerLevelRank,
} from './Constants.js';
import { deepClone } from './GameState.js';
import { TopologyEngine } from './TopologyEngine.js';

const VALID_INTERRUPT_TYPES = new Set(Object.values(INTERRUPT_TYPES));
const VALID_PENDING_TYPES = new Set(ALL_PENDING_INPUT_TYPES);

export class StateMachine {
  #gameState;
  #bus;
  #skills;
  #questRules = null;

  constructor(gameState, eventBus, skillEngine = null) {
    this.#gameState = gameState;
    this.#bus = eventBus;
    this.#skills = skillEngine;
  }

  setQuestRulesEngine(questRules) {
    this.#questRules = questRules;
  }

  get #state() {
    return this.#gameState.raw;
  }

  assertNotGameOver(actionName = 'operation') {
    const s = this.#state;
    if (s.game_over.is_over || s.current_phase === PHASES.F_STATE_99_GAME_OVER) {
      throw new Error(
        `GAME_OVER_HARD_STOP: Cannot execute "${actionName}" after F_STATE_99_GAME_OVER (${s.game_over.result}: ${s.game_over.reason}).`
      );
    }
  }

  assertNoPendingInput(actionName = 'operation') {
    const s = this.#state;
    if (s.pending_input !== null) {
      throw new Error(
        `PENDING_INPUT_BLOCKING: Cannot execute "${actionName}" while PENDING_INPUT (${s.pending_input.type}) is unresolved.`
      );
    }
  }

  transitionPhase(nextPhase, meta = {}) {
    const s = this.#state;
    const previousPhase = s.current_phase;
    s.current_phase = nextPhase;
    this.#bus.emit(EVENTS.PHASE_CHANGED, {
      from: previousPhase,
      to: nextPhase,
      round_number: s.round_number,
      ...meta,
    });
  }

  /**
   * F_STATE_01_ROUND_START -> F_STATE_02_PLAYERS_PHASE
   * Guard: start_equip_allocated MUST be true before entering F_STATE_01.
   */
  enterRoundStart() {
    this.assertNotGameOver('enterRoundStart');
    this.assertNoPendingInput('enterRoundStart');
    const s = this.#state;

    if (!s.start_equip_allocated) {
      throw new Error(
        'START_EQUIP_NOT_ALLOCATED: Guard blocked entry into F_STATE_01_ROUND_START while start_equip_allocated === false.'
      );
    }

    this.transitionPhase(PHASES.F_STATE_01_ROUND_START);
    s.round_number += 1;
    this.#gameState.recomputeTeamDangerLevel();

    for (const survivor of Object.values(s.survivors)) {
      if (!survivor.is_in_play) continue;
      survivor.has_activated_this_turn = false;
      survivor.base_ap = BASE_AP_BY_DANGER[survivor.danger_level] ?? 3;
      survivor.ap_remaining = survivor.base_ap;
      survivor.searched_this_turn = false;
      survivor.has_searched_this_turn = false;
      survivor.free_reorganize_available = false;
      survivor.destiny_used_this_turn = false;
      survivor.killed_zombie_this_round = false;
      survivor.enchantment_used_this_turn = [];
    }

    this.#bus.emit(EVENTS.PHASE_ROUND_STARTED, {
      round_number: s.round_number,
      team_max_danger_level: s.team_max_danger_level,
      in_play_survivor_ids: Object.values(s.survivors)
        .filter((sv) => sv.is_in_play)
        .map((sv) => sv.id),
    });

    this.transitionPhase(PHASES.F_STATE_02_PLAYERS_PHASE);
    this.checkPlayersPhaseFailSafe();
  }

  /**
   * F_STATE_02 fail-safe: if 0 unactivated in-play survivors remain, auto-advance to F_STATE_03A.
   */
  checkPlayersPhaseFailSafe() {
    const s = this.#state;
    if (s.current_phase !== PHASES.F_STATE_02_PLAYERS_PHASE) return false;
    const remaining = Object.values(s.survivors).filter(
      (sv) => sv.is_in_play && !sv.has_activated_this_turn
    );
    if (remaining.length === 0) {
      this.transitionPhase(PHASES.F_STATE_03A_ZOMBIE_ACT_1, { reason: 'ZERO_UNACTIVATED_FAILSAFE' });
      return true;
    }
    return false;
  }

  /**
   * F_STATE_02 -> ACT_LOOP: Activate any unactivated in-play survivor in free order (F-ADJ-01).
   */
  activateSurvivor(survivorId) {
    this.assertNotGameOver('activateSurvivor');
    this.assertNoPendingInput('activateSurvivor');
    const s = this.#state;

    if (s.current_phase !== PHASES.F_STATE_02_PLAYERS_PHASE) {
      throw new Error(
        `INVALID_PHASE: activateSurvivor requires F_STATE_02_PLAYERS_PHASE, current is ${s.current_phase}.`
      );
    }

    const survivor = s.survivors[survivorId];
    if (!survivor) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" is not in this quest.`);
    }
    if (!survivor.is_alive) {
      throw new Error(`SURVIVOR_DEAD: Cannot activate eliminated survivor "${survivorId}".`);
    }
    if (!survivor.is_in_play || survivor.has_escaped) {
      throw new Error(`SURVIVOR_NOT_IN_PLAY: Cannot activate escaped survivor "${survivorId}".`);
    }
    if (survivor.has_activated_this_turn) {
      throw new Error(`SURVIVOR_ALREADY_ACTIVATED: Survivor "${survivorId}" already activated this round.`);
    }

    survivor.combat_or_noise_this_turn = false;
    survivor.once_per_turn_used = [];
    survivor.activation_seq += 1;

    if (this.#skills) {
      this.#skills.resetTurnSkillStates(survivor);
    }

    // PATCH-F06B: Loud override clears at the start of the owner's next activation
    if (s.loud_owner_survivor_id === survivorId) {
      s.loud_zone_id = null;
      s.loud_owner_survivor_id = null;
    }

    s.active_survivor_id = survivorId;
    this.transitionPhase(PHASES.ACT_LOOP, { survivor_id: survivorId });

    this.#bus.emit(EVENTS.SURVIVOR_ACTIVATED, {
      survivor_id: survivorId,
      round_number: s.round_number,
      ap_remaining: survivor.ap_remaining,
      zone_id: survivor.zone_id,
    });
  }

  /**
   * ACT_LOOP -> SURVIVOR_ACT_END -> CHECK_WIN_LOSS (one-shot win_loss_checked_for) -> F_STATE_02 or F_STATE_03A.
   */
  endSurvivorActivation() {
    this.assertNotGameOver('endSurvivorActivation');
    this.assertNoPendingInput('endSurvivorActivation');
    const s = this.#state;

    if (s.current_phase !== PHASES.ACT_LOOP || !s.active_survivor_id) {
      throw new Error(`INVALID_PHASE: endSurvivorActivation requires active survivor in ACT_LOOP.`);
    }

    const survivor = s.survivors[s.active_survivor_id];
    const survivorId = survivor.id;

    // If finishing a Zombie Link interrupt activation, restore the saved context (e.g. 03C or original survivor)
    if (s.zombie_link_saved_context && s.zombie_link_saved_context.linked_survivor_id === survivorId) {
      return this.exitZombieLinkActivation();
    }

    survivor.has_activated_this_turn = true;

    // PATCH-F06B: Rotten activates at end of turn if no combat/noise occurred
    if (
      survivor.is_in_play &&
      survivor.unlocked_skills.includes('rotten') &&
      !survivor.combat_or_noise_this_turn
    ) {
      survivor.rotten_active = true;
      this.#skills?.emitTriggered(survivorId, 'rotten', 'TURN_END_STEALTH', { rotten_active: true });
    }

    s.active_survivor_id = null;
    this.transitionPhase(PHASES.SURVIVOR_ACT_END, { survivor_id: survivorId });

    this.#bus.emit(EVENTS.SURVIVOR_ACTIVATION_ENDED, {
      survivor_id: survivorId,
      round_number: s.round_number,
      rotten_active: survivor.rotten_active,
    });

    // One-shot win_loss_checked_for guard (v3.1)
    const checkKey = `${survivorId}:${s.round_number}:${survivor.activation_seq}`;
    if (s.win_loss_checked_for !== checkKey) {
      s.win_loss_checked_for = checkKey;
      const outcome = this.checkWinLoss({ source: PHASES.SURVIVOR_ACT_END, token: checkKey });
      if (outcome.is_over) return outcome;
    }

    const unactivated = Object.values(s.survivors).filter(
      (sv) => sv.is_in_play && !sv.has_activated_this_turn
    );
    if (unactivated.length > 0) {
      this.transitionPhase(PHASES.F_STATE_02_PLAYERS_PHASE);
    } else {
      this.transitionPhase(PHASES.F_STATE_03A_ZOMBIE_ACT_1);
    }
    return { is_over: false };
  }

  /**
   * M1-2-13 & M1-5B #58: Zombie link independent context guard (F-ADJ-16 / v3.1).
   * Saves the original active survivor's (or 03C Spawn's) context without marking them completed,
   * and grants the linked survivor an interrupt ACT_LOOP turn.
   */
  enterZombieLinkActivation(linkedSurvivorId) {
    this.assertNotGameOver('enterZombieLinkActivation');
    this.assertNoPendingInput('enterZombieLinkActivation');
    const s = this.#state;

    if (s.zombie_link_saved_context !== null) {
      throw new Error('ZOMBIE_LINK_ALREADY_ACTIVE: Nested Zombie link context is already saved.');
    }

    const linked = s.survivors[linkedSurvivorId];
    if (!linked || !linked.is_alive || !linked.is_in_play) {
      throw new Error(`INVALID_ZOMBIE_LINK_SURVIVOR: "${linkedSurvivorId}" is not alive and in play.`);
    }

    const origId = s.active_survivor_id;
    const origSurvivor = origId ? s.survivors[origId] : null;

    s.zombie_link_saved_context = {
      return_phase: s.current_phase,
      active_survivor_id: origId,
      orig_ap_remaining: origSurvivor ? origSurvivor.ap_remaining : null,
      orig_free_actions: origSurvivor ? deepClone(origSurvivor.free_actions) : null,
      orig_has_activated: origSurvivor ? origSurvivor.has_activated_this_turn : null,
      linked_survivor_id: linkedSurvivorId,
      linked_prev_ap: linked.ap_remaining,
      linked_prev_free_actions: deepClone(linked.free_actions),
      linked_prev_skill_usage: deepClone(linked.skill_usage_this_turn || {}),
      linked_prev_has_activated: linked.has_activated_this_turn,
    };

    if (this.#skills) {
      this.#skills.resetTurnSkillStates(linked);
    } else {
      linked.ap_remaining = linked.base_ap;
    }
    s.active_survivor_id = linkedSurvivorId;
    this.transitionPhase(PHASES.ACT_LOOP, { zombie_link: true, survivor_id: linkedSurvivorId });

    this.#bus.emit(EVENTS.SURVIVOR_ACTIVATED, {
      survivor_id: linkedSurvivorId,
      round_number: s.round_number,
      ap_remaining: linked.ap_remaining,
      zone_id: linked.zone_id,
      zombie_link: true,
    });

    return deepClone(s.zombie_link_saved_context);
  }

  /**
   * M1-2-13 & M1-5B #58: Restore original context after Zombie link interrupt turn ends.
   * Crucially does NOT mark the original survivor as has_activated_this_turn = true.
   */
  exitZombieLinkActivation() {
    this.assertNotGameOver('exitZombieLinkActivation');
    this.assertNoPendingInput('exitZombieLinkActivation');
    const s = this.#state;

    const ctx = s.zombie_link_saved_context;
    if (!ctx) {
      throw new Error('NO_ZOMBIE_LINK_CONTEXT: No saved Zombie link context to restore.');
    }

    const linked = s.survivors[ctx.linked_survivor_id];
    if (linked) {
      linked.ap_remaining = ctx.linked_prev_ap;
      if (ctx.linked_prev_free_actions) {
        linked.free_actions = deepClone(ctx.linked_prev_free_actions);
      }
      if (ctx.linked_prev_skill_usage) {
        linked.skill_usage_this_turn = deepClone(ctx.linked_prev_skill_usage);
      }
      linked.has_activated_this_turn = ctx.linked_prev_has_activated;
    }

    if (ctx.active_survivor_id && s.survivors[ctx.active_survivor_id]) {
      const orig = s.survivors[ctx.active_survivor_id];
      orig.ap_remaining = ctx.orig_ap_remaining;
      if (ctx.orig_free_actions) {
        orig.free_actions = deepClone(ctx.orig_free_actions);
      }
      orig.has_activated_this_turn = ctx.orig_has_activated;
    }

    s.active_survivor_id = ctx.active_survivor_id;
    s.zombie_link_saved_context = null;
    this.transitionPhase(ctx.return_phase, { restored_from_zombie_link: true });

    return {
      restored_phase: ctx.return_phase,
      restored_active_survivor_id: s.active_survivor_id,
    };
  }

  /**
   * Explicitly transition F_STATE_02 -> F_STATE_03A once 0 unactivated in-play survivors remain.
   */
  endPlayersPhase() {
    this.assertNotGameOver('endPlayersPhase');
    this.assertNoPendingInput('endPlayersPhase');
    const s = this.#state;

    if (s.current_phase !== PHASES.F_STATE_02_PLAYERS_PHASE) {
      throw new Error(`INVALID_PHASE: endPlayersPhase requires F_STATE_02_PLAYERS_PHASE, current is ${s.current_phase}.`);
    }

    const unactivated = Object.values(s.survivors).filter(
      (sv) => sv.is_in_play && !sv.has_activated_this_turn
    );
    if (unactivated.length > 0) {
      throw new Error(
        `UNACTIVATED_SURVIVORS_REMAIN: ${unactivated.length} in-play survivor(s) have not activated yet.`
      );
    }

    this.transitionPhase(PHASES.F_STATE_03A_ZOMBIE_ACT_1);
  }

  /**
   * Advance through F_STATE_03A -> F_STATE_03B -> F_STATE_03C -> F_STATE_04_END_PHASE.
   */
  advanceZombiesPhase() {
    this.assertNotGameOver('advanceZombiesPhase');
    this.assertNoPendingInput('advanceZombiesPhase');
    const s = this.#state;

    if (s.current_phase === PHASES.F_STATE_03A_ZOMBIE_ACT_1) {
      for (const sv of Object.values(s.survivors)) {
        if (sv.is_alive) sv.tough_used_this_phase = false;
      }
      const outcome = this.checkWinLoss({ source: PHASES.F_STATE_03A_ZOMBIE_ACT_1 });
      if (outcome.is_over) return outcome;
      this.transitionPhase(PHASES.F_STATE_03B_RUNNER_ACT_2);
      return outcome;
    }

    if (s.current_phase === PHASES.F_STATE_03B_RUNNER_ACT_2) {
      const outcome = this.checkWinLoss({ source: PHASES.F_STATE_03B_RUNNER_ACT_2 });
      if (outcome.is_over) return outcome;
      // Lock spawn_queue_snapshot before entering F_STATE_03C (PATCH-F05)
      s.spawn_queue_snapshot = s.active_spawn_tokens
        .filter((t) => t.is_active)
        .map((t) => t.token_id);
      this.transitionPhase(PHASES.F_STATE_03C_ZOMBIE_SPAWN);
      return outcome;
    }

    if (s.current_phase === PHASES.F_STATE_03C_ZOMBIE_SPAWN) {
      const outcome = this.checkWinLoss({ source: PHASES.F_STATE_03C_ZOMBIE_SPAWN });
      if (outcome.is_over) return outcome;
      this.transitionPhase(PHASES.F_STATE_04_END_PHASE);
      return outcome;
    }

    throw new Error(
      `INVALID_PHASE: advanceZombiesPhase requires F_STATE_03A/03B/03C, current is ${s.current_phase}.`
    );
  }

  /**
   * F_STATE_04_END_PHASE:
   * - Clear all normal noise tokens back to 18-token pool (preserving loud_zone_id)
   * - Free reload all reload weapons (is_loaded = true)
   * - Resolve Regeneration (alive survivors clear wounds to 0)
   * - Run CHECK_WIN_LOSS (with isEndPhase=true), then return to F_STATE_01_ROUND_START.
   */
  advanceEndPhase() {
    this.assertNotGameOver('advanceEndPhase');
    this.assertNoPendingInput('advanceEndPhase');
    const s = this.#state;

    if (s.current_phase !== PHASES.F_STATE_04_END_PHASE) {
      throw new Error(
        `INVALID_PHASE: advanceEndPhase requires F_STATE_04_END_PHASE, current is ${s.current_phase}.`
      );
    }

    // 1. Clear normal noise tokens (preserve loud_zone_id)
    const noiseResult = TopologyEngine.clearNormalNoiseTokens(s);
    this.#bus.emit(EVENTS.NOISE_CLEARED, noiseResult);

    // 2. Auto free-reload all reload weapons on alive survivors
    let reloadedCount = 0;
    const reloadCard = (card) => {
      if (card && card.reload && card.is_loaded === false) {
        card.is_loaded = true;
        reloadedCount += 1;
      }
    };

    // 3. Resolve Regeneration on alive survivors
    const regeneratedIds = [];
    for (const sv of Object.values(s.survivors)) {
      if (!sv.is_alive) continue;
      for (const c of sv.hand_slots) reloadCard(c);
      reloadCard(sv.body_slot);
      for (const c of sv.backpack_slots) reloadCard(c);

      if (sv.unlocked_skills.includes('regeneration') && sv.wounds > 0) {
        const healed = sv.wounds;
        sv.wounds = 0;
        regeneratedIds.push(sv.id);
        this.#skills?.emitTriggered(sv.id, 'regeneration', 'END_PHASE_HEAL', { wounds_healed: healed });
      }
      if (!sv.unlocked_skills.includes('rotten') && sv.rotten_active) {
        sv.rotten_active = false;
      }
    }
    s.active_enchantments = [];

    this.#bus.emit(EVENTS.PHASE_END_RESOLVED, {
      round_number: s.round_number,
      cleared_noise_tokens: noiseResult.cleared_tokens,
      preserved_loud_zone_id: noiseResult.preserved_loud_zone_id,
      reloaded_weapons_count: reloadedCount,
      regenerated_survivor_ids: regeneratedIds,
    });

    const outcome = this.checkWinLoss({ source: PHASES.F_STATE_04_END_PHASE, isEndPhase: true });
    if (outcome.is_over) return outcome;

    this.enterRoundStart();
    return outcome;
  }

  /**
   * INT_STACK: Push an InterruptFrame (LIFO).
   */
  pushInterrupt(type, payload = {}, callerState = null) {
    this.assertNotGameOver('pushInterrupt');
    if (!VALID_INTERRUPT_TYPES.has(type)) {
      throw new Error(`INVALID_INTERRUPT_TYPE: "${type}" is not a valid Black Plague interrupt type.`);
    }
    const s = this.#state;
    s.interrupt_seq += 1;
    const frame = {
      frame_id: `int_${s.interrupt_seq}`,
      seq: s.interrupt_seq,
      type,
      caller_state: callerState || s.current_phase,
      payload: deepClone(payload),
    };
    s.interrupt_stack.push(frame);
    s.interrupt_check_token = `${frame.frame_id}:${frame.seq}`;

    this.#bus.emit(EVENTS.INTERRUPT_PUSHED, {
      frame: deepClone(frame),
      depth: s.interrupt_stack.length,
    });

    return deepClone(frame);
  }

  /**
   * INT_STACK: Run one-shot CHECK_WIN_LOSS for top frame token, then pop LIFO back to caller_state.
   */
  popInterrupt() {
    this.assertNotGameOver('popInterrupt');
    this.assertNoPendingInput('popInterrupt');
    const s = this.#state;

    if (s.interrupt_stack.length === 0) {
      throw new Error('INT_STACK_EMPTY: Cannot pop from an empty interrupt_stack.');
    }

    const topFrame = s.interrupt_stack[s.interrupt_stack.length - 1];
    const token = `${topFrame.frame_id}:${topFrame.seq}`;
    s.interrupt_check_token = token;

    // One-shot guard: check win/loss at most once per interrupt_check_token
    if (s.checked_interrupt_token !== token) {
      s.checked_interrupt_token = token;
      const outcome = this.checkWinLoss({ source: 'INT_STACK', token });
      if (outcome.is_over) {
        return { popped: null, game_over: outcome };
      }
    }

    const popped = s.interrupt_stack.pop();
    const nextTop = s.interrupt_stack[s.interrupt_stack.length - 1] || null;
    s.interrupt_check_token = nextTop ? `${nextTop.frame_id}:${nextTop.seq}` : null;

    if (s.current_phase !== popped.caller_state) {
      this.transitionPhase(popped.caller_state, { restored_from_interrupt: popped.frame_id });
    }

    this.#bus.emit(EVENTS.INTERRUPT_POPPED, {
      frame: deepClone(popped),
      restored_phase: popped.caller_state,
      depth: s.interrupt_stack.length,
    });

    return { popped: deepClone(popped), restored_phase: popped.caller_state, depth: s.interrupt_stack.length };
  }

  /**
   * PENDING_INPUT: Open a blocking player decision modal (supports all 11 types).
   */
  openPendingInput(type, payload = {}, callerState = null) {
    this.assertNotGameOver('openPendingInput');
    if (!VALID_PENDING_TYPES.has(type)) {
      throw new Error(`INVALID_PENDING_INPUT_TYPE: "${type}" is not one of the 11 registered types.`);
    }
    const s = this.#state;
    if (s.pending_input !== null) {
      throw new Error(
        `PENDING_INPUT_ALREADY_OPEN: Cannot open "${type}" while "${s.pending_input.type}" is still open.`
      );
    }

    s.pending_input_seq += 1;
    const pending = {
      seq: s.pending_input_seq,
      type,
      caller_state: callerState || s.current_phase,
      payload: deepClone(payload),
    };
    s.pending_input = pending;

    this.#bus.emit(EVENTS.PENDING_INPUT_OPENED, deepClone(pending));
    return deepClone(pending);
  }

  /**
   * PENDING_INPUT: Resolve the currently open decision and increment token.
   */
  resolvePendingInput(response, validatorFn = null) {
    this.assertNotGameOver('resolvePendingInput');
    const s = this.#state;

    if (s.pending_input === null) {
      throw new Error('NO_PENDING_INPUT: No PENDING_INPUT is currently open.');
    }
    if (!response || response.type !== s.pending_input.type) {
      throw new Error(
        `PENDING_INPUT_TYPE_MISMATCH: Expected "${s.pending_input.type}", received "${response?.type}".`
      );
    }

    const current = s.pending_input;
    if (typeof validatorFn === 'function') {
      validatorFn(current, response);
    }

    s.pending_input = null;
    s.pending_input_seq += 1;

    const resolvedEvent = {
      seq: current.seq,
      next_seq: s.pending_input_seq,
      type: current.type,
      caller_state: current.caller_state,
      response: deepClone(response),
    };
    this.#bus.emit(EVENTS.PENDING_INPUT_RESOLVED, resolvedEvent);
    return resolvedEvent;
  }

  /**
   * CHECK_WIN_LOSS: Global Win/Loss Arbiter (PATCH-F01, F-ADJ-01, F-ADJ-26).
   */
  checkWinLoss({ source = 'MANUAL', token = null, isEndPhase = false } = {}) {
    const s = this.#state;
    if (s.game_over.is_over) {
      return deepClone(s.game_over);
    }

    this.#gameState.recomputeTeamDangerLevel();
    const survivors = Object.values(s.survivors);
    const aliveSurvivors = survivors.filter((sv) => sv.is_alive === true);

    let result = null;
    let reason = null;

    // 1. LOSS CHECKS
    // PATCH-F01: MUST check is_alive === true (NEVER is_in_play === true, so escaped survivors are NOT dead!)
    if (survivors.length > 0 && aliveSurvivors.length === 0) {
      result = 'LOSS';
      reason = 'ALL_SURVIVORS_ELIMINATED';
    } else if (
      s.quest_flags.fail_on_any_survivor_death &&
      survivors.some((sv) => sv.is_alive === false)
    ) {
      // F-ADJ-26: Quest 4 fail_on_any_survivor_death
      result = 'LOSS';
      reason = 'QUEST_SURVIVOR_DEATH_FAIL';
    } else if (
      s.necromancer_escaped &&
      s.active_spawn_tokens.filter((t) => t.is_active === true).length >= s.necromancer_spawn_loss_limit
    ) {
      // F-ADJ-01 / M1-4-01: 6 active spawn tokens (is_active === true) + Necromancer escape -> LOSS
      result = 'LOSS';
      reason = 'NECROMANCER_SPAWN_LIMIT_REACHED';
    }

    // 2. WIN CHECKS (only if not already lost)
    if (!result && s.quest_flags.win_conditions) {
      const won = this.#evaluateWinConditions(s.quest_flags.win_conditions, aliveSurvivors, isEndPhase);
      if (won) {
        result = 'WIN';
        reason = 'QUEST_OBJECTIVES_COMPLETED';
      }
    }

    this.#bus.emit(EVENTS.GAME_WIN_LOSS_CHECKED, {
      source,
      token,
      is_over: Boolean(result),
      result,
      reason,
      alive_count: aliveSurvivors.length,
    });

    if (result) {
      this.#enterGameOver(result, reason);
    }

    return deepClone(s.game_over);
  }

  #evaluateWinConditions(winConfig, aliveSurvivors, isEndPhase) {
    if (this.#questRules) {
      return this.#questRules.evaluateWinConditions(winConfig, aliveSurvivors, isEndPhase, {
        updateRuntime: true,
      }).won;
    }

    const conditions = winConfig?.conditions || [];
    if (conditions.length === 0 || aliveSurvivors.length === 0) return false;

    const s = this.#state;
    const allObjectivesTaken = () => {
      const objs = Object.values(s.objectives);
      return objs.length > 0 && objs.every((o) => o.is_taken === true);
    };
    const remainingVaultArtifacts = () => {
      let rem = 0;
      for (const z of Object.values(s.zones)) {
        if (z.zone_type === 'VAULT') {
          rem += (z.vault_artifacts || []).length;
        }
      }
      return rem;
    };

    const checkSingle = (cond) => {
      switch (cond.type) {
        case 'all_survivors_reach_exit': {
          const exitId = cond.zone?.global_zone_id || s.exit_zone_id;
          if (cond.require_no_zombies_in_exit) {
            const hasZombie = Object.values(s.zombies).some(
              (z) => z.is_alive && z.zone_id === exitId
            );
            if (hasZombie) return false;
          }
          return aliveSurvivors.every((sv) => sv.has_escaped === true || sv.zone_id === exitId);
        }
        case 'take_all_objectives':
          return allObjectivesTaken();
        case 'take_specific_objective':
          return Boolean(s.objectives[cond.objective_id]?.is_taken);
        case 'take_all_vault_artifacts':
          return remainingVaultArtifacts() === 0;
        case 'take_all_objectives_and_vault_artifacts':
          return allObjectivesTaken() && remainingVaultArtifacts() === 0;
        case 'kill_zombie_type':
          return (s.kill_counts[cond.zombie_type] || 0) >= (cond.min_count || 1);
        case 'kill_tagged_zombie':
          return s.killed_tags.includes(cond.tag);
        case 'any_survivor_reach_danger_level': {
          const reqRank = dangerLevelRank(cond.danger_level);
          return aliveSurvivors.some((sv) => dangerLevelRank(sv.danger_level) >= reqRank);
        }
        case 'collect_equipment_counts': {
          const counts = {};
          for (const sv of aliveSurvivors) {
            const cards = [...sv.hand_slots, sv.body_slot, ...sv.backpack_slots].filter(Boolean);
            for (const c of cards) {
              counts[c.id] = (counts[c.id] || 0) + 1;
            }
          }
          for (const [eqId, reqCount] of Object.entries(cond.items || {})) {
            if ((counts[eqId] || 0) < reqCount) return false;
          }
          return true;
        }
        case 'all_starting_survivors_in_vault_end_phase': {
          if (!isEndPhase) return false;
          const vaultZoneId = `vault:${cond.vault_color}`;
          if (aliveSurvivors.length < (cond.required_survivor_count || 6)) return false;
          if (cond.require_no_zombies_in_vault) {
            const hasZombie = Object.values(s.zombies).some(
              (z) => z.is_alive && z.zone_id === vaultZoneId
            );
            if (hasZombie) return false;
          }
          return aliveSurvivors.every((sv) => sv.zone_id === vaultZoneId);
        }
        case 'all_spawn_zones_in_zone': {
          const targetZoneId = cond.zone?.global_zone_id;
          return (
            s.active_spawn_tokens.length > 0 &&
            s.active_spawn_tokens.every((t) => t.zone_id === targetZoneId)
          );
        }
        case 'create_dragon_fire_in_zone':
          return s.dragon_fire_zones_triggered.includes(cond.zone?.global_zone_id);
        default:
          return false;
      }
    };

    return conditions.every(checkSingle);
  }

  /**
   * F_STATE_99_GAME_OVER: Lock terminal state and hard-stop the engine.
   */
  #enterGameOver(result, reason) {
    const s = this.#state;
    s.game_over = {
      is_over: true,
      result,
      reason,
    };
    s.pending_input = null;
    s.active_survivor_id = null;
    s.app_state = APP_STATES.APP_RESULT;
    this.transitionPhase(PHASES.F_STATE_99_GAME_OVER, { result, reason });

    const payload = {
      quest_id: s.quest_id,
      result,
      reason,
      round_number: s.round_number,
    };
    this.#bus.emit(EVENTS.GAME_OVER, payload);
    if (result === 'WIN') {
      this.#bus.emit(EVENTS.GAME_VICTORY, payload);
    } else if (result === 'LOSS') {
      this.#bus.emit(EVENTS.GAME_DEFEAT, payload);
    }
  }
}

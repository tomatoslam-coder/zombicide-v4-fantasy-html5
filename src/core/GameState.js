/**
 * GameState.js — Single Source of Truth (SSOT) State Container
 * Contains every state field & one-shot guard flag from SPEC_LOCK_V4_FANTASY.md Chapter 3
 * and ZOMBICIDE_FANTASY_v3.1.md.
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  APP_STATES,
  BASE_AP_BY_DANGER,
  DANGER_LEVELS,
  DRAGON_BILE_TOKEN_POOL_MAX,
  FIRST_PLAYER_INDEX,
  MINIATURE_POOL_LIMITS,
  NECROMANCER_SPAWN_LOSS_LIMIT,
  NOISE_TOKEN_POOL_MAX,
  PHASES,
  dangerLevelRank,
  xpToDangerLevel,
} from './Constants.js';

export function deepClone(value) {
  return structuredClone(value);
}

export function createInitialGameState() {
  return {
    app_state: APP_STATES.APP_BOOT,
    boot_errors: [],
    quest_id: null,
    quest_title: null,

    round_number: 0,
    current_phase: PHASES.F_STATE_00_SETUP,
    first_player_index: FIRST_PLAYER_INDEX,
    survivor_count: 0,
    necromancer_spawn_loss_limit: NECROMANCER_SPAWN_LOSS_LIMIT,
    active_survivor_id: null,
    team_max_danger_level: DANGER_LEVELS.BLUE,

    // One-shot guard flags & interruption/input context (v3.1)
    start_equip_allocated: false,
    win_loss_checked_for: null,
    interrupt_check_token: null,
    checked_interrupt_token: null,
    menu_return_to: null,
    zombie_link_saved_context: null,
    pending_overflow_card: null,
    pending_search_context: null,
    pending_trade_context: null,
    pending_building_spawn: null,
    pending_combat_context: null,
    pending_wound_alloc: null,
    pending_armor_queue: [],
    pending_level_up_queue: [],
    pending_necro_remove_count: 0,
    active_enchantments: [],

    interrupt_stack: [],
    interrupt_seq: 0,
    pending_input: null,
    pending_input_seq: 0,

    // Physical Core Box Limits (F-ADJ-04)
    miniature_pool: { ...MINIATURE_POOL_LIMITS },
    noise_token_pool_max: NOISE_TOKEN_POOL_MAX,
    dragon_bile_token_pool_max: DRAGON_BILE_TOKEN_POOL_MAX,
    dragon_bile_zones: [],

    // Loud skill cross-round override (PATCH-F06B)
    loud_zone_id: null,
    loud_owner_survivor_id: null,

    // Decks
    decks: {
      zombie_deck: [],
      zombie_discard: [],
      equipment_deck: [],
      equipment_discard: [],
      starting_grey_pool: [],
      vault_blue_pool: [],
    },

    // Spawn & Necromancer state
    pending_next_zone_draws: 0,
    double_spawn_queue: [],
    spawn_queue_snapshot: [],
    active_spawn_tokens: [],
    necromancer_escaped: false,
    necro_escaped_count: 0,
    zombie_phase_cursor: null,
    pending_split_choice: null,

    // Board Topology
    grid_size: { cols: 0, rows: 0 },
    placed_tiles: [],
    zones: {},
    edges: [],
    doors: {},
    vaults: {},
    buildings: {},
    objectives: {},
    objective_color_pool: [],
    xp_per_objective: 5,
    player_start_zone_id: null,
    exit_zone_id: null,

    // Actors
    survivor_order: [],
    survivors: {},
    zombies: {},
    zombie_seq: 0,
    kill_counts: {
      walker: 0,
      fatty: 0,
      runner: 0,
      abomination: 0,
      necromancer: 0,
    },
    killed_tags: [],
    dragon_fire_zones_triggered: [],

    // Quest Overrides & Rules (F-ADJ-26)
    quest_flags: {
      ultrared_enabled: false,
      cabals_enabled: false,
      required_survivor_count: null,
      fail_on_any_survivor_death: false,
      treat_abomination_as_fatty: false,
      special_rules: [],
      win_conditions: null,
      lose_conditions: [],
    },
    quest_runtime: {
      unlocked_doors: [],
      unlocked_vaults: [],
      ordered_steps_completed: [],
      triggered_special_rules: [],
      dragon_fire_after_step1_zones: [],
    },

    // Terminal state (F_STATE_99)
    game_over: {
      is_over: false,
      result: null,
      reason: null,
    },
  };
}

export function createSurvivorState(def, startZoneId) {
  const blueSkills = Array.isArray(def.skills?.blue) ? [...def.skills.blue] : [];
  return {
    id: def.id,
    name: def.name || def.id,
    is_custom: Boolean(def.is_custom),
    custom_slot_id: def.custom_slot_id || null,
    body_special_equipment: def.body_special_equipment || null,
    starting_equipment_override: Array.isArray(def.starting_equipment_override)
      ? [...def.starting_equipment_override]
      : [],
    starts_with_equipment_id: def.starts_with_equipment_id || null,
    skills_tree: deepClone(def.skills || { blue: [], yellow: [], orange: [], red: [] }),
    unlocked_skills: [...blueSkills],

    zone_id: startZoneId,
    xp: 0,
    danger_level: DANGER_LEVELS.BLUE,
    wounds: 0,
    is_alive: true,
    has_escaped: false,
    is_in_play: true,

    base_ap: BASE_AP_BY_DANGER.BLUE,
    ap_remaining: BASE_AP_BY_DANGER.BLUE,
    bonus_ap_next_activation: 0,
    free_actions: {
      combat: 0,
      melee: 0,
      ranged: 0,
      magic: 0,
      move: 0,
      search: 0,
      enchantment: 0,
      spellcaster: 0,
      hit_and_run_move: 0,
    },
    skill_usage_this_turn: {},
    has_activated_this_turn: false,
    activation_seq: 0,
    searched_this_turn: false,
    has_searched_this_turn: false,
    free_reorganize_available: false,
    destiny_used_this_turn: false,
    killed_zombie_this_round: false,
    combat_or_noise_this_turn: false,
    rotten_active: false,
    tough_used_this_phase: false,
    once_per_turn_used: [],
    enchantment_used_this_turn: [],

    // 8-slot Black Plague Dashboard (2 Hands + 1 Body + 5 Backpack)
    hand_slots: [],
    body_slot: null,
    backpack_slots: [],
  };
}

export class GameState {
  #state;

  constructor(initialState = null) {
    this.#state = initialState ? deepClone(initialState) : createInitialGameState();
  }

  /**
   * Internal engine-only mutable reference (never exposed by GameEngine).
   */
  get raw() {
    return this.#state;
  }

  /**
   * Replace entire SSOT state (used by reset or loadFromSavePayload).
   * @param {object} nextState
   */
  replace(nextState) {
    this.#state = deepClone(nextState);
  }

  /**
   * Reset to clean initial state while preserving app_state if desired.
   * @param {string} [appState]
   */
  resetForNewQuest(appState = APP_STATES.IN_GAME) {
    const next = createInitialGameState();
    next.app_state = appState;
    this.#state = next;
  }

  /**
   * Public read-only deep copy snapshot for UI and external callers.
   * Mutating the returned object cannot pollute internal state.
   */
  getSnapshot() {
    return deepClone(this.#state);
  }

  /**
   * Recompute survivor.is_in_play and team_max_danger_level (PATCH-F01).
   * Only survivors with is_in_play === true (is_alive && !has_escaped) contribute.
   */
  recomputeTeamDangerLevel() {
    let bestLevel = DANGER_LEVELS.BLUE;
    let bestRank = 0;

    for (const survivor of Object.values(this.#state.survivors)) {
      survivor.is_in_play = Boolean(survivor.is_alive && !survivor.has_escaped);
      survivor.danger_level = xpToDangerLevel(survivor.xp);
      if (survivor.is_in_play) {
        const rank = dangerLevelRank(survivor.danger_level);
        if (rank > bestRank) {
          bestRank = rank;
          bestLevel = survivor.danger_level;
        }
      }
    }

    this.#state.team_max_danger_level = bestLevel;
    return bestLevel;
  }
}

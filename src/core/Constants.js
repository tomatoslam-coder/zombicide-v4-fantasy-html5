/**
 * Constants.js — Zombicide V4: Fantasy (Black Plague) Core Constants & Rule Priority
 * Authoritative Source: SPEC_LOCK_V4_FANTASY.md & ZOMBICIDE_FANTASY_v3.1.md
 */

export const APP_STATES = Object.freeze({
  APP_BOOT: 'APP_BOOT',
  APP_ERROR: 'APP_ERROR',
  APP_TITLE: 'APP_TITLE',
  APP_MENU: 'APP_MENU',
  APP_QUEST: 'APP_QUEST',
  APP_SURVIVORS: 'APP_SURVIVORS',
  APP_LOAD: 'APP_LOAD',
  IN_GAME: 'IN_GAME',
  IN_GAME_MENU: 'IN_GAME_MENU',
  APP_RESULT: 'APP_RESULT',
});

export const PHASES = Object.freeze({
  F_STATE_00_SETUP: 'F_STATE_00_SETUP',
  F_STATE_01_ROUND_START: 'F_STATE_01_ROUND_START',
  F_STATE_02_PLAYERS_PHASE: 'F_STATE_02_PLAYERS_PHASE',
  ACT_LOOP: 'ACT_LOOP',
  ESCAPE: 'ESCAPE',
  SURVIVOR_ACT_END: 'SURVIVOR_ACT_END',
  F_STATE_03A_ZOMBIE_ACT_1: 'F_STATE_03A_ZOMBIE_ACT_1',
  F_STATE_03B_RUNNER_ACT_2: 'F_STATE_03B_RUNNER_ACT_2',
  F_STATE_03C_ZOMBIE_SPAWN: 'F_STATE_03C_ZOMBIE_SPAWN',
  F_STATE_04_END_PHASE: 'F_STATE_04_END_PHASE',
  CHECK_WIN_LOSS: 'CHECK_WIN_LOSS',
  F_STATE_99_GAME_OVER: 'F_STATE_99_GAME_OVER',
});

export const INTERRUPT_TYPES = Object.freeze({
  INT_XP_LEVEL_UP: 'INT_XP_LEVEL_UP',
  INT_BUILDING_SPAWN: 'INT_BUILDING_SPAWN',
  INT_AAAHH_SPAWN: 'INT_AAAHH_SPAWN',
  INT_ARMOR_ROLL: 'INT_ARMOR_ROLL',
  INT_NECROMANCER_EVENT: 'INT_NECROMANCER_EVENT',
  INT_EXTRA_ACTIVATION: 'INT_EXTRA_ACTIVATION',
  INT_SURVIVOR_DEATH: 'INT_SURVIVOR_DEATH',
});

export const PENDING_INPUT_TYPES = Object.freeze({
  START_EQUIP_ALLOC: 'START_EQUIP_ALLOC',
  WOUND_ALLOC: 'WOUND_ALLOC',
  ARMOR_DEFENSE_CHOICE: 'ARMOR_DEFENSE_CHOICE',
  PATH_CHOICE: 'PATH_CHOICE',
  SPLIT_CHOICE: 'SPLIT_CHOICE',
  NECRO_REMOVE: 'NECRO_REMOVE',
  LEVEL_UP_CHOICE: 'LEVEL_UP_CHOICE',
  ROOM_ORDER_CHOICE: 'ROOM_ORDER_CHOICE',
  COMBAT_TACTIC_CHOICE: 'COMBAT_TACTIC_CHOICE',
  BACKPACK_OVERFLOW_CHOICE: 'BACKPACK_OVERFLOW_CHOICE',
  DESTINY_AAAHH_CHOICE: 'DESTINY_AAAHH_CHOICE',
});

export const ALL_PENDING_INPUT_TYPES = Object.freeze(Object.values(PENDING_INPUT_TYPES));

export const DANGER_LEVELS = Object.freeze({
  BLUE: 'BLUE',
  YELLOW: 'YELLOW',
  ORANGE: 'ORANGE',
  RED: 'RED',
});

export const DANGER_LEVEL_ORDER = Object.freeze([
  DANGER_LEVELS.BLUE,
  DANGER_LEVELS.YELLOW,
  DANGER_LEVELS.ORANGE,
  DANGER_LEVELS.RED,
]);

export const DANGER_LEVEL_THRESHOLDS = Object.freeze({
  BLUE: 0,
  YELLOW: 7,
  ORANGE: 19,
  RED: 43,
});

export function xpToDangerLevel(xp) {
  if (xp >= DANGER_LEVEL_THRESHOLDS.RED) return DANGER_LEVELS.RED;
  if (xp >= DANGER_LEVEL_THRESHOLDS.ORANGE) return DANGER_LEVELS.ORANGE;
  if (xp >= DANGER_LEVEL_THRESHOLDS.YELLOW) return DANGER_LEVELS.YELLOW;
  return DANGER_LEVELS.BLUE;
}

export function dangerLevelRank(level) {
  const idx = DANGER_LEVEL_ORDER.indexOf(level);
  return idx === -1 ? 0 : idx;
}

// Physical Core Box Limits (F-ADJ-04): 65 miniatures, 18 noise tokens, 4 dragon bile tokens
export const MINIATURE_POOL_LIMITS = Object.freeze({
  walker: 35,
  fatty: 14,
  runner: 14,
  abomination: 1,
  necromancer: 1,
});

export const MINIATURE_POOL_TOTAL = 65;
export const NOISE_TOKEN_POOL_MAX = 18;
export const DRAGON_BILE_TOKEN_POOL_MAX = 4;
export const NECROMANCER_SPAWN_LOSS_LIMIT = 6;
export const FIRST_PLAYER_INDEX = 0;

export const SURVIVOR_COUNT_MIN = 2;
export const SURVIVOR_COUNT_MAX = 6;
export const SURVIVOR_MAX_WOUNDS = 3;
export const HAND_SLOTS_MAX = 2;
export const BODY_SLOTS_MAX = 1;
export const BACKPACK_SLOTS_MAX = 5;
export const DASHBOARD_SLOTS_MAX = 8;

export const BASE_AP_BY_DANGER = Object.freeze({
  BLUE: 3,
  YELLOW: 4,
  ORANGE: 4,
  RED: 4,
});

// Rule Priority Hierarchy (F-ADJ-26): QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY
export const RULE_PRIORITY = Object.freeze({
  QUEST_SPECIAL: 4,
  SKILL_OR_EQUIP: 3,
  CORE: 2,
  SUMMARY: 1,
});

export const RULE_PRIORITY_ORDER = Object.freeze([
  'QUEST_SPECIAL',
  'SKILL_OR_EQUIP',
  'CORE',
  'SUMMARY',
]);

/**
 * Resolves conflicting rules according to F-ADJ-26 hierarchy:
 * QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY.
 * @param {Array<{ layer: keyof typeof RULE_PRIORITY, ruleId?: string, value: any }>} candidates
 * @returns {{ layer: string, priority: number, ruleId?: string, value: any } | null}
 */
export function resolveRulePriority(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  let winner = null;
  let bestPriority = -1;
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.layer !== 'string') continue;
    const prio = RULE_PRIORITY[candidate.layer];
    if (typeof prio !== 'number') {
      throw new Error(`Invalid rule priority layer: ${candidate.layer}`);
    }
    if (prio > bestPriority) {
      bestPriority = prio;
      winner = { ...candidate, priority: prio };
    }
  }
  return winner;
}

export const ZONE_TYPES = Object.freeze({
  STREET: 'STREET',
  BUILDING: 'BUILDING',
  VAULT: 'VAULT',
});

export const EDGE_TYPES = Object.freeze({
  OPEN: 'OPEN',
  DOOR: 'DOOR',
  VAULT_DOOR: 'VAULT_DOOR',
  WALL: 'WALL',
});

export const DIRECTIONS = Object.freeze(['N', 'E', 'S', 'W']);

export const VALID_ROTATIONS = Object.freeze([0, 90, 180, 270]);

export const DATA_EXPECTATIONS = Object.freeze({
  TILE_COUNT: 18,
  TOTAL_ZONES: 138,
  EQUIPMENT_TOTAL_CARDS: 71,
  EQUIPMENT_TOTAL_TYPES: 33,
  EQUIPMENT_STANDARD_COUNT: 63,
  EQUIPMENT_STARTING_COUNT: 6,
  EQUIPMENT_VAULT_COUNT: 2,
  SPAWN_TOTAL_CARDS: 54,
  SPAWN_STANDARD_COUNT: 36,
  SPAWN_EXTRA_ACTIVATION_COUNT: 4,
  SPAWN_NECROMANCER_COUNT: 6,
  SPAWN_DOUBLE_SPAWN_COUNT: 8,
  OFFICIAL_SURVIVOR_COUNT: 6,
  CUSTOM_SURVIVOR_SLOT_COUNT: 4,
  QUEST_COUNT: 11,
});

export const ACTION_TYPES = Object.freeze({
  MOVE: 'MOVE',
  OPEN_DOOR: 'OPEN_DOOR',
  SEARCH: 'SEARCH',
  REORGANIZE: 'REORGANIZE',
  TRADE: 'TRADE',
  TAKE_VAULT_ITEM: 'TAKE_VAULT_ITEM',
  TAKE_OBJECTIVE: 'TAKE_OBJECTIVE',
  MAKE_NOISE: 'MAKE_NOISE',
  RELOAD: 'RELOAD',
  ENCHANT: 'ENCHANT',
  ESCAPE: 'ESCAPE',
  DO_NOTHING: 'DO_NOTHING',
  // M1-3 Combat Actions
  ATTACK_MELEE: 'ATTACK_MELEE',
  ATTACK_RANGED: 'ATTACK_RANGED',
  ATTACK_MAGIC: 'ATTACK_MAGIC',
  THROW_DRAGON_BILE: 'THROW_DRAGON_BILE',
  IGNITE_DRAGON_FIRE: 'IGNITE_DRAGON_FIRE',
  // M1-5A Skill Actions
  SPRINT: 'SPRINT',
  CHARGE: 'CHARGE',
  BORN_LEADER: 'BORN_LEADER',
  // M1-5B Skill Actions
  BLOODLUST: 'BLOODLUST',
  JUMP: 'JUMP',
  SHOVE: 'SHOVE',
  TAUNT: 'TAUNT',
  LIFESAVER: 'LIFESAVER',
  LOUD: 'LOUD',
  TRANSMUTATION: 'TRANSMUTATION',
  MANA_BLAST: 'MANA_BLAST',
  // M1-6 Equipment Actions
  CONSUME_FOOD: 'CONSUME_FOOD',
});

export const ZOMBIE_STATS = Object.freeze({
  walker: Object.freeze({ hp: 1, xp: 1, priority: 1 }),
  fatty: Object.freeze({ hp: 2, xp: 1, priority: 2 }),
  abomination: Object.freeze({ hp: 3, xp: 5, priority: 2 }),
  runner: Object.freeze({ hp: 1, xp: 1, priority: 3 }),
  necromancer: Object.freeze({ hp: 1, xp: 1, priority: 4 }),
});

export const EVENTS = Object.freeze({
  APP_BOOT_READY: 'app:boot_ready',
  APP_BOOT_ERROR: 'app:boot_error',
  APP_STATE_CHANGED: 'app:state_changed',
  QUEST_SETUP_STARTED: 'quest:setup_started',
  QUEST_SETUP_COMPLETED: 'quest:setup_completed',
  PHASE_CHANGED: 'phase:changed',
  PHASE_ROUND_STARTED: 'phase:round_started',
  PHASE_END_RESOLVED: 'phase:end_resolved',
  SURVIVOR_ACTIVATED: 'survivor:activated',
  SURVIVOR_ACTIVATION_ENDED: 'survivor:activation_ended',
  SURVIVOR_EQUIPMENT_UPDATED: 'survivor:equipment_updated',
  NOISE_UPDATED: 'noise:updated',
  NOISE_CLEARED: 'noise:cleared',
  DOOR_STATE_CHANGED: 'door:state_changed',
  INTERRUPT_PUSHED: 'interrupt:pushed',
  INTERRUPT_POPPED: 'interrupt:popped',
  PENDING_INPUT_OPENED: 'pending_input:opened',
  PENDING_INPUT_RESOLVED: 'pending_input:resolved',
  GAME_WIN_LOSS_CHECKED: 'game:win_loss_checked',
  GAME_OVER: 'game:over',
  MENU_OPENED: 'menu:opened',
  MENU_CLOSED: 'menu:closed',
  // M1-2 ActionEngine & Dashboard Events (M1-2-14)
  ACTION_EXECUTED: 'action:executed',
  ACTION_REJECTED: 'action:rejected',
  SURVIVOR_MOVED: 'survivor:moved',
  DOOR_OPENED: 'door:opened',
  DOOR_OPEN_FAILED: 'door:open_failed',
  BUILDING_REVEALED: 'building:revealed',
  SEARCH_RESOLVED: 'search:resolved',
  INVENTORY_UPDATED: 'inventory:updated',
  OBJECTIVE_TAKEN: 'objective:taken',
  SURVIVOR_ESCAPED: 'survivor:escaped',
  ENCHANTMENT_CAST: 'enchantment:cast',
  WEAPON_RELOADED: 'weapon:reloaded',
  // M1-3 CombatEngine Events (M1-3-14)
  COMBAT_ATTACK_RESOLVED: 'combat:attack_resolved',
  COMBAT_FRIENDLY_FIRE: 'combat:friendly_fire',
  ZOMBIE_KILLED: 'zombie:killed',
  ARMOR_ROLL_RESOLVED: 'armor:roll_resolved',
  DRAGON_BILE_PLACED: 'dragon_bile:placed',
  DRAGON_FIRE_IGNITED: 'dragon_fire:ignited',
  SURVIVOR_LEVELED_UP: 'survivor:leveled_up',
  SURVIVOR_DIED: 'survivor:died',
  // M1-4 ZombieEngine Events (M1-4-07)
  ZOMBIE_MOVED: 'zombie:moved',
  ZOMBIE_ATTACKED: 'zombie:attacked',
  ZOMBIE_SPAWNED: 'zombie:spawned',
  ZOMBIE_POOL_EXHAUSTED: 'zombie:pool_exhausted',
  ZOMBIE_EXTRA_ACTIVATION: 'zombie:extra_activation',
  NECRO_SPAWNED: 'necro:spawned',
  NECRO_ESCAPED: 'necro:escaped',
  SPAWN_TOKEN_ADDED: 'spawn:token_added',
  SPAWN_TOKEN_REMOVED: 'spawn:token_removed',
  // M1-5A SkillEngine Events
  SKILL_TRIGGERED: 'skill:triggered',
  // M1-6 QuestRulesEngine Events
  QUEST_OBJECTIVE_TAKEN: 'quest:objective_taken',
  QUEST_SPECIAL_RULE_TRIGGERED: 'quest:special_rule_triggered',
  QUEST_DOOR_UNLOCKED: 'quest:door_unlocked',
  QUEST_VAULT_UNLOCKED: 'quest:vault_unlocked',
  GAME_VICTORY: 'game:victory',
  GAME_DEFEAT: 'game:defeat',
});

// M1-6 Part A4: Strict Hook Registries (Reverse Data-to-Code Orphan-Hook Audit)
export const EQUIPMENT_HOOK_REGISTRY = Object.freeze([
  'ARMOR_SAVE_3_PLUS',
  'ARMOR_SAVE_4_PLUS',
  'ARMOR_SAVE_5_PLUS',
  'DAGGER_BONUS_DIE_WITH_OTHER_MELEE',
  'DISCARD_GAIN_1_XP',
  'ENCHANTMENT_HEALING_RECOVER_1_WOUND',
  'ENCHANTMENT_INVISIBILITY_GRANT_ROTTEN_UNTIL_ROUND_END',
  'ENCHANTMENT_REPULSE_PUSH_ZOMBIES_1_ZONE_FARTHER',
  'ENCHANTMENT_SPEED_FREE_MOVE_UP_TO_2_ZONES',
  'INT_AAAHH_SPAWN',
  'PLACE_DRAGON_BILE_RANGE_0_1',
  'RELOAD_1_AP_FREE_END_PHASE',
  'RELOAD_RANGED_ONLY_1_AP_FREE_END_PHASE',
  'REROLL_RANGED_ARROWS_ONCE',
  'REROLL_RANGED_BOLTS_ONCE',
  'SHIELD_ARMOR_4_OR_REROLL_ARMOR_ONCE',
  'TORCH_SEARCH_2_CARDS_AND_IGNITE_DRAGON_FIRE',
]);

export const QUEST_RULE_REGISTRY = Object.freeze([
  'q00_no_necromancers',
  'q00_abomination_as_fatty',
  'q00_empty_vault',
  'q00_colored_locks',
  'q01_blue_objective_boss_spawn',
  'q02_colored_locks',
  'q02_black_book',
  'q03_ambush_objectives',
  'q04_yellow_vault_locked',
  'q04_zero_casualties',
  'q04_provisions_check',
  'q05_colored_locks',
  'q06_vault_distribution',
  'q06_colored_locks',
  'q07_locked_vaults',
  'q07_ordered_exit',
  'q08_deck_exclusion',
  'q08_locked_vaults',
  'q09_hellhole_double_spawn',
  'q09_dragon_bile_objectives',
  'q09_move_spawns_to_hellhole',
  'q10_dragon_bile_vault',
  'q10_blue_artifact',
  'q10_sealed_room_4v_r4',
  'q10_boss_target',
]);

export const QUEST_WIN_CONDITION_REGISTRY = Object.freeze([
  'all_spawn_zones_in_zone',
  'all_starting_survivors_in_vault_end_phase',
  'all_survivors_reach_exit',
  'any_survivor_reach_danger_level',
  'collect_equipment_counts',
  'create_dragon_fire_in_zone',
  'kill_tagged_zombie',
  'kill_zombie_type',
  'take_all_objectives',
  'take_all_objectives_and_vault_artifacts',
  'take_all_vault_artifacts',
  'take_specific_objective',
]);

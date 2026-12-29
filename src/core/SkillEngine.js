/**
 * SkillEngine.js — Production Data-Driven Skill Registry & Hook Pipeline (M1-5A: Skills #01–#40)
 * Implements all 40 M1-5A official Black Plague skills with zero-side-effect UI plugs
 * and full Save/Load SSOT compatibility.
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  ACTION_TYPES,
  BASE_AP_BY_DANGER,
  EVENTS,
} from './Constants.js';
import { deepClone } from './GameState.js';

export const MAX_EXPLODING_DICE = 30;

const FREE_ACTION_DEFAULTS = Object.freeze({
  combat: 0,
  melee: 0,
  ranged: 0,
  magic: 0,
  move: 0,
  search: 0,
  enchantment: 0,
  spellcaster: 0,
  hit_and_run_move: 0,
});

/**
 * Full Official Black Plague Skill Catalog (80 / 80: M1-5A #01–#40 + M1-5B #41–#80).
 * Every skill_id matches survivors_bp.json and Black Plague official rules.
 */
export const SKILL_CATALOG = Object.freeze([
  // Group A: Actions & AP (#01–#16)
  { id: 'plus_1_action', name: '+1 Action', category: 'ACTION_AP', trigger: 'PASSIVE_TURN_START', implemented: true, description: 'The Survivor has an extra Action they may use as they please.' },
  { id: 'plus_1_free_combat_action', name: '+1 free Combat Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Combat Action (Melee, Ranged, or Magic) per turn.' },
  { id: 'plus_1_free_melee_action', name: '+1 free Melee Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Melee Action per turn.' },
  { id: 'plus_1_free_ranged_action', name: '+1 free Ranged Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Ranged Action per turn.' },
  { id: 'plus_1_free_magic_action', name: '+1 free Magic Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Magic Action per turn.' },
  { id: 'plus_1_free_move_action', name: '+1 free Move Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Move Action per turn (still pays extra AP to leave Zombie Zones unless Slippery).' },
  { id: 'plus_1_free_search_action', name: '+1 free Search Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Search Action per turn (still subject to 1 Search per turn limit).' },
  { id: 'plus_1_free_enchantment_action', name: '+1 free Enchantment Action', category: 'ACTION_AP', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'The Survivor has 1 extra free Enchantment Action per turn.' },
  { id: 'free_reload', name: 'Free Reload', category: 'ACTION_AP', trigger: 'ACTION_COST_OVERRIDE', implemented: true, description: 'The Survivor reloads Reloadable weapons for free (0 AP).' },
  { id: 'sprint', name: 'Sprint', category: 'ACTION_AP', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Move Action to move 2 or 3 Zones through open paths (stops upon entering a Zombie Zone).' },
  { id: 'charge', name: 'Charge', category: 'ACTION_AP', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn, move up to 2 Zones for free (0 AP) into a Zone containing at least 1 Zombie.' },
  { id: 'hit_and_run', name: 'Hit & Run', category: 'ACTION_AP', trigger: 'ON_COMBAT_KILL', implemented: true, description: 'After killing at least 1 Zombie in a Combat Action, immediately gain 1 free Move Action ignoring Zombies in the starting Zone.' },
  { id: 'tactician', name: 'Tactician', category: 'ACTION_AP', trigger: 'TURN_ORDER_OVERRIDE', implemented: true, description: 'The Survivor turn can be resolved anytime during the Players Phase, before or after any other Survivor.' },
  { id: 'born_leader', name: 'Born Leader', category: 'ACTION_AP', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn, give 1 free extra Action to another alive Survivor in play.' },
  { id: 'hold_your_nose', name: 'Hold Your Nose', category: 'ACTION_AP', trigger: 'SEARCH_GUARD_OVERRIDE', implemented: true, description: 'The Survivor can Search a Building Zone even if Zombies are present in that Zone.' },
  { id: 'matching_set', name: 'Matching Set!', category: 'ACTION_AP', trigger: 'ON_SEARCH_DRAW', implemented: true, description: 'When drawing a Dual Equipment card while Searching, immediately take a second card of the same type from the Equipment deck and reshuffle.' },

  // Group B: Combat Modifiers & Special Combat (#17–#40)
  { id: 'plus_1_die_combat', name: '+1 die: Combat', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DICE', implemented: true, description: 'Each weapon used in a Combat Action rolls +1 extra die.' },
  { id: 'plus_1_die_melee', name: '+1 die: Melee', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DICE', implemented: true, description: 'Each weapon used in a Melee Action rolls +1 extra die.' },
  { id: 'plus_1_die_ranged', name: '+1 die: Ranged', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DICE', implemented: true, description: 'Each weapon used in a Ranged Action rolls +1 extra die.' },
  { id: 'plus_1_die_magic', name: '+1 die: Magic', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DICE', implemented: true, description: 'Each weapon used in a Magic Action rolls +1 extra die.' },
  { id: 'plus_1_to_dice_roll_combat', name: '+1 to dice roll: Combat', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_ROLL', implemented: true, description: 'Add +1 to each die result (max 6) in any Combat Action.' },
  { id: 'plus_1_to_dice_roll_melee', name: '+1 to dice roll: Melee', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_ROLL', implemented: true, description: 'Add +1 to each die result (max 6) in Melee Actions.' },
  { id: 'plus_1_to_dice_roll_ranged', name: '+1 to dice roll: Ranged', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_ROLL', implemented: true, description: 'Add +1 to each die result (max 6) in Ranged Actions.' },
  { id: 'plus_1_to_dice_roll_magic', name: '+1 to dice roll: Magic', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_ROLL', implemented: true, description: 'Add +1 to each die result (max 6) in Magic Actions.' },
  { id: 'plus_1_damage_combat', name: '+1 Damage: Combat', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DAMAGE', implemented: true, description: 'Add +1 to the Damage value of weapons in any Combat Action.' },
  { id: 'plus_1_damage_melee', name: '+1 Damage: Melee', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DAMAGE', implemented: true, description: 'Add +1 to the Damage value of weapons in Melee Actions.' },
  { id: 'plus_1_damage_ranged', name: '+1 Damage: Ranged', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DAMAGE', implemented: true, description: 'Add +1 to the Damage value of weapons in Ranged Actions.' },
  { id: 'plus_1_damage_magic', name: '+1 Damage: Magic', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DAMAGE', implemented: true, description: 'Add +1 to the Damage value of weapons in Magic Actions.' },
  { id: 'roll_6_plus_1_die_combat', name: 'Roll 6: +1 die Combat', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_EXPLODE_6', implemented: true, description: 'Roll an extra die for each natural 6 rolled in any Combat Action (chains on further 6s).' },
  { id: 'roll_6_plus_1_die_melee', name: 'Roll 6: +1 die Melee', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_EXPLODE_6', implemented: true, description: 'Roll an extra die for each natural 6 rolled in a Melee Action.' },
  { id: 'roll_6_plus_1_die_ranged', name: 'Roll 6: +1 die Ranged', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_EXPLODE_6', implemented: true, description: 'Roll an extra die for each natural 6 rolled in a Ranged Action.' },
  { id: 'roll_6_plus_1_die_magic', name: 'Roll 6: +1 die Magic', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_EXPLODE_6', implemented: true, description: 'Roll an extra die for each natural 6 rolled in a Magic Action.' },
  { id: 'reaper_combat', name: 'Reaper: Combat', category: 'COMBAT_MODIFIER', trigger: 'ON_KILL_REAPER', implemented: true, description: 'Once per Combat Action, when assigning a kill, freely eliminate 1 additional identical Zombie in the same Zone.' },
  { id: 'reaper_melee', name: 'Reaper: Melee', category: 'COMBAT_MODIFIER', trigger: 'ON_KILL_REAPER', implemented: true, description: 'Once per Melee Action, when assigning a kill, freely eliminate 1 additional identical Zombie in the same Zone.' },
  { id: 'reaper_ranged', name: 'Reaper: Ranged', category: 'COMBAT_MODIFIER', trigger: 'ON_KILL_REAPER', implemented: true, description: 'Once per Ranged Action, when assigning a kill, freely eliminate 1 additional identical Zombie in the same Zone.' },
  { id: 'reaper_magic', name: 'Reaper: Magic', category: 'COMBAT_MODIFIER', trigger: 'ON_KILL_REAPER', implemented: true, description: 'Once per Magic Action, when assigning a kill, freely eliminate 1 additional identical Zombie in the same Zone.' },
  { id: 'ambidextrous', name: 'Ambidextrous', category: 'COMBAT_MODIFIER', trigger: 'DUAL_WIELD_OVERRIDE', implemented: true, description: 'All hand weapons are treated as having the Dual symbol.' },
  { id: 'swordmaster', name: 'Swordmaster', category: 'COMBAT_MODIFIER', trigger: 'DUAL_WIELD_OVERRIDE', implemented: true, description: 'All Melee weapons are treated as having the Dual symbol.' },
  { id: 'barbarian', name: 'Barbarian', category: 'COMBAT_MODIFIER', trigger: 'COMBAT_DICE_OVERRIDE', implemented: true, description: 'When resolving a Melee Action, may replace total dice rolled with the number of Zombies in the Zone (ignores +1 die skills).' },
  { id: 'point_blank', name: 'Point-Blank', category: 'COMBAT_MODIFIER', trigger: 'RANGED_RANGE0_OVERRIDE', implemented: true, description: 'May perform Ranged Actions at Range 0 with free target selection and zero Friendly Fire.' },

  // Group C: Movement, Crowd Control, Defense & Survival (#41–#58)
  { id: 'bloodlust_combat', name: 'Bloodlust: Combat', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Action to move up to 2 Zones into a Zone with Zombies and immediately perform 1 free Combat Action.' },
  { id: 'bloodlust_melee', name: 'Bloodlust: Melee', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Action to move up to 2 Zones into a Zone with Zombies and immediately perform 1 free Melee Action.' },
  { id: 'bloodlust_ranged', name: 'Bloodlust: Ranged', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Action to move up to 2 Zones and immediately perform 1 free Ranged Action.' },
  { id: 'bloodlust_magic', name: 'Bloodlust: Magic', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Action to move up to 2 Zones and immediately perform 1 free Magic Action.' },
  { id: 'slippery', name: 'Slippery', category: 'MOVEMENT_DEFENSE', trigger: 'MOVE_COST_OVERRIDE', implemented: true, description: 'Does not spend extra AP when leaving a Zone containing Zombies.' },
  { id: 'jump', name: 'Jump', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_ACTION', implemented: true, description: 'Once per turn, spend 1 Action to move 2 Zones, ignoring Zombies in the intervening Zone (blocked by walls/closed doors).' },
  { id: 'shove', name: 'Shove', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), push all alive Zombies in the current Zone into an open-adjacent Zone (silent).' },
  { id: 'taunt', name: 'Taunt', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), select a Zone in LOS up to Range 2; Zombies in that Zone immediately take 1 move toward the Survivor.' },
  { id: 'lifesaver', name: 'Lifesaver', category: 'MOVEMENT_DEFENSE', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), drag all other Survivors from an open-adjacent Zombie-occupied Zone into the Survivor Zone.' },
  { id: 'iron_hide', name: 'Iron Hide', category: 'MOVEMENT_DEFENSE', trigger: 'ARMOR_MITIGATION', implemented: true, description: 'Grants an innate 5+ Armor roll when unarmored, or +1 to Armor roll results when wearing Armor (still ignored by Abominations).' },
  { id: 'tough', name: 'Tough', category: 'MOVEMENT_DEFENSE', trigger: 'DAMAGE_MITIGATION', implemented: true, description: 'Ignores the first Wound received from a Zombie attack each Zombie Phase.' },
  { id: 'is_that_all_youve_got', name: "Is That All You've Got?", category: 'MOVEMENT_DEFENSE', trigger: 'DAMAGE_MITIGATION', implemented: true, description: 'May discard Equipment cards from inventory to negate Wounds 1-for-1 at Layer 4.' },
  { id: 'ironclad_walker', name: 'Ironclad: Walker', category: 'MOVEMENT_DEFENSE', trigger: 'DAMAGE_IMMUNITY', implemented: true, description: 'Completely ignores all Wounds inflicted by Walkers.' },
  { id: 'low_profile', name: 'Low Profile', category: 'MOVEMENT_DEFENSE', trigger: 'FRIENDLY_FIRE_IMMUNITY', implemented: true, description: 'Cannot be hit by Friendly Fire from missed Ranged or Magic attacks.' },
  { id: 'lucky', name: 'Lucky', category: 'MOVEMENT_DEFENSE', trigger: 'DICE_REROLL', implemented: true, description: 'May reroll all dice once per Action (Attack roll or Armor roll).' },
  { id: 'regeneration', name: 'Regeneration', category: 'MOVEMENT_DEFENSE', trigger: 'END_PHASE_HEAL', implemented: true, description: 'At the End Phase, discard all Wounds if still alive.' },
  { id: 'rotten', name: 'Rotten', category: 'MOVEMENT_DEFENSE', trigger: 'TURN_END_STEALTH', implemented: true, description: 'If no Combat or Noise occurred during activation, becomes invisible to Zombies until next attack/noise.' },
  { id: 'zombie_link', name: 'Zombie Link', category: 'MOVEMENT_DEFENSE', trigger: 'ON_EXTRA_ACTIVATION_CARD', implemented: true, description: 'Whenever an Extra Activation card is drawn in 03C, immediately takes a bonus activation before the Zombies act.' },

  // Group D: Magic, Precision Shooting, Equipment & Resource Mastery (#59–#80)
  { id: 'spellcaster', name: 'Spellcaster', category: 'MAGIC_UTILITY', trigger: 'FREE_ACTION_POOL', implemented: true, description: 'Grants 1 free Magic Combat OR Enchantment Action per turn (shared single slot).' },
  { id: 'spellbook', name: 'Spellbook', category: 'MAGIC_UTILITY', trigger: 'INVENTORY_OVERRIDE', implemented: true, description: 'All Combat Spells and Enchantments in Backpack count as equipped in Hand (still subject to F-ADJ-09 max 2 active cards).' },
  { id: 'iron_rain', name: 'Iron Rain', category: 'MAGIC_UTILITY', trigger: 'COMBAT_DICE_OVERRIDE', implemented: true, description: 'When resolving a Ranged Action, may replace total dice rolled with the number of Zombies in the target Zone (ignores +1 die skills).' },
  { id: 'marksman', name: 'Marksman', category: 'MAGIC_UTILITY', trigger: 'TARGET_PRIORITY_OVERRIDE', implemented: true, description: 'Freely choose targets for Ranged and Magic attacks and ignore Friendly Fire on misses.' },
  { id: 'sniper', name: 'Sniper', category: 'MAGIC_UTILITY', trigger: 'TARGET_PRIORITY_OVERRIDE', implemented: true, description: 'Freely choose targets for Ranged and Magic attacks and ignore Friendly Fire against non-target allies.' },
  { id: 'steady_hand', name: 'Steady Hand', category: 'MAGIC_UTILITY', trigger: 'FRIENDLY_FIRE_IMMUNITY', implemented: true, description: 'Ignore Friendly Fire on missed Ranged and Magic attacks (still follows normal targeting priority).' },
  { id: 'super_strength', name: 'Super Strength', category: 'MAGIC_UTILITY', trigger: 'COMBAT_DAMAGE', implemented: true, description: 'Base Damage value of all Melee weapons is raised to 3.' },
  { id: 'break_in', name: 'Break-In', category: 'MAGIC_UTILITY', trigger: 'OPEN_DOOR_OVERRIDE', implemented: true, description: 'Open Doors for 0 AP, without requiring a door-opening weapon, automatically and silently (locked colored doors still blocked).' },
  { id: 'search_plus_1_card', name: 'Search: +1 card', category: 'MAGIC_UTILITY', trigger: 'ON_SEARCH_DRAW', implemented: true, description: 'Draw 1 extra Equipment card whenever Searching.' },
  { id: 'destiny', name: 'Destiny', category: 'MAGIC_UTILITY', trigger: 'ON_SEARCH_DRAW', implemented: true, description: 'Once per turn, may discard a drawn Aaahh!! card and redraw.' },
  { id: 'loud', name: 'Loud', category: 'MAGIC_UTILITY', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), designate a Zone within Range 0-2 as the loudest Zone until next activation.' },
  { id: 'plus_1_max_range', name: '+1 max Range', category: 'MAGIC_UTILITY', trigger: 'COMBAT_RANGE', implemented: true, description: 'Increases maximum Range of all Ranged and Magic weapons by +1.' },
  { id: 'plus_1_zone_per_move', name: '+1 Zone per Move', category: 'MAGIC_UTILITY', trigger: 'MOVE_RANGE_OVERRIDE', implemented: true, description: 'May move 1 or 2 Zones per Move Action through open paths (intermediate Zone must be Zombie-free).' },
  { id: 'free_reorganize', name: 'Quick Draw / Free Reorganize', category: 'MAGIC_UTILITY', trigger: 'ACTION_COST_OVERRIDE', implemented: true, description: 'Reorganize and Trade Actions always cost 0 AP.' },
  { id: 'collector_walker', name: 'Collector: Walker', category: 'MAGIC_UTILITY', trigger: 'ON_KILL_XP', implemented: true, description: 'Gain double XP (2 XP) for each Walker killed.' },
  { id: 'collector_fatty', name: 'Collector: Fatty', category: 'MAGIC_UTILITY', trigger: 'ON_KILL_XP', implemented: true, description: 'Gain double XP (2 XP) for each Fatty killed.' },
  { id: 'collector_runner', name: 'Collector: Runner', category: 'MAGIC_UTILITY', trigger: 'ON_KILL_XP', implemented: true, description: 'Gain double XP (2 XP) for each Runner killed.' },
  { id: 'collector_abomination', name: 'Collector: Abomination', category: 'MAGIC_UTILITY', trigger: 'ON_KILL_XP', implemented: true, description: 'Gain double XP (10 XP) for each Abomination killed.' },
  { id: 'collector_necromancer', name: 'Collector: Necromancer', category: 'MAGIC_UTILITY', trigger: 'ON_KILL_XP', implemented: true, description: 'Gain double XP (2 XP) for each Necromancer killed.' },
  { id: 'transmutation', name: 'Transmutation', category: 'MAGIC_UTILITY', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), discard 1 owned Equipment card and immediately draw 1 replacement card from the Equipment deck.' },
  { id: 'mana_blast', name: 'Mana Blast', category: 'MAGIC_UTILITY', trigger: 'ONCE_PER_TURN_FREE_ACTION', implemented: true, description: 'Once per turn for free (0 AP), cast an innate Magic Attack (Range 0-1, 2 Dice, 4+, Damage 2, Noisy) even with empty hands.' },
  { id: 'starts_with_equipment', name: 'Starts with [Equipment]', category: 'MAGIC_UTILITY', trigger: 'ON_QUEST_SETUP', implemented: true, description: 'At Quest setup, automatically equips the designated Equipment card from the Equipment deck while preserving the 71-card pool.' },
]);

const SKILL_MAP = new Map(SKILL_CATALOG.map((sk) => [sk.id, sk]));

const FREE_SKILL_TO_SLOT = Object.freeze({
  plus_1_free_combat_action: 'combat',
  plus_1_free_melee_action: 'melee',
  plus_1_free_ranged_action: 'ranged',
  plus_1_free_magic_action: 'magic',
  plus_1_free_move_action: 'move',
  plus_1_free_search_action: 'search',
  plus_1_free_enchantment_action: 'enchantment',
  spellcaster: 'spellcaster',
});

export class SkillEngine {
  #gameState;
  #bus;

  constructor(gameState, eventBus) {
    this.#gameState = gameState;
    this.#bus = eventBus;
  }

  get #state() {
    return this.#gameState.raw;
  }

  hasSkill(survivor, skillId) {
    return Boolean(survivor && Array.isArray(survivor.unlocked_skills) && survivor.unlocked_skills.includes(skillId));
  }

  emitTriggered(survivorId, skillId, hook, detail = {}) {
    this.#bus.emit(EVENTS.SKILL_TRIGGERED, {
      survivor_id: survivorId,
      skill_id: skillId,
      hook,
      detail: deepClone(detail),
    });
  }

  /**
   * Ensure structured SSOT fields exist on survivor (safe for legacy save payloads).
   */
  ensureSkillState(survivor) {
    if (!survivor) return;
    if (!survivor.free_actions || Array.isArray(survivor.free_actions) || typeof survivor.free_actions !== 'object') {
      survivor.free_actions = { ...FREE_ACTION_DEFAULTS };
    } else {
      for (const k of Object.keys(FREE_ACTION_DEFAULTS)) {
        if (typeof survivor.free_actions[k] !== 'number') {
          survivor.free_actions[k] = 0;
        }
      }
    }
    if (!survivor.skill_usage_this_turn || typeof survivor.skill_usage_this_turn !== 'object') {
      survivor.skill_usage_this_turn = {};
    }
    if (!Array.isArray(survivor.once_per_turn_used)) {
      survivor.once_per_turn_used = [];
    }
    if (typeof survivor.bonus_ap_next_activation !== 'number') {
      survivor.bonus_ap_next_activation = 0;
    }
  }

  /**
   * Called on StateMachine.activateSurvivor(survivorId) to initialize per-turn free action pools,
   * base AP (+1 Action), Born Leader bonus AP, and once-per-turn cooldowns.
   */
  resetTurnSkillStates(survivor) {
    this.ensureSkillState(survivor);

    const hasPlus1Action = this.hasSkill(survivor, 'plus_1_action');
    survivor.base_ap = BASE_AP_BY_DANGER.BLUE + (hasPlus1Action ? 1 : 0);

    const bonusAp = survivor.bonus_ap_next_activation || 0;
    survivor.ap_remaining = survivor.base_ap + bonusAp;
    survivor.bonus_ap_next_activation = 0;

    survivor.free_actions = {
      combat: this.hasSkill(survivor, 'plus_1_free_combat_action') ? 1 : 0,
      melee: this.hasSkill(survivor, 'plus_1_free_melee_action') ? 1 : 0,
      ranged: this.hasSkill(survivor, 'plus_1_free_ranged_action') ? 1 : 0,
      magic: this.hasSkill(survivor, 'plus_1_free_magic_action') ? 1 : 0,
      move: this.hasSkill(survivor, 'plus_1_free_move_action') ? 1 : 0,
      search: this.hasSkill(survivor, 'plus_1_free_search_action') ? 1 : 0,
      enchantment: this.hasSkill(survivor, 'plus_1_free_enchantment_action') ? 1 : 0,
      spellcaster: this.hasSkill(survivor, 'spellcaster') ? 1 : 0,
      hit_and_run_move: 0,
    };

    survivor.skill_usage_this_turn = {};
    survivor.once_per_turn_used = [];

    if (bonusAp > 0) {
      this.emitTriggered(survivor.id, 'born_leader', 'ACTIVATION_BONUS_AP', { bonus_ap: bonusAp });
    }
    if (this.hasSkill(survivor, 'tactician')) {
      this.emitTriggered(survivor.id, 'tactician', 'TURN_ORDER', { can_activate_anytime: true });
    }
  }

  /**
   * Called when a survivor unlocks a new skill mid-turn (Yellow auto-unlock or Orange/Red LEVEL_UP_CHOICE).
   */
  onSkillUnlocked(survivor, skillId) {
    this.ensureSkillState(survivor);
    const s = this.#state;

    if (skillId === 'plus_1_action') {
      const targetBase = BASE_AP_BY_DANGER.BLUE + 1;
      if (survivor.base_ap < targetBase) {
        survivor.base_ap = targetBase;
        survivor.ap_remaining += 1;
      }
      this.emitTriggered(survivor.id, 'plus_1_action', 'SKILL_UNLOCKED', {
        base_ap: survivor.base_ap,
        ap_remaining: survivor.ap_remaining,
      });
      return;
    }

    const freeSlot = FREE_SKILL_TO_SLOT[skillId];
    if (freeSlot && s.active_survivor_id === survivor.id) {
      survivor.free_actions[freeSlot] = (survivor.free_actions[freeSlot] || 0) + 1;
      this.emitTriggered(survivor.id, skillId, 'SKILL_UNLOCKED', {
        free_slot: freeSlot,
        available: survivor.free_actions[freeSlot],
      });
    }
  }

  // =========================================================================
  // FREE ACTION POOL & AP COST RESOLUTION (Read-Only Preview + Mutating Consume)
  // =========================================================================

  /**
   * Compute exact AP cost & free action slot that would be consumed for an action.
   * Pure read-only (ZERO state mutation, ZERO EventBus emission).
   */
  previewActionCost(survivor, actionType, { zombiesInZone = 0 } = {}) {
    const fa =
      survivor?.free_actions && !Array.isArray(survivor.free_actions)
        ? survivor.free_actions
        : FREE_ACTION_DEFAULTS;
    const hasSlippery = this.hasSkill(survivor, 'slippery');
    const ap = survivor?.ap_remaining ?? 0;

    if (actionType === ACTION_TYPES.ATTACK_MELEE) {
      if ((fa.melee || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'melee', skill_id: 'plus_1_free_melee_action' };
      }
      if ((fa.combat || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'combat', skill_id: 'plus_1_free_combat_action' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.ATTACK_RANGED) {
      if ((fa.ranged || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'ranged', skill_id: 'plus_1_free_ranged_action' };
      }
      if ((fa.combat || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'combat', skill_id: 'plus_1_free_combat_action' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.ATTACK_MAGIC) {
      // Priority: specific plus_1_free_magic_action -> shared spellcaster -> general plus_1_free_combat_action -> 1 AP
      if ((fa.magic || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'magic', skill_id: 'plus_1_free_magic_action' };
      }
      if ((fa.spellcaster || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'spellcaster', skill_id: 'spellcaster' };
      }
      if ((fa.combat || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'combat', skill_id: 'plus_1_free_combat_action' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.MOVE) {
      if ((fa.hit_and_run_move || 0) > 0) {
        return {
          can_afford: true,
          ap_cost: 0,
          free_slot: 'hit_and_run_move',
          skill_id: 'hit_and_run',
          ignores_zombie_penalty: true,
        };
      }
      const zombiePenalty = hasSlippery ? 0 : zombiesInZone;
      if ((fa.move || 0) > 0) {
        return {
          can_afford: ap >= zombiePenalty,
          ap_cost: zombiePenalty,
          free_slot: 'move',
          skill_id: 'plus_1_free_move_action',
          ignores_zombie_penalty: false,
        };
      }
      const total = 1 + zombiePenalty;
      return {
        can_afford: ap >= total,
        ap_cost: total,
        free_slot: null,
        skill_id: null,
        ignores_zombie_penalty: false,
      };
    }

    if (actionType === ACTION_TYPES.SPRINT) {
      const zombiePenalty = hasSlippery ? 0 : zombiesInZone;
      if ((fa.move || 0) > 0) {
        return {
          can_afford: ap >= zombiePenalty,
          ap_cost: zombiePenalty,
          free_slot: 'move',
          skill_id: 'plus_1_free_move_action',
          ignores_zombie_penalty: false,
        };
      }
      const total = 1 + zombiePenalty;
      return {
        can_afford: ap >= total,
        ap_cost: total,
        free_slot: null,
        skill_id: null,
        ignores_zombie_penalty: false,
      };
    }

    if (actionType === ACTION_TYPES.JUMP) {
      if ((fa.move || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'move', skill_id: 'plus_1_free_move_action' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (
      actionType === ACTION_TYPES.CHARGE ||
      actionType === ACTION_TYPES.BORN_LEADER ||
      actionType === ACTION_TYPES.SHOVE ||
      actionType === ACTION_TYPES.TAUNT ||
      actionType === ACTION_TYPES.LIFESAVER ||
      actionType === ACTION_TYPES.LOUD ||
      actionType === ACTION_TYPES.TRANSMUTATION ||
      actionType === ACTION_TYPES.MANA_BLAST
    ) {
      return {
        can_afford: true,
        ap_cost: 0,
        free_slot: null,
        skill_id: actionType.toLowerCase(),
        ignores_zombie_penalty: true,
      };
    }

    if (actionType === ACTION_TYPES.OPEN_DOOR) {
      if (this.hasSkill(survivor, 'break_in')) {
        return { can_afford: true, ap_cost: 0, free_slot: null, skill_id: 'break_in' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.REORGANIZE || actionType === ACTION_TYPES.TRADE) {
      if (this.hasSkill(survivor, 'free_reorganize')) {
        return { can_afford: true, ap_cost: 0, free_slot: null, skill_id: 'free_reorganize' };
      }
      if (actionType === ACTION_TYPES.REORGANIZE && survivor?.free_reorganize_available) {
        return { can_afford: true, ap_cost: 0, free_slot: null, skill_id: null };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.SEARCH) {
      if ((fa.search || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'search', skill_id: 'plus_1_free_search_action' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.ENCHANT) {
      if ((fa.enchantment || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'enchantment', skill_id: 'plus_1_free_enchantment_action' };
      }
      if ((fa.spellcaster || 0) > 0) {
        return { can_afford: true, ap_cost: 0, free_slot: 'spellcaster', skill_id: 'spellcaster' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    if (actionType === ACTION_TYPES.RELOAD) {
      if (this.hasSkill(survivor, 'free_reload')) {
        return { can_afford: true, ap_cost: 0, free_slot: null, skill_id: 'free_reload' };
      }
      return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
    }

    return { can_afford: ap >= 1, ap_cost: 1, free_slot: null, skill_id: null };
  }

  /**
   * Commit AP / free action slot consumption after all pre-checks have passed.
   */
  consumeActionCost(survivor, actionType, context = {}) {
    this.ensureSkillState(survivor);
    const plan = this.previewActionCost(survivor, actionType, context);

    if (plan.free_slot) {
      survivor.free_actions[plan.free_slot] = Math.max(0, (survivor.free_actions[plan.free_slot] || 0) - 1);
    }
    if (plan.ap_cost > 0) {
      survivor.ap_remaining -= plan.ap_cost;
    }
    if (plan.skill_id) {
      this.emitTriggered(survivor.id, plan.skill_id, 'ACTION_COST', {
        action_type: actionType,
        ap_cost: plan.ap_cost,
        free_slot: plan.free_slot,
      });
    }
    return plan;
  }

  // =========================================================================
  // SEARCH, INVENTORY, DEFENSE & XP HOOKS
  // =========================================================================

  canSearchWithZombies(survivor) {
    return this.hasSkill(survivor, 'hold_your_nose');
  }

  shouldTriggerMatchingSet(survivor, card) {
    return Boolean(card && card.dual === true && this.hasSkill(survivor, 'matching_set'));
  }

  /**
   * Determine if two identical weapons can be dual-wielded (#37 Ambidextrous, #38 Swordmaster).
   */
  evaluateDualWield(survivor, weaponA, weaponB, mode) {
    if (!weaponA || !weaponB || weaponA.id !== weaponB.id) {
      return { allowed: false, via_skill: null };
    }
    if (weaponA.dual === true) {
      return { allowed: true, via_skill: null };
    }
    if (this.hasSkill(survivor, 'ambidextrous')) {
      return { allowed: true, via_skill: 'ambidextrous' };
    }
    if (mode === 'melee' && this.hasSkill(survivor, 'swordmaster')) {
      return { allowed: true, via_skill: 'swordmaster' };
    }
    return { allowed: false, via_skill: null };
  }

  /**
   * #50 Iron Hide: innate 5+ when unarmored, or +1 to Armor dice roll when wearing Armor.
   */
  getArmorRollModifiers(survivor, hasBodyArmor) {
    const hasIronHide = this.hasSkill(survivor, 'iron_hide');
    if (!hasIronHide) {
      return { innate_armor_value: null, armor_roll_bonus: 0, via_skill: null };
    }
    if (!hasBodyArmor) {
      return { innate_armor_value: 5, armor_roll_bonus: 0, via_skill: 'iron_hide' };
    }
    return { innate_armor_value: null, armor_roll_bonus: 1, via_skill: 'iron_hide' };
  }

  /**
   * #53 Ironclad: Walker immunity check.
   */
  isImmuneToZombieType(survivor, zombieType) {
    if (zombieType === 'walker' && this.hasSkill(survivor, 'ironclad_walker')) {
      return true;
    }
    return false;
  }

  /**
   * #54 Low Profile Friendly Fire immunity check.
   */
  isImmuneToFriendlyFire(survivor) {
    return this.hasSkill(survivor, 'low_profile');
  }

  /**
   * #73–#77 Collector: [Zombie Type] double XP multiplier.
   */
  getXpMultiplier(survivor, zombieType) {
    if (!survivor || !zombieType) return { multiplier: 1, skill_id: null };
    const skillId = `collector_${zombieType}`;
    if (this.hasSkill(survivor, skillId)) {
      return { multiplier: 2, skill_id: skillId };
    }
    return { multiplier: 1, skill_id: null };
  }

  // =========================================================================
  // COMBAT MODIFIER PIPELINE (#17–#40, #61–#65, #70)
  // =========================================================================

  /**
   * Pure read-only calculation of all combat modifiers for a given attack setup.
   * Used by both CombatEngine.executeAttack() and CombatEngine.getCombatPreview().
   */
  computeCombatModifiers(
    survivor,
    mode,
    selectedWeapons,
    { dist = 0, useBarbarian = false, useIronRain = false, zombiesInZone = 0 } = {}
  ) {
    const weaponCount = Array.isArray(selectedWeapons) ? selectedWeapons.length : 1;
    const triggered = [];

    // #39 Barbarian (Melee) & #61 Iron Rain (Ranged): replace total dice with total zombies in zone (no +1 die stacking)
    const barbarianActive = Boolean(mode === 'melee' && useBarbarian && this.hasSkill(survivor, 'barbarian'));
    if (barbarianActive) {
      triggered.push('barbarian');
    }
    const ironRainActive = Boolean(mode === 'ranged' && useIronRain && this.hasSkill(survivor, 'iron_rain'));
    if (ironRainActive) {
      triggered.push('iron_rain');
    }
    const diceOverridden = barbarianActive || ironRainActive;

    // #17–#20 +1 die per weapon (Black Plague p.51: each weapon gets +1 die when dual-wielding)
    let bonusDice = 0;
    if (!diceOverridden) {
      if (this.hasSkill(survivor, 'plus_1_die_combat')) {
        bonusDice += weaponCount;
        triggered.push('plus_1_die_combat');
      }
      const modeDieSkill = `plus_1_die_${mode}`;
      if (this.hasSkill(survivor, modeDieSkill)) {
        bonusDice += weaponCount;
        triggered.push(modeDieSkill);
      }
    }

    // #21–#24 +1 to dice roll (capped at 6)
    let rollBonus = 0;
    if (this.hasSkill(survivor, 'plus_1_to_dice_roll_combat')) {
      rollBonus += 1;
      triggered.push('plus_1_to_dice_roll_combat');
    }
    const modeRollSkill = `plus_1_to_dice_roll_${mode}`;
    if (this.hasSkill(survivor, modeRollSkill)) {
      rollBonus += 1;
      triggered.push(modeRollSkill);
    }

    // #65 Super Strength (Melee base damage raised to 3)
    const superStrengthActive = Boolean(mode === 'melee' && this.hasSkill(survivor, 'super_strength'));
    if (superStrengthActive) {
      triggered.push('super_strength');
    }

    // #25–#28 +1 Damage
    let damageBonus = 0;
    if (this.hasSkill(survivor, 'plus_1_damage_combat')) {
      damageBonus += 1;
      triggered.push('plus_1_damage_combat');
    }
    const modeDmgSkill = `plus_1_damage_${mode}`;
    if (this.hasSkill(survivor, modeDmgSkill)) {
      damageBonus += 1;
      triggered.push(modeDmgSkill);
    }

    // #70 +1 max Range (Ranged & Magic)
    let maxRangeBonus = 0;
    if ((mode === 'ranged' || mode === 'magic') && this.hasSkill(survivor, 'plus_1_max_range')) {
      maxRangeBonus = 1;
      triggered.push('plus_1_max_range');
    }

    // #29–#32 Roll 6: +1 die
    const explodeSkills = [];
    if (this.hasSkill(survivor, 'roll_6_plus_1_die_combat')) {
      explodeSkills.push('roll_6_plus_1_die_combat');
    }
    const modeExplodeSkill = `roll_6_plus_1_die_${mode}`;
    if (this.hasSkill(survivor, modeExplodeSkill)) {
      explodeSkills.push(modeExplodeSkill);
    }

    // #33–#36 Reaper (max 1 free extra kill of identical zombie type per Combat Action)
    let reaperSkill = null;
    const modeReaperSkill = `reaper_${mode}`;
    if (this.hasSkill(survivor, modeReaperSkill)) {
      reaperSkill = modeReaperSkill;
    } else if (this.hasSkill(survivor, 'reaper_combat')) {
      reaperSkill = 'reaper_combat';
    }

    // #40 Point-Blank (Ranged at Range 0: legal range 0, free target selection, exempt from Friendly Fire)
    const hasPointBlank = Boolean(mode === 'ranged' && this.hasSkill(survivor, 'point_blank'));
    const pointBlankRange0Active = Boolean(hasPointBlank && dist === 0);
    if (pointBlankRange0Active) {
      triggered.push('point_blank');
    }

    // #62 Marksman, #63 Sniper, #64 Steady Hand (Ranged & Magic)
    const isRangedOrMagic = mode === 'ranged' || mode === 'magic';
    const hasMarksman = Boolean(isRangedOrMagic && this.hasSkill(survivor, 'marksman'));
    const hasSniper = Boolean(isRangedOrMagic && this.hasSkill(survivor, 'sniper'));
    const hasSteadyHand = Boolean(isRangedOrMagic && this.hasSkill(survivor, 'steady_hand'));

    if (hasMarksman) triggered.push('marksman');
    if (hasSniper) triggered.push('sniper');
    if (hasSteadyHand) triggered.push('steady_hand');

    const freeTargetSelection = Boolean(
      mode === 'melee' || pointBlankRange0Active || hasMarksman || hasSniper
    );
    const exemptFriendlyFire = Boolean(
      mode === 'melee' || pointBlankRange0Active || hasMarksman || hasSniper || hasSteadyHand
    );

    return {
      barbarian_active: barbarianActive,
      barbarian_dice: barbarianActive ? zombiesInZone : null,
      iron_rain_active: ironRainActive,
      iron_rain_dice: ironRainActive ? zombiesInZone : null,
      super_strength_active: superStrengthActive,
      max_range_bonus: maxRangeBonus,
      bonus_dice: bonusDice,
      roll_bonus: rollBonus,
      damage_bonus: damageBonus,
      explode_skills: explodeSkills,
      reaper_skill: reaperSkill,
      has_point_blank: hasPointBlank,
      point_blank_range0_active: pointBlankRange0Active,
      free_target_selection: freeTargetSelection,
      exempt_friendly_fire: exemptFriendlyFire,
      active_modifier_skills: triggered,
    };
  }

  /**
   * #12 Hit & Run post-combat hook: if >= 1 zombie was killed in this Combat Action, grant 1 free Move Action
   * that ignores zombies in the starting zone.
   */
  onCombatKillsResolved(survivor, mode, killsCount) {
    if (!survivor || killsCount <= 0) return false;
    if (!this.hasSkill(survivor, 'hit_and_run')) return false;
    this.ensureSkillState(survivor);
    survivor.free_actions.hit_and_run_move = (survivor.free_actions.hit_and_run_move || 0) + 1;
    this.emitTriggered(survivor.id, 'hit_and_run', 'ON_COMBAT_KILL', {
      mode,
      kills_count: killsCount,
      free_hit_and_run_moves: survivor.free_actions.hit_and_run_move,
    });
    return true;
  }

  // =========================================================================
  // READ-ONLY ZERO-SIDE-EFFECT UI PLUGS (M1-5A-01)
  // =========================================================================

  getSkillCatalog() {
    return deepClone(SKILL_CATALOG);
  }

  getSkillDefinition(skillId) {
    const def = SKILL_MAP.get(skillId);
    return def ? deepClone(def) : null;
  }

  getTurnOrderFlags(survivorId) {
    const sv = this.#state.survivors[survivorId];
    if (!sv) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" not found.`);
    }
    const isTactician = this.hasSkill(sv, 'tactician');
    return deepClone({
      survivor_id: sv.id,
      tactician: isTactician,
      can_activate_anytime: isTactician,
      has_activated_this_turn: Boolean(sv.has_activated_this_turn),
      is_in_play: Boolean(sv.is_in_play),
    });
  }

  getSurvivorSkillState(survivorId) {
    const sv = this.#state.survivors[survivorId];
    if (!sv) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" not found.`);
    }
    const fa =
      sv.free_actions && !Array.isArray(sv.free_actions)
        ? sv.free_actions
        : FREE_ACTION_DEFAULTS;
    const usage =
      sv.skill_usage_this_turn && typeof sv.skill_usage_this_turn === 'object'
        ? sv.skill_usage_this_turn
        : {};
    const unlocked = Array.isArray(sv.unlocked_skills) ? sv.unlocked_skills : [];

    return deepClone({
      survivor_id: sv.id,
      unlocked_skills: unlocked,
      skill_definitions: unlocked.map((id) => SKILL_MAP.get(id) || { id, implemented: false }),
      base_ap: sv.base_ap,
      ap_remaining: sv.ap_remaining,
      bonus_ap_next_activation: sv.bonus_ap_next_activation || 0,
      free_actions: fa,
      skill_usage_this_turn: usage,
      once_per_turn_used: Array.isArray(sv.once_per_turn_used) ? sv.once_per_turn_used : [],
      turn_order_flags: {
        tactician: this.hasSkill(sv, 'tactician'),
        can_activate_anytime: this.hasSkill(sv, 'tactician'),
      },
    });
  }
}

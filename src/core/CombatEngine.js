/**
 * CombatEngine.js — Production Black Plague Combat, Target Priority Shield-Wall (PATCH-F03),
 * Friendly Fire, 4-Layer Armor Mitigation (PATCH-F02), Dragon Fire, XP Level-Up & Survivor Death.
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  ACTION_TYPES,
  BASE_AP_BY_DANGER,
  DANGER_LEVELS,
  DANGER_LEVEL_THRESHOLDS,
  DRAGON_BILE_TOKEN_POOL_MAX,
  EVENTS,
  INTERRUPT_TYPES,
  PENDING_INPUT_TYPES,
  PHASES,
  SURVIVOR_MAX_WOUNDS,
  ZOMBIE_STATS,
} from './Constants.js';
import { deepClone } from './GameState.js';
import { InventoryManager } from './InventoryManager.js';
import { MAX_EXPLODING_DICE } from './SkillEngine.js';
import { TopologyEngine } from './TopologyEngine.js';

const MODE_FROM_ACTION = Object.freeze({
  [ACTION_TYPES.ATTACK_MELEE]: 'melee',
  [ACTION_TYPES.ATTACK_RANGED]: 'ranged',
  [ACTION_TYPES.ATTACK_MAGIC]: 'magic',
});

export class CombatEngine {
  #gameState;
  #bus;
  #sm;
  #getRng;
  #skills;
  #questRules = null;

  constructor(gameState, eventBus, stateMachine, getRng = () => Math.random, skillEngine = null) {
    this.#gameState = gameState;
    this.#bus = eventBus;
    this.#sm = stateMachine;
    this.#getRng = getRng;
    this.#skills = skillEngine;
  }

  setQuestRulesEngine(questRules) {
    this.#questRules = questRules;
  }

  get #state() {
    return this.#gameState.raw;
  }

  #reject(survivorId, actionType, code, message, { silent = false } = {}) {
    const err = new Error(`${code}: ${message}`);
    err.code = code;
    if (!silent) {
      this.#bus.emit(EVENTS.ACTION_REJECTED, {
        survivor_id: survivorId || null,
        action_type: actionType || null,
        code,
        message,
      });
    }
    throw err;
  }

  #rollDice(count, deterministicRolls = null, startIndex = 0) {
    const rolls = [];
    const rng = this.#getRng();
    for (let i = 0; i < count; i += 1) {
      const idx = startIndex + i;
      if (Array.isArray(deterministicRolls) && idx < deterministicRolls.length) {
        rolls.push(deterministicRolls[idx]);
      } else {
        rolls.push(Math.floor(rng() * 6) + 1);
      }
    }
    return rolls;
  }

  #computeOpenDistance(fromZoneId, toZoneId) {
    if (fromZoneId === toZoneId) return 0;
    const s = this.#state;
    const visited = new Set([fromZoneId]);
    const queue = [{ id: fromZoneId, d: 0 }];
    while (queue.length > 0) {
      const { id, d } = queue.shift();
      for (const next of TopologyEngine.getLegalMoves(s, id)) {
        if (next === toZoneId) return d + 1;
        if (!visited.has(next)) {
          visited.add(next);
          queue.push({ id: next, d: d + 1 });
        }
      }
    }
    return Infinity;
  }

  #getWeaponProfile(card, mode) {
    if (!card || !Array.isArray(card.profiles)) return null;
    return card.profiles.find((p) => p.mode === mode) || null;
  }

  /**
   * Public read-only pre-validation from an arbitrary origin zone (used by Bloodlust before moving).
   */
  validateAttackFromZone(survivor, actionType, intent, fromZoneId) {
    return this.#validateAttackSetup(survivor, actionType, intent, {
      silent: false,
      overrideFromZoneId: fromZoneId,
      ignoreAp: true,
    });
  }

  /**
   * Resolve and strictly validate weapons + range + LOS + reload + skills BEFORE any state mutation.
   */
  #validateAttackSetup(
    survivor,
    actionType,
    intent,
    { silent = false, overrideFromZoneId = null, ignoreAp = false } = {}
  ) {
    const s = this.#state;
    const rej = (code, msg) => this.#reject(survivor.id, actionType, code, msg, { silent });
    const mode = MODE_FROM_ACTION[actionType];
    if (!mode) {
      rej('INVALID_ATTACK_TYPE', `Unsupported attack type "${actionType}".`);
    }

    const costPlan = this.#skills
      ? this.#skills.previewActionCost(survivor, actionType)
      : { can_afford: survivor.ap_remaining >= 1, ap_cost: 1, free_slot: null, skill_id: null };

    if (!ignoreAp && !costPlan.can_afford) {
      rej('INSUFFICIENT_AP', `${actionType} requires 1 AP.`);
    }

    const originZoneId = overrideFromZoneId || survivor.zone_id;
    const targetZoneId = intent.target_zone_id ?? originZoneId;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      rej('INVALID_TARGET_ZONE', `Unknown target zone "${targetZoneId}".`);
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    let selectedIds;
    if (Array.isArray(intent.weapon_instance_ids) && intent.weapon_instance_ids.length > 0) {
      selectedIds = intent.weapon_instance_ids;
    } else if (intent.weapon_instance_id) {
      selectedIds = [intent.weapon_instance_id];
    } else {
      const fallback = effectiveHands.find((c) => this.#getWeaponProfile(c, mode) !== null);
      if (!fallback) {
        rej('NO_COMPATIBLE_WEAPON', `No ${mode} weapon equipped in hand.`);
      }
      selectedIds = [fallback.instance_id];
    }

    // F-ADJ-09 Three Hands / Spellbook guard (max 2 active cards)
    let selectedWeapons;
    try {
      selectedWeapons = InventoryManager.validateActiveHandSelection(survivor, selectedIds);
    } catch (err) {
      rej(err.message.split(':')[0], err.message);
    }

    // Dual Wield guard (M1-3-02 + M1-5A #37 Ambidextrous / #38 Swordmaster)
    let dualViaSkill = null;
    if (selectedWeapons.length === 2) {
      const dw = this.#skills
        ? this.#skills.evaluateDualWield(survivor, selectedWeapons[0], selectedWeapons[1], mode)
        : InventoryManager.isDualWieldCompatible(survivor, selectedWeapons[0], selectedWeapons[1], mode);
      if (!dw.allowed) {
        rej(
          'INVALID_DUAL_WIELD',
          `Cannot dual-wield "${selectedWeapons[0].id}" with "${selectedWeapons[1].id}" (must be identical Dual weapons).`
        );
      }
      dualViaSkill = dw.via_skill;
    }

    const profiles = selectedWeapons.map((w) => this.#getWeaponProfile(w, mode));
    if (profiles.some((p) => !p)) {
      rej('INVALID_WEAPON_MODE', `Selected weapon(s) do not support ${mode} attack mode.`);
    }

    const primaryProfile = profiles[0];

    // M1-3-07 Reloadable guard (F-ADJ-11: checks profile.reload, so Orcish Crossbow melee works unloaded!)
    if (primaryProfile.reload) {
      const unloaded = selectedWeapons.find((w) => w.is_loaded === false);
      if (unloaded) {
        rej('WEAPON_NOT_LOADED', `Reloadable weapon "${unloaded.id}" (${unloaded.instance_id}) is not loaded.`);
      }
    }

    // #39 Barbarian pre-check
    const useBarbarian = Boolean(intent.use_barbarian);
    if (useBarbarian) {
      if (mode !== 'melee') {
        rej('BARBARIAN_MELEE_ONLY', 'Barbarian can only be used with Melee Actions.');
      }
      if (!this.#skills?.hasSkill(survivor, 'barbarian')) {
        rej('SKILL_NOT_UNLOCKED', 'Survivor does not have Barbarian skill.');
      }
    }

    // #61 Iron Rain pre-check
    const useIronRain = Boolean(intent.use_iron_rain);
    if (useIronRain) {
      if (mode !== 'ranged') {
        rej('IRON_RAIN_RANGED_ONLY', 'Iron Rain can only be used with Ranged Actions.');
      }
      if (!this.#skills?.hasSkill(survivor, 'iron_rain')) {
        rej('SKILL_NOT_UNLOCKED', 'Survivor does not have Iron Rain skill.');
      }
    }

    const zombiesInZone = Object.values(s.zombies).filter(
      (z) => z.is_alive && z.zone_id === targetZoneId
    ).length;

    if (useBarbarian && zombiesInZone <= 0) {
      rej('BARBARIAN_NO_ZOMBIES', 'Barbarian requires at least 1 alive Zombie in the target zone.');
    }
    if (useIronRain && zombiesInZone <= 0) {
      rej('IRON_RAIN_NO_ZOMBIES', 'Iron Rain requires at least 1 alive Zombie in the target zone.');
    }

    // Range & LOS guard (honoring #40 Point-Blank and #70 +1 max Range)
    const dist = this.#computeOpenDistance(originZoneId, targetZoneId);
    const mods = this.#skills
      ? this.#skills.computeCombatModifiers(survivor, mode, selectedWeapons, {
          dist,
          useBarbarian,
          useIronRain,
          zombiesInZone,
        })
      : {
          barbarian_active: false,
          barbarian_dice: null,
          iron_rain_active: false,
          iron_rain_dice: null,
          super_strength_active: false,
          max_range_bonus: 0,
          bonus_dice: 0,
          roll_bonus: 0,
          damage_bonus: 0,
          explode_skills: [],
          reaper_skill: null,
          has_point_blank: false,
          point_blank_range0_active: false,
          free_target_selection: mode === 'melee',
          exempt_friendly_fire: mode === 'melee',
          active_modifier_skills: [],
        };

    if (mode === 'melee') {
      if (targetZoneId !== originZoneId || dist !== 0) {
        rej('OUT_OF_RANGE', 'Melee attacks are strictly Range 0 (same zone).');
      }
    } else {
      const visible = TopologyEngine.getVisibleZones(s, originZoneId);
      if (!visible.includes(targetZoneId)) {
        rej(
          'TARGET_NOT_IN_LOS',
          `Target zone "${targetZoneId}" is not within Line of Sight from "${originZoneId}".`
        );
      }
      const effectiveRangeMin = mods.has_point_blank ? 0 : primaryProfile.range_min;
      const effectiveRangeMax = primaryProfile.range_max + mods.max_range_bonus;
      if (dist < effectiveRangeMin || dist > effectiveRangeMax) {
        rej(
          'OUT_OF_RANGE',
          `Target zone "${targetZoneId}" is at distance ${dist}, outside weapon range ${effectiveRangeMin}..${effectiveRangeMax}.`
        );
      }
    }

    // Compute total dice (Barbarian / Iron Rain override completely; otherwise base + dual + Dagger off-hand + +1 die skills)
    let totalDice;
    if (mods.barbarian_active) {
      totalDice = mods.barbarian_dice;
    } else if (mods.iron_rain_active) {
      totalDice = mods.iron_rain_dice;
    } else {
      totalDice = profiles.reduce((sum, p) => sum + p.dice, 0);
      if (mode === 'melee') {
        if (selectedWeapons.length === 2 && selectedWeapons[0].id === 'dagger') {
          // Dual daggers: each adds +1 die to the other -> 1+1+2 = 4 dice
          totalDice += 2;
        } else if (selectedWeapons.length === 1 && selectedWeapons[0].id !== 'dagger') {
          // Off-hand dagger in effective hands adds +1 die (respecting max 2 active cards)
          const offhandDagger = effectiveHands.find(
            (c) => c.id === 'dagger' && c.instance_id !== selectedWeapons[0].instance_id
          );
          if (offhandDagger) {
            totalDice += 1;
          }
        }
      }
      totalDice += mods.bonus_dice;
    }

    // #65 Super Strength raises Melee base damage to at least 3 before +1 Damage bonuses
    const baseDamage = mods.super_strength_active
      ? Math.max(primaryProfile.damage, 3)
      : primaryProfile.damage;
    const effectiveDamage = baseDamage + mods.damage_bonus;

    // Check if any selected spell came from backpack via #60 Spellbook
    const usedSpellbook = selectedWeapons.some((w) =>
      survivor.backpack_slots.some((bp) => bp && bp.instance_id === w.instance_id)
    );

    return {
      mode,
      targetZoneId,
      selectedWeapons,
      profile: primaryProfile,
      totalDice,
      effectiveDamage,
      dist,
      costPlan,
      dualViaSkill,
      usedSpellbook,
      mods,
    };
  }

  // =========================================================================
  // M1-3-01..05, 07 + M1-5A/B: ATTACK_MELEE / ATTACK_RANGED / ATTACK_MAGIC / MANA_BLAST
  // =========================================================================

  executeAttack(survivor, actionType, intent, { freeViaSkill = null } = {}) {
    const s = this.#state;
    // 1. Atomic pre-validation (ZERO state mutation before this line!)
    const setup = this.#validateAttackSetup(survivor, actionType, intent, {
      ignoreAp: Boolean(freeViaSkill),
    });

    // 2. Commit costs atomically (honoring Free Combat/Melee/Ranged/Magic/Spellcaster slots or Bloodlust free attack)
    let spentPlan;
    if (freeViaSkill) {
      spentPlan = { ap_cost: 0, skill_id: freeViaSkill };
    } else if (this.#skills) {
      spentPlan = this.#skills.consumeActionCost(survivor, actionType);
    } else {
      survivor.ap_remaining -= 1;
      spentPlan = { ap_cost: 1, skill_id: null };
    }
    survivor.combat_or_noise_this_turn = true;
    survivor.rotten_active = false;

    if (setup.dualViaSkill && this.#skills) {
      this.#skills.emitTriggered(survivor.id, setup.dualViaSkill, 'DUAL_WIELD_OVERRIDE', {
        weapon_id: setup.selectedWeapons[0].id,
        mode: setup.mode,
      });
    }
    if (setup.usedSpellbook && this.#skills) {
      this.#skills.emitTriggered(survivor.id, 'spellbook', 'INVENTORY_OVERRIDE', {
        weapon_ids: setup.selectedWeapons.map((w) => w.id),
      });
    }
    if (this.#skills) {
      for (const skId of setup.mods.active_modifier_skills) {
        this.#skills.emitTriggered(survivor.id, skId, 'COMBAT_MODIFIER', {
          mode: setup.mode,
          target_zone_id: setup.targetZoneId,
        });
      }
    }

    if (setup.profile.reload) {
      for (const w of setup.selectedWeapons) {
        w.is_loaded = false;
      }
    }

    const isNoisy = Boolean(setup.profile.noisy);
    if (isNoisy) {
      const noiseRes = TopologyEngine.addNoiseTokens(s, survivor.zone_id, 1);
      this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(noiseRes));
    }

    return this.#resolveAttackRollAndHits(survivor, actionType, intent, setup, spentPlan, isNoisy);
  }

  /**
   * M1-5B #79 Mana Blast: Once per turn, 0 AP innate Magic Attack (Range 0-1, 2 Dice, 4+, Damage 2, Noisy)
   * usable even with empty hands, benefiting from all Magic & Combat modifier skills.
   */
  executeInnateManaBlast(survivor, intent) {
    const s = this.#state;
    const rej = (code, msg) => this.#reject(survivor.id, ACTION_TYPES.MANA_BLAST, code, msg);
    if (!this.#skills?.hasSkill(survivor, 'mana_blast')) {
      rej('SKILL_NOT_UNLOCKED', 'Survivor does not have Mana Blast skill.');
    }
    this.#skills.ensureSkillState(survivor);
    if ((survivor.skill_usage_this_turn.mana_blast || 0) >= 1) {
      rej('SKILL_ALREADY_USED_THIS_TURN', 'Mana Blast can only be used once per turn.');
    }

    const targetZoneId = intent.target_zone_id ?? survivor.zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      rej('INVALID_TARGET_ZONE', `Unknown target zone "${targetZoneId}".`);
    }

    const visible = TopologyEngine.getVisibleZones(s, survivor.zone_id);
    if (!visible.includes(targetZoneId)) {
      rej('TARGET_NOT_IN_LOS', `Target zone "${targetZoneId}" is not within LOS of "${survivor.zone_id}".`);
    }

    const dist = this.#computeOpenDistance(survivor.zone_id, targetZoneId);
    const innateProfile = {
      mode: 'magic',
      range_min: 0,
      range_max: 1,
      dice: 2,
      accuracy: 4,
      damage: 2,
      noisy: true,
      reload: false,
    };
    const innateWeapon = { id: 'innate_mana_blast', instance_id: 'innate_mana_blast', profiles: [innateProfile] };
    const mods = this.#skills.computeCombatModifiers(survivor, 'magic', [innateWeapon], { dist });

    const maxRange = innateProfile.range_max + mods.max_range_bonus;
    if (dist < innateProfile.range_min || dist > maxRange) {
      rej('OUT_OF_RANGE', `Mana Blast target "${targetZoneId}" is at distance ${dist}, outside 0..${maxRange}.`);
    }

    // Commit atomically (0 AP!)
    survivor.skill_usage_this_turn.mana_blast = 1;
    if (!survivor.once_per_turn_used.includes('mana_blast')) {
      survivor.once_per_turn_used.push('mana_blast');
    }
    survivor.combat_or_noise_this_turn = true;
    survivor.rotten_active = false;

    this.#skills.emitTriggered(survivor.id, 'mana_blast', 'ACTION_MANA_BLAST', {
      target_zone_id: targetZoneId,
    });
    for (const skId of mods.active_modifier_skills) {
      this.#skills.emitTriggered(survivor.id, skId, 'COMBAT_MODIFIER', {
        mode: 'magic',
        target_zone_id: targetZoneId,
      });
    }

    const noiseRes = TopologyEngine.addNoiseTokens(s, survivor.zone_id, 1);
    this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(noiseRes));

    const setup = {
      mode: 'magic',
      targetZoneId,
      selectedWeapons: [innateWeapon],
      profile: innateProfile,
      totalDice: innateProfile.dice + mods.bonus_dice,
      effectiveDamage: innateProfile.damage + mods.damage_bonus,
      dist,
      mods,
    };

    return this.#resolveAttackRollAndHits(
      survivor,
      ACTION_TYPES.MANA_BLAST,
      intent,
      setup,
      { ap_cost: 0, skill_id: 'mana_blast' },
      true
    );
  }

  #findAmmoRerollEquipment(survivor, mode, selectedWeapons) {
    if (mode !== 'ranged' || !Array.isArray(selectedWeapons) || selectedWeapons.length === 0) {
      return null;
    }
    const weaponKeywords = new Set();
    for (const w of selectedWeapons) {
      for (const kw of w?.keywords || []) {
        weaponKeywords.add(String(kw).toUpperCase());
      }
    }
    const allCards = InventoryManager.getAllCards(survivor);
    if (weaponKeywords.has('ARROWS')) {
      const hasArrows = allCards.some(
        (c) => c.special_effect_hook === 'REROLL_RANGED_ARROWS_ONCE' || c.id === 'plenty_of_arrows'
      );
      if (hasArrows) return 'plenty_of_arrows';
    }
    if (weaponKeywords.has('BOLTS')) {
      const hasBolts = allCards.some(
        (c) => c.special_effect_hook === 'REROLL_RANGED_BOLTS_ONCE' || c.id === 'plenty_of_bolts'
      );
      if (hasBolts) return 'plenty_of_bolts';
    }
    return null;
  }

  #resolveAttackRollAndHits(survivor, actionType, intent, setup, spentPlan, isNoisy) {
    const s = this.#state;
    // 3. Dice Roll Pipeline (PATCH-F06A + M1-6 A1 Ammo Reroll + #55 Lucky Attack Reroll + M2-5 WS-1 Unified 2-Stage Interactive Reroll)
    const initialRawRolls = this.#rollDice(setup.totalDice, intent.dice_rolls, 0);
    const eligibleAmmoEquip = this.#findAmmoRerollEquipment(survivor, setup.mode, setup.selectedWeapons);
    const hasLucky = Boolean(this.#skills?.hasSkill(survivor, 'lucky'));

    // WS-1: Unified 2-Stage Interactive Reroll (opt-in via intent.interactive_reroll === true; preserves 100% M1 backwards compat)
    if (intent.interactive_reroll === true && (eligibleAmmoEquip || hasLucky)) {
      const rollBonus = setup.mods.roll_bonus;
      const previewRolls = initialRawRolls.map((r) => Math.min(6, r + rollBonus));
      const currentHits = previewRolls.filter((r) => r >= setup.profile.accuracy).length;

      s.pending_combat_context = {
        type: 'ATTACK_REROLL',
        survivor_id: survivor.id,
        action_type: actionType,
        target_zone_id: setup.targetZoneId,
        mode: setup.mode,
        weapon_ids: setup.selectedWeapons.map((w) => w.id),
        weapon_instance_ids: setup.selectedWeapons.map((w) => w.instance_id),
        total_dice: setup.totalDice,
        accuracy: setup.profile.accuracy,
        effective_damage: setup.effectiveDamage,
        roll_bonus: rollBonus,
        explode_skills: [...setup.mods.explode_skills],
        free_target_selection: Boolean(setup.mods.free_target_selection),
        exempt_friendly_fire: Boolean(setup.mods.exempt_friendly_fire),
        point_blank_range0_active: Boolean(setup.mods.point_blank_range0_active),
        reaper_skill: setup.mods.reaper_skill || null,
        is_noisy: Boolean(isNoisy),
        ap_spent: spentPlan.ap_cost,
        free_skill_id: spentPlan.skill_id,
        target_zombie_ids: intent.target_zombie_ids ? [...intent.target_zombie_ids] : null,
        priority_2_preference: intent.priority_2_preference || null,
        initial_rolls: [...initialRawRolls],
        current_rolls: [...initialRawRolls],
        eligible_ammo_equip: eligibleAmmoEquip,
        has_lucky: hasLucky,
        ammo_reroll_used: false,
        lucky_reroll_used: false,
        ammo_reroll_equipment_id: null,
      };

      this.#sm.openPendingInput(
        PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
        {
          subtype: 'ATTACK_REROLL_CHOICE',
          survivor_id: survivor.id,
          target_zone_id: setup.targetZoneId,
          action_type: actionType,
          weapon_ids: setup.selectedWeapons.map((w) => w.id),
          initial_rolls: [...initialRawRolls],
          current_rolls: [...initialRawRolls],
          accuracy: setup.profile.accuracy,
          roll_bonus: rollBonus,
          current_hits: currentHits,
          eligible_ammo_equip: eligibleAmmoEquip,
          has_lucky: hasLucky,
          ammo_reroll_used: false,
          lucky_reroll_used: false,
        },
        s.current_phase
      );

      return {
        action: actionType,
        target_zone_id: setup.targetZoneId,
        paused: true,
        pending_type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
        subtype: 'ATTACK_REROLL_CHOICE',
        initial_rolls: [...initialRawRolls],
        ap_spent: spentPlan.ap_cost,
        free_skill_id: spentPlan.skill_id,
      };
    }

    let rawRolls = [...initialRawRolls];
    let ammoRerolled = false;
    let ammoRerollEquipmentId = null;
    let luckyRerolled = false;

    if (intent.use_ammo_reroll && eligibleAmmoEquip) {
      ammoRerolled = true;
      ammoRerollEquipmentId = eligibleAmmoEquip;
      rawRolls = this.#rollDice(setup.totalDice, intent.ammo_reroll_dice, 0);
    }

    if (intent.use_lucky_reroll && hasLucky) {
      luckyRerolled = true;
      rawRolls = this.#rollDice(setup.totalDice, intent.lucky_reroll_dice, 0);
      this.#skills.emitTriggered(survivor.id, 'lucky', 'COMBAT_ATTACK_REROLL', {
        action_type: actionType,
        rerolled_dice: [...rawRolls],
      });
    }

    const explodeSource = luckyRerolled
      ? intent.lucky_reroll_dice
      : ammoRerolled
        ? intent.ammo_reroll_dice
        : intent.dice_rolls;

    return this.#finalizeAttackFromContext(
      {
        survivor_id: survivor.id,
        action_type: actionType,
        target_zone_id: setup.targetZoneId,
        mode: setup.mode,
        weapon_ids: setup.selectedWeapons.map((w) => w.id),
        weapon_instance_ids: setup.selectedWeapons.map((w) => w.instance_id),
        total_dice: setup.totalDice,
        accuracy: setup.profile.accuracy,
        effective_damage: setup.effectiveDamage,
        roll_bonus: setup.mods.roll_bonus,
        explode_skills: [...setup.mods.explode_skills],
        free_target_selection: Boolean(setup.mods.free_target_selection),
        exempt_friendly_fire: Boolean(setup.mods.exempt_friendly_fire),
        point_blank_range0_active: Boolean(setup.mods.point_blank_range0_active),
        reaper_skill: setup.mods.reaper_skill || null,
        is_noisy: Boolean(isNoisy),
        ap_spent: spentPlan.ap_cost,
        free_skill_id: spentPlan.skill_id,
        target_zombie_ids: intent.target_zombie_ids || null,
        priority_2_preference: intent.priority_2_preference || null,
        initial_rolls: [...initialRawRolls],
        current_rolls: rawRolls,
        ammo_reroll_used: ammoRerolled,
        ammo_reroll_equipment_id: ammoRerollEquipmentId,
        lucky_reroll_used: luckyRerolled,
      },
      explodeSource
    );
  }

  #finalizeAttackFromContext(ctx, explodeSource = null) {
    const s = this.#state;
    const survivor = s.survivors[ctx.survivor_id];
    const rawRolls = [...ctx.current_rolls];
    const rollBonus = ctx.roll_bonus || 0;
    let rollCursor = rawRolls.length;
    let explodingDiceAdded = 0;

    if (ctx.explode_skills && ctx.explode_skills.length > 0) {
      const multiplier = ctx.explode_skills.length;
      let pendingToCheck = [...rawRolls];
      while (pendingToCheck.length > 0 && explodingDiceAdded < MAX_EXPLODING_DICE) {
        // EXT-03 / F-ADJ-22: Modified roll reaching 6 (e.g. raw 5 + 1 = 6) triggers Roll 6: +1 die
        const sixCount = pendingToCheck.filter((r) => Math.min(6, r + rollBonus) >= 6).length;
        if (sixCount === 0) break;
        const extraToRoll = Math.min(sixCount * multiplier, MAX_EXPLODING_DICE - explodingDiceAdded);
        const bonusRolls = this.#rollDice(extraToRoll, explodeSource, rollCursor);
        rollCursor += bonusRolls.length;
        explodingDiceAdded += bonusRolls.length;
        rawRolls.push(...bonusRolls);
        pendingToCheck = bonusRolls;
      }
      if (explodingDiceAdded > 0 && this.#skills) {
        for (const skId of ctx.explode_skills) {
          this.#skills.emitTriggered(survivor.id, skId, 'COMBAT_EXPLODE_6', {
            extra_dice_rolled: explodingDiceAdded,
          });
        }
      }
    }

    const modifiedRolls = rawRolls.map((r) => Math.min(6, r + rollBonus));
    const hits = modifiedRolls.filter((r) => r >= ctx.accuracy).length;
    const misses = modifiedRolls.length - hits;
    const damage = ctx.effective_damage;

    this.#bus.emit(EVENTS.COMBAT_ATTACK_RESOLVED, {
      survivor_id: survivor.id,
      action_type: ctx.action_type,
      mode: ctx.mode,
      target_zone_id: ctx.target_zone_id,
      weapon_ids: [...ctx.weapon_ids],
      weapon_instance_ids: [...ctx.weapon_instance_ids],
      initial_rolls: [...ctx.initial_rolls],
      raw_rolls: rawRolls,
      rolls: modifiedRolls,
      roll_bonus: rollBonus,
      ammo_rerolled: Boolean(ctx.ammo_reroll_used),
      ammo_reroll_equipment_id: ctx.ammo_reroll_equipment_id || null,
      lucky_rerolled: Boolean(ctx.lucky_reroll_used),
      exploding_dice_added: explodingDiceAdded,
      accuracy: ctx.accuracy,
      damage,
      hits,
      misses,
      noisy: Boolean(ctx.is_noisy),
      point_blank_range0: Boolean(ctx.point_blank_range0_active),
    });

    // 4. Resolve Hits & Friendly Fire
    if (ctx.free_target_selection) {
      const kills = this.#resolveFreeTargetHits(
        survivor,
        ctx.target_zone_id,
        hits,
        damage,
        ctx.target_zombie_ids,
        ctx.reaper_skill
      );
      if (this.#skills) {
        this.#skills.onCombatKillsResolved(survivor, ctx.mode, kills.length);
      }
      this.#drainPostCombatInterrupts();
      return {
        action: ctx.action_type,
        target_zone_id: ctx.target_zone_id,
        initial_rolls: [...ctx.initial_rolls],
        raw_rolls: rawRolls,
        rolls: modifiedRolls,
        ammo_rerolled: Boolean(ctx.ammo_reroll_used),
        ammo_reroll_equipment_id: ctx.ammo_reroll_equipment_id || null,
        lucky_rerolled: Boolean(ctx.lucky_reroll_used),
        exploding_dice_added: explodingDiceAdded,
        hits,
        misses,
        damage,
        kills,
        friendly_fire_triggered: false,
        point_blank_range0: Boolean(ctx.point_blank_range0_active),
        ap_spent: ctx.ap_spent,
        free_skill_id: ctx.free_skill_id,
      };
    }

    s.pending_combat_context = {
      type: 'RANGED_COMBAT',
      attacker_id: survivor.id,
      action_type: ctx.action_type,
      mode: ctx.mode,
      target_zone_id: ctx.target_zone_id,
      remaining_hits: hits,
      misses,
      damage,
      sniper: false,
      exempt_friendly_fire: Boolean(ctx.exempt_friendly_fire),
      priority_2_preference: ctx.priority_2_preference || null,
      reaper_skill: ctx.reaper_skill,
      reaper_used: false,
      kills: [],
      absorbed_hits: 0,
    };

    const combatRes = this.#continueRangedCombat();
    return {
      action: ctx.action_type,
      target_zone_id: ctx.target_zone_id,
      initial_rolls: [...ctx.initial_rolls],
      raw_rolls: rawRolls,
      rolls: modifiedRolls,
      ammo_rerolled: Boolean(ctx.ammo_reroll_used),
      ammo_reroll_equipment_id: ctx.ammo_reroll_equipment_id || null,
      lucky_rerolled: Boolean(ctx.lucky_reroll_used),
      exploding_dice_added: explodingDiceAdded,
      hits,
      misses,
      damage,
      ap_spent: ctx.ap_spent,
      free_skill_id: ctx.free_skill_id,
      ...combatRes,
    };
  }

  #killZombie(zombie, killerSurvivor) {
    const s = this.#state;
    const stats = ZOMBIE_STATS[zombie.type];
    zombie.is_alive = false;
    delete s.zombies[zombie.id];

    // Return miniature to physical pool
    if (typeof s.miniature_pool[zombie.type] === 'number') {
      s.miniature_pool[zombie.type] += 1;
    }
    s.kill_counts[zombie.type] = (s.kill_counts[zombie.type] || 0) + 1;
    if (zombie.tag && !s.killed_tags.includes(zombie.tag)) {
      s.killed_tags.push(zombie.tag);
    }

    let xpAwarded = stats.xp;
    if (killerSurvivor) {
      killerSurvivor.killed_zombie_this_round = true;
      // #73–#77 Collector: double XP for matching zombie type
      if (this.#skills) {
        const mult = this.#skills.getXpMultiplier(killerSurvivor, zombie.type);
        if (mult.multiplier > 1) {
          xpAwarded = stats.xp * mult.multiplier;
          this.#skills.emitTriggered(killerSurvivor.id, mult.skill_id, 'ON_KILL_XP', {
            zombie_type: zombie.type,
            base_xp: stats.xp,
            awarded_xp: xpAwarded,
          });
        }
      }
      this.#awardXp(killerSurvivor, xpAwarded);
    }

    if (zombie.type === 'necromancer') {
      s.pending_necro_remove_count += 1;
    }

    this.#bus.emit(EVENTS.ZOMBIE_KILLED, {
      zombie_id: zombie.id,
      zombie_type: zombie.type,
      zone_id: zombie.zone_id,
      killer_id: killerSurvivor?.id || null,
      xp_awarded: xpAwarded,
    });

    return { zombie_id: zombie.id, zombie_type: zombie.type, xp: xpAwarded };
  }

  #tryApplyReaperBonusKill(survivor, zoneId, killedType, reaperSkill) {
    if (!reaperSkill) return null;
    const s = this.#state;
    const extraTarget = Object.values(s.zombies).find(
      (z) => z.is_alive && z.zone_id === zoneId && z.type === killedType
    );
    if (!extraTarget) return null;
    if (this.#skills) {
      this.#skills.emitTriggered(survivor.id, reaperSkill, 'ON_KILL_REAPER', {
        zone_id: zoneId,
        zombie_type: killedType,
        extra_zombie_id: extraTarget.id,
      });
    }
    const extraKill = this.#killZombie(extraTarget, survivor);
    return { ...extraKill, via_reaper: reaperSkill };
  }

  #resolveFreeTargetHits(survivor, zoneId, hits, damage, preferredIds = null, reaperSkill = null) {
    const s = this.#state;
    const kills = [];
    const aliveInZone = () => Object.values(s.zombies).filter((z) => z.is_alive && z.zone_id === zoneId);

    const queueIds = Array.isArray(preferredIds) ? [...preferredIds] : [];
    let remaining = hits;
    let reaperUsed = false;

    while (remaining > 0) {
      remaining -= 1;
      const candidates = aliveInZone();
      if (candidates.length === 0) break;

      let target = null;
      while (queueIds.length > 0 && !target) {
        const nextId = queueIds.shift();
        target = candidates.find((z) => z.id === nextId) || null;
      }
      if (!target) {
        // Default: pick first killable zombie (multi-hit low damage NEVER stacks!)
        target = candidates.find((z) => damage >= ZOMBIE_STATS[z.type].hp) || null;
      }
      if (!target) break;

      // Single-hit threshold check: two Damage 1 hits can NEVER kill a Fatty (hp 2)
      if (damage >= ZOMBIE_STATS[target.type].hp) {
        const killedType = target.type;
        kills.push(this.#killZombie(target, survivor));
        // #33–#36 Reaper: max 1 free extra kill of identical type per Combat Action
        if (reaperSkill && !reaperUsed) {
          const bonus = this.#tryApplyReaperBonusKill(survivor, zoneId, killedType, reaperSkill);
          if (bonus) {
            reaperUsed = true;
            kills.push(bonus);
          }
        }
      }
    }

    return kills;
  }

  /**
   * PATCH-F03 Ranged/Magic Target Priority & Shield-Wall + Friendly Fire continuation.
   */
  #continueRangedCombat() {
    const s = this.#state;
    const ctx = s.pending_combat_context;
    if (!ctx || ctx.type !== 'RANGED_COMBAT') return { paused: false, kills: [], absorbed_hits: 0 };

    const attacker = s.survivors[ctx.attacker_id];
    const aliveInTarget = () =>
      Object.values(s.zombies).filter((z) => z.is_alive && z.zone_id === ctx.target_zone_id);

    while (ctx.remaining_hits > 0) {
      const candidates = aliveInTarget();
      if (candidates.length === 0) {
        ctx.remaining_hits = 0;
        break;
      }

      // Find lowest priority number (1: Walker -> 2: Fatty/Abomination -> 3: Runner -> 4: Necromancer)
      const minPrio = Math.min(...candidates.map((z) => ZOMBIE_STATS[z.type].priority));
      const tierZombies = candidates.filter((z) => ZOMBIE_STATS[z.type].priority === minPrio);

      let chosen = null;
      if (minPrio === 2) {
        const fatties = tierZombies.filter((z) => z.type === 'fatty');
        const aboms = tierZombies.filter((z) => z.type === 'abomination');
        if (fatties.length > 0 && aboms.length > 0 && ctx.damage >= 2 && !ctx.priority_2_preference) {
          // Pause for player choice between Fatty and Abomination (M1-3-04)
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
            {
              subtype: 'PRIORITY_2_TARGET_CHOICE',
              target_zone_id: ctx.target_zone_id,
              remaining_hits: ctx.remaining_hits,
              damage: ctx.damage,
              options: ['fatty', 'abomination'],
            },
            PHASES.ACT_LOOP
          );
          return {
            paused: true,
            pending_type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
            kills: deepClone(ctx.kills),
            absorbed_hits: ctx.absorbed_hits,
          };
        }
        if (ctx.priority_2_preference === 'fatty' && fatties.length > 0) {
          chosen = fatties[0];
        } else if (ctx.priority_2_preference === 'abomination' && aboms.length > 0) {
          chosen = aboms[0];
        } else {
          chosen = tierZombies[0];
        }
      } else {
        chosen = tierZombies[0];
      }

      ctx.remaining_hits -= 1;
      if (ctx.damage >= ZOMBIE_STATS[chosen.type].hp) {
        const killedType = chosen.type;
        ctx.kills.push(this.#killZombie(chosen, attacker));
        // #33–#36 Reaper: max 1 free extra kill of identical type per Combat Action
        if (ctx.reaper_skill && !ctx.reaper_used) {
          const bonus = this.#tryApplyReaperBonusKill(attacker, ctx.target_zone_id, killedType, ctx.reaper_skill);
          if (bonus) {
            ctx.reaper_used = true;
            ctx.kills.push(bonus);
          }
        }
      } else {
        // PATCH-F03 SHIELD-WALL: low-damage hit is absorbed by high-HP meatshield — NEVER skips tier!
        ctx.absorbed_hits += 1;
      }
    }

    const summary = {
      paused: false,
      kills: deepClone(ctx.kills),
      absorbed_hits: ctx.absorbed_hits,
      friendly_fire_triggered: false,
    };

    // #12 Hit & Run: if >= 1 zombie killed in this Ranged/Magic Combat Action, grant 1 free Move Action
    if (this.#skills && ctx.kills.length > 0) {
      this.#skills.onCombatKillsResolved(attacker, ctx.mode || 'ranged', ctx.kills.length);
    }

    // M1-3-05 Friendly Fire: Misses hit OTHER alive in-play survivors in target_zone_id
    // Honors #64 Steady Hand (exempt_friendly_fire) & #54 Low Profile (per-ally immunity)!
    const ffMisses = ctx.misses;
    const ffDamage = ctx.damage;
    const ffZone = ctx.target_zone_id;
    const attackerId = ctx.attacker_id;
    const exemptFF = Boolean(ctx.exempt_friendly_fire);
    s.pending_combat_context = null;

    if (ffMisses > 0 && !exemptFF) {
      const allOthers = Object.values(s.survivors).filter(
        (sv) => sv.is_alive && sv.is_in_play && sv.zone_id === ffZone && sv.id !== attackerId
      );
      const otherSurvivors = [];
      for (const ally of allOthers) {
        if (this.#skills?.isImmuneToFriendlyFire(ally)) {
          this.#skills.emitTriggered(ally.id, 'low_profile', 'FRIENDLY_FIRE_IMMUNITY', {
            attacker_id: attackerId,
            zone_id: ffZone,
          });
        } else {
          otherSurvivors.push(ally);
        }
      }

      if (otherSurvivors.length > 0) {
        summary.friendly_fire_triggered = true;
        summary.paused = true;
        summary.pending_type = PENDING_INPUT_TYPES.WOUND_ALLOC;

        this.#bus.emit(EVENTS.COMBAT_FRIENDLY_FIRE, {
          attacker_id: attackerId,
          target_zone_id: ffZone,
          miss_count: ffMisses,
          damage_per_hit: ffDamage,
          eligible_survivor_ids: otherSurvivors.map((sv) => sv.id),
        });

        s.pending_wound_alloc = {
          mode: 'FRIENDLY_FIRE',
          zone_id: ffZone,
          total_hits: ffMisses,
          damage_per_hit: ffDamage,
          is_abomination: false,
          ignores_armor: false,
          zombie_type: null,
          attacker_id: attackerId,
          eligible_survivor_ids: otherSurvivors.map((sv) => sv.id),
          source: 'FRIENDLY_FIRE',
          caller_state: s.current_phase,
        };

        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.WOUND_ALLOC,
          deepClone(s.pending_wound_alloc),
          s.current_phase
        );
        return summary;
      }
    }

    this.#drainPostCombatInterrupts();
    return summary;
  }

  // =========================================================================
  // M1-3-08: THROW_DRAGON_BILE (4-Pool Limit) & IGNITE_DRAGON_FIRE (0 Noise)
  // =========================================================================

  executeThrowDragonBile(survivor, intent) {
    const s = this.#state;
    // Atomic pre-validation
    if (survivor.ap_remaining < 1) {
      this.#reject(survivor.id, ACTION_TYPES.THROW_DRAGON_BILE, 'INSUFFICIENT_AP', 'THROW_DRAGON_BILE requires 1 AP.');
    }
    const targetZoneId = intent.target_zone_id ?? survivor.zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.THROW_DRAGON_BILE, 'INVALID_TARGET_ZONE', `Unknown zone "${targetZoneId}".`);
    }
    const visible = TopologyEngine.getVisibleZones(s, survivor.zone_id);
    if (!visible.includes(targetZoneId)) {
      this.#reject(survivor.id, ACTION_TYPES.THROW_DRAGON_BILE, 'TARGET_NOT_IN_LOS', `Zone "${targetZoneId}" not in LOS.`);
    }
    const dist = this.#computeOpenDistance(survivor.zone_id, targetZoneId);
    if (dist > 1) {
      this.#reject(survivor.id, ACTION_TYPES.THROW_DRAGON_BILE, 'OUT_OF_RANGE', 'THROW_DRAGON_BILE requires Range 0-1.');
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const bileCard = intent.card_instance_id
      ? effectiveHands.find((c) => c.instance_id === intent.card_instance_id && c.id === 'dragon_bile')
      : effectiveHands.find((c) => c.id === 'dragon_bile');
    if (!bileCard) {
      this.#reject(survivor.id, ACTION_TYPES.THROW_DRAGON_BILE, 'NO_DRAGON_BILE', 'Survivor must hold Dragon Bile in hand.');
    }

    // F-ADJ-04: 4-token physical Dragon Bile pool cap
    const maxPools = s.dragon_bile_token_pool_max ?? DRAGON_BILE_TOKEN_POOL_MAX;
    if (!s.zones[targetZoneId].has_dragon_bile && s.dragon_bile_zones.length >= maxPools) {
      if (intent.relocate_from_zone_id) {
        if (!s.dragon_bile_zones.includes(intent.relocate_from_zone_id)) {
          this.#reject(
            survivor.id,
            ACTION_TYPES.THROW_DRAGON_BILE,
            'INVALID_RELOCATE_ZONE',
            `Zone "${intent.relocate_from_zone_id}" does not have a Dragon Bile token.`
          );
        }
        this.#removeDragonBilePool(intent.relocate_from_zone_id);
      } else {
        // Pause via COMBAT_TACTIC_CHOICE (DRAGON_BILE_POOL_LIMIT) BEFORE consuming card/AP!
        s.pending_combat_context = {
          type: 'DRAGON_BILE_POOL_LIMIT',
          survivor_id: survivor.id,
          card_instance_id: bileCard.instance_id,
          target_zone_id: targetZoneId,
        };
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
          {
            subtype: 'DRAGON_BILE_POOL_LIMIT',
            target_zone_id: targetZoneId,
            existing_zones: [...s.dragon_bile_zones],
          },
          PHASES.ACT_LOOP
        );
        return {
          action: ACTION_TYPES.THROW_DRAGON_BILE,
          paused: true,
          pending_type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
          ap_spent: 0,
        };
      }
    }

    return this.#commitDragonBilePlacement(survivor, bileCard.instance_id, targetZoneId);
  }

  #removeDragonBilePool(zoneId) {
    const s = this.#state;
    if (s.zones[zoneId]) s.zones[zoneId].has_dragon_bile = false;
    s.dragon_bile_zones = s.dragon_bile_zones.filter((z) => z !== zoneId);
  }

  #commitDragonBilePlacement(survivor, cardInstanceId, targetZoneId) {
    const s = this.#state;
    survivor.ap_remaining -= 1;
    const removed = InventoryManager.removeCard(survivor, cardInstanceId);
    if (removed) s.decks.equipment_discard.push(removed);

    if (!s.zones[targetZoneId].has_dragon_bile) {
      s.zones[targetZoneId].has_dragon_bile = true;
      s.dragon_bile_zones.push(targetZoneId);
    }

    this.#bus.emit(EVENTS.INVENTORY_UPDATED, InventoryManager.getDashboard(survivor));
    this.#bus.emit(EVENTS.DRAGON_BILE_PLACED, {
      survivor_id: survivor.id,
      zone_id: targetZoneId,
      active_pool_count: s.dragon_bile_zones.length,
    });

    return {
      action: ACTION_TYPES.THROW_DRAGON_BILE,
      zone_id: targetZoneId,
      active_pool_count: s.dragon_bile_zones.length,
      ap_spent: 1,
    };
  }

  executeIgniteDragonFire(survivor, intent) {
    const s = this.#state;
    // Atomic pre-validation
    if (survivor.ap_remaining < 1) {
      this.#reject(survivor.id, ACTION_TYPES.IGNITE_DRAGON_FIRE, 'INSUFFICIENT_AP', 'IGNITE_DRAGON_FIRE requires 1 AP.');
    }
    const targetZoneId = intent.target_zone_id ?? survivor.zone_id;
    if (!targetZoneId || !s.zones[targetZoneId]) {
      this.#reject(survivor.id, ACTION_TYPES.IGNITE_DRAGON_FIRE, 'INVALID_TARGET_ZONE', `Unknown zone "${targetZoneId}".`);
    }
    if (!s.zones[targetZoneId].has_dragon_bile) {
      this.#reject(
        survivor.id,
        ACTION_TYPES.IGNITE_DRAGON_FIRE,
        'NO_DRAGON_BILE_IN_ZONE',
        `Zone "${targetZoneId}" has no Dragon Bile pool to ignite.`
      );
    }
    const visible = TopologyEngine.getVisibleZones(s, survivor.zone_id);
    if (!visible.includes(targetZoneId)) {
      this.#reject(survivor.id, ACTION_TYPES.IGNITE_DRAGON_FIRE, 'TARGET_NOT_IN_LOS', `Zone "${targetZoneId}" not in LOS.`);
    }
    const dist = this.#computeOpenDistance(survivor.zone_id, targetZoneId);
    if (dist > 1) {
      this.#reject(survivor.id, ACTION_TYPES.IGNITE_DRAGON_FIRE, 'OUT_OF_RANGE', 'IGNITE_DRAGON_FIRE requires Range 0-1.');
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const torchCard = intent.card_instance_id
      ? effectiveHands.find((c) => c.instance_id === intent.card_instance_id && c.id === 'torch')
      : effectiveHands.find((c) => c.id === 'torch');
    if (!torchCard) {
      this.#reject(survivor.id, ACTION_TYPES.IGNITE_DRAGON_FIRE, 'NO_TORCH_IN_HAND', 'Survivor must hold a Torch in hand.');
    }

    // Commit: 0 NOISE, does NOT break Rotten (F-ADJ-23)!
    survivor.ap_remaining -= 1;
    const removedTorch = InventoryManager.removeCard(survivor, torchCard.instance_id);
    if (removedTorch) s.decks.equipment_discard.push(removedTorch);
    this.#removeDragonBilePool(targetZoneId);
    if (!s.dragon_fire_zones_triggered.includes(targetZoneId)) {
      s.dragon_fire_zones_triggered.push(targetZoneId);
    }

    // Kill ALL zombies in targetZoneId (including Abomination & Necromancer, ignoring HP/armor)
    const zombiesInZone = Object.values(s.zombies).filter((z) => z.is_alive && z.zone_id === targetZoneId);
    const killedZombies = [];
    for (const z of zombiesInZone) {
      killedZombies.push(this.#killZombie(z, survivor));
    }

    // Kill ALL alive in-play survivors in targetZoneId (INCLUDING caster at Range 0, F-ADJ-10!)
    const survivorsInZone = Object.values(s.survivors).filter(
      (sv) => sv.is_alive && sv.is_in_play && sv.zone_id === targetZoneId
    );
    const killedSurvivorIds = survivorsInZone.map((sv) => sv.id);

    this.#bus.emit(EVENTS.DRAGON_FIRE_IGNITED, {
      caster_id: survivor.id,
      zone_id: targetZoneId,
      noisy: false,
      killed_zombies: deepClone(killedZombies),
      killed_survivor_ids: [...killedSurvivorIds],
    });

    for (const sv of survivorsInZone) {
      this.#triggerSurvivorDeath(sv, 'DRAGON_FIRE', PHASES.ACT_LOOP);
      if (s.game_over.is_over) break;
    }

    if (this.#questRules) {
      this.#questRules.onDragonFireIgnited(targetZoneId);
    }

    if (!s.game_over.is_over) {
      this.#sm.checkWinLoss({ source: 'IGNITE_DRAGON_FIRE' });
    }
    if (!s.game_over.is_over) {
      this.#drainPostCombatInterrupts();
    }

    return {
      action: ACTION_TYPES.IGNITE_DRAGON_FIRE,
      zone_id: targetZoneId,
      noisy: false,
      killed_zombies: killedZombies,
      killed_survivor_ids: killedSurvivorIds,
      ap_spent: 1,
    };
  }

  // =========================================================================
  // M1-3-12: UNIFIED WOUND ALLOCATION ENTRY (Zombie Attack + Friendly Fire)
  // =========================================================================

  applyZombieAttackWounds({
    zoneId,
    totalWounds,
    isAbomination = false,
    zombieType = null,
    source = 'ZOMBIE_ATTACK',
    callerState = null,
  }) {
    this.#sm.assertNotGameOver('applyZombieAttackWounds');
    const s = this.#state;
    const eligible = Object.values(s.survivors).filter(
      (sv) => sv.is_alive && sv.is_in_play && sv.zone_id === zoneId
    );
    if (eligible.length === 0 || totalWounds <= 0) {
      return { opened: false, eligible_survivor_ids: [] };
    }

    const caller = callerState || s.current_phase;
    s.pending_wound_alloc = {
      mode: 'ZOMBIE_ATTACK',
      zone_id: zoneId,
      total_hits: totalWounds,
      damage_per_hit: 1,
      is_abomination: Boolean(isAbomination),
      ignores_armor: Boolean(isAbomination),
      zombie_type: zombieType || (isAbomination ? 'abomination' : null),
      attacker_id: null,
      eligible_survivor_ids: eligible.map((sv) => sv.id),
      source,
      caller_state: caller,
    };

    const opened = this.#sm.openPendingInput(
      PENDING_INPUT_TYPES.WOUND_ALLOC,
      deepClone(s.pending_wound_alloc),
      caller
    );
    return { opened: true, pending: opened };
  }

  resolveWoundAlloc(response) {
    const s = this.#state;
    const ctx = s.pending_wound_alloc;
    if (!ctx) {
      throw new Error('NO_PENDING_WOUND_ALLOC: No WOUND_ALLOC is active.');
    }

    const allocations = response.allocations;
    if (!allocations || typeof allocations !== 'object') {
      throw new Error('INVALID_WOUND_ALLOC: allocations map is required.');
    }

    const eligibleSet = new Set(ctx.eligible_survivor_ids);
    let sum = 0;
    for (const [svId, count] of Object.entries(allocations)) {
      if (!eligibleSet.has(svId)) {
        throw new Error(
          `WOUND_ALLOC_ILLEGAL_TARGET: Survivor "${svId}" is not an eligible target (shooter excluded in Friendly Fire).`
        );
      }
      if (!Number.isInteger(count) || count < 0) {
        throw new Error(`WOUND_ALLOC_INVALID_COUNT: Invalid count "${count}" for "${svId}".`);
      }
      sum += count;
    }

    if (sum !== ctx.total_hits) {
      throw new Error(
        `WOUND_ALLOC_SUM_MISMATCH: Allocated ${sum} hit(s), must equal exact total ${ctx.total_hits}.`
      );
    }

    const resolved = this.#sm.resolvePendingInput(response);
    s.pending_wound_alloc = null;

    // NEVER apply wounds directly — push each hit survivor into pending_armor_queue -> INT_ARMOR_ROLL!
    for (const [svId, hitCount] of Object.entries(allocations)) {
      if (hitCount <= 0) continue;
      s.pending_armor_queue.push({
        survivor_id: svId,
        mode: ctx.mode,
        hit_count: hitCount,
        remaining_hits: hitCount,
        damage_per_hit: ctx.damage_per_hit,
        is_abomination: ctx.is_abomination,
        ignores_armor: ctx.ignores_armor,
        zombie_type: ctx.zombie_type || null,
        source: ctx.source,
        caller_state: ctx.caller_state,
        dice_rolls: Array.isArray(response.armor_rolls?.[svId]) ? [...response.armor_rolls[svId]] : null,
        reroll_dice: Array.isArray(response.reroll_rolls?.[svId]) ? [...response.reroll_rolls[svId]] : null,
        stage: 'INIT',
        tough_absorbed: 0,
        armor_choice: null,
        armor_roll_bonus: 0,
        rolls: [],
        unblocked_hits: 0,
        remaining_wounds: 0,
        lucky_resolved: false,
        discard_resolved: false,
        discarded_card_ids: [],
        interrupt_pushed: false,
      });
    }

    this.#drainPostCombatInterrupts();
    return resolved;
  }

  // =========================================================================
  // M1-3-06: 4-LAYER DAMAGE MITIGATION PIPELINE & INT_ARMOR_ROLL (PATCH-F02)
  // =========================================================================

  #getArmorProfile(survivor) {
    const bodyArmor =
      survivor.body_slot && typeof survivor.body_slot.armor_value === 'number'
        ? survivor.body_slot.armor_value
        : null;

    // M1-5B #50 Iron Hide: innate 5+ when unarmored, or +1 to Armor dice roll when wearing Armor
    const ironHideMods = this.#skills
      ? this.#skills.getArmorRollModifiers(survivor, bodyArmor !== null)
      : {
          innate_armor_value: bodyArmor === null && survivor.unlocked_skills.includes('iron_hide') ? 5 : null,
          armor_roll_bonus: bodyArmor !== null && survivor.unlocked_skills.includes('iron_hide') ? 1 : 0,
          via_skill: survivor.unlocked_skills.includes('iron_hide') ? 'iron_hide' : null,
        };

    const effectiveBodyArmor = bodyArmor !== null ? bodyArmor : ironHideMods.innate_armor_value;
    const armorRollBonus = ironHideMods.armor_roll_bonus;

    const effectiveHands = InventoryManager.getEffectiveHandCards(survivor);
    const shieldCard = effectiveHands.find(
      (c) =>
        c.id === 'shield' ||
        (c.categories || []).map((x) => String(x).toUpperCase()).includes('SHIELD')
    );
    const shieldValue = shieldCard ? (shieldCard.armor_value ?? 4) : null;

    return {
      bodyArmorValue: effectiveBodyArmor,
      armorRollBonus,
      ironHideActive: Boolean(ironHideMods.via_skill),
      shieldValue,
      hasBothArmorAndShield: effectiveBodyArmor !== null && shieldValue !== null,
    };
  }

  #processNextArmorRoll() {
    const s = this.#state;
    if (s.pending_armor_queue.length === 0 || s.pending_input !== null || s.game_over.is_over) return;

    const entry = s.pending_armor_queue[0];
    const sv = s.survivors[entry.survivor_id];
    if (!sv || !sv.is_alive) {
      s.pending_armor_queue.shift();
      this.#drainPostCombatInterrupts();
      return;
    }

    if (!entry.interrupt_pushed) {
      entry.interrupt_pushed = true;
      this.#sm.pushInterrupt(
        INTERRUPT_TYPES.INT_ARMOR_ROLL,
        {
          survivor_id: sv.id,
          mode: entry.mode,
          hit_count: entry.hit_count,
          damage_per_hit: entry.damage_per_hit,
          is_abomination: entry.is_abomination,
        },
        entry.caller_state
      );
    }

    // LAYER 1: Immunity (#53 Ironclad: Walker) & LAYER 2: Tough
    if (entry.stage === 'INIT') {
      if (
        entry.mode === 'ZOMBIE_ATTACK' &&
        entry.zombie_type === 'walker' &&
        (this.#skills?.isImmuneToZombieType(sv, 'walker') || sv.unlocked_skills.includes('ironclad_walker'))
      ) {
        this.#skills?.emitTriggered(sv.id, 'ironclad_walker', 'DAMAGE_IMMUNITY', {
          zombie_type: 'walker',
          negated_hits: entry.remaining_hits,
        });
        entry.remaining_hits = 0;
        entry.unblocked_hits = 0;
        entry.remaining_wounds = 0;
        entry.stage = 'FINALIZE';
      } else {
        if (
          entry.mode === 'ZOMBIE_ATTACK' &&
          sv.unlocked_skills.includes('tough') &&
          !sv.tough_used_this_phase &&
          entry.remaining_hits > 0
        ) {
          sv.tough_used_this_phase = true;
          entry.remaining_hits -= 1;
          entry.tough_absorbed = 1;
          this.#skills?.emitTriggered(sv.id, 'tough', 'DAMAGE_MITIGATION', { wounds_ignored: 1 });
        }
        entry.stage = 'ARMOR';
      }
    }

    // LAYER 3: Armor / Shield Roll (skipped for Abomination / ignores_armor)
    if (entry.stage === 'ARMOR') {
      if (entry.ignores_armor || entry.is_abomination || entry.remaining_hits <= 0) {
        entry.unblocked_hits = entry.remaining_hits;
        entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
        entry.stage = 'DISCARD_CHECK';
      } else {
        const armorProf = this.#getArmorProfile(sv);
        if (armorProf.bodyArmorValue === null && armorProf.shieldValue === null) {
          entry.unblocked_hits = entry.remaining_hits;
          entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
          entry.stage = 'DISCARD_CHECK';
        } else if (armorProf.hasBothArmorAndShield && !entry.armor_choice) {
          // Pause for player 2-way choice: Body Armor + Reroll OR Shield Value without Reroll
          this.#sm.openPendingInput(
            PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
            {
              stage: 'SHIELD_MODE',
              survivor_id: sv.id,
              mode: entry.mode,
              hit_count: entry.remaining_hits,
              damage_per_hit: entry.damage_per_hit,
              body_armor_value: armorProf.bodyArmorValue,
              armor_roll_bonus: armorProf.armorRollBonus,
              shield_value: armorProf.shieldValue,
              options: ['BODY_ARMOR_WITH_REROLL', 'SHIELD_VALUE_NO_REROLL'],
            },
            entry.caller_state
          );
          return;
        } else {
          const useShieldValueOnly =
            entry.armor_choice === 'SHIELD_VALUE_NO_REROLL' ||
            (armorProf.bodyArmorValue === null && armorProf.shieldValue !== null);
          const saveTarget = useShieldValueOnly ? armorProf.shieldValue : armorProf.bodyArmorValue;
          const rollBonus = useShieldValueOnly ? 0 : armorProf.armorRollBonus;
          const hasShieldReroll = entry.armor_choice === 'BODY_ARMOR_WITH_REROLL';

          if (!useShieldValueOnly && armorProf.ironHideActive && this.#skills) {
            this.#skills.emitTriggered(sv.id, 'iron_hide', 'ARMOR_MITIGATION', {
              save_target: saveTarget,
              armor_roll_bonus: rollBonus,
            });
          }

          // PATCH-F02 Dual-Mode: roll exactly remaining_hits dice (1 die per hit!)
          const rawRolls = this.#rollDice(entry.remaining_hits, entry.dice_rolls);
          let rolls = rawRolls.map((r) => Math.min(6, r + rollBonus));
          let failedIndices = rolls.map((r, i) => (r < saveTarget ? i : -1)).filter((i) => i !== -1);

          if (hasShieldReroll && failedIndices.length > 0) {
            if (entry.interactive_reroll === true && !entry.shield_reroll_resolved) {
              entry.rolls = [...rolls];
              entry.initial_rolls = [...rolls];
              entry.save_target = saveTarget;
              entry.armor_roll_bonus = rollBonus;
              entry.failed_indices = [...failedIndices];
              entry.unblocked_hits = failedIndices.length;
              entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
              entry.stage = 'SHIELD_REROLL_WAIT';
              this.#sm.openPendingInput(
                PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
                {
                  stage: 'SHIELD_REROLL',
                  survivor_id: sv.id,
                  current_rolls: [...rolls],
                  save_target: saveTarget,
                  failed_indices: [...failedIndices],
                  unblocked_hits: failedIndices.length,
                  damage_per_hit: entry.damage_per_hit,
                },
                entry.caller_state
              );
              return;
            }
            const rerolls = this.#rollDice(failedIndices.length, entry.reroll_dice);
            failedIndices.forEach((idx, rIdx) => {
              rolls[idx] = Math.min(6, rerolls[rIdx] + rollBonus);
            });
            failedIndices = rolls.map((r, i) => (r < saveTarget ? i : -1)).filter((i) => i !== -1);
          }

          entry.rolls = rolls;
          entry.save_target = saveTarget;
          entry.armor_roll_bonus = rollBonus;
          entry.unblocked_hits = failedIndices.length;
          entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
          entry.stage = 'LUCKY_CHECK';
        }
      }
    }

    // Optional Lucky reroll
    if (entry.stage === 'LUCKY_CHECK') {
      if (
        entry.unblocked_hits > 0 &&
        sv.unlocked_skills.includes('lucky') &&
        !entry.lucky_resolved
      ) {
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
          {
            stage: 'LUCKY_REROLL',
            survivor_id: sv.id,
            current_rolls: [...entry.rolls],
            save_target: entry.save_target,
            unblocked_hits: entry.unblocked_hits,
          },
          entry.caller_state
        );
        return;
      }
      entry.stage = 'DISCARD_CHECK';
    }

    // LAYER 4: Is that all you've got? (Manual equipment discard to negate remaining wounds!)
    if (entry.stage === 'DISCARD_CHECK') {
      const ownedCards = InventoryManager.getAllCards(sv);
      if (
        entry.remaining_wounds > 0 &&
        sv.unlocked_skills.includes('is_that_all_youve_got') &&
        ownedCards.length > 0 &&
        !entry.discard_resolved
      ) {
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
          {
            stage: 'DISCARD_EQUIP_FOR_WOUNDS',
            survivor_id: sv.id,
            remaining_wounds: entry.remaining_wounds,
            available_card_ids: ownedCards.map((c) => c.instance_id),
          },
          entry.caller_state
        );
        return;
      }
      entry.stage = 'FINALIZE';
    }

    // FINALIZE: Emit armor:roll_resolved, apply remaining wounds, check death, pop INT_ARMOR_ROLL
    s.pending_armor_queue.shift();
    sv.wounds += entry.remaining_wounds;

    this.#bus.emit(EVENTS.ARMOR_ROLL_RESOLVED, {
      survivor_id: sv.id,
      mode: entry.mode,
      hit_count: entry.hit_count,
      damage_per_hit: entry.damage_per_hit,
      tough_absorbed: entry.tough_absorbed,
      armor_choice: entry.armor_choice,
      save_target: entry.save_target ?? null,
      rolls: entry.rolls,
      unblocked_hits: entry.unblocked_hits,
      discarded_card_ids: entry.discarded_card_ids,
      final_wounds_applied: entry.remaining_wounds,
      total_survivor_wounds: sv.wounds,
    });

    if (sv.wounds >= SURVIVOR_MAX_WOUNDS) {
      this.#triggerSurvivorDeath(sv, entry.source, entry.caller_state);
    }

    if (!s.game_over.is_over && s.interrupt_stack.length > 0) {
      const top = s.interrupt_stack[s.interrupt_stack.length - 1];
      if (top.type === INTERRUPT_TYPES.INT_ARMOR_ROLL) {
        this.#sm.popInterrupt();
      }
    }

    if (!s.game_over.is_over) {
      this.#drainPostCombatInterrupts();
    }
  }

  resolveArmorDefenseChoice(response) {
    const s = this.#state;
    const entry = s.pending_armor_queue[0];
    if (!entry) {
      throw new Error('NO_PENDING_ARMOR_ROLL: No active armor roll awaiting decision.');
    }
    const sv = s.survivors[entry.survivor_id];
    const pendingStage = s.pending_input?.payload?.stage;

    if (pendingStage === 'SHIELD_MODE') {
      const choice = response.choice;
      if (choice !== 'BODY_ARMOR_WITH_REROLL' && choice !== 'SHIELD_VALUE_NO_REROLL') {
        throw new Error(`INVALID_ARMOR_CHOICE: Expected BODY_ARMOR_WITH_REROLL or SHIELD_VALUE_NO_REROLL.`);
      }
      entry.armor_choice = choice;
      if (response.interactive_reroll === true) entry.interactive_reroll = true;
      if (Array.isArray(response.dice_rolls)) entry.dice_rolls = [...response.dice_rolls];
      if (Array.isArray(response.reroll_dice)) entry.reroll_dice = [...response.reroll_dice];
    } else if (pendingStage === 'SHIELD_REROLL') {
      entry.shield_reroll_resolved = true;
      if (response.use_shield_reroll) {
        const bonus = entry.armor_roll_bonus || 0;
        const failed = Array.isArray(entry.failed_indices) ? entry.failed_indices : [];
        const rerolls = this.#rollDice(failed.length, response.dice_rolls);
        const nextRolls = [...(entry.rolls || [])];
        failed.forEach((idx, rIdx) => {
          nextRolls[idx] = Math.min(6, rerolls[rIdx] + bonus);
        });
        entry.rolls = nextRolls;
        entry.unblocked_hits = nextRolls.filter((r) => r < entry.save_target).length;
        entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
      }
      entry.stage = 'LUCKY_CHECK';
    } else if (pendingStage === 'LUCKY_REROLL') {
      entry.lucky_resolved = true;
      if (response.use_lucky) {
        const bonus = entry.armor_roll_bonus || 0;
        const newRolls = this.#rollDice(entry.rolls.length, response.dice_rolls).map((r) => Math.min(6, r + bonus));
        entry.rolls = newRolls;
        entry.unblocked_hits = newRolls.filter((r) => r < entry.save_target).length;
        entry.remaining_wounds = entry.unblocked_hits * entry.damage_per_hit;
        this.#skills?.emitTriggered(sv.id, 'lucky', 'ARMOR_REROLL', { new_rolls: newRolls });
      }
      entry.stage = 'DISCARD_CHECK';
    } else if (pendingStage === 'DISCARD_EQUIP_FOR_WOUNDS') {
      const discardIds = Array.isArray(response.discard_instance_ids) ? response.discard_instance_ids : [];
      if (discardIds.length > entry.remaining_wounds) {
        throw new Error(
          `TOO_MANY_DISCARDS: Cannot discard ${discardIds.length} cards for ${entry.remaining_wounds} wounds.`
        );
      }
      if (new Set(discardIds).size !== discardIds.length) {
        throw new Error(
          'DUPLICATE_DISCARD_CARD: Duplicate card instance_id is not allowed in DISCARD_EQUIP_FOR_WOUNDS.'
        );
      }
      for (const cid of discardIds) {
        if (!InventoryManager.findCard(sv, cid)) {
          throw new Error(`CARD_NOT_OWNED: Survivor "${sv.id}" does not own card "${cid}".`);
        }
      }

      // All validations passed: now commit state mutations atomically
      entry.discard_resolved = true;
      for (const cid of discardIds) {
        const removed = InventoryManager.removeCard(sv, cid);
        if (removed) {
          s.decks.equipment_discard.push(removed);
          entry.discarded_card_ids.push(cid);
          entry.remaining_wounds = Math.max(0, entry.remaining_wounds - 1);
        }
      }
      if (entry.discarded_card_ids.length > 0) {
        this.#skills?.emitTriggered(sv.id, 'is_that_all_youve_got', 'DISCARD_FOR_WOUNDS', {
          discarded_count: entry.discarded_card_ids.length,
        });
      }
      this.#bus.emit(EVENTS.INVENTORY_UPDATED, InventoryManager.getDashboard(sv));
      entry.stage = 'FINALIZE';
    }

    const resolved = this.#sm.resolvePendingInput(response);
    this.#processNextArmorRoll();
    return resolved;
  }

  // =========================================================================
  // M1-3-09: XP 7 / 19 / 43 LEVEL-UP & LEVEL_UP_CHOICE (Multi-Threshold Safe)
  // =========================================================================

  /**
   * Unified XP award pipeline shared by Combat kills and TAKE_OBJECTIVE.
   */
  awardXp(survivor, amount, { drainInterrupts = false } = {}) {
    const prevXp = survivor ? survivor.xp : 0;
    const prevLevel = survivor ? survivor.danger_level : DANGER_LEVELS.BLUE;
    this.#awardXp(survivor, amount);
    if (drainInterrupts) {
      this.#drainPostCombatInterrupts();
    }
    return {
      prev_xp: prevXp,
      new_xp: survivor ? survivor.xp : prevXp,
      prev_level: prevLevel,
      next_level: survivor ? survivor.danger_level : prevLevel,
      leveled_up_to: survivor && survivor.danger_level !== prevLevel ? survivor.danger_level : null,
    };
  }

  drainPostCombatInterrupts() {
    return this.#drainPostCombatInterrupts();
  }

  #awardXp(survivor, amount) {
    if (!survivor || amount <= 0) return;
    const s = this.#state;
    const prevXp = survivor.xp;
    survivor.xp += amount;

    // 7 XP (YELLOW): immediate +1 AP & unlock Yellow skill
    if (prevXp < DANGER_LEVEL_THRESHOLDS.YELLOW && survivor.xp >= DANGER_LEVEL_THRESHOLDS.YELLOW) {
      const yellowSkill = survivor.skills_tree?.yellow?.[0] || 'plus_1_action';
      if (yellowSkill && !survivor.unlocked_skills.includes(yellowSkill)) {
        survivor.unlocked_skills.push(yellowSkill);
      }
      if (this.#skills) {
        this.#skills.onSkillUnlocked(survivor, yellowSkill);
      } else {
        survivor.base_ap = BASE_AP_BY_DANGER.YELLOW;
        survivor.ap_remaining += 1;
      }
      this.#bus.emit(EVENTS.SURVIVOR_LEVELED_UP, {
        survivor_id: survivor.id,
        tier: DANGER_LEVELS.YELLOW,
        xp: survivor.xp,
        unlocked_skill: yellowSkill,
      });
    }

    // 19 XP (ORANGE): enqueue 2-choose-1 LEVEL_UP_CHOICE
    if (prevXp < DANGER_LEVEL_THRESHOLDS.ORANGE && survivor.xp >= DANGER_LEVEL_THRESHOLDS.ORANGE) {
      s.pending_level_up_queue.push({
        survivor_id: survivor.id,
        tier: DANGER_LEVELS.ORANGE,
        options: [...(survivor.skills_tree?.orange || [])],
        caller_state: s.current_phase,
      });
    }

    // 43 XP (RED): enqueue 3-choose-1 LEVEL_UP_CHOICE (F-ADJ-12: >43 overflows, ultrared_enabled=false)
    if (prevXp < DANGER_LEVEL_THRESHOLDS.RED && survivor.xp >= DANGER_LEVEL_THRESHOLDS.RED) {
      s.pending_level_up_queue.push({
        survivor_id: survivor.id,
        tier: DANGER_LEVELS.RED,
        options: [...(survivor.skills_tree?.red || [])],
        caller_state: s.current_phase,
      });
    }

    this.#gameState.recomputeTeamDangerLevel();
  }

  #processNextLevelUp() {
    const s = this.#state;
    if (s.pending_level_up_queue.length === 0 || s.pending_input !== null || s.game_over.is_over) return;

    const item = s.pending_level_up_queue[0];
    const sv = s.survivors[item.survivor_id];
    if (!sv || !sv.is_alive) {
      s.pending_level_up_queue.shift();
      this.#drainPostCombatInterrupts();
      return;
    }

    this.#sm.pushInterrupt(
      INTERRUPT_TYPES.INT_XP_LEVEL_UP,
      { survivor_id: sv.id, tier: item.tier, options: [...item.options] },
      item.caller_state
    );
    this.#sm.openPendingInput(
      PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
      { survivor_id: sv.id, tier: item.tier, options: [...item.options] },
      item.caller_state
    );
  }

  resolveLevelUpChoice(response) {
    const s = this.#state;
    const item = s.pending_level_up_queue[0];
    if (!item) {
      throw new Error('NO_PENDING_LEVEL_UP: No level-up choice is pending.');
    }
    const skillId = response.skill_id;
    if (!item.options.includes(skillId)) {
      throw new Error(
        `INVALID_LEVEL_UP_SKILL: Skill "${skillId}" is not in ${item.tier} options (${item.options.join(', ')}).`
      );
    }

    const sv = s.survivors[item.survivor_id];
    if (!sv.unlocked_skills.includes(skillId)) {
      sv.unlocked_skills.push(skillId);
    }
    if (this.#skills) {
      this.#skills.onSkillUnlocked(sv, skillId);
    }
    s.pending_level_up_queue.shift();

    const resolved = this.#sm.resolvePendingInput(response);
    this.#bus.emit(EVENTS.SURVIVOR_LEVELED_UP, {
      survivor_id: sv.id,
      tier: item.tier,
      xp: sv.xp,
      unlocked_skill: skillId,
    });

    if (!s.game_over.is_over && s.interrupt_stack.length > 0) {
      const top = s.interrupt_stack[s.interrupt_stack.length - 1];
      if (top.type === INTERRUPT_TYPES.INT_XP_LEVEL_UP) {
        this.#sm.popInterrupt();
      }
    }

    if (!s.game_over.is_over) {
      this.#drainPostCombatInterrupts();
    }
    return resolved;
  }

  // =========================================================================
  // M1-3-10: INT_SURVIVOR_DEATH (Never jumps from Zombie Phase to Players Phase!)
  // =========================================================================

  #triggerSurvivorDeath(survivor, reason, callerState) {
    const s = this.#state;
    if (!survivor.is_alive) return;

    this.#sm.pushInterrupt(
      INTERRUPT_TYPES.INT_SURVIVOR_DEATH,
      { survivor_id: survivor.id, reason },
      callerState
    );

    survivor.is_alive = false;
    survivor.is_in_play = false;
    survivor.zone_id = null;

    // Discard all 8-slot equipment cards into equipment_discard
    const dropped = InventoryManager.getAllCards(survivor);
    survivor.hand_slots = [];
    survivor.body_slot = null;
    survivor.backpack_slots = [];
    for (const c of dropped) {
      s.decks.equipment_discard.push(c);
    }

    this.#gameState.recomputeTeamDangerLevel();

    this.#bus.emit(EVENTS.SURVIVOR_DIED, {
      survivor_id: survivor.id,
      reason,
      discarded_count: dropped.length,
      team_max_danger_level: s.team_max_danger_level,
    });

    // Pop INT_SURVIVOR_DEATH -> runs CHECK_WIN_LOSS and returns to exact caller_state
    this.#sm.popInterrupt();
  }

  // =========================================================================
  // M1-3-11: NECRO_REMOVE (Necromancer Killed Hook)
  // =========================================================================

  #processNextNecroRemove() {
    const s = this.#state;
    if (s.pending_necro_remove_count <= 0 || s.pending_input !== null || s.game_over.is_over) return;
    if (s.active_spawn_tokens.length === 0) {
      s.pending_necro_remove_count = 0;
      return;
    }

    this.#sm.pushInterrupt(
      INTERRUPT_TYPES.INT_NECROMANCER_EVENT,
      { event: 'NECROMANCER_KILLED' },
      s.current_phase
    );
    this.#sm.openPendingInput(
      PENDING_INPUT_TYPES.NECRO_REMOVE,
      {
        event: 'NECROMANCER_KILLED',
        available_spawn_tokens: deepClone(s.active_spawn_tokens),
      },
      s.current_phase
    );
  }

  resolveNecroRemove(response) {
    const s = this.#state;
    const tokenId = response.token_id;
    const idx = s.active_spawn_tokens.findIndex((t) => t.token_id === tokenId);
    if (idx === -1) {
      throw new Error(`INVALID_SPAWN_TOKEN: Spawn token "${tokenId}" does not exist on the board.`);
    }

    const [removed] = s.active_spawn_tokens.splice(idx, 1);

    this.#bus.emit(EVENTS.SPAWN_TOKEN_REMOVED, {
      token_id: removed.token_id,
      zone_id: removed.zone_id,
      was_necromancer_token: Boolean(removed.is_necromancer_token),
      remaining_active_count: s.active_spawn_tokens.filter((t) => t.is_active === true).length,
    });

    // If a Necromancer spawn token remains on the board, flip it to standard red token
    for (const t of s.active_spawn_tokens) {
      if (t.is_necromancer_token) {
        t.is_necromancer_token = false;
        t.color = 'red';
      }
    }

    s.pending_necro_remove_count = Math.max(0, s.pending_necro_remove_count - 1);
    const resolved = this.#sm.resolvePendingInput(response);

    if (!s.game_over.is_over && s.interrupt_stack.length > 0) {
      const top = s.interrupt_stack[s.interrupt_stack.length - 1];
      if (top.type === INTERRUPT_TYPES.INT_NECROMANCER_EVENT) {
        this.#sm.popInterrupt();
      }
    }

    if (!s.game_over.is_over) {
      this.#drainPostCombatInterrupts();
    }
    return { ...resolved, removed_token: removed };
  }

  // =========================================================================
  // COMBAT_TACTIC_CHOICE RESOLVER (Priority 2 / Dragon Bile 4-Pool Limit)
  // =========================================================================

  resolveCombatTacticChoice(response) {
    const s = this.#state;
    const ctx = s.pending_combat_context;
    if (!ctx) {
      return this.#sm.resolvePendingInput(response);
    }

    if (ctx.type === 'ATTACK_REROLL') {
      const choice = response?.reroll_choice;
      if (choice !== 'KEEP' && choice !== 'AMMO_REROLL' && choice !== 'LUCKY_REROLL') {
        throw new Error(
          `INVALID_REROLL_CHOICE: Expected "KEEP", "AMMO_REROLL", or "LUCKY_REROLL", got "${choice}".`
        );
      }
      if (choice === 'AMMO_REROLL') {
        if (!ctx.eligible_ammo_equip || ctx.ammo_reroll_used) {
          throw new Error('AMMO_REROLL_UNAVAILABLE: No unused ammo reroll equipment available.');
        }
        const newRaw = this.#rollDice(ctx.total_dice, response.dice_rolls, 0);
        ctx.current_rolls = [...newRaw];
        ctx.ammo_reroll_used = true;
        ctx.ammo_reroll_equipment_id = ctx.eligible_ammo_equip;
      } else if (choice === 'LUCKY_REROLL') {
        if (!ctx.has_lucky || ctx.lucky_reroll_used) {
          throw new Error('LUCKY_REROLL_UNAVAILABLE: Lucky attack reroll is unavailable or already used.');
        }
        const newRaw = this.#rollDice(ctx.total_dice, response.dice_rolls, 0);
        ctx.current_rolls = [...newRaw];
        ctx.lucky_reroll_used = true;
        this.#skills?.emitTriggered(ctx.survivor_id, 'lucky', 'COMBAT_ATTACK_REROLL', {
          action_type: ctx.action_type,
          rerolled_dice: [...newRaw],
        });
      }

      const resolved = this.#sm.resolvePendingInput(response);
      const canStillAmmo = Boolean(ctx.eligible_ammo_equip && !ctx.ammo_reroll_used);
      const canStillLucky = Boolean(ctx.has_lucky && !ctx.lucky_reroll_used);

      if (choice !== 'KEEP' && (canStillAmmo || canStillLucky)) {
        const previewRolls = ctx.current_rolls.map((r) => Math.min(6, r + (ctx.roll_bonus || 0)));
        const currentHits = previewRolls.filter((r) => r >= ctx.accuracy).length;
        this.#sm.openPendingInput(
          PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
          {
            subtype: 'ATTACK_REROLL_CHOICE',
            survivor_id: ctx.survivor_id,
            target_zone_id: ctx.target_zone_id,
            action_type: ctx.action_type,
            weapon_ids: [...ctx.weapon_ids],
            initial_rolls: [...ctx.initial_rolls],
            current_rolls: [...ctx.current_rolls],
            accuracy: ctx.accuracy,
            roll_bonus: ctx.roll_bonus || 0,
            current_hits: currentHits,
            eligible_ammo_equip: ctx.eligible_ammo_equip,
            has_lucky: ctx.has_lucky,
            ammo_reroll_used: ctx.ammo_reroll_used,
            lucky_reroll_used: ctx.lucky_reroll_used,
          },
          s.current_phase
        );
        return {
          ...resolved,
          paused: true,
          pending_type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
          subtype: 'ATTACK_REROLL_CHOICE',
          current_rolls: [...ctx.current_rolls],
        };
      }

      const savedCtx = ctx;
      s.pending_combat_context = null;
      const combatRes = this.#finalizeAttackFromContext(savedCtx, response.explode_dice || null);
      return { ...resolved, combat: combatRes };
    }

    if (ctx.type === 'RANGED_COMBAT') {
      const pref = response.target_type;
      if (pref !== 'fatty' && pref !== 'abomination') {
        throw new Error(`INVALID_PRIORITY_CHOICE: Expected "fatty" or "abomination", got "${pref}".`);
      }
      ctx.priority_2_preference = pref;
      const resolved = this.#sm.resolvePendingInput(response);
      const cont = this.#continueRangedCombat();
      return { ...resolved, combat: cont };
    }

    if (ctx.type === 'DRAGON_BILE_POOL_LIMIT') {
      const oldZoneId = response.relocate_from_zone_id;
      if (!s.dragon_bile_zones.includes(oldZoneId)) {
        throw new Error(`INVALID_RELOCATE_ZONE: Zone "${oldZoneId}" has no Dragon Bile pool.`);
      }
      const sv = s.survivors[ctx.survivor_id];
      const cardId = ctx.card_instance_id;
      const targetZoneId = ctx.target_zone_id;
      s.pending_combat_context = null;
      const resolved = this.#sm.resolvePendingInput(response);
      this.#removeDragonBilePool(oldZoneId);
      const placed = this.#commitDragonBilePlacement(sv, cardId, targetZoneId);
      return { ...resolved, dragon_bile: placed };
    }

    return this.#sm.resolvePendingInput(response);
  }

  #drainPostCombatInterrupts() {
    const s = this.#state;
    if (s.game_over.is_over || s.pending_input !== null) return;

    if (s.pending_armor_queue.length > 0) {
      this.#processNextArmorRoll();
      return;
    }
    if (s.pending_level_up_queue.length > 0) {
      this.#processNextLevelUp();
      return;
    }
    if (s.pending_necro_remove_count > 0) {
      this.#processNextNecroRemove();
      return;
    }

    // If the currently active survivor died during ACT_LOOP (e.g. Range 0 Dragon Fire), end activation cleanly
    if (
      s.current_phase === PHASES.ACT_LOOP &&
      s.active_survivor_id &&
      s.survivors[s.active_survivor_id] &&
      !s.survivors[s.active_survivor_id].is_alive
    ) {
      this.#sm.endSurvivorActivation();
    }
  }

  // =========================================================================
  // M1-3-14: getCombatPreview(survivorId, { weaponInstanceIds, targetZoneId })
  // =========================================================================

  getCombatPreview(
    survivorId,
    { weaponInstanceIds, targetZoneId, mode = null, useBarbarian = false, useIronRain = false } = {}
  ) {
    const s = this.#state;
    const sv = s.survivors[survivorId];
    if (!sv) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" not found.`);
    }

    const effectiveHands = InventoryManager.getEffectiveHandCards(sv);
    const chosenCards = Array.isArray(weaponInstanceIds) && weaponInstanceIds.length > 0
      ? weaponInstanceIds.map((id) => effectiveHands.find((c) => c.instance_id === id)).filter(Boolean)
      : effectiveHands.slice(0, 1);

    const firstCard = chosenCards[0] || null;
    const resolvedMode =
      mode ||
      firstCard?.profiles?.[0]?.mode ||
      null;

    const actionType =
      resolvedMode === 'melee'
        ? ACTION_TYPES.ATTACK_MELEE
        : resolvedMode === 'ranged'
          ? ACTION_TYPES.ATTACK_RANGED
          : resolvedMode === 'magic'
            ? ACTION_TYPES.ATTACK_MAGIC
            : null;

    const targetZ = targetZoneId ?? sv.zone_id;
    let canAttack = true;
    let blockReason = null;
    let setup = null;

    if (!actionType) {
      canAttack = false;
      blockReason = 'NO_COMPATIBLE_WEAPON';
    } else {
      try {
        setup = this.#validateAttackSetup(
          sv,
          actionType,
          {
            weapon_instance_ids: chosenCards.map((c) => c.instance_id),
            target_zone_id: targetZ,
            use_barbarian: Boolean(useBarbarian),
            use_iron_rain: Boolean(useIronRain),
          },
          { silent: true }
        );
      } catch (err) {
        canAttack = false;
        blockReason = err.code || err.message.split(':')[0];
      }
    }

    const otherSurvivors = Object.values(s.survivors)
      .filter(
        (o) =>
          o.is_alive &&
          o.is_in_play &&
          o.zone_id === targetZ &&
          o.id !== sv.id &&
          !(this.#skills?.isImmuneToFriendlyFire(o))
      )
      .map((o) => o.id);

    const zombiesInZone = Object.values(s.zombies).filter((z) => z.is_alive && z.zone_id === targetZ);
    const priorityTiers = {
      1: zombiesInZone.filter((z) => ZOMBIE_STATS[z.type].priority === 1).map((z) => ({ id: z.id, type: z.type })),
      2: zombiesInZone.filter((z) => ZOMBIE_STATS[z.type].priority === 2).map((z) => ({ id: z.id, type: z.type })),
      3: zombiesInZone.filter((z) => ZOMBIE_STATS[z.type].priority === 3).map((z) => ({ id: z.id, type: z.type })),
      4: zombiesInZone.filter((z) => ZOMBIE_STATS[z.type].priority === 4).map((z) => ({ id: z.id, type: z.type })),
    };

    const pointBlankRange0 = Boolean(setup?.mods?.point_blank_range0_active);
    const exemptFF = Boolean(setup?.mods?.exempt_friendly_fire);
    const willFriendlyFire = Boolean(
      (resolvedMode === 'ranged' || resolvedMode === 'magic') &&
      !pointBlankRange0 &&
      !exemptFF &&
      otherSurvivors.length > 0
    );
    const rerollEquipId = this.#findAmmoRerollEquipment(
      sv,
      setup ? setup.mode : resolvedMode,
      setup ? setup.selectedWeapons : chosenCards
    );

    return deepClone({
      survivor_id: survivorId,
      target_zone_id: targetZ,
      can_attack: canAttack,
      block_reason: blockReason,
      attack_mode: resolvedMode,
      ap_cost: setup ? setup.costPlan.ap_cost : 1,
      free_skill_id: setup ? setup.costPlan.skill_id : null,
      total_dice: setup ? setup.totalDice : 0,
      roll_bonus: setup ? setup.mods.roll_bonus : 0,
      accuracy: setup ? setup.profile.accuracy : null,
      damage: setup ? setup.effectiveDamage : 0,
      max_range: setup ? setup.profile.range_max + setup.mods.max_range_bonus : null,
      is_noisy: setup ? Boolean(setup.profile.noisy) : false,
      requires_reload: setup ? Boolean(setup.profile.reload) : false,
      can_reroll_via_equipment: Boolean(rerollEquipId),
      reroll_equipment_id: rerollEquipId,
      point_blank_range0: pointBlankRange0,
      barbarian_active: Boolean(setup?.mods?.barbarian_active),
      iron_rain_active: Boolean(setup?.mods?.iron_rain_active),
      super_strength_active: Boolean(setup?.mods?.super_strength_active),
      free_target_selection: Boolean(setup?.mods?.free_target_selection),
      reaper_skill: setup ? setup.mods.reaper_skill : null,
      explode_skills: setup ? setup.mods.explode_skills : [],
      active_modifier_skills: setup ? setup.mods.active_modifier_skills : [],
      will_trigger_friendly_fire: willFriendlyFire,
      friendly_fire_targets: willFriendlyFire ? otherSurvivors : [],
      priority_tiers: priorityTiers,
    });
  }
}

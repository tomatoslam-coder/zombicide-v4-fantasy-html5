/**
 * GameEngine.js — Sole Public Entry Point & UI Plug Facade
 * Exposes ONLY:
 *   1. Public Intents (boot, retryBoot, startQuest, resolvePendingInput, activateSurvivor, ...)
 *   2. EventBus subscription (on, off, once)
 *   3. Read-Only Deep-Copy Queries (getSnapshot, getQuestList, getLegalMoves, getVisibleZones, ...)
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  APP_STATES,
  BACKPACK_SLOTS_MAX,
  EVENTS,
  HAND_SLOTS_MAX,
  PENDING_INPUT_TYPES,
  PHASES,
  RULE_PRIORITY,
  RULE_PRIORITY_ORDER,
  SURVIVOR_COUNT_MAX,
  SURVIVOR_COUNT_MIN,
  resolveRulePriority,
} from './Constants.js';
import { ActionEngine } from './ActionEngine.js';
import { CombatEngine } from './CombatEngine.js';
import { auditStrictHookRegistries, validateAllDatasets } from './DataValidator.js';
import { EventBus } from './EventBus.js';
import { GameState, createSurvivorState, deepClone } from './GameState.js';
import { InventoryManager } from './InventoryManager.js';
import { QuestRulesEngine } from './QuestRulesEngine.js';
import { SkillEngine } from './SkillEngine.js';
import { StateMachine } from './StateMachine.js';
import { TopologyEngine } from './TopologyEngine.js';
import { ZombieEngine } from './ZombieEngine.js';

function createSeededRandom(seed) {
  let a = (seed >>> 0) || 0x6d2b79f5;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class GameEngine {
  #bus;
  #gameState;
  #skills;
  #sm;
  #questRules;
  #combat;
  #actions;
  #zombies;
  #datasets = null;
  #rng = Math.random;

  constructor() {
    this.#bus = new EventBus();
    this.#gameState = new GameState();
    this.#skills = new SkillEngine(this.#gameState, this.#bus);
    this.#sm = new StateMachine(this.#gameState, this.#bus, this.#skills);
    this.#questRules = new QuestRulesEngine(this.#gameState, this.#bus, this.#sm, () => this.#rng);
    this.#sm.setQuestRulesEngine(this.#questRules);
    this.#combat = new CombatEngine(this.#gameState, this.#bus, this.#sm, () => this.#rng, this.#skills);
    this.#combat.setQuestRulesEngine(this.#questRules);
    this.#actions = new ActionEngine(this.#gameState, this.#bus, this.#sm, () => this.#rng, this.#combat, this.#skills);
    this.#actions.setQuestRulesEngine(this.#questRules);
    this.#zombies = new ZombieEngine(this.#gameState, this.#bus, this.#sm, this.#combat, () => this.#rng, this.#skills);
    this.#actions.setZombieEngine(this.#zombies);
  }

  // =========================================================================
  // 1. EVENT BUS PLUG
  // =========================================================================

  on(event, fn) {
    return this.#bus.on(event, fn);
  }

  off(event, fn) {
    this.#bus.off(event, fn);
  }

  once(event, fn) {
    return this.#bus.once(event, fn);
  }

  // =========================================================================
  // 2. BOOT & ERROR HANDLING (APP_BOOT / APP_ERROR)
  // =========================================================================

  /**
   * Boot the engine with the 5 Fantasy JSON datasets.
   * Performs full schema, card count, and cross-reference validation.
   * On any error, locks into APP_ERROR and refuses to enter APP_TITLE.
   */
  boot(datasets) {
    const s = this.#gameState.raw;
    const validation = validateAllDatasets(datasets);

    if (!validation.valid) {
      this.#datasets = null;
      s.app_state = APP_STATES.APP_ERROR;
      s.boot_errors = deepClone(validation.errors);
      this.#bus.emit(EVENTS.APP_BOOT_ERROR, {
        app_state: APP_STATES.APP_ERROR,
        errors: deepClone(validation.errors),
      });
      return { ok: false, errors: deepClone(validation.errors) };
    }

    // M1-6 Part A4: Fail-fast Reverse Data-to-Code Strict Hook Registry Audit
    const hookAudit = auditStrictHookRegistries(datasets);
    if (!hookAudit.valid) {
      this.#datasets = null;
      s.app_state = APP_STATES.APP_ERROR;
      s.boot_errors = deepClone(hookAudit.errors);
      this.#bus.emit(EVENTS.APP_BOOT_ERROR, {
        app_state: APP_STATES.APP_ERROR,
        errors: deepClone(hookAudit.errors),
      });
      const details = hookAudit.errors.map((e) => `${e.code}: ${e.message}`).join('; ');
      throw new Error(`[BOOT_HOOK_AUDIT_FAILED] ${details}`);
    }

    this.#datasets = deepClone(datasets);
    s.app_state = APP_STATES.APP_TITLE;
    s.boot_errors = [];
    this.#bus.emit(EVENTS.APP_BOOT_READY, {
      app_state: APP_STATES.APP_TITLE,
      summary: {
        tile_count: Object.keys(this.#datasets.tiles.tiles).length,
        equipment_types: this.#datasets.equipment.items.length,
        spawn_cards: this.#datasets.spawn.cards.length,
        official_survivors: this.#datasets.survivors.survivors.length,
        custom_survivor_slots: this.#datasets.survivors.custom_slots.length,
        quest_count: this.#datasets.quests.quests.length,
        hook_audit: hookAudit.summary,
      },
    });
    return { ok: true, errors: [], hook_audit: hookAudit.summary };
  }

  retryBoot(datasets) {
    return this.boot(datasets);
  }

  #assertBooted() {
    const s = this.#gameState.raw;
    if (!this.#datasets || s.app_state === APP_STATES.APP_ERROR || s.app_state === APP_STATES.APP_BOOT) {
      throw new Error(
        `ENGINE_NOT_BOOTED: Engine is in "${s.app_state}" and cannot start a quest until boot() succeeds.`
      );
    }
  }

  // =========================================================================
  // 3. QUEST SETUP & START_EQUIP_ALLOC (F_STATE_00)
  // =========================================================================

  /**
   * Initialize a Quest (F_STATE_00_SETUP):
   * - Validates survivor count honoring F-ADJ-26 (Quest Special Rules > Core 2..6).
   * - Builds rotated/stitched topology, doors, vaults, objectives, spawn tokens, initial zombies.
   * - Applies quest deck_modifications (Q00, Q08, Q10, etc.).
   * - Separates 6 grey-back starting cards & 2 blue-back Vault Artifacts.
   * - Opens PENDING_INPUT (START_EQUIP_ALLOC); keeps start_equip_allocated = false until resolved.
   */
  startQuest(questId, survivorIds, opts = {}) {
    this.#assertBooted();
    if (opts.seed !== undefined && opts.seed !== null) {
      this.#rng = createSeededRandom(opts.seed);
    } else {
      this.#rng = Math.random;
    }

    const quest = this.#datasets.quests.quests.find((q) => q.quest_id === questId);
    if (!quest) {
      throw new Error(`UNKNOWN_QUEST: Quest "${questId}" does not exist.`);
    }

    if (!Array.isArray(survivorIds)) {
      throw new Error('INVALID_SURVIVOR_LIST: survivorIds must be an array.');
    }

    const uniqueIds = new Set(survivorIds);
    if (uniqueIds.size !== survivorIds.length) {
      throw new Error('DUPLICATE_SURVIVORS: survivorIds cannot contain duplicates.');
    }

    // F-ADJ-26: Quest required_survivor_count overrides Core 2..6 rule
    const effectiveRule = resolveRulePriority([
      { layer: 'CORE', ruleId: 'F-ADJ-01', value: { min: SURVIVOR_COUNT_MIN, max: SURVIVOR_COUNT_MAX } },
      ...(quest.required_survivor_count !== null && quest.required_survivor_count !== undefined
        ? [{ layer: 'QUEST_SPECIAL', ruleId: 'F-ADJ-26', value: { exact: quest.required_survivor_count } }]
        : []),
    ]);

    if (effectiveRule.layer === 'QUEST_SPECIAL') {
      if (survivorIds.length !== effectiveRule.value.exact) {
        throw new Error(
          `QUEST_SURVIVOR_COUNT_VIOLATION: Quest "${questId}" requires exactly ${effectiveRule.value.exact} survivors (F-ADJ-26), received ${survivorIds.length}.`
        );
      }
    } else if (survivorIds.length < SURVIVOR_COUNT_MIN || survivorIds.length > SURVIVOR_COUNT_MAX) {
      throw new Error(
        `SURVIVOR_COUNT_OUT_OF_RANGE: Expected ${SURVIVOR_COUNT_MIN}..${SURVIVOR_COUNT_MAX} survivors (F-ADJ-01), received ${survivorIds.length}.`
      );
    }

    const allSurvivorDefs = [
      ...this.#datasets.survivors.survivors,
      ...this.#datasets.survivors.custom_slots,
    ];
    const survivorDefMap = new Map(allSurvivorDefs.map((d) => [d.id, d]));
    const selectedDefs = [];
    for (const id of survivorIds) {
      const def = survivorDefMap.get(id);
      if (!def) {
        throw new Error(`UNKNOWN_SURVIVOR_DEF: Survivor "${id}" not found in survivors_bp.json.`);
      }
      selectedDefs.push(def);
    }

    // Reset state for new quest
    this.#gameState.resetForNewQuest(APP_STATES.IN_GAME);
    const s = this.#gameState.raw;
    s.quest_id = quest.quest_id;
    s.quest_title = quest.title;
    s.survivor_count = survivorIds.length;
    s.start_equip_allocated = false;
    s.current_phase = PHASES.F_STATE_00_SETUP;

    // Quest flags & overrides
    s.quest_flags = {
      ultrared_enabled: Boolean(quest.ultrared_enabled),
      cabals_enabled: Boolean(quest.cabals_enabled),
      required_survivor_count: quest.required_survivor_count ?? null,
      fail_on_any_survivor_death: Boolean(quest.fail_on_any_survivor_death),
      treat_abomination_as_fatty: Boolean(quest.deck_modifications?.treat_abomination_as_fatty),
      special_rules: deepClone(quest.special_rules || []),
      win_conditions: deepClone(quest.win_conditions || null),
      lose_conditions: deepClone(quest.lose_conditions || []),
    };

    // Build topology
    const topo = TopologyEngine.buildQuestTopology(this.#datasets.tiles, quest);
    s.grid_size = topo.grid_size;
    s.placed_tiles = topo.placed_tiles;
    s.zones = topo.zones;
    s.edges = topo.edges;
    s.doors = topo.doors;
    s.vaults = topo.vaults;
    s.buildings = topo.buildings;
    s.player_start_zone_id = quest.player_start_zone.global_zone_id;
    s.exit_zone_id = quest.exit_zone ? quest.exit_zone.global_zone_id : null;

    // Place objectives
    s.xp_per_objective = quest.objectives?.xp_per_objective ?? 5;
    for (const obj of quest.objectives?.tokens || []) {
      s.objectives[obj.objective_id] = {
        objective_id: obj.objective_id,
        zone_id: obj.global_zone_id,
        face_up_color: obj.face_up_color || null,
        special_id: obj.special_id || null,
        on_take_effect: obj.on_take_effect || null,
        is_taken: false,
      };
    }

    // Place Spawn Tokens (clockwise order;同格多枚獨立結算 F-ADJ-14)
    let tokenSeq = 0;
    for (const sp of quest.spawn_zones || []) {
      const count = sp.token_count || 1;
      for (let i = 0; i < count; i += 1) {
        tokenSeq += 1;
        s.active_spawn_tokens.push({
          token_id: count > 1 ? `${sp.spawn_id}_${i + 1}` : sp.spawn_id,
          spawn_id: sp.spawn_id,
          zone_id: sp.global_zone_id,
          color: sp.color,
          is_active: Boolean(sp.active_at_start),
          activation_trigger: sp.activation_trigger || null,
          is_necromancer_token: false,
          clockwise_order: tokenSeq,
        });
      }
    }

    // Place initial zombies (deduct from physical 65-miniature pool)
    const spawnInitialZombie = (zoneId, zombieType, count, tag = null) => {
      for (let i = 0; i < count; i += 1) {
        if ((s.miniature_pool[zombieType] || 0) <= 0) break;
        s.miniature_pool[zombieType] -= 1;
        s.zombie_seq += 1;
        const zId = `z_${zombieType}_${s.zombie_seq}`;
        s.zombies[zId] = {
          id: zId,
          type: zombieType,
          zone_id: zoneId,
          tag,
          is_alive: true,
        };
      }
    };

    for (const iz of quest.initial_zombies || []) {
      spawnInitialZombie(iz.global_zone_id, iz.zombie_type, iz.count || 1, iz.tag || null);
    }

    // Build Decks & Apply quest.deck_modifications
    const excludeSpawnIds = new Set(
      (quest.deck_modifications?.exclude_spawn_card_ids || []).map((id) => String(id))
    );
    const excludeEquipIds = new Set(quest.deck_modifications?.exclude_equipment_ids || []);

    const zombieDeck = this.#datasets.spawn.cards
      .filter((c) => !excludeSpawnIds.has(String(c.id)))
      .map((c) => deepClone(c));
    shuffleInPlace(zombieDeck, this.#rng);
    s.decks.zombie_deck = zombieDeck;
    s.decks.zombie_discard = [];

    const startingGreyPool = [];
    const vaultBluePool = [];
    const standardEquipDeck = [];
    const equipDefMap = new Map(this.#datasets.equipment.items.map((it) => [it.id, it]));
    let cardInstSeq = 0;

    const makeCardInstance = (itemDef, backType) => {
      cardInstSeq += 1;
      const meleeProfile = Array.isArray(itemDef.profiles)
        ? itemDef.profiles.find((p) => p.mode === 'melee') || itemDef.profiles[0]
        : null;
      return {
        instance_id: `${itemDef.id}_${backType.toLowerCase()}_${cardInstSeq}`,
        id: itemDef.id,
        name: itemDef.name,
        slot_type: itemDef.slot_type,
        card_back: backType,
        categories: deepClone(itemDef.categories || []),
        reload: Boolean(itemDef.reload),
        is_loaded: true,
        dual: Boolean(itemDef.dual),
        can_open_door: Boolean(itemDef.can_open_door),
        open_door_requires_roll: Boolean(itemDef.open_door_requires_roll),
        open_door_noisy: Boolean(itemDef.open_door_noisy),
        door_dice: meleeProfile?.dice ?? 1,
        door_accuracy: meleeProfile?.accuracy ?? 4,
        attack_noisy: Boolean(itemDef.attack_noisy),
        once_per_turn: Boolean(itemDef.once_per_turn),
        special_effect_hook: itemDef.special_effect_hook || null,
        profiles: deepClone(itemDef.profiles || []),
        armor_value: itemDef.armor_value ?? null,
        keywords: deepClone(itemDef.keywords || []),
      };
    };

    for (const item of this.#datasets.equipment.items) {
      for (let i = 0; i < (item.starting_count || 0); i += 1) {
        startingGreyPool.push(makeCardInstance(item, 'STARTING_GREY'));
      }
      for (let i = 0; i < (item.vault_count || 0); i += 1) {
        vaultBluePool.push(makeCardInstance(item, 'VAULT_BLUE'));
      }
      if (!excludeEquipIds.has(item.id)) {
        for (let i = 0; i < (item.standard_count || 0); i += 1) {
          standardEquipDeck.push(makeCardInstance(item, 'STANDARD'));
        }
      }
    }

    shuffleInPlace(vaultBluePool, this.#rng);
    shuffleInPlace(standardEquipDeck, this.#rng);

    // Populate Vaults with blue-back Vault Artifacts & custom_contents (e.g. Q08, Q10)
    for (const v of quest.vaults || []) {
      const vaultZone = s.zones[`vault:${v.vault_color}`];
      const artifactCount = v.artifact_count || 0;
      for (let i = 0; i < artifactCount && vaultBluePool.length > 0; i += 1) {
        vaultZone.vault_artifacts.push(vaultBluePool.pop());
      }
      for (const cc of v.custom_contents || []) {
        if (cc.type === 'equipment_card') {
          const itemDef = equipDefMap.get(cc.equipment_id);
          if (itemDef) {
            for (let i = 0; i < (cc.count || 1); i += 1) {
              vaultZone.custom_contents.push(makeCardInstance(itemDef, 'STANDARD'));
            }
          }
        } else if (cc.type === 'initial_zombie_in_vault') {
          spawnInitialZombie(vaultZone.zone_id, cc.zombie_type, cc.count || 1, cc.tag || null);
        }
      }
    }

    s.decks.starting_grey_pool = startingGreyPool;
    s.decks.vault_blue_pool = vaultBluePool; // Never shuffled into standard equipment_deck (F-ADJ-02)
    s.decks.equipment_deck = standardEquipDeck;
    s.decks.equipment_discard = [];

    // Initialize Survivors at player_start_zone
    s.survivor_order = [...survivorIds];
    for (const def of selectedDefs) {
      const sv = createSurvivorState(def, s.player_start_zone_id);
      for (const eqId of sv.starting_equipment_override) {
        const itemDef = equipDefMap.get(eqId);
        if (itemDef) {
          const card = makeCardInstance(itemDef, 'STARTING_GREY');
          if (sv.hand_slots.length < HAND_SLOTS_MAX) {
            sv.hand_slots.push(card);
          } else if (sv.backpack_slots.length < BACKPACK_SLOTS_MAX) {
            sv.backpack_slots.push(card);
          }
        }
      }
      // M1-5B #80 Starts with [Equipment]: pull designated card from equipment_deck (preserves 71-card pool!)
      const startsWithId =
        opts?.starts_with_equipment_overrides?.[sv.id] || sv.starts_with_equipment_id;
      if (
        startsWithId &&
        (sv.unlocked_skills.includes('starts_with_equipment') ||
          opts?.starts_with_equipment_overrides?.[sv.id])
      ) {
        if (!sv.unlocked_skills.includes('starts_with_equipment')) {
          sv.unlocked_skills.push('starts_with_equipment');
        }
        const deckIdx = s.decks.equipment_deck.findIndex((c) => c.id === startsWithId);
        if (deckIdx >= 0) {
          const [card] = s.decks.equipment_deck.splice(deckIdx, 1);
          InventoryManager.tryAddCardAuto(sv, card);
          this.#skills.emitTriggered(sv.id, 'starts_with_equipment', 'ON_QUEST_SETUP', {
            equipment_id: card.id,
            instance_id: card.instance_id,
          });
        }
      }
      s.survivors[sv.id] = sv;
    }

    this.#gameState.recomputeTeamDangerLevel();
    this.#questRules.initQuestRuntime(quest);

    this.#bus.emit(EVENTS.QUEST_SETUP_STARTED, {
      quest_id: quest.quest_id,
      title: quest.title,
      survivor_ids: [...survivorIds],
      tile_count: s.placed_tiles.length,
      zone_count: Object.keys(s.zones).length,
    });

    // Guard: Open START_EQUIP_ALLOC PENDING_INPUT; start_equip_allocated remains false until resolved
    this.#sm.openPendingInput(
      PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      {
        available_cards: deepClone(s.decks.starting_grey_pool),
        survivor_ids: [...survivorIds],
        min_per_survivor: 1,
      },
      PHASES.F_STATE_00_SETUP
    );

    return this.getSnapshot();
  }

  // =========================================================================
  // 4. PENDING_INPUT RESOLUTION (ALL 11 TYPES + START_EQUIP_ALLOC)
  // =========================================================================

  resolvePendingInput(response) {
    this.#sm.assertNotGameOver('resolvePendingInput');
    const s = this.#gameState.raw;

    if (s.pending_input === null) {
      throw new Error('NO_PENDING_INPUT: No PENDING_INPUT is currently open.');
    }

    if (response?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
      return this.#resolveStartEquipAlloc(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE &&
      s.pending_building_spawn !== null
    ) {
      return this.#actions.resolveRoomOrderChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE &&
      s.pending_search_context !== null
    ) {
      return this.#actions.resolveDestinyAaahhChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE &&
      s.pending_overflow_card !== null
    ) {
      return this.#actions.resolveBackpackOverflowChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.WOUND_ALLOC &&
      s.pending_wound_alloc !== null
    ) {
      return this.#combat.resolveWoundAlloc(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE &&
      s.pending_armor_queue.length > 0
    ) {
      return this.#combat.resolveArmorDefenseChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.LEVEL_UP_CHOICE &&
      s.pending_level_up_queue.length > 0
    ) {
      return this.#combat.resolveLevelUpChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE &&
      s.pending_combat_context !== null
    ) {
      return this.#combat.resolveCombatTacticChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.NECRO_REMOVE &&
      s.pending_necro_remove_count > 0
    ) {
      return this.#combat.resolveNecroRemove(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.PATH_CHOICE &&
      s.pending_split_choice !== null
    ) {
      return this.#zombies.resolvePathChoice(response);
    }
    if (
      response?.type === PENDING_INPUT_TYPES.SPLIT_CHOICE &&
      s.pending_split_choice !== null
    ) {
      return this.#zombies.resolveSplitChoice(response);
    }

    return this.#sm.resolvePendingInput(response);
  }

  #resolveStartEquipAlloc(response) {
    const s = this.#gameState.raw;
    if (s.start_equip_allocated) {
      throw new Error('START_EQUIP_ALREADY_ALLOCATED: Starting equipment can only be allocated once.');
    }

    const allocations = response.allocations;
    if (!allocations || typeof allocations !== 'object') {
      throw new Error('INVALID_START_EQUIP_ALLOC: allocations map is required.');
    }

    const poolByInst = new Map(s.decks.starting_grey_pool.map((c) => [c.instance_id, c]));
    const usedInstIds = new Set();
    const resolvedAssignments = new Map();

    // Validate every survivor receives at least 1 grey-back card and no card is double-assigned
    for (const svId of s.survivor_order) {
      const assigned = allocations[svId];
      if (!Array.isArray(assigned) || assigned.length < 1) {
        throw new Error(
          `START_EQUIP_MISSING_SURVIVOR: Survivor "${svId}" must receive at least 1 starting grey-back card (F-ADJ-02).`
        );
      }

      const cardsForSv = [];
      for (const ref of assigned) {
        let card = poolByInst.get(ref);
        if (!card) {
          // Also allow allocating by equipment id (e.g. 'short_sword') picking first unused matching card
          card = s.decks.starting_grey_pool.find(
            (c) => c.id === ref && !usedInstIds.has(c.instance_id)
          );
        }
        if (!card || usedInstIds.has(card.instance_id)) {
          throw new Error(`START_EQUIP_INVALID_CARD: Card "${ref}" is unavailable or already allocated.`);
        }
        usedInstIds.add(card.instance_id);
        cardsForSv.push(card);
      }
      resolvedAssignments.set(svId, cardsForSv);
    }

    // Apply allocations to survivors
    for (const [svId, cards] of resolvedAssignments.entries()) {
      const sv = s.survivors[svId];
      for (const card of cards) {
        if (sv.hand_slots.length < HAND_SLOTS_MAX) {
          sv.hand_slots.push(card);
        } else if (sv.backpack_slots.length < BACKPACK_SLOTS_MAX) {
          sv.backpack_slots.push(card);
        } else {
          throw new Error(`START_EQUIP_DASHBOARD_FULL: Survivor "${svId}" has no available slots.`);
        }
      }
      this.#bus.emit(EVENTS.SURVIVOR_EQUIPMENT_UPDATED, {
        survivor_id: svId,
        hand_slots: deepClone(sv.hand_slots),
        body_slot: deepClone(sv.body_slot),
        backpack_slots: deepClone(sv.backpack_slots),
      });
    }

    // Unallocated grey-back cards are shuffled into standard equipment_deck (NEVER blue-back Vault cards!)
    const remainingGrey = s.decks.starting_grey_pool.filter((c) => !usedInstIds.has(c.instance_id));
    s.decks.starting_grey_pool = [];
    if (remainingGrey.length > 0) {
      s.decks.equipment_deck.push(...remainingGrey);
      shuffleInPlace(s.decks.equipment_deck, this.#rng);
    }

    s.start_equip_allocated = true;
    const resolved = this.#sm.resolvePendingInput(response);

    this.#bus.emit(EVENTS.QUEST_SETUP_COMPLETED, {
      quest_id: s.quest_id,
      equipment_deck_count: s.decks.equipment_deck.length,
      zombie_deck_count: s.decks.zombie_deck.length,
      start_equip_allocated: true,
    });

    // Transition F_STATE_00 -> F_STATE_01 -> F_STATE_02
    this.#sm.enterRoundStart();
    return resolved;
  }

  // =========================================================================
  // 5. CORE PHASE & INTERRUPT INTENTS
  // =========================================================================

  enterRoundStart() {
    return this.#sm.enterRoundStart();
  }

  activateSurvivor(survivorId) {
    return this.#sm.activateSurvivor(survivorId);
  }

  endSurvivorActivation() {
    return this.#sm.endSurvivorActivation();
  }

  endPlayersPhase() {
    return this.#sm.endPlayersPhase();
  }

  advanceZombiesPhase(opts = {}) {
    return this.#zombies.advanceZombiesPhase(opts);
  }

  advanceEndPhase() {
    return this.#sm.advanceEndPhase();
  }

  performAction(intent) {
    return this.#actions.executeAction(intent);
  }

  enterZombieLinkActivation(linkedSurvivorId) {
    return this.#sm.enterZombieLinkActivation(linkedSurvivorId);
  }

  exitZombieLinkActivation() {
    return this.#sm.exitZombieLinkActivation();
  }

  pushInterrupt(type, payload = {}, callerState = null) {
    return this.#sm.pushInterrupt(type, payload, callerState);
  }

  popInterrupt() {
    return this.#sm.popInterrupt();
  }

  openPendingInput(type, payload = {}, callerState = null) {
    return this.#sm.openPendingInput(type, payload, callerState);
  }

  checkWinLoss(opts = {}) {
    return this.#sm.checkWinLoss(opts);
  }

  // =========================================================================
  // 6. BOARD, NOISE & STATE MUTATION INTENTS
  // =========================================================================

  setDoorState(doorId, opts) {
    this.#sm.assertNotGameOver('setDoorState');
    const updated = TopologyEngine.setDoorState(this.#gameState.raw, doorId, opts);
    this.#bus.emit(EVENTS.DOOR_STATE_CHANGED, deepClone(updated));
    return deepClone(updated);
  }

  addNoise(zoneId, count = 1) {
    this.#sm.assertNotGameOver('addNoise');
    const result = TopologyEngine.addNoiseTokens(this.#gameState.raw, zoneId, count);
    this.#bus.emit(EVENTS.NOISE_UPDATED, deepClone(result));
    return deepClone(result);
  }

  setLoudZone(zoneId, ownerSurvivorId = null) {
    this.#sm.assertNotGameOver('setLoudZone');
    const s = this.#gameState.raw;
    if (zoneId !== null && !s.zones[zoneId]) {
      throw new Error(`UNKNOWN_ZONE: Cannot set loud_zone_id to unknown zone "${zoneId}".`);
    }
    s.loud_zone_id = zoneId;
    s.loud_owner_survivor_id = ownerSurvivorId;
    this.#bus.emit(EVENTS.NOISE_UPDATED, {
      loud_zone_id: s.loud_zone_id,
      loud_owner_survivor_id: s.loud_owner_survivor_id,
      pool: TopologyEngine.getNoisePoolStatus(s),
    });
  }

  // =========================================================================
  // 7. IN-GAME MENU & SAVE/LOAD PLUGS
  // =========================================================================

  openInGameMenu() {
    const s = this.#gameState.raw;
    if (s.app_state === APP_STATES.IN_GAME_MENU) return this.getSnapshot();
    s.menu_return_to = {
      app_state: s.app_state,
      current_phase: s.current_phase,
      had_pending_input: s.pending_input !== null,
    };
    s.app_state = APP_STATES.IN_GAME_MENU;
    this.#bus.emit(EVENTS.MENU_OPENED, { return_to: deepClone(s.menu_return_to) });
    return this.getSnapshot();
  }

  closeInGameMenu() {
    const s = this.#gameState.raw;
    if (s.app_state !== APP_STATES.IN_GAME_MENU || !s.menu_return_to) {
      throw new Error('MENU_NOT_OPEN: Cannot close in-game menu when it is not open.');
    }
    const ret = s.menu_return_to;
    s.app_state = ret.app_state;
    s.menu_return_to = null;
    this.#bus.emit(EVENTS.MENU_CLOSED, { restored_to: deepClone(ret) });
    return this.getSnapshot();
  }

  exportSavePayload() {
    return {
      schema_version: '1.0.0',
      saved_at: new Date().toISOString(),
      state: this.getSnapshot(),
    };
  }

  loadFromSavePayload(payload) {
    this.#assertBooted();
    if (!payload || typeof payload !== 'object' || !payload.state || typeof payload.state !== 'object') {
      throw new Error('INVALID_SAVE_PAYLOAD: Missing state object.');
    }
    this.#gameState.replace(payload.state);
    return this.getSnapshot();
  }

  // =========================================================================
  // 8. READ-ONLY DEEP-COPY QUERIES (UI PLUGS)
  // =========================================================================

  getSnapshot() {
    return this.#gameState.getSnapshot();
  }

  getAvailableActions(survivorId) {
    return this.#actions.getAvailableActions(survivorId);
  }

  getCombatPreview(survivorId, opts = {}) {
    return this.#combat.getCombatPreview(survivorId, opts);
  }

  getZombiePoolStatus() {
    return this.#zombies.getZombiePoolStatus();
  }

  getSpawnQueuePreview() {
    return this.#zombies.getSpawnQueuePreview();
  }

  getZombiePathPreview(zombieId) {
    return this.#zombies.getZombiePathPreview(zombieId);
  }

  getSkillCatalog() {
    return this.#skills.getSkillCatalog();
  }

  getSurvivorSkillState(survivorId) {
    return this.#skills.getSurvivorSkillState(survivorId);
  }

  getTurnOrderFlags(survivorId) {
    return this.#skills.getTurnOrderFlags(survivorId);
  }

  applyZombieAttackWounds(opts) {
    return this.#combat.applyZombieAttackWounds(opts);
  }

  getSurvivorDashboard(survivorId) {
    const sv = this.#gameState.raw.survivors[survivorId];
    if (!sv) {
      throw new Error(`UNKNOWN_SURVIVOR: Survivor "${survivorId}" not found.`);
    }
    return InventoryManager.getDashboard(sv);
  }

  getQuestList() {
    this.#assertBooted();
    return deepClone(
      this.#datasets.quests.quests.map((q) => ({
        quest_id: q.quest_id,
        quest_number: q.quest_number,
        title: q.title,
        difficulty: q.difficulty,
        min_survivors: q.min_survivors,
        required_survivor_count: q.required_survivor_count,
        fail_on_any_survivor_death: q.fail_on_any_survivor_death,
        tile_count: q.tiles.length,
      }))
    );
  }

  getSurvivorRoster() {
    this.#assertBooted();
    return deepClone({
      official: this.#datasets.survivors.survivors,
      custom_slots: this.#datasets.survivors.custom_slots,
      defaults: this.#datasets.survivors.defaults,
    });
  }

  getEquipmentCatalog() {
    this.#assertBooted();
    return deepClone({
      meta: this.#datasets.equipment.meta,
      deck_setup: this.#datasets.equipment.deck_setup,
      items: this.#datasets.equipment.items,
    });
  }

  getQuestProgress() {
    return this.#questRules.getQuestProgress();
  }

  getActiveQuestOverrides() {
    const s = this.#gameState.raw;
    return deepClone({
      priority_hierarchy: RULE_PRIORITY_ORDER,
      priority_weights: RULE_PRIORITY,
      quest_id: s.quest_id,
      required_survivor_count: s.quest_flags.required_survivor_count,
      fail_on_any_survivor_death: s.quest_flags.fail_on_any_survivor_death,
      treat_abomination_as_fatty: s.quest_flags.treat_abomination_as_fatty,
      ultrared_enabled: s.quest_flags.ultrared_enabled,
      cabals_enabled: s.quest_flags.cabals_enabled,
      special_rules: s.quest_flags.special_rules,
    });
  }

  getLegalMoves(zoneId) {
    return TopologyEngine.getLegalMoves(this.#gameState.raw, zoneId);
  }

  getVisibleZones(zoneId) {
    return TopologyEngine.getVisibleZones(this.#gameState.raw, zoneId);
  }

  getZoneNoise(zoneId) {
    return TopologyEngine.getZoneNoise(this.#gameState.raw, zoneId);
  }

  getNoisePoolStatus() {
    return TopologyEngine.getNoisePoolStatus(this.#gameState.raw);
  }

  computeZombiePaths(fromZoneId) {
    return TopologyEngine.computeZombiePaths(this.#gameState.raw, fromZoneId);
  }
}

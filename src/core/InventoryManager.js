/**
 * InventoryManager.js — Production 8-Slot Black Plague Dashboard & Equipment Slot Manager
 * Implements M1-2-01 (8-slot Dashboard, body_slot armor red line, Three Hands / Spellbook F-ADJ-09,
 * instance_id uniqueness) and M1-2-05 (BACKPACK_OVERFLOW_CHOICE / pending_overflow_card).
 * Zero DOM / Zero Node dependencies (100% browser-native ES6).
 */

import {
  BACKPACK_SLOTS_MAX,
  DASHBOARD_SLOTS_MAX,
  HAND_SLOTS_MAX,
} from './Constants.js';
import { deepClone } from './GameState.js';

function normalizeSlotType(card) {
  return String(card?.slot_type || '').toUpperCase();
}

export class InventoryManager {
  /**
   * Check whether a card is an Armor card (slot_type === 'BODY' / 'body').
   */
  static isBodyArmorCard(card) {
    return normalizeSlotType(card) === 'BODY';
  }

  /**
   * Check whether a card matches a survivor's body_special_equipment (e.g. Ann's Dagger, F-ADJ-09).
   */
  static isBodySpecialEquipment(survivor, card) {
    return Boolean(
      survivor?.body_special_equipment &&
      card?.id &&
      card.id === survivor.body_special_equipment
    );
  }

  /**
   * Check whether a card is legally allowed inside survivor.body_slot.
   * By default (strict armor rule + survivor-specific body_special_equipment when allowSpecial=true).
   */
  static canPlaceInBodySlot(survivor, card, { allowBodySpecial = true } = {}) {
    if (!card) return false;
    if (InventoryManager.isBodyArmorCard(card)) return true;
    if (allowBodySpecial && InventoryManager.isBodySpecialEquipment(survivor, card)) return true;
    return false;
  }

  /**
   * Check whether a card is legally allowed in Hand slots (hand_left / hand_right).
   * Black Plague p. 17: Only HAND-marked cards may occupy Hand slots.
   */
  static canPlaceInHandSlot(card) {
    if (!card) return false;
    return normalizeSlotType(card) === 'HAND';
  }

  /**
   * Return all cards currently held by a survivor across all 8 slots.
   */
  static getAllCards(survivor) {
    const cards = [];
    for (const c of survivor.hand_slots) {
      if (c) cards.push(c);
    }
    if (survivor.body_slot) cards.push(survivor.body_slot);
    for (const c of survivor.backpack_slots) {
      if (c) cards.push(c);
    }
    return cards;
  }

  /**
   * Return all cards treated as "in Hand" for actions/checks:
   * - hand_slots (up to 2)
   * - body_slot if it holds survivor's body_special_equipment (Three Hands, F-ADJ-09)
   * - backpack spells (COMBAT_SPELL / ENCHANTMENT) if survivor has Spellbook skill (F-ADJ-09)
   */
  static getEffectiveHandCards(survivor) {
    const effective = [];
    for (const c of survivor.hand_slots) {
      if (c) effective.push(c);
    }
    if (survivor.body_slot && InventoryManager.isBodySpecialEquipment(survivor, survivor.body_slot)) {
      effective.push(survivor.body_slot);
    }
    if (survivor.unlocked_skills?.includes('spellbook')) {
      for (const c of survivor.backpack_slots) {
        if (!c) continue;
        const cats = (c.categories || []).map((x) => String(x).toUpperCase());
        if (cats.includes('COMBAT_SPELL') || cats.includes('ENCHANTMENT') || cats.includes('MAGIC')) {
          effective.push(c);
        }
      }
    }
    return effective;
  }

  /**
   * F-ADJ-09 Three Hands / Spellbook guard:
   * Validate that at most 2 effective hand cards are activated in any single action/check.
   */
  static validateActiveHandSelection(survivor, selectedInstanceIds) {
    if (!Array.isArray(selectedInstanceIds)) {
      throw new Error('INVALID_ACTIVE_CARD_SELECTION: selectedInstanceIds must be an array.');
    }
    const unique = new Set(selectedInstanceIds);
    if (unique.size !== selectedInstanceIds.length) {
      throw new Error('DUPLICATE_ACTIVE_CARD_SELECTION: Duplicate instance_id in active card selection.');
    }
    if (selectedInstanceIds.length > HAND_SLOTS_MAX) {
      throw new Error(
        `THREE_HANDS_LIMIT_EXCEEDED: At most ${HAND_SLOTS_MAX} cards may be active per action/check (F-ADJ-09), attempted ${selectedInstanceIds.length}.`
      );
    }
    const effective = InventoryManager.getEffectiveHandCards(survivor);
    const effMap = new Map(effective.map((c) => [c.instance_id, c]));
    const resolved = [];
    for (const id of selectedInstanceIds) {
      const card = effMap.get(id);
      if (!card) {
        throw new Error(`CARD_NOT_IN_EFFECTIVE_HANDS: Card "${id}" is not an effective hand card of "${survivor.id}".`);
      }
      resolved.push(card);
    }
    return resolved;
  }

  /**
   * Check whether two weapons can be dual-wielded by survivor, honoring Ambidextrous and Swordmaster.
   */
  static isDualWieldCompatible(survivor, weaponA, weaponB, mode = null) {
    if (!weaponA || !weaponB || weaponA.id !== weaponB.id) {
      return { allowed: false, via_skill: null };
    }
    if (weaponA.dual === true) {
      return { allowed: true, via_skill: null };
    }
    if (survivor?.unlocked_skills?.includes('ambidextrous')) {
      return { allowed: true, via_skill: 'ambidextrous' };
    }
    if (mode === 'melee' && survivor?.unlocked_skills?.includes('swordmaster')) {
      return { allowed: true, via_skill: 'swordmaster' };
    }
    return { allowed: false, via_skill: null };
  }

  /**
   * Return whether this survivor currently has >= 3 effective hand cards (F-ADJ-09).
   */
  static hasThreeHandsActive(survivor) {
    return InventoryManager.getEffectiveHandCards(survivor).length >= 3;
  }

  /**
   * Build the deep-cloned 8-slot Dashboard snapshot for UI and queries (M1-2-01 / M1-2-14).
   */
  static getDashboard(survivor) {
    const handLeft = survivor.hand_slots[0] || null;
    const handRight = survivor.hand_slots[1] || null;
    const bodySlot = survivor.body_slot || null;
    const backpack = [];
    for (let i = 0; i < BACKPACK_SLOTS_MAX; i += 1) {
      backpack.push(survivor.backpack_slots[i] || null);
    }
    const occupiedCount =
      (handLeft ? 1 : 0) +
      (handRight ? 1 : 0) +
      (bodySlot ? 1 : 0) +
      backpack.filter(Boolean).length;
    const effective = InventoryManager.getEffectiveHandCards(survivor);

    return deepClone({
      survivor_id: survivor.id,
      hand_left: handLeft,
      hand_right: handRight,
      body_slot: bodySlot,
      backpack,
      total_slots: DASHBOARD_SLOTS_MAX,
      occupied_count: occupiedCount,
      free_slot_count: DASHBOARD_SLOTS_MAX - occupiedCount,
      effective_hand_card_ids: effective.map((c) => c.instance_id),
      has_three_hands: effective.length >= 3,
    });
  }

  /**
   * Find a card by instance_id in a survivor's dashboard.
   * Returns { slot, index, card } or null.
   */
  static findCard(survivor, instanceId) {
    for (let i = 0; i < survivor.hand_slots.length; i += 1) {
      if (survivor.hand_slots[i]?.instance_id === instanceId) {
        return { slot: i === 0 ? 'hand_left' : 'hand_right', index: i, card: survivor.hand_slots[i] };
      }
    }
    if (survivor.body_slot?.instance_id === instanceId) {
      return { slot: 'body_slot', index: 0, card: survivor.body_slot };
    }
    for (let i = 0; i < survivor.backpack_slots.length; i += 1) {
      if (survivor.backpack_slots[i]?.instance_id === instanceId) {
        return { slot: 'backpack', index: i, card: survivor.backpack_slots[i] };
      }
    }
    return null;
  }

  /**
   * Remove a card by instance_id from a survivor's dashboard. Returns the removed card or null.
   */
  static removeCard(survivor, instanceId) {
    for (let i = 0; i < survivor.hand_slots.length; i += 1) {
      if (survivor.hand_slots[i]?.instance_id === instanceId) {
        const [removed] = survivor.hand_slots.splice(i, 1);
        return removed;
      }
    }
    if (survivor.body_slot?.instance_id === instanceId) {
      const removed = survivor.body_slot;
      survivor.body_slot = null;
      return removed;
    }
    for (let i = 0; i < survivor.backpack_slots.length; i += 1) {
      if (survivor.backpack_slots[i]?.instance_id === instanceId) {
        const [removed] = survivor.backpack_slots.splice(i, 1);
        return removed;
      }
    }
    return null;
  }

  /**
   * Place a card into a specific target slot with strict slot-type enforcement.
   * targetSlot: 'hand_left' | 'hand_right' | 'hand' | 'body_slot' | 'backpack'
   */
  static placeCardInSlot(survivor, card, targetSlot, { allowBodySpecial = true } = {}) {
    if (!card || !card.instance_id) {
      throw new Error('INVALID_EQUIPMENT_CARD: Card must have a unique instance_id.');
    }
    if (InventoryManager.findCard(survivor, card.instance_id)) {
      throw new Error(`DUPLICATE_INSTANCE_ID: Card "${card.instance_id}" already exists on "${survivor.id}".`);
    }

    if (targetSlot === 'body_slot') {
      if (!InventoryManager.canPlaceInBodySlot(survivor, card, { allowBodySpecial })) {
        throw new Error(
          `INVALID_BODY_SLOT_ITEM: Card "${card.id}" (slot_type=${card.slot_type}) cannot be equipped in body_slot.`
        );
      }
      if (survivor.body_slot !== null) {
        throw new Error(`SLOT_OCCUPIED: body_slot of "${survivor.id}" is already occupied.`);
      }
      survivor.body_slot = card;
      return 'body_slot';
    }

    if (targetSlot === 'hand_left' || targetSlot === 'hand_right' || targetSlot === 'hand') {
      if (!InventoryManager.canPlaceInHandSlot(card)) {
        throw new Error(
          `INVALID_HAND_SLOT_ITEM: Card "${card.id}" (slot_type=${card.slot_type}) cannot be equipped in hand slot.`
        );
      }
      if (survivor.hand_slots.length >= HAND_SLOTS_MAX) {
        throw new Error(`HAND_SLOTS_FULL: Hand slots of "${survivor.id}" are already full (${HAND_SLOTS_MAX}/${HAND_SLOTS_MAX}).`);
      }
      if (targetSlot === 'hand_left' && survivor.hand_slots.length === 1) {
        survivor.hand_slots.unshift(card);
        return 'hand_left';
      }
      survivor.hand_slots.push(card);
      return survivor.hand_slots.length === 1 ? 'hand_left' : 'hand_right';
    }

    if (targetSlot === 'backpack') {
      if (survivor.backpack_slots.length >= BACKPACK_SLOTS_MAX) {
        throw new Error(
          `BACKPACK_FULL: Backpack of "${survivor.id}" is already full (${BACKPACK_SLOTS_MAX}/${BACKPACK_SLOTS_MAX}).`
        );
      }
      survivor.backpack_slots.push(card);
      return `backpack:${survivor.backpack_slots.length - 1}`;
    }

    throw new Error(`UNKNOWN_SLOT: Invalid targetSlot "${targetSlot}".`);
  }

  /**
   * Automatically place a newly acquired card into the first legal empty slot:
   * - BODY armor -> body_slot -> backpack
   * - HAND -> hand_slots -> body_slot (if body_special_equipment) -> backpack
   * - BACKPACK -> backpack
   * Returns { placed: true, slot } or { placed: false, reason: 'DASHBOARD_OVERFLOW' }.
   */
  static tryAddCardAuto(survivor, card) {
    if (!card || !card.instance_id) {
      throw new Error('INVALID_EQUIPMENT_CARD: Card must have a unique instance_id.');
    }
    if (InventoryManager.findCard(survivor, card.instance_id)) {
      throw new Error(`DUPLICATE_INSTANCE_ID: Card "${card.instance_id}" already exists on "${survivor.id}".`);
    }

    if (InventoryManager.isBodyArmorCard(card)) {
      if (survivor.body_slot === null) {
        survivor.body_slot = card;
        return { placed: true, slot: 'body_slot' };
      }
      if (survivor.backpack_slots.length < BACKPACK_SLOTS_MAX) {
        survivor.backpack_slots.push(card);
        return { placed: true, slot: `backpack:${survivor.backpack_slots.length - 1}` };
      }
      return { placed: false, reason: 'DASHBOARD_OVERFLOW' };
    }

    if (InventoryManager.canPlaceInHandSlot(card)) {
      if (survivor.hand_slots.length < HAND_SLOTS_MAX) {
        survivor.hand_slots.push(card);
        return { placed: true, slot: survivor.hand_slots.length === 1 ? 'hand_left' : 'hand_right' };
      }
      if (survivor.body_slot === null && InventoryManager.isBodySpecialEquipment(survivor, card)) {
        survivor.body_slot = card;
        return { placed: true, slot: 'body_slot' };
      }
      if (survivor.backpack_slots.length < BACKPACK_SLOTS_MAX) {
        survivor.backpack_slots.push(card);
        return { placed: true, slot: `backpack:${survivor.backpack_slots.length - 1}` };
      }
      return { placed: false, reason: 'DASHBOARD_OVERFLOW' };
    }

    // BACKPACK or other card
    if (survivor.backpack_slots.length < BACKPACK_SLOTS_MAX) {
      survivor.backpack_slots.push(card);
      return { placed: true, slot: `backpack:${survivor.backpack_slots.length - 1}` };
    }
    return { placed: false, reason: 'DASHBOARD_OVERFLOW' };
  }

  /**
   * Reorganize a survivor's entire 8-slot dashboard atomically (validates all slot rules & uniqueness).
   * layout: { hand_slots?: string[], body_slot?: string|null, backpack_slots?: string[], discard?: string[] }
   * Returns array of discarded card objects (to push to equipment_discard).
   */
  static applyReorganization(survivor, layout, { allowBodySpecial = true } = {}) {
    const owned = InventoryManager.getAllCards(survivor);
    const ownedMap = new Map(owned.map((c) => [c.instance_id, c]));

    const nextHandIds = Array.isArray(layout.hand_slots) ? layout.hand_slots.filter(Boolean) : [];
    const nextBodyId = layout.body_slot || null;
    const nextBackpackIds = Array.isArray(layout.backpack_slots) ? layout.backpack_slots.filter(Boolean) : [];
    const discardIds = Array.isArray(layout.discard) ? layout.discard.filter(Boolean) : [];

    if (nextHandIds.length > HAND_SLOTS_MAX) {
      throw new Error(`HAND_SLOTS_EXCEEDED: Cannot place ${nextHandIds.length} cards in hand_slots (max ${HAND_SLOTS_MAX}).`);
    }
    if (nextBackpackIds.length > BACKPACK_SLOTS_MAX) {
      throw new Error(`BACKPACK_SLOTS_EXCEEDED: Cannot place ${nextBackpackIds.length} cards in backpack_slots (max ${BACKPACK_SLOTS_MAX}).`);
    }

    const allSpecified = [...nextHandIds, ...(nextBodyId ? [nextBodyId] : []), ...nextBackpackIds, ...discardIds];
    const seen = new Set();
    for (const id of allSpecified) {
      if (seen.has(id)) {
        throw new Error(`DUPLICATE_INSTANCE_ID: Card "${id}" specified more than once in reorganization.`);
      }
      if (!ownedMap.has(id)) {
        throw new Error(`UNKNOWN_CARD_INSTANCE: Survivor "${survivor.id}" does not own card "${id}".`);
      }
      seen.add(id);
    }

    if (seen.size !== owned.length) {
      throw new Error(
        `INCOMPLETE_REORGANIZATION: Must account for all ${owned.length} owned cards (accounted for ${seen.size}).`
      );
    }

    // Validate slot types before mutating
    const nextHands = nextHandIds.map((id) => {
      const card = ownedMap.get(id);
      if (!InventoryManager.canPlaceInHandSlot(card)) {
        throw new Error(`INVALID_HAND_SLOT_ITEM: Card "${card.id}" cannot be placed in hand_slots.`);
      }
      return card;
    });

    let nextBody = null;
    if (nextBodyId) {
      const card = ownedMap.get(nextBodyId);
      if (!InventoryManager.canPlaceInBodySlot(survivor, card, { allowBodySpecial })) {
        throw new Error(
          `INVALID_BODY_SLOT_ITEM: Card "${card.id}" (slot_type=${card.slot_type}) cannot be placed in body_slot.`
        );
      }
      nextBody = card;
    }

    const nextBackpack = nextBackpackIds.map((id) => ownedMap.get(id));
    const discardedCards = discardIds.map((id) => ownedMap.get(id));

    // Commit atomically
    survivor.hand_slots = nextHands;
    survivor.body_slot = nextBody;
    survivor.backpack_slots = nextBackpack;

    return discardedCards;
  }

  /**
   * Global uniqueness verification across all survivors, decks, discard, vaults, and pending_overflow_card.
   */
  static assertGlobalInstanceUniqueness(state) {
    const seen = new Set();
    const check = (card, loc) => {
      if (!card) return;
      if (!card.instance_id) {
        throw new Error(`MISSING_INSTANCE_ID: Card "${card.id}" at ${loc} has no instance_id.`);
      }
      if (seen.has(card.instance_id)) {
        throw new Error(`DUPLICATE_GLOBAL_INSTANCE_ID: "${card.instance_id}" duplicated at ${loc}.`);
      }
      seen.add(card.instance_id);
    };

    for (const sv of Object.values(state.survivors || {})) {
      for (const c of InventoryManager.getAllCards(sv)) check(c, `survivor:${sv.id}`);
    }
    for (const c of state.decks?.equipment_deck || []) check(c, 'equipment_deck');
    for (const c of state.decks?.equipment_discard || []) check(c, 'equipment_discard');
    for (const c of state.decks?.starting_grey_pool || []) check(c, 'starting_grey_pool');
    for (const c of state.decks?.vault_blue_pool || []) check(c, 'vault_blue_pool');
    for (const z of Object.values(state.zones || {})) {
      for (const c of z.vault_artifacts || []) check(c, `vault_artifacts:${z.zone_id}`);
      for (const c of z.custom_contents || []) check(c, `vault_custom:${z.zone_id}`);
    }
    if (state.pending_overflow_card?.card) {
      check(state.pending_overflow_card.card, 'pending_overflow_card');
    }
    if (Array.isArray(state.pending_trade_context?.remaining_transfers)) {
      for (const item of state.pending_trade_context.remaining_transfers) {
        if (item?.card) check(item.card, `pending_trade_context:${item.to_survivor_id}`);
      }
    }
    return seen.size;
  }
}

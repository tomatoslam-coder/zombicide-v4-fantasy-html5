import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  PENDING_INPUT_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { InventoryManager } from '../src/core/InventoryManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function setupActiveGame(questId = 'quest_00', survivors = ['ann', 'baldric']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 2026 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivors.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  engine.activateSurvivor(survivors[0]);
  return engine;
}

function makeCard(id, slotType, extra = {}) {
  return {
    instance_id: `${id}_test_${Math.random().toString(36).slice(2, 8)}`,
    id,
    name: id,
    slot_type: slotType,
    card_back: 'STANDARD',
    categories: extra.categories || [],
    reload: Boolean(extra.reload),
    is_loaded: true,
    dual: Boolean(extra.dual),
    can_open_door: Boolean(extra.can_open_door),
    open_door_requires_roll: Boolean(extra.open_door_requires_roll),
    open_door_noisy: Boolean(extra.open_door_noisy),
    ...extra,
  };
}

describe('M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging', () => {
  test('M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])', () => {
    const engine = setupActiveGame();
    const dash = engine.getSurvivorDashboard('ann');
    assert.equal(dash.total_slots, 8);
    assert.equal(dash.backpack.length, 5);
    assert.ok(dash.hand_left !== null);
    assert.equal(dash.hand_right, null);
    assert.equal(dash.body_slot, null);
    assert.equal(dash.occupied_count, 1);
    assert.equal(dash.free_slot_count, 7);

    // Deep-copy immutability
    dash.hand_left = null;
    dash.backpack[0] = makeCard('fake', 'BACKPACK');
    const dash2 = engine.getSurvivorDashboard('ann');
    assert.ok(dash2.hand_left !== null);
    assert.equal(dash2.backpack[0], null);
  });

  test('M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables', () => {
    const engine = setupActiveGame();
    const snap = engine.getSnapshot();
    const sv = snap.survivors.ann;

    const armor = makeCard('chainmail_armor', 'BODY', { categories: ['ARMOR'] });
    const sword = makeCard('short_sword', 'HAND', { categories: ['MELEE'] });
    const spell = makeCard('fireball', 'HAND', { categories: ['MAGIC', 'COMBAT_SPELL'] });
    const food = makeCard('apples', 'BACKPACK', { categories: ['CONSUMABLE', 'FOOD'] });

    // Non-armor cards MUST be rejected from body_slot
    assert.throws(() => InventoryManager.placeCardInSlot(sv, sword, 'body_slot'), /INVALID_BODY_SLOT_ITEM/);
    assert.throws(() => InventoryManager.placeCardInSlot(sv, spell, 'body_slot'), /INVALID_BODY_SLOT_ITEM/);
    assert.throws(() => InventoryManager.placeCardInSlot(sv, food, 'body_slot'), /INVALID_BODY_SLOT_ITEM/);

    // BODY armor MUST be accepted
    assert.equal(InventoryManager.placeCardInSlot(sv, armor, 'body_slot'), 'body_slot');
    assert.equal(sv.body_slot.instance_id, armor.instance_id);
  });

  test('M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards', () => {
    const engine = setupActiveGame();
    const snap = engine.getSnapshot();
    const ann = snap.survivors.ann; // body_special_equipment === 'dagger'

    const w2 = makeCard('axe', 'HAND', { categories: ['MELEE'] });
    const dagger = makeCard('dagger', 'HAND', { categories: ['MELEE'] });
    InventoryManager.placeCardInSlot(ann, w2, 'hand_right');
    InventoryManager.placeCardInSlot(ann, dagger, 'body_slot'); // Allowed via Ann's body_special_equipment

    assert.equal(InventoryManager.hasThreeHandsActive(ann), true);
    const eff = InventoryManager.getEffectiveHandCards(ann);
    assert.equal(eff.length, 3);

    // Selecting 2 active cards succeeds
    const two = InventoryManager.validateActiveHandSelection(ann, [eff[0].instance_id, eff[2].instance_id]);
    assert.equal(two.length, 2);

    // Selecting all 3 simultaneously MUST throw THREE_HANDS_LIMIT_EXCEEDED
    assert.throws(
      () => InventoryManager.validateActiveHandSelection(ann, eff.map((c) => c.instance_id)),
      /THREE_HANDS_LIMIT_EXCEEDED/
    );

    // Spellbook skill also enables Three Hands from backpack spell
    const baldric = snap.survivors.baldric;
    baldric.unlocked_skills.push('spellbook');
    const sp1 = makeCard('fireball', 'HAND', { categories: ['MAGIC', 'COMBAT_SPELL'] });
    const sp2 = makeCard('mana_blast', 'HAND', { categories: ['MAGIC', 'COMBAT_SPELL'] });
    InventoryManager.placeCardInSlot(baldric, sp1, 'hand_right');
    InventoryManager.placeCardInSlot(baldric, sp2, 'backpack');
    assert.equal(InventoryManager.hasThreeHandsActive(baldric), true);
    assert.throws(
      () =>
        InventoryManager.validateActiveHandSelection(
          baldric,
          InventoryManager.getEffectiveHandCards(baldric).map((c) => c.instance_id)
        ),
      /THREE_HANDS_LIMIT_EXCEEDED/
    );
  });

  test('M1-2-01: global instance_id uniqueness holds across entire initialized game state', () => {
    const engine = setupActiveGame();
    const count = InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot());
    assert.ok(count >= 71, `Expected at least 71 unique equipment instances, got ${count}`);
  });

  test('M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING', () => {
    const engine = setupActiveGame();
    const save = engine.exportSavePayload();
    const ann = save.state.survivors.ann;
    // Move Ann into empty searchable building room 9R:room_3 and fill all 8 slots
    ann.zone_id = '9R:room_3';
    ann.hand_slots = [makeCard('axe', 'HAND'), makeCard('sword', 'HAND')];
    ann.body_slot = makeCard('leather_armor', 'BODY', { categories: ['ARMOR'] });
    ann.backpack_slots = [
      makeCard('apples', 'BACKPACK'),
      makeCard('water', 'BACKPACK'),
      makeCard('salted_meat', 'BACKPACK'),
      makeCard('plenty_of_arrows', 'BACKPACK'),
      makeCard('plenty_of_bolts', 'BACKPACK'),
    ];
    // Put a deterministic normal card on top of equipment_deck
    const incoming1 = makeCard('longbow', 'HAND', { categories: ['RANGED'] });
    save.state.decks.equipment_deck.unshift(incoming1);
    engine.loadFromSavePayload(save);

    // Search triggers BACKPACK_OVERFLOW_CHOICE
    const searchRes = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(searchRes.paused, true);
    assert.equal(searchRes.pending_type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);

    const midSnap = engine.getSnapshot();
    assert.equal(midSnap.pending_overflow_card.card.instance_id, incoming1.instance_id);
    assert.equal(midSnap.pending_input.type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);

    // While open, other actions MUST be blocked
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.MAKE_NOISE }), /PENDING_INPUT_BLOCKING/);

    // Kill App & reload via Save/Load: pending_overflow_card & pending_input survive 100% intact
    const persisted = engine.exportSavePayload();
    const engine2 = new GameEngine();
    engine2.boot(datasets);
    engine2.loadFromSavePayload(persisted);
    assert.equal(engine2.getSnapshot().pending_overflow_card.card.instance_id, incoming1.instance_id);
    assert.equal(engine2.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);

    // Illegal replace: cannot replace body_slot with HAND card
    assert.throws(
      () =>
        engine2.resolvePendingInput({
          type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
          action: 'REPLACE_EXISTING',
          discard_instance_id: engine2.getSnapshot().survivors.ann.body_slot.instance_id,
        }),
      /INVALID_BODY_SLOT_ITEM/
    );

    // Valid REPLACE_EXISTING: replace hand weapon with longbow
    const oldHandId = engine2.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
      action: 'REPLACE_EXISTING',
      discard_instance_id: oldHandId,
    });
    assert.equal(engine2.getSnapshot().pending_overflow_card, null);
    assert.equal(engine2.getSnapshot().pending_input, null);
    assert.ok(engine2.getSnapshot().survivors.ann.hand_slots.some((c) => c.instance_id === incoming1.instance_id));
    assert.ok(engine2.getSnapshot().decks.equipment_discard.some((c) => c.instance_id === oldHandId));

    // Also test DISCARD_NEW branch
    const save2 = engine2.exportSavePayload();
    save2.state.survivors.ann.searched_this_turn = false;
    save2.state.survivors.ann.has_searched_this_turn = false;
    const incoming2 = makeCard('great_sword', 'HAND');
    save2.state.decks.equipment_deck.unshift(incoming2);
    engine2.loadFromSavePayload(save2);

    engine2.performAction({ type: ACTION_TYPES.SEARCH });
    engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
      action: 'DISCARD_NEW',
    });
    assert.equal(engine2.getSnapshot().pending_overflow_card, null);
    assert.ok(engine2.getSnapshot().decks.equipment_discard.some((c) => c.instance_id === incoming2.instance_id));
  });
});

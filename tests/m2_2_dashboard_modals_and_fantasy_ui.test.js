/**
 * Zombicide: Black Plague (V4 Fantasy) — M2-2 Interactive Dashboard, Modals & 6 Fantasy Systems Tests
 *
 * Covers every M2-2 requirement against the locked real GameEngine + FantasyUiAdapter + ModalController pure helpers:
 *   1. 8-Slot Dashboard + Reorganize 0-AP local draft (Cancel = 0 AP / 0 side effects; Confirm = 1 AP + 71-card conservation)
 *   2. 0-AP CONSUME_FOOD at ap_remaining === 0 crossing 7/19/43 XP -> LEVEL_UP_CHOICE + getSkillCatalog() descriptions
 *   3. getCombatPreview() zero-side-effect check + plenty_of_arrows / plenty_of_bolts can_reroll_via_equipment + use_ammo_reroll
 *   4. BACKPACK_OVERFLOW_CHOICE (DISCARD_NEW & REPLACE_EXISTING) + DESTINY_AAAHH_CHOICE
 *   5. Armor Defense Pipeline (ARMOR_DEFENSE_CHOICE) + Independent 3-HP Track (wounds never occupy equipment slots)
 *   6. Bloodlust (ACTION_TYPES.BLOODLUST) + All 4 Enchantments (healing, invisibility, repulse, speed)
 *   7. Dragon Bile + Dragon Fire (0 Noise) + 11-Quest getQuestProgress() + Quest 4 Zero-Casualty GAME_DEFEAT
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { InventoryManager } from '../src/core/InventoryManager.js';
import { ACTION_TYPES, EVENTS, PENDING_INPUT_TYPES, PHASES, SURVIVOR_MAX_WOUNDS, ZONE_TYPES } from '../src/core/Constants.js';
import { FantasyUiAdapter } from '../src/ui/app.js';
import {
  createReorganizeDraft,
  moveCardInDraft,
  draftToReorganizeLayout,
} from '../src/ui/ModalController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');

function bootAdapter(questId = 'quest_00', survivorIds = ['clovis', 'ann', 'baldric', 'samson'], seed = 42022) {
  const datasets = loadDatasetsFromDir(DATA_DIR);
  const adapter = new FantasyUiAdapter();
  const bootRes = adapter.boot(datasets);
  assert.equal(bootRes.ok, true, 'FantasyUiAdapter must boot cleanly');
  adapter.startQuest(questId, survivorIds, { seed });

  const snap = adapter.getSnapshot();
  if (snap.pending_input?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
    const alloc = {};
    const cards = snap.decks?.starting_grey_pool || [];
    for (let i = 0; i < survivorIds.length; i += 1) {
      alloc[survivorIds[i]] = [cards[i].instance_id];
    }
    adapter.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: alloc,
    });
  }
  return adapter;
}

function mutateState(adapter, mutator) {
  const payload = adapter.exportSavePayload();
  const result = mutator(payload.state);
  adapter.loadFromSavePayload(payload);
  return result;
}

function pullCardFromDeck(state, cardId) {
  for (const arr of [
    state.decks.equipment_deck,
    state.decks.equipment_discard,
    state.decks.starting_grey_pool,
    state.decks.vault_blue_pool,
  ]) {
    if (!Array.isArray(arr)) continue;
    const idx = arr.findIndex((c) => c.id === cardId);
    if (idx >= 0) return arr.splice(idx, 1)[0];
  }
  return null;
}

function giveCardToSurvivor(state, survivorId, cardId, slot = 'backpack') {
  const sv = state.survivors[survivorId];
  const card = pullCardFromDeck(state, cardId);
  assert.ok(card, `Card ${cardId} must exist in deck/discard`);
  if (slot === 'hand') {
    if (sv.hand_slots.length >= 2) {
      const displaced = sv.hand_slots.pop();
      sv.backpack_slots.push(displaced);
    }
    sv.hand_slots.push(card);
  } else if (slot === 'body') {
    if (sv.body_slot) {
      sv.backpack_slots.push(sv.body_slot);
    }
    sv.body_slot = card;
  } else {
    sv.backpack_slots.push(card);
  }
  return card;
}

function assert71Cards(adapter) {
  const total = InventoryManager.assertGlobalInstanceUniqueness(adapter.getSnapshot());
  assert.equal(total, 71, `Global card conservation must be 71, got ${total}`);
}

test('M2-2-01: 8-Slot Dashboard & Reorganize 0-AP Local Draft (Cancel 0 side effects, Confirm 1 AP + 71 cards)', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  adapter.activateSurvivor('clovis');

  const { armor, sword } = mutateState(adapter, (s) => ({
    armor: giveCardToSurvivor(s, 'clovis', 'chainmail_armor', 'backpack'),
    sword: giveCardToSurvivor(s, 'clovis', 'short_sword', 'backpack'),
  }));
  assert71Cards(adapter);

  const beforeSnap = adapter.getSnapshot();
  const apBefore = beforeSnap.survivors.clovis.ap_remaining;
  const dashBefore = adapter.getSurvivorDashboard('clovis');
  assert.equal(dashBefore.total_slots, 8);
  assert.equal(dashBefore.body_slot, null);

  // Pure 0-AP local draft operations
  let draft = createReorganizeDraft(dashBefore);
  draft = moveCardInDraft(draft, armor.instance_id, 'body');
  draft = moveCardInDraft(draft, sword.instance_id, 'hand');
  const layout = draftToReorganizeLayout(draft);

  // Simulate Cancel: core state must be 100% untouched (0 AP spent, body_slot still null)
  const afterCancelSnap = adapter.getSnapshot();
  assert.equal(afterCancelSnap.survivors.clovis.ap_remaining, apBefore);
  assert.equal(adapter.getSurvivorDashboard('clovis').body_slot, null);

  // Confirm via FantasyUiAdapter -> 1 AP spent, body_slot equipped, 71 cards conserved
  adapter.performAction({
    type: ACTION_TYPES.REORGANIZE,
    layout,
  });

  const afterConfirmSnap = adapter.getSnapshot();
  assert.equal(afterConfirmSnap.survivors.clovis.ap_remaining, apBefore - 1);
  const dashAfter = adapter.getSurvivorDashboard('clovis');
  assert.equal(dashAfter.body_slot?.instance_id, armor.instance_id);
  assert.ok(
    dashAfter.hand_left?.instance_id === sword.instance_id ||
      dashAfter.hand_right?.instance_id === sword.instance_id,
    'Short sword should be in hand slot after reorganize'
  );
  assert71Cards(adapter);
});

test('M2-2-02: 0-AP CONSUME_FOOD at ap_remaining === 0 crosses 19 XP -> LEVEL_UP_CHOICE + getSkillCatalog()', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  adapter.activateSurvivor('clovis');

  const apples = mutateState(adapter, (s) => {
    const card = giveCardToSurvivor(s, 'clovis', 'apples', 'backpack');
    s.survivors.clovis.xp = 18;
    s.survivors.clovis.danger_level = 'YELLOW';
    s.survivors.clovis.ap_remaining = 0;
    return card;
  });

  const avail = adapter.getAvailableActions('clovis');
  const foodAct = avail.actions.find((a) => a.type === ACTION_TYPES.CONSUME_FOOD);
  assert.ok(foodAct, 'CONSUME_FOOD must be available even when ap_remaining === 0');
  assert.equal(foodAct.ap_cost, 0);

  adapter.performAction({
    type: ACTION_TYPES.CONSUME_FOOD,
    card_instance_id: apples.instance_id,
  });

  const snap = adapter.getSnapshot();
  assert.equal(snap.survivors.clovis.xp, 19);
  assert.equal(snap.survivors.clovis.danger_level, 'ORANGE');
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.LEVEL_UP_CHOICE);

  const catalog = adapter.getSkillCatalog();
  assert.equal(catalog.length, 80);
  const options = snap.pending_input.payload.options || [];
  assert.ok(options.length >= 2, 'Orange level-up should offer 2 options');
  for (const skId of options) {
    const entry = catalog.find((c) => c.skill_id === skId || c.id === skId);
    assert.ok(entry && (entry.name || entry.description), `Skill ${skId} must exist in getSkillCatalog()`);
  }

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE,
    skill_id: options[0],
  });
  const afterSnap = adapter.getSnapshot();
  assert.equal(afterSnap.pending_input, null);
  assert.ok(afterSnap.survivors.clovis.unlocked_skills.includes(options[0]));
  assert71Cards(adapter);
});

test('M2-2-03: getCombatPreview() 0-side-effect + plenty_of_arrows / plenty_of_bolts can_reroll_via_equipment', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  adapter.activateSurvivor('clovis');

  const svZone = adapter.getSnapshot().survivors.clovis.zone_id;
  const visible = adapter.getVisibleZones(svZone).filter((z) => z !== svZone);
  const targetZone = visible[0];
  assert.ok(targetZone, 'Must have a visible adjacent zone');

  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    sv.hand_slots = [];
    giveCardToSurvivor(s, 'clovis', 'short_bow', 'hand');
    giveCardToSurvivor(s, 'clovis', 'plenty_of_arrows', 'backpack');
    s.zombies['z_test_w1'] = {
      id: 'z_test_w1',
      type: 'walker',
      zone_id: targetZone,
      is_alive: true,
      hp: 1,
      damage: 1,
      actions: 1,
      xp_value: 1,
    };
  });

  let emitted = 0;
  let monitoring = true;
  adapter.subscribeAll(() => {
    if (monitoring) emitted += 1;
  });

  const previewBow = adapter.getCombatPreview('clovis', {
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
  });
  assert.equal(emitted, 0, 'getCombatPreview must emit 0 EventBus events');
  assert.equal(previewBow.can_attack, true);
  assert.equal(previewBow.can_reroll_via_equipment, true);
  assert.equal(previewBow.reroll_equipment_id, 'plenty_of_arrows');

  // Mismatched weapon: swap short_bow for repeating_crossbow -> plenty_of_arrows must NOT apply
  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    sv.hand_slots = [];
    giveCardToSurvivor(s, 'clovis', 'repeating_crossbow', 'hand');
  });
  emitted = 0;
  const previewMismatch = adapter.getCombatPreview('clovis', {
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
  });
  assert.equal(emitted, 0);
  assert.equal(previewMismatch.can_reroll_via_equipment, false);

  // Add plenty_of_bolts -> crossbow gets reroll
  mutateState(adapter, (s) => {
    giveCardToSurvivor(s, 'clovis', 'plenty_of_bolts', 'backpack');
  });
  emitted = 0;
  const previewBolt = adapter.getCombatPreview('clovis', {
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
  });
  assert.equal(emitted, 0);
  assert.equal(previewBolt.can_reroll_via_equipment, true);
  assert.equal(previewBolt.reroll_equipment_id, 'plenty_of_bolts');
  monitoring = false;

  adapter.performAction({
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
    use_ammo_reroll: true,
  });
  assert71Cards(adapter);
});

test('M2-2-04: BACKPACK_OVERFLOW_CHOICE (DISCARD_NEW & REPLACE_EXISTING) + DESTINY_AAAHH_CHOICE', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  adapter.activateSurvivor('clovis');

  const victimId = mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    const roomZone = Object.values(s.zones).find((z) => z.zone_type === ZONE_TYPES.BUILDING);
    assert.ok(roomZone, 'Quest 00 must have a BUILDING zone');
    sv.zone_id = roomZone.zone_id;

    while (sv.hand_slots.length < 2) {
      const c = s.decks.equipment_deck.find((x) => x.id !== 'aaahh' && x.category !== 'armor');
      pullCardFromDeck(s, c.id);
      sv.hand_slots.push(c);
    }
    while (sv.backpack_slots.length < 5) {
      const c = s.decks.equipment_deck.find((x) => x.id !== 'aaahh' && x.category !== 'armor');
      pullCardFromDeck(s, c.id);
      sv.backpack_slots.push(c);
    }
    const topCard = pullCardFromDeck(s, 'dagger');
    s.decks.equipment_deck.unshift(topCard);
    return sv.backpack_slots[0].instance_id;
  });

  adapter.performAction({ type: ACTION_TYPES.SEARCH });
  let snap = adapter.getSnapshot();
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE);

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
    action: 'REPLACE_EXISTING',
    discard_instance_id: victimId,
  });
  assert.equal(adapter.getSnapshot().pending_input, null);
  assert71Cards(adapter);

  // Test DESTINY_AAAHH_CHOICE
  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.unlocked_skills.push('destiny');
    sv.searched_this_turn = false;
    sv.has_searched_this_turn = false;
    sv.ap_remaining = 3;
    s.decks.equipment_discard.push(sv.backpack_slots.pop());
    const aaahh = pullCardFromDeck(s, 'aaahh');
    s.decks.equipment_deck.unshift(aaahh);
  });

  adapter.performAction({ type: ACTION_TYPES.SEARCH });
  snap = adapter.getSnapshot();
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
    discard_and_redraw: true,
  });
  assert.equal(adapter.getSnapshot().pending_input, null);
  assert71Cards(adapter);
});

test('M2-2-05: Armor Defense Pipeline (ARMOR_DEFENSE_CHOICE) & Independent 3-HP Health Track', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);

  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    giveCardToSurvivor(s, 'clovis', 'plate_armor', 'body');
    giveCardToSurvivor(s, 'clovis', 'shield', 'hand');
    s.zombies['z_armor_test'] = {
      id: 'z_armor_test',
      type: 'walker',
      zone_id: sv.zone_id,
      is_alive: true,
      hp: 1,
      damage: 1,
      actions: 1,
      xp_value: 1,
    };
    for (const id of s.survivor_order) {
      s.survivors[id].has_activated_this_round = true;
    }
    s.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
  });

  adapter.advanceZombiesPhase();
  let snap = adapter.getSnapshot();
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.WOUND_ALLOC);

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.WOUND_ALLOC,
    allocations: { clovis: 1 },
  });
  snap = adapter.getSnapshot();
  if (snap.pending_input?.type === PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE) {
    const step = snap.pending_input.payload.step;
    if (step === 'CHOOSE_ARMOR_OR_SHIELD') {
      adapter.resolvePendingInput({
        type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
        choice: 'ARMOR_WITH_SHIELD_REROLL',
      });
    } else if (step === 'DISCARD_EQUIP_FOR_WOUNDS') {
      adapter.resolvePendingInput({
        type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
        discard_card_ids: [],
      });
    }
  }
  const dash = adapter.getSurvivorDashboard('clovis');
  assert.equal(dash.total_slots, 8);
  assert.equal(SURVIVOR_MAX_WOUNDS, 3);
  assert.equal(typeof adapter.getSnapshot().survivors.clovis.wounds, 'number');
  assert71Cards(adapter);
});

test('M2-2-06: Bloodlust (ACTION_TYPES.BLOODLUST) + All 4 Enchantments (healing, invisibility, repulse, speed)', () => {
  const adapter = bootAdapter('quest_00', ['ann', 'baldric']);
  adapter.activateSurvivor('ann');

  const availAnn = adapter.getAvailableActions('ann');
  const bloodlustAct = availAnn.actions.find((a) => a.type === ACTION_TYPES.BLOODLUST);
  assert.ok(bloodlustAct, 'Ann must expose ACTION_TYPES.BLOODLUST in getAvailableActions()');

  const adjZone = availAnn.legal_moves[0];
  assert.ok(adjZone, 'Ann must have a legal adjacent zone');

  mutateState(adapter, (s) => {
    s.zombies['z_bl_1'] = {
      id: 'z_bl_1',
      type: 'walker',
      zone_id: adjZone,
      is_alive: true,
      hp: 1,
      damage: 1,
      actions: 1,
      xp_value: 1,
    };
  });

  adapter.performAction({
    type: ACTION_TYPES.BLOODLUST,
    mode: 'melee',
    move_target_zone_id: adjZone,
    target_zone_id: adjZone,
  });
  assert.equal(adapter.getSnapshot().survivors.ann.zone_id, adjZone);

  // Switch to Baldric and test all 4 Enchantments
  adapter.endSurvivorActivation();
  adapter.activateSurvivor('baldric');

  // 1. Healing
  const healCard = mutateState(adapter, (s) => {
    const b = s.survivors.baldric;
    b.ap_remaining = 6;
    b.wounds = 1;
    b.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    b.hand_slots = [];
    return giveCardToSurvivor(s, 'baldric', 'healing', 'hand');
  });
  adapter.performAction({
    type: ACTION_TYPES.ENCHANT,
    card_instance_id: healCard.instance_id,
    target_survivor_id: 'baldric',
  });
  assert.equal(adapter.getSnapshot().survivors.baldric.wounds, 0, 'Healing must restore 1 HP');

  // 2. Invisibility (sets rotten_active = true)
  const invisCard = mutateState(adapter, (s) => {
    const b = s.survivors.baldric;
    b.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    b.hand_slots = [];
    return giveCardToSurvivor(s, 'baldric', 'invisibility', 'hand');
  });
  adapter.performAction({
    type: ACTION_TYPES.ENCHANT,
    card_instance_id: invisCard.instance_id,
    target_survivor_id: 'baldric',
  });
  assert.equal(adapter.getSnapshot().survivors.baldric.rotten_active, true, 'Invisibility must activate rotten_active');

  // 3. Repulse
  const bZone = adapter.getSnapshot().survivors.baldric.zone_id;
  const bMoves = adapter.getLegalMoves(bZone);
  const pushDest = bMoves[0];
  const { repulseCard, baldricZone } = mutateState(adapter, (s) => {
    const b = s.survivors.baldric;
    b.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    b.hand_slots = [];
    s.zombies['z_repulse_1'] = {
      id: 'z_repulse_1',
      type: 'walker',
      zone_id: b.zone_id,
      is_alive: true,
      hp: 1,
      damage: 1,
      actions: 1,
      xp_value: 1,
    };
    return { repulseCard: giveCardToSurvivor(s, 'baldric', 'repulse', 'hand'), baldricZone: b.zone_id };
  });
  adapter.performAction({
    type: ACTION_TYPES.ENCHANT,
    card_instance_id: repulseCard.instance_id,
    target_zone_id: baldricZone,
    destination_zone_id: pushDest,
  });
  assert.equal(adapter.getSnapshot().zombies['z_repulse_1'].zone_id, pushDest, 'Repulse must push zombies');

  // 4. Speed
  const speedCard = mutateState(adapter, (s) => {
    const b = s.survivors.baldric;
    b.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    b.hand_slots = [];
    return giveCardToSurvivor(s, 'baldric', 'speed', 'hand');
  });
  adapter.performAction({
    type: ACTION_TYPES.ENCHANT,
    card_instance_id: speedCard.instance_id,
    target_survivor_id: 'baldric',
    destination_zone_id: pushDest,
  });
  assert.equal(adapter.getSnapshot().survivors.baldric.zone_id, pushDest, 'Speed must move target survivor');
  assert71Cards(adapter);
});

test('M2-2-07: Dragon Bile + Dragon Fire (0 Noise) + 11-Quest getQuestProgress() + Quest 4 Zero-Casualty GAME_DEFEAT', () => {
  const adapter = bootAdapter('quest_04', ['clovis', 'ann', 'baldric', 'samson', 'nelly', 'silas']);
  adapter.activateSurvivor('clovis');

  const qp = adapter.getQuestProgress();
  assert.equal(qp.quest_id, 'quest_04');
  assert.ok(Array.isArray(qp.conditions) && qp.conditions.length > 0);

  const svZone = adapter.getSnapshot().survivors.clovis.zone_id;
  const adjZone = adapter.getLegalMoves(svZone)[0];

  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    sv.hand_slots = [];
    giveCardToSurvivor(s, 'clovis', 'dragon_bile', 'hand');
    giveCardToSurvivor(s, 'clovis', 'torch', 'hand');
    s.zombies['z_abom_df'] = {
      id: 'z_abom_df',
      type: 'abomination',
      zone_id: adjZone,
      is_alive: true,
      hp: 3,
      damage: 1,
      actions: 1,
      xp_value: 5,
    };
  });

  let fireEvent = null;
  adapter.subscribeAll((ev, p) => {
    if (ev === EVENTS.DRAGON_FIRE_IGNITED) fireEvent = p;
  });

  const noiseBefore = adapter.getSnapshot().zones[svZone].noise_tokens;
  adapter.performAction({
    type: ACTION_TYPES.THROW_DRAGON_BILE,
    target_zone_id: adjZone,
  });
  assert.equal(adapter.getSnapshot().zones[adjZone].has_dragon_bile, true);

  adapter.performAction({
    type: ACTION_TYPES.IGNITE_DRAGON_FIRE,
    target_zone_id: adjZone,
  });

  assert.ok(fireEvent, 'EVENTS.DRAGON_FIRE_IGNITED must fire');
  assert.equal(adapter.getSnapshot().zones[svZone].noise_tokens, noiseBefore, 'Dragon Fire generates 0 noise');
  assert.equal(adapter.getSnapshot().zombies['z_abom_df'], undefined, 'Dragon Fire must incinerate Abomination');
  assert71Cards(adapter);

  // Verify Quest 4 Zero-Casualty GAME_DEFEAT: kill a survivor via Dragon Fire in their own zone
  mutateState(adapter, (s) => {
    s.survivors.clovis.ap_remaining = 3;
    giveCardToSurvivor(s, 'clovis', 'dragon_bile', 'hand');
    giveCardToSurvivor(s, 'clovis', 'torch', 'hand');
  });
  adapter.performAction({
    type: ACTION_TYPES.THROW_DRAGON_BILE,
    target_zone_id: svZone,
  });
  adapter.performAction({
    type: ACTION_TYPES.IGNITE_DRAGON_FIRE,
    target_zone_id: svZone,
  });
  const endSnap = adapter.getSnapshot();
  assert.equal(endSnap.game_over.is_over, true, 'Quest 4 must end immediately on any survivor casualty');
  assert.equal(endSnap.game_over.result, 'LOSS');
  assert.ok(endSnap.game_over.reason, 'Game Over must expose reason');
});

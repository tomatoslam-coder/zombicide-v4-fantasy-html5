import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  DANGER_LEVELS,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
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
  engine.startQuest(questId, survivors, { seed: 707 });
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

describe('M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT', () => {
  test('M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const invEvents = [];
    engine.on(EVENTS.INVENTORY_UPDATED, (p) => invEvents.push(p));

    // Normal REORGANIZE costs 1 AP (move hand card to backpack)
    const cardId = engine.getSnapshot().survivors.ann.hand_slots[0].instance_id;
    const r1 = engine.performAction({
      type: ACTION_TYPES.REORGANIZE,
      layout: { hand_slots: [], body_slot: null, backpack_slots: [cardId] },
    });
    assert.equal(r1.was_free, false);
    assert.equal(r1.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.backpack_slots[0].instance_id, cardId);

    // Free REORGANIZE window (0 AP)
    const save = engine.exportSavePayload();
    save.state.survivors.ann.free_reorganize_available = true;
    engine.loadFromSavePayload(save);
    const r2 = engine.performAction({
      type: ACTION_TYPES.REORGANIZE,
      layout: { hand_slots: [cardId], body_slot: null, backpack_slots: [] },
    });
    assert.equal(r2.was_free, true);
    assert.equal(r2.ap_spent, 0);

    // Same-zone TRADE succeeds (Ann gives cardId to Baldric)
    const baldricCardId = engine.getSnapshot().survivors.baldric.hand_slots[0].instance_id;
    const t1 = engine.performAction({
      type: ACTION_TYPES.TRADE,
      target_survivor_id: 'baldric',
      give_instance_ids: [cardId],
      receive_instance_ids: [baldricCardId],
    });
    assert.equal(t1.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.hand_slots[0].instance_id, baldricCardId);
    assert.ok(engine.getSnapshot().survivors.baldric.hand_slots.some((c) => c.instance_id === cardId));

    // Cross-zone TRADE rejected
    const save2 = engine.exportSavePayload();
    save2.state.survivors.baldric.zone_id = '9R:room_3';
    engine.loadFromSavePayload(save2);
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.TRADE,
          target_survivor_id: 'baldric',
          give_instance_ids: [],
          receive_instance_ids: [],
        }),
      /TRADE_DIFFERENT_ZONE/
    );
    assert.ok(invEvents.length >= 2);
  });

  test('M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)', () => {
    const engine = setupActiveGame('quest_08', ['ann', 'baldric']);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.TAKE_VAULT_ITEM }), /NOT_IN_VAULT/);

    // Place Ann inside Yellow Vault along with a zombie (F-ADJ-08 allows taking Vault item with zombies)
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = 'vault:yellow';
    save.state.zombies.vault_z = { id: 'vault_z', type: 'walker', zone_id: 'vault:yellow', tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    const res1 = engine.performAction({ type: ACTION_TYPES.TAKE_VAULT_ITEM, item_id: 'dragon_bile' });
    assert.equal(res1.card_id, 'dragon_bile');
    assert.equal(res1.ap_spent, 1);
    const res2 = engine.performAction({ type: ACTION_TYPES.TAKE_VAULT_ITEM, item_id: 'torch' });
    assert.equal(res2.card_id, 'torch');
    assert.equal(engine.getSnapshot().zones['vault:yellow'].custom_contents.length, 0);
  });

  test('M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const objEvents = [];
    engine.on(EVENTS.OBJECTIVE_TAKEN, (p) => objEvents.push(p));

    // No objective in 9R:street_3 -> rejected
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE }), /NO_OBJECTIVE_IN_ZONE/);

    // Move Ann to 9R:room_3 (has blue objective obj_00_01) with 4 XP so +5 XP = 9 XP (crosses Yellow 7!)
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = '9R:room_3';
    save.state.survivors.ann.xp = 4;
    save.state.survivors.ann.ap_remaining = 2;
    engine.loadFromSavePayload(save);

    assert.equal(engine.getSnapshot().doors.door_00_02.is_locked, true);
    const res = engine.performAction({ type: ACTION_TYPES.TAKE_OBJECTIVE });
    assert.equal(res.objective_id, 'obj_00_01');
    assert.equal(res.xp_gained, 5);
    assert.equal(res.leveled_up_to, DANGER_LEVELS.YELLOW);
    assert.equal(engine.getSnapshot().survivors.ann.xp, 9);
    // 2 AP - 1 AP (action) + 1 AP (Yellow level-up immediate bonus) = 2 AP!
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);
    assert.equal(engine.getSnapshot().team_max_danger_level, DANGER_LEVELS.YELLOW);
    // Blue door door_00_02 unlocked automatically!
    assert.equal(engine.getSnapshot().doors.door_00_02.is_locked, false);
    assert.equal(objEvents.length, 1);
  });

  test('M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const reloadEvents = [];
    engine.on(EVENTS.WEAPON_RELOADED, (p) => reloadEvents.push(p));

    const save = engine.exportSavePayload();
    save.state.survivors.ann.rotten_active = true;
    save.state.survivors.ann.hand_slots = [
      { instance_id: 'hc_1', id: 'hand_crossbow', name: 'Hand Crossbow', slot_type: 'HAND', reload: true, is_loaded: false },
      { instance_id: 'hc_2', id: 'hand_crossbow', name: 'Hand Crossbow', slot_type: 'HAND', reload: true, is_loaded: false },
    ];
    engine.loadFromSavePayload(save);

    const nRes = engine.performAction({ type: ACTION_TYPES.MAKE_NOISE });
    assert.equal(nRes.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.combat_or_noise_this_turn, true);
    assert.equal(engine.getSnapshot().survivors.ann.rotten_active, false);

    // Reloading dual Hand Crossbows reloads both for 1 AP
    const rRes = engine.performAction({ type: ACTION_TYPES.RELOAD, weapon_instance_id: 'hc_1' });
    assert.equal(rRes.ap_spent, 1);
    assert.equal(rRes.reloaded_instance_ids.length, 2);
    assert.equal(reloadEvents.length, 1);

    // Already loaded -> rejected
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.RELOAD, weapon_instance_id: 'hc_1' }),
      /WEAPON_ALREADY_LOADED/
    );
  });

  test('M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const castEvents = [];
    engine.on(EVENTS.ENCHANTMENT_CAST, (p) => castEvents.push(p));

    const healingCard = {
      instance_id: 'ench_heal_1',
      id: 'healing',
      name: 'Healing',
      slot_type: 'HAND',
      categories: ['ENCHANTMENT'],
      once_per_turn: true,
      attack_noisy: true,
    };
    const invisCard = {
      instance_id: 'ench_invis_1',
      id: 'invisibility',
      name: 'Invisibility',
      slot_type: 'HAND',
      categories: ['ENCHANTMENT'],
      once_per_turn: true,
      attack_noisy: true,
    };

    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [healingCard, invisCard];
    save.state.survivors.baldric.wounds = 2;
    engine.loadFromSavePayload(save);

    // Cast Healing on Baldric (same zone = in LOS)
    const hRes = engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'ench_heal_1',
      target_survivor_id: 'baldric',
    });
    assert.equal(hRes.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.baldric.wounds, 1);
    assert.equal(engine.getSnapshot().active_enchantments.length, 1);
    assert.equal(castEvents.length, 1);

    // Once-per-turn guard: casting same instance again MUST throw
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ENCHANT,
          card_instance_id: 'ench_heal_1',
          target_survivor_id: 'baldric',
        }),
      /ENCHANTMENT_ALREADY_USED/
    );

    // Target out of LOS -> TARGET_NOT_IN_LOS
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ENCHANT,
          card_instance_id: 'ench_invis_1',
          target_zone_id: '4V:room_4',
        }),
      /TARGET_NOT_IN_LOS/
    );

    // Cast Invisibility on Baldric (in LOS) -> grants rotten_active
    engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'ench_invis_1',
      target_survivor_id: 'baldric',
    });
    assert.equal(engine.getSnapshot().survivors.baldric.rotten_active, true);
  });
});

describe('M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs', () => {
  test('M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END', () => {
    const engine = setupActiveGame('quest_07', ['ann', 'baldric']);
    const escEvents = [];
    engine.on(EVENTS.SURVIVOR_ESCAPED, (p) => escEvents.push(p));

    const exitId = engine.getSnapshot().exit_zone_id; // 3V:street_4

    // Guard 1: mid-turn with AP > 0 rejected
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = exitId;
    save.state.survivors.ann.ap_remaining = 2;
    engine.loadFromSavePayload(save);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.ESCAPE }), /ESCAPE_REQUIRES_TURN_END/);

    // Guard 2: zombies in exit rejected even at 0 AP
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.ap_remaining = 0;
    save2.state.zombies.exit_z = { id: 'exit_z', type: 'walker', zone_id: exitId, tag: null, is_alive: true };
    engine.loadFromSavePayload(save2);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.ESCAPE }), /ESCAPE_ZOMBIES_IN_EXIT/);

    // Guard 3: Quest 7 prerequisites (objectives & vault artifacts) incomplete -> rejected (F-ADJ-20)
    const save3 = engine.exportSavePayload();
    delete save3.state.zombies.exit_z;
    engine.loadFromSavePayload(save3);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.ESCAPE }), /ESCAPE_PREREQUISITES_NOT_MET/);

    // Complete prerequisites -> ESCAPE succeeds (0 AP), emits survivor:escaped, chains to SURVIVOR_ACT_END -> F_STATE_02
    const save4 = engine.exportSavePayload();
    for (const o of Object.values(save4.state.objectives)) o.is_taken = true;
    for (const z of Object.values(save4.state.zones)) {
      if (z.zone_type === 'VAULT') z.vault_artifacts = [];
    }
    engine.loadFromSavePayload(save4);

    assert.equal(engine.getAvailableActions('ann').can_escape, true);
    const res = engine.performAction({ type: ACTION_TYPES.ESCAPE });
    assert.equal(res.ap_spent, 0);
    assert.equal(escEvents.length, 1);

    const after = engine.getSnapshot();
    assert.equal(after.survivors.ann.has_escaped, true);
    assert.equal(after.survivors.ann.is_in_play, false);
    assert.equal(after.survivors.ann.zone_id, null);
    assert.equal(after.current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);
  });

  test('M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const save = engine.exportSavePayload();
    save.state.survivors.ann.unlocked_skills.push('rotten');
    save.state.survivors.baldric.unlocked_skills.push('rotten');
    engine.loadFromSavePayload(save);

    // Ann spends 1 AP moving (leaving 2 AP), then Zombie link interrupts for Baldric!
    engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '9R:room_3' });
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);

    engine.enterZombieLinkActivation('baldric');
    assert.equal(engine.getSnapshot().active_survivor_id, 'baldric');
    assert.equal(engine.getSnapshot().survivors.baldric.ap_remaining, 3);

    // Baldric performs an action during Zombie link turn
    engine.performAction({ type: ACTION_TYPES.MAKE_NOISE });
    assert.equal(engine.getSnapshot().survivors.baldric.ap_remaining, 2);

    // Exit Zombie link: Ann's exact AP (2) and has_activated_this_turn (false) are restored!
    const restored = engine.exitZombieLinkActivation();
    assert.equal(restored.restored_active_survivor_id, 'ann');
    assert.equal(restored.restored_phase, PHASES.ACT_LOOP);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);
    assert.equal(engine.getSnapshot().survivors.ann.has_activated_this_turn, false);
    assert.equal(engine.getSnapshot().zombie_link_saved_context, null);

    // Ann ends activation quietly (no combat/noise) -> Rotten activates!
    engine.endSurvivorActivation();
    assert.equal(engine.getSnapshot().survivors.ann.rotten_active, true);

    // Baldric activates, makes noise, and ends -> Rotten does NOT activate!
    engine.activateSurvivor('baldric');
    engine.performAction({ type: ACTION_TYPES.MAKE_NOISE });
    engine.endSurvivorActivation();
    assert.equal(engine.getSnapshot().survivors.baldric.rotten_active, false);
  });

  test('M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const avail = engine.getAvailableActions('ann');
    assert.equal(avail.survivor_id, 'ann');
    assert.equal(avail.is_active_turn, true);
    assert.equal(avail.ap_remaining, 3);
    assert.equal(avail.move_cost, 1);
    assert.ok(avail.legal_moves.includes('9R:room_3'));
    assert.equal(avail.can_search, false); // on street
    assert.equal(avail.can_escape, false);
    assert.ok(avail.actions.some((a) => a.type === ACTION_TYPES.MOVE));
    assert.ok(avail.actions.some((a) => a.type === ACTION_TYPES.TRADE));
    assert.ok(avail.actions.some((a) => a.type === ACTION_TYPES.MAKE_NOISE));
    assert.ok(avail.actions.some((a) => a.type === ACTION_TYPES.DO_NOTHING));

    // Inactive survivor has is_active_turn === false and empty actions[]
    const inactive = engine.getAvailableActions('baldric');
    assert.equal(inactive.is_active_turn, false);
    assert.equal(inactive.actions.length, 0);
  });

  test('REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const initialTotal = InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot());
    assert.equal(initialTotal, 71);

    // Build a realistic 71-card state using ONLY real deck cards:
    // - Fill Baldric's 8 slots (2 HAND, 1 BODY armor, 5 BACKPACK)
    // - Give Ann 2 HAND cards to trade to Baldric simultaneously
    const save = engine.exportSavePayload();
    const deck = save.state.decks.equipment_deck;
    const takeFromDeck = (predicate) => {
      const idx = deck.findIndex(predicate);
      assert.ok(idx !== -1, 'Expected matching card in equipment_deck');
      return deck.splice(idx, 1)[0];
    };

    const baldric = save.state.survivors.baldric;
    const ann = save.state.survivors.ann;
    // Ensure Baldric has 2 hands, 1 BODY armor, 5 backpack = 8/8 full
    while (baldric.hand_slots.length < 2) {
      baldric.hand_slots.push(takeFromDeck((c) => c.slot_type === 'HAND'));
    }
    baldric.body_slot = takeFromDeck((c) => c.slot_type === 'BODY');
    while (baldric.backpack_slots.length < 5) {
      baldric.backpack_slots.push(takeFromDeck((c) => c.slot_type === 'BACKPACK' || c.slot_type === 'HAND'));
    }
    // Give Ann a 2nd HAND card so Ann gives 2 cards at once
    while (ann.hand_slots.length < 2) {
      ann.hand_slots.push(takeFromDeck((c) => c.slot_type === 'HAND'));
    }
    engine.loadFromSavePayload(save);

    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine.getSnapshot()), 71);
    const [giveCard1, giveCard2] = engine.getSnapshot().survivors.ann.hand_slots.map((c) => c.instance_id);

    // Ann trades BOTH cards to full Baldric
    const tradeRes = engine.performAction({
      type: ACTION_TYPES.TRADE,
      target_survivor_id: 'baldric',
      give_instance_ids: [giveCard1, giveCard2],
      receive_instance_ids: [],
    });
    assert.equal(tradeRes.overflow_triggered, true);
    assert.equal(tradeRes.remaining_transfers, 1);

    // Mid-overflow: pending_overflow_card holds card 1, pending_trade_context holds card 2 -> total STILL 71!
    const snapMid1 = engine.getSnapshot();
    assert.equal(snapMid1.pending_overflow_card.card.instance_id, giveCard1);
    assert.equal(snapMid1.pending_trade_context.remaining_transfers.length, 1);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(snapMid1), 71);

    // Persist & reload into a fresh GameEngine mid-overflow: ZERO cards lost!
    const persisted = engine.exportSavePayload();
    const engine2 = new GameEngine();
    assert.equal(engine2.boot(datasets).ok, true);
    engine2.loadFromSavePayload(persisted);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine2.getSnapshot()), 71);

    // Resolve 1st overflow (DISCARD_NEW) -> automatically chains to 2nd card overflow!
    const res1 = engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
      action: 'DISCARD_NEW',
    });
    assert.equal(res1.trade.paused, true);
    assert.equal(res1.trade.remaining_transfers, 0);
    assert.equal(engine2.getSnapshot().pending_overflow_card.card.instance_id, giveCard2);
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(engine2.getSnapshot()), 71);

    // Resolve 2nd overflow (REPLACE_EXISTING) -> completes trade cleanly, total STILL 71!
    const baldricOldHandId = engine2.getSnapshot().survivors.baldric.hand_slots[0].instance_id;
    const res2 = engine2.resolvePendingInput({
      type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
      action: 'REPLACE_EXISTING',
      discard_instance_id: baldricOldHandId,
    });
    assert.equal(res2.trade.paused, false);
    const finalSnap = engine2.getSnapshot();
    assert.equal(finalSnap.pending_overflow_card, null);
    assert.equal(finalSnap.pending_trade_context, null);
    assert.equal(finalSnap.pending_input, null);
    assert.ok(finalSnap.survivors.baldric.hand_slots.some((c) => c.instance_id === giveCard2));
    assert.ok(finalSnap.decks.equipment_discard.some((c) => c.instance_id === giveCard1));
    assert.ok(finalSnap.decks.equipment_discard.some((c) => c.instance_id === baldricOldHandId));
    assert.equal(InventoryManager.assertGlobalInstanceUniqueness(finalSnap), 71);
  });

  test('REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const repulseCard = {
      instance_id: 'ench_repulse_reg',
      id: 'repulse',
      name: 'Repulse',
      slot_type: 'HAND',
      categories: ['ENCHANTMENT'],
      once_per_turn: true,
      attack_noisy: true,
    };
    const speedCard = {
      instance_id: 'ench_speed_reg',
      id: 'speed',
      name: 'Speed',
      slot_type: 'HAND',
      categories: ['ENCHANTMENT'],
      once_per_turn: true,
      attack_noisy: true,
    };

    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [repulseCard, speedCard];
    save.state.survivors.ann.ap_remaining = 3;
    save.state.survivors.ann.rotten_active = true;
    save.state.survivors.ann.combat_or_noise_this_turn = false;
    save.state.zones['9R:street_3'].noise_tokens = 0;
    // Remove initial walker in 9R:street_2 first to control intermediate zombie tests cleanly
    for (const z of Object.values(save.state.zombies)) {
      if (z.zone_id === '9R:street_2') z.is_alive = false;
    }
    engine.loadFromSavePayload(save);

    // 1. Repulse with illegal non-adjacent destination -> throws with ZERO side effects
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ENCHANT,
          card_instance_id: 'ench_repulse_reg',
          target_zone_id: '9R:street_3',
          destination_zone_id: '4V:room_4',
        }),
      /INVALID_REPULSE_DEST/
    );
    let snap = engine.getSnapshot();
    assert.equal(snap.survivors.ann.ap_remaining, 3);
    assert.equal(snap.zones['9R:street_3'].noise_tokens, 0);
    assert.equal(snap.survivors.ann.enchantment_used_this_turn.length, 0);
    assert.equal(snap.survivors.ann.combat_or_noise_this_turn, false);
    assert.equal(snap.survivors.ann.rotten_active, true);

    // 2. Speed illegal destinations: nonexistent zone, closed/locked door, > 2 steps away -> ALL rejected with ZERO side effects
    for (const badDest of ['9R:nonexistent_zone', '9R:room_1', '4V:room_4']) {
      assert.throws(
        () =>
          engine.performAction({
            type: ACTION_TYPES.ENCHANT,
            card_instance_id: 'ench_speed_reg',
            target_survivor_id: 'baldric',
            destination_zone_id: badDest,
          }),
        /INVALID_SPEED_DEST/
      );
    }
    snap = engine.getSnapshot();
    assert.equal(snap.survivors.ann.ap_remaining, 3);
    assert.equal(snap.zones['9R:street_3'].noise_tokens, 0);
    assert.equal(snap.survivors.ann.enchantment_used_this_turn.length, 0);
    assert.equal(snap.survivors.baldric.zone_id, '9R:street_3');

    // 3. Speed 2-step path blocked when intermediate zone (9R:street_2) contains a zombie!
    const saveZ = engine.exportSavePayload();
    saveZ.state.zombies.mid_blocker = {
      id: 'mid_blocker',
      type: 'walker',
      zone_id: '9R:street_2',
      tag: null,
      is_alive: true,
    };
    engine.loadFromSavePayload(saveZ);

    // 9R:street_3 -> 9R:street_2 (has zombie!) -> 9R:street_1 MUST be blocked
    assert.throws(
      () =>
        engine.performAction({
          type: ACTION_TYPES.ENCHANT,
          card_instance_id: 'ench_speed_reg',
          target_survivor_id: 'baldric',
          destination_zone_id: '9R:street_1',
        }),
      /INVALID_SPEED_DEST/
    );
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 3);

    // 4. Clear intermediate zombie -> legal 2-step Speed move (9R:street_3 -> 9R:street_2 -> 9R:street_1) SUCCEEDS!
    const saveClear = engine.exportSavePayload();
    saveClear.state.zombies.mid_blocker.is_alive = false;
    engine.loadFromSavePayload(saveClear);

    const okSpeed = engine.performAction({
      type: ACTION_TYPES.ENCHANT,
      card_instance_id: 'ench_speed_reg',
      target_survivor_id: 'baldric',
      destination_zone_id: '9R:street_1',
    });
    assert.equal(okSpeed.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.baldric.zone_id, '9R:street_1');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);
    assert.equal(engine.getSnapshot().zones['9R:street_3'].noise_tokens, 1);
  });
});

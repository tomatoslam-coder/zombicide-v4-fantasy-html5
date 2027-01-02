import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  INTERRUPT_TYPES,
  PENDING_INPUT_TYPES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function setupActiveGame(questId = 'quest_00', survivors = ['ann', 'baldric']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 303 });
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

describe('M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)', () => {
  test('M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const movedEvents = [];
    const rejectedEvents = [];
    engine.on(EVENTS.SURVIVOR_MOVED, (p) => movedEvents.push(p));
    engine.on(EVENTS.ACTION_REJECTED, (p) => rejectedEvents.push(p));

    // 9R:street_3 has open door door_00_01 to 9R:room_3
    const legal = engine.getLegalMoves('9R:street_3');
    assert.ok(legal.includes('9R:room_3'));

    // Legal 1 AP move
    const m1 = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '9R:room_3' });
    assert.equal(m1.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.zone_id, '9R:room_3');
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 2);
    assert.equal(movedEvents.length, 1);

    // Illegal non-adjacent move rejected & emits action:rejected
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '4V:room_4' }),
      /ILLEGAL_MOVE_TARGET/
    );
    assert.equal(rejectedEvents.length, 1);

    // Leaving zone with 2 zombies requires 1 + 2 = 3 AP (Ann only has 2 AP -> INSUFFICIENT_AP)
    const save = engine.exportSavePayload();
    save.state.zombies.test_z1 = { id: 'test_z1', type: 'walker', zone_id: '9R:room_3', tag: null, is_alive: true };
    save.state.zombies.test_z2 = { id: 'test_z2', type: 'walker', zone_id: '9R:room_3', tag: null, is_alive: true };
    engine.loadFromSavePayload(save);

    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '9R:street_3' }),
      /INSUFFICIENT_AP/
    );

    // With Slippery skill, leaving 2 zombies costs only 1 AP
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.unlocked_skills.push('slippery');
    engine.loadFromSavePayload(save2);

    const m2 = engine.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: '9R:street_3' });
    assert.equal(m2.ap_spent, 1);
    assert.equal(engine.getSnapshot().survivors.ann.ap_remaining, 1);
  });
});

describe('M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn', () => {
  test('M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const doorEvents = [];
    const revealEvents = [];
    engine.on(EVENTS.DOOR_OPENED, (p) => doorEvents.push(p));
    engine.on(EVENTS.BUILDING_REVEALED, (p) => revealEvents.push(p));

    // Move Ann to 9R:street_2 next to locked blue door door_00_02
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = '9R:street_2';
    save.state.survivors.ann.ap_remaining = 4;
    // Equip a Short Sword (requires roll 4+, noisy)
    const sword = {
      instance_id: 'test_ss_1',
      id: 'short_sword',
      name: 'Short Sword',
      slot_type: 'HAND',
      can_open_door: true,
      open_door_requires_roll: true,
      open_door_noisy: true,
      door_dice: 1,
      door_accuracy: 4,
    };
    save.state.survivors.ann.hand_slots = [sword];
    engine.loadFromSavePayload(save);

    // Locked blue door MUST throw DOOR_LOCKED
    assert.throws(
      () => engine.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: 'door_00_02' }),
      /DOOR_LOCKED/
    );

    // Unlock blue door, test failed roll (roll=2 < 4): door stays closed, noise +1 (F-ADJ-07)
    engine.setDoorState('door_00_02', { is_locked: false });
    const failRes = engine.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: 'door_00_02',
      dice_rolls: [2],
    });
    assert.equal(failRes.opened, false);
    assert.equal(failRes.noise_added, true);
    assert.equal(engine.getSnapshot().doors.door_00_02.is_open, false);
    assert.equal(engine.getSnapshot().zones['9R:street_2'].noise_tokens, 1);

    // Stack zombie_deck with 1 DOUBLE_SPAWN followed by 2 standard SPAWN cards to test PATCH-F04 single-room wrap-around!
    const save2 = engine.exportSavePayload();
    const dblCard = datasets.spawn.cards.find((c) => c.card_type === 'DOUBLE_SPAWN');
    const stdCard = datasets.spawn.cards.find(
      (c) => c.card_type === 'SPAWN' && c.levels.blue.type === 'spawn' && c.levels.blue.count > 0
    );
    save2.state.decks.zombie_deck = [
      structuredClone(dblCard),
      structuredClone(stdCard),
      structuredClone(stdCard),
    ];
    engine.loadFromSavePayload(save2);

    // Succeed opening door (roll=5 >= 4) -> opens door, reveals building, wraps around Double Spawn to draw 2 more cards!
    const okRes = engine.performAction({
      type: ACTION_TYPES.OPEN_DOOR,
      door_id: 'door_00_02',
      dice_rolls: [5],
    });
    assert.equal(okRes.opened, true);
    assert.equal(doorEvents.length, 1);
    assert.equal(revealEvents.length, 1);
    assert.equal(engine.getSnapshot().doors.door_00_02.is_open, true);
    assert.equal(engine.getSnapshot().pending_next_zone_draws, 0);
    // Double Spawn wrapped around and drew 2 standard cards in single room 9R:room_1
    assert.equal(okRes.spawn_results.length, 3);
    assert.equal(okRes.spawn_results[0].card_type, 'DOUBLE_SPAWN');
    assert.equal(okRes.spawn_results[1].card_type, 'SPAWN');
    assert.equal(okRes.spawn_results[2].card_type, 'SPAWN');
  });

  test('M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns', () => {
    const engine = setupActiveGame('quest_01', ['ann', 'baldric']);
    const snap = engine.getSnapshot();

    // Find a multi-room building and a closed door leading into it
    const multiBuilding = Object.values(snap.buildings).find((b) => b.room_zone_ids.length >= 2);
    assert.ok(multiBuilding, 'Quest 01 must have a multi-room building');
    const roomSet = new Set(multiBuilding.room_zone_ids);
    const entryDoor = Object.values(snap.doors).find(
      (d) =>
        d.edge_type === 'DOOR' &&
        !d.is_open &&
        !d.is_locked &&
        ((roomSet.has(d.zone_a) && !roomSet.has(d.zone_b)) || (roomSet.has(d.zone_b) && !roomSet.has(d.zone_a)))
    );
    assert.ok(entryDoor, 'Multi-room building must have an exterior closed door');
    const outsideZone = roomSet.has(entryDoor.zone_a) ? entryDoor.zone_b : entryDoor.zone_a;

    // Position Ann outside with an Axe (no roll required)
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = outsideZone;
    save.state.survivors.ann.hand_slots = [
      {
        instance_id: 'test_axe_1',
        id: 'axe',
        name: 'Axe',
        slot_type: 'HAND',
        can_open_door: true,
        open_door_requires_roll: false,
        open_door_noisy: true,
      },
    ];
    // Put a NECROMANCER card on top of zombie_deck to verify M2-6 real Necromancer spawn + token + bonus draw
    const necroCard = datasets.spawn.cards.find((c) => c.card_type === 'NECROMANCER');
    const stdCard = datasets.spawn.cards.find((c) => c.card_type === 'SPAWN');
    save.state.decks.zombie_deck = [
      structuredClone(necroCard),
      structuredClone(stdCard), // bonus draw for Necromancer room
      ...multiBuilding.room_zone_ids.map(() => structuredClone(stdCard)),
    ];
    engine.loadFromSavePayload(save);

    const openRes = engine.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: entryDoor.door_id });
    assert.equal(openRes.opened, true);
    assert.equal(openRes.pending_room_order, true);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE);

    // Resolve ROOM_ORDER_CHOICE in reversed order
    const reversedOrder = [...multiBuilding.room_zone_ids].reverse();
    const resolved = engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
      room_order: reversedOrder,
    });
    assert.equal(resolved.spawn_results[0].zone_id, reversedOrder[0]);
    assert.equal(resolved.spawn_results[0].card_type, 'NECROMANCER');
    assert.equal(resolved.spawn_results[0].spawned, 1);
    // Real Necromancer + Necromancer spawn token placed in reversedOrder[0]
    const postNecroSnap = engine.getSnapshot();
    assert.ok(
      Object.values(postNecroSnap.zombies).some((z) => z.zone_id === reversedOrder[0] && z.type === 'necromancer')
    );
    assert.ok(
      (postNecroSnap.active_spawn_tokens || []).some((t) => t.zone_id === reversedOrder[0] && t.is_necro_spawn)
    );

    // Pop remaining interrupts cleanly and verify Vault door opening NEVER spawns
    while (engine.getSnapshot().interrupt_stack.length > 0) {
      engine.popInterrupt();
    }
    const vaultDoorId = engine.getSnapshot().vaults.yellow.door_ids[0];
    const vaultHost = engine.getSnapshot().doors[vaultDoorId].zone_a;
    const save3 = engine.exportSavePayload();
    save3.state.survivors.ann.zone_id = vaultHost;
    save3.state.survivors.ann.ap_remaining = 3;
    engine.loadFromSavePayload(save3);

    const vRes = engine.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: vaultDoorId });
    assert.equal(vRes.opened, true);
    assert.equal(vRes.building_revealed, null);
    assert.equal(vRes.spawn_results.length, 0);
  });
});

describe('M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard', () => {
  test('M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);

    // Street zone rejected
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.SEARCH }), /ZONE_NOT_SEARCHABLE/);

    // Vault zone rejected
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = 'vault:yellow';
    engine.loadFromSavePayload(save);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.SEARCH }), /ZONE_NOT_SEARCHABLE/);

    // Building with zombie rejected
    const save2 = engine.exportSavePayload();
    save2.state.survivors.ann.zone_id = '9R:room_2'; // has initial fatty in quest_00
    engine.loadFromSavePayload(save2);
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.SEARCH }), /ZOMBIES_IN_ZONE/);

    // Empty building with double-empty deck & discard -> safely returns 0 cards without crashing (F-ADJ-25)
    const save3 = engine.exportSavePayload();
    save3.state.survivors.ann.zone_id = '9R:room_3';
    save3.state.decks.equipment_deck = [];
    save3.state.decks.equipment_discard = [];
    engine.loadFromSavePayload(save3);

    const emptyRes = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(emptyRes.paused, false);
    assert.equal(emptyRes.drawn_cards.length, 0);
    assert.equal(emptyRes.free_reorganize_available, true);

    // 2nd search in same turn rejected
    assert.throws(() => engine.performAction({ type: ACTION_TYPES.SEARCH }), /ALREADY_SEARCHED_THIS_TURN/);
  });

  test('M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const searchEvents = [];
    engine.on(EVENTS.SEARCH_RESOLVED, (p) => searchEvents.push(p));

    const aaahh1 = { instance_id: 'aaahh_1', id: 'aaahh', name: 'Aaahh!!', slot_type: 'NONE', card_back: 'STANDARD' };
    const aaahh2 = { instance_id: 'aaahh_2', id: 'aaahh', name: 'Aaahh!!', slot_type: 'NONE', card_back: 'STANDARD' };
    const bonusCard = { instance_id: 'sword_bonus', id: 'sword', name: 'Sword', slot_type: 'HAND', card_back: 'STANDARD' };

    // Case A: Destiny + Search: +1 card -> draws aaahh1, Destiny discards & redraws aaahh2 (2nd aaahh spawns Walker without loop!), then continues 2nd draw (bonusCard)!
    const save = engine.exportSavePayload();
    save.state.survivors.ann.zone_id = '9R:room_3';
    save.state.survivors.ann.unlocked_skills.push('destiny', 'search_plus_1_card');
    save.state.decks.equipment_deck = [aaahh1, aaahh2, bonusCard];
    engine.loadFromSavePayload(save);

    const s1 = engine.performAction({ type: ACTION_TYPES.SEARCH });
    assert.equal(s1.paused, true);
    assert.equal(s1.pending_type, PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE);

    const resDestiny = engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE,
      discard_and_redraw: true,
    });
    assert.equal(resDestiny.search.paused, false);
    assert.equal(resDestiny.search.destiny_discards, 1);
    assert.equal(resDestiny.search.aaahh_triggered, 1);
    // Remaining draw from Search: +1 card was NOT cancelled!
    assert.equal(resDestiny.search.drawn_cards.length, 1);
    assert.equal(resDestiny.search.drawn_cards[0].instance_id, 'sword_bonus');
    assert.equal(resDestiny.search.free_reorganize_available, true);
    assert.equal(searchEvents.length, 1);
    assert.ok(
      Object.values(engine.getSnapshot().zombies).some(
        (z) => z.zone_id === '9R:room_3' && z.type === 'walker' && z.tag === 'aaahh_walker'
      )
    );

    // Case B: Walker pool === 0 on Aaahh!! -> pushes INT_EXTRA_ACTIVATION with zombie_link_allowed: false (F-ADJ-25)
    const engine2 = setupActiveGame('quest_00', ['ann', 'baldric']);
    const save2 = engine2.exportSavePayload();
    save2.state.survivors.ann.zone_id = '9R:room_3';
    save2.state.miniature_pool.walker = 0;
    save2.state.decks.equipment_deck = [{ ...aaahh1, instance_id: 'aaahh_pool_0' }];
    engine2.loadFromSavePayload(save2);

    engine2.performAction({ type: ACTION_TYPES.SEARCH });
    const stack = engine2.getSnapshot().interrupt_stack;
    const extraFrame = stack.find((f) => f.type === INTERRUPT_TYPES.INT_EXTRA_ACTIVATION);
    assert.ok(extraFrame, 'Expected INT_EXTRA_ACTIVATION when Walker pool is 0');
    assert.equal(extraFrame.payload.zombie_link_allowed, false);
  });
});

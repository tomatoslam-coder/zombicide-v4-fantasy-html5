import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import {
  ACTION_TYPES,
  EVENTS,
  INTERRUPT_TYPES,
  PENDING_INPUT_TYPES,
} from '../src/core/Constants.js';
import { getRemovableSpawnTokenIds } from '../src/ui/app.js';
import { ModalController } from '../src/ui/ModalController.js';
import { computeDoorRenderPosition } from '../src/ui/MapRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');

function loadDataset() {
  return loadDatasetsFromDir(DATA_DIR);
}

function createStartedEngine(questId = 'quest_01', survivorIds = ['clovis', 'ann', 'baldric', 'nelly', 'samson', 'silas']) {
  const dataset = loadDataset();
  const engine = new GameEngine();
  assert.equal(engine.boot(dataset).ok, true);
  engine.startQuest(questId, survivorIds, { seed: 20260102 });
  const snap = engine.getSnapshot();
  if (snap.pending_input?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
    const allocations = {};
    const cards = snap.decks?.starting_grey_pool || [];
    for (let i = 0; i < survivorIds.length; i += 1) {
      allocations[survivorIds[i]] = [cards[i].instance_id];
    }
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  }
  return engine;
}

function findClosedStandardDoorAndRoom(snap) {
  for (const door of Object.values(snap.doors || {})) {
    if (door.is_open) continue;
    if (door.edge_type !== 'DOOR') continue;
    if (door.is_locked || door.color_lock) continue;
    const zA = snap.zones[door.zone_a];
    const zB = snap.zones[door.zone_b];
    if (!zA || !zB) continue;
    if (zA.zone_type === 'STREET' && zB.zone_type === 'BUILDING') {
      return { door, streetId: zA.zone_id, roomId: zB.zone_id };
    }
    if (zB.zone_type === 'STREET' && zA.zone_type === 'BUILDING') {
      return { door, streetId: zB.zone_id, roomId: zA.zone_id };
    }
  }
  return null;
}

function buildZoneRectsFromSnapshot(snap, tilePx = 360) {
  const zoneRects = new Map();
  const cols = Math.max(1, snap.grid_size?.cols || 2);
  let vaultIdx = 0;
  for (const zone of Object.values(snap.zones || {})) {
    if (zone.zone_type === 'VAULT') {
      const x = cols * tilePx + 16;
      const y = 20 + vaultIdx * 165;
      vaultIdx += 1;
      zoneRects.set(zone.zone_id, { x, y, w: 140, h: 140, x2: x + 140, y2: y + 140, cx: x + 70, cy: y + 70 });
      continue;
    }
    const bb = Array.isArray(zone.bbox_local_rotated) ? zone.bbox_local_rotated : [0.1, 0.1, 0.9, 0.9];
    const col = zone.col ?? 0;
    const row = zone.row ?? 0;
    const x = (col + bb[0]) * tilePx;
    const y = (row + bb[1]) * tilePx;
    const w = Math.max(24, (bb[2] - bb[0]) * tilePx);
    const h = Math.max(24, (bb[3] - bb[1]) * tilePx);
    const cg = Array.isArray(zone.center_global) ? zone.center_global : [col + 0.5, row + 0.5];
    zoneRects.set(zone.zone_id, {
      x,
      y,
      w,
      h,
      x2: x + w,
      y2: y + h,
      cx: cg[0] * tilePx,
      cy: cg[1] * tilePx,
    });
  }
  return zoneRects;
}

test('M2-6 Task 1a: Opening building door and drawing NECROMANCER card with pool > 0 spawns Necromancer, adds token, emits events, and draws bonus card', () => {
  const engine = createStartedEngine('quest_01');
  const snap0 = engine.getSnapshot();
  const target = findClosedStandardDoorAndRoom(snap0);
  assert.ok(target, 'Expected a closed unlocked street-to-room door in quest_01');

  const payload = engine.exportSavePayload();
  const st = payload.state;

  // Move clovis to the street next to the door with a guaranteed door-opening weapon in hand
  const clovis = st.survivors.clovis;
  clovis.zone_id = target.streetId;
  clovis.ap_remaining = 3;
  clovis.hand_slots = [{
    instance_id: 'test_door_opener_1a',
    id: 'sword',
    name: 'Sword',
    slot_type: 'HAND',
    categories: ['MELEE'],
    can_open_door: true,
    open_door_requires_roll: false,
    open_door_noisy: true,
    profiles: [{ mode: 'melee', range_min: 0, range_max: 0, dice: 2, accuracy: 4, damage: 1, noisy: false, reload: false }],
  }];

  // Find a NECROMANCER card and a normal WALKER card in zombie_deck
  const spawnDeck = st.decks.zombie_deck;
  const necroIdx = spawnDeck.findIndex((c) => c.card_type === 'NECROMANCER');
  assert.ok(necroIdx >= 0, 'Expected a NECROMANCER card in zombie_deck');
  const [necroCard] = spawnDeck.splice(necroIdx, 1);

  const normalIdx = spawnDeck.findIndex(
    (c) => c.card_type === 'SPAWN' && c.levels?.blue?.zombie_type === 'walker' && (c.levels?.blue?.count || 0) > 0
  );
  assert.ok(normalIdx >= 0, 'Expected a standard blue walker card in zombie_deck');
  const [normalCard] = spawnDeck.splice(normalIdx, 1);

  // Put NECROMANCER card on top of deck, followed by normal walker card for the bonus draw
  spawnDeck.unshift(necroCard, normalCard);
  // Ensure only 1 room in this building needs spawning so ROOM_ORDER_CHOICE isn't needed
  const bId = st.zones[target.roomId].building_id;
  for (const z of Object.values(st.zones)) {
    if (z.building_id === bId && z.zone_id !== target.roomId) {
      z.is_revealed = true;
    }
  }
  st.zones[target.roomId].is_revealed = false;
  st.miniature_pool.necromancer = 1;

  engine.loadFromSavePayload(payload);

  const necroEvents = [];
  const tokenAddedEvents = [];
  engine.on(EVENTS.NECRO_SPAWNED, (e) => necroEvents.push(e));
  engine.on(EVENTS.SPAWN_TOKEN_ADDED, (e) => tokenAddedEvents.push(e));

  engine.activateSurvivor('clovis');
  let res = engine.performAction({
    survivor_id: 'clovis',
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: target.door.door_id,
  });

  if (engine.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
    const rooms = engine.getSnapshot().pending_input.payload.room_zone_ids;
    const ordered = [target.roomId, ...rooms.filter((r) => r !== target.roomId)];
    res = engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
      room_order: ordered,
    });
  }

  const snapAfter = engine.getSnapshot();
  const necrosInRoom = Object.values(snapAfter.zombies).filter(
    (z) => z.zone_id === target.roomId && z.type === 'necromancer'
  );
  assert.equal(necrosInRoom.length, 1, 'Necromancer must actually spawn in the opened room');
  assert.equal(snapAfter.miniature_pool.necromancer, 0, 'Necromancer miniature pool must decrement');

  const necroTokens = (snapAfter.active_spawn_tokens || []).filter(
    (t) => t.zone_id === target.roomId && t.is_necromancer_token && t.is_necro_spawn && t.color === 'necro' && t.is_active
  );
  assert.equal(necroTokens.length, 1, 'Necromancer spawn token must be added to the opened room');
  assert.equal(necroEvents.length, 1, 'EVENTS.NECRO_SPAWNED must be emitted');
  assert.equal(tokenAddedEvents.length, 1, 'EVENTS.SPAWN_TOKEN_ADDED must be emitted');

  // Verify the Necromancer spawn entry did NOT record spawned: 0
  const spawnList = res?.spawn_results || res?.spawned_rooms || [];
  const necroResult = spawnList.find((r) => r.card_type === 'NECROMANCER');
  assert.ok(necroResult, 'Expected NECROMANCER entry in spawn results');
  assert.equal(necroResult.spawned, 1, 'NECROMANCER spawn result must record spawned: 1');

  // Verify bonus spawn card was drawn and spawned walkers in the same room
  const walkersInRoom = Object.values(snapAfter.zombies).filter(
    (z) => z.zone_id === target.roomId && z.type === 'walker'
  );
  assert.ok(walkersInRoom.length >= 1, 'Bonus spawn card must spawn zombies in the same room');
});

test('M2-6 Task 1b: Opening building door and drawing NECROMANCER card with pool === 0 pushes INT_EXTRA_ACTIVATION for necromancer', () => {
  const engine = createStartedEngine('quest_01');
  const snap0 = engine.getSnapshot();
  const target = findClosedStandardDoorAndRoom(snap0);
  assert.ok(target, 'Expected a closed unlocked street-to-room door in quest_01');

  const payload = engine.exportSavePayload();
  const st = payload.state;

  const clovis = st.survivors.clovis;
  clovis.zone_id = target.streetId;
  clovis.ap_remaining = 3;
  clovis.hand_slots = [{
    instance_id: 'test_door_opener_1b',
    id: 'sword',
    name: 'Sword',
    slot_type: 'HAND',
    categories: ['MELEE'],
    can_open_door: true,
    open_door_requires_roll: false,
    open_door_noisy: true,
    profiles: [{ mode: 'melee', range_min: 0, range_max: 0, dice: 2, accuracy: 4, damage: 1, noisy: false, reload: false }],
  }];

  const spawnDeck = st.decks.zombie_deck;
  const necroIdx = spawnDeck.findIndex((c) => c.card_type === 'NECROMANCER');
  assert.ok(necroIdx >= 0);
  const [necroCard] = spawnDeck.splice(necroIdx, 1);
  spawnDeck.unshift(necroCard);

  st.miniature_pool.necromancer = 0;

  engine.loadFromSavePayload(payload);
  engine.activateSurvivor('clovis');
  let res = engine.performAction({
    survivor_id: 'clovis',
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: target.door.door_id,
  });

  if (engine.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
    const rooms = engine.getSnapshot().pending_input.payload.room_zone_ids;
    const ordered = [target.roomId, ...rooms.filter((r) => r !== target.roomId)];
    res = engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
      room_order: ordered,
    });
  }

  const snapAfter = engine.getSnapshot();
  const extraInt = (snapAfter.interrupt_stack || []).find(
    (i) => i.type === INTERRUPT_TYPES.INT_EXTRA_ACTIVATION && i.payload?.zombie_type === 'necromancer'
  );
  assert.ok(extraInt, 'INT_EXTRA_ACTIVATION for necromancer must be pushed when pool === 0');
  assert.equal(extraInt.payload.zombie_link_allowed, false, 'zombie_link_allowed must be false');
  const spawnList = res?.spawn_results || res?.spawned_rooms || [];
  const necroResult = spawnList.find((r) => r.card_type === 'NECROMANCER_EXTRA_ACTIVATION');
  assert.ok(necroResult, 'spawn results entry should record NECROMANCER_EXTRA_ACTIVATION');
});

test('M2-6 Task 2: NECRO_REMOVE with only available_spawn_tokens (no removable_token_ids) extracts IDs, renders modal buttons, and resolves without deadlock', () => {
  const payloadOnlyAvailable = {
    available_spawn_tokens: [
      { token_id: 'spawn_red_1', zone_id: '9V:street_1', color: 'red', is_active: true },
      { token_id: 'necro_spawn_2', zone_id: '9V:room_2', color: 'necro', is_active: true },
    ],
  };

  // 1. Helper extracts IDs from available_spawn_tokens
  const ids = getRemovableSpawnTokenIds(payloadOnlyAvailable);
  assert.deepEqual(ids, ['spawn_red_1', 'necro_spawn_2']);

  // Also preserves backwards compatibility if removable_token_ids is provided
  assert.deepEqual(
    getRemovableSpawnTokenIds({ removable_token_ids: ['tok_a'] }),
    ['tok_a']
  );

  // 2. ModalController renders clickable buttons from available_spawn_tokens and submits NECRO_REMOVE
  function makeStubEl(tag = 'div') {
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      hidden: false,
      disabled: false,
      dataset: {},
      style: {},
      children: [],
      listeners: {},
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach((c) => this._set.add(c)); },
        remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
        toggle(c, f) { if (f === undefined ? !this._set.has(c) : f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      appendChild(child) { this.children.push(child); return child; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
      click() { (this.listeners.click || []).forEach((fn) => fn({ stopPropagation() {}, preventDefault() {} })); },
      querySelector() { return null; },
      set innerHTML(_v) { this.children = []; },
      get innerHTML() { return ''; },
    };
    return node;
  }

  const origDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => makeStubEl(tag),
    addEventListener: () => {},
  };

  let resolvedPayload = null;
  try {
    const backdrop = makeStubEl('div');
    const container = makeStubEl('div');
    const ctrl = new ModalController({
      backdropEl: backdrop,
      containerEl: container,
    });
    ctrl.renderPendingInput(
      { type: PENDING_INPUT_TYPES.NECRO_REMOVE, payload: payloadOnlyAvailable },
      {
        active_spawn_tokens: payloadOnlyAvailable.available_spawn_tokens,
        zones: {
          '9V:street_1': { zone_id: '9V:street_1', zone_type: 'STREET' },
          '9V:room_2': { zone_id: '9V:room_2', zone_type: 'ROOM' },
        },
      },
      (p) => { resolvedPayload = p; }
    );

    // Walk created tree to find buttons with dataset.tokenId
    const buttons = [];
    const walk = (n) => {
      if (!n) return;
      if (n.tagName === 'BUTTON' && n.dataset?.tokenId) {
        buttons.push(n);
      }
      for (const c of n.children || []) walk(c);
    };
    walk(container);
    assert.equal(buttons.length, 2, 'ModalController must render 2 token removal buttons from available_spawn_tokens');
    buttons[1].click();
    assert.deepEqual(resolvedPayload, {
      type: PENDING_INPUT_TYPES.NECRO_REMOVE,
      token_id: 'necro_spawn_2',
    });
  } finally {
    globalThis.document = origDoc;
  }

  // 3. Live GameEngine verification: killing a Necromancer produces available_spawn_tokens (not removable_token_ids)
  //    and resolves cleanly via getRemovableSpawnTokenIds + resolvePendingInput
  const engine = createStartedEngine('quest_01');
  const save = engine.exportSavePayload();
  const st = save.state;
  const clovis = st.survivors.clovis;
  // Spawn a Necromancer in clovis's zone and give clovis a guaranteed-hit weapon (accuracy 2+, 12 dice)
  st.zombies.necro_live_1 = {
    id: 'necro_live_1',
    type: 'necromancer',
    zone_id: clovis.zone_id,
    tag: 'necromancer',
    is_alive: true,
  };
  clovis.hand_slots = [{
    instance_id: 'test_necro_slayer',
    id: 'hammer',
    name: 'Hammer',
    slot_type: 'HAND',
    categories: ['MELEE'],
    dual: false,
    reload: false,
    is_loaded: true,
    profiles: [
      { mode: 'melee', range_min: 0, range_max: 0, dice: 12, accuracy: 2, damage: 2, noisy: false, reload: false },
    ],
  }];
  clovis.ap_remaining = 3;
  engine.loadFromSavePayload(save);
  engine.activateSurvivor('clovis');
  engine.performAction({
    survivor_id: 'clovis',
    type: ACTION_TYPES.ATTACK_MELEE,
    target_zone_id: clovis.zone_id,
    weapon_instance_ids: ['test_necro_slayer'],
  });

  const pendingSnap = engine.getSnapshot();
  assert.equal(pendingSnap.pending_input?.type, PENDING_INPUT_TYPES.NECRO_REMOVE, 'Killing Necromancer must open NECRO_REMOVE');
  assert.equal(pendingSnap.pending_input.payload.removable_token_ids, undefined, 'CombatEngine payload uses available_spawn_tokens, not removable_token_ids');
  assert.ok(Array.isArray(pendingSnap.pending_input.payload.available_spawn_tokens) && pendingSnap.pending_input.payload.available_spawn_tokens.length >= 1);

  const idsFromEngine = getRemovableSpawnTokenIds(pendingSnap.pending_input.payload);
  assert.ok(idsFromEngine.length >= 1, 'getRemovableSpawnTokenIds must extract token IDs from live CombatEngine payload');
  const chosenTokenId = idsFromEngine[0];

  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.NECRO_REMOVE,
    token_id: chosenTokenId,
  });
  const afterResolve = engine.getSnapshot();
  assert.equal(afterResolve.pending_input, null, 'pending_input must clear after NECRO_REMOVE');
  const removed = afterResolve.active_spawn_tokens.find((t) => t.token_id === chosenTokenId);
  assert.ok(!removed || removed.is_active === false, 'Chosen spawn token must be removed or deactivated');
});

test('M2-6 Task 3: computeDoorRenderPosition aligns doors to shared walls (not center average) across quest_01, quest_00, quest_02', () => {
  for (const questId of ['quest_01', 'quest_00', 'quest_02']) {
    const engine = createStartedEngine(questId);
    const snap = engine.getSnapshot();
    const zoneRects = buildZoneRectsFromSnapshot(snap, 360);

    const doors = Object.values(snap.doors || {});
    assert.ok(doors.length > 0, `Expected doors in ${questId}`);

    for (const door of doors) {
      const pos = computeDoorRenderPosition(door, zoneRects);
      assert.ok(pos, `Expected valid render position for ${door.door_id} in ${questId}`);
      assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y));

      if (door.edge_type === 'VAULT_DOOR') {
        const hostId = door.zone_a.startsWith('vault:') ? door.zone_b : door.zone_a;
        const host = zoneRects.get(hostId);
        assert.ok(host);
        assert.ok(pos.x >= host.x && pos.x <= host.x2, `Vault door ${door.door_id} X must lie inside host room`);
        assert.ok(pos.y >= host.y && pos.y <= host.y2, `Vault door ${door.door_id} Y must lie inside host room`);
      }
    }

    if (questId === 'quest_01') {
      const d04 = snap.doors.door_01_04;
      assert.ok(d04, 'Expected door_01_04 in quest_01');
      const rectA = zoneRects.get(d04.zone_a);
      const rectB = zoneRects.get(d04.zone_b);
      const pos = computeDoorRenderPosition(d04, zoneRects);
      const naiveCenterY = (rectA.cy + rectB.cy) / 2;
      const expectedWallY = rectA.cy <= rectB.cy ? (rectA.y2 + rectB.y) / 2 : (rectB.y2 + rectA.y) / 2;

      assert.equal(pos.orientation, 'horizontal', 'door_01_04 connects street_5 above room_2 across a horizontal wall');
      assert.ok(Math.abs(pos.y - expectedWallY) < 1e-6, 'door_01_04 Y must lie exactly on shared wall midpoint');
      assert.ok(
        Math.abs(pos.y - naiveCenterY) > 20,
        `door_01_04 must differ significantly from broken naive center average (wallY=${pos.y}, centerAvgY=${naiveCenterY})`
      );
    }
  }
});

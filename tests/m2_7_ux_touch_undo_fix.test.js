import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_TYPES, EVENTS, PENDING_INPUT_TYPES } from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { MapRenderer } from '../src/ui/MapRenderer.js';
import { SidebarRenderer } from '../src/ui/SidebarRenderer.js';
import { FantasyUiAdapter, MoveUndoManager, formatEventLogZh } from '../src/ui/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createStartedEngine(questId = 'quest_01', survivorIds = ['clovis', 'ann', 'baldric', 'nelly', 'samson', 'silas']) {
  const datasets = loadDatasetsFromDir(path.join(ROOT, 'data'));
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivorIds, { seed: 20270102 });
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

function makeStubNode(tag = 'div') {
  const listeners = {};
  const captureListeners = {};
  const node = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    dataset: {},
    style: {
      setProperty(k, v) { this[k] = v; },
    },
    children: [],
    capturedPointers: new Set(),
    classList: {
      _set: new Set(),
      add(...cls) { cls.forEach((c) => this._set.add(c)); },
      remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
      toggle(c, f) { if (f === undefined ? !this._set.has(c) : f) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    appendChild(child) { this.children.push(child); return child; },
    append(...kids) { kids.forEach((k) => this.children.push(k)); },
    querySelector() { return null; },
    closest() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
    setPointerCapture(pid) { this.capturedPointers.add(pid); },
    releasePointerCapture(pid) { this.capturedPointers.delete(pid); },
    addEventListener(type, fn, capture = false) {
      const bucket = capture === true ? captureListeners : listeners;
      (bucket[type] ||= []).push(fn);
    },
    dispatch(type, ev = {}, capture = false) {
      const bucket = capture === true ? captureListeners : listeners;
      for (const fn of bucket[type] || []) fn(ev);
    },
    set innerHTML(_v) { this.children = []; },
    get innerHTML() { return ''; },
  };
  return node;
}

test('M2-7 Task 1: Title screen shows M2-7 version & update timestamp, and sw.js bumps to v10', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  assert.match(html, /id="title-version-badge"/);
  assert.match(html, /版本：M2-7 · 更新時間：\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  assert.match(sw, /const CACHE_NAME = 'zombicide-fantasy-v10';/);
});

test('M2-7 Task 2: MapRenderer drag >8px suppresses click, <=8px allows click, pinch deadzone prevents burst, and stale pointers clean up', () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const winListeners = {};
  const docListeners = {};
  globalThis.document = {
    hidden: false,
    createElement: (tag) => makeStubNode(tag),
    addEventListener: (t, fn) => { (docListeners[t] ||= []).push(fn); },
  };
  globalThis.window = {
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
  };

  try {
    const viewport = makeStubNode('div');
    const world = makeStubNode('div');
    const tiles = makeStubNode('div');
    const overlay = makeStubNode('div');
    const renderer = new MapRenderer({
      viewportEl: viewport,
      worldEl: world,
      tilesLayerEl: tiles,
      overlayEl: overlay,
    });

    // 1. Small jitter (<= 8px) over an interactive target does NOT suppress click
    const fakeStandeeTarget = { closest: () => ({ className: 'survivor-standee' }) };
    viewport.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100, target: fakeStandeeTarget });
    viewport.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 104, clientY: 103, target: fakeStandeeTarget });
    assert.equal(renderer._drag.moved, false, '4-5px movement must NOT trigger drag');
    viewport.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 104, clientY: 103 });
    let stopped = false;
    viewport.dispatch('click', { stopPropagation() { stopped = true; }, preventDefault() {} }, true);
    assert.equal(stopped, false, 'Tap <= 8px must NOT suppress click');

    // 2. Drag > 8px starting on interactive element DOES pan and suppress click
    const origPanX = renderer.camera.panX;
    viewport.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 100, target: fakeStandeeTarget });
    viewport.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 105, target: fakeStandeeTarget });
    assert.equal(renderer._drag.moved, true, '20px movement must trigger drag even starting on standee');
    assert.notEqual(renderer.camera.panX, origPanX, 'Camera panX must update on drag');
    viewport.dispatch('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 105 });
    stopped = false;
    viewport.dispatch('click', { stopPropagation() { stopped = true; }, preventDefault() {} }, true);
    assert.equal(stopped, true, 'Click immediately after >8px drag must be suppressed');

    // 3. Pinch with close fingers (<32px) or tiny jitter (<6px) does NOT explode zoom
    const zoomBefore = renderer.camera.zoom;
    viewport.dispatch('pointerdown', { pointerId: 10, pointerType: 'touch', clientX: 200, clientY: 200, target: viewport });
    viewport.dispatch('pointerdown', { pointerId: 11, pointerType: 'touch', clientX: 210, clientY: 200, target: viewport }); // 10px apart (<32px)
    viewport.dispatch('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 220, clientY: 200, target: viewport }); // still <32px
    assert.equal(renderer.camera.zoom, zoomBefore, 'Pinch <32px must not explode zoom');

    // 4. Stale pointer cleanup via window blur / pointercancel / visibilitychange
    assert.equal(renderer._activePointers.size, 2);
    for (const fn of winListeners.blur || []) fn();
    assert.equal(renderer._activePointers.size, 0, 'window blur must clear _activePointers');
    assert.equal(renderer._pinch, null, 'window blur must clear _pinch');

    viewport.dispatch('pointerdown', { pointerId: 20, pointerType: 'touch', clientX: 150, clientY: 150, target: viewport });
    viewport.dispatch('pointercancel', { pointerId: 20 });
    assert.equal(renderer._activePointers.size, 0, 'pointercancel must remove pointer');

    viewport.dispatch('pointerdown', { pointerId: 21, pointerType: 'touch', clientX: 150, clientY: 150, target: viewport });
    globalThis.document.hidden = true;
    for (const fn of docListeners.visibilitychange || []) fn();
    assert.equal(renderer._activePointers.size, 0, 'visibilitychange hidden must clear _activePointers');
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
  }
});

test('M2-7 Task 3: Open door failure emits DOOR_OPEN_FAILED with rolls/accuracy/noise_added; success emits DOOR_OPENED with rolls/accuracy', () => {
  const engine = createStartedEngine('quest_01');
  const snap0 = engine.getSnapshot();
  const door = Object.values(snap0.doors).find(
    (d) => !d.is_open && d.edge_type === 'DOOR' && !d.is_locked
  );
  assert.ok(door, 'Expected closed unlocked door in quest_01');

  const save = engine.exportSavePayload();
  const clovis = save.state.survivors.clovis;
  clovis.zone_id = door.zone_a;
  clovis.ap_remaining = 3;
  clovis.hand_slots = [{
    instance_id: 'hammer_roll_test',
    id: 'hammer',
    name: 'Hammer',
    slot_type: 'HAND',
    categories: ['MELEE'],
    can_open_door: true,
    open_door_requires_roll: true,
    open_door_noisy: true,
    door_dice: 1,
    door_accuracy: 4,
    profiles: [{ mode: 'melee', range_min: 0, range_max: 0, dice: 1, accuracy: 4, damage: 2, noisy: false, reload: false }],
  }];
  engine.loadFromSavePayload(save);

  const failedEvents = [];
  const openedEvents = [];
  engine.on(EVENTS.DOOR_OPEN_FAILED, (e) => failedEvents.push(e));
  engine.on(EVENTS.DOOR_OPENED, (e) => openedEvents.push(e));

  engine.activateSurvivor('clovis');

  // 1. Failing roll [2] (needs 4+)
  const failRes = engine.performAction({
    survivor_id: 'clovis',
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: door.door_id,
    dice_rolls: [2],
  });
  assert.equal(failRes.opened, false);
  assert.equal(failedEvents.length, 1, 'DOOR_OPEN_FAILED must be emitted');
  assert.deepEqual(failedEvents[0].rolls, [2]);
  assert.equal(failedEvents[0].accuracy, 4);
  assert.equal(failedEvents[0].noise_added, true);
  assert.equal(failedEvents[0].ap_spent, 1);

  const failLog = formatEventLogZh(EVENTS.DOOR_OPEN_FAILED, failedEvents[0], engine.getSnapshot());
  assert.match(failLog, /擲出 \[2\]（需 4\+）開門失敗，已增加噪音/);

  // 2. Succeeding roll [5] (needs 4+)
  const okRes = engine.performAction({
    survivor_id: 'clovis',
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: door.door_id,
    dice_rolls: [5],
  });
  assert.equal(okRes.opened, true);
  assert.equal(openedEvents.length, 1, 'DOOR_OPENED must be emitted');
  assert.deepEqual(openedEvents[0].rolls, [5]);
  assert.equal(openedEvents[0].accuracy, 4);

  const okLog = formatEventLogZh(EVENTS.DOOR_OPENED, openedEvents[0], engine.getSnapshot());
  assert.match(okLog, /擲出 \[5\]（需 4\+）成功開啟房門/);
});

test('M2-7 Task 4 & 5: Preview-before-lock Start Action CTA + pure MOVE Undo restores AP/zone and clears on roll/search/end', () => {
  const engine = createStartedEngine('quest_01');
  const adapter = new FantasyUiAdapter(engine);
  const moveUndo = new MoveUndoManager();

  adapter.subscribeAll((evName) => {
    if (moveUndo.shouldClearOnEvent(evName)) {
      moveUndo.clear();
    }
  });

  // Verify SidebarRenderer shows "▶ 開始行動" when active_survivor_id === null (preview state)
  const origDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => makeStubNode(tag),
  };
  try {
    const scrollEl = makeStubNode('div');
    const footerEl = makeStubNode('div');
    const sidebar = new SidebarRenderer({ scrollBodyEl: scrollEl, pinnedFooterEl: footerEl });
    const snap = adapter.getSnapshot();
    assert.equal(snap.active_survivor_id, null);
    sidebar.render({
      snap,
      questProgress: adapter.getQuestProgress(),
      inspectedSurvivorId: 'ann',
      availableActions: adapter.getAvailableActions('ann'),
      dashboard: adapter.getSurvivorDashboard('ann'),
      canUndoMove: false,
    });
    const buttons = [];
    const walk = (n) => {
      if (!n) return;
      if (n.tagName === 'BUTTON') buttons.push(n);
      for (const c of n.children || []) walk(c);
    };
    walk(scrollEl);
    const startBtn = buttons.find((b) => b.dataset?.cta === 'start-survivor-turn');
    assert.ok(startBtn, 'Preview mode must render "▶ 開始行動" button');
    assert.match(startBtn.textContent, /開始行動/);
  } finally {
    globalThis.document = origDoc;
  }

  // Activate Clovis and perform pure MOVE -> Undo restores exact zone & AP
  adapter.activateSurvivor('clovis');
  const beforeSnap = adapter.getSnapshot();
  const origZone = beforeSnap.survivors.clovis.zone_id;
  const origAp = beforeSnap.survivors.clovis.ap_remaining;
  const legalMoves = adapter.getAvailableActions('clovis').legal_moves || [];
  assert.ok(legalMoves.length > 0, 'Clovis must have at least 1 legal move');

  const preMoveSave = adapter.exportSavePayload();
  moveUndo.pushBeforeMove(preMoveSave);
  adapter.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: legalMoves[0] });

  const afterMoveSnap = adapter.getSnapshot();
  assert.equal(afterMoveSnap.survivors.clovis.zone_id, legalMoves[0]);
  assert.equal(afterMoveSnap.survivors.clovis.ap_remaining, origAp - 1);
  assert.equal(moveUndo.canUndo(), true, 'Pure MOVE must keep undo stack active');

  // Pop and restore
  const restored = moveUndo.popSnapshot();
  assert.ok(restored);
  adapter.loadFromSavePayload(restored);
  const afterUndoSnap = adapter.getSnapshot();
  assert.equal(afterUndoSnap.survivors.clovis.zone_id, origZone, 'Undo must restore original zone');
  assert.equal(afterUndoSnap.survivors.clovis.ap_remaining, origAp, 'Undo must restore original AP');
  assert.equal(moveUndo.canUndo(), false);

  // Move again, then trigger an irreversible event (END ACTIVATION) -> Undo must clear!
  moveUndo.pushBeforeMove(adapter.exportSavePayload());
  adapter.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: legalMoves[0] });
  assert.equal(moveUndo.canUndo(), true);
  adapter.endSurvivorActivation();
  assert.equal(moveUndo.canUndo(), false, 'Ending activation must immediately clear Undo stack');

  // Verify irreversible event predicates (dice rolls, search, door, phase change, objective)
  for (const ev of [
    EVENTS.DOOR_OPENED,
    EVENTS.DOOR_OPEN_FAILED,
    EVENTS.SEARCH_RESOLVED,
    EVENTS.COMBAT_ATTACK_RESOLVED,
    EVENTS.ARMOR_ROLL_RESOLVED,
    EVENTS.OBJECTIVE_TAKEN,
    EVENTS.PHASE_CHANGED,
    EVENTS.GAME_VICTORY,
    EVENTS.GAME_DEFEAT,
  ]) {
    assert.equal(moveUndo.shouldClearOnEvent(ev), true, `${ev} must clear move undo stack`);
  }
});

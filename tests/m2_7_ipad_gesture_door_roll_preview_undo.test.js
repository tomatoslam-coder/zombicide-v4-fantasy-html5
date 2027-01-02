import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_TYPES, EVENTS, PENDING_INPUT_TYPES, PHASES } from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import { MapRenderer } from '../src/ui/MapRenderer.js';
import { FantasyUiAdapter, MoveUndoController, formatEventLogZh } from '../src/ui/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createBootedAdapter(questId = 'quest_00', survivors = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas']) {
  const datasets = loadDatasetsFromDir(path.join(ROOT, 'data'));
  const adapter = new FantasyUiAdapter(new GameEngine());
  const bootRes = adapter.boot(datasets);
  assert.equal(bootRes.ok, true);
  adapter.startQuest(questId, survivors);
  // Complete START_EQUIP_ALLOC if opened
  const snap0 = adapter.getSnapshot();
  if (snap0.pending_input?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
    const cards = snap0.decks?.starting_grey_pool || [];
    const allocations = {};
    survivors.forEach((svId, idx) => {
      if (cards[idx]) allocations[svId] = [cards[idx].instance_id];
    });
    adapter.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  }
  return adapter;
}

function createMockEventTarget(extra = {}) {
  const listeners = new Map();
  return {
    ...extra,
    addEventListener(type, fn, capture = false) {
      const key = `${type}:${Boolean(capture)}`;
      if (!listeners.has(key)) listeners.set(key, []);
      listeners.get(key).push(fn);
    },
    dispatch(type, ev = {}, capture = false) {
      const key = `${type}:${Boolean(capture)}`;
      for (const fn of listeners.get(key) || []) fn(ev);
    },
  };
}

test('M2-7 Task 1: Title screen displays M2-7 version & timestamp badge, and sw.js bumped to v10', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="title-version-badge"[^>]*>版本：M2-7\s*·\s*更新時間：\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}</);

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.ok(css.includes('.title-version-badge'), 'styles.css must define .title-version-badge');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v10['"]/);
});

test('M2-7 Task 2: MapRenderer >8px drag suppresses click (even starting on standee/door) and cleans up residual pointers', () => {
  const capturedIds = new Set();
  const releasedIds = new Set();
  const viewportEl = createMockEventTarget({
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1024, height: 768 }),
    setPointerCapture: (id) => capturedIds.add(id),
    releasePointerCapture: (id) => releasedIds.add(id),
  });
  const worldEl = {
    style: {
      setProperty() {},
    },
    classList: { toggle() {} },
  };
  const mockWin = createMockEventTarget();
  const mockDoc = createMockEventTarget({ hidden: false });

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = mockWin;
  globalThis.document = mockDoc;

  try {
    const renderer = new MapRenderer({
      viewportEl,
      worldEl,
      tilesLayerEl: null,
      overlayEl: null,
    });
    renderer.camera.panX = 100;
    renderer.camera.panY = 100;
    renderer.camera.zoom = 1;

    // 1) Tap <= 8px starting on a survivor standee should NOT suppress click
    const standeeTarget = { closest: (sel) => (sel.includes('.survivor-standee') ? {} : null) };
    viewportEl.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 200, target: standeeTarget });
    viewportEl.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 204, clientY: 203 });
    assert.equal(renderer.isClickSuppressed(), false, 'Movement <= 8px must NOT suppress click');
    assert.equal(capturedIds.has(1), false, 'Movement <= 8px must NOT eagerly capture pointer');
    viewportEl.dispatch('pointerup', { type: 'pointerup', pointerId: 1 });
    assert.equal(renderer.isClickSuppressed(), false, 'Tap release must allow normal click');

    // 2) Drag > 8px starting on a survivor standee MUST pan camera AND suppress click
    const origPanX = renderer.camera.panX;
    viewportEl.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 300, target: standeeTarget });
    viewportEl.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 325, clientY: 310 });
    assert.equal(renderer.isClickSuppressed(), true, 'Movement > 8px must suppress click');
    assert.equal(capturedIds.has(2), true, 'Movement > 8px should capture pointer');
    assert.notEqual(renderer.camera.panX, origPanX, 'Pan X should update when dragging > 8px');

    let stopped = false;
    let prevented = false;
    viewportEl.dispatch(
      'click',
      {
        stopPropagation: () => { stopped = true; },
        preventDefault: () => { prevented = true; },
      },
      true
    );
    assert.equal(stopped, true, 'Capture-phase click must stopPropagation when drag > 8px');
    assert.equal(prevented, true, 'Capture-phase click must preventDefault when drag > 8px');
    viewportEl.dispatch('pointerup', { type: 'pointerup', pointerId: 2 });
    assert.equal(releasedIds.has(2), true, 'Pointer capture released on pointerup');

    // 3) Pinch min distance (>=32px) & deadzone prevents sudden zoom explosion
    renderer.camera.zoom = 1;
    viewportEl.dispatch('pointerdown', { pointerId: 10, pointerType: 'touch', clientX: 200, clientY: 200, target: standeeTarget });
    viewportEl.dispatch('pointerdown', { pointerId: 11, pointerType: 'touch', clientX: 210, clientY: 200, target: standeeTarget }); // 10px apart (<32px)
    viewportEl.dispatch('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 225, clientY: 200 }); // still 25px (<32px)
    assert.equal(renderer.camera.zoom, 1, 'Pinch < 32px start distance must not explode zoom');

    // 4) Residual pointer cleanup on window blur, visibilitychange, and pointercancel
    mockWin.dispatch('blur');
    assert.equal(renderer._activePointers.size, 0, 'window blur must clear _activePointers');
    assert.equal(renderer._pinch, null, 'window blur must clear _pinch');

    viewportEl.dispatch('pointerdown', { pointerId: 20, pointerType: 'touch', clientX: 100, clientY: 100, target: standeeTarget });
    assert.equal(renderer._activePointers.size, 1);
    mockDoc.hidden = true;
    mockDoc.dispatch('visibilitychange');
    assert.equal(renderer._activePointers.size, 0, 'visibilitychange must clear _activePointers');

    viewportEl.dispatch('pointerdown', { pointerId: 30, pointerType: 'touch', clientX: 100, clientY: 100, target: standeeTarget });
    viewportEl.dispatch('pointerdown', { pointerId: 31, pointerType: 'touch', clientX: 200, clientY: 100, target: standeeTarget });
    viewportEl.dispatch('pointercancel', { type: 'pointercancel', pointerId: 30 });
    assert.equal(renderer._activePointers.size, 0, 'pointercancel must reset all active pointers');
    assert.equal(renderer._pinch, null, 'pointercancel must clear _pinch');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('M2-7 Task 3: ActionEngine emits DOOR_OPEN_FAILED on failed roll and DOOR_OPENED with rolls+accuracy on success', () => {
  const adapter = createBootedAdapter('quest_01', ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas']);
  const events = [];
  adapter.subscribeAll((evName, payload) => events.push({ evName, payload }));

  const targetSvId = 'clovis';
  adapter.activateSurvivor(targetSvId);
  const snap = adapter.getSnapshot();
  const door = Object.values(snap.doors || {}).find(
    (d) => !d.is_open && !d.is_locked && !d.color_lock && d.edge_type === 'DOOR'
  );
  assert.ok(door, 'quest_01 must have a closed standard door');

  // Position clovis adjacent to the closed door with a roll-required door weapon (short_sword: 1 die, 4+)
  const savePayload = adapter.exportSavePayload();
  const svState = savePayload.state.survivors[targetSvId];
  svState.zone_id = door.zone_a;
  svState.ap_remaining = 3;
  svState.hand_slots[0] = {
    instance_id: 'test_short_sword_m27',
    id: 'short_sword',
    name: 'Short Sword',
    category: 'weapon',
    can_open_door: true,
    open_door_requires_roll: true,
    open_door_noisy: true,
    profiles: [{ mode: 'melee', range_min: 0, range_max: 0, dice: 1, accuracy: 4, damage: 1 }],
  };
  adapter.loadFromSavePayload(savePayload);

  // 1) Failed door roll [2] vs 4+
  const failRes = adapter.performAction({
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: door.door_id,
    dice_rolls: [2],
  });
  assert.equal(failRes.opened, false);
  assert.deepEqual(failRes.rolls, [2]);
  assert.equal(failRes.accuracy, 4);
  assert.equal(failRes.noise_added, true);
  const failEv = events.find((e) => e.evName === EVENTS.DOOR_OPEN_FAILED);
  assert.ok(failEv, 'ActionEngine must emit EVENTS.DOOR_OPEN_FAILED');
  assert.equal(failEv.payload.survivor_id, targetSvId);
  assert.equal(failEv.payload.door_id, door.door_id);
  assert.deepEqual(failEv.payload.rolls, [2]);
  assert.equal(failEv.payload.accuracy, 4);
  assert.equal(failEv.payload.noise_added, true);
  assert.equal(failEv.payload.ap_spent, 1);

  const failLog = formatEventLogZh(EVENTS.DOOR_OPEN_FAILED, failEv.payload, adapter.getSnapshot());
  assert.ok(failLog.includes('[2]'), `Fail log should include rolls: ${failLog}`);
  assert.ok(failLog.includes('需 4+'), `Fail log should include accuracy: ${failLog}`);
  assert.ok(failLog.includes('開門失敗'), `Fail log should include failure message: ${failLog}`);
  assert.ok(failLog.includes('已增加噪音'), `Fail log should include noise message: ${failLog}`);

  // 2) Successful door roll [5] vs 4+
  const okRes = adapter.performAction({
    type: ACTION_TYPES.OPEN_DOOR,
    door_id: door.door_id,
    dice_rolls: [5],
  });
  assert.equal(okRes.opened, true);
  const openEv = events.find((e) => e.evName === EVENTS.DOOR_OPENED);
  assert.ok(openEv, 'ActionEngine must emit EVENTS.DOOR_OPENED');
  assert.deepEqual(openEv.payload.rolls, [5]);
  assert.equal(openEv.payload.accuracy, 4);

  const okLog = formatEventLogZh(EVENTS.DOOR_OPENED, openEv.payload, adapter.getSnapshot());
  assert.ok(okLog.includes('[5]'), `Success log should include rolls: ${okLog}`);
  assert.ok(okLog.includes('需 4+'), `Success log should include accuracy: ${okLog}`);
  assert.ok(okLog.includes('成功開啟房門'), `Success log should include success message: ${okLog}`);
});

test('M2-7 Task 4 & Task 5: Preview-before-lock wiring & Pure-Move Undo restores zone/AP and clears on dice/draw/door/end', () => {
  // Verify Task 4 UI contract in SidebarRenderer.js & app.js
  const sbSrc = fs.readFileSync(path.join(ROOT, 'src/ui/SidebarRenderer.js'), 'utf8');
  assert.ok(sbSrc.includes('▶ 開始行動'), 'SidebarRenderer must render ▶ 開始行動 button in preview mode');
  assert.ok(sbSrc.includes("dataset.cta = 'begin-action'"), 'SidebarRenderer must tag begin-action CTA');
  assert.ok(sbSrc.includes('↩ 回退一步'), 'SidebarRenderer must render ↩ 回退一步 button when canUndoMove');
  assert.ok(sbSrc.includes("dataset.cta = 'undo-move'"), 'SidebarRenderer must tag undo-move CTA');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('previewSurvivorId'), 'app.js must track previewSurvivorId');
  assert.ok(appSrc.includes('onBeginSurvivorAction'), 'app.js must wire onBeginSurvivorAction');
  assert.ok(appSrc.includes('onUndoMove'), 'app.js must wire onUndoMove');

  // Verify Task 5 runtime behavior with real GameEngine + MoveUndoController
  const adapter = createBootedAdapter('quest_00', ['ann', 'baldric', 'clovis', 'nelly']);
  const undoCtrl = new MoveUndoController(adapter);
  adapter.subscribeAll((evName) => undoCtrl.handleEvent(evName));

  // Initially in Players Phase with active_survivor_id === null (preview state)
  assert.equal(adapter.getSnapshot().current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);
  assert.equal(adapter.getSnapshot().active_survivor_id, null);

  // Activate ann and perform pure move -> undo
  adapter.activateSurvivor('ann');
  const startSnap = adapter.getSnapshot();
  const startZone = startSnap.survivors.ann.zone_id;
  const startAp = startSnap.survivors.ann.ap_remaining;
  const moves1 = adapter.getLegalMoves(startZone);
  assert.ok(moves1.length > 0, 'ann must have at least 1 legal move');

  undoCtrl.performPureMove(moves1[0]);
  const afterMove1 = adapter.getSnapshot();
  assert.equal(afterMove1.survivors.ann.zone_id, moves1[0]);
  assert.equal(afterMove1.survivors.ann.ap_remaining, startAp - 1);
  assert.equal(undoCtrl.canUndo(), true);
  assert.equal(undoCtrl.depth(), 1);

  // Undo restores exact zone & AP
  assert.equal(undoCtrl.undo(), true);
  const afterUndo = adapter.getSnapshot();
  assert.equal(afterUndo.survivors.ann.zone_id, startZone);
  assert.equal(afterUndo.survivors.ann.ap_remaining, startAp);
  assert.equal(undoCtrl.canUndo(), false);

  // Move again, then trigger invalidating events -> stack must clear immediately!
  undoCtrl.performPureMove(moves1[0]);
  assert.equal(undoCtrl.canUndo(), true);
  undoCtrl.handleEvent(EVENTS.COMBAT_ATTACK_RESOLVED);
  assert.equal(undoCtrl.canUndo(), false, 'Dice roll (COMBAT_ATTACK_RESOLVED) must clear Undo stack');

  // Real endSurvivorActivation emits SURVIVOR_ACTIVATION_ENDED -> must clear Undo stack
  undoCtrl.recordBeforeMove();
  assert.equal(undoCtrl.canUndo(), true);
  adapter.endSurvivorActivation();
  assert.equal(undoCtrl.canUndo(), false, 'Ending survivor activation must clear Undo stack');
  assert.equal(undoCtrl.undo(), false, 'Cannot undo once stack is cleared');

  // Next survivor (baldric): pure move -> SEARCH_RESOLVED & DOOR_OPEN_FAILED clear Undo stack
  adapter.activateSurvivor('baldric');
  const bStart = adapter.getSnapshot().survivors.baldric.zone_id;
  const bMoves = adapter.getLegalMoves(bStart);
  undoCtrl.performPureMove(bMoves[0]);
  assert.equal(undoCtrl.canUndo(), true);
  undoCtrl.handleEvent(EVENTS.SEARCH_RESOLVED);
  assert.equal(undoCtrl.canUndo(), false, 'Card draw (SEARCH_RESOLVED) must clear Undo stack');

  undoCtrl.performPureMove(bStart);
  assert.equal(undoCtrl.canUndo(), true);
  undoCtrl.handleEvent(EVENTS.DOOR_OPEN_FAILED);
  assert.equal(undoCtrl.canUndo(), false, 'Door roll failure (DOOR_OPEN_FAILED) must clear Undo stack');
  assert.equal(undoCtrl.undo(), false, 'Cannot undo after DOOR_OPEN_FAILED');
});

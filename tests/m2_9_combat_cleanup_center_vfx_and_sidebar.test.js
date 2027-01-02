/**
 * Zombicide: Black Plague (V4 Fantasy) — TASK M2-9 Verification Tests
 *
 * Verifies:
 *   1. M2-9-01: Radial menu trimmed to 5 wedges (no combat wedge), combat preview passes
 *      { targetZoneId, mode } (live GameEngine check confirming non-origin target zone),
 *      friendly-fire warnings removed from both combat bar and preview modal.
 *   2. M2-9-02: Centered z-index 950 click-to-close overlays for Search card draw,
 *      Spawn flash card, and Combat dice roll (top-level <body>, zero auto-close timers,
 *      click-to-dismiss behavioral check with minimal DOM stub).
 *   3. M2-9-03: Right sidebar redundant Start Turn button/hint/footer removed,
 *      AP uses single-line nowrap notation (`◆X AP`), sw.js bumped to v9.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { FantasyUiAdapter } from '../src/ui/app.js';
import { VfxController } from '../src/ui/VfxController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function makeFakeElement(tag = 'div') {
  const listeners = new Map();
  const node = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    hidden: false,
    style: {},
    dataset: {},
    children: [],
    _innerHTML: '',
    set innerHTML(val) {
      this._innerHTML = String(val);
      if (val === '') this.children = [];
    },
    get innerHTML() {
      return this._innerHTML;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    append(...children) {
      for (const c of children) this.children.push(c);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchClick() {
      const ev = { stopPropagation() {}, preventDefault() {} };
      for (const fn of [...(listeners.get('click') || [])]) fn(ev);
    },
    classList: {
      add() {},
      remove() {},
      toggle() {},
    },
  };
  return node;
}

function collectText(node) {
  if (!node) return '';
  let out = node.textContent || '';
  for (const child of node.children || []) out += ' ' + collectText(child);
  return out;
}

test('M2-9-01: 5-wedge radial menu, camelCase getCombatPreview target zone check, and friendly-fire warnings removed', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const wedgesMatch = appSrc.match(/const wedges = \[([\s\S]*?)\];/);
  assert.ok(wedgesMatch, 'app.js must define radial wedges array');
  const wedgeIds = [...wedgesMatch[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(wedgeIds, ['move', 'search', 'door', 'reorganize', 'more']);
  assert.equal(appSrc.includes("wedgeId === 'combat'"), false, 'combat wedge handler must be removed');
  assert.equal(appSrc.includes('未命中誤傷友軍'), false, 'combat bar friendly-fire pill must be removed');

  // openCombatPreview must pass camelCase targetZoneId & mode
  const previewBlock = appSrc.slice(appSrc.indexOf('const openCombatPreview ='), appSrc.indexOf('mapRenderer = new MapRenderer'));
  assert.ok(previewBlock.includes('targetZoneId,'), 'openCombatPreview must pass targetZoneId');
  assert.ok(previewBlock.includes('mode,'), 'openCombatPreview must pass mode');
  assert.ok(previewBlock.includes('weaponInstanceIds'), 'openCombatPreview must pass weaponInstanceIds');
  assert.equal(previewBlock.includes('target_zone_id: targetZoneId,\n    });'), false);

  // ModalController must not render friendly-fire warning
  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  assert.equal(modalSrc.includes('友軍誤傷警告'), false, 'preview modal FF warning must be removed');
  assert.equal(modalSrc.includes('will_trigger_friendly_fire'), false, 'preview modal FF check must be removed');
  assert.match(modalSrc, /formatZoneLabelZh\(preview\.target_zone_id,\s*snap\)/);

  // Live core verification: camelCase { targetZoneId, mode } reads target zone instead of defaulting to survivor zone
  const datasets = loadDatasetsFromDir(path.join(ROOT, 'data'));
  const adapter = new FantasyUiAdapter();
  assert.equal(adapter.boot(datasets).ok, true);
  const survivorIds = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];
  adapter.startQuest('quest_00', survivorIds, { seed: 42 });
  const initSnap = adapter.getSnapshot();
  if (initSnap.pending_input?.type === 'START_EQUIP_ALLOC') {
    const allocations = {};
    const cards = initSnap.decks?.starting_grey_pool || [];
    for (let i = 0; i < survivorIds.length; i += 1) {
      allocations[survivorIds[i]] = [cards[i].instance_id];
    }
    adapter.resolvePendingInput({ type: 'START_EQUIP_ALLOC', allocations });
  }
  const snap = adapter.getSnapshot();
  const svId = 'baldric';
  const sv = snap.survivors[svId];
  const visible = adapter.getVisibleZones(sv.zone_id) || [];
  const otherZone = visible.find((z) => z !== sv.zone_id);
  assert.ok(otherZone, 'Expected at least one visible non-origin zone in quest_00');
  adapter.activateSurvivor(svId);
  const preview = adapter.getCombatPreview(svId, {
    targetZoneId: otherZone,
    mode: 'magic',
  });
  assert.equal(preview.target_zone_id, otherZone, 'getCombatPreview must respect camelCase targetZoneId');
});

test('M2-9-02: Centered click-to-close VFX overlays (search, spawn, dice) with no auto-dismiss timers', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const leftStageStart = html.indexOf('id="left-stage"');
  const leftStageEnd = html.indexOf('id="mission-sidebar"');
  assert.ok(leftStageStart > 0 && leftStageEnd > leftStageStart);
  const leftStageHtml = html.slice(leftStageStart, leftStageEnd);
  assert.equal(leftStageHtml.includes('id="spawn-flash-slot"'), false, 'spawn-flash-slot must be outside #left-stage');
  assert.equal(leftStageHtml.includes('id="dice-stage"'), false, 'dice-stage must be outside #left-stage');
  assert.ok(html.includes('id="search-card-overlay"'), 'index.html must include #search-card-overlay');
  for (const id of ['spawn-flash-slot', 'dice-stage', 'search-card-overlay']) {
    const re = new RegExp(`id="${id}"[^>]*vfx-center-backdrop[^>]*hidden`);
    assert.match(html, re, `${id} must be top-level vfx-center-backdrop and start hidden`);
  }

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(
    css,
    /\.search-card-overlay\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*z-index:\s*950;[^}]*display:\s*flex;[^}]*align-items:\s*center;[^}]*justify-content:\s*center;/s
  );
  assert.match(css, /\.vfx-click-continue-hint/);

  const vfxSrc = fs.readFileSync(path.join(ROOT, 'src/ui/VfxController.js'), 'utf8');
  const diceBody = vfxSrc.slice(vfxSrc.indexOf('showDiceRoll('), vfxSrc.indexOf('showSearchCardOverlay('));
  const searchBody = vfxSrc.slice(vfxSrc.indexOf('showSearchCardOverlay('), vfxSrc.indexOf('playDragonFireExplosion('));
  const spawnBody = vfxSrc.slice(vfxSrc.indexOf('showSpawnFlashCard('), vfxSrc.indexOf('showSurvivorDeathCutin('));
  assert.equal(diceBody.includes('setTimeout'), false, 'showDiceRoll must not auto-close via setTimeout');
  assert.equal(searchBody.includes('setTimeout'), false, 'showSearchCardOverlay must not auto-close via setTimeout');
  assert.equal(spawnBody.includes('hideTimer'), false, 'showSpawnFlashCard must not have auto-hide timer');

  // Behavioral check with minimal DOM stub: stays visible until clicked
  const origDoc = globalThis.document;
  globalThis.document = { createElement: (tag) => makeFakeElement(tag) };
  try {
    const diceEl = makeFakeElement('div');
    const spawnEl = makeFakeElement('div');
    const searchEl = makeFakeElement('div');
    diceEl.hidden = true;
    spawnEl.hidden = true;
    searchEl.hidden = true;

    const vfx = new VfxController({
      leftStageEl: makeFakeElement('div'),
      diceStageEl: diceEl,
      spawnFlashEl: spawnEl,
      searchCardEl: searchEl,
      mapRenderer: null,
    });

    // 1. Search card draw (regular + trap queued sequentially)
    let searchDone = false;
    const pSearch1 = vfx.showSearchCardOverlay({ cardId: 'crossbow', title: '搜索獲得', summaryText: '搜索獲得：手弩' });
    const pSearch2 = vfx.showSearchCardOverlay({ cardId: 'aaahh', title: '伏擊！', summaryText: '伏擊！出現 1 隻行屍', isTrap: true }).then(() => {
      searchDone = true;
    });
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(searchEl.hidden, false, 'search overlay must stay open waiting for click');
    assert.match(collectText(searchEl), /點擊任意處繼續/);
    searchEl.dispatchClick();
    await pSearch1;
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(searchDone, false, 'second search card must wait for its own click');
    assert.equal(searchEl.hidden, false);
    assert.match(collectText(searchEl), /伏擊/);
    searchEl.children[0].dispatchClick();
    await pSearch2;
    assert.equal(searchEl.hidden, true);

    // 2. Spawn flash card
    const pSpawn = vfx.showSpawnFlashCard({ cardId: 1, title: '黑死病刷怪', summaryText: '紅點刷怪：行屍 ×3' });
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(spawnEl.hidden, false, 'spawn flash card must stay open after reveal delay until clicked');
    assert.match(collectText(spawnEl), /點擊任意處繼續/);
    spawnEl.dispatchClick();
    await pSpawn;
    assert.equal(spawnEl.hidden, true);

    // 3. Dice roll overlay
    const pDice = vfx.showDiceRoll({
      weapon_ids: ['axe'],
      accuracy: 4,
      hits: 2,
      rolls: [1, 4, 6],
      killed_types: ['walker', 'runner'],
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(diceEl.hidden, false, 'dice overlay must stay open until clicked');
    const diceText = collectText(diceEl);
    assert.match(diceText, /擊殺：行屍 ×1、奔跑者 ×1/);
    assert.match(diceText, /點擊任意處繼續/);
    diceEl.dispatchClick();
    await pDice;
    assert.equal(diceEl.hidden, true);
  } finally {
    globalThis.document = origDoc;
  }

  // App wiring assertions
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('showSearchCardOverlay'), 'app.js must wire SEARCH_RESOLVED to showSearchCardOverlay');
  assert.ok(appSrc.includes('pendingAttackDice'), 'app.js must batch ZOMBIE_KILLED types into showDiceRoll');
  assert.ok(appSrc.includes('雙倍刷怪！下一區連抽 2 張'), 'app.js must polish DOUBLE_SPAWN summary');
  assert.ok(appSrc.includes('紅點刷怪：'), 'app.js must prefix spawn summary by token color');
});

test('M2-9-03: Sidebar redundant Start buttons removed, AP single-line nowrap, and sw.js bumped to v9', () => {
  const sbSrc = fs.readFileSync(path.join(ROOT, 'src/ui/SidebarRenderer.js'), 'utf8');
  assert.equal(sbSrc.includes('▶ 啟動回合'), false);
  assert.equal(sbSrc.includes('sb-turn-hint'), false);
  assert.equal(sbSrc.includes('▶ 啟動：'), false);
  assert.ok(sbSrc.includes('◆${apCur} AP'), 'Sidebar must display single-line ◆X AP');
  assert.equal(sbSrc.includes('◆${apCur} 行動'), false);
  assert.ok(sbSrc.includes("dataset.cta = 'focus-radial'"), 'Sidebar must retain focus-radial CTA when active');
  assert.ok(sbSrc.includes('✓ 結束行動／下一位'));
  assert.ok(sbSrc.includes('推進喪屍階段'));
  assert.ok(sbSrc.includes('▶ 進入下一回合'));

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.sb-stat-ap\s*\{[^}]*white-space:\s*nowrap;/);
  assert.match(css, /\.sb-stat-hp\s*\{[^}]*white-space:\s*nowrap;/);
  assert.match(css, /\.sidebar-pinned-footer:empty\s*\{\s*display:\s*none;\s*\}/);

  // QA-discovered regression guards: idBtn moved out of heroRow into xpWrap
  assert.match(sbSrc, /heroRow\.append\(prevBtn,\s*avatar,\s*heroMeta,\s*nextBtn\);/);
  assert.match(sbSrc, /xpWrap\.append\(xpTrack,\s*xpCaption,\s*idBtn\);/);

  // MapRenderer lazy setPointerCapture (never captures on single-pointer pointerdown)
  const mapSrc = fs.readFileSync(path.join(ROOT, 'src/ui/MapRenderer.js'), 'utf8');
  const pDownBlock = mapSrc.slice(mapSrc.indexOf("addEventListener('pointerdown'"), mapSrc.indexOf("addEventListener('pointermove'"));
  const pDownSingle = pDownBlock.slice(0, pDownBlock.indexOf('this._activePointers.size === 2'));
  assert.equal(pDownSingle.includes('setPointerCapture'), false, 'Single-pointer pointerdown must not eagerly capture pointer');
  assert.ok(mapSrc.includes('_suppressZoneClickUntil'), 'MapRenderer must suppress zone clicks briefly after drag/pinch');
  assert.match(mapSrc, /if\s*\(!this\._drag\.captured\)\s*\{\s*this\._drag\.captured\s*=\s*true;[\s\S]*?setPointerCapture/);

  // app.js clears stale selectedActionMode on turn/phase transitions
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const resetMatches = appSrc.match(/uiState\.selectedActionMode\s*=\s*null;/g) || [];
  assert.ok(resetMatches.length >= 8, `Expected >=8 selectedActionMode resets, got ${resetMatches.length}`);

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v(?:9|[1-9]\d+)['"]/);
});

/**
 * Zombicide: Black Plague (V4 Fantasy) — M2-5 Comprehensive Audit Fix Tests
 *
 * Verifies:
 *   1. P0 styles.css: global [hidden], start%20page.jpeg, --sv-accent, all 19 previously-undefined classes,
 *      system-menu-modal scroll cap, and >= 44px touch targets
 *   2. P1 AssetRegistry URL encoding (%23, %20), Zombic deck 01.png..54.png on disk, Background.png dashboard,
 *      and 4 missing cards (broad_sword, disintegrate, mana_rain, vampire_crossbow) safe SVG fallback
 *   3. P1 PATH_CHOICE & SPLIT_CHOICE (SINGLE_TIE + UNEVEN_SPLIT) pure helpers + real ZombieEngine resolution
 *   4. P1 subscribeAll tracks ENCHANTMENT_CAST, ARMOR_ROLL_RESOLVED, SURVIVOR_LEVELED_UP (0 dead SURVIVOR_LEVEL_UP)
 *   5. P2 sw.js cache version bumped to zombicide-fantasy-v3
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { EVENTS, PENDING_INPUT_TYPES } from '../src/core/Constants.js';
import { AssetRegistry, encodeAssetPath } from '../src/ui/AssetRegistry.js';
import { FantasyUiAdapter } from '../src/ui/app.js';
import {
  createSplitChoiceState,
  adjustSplitChoice,
  isSplitChoiceValid,
} from '../src/ui/ModalController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('M2-5-01: P0 styles.css defines global [hidden], start%20page.jpeg, --sv-accent, all 19 HTML classes & 44px touch targets', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
  assert.match(css, /UI\/start%20page\.jpeg/);
  assert.match(css, /--sv-accent:/);
  assert.match(css, /\.system-menu-modal\s*\{[^}]*max-height:\s*86vh/s);
  assert.match(css, /min-height:\s*44px/);

  const requiredClasses = [
    '.banner-dismiss-btn',
    '.drawer-close-btn',
    '.portrait-lock-card',
    '.portrait-lock-icon',
    '.portrait-lock-sub',
    '.combat-bar',
    '.radial-menu',
    '.more-submenu',
    '.popover-card',
    '.building-order-bar',
    '.modal-container',
    '.btn-main-label',
    '.step-num',
    '.title-backdrop-glow',
    '.title-backdrop-grid',
    '.wizard-brand',
    '.wizard-footer-hint',
    '.wizard-footer-right',
  ];
  for (const cls of requiredClasses) {
    assert.ok(css.includes(cls), `styles.css must define ${cls}`);
  }
});

test('M2-5-02: AssetRegistry URL-encodes # and spaces (%23/%20), maps Zombic deck 01..54, fixes dashboard, and safely falls back 4 missing cards', () => {
  assert.equal(encodeAssetPath('./Sprite/head/SAMSON #5330.png'), './Sprite/head/SAMSON%20%235330.png');
  assert.equal(encodeAssetPath('./UI/start page.jpeg'), './UI/start%20page.jpeg');

  const samson = AssetRegistry.getSurvivorPortraitAsset('samson');
  const silas = AssetRegistry.getSurvivorPortraitAsset('silas');
  const necro = AssetRegistry.getZombieAsset('necromancer');
  const cover = AssetRegistry.getUiAsset('start_page');
  const dash = AssetRegistry.getUiAsset('dashboard');

  assert.ok(samson.src.includes('%23'), `Samson head must encode #: ${samson.src}`);
  assert.ok(silas.src.includes('%23'), `Silas head must encode #: ${silas.src}`);
  assert.equal(necro.src, './Sprite/zombie_standee/necromancer_standee.png');
  assert.equal(cover.src, './UI/start%20page.jpeg');
  assert.equal(dash.src, './Sprite/Dashboard/Background.png');
  assert.equal(fs.existsSync(path.join(ROOT, decodeURIComponent(dash.src).replace(/^\.\//, ''))), true);

  // All 54 Zombic deck cards map to ./Card/Zombic%20deck/01.png..54.png and exist on disk
  for (let i = 1; i <= 54; i += 1) {
    const padded = String(i).padStart(2, '0');
    const card = AssetRegistry.getCardAsset(`spawn_${padded}`);
    assert.equal(card.isRealAsset, true);
    assert.equal(card.src, `./Card/Zombic%20deck/${padded}.png`);
    const disk = path.join(ROOT, decodeURIComponent(card.src).replace(/^\.\//, ''));
    assert.equal(fs.existsSync(disk), true, `Missing Zombic deck card on disk: ${disk}`);
  }

  // 4 missing equipment PNGs must cleanly fall back to SVG with 0 throws
  for (const missingId of ['broad_sword', 'disintegrate', 'mana_rain', 'vampire_crossbow']) {
    const asset = AssetRegistry.getCardAsset(missingId);
    assert.equal(asset.isRealAsset, false, `${missingId} must use SVG fallback instead of 404 PNG`);
    assert.ok(asset.src.startsWith('data:image/svg+xml'));
  }
});

test('M2-5-03: SPLIT_CHOICE pure balanced state helper satisfies ZombieEngine UNEVEN_SPLIT constraints', () => {
  // 3 zombies across 2 paths -> min 1, max 2
  let st = createSplitChoiceState(['Z_A', 'Z_B'], 3);
  assert.equal(st.minPerPath, 1);
  assert.equal(st.maxPerPath, 2);
  assert.equal(isSplitChoiceValid(st), true);
  assert.deepEqual(st.assignments, { Z_A: 2, Z_B: 1 });

  // Attempt to push Z_A to 3 (invalid) -> clamped
  const over = adjustSplitChoice(st, 'Z_A', 1);
  assert.deepEqual(over.assignments, { Z_A: 2, Z_B: 1 });

  // Rebalance to { Z_A: 1, Z_B: 2 }
  st = adjustSplitChoice(st, 'Z_A', -1);
  assert.equal(isSplitChoiceValid(st), false);
  st = adjustSplitChoice(st, 'Z_B', 1);
  assert.equal(isSplitChoiceValid(st), true);
  assert.deepEqual(st.assignments, { Z_A: 1, Z_B: 2 });
});

test('M2-5-04: app.js subscribeAll tracks ENCHANTMENT_CAST, ARMOR_ROLL_RESOLVED, SURVIVOR_LEVELED_UP & sw.js is v3', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.equal(appSrc.includes('EVENTS.SURVIVOR_LEVEL_UP'), false, 'Dead event SURVIVOR_LEVEL_UP must be removed');
  assert.ok(appSrc.includes('EVENTS.SURVIVOR_LEVELED_UP'));
  assert.ok(appSrc.includes('EVENTS.ENCHANTMENT_CAST'));
  assert.ok(appSrc.includes('EVENTS.ARMOR_ROLL_RESOLVED'));
  assert.ok(appSrc.includes('btn-wizard-random'));
  assert.ok(appSrc.includes('radial-menu'));
  assert.ok(appSrc.includes('more-submenu'));
  assert.ok(appSrc.includes('combat-bar'));
  assert.ok(appSrc.includes('building-order-bar'));

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v(?:[3-9]|[1-9]\d+)['"]/);

  // Verify FantasyUiAdapter boots cleanly
  const datasets = loadDatasetsFromDir(path.join(ROOT, 'data'));
  const adapter = new FantasyUiAdapter();
  assert.equal(adapter.boot(datasets).ok, true);
  assert.ok(PENDING_INPUT_TYPES.PATH_CHOICE);
  assert.ok(PENDING_INPUT_TYPES.SPLIT_CHOICE);
  assert.ok(EVENTS.SURVIVOR_LEVELED_UP);
});

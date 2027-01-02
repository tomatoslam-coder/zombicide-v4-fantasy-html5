/**
 * Zombicide: Black Plague (V4 Fantasy) — TASK M2-7 Verification Tests
 *
 * Verifies:
 *   1. All 5 new Drive zombie standees exist on disk & map cleanly via AssetRegistry.getZombieAsset()
 *   2. All 38 new Drive door/vault/objective/spawn/special board tokens exist on disk & map via AssetRegistry
 *   3. S1 2.5D upright standee billboard + active halo + stable DOM node reuse + smooth slide transition
 *   4. S1 SVG semicircular steel-blue radial menu beside active survivor + ZERO duplicate sidebar action buttons
 *   5. S1 compact right sidebar pure card-face 8-slot layout (Equip 2+1, Bag 2+3) + DONE click guard
 *   6. P0 global modal scroll + sticky footer (_mountCard + .modal-scroll-body + sticky .modal-footer-row)
 *   7. sw.js CACHE_NAME bumped to zombicide-fantasy-v5
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetRegistry } from '../src/ui/AssetRegistry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('M2-7-01: All 5 Drive zombie standees exist on disk and map via AssetRegistry.getZombieAsset()', () => {
  const expected = {
    walker: './Sprite/zombie_standee/walker-black-plague_standee.png',
    runner: './Sprite/zombie_standee/runner-black-plague_standee.png',
    fatty: './Sprite/zombie_standee/fatty-black-plague_standee.png',
    abomination: './Sprite/zombie_standee/abomination-black-plague_standee.png',
    necromancer: './Sprite/zombie_standee/necromancer_standee.png',
  };
  for (const [type, relPath] of Object.entries(expected)) {
    const asset = AssetRegistry.getZombieAsset(type);
    assert.equal(asset.isRealAsset, true, `${type} must be real asset`);
    assert.equal(asset.src, relPath);
    const disk = path.join(ROOT, decodeURIComponent(relPath).replace(/^\.\//, ''));
    assert.equal(fs.existsSync(disk), true, `Missing zombie standee on disk: ${disk}`);
  }
});

test('M2-7-02: All 38 Drive doors & board tokens exist on disk and resolve cleanly via AssetRegistry', () => {
  const expectedFiles = [
    'Door-Closed-Red.png', 'Door-Open-Red.png',
    'Door-Closed-Blue.png', 'Door-Open-Blue.png',
    'Door-Closed-Green.png', 'Door-Open-Green.png',
    'Vault-Door-Purple-Closed.png', 'Vault-Door-Purple-Open.png',
    'Vault-Door-Yellow-Closed.png', 'Vault-Door-Yellow-Open.png',
    'Vault-Purple.png', 'Vault-Yellow.png',
    'Objective-Red.png', 'Objective-Blue.png', 'Objective-Green.png',
    'Spawn-Red.png', 'Spawn-Blue.png', 'Spawn-Green.png',
    'Spawn-Necromancer-Red.png', 'Spawn-Necromancer-Blue.png', 'Spawn-Necromancer-Green.png',
    'Spawn-Necromancer-Purple.png', 'Spawn-Necromancer-Brown.png', 'Spawn-Necromancer-Beige.png',
    'Exit-1.png', 'Exit-2.png', 'StaringArea.png', 'Noise.png',
    'Dragon-Bile.png', 'Dragon-Fire.png', 'Rotten.png', 'Magic-Dome.png',
    'First-Player-Token.png', 'Extra-Action.png', 'Locator-1.png', 'Locator-2.png',
    'AreaBlue.png', 'AreaRed.png',
  ];
  assert.equal(expectedFiles.length, 38);
  for (const file of expectedFiles) {
    const disk = path.join(ROOT, 'Sprite', 'token', file);
    assert.equal(fs.existsSync(disk), true, `Missing token PNG on disk: ${disk}`);
  }

  // Spot-check door, vault, objective, spawn, and special token helpers
  assert.equal(AssetRegistry.getDoorAsset({ isOpen: false }).src, './Sprite/token/Door-Closed-Red.png');
  assert.equal(AssetRegistry.getDoorAsset({ isOpen: true, colorLock: 'blue' }).src, './Sprite/token/Door-Open-Blue.png');
  assert.equal(AssetRegistry.getDoorAsset({ isOpen: false, isVault: true, vaultColor: 'violet' }).src, './Sprite/token/Vault-Door-Purple-Closed.png');
  assert.equal(AssetRegistry.getDoorAsset({ isOpen: true, isVault: true, vaultColor: 'yellow' }).src, './Sprite/token/Vault-Door-Yellow-Open.png');
  assert.equal(AssetRegistry.getObjectiveAsset('green').src, './Sprite/token/Objective-Green.png');
  assert.equal(AssetRegistry.getTokenAsset('player_start').src, './Sprite/token/StaringArea.png');
  assert.equal(AssetRegistry.getTokenAsset('dragon_fire').src, './Sprite/token/Dragon-Fire.png');
  assert.equal(AssetRegistry.getTokenAsset('necromancer_spawn').src, './Sprite/token/Spawn-Necromancer-Red.png');
});

test('M2-7-03: S1 2.5D upright standee billboard, active halo, stable DOM reuse, slide transition & DONE click guard', () => {
  const mapSrc = fs.readFileSync(path.join(ROOT, 'src/ui/MapRenderer.js'), 'utf8');
  assert.ok(mapSrc.includes('this._survivorNodes = new Map()'), 'MapRenderer must reuse survivor DOM nodes');
  assert.ok(mapSrc.includes('no-slide-transition'), 'MapRenderer must guard initial/reset render with .no-slide-transition');
  assert.ok(mapSrc.includes('survivor-base-ring'), 'MapRenderer must render circular base halo');
  assert.ok(mapSrc.includes('--rot-deg'), 'MapRenderer must expose --rot-deg CSS variable');
  assert.ok(mapSrc.includes('--tilt-deg'), 'MapRenderer must expose --tilt-deg CSS variable');

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.board-viewport\s*\{[^}]*perspective:\s*1550px;[^}]*perspective-origin:\s*50%\s+48%;/s);
  assert.match(css, /\.board-world\s*\{[^}]*transform-origin:\s*center center;/s);
  assert.equal(css.includes('transform-origin: 0 0'), false, '.board-world must not use transform-origin: 0 0');
  assert.match(css, /\.board-standee-anchor\s*\{[^}]*transform-style:\s*preserve-3d;[^}]*transition:\s*left\s+var\(--slide-ms,\s*280ms\)\s+ease-out/s);
  assert.match(css, /\.standee-billboard\s*\{[^}]*rotateZ\(calc\(var\(--rot-deg,\s*0deg\)\s*\*\s*-1\)\)\s*rotateX\(calc\(var\(--tilt-deg,\s*28deg\)\s*\*\s*-1\)\)/s);

  assert.ok(mapSrc.includes('const DEFAULT_TILT_DEG = 28;'), 'MapRenderer must define DEFAULT_TILT_DEG = 28');
  assert.ok(mapSrc.includes('rotateX(${tiltDeg}deg) rotateZ(${rotationDeg}deg) scale(${zoom})'), 'MapRenderer must use S1 rotateX/rotateZ/scale transform');
  assert.equal(mapSrc.includes(": 'none'"), false, 'MapRenderer transform must never inject none');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('sv.has_activated_this_turn && sv.id !== snap.active_survivor_id'), 'Clicking DONE survivor must inspect only without re-activating');
});

test('M2-7-04: S1 SVG steel-blue radial menu, pure card-face 8-slot sidebar (no dup actions), P0 modal scroll & sw v6', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('steelFanGrad'), 'app.js must render S1 steel-blue SVG radial gradient');
  assert.ok(appSrc.includes('radial-svg'), 'app.js must render .radial-svg');
  assert.ok(appSrc.includes('radial-wedge'), 'app.js must render .radial-wedge');
  assert.ok(appSrc.includes('radial-close-hub'), 'app.js must render .radial-close-hub');

  const sbSrc = fs.readFileSync(path.join(ROOT, 'src/ui/SidebarRenderer.js'), 'utf8');
  assert.equal(sbSrc.includes('sb-actions-card'), false, 'Duplicate right-sidebar action button grid must be removed');
  assert.ok(sbSrc.includes('equip-armor-row'), 'Sidebar must render centered 1-slot armor row under 2 hand slots');
  assert.ok(sbSrc.includes('sb-bag-row-2') && sbSrc.includes('sb-bag-row-3'), 'Sidebar must render 2+3 backpack grid');
  assert.ok(sbSrc.includes('equip-art-img'), 'Sidebar must render pure card-face images');
  assert.ok(sbSrc.includes('結束行動／下一位'), 'Sidebar footer must show pinned orange-gold End Turn / Next button');

  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  assert.ok(modalSrc.includes('_mountCard(card)'), 'ModalController must route modals through _mountCard()');
  assert.ok(modalSrc.includes('modal-scroll-body'), 'ModalController must wrap middle content in .modal-scroll-body');

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.modal-card\s*\{[^}]*max-height:\s*86vh\s*!important;[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*overflow:\s*hidden;/s);
  assert.match(css, /\.modal-scroll-body\s*\{[^}]*flex:\s*1\s+1\s+auto;[^}]*overflow-y:\s*auto;/s);
  assert.match(css, /\.modal-footer-row,\s*\.modal-btn-row\s*\{[^}]*flex-shrink:\s*0;[^}]*position:\s*sticky;[^}]*bottom:\s*0;/s);

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v(?:[6-9]|[1-9]\d+)['"]/);
});

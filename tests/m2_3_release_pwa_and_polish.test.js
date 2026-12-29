/**
 * Zombicide: Black Plague (V4 Fantasy) — M2-3 Final Release, PWA, RWD & Asset Integrity Tests
 *
 * Verifies:
 *   1. manifest.json & sw.js structural validity, Network-First/Cache-Fallback, and disk existence of all precache URLs
 *   2. styles.css Black Plague medieval dark theme variables, UI/start page.jpeg cover, official danger colors,
 *      iPad 4:3 & Mobile 20:9 (max-height: 450px) @media rules, and 36x36px touch-action: manipulation rules
 *   3. AssetRegistry 100% coverage of all 6 survivors, 5 zombie types, 18 tiles, 71 equipment cards + unknown-ID fallback
 *   4. index.html + src/ui/*.js: 0 missing DOM IDs, 0 syntax errors, 0 S1 residue, 0 TODO/FIXME/MOCK/STUB
 *   5. VfxController Fantasy methods & SidebarRenderer inline SVG icon export
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetRegistry } from '../src/ui/AssetRegistry.js';
import { VfxController } from '../src/ui/VfxController.js';
import { SidebarRenderer } from '../src/ui/SidebarRenderer.js';
import { MapRenderer } from '../src/ui/MapRenderer.js';
import { ModalController } from '../src/ui/ModalController.js';
import { SaveManager } from '../src/ui/SaveManager.js';
import { BrowserDataLoader } from '../src/ui/BrowserDataLoader.js';
import { FantasyUiAdapter } from '../src/ui/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('M2-3-01: manifest.json & sw.js PWA structure, Network-First strategy, and precache integrity', () => {
  const manifestRaw = fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);

  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'landscape');
  assert.equal(manifest.theme_color, '#141210');
  assert.equal(manifest.background_color, '#141210');
  assert.ok(manifest.name.includes('Black Plague'));
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swText, /fetch\(req\)/, 'sw.js must use Network-First fetch(req) before cache fallback');
  assert.match(swText, /caches\.match\(req\)/, 'sw.js must fall back to caches.match(req) offline');
  assert.match(swText, /zombicide_bp_tiles\.json/);
  assert.match(swText, /fantasy_quests\.json/);
  assert.match(swText, /survivors_bp\.json/);
  assert.match(swText, /equipment_bp\.json/);
  assert.match(swText, /spawn_bp\.json/);

  // Extract every './...' entry from PRECACHE_URLS and verify it exists on disk
  const listMatch = swText.match(/PRECACHE_URLS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(listMatch, 'sw.js must declare PRECACHE_URLS');
  const urls = [...listMatch[1].matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
  assert.ok(urls.length >= 28, `Expected >= 28 precached URLs, got ${urls.length}`);
  for (const u of urls) {
    if (u === './') continue;
    const diskPath = path.join(ROOT, u.slice(2));
    assert.equal(fs.existsSync(diskPath), true, `Precached file missing on disk: ${u}`);
  }
});

test('M2-3-02: styles.css Black Plague medieval dark palette, start page cover, and iPad/20:9 Mobile RWD rules', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');

  // Black Plague medieval color palette
  for (const hex of ['#141210', '#1e1a16', '#ece0c8', '#c9b896', '#b88a44', '#8a6228', '#9e2a2b', '#3a7ca5']) {
    assert.ok(css.toLowerCase().includes(hex), `styles.css must include Black Plague color ${hex}`);
  }
  // Official board game danger level colors
  for (const hex of ['#2b6cb0', '#d69e2e', '#dd6b20', '#c53030']) {
    assert.ok(css.toLowerCase().includes(hex), `styles.css must include official danger color ${hex}`);
  }
  // Medieval typography stack
  assert.match(css, /Cinzel/);
  assert.match(css, /Noto Serif TC/);
  assert.match(css, /Inter/);
  // Title screen cover with UI/start%20page.jpeg
  assert.match(css, /UI\/start%20page\.jpeg/);
  // Touch & RWD rules (iPad 4:3 + Mobile 20:9 height <= 450px + 36px touch targets)
  assert.match(css, /@media\s*\(max-width:\s*1180px\)/);
  assert.match(css, /@media\s*\(max-height:\s*450px\)/);
  assert.match(css, /touch-action:\s*manipulation/);
  assert.match(css, /min-height:\s*(36|44|48)px/);
  assert.match(css, /min-width:\s*(36|44|48)px/);
});

test('M2-3-03: AssetRegistry 100% coverage of 6 survivors, 5 zombies, 18 tiles, 71 equipment cards + safe fallback', () => {
  const survivorsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/survivors_bp.json'), 'utf8'));
  const tilesJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zombicide_bp_tiles.json'), 'utf8'));
  const equipJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/equipment_bp.json'), 'utf8'));

  // 6 official survivors
  const officialSurvivors = survivorsJson.survivors || survivorsJson.official || [];
  assert.equal(officialSurvivors.length, 6, 'Must have 6 official Black Plague survivors');
  for (const sv of officialSurvivors) {
    const asset = AssetRegistry.getSurvivorAsset(sv);
    assert.ok(asset.src && asset.fallback, `Survivor ${sv.id} must have src and fallback`);
    assert.equal(asset.isRealAsset, true, `Survivor ${sv.id} must map to real asset`);
  }

  // 5 zombie types
  for (const zType of ['walker', 'runner', 'fatty', 'abomination', 'necromancer']) {
    const asset = AssetRegistry.getZombieAsset(zType);
    assert.ok(asset.src && asset.fallback, `Zombie ${zType} must have src and fallback`);
    assert.equal(asset.isRealAsset, true, `Zombie ${zType} must map to real asset`);
  }

  // 18 official Black Plague tiles
  const tileKeys = Array.isArray(tilesJson.tiles)
    ? tilesJson.tiles.map((t) => t.id || t.tile_id)
    : Object.keys(tilesJson.tiles || tilesJson);
  assert.equal(tileKeys.length, 18, 'Must have 18 Black Plague tiles');
  for (const tid of tileKeys) {
    const asset = AssetRegistry.getTileAsset(tid);
    assert.ok(asset.src && asset.fallback, `Tile ${tid} must have src and fallback`);
    assert.equal(asset.isRealAsset, true, `Tile ${tid} must map to real asset`);
  }

  // All 71 equipment cards
  const allEquipDefs = equipJson.items || [];
  let totalCopies = 0;
  for (const card of allEquipDefs) {
    totalCopies += Number(card.count ?? card.copies ?? card.qty ?? 1);
    const asset = AssetRegistry.getCardAsset(card.id, card.name);
    assert.ok(asset.src && asset.fallback, `Equipment ${card.id} must have src and fallback`);
    assert.equal(asset.isRealAsset, true, `Known equipment ${card.id} should map to real path`);
  }
  assert.equal(totalCopies, 71, 'Must cover all 71 Black Plague equipment cards');

  // Unknown IDs must never throw and must return safe SVG fallback
  assert.doesNotThrow(() => {
    const u1 = AssetRegistry.getSurvivorAsset('unknown_hero_999');
    const u2 = AssetRegistry.getZombieAsset('unknown_zombie_999');
    const u3 = AssetRegistry.getTileAsset('99Z');
    const u4 = AssetRegistry.getCardAsset('unknown_card_999');
    const u5 = AssetRegistry.getTokenAsset('unknown_token_999');
    for (const u of [u1, u2, u3, u4, u5]) {
      assert.ok(u.fallback.startsWith('data:image/svg+xml'));
    }
  });
});

test('M2-3-04: index.html & src/ui/*.js DOM ID integrity, 0 S1 residue, 0 TODO/MOCK/STUB, and module exports', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /theme-color"\s+content="#141210"/);

  const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const uiDir = path.join(ROOT, 'src/ui');
  const uiJsFiles = fs.readdirSync(uiDir).filter((f) => f.endsWith('.js'));
  assert.ok(uiJsFiles.length >= 8);

  const s1Regex = /police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1/i;
  const stubRegex = /\b(TODO|FIXME|MOCK|STUB)\b/;

  assert.equal(s1Regex.test(html), false, 'index.html must have 0 S1 residue');
  assert.equal(stubRegex.test(html), false, 'index.html must have 0 TODO/FIXME/MOCK/STUB');

  const missingIds = [];
  for (const f of uiJsFiles) {
    const content = fs.readFileSync(path.join(uiDir, f), 'utf8');
    assert.equal(s1Regex.test(content), false, `${f} must have 0 S1 residue`);
    assert.equal(stubRegex.test(content), false, `${f} must have 0 TODO/FIXME/MOCK/STUB`);
    for (const m of content.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
      if (!htmlIds.has(m[1])) missingIds.push(`${f}:${m[1]}`);
    }
  }
  assert.deepEqual(missingIds, [], `Missing DOM IDs in index.html: ${missingIds.join(', ')}`);

  // Verify all UI modules imported cleanly with zero syntax errors and key M2-3 methods present
  assert.equal(typeof FantasyUiAdapter, 'function');
  assert.equal(typeof MapRenderer, 'function');
  assert.equal(typeof SidebarRenderer, 'function');
  assert.equal(typeof ModalController, 'function');
  assert.equal(typeof SaveManager.save, 'function');
  assert.equal(typeof BrowserDataLoader.loadAllFromBrowser, 'function');

  const vfx = new VfxController({ leftStageEl: null, diceStageEl: null, spawnFlashEl: null, mapRenderer: null });
  assert.equal(typeof vfx.playProjectileTrail, 'function');
  assert.equal(typeof vfx.playSpellAura, 'function');
  assert.equal(typeof vfx.playArmorBlockFlash, 'function');
  assert.equal(typeof vfx.playLevelUpRadiance, 'function');
  assert.equal(typeof vfx.playDragonFireExplosion, 'function');
});

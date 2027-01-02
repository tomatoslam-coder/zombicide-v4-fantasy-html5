/**
 * Zombicide: Black Plague (V4 Fantasy) — HOTFIX M2-6 Verification Tests
 *
 * Verifies:
 *   1. P0 Character ID / Skill Tree modal layout (.char-id-card grid + 86vh scroll cap + sticky .char-id-header + .char-id-standee contain)
 *      and ModalController backdrop click + Escape key auto-close.
 *   2. P1 2.5D upright standee billboard (preserve-3d, --cam-tilt-inv counter-rotateX, transform-origin 50% 90%),
 *      widened multi-actor spacing (>= 48px X / >= 50px Y), and high-contrast .cam-btn.is-active.
 *   3. P1 Sidebar Start Turn / Open Radial Menu CTA + pre-activation Chinese hint + map standee auto-activate in app.js.
 *   4. P2 sw.js CACHE_NAME bumped to zombicide-fantasy-v4.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('M2-6-01: P0 Character ID modal CSS bounds standee & skills, pins header, and supports backdrop/Escape close', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.char-id-card\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(140px,\s*220px\)\s+1fr;[^}]*max-height:\s*86vh;[^}]*overflow-y:\s*auto;/s);
  assert.match(css, /\.char-id-header\s*\{[^}]*position:\s*sticky;/s);
  assert.match(css, /\.char-id-standee\s*\{[^}]*max-width:\s*220px;[^}]*max-height:\s*60vh;[^}]*object-fit:\s*contain;/s);
  assert.match(css, /\.char-id-skills\s*\{/);

  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  assert.ok(modalSrc.includes('char-id-header'), 'renderCharId must attach .char-id-header for sticky close button');
  assert.match(modalSrc, /charIdOverlayEl\.addEventListener\(['"]click['"]/);
  assert.match(modalSrc, /\.key\s*===\s*['"]Escape['"]/);
  assert.ok(modalSrc.includes('this.closeCharId()'));
});

test('M2-6-02: P1 2.5D upright standee billboard, widened multi-actor spacing, and 2.5D Tilt button contrast', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.board-world\s*\{[^}]*transform-style:\s*preserve-3d;/s);
  assert.match(css, /\.survivor-standee[\s\S]*?transform-origin:\s*50%\s*90%;/);
  assert.match(css, /rotateX\(var\(--cam-tilt-inv/);
  assert.match(css, /\.cam-btn\.is-active\s*\{[^}]*background:/s);

  const mapSrc = fs.readFileSync(path.join(ROOT, 'src/ui/MapRenderer.js'), 'utf8');
  assert.ok(mapSrc.includes('--cam-tilt-inv'), 'MapRenderer must set --cam-tilt-inv CSS variable on tilt');
  assert.ok(mapSrc.includes('is-tilted'), 'MapRenderer must toggle is-tilted class on boardWorldEl');
  // Survivor grid spacing >= 44px X and >= 48px Y (implemented as svStepX = 52, svStepY = 54)
  assert.match(mapSrc, /svStepX\s*=\s*52\b/);
  assert.match(mapSrc, /svStepY\s*=\s*54\b/);
  // Zombie grid spacing >= 44px X and >= 48px Y (implemented as 48 x 50)
  assert.match(mapSrc, /\*\s*48\b/);
  assert.match(mapSrc, /\*\s*50\b/);
});

test('M2-6-03: P1 Sidebar Radial Menu CTA, map standee auto-activate & sw.js >= v4 (M2-9 aligned)', () => {
  const sbSrc = fs.readFileSync(path.join(ROOT, 'src/ui/SidebarRenderer.js'), 'utf8');
  assert.ok(sbSrc.includes("dataset.cta = 'focus-radial'"), 'Sidebar must render Open/Focus Radial Menu CTA when survivor is active');
  assert.equal(sbSrc.includes("dataset.cta = 'start-turn'"), false, 'M2-9 removed redundant start-turn CTA');
  assert.equal(sbSrc.includes('sb-turn-hint'), false, 'M2-9 removed redundant pre-activation hint');
  assert.equal(sbSrc.includes('啟動回合'), false, 'M2-9 removed redundant 啟動回合 label');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('onFocusRadialMenu'), 'app.js must wire onFocusRadialMenu handler');
  assert.ok(appSrc.includes('F_STATE_02_PLAYERS_PHASE'), 'Map survivor click must auto-activate ready survivor in players phase');

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v(?:[4-9]|[1-9]\d+)['"]/);
});

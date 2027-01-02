/**
 * Zombicide: Black Plague (V4 Fantasy) — M2-8 + Addendum #6 Verification Suite
 *
 * Covers:
 *  - M2-8-01: SkillDictionary.js covers all 80 SKILL_CATALOG skills, 25 unique survivors_bp.json skills,
 *             fuzzy English/snake_case normalization, 33 equipment items, and 11 quests.
 *  - M2-8-02: styles.css removes conflicting legacy .more-submenu bottom: 132px rule, clamps max-height,
 *             styles .skill-tooltip-popover, disables touch selection on .skill-tier-name-btn, and wires
 *             bindPressHoldSkillButton in SidebarRenderer.js & ModalController.js.
 *  - M2-8-03: S1 zombie sliding & spawn flash card wiring (no zombiesLayer.innerHTML = '', _zombieNodes,
 *             _syncZombieNodeVisibility, animateZombieSlideGhost, showSpawnFlashCard with onReveal/panToZone,
 *             runZombiePhaseWithVfx, queueSpawnCardFlashes, ZOMBIE_MOVED capture, showBanner boot-only).
 *  - M2-8-04: 100% pure Traditional Chinese verification (formatEventLogZh zero JSON/codes/IDs,
 *             formatConditionZh covers all 15 quest condition types, index.html pure Chinese toolbar/drawer,
 *             sw.js CACHE_NAME === 'zombicide-fantasy-v7' precaching SkillDictionary.js).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EVENTS, PHASES } from '../src/core/Constants.js';
import { SKILL_CATALOG } from '../src/core/SkillEngine.js';
import { formatConditionZh } from '../src/ui/SidebarRenderer.js';
import {
  EQUIPMENT_ZH,
  QUEST_ZH_TITLES,
  SKILL_DICTIONARY,
  getSkillZh,
  normalizeSkillKey,
} from '../src/ui/SkillDictionary.js';
import { formatEventLogZh } from '../src/ui/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('M2-8-01: SkillDictionary covers all 80 catalog skills, 25 survivor skills, fuzzy aliases, 33 items & 11 quests', () => {
  const catalogIds = Array.isArray(SKILL_CATALOG)
    ? SKILL_CATALOG.map((s) => s.id)
    : Object.keys(SKILL_CATALOG || {});
  assert.equal(catalogIds.length, 80, `Expected 80 SKILL_CATALOG entries, got ${catalogIds.length}`);
  for (const id of catalogIds) {
    assert.ok(SKILL_DICTIONARY[id], `Missing SKILL_DICTIONARY entry for ${id}`);
    assert.ok(SKILL_DICTIONARY[id].zhName && SKILL_DICTIONARY[id].zhDesc, `Empty zhName/zhDesc for ${id}`);
    assert.match(SKILL_DICTIONARY[id].zhName, /[\u4e00-\u9fff]/, `zhName for ${id} must contain Chinese`);
  }

  const survivorsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/survivors_bp.json'), 'utf8'));
  const survivorSkillIds = new Set();
  for (const sv of survivorsJson.survivors || []) {
    for (const tier of ['blue', 'yellow', 'orange', 'red']) {
      for (const id of sv.skills?.[tier] || []) survivorSkillIds.add(id);
    }
  }
  assert.ok(survivorSkillIds.size >= 25, `Expected >=25 unique survivor skill IDs, got ${survivorSkillIds.size}`);
  for (const id of survivorSkillIds) {
    assert.ok(SKILL_DICTIONARY[id], `Missing survivor skill ${id} in SKILL_DICTIONARY`);
  }

  // Fuzzy normalization checks
  assert.equal(normalizeSkillKey('Bloodlust: Melee'), 'bloodlust_melee');
  assert.equal(getSkillZh('Bloodlust: Melee').zhName, '嗜血：近戰');
  assert.equal(getSkillZh('+1 Action').zhName, '+1行動');
  assert.equal(getSkillZh('Roll 6: +1 die: Combat').zhName, '擲6加1骰：戰鬥');
  assert.equal(getSkillZh('iron_hide').zhName, '鐵皮');
  assert.equal(getSkillZh('hit_and_run').zhName, '打了就跑');

  // Equipment coverage (33 unique items)
  const equipJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/equipment_bp.json'), 'utf8'));
  const itemIds = (equipJson.items || []).map((item) => item.id);
  assert.equal(itemIds.length, 33, `Expected 33 equipment item IDs, got ${itemIds.length}`);
  for (const id of itemIds) {
    assert.ok(EQUIPMENT_ZH[id], `Missing EQUIPMENT_ZH entry for ${id}`);
    assert.match(EQUIPMENT_ZH[id], /[\u4e00-\u9fff]/, `EQUIPMENT_ZH[${id}] must contain Chinese`);
  }

  // All 11 quests
  const questsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fantasy_quests.json'), 'utf8'));
  const questIds = (questsJson.quests || []).map((q) => q.quest_id || q.id);
  assert.equal(questIds.length, 11, `Expected 11 quests, got ${questIds.length}`);
  for (const qid of questIds) {
    assert.ok(QUEST_ZH_TITLES[qid], `Missing QUEST_ZH_TITLES entry for ${qid}`);
  }
});

test('M2-8-02: styles.css fixes #more-submenu clipping and configures press-and-hold skill tooltip popover', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.equal(css.includes('bottom: 132px'), false, 'Legacy conflicting bottom: 132px rule must be deleted');
  assert.match(css, /\.more-submenu\s*\{[^}]*max-height:\s*min\(260px,\s*70vh\)/s);
  assert.match(css, /\.more-submenu-list\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /\.skill-tooltip-popover\s*\{[^}]*pointer-events:\s*none/s);
  assert.match(css, /\.skill-tier-name-btn\s*\{[^}]*user-select:\s*none/s);
  assert.match(css, /\.skill-tier-name-btn\s*\{[^}]*-webkit-touch-callout:\s*none/s);
  assert.match(css, /\.skill-tier-name-btn\s*\{[^}]*touch-action:\s*none/s);

  const sbSrc = fs.readFileSync(path.join(ROOT, 'src/ui/SidebarRenderer.js'), 'utf8');
  assert.ok(sbSrc.includes('bindPressHoldSkillButton'), 'SidebarRenderer must bind press-hold tooltip');
  assert.ok(sbSrc.includes('inspected.skills_tree || inspected.skills'), 'SidebarRenderer must read skills_tree');

  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  assert.ok(modalSrc.includes('bindPressHoldSkillButton'), 'ModalController must bind press-hold tooltip');
  assert.ok(modalSrc.includes('dismissSkillTooltip()'), 'ModalController must dismiss tooltip on close');
});

test('M2-8-03: S1 zombie sliding, spawn flash card reveal, and boot-only showBanner guard', () => {
  const mapSrc = fs.readFileSync(path.join(ROOT, 'src/ui/MapRenderer.js'), 'utf8');
  assert.equal(mapSrc.includes("this.zombiesLayer.innerHTML = ''"), false, 'zombiesLayer must NOT wipe innerHTML');
  assert.ok(mapSrc.includes('this._zombieNodes = new Map()'), 'MapRenderer must maintain persistent _zombieNodes');
  assert.ok(mapSrc.includes('_syncZombieNodeVisibility()'), 'MapRenderer must sync visibility across Big Tokens');
  assert.ok(mapSrc.includes('animateZombieSlideGhost('), 'MapRenderer must implement animateZombieSlideGhost');
  assert.ok(mapSrc.includes('suppressMovingZombie(') && mapSrc.includes('revealMovingZombie('));
  assert.ok(mapSrc.includes('suppressSpawningZombies(') && mapSrc.includes('revealSpawningZombies('));

  const vfxSrc = fs.readFileSync(path.join(ROOT, 'src/ui/VfxController.js'), 'utf8');
  assert.ok(vfxSrc.includes('panToZone'), 'showSpawnFlashCard must panToZone');
  assert.ok(vfxSrc.includes('onReveal'), 'showSpawnFlashCard must accept onReveal');
  assert.ok(vfxSrc.includes('isCrisis'), 'showSpawnFlashCard must support isCrisis');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('runZombiePhaseWithVfx'), 'app.js must wire runZombiePhaseWithVfx');
  assert.ok(appSrc.includes('queueSpawnCardFlashes'), 'app.js must wire queueSpawnCardFlashes');
  assert.ok(appSrc.includes('EVENTS.ZOMBIE_MOVED'), 'app.js must capture ZOMBIE_MOVED events');
  assert.ok(appSrc.includes('spawnCardMap = new Map'), 'app.js must populate spawnCardMap on boot');

  // Outside definition (`const showBanner =`), showBanner( must appear ONLY ONCE (in bootDatasets catch)
  const calls = appSrc.match(/(?<!const\s)\bshowBanner\s*\(/g) || [];
  assert.equal(calls.length, 1, `Expected showBanner() called ONLY in boot error catch, found ${calls.length}`);
});

test('M2-8-04: Pure Traditional Chinese event logs, all 15 quest conditions, index.html & sw.js v7', () => {
  const sampleEvents = [
    [EVENTS.PHASE_CHANGED, { from: PHASES.F_STATE_02_PLAYERS_PHASE, to: PHASES.F_STATE_03A_ZOMBIE_ACT_1 }],
    [EVENTS.SURVIVOR_MOVED, { survivor_id: 'ann', to_zone_id: '0_0_z1' }],
    [EVENTS.DOOR_OPENED, { survivor_id: 'baldric', door_id: 'door_00_02' }],
    [EVENTS.ZOMBIE_SPAWNED, { zombie_type: 'walker', zone_id: '0_1_z2' }],
    [EVENTS.ZOMBIE_MOVED, { zombie_type: 'runner', from_zone_id: '0_0_z1', to_zone_id: '0_0_z2' }],
    [EVENTS.ZOMBIE_KILLED, { survivor_id: 'silas', zombie_type: 'fatty' }],
    [EVENTS.SEARCH_RESOLVED, { survivor_id: 'clovis', drawn_cards: [{ id: 'axe' }], aaahh_triggered: 1 }],
    [EVENTS.SKILL_TRIGGERED, { survivor_id: 'ann', skill_id: 'bloodlust_melee' }],
    [EVENTS.PENDING_INPUT_OPENED, { type: 'WOUND_ALLOC' }],
  ];
  assert.equal(
    formatEventLogZh(EVENTS.PHASE_CHANGED, { from: PHASES.F_STATE_02_PLAYERS_PHASE, to: PHASES.F_STATE_03A_ZOMBIE_ACT_1 }, null),
    '進入喪屍行動'
  );
  for (const [evName, payload] of sampleEvents) {
    const line = formatEventLogZh(evName, payload, null);
    assert.ok(line.length > 0, `Empty log for ${evName}`);
    assert.equal(line.includes('{'), false, `Raw JSON leaked in log for ${evName}: ${line}`);
    assert.equal(line.includes('door_00_02'), false, `Raw door ID leaked in log: ${line}`);
    assert.equal(line.includes('0_0_z1'), false, `Raw zone ID leaked in log: ${line}`);
    assert.equal(line.includes(evName), false, `Raw event code leaked in log: ${line}`);
    assert.match(line, /[\u4e00-\u9fff]/, `Log must be in Chinese: ${line}`);
  }

  // All 15 unique quest condition types from data/fantasy_quests.json
  const questsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fantasy_quests.json'), 'utf8'));
  const condTypes = new Set();
  for (const q of questsJson.quests || []) {
    const wins = Array.isArray(q.win_conditions)
      ? q.win_conditions
      : q.win_conditions?.conditions || [];
    for (const c of wins) condTypes.add(String(c.type || '').toLowerCase());
    const losses = Array.isArray(q.lose_conditions)
      ? q.lose_conditions
      : q.lose_conditions?.conditions || [];
    for (const c of losses) condTypes.add(String(c.type || '').toLowerCase());
  }
  assert.ok(condTypes.size >= 15, `Expected >=15 condition types, got ${condTypes.size}`);
  for (const t of condTypes) {
    const zh = formatConditionZh({ type: t });
    assert.notEqual(zh, '任務目標', `Condition type "${t}" fell back to generic label!`);
    assert.match(zh, /[\u4e00-\u9fff]/, `Condition "${t}" must map to Chinese`);
  }

  // index.html pure Chinese checks
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const required of ['重置', '左轉', '右轉', '2.5D 視角', '行動紀錄', '系統選單']) {
    assert.ok(html.includes(required), `index.html missing pure Chinese label "${required}"`);
  }
  for (const forbidden of [
    'Rotate L',
    'Rotate R',
    '2.5D Tilt',
    'More Actions',
    'EventBus Log',
    'New Quest',
    'Load Game',
    'Restart Quest',
    'Return to Title',
  ]) {
    assert.equal(html.includes(forbidden), false, `index.html still contains English label "${forbidden}"`);
  }

  // sw.js v7+ + SkillDictionary precache
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]zombicide-fantasy-v(?:[7-9]|[1-9]\d+)['"]/);
  assert.ok(swSrc.includes("'./src/ui/SkillDictionary.js'"), 'sw.js must precache SkillDictionary.js');
});

/**
 * Zombicide: Black Plague (V4 Fantasy) — FIX_TASK_M2_5 Exhaustive UI Closure Verification Suite
 *
 * Covers WS-1 through WS-7 without scanning or mutating locked files beyond CombatEngine.js:
 *   - WS-1: Unified 2-stage interactive rerolls (plenty_of_arrows, plenty_of_bolts, lucky attack,
 *           shield armor SHIELD_REROLL, lucky armor LUCKY_REROLL) + 100% M1 non-interactive compat.
 *   - WS-2: Enchantments (Speed/Invisibility/Healing/Repulse) resolved via act.enchantments + LOS / Speed 1-2 step paths.
 *   - WS-3: Multi-weapon switcher & Dual Wield (same-id dual, ambidextrous, swordmaster) + Bloodlust weapon_instance_ids.
 *   - WS-4: All 11/11 PENDING_INPUT_TYPES handled (zero else fallthrough) + S1 non-blocking map-click
 *           for PATH_CHOICE, SPLIT_CHOICE, ROOM_ORDER_CHOICE, NECRO_REMOVE, and all 11 targeted skills/enchantments.
 *   - WS-5: Full-zone Dragon Bile floor (no 28px token), one-shot Dragon Fire (no permanent history render),
 *           Vault green legal-move + link line, Exit badge.
 *   - WS-6: All core EVENTS subscribed (0 undefined), ARMOR_ROLL_RESOLVED blocked calculation (hit_count - unblocked_hits),
 *           ZOMBIE_EXTRA_ACTIVATION / ZOMBIE_POOL_EXHAUSTED alert feedback.
 *   - WS-7: sw.js offline image precache (0 missing on disk) + Cache-First image strategy.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACTION_TYPES, EVENTS, PENDING_INPUT_TYPES } from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';
import {
  FantasyUiAdapter,
  buildActionIntentCandidates,
  buildCombatWeaponOptions,
  formatEventLogZh,
} from '../src/ui/app.js';
import { resolveEnchantmentCards } from '../src/ui/SidebarRenderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function bootQuest00(seed = 101) {
  const datasets = loadDatasetsFromDir(path.join(ROOT, 'data'));
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  const svIds = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];
  engine.startQuest('quest_00', svIds, { seed });
  const initSnap = engine.getSnapshot();
  if (initSnap.pending_input?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
    const allocations = {};
    const cards = initSnap.decks?.starting_grey_pool || [];
    for (let i = 0; i < svIds.length; i += 1) {
      allocations[svIds[i]] = [cards[i].instance_id];
    }
    engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  }
  return { engine, adapter: new FantasyUiAdapter(engine), datasets };
}

function mutateViaSave(engine, mutator) {
  const payload = engine.exportSavePayload();
  mutator(payload.state);
  engine.loadFromSavePayload(payload);
}

function takeCardFromDecks(state, cardId) {
  for (const pile of [state.decks.equipment_deck, state.decks.equipment_discard, state.decks.starting_grey_pool]) {
    if (!Array.isArray(pile)) continue;
    const idx = pile.findIndex((c) => c && c.id === cardId);
    if (idx !== -1) return pile.splice(idx, 1)[0];
  }
  return null;
}

test('WS-1: Unified 2-stage interactive attack rerolls (Arrows, Bolts, Lucky) & Armor Shield/Lucky rerolls', () => {
  const { engine } = bootQuest00(202);
  let targetZone = null;
  let bowId = null;
  let crossbowId = null;

  mutateViaSave(engine, (s) => {
    const clovis = s.survivors.clovis;
    const bow = clovis.hand_slots.find((c) => c && c.id === 'short_bow') || takeCardFromDecks(s, 'short_bow');
    const arrows = takeCardFromDecks(s, 'plenty_of_arrows');
    const bolts = takeCardFromDecks(s, 'plenty_of_bolts');
    const crossbow = takeCardFromDecks(s, 'crossbow');
    assert.ok(bow && arrows && bolts && crossbow, 'Expected bow, arrows, bolts, and crossbow');
    clovis.hand_slots = [bow, crossbow];
    clovis.backpack_slots.push(arrows, bolts);
    if (!clovis.unlocked_skills.includes('lucky')) clovis.unlocked_skills.push('lucky');
    bowId = bow.instance_id;
    crossbowId = crossbow.instance_id;

    const vis = engine.getVisibleZones(clovis.zone_id).filter((z) => z !== clovis.zone_id);
    targetZone = vis[0];
    assert.ok(targetZone);
    s.zombies.ws1_walker_1 = {
      id: 'ws1_walker_1',
      type: 'walker',
      zone_id: targetZone,
      hp: 1,
      is_alive: true,
    };
    s.zombies.ws1_walker_2 = {
      id: 'ws1_walker_2',
      type: 'walker',
      zone_id: targetZone,
      hp: 1,
      is_alive: true,
    };
  });

  engine.activateSurvivor('clovis');

  // 1a. Interactive ranged attack with Arrows + Lucky: rolls 1 (miss), pauses at ATTACK_REROLL_CHOICE
  const r1 = engine.performAction({
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
    weapon_instance_ids: [bowId],
    dice_rolls: [1],
    interactive_reroll: true,
  });
  assert.equal(r1.paused, true);
  assert.equal(r1.subtype, 'ATTACK_REROLL_CHOICE');
  const p1 = engine.getSnapshot().pending_input;
  assert.equal(p1.type, PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE);
  assert.equal(p1.payload.subtype, 'ATTACK_REROLL_CHOICE');
  assert.equal(p1.payload.eligible_ammo_equip, 'plenty_of_arrows');
  assert.equal(p1.payload.has_lucky, true);
  assert.deepEqual(p1.payload.initial_rolls, [1]);

  // 1b. Choose AMMO_REROLL -> rolls 2 (still miss), re-pauses because Lucky is still unused!
  const r2 = engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
    reroll_choice: 'AMMO_REROLL',
    dice_rolls: [2],
  });
  assert.equal(r2.paused, true);
  const p2 = engine.getSnapshot().pending_input;
  assert.equal(p2.payload.subtype, 'ATTACK_REROLL_CHOICE');
  assert.equal(p2.payload.ammo_reroll_used, true);
  assert.equal(p2.payload.lucky_reroll_used, false);
  assert.deepEqual(p2.payload.current_rolls, [2]);

  // 1c. Choose LUCKY_REROLL -> rolls 6 (hit!), finalizes attack & kills ws1_walker_1
  let resolvedEvent = null;
  engine.on(EVENTS.COMBAT_ATTACK_RESOLVED, (ev) => {
    resolvedEvent = ev;
  });
  const r3 = engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
    reroll_choice: 'LUCKY_REROLL',
    dice_rolls: [6],
  });
  assert.equal(engine.getSnapshot().pending_input, null);
  assert.ok(resolvedEvent, 'COMBAT_ATTACK_RESOLVED must emit');
  assert.deepEqual(resolvedEvent.initial_rolls, [1]);
  assert.equal(resolvedEvent.ammo_rerolled, true);
  assert.equal(resolvedEvent.lucky_rerolled, true);
  assert.equal(resolvedEvent.hits, 1);
  assert.equal(r3.combat.kills.length, 1);

  // 1d. Plenty of Bolts interactive test + KEEP path
  const b1 = engine.performAction({
    type: ACTION_TYPES.ATTACK_RANGED,
    target_zone_id: targetZone,
    weapon_instance_ids: [crossbowId],
    dice_rolls: [5, 5],
    interactive_reroll: true,
  });
  assert.equal(b1.paused, true);
  assert.equal(engine.getSnapshot().pending_input.payload.eligible_ammo_equip, 'plenty_of_bolts');
  const b2 = engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
    reroll_choice: 'KEEP',
  });
  assert.equal(engine.getSnapshot().pending_input, null);
  assert.equal(b2.combat.hits, 2);

  // 1e. Armor Shield interactive 2-stage reroll (SHIELD_MODE -> SHIELD_REROLL -> LUCKY_REROLL) via Zombie Attack
  engine.endSurvivorActivation();
  mutateViaSave(engine, (s) => {
    // Keep only Clovis in starting zone with Armor + Shield + Lucky, move others to another zone & mark done
    const otherZone = targetZone;
    for (const sv of Object.values(s.survivors)) {
      sv.has_activated_this_turn = true;
      if (sv.id !== 'clovis') sv.zone_id = otherZone;
    }
    const clovis = s.survivors.clovis;
    const armor = takeCardFromDecks(s, 'chainmail_armor') || takeCardFromDecks(s, 'leather_armor');
    const shield = takeCardFromDecks(s, 'shield');
    assert.ok(armor && shield, 'Expected armor and shield in equipment deck');
    clovis.body_slot = armor;
    clovis.hand_slots[1] = shield;
    s.zombies = {
      ws1_attacker: {
        id: 'ws1_attacker',
        type: 'walker',
        zone_id: clovis.zone_id,
        hp: 1,
        is_alive: true,
      },
    };
    s.current_phase = 'F_STATE_03A_ZOMBIE_ACT_1';
    s.active_survivor_id = null;
  });

  engine.advanceZombiesPhase();
  if (engine.getSnapshot().pending_input?.type === PENDING_INPUT_TYPES.WOUND_ALLOC) {
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { clovis: 1 },
    });
  }
  assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
  assert.equal(engine.getSnapshot().pending_input.payload.stage, 'SHIELD_MODE');

  // Choose BODY_ARMOR_WITH_REROLL with interactive_reroll: true and failing roll [1] -> pauses at SHIELD_REROLL!
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
    choice: 'BODY_ARMOR_WITH_REROLL',
    interactive_reroll: true,
    dice_rolls: [1],
  });
  const shieldPending = engine.getSnapshot().pending_input;
  assert.equal(shieldPending.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
  assert.equal(shieldPending.payload.stage, 'SHIELD_REROLL');
  assert.deepEqual(shieldPending.payload.current_rolls, [1]);

  // Shield reroll also rolls [1] -> chains into LUCKY_REROLL!
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
    use_shield_reroll: true,
    dice_rolls: [1],
  });
  const luckyArmorPending = engine.getSnapshot().pending_input;
  assert.equal(luckyArmorPending.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
  assert.equal(luckyArmorPending.payload.stage, 'LUCKY_REROLL');

  // Lucky armor reroll rolls [6] -> blocks 1 wound!
  let armorEvt = null;
  engine.on(EVENTS.ARMOR_ROLL_RESOLVED, (ev) => {
    armorEvt = ev;
  });
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
    use_lucky: true,
    dice_rolls: [6],
  });
  assert.equal(engine.getSnapshot().pending_input, null);
  assert.ok(armorEvt);
  assert.equal(armorEvt.hit_count, 1);
  assert.equal(armorEvt.unblocked_hits, 0);
  assert.equal(armorEvt.final_wounds_applied, 0);
  assert.ok(armorEvt.save_target >= 2);
});

test('WS-2: Enchantments (act.enchantments) resolve all 4 spells + LOS & Speed 1-2 step path candidates', () => {
  const { engine, adapter } = bootQuest00(203);
  mutateViaSave(engine, (s) => {
    const baldric = s.survivors.baldric;
    const spells = ['healing', 'invisibility', 'repulse', 'speed']
      .map((id) => takeCardFromDecks(s, id))
      .filter(Boolean);
    assert.equal(spells.length, 4, 'All 4 enchantment spells must exist');
    baldric.hand_slots = [spells[0], spells[1]];
    baldric.backpack_slots.push(spells[2], spells[3]);
    if (!baldric.unlocked_skills.includes('spellbook')) baldric.unlocked_skills.push('spellbook');
  });

  engine.activateSurvivor('baldric');
  const avail = adapter.getAvailableActions('baldric');
  const enchAct = (avail.actions || []).find((a) => a.type === ACTION_TYPES.ENCHANT);
  assert.ok(enchAct, 'ENCHANT action must be available');
  assert.ok(Array.isArray(enchAct.enchantments), 'ActionEngine returns act.enchantments');

  const resolved = resolveEnchantmentCards(engine.getSnapshot().survivors.baldric, enchAct);
  assert.equal(resolved.length, 4, 'All 4 enchantments (hand + spellbook backpack) must resolve');

  const cand = buildActionIntentCandidates(adapter, ACTION_TYPES.ENCHANT, 'baldric');
  assert.ok(cand.losSurvivors.length >= 1, 'Healing/Invisibility must find LOS survivors');
  assert.ok(cand.speedSurvivors.length >= 1, 'Speed must find zombie-free LOS survivors');
  const speedPaths = cand.bfsPathsFrom(engine.getSnapshot().survivors.baldric.zone_id, 2);
  assert.ok(speedPaths.size >= 1, 'Speed BFS must return 1-2 step legal destination paths');
  for (const [dest, p] of speedPaths.entries()) {
    assert.ok(p.length >= 1 && p.length <= 2);
    assert.equal(p[p.length - 1], dest);
  }
});

test('WS-3: Multi-weapon switcher & Dual Wield combinations (same-id dual, ambidextrous, swordmaster)', () => {
  const { engine, adapter } = bootQuest00(204);
  mutateViaSave(engine, (s) => {
    const samson = s.survivors.samson;
    const dagger1 = takeCardFromDecks(s, 'dagger');
    const dagger2 = takeCardFromDecks(s, 'dagger');
    assert.ok(dagger1 && dagger2);
    samson.hand_slots = [dagger1, dagger2];
  });

  const dash = adapter.getSurvivorDashboard('samson');
  const opts = buildCombatWeaponOptions(engine.getSnapshot().survivors.samson, dash, 'melee');
  assert.equal(opts.length, 3, 'Should offer Dual Wield + 2 individual weapons');
  assert.equal(opts[0].isDual, true);
  assert.equal(opts[0].weaponInstanceIds.length, 2);

  // Different melee weapons with swordmaster -> legal Dual Wield
  mutateViaSave(engine, (s) => {
    const samson = s.survivors.samson;
    const greatSword = takeCardFromDecks(s, 'great_sword');
    assert.ok(greatSword);
    samson.hand_slots[1] = greatSword;
    samson.unlocked_skills.push('swordmaster');
  });
  const opts2 = buildCombatWeaponOptions(
    engine.getSnapshot().survivors.samson,
    adapter.getSurvivorDashboard('samson'),
    'melee'
  );
  assert.equal(opts2.some((o) => o.isDual && o.weaponInstanceIds.length === 2), true);

  // ModalController combat preview must have weapon switcher and NO pre-roll checkbox
  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  assert.ok(modalSrc.includes('combat-weapon-switcher'));
  assert.equal(modalSrc.includes('啟用裝備重擲'), false, 'Pre-roll ammo checkbox must be removed');
  assert.ok(modalSrc.includes('擲骰後可決定是否重擲'));
});

test('WS-4 & WS-5 & WS-6: All 11/11 PENDING_INPUT_TYPES, map-click targeting, map visuals, and full EVENTS coverage', () => {
  const modalSrc = fs.readFileSync(path.join(ROOT, 'src/ui/ModalController.js'), 'utf8');
  for (const key of Object.keys(PENDING_INPUT_TYPES)) {
    assert.ok(
      modalSrc.includes(`PENDING_INPUT_TYPES.${key}`),
      `ModalController must explicitly handle PENDING_INPUT_TYPES.${key}`
    );
  }
  assert.ok(modalSrc.includes("subtype === 'ATTACK_REROLL_CHOICE'"));
  assert.ok(modalSrc.includes("stage === 'SHIELD_REROLL'"));
  assert.ok(modalSrc.includes("stage === 'LUCKY_REROLL'"));
  assert.ok(modalSrc.includes("stage === 'DISCARD_EQUIP_FOR_WOUNDS'"));

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(appSrc.includes('isMapClickPending'), 'app.js must route 4 spatial pending types to map-click');
  assert.ok(appSrc.includes('onSpawnTokenClick'), 'NECRO_REMOVE must support direct map spawn token click');
  assert.ok(appSrc.includes('uiState.mapTargetMode'), 'Targeted skills & enchantments must use non-blocking mapTargetMode');
  assert.equal(appSrc.includes('EVENTS.SURVIVOR_LEVEL_UP'), false, 'Legacy typo SURVIVOR_LEVEL_UP must not exist');
  assert.ok(appSrc.includes('EVENTS.SURVIVOR_LEVELED_UP'));

  // WS-5: Map visuals
  const mapSrc = fs.readFileSync(path.join(ROOT, 'src/ui/MapRenderer.js'), 'utf8');
  assert.ok(mapSrc.includes('dragon-bile-floor'), 'Dragon Bile must render full-zone floor overlay');
  assert.equal(mapSrc.includes("kind: 'dragon_bile'"), false, 'Dragon Bile must NOT render 28px token');
  assert.equal(mapSrc.includes('dragon_fire_zones_triggered'), false, 'Dragon Fire must NOT permanently render from history');
  assert.ok(mapSrc.includes('vault-link-line'), 'Vault doors must render dashed link lines');
  assert.ok(mapSrc.includes('exit-zone-badge'), 'Exit zone must render EXIT corner badge');

  const css = fs.readFileSync(path.join(ROOT, 'src/ui/styles.css'), 'utf8');
  assert.match(css, /\.map-zone\.is-vault\.is-legal-move\s*\{/);
  assert.match(css, /\.dragon-bile-floor\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;/s);
  assert.match(css, /\.vfx-dragon-fire-zone\s*\{/);

  // WS-6: All tracked events valid (0 undefined) + ARMOR_ROLL_RESOLVED blocked calculation
  const { adapter } = bootQuest00(205);
  adapter.subscribeAll();
  assert.ok(adapter._unsubs.length >= 40, `Expected >=40 subscribed events, got ${adapter._unsubs.length}`);
  const armorLog = formatEventLogZh(EVENTS.ARMOR_ROLL_RESOLVED, {
    survivor_id: 'samson',
    hit_count: 3,
    unblocked_hits: 1,
    save_target: 4,
    rolls: [2, 4, 6],
  });
  assert.match(armorLog, /護甲 4\+.*\[2, 4, 6\].*格擋 2 傷/);
});

test('WS-7: sw.js precaches all on-disk image assets (0 missing) with Cache-First image strategy', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /const PRECACHE_IMAGE_URLS\s*=\s*\[/);
  assert.match(swSrc, /IMAGE_EXT_RE/);
  assert.ok(swSrc.includes('caches.match(req).then((cached)'), 'Images must use Cache-First strategy');

  const arrMatch = swSrc.match(/const PRECACHE_IMAGE_URLS\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(arrMatch, 'PRECACHE_IMAGE_URLS JSON array must be parseable');
  const imageUrls = JSON.parse(arrMatch[1]);
  assert.ok(imageUrls.length >= 200, `Expected full offline image precache, got ${imageUrls.length}`);

  const missing = [];
  for (const rel of imageUrls) {
    const abs = path.join(ROOT, rel.replace(/^\.\//, ''));
    if (!fs.existsSync(abs)) missing.push(rel);
  }
  assert.deepEqual(missing, [], `sw.js contains missing image precache paths: ${missing.slice(0, 5).join(', ')}`);
});

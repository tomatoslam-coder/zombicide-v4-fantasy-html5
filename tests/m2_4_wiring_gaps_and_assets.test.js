/**
 * Zombicide: Black Plague (V4 Fantasy) — M2-4 Wiring Gaps, Multi-Survivor Wound Alloc,
 * PRIORITY_2_TARGET_CHOICE & Full Image Asset Disk Verification Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { InventoryManager } from '../src/core/InventoryManager.js';
import { ACTION_TYPES, PENDING_INPUT_TYPES, PHASES } from '../src/core/Constants.js';
import { AssetRegistry } from '../src/ui/AssetRegistry.js';
import { FantasyUiAdapter, buildActionIntentCandidates } from '../src/ui/app.js';
import {
  createWoundAllocState,
  adjustWoundAlloc,
  isWoundAllocComplete,
} from '../src/ui/ModalController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT, 'data');

function bootAdapter(questId = 'quest_00', survivorIds = ['clovis', 'ann', 'baldric', 'samson'], seed = 42024) {
  const datasets = loadDatasetsFromDir(DATA_DIR);
  const adapter = new FantasyUiAdapter();
  const bootRes = adapter.boot(datasets);
  assert.equal(bootRes.ok, true);
  adapter.startQuest(questId, survivorIds, { seed });

  const snap = adapter.getSnapshot();
  if (snap.pending_input?.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
    const alloc = {};
    const cards = snap.decks?.starting_grey_pool || [];
    for (let i = 0; i < survivorIds.length; i += 1) {
      alloc[survivorIds[i]] = [cards[i].instance_id];
    }
    adapter.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: alloc,
    });
  }
  return adapter;
}

function mutateState(adapter, fn) {
  const payload = adapter.exportSavePayload();
  const out = fn(payload.state);
  adapter.loadFromSavePayload(payload);
  return out;
}

function pullCard(state, cardId) {
  for (const arr of [
    state.decks.equipment_deck,
    state.decks.equipment_discard,
    state.decks.starting_grey_pool,
    state.decks.vault_blue_pool,
  ]) {
    if (!Array.isArray(arr)) continue;
    const idx = arr.findIndex((c) => c.id === cardId);
    if (idx >= 0) return arr.splice(idx, 1)[0];
  }
  return null;
}

test('M2-4-01: TRADE & RELOAD candidate pickers match ActionEngine intent schemas with 71-card conservation', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  adapter.activateSurvivor('clovis');

  const { givenCard, crossbow } = mutateState(adapter, (s) => {
    const clovis = s.survivors.clovis;
    const dagger = pullCard(s, 'dagger');
    clovis.backpack_slots.push(dagger);

    clovis.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    clovis.hand_slots = [];
    const cb = pullCard(s, 'hand_crossbow');
    cb.is_loaded = false;
    clovis.hand_slots.push(cb);
    return { givenCard: dagger, crossbow: cb };
  });

  // TRADE candidate check + execution
  const tradeCands = buildActionIntentCandidates(adapter, ACTION_TYPES.TRADE, 'clovis');
  assert.ok(tradeCands.partners.some((p) => p.id === 'ann'), 'Ann must be a same-zone TRADE partner');
  adapter.performAction({
    type: ACTION_TYPES.TRADE,
    target_survivor_id: 'ann',
    give_instance_ids: [givenCard.instance_id],
    receive_instance_ids: [],
  });
  const annCards = adapter.getSnapshot().survivors.ann.backpack_slots.concat(
    adapter.getSnapshot().survivors.ann.hand_slots
  );
  assert.ok(annCards.some((c) => c.instance_id === givenCard.instance_id), 'Ann must receive traded dagger');

  // RELOAD candidate check + execution
  const reloadCands = buildActionIntentCandidates(adapter, ACTION_TYPES.RELOAD, 'clovis');
  assert.equal(reloadCands.weapons.length, 1);
  assert.equal(reloadCands.weapons[0].instance_id, crossbow.instance_id);
  adapter.performAction({
    type: ACTION_TYPES.RELOAD,
    weapon_instance_id: reloadCands.weapons[0].instance_id,
  });
  assert.equal(adapter.getSnapshot().survivors.clovis.hand_slots[0].is_loaded, true);
  assert.equal(InventoryManager.assertGlobalInstanceUniqueness(adapter.getSnapshot()), 71);
});

test('M2-4-02: All 7 active skill pickers (SPRINT, CHARGE, JUMP, SHOVE, BORN_LEADER, LIFESAVER, MANA_BLAST) align with core', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann', 'baldric', 'samson']);
  adapter.activateSurvivor('clovis');

  // Unlock all 7 skills on clovis for direct parameter alignment verification
  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.ap_remaining = 12;
    for (const sk of ['sprint', 'charge', 'jump', 'shove', 'born_leader', 'lifesaver', 'mana_blast']) {
      if (!sv.unlocked_skills.includes(sk)) sv.unlocked_skills.push(sk);
    }
  });

  // 1. BORN_LEADER
  const blCands = buildActionIntentCandidates(adapter, ACTION_TYPES.BORN_LEADER, 'clovis');
  assert.ok(blCands.candidates.some((c) => c.id === 'ann'));
  adapter.performAction({ type: ACTION_TYPES.BORN_LEADER, target_survivor_id: 'ann' });

  // 2. SHOVE
  const startZone = adapter.getSnapshot().survivors.clovis.zone_id;
  const shoveCands = buildActionIntentCandidates(adapter, ACTION_TYPES.SHOVE, 'clovis');
  assert.ok(shoveCands.candidateZones.length > 0);
  const adjZone = shoveCands.candidateZones[0];
  mutateState(adapter, (s) => {
    s.zombies['z_shove'] = { id: 'z_shove', type: 'walker', zone_id: startZone, is_alive: true, hp: 1, damage: 1, actions: 1, xp_value: 1 };
  });
  adapter.performAction({ type: ACTION_TYPES.SHOVE, target_zone_id: adjZone });
  assert.equal(adapter.getSnapshot().zombies['z_shove'].zone_id, adjZone);

  // 3. LIFESAVER (pull ann from adjZone containing z_shove back to startZone)
  mutateState(adapter, (s) => {
    s.survivors.ann.zone_id = adjZone;
  });
  const lsCands = buildActionIntentCandidates(adapter, ACTION_TYPES.LIFESAVER, 'clovis');
  assert.ok(lsCands.candidateZones.includes(adjZone), 'adjZone with ally + zombie must be Lifesaver candidate');
  adapter.performAction({ type: ACTION_TYPES.LIFESAVER, source_zone_id: adjZone, target_zone_id: adjZone });
  assert.equal(adapter.getSnapshot().survivors.ann.zone_id, startZone);

  // 4. MANA_BLAST
  const mbCands = buildActionIntentCandidates(adapter, ACTION_TYPES.MANA_BLAST, 'clovis');
  assert.ok(mbCands.candidateZones.includes(adjZone));
  adapter.performAction({ type: ACTION_TYPES.MANA_BLAST, target_zone_id: adjZone });

  // 5. CHARGE (to a 1-2 step zone with zombie)
  mutateState(adapter, (s) => {
    s.zombies['z_charge'] = { id: 'z_charge', type: 'walker', zone_id: adjZone, is_alive: true, hp: 1, damage: 1, actions: 1, xp_value: 1 };
  });
  const chCands = buildActionIntentCandidates(adapter, ACTION_TYPES.CHARGE, 'clovis');
  assert.ok(chCands.candidateZones.includes(adjZone));
  adapter.performAction({ type: ACTION_TYPES.CHARGE, target_zone_id: adjZone });
  assert.equal(adapter.getSnapshot().survivors.clovis.zone_id, adjZone);

  // 6. SPRINT (clear zombies first, pick a 2-3 step zone)
  mutateState(adapter, (s) => {
    s.zombies = {};
    s.survivors.clovis.ap_remaining = 6;
  });
  const spCands = buildActionIntentCandidates(adapter, ACTION_TYPES.SPRINT, 'clovis');
  assert.ok(spCands.candidateZones.length > 0, 'Sprint must find 2-3 step candidate zones');
  const sprintDest = spCands.candidateZones[0];
  adapter.performAction({ type: ACTION_TYPES.SPRINT, target_zone_id: sprintDest });
  assert.equal(adapter.getSnapshot().survivors.clovis.zone_id, sprintDest);

  // 7. JUMP (pick a 2-step zone)
  const jpCands = buildActionIntentCandidates(adapter, ACTION_TYPES.JUMP, 'clovis');
  assert.ok(jpCands.candidateZones.length > 0, 'Jump must find 2-step candidate zones');
  const jumpDest = jpCands.candidateZones[0];
  adapter.performAction({ type: ACTION_TYPES.JUMP, target_zone_id: jumpDest });
  assert.equal(adapter.getSnapshot().survivors.clovis.zone_id, jumpDest);
});

test('M2-4-03: PRIORITY_2_TARGET_CHOICE opens COMBAT_TACTIC_CHOICE and resolves with target_type', () => {
  const adapter = bootAdapter('quest_00', ['clovis', 'ann'], 777);
  adapter.activateSurvivor('clovis');

  const svZone = adapter.getSnapshot().survivors.clovis.zone_id;
  const targetZone = adapter.getVisibleZones(svZone).find((z) => z !== svZone);
  assert.ok(targetZone);

  mutateState(adapter, (s) => {
    const sv = s.survivors.clovis;
    sv.hand_slots.forEach((c) => s.decks.equipment_discard.push(c));
    sv.hand_slots = [];
    // Equip orcish_crossbow (damage 2, range 1-2, 2 dice, 3+) + grant +1_to_dice_roll_combat for guaranteed hit
    const xbow = pullCard(s, 'orcish_crossbow') || pullCard(s, 'crossbow');
    assert.ok(xbow);
    xbow.is_loaded = true;
    sv.hand_slots.push(xbow);
    sv.unlocked_skills.push('plus_1_to_dice_roll_combat', 'plus_1_die_ranged');

    s.zombies['z_fatty_p2'] = { id: 'z_fatty_p2', type: 'fatty', zone_id: targetZone, is_alive: true, hp: 2, damage: 1, actions: 1, xp_value: 1 };
    s.zombies['z_abom_p2'] = { id: 'z_abom_p2', type: 'abomination', zone_id: targetZone, is_alive: true, hp: 3, damage: 1, actions: 1, xp_value: 5 };
  });

  adapter.performAction({ type: ACTION_TYPES.ATTACK_RANGED, target_zone_id: targetZone });
  const snap = adapter.getSnapshot();
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE);
  assert.equal(snap.pending_input?.payload?.subtype, 'PRIORITY_2_TARGET_CHOICE');
  assert.deepEqual(snap.pending_input?.payload?.options, ['fatty', 'abomination']);

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE,
    target_type: 'fatty',
  });
  const after = adapter.getSnapshot();
  assert.equal(after.pending_input, null);
  assert.equal(after.zombies['z_fatty_p2'], undefined, 'Choosing fatty must kill fatty first');
});

test('M2-4-04: Multi-survivor WOUND_ALLOC stepper splits 2 wounds across 2 survivors (1 each)', () => {
  // 1. Pure stepper state machine check
  let st = createWoundAllocState(['clovis', 'ann'], 2);
  assert.equal(isWoundAllocComplete(st), false);
  st = adjustWoundAlloc(st, 'clovis', 1);
  assert.equal(isWoundAllocComplete(st), false);
  st = adjustWoundAlloc(st, 'ann', 1);
  assert.equal(isWoundAllocComplete(st), true);
  assert.deepEqual(st.allocations, { clovis: 1, ann: 1 });
  // Cannot exceed total
  const clamped = adjustWoundAlloc(st, 'clovis', 1);
  assert.deepEqual(clamped.allocations, { clovis: 1, ann: 1 });

  // 2. End-to-end core submission with split { clovis: 1, ann: 1 }
  const adapter = bootAdapter('quest_00', ['clovis', 'ann']);
  mutateState(adapter, (s) => {
    const z = s.survivors.clovis.zone_id;
    s.survivors.ann.zone_id = z;
    s.zombies['z_w1'] = { id: 'z_w1', type: 'walker', zone_id: z, is_alive: true, hp: 1, damage: 1, actions: 1, xp_value: 1 };
    s.zombies['z_w2'] = { id: 'z_w2', type: 'walker', zone_id: z, is_alive: true, hp: 1, damage: 1, actions: 1, xp_value: 1 };
    for (const id of s.survivor_order) s.survivors[id].has_activated_this_round = true;
    s.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
  });

  adapter.advanceZombiesPhase();
  const snap = adapter.getSnapshot();
  assert.equal(snap.pending_input?.type, PENDING_INPUT_TYPES.WOUND_ALLOC);
  assert.equal(snap.pending_input?.payload?.total_hits, 2);

  adapter.resolvePendingInput({
    type: PENDING_INPUT_TYPES.WOUND_ALLOC,
    allocations: st.allocations,
  });
  const after = adapter.getSnapshot();
  assert.equal(after.survivors.clovis.wounds, 1);
  assert.equal(after.survivors.ann.wounds, 1);
});

test('M2-4-05: Zero missing static image files across AssetRegistry, manifest.json, index.html, and styles.css', () => {
  const missing = [];
  const checkRel = (relPath, source) => {
    const clean = decodeURIComponent(relPath).replace(/^\.\//, '');
    const full = path.join(ROOT, clean);
    if (!fs.existsSync(full)) missing.push(`${source}: ${relPath}`);
  };

  // manifest.json icons
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  for (const icon of manifest.icons || []) checkRel(icon.src, 'manifest.json');

  // index.html icon
  checkRel('./Sprite/card/SpawnRed.png', 'index.html');
  // styles.css title cover
  checkRel('./UI/start page.jpeg', 'styles.css');

  // 6 survivors (standee + head portrait)
  const svJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/survivors_bp.json'), 'utf8'));
  for (const sv of svJson.survivors || []) {
    checkRel(AssetRegistry.getSurvivorAsset(sv).src, `survivor:${sv.id}`);
    checkRel(AssetRegistry.getSurvivorPortraitAsset(sv).src, `head:${sv.id}`);
  }

  // 5 zombies
  for (const zt of ['walker', 'runner', 'fatty', 'abomination', 'necromancer']) {
    checkRel(AssetRegistry.getZombieAsset(zt).src, `zombie:${zt}`);
  }

  // 18 tiles
  const tilesJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zombicide_bp_tiles.json'), 'utf8'));
  for (const tid of Object.keys(tilesJson.tiles || {})) {
    checkRel(AssetRegistry.getTileAsset(tid).src, `tile:${tid}`);
  }

  // 33 unique equipment items (71 cards)
  const eqJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/equipment_bp.json'), 'utf8'));
  for (const item of eqJson.items || []) {
    checkRel(AssetRegistry.getCardAsset(item.id, item.name).src, `equip:${item.id}`);
  }

  // Tokens
  for (const tok of ['noise', 'spawn_red', 'spawn_necro', 'objective_red', 'objective_blue', 'objective_green', 'door_closed', 'door_open', 'dragon_bile']) {
    const t = AssetRegistry.getTokenAsset(tok);
    if (t.isRealAsset) checkRel(t.src, `token:${tok}`);
  }

  assert.deepEqual(missing, [], `Missing image files (${missing.length}):\n${missing.join('\n')}`);
});

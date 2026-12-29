import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALL_PENDING_INPUT_TYPES,
  APP_STATES,
  EVENTS,
  INTERRUPT_TYPES,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');

const datasets = loadDatasetsFromDir(DATA_DIR);
const ALL_SIX = ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'];

function createBootedEngine() {
  const engine = new GameEngine();
  const res = engine.boot(datasets);
  assert.equal(res.ok, true);
  return engine;
}

function finishStartEquip(engine, survivorIds) {
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivorIds.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({
    type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
    allocations,
  });
}

describe('M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards', () => {
  test('F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)', () => {
    const engine = createBootedEngine();
    assert.throws(() => engine.startQuest('quest_00', ['ann']), /SURVIVOR_COUNT_OUT_OF_RANGE/);
    assert.throws(
      () => engine.startQuest('quest_00', [...ALL_SIX, 'custom_fantasy_01']),
      /SURVIVOR_COUNT_OUT_OF_RANGE/
    );

    // 2..6 accepted on standard quest
    for (let n = 2; n <= 6; n += 1) {
      const snap = engine.startQuest('quest_00', ALL_SIX.slice(0, n), { seed: 100 + n });
      assert.equal(snap.survivor_count, n);
    }

    // Quest 4 requires exact 6 survivors (F-ADJ-26)
    assert.throws(
      () => engine.startQuest('quest_04', ALL_SIX.slice(0, 5)),
      /QUEST_SURVIVOR_COUNT_VIOLATION/
    );
    const q4Snap = engine.startQuest('quest_04', ALL_SIX, { seed: 44 });
    assert.equal(q4Snap.survivor_count, 6);
    assert.equal(q4Snap.quest_flags.required_survivor_count, 6);
    assert.equal(q4Snap.quest_flags.fail_on_any_survivor_death, true);
    const overrides = engine.getActiveQuestOverrides();
    assert.equal(overrides.required_survivor_count, 6);
    assert.equal(overrides.fail_on_any_survivor_death, true);
  });

  test('F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes #41-#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)', () => {
    const engine = createBootedEngine();

    for (const quest of datasets.quests.quests) {
      const survs = quest.required_survivor_count === 6 ? ALL_SIX : ['ann', 'baldric'];
      const snap = engine.startQuest(quest.quest_id, survs, { seed: 7 });

      if (quest.quest_id === 'quest_00') {
        assert.equal(snap.decks.zombie_deck.length, 48);
        assert.equal(snap.decks.zombie_deck.filter((c) => c.card_type === 'NECROMANCER').length, 0);
        assert.equal(snap.quest_flags.treat_abomination_as_fatty, true);
      } else {
        assert.equal(snap.decks.zombie_deck.length, 54);
      }

      if (quest.quest_id === 'quest_08') {
        // dragon_bile (4) + torch (4) excluded from 63 standard cards -> 55
        assert.equal(snap.decks.equipment_deck.length, 55);
        assert.equal(snap.decks.equipment_deck.some((c) => c.id === 'dragon_bile' || c.id === 'torch'), false);
        const yVault = snap.zones['vault:yellow'];
        assert.equal(yVault.custom_contents.filter((c) => c.id === 'dragon_bile').length, 1);
        assert.equal(yVault.custom_contents.filter((c) => c.id === 'torch').length, 1);
        const vVault = snap.zones['vault:violet'];
        assert.equal(vVault.vault_artifacts.length, 2);
        const vaultAbom = Object.values(snap.zombies).find(
          (z) => z.zone_id === 'vault:violet' && z.type === 'abomination'
        );
        assert.ok(vaultAbom, 'Quest 08 Violet Vault must contain initial Abomination');
      } else if (quest.quest_id === 'quest_10') {
        // dragon_bile (4) excluded from 63 standard cards -> 59
        assert.equal(snap.decks.equipment_deck.length, 59);
        assert.equal(snap.decks.equipment_deck.some((c) => c.id === 'dragon_bile'), false);
        const vVault = snap.zones['vault:violet'];
        assert.equal(vVault.custom_contents.filter((c) => c.id === 'dragon_bile').length, 4);
      } else {
        assert.equal(snap.decks.equipment_deck.length, 63);
      }
    }
  });

  test('START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc', () => {
    const engine = createBootedEngine();
    const events = [];
    engine.on(EVENTS.QUEST_SETUP_STARTED, (p) => events.push({ e: EVENTS.QUEST_SETUP_STARTED, p }));
    engine.on(EVENTS.PENDING_INPUT_OPENED, (p) => events.push({ e: EVENTS.PENDING_INPUT_OPENED, p }));
    engine.on(EVENTS.PENDING_INPUT_RESOLVED, (p) => events.push({ e: EVENTS.PENDING_INPUT_RESOLVED, p }));
    engine.on(EVENTS.SURVIVOR_EQUIPMENT_UPDATED, (p) => events.push({ e: EVENTS.SURVIVOR_EQUIPMENT_UPDATED, p }));
    engine.on(EVENTS.QUEST_SETUP_COMPLETED, (p) => events.push({ e: EVENTS.QUEST_SETUP_COMPLETED, p }));

    engine.startQuest('quest_01', ['ann', 'baldric'], { seed: 123 });
    const preSnap = engine.getSnapshot();
    assert.equal(preSnap.start_equip_allocated, false);
    assert.equal(preSnap.current_phase, PHASES.F_STATE_00_SETUP);
    assert.equal(preSnap.pending_input.type, PENDING_INPUT_TYPES.START_EQUIP_ALLOC);

    // Guard 1: cannot enter F_STATE_01 before allocating
    assert.throws(() => engine.enterRoundStart(), /PENDING_INPUT_BLOCKING/);

    // Guard 2: missing survivor allocation rejected
    const pool = preSnap.pending_input.payload.available_cards;
    assert.equal(pool.length, 6);
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
          allocations: { ann: [pool[0].instance_id] },
        }),
      /START_EQUIP_MISSING_SURVIVOR/
    );

    // Valid allocation for 2 survivors (2 grey cards allocated, 4 grey cards shuffled into standard deck)
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
      allocations: {
        ann: [pool[0].instance_id],
        baldric: [pool[1].instance_id],
      },
    });

    const postSnap = engine.getSnapshot();
    assert.equal(postSnap.start_equip_allocated, true);
    assert.equal(postSnap.round_number, 1);
    assert.equal(postSnap.current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);
    assert.equal(postSnap.decks.starting_grey_pool.length, 0);
    // 63 standard + 4 unallocated grey = 67
    assert.equal(postSnap.decks.equipment_deck.length, 67);
    assert.equal(
      postSnap.decks.equipment_deck.filter((c) => c.card_back === 'STARTING_GREY').length,
      4
    );
    // Blue-back Vault artifacts NEVER enter standard equipment deck (F-ADJ-02)
    assert.equal(
      postSnap.decks.equipment_deck.some((c) => c.card_back === 'VAULT_BLUE' || c.id === 'inferno' || c.id === 'orcish_crossbow'),
      false
    );

    // Guard 3: duplicate START_EQUIP_ALLOC submission rejected
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC,
          allocations: { ann: ['short_sword'], baldric: ['hammer'] },
        }),
      /NO_PENDING_INPUT/
    );

    assert.ok(events.some((x) => x.e === EVENTS.QUEST_SETUP_STARTED));
    assert.ok(events.some((x) => x.e === EVENTS.PENDING_INPUT_OPENED));
    assert.ok(events.some((x) => x.e === EVENTS.SURVIVOR_EQUIPMENT_UPDATED));
    assert.ok(events.some((x) => x.e === EVENTS.QUEST_SETUP_COMPLETED));
  });
});

describe('M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs', () => {
  test('F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration', () => {
    const engine = createBootedEngine();
    engine.startQuest('quest_01', ['ann', 'baldric', 'clovis'], { seed: 99 });
    finishStartEquip(engine, ['ann', 'baldric', 'clovis']);

    // Inject test conditions via save payload:
    // - clovis has escaped (is_in_play=false, is_alive=true)
    // - ann has reload weapon with is_loaded=false and Regeneration + 2 wounds
    const save = engine.exportSavePayload();
    save.state.survivors.clovis.has_escaped = true;
    save.state.survivors.clovis.is_in_play = false;
    save.state.survivors.clovis.zone_id = null;
    save.state.survivors.ann.hand_slots.push({
      instance_id: 'test_crossbow_1',
      id: 'crossbow',
      name: 'Crossbow',
      reload: true,
      is_loaded: false,
    });
    save.state.survivors.ann.unlocked_skills.push('regeneration');
    save.state.survivors.ann.wounds = 2;
    engine.loadFromSavePayload(save);

    // Add normal noise + Loud skill zone
    engine.addNoise('2R:street_5', 4);
    engine.setLoudZone('2R:street_1', 'baldric');

    // Free order: activate baldric BEFORE ann
    engine.activateSurvivor('baldric');
    assert.equal(engine.getSnapshot().current_phase, PHASES.ACT_LOOP);
    assert.equal(engine.getSnapshot().active_survivor_id, 'baldric');
    engine.endSurvivorActivation();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);

    // Cannot activate baldric twice in same round
    assert.throws(() => engine.activateSurvivor('baldric'), /SURVIVOR_ALREADY_ACTIVATED/);
    // Cannot activate escaped clovis
    assert.throws(() => engine.activateSurvivor('clovis'), /SURVIVOR_NOT_IN_PLAY/);

    // Activate ann (last in-play unactivated survivor) -> auto-advances to F_STATE_03A
    engine.activateSurvivor('ann');
    engine.endSurvivorActivation();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03A_ZOMBIE_ACT_1);

    // Advance Zombie Phases 03A -> 03B -> 03C -> 04
    engine.advanceZombiesPhase();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03B_RUNNER_ACT_2);
    engine.advanceZombiesPhase();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    assert.ok(engine.getSnapshot().spawn_queue_snapshot.length > 0);
    engine.advanceZombiesPhase();
    assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_04_END_PHASE);

    // Listen for F_STATE_04 events
    const endEvents = [];
    engine.on(EVENTS.NOISE_CLEARED, (p) => endEvents.push({ e: EVENTS.NOISE_CLEARED, p }));
    engine.on(EVENTS.PHASE_END_RESOLVED, (p) => endEvents.push({ e: EVENTS.PHASE_END_RESOLVED, p }));
    engine.on(EVENTS.PHASE_ROUND_STARTED, (p) => endEvents.push({ e: EVENTS.PHASE_ROUND_STARTED, p }));

    // Re-set loud_zone_id right before end phase (since baldric's activation cleared his previous one)
    engine.setLoudZone('2R:street_1', 'ann');
    engine.advanceEndPhase();

    const r2Snap = engine.getSnapshot();
    assert.equal(r2Snap.round_number, 2);
    assert.equal(r2Snap.current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);
    // Normal noise cleared back to 18-pool, loud_zone_id preserved across End Phase!
    assert.equal(engine.getNoisePoolStatus().used, 0);
    assert.equal(r2Snap.loud_zone_id, '2R:street_1');
    // Reload weapon auto-reloaded
    const xbow = r2Snap.survivors.ann.hand_slots.find((c) => c.instance_id === 'test_crossbow_1');
    assert.equal(xbow.is_loaded, true);
    // Regeneration cleared wounds
    assert.equal(r2Snap.survivors.ann.wounds, 0);
    // Escaped survivor clovis still not in play
    assert.equal(r2Snap.survivors.clovis.is_in_play, false);
    assert.equal(endEvents.filter((x) => x.e === EVENTS.NOISE_CLEARED).length, 1);
    assert.equal(endEvents.filter((x) => x.e === EVENTS.PHASE_END_RESOLVED).length, 1);
    assert.equal(endEvents.filter((x) => x.e === EVENTS.PHASE_ROUND_STARTED).length, 1);
  });

  test('INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token', () => {
    const engine = createBootedEngine();
    engine.startQuest('quest_01', ['ann', 'baldric'], { seed: 11 });
    finishStartEquip(engine, ['ann', 'baldric']);

    const winLossChecks = [];
    const stackEvents = [];
    engine.on(EVENTS.GAME_WIN_LOSS_CHECKED, (p) => winLossChecks.push(p));
    engine.on(EVENTS.INTERRUPT_PUSHED, (p) => stackEvents.push({ type: 'push', ...p }));
    engine.on(EVENTS.INTERRUPT_POPPED, (p) => stackEvents.push({ type: 'pop', ...p }));

    const fA = engine.pushInterrupt(INTERRUPT_TYPES.INT_BUILDING_SPAWN, { room: 'A' }, PHASES.ACT_LOOP);
    const fB = engine.pushInterrupt(INTERRUPT_TYPES.INT_NECROMANCER_EVENT, { step: 'B' }, PHASES.F_STATE_03A_ZOMBIE_ACT_1);
    const fC = engine.pushInterrupt(INTERRUPT_TYPES.INT_EXTRA_ACTIVATION, { step: 'C' }, PHASES.F_STATE_03C_ZOMBIE_SPAWN);
    assert.equal(engine.getSnapshot().interrupt_stack.length, 3);

    const popC = engine.popInterrupt();
    assert.equal(popC.popped.frame_id, fC.frame_id);
    assert.equal(popC.restored_phase, PHASES.F_STATE_03C_ZOMBIE_SPAWN);

    const popB = engine.popInterrupt();
    assert.equal(popB.popped.frame_id, fB.frame_id);
    assert.equal(popB.restored_phase, PHASES.F_STATE_03A_ZOMBIE_ACT_1);

    const popA = engine.popInterrupt();
    assert.equal(popA.popped.frame_id, fA.frame_id);
    assert.equal(popA.restored_phase, PHASES.ACT_LOOP);

    assert.equal(engine.getSnapshot().interrupt_stack.length, 0);
    // Exactly 3 one-shot CHECK_WIN_LOSS calls with 3 distinct tokens
    assert.equal(winLossChecks.length, 3);
    assert.equal(new Set(winLossChecks.map((c) => c.token)).size, 3);
    assert.equal(stackEvents.filter((x) => x.type === 'push').length, 3);
    assert.equal(stackEvents.filter((x) => x.type === 'pop').length, 3);
  });

  test('PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open', () => {
    assert.equal(ALL_PENDING_INPUT_TYPES.length, 11);
    const engine = createBootedEngine();
    engine.startQuest('quest_01', ['ann', 'baldric'], { seed: 22 });
    finishStartEquip(engine, ['ann', 'baldric']);

    // Test every remaining 10 PENDING_INPUT types (START_EQUIP_ALLOC already tested above)
    for (const pType of ALL_PENDING_INPUT_TYPES) {
      if (pType === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) continue;
      const opened = engine.openPendingInput(pType, { sample: pType });
      assert.equal(opened.type, pType);
      assert.equal(engine.getSnapshot().pending_input.type, pType);

      // While PENDING_INPUT is open, other actions MUST be rejected
      assert.throws(() => engine.activateSurvivor('ann'), /PENDING_INPUT_BLOCKING/);
      assert.throws(() => engine.advanceZombiesPhase(), /PENDING_INPUT_BLOCKING/);
      assert.throws(() => engine.advanceEndPhase(), /PENDING_INPUT_BLOCKING/);

      // Wrong type response rejected
      assert.throws(() => engine.resolvePendingInput({ type: 'WRONG_TYPE' }), /PENDING_INPUT_TYPE_MISMATCH/);

      // Correct type resolves cleanly and increments seq
      const resolved = engine.resolvePendingInput({ type: pType, choice: 'ok' });
      assert.equal(resolved.type, pType);
      assert.equal(resolved.next_seq, opened.seq + 1);
      assert.equal(engine.getSnapshot().pending_input, null);
    }
  });

  test('CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop', () => {
    // 1. WIN (Quest 03: take_all_objectives)
    {
      const engine = createBootedEngine();
      engine.startQuest('quest_03', ['ann', 'baldric'], { seed: 1 });
      finishStartEquip(engine, ['ann', 'baldric']);
      const save = engine.exportSavePayload();
      for (const obj of Object.values(save.state.objectives)) {
        obj.is_taken = true;
      }
      engine.loadFromSavePayload(save);
      const outcome = engine.checkWinLoss({ source: 'TEST_WIN' });
      assert.equal(outcome.is_over, true);
      assert.equal(outcome.result, 'WIN');
      assert.equal(engine.getSnapshot().current_phase, PHASES.F_STATE_99_GAME_OVER);

      // F_STATE_99 Hard Stop: every mutating command MUST throw
      assert.throws(() => engine.activateSurvivor('ann'), /GAME_OVER_HARD_STOP/);
      assert.throws(() => engine.performAction({ type: 'MOVE' }), /GAME_OVER_HARD_STOP/);
      assert.throws(() => engine.advanceZombiesPhase(), /GAME_OVER_HARD_STOP/);
      assert.throws(() => engine.advanceEndPhase(), /GAME_OVER_HARD_STOP/);
      assert.throws(() => engine.resolvePendingInput({ type: 'WOUND_ALLOC' }), /GAME_OVER_HARD_STOP/);
      assert.throws(() => engine.pushInterrupt(INTERRUPT_TYPES.INT_XP_LEVEL_UP), /GAME_OVER_HARD_STOP/);
    }

    // 2. LOSS: All survivors eliminated
    {
      const engine = createBootedEngine();
      engine.startQuest('quest_01', ['ann', 'baldric'], { seed: 2 });
      finishStartEquip(engine, ['ann', 'baldric']);
      const save = engine.exportSavePayload();
      save.state.survivors.ann.is_alive = false;
      save.state.survivors.baldric.is_alive = false;
      engine.loadFromSavePayload(save);
      const outcome = engine.checkWinLoss({ source: 'TEST_ALL_DEAD' });
      assert.equal(outcome.is_over, true);
      assert.equal(outcome.result, 'LOSS');
      assert.equal(outcome.reason, 'ALL_SURVIVORS_ELIMINATED');
    }

    // 3. LOSS: 6 active spawn tokens + Necromancer escape (F-ADJ-01)
    {
      const engine = createBootedEngine();
      engine.startQuest('quest_01', ['ann', 'baldric'], { seed: 3 });
      finishStartEquip(engine, ['ann', 'baldric']);
      const save = engine.exportSavePayload();
      while (save.state.active_spawn_tokens.length < 6) {
        save.state.active_spawn_tokens.push({
          token_id: `necro_extra_${save.state.active_spawn_tokens.length}`,
          zone_id: '2R:street_5',
          color: 'red',
          is_active: true,
          is_necromancer_token: true,
          clockwise_order: save.state.active_spawn_tokens.length + 1,
        });
      }
      save.state.necromancer_escaped = true;
      engine.loadFromSavePayload(save);
      const outcome = engine.checkWinLoss({ source: 'TEST_NECRO_ESCAPE' });
      assert.equal(outcome.is_over, true);
      assert.equal(outcome.result, 'LOSS');
      assert.equal(outcome.reason, 'NECROMANCER_SPAWN_LIMIT_REACHED');
    }

    // 4. LOSS: Quest 4 single survivor death (F-ADJ-26)
    {
      const engine = createBootedEngine();
      engine.startQuest('quest_04', ALL_SIX, { seed: 4 });
      finishStartEquip(engine, ALL_SIX);
      const save = engine.exportSavePayload();
      save.state.survivors.silas.is_alive = false;
      engine.loadFromSavePayload(save);
      const outcome = engine.checkWinLoss({ source: 'TEST_Q04_ONE_DEATH' });
      assert.equal(outcome.is_over, true);
      assert.equal(outcome.result, 'LOSS');
      assert.equal(outcome.reason, 'QUEST_SURVIVOR_DEATH_FAIL');
    }

    // 5. PATCH-F01 Escape Guard: last alive survivor escaped (is_in_play=false, is_alive=true) MUST NOT be LOSS!
    {
      const engine = createBootedEngine();
      engine.startQuest('quest_07', ['ann', 'baldric'], { seed: 5 });
      finishStartEquip(engine, ['ann', 'baldric']);
      const save = engine.exportSavePayload();
      save.state.survivors.ann.is_alive = false;
      save.state.survivors.ann.is_in_play = false;
      save.state.survivors.baldric.is_alive = true;
      save.state.survivors.baldric.has_escaped = true;
      save.state.survivors.baldric.is_in_play = false;
      save.state.survivors.baldric.zone_id = null;
      engine.loadFromSavePayload(save);
      const outcome = engine.checkWinLoss({ source: 'TEST_ESCAPE_GUARD' });
      assert.equal(outcome.is_over, false, 'Escaped alive survivor must NEVER trigger ALL_SURVIVORS_ELIMINATED LOSS');
    }
  });

  test('SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration', () => {
    const engine = createBootedEngine();
    engine.startQuest('quest_00', ['ann', 'baldric'], { seed: 77 });
    finishStartEquip(engine, ['ann', 'baldric']);

    const snap1 = engine.getSnapshot();
    // Aggressively mutate returned snapshot
    snap1.round_number = 999;
    snap1.game_over.is_over = true;
    snap1.survivors.ann.hand_slots = [];
    delete snap1.zones['9R:street_3'];

    const snap2 = engine.getSnapshot();
    assert.equal(snap2.round_number, 1);
    assert.equal(snap2.game_over.is_over, false);
    assert.ok(snap2.survivors.ann.hand_slots.length >= 1);
    assert.ok(snap2.zones['9R:street_3']);

    // IN_GAME_MENU open/close preserves exact phase and app_state
    engine.openInGameMenu();
    assert.equal(engine.getSnapshot().app_state, APP_STATES.IN_GAME_MENU);
    assert.equal(engine.getSnapshot().menu_return_to.current_phase, PHASES.F_STATE_02_PLAYERS_PHASE);
    engine.closeInGameMenu();
    assert.equal(engine.getSnapshot().app_state, APP_STATES.IN_GAME);
    assert.equal(engine.getSnapshot().menu_return_to, null);
  });
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACTION_TYPES,
  EVENTS,
  PENDING_INPUT_TYPES,
  PHASES,
} from '../src/core/Constants.js';
import { loadDatasetsFromDir } from '../src/core/DataLoader.js';
import { GameEngine } from '../src/core/GameEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const datasets = loadDatasetsFromDir(DATA_DIR);

function makeItem(id, suffix = '1') {
  const def = datasets.equipment.items.find((i) => i.id === id);
  assert.ok(def);
  return {
    instance_id: `${id}_ff_${suffix}`,
    id: def.id,
    name: def.name,
    slot_type: def.slot_type,
    card_back: 'STANDARD',
    categories: structuredClone(def.categories || []),
    reload: Boolean(def.reload),
    is_loaded: true,
    dual: Boolean(def.dual),
    profiles: structuredClone(def.profiles || []),
    armor_value: def.armor_value ?? null,
    keywords: structuredClone(def.keywords || []),
  };
}

function setupActiveGame(questId = 'quest_00', survivors = ['ann', 'baldric', 'clovis']) {
  const engine = new GameEngine();
  assert.equal(engine.boot(datasets).ok, true);
  engine.startQuest(questId, survivors, { seed: 505 });
  const snap = engine.getSnapshot();
  const pool = snap.pending_input.payload.available_cards;
  const allocations = {};
  survivors.forEach((id, i) => {
    allocations[id] = [pool[i].instance_id];
  });
  engine.resolvePendingInput({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
  engine.activateSurvivor(survivors[0]);
  return engine;
}

describe('M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death', () => {
  test('M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric', 'clovis']);
    const ffEvents = [];
    const armorEvents = [];
    engine.on(EVENTS.COMBAT_FRIENDLY_FIRE, (p) => ffEvents.push(p));
    engine.on(EVENTS.ARMOR_ROLL_RESOLVED, (p) => armorEvents.push(p));

    const xbow = makeItem('crossbow', '1');
    const leather = makeItem('leather_armor', '1'); // 5+
    const shield = makeItem('shield', '1'); // 4+
    const chainmail = makeItem('chainmail_armor', '1'); // 4+

    const save = engine.exportSavePayload();
    save.state.survivors.ann.hand_slots = [xbow];
    // Move Baldric & Clovis to 9R:street_2 (Range 1 from Ann at 9R:street_3)
    save.state.survivors.baldric.zone_id = '9R:street_2';
    save.state.survivors.baldric.body_slot = leather;
    save.state.survivors.baldric.hand_slots = [shield]; // Armor + Shield -> triggers ARMOR_DEFENSE_CHOICE!
    save.state.survivors.clovis.zone_id = '9R:street_2';
    save.state.survivors.clovis.body_slot = chainmail;
    engine.loadFromSavePayload(save);

    // Crossbow fires 2 dice (4+ accuracy, Damage 2): [1, 2] -> 0 hits, 2 misses!
    const atk = engine.performAction({
      type: ACTION_TYPES.ATTACK_RANGED,
      weapon_instance_id: xbow.instance_id,
      target_zone_id: '9R:street_2',
      dice_rolls: [1, 2],
    });
    assert.equal(atk.friendly_fire_triggered, true);
    assert.equal(ffEvents.length, 1);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.WOUND_ALLOC);

    // Illegal: cannot assign Friendly Fire to shooter 'ann'
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.WOUND_ALLOC,
          allocations: { ann: 1, baldric: 1 },
        }),
      /WOUND_ALLOC_ILLEGAL_TARGET/
    );
    // Illegal: sum mismatch (1 != 2)
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.WOUND_ALLOC,
          allocations: { baldric: 1 },
        }),
      /WOUND_ALLOC_SUM_MISMATCH/
    );

    // Allocate 1 miss to Baldric, 1 miss to Clovis
    // Clovis has chainmail (4+), rolls 2 -> fails -> takes FULL 2 wounds (NEVER 1!)
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { baldric: 1, clovis: 1 },
      armor_rolls: { clovis: [2] },
    });

    // Baldric has Leather (5+) + Shield (4+) -> paused at ARMOR_DEFENSE_CHOICE (SHIELD_MODE)
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.stage, 'SHIELD_MODE');

    // Baldric chooses BODY_ARMOR_WITH_REROLL: rolls 3 (fail < 5), shield rerolls 5 (pass >= 5) -> 0 wounds!
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      choice: 'BODY_ARMOR_WITH_REROLL',
      dice_rolls: [3],
      reroll_dice: [5],
    });

    const after = engine.getSnapshot();
    assert.equal(after.pending_input, null);
    assert.equal(after.survivors.baldric.wounds, 0, 'Baldric blocked the Damage 2 shot -> 0 wounds');
    assert.equal(after.survivors.clovis.wounds, 2, 'PATCH-F02: Clovis failed 1 die vs Damage 2 -> 2 wounds (never 1)');
    assert.equal(armorEvents.length, 2);
  });

  test('M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const plate = makeItem('plate_armor', '1'); // 3+ (MUST be skipped by Abomination!)
    const spare1 = makeItem('axe', 'spare1');
    const spare2 = makeItem('sword', 'spare2');

    const save = engine.exportSavePayload();
    save.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    save.state.active_survivor_id = null;
    save.state.survivors.ann.body_slot = plate;
    save.state.survivors.ann.hand_slots = [spare1, spare2];
    save.state.survivors.ann.unlocked_skills.push('tough', 'is_that_all_youve_got');
    save.state.survivors.ann.tough_used_this_phase = false;
    engine.loadFromSavePayload(save);

    // Abomination deals 3 wounds in Zombie Phase via unified applyZombieAttackWounds
    engine.applyZombieAttackWounds({
      zoneId: '9R:street_3',
      totalWounds: 3,
      isAbomination: true,
      source: 'ABOMINATION_ATTACK',
      callerState: PHASES.F_STATE_03A_ZOMBIE_ACT_1,
    });

    // Allocate all 3 wounds to Ann -> Layer 2 Tough absorbs 1 (2 left), Layer 3 Plate SKIPPED, Layer 4 opens manual discard choice!
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 3 },
    });

    const mid = engine.getSnapshot();
    assert.equal(mid.pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
    assert.equal(mid.pending_input.payload.stage, 'DISCARD_EQUIP_FOR_WOUNDS');
    assert.equal(mid.pending_input.payload.remaining_wounds, 2, 'Tough absorbed 1 of 3 wounds; Armor skipped -> 2 remaining');

    // Player manually discards spare1 to absorb 1 wound (takes 1 final wound, survives!)
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      discard_instance_ids: [spare1.instance_id],
    });

    const after = engine.getSnapshot();
    assert.equal(after.survivors.ann.wounds, 1);
    assert.equal(after.survivors.ann.is_alive, true);
    assert.equal(after.survivors.ann.tough_used_this_phase, true);
    assert.ok(after.decks.equipment_discard.some((c) => c.instance_id === spare1.instance_id));
    assert.ok(after.survivors.ann.hand_slots.some((c) => c.instance_id === spare2.instance_id));
    assert.equal(after.current_phase, PHASES.F_STATE_03A_ZOMBIE_ACT_1);
  });

  test('M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const diedEvents = [];
    engine.on(EVENTS.SURVIVOR_DIED, (p) => diedEvents.push(p));

    const save = engine.exportSavePayload();
    save.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    save.state.active_survivor_id = null;
    save.state.survivors.ann.xp = 25; // ORANGE
    save.state.survivors.baldric.xp = 0; // BLUE
    save.state.team_max_danger_level = 'ORANGE';
    save.state.survivors.ann.wounds = 2; // 1 more wound = death
    engine.loadFromSavePayload(save);

    const annCardId = engine.getSnapshot().survivors.ann.hand_slots[0].instance_id;

    engine.applyZombieAttackWounds({
      zoneId: '9R:street_3',
      totalWounds: 1,
      isAbomination: false,
      source: 'WALKER_ATTACK',
      callerState: PHASES.F_STATE_03A_ZOMBIE_ACT_1,
    });

    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 1 },
    });

    const after = engine.getSnapshot();
    assert.equal(after.survivors.ann.is_alive, false);
    assert.equal(after.survivors.ann.is_in_play, false);
    assert.equal(after.survivors.ann.zone_id, null);
    assert.equal(after.survivors.ann.hand_slots.length, 0);
    assert.ok(after.decks.equipment_discard.some((c) => c.instance_id === annCardId));
    assert.equal(after.team_max_danger_level, 'BLUE', 'Danger level drops back to remaining alive survivor');
    assert.equal(after.current_phase, PHASES.F_STATE_03A_ZOMBIE_ACT_1, 'MUST remain in Zombie Phase, never jump to Players Phase!');
    assert.equal(diedEvents.length, 1);
  });

  test('REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry', () => {
    const engine = setupActiveGame('quest_00', ['ann', 'baldric']);
    const cardA = makeItem('axe', 'dupA');

    const save = engine.exportSavePayload();
    save.state.current_phase = PHASES.F_STATE_03A_ZOMBIE_ACT_1;
    save.state.active_survivor_id = null;
    save.state.survivors.ann.hand_slots = [cardA];
    save.state.survivors.ann.body_slot = null;
    save.state.survivors.ann.backpack_slots = [];
    save.state.survivors.ann.unlocked_skills.push('is_that_all_youve_got');
    engine.loadFromSavePayload(save);

    engine.applyZombieAttackWounds({
      zoneId: '9R:street_3',
      totalWounds: 2,
      isAbomination: true,
      source: 'ABOMINATION_ATTACK',
      callerState: PHASES.F_STATE_03A_ZOMBIE_ACT_1,
    });
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.WOUND_ALLOC,
      allocations: { ann: 2 },
    });

    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);
    assert.equal(engine.getSnapshot().pending_input.payload.stage, 'DISCARD_EQUIP_FOR_WOUNDS');

    // 1. Invalid card ID throws and MUST NOT pollute discard_resolved
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
          discard_instance_ids: ['nonexistent_card_id'],
        }),
      /CARD_NOT_OWNED/
    );
    assert.equal(engine.getSnapshot().pending_armor_queue[0].discard_resolved, false);
    assert.equal(engine.getSnapshot().pending_armor_queue[0].remaining_wounds, 2);
    assert.equal(engine.getSnapshot().pending_input.type, PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE);

    // 2. Duplicate card ID [cardA, cardA] MUST throw DUPLICATE_DISCARD_CARD (cannot negate 2 wounds with 1 card!)
    assert.throws(
      () =>
        engine.resolvePendingInput({
          type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
          discard_instance_ids: [cardA.instance_id, cardA.instance_id],
        }),
      /DUPLICATE_DISCARD_CARD/
    );
    assert.equal(engine.getSnapshot().pending_armor_queue[0].discard_resolved, false);
    assert.equal(engine.getSnapshot().pending_armor_queue[0].remaining_wounds, 2);
    assert.equal(engine.getSnapshot().survivors.ann.hand_slots.length, 1);

    // 3. Valid retry with [cardA] succeeds, absorbs 1 wound -> takes 1 final wound
    engine.resolvePendingInput({
      type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
      discard_instance_ids: [cardA.instance_id],
    });
    const after = engine.getSnapshot();
    assert.equal(after.pending_input, null);
    assert.equal(after.survivors.ann.wounds, 1);
    assert.equal(after.survivors.ann.hand_slots.length, 0);
    assert.ok(after.decks.equipment_discard.some((c) => c.instance_id === cardA.instance_id));
  });
});

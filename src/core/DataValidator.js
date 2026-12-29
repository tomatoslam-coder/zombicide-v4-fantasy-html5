/**
 * DataValidator.js — Pure JS Browser-Compatible Schema & Integrity Validator
 * Validates all 5 locked Fantasy (Black Plague) JSON datasets with zero Node/DOM dependencies.
 */

import {
  DATA_EXPECTATIONS,
  DANGER_LEVEL_ORDER,
  DIRECTIONS,
  EQUIPMENT_HOOK_REGISTRY,
  QUEST_RULE_REGISTRY,
  QUEST_WIN_CONDITION_REGISTRY,
  VALID_ROTATIONS,
} from './Constants.js';

function addError(errors, file, code, message) {
  errors.push({ file, code, message });
}

export function validateTilesDataset(data, errors = []) {
  const file = 'zombicide_bp_tiles.json';
  if (!data || typeof data !== 'object' || !data.tiles || typeof data.tiles !== 'object') {
    addError(errors, file, 'MISSING_TILES_ROOT', 'Missing or invalid top-level "tiles" object.');
    return errors;
  }

  const tileEntries = Object.entries(data.tiles);
  if (tileEntries.length !== DATA_EXPECTATIONS.TILE_COUNT) {
    addError(
      errors,
      file,
      'TILE_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.TILE_COUNT} tiles, found ${tileEntries.length}.`
    );
  }

  let totalZones = 0;
  for (const [tileKey, tile] of tileEntries) {
    if (!tile || typeof tile !== 'object') {
      addError(errors, file, 'INVALID_TILE_OBJECT', `Tile "${tileKey}" is not an object.`);
      continue;
    }
    if (tile.tile_id !== tileKey) {
      addError(errors, file, 'TILE_ID_MISMATCH', `Tile key "${tileKey}" does not match tile_id "${tile.tile_id}".`);
    }
    if (!Array.isArray(tile.zones) || tile.zones.length === 0) {
      addError(errors, file, 'MISSING_TILE_ZONES', `Tile "${tileKey}" has missing or empty zones array.`);
      continue;
    }

    const zoneIdSet = new Set();
    for (const zone of tile.zones) {
      totalZones += 1;
      if (!zone || typeof zone.id !== 'string' || !zone.id) {
        addError(errors, file, 'INVALID_ZONE_ID', `Tile "${tileKey}" contains a zone without valid id.`);
        continue;
      }
      if (zoneIdSet.has(zone.id)) {
        addError(errors, file, 'DUPLICATE_ZONE_ID', `Tile "${tileKey}" has duplicate zone id "${zone.id}".`);
      }
      zoneIdSet.add(zone.id);

      if (zone.type !== 'street' && zone.type !== 'building') {
        addError(errors, file, 'INVALID_ZONE_TYPE', `Tile "${tileKey}:${zone.id}" has invalid type "${zone.type}".`);
      }
      if (!Array.isArray(zone.bbox_norm) || zone.bbox_norm.length !== 4) {
        addError(errors, file, 'INVALID_BBOX', `Tile "${tileKey}:${zone.id}" has invalid bbox_norm.`);
      }
      if (!Array.isArray(zone.center_norm) || zone.center_norm.length !== 2) {
        addError(errors, file, 'INVALID_CENTER', `Tile "${tileKey}:${zone.id}" has invalid center_norm.`);
      }
      if (!Array.isArray(zone.tile_edges)) {
        addError(errors, file, 'INVALID_TILE_EDGES', `Tile "${tileKey}:${zone.id}" missing tile_edges array.`);
      } else {
        for (const edgeDir of zone.tile_edges) {
          if (!DIRECTIONS.includes(edgeDir)) {
            addError(errors, file, 'INVALID_EDGE_DIR', `Tile "${tileKey}:${zone.id}" has invalid tile_edge "${edgeDir}".`);
          }
        }
      }
    }

    if (Array.isArray(tile.internal_connections)) {
      for (const conn of tile.internal_connections) {
        if (!zoneIdSet.has(conn.from) || !zoneIdSet.has(conn.to)) {
          addError(
            errors,
            file,
            'BROKEN_INTERNAL_CONNECTION',
            `Tile "${tileKey}" internal_connection (${conn.from} -> ${conn.to}) references unknown zone.`
          );
        }
      }
    }

    if (Array.isArray(tile.tile_edge_openings)) {
      for (const op of tile.tile_edge_openings) {
        if (!zoneIdSet.has(op.zone_id)) {
          addError(
            errors,
            file,
            'BROKEN_EDGE_OPENING',
            `Tile "${tileKey}" tile_edge_opening references unknown zone "${op.zone_id}".`
          );
        }
        if (!DIRECTIONS.includes(op.edge)) {
          addError(
            errors,
            file,
            'INVALID_EDGE_OPENING_DIR',
            `Tile "${tileKey}" tile_edge_opening has invalid edge "${op.edge}".`
          );
        }
      }
    }
  }

  if (totalZones !== DATA_EXPECTATIONS.TOTAL_ZONES) {
    addError(
      errors,
      file,
      'TOTAL_ZONES_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.TOTAL_ZONES} total zones across 18 tiles, found ${totalZones}.`
    );
  }

  return errors;
}

export function validateEquipmentDataset(data, errors = []) {
  const file = 'equipment_bp.json';
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    addError(errors, file, 'MISSING_EQUIPMENT_ITEMS', 'Missing or invalid top-level "items" array.');
    return errors;
  }

  if (data.items.length !== DATA_EXPECTATIONS.EQUIPMENT_TOTAL_TYPES) {
    addError(
      errors,
      file,
      'EQUIPMENT_TYPE_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.EQUIPMENT_TOTAL_TYPES} equipment types, found ${data.items.length}.`
    );
  }

  let totalCards = 0;
  let stdCount = 0;
  let startCount = 0;
  let vaultCount = 0;
  const seenIds = new Set();

  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || !item.id) {
      addError(errors, file, 'INVALID_EQUIPMENT_ID', 'Equipment item missing valid string id.');
      continue;
    }
    if (seenIds.has(item.id)) {
      addError(errors, file, 'DUPLICATE_EQUIPMENT_ID', `Duplicate equipment id "${item.id}".`);
    }
    seenIds.add(item.id);

    if (typeof item.name !== 'string' || !item.name) {
      addError(errors, file, 'MISSING_EQUIPMENT_NAME', `Equipment "${item.id}" missing name.`);
    }
    if (typeof item.slot_type !== 'string' || !item.slot_type) {
      addError(errors, file, 'MISSING_SLOT_TYPE', `Equipment "${item.id}" missing slot_type.`);
    }
    if (typeof item.card_back !== 'string' || !item.card_back) {
      addError(errors, file, 'MISSING_CARD_BACK', `Equipment "${item.id}" missing card_back.`);
    }
    if (typeof item.count !== 'number' || item.count <= 0) {
      addError(errors, file, 'INVALID_EQUIPMENT_COUNT', `Equipment "${item.id}" has invalid count: ${item.count}.`);
      continue;
    }

    const s = item.standard_count || 0;
    const g = item.starting_count || 0;
    const v = item.vault_count || 0;
    if (s + g + v !== item.count) {
      addError(
        errors,
        file,
        'EQUIPMENT_SUBCOUNT_MISMATCH',
        `Equipment "${item.id}" count (${item.count}) != standard(${s}) + starting(${g}) + vault(${v}).`
      );
    }

    totalCards += item.count;
    stdCount += s;
    startCount += g;
    vaultCount += v;
  }

  if (totalCards !== DATA_EXPECTATIONS.EQUIPMENT_TOTAL_CARDS) {
    addError(
      errors,
      file,
      'EQUIPMENT_TOTAL_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.EQUIPMENT_TOTAL_CARDS} total equipment cards, found ${totalCards}.`
    );
  }
  if (stdCount !== DATA_EXPECTATIONS.EQUIPMENT_STANDARD_COUNT) {
    addError(
      errors,
      file,
      'EQUIPMENT_STANDARD_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.EQUIPMENT_STANDARD_COUNT} standard red-back cards, found ${stdCount}.`
    );
  }
  if (startCount !== DATA_EXPECTATIONS.EQUIPMENT_STARTING_COUNT) {
    addError(
      errors,
      file,
      'EQUIPMENT_STARTING_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.EQUIPMENT_STARTING_COUNT} starting grey-back cards, found ${startCount}.`
    );
  }
  if (vaultCount !== DATA_EXPECTATIONS.EQUIPMENT_VAULT_COUNT) {
    addError(
      errors,
      file,
      'EQUIPMENT_VAULT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.EQUIPMENT_VAULT_COUNT} vault blue-back cards, found ${vaultCount}.`
    );
  }

  if (!data.deck_setup || !Array.isArray(data.deck_setup.starting_equipment_grey_back) || !Array.isArray(data.deck_setup.vault_artifacts_blue_back)) {
    addError(errors, file, 'MISSING_DECK_SETUP', 'Missing deck_setup.starting_equipment_grey_back or vault_artifacts_blue_back.');
  }

  return errors;
}

export function validateSpawnDataset(data, errors = []) {
  const file = 'spawn_bp.json';
  if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) {
    addError(errors, file, 'MISSING_SPAWN_CARDS', 'Missing or invalid top-level "cards" array.');
    return errors;
  }

  if (data.cards.length !== DATA_EXPECTATIONS.SPAWN_TOTAL_CARDS) {
    addError(
      errors,
      file,
      'SPAWN_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.SPAWN_TOTAL_CARDS} spawn cards, found ${data.cards.length}.`
    );
  }

  let standard = 0;
  let extra = 0;
  let necro = 0;
  let dbl = 0;
  const seenIds = new Set();

  for (const card of data.cards) {
    if (!card || (typeof card.id !== 'string' && typeof card.id !== 'number')) {
      addError(errors, file, 'INVALID_SPAWN_CARD_ID', 'Spawn card missing valid id.');
      continue;
    }
    const idStr = String(card.id);
    if (seenIds.has(idStr)) {
      addError(errors, file, 'DUPLICATE_SPAWN_CARD_ID', `Duplicate spawn card id "${idStr}".`);
    }
    seenIds.add(idStr);

    switch (card.card_type) {
      case 'SPAWN':
        standard += 1;
        break;
      case 'EXTRA_ACTIVATION':
        extra += 1;
        break;
      case 'NECROMANCER':
        necro += 1;
        break;
      case 'DOUBLE_SPAWN':
        dbl += 1;
        break;
      default:
        addError(errors, file, 'INVALID_SPAWN_CARD_TYPE', `Card "${idStr}" has invalid card_type "${card.card_type}".`);
    }

    if (!card.levels || typeof card.levels !== 'object') {
      addError(errors, file, 'MISSING_SPAWN_LEVELS', `Card "${idStr}" missing levels object.`);
    } else {
      for (const lvl of DANGER_LEVEL_ORDER) {
        const lower = lvl.toLowerCase();
        if (!(lower in card.levels) && !(lvl in card.levels)) {
          addError(errors, file, 'MISSING_SPAWN_TIER', `Card "${idStr}" missing danger level "${lower}".`);
        }
      }
    }
  }

  if (standard !== DATA_EXPECTATIONS.SPAWN_STANDARD_COUNT) {
    addError(errors, file, 'SPAWN_STANDARD_MISMATCH', `Expected ${DATA_EXPECTATIONS.SPAWN_STANDARD_COUNT} SPAWN cards, found ${standard}.`);
  }
  if (extra !== DATA_EXPECTATIONS.SPAWN_EXTRA_ACTIVATION_COUNT) {
    addError(errors, file, 'SPAWN_EXTRA_MISMATCH', `Expected ${DATA_EXPECTATIONS.SPAWN_EXTRA_ACTIVATION_COUNT} EXTRA_ACTIVATION cards, found ${extra}.`);
  }
  if (necro !== DATA_EXPECTATIONS.SPAWN_NECROMANCER_COUNT) {
    addError(errors, file, 'SPAWN_NECRO_MISMATCH', `Expected ${DATA_EXPECTATIONS.SPAWN_NECROMANCER_COUNT} NECROMANCER cards, found ${necro}.`);
  }
  if (dbl !== DATA_EXPECTATIONS.SPAWN_DOUBLE_SPAWN_COUNT) {
    addError(errors, file, 'SPAWN_DOUBLE_MISMATCH', `Expected ${DATA_EXPECTATIONS.SPAWN_DOUBLE_SPAWN_COUNT} DOUBLE_SPAWN cards, found ${dbl}.`);
  }

  return errors;
}

export function validateSurvivorsDataset(data, errors = []) {
  const file = 'survivors_bp.json';
  if (!data || typeof data !== 'object' || !Array.isArray(data.survivors) || !Array.isArray(data.custom_slots)) {
    addError(errors, file, 'MISSING_SURVIVORS_ROOT', 'Missing or invalid "survivors" or "custom_slots" array.');
    return errors;
  }

  if (data.survivors.length !== DATA_EXPECTATIONS.OFFICIAL_SURVIVOR_COUNT) {
    addError(
      errors,
      file,
      'OFFICIAL_SURVIVOR_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.OFFICIAL_SURVIVOR_COUNT} official survivors, found ${data.survivors.length}.`
    );
  }
  if (data.custom_slots.length !== DATA_EXPECTATIONS.CUSTOM_SURVIVOR_SLOT_COUNT) {
    addError(
      errors,
      file,
      'CUSTOM_SLOT_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.CUSTOM_SURVIVOR_SLOT_COUNT} custom survivor slots, found ${data.custom_slots.length}.`
    );
  }

  const seenIds = new Set();
  const allEntries = [...data.survivors, ...data.custom_slots];
  for (const s of allEntries) {
    if (!s || typeof s.id !== 'string' || !s.id) {
      addError(errors, file, 'INVALID_SURVIVOR_ID', 'Survivor entry missing valid string id.');
      continue;
    }
    if (seenIds.has(s.id)) {
      addError(errors, file, 'DUPLICATE_SURVIVOR_ID', `Duplicate survivor id "${s.id}".`);
    }
    seenIds.add(s.id);

    if (!s.skills || typeof s.skills !== 'object') {
      addError(errors, file, 'MISSING_SURVIVOR_SKILLS', `Survivor "${s.id}" missing skills object.`);
    } else {
      for (const tier of ['blue', 'yellow', 'orange', 'red']) {
        if (!Array.isArray(s.skills[tier])) {
          addError(errors, file, 'INVALID_SKILL_TIER', `Survivor "${s.id}" skills.${tier} must be an array.`);
        }
      }
    }
  }

  if (!data.defaults || data.defaults.max_wounds !== 3 || data.defaults.max_slots !== 8) {
    addError(errors, file, 'INVALID_SURVIVOR_DEFAULTS', 'Survivor defaults must specify max_wounds=3 and max_slots=8.');
  }

  return errors;
}

export function validateQuestsDataset(questsData, tilesData, equipmentData, errors = []) {
  const file = 'fantasy_quests.json';
  if (!questsData || typeof questsData !== 'object' || !Array.isArray(questsData.quests)) {
    addError(errors, file, 'MISSING_QUESTS_ARRAY', 'Missing or invalid top-level "quests" array.');
    return errors;
  }

  if (questsData.quests.length !== DATA_EXPECTATIONS.QUEST_COUNT) {
    addError(
      errors,
      file,
      'QUEST_COUNT_MISMATCH',
      `Expected ${DATA_EXPECTATIONS.QUEST_COUNT} quests (quest_00..quest_10), found ${questsData.quests.length}.`
    );
  }

  const tileMap = tilesData?.tiles || {};
  const equipIds = new Set((equipmentData?.items || []).map((it) => it.id));
  const seenQuestIds = new Set();

  for (const q of questsData.quests) {
    if (!q || typeof q.quest_id !== 'string' || !q.quest_id) {
      addError(errors, file, 'INVALID_QUEST_ID', 'Quest entry missing valid quest_id.');
      continue;
    }
    if (seenQuestIds.has(q.quest_id)) {
      addError(errors, file, 'DUPLICATE_QUEST_ID', `Duplicate quest_id "${q.quest_id}".`);
    }
    seenQuestIds.add(q.quest_id);

    if (!Array.isArray(q.tiles) || q.tiles.length === 0) {
      addError(errors, file, 'MISSING_QUEST_TILES', `Quest "${q.quest_id}" missing tiles array.`);
      continue;
    }

    const validGlobalZones = new Set();
    const placedGrid = new Set();

    for (const tp of q.tiles) {
      const tileDef = tileMap[tp.tile_id];
      if (!tileDef) {
        addError(errors, file, 'UNKNOWN_TILE_REF', `Quest "${q.quest_id}" references unknown tile_id "${tp.tile_id}".`);
        continue;
      }
      if (!VALID_ROTATIONS.includes(tp.rotation_deg)) {
        addError(errors, file, 'INVALID_ROTATION', `Quest "${q.quest_id}" tile "${tp.tile_id}" has invalid rotation_deg ${tp.rotation_deg}.`);
      }
      const gridKey = `${tp.col},${tp.row}`;
      if (placedGrid.has(gridKey)) {
        addError(errors, file, 'OVERLAPPING_TILE_COORD', `Quest "${q.quest_id}" has overlapping tiles at (${gridKey}).`);
      }
      placedGrid.add(gridKey);

      for (const z of tileDef.zones || []) {
        validGlobalZones.add(`${tp.tile_id}:${z.id}`);
      }
    }

    const checkZoneRef = (ref, context) => {
      if (!ref || typeof ref.global_zone_id !== 'string' || !validGlobalZones.has(ref.global_zone_id)) {
        addError(
          errors,
          file,
          'INVALID_ZONE_REF',
          `Quest "${q.quest_id}" ${context} references invalid zone "${ref?.global_zone_id}".`
        );
      }
    };

    checkZoneRef(q.player_start_zone, 'player_start_zone');
    if (q.exit_zone !== null && q.exit_zone !== undefined) {
      checkZoneRef(q.exit_zone, 'exit_zone');
    }

    for (const door of q.doors || []) {
      checkZoneRef(door.zone_a, `door ${door.door_id} zone_a`);
      checkZoneRef(door.zone_b, `door ${door.door_id} zone_b`);
      if (door.zone_a?.global_zone_id && door.zone_a.global_zone_id === door.zone_b?.global_zone_id) {
        addError(errors, file, 'SELF_LOOP_DOOR', `Quest "${q.quest_id}" door "${door.door_id}" connects zone to itself.`);
      }
    }

    for (const sp of q.spawn_zones || []) {
      checkZoneRef(sp, `spawn_zone ${sp.spawn_id}`);
    }

    for (const iz of q.initial_zombies || []) {
      checkZoneRef(iz, `initial_zombie ${iz.tag || iz.zombie_type}`);
    }

    for (const obj of q.objectives?.tokens || []) {
      checkZoneRef(obj, `objective ${obj.objective_id}`);
    }

    for (const v of q.vaults || []) {
      for (const vd of v.doors || []) {
        checkZoneRef(vd, `vault(${v.vault_color}) door`);
      }
      for (const cc of v.custom_contents || []) {
        if (cc.type === 'equipment_card' && equipIds.size > 0 && !equipIds.has(cc.equipment_id)) {
          addError(
            errors,
            file,
            'UNKNOWN_VAULT_EQUIP',
            `Quest "${q.quest_id}" vault custom_contents references unknown equipment "${cc.equipment_id}".`
          );
        }
      }
    }
  }

  return errors;
}

/**
 * Validate all 5 Fantasy datasets together.
 * @param {{ tiles: any, equipment: any, spawn: any, survivors: any, quests: any }} datasets
 * @returns {{ valid: boolean, errors: Array<{ file: string, code: string, message: string }> }}
 */
export function validateAllDatasets(datasets) {
  const errors = [];
  if (!datasets || typeof datasets !== 'object') {
    addError(errors, 'datasets', 'MISSING_DATASETS', 'Datasets bundle is null or not an object.');
    return { valid: false, errors };
  }

  if (Array.isArray(datasets._load_errors) && datasets._load_errors.length > 0) {
    for (const err of datasets._load_errors) {
      errors.push(err);
    }
    return { valid: false, errors };
  }

  validateTilesDataset(datasets.tiles, errors);
  validateEquipmentDataset(datasets.equipment, errors);
  validateSpawnDataset(datasets.spawn, errors);
  validateSurvivorsDataset(datasets.survivors, errors);
  validateQuestsDataset(datasets.quests, datasets.tiles, datasets.equipment, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * M1-6 Part A4: Strict Reverse Data-to-Code Hook Audit.
 * Verifies every non-empty equipment special_effect_hook, every quest special_rules[].rule_id,
 * and every quest win_conditions.conditions[].type is registered in the authoritative registries.
 * @param {{ equipment: any, quests: any }} datasets
 * @returns {{ valid: boolean, errors: Array<{ file: string, code: string, message: string }>, summary: object }}
 */
export function auditStrictHookRegistries(datasets) {
  const errors = [];
  const equipReg = new Set(EQUIPMENT_HOOK_REGISTRY);
  const questRuleReg = new Set(QUEST_RULE_REGISTRY);
  const winCondReg = new Set(QUEST_WIN_CONDITION_REGISTRY);

  const auditedEquipHooks = new Set();
  const auditedQuestRules = new Set();
  const auditedWinConds = new Set();

  for (const item of datasets?.equipment?.items || []) {
    const hook = item?.special_effect_hook;
    if (typeof hook === 'string' && hook.trim().length > 0) {
      auditedEquipHooks.add(hook);
      if (!equipReg.has(hook)) {
        addError(
          errors,
          'equipment_bp.json',
          'UNREGISTERED_EQUIPMENT_HOOK',
          `Equipment "${item.id}" declares unregistered special_effect_hook "${hook}".`
        );
      }
    }
  }

  for (const quest of datasets?.quests?.quests || []) {
    for (const rule of quest?.special_rules || []) {
      const ruleId = rule?.rule_id;
      if (typeof ruleId === 'string' && ruleId.trim().length > 0) {
        auditedQuestRules.add(ruleId);
        if (!questRuleReg.has(ruleId)) {
          addError(
            errors,
            'fantasy_quests.json',
            'UNREGISTERED_QUEST_RULE',
            `Quest "${quest.quest_id}" declares unregistered special_rule "${ruleId}".`
          );
        }
      }
    }

    const wcs = Array.isArray(quest?.win_conditions)
      ? quest.win_conditions
      : (quest?.win_conditions?.conditions || []);
    for (const wc of wcs) {
      const wcType = wc?.type;
      if (typeof wcType === 'string' && wcType.trim().length > 0) {
        auditedWinConds.add(wcType);
        if (!winCondReg.has(wcType)) {
          addError(
            errors,
            'fantasy_quests.json',
            'UNREGISTERED_WIN_CONDITION',
            `Quest "${quest.quest_id}" declares unregistered win_condition type "${wcType}".`
          );
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      equipment_hooks_audited: auditedEquipHooks.size,
      equipment_hooks_registered: equipReg.size,
      quest_rules_audited: auditedQuestRules.size,
      quest_rules_registered: questRuleReg.size,
      win_conditions_audited: auditedWinConds.size,
      win_conditions_registered: winCondReg.size,
    },
  };
}

/**
 * DataLoader.js — Node.js Filesystem Loader for the 5 Fantasy JSON Datasets
 * NOTE: This is the ONLY file in src/core/ permitted to import node:* modules.
 */

import fs from 'node:fs';
import path from 'node:path';

export const DATASET_FILES = Object.freeze({
  tiles: 'zombicide_bp_tiles.json',
  equipment: 'equipment_bp.json',
  spawn: 'spawn_bp.json',
  survivors: 'survivors_bp.json',
  quests: 'fantasy_quests.json',
});

/**
 * Synchronously load all 5 Fantasy JSON files from a directory.
 * Never swallows missing/corrupt files silently: records structured _load_errors
 * so GameEngine.boot() cleanly enters APP_ERROR.
 * @param {string} dataDir
 * @returns {{ tiles: any, equipment: any, spawn: any, survivors: any, quests: any, _load_errors: Array<{ file: string, code: string, message: string }> }}
 */
export function loadDatasetsFromDir(dataDir) {
  const result = {
    tiles: null,
    equipment: null,
    spawn: null,
    survivors: null,
    quests: null,
    _load_errors: [],
  };

  for (const [key, filename] of Object.entries(DATASET_FILES)) {
    const fullPath = path.join(dataDir, filename);
    if (!fs.existsSync(fullPath)) {
      result._load_errors.push({
        file: filename,
        code: 'FILE_NOT_FOUND',
        message: `Required dataset file not found: ${fullPath}`,
      });
      continue;
    }
    try {
      const raw = fs.readFileSync(fullPath, 'utf8');
      result[key] = JSON.parse(raw);
    } catch (err) {
      result._load_errors.push({
        file: filename,
        code: 'JSON_PARSE_ERROR',
        message: `Failed to parse ${filename}: ${err.message}`,
      });
    }
  }

  return result;
}

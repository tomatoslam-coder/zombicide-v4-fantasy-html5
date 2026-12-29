/**
 * Zombicide: Black Plague (V4 Fantasy) — Browser Persistence & JSON Backup Adapter (M2-1)
 *
 * Pure browser storage adapter with ZERO game logic.
 * - Persists `GameEngine.exportSavePayload()` snapshots in `localStorage` under `zombicide_fantasy_autosave`.
 * - Provides `.json` file export/import to guard against browser storage eviction.
 * - Fails loudly on QuotaExceededError, corrupted JSON, or missing state envelope.
 */

export const STORAGE_PREFIX = 'zombicide_fantasy_';
export const STORAGE_KEY = `${STORAGE_PREFIX}autosave`;

function getStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

function validatePayloadEnvelope(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('存檔格式無效：必須為 JSON 物件 / Save payload must be a JSON object.');
  }
  if (!payload.schema_version || typeof payload.schema_version !== 'string') {
    throw new Error('存檔損毀：缺少 schema_version 欄位 / Corrupted save: missing schema_version.');
  }
  if (!payload.state || typeof payload.state !== 'object') {
    throw new Error('存檔損毀：缺少 state 欄位 / Corrupted save: missing state.');
  }
  return payload;
}

function formatSavedTimestamp(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function save(payload) {
  validatePayloadEnvelope(payload);
  let serialized;
  try {
    serialized = JSON.stringify(payload);
  } catch (err) {
    throw new Error(`存檔序列化失敗 / Failed to serialize save payload: ${err.message}`);
  }

  const storage = getStorage();
  if (!storage) {
    throw new Error('瀏覽器不支援 localStorage / localStorage is unavailable.');
  }

  try {
    storage.setItem(STORAGE_KEY, serialized);
  } catch (err) {
    if (
      err &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22)
    ) {
      throw new Error(
        '瀏覽器儲存空間已滿 (QuotaExceededError)，請改用「匯出存檔 (.json)」備份進度。'
      );
    }
    throw new Error(`無法寫入瀏覽器存檔 / Failed to write localStorage: ${err?.message || err}`);
  }
}

export function load() {
  const storage = getStorage();
  if (!storage) return null;
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (err) {
    throw new Error(`無法讀取瀏覽器存檔 / Failed to read localStorage: ${err?.message || err}`);
  }
  if (!raw) return null;
  return parseUploadedJson(raw);
}

export function hasSave() {
  try {
    return getSaveMetadata() !== null;
  } catch {
    return false;
  }
}

export function getSaveMetadata() {
  try {
    const storage = getStorage();
    if (!storage) return null;
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    validatePayloadEnvelope(parsed);
    const qid = parsed.state?.quest_id || 'quest_00';
    const title = parsed.state?.quest_title || qid;
    const round = parsed.state?.round_number ?? 1;
    const stamp = formatSavedTimestamp(parsed.saved_at);
    const label = stamp ? `${title} · R${round} · ${stamp}` : `${title} · R${round}`;
    return {
      quest_id: qid,
      quest_title: title,
      round_number: round,
      current_phase: parsed.state?.current_phase || '',
      saved_at: parsed.saved_at || '',
      formatted_label: label,
    };
  } catch {
    return null;
  }
}

export function clearSave() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch (err) {
    throw new Error(`無法清除存檔 / Failed to clear localStorage: ${err?.message || err}`);
  }
}

export function downloadJsonBackup(payload) {
  validatePayloadEnvelope(payload);
  const qid = String(payload.state?.quest_id || 'quest_00');
  const round = payload.state?.round_number ?? 1;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `zombicide_fantasy_${qid}_R${round}_${stamp}.json`;

  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}

export function parseUploadedJson(fileText) {
  if (typeof fileText !== 'string' || !fileText.trim()) {
    throw new Error('存檔檔案為空 / Uploaded save file is empty.');
  }
  let parsed;
  try {
    parsed = JSON.parse(fileText);
  } catch (err) {
    throw new Error(`JSON 解析失敗 / Invalid JSON save file: ${err.message}`);
  }
  return validatePayloadEnvelope(parsed);
}

export const SaveManager = Object.freeze({
  STORAGE_PREFIX,
  STORAGE_KEY,
  save,
  load,
  hasSave,
  getSaveMetadata,
  clearSave,
  downloadJsonBackup,
  parseUploadedJson,
});

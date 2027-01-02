/**
 * Zombicide: Black Plague (V4 Fantasy) — Main UI Application & Core Adapter (M2-1)
 *
 * Strictly Dumb UI Controller:
 *  - Zero rule calculations, zero S1 vehicle/car logic.
 *  - All 7 Fantasy Core API alignments implemented cleanly without touching src/core/*.js:
 *      1. startQuest (replaces startMission)
 *      2. getQuestList (replaces getMissionList)
 *      3. advanceZombiesPhase (replaces advanceZombiesPhaseToEnd)
 *      4. popInterrupt / resolvePendingInput (replaces acknowledgeInterrupt)
 *      5. No resolveBuildingSpawn (OPEN_DOOR resolves building spawn automatically)
 *      6. engine.on / engine.off (replaces getRegisteredEvents / destroy)
 *      7. Full wiring to getQuestProgress(), getCombatPreview(), getAvailableActions(), getSurvivorDashboard()
 *  - Exports FantasyUiAdapter for headless Node.js smoke tests and auto-mounts in Browser.
 */

import { ACTION_TYPES, EVENTS, PENDING_INPUT_TYPES, PHASES } from '../core/Constants.js';
import { GameEngine } from '../core/GameEngine.js';
import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';
import { BrowserDataLoader } from './BrowserDataLoader.js';
import { MapRenderer } from './MapRenderer.js';
import { ModalController } from './ModalController.js';
import { SaveManager } from './SaveManager.js';
import { SidebarRenderer, resolveEnchantmentCards } from './SidebarRenderer.js';
import {
  DANGER_ZH,
  DIFFICULTY_ZH,
  QUEST_ZH_TITLES,
  ZOMBIE_ZH,
  formatZoneLabelZh,
  getCardNameZh,
  getSkillZh,
} from './SkillDictionary.js';
import { VfxController } from './VfxController.js';

const PHASE_ZH_SHORT = Object.freeze({
  [PHASES.F_STATE_00_SETUP]: '起始配置',
  [PHASES.F_STATE_01_ROUND_START]: '回合開始',
  [PHASES.F_STATE_02_PLAYERS_PHASE]: '玩家階段',
  [PHASES.ACT_LOOP]: '行動中',
  [PHASES.SURVIVOR_ACT_END]: '行動結束',
  [PHASES.F_STATE_03A_ZOMBIE_ACT_1]: '喪屍行動',
  [PHASES.F_STATE_03B_RUNNER_ACT_2]: '奔跑者二動',
  [PHASES.F_STATE_03C_ZOMBIE_SPAWN]: '喪屍生成',
  [PHASES.F_STATE_04_END_PHASE]: '結束階段',
  [PHASES.F_STATE_99_GAME_OVER]: '遊戲結束',
});

const PENDING_ZH_SHORT = Object.freeze({
  [PENDING_INPUT_TYPES.START_EQUIP_ALLOC]: '分配起始裝備',
  [PENDING_INPUT_TYPES.LEVEL_UP_CHOICE]: '升級選技',
  [PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE]: '伏擊重抽抉擇',
  [PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE]: '背包已滿處置',
  [PENDING_INPUT_TYPES.WOUND_ALLOC]: '分配傷害',
  [PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE]: '攻擊目標抉擇',
  [PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE]: '護甲防禦選擇',
  [PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE]: '開門房間排序',
  [PENDING_INPUT_TYPES.PATH_CHOICE]: '喪屍路徑抉擇',
  [PENDING_INPUT_TYPES.SPLIT_CHOICE]: '喪屍分裂分配',
  [PENDING_INPUT_TYPES.NECRO_REMOVE]: '移除生怪點',
});

const SPELL_ZH_SHORT = Object.freeze({
  healing: '治癒術',
  invisibility: '隱身術',
  repulse: '擊退術',
  speed: '加速術',
});

function svNameZh(id, snap) {
  if (!id) return '倖存者';
  return snap?.survivors?.[id]?.name || String(id).replace(/^./, (c) => c.toUpperCase());
}

/**
 * M2-6: Reads removable spawn token IDs from NECRO_REMOVE pending payload,
 * supporting both legacy `removable_token_ids` and CombatEngine's `available_spawn_tokens`.
 */
export function getRemovableSpawnTokenIds(pPayload) {
  if (Array.isArray(pPayload?.removable_token_ids)) {
    return pPayload.removable_token_ids.filter(Boolean);
  }
  return (pPayload?.available_spawn_tokens || [])
    .map((t) => (typeof t === 'string' ? t : t?.token_id || t?.id))
    .filter(Boolean);
}

/**
 * Pure Traditional Chinese EventBus log formatter.
 * Zero raw JSON, zero English event codes, zero internal zone/door/condition IDs.
 */
export function formatEventLogZh(evName, payload = {}, snap = null) {
  const p = payload || {};
  const sv = svNameZh(p.survivor_id, snap);
  const zType = ZOMBIE_ZH[p.zombie_type] || '喪屍';
  const zoneLabel = p.zone_id || p.target_zone_id || p.to_zone_id
    ? formatZoneLabelZh(p.zone_id || p.target_zone_id || p.to_zone_id, snap)
    : '區域';

  switch (evName) {
    case EVENTS.APP_BOOT_READY:
      return '遊戲資料載入完成';
    case EVENTS.APP_BOOT_ERROR:
      return '遊戲資料載入失敗';
    case EVENTS.QUEST_SETUP_STARTED:
      return `開始配置任務「${QUEST_ZH_TITLES[p.quest_id] || '黑死病任務'}」`;
    case EVENTS.QUEST_SETUP_COMPLETED:
      return `任務「${QUEST_ZH_TITLES[p.quest_id] || '黑死病任務'}」準備就緒`;
    case EVENTS.PHASE_CHANGED:
      return `進入${PHASE_ZH_SHORT[p.to || p.to_phase || p.phase] || '新階段'}`;
    case EVENTS.SURVIVOR_ACTIVATED:
      return `${sv} 開始行動`;
    case EVENTS.SURVIVOR_ACTIVATION_ENDED:
      return `${sv} 結束行動`;
    case EVENTS.SURVIVOR_MOVED:
      return `${sv} 移動至${zoneLabel}`;
    case EVENTS.DOOR_OPENED: {
      const rolls = Array.isArray(p.rolls) ? p.rolls : [];
      if (rolls.length > 0) {
        const accTxt = p.accuracy != null ? `（需 ${p.accuracy}+）` : '';
        const noiseTxt = p.noise_added ? '，已增加噪音' : '';
        return `${sv} 擲出 [${rolls.join(', ')}]${accTxt}成功開啟房門${noiseTxt}`;
      }
      return `${sv} 成功開啟房門${p.noise_added ? '（已增加噪音）' : ''}`;
    }
    case EVENTS.DOOR_OPEN_FAILED: {
      const rolls = Array.isArray(p.rolls) ? p.rolls : [];
      const accTxt = p.accuracy != null ? `（需 ${p.accuracy}+）` : '';
      const noiseTxt = p.noise_added ? '，已增加噪音' : '';
      return `${sv} 擲出 [${rolls.join(', ')}]${accTxt}開門失敗${noiseTxt}`;
    }
    case EVENTS.BUILDING_REVEALED:
      return `建築已揭露（共 ${(p.room_zone_ids || []).length || 1} 房）`;
    case EVENTS.SEARCH_RESOLVED: {
      const drawn = (p.drawn_cards || []).map((c) => getCardNameZh(c)).filter(Boolean);
      const aaahh = p.aaahh_triggered ? '，並觸發伏擊' : '';
      return drawn.length > 0
        ? `${sv} 搜索獲得 ${drawn.join('、')}${aaahh}`
        : `${sv} 完成搜索${aaahh}`;
    }
    case EVENTS.COMBAT_ATTACK_RESOLVED:
      return `${sv} 發動攻擊，命中 ${p.hits ?? 0} 次`;
    case EVENTS.ENCHANTMENT_CAST:
      return `${sv} 施放${SPELL_ZH_SHORT[String(p.spell_id || p.card_id || '').toLowerCase()] || '附魔法術'}`;
    case EVENTS.ARMOR_ROLL_RESOLVED: {
      const blocked =
        p.hit_count != null && p.unblocked_hits != null
          ? Math.max(0, (p.hit_count || 0) - (p.unblocked_hits || 0))
          : (p.blocked_wounds ?? 0);
      const rollsTxt = Array.isArray(p.rolls) && p.rolls.length > 0 ? ` · 骰出 [${p.rolls.join(', ')}]` : '';
      const saveTxt = p.save_target ? ` ${p.save_target}+` : '';
      return `🛡 ${sv} 護甲${saveTxt}${rollsTxt} · 格擋 ${blocked} 傷`;
    }
    case EVENTS.SURVIVOR_LEVELED_UP: {
      const tierZh = DANGER_ZH[String(p.new_level || p.tier || 'YELLOW').toLowerCase()] || '黃';
      return `${sv} 升至${tierZh}級`;
    }
    case EVENTS.DRAGON_BILE_PLACED:
      return `${sv} 於${zoneLabel}灑下龍膽油`;
    case EVENTS.DRAGON_FIRE_IGNITED:
      return `龍火爆燃，消滅 ${(p.killed_zombies || []).length} 隻目標`;
    case EVENTS.COMBAT_FRIENDLY_FIRE:
      return `⚠ 遠程射偏波及友軍（${p.misses ?? 1} 發）`;
    case EVENTS.WEAPON_RELOADED:
      return `${sv} 重新裝填武器`;
    case EVENTS.OBJECTIVE_TAKEN:
    case EVENTS.QUEST_OBJECTIVE_TAKEN:
      return `${sv} 拾取任務目標`;
    case EVENTS.QUEST_DOOR_UNLOCKED:
      return '任務門已解鎖';
    case EVENTS.QUEST_VAULT_UNLOCKED:
      return '密室門已解鎖';
    case EVENTS.QUEST_SPECIAL_RULE_TRIGGERED:
      return '觸發任務特殊規則';
    case EVENTS.SURVIVOR_ESCAPED:
      return `${sv} 成功撤離`;
    case EVENTS.PENDING_INPUT_OPENED:
      return `等待決策：${PENDING_ZH_SHORT[p.type] || '玩家選擇'}`;
    case EVENTS.PENDING_INPUT_RESOLVED:
      return `已完成決策：${PENDING_ZH_SHORT[p.type] || '玩家選擇'}`;
    case EVENTS.ZOMBIE_MOVED:
      return `${zType} 移動至${formatZoneLabelZh(p.to_zone_id, snap)}`;
    case EVENTS.ZOMBIE_KILLED:
      return `${sv} 擊殺 ${zType}`;
    case EVENTS.ZOMBIE_ATTACKED:
      return `${zType} 發動攻擊`;
    case EVENTS.ZOMBIE_SPAWNED:
      return `${zoneLabel}生成 ${zType} ×1`;
    case EVENTS.ZOMBIE_EXTRA_ACTIVATION:
      return `⚡ ${zType} 獲得額外行動`;
    case EVENTS.ZOMBIE_POOL_EXHAUSTED:
      return `⚡ ${zType} 模型耗盡，觸發額外行動`;
    case EVENTS.NECRO_SPAWNED:
      return `死靈法師現身於${zoneLabel}`;
    case EVENTS.NECRO_ESCAPED:
      return '死靈法師逃離戰場';
    case EVENTS.SPAWN_TOKEN_ADDED:
      return '地圖新增生怪點';
    case EVENTS.SPAWN_TOKEN_REMOVED:
      return '已移除 1 枚生怪點';
    case EVENTS.SKILL_TRIGGERED:
      return `${sv} 發動技能「${getSkillZh(p.skill_id).zhName}」`;
    case EVENTS.SURVIVOR_DIED:
      return `${sv} 陣亡`;
    case EVENTS.GAME_VICTORY:
      return '任務勝利完成';
    case EVENTS.GAME_DEFEAT:
      return '任務失敗';
    case EVENTS.ACTION_REJECTED:
      return '此行動目前無法執行';
    default:
      return '遊戲狀態已更新';
  }
}

/**
 * Headless-safe Fantasy UI Adapter wrapping GameEngine.
 * Uses strictly official GameEngine public intents, read-only queries, and engine.on / engine.off.
 */
export class FantasyUiAdapter {
  constructor(engine = null) {
    this.engine = engine || new GameEngine();
    this._unsubs = [];
    this.eventLog = [];
  }

  subscribeAll(onEvent = null) {
    this.unsubscribeAll();
    const trackedEvents = [
      EVENTS.APP_BOOT_READY,
      EVENTS.APP_BOOT_ERROR,
      EVENTS.QUEST_SETUP_STARTED,
      EVENTS.QUEST_SETUP_COMPLETED,
      EVENTS.PHASE_CHANGED,
      EVENTS.SURVIVOR_ACTIVATED,
      EVENTS.SURVIVOR_ACTIVATION_ENDED,
      EVENTS.SURVIVOR_MOVED,
      EVENTS.DOOR_OPENED,
      EVENTS.DOOR_OPEN_FAILED,
      EVENTS.BUILDING_REVEALED,
      EVENTS.SEARCH_RESOLVED,
      EVENTS.COMBAT_ATTACK_RESOLVED,
      EVENTS.COMBAT_FRIENDLY_FIRE,
      EVENTS.ENCHANTMENT_CAST,
      EVENTS.ARMOR_ROLL_RESOLVED,
      EVENTS.SURVIVOR_LEVELED_UP,
      EVENTS.DRAGON_BILE_PLACED,
      EVENTS.DRAGON_FIRE_IGNITED,
      EVENTS.WEAPON_RELOADED,
      EVENTS.OBJECTIVE_TAKEN,
      EVENTS.QUEST_OBJECTIVE_TAKEN,
      EVENTS.QUEST_DOOR_UNLOCKED,
      EVENTS.QUEST_VAULT_UNLOCKED,
      EVENTS.QUEST_SPECIAL_RULE_TRIGGERED,
      EVENTS.SURVIVOR_ESCAPED,
      EVENTS.PENDING_INPUT_OPENED,
      EVENTS.PENDING_INPUT_RESOLVED,
      EVENTS.ZOMBIE_MOVED,
      EVENTS.ZOMBIE_KILLED,
      EVENTS.ZOMBIE_ATTACKED,
      EVENTS.ZOMBIE_SPAWNED,
      EVENTS.ZOMBIE_EXTRA_ACTIVATION,
      EVENTS.ZOMBIE_POOL_EXHAUSTED,
      EVENTS.NECRO_SPAWNED,
      EVENTS.NECRO_ESCAPED,
      EVENTS.SPAWN_TOKEN_ADDED,
      EVENTS.SPAWN_TOKEN_REMOVED,
      EVENTS.SKILL_TRIGGERED,
      EVENTS.SURVIVOR_DIED,
      EVENTS.GAME_VICTORY,
      EVENTS.GAME_DEFEAT,
      EVENTS.ACTION_REJECTED,
    ].filter(Boolean);
    for (const evName of trackedEvents) {
      const handler = (payload) => {
        const entry = { event: evName, payload, ts: Date.now() };
        this.eventLog.push(entry);
        if (this.eventLog.length > 200) this.eventLog.shift();
        onEvent?.(evName, payload);
      };
      this.engine.on(evName, handler);
      this._unsubs.push(() => this.engine.off(evName, handler));
    }
  }

  unsubscribeAll() {
    while (this._unsubs.length > 0) {
      const unsub = this._unsubs.pop();
      unsub();
    }
  }

  boot(datasets) {
    return this.engine.boot(datasets);
  }

  getQuestList() {
    return this.engine.getQuestList();
  }

  getSurvivorRoster() {
    return this.engine.getSurvivorRoster();
  }

  startQuest(questId, survivorIds, opts = {}) {
    return this.engine.startQuest(questId, survivorIds, opts);
  }

  resolvePendingInput(response) {
    return this.engine.resolvePendingInput(response);
  }

  popInterrupt() {
    return this.engine.popInterrupt();
  }

  activateSurvivor(survivorId) {
    return this.engine.activateSurvivor(survivorId);
  }

  performAction(intent) {
    return this.engine.performAction(intent);
  }

  endSurvivorActivation() {
    return this.engine.endSurvivorActivation();
  }

  advanceZombiesPhase(opts = {}) {
    return this.engine.advanceZombiesPhase(opts);
  }

  advanceEndPhase() {
    return this.engine.advanceEndPhase();
  }

  exportSavePayload() {
    return this.engine.exportSavePayload();
  }

  loadFromSavePayload(payload) {
    return this.engine.loadFromSavePayload(payload);
  }

  getSnapshot() {
    return this.engine.getSnapshot();
  }

  getQuestProgress() {
    return this.engine.getQuestProgress();
  }

  getAvailableActions(survivorId) {
    return this.engine.getAvailableActions(survivorId);
  }

  getCombatPreview(survivorId, opts = {}) {
    return this.engine.getCombatPreview(survivorId, opts);
  }

  getSurvivorDashboard(survivorId) {
    return this.engine.getSurvivorDashboard(survivorId);
  }

  getSurvivorSkillState(survivorId) {
    return this.engine.getSurvivorSkillState(survivorId);
  }

  getSkillCatalog() {
    return this.engine.getSkillCatalog();
  }

  getLegalMoves(zoneId) {
    return this.engine.getLegalMoves(zoneId);
  }

  getVisibleZones(zoneId) {
    return this.engine.getVisibleZones(zoneId);
  }
}

/**
 * M2-7: Events that immediately invalidate the pure-move Undo stack
 * (any dice roll, card draw/reveal, objective flip/take, activation end, phase change, or game over).
 */
export const UNDO_INVALIDATING_EVENTS = Object.freeze(
  new Set([
    EVENTS.COMBAT_ATTACK_RESOLVED,
    EVENTS.COMBAT_FRIENDLY_FIRE,
    EVENTS.DOOR_OPENED,
    EVENTS.DOOR_OPEN_FAILED,
    EVENTS.BUILDING_REVEALED,
    EVENTS.ARMOR_ROLL_RESOLVED,
    EVENTS.SEARCH_RESOLVED,
    EVENTS.OBJECTIVE_TAKEN,
    EVENTS.QUEST_OBJECTIVE_TAKEN,
    EVENTS.ZOMBIE_SPAWNED,
    EVENTS.NECRO_SPAWNED,
    EVENTS.ZOMBIE_EXTRA_ACTIVATION,
    EVENTS.ZOMBIE_POOL_EXHAUSTED,
    EVENTS.DRAGON_FIRE_IGNITED,
    EVENTS.SURVIVOR_ACTIVATION_ENDED,
    EVENTS.SURVIVOR_DIED,
    EVENTS.SURVIVOR_ESCAPED,
    EVENTS.PHASE_CHANGED,
    EVENTS.PHASE_ROUND_STARTED,
    EVENTS.PHASE_END_RESOLVED,
    EVENTS.PENDING_INPUT_OPENED,
    EVENTS.GAME_OVER,
    EVENTS.GAME_VICTORY,
    EVENTS.GAME_DEFEAT,
  ].filter(Boolean))
);

/**
 * M2-7: Pure-Move-Only Undo Stack built strictly on engine.exportSavePayload() / loadFromSavePayload().
 */
export class MoveUndoController {
  constructor(adapter) {
    this.adapter = adapter;
    this.stack = [];
  }

  canUndo() {
    return this.stack.length > 0;
  }

  depth() {
    return this.stack.length;
  }

  clear() {
    this.stack.length = 0;
  }

  recordBeforeMove() {
    const payload = this.adapter.exportSavePayload();
    this.stack.push(payload);
    if (this.stack.length > 20) this.stack.shift();
    return payload;
  }

  performPureMove(targetZoneId) {
    this.recordBeforeMove();
    try {
      return this.adapter.performAction({
        type: ACTION_TYPES.MOVE,
        target_zone_id: targetZoneId,
      });
    } catch (err) {
      this.stack.pop();
      throw err;
    }
  }

  undo() {
    if (this.stack.length === 0) return false;
    const prevPayload = this.stack.pop();
    this.adapter.loadFromSavePayload(prevPayload);
    return true;
  }

  handleEvent(evName) {
    if (UNDO_INVALIDATING_EVENTS.has(evName)) {
      this.clear();
      return true;
    }
    return false;
  }
}

/**
 * Pure Dumb-UI candidate builder for all parameterized actions and active skills (M2-4).
 * Reads exclusively from GameEngine read-only plugs (getSnapshot, getLegalMoves, getVisibleZones).
 */
export function buildActionIntentCandidates(adapter, actionType, survivorId) {
  const snap = adapter.getSnapshot();
  const sv = snap.survivors?.[survivorId];
  if (!sv) return {};

  const aliveZombiesIn = (zId) =>
    Object.values(snap.zombies || {}).some((z) => z.is_alive && z.zone_id === zId);

  const bfsZones = (startZone, minDepth, maxDepth) => {
    const visited = new Set([startZone]);
    const queue = [[startZone, 0]];
    const found = [];
    while (queue.length > 0) {
      const [cur, depth] = queue.shift();
      if (depth >= maxDepth) continue;
      for (const next of adapter.getLegalMoves(cur) || []) {
        if (visited.has(next)) continue;
        visited.add(next);
        const nd = depth + 1;
        if (nd >= minDepth && nd <= maxDepth) found.push(next);
        queue.push([next, nd]);
      }
    }
    return found;
  };

  if (actionType === ACTION_TYPES.TRADE) {
    const partners = Object.values(snap.survivors || {}).filter(
      (o) => o.id !== sv.id && o.is_alive && o.is_in_play && o.zone_id === sv.zone_id
    );
    return { partners };
  }
  if (actionType === ACTION_TYPES.RELOAD) {
    const weapons = (sv.hand_slots || []).filter((c) => c && c.reload && c.is_loaded === false);
    return { weapons };
  }
  if (actionType === ACTION_TYPES.SPRINT) {
    return { candidateZones: bfsZones(sv.zone_id, 2, 3) };
  }
  if (actionType === ACTION_TYPES.CHARGE) {
    return { candidateZones: bfsZones(sv.zone_id, 1, 2).filter((z) => aliveZombiesIn(z)) };
  }
  if (actionType === ACTION_TYPES.JUMP) {
    return { candidateZones: bfsZones(sv.zone_id, 2, 2) };
  }
  if (actionType === ACTION_TYPES.SHOVE) {
    return { candidateZones: [...(adapter.getLegalMoves(sv.zone_id) || [])] };
  }
  if (actionType === ACTION_TYPES.BORN_LEADER) {
    const candidates = Object.values(snap.survivors || {}).filter(
      (o) => o.id !== sv.id && o.is_alive && o.is_in_play
    );
    return { candidates };
  }
  if (actionType === ACTION_TYPES.LIFESAVER) {
    const adj = adapter.getLegalMoves(sv.zone_id) || [];
    const candidateZones = adj.filter((zId) => {
      const hasAlly = Object.values(snap.survivors || {}).some(
        (o) => o.id !== sv.id && o.is_alive && o.is_in_play && o.zone_id === zId
      );
      return hasAlly && aliveZombiesIn(zId);
    });
    return { candidateZones };
  }
  if (actionType === ACTION_TYPES.MANA_BLAST) {
    const vis = adapter.getVisibleZones(sv.zone_id) || [];
    return { candidateZones: Array.from(new Set([sv.zone_id, ...vis])) };
  }
  if (actionType === ACTION_TYPES.TAUNT) {
    const vis = adapter.getVisibleZones(sv.zone_id) || [];
    return { candidateZones: vis.filter((z) => aliveZombiesIn(z)) };
  }
  if (actionType === ACTION_TYPES.LOUD) {
    const vis = adapter.getVisibleZones(sv.zone_id) || [];
    return { candidateZones: Array.from(new Set([sv.zone_id, ...vis])) };
  }
  if (actionType === ACTION_TYPES.BLOODLUST) {
    // WS-4: 1–2 step BFS (including turns) to any reachable zone containing alive zombies
    return { candidateZones: bfsZones(sv.zone_id, 1, 2).filter((z) => aliveZombiesIn(z)) };
  }
  if (actionType === ACTION_TYPES.ENCHANT) {
    const losZones = new Set([sv.zone_id, ...(adapter.getVisibleZones(sv.zone_id) || [])]);
    const losSurvivors = Object.values(snap.survivors || {}).filter(
      (o) => o.is_alive && o.is_in_play && losZones.has(o.zone_id)
    );
    const speedSurvivors = losSurvivors.filter((o) => !aliveZombiesIn(o.zone_id));
    const repulseSourceZones = [...losZones].filter((z) => aliveZombiesIn(z));
    const bfsPathsFrom = (startZone, maxSteps = 2) => {
      const paths = new Map();
      const visited = new Set([startZone]);
      const queue = [[startZone, []]];
      while (queue.length > 0) {
        const [cur, path] = queue.shift();
        if (path.length >= maxSteps) continue;
        for (const next of adapter.getLegalMoves(cur) || []) {
          if (visited.has(next)) continue;
          visited.add(next);
          const nextPath = [...path, next];
          paths.set(next, nextPath);
          // Speed cannot walk through zombie-occupied zones into a 2nd step
          if (!aliveZombiesIn(next)) {
            queue.push([next, nextPath]);
          }
        }
      }
      return paths;
    };
    return { losZones: [...losZones], losSurvivors, speedSurvivors, repulseSourceZones, bfsPathsFrom };
  }
  if (actionType === ACTION_TYPES.TRANSMUTATION) {
    const cards = [
      ...(sv.hand_slots || []),
      ...(sv.body_slot ? [sv.body_slot] : []),
      ...(sv.backpack_slots || []),
    ].filter(Boolean);
    return { cards };
  }
  return {};
}

/**
 * WS-3: Builds all legal single-weapon and Dual Wield weapon options for a combat mode.
 * Supports same-id `dual: true` pairs, `ambidextrous`, and `swordmaster` (melee dual).
 */
export function buildCombatWeaponOptions(survivor, dashboard, mode) {
  if (!survivor || !mode) return [];
  const handCards = [dashboard?.hand_left, dashboard?.hand_right].filter(Boolean);
  const unlocked = new Set(survivor.unlocked_skills || []);
  const effectiveCards = [...handCards];
  if (unlocked.has('spellbook') && mode === 'magic') {
    for (const c of survivor.backpack_slots || []) {
      if (c && !effectiveCards.some((h) => h.instance_id === c.instance_id)) {
        effectiveCards.push(c);
      }
    }
  }
  const matchesMode = (c) => {
    if (!c) return false;
    if (Array.isArray(c.profiles)) {
      return c.profiles.some((p) => p && p.mode === mode);
    }
    if (mode === 'melee') return Boolean(c.melee || (c.range_max === 0 && !c.magic));
    if (mode === 'ranged') return Boolean(c.ranged || ((c.range_max || 0) > 0 && !c.magic));
    if (mode === 'magic') return Boolean(c.magic);
    return false;
  };
  const eligible = effectiveCards.filter(matchesMode);
  const loaded = eligible.filter((c) => !c.reload || c.is_loaded !== false);
  const pool = loaded.length > 0 ? loaded : eligible;

  const options = [];
  for (const w of pool) {
    options.push({
      label: getCardNameZh(w),
      weaponInstanceIds: [w.instance_id],
      isDual: false,
    });
  }

  // Detect legal Dual Wield combinations across eligible weapons in pool
  if (pool.length >= 2) {
    const canDualPair = (a, b) => {
      if (a.instance_id === b.instance_id) return false;
      if (a.id === b.id && Boolean(a.dual)) return true;
      if (unlocked.has('ambidextrous')) return true;
      if (mode === 'melee' && unlocked.has('swordmaster')) return true;
      return false;
    };
    const seenPairs = new Set();
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i + 1; j < pool.length; j += 1) {
        if (!canDualPair(pool[i], pool[j])) continue;
        const key = [pool[i].instance_id, pool[j].instance_id].sort().join('|');
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        const label =
          pool[i].id === pool[j].id
            ? `⚔ 雙持：${getCardNameZh(pool[i])} ×2`
            : `⚔ 雙持：${getCardNameZh(pool[i])} ＋ ${getCardNameZh(pool[j])}`;
        options.unshift({
          label,
          weaponInstanceIds: [pool[i].instance_id, pool[j].instance_id],
          isDual: true,
        });
      }
    }
  }
  return options;
}

// =========================================================================
// BROWSER RUNTIME CONTROLLER (Auto-mounts only when DOM exists)
// =========================================================================

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

export async function mountFantasyApp() {
  const adapter = new FantasyUiAdapter();
  const uiState = {
    wizardStep: 1,
    selectedQuestId: 'quest_00',
    survivorCount: 6,
    selectedSurvivors: ['ann', 'baldric', 'clovis', 'nelly', 'samson', 'silas'],
    inspectedSurvivorId: null,
    previewSurvivorId: null,
    selectedActionMode: null,
    mapTargetMode: null,
    roomOrderPicked: [],
    splitDraft: null,
    speedMultiplier: 1,
  };
  const moveUndo = new MoveUndoController(adapter);

  const dom = {
    banner: document.getElementById('global-banner'),
    bannerText: document.getElementById('global-banner-text'),
    btnBannerDismiss: document.getElementById('btn-banner-dismiss'),
    screenTitle: document.getElementById('screen-title'),
    screenWizard: document.getElementById('screen-wizard'),
    screenMatch: document.getElementById('screen-match'),
    titleBootStatus: document.getElementById('title-boot-status'),
    btnNewGame: document.getElementById('btn-new-game'),
    btnLoadGame: document.getElementById('btn-load-game'),
    btnLoadGameHint: document.getElementById('btn-load-game-hint'),
    wizardStepper: document.getElementById('wizard-stepper'),
    wizardBody: document.getElementById('wizard-body'),
    wizardFooterHint: document.getElementById('wizard-footer-hint'),
    btnWizardCancel: document.getElementById('btn-wizard-cancel'),
    btnWizardBack: document.getElementById('btn-wizard-back'),
    btnWizardNext: document.getElementById('btn-wizard-next'),
    btnWizardStart: document.getElementById('btn-wizard-start'),
    btnWizardRandom: document.getElementById('btn-wizard-random'),
    leftStage: document.getElementById('left-stage'),
    boardViewport: document.getElementById('board-viewport'),
    boardWorld: document.getElementById('board-world'),
    tilesLayer: document.getElementById('tiles-layer'),
    boardOverlay: document.getElementById('board-overlay'),
    camZoomReadout: document.getElementById('cam-zoom-readout'),
    btnCamReset: document.getElementById('btn-cam-reset'),
    btnCamZoomIn: document.getElementById('btn-cam-zoom-in'),
    btnCamZoomOut: document.getElementById('btn-cam-zoom-out'),
    btnCamRotL: document.getElementById('btn-cam-rot-l'),
    btnCamRotR: document.getElementById('btn-cam-rot-r'),
    btnCamTilt: document.getElementById('btn-cam-tilt'),
    btnToggleLog: document.getElementById('btn-toggle-log'),
    btnCloseLog: document.getElementById('btn-close-log'),
    actionLogDrawer: document.getElementById('action-log-drawer'),
    actionLogList: document.getElementById('action-log-list'),
    btnToggleSystem: document.getElementById('btn-toggle-system'),
    btnCloseSystem: document.getElementById('btn-close-system'),
    systemMenuBackdrop: document.getElementById('system-menu-backdrop'),
    btnSysSaveNow: document.getElementById('btn-sys-save-now'),
    btnSysExportSave: document.getElementById('btn-sys-export-save'),
    btnSysImportSave: document.getElementById('btn-sys-import-save'),
    inputImportSave: document.getElementById('input-import-save'),
    btnSysSpeed: document.getElementById('btn-sys-speed'),
    btnSysRestart: document.getElementById('btn-sys-restart'),
    btnSysTitle: document.getElementById('btn-sys-title'),
    sidebarScrollBody: document.getElementById('sidebar-scroll-body'),
    sidebarPinnedFooter: document.getElementById('sidebar-pinned-footer'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalContainer: document.getElementById('modal-container'),
    charIdOverlay: document.getElementById('char-id-overlay'),
    gameOverOverlay: document.getElementById('game-over-overlay'),
    diceStage: document.getElementById('dice-stage'),
    spawnFlash: document.getElementById('spawn-flash-slot'),
    searchCardOverlay: document.getElementById('search-card-overlay'),
    deathCutin: document.getElementById('death-cutin'),
    radialMenu: document.getElementById('radial-menu'),
    moreSubmenu: document.getElementById('more-submenu'),
    combatBar: document.getElementById('combat-bar'),
    buildingOrderBar: document.getElementById('building-order-bar'),
  };

  // Prevent touch/pointer bleed-through on floating tactical HUD overlays
  for (const hudEl of [dom.radialMenu, dom.moreSubmenu, dom.combatBar, dom.buildingOrderBar]) {
    hudEl?.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    hudEl?.addEventListener('click', (ev) => ev.stopPropagation());
  }

  const showBanner = (msg, isError = false) => {
    if (!dom.banner || !dom.bannerText) return;
    dom.bannerText.textContent = msg;
    dom.banner.classList.toggle('is-error', isError);
    dom.banner.hidden = false;
  };
  dom.btnBannerDismiss?.addEventListener('click', () => {
    if (dom.banner) dom.banner.hidden = true;
  });

  const showScreen = (name) => {
    for (const [key, node] of [
      ['title', dom.screenTitle],
      ['wizard', dom.screenWizard],
      ['match', dom.screenMatch],
    ]) {
      if (!node) continue;
      const active = key === name;
      node.hidden = !active;
      node.classList.toggle('is-active', active);
    }
    if (name === 'match' && dom.banner) {
      dom.banner.hidden = true;
    }
  };

  const modals = new ModalController({
    backdropEl: dom.modalBackdrop,
    containerEl: dom.modalContainer,
    charIdOverlayEl: dom.charIdOverlay,
    gameOverOverlayEl: dom.gameOverOverlay,
  });

  let mapRenderer = null;
  let vfx = null;
  let sidebar = null;
  let spawnCardMap = new Map();
  let isCapturingZombieMoves = false;
  let capturedZombieMoves = [];
  let pendingAttackDice = null;

  const appendTextLog = (text) => {
    if (!dom.actionLogList || !text) return;
    const li = el('li', 'action-log-item', text);
    dom.actionLogList.prepend(li);
    while (dom.actionLogList.children.length > 80) {
      dom.actionLogList.lastChild.remove();
    }
  };

  let toastTimer = null;
  const showActionToast = (msg, tone = 'info') => {
    if (!dom.leftStage || !msg) return;
    let toastEl = document.getElementById('ui-action-toast');
    if (!toastEl) {
      toastEl = el('div', 'ui-action-toast');
      toastEl.id = 'ui-action-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      dom.leftStage.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.className = `ui-action-toast${tone === 'danger' ? ' is-danger' : tone === 'success' ? ' is-success' : ''}`;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.hidden = true;
    }, 3200);
  };

  const appendLog = (evName, payload) => {
    const snap = adapter.getSnapshot();
    appendTextLog(formatEventLogZh(evName, payload, snap));
  };

  const syncUiStateFromSnapshot = () => {
    const snap = adapter.getSnapshot();
    if (snap?.quest_id) uiState.selectedQuestId = snap.quest_id;
    if (Array.isArray(snap?.survivor_order) && snap.survivor_order.length > 0) {
      uiState.selectedSurvivors = [...snap.survivor_order];
      uiState.survivorCount = snap.survivor_order.length;
    }
  };

  const persistAutosave = () => {
    try {
      const snap = adapter.getSnapshot();
      if (snap && snap.quest_id && snap.current_phase) {
        SaveManager.save(adapter.exportSavePayload());
        refreshLoadButton();
      }
    } catch {
      // ignore storage quota errors
    }
  };

  const safeRun = (fn, { autosave = true, beforeRefresh = null, afterRefresh = null } = {}) => {
    try {
      const res = fn();
      if (autosave) persistAutosave();
      beforeRefresh?.(res);
      refreshMatchView();
      afterRefresh?.(res);
      return res;
    } catch (err) {
      appendTextLog(`無法執行操作：${err?.message ? '請確認行動條件' : '未知錯誤'}`);
      return null;
    }
  };

  const summarizeSpawnEventZh = (ev, dangerLevel = 'BLUE') => {
    const snap = adapter.getSnapshot();
    const zoneZh = formatZoneLabelZh(ev.zone_id, snap);
    const matchingToken = (snap?.active_spawn_tokens || []).find(
      (t) => t.zone_id === ev.zone_id && t.is_active !== false
    );
    const spawnPrefix = matchingToken?.is_necromancer_token
      ? '死靈生怪點：'
      : matchingToken?.color === 'red'
        ? '紅點刷怪：'
        : matchingToken?.color === 'blue'
          ? '藍點刷怪：'
          : matchingToken?.color === 'green'
            ? '綠點刷怪：'
            : `${zoneZh}刷怪：`;
    if (ev.card_type === 'DOUBLE_SPAWN') {
      return {
        title: '雙倍刷怪',
        summaryText: '雙倍刷怪！下一區連抽 2 張',
        popText: '雙倍刷怪！',
        isCrisis: true,
      };
    }
    if (ev.card_type === 'EXTRA_ACTIVATION') {
      const zName = ZOMBIE_ZH[ev.zombie_type] || '喪屍';
      return {
        title: '額外行動',
        summaryText:
          String(dangerLevel).toUpperCase() === 'BLUE'
            ? '藍色等級：本卡無額外行動'
            : `全場 ${zName} 獲得額外行動！`,
        popText: `${zName} 額外行動`,
        isCrisis: String(dangerLevel).toUpperCase() !== 'BLUE',
      };
    }
    if (ev.card_type === 'NECROMANCER' || ev.card_type === 'NECROMANCER_EXTRA_ACTIVATION') {
      return {
        title: '死靈法師',
        summaryText:
          ev.card_type === 'NECROMANCER_EXTRA_ACTIVATION'
            ? '死靈法師已在場上，觸發額外行動！'
            : `${spawnPrefix}死靈法師現身並新增生怪點`,
        popText: '死靈法師！',
        isCrisis: true,
      };
    }
    const cardDef = ev.card_id != null ? spawnCardMap.get(Number(ev.card_id)) : null;
    const dKey = String(dangerLevel || 'BLUE').toLowerCase();
    const tier = cardDef?.levels?.[dKey];
    const zType = ev.zombie_type || tier?.zombie_type;
    const count = ev.placed ?? ev.spawned ?? ev.requested ?? tier?.count ?? 0;
    const zName = zType ? ZOMBIE_ZH[zType] || '喪屍' : '';
    const summaryText =
      zType && count > 0
        ? `${spawnPrefix}${zName} ×${count}`
        : `${spawnPrefix}未生成喪屍`;
    return {
      title: '黑死病刷怪',
      summaryText,
      popText: zType && count > 0 ? `+${count} ${zName}` : '',
      isCrisis: zType === 'abomination',
    };
  };

  const queueSpawnCardFlashes = (
    spawnEvents = [],
    { dangerLevel = 'BLUE', newZombieIds = [], newZombiesByZone = new Map() } = {}
  ) => {
    const events = Array.isArray(spawnEvents) ? spawnEvents.filter((e) => e && e.card_id != null) : [];
    if (events.length === 0) {
      if (newZombieIds.length > 0) mapRenderer?.revealSpawningZombies(newZombieIds);
      return;
    }
    events.forEach((ev, idx) => {
      const info = summarizeSpawnEventZh(ev, dangerLevel);
      const isLast = idx === events.length - 1;
      const zoneNewIds = ev.zone_id ? newZombiesByZone.get(ev.zone_id) || [] : [];
      vfx?.showSpawnFlashCard({
        title: info.title,
        cardId: ev.card_id,
        dangerLevel,
        zoneId: ev.zone_id,
        summaryText: info.summaryText,
        popText: info.popText,
        isCrisis: info.isCrisis,
        onReveal: () => {
          if (zoneNewIds.length > 0) {
            mapRenderer?.revealSpawningZombies(zoneNewIds);
          }
          if (isLast && newZombieIds.length > 0) {
            mapRenderer?.revealSpawningZombies(newZombieIds);
          }
        },
      });
    });
  };

  const runWithSpawnTracking = (fn) => {
    const beforeSnap = adapter.getSnapshot();
    const beforeIds = new Set(
      Object.values(beforeSnap?.zombies || {})
        .filter((z) => z.is_alive)
        .map((z) => z.id)
    );
    const beforeDiscardLen = (beforeSnap?.decks?.zombie_discard || []).length;
    let newZombieIds = [];
    let newZombiesByZone = new Map();
    let spawnEvents = [];
    let dangerLevel = beforeSnap?.team_max_danger_level || 'BLUE';

    return safeRun(fn, {
      beforeRefresh: (res) => {
        const afterSnap = adapter.getSnapshot();
        dangerLevel = afterSnap?.team_max_danger_level || dangerLevel;
        newZombiesByZone = new Map();
        newZombieIds = [];
        for (const z of Object.values(afterSnap?.zombies || {})) {
          if (!z.is_alive || beforeIds.has(z.id)) continue;
          newZombieIds.push(z.id);
          if (!newZombiesByZone.has(z.zone_id)) newZombiesByZone.set(z.zone_id, []);
          newZombiesByZone.get(z.zone_id).push(z.id);
        }
        if (newZombieIds.length > 0) {
          mapRenderer?.suppressSpawningZombies(newZombieIds);
        }

        if (Array.isArray(res?.spawn_results) && res.spawn_results.length > 0) {
          spawnEvents = res.spawn_results;
        } else if (Array.isArray(res?.spawned_events) && res.spawned_events.length > 0) {
          spawnEvents = res.spawned_events;
        } else if (Array.isArray(afterSnap?.zombie_phase_cursor?.spawned_events) && afterSnap.zombie_phase_cursor.spawned_events.length > 0) {
          spawnEvents = afterSnap.zombie_phase_cursor.spawned_events;
        } else if ((afterSnap?.decks?.zombie_discard || []).length > beforeDiscardLen) {
          const newlyDrawn = afterSnap.decks.zombie_discard.slice(beforeDiscardLen);
          spawnEvents = newlyDrawn.map((c) => ({
            card_id: c.id,
            card_type: c.card_type || 'SPAWN',
            zone_id: afterSnap.active_spawn_tokens?.[0]?.zone_id || null,
          }));
        }
      },
      afterRefresh: () => {
        if (spawnEvents.length > 0) {
          queueSpawnCardFlashes(spawnEvents, { dangerLevel, newZombieIds, newZombiesByZone });
        } else if (newZombieIds.length > 0) {
          mapRenderer?.revealSpawningZombies(newZombieIds);
        }
      },
    });
  };

  const runZombiePhaseWithVfx = () => {
    const beforeSnap = adapter.getSnapshot();
    const beforeIds = new Set(
      Object.values(beforeSnap?.zombies || {})
        .filter((z) => z.is_alive)
        .map((z) => z.id)
    );
    const beforeDiscardLen = (beforeSnap?.decks?.zombie_discard || []).length;
    let newZombieIds = [];
    let newZombiesByZone = new Map();
    let spawnEvents = [];
    let moves = [];
    let dangerLevel = beforeSnap?.team_max_danger_level || 'BLUE';

    return safeRun(
      () => {
        capturedZombieMoves = [];
        isCapturingZombieMoves = true;
        try {
          return adapter.advanceZombiesPhase();
        } finally {
          isCapturingZombieMoves = false;
          moves = [...capturedZombieMoves];
          capturedZombieMoves = [];
        }
      },
      {
        beforeRefresh: (res) => {
          const afterSnap = adapter.getSnapshot();
          dangerLevel = afterSnap?.team_max_danger_level || dangerLevel;
          newZombiesByZone = new Map();
          newZombieIds = [];
          for (const z of Object.values(afterSnap?.zombies || {})) {
            if (!z.is_alive || beforeIds.has(z.id)) continue;
            newZombieIds.push(z.id);
            if (!newZombiesByZone.has(z.zone_id)) newZombiesByZone.set(z.zone_id, []);
            newZombiesByZone.get(z.zone_id).push(z.id);
          }
          if (newZombieIds.length > 0) {
            mapRenderer?.suppressSpawningZombies(newZombieIds);
          }
          for (const mv of moves) {
            if (mv.zombie_id && !newZombieIds.includes(mv.zombie_id)) {
              mapRenderer?.suppressMovingZombie(mv.zombie_id);
            }
          }

          if (Array.isArray(res?.spawned_events) && res.spawned_events.length > 0) {
            spawnEvents = res.spawned_events;
          } else if (Array.isArray(afterSnap?.zombie_phase_cursor?.spawned_events) && afterSnap.zombie_phase_cursor.spawned_events.length > 0) {
            spawnEvents = afterSnap.zombie_phase_cursor.spawned_events;
          } else if ((afterSnap?.decks?.zombie_discard || []).length > beforeDiscardLen) {
            const newlyDrawn = afterSnap.decks.zombie_discard.slice(beforeDiscardLen);
            spawnEvents = newlyDrawn.map((c) => ({
              card_id: c.id,
              card_type: c.card_type || 'SPAWN',
              zone_id: afterSnap.active_spawn_tokens?.[0]?.zone_id || null,
            }));
          }
        },
        afterRefresh: () => {
          const maxAnimated = 24;
          const animMoves = moves.slice(0, maxAnimated);
          const overflowMoves = moves.slice(maxAnimated);
          for (const mv of overflowMoves) {
            if (!newZombieIds.includes(mv.zombie_id)) {
              mapRenderer?.revealMovingZombie(mv.zombie_id);
            }
          }
          const lastIdxByZombie = new Map();
          animMoves.forEach((mv, idx) => lastIdxByZombie.set(mv.zombie_id, idx));
          animMoves.forEach((mv, idx) => {
            const isLastForThisZombie = lastIdxByZombie.get(mv.zombie_id) === idx;
            vfx?.enqueue(async () => {
              await mapRenderer?.animateZombieSlideGhost(
                mv.from_zone_id,
                mv.to_zone_id,
                mv.zombie_type,
                vfx.getSlideMs()
              );
              if (isLastForThisZombie && !newZombieIds.includes(mv.zombie_id)) {
                mapRenderer?.revealMovingZombie(mv.zombie_id);
              }
            });
          });
          if (spawnEvents.length > 0) {
            queueSpawnCardFlashes(spawnEvents, { dangerLevel, newZombieIds, newZombiesByZone });
          } else if (newZombieIds.length > 0) {
            mapRenderer?.revealSpawningZombies(newZombieIds);
          }
        },
      }
    );
  };

  const refreshLoadButton = () => {
    const meta = SaveManager.getSaveMetadata();
    if (!dom.btnLoadGame || !dom.btnLoadGameHint) return;
    if (meta) {
      dom.btnLoadGame.disabled = false;
      dom.btnLoadGameHint.textContent = meta.formatted_label;
    } else {
      dom.btnLoadGame.disabled = true;
      dom.btnLoadGameHint.textContent = '尚無存檔';
    }
  };

  const renderTacticalBars = (snap, availableActions) => {
    const activeId = snap.active_survivor_id;
    const isActTurn = Boolean(
      activeId && snap.current_phase === PHASES.ACT_LOOP && availableActions?.is_active_turn && !snap.pending_input
    );

    const MAP_CLICK_PENDING_TYPES = new Set([
      PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
      PENDING_INPUT_TYPES.PATH_CHOICE,
      PENDING_INPUT_TYPES.SPLIT_CHOICE,
      PENDING_INPUT_TYPES.NECRO_REMOVE,
    ]);

    if (dom.buildingOrderBar) {
      dom.buildingOrderBar.innerHTML = '';
      const pType = snap.pending_input?.type;
      const pPayload = snap.pending_input?.payload || {};

      if (pType === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
        const rooms = pPayload.room_zone_ids || [];
        const picked = (uiState.roomOrderPicked || []).filter((z) => rooms.includes(z));
        uiState.roomOrderPicked = picked;
        dom.buildingOrderBar.appendChild(
          el('span', 'sb-meta-line', `🚪 請直接點擊地圖高亮房間決定刷怪順序（已選 ${picked.length}/${rooms.length}）`)
        );
        if (picked.length > 0) {
          const resetBtn = el('button', 'btn-xs btn-secondary-sm', '↺ 重選');
          resetBtn.type = 'button';
          resetBtn.addEventListener('click', () => {
            uiState.roomOrderPicked = [];
            refreshMatchView();
          });
          dom.buildingOrderBar.appendChild(resetBtn);
        }
        const autoOrderBtn = el('button', 'btn-xs btn-secondary-sm', '⚡ 依預設順序');
        autoOrderBtn.type = 'button';
        autoOrderBtn.addEventListener('click', () => {
          uiState.roomOrderPicked = [];
          runWithSpawnTracking(() =>
            adapter.resolvePendingInput({
              type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
              room_order: [...rooms],
            })
          );
        });
        dom.buildingOrderBar.appendChild(autoOrderBtn);
        if (picked.length === rooms.length && rooms.length > 0) {
          const okBtn = el('button', 'btn-xs btn-primary-sm', '✓ 確認順序');
          okBtn.type = 'button';
          okBtn.addEventListener('click', () => {
            const finalOrder = [...uiState.roomOrderPicked];
            uiState.roomOrderPicked = [];
            runWithSpawnTracking(() =>
              adapter.resolvePendingInput({
                type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE,
                room_order: finalOrder,
              })
            );
          });
          dom.buildingOrderBar.appendChild(okBtn);
        }
        dom.buildingOrderBar.hidden = false;
      } else if (pType === PENDING_INPUT_TYPES.PATH_CHOICE) {
        const zName = ZOMBIE_ZH[pPayload.zombie_type] || '喪屍';
        const cnt = (pPayload.zombie_ids || []).length || 1;
        dom.buildingOrderBar.appendChild(
          el('span', 'sb-meta-line', `🧭 路徑分叉（${zName} ×${cnt}）：請直接點擊地圖上藍色高亮目標格`)
        );
        dom.buildingOrderBar.hidden = false;
      } else if (pType === PENDING_INPUT_TYPES.SPLIT_CHOICE) {
        const zName = ZOMBIE_ZH[pPayload.zombie_type] || '喪屍';
        const steps = pPayload.next_steps || [];
        const total = (pPayload.zombie_ids || []).length || 1;
        if (pPayload.mode === 'SINGLE_TIE' || total <= 1) {
          dom.buildingOrderBar.appendChild(
            el('span', 'sb-meta-line', `🔀 單隻分叉（${zName}）：請直接點擊地圖上藍色高亮目標格`)
          );
        } else {
          const k = Math.max(1, steps.length);
          const minP = Math.floor(total / k);
          const maxP = Math.ceil(total / k);
          if (!uiState.splitDraft || uiState.splitDraft.key !== `${steps.join('|')}:${total}`) {
            const assignments = {};
            steps.forEach((zId, idx) => {
              assignments[zId] = minP + (idx < total - minP * k ? 1 : 0);
            });
            uiState.splitDraft = { key: `${steps.join('|')}:${total}`, assignments, total, minP, maxP };
          }
          const summary = steps
            .map((zId, i) => `路${i + 1}:${uiState.splitDraft.assignments[zId] ?? 0}`)
            .join(' · ');
          dom.buildingOrderBar.appendChild(
            el('span', 'sb-meta-line', `🔀 喪屍分裂（${zName} 共${total}隻，點地圖高亮格加1）：${summary}`)
          );
          const okSplit = el('button', 'btn-xs btn-primary-sm', '✓ 確認分配');
          okSplit.type = 'button';
          okSplit.addEventListener('click', () => {
            const assignments = { ...uiState.splitDraft.assignments };
            uiState.splitDraft = null;
            runWithSpawnTracking(() =>
              adapter.resolvePendingInput({
                type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
                assignments,
              })
            );
          });
          dom.buildingOrderBar.appendChild(okSplit);
        }
        dom.buildingOrderBar.hidden = false;
      } else if (pType === PENDING_INPUT_TYPES.NECRO_REMOVE) {
        dom.buildingOrderBar.appendChild(
          el('span', 'sb-meta-line', '💀 擊殺死靈法師！請直接點擊地圖上藍色高亮生怪點進行移除')
        );
        dom.buildingOrderBar.hidden = false;
      } else if (uiState.mapTargetMode) {
        const tm = uiState.mapTargetMode;
        dom.buildingOrderBar.appendChild(el('span', 'sb-meta-line', tm.prompt || '請於地圖點選目標'));
        if (tm.type === ACTION_TYPES.BLOODLUST && Array.isArray(tm.modes) && tm.modes.length > 1) {
          const modeZh = { melee: '近戰', ranged: '遠程', magic: '魔法' };
          for (const m of tm.modes) {
            const mBtn = el(
              'button',
              `btn-xs btn-secondary-sm${tm.selectedMode === m ? ' is-selected' : ''}`,
              modeZh[m] || m
            );
            mBtn.type = 'button';
            mBtn.addEventListener('click', () => {
              tm.selectedMode = m;
              refreshMatchView();
            });
            dom.buildingOrderBar.appendChild(mBtn);
          }
        }
        const cancelBtn = el('button', 'btn-xs btn-secondary-sm', '✕ 取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          uiState.mapTargetMode = null;
          refreshMatchView();
        });
        dom.buildingOrderBar.appendChild(cancelBtn);
        dom.buildingOrderBar.hidden = false;
      } else {
        dom.buildingOrderBar.hidden = true;
      }
    }
    void MAP_CLICK_PENDING_TYPES;

    if (!isActTurn) {
      if (dom.radialMenu) dom.radialMenu.hidden = true;
      if (dom.moreSubmenu) dom.moreSubmenu.hidden = true;
      if (dom.combatBar) dom.combatBar.hidden = true;
      return;
    }

    const actions = availableActions.actions || [];
    const byType = new Map(actions.map((a) => [a.type, a]));
    const activeSv = snap.survivors?.[activeId] || null;
    const dashboard = activeId ? adapter.getSurvivorDashboard(activeId) : null;

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs = {}) => {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };
    const polarToCartesian = (cx, cy, r, angleDeg) => {
      const rad = ((angleDeg - 90) * Math.PI) / 180;
      return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
    };
    const describeFanWedge = (cx, cy, rInner, rOuter, startDeg, endDeg) => {
      const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
      const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
      const p3 = polarToCartesian(cx, cy, rInner, endDeg);
      const p4 = polarToCartesian(cx, cy, rInner, startDeg);
      return [
        `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
        `A ${rOuter} ${rOuter} 0 0 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
        `L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
        `A ${rInner} ${rInner} 0 0 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}`,
        'Z',
      ].join(' ');
    };

    const moveAct = byType.get(ACTION_TYPES.MOVE);
    const searchAct = byType.get(ACTION_TYPES.SEARCH);
    const doorAct = byType.get(ACTION_TYPES.OPEN_DOOR);
    const reorgAct = byType.get(ACTION_TYPES.REORGANIZE);

    // 1. S1 SVG Semicircular Steel-Blue Radial Menu (Anchored beside Active Survivor — 5 wedges)
    if (dom.radialMenu) {
      if (uiState.radialDismissedFor === activeId) {
        dom.radialMenu.hidden = true;
      } else {
        const stageRect = dom.leftStage?.getBoundingClientRect() || { left: 0, top: 0, width: 600, height: 390 };
        const svPos = uiState.radialAnchorPos || mapRenderer?.getSurvivorClientPos(activeId) || {
          clientX: stageRect.left + stageRect.width * 0.45,
          clientY: stageRect.top + stageRect.height * 0.5,
        };

        const fanW = 120;
        const fanH = 188;
        const rInner = 30;
        const rOuter = 88;
        const standeeOffset = 22;

        const survRelX = (svPos.clientX ?? svPos.x ?? stageRect.left + 180) - stageRect.left;
        const survRelY = (svPos.clientY ?? svPos.y ?? stageRect.top + 180) - stageRect.top;

        const openRight = survRelX + standeeOffset + rOuter + 10 <= stageRect.width - 8;
        const side = openRight ? 'right' : 'left';
        const cx = openRight ? 20 : fanW - 20;
        const cy = fanH / 2;

        const rawLeft = openRight ? survRelX + standeeOffset - cx : survRelX - standeeOffset - cx;
        const clampedLeft = Math.min(Math.max(8, rawLeft), Math.max(8, stageRect.width - fanW - 8));
        const clampedTop = Math.min(
          Math.max(48, survRelY - cy - 10),
          Math.max(48, stageRect.height - fanH - 12)
        );

        const wedges = [
          { id: 'move', label: '移動', disabled: !moveAct },
          { id: 'search', label: '搜索', disabled: !searchAct },
          { id: 'door', label: '開門', disabled: !doorAct },
          { id: 'reorganize', label: '整理', disabled: !reorgAct },
          { id: 'more', label: '其他', disabled: false },
        ];

        dom.radialMenu.innerHTML = '';
        dom.radialMenu.className = `radial-menu side-${side}`;
        dom.radialMenu.style.left = `${clampedLeft}px`;
        dom.radialMenu.style.top = `${clampedTop}px`;
        dom.radialMenu.dataset.survivorId = activeId;
        dom.radialMenu.dataset.side = side;

        const svg = svgEl('svg', { class: 'radial-svg', viewBox: `0 0 ${fanW} ${fanH}` });
        const defs = svgEl('defs');
        const grad = svgEl('linearGradient', { id: 'steelFanGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        grad.append(
          svgEl('stop', { offset: '0%', 'stop-color': '#2c3748', 'stop-opacity': '0.78' }),
          svgEl('stop', { offset: '100%', 'stop-color': '#171e29', 'stop-opacity': '0.76' })
        );
        const gradHover = svgEl('linearGradient', { id: 'steelFanHoverGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        gradHover.append(
          svgEl('stop', { offset: '0%', 'stop-color': '#3b4d66', 'stop-opacity': '0.92' }),
          svgEl('stop', { offset: '100%', 'stop-color': '#1e293b', 'stop-opacity': '0.90' })
        );
        defs.append(grad, gradHover);
        svg.appendChild(defs);

        const arcStart = 6;
        const arcSpan = 168;
        const pitch = arcSpan / wedges.length;

        const handleWedge = (wedgeId) => {
          if (wedgeId !== 'more' && dom.moreSubmenu) dom.moreSubmenu.hidden = true;
          if (wedgeId === 'move' && moveAct) {
            sidebar?.handlers?.onActionIntent?.(moveAct);
            return;
          }
          if (wedgeId === 'search' && searchAct) {
            sidebar?.handlers?.onActionIntent?.(searchAct);
            return;
          }
          if (wedgeId === 'door' && doorAct) {
            const openable = (doorAct.doors || [])[0];
            if ((doorAct.doors || []).length === 1 && openable) {
              runWithSpawnTracking(() =>
                adapter.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: openable })
              );
            }
            return;
          }
          if (wedgeId === 'reorganize' && reorgAct) {
            sidebar?.handlers?.onOpenReorganize?.(activeId);
            return;
          }
          if (wedgeId === 'more' && dom.moreSubmenu) {
            dom.moreSubmenu.hidden = !dom.moreSubmenu.hidden;
            if (!dom.moreSubmenu.hidden) {
              dom.moreSubmenu.style.bottom = 'auto';
              dom.moreSubmenu.style.left = '8px';
              dom.moreSubmenu.style.top = '48px';
              const subW = dom.moreSubmenu.offsetWidth || 224;
              const subH = Math.min(
                dom.moreSubmenu.offsetHeight || 220,
                Math.round(stageRect.height * 0.7),
                260
              );
              const rawSubLeft = openRight ? clampedLeft + fanW + 6 : clampedLeft - subW - 6;
              const subLeft = Math.min(Math.max(8, rawSubLeft), Math.max(8, stageRect.width - subW - 8));
              const subTop = Math.min(Math.max(48, clampedTop), Math.max(48, stageRect.height - subH - 10));
              dom.moreSubmenu.style.left = `${Math.round(subLeft)}px`;
              dom.moreSubmenu.style.top = `${Math.round(subTop)}px`;
            }
          }
        };

        wedges.forEach((w, idx) => {
          let startDeg;
          let endDeg;
          let midDeg;
          if (openRight) {
            startDeg = arcStart + idx * pitch + 1.4;
            endDeg = arcStart + (idx + 1) * pitch - 1.4;
            midDeg = (startDeg + endDeg) / 2;
          } else {
            startDeg = 360 - (arcStart + (idx + 1) * pitch) + 1.4;
            endDeg = 360 - (arcStart + idx * pitch) - 1.4;
            midDeg = (startDeg + endDeg) / 2;
          }

          const g = svgEl('g', {
            class: `radial-wedge${w.disabled ? ' is-disabled' : ''}`,
            'data-wedge': w.id,
            'data-disabled': w.disabled ? 'true' : 'false',
          });
          g.appendChild(svgEl('path', { d: describeFanWedge(cx, cy, rInner, rOuter, startDeg, endDeg) }));
          const lblPos = polarToCartesian(cx, cy, 60, midDeg);
          const lblEl = svgEl('text', {
            class: 'radial-wedge-label',
            x: lblPos.x.toFixed(1),
            y: lblPos.y.toFixed(1),
          });
          lblEl.textContent = w.label;
          g.appendChild(lblEl);

          const stopBleed = (ev) => ev.stopPropagation();
          g.addEventListener('pointerdown', stopBleed);
          g.addEventListener('touchstart', stopBleed, { passive: true });
          g.addEventListener('click', (ev) => {
            ev.stopPropagation();
            ev.preventDefault();
            if (!w.disabled) handleWedge(w.id);
          });
          svg.appendChild(g);
        });

        const closeHub = svgEl('g', { class: 'radial-close-hub' });
        closeHub.appendChild(svgEl('circle', { cx, cy, r: 12 }));
        const closeTxt = svgEl('text', { class: 'radial-close-x', x: cx, y: cy });
        closeTxt.textContent = '✕';
        closeHub.appendChild(closeTxt);
        closeHub.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        closeHub.addEventListener('click', (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          uiState.radialDismissedFor = activeId;
          dom.radialMenu.hidden = true;
          if (dom.moreSubmenu) dom.moreSubmenu.hidden = true;
        });
        svg.appendChild(closeHub);

        dom.radialMenu.appendChild(svg);
        dom.radialMenu.hidden = false;
      }
    }

    // 2. More Submenu (Pure Traditional Chinese, dynamic edge clamping)
    if (dom.moreSubmenu) {
      dom.moreSubmenu.innerHTML = '';
      const head = el('div', 'popover-header');
      head.appendChild(el('span', '', '其他行動'));
      const closeMore = el('button', 'drawer-close-btn', '✕');
      closeMore.type = 'button';
      closeMore.addEventListener('click', () => { dom.moreSubmenu.hidden = true; });
      head.appendChild(closeMore);
      dom.moreSubmenu.appendChild(head);

      const listWrap = el('div', 'more-submenu-list');
      const secondarySpecs = [
        { type: ACTION_TYPES.TRADE, label: '🤝 交易（1 行動）' },
        { type: ACTION_TYPES.TAKE_OBJECTIVE, label: '🎯 拾取目標（1 行動）' },
        { type: ACTION_TYPES.TAKE_VAULT_ITEM, label: '🗝 拿取密室寶物（1 行動）' },
        { type: ACTION_TYPES.RELOAD, label: '🔄 裝填武器（1 行動）' },
        { type: ACTION_TYPES.THROW_DRAGON_BILE, label: '🧪 投擲龍膽' },
        { type: ACTION_TYPES.IGNITE_DRAGON_FIRE, label: '🔥 點燃龍火（0 噪）' },
        { type: ACTION_TYPES.MAKE_NOISE, label: '🔊 製造噪音（1 行動）' },
        { type: ACTION_TYPES.CONSUME_FOOD, label: '🍎 食用食物（免費）' },
        { type: ACTION_TYPES.ESCAPE, label: '🚪 撤離逃脫' },
        { type: ACTION_TYPES.SPRINT, label: '🏃 衝刺' },
        { type: ACTION_TYPES.CHARGE, label: '⚔ 衝鋒' },
        { type: ACTION_TYPES.JUMP, label: '🦘 跳躍' },
        { type: ACTION_TYPES.SHOVE, label: '🛡 推擊' },
        { type: ACTION_TYPES.BORN_LEADER, label: '🎖 天生領袖' },
        { type: ACTION_TYPES.LIFESAVER, label: '🪢 救星' },
        { type: ACTION_TYPES.MANA_BLAST, label: '🔮 魔力爆破' },
        { type: ACTION_TYPES.TAUNT, label: '📢 嘲諷' },
        { type: ACTION_TYPES.LOUD, label: '🔔 製造巨響' },
        { type: ACTION_TYPES.TRANSMUTATION, label: '⚗ 鍊金轉換' },
      ];
      for (const spec of secondarySpecs) {
        const act = byType.get(spec.type);
        if (!act) continue;
        const btn = el('button', 'btn-xs btn-secondary-sm', spec.label);
        btn.type = 'button';
        btn.dataset.actionType = spec.type;
        btn.addEventListener('click', () => {
          dom.moreSubmenu.hidden = true;
          sidebar?.handlers?.onActionIntent?.(act);
        });
        listWrap.appendChild(btn);
      }

      const bloodlustAct = byType.get(ACTION_TYPES.BLOODLUST);
      if (bloodlustAct) {
        const modeZhMap = { melee: '近戰', ranged: '遠程', magic: '魔法' };
        const modesZh = (bloodlustAct.modes || ['melee']).map((m) => modeZhMap[m] || m).join('／');
        const blBtn = el('button', 'btn-xs btn-secondary-sm', `🩸 嗜血（${modesZh}）`);
        blBtn.type = 'button';
        blBtn.dataset.actionType = ACTION_TYPES.BLOODLUST;
        blBtn.addEventListener('click', () => {
          dom.moreSubmenu.hidden = true;
          sidebar?.handlers?.onOpenBloodlust?.(bloodlustAct);
        });
        listWrap.appendChild(blBtn);
      }

      const enchantAct = byType.get(ACTION_TYPES.ENCHANT);
      const enchantCards = resolveEnchantmentCards(activeSv, enchantAct);
      for (const sp of enchantCards) {
        const spBtn = el('button', 'btn-xs btn-secondary-sm', `✨ 附魔：${getCardNameZh(sp)}（${enchantAct.ap_cost ?? 1} 行動）`);
        spBtn.type = 'button';
        spBtn.dataset.actionType = ACTION_TYPES.ENCHANT;
        spBtn.dataset.enchantId = sp.instance_id;
        spBtn.addEventListener('click', () => {
          dom.moreSubmenu.hidden = true;
          sidebar?.handlers?.onOpenEnchant?.(sp, enchantAct);
        });
        listWrap.appendChild(spBtn);
      }

      const endBtn = el('button', 'btn-xs btn-primary-sm', '✓ 結束行動');
      endBtn.type = 'button';
      endBtn.addEventListener('click', () => {
        dom.moreSubmenu.hidden = true;
        sidebar?.handlers?.onEndSurvivorActivation?.();
      });
      listWrap.appendChild(endBtn);
      dom.moreSubmenu.appendChild(listWrap);
    }

    // 3. Floating Combat Weapon Bar (Bottom-Left: Range / Dice / Accuracy / Damage + Dual Wield)
    if (dom.combatBar) {
      dom.combatBar.innerHTML = '';
      const handCards = [dashboard?.hand_left, dashboard?.hand_right].filter(Boolean);
      const isDualWield =
        handCards.length === 2 &&
        handCards[0].id === handCards[1].id &&
        Boolean(handCards[0].dual);

      const getWeaponProfile = (card, modeKey) => {
        if (!card) return null;
        if (Array.isArray(card.profiles)) {
          return card.profiles.find((p) => p && p.mode === modeKey) || null;
        }
        if (modeKey === 'melee' && (card.melee || (card.range_max === 0 && !card.magic))) return card;
        if (modeKey === 'ranged' && (card.ranged || ((card.range_max || 0) > 0 && !card.magic))) return card;
        if (modeKey === 'magic' && Boolean(card.magic)) return card;
        return null;
      };

      const describeWeapon = (actionType) => {
        const modeKey =
          actionType === ACTION_TYPES.ATTACK_MELEE
            ? 'melee'
            : actionType === ACTION_TYPES.ATTACK_RANGED
              ? 'ranged'
              : actionType === ACTION_TYPES.ATTACK_MAGIC
                ? 'magic'
                : null;
        if (!modeKey) return '';
        let matchProfile = null;
        for (const c of handCards) {
          const prof = getWeaponProfile(c, modeKey);
          if (prof) {
            matchProfile = prof;
            break;
          }
        }
        if (!matchProfile) return '';
        const rMin = matchProfile.range_min ?? 0;
        const rMax = matchProfile.range_max ?? 0;
        const dice = matchProfile.dice ?? 1;
        const acc = matchProfile.accuracy ?? 4;
        const dmg = matchProfile.damage ?? 1;
        return ` ${rMin}-${rMax}格·${dice}骰·${acc}+·傷${dmg}`;
      };

      const combatSpecs = [
        { type: ACTION_TYPES.ATTACK_MELEE, label: '⚔ 近戰' },
        { type: ACTION_TYPES.ATTACK_RANGED, label: '🏹 遠程' },
        { type: ACTION_TYPES.ATTACK_MAGIC, label: '✨ 魔法' },
        { type: ACTION_TYPES.THROW_DRAGON_BILE, label: '🧪 龍膽' },
        { type: ACTION_TYPES.IGNITE_DRAGON_FIRE, label: '🔥 龍火' },
        { type: ACTION_TYPES.BLOODLUST, label: '🩸 嗜血' },
      ];
      let count = 0;
      for (const spec of combatSpecs) {
        const act = byType.get(spec.type);
        if (!act) continue;
        const stats = describeWeapon(spec.type);
        const btn = el('button', 'btn-xs btn-primary-sm combat-bar-btn', `${spec.label}${stats}`);
        btn.type = 'button';
        btn.dataset.actionType = spec.type;
        btn.addEventListener('click', () => {
          if (spec.type === ACTION_TYPES.BLOODLUST) {
            sidebar?.handlers?.onOpenBloodlust?.(act);
          } else {
            sidebar?.handlers?.onActionIntent?.(act);
          }
        });
        dom.combatBar.appendChild(btn);
        count += 1;
      }
      if (isDualWield && count > 0) {
        dom.combatBar.appendChild(el('span', 'combat-bar-pill is-dual', '雙持 ×2'));
      }
      dom.combatBar.hidden = count === 0;
    }
  };

  const refreshMatchView = () => {
    const snap = adapter.getSnapshot();
    const questProgress = adapter.getQuestProgress();
    const activeId = snap.active_survivor_id;
    if (snap.current_phase !== PHASES.ACT_LOOP) {
      uiState.selectedActionMode = null;
      uiState.mapTargetMode = null;
    }
    if (!snap.pending_input) {
      uiState.roomOrderPicked = [];
      uiState.splitDraft = null;
    }
    const firstReadyId =
      (snap.survivor_order || []).find((id) => {
        const sv = snap.survivors?.[id];
        return sv && sv.is_alive && !sv.has_activated_this_turn;
      }) ||
      snap.survivor_order?.[0] ||
      null;
    const inspectedId = activeId || uiState.previewSurvivorId || uiState.inspectedSurvivorId || firstReadyId;
    uiState.inspectedSurvivorId = inspectedId;
    if (!activeId) {
      uiState.previewSurvivorId = inspectedId;
    } else {
      uiState.previewSurvivorId = activeId;
    }

    const availableActions = activeId ? adapter.getAvailableActions(activeId) : null;
    const dashboard = inspectedId && snap.survivors?.[inspectedId]
      ? adapter.getSurvivorDashboard(inspectedId)
      : null;

    const previewSv = !activeId && inspectedId ? snap.survivors?.[inspectedId] : null;
    const canPreviewAct = Boolean(
      !activeId &&
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
        !snap.pending_input &&
        previewSv &&
        previewSv.is_alive &&
        !previewSv.has_activated_this_turn
    );

    const legalMoves =
      availableActions?.is_active_turn && !uiState.mapTargetMode && !snap.pending_input
        ? availableActions.legal_moves || []
        : canPreviewAct && previewSv?.zone_id
          ? adapter.getLegalMoves(previewSv.zone_id) || []
          : [];
    const openableDoorIds =
      availableActions?.is_active_turn && !uiState.mapTargetMode && !snap.pending_input
        ? (availableActions.openable_doors || []).map((d) => d.door_id || d)
        : [];

    let combatTargets = [];
    if (
      activeId &&
      !uiState.mapTargetMode &&
      (uiState.selectedActionMode === ACTION_TYPES.ATTACK_RANGED ||
        uiState.selectedActionMode === ACTION_TYPES.ATTACK_MAGIC ||
        uiState.selectedActionMode === ACTION_TYPES.THROW_DRAGON_BILE ||
        uiState.selectedActionMode === ACTION_TYPES.IGNITE_DRAGON_FIRE)
    ) {
      const sv = snap.survivors[activeId];
      combatTargets = sv?.zone_id ? adapter.getVisibleZones(sv.zone_id) : [];
    }

    // WS-4: Compute S1 non-blocking map highlights for pending inputs & targeted skills/enchantments
    const mapTargetZones = [];
    const mapSourceZones = [];
    const roomOrderNumbers = new Map();
    const removableSpawnTokenIds = [];
    const targetableSurvivorIds = [];
    const pType = snap.pending_input?.type;
    const pPayload = snap.pending_input?.payload || {};

    if (pType === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
      for (const zId of pPayload.room_zone_ids || []) mapTargetZones.push(zId);
      (uiState.roomOrderPicked || []).forEach((zId, idx) => roomOrderNumbers.set(zId, idx + 1));
    } else if (pType === PENDING_INPUT_TYPES.PATH_CHOICE || pType === PENDING_INPUT_TYPES.SPLIT_CHOICE) {
      for (const zId of pPayload.next_steps || []) mapTargetZones.push(zId);
      if (pPayload.from_zone_id) mapSourceZones.push(pPayload.from_zone_id);
    } else if (pType === PENDING_INPUT_TYPES.NECRO_REMOVE) {
      for (const tid of getRemovableSpawnTokenIds(pPayload)) {
        removableSpawnTokenIds.push(tid);
        const sp =
          (snap.active_spawn_tokens || []).find((t) => t.token_id === tid || t.id === tid) ||
          (pPayload.available_spawn_tokens || []).find((t) => t && (t.token_id === tid || t.id === tid));
        if (sp?.zone_id) mapTargetZones.push(sp.zone_id);
      }
    } else if (uiState.mapTargetMode) {
      for (const zId of uiState.mapTargetMode.candidateZones || []) mapTargetZones.push(zId);
      if (uiState.mapTargetMode.sourceZoneId) mapSourceZones.push(uiState.mapTargetMode.sourceZoneId);
      for (const svId of uiState.mapTargetMode.candidateSurvivorIds || []) targetableSurvivorIds.push(svId);
    }

    mapRenderer?.render(snap, {
      legalMoves,
      combatTargets,
      mapTargetZones,
      mapSourceZones,
      roomOrderNumbers,
      removableSpawnTokenIds,
      targetableSurvivorIds,
      openableDoorIds,
      inspectedSurvivorId: inspectedId,
    });

    sidebar?.render({
      snap,
      questProgress,
      inspectedSurvivorId: inspectedId,
      availableActions,
      dashboard,
      canUndoMove: moveUndo.canUndo(),
      undoDepth: moveUndo.depth(),
    });

    renderTacticalBars(snap, availableActions);

    const isMapClickPending =
      pType === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE ||
      pType === PENDING_INPUT_TYPES.PATH_CHOICE ||
      pType === PENDING_INPUT_TYPES.SPLIT_CHOICE ||
      pType === PENDING_INPUT_TYPES.NECRO_REMOVE;

    if (snap.game_over?.is_over) {
      modals.close();
      modals.renderGameOver(snap.game_over, {
        killCounts: snap.kill_counts || null,
        onRestart: () => {
          modals.closeGameOver();
          safeRun(() => {
            adapter.startQuest(uiState.selectedQuestId, uiState.selectedSurvivors);
          });
        },
        onReturnTitle: () => {
          modals.closeGameOver();
          showScreen('title');
          refreshLoadButton();
        },
      });
    } else if (snap.pending_input && !isMapClickPending) {
      modals.renderPendingInput(
        snap.pending_input,
        snap,
        (response) => {
          runWithSpawnTracking(() => {
            const res = adapter.resolvePendingInput(response);
            modals.close();
            return res;
          });
        },
        { skillCatalog: adapter.getSkillCatalog() }
      );
    } else {
      modals.close();
    }
  };

  const openCombatPreview = (actionType, targetZoneId, { isBloodlust = false, bloodlustMode = null } = {}) => {
    const snap = adapter.getSnapshot();
    const activeId = snap.active_survivor_id;
    const sv = activeId ? snap.survivors?.[activeId] : null;
    if (!activeId || !sv) return;
    const mode = isBloodlust
      ? (bloodlustMode || 'melee')
      : actionType === ACTION_TYPES.ATTACK_MELEE
        ? 'melee'
        : actionType === ACTION_TYPES.ATTACK_RANGED
          ? 'ranged'
          : actionType === ACTION_TYPES.ATTACK_MAGIC
            ? 'magic'
            : null;
    const dash = adapter.getSurvivorDashboard(activeId);
    const weaponOptions = buildCombatWeaponOptions(sv, dash, mode);
    const weaponIds = weaponOptions.length > 0 ? [...weaponOptions[0].weaponInstanceIds] : [];
    const fetchPreview = (chosenIds) =>
      adapter.getCombatPreview(activeId, {
        targetZoneId,
        mode,
        ...(chosenIds.length > 0 ? { weaponInstanceIds: chosenIds } : {}),
      });
    const preview = fetchPreview(weaponIds);
    modals.renderCombatPreviewModal({
      preview,
      snap,
      weaponIds,
      weaponOptions,
      onSelectWeapon: (nextIds) => fetchPreview(nextIds),
      onConfirmAttack: ({ weapon_instance_ids, interactive_reroll } = {}) => {
        safeRun(() => {
          modals.close();
          uiState.mapTargetMode = null;
          const chosenIds =
            Array.isArray(weapon_instance_ids) && weapon_instance_ids.length > 0
              ? weapon_instance_ids
              : weaponIds;
          if (isBloodlust) {
            adapter.performAction({
              type: ACTION_TYPES.BLOODLUST,
              mode,
              target_zone_id: targetZoneId,
              ...(chosenIds.length > 0 ? { weapon_instance_ids: chosenIds } : {}),
              interactive_reroll: interactive_reroll !== false,
            });
          } else {
            adapter.performAction({
              type: actionType,
              target_zone_id: targetZoneId,
              ...(chosenIds.length > 0 ? { weapon_instance_ids: chosenIds } : {}),
              interactive_reroll: interactive_reroll !== false,
            });
          }
        });
      },
      onCancel: () => {
        uiState.selectedActionMode = null;
        uiState.mapTargetMode = null;
        modals.close();
        refreshMatchView();
      },
    });
  };

  mapRenderer = new MapRenderer({
    viewportEl: dom.boardViewport,
    worldEl: dom.boardWorld,
    tilesLayerEl: dom.tilesLayer,
    overlayEl: dom.boardOverlay,
    zoomReadoutEl: dom.camZoomReadout,
    onSpawnTokenClick: (tokenId) => {
      const snap = adapter.getSnapshot();
      if (snap.pending_input?.type === PENDING_INPUT_TYPES.NECRO_REMOVE) {
        const removable = getRemovableSpawnTokenIds(snap.pending_input.payload);
        if (removable.includes(tokenId)) {
          runWithSpawnTracking(() =>
            adapter.resolvePendingInput({
              type: PENDING_INPUT_TYPES.NECRO_REMOVE,
              token_id: tokenId,
            })
          );
        }
      }
    },
    onZoneClick: (zoneId) => {
      const snap = adapter.getSnapshot();
      const pType = snap.pending_input?.type;
      const pPayload = snap.pending_input?.payload || {};

      // WS-4: S1 Direct Map-Click Pending Inputs (ROOM_ORDER_CHOICE, PATH_CHOICE, SPLIT_CHOICE, NECRO_REMOVE)
      if (pType === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
        const rooms = pPayload.room_zone_ids || [];
        if (!rooms.includes(zoneId)) return;
        const idx = uiState.roomOrderPicked.indexOf(zoneId);
        if (idx !== -1) {
          uiState.roomOrderPicked.splice(idx, 1);
        } else {
          uiState.roomOrderPicked.push(zoneId);
        }
        refreshMatchView();
        return;
      }
      if (pType === PENDING_INPUT_TYPES.PATH_CHOICE) {
        if (!(pPayload.next_steps || []).includes(zoneId)) return;
        runWithSpawnTracking(() =>
          adapter.resolvePendingInput({
            type: PENDING_INPUT_TYPES.PATH_CHOICE,
            target_zone_id: zoneId,
          })
        );
        return;
      }
      if (pType === PENDING_INPUT_TYPES.SPLIT_CHOICE) {
        const steps = pPayload.next_steps || [];
        if (!steps.includes(zoneId)) return;
        const total = (pPayload.zombie_ids || []).length || 1;
        if (pPayload.mode === 'SINGLE_TIE' || total <= 1) {
          runWithSpawnTracking(() =>
            adapter.resolvePendingInput({
              type: PENDING_INPUT_TYPES.SPLIT_CHOICE,
              target_zone_id: zoneId,
            })
          );
        } else if (uiState.splitDraft) {
          const d = uiState.splitDraft;
          const cur = d.assignments[zoneId] ?? d.minP;
          if (cur < d.maxP) {
            const donor = steps.find((z) => z !== zoneId && (d.assignments[z] ?? 0) > d.minP);
            if (donor) {
              d.assignments[zoneId] = cur + 1;
              d.assignments[donor] -= 1;
              refreshMatchView();
            }
          }
        }
        return;
      }
      if (pType === PENDING_INPUT_TYPES.NECRO_REMOVE) {
        const removable = getRemovableSpawnTokenIds(pPayload);
        const candidates = [
          ...(snap.active_spawn_tokens || []),
          ...(Array.isArray(pPayload.available_spawn_tokens) ? pPayload.available_spawn_tokens : []),
        ];
        const match = candidates.find(
          (t) => t.zone_id === zoneId && removable.includes(t.token_id || t.id)
        );
        if (match) {
          runWithSpawnTracking(() =>
            adapter.resolvePendingInput({
              type: PENDING_INPUT_TYPES.NECRO_REMOVE,
              token_id: match.token_id || match.id,
            })
          );
        }
        return;
      }

      const activeId = snap.active_survivor_id;
      if (!activeId && snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE && !snap.pending_input) {
        const previewId = uiState.previewSurvivorId || uiState.inspectedSurvivorId;
        const previewSv = previewId ? snap.survivors?.[previewId] : null;
        if (previewSv && previewSv.is_alive && !previewSv.has_activated_this_turn && previewSv.zone_id) {
          const previewMoves = adapter.getLegalMoves(previewSv.zone_id) || [];
          if (previewMoves.includes(zoneId)) {
            safeRun(() => {
              moveUndo.clear();
              uiState.selectedActionMode = null;
              uiState.mapTargetMode = null;
              uiState.radialDismissedFor = null;
              uiState.radialAnchorPos = null;
              adapter.activateSurvivor(previewId);
              moveUndo.performPureMove(zoneId);
            });
          }
        }
        return;
      }
      if (!activeId || snap.current_phase !== PHASES.ACT_LOOP) return;

      // WS-4 & WS-2: Active non-blocking map-click skill / enchantment targeting
      if (uiState.mapTargetMode) {
        const tm = uiState.mapTargetMode;
        if (tm.candidateZones && tm.candidateZones.length > 0 && !tm.candidateZones.includes(zoneId)) {
          return;
        }
        if (tm.type === ACTION_TYPES.BLOODLUST) {
          const blMode = tm.selectedMode || tm.modes?.[0] || 'melee';
          uiState.mapTargetMode = null;
          openCombatPreview(ACTION_TYPES.BLOODLUST, zoneId, { isBloodlust: true, bloodlustMode: blMode });
          return;
        }
        if (tm.type === ACTION_TYPES.ENCHANT && tm.spellId === 'repulse') {
          if (tm.step === 1) {
            const pushTargets = adapter.getLegalMoves(zoneId) || [];
            uiState.mapTargetMode = {
              ...tm,
              step: 2,
              sourceZoneId: zoneId,
              candidateZones: pushTargets,
              prompt: '💨 擊退術（2/2）：點擊要將喪屍推入的相鄰開放區域',
            };
            refreshMatchView();
            return;
          }
          const cardInstanceId = tm.cardInstanceId;
          const sourceZoneId = tm.sourceZoneId;
          uiState.mapTargetMode = null;
          safeRun(() =>
            adapter.performAction({
              type: ACTION_TYPES.ENCHANT,
              card_instance_id: cardInstanceId,
              source_zone_id: sourceZoneId,
              destination_zone_id: zoneId,
            })
          );
          return;
        }
        if (tm.type === ACTION_TYPES.ENCHANT && tm.spellId === 'speed' && tm.step === 2) {
          const pathIds = tm.pathsMap?.get(zoneId) || [zoneId];
          const cardInstanceId = tm.cardInstanceId;
          const targetSurvivorId = tm.targetSurvivorId;
          uiState.mapTargetMode = null;
          safeRun(() =>
            adapter.performAction({
              type: ACTION_TYPES.ENCHANT,
              card_instance_id: cardInstanceId,
              target_survivor_id: targetSurvivorId,
              destination_zone_id: zoneId,
              path_zone_ids: pathIds,
            })
          );
          return;
        }
        if (tm.type === ACTION_TYPES.LIFESAVER) {
          uiState.mapTargetMode = null;
          safeRun(() =>
            adapter.performAction({
              type: ACTION_TYPES.LIFESAVER,
              source_zone_id: zoneId,
              target_zone_id: zoneId,
            })
          );
          return;
        }
        if (tm.type === ACTION_TYPES.MANA_BLAST) {
          uiState.mapTargetMode = null;
          safeRun(() =>
            adapter.performAction({
              type: ACTION_TYPES.MANA_BLAST,
              target_zone_id: zoneId,
              interactive_reroll: true,
            })
          );
          return;
        }
        if (tm.candidateZones && tm.candidateZones.includes(zoneId)) {
          const actionType = tm.type;
          uiState.mapTargetMode = null;
          safeRun(() =>
            adapter.performAction({
              type: actionType,
              target_zone_id: zoneId,
            })
          );
          return;
        }
        return;
      }

      if (
        uiState.selectedActionMode === ACTION_TYPES.ATTACK_RANGED ||
        uiState.selectedActionMode === ACTION_TYPES.ATTACK_MAGIC
      ) {
        const mode = uiState.selectedActionMode;
        uiState.selectedActionMode = null;
        openCombatPreview(mode, zoneId);
        return;
      }

      if (
        uiState.selectedActionMode === ACTION_TYPES.THROW_DRAGON_BILE ||
        uiState.selectedActionMode === ACTION_TYPES.IGNITE_DRAGON_FIRE
      ) {
        const mode = uiState.selectedActionMode;
        uiState.selectedActionMode = null;
        safeRun(() => {
          adapter.performAction({ type: mode, target_zone_id: zoneId });
        });
        return;
      }

      const avail = adapter.getAvailableActions(activeId);
      if ((avail.legal_moves || []).includes(zoneId)) {
        safeRun(() => {
          moveUndo.performPureMove(zoneId);
        });
      }
    },
    onDoorClick: (doorId) => {
      const snap = adapter.getSnapshot();
      if (!snap.active_survivor_id && snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE && !snap.pending_input) {
        const previewId = uiState.previewSurvivorId || uiState.inspectedSurvivorId;
        const previewSv = previewId ? snap.survivors?.[previewId] : null;
        if (previewSv && previewSv.is_alive && !previewSv.has_activated_this_turn) {
          runWithSpawnTracking(() => {
            moveUndo.clear();
            adapter.activateSurvivor(previewId);
            return adapter.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: doorId });
          });
        }
        return;
      }
      if (!snap.active_survivor_id || snap.current_phase !== PHASES.ACT_LOOP) return;
      runWithSpawnTracking(() =>
        adapter.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: doorId })
      );
    },
    onSurvivorClick: (svId, clickPos = null) => {
      const snap = adapter.getSnapshot();
      const sv = snap.survivors?.[svId];

      // WS-4 & WS-2: Direct map-click survivor targeting (HEALING, INVISIBILITY, SPEED step 1, BORN_LEADER)
      if (uiState.mapTargetMode && Array.isArray(uiState.mapTargetMode.candidateSurvivorIds)) {
        const tm = uiState.mapTargetMode;
        if (tm.candidateSurvivorIds.includes(svId)) {
          if (tm.type === ACTION_TYPES.BORN_LEADER) {
            uiState.mapTargetMode = null;
            safeRun(() =>
              adapter.performAction({
                type: ACTION_TYPES.BORN_LEADER,
                target_survivor_id: svId,
              })
            );
            return;
          }
          if (tm.type === ACTION_TYPES.ENCHANT && (tm.spellId === 'healing' || tm.spellId === 'invisibility')) {
            const cardInstanceId = tm.cardInstanceId;
            uiState.mapTargetMode = null;
            safeRun(() =>
              adapter.performAction({
                type: ACTION_TYPES.ENCHANT,
                card_instance_id: cardInstanceId,
                target_survivor_id: svId,
              })
            );
            return;
          }
          if (tm.type === ACTION_TYPES.ENCHANT && tm.spellId === 'speed' && tm.step === 1) {
            const targetSv = snap.survivors?.[svId];
            const pathsMap = tm.bfsPathsFrom ? tm.bfsPathsFrom(targetSv.zone_id, 2) : new Map();
            uiState.mapTargetMode = {
              ...tm,
              step: 2,
              targetSurvivorId: svId,
              sourceZoneId: targetSv.zone_id,
              candidateSurvivorIds: null,
              pathsMap,
              candidateZones: [...pathsMap.keys()],
              prompt: `⚡ 加速術（2/2）：點擊「${targetSv.name || svId}」欲移動之 1–2 步目標格`,
            };
            refreshMatchView();
            return;
          }
        }
      }

      uiState.inspectedSurvivorId = svId;
      if (!snap.active_survivor_id) {
        uiState.previewSurvivorId = svId;
      }
      if (!sv || !sv.is_alive) {
        refreshMatchView();
        return;
      }
      // If clicking an already-DONE survivor, only inspect their sidebar card (never re-activate or show error)
      if (sv.has_activated_this_turn && sv.id !== snap.active_survivor_id) {
        refreshMatchView();
        return;
      }
      // Clicking currently active survivor re-opens & positions the SVG radial menu beside them
      if (snap.current_phase === PHASES.ACT_LOOP && sv.id === snap.active_survivor_id) {
        uiState.radialDismissedFor = null;
        uiState.radialAnchorPos = clickPos;
        refreshMatchView();
        return;
      }
      // M2-7: Preview-before-lock in Players Phase (active_survivor_id === null):
      // Clicking a ready survivor on the map ONLY previews their dashboard; never calls activateSurvivor().
      if (
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
        !snap.active_survivor_id &&
        !snap.pending_input &&
        !sv.has_activated_this_turn
      ) {
        uiState.previewSurvivorId = svId;
        uiState.inspectedSurvivorId = svId;
        uiState.selectedActionMode = null;
        uiState.mapTargetMode = null;
        refreshMatchView();
        return;
      }
      refreshMatchView();
    },
  });

  vfx = new VfxController({
    leftStageEl: dom.leftStage,
    diceStageEl: dom.diceStage,
    spawnFlashEl: dom.spawnFlash,
    searchCardEl: dom.searchCardOverlay,
    deathCutinEl: dom.deathCutin,
    mapRenderer,
  });

  const beginSurvivorAction = (svId) => {
    const snap = adapter.getSnapshot();
    const sv = snap.survivors?.[svId];
    uiState.inspectedSurvivorId = svId;
    uiState.previewSurvivorId = svId;
    if (!sv || !sv.is_alive || sv.has_activated_this_turn) {
      refreshMatchView();
      return;
    }
    moveUndo.clear();
    uiState.selectedActionMode = null;
    uiState.mapTargetMode = null;
    uiState.radialDismissedFor = null;
    uiState.radialAnchorPos = null;
    safeRun(() => adapter.activateSurvivor(svId));
  };

  sidebar = new SidebarRenderer({
    scrollBodyEl: dom.sidebarScrollBody,
    pinnedFooterEl: dom.sidebarPinnedFooter,
    handlers: {
      onBeginSurvivorAction: beginSurvivorAction,
      onActivateSurvivor: beginSurvivorAction,
      onInspectSurvivor: (svId) => {
        uiState.inspectedSurvivorId = svId;
        if (!adapter.getSnapshot().active_survivor_id) {
          uiState.previewSurvivorId = svId;
        }
        refreshMatchView();
      },
      onUndoMove: () => {
        safeRun(() => {
          if (moveUndo.undo()) {
            uiState.selectedActionMode = null;
            uiState.mapTargetMode = null;
            appendTextLog('↩ 已回退上一步純移動');
            showActionToast('↩ 已回退上一步純移動', 'info');
          }
        });
      },
      onFocusRadialMenu: () => {
        uiState.radialDismissedFor = null;
        uiState.radialAnchorPos = null;
        refreshMatchView();
        if (dom.radialMenu) {
          dom.radialMenu.hidden = false;
          dom.radialMenu.classList.remove('is-pulsing');
          void dom.radialMenu.offsetWidth;
          dom.radialMenu.classList.add('is-pulsing');
        }
      },
      onOpenCharId: (svId) => {
        const snap = adapter.getSnapshot();
        const sv = snap.survivors?.[svId];
        if (sv) modals.renderCharId(sv, adapter.getSurvivorSkillState(svId));
      },
      onOpenReorganize: (svId) => {
        const snap = adapter.getSnapshot();
        const sv = snap.survivors?.[svId];
        if (!sv) return;
        const avail = adapter.getAvailableActions(svId);
        const reorgAct = (avail?.actions || []).find((a) => a.type === ACTION_TYPES.REORGANIZE);
        modals.renderReorganizeModal({
          survivor: sv,
          dashboard: adapter.getSurvivorDashboard(svId),
          apCost: reorgAct?.ap_cost ?? 1,
          onConfirm: (layout) => {
            safeRun(() => {
              modals.close();
              adapter.performAction({ type: ACTION_TYPES.REORGANIZE, layout });
            });
          },
          onCancel: () => modals.close(),
        });
      },
      onConsumeFood: (cardInstanceId) => {
        safeRun(() =>
          adapter.performAction({
            type: ACTION_TYPES.CONSUME_FOOD,
            card_instance_id: cardInstanceId,
          })
        );
      },
      onOpenBloodlust: (act) => {
        const snap = adapter.getSnapshot();
        const activeId = snap.active_survivor_id;
        const sv = snap.survivors?.[activeId];
        if (!sv) return;
        const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.BLOODLUST, activeId);
        const modes = Array.isArray(act?.modes) && act.modes.length > 0 ? act.modes : ['melee'];
        uiState.selectedActionMode = null;
        uiState.mapTargetMode = {
          type: ACTION_TYPES.BLOODLUST,
          modes,
          selectedMode: modes[0],
          candidateZones,
          prompt: '🩸 嗜血突襲：請直接點擊地圖上 1–2 格內含喪屍的藍色高亮目標格',
        };
        refreshMatchView();
      },
      onOpenEnchant: (spell) => {
        const snap = adapter.getSnapshot();
        const activeId = snap.active_survivor_id;
        const sv = snap.survivors?.[activeId];
        if (!sv || !spell) return;
        const spellId = String(spell.id || '').toLowerCase();
        const cand = buildActionIntentCandidates(adapter, ACTION_TYPES.ENCHANT, activeId);
        uiState.selectedActionMode = null;
        if (spellId === 'healing' || spellId === 'invisibility') {
          uiState.mapTargetMode = {
            type: ACTION_TYPES.ENCHANT,
            spellId,
            cardInstanceId: spell.instance_id,
            candidateSurvivorIds: (cand.losSurvivors || []).map((s) => s.id),
            prompt:
              spellId === 'healing'
                ? '✨ 治癒術：請直接點擊視線範圍內高亮的倖存者（可選自己）'
                : '👻 隱身術：請直接點擊視線範圍內高亮的倖存者（可選自己）',
          };
        } else if (spellId === 'repulse') {
          uiState.mapTargetMode = {
            type: ACTION_TYPES.ENCHANT,
            spellId: 'repulse',
            step: 1,
            cardInstanceId: spell.instance_id,
            candidateZones: cand.repulseSourceZones || [],
            prompt: '💨 擊退術（1/2）：請直接點擊視線範圍內含喪屍的藍色高亮區域',
          };
        } else if (spellId === 'speed') {
          uiState.mapTargetMode = {
            type: ACTION_TYPES.ENCHANT,
            spellId: 'speed',
            step: 1,
            cardInstanceId: spell.instance_id,
            candidateSurvivorIds: (cand.speedSurvivors || []).map((s) => s.id),
            bfsPathsFrom: cand.bfsPathsFrom,
            prompt: '⚡ 加速術（1/2）：請直接點擊視線內位於無喪屍格的高亮倖存者',
          };
        } else {
          uiState.mapTargetMode = null;
        }
        refreshMatchView();
      },
      onActionIntent: (act) => {
        const snap = adapter.getSnapshot();
        const activeId = snap.active_survivor_id;
        const sv = activeId ? snap.survivors?.[activeId] : null;
        if (act.type === ACTION_TYPES.MOVE) {
          uiState.selectedActionMode = null;
          uiState.mapTargetMode = null;
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.ATTACK_MELEE && sv?.zone_id) {
          uiState.mapTargetMode = null;
          openCombatPreview(ACTION_TYPES.ATTACK_MELEE, sv.zone_id);
          return;
        }
        if (act.type === ACTION_TYPES.ATTACK_RANGED || act.type === ACTION_TYPES.ATTACK_MAGIC) {
          uiState.mapTargetMode = null;
          uiState.selectedActionMode = act.type;
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.THROW_DRAGON_BILE) {
          uiState.mapTargetMode = null;
          uiState.selectedActionMode = ACTION_TYPES.THROW_DRAGON_BILE;
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.IGNITE_DRAGON_FIRE) {
          uiState.mapTargetMode = null;
          uiState.selectedActionMode = ACTION_TYPES.IGNITE_DRAGON_FIRE;
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.CONSUME_FOOD && act.food_cards?.[0]) {
          safeRun(() =>
            adapter.performAction({
              type: ACTION_TYPES.CONSUME_FOOD,
              card_instance_id: act.food_cards[0].instance_id,
            })
          );
          return;
        }
        if (act.type === ACTION_TYPES.TRADE && sv) {
          const { partners } = buildActionIntentCandidates(adapter, ACTION_TYPES.TRADE, activeId);
          modals.renderTradeModal({
            activeSurvivor: sv,
            partners,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.RELOAD && sv) {
          const { weapons } = buildActionIntentCandidates(adapter, ACTION_TYPES.RELOAD, activeId);
          modals.renderReloadModal({
            weapons,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (
          sv &&
          (act.type === ACTION_TYPES.SPRINT ||
            act.type === ACTION_TYPES.CHARGE ||
            act.type === ACTION_TYPES.JUMP ||
            act.type === ACTION_TYPES.SHOVE ||
            act.type === ACTION_TYPES.LIFESAVER ||
            act.type === ACTION_TYPES.MANA_BLAST ||
            act.type === ACTION_TYPES.TAUNT ||
            act.type === ACTION_TYPES.LOUD)
        ) {
          const { candidateZones } = buildActionIntentCandidates(adapter, act.type, activeId);
          const promptMap = {
            [ACTION_TYPES.SPRINT]: '🏃 衝刺：點擊地圖上 2–3 格內藍色高亮目標格',
            [ACTION_TYPES.CHARGE]: '⚔ 衝鋒：點擊地圖上 1–2 格內含喪屍的藍色高亮目標格',
            [ACTION_TYPES.JUMP]: '🦘 跳躍：點擊地圖上 2 格距離的藍色高亮落點',
            [ACTION_TYPES.SHOVE]: '🛡 推擊：點擊要將喪屍推入的相鄰藍色高亮區域',
            [ACTION_TYPES.LIFESAVER]: '🪢 救星：點擊相鄰含隊友與喪屍的藍色高亮危險區域',
            [ACTION_TYPES.MANA_BLAST]: '🔮 魔力爆破：點擊視線內藍色高亮目標區域',
            [ACTION_TYPES.TAUNT]: '📢 嘲諷：點擊視線內含喪屍的藍色高亮區域',
            [ACTION_TYPES.LOUD]: '🔔 製造巨響：點擊視線內放置噪音的藍色高亮區域',
          };
          uiState.selectedActionMode = null;
          uiState.mapTargetMode = {
            type: act.type,
            candidateZones: candidateZones || [],
            prompt: promptMap[act.type] || '請直接點擊地圖上藍色高亮區域',
          };
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.BORN_LEADER && sv) {
          const { candidates } = buildActionIntentCandidates(adapter, ACTION_TYPES.BORN_LEADER, activeId);
          uiState.selectedActionMode = null;
          uiState.mapTargetMode = {
            type: ACTION_TYPES.BORN_LEADER,
            candidateSurvivorIds: (candidates || []).map((c) => c.id),
            prompt: '🎖 天生領袖：請直接點擊地圖上高亮的隊友贈送 1 次免費行動',
          };
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.TRANSMUTATION && sv) {
          const { cards } = buildActionIntentCandidates(adapter, ACTION_TYPES.TRANSMUTATION, activeId);
          modals.renderCardSkillModal({
            title: '⚗ 鍊金轉換',
            description: '選擇 1 張欲棄置並立即重抽的裝備卡：',
            actionType: ACTION_TYPES.TRANSMUTATION,
            cards,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        safeRun(() => adapter.performAction({ type: act.type }));
      },
      onEndSurvivorActivation: () =>
        safeRun(() => {
          moveUndo.clear();
          uiState.selectedActionMode = null;
          uiState.mapTargetMode = null;
          uiState.radialDismissedFor = null;
          uiState.radialAnchorPos = null;
          adapter.endSurvivorActivation();
          const nextSnap = adapter.getSnapshot();
          const nextReady = (nextSnap.survivor_order || [])
            .map((id) => nextSnap.survivors?.[id])
            .find((s) => s && s.is_alive && !s.has_activated_this_turn);
          if (nextReady) {
            uiState.inspectedSurvivorId = nextReady.id;
            uiState.previewSurvivorId = nextReady.id;
          }
        }),
      onAdvanceZombiesPhase: () => {
        moveUndo.clear();
        uiState.selectedActionMode = null;
        uiState.mapTargetMode = null;
        return runZombiePhaseWithVfx();
      },
      onAdvanceEndPhase: () => {
        moveUndo.clear();
        uiState.selectedActionMode = null;
        uiState.mapTargetMode = null;
        return safeRun(() => adapter.advanceEndPhase());
      },
      onReopenPendingModal: () => refreshMatchView(),
    },
  });

  adapter.subscribeAll((evName, payload) => {
    moveUndo.handleEvent(evName);
    appendLog(evName, payload);
    if (evName === EVENTS.DOOR_OPENED) {
      if (Array.isArray(payload?.rolls) && payload.rolls.length > 0) {
        showActionToast(formatEventLogZh(evName, payload, adapter.getSnapshot()), 'success');
      }
    } else if (evName === EVENTS.DOOR_OPEN_FAILED) {
      showActionToast(formatEventLogZh(evName, payload, adapter.getSnapshot()), 'danger');
    } else if (evName === EVENTS.ZOMBIE_MOVED) {
      if (isCapturingZombieMoves) {
        capturedZombieMoves.push({
          zombie_id: payload?.zombie_id,
          zombie_type: payload?.zombie_type || 'walker',
          from_zone_id: payload?.from_zone_id || payload?.from_zone,
          to_zone_id: payload?.to_zone_id || payload?.to_zone,
        });
      }
    } else if (evName === EVENTS.SEARCH_RESOLVED) {
      const drawn = Array.isArray(payload?.drawn_cards) ? payload.drawn_cards : [];
      let aaahhShown = 0;
      for (const card of drawn) {
        const cardId = card?.id || null;
        if (cardId === 'aaahh') {
          aaahhShown += 1;
          vfx.showSearchCardOverlay({
            cardId: 'aaahh',
            cardNameZh: '伏擊！',
            title: '伏擊！',
            summaryText: '伏擊！出現 1 隻行屍',
            isTrap: true,
          });
        } else {
          const nameZh = getCardNameZh(card);
          vfx.showSearchCardOverlay({
            cardId,
            cardNameZh: nameZh,
            title: '搜索獲得',
            summaryText: `搜索獲得：${nameZh}`,
            isTrap: false,
          });
        }
      }
      const aaahhTotal = Number(payload?.aaahh_triggered || 0);
      for (let i = aaahhShown; i < aaahhTotal; i += 1) {
        vfx.showSearchCardOverlay({
          cardId: 'aaahh',
          cardNameZh: '伏擊！',
          title: '伏擊！',
          summaryText: '伏擊！出現 1 隻行屍',
          isTrap: true,
        });
      }
      if (drawn.length === 0 && aaahhTotal === 0 && !payload?.paused) {
        vfx.showSearchCardOverlay({
          cardId: null,
          title: '搜索結果',
          summaryText: '未發現可用裝備',
          isTrap: false,
        });
      }
    } else if (evName === EVENTS.COMBAT_ATTACK_RESOLVED) {
      if (pendingAttackDice && !pendingAttackDice.flushed) {
        const prev = pendingAttackDice;
        prev.flushed = true;
        pendingAttackDice = null;
        vfx.showDiceRoll({ ...prev.payload, killed_types: prev.killed_types });
      }
      const batch = { payload, killed_types: [], flushed: false };
      pendingAttackDice = batch;
      queueMicrotask(() => {
        if (batch.flushed) return;
        batch.flushed = true;
        if (pendingAttackDice === batch) {
          pendingAttackDice = null;
        }
        vfx.showDiceRoll({ ...batch.payload, killed_types: batch.killed_types });
      });
      const snap = adapter.getSnapshot();
      const sv = payload?.survivor_id ? snap.survivors?.[payload.survivor_id] : null;
      if (sv?.zone_id && payload?.target_zone_id && sv.zone_id !== payload.target_zone_id) {
        const variant =
          (payload.action_type || payload.attack_type) === ACTION_TYPES.ATTACK_MAGIC
            ? 'magic'
            : 'arrow';
        vfx.playProjectileTrail(sv.zone_id, payload.target_zone_id, variant);
      }
    } else if (evName === EVENTS.ZOMBIE_KILLED) {
      if (pendingAttackDice) {
        pendingAttackDice.killed_types.push(payload?.zombie_type || 'walker');
      }
    } else if (evName === EVENTS.ENCHANTMENT_CAST) {
      const targetZone = payload?.target_zone_id || adapter.getSnapshot().survivors?.[payload?.target_survivor_id || payload?.survivor_id]?.zone_id;
      if (targetZone) vfx.playSpellAura(targetZone, payload?.spell_id || payload?.card_id || 'healing');
    } else if (evName === EVENTS.ARMOR_ROLL_RESOLVED) {
      const blocked =
        payload?.hit_count != null && payload?.unblocked_hits != null
          ? Math.max(0, (payload.hit_count || 0) - (payload.unblocked_hits || 0))
          : (payload?.blocked_wounds || 0);
      const svZone = adapter.getSnapshot().survivors?.[payload?.survivor_id]?.zone_id;
      if (svZone && blocked > 0) {
        vfx.playArmorBlockFlash(svZone, blocked);
      }
    } else if (evName === EVENTS.SURVIVOR_LEVELED_UP) {
      const svZone = adapter.getSnapshot().survivors?.[payload?.survivor_id]?.zone_id;
      if (svZone) vfx.playLevelUpRadiance(svZone, payload?.new_level || payload?.tier || 'YELLOW');
    } else if (evName === EVENTS.DRAGON_FIRE_IGNITED) {
      vfx.playDragonFireExplosion(payload.zone_id, (payload.killed_zombies || []).length);
    } else if (evName === EVENTS.SURVIVOR_DIED) {
      const deadName = adapter.getSnapshot()?.survivors?.[payload.survivor_id]?.name || payload.survivor_id;
      vfx.showSurvivorDeathCutin(deadName);
    } else if (evName === EVENTS.ZOMBIE_SPAWNED) {
      vfx.playZonePulse(payload.zone_id, 'spawn');
    } else if (
      evName === EVENTS.ZOMBIE_EXTRA_ACTIVATION ||
      evName === EVENTS.ZOMBIE_POOL_EXHAUSTED
    ) {
      const zName = ZOMBIE_ZH[payload?.zombie_type] || '喪屍';
      const snap = adapter.getSnapshot();
      vfx.showSpawnFlashCard({
        title: '⚡ 額外行動',
        dangerLevel: snap?.team_max_danger_level || 'BLUE',
        summaryText:
          evName === EVENTS.ZOMBIE_POOL_EXHAUSTED
            ? `⚡ ${zName} 模型池耗盡，全場 ${zName} 立即獲得額外行動！`
            : `⚡ 全場 ${zName} 立即獲得額外行動！`,
        isCrisis: true,
      });
    }
  });

  // Camera toolbar bindings
  dom.btnCamReset?.addEventListener('click', () => mapRenderer.resetView());
  dom.btnCamZoomIn?.addEventListener('click', () => mapRenderer.zoomBy(1.15));
  dom.btnCamZoomOut?.addEventListener('click', () => mapRenderer.zoomBy(0.87));
  dom.btnCamRotL?.addEventListener('click', () => mapRenderer.rotateBy(-90));
  dom.btnCamRotR?.addEventListener('click', () => mapRenderer.rotateBy(90));
  dom.btnCamTilt?.addEventListener('click', () => {
    const on = mapRenderer.toggleTilt();
    dom.btnCamTilt?.classList.toggle('is-active', on);
  });

  // Log & System Menu bindings
  dom.btnToggleLog?.addEventListener('click', () => {
    if (dom.actionLogDrawer) dom.actionLogDrawer.hidden = !dom.actionLogDrawer.hidden;
  });
  dom.btnCloseLog?.addEventListener('click', () => {
    if (dom.actionLogDrawer) dom.actionLogDrawer.hidden = true;
  });
  dom.btnToggleSystem?.addEventListener('click', () => {
    if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = false;
  });
  dom.btnCloseSystem?.addEventListener('click', () => {
    if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = true;
  });
  dom.btnSysSaveNow?.addEventListener('click', () => {
    safeRun(() => {
      SaveManager.save(adapter.exportSavePayload());
      appendTextLog('已儲存目前進度');
      refreshLoadButton();
    });
  });
  dom.btnSysExportSave?.addEventListener('click', () => {
    safeRun(() => {
      SaveManager.downloadJsonBackup(adapter.exportSavePayload());
      appendTextLog('已匯出存檔備份');
    });
  });
  dom.btnSysImportSave?.addEventListener('click', () => dom.inputImportSave?.click());
  dom.inputImportSave?.addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = SaveManager.parseUploadedJson(text);
      adapter.loadFromSavePayload(payload);
      syncUiStateFromSnapshot();
      persistAutosave();
      if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = true;
      showScreen('match');
      refreshMatchView();
      appendTextLog('已匯入並讀取存檔');
    } catch (err) {
      appendTextLog(`匯入存檔失敗：${err?.message || '檔案無效'}`);
    } finally {
      ev.target.value = '';
    }
  });
  dom.btnSysSpeed?.addEventListener('click', () => {
    uiState.speedMultiplier = uiState.speedMultiplier === 1 ? 2 : 1;
    vfx.setSpeedMultiplier(uiState.speedMultiplier);
    if (dom.btnSysSpeed) {
      dom.btnSysSpeed.textContent = `⏩ 動畫速度：${uiState.speedMultiplier}倍`;
    }
  });
  dom.btnSysRestart?.addEventListener('click', () => {
    if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = true;
    safeRun(() => adapter.startQuest(uiState.selectedQuestId, uiState.selectedSurvivors));
  });
  dom.btnSysTitle?.addEventListener('click', () => {
    if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = true;
    showScreen('title');
    refreshLoadButton();
  });

  // Setup Wizard
  const renderWizard = () => {
    if (!dom.wizardBody) return;
    dom.wizardBody.innerHTML = '';
    const quests = adapter.getQuestList();
    const roster = adapter.getSurvivorRoster().official || [];
    const currentQuest = quests.find((q) => q.quest_id === uiState.selectedQuestId) || quests[0];

    dom.wizardStepper?.querySelectorAll('li').forEach((li) => {
      li.classList.toggle('is-current', Number(li.dataset.step) === uiState.wizardStep);
    });

    if (uiState.wizardStep === 1) {
      const grid = el('div', 'wizard-grid');
      for (const q of quests) {
        const btn = el('button', `wizard-card${q.quest_id === uiState.selectedQuestId ? ' is-selected' : ''}`);
        btn.type = 'button';
        const qNum = String(q.quest_id || '').replace(/^quest_/, '任務 ');
        const diffZh = DIFFICULTY_ZH[String(q.difficulty || '').toLowerCase()] || '中等';
        const qTitleZh = QUEST_ZH_TITLES[q.quest_id] || q.title;
        const countText = q.required_survivor_count
          ? `固定 ${q.required_survivor_count} 名倖存者`
          : '2–6 名倖存者';
        btn.append(
          el('div', 'wizard-card-kicker', `${qNum} · ${diffZh}`),
          el('div', 'wizard-card-title', qTitleZh),
          el('div', 'wizard-card-sub', `${q.tile_count} 塊板塊 · ${countText}`)
        );
        btn.addEventListener('click', () => {
          uiState.selectedQuestId = q.quest_id;
          if (q.required_survivor_count) {
            uiState.survivorCount = q.required_survivor_count;
            uiState.selectedSurvivors = roster.slice(0, uiState.survivorCount).map((s) => s.id);
          }
          renderWizard();
        });
        grid.appendChild(btn);
      }
      dom.wizardBody.appendChild(grid);
    } else if (uiState.wizardStep === 2) {
      const fixed = currentQuest?.required_survivor_count || null;
      const wrap = el('div', 'wizard-count-row');
      for (let n = 2; n <= 6; n += 1) {
        const btn = el('button', `wizard-card${uiState.survivorCount === n ? ' is-selected' : ''}`, `${n} 名倖存者`);
        btn.type = 'button';
        if (fixed && n !== fixed) btn.disabled = true;
        btn.addEventListener('click', () => {
          uiState.survivorCount = n;
          uiState.selectedSurvivors = roster.slice(0, n).map((s) => s.id);
          renderWizard();
        });
        wrap.appendChild(btn);
      }
      dom.wizardBody.appendChild(wrap);
    } else {
      const grid = el('div', 'wizard-grid');
      for (const sv of roster) {
        const selected = uiState.selectedSurvivors.includes(sv.id);
        const btn = el('button', `wizard-card${selected ? ' is-selected' : ''}`);
        btn.type = 'button';
        const img = el('img', 'wizard-sv-img');
        img.alt = sv.name;
        applyImageAsset(img, AssetRegistry.getSurvivorAsset(sv));
        const blueNames = (sv.skills?.blue || sv.skills_tree?.blue || [])
          .map((id) => getSkillZh(id).zhName)
          .join('、');
        btn.append(img, el('div', 'wizard-card-title', sv.name), el('div', 'wizard-card-sub', `藍技：${blueNames}`));
        btn.addEventListener('click', () => {
          if (selected) {
            uiState.selectedSurvivors = uiState.selectedSurvivors.filter((id) => id !== sv.id);
          } else if (uiState.selectedSurvivors.length < uiState.survivorCount) {
            uiState.selectedSurvivors = [...uiState.selectedSurvivors, sv.id];
          }
          renderWizard();
        });
        grid.appendChild(btn);
      }
      dom.wizardBody.appendChild(grid);
    }

    if (dom.btnWizardBack) dom.btnWizardBack.disabled = uiState.wizardStep === 1;
    if (dom.btnWizardRandom) dom.btnWizardRandom.hidden = uiState.wizardStep !== 3;
    if (dom.btnWizardNext) dom.btnWizardNext.hidden = uiState.wizardStep === 3;
    if (dom.btnWizardStart) {
      dom.btnWizardStart.hidden = uiState.wizardStep !== 3;
      dom.btnWizardStart.disabled = uiState.selectedSurvivors.length !== uiState.survivorCount;
    }
    if (dom.wizardFooterHint) {
      const qTitleZh = QUEST_ZH_TITLES[currentQuest?.quest_id] || currentQuest?.title || '';
      dom.wizardFooterHint.textContent = `任務：${qTitleZh} · 已選 ${uiState.selectedSurvivors.length}/${uiState.survivorCount} 人`;
    }
  };

  dom.btnNewGame?.addEventListener('click', () => {
    uiState.wizardStep = 1;
    showScreen('wizard');
    renderWizard();
  });
  dom.btnLoadGame?.addEventListener('click', () => {
    safeRun(
      () => {
        const payload = SaveManager.load();
        if (!payload) return;
        moveUndo.clear();
        uiState.previewSurvivorId = null;
        adapter.loadFromSavePayload(payload);
        syncUiStateFromSnapshot();
        showScreen('match');
      },
      { autosave: false }
    );
  });
  dom.btnWizardCancel?.addEventListener('click', () => showScreen('title'));
  dom.btnWizardBack?.addEventListener('click', () => {
    uiState.wizardStep = Math.max(1, uiState.wizardStep - 1);
    renderWizard();
  });
  dom.btnWizardRandom?.addEventListener('click', () => {
    const roster = [...(adapter.getSurvivorRoster().official || [])];
    for (let i = roster.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [roster[i], roster[j]] = [roster[j], roster[i]];
    }
    uiState.selectedSurvivors = roster.slice(0, uiState.survivorCount).map((s) => s.id);
    renderWizard();
  });
  dom.btnWizardNext?.addEventListener('click', () => {
    uiState.wizardStep = Math.min(3, uiState.wizardStep + 1);
    renderWizard();
  });
  dom.btnWizardStart?.addEventListener('click', () => {
    safeRun(() => {
      moveUndo.clear();
      uiState.previewSurvivorId = null;
      adapter.startQuest(uiState.selectedQuestId, uiState.selectedSurvivors);
      showScreen('match');
    });
  });

  // Boot Fantasy Datasets (with explicit APP_ERROR recovery controls)
  const bootDatasets = async () => {
    try {
      if (dom.titleBootStatus) {
        dom.titleBootStatus.textContent = '載入遊戲資料中…';
      }
      const datasets = await BrowserDataLoader.loadAllFromBrowser('./data');
      spawnCardMap = new Map((datasets.spawn?.cards || []).map((c) => [Number(c.id), c]));
      const bootRes = adapter.boot(datasets);
      if (!bootRes.ok) {
        throw new Error(`核心初始化失敗`);
      }
      if (dom.titleBootStatus) {
        dom.titleBootStatus.textContent = '✓ 黑死病核心已就緒';
      }
      refreshLoadButton();
    } catch (err) {
      const msg = err?.message || String(err);
      if (dom.titleBootStatus) {
        dom.titleBootStatus.innerHTML = '';
        dom.titleBootStatus.appendChild(el('div', 'modal-alert is-danger', `✕ 載入失敗：${msg}`));
        const recRow = el('div', 'modal-footer-row');
        const retryBtn = el('button', 'btn-primary-sm', '🔄 重試載入');
        retryBtn.type = 'button';
        retryBtn.addEventListener('click', () => bootDatasets());
        const titleBtn = el('button', 'btn-secondary-sm', '🏠 返回主畫面');
        titleBtn.type = 'button';
        titleBtn.addEventListener('click', () => showScreen('title'));
        recRow.append(retryBtn, titleBtn);
        dom.titleBootStatus.appendChild(recRow);
      }
      showBanner(msg, true);
    }
  };
  await bootDatasets();

  return adapter;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    mountFantasyApp();
  });
}

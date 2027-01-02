/**
 * Zombicide: Black Plague (V4 Fantasy) — Right Sidebar Renderer (M2-2 Dumb UI)
 *
 * Driven 100% by GameEngine read-only plugs:
 *   - getSnapshot()
 *   - getQuestProgress()
 *   - getAvailableActions(survivorId)
 *   - getSurvivorDashboard(survivorId)
 *
 * M2-2 Features:
 *   1. Full 8-Slot Visual Dashboard (Left Hand, Right Hand, Body Armor, Backpack[0..4]) with Card Artwork
 *   2. Independent 3-HP Health Bar (wounds never occupy equipment slots) + XP Progress Bar (7 / 19 / 43)
 *   3. 0 AP Food Card Consume buttons (apples / salted_meat / water) even at ap_remaining === 0
 *   4. Reorganize Backpack button (opens 0-AP preview / 1-AP confirm modal)
 *   5. Bloodlust, 4 Enchantments (Healing/Invisibility/Repulse/Speed), Dragon Bile / Dragon Fire buttons
 *   6. Expandable 11-Quest Progress Tracker (ordered steps, unlocked doors & vaults)
 */

import { ACTION_TYPES, DANGER_LEVEL_THRESHOLDS, PENDING_INPUT_TYPES, PHASES } from '../core/Constants.js';
import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';
import {
  DANGER_ZH,
  QUEST_ZH_TITLES,
  bindPressHoldSkillButton,
  getCardNameZh,
  getSkillZh,
} from './SkillDictionary.js';

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

const BP_SVG_PATHS = Object.freeze({
  sword: '<path d="M14.5 3.5l2 2-8.5 8.5-3 1 1-3 8.5-8.5z"/><path d="M11 7l2 2"/><path d="M4 16l2-2"/>',
  bow: '<path d="M5 19c6-2 10-6 12-12"/><path d="M5 19L17 7"/><path d="M13 5h4v4"/>',
  staff: '<path d="M5 19L15 9"/><circle cx="16.5" cy="7.5" r="2.5"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/>',
  door: '<rect x="5" y="3" width="10" height="18" rx="1"/><circle cx="12.5" cy="12" r="1"/>',
  fire: '<path d="M12 3c2 3 5 5 5 9a5 5 0 1 1-10 0c0-2 1-4 2.5-5.5 0 2 1 3 2.5 3.5 0-2.5 0-5 0-7z"/>',
  food: '<circle cx="12" cy="13" r="6"/><path d="M12 7c0-2 1.5-3.5 3-4"/>',
  ap: '<polygon points="12 2 19 9 12 20 5 9 12 2"/>',
  noise: '<path d="M4 10v4h3l5 4V6l-5 4H4z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
});

export function createBpIconSvg(name) {
  const paths = BP_SVG_PATHS[name] || BP_SVG_PATHS.ap;
  const wrap = document.createElement('span');
  wrap.className = 'bp-icon-wrap';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = `<svg class="bp-icon" viewBox="0 0 24 24">${paths}</svg>`;
  return wrap.firstElementChild;
}

/**
 * WS-2: Resolves ActionEngine's `act.enchantments` (array of instance_ids or card objects)
 * against a survivor's hand_slots, body_slot, and backpack_slots (supporting Spellbook).
 */
export function resolveEnchantmentCards(survivor, enchantAction) {
  if (!survivor || !enchantAction) return [];
  const raw = Array.isArray(enchantAction.enchantments)
    ? enchantAction.enchantments
    : Array.isArray(enchantAction.spells)
      ? enchantAction.spells
      : [];
  if (raw.length === 0) return [];
  const allOwned = [
    ...(survivor.hand_slots || []),
    ...(survivor.body_slot ? [survivor.body_slot] : []),
    ...(survivor.backpack_slots || []),
  ].filter(Boolean);
  const byInstance = new Map(allOwned.map((c) => [c.instance_id, c]));
  const result = [];
  for (const item of raw) {
    if (item && typeof item === 'object' && item.instance_id) {
      result.push(item);
    } else if (typeof item === 'string' && byInstance.has(item)) {
      result.push(byInstance.get(item));
    }
  }
  return result;
}

const PHASE_LABELS = Object.freeze({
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

const PENDING_ZH_LABELS = Object.freeze({
  [PENDING_INPUT_TYPES.START_EQUIP_ALLOC]: '分配起始裝備',
  [PENDING_INPUT_TYPES.LEVEL_UP_CHOICE]: '升級技能選擇',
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

const DOOR_COLOR_ZH = Object.freeze({
  blue: '藍門',
  green: '綠門',
  red: '紅門',
  yellow: '黃門',
  violet: '紫門',
  purple: '紫門',
});

const VAULT_COLOR_ZH = Object.freeze({
  yellow: '黃密室',
  violet: '紫密室',
  purple: '紫密室',
});

// Complete mapping of all 15 lowercase condition types in data/fantasy_quests.json
const CONDITION_ZH_LABELS = Object.freeze({
  all_spawn_zones_in_zone: '所有生怪點集中至目標區',
  all_starting_survivors_in_vault_end_phase: '全員回合結束時位於密室',
  all_survivors_eliminated: '全體倖存者陣亡',
  all_survivors_reach_exit: '全員抵達撤離點',
  any_survivor_eliminated: '任一倖存者陣亡',
  any_survivor_reach_danger_level: '達成指定危險等級',
  collect_equipment_counts: '收集指定數量裝備',
  create_dragon_fire_in_zone: '於目標區點燃龍火',
  kill_tagged_zombie: '擊殺指定首領',
  kill_zombie_type: '擊殺指定類型喪屍',
  necromancer_escape_limit_reached: '死靈法師逃脫達上限',
  take_all_objectives: '拾取所有目標標記',
  take_all_objectives_and_vault_artifacts: '拾取所有目標與密室神器',
  take_all_vault_artifacts: '取得所有密室神器',
  take_specific_objective: '取得特定任務目標',
  collect_objectives: '收集目標標記',
  collect_colored_objectives: '收集指定顏色目標',
  reach_exit: '抵達撤離點',
  reach_zone: '抵達指定區域',
  kill_necromancer: '擊殺死靈法師',
  kill_abomination: '擊殺憎惡',
  collect_food: '收集食物補給',
  danger_level_red: '達成紅色危險等級',
  open_door: '開啟任務門',
});

export function formatConditionZh(cond) {
  if (!cond) return '任務條件';
  const key = String(cond.type || '').toLowerCase();
  return CONDITION_ZH_LABELS[key] || '任務目標';
}

export class SidebarRenderer {
  constructor({ scrollBodyEl, pinnedFooterEl, handlers = {} }) {
    this.scrollBodyEl = scrollBodyEl;
    this.pinnedFooterEl = pinnedFooterEl;
    this.handlers = handlers;
    this._questExpanded = true;
    this._mobileTab = 'dashboard';
  }

  render({
    snap,
    questProgress = null,
    inspectedSurvivorId = null,
    availableActions = null,
    dashboard = null,
    canUndoMove = false,
    undoDepth = 0,
  }) {
    if (!this.scrollBodyEl || !this.pinnedFooterEl || !snap) return;
    this.scrollBodyEl.innerHTML = '';
    this.pinnedFooterEl.innerHTML = '';

    // Remove legacy mobile tab bar if present (S1 unified compact column)
    const sidebarAside = this.scrollBodyEl.closest?.('.mission-sidebar');
    const legacyTabs = sidebarAside?.querySelector('.sb-mobile-tabs');
    if (legacyTabs) legacyTabs.remove();

    // Compute total noise & zombie horde shorthand (純中文：行/奔/肥/憎/死)
    let totalNoise = 0;
    for (const z of Object.values(snap.zones || {})) {
      totalNoise += Number(z.noise_tokens || 0);
    }
    const zCounts = { walker: 0, runner: 0, fatty: 0, abomination: 0, necromancer: 0 };
    for (const z of Object.values(snap.zombies || {})) {
      if (z.is_alive && zCounts[z.type] !== undefined) zCounts[z.type] += 1;
    }
    const hordeSummary = `行${zCounts.walker} 奔${zCounts.runner} 肥${zCounts.fatty} 憎${zCounts.abomination}${zCounts.necromancer > 0 ? ` 死${zCounts.necromancer}` : ''}`;

    // 1. Compact Mission Header (Quest Title + Turn + Phase + Noise + Horde)
    const headerCard = el('section', 'sb-card sb-quest-header');
    const titleRow = el('div', 'sb-row-between');
    const questZhTitle = QUEST_ZH_TITLES[snap.quest_id] || snap.quest_title || '黑死病任務';
    const titleBtn = el('button', 'sb-quest-toggle', `${this._questExpanded ? '▾' : '▸'} ${questZhTitle}`);
    titleBtn.type = 'button';
    titleBtn.addEventListener('click', () => {
      this._questExpanded = !this._questExpanded;
      this.render({ snap, questProgress, inspectedSurvivorId, availableActions, dashboard, canUndoMove, undoDepth });
    });
    const dangerKey = String(snap.team_max_danger_level || 'BLUE').toLowerCase();
    titleRow.append(
      titleBtn,
      el('span', `danger-badge danger-${dangerKey}`, DANGER_ZH[dangerKey] || '藍')
    );
    const phaseShort =
      snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE || snap.current_phase === PHASES.ACT_LOOP
        ? '玩家階段'
        : snap.current_phase === PHASES.F_STATE_04_END_PHASE
          ? '結束階段'
          : '喪屍階段';
    const metaRow = el('div', 'sb-meta-line sb-compact-telemetry');
    metaRow.append(
      el('span', '', `第${snap.round_number || 1}回合 · ${phaseShort}`),
      el('span', 'sb-telemetry-pill', `噪${totalNoise} · ${hordeSummary}`)
    );
    headerCard.append(titleRow, metaRow);

    if (this._questExpanded && questProgress) {
      if (questProgress.ordered) {
        headerCard.appendChild(el('div', 'sb-ordered-badge', '⛓ 有序任務'));
      }
      if (Array.isArray(questProgress.conditions) && questProgress.conditions.length > 0) {
        const list = el('ul', 'sb-cond-list');
        for (const c of questProgress.conditions) {
          const stepPrefix = questProgress.ordered ? `${c.step}. ` : '';
          const condLabel = formatConditionZh(c);
          const progressText =
            typeof c.current === 'number' && typeof c.target === 'number'
              ? ` (${c.current}/${c.target})`
              : '';
          const li = el(
            'li',
            `sb-cond-item ${c.satisfied ? 'is-done' : ''}`,
            `${c.satisfied ? '✓' : '○'} ${stepPrefix}${condLabel}${progressText}`
          );
          list.appendChild(li);
        }
        headerCard.appendChild(list);
      }
      const unlockedDoors = questProgress.unlocked_doors || [];
      const unlockedVaults = questProgress.unlocked_vaults || [];
      if (unlockedDoors.length > 0 || unlockedVaults.length > 0) {
        const unlockRow = el('div', 'sb-unlock-tags');
        for (const d of unlockedDoors) {
          const doorColor = String(snap.doors?.[d]?.color_lock || '').toLowerCase();
          const doorLabel = DOOR_COLOR_ZH[doorColor] ? `${DOOR_COLOR_ZH[doorColor]}已解鎖` : '目標門已解鎖';
          unlockRow.appendChild(el('span', 'sb-unlock-pill', `🔓 ${doorLabel}`));
        }
        for (const v of unlockedVaults) {
          const vKey = String(v || '').toLowerCase();
          const vaultLabel = `${VAULT_COLOR_ZH[vKey] || '密室'}已解鎖`;
          unlockRow.appendChild(el('span', `sb-unlock-pill vault-${vKey}`, `🗝 ${vaultLabel}`));
        }
        headerCard.appendChild(unlockRow);
      }
    }
    this.scrollBodyEl.appendChild(headerCard);

    // 2. Active / Inspected Survivor Card + Pure Card-Face 8-Slot Grid + Compact Press-and-Hold Skill List
    const order = snap.survivor_order || [];
    const inspected = inspectedSurvivorId ? snap.survivors?.[inspectedSurvivorId] : null;
    if (inspected && dashboard) {
      const dashCard = el('section', 'sb-card sb-dashboard-card');
      dashCard.style.setProperty('--sv-accent', AssetRegistry.getSurvivorAccentColor(inspected.id));

      const isActive = inspected.id === snap.active_survivor_id;
      const isDone = Boolean(inspected.has_activated_this_turn) && !isActive;
      const isPreviewReady = Boolean(
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
          !snap.active_survivor_id &&
          !snap.pending_input &&
          inspected.is_alive &&
          !isDone
      );
      const statusText = !inspected.is_alive
        ? '陣亡'
        : isActive
          ? '行動中'
          : isDone
            ? '已完成'
            : isPreviewReady
              ? '預覽中'
              : '待命';
      const statusClass = !inspected.is_alive
        ? 'is-dead'
        : isActive
          ? 'is-active'
          : isDone
            ? 'is-done'
            : isPreviewReady
              ? 'is-preview'
              : 'is-ready';

      // Top Hero Header: ◀ [Portrait + Name + Status] ▶ + ID Skill Tree Button
      const heroRow = el('div', 'sb-hero-header');
      const curIdx = order.indexOf(inspected.id);
      const prevBtn = el('button', 'sb-nav-arrow', '◀');
      prevBtn.type = 'button';
      prevBtn.title = '上一位角色';
      prevBtn.addEventListener('click', () => {
        if (order.length <= 1) return;
        const nextIdx = (curIdx - 1 + order.length) % order.length;
        this.handlers.onInspectSurvivor?.(order[nextIdx]);
      });

      const avatar = el('img', 'sb-hero-avatar');
      avatar.alt = inspected.name || inspected.id;
      applyImageAsset(avatar, AssetRegistry.getSurvivorPortraitAsset(inspected));

      const heroMeta = el('div', 'sb-hero-meta');
      const nameLine = el('div', 'sb-hero-name-line');
      nameLine.append(
        el('span', 'sb-hero-name', inspected.name || inspected.id),
        el('span', `sb-status-badge ${statusClass}`, statusText)
      );

      const hpMax = inspected.max_wounds ?? 3;
      const hpCur = Math.max(0, hpMax - (inspected.wounds || 0));
      const apCur = inspected.ap_remaining ?? 0;
      const statLine = el('div', 'sb-hero-stats');
      statLine.append(
        el('span', 'sb-stat-hp', `${'♥'.repeat(hpCur)}${'♡'.repeat(Math.max(0, hpMax - hpCur))}`),
        el('span', 'sb-stat-ap', `◆${apCur} AP`)
      );
      heroMeta.append(nameLine, statLine);

      const idBtn = el('button', 'btn-xs btn-ghost-sm sb-id-btn', '技能樹');
      idBtn.type = 'button';
      idBtn.addEventListener('click', () => this.handlers.onOpenCharId?.(inspected.id));

      const nextBtn = el('button', 'sb-nav-arrow', '▶');
      nextBtn.type = 'button';
      nextBtn.title = '下一位角色';
      nextBtn.addEventListener('click', () => {
        if (order.length <= 1) return;
        const nextIdx = (curIdx + 1) % order.length;
        this.handlers.onInspectSurvivor?.(order[nextIdx]);
      });

      heroRow.append(prevBtn, avatar, heroMeta, nextBtn);
      dashCard.appendChild(heroRow);

      // Compact XP Progress Bar (7 / 19 / 43) + Skill Tree Button
      const xpVal = inspected.xp || 0;
      const xpPct = Math.min(100, Math.round((xpVal / DANGER_LEVEL_THRESHOLDS.RED) * 100));
      const xpWrap = el('div', 'sb-xp-wrap');
      const xpTrack = el('div', 'sb-xp-track');
      const xpFill = el('div', `sb-xp-fill danger-${String(inspected.danger_level || 'BLUE').toLowerCase()}`);
      xpFill.style.width = `${xpPct}%`;
      xpTrack.appendChild(xpFill);
      const xpCaption = el('span', 'sb-xp-inline', `經驗 ${xpVal}/43`);
      xpWrap.append(xpTrack, xpCaption, idBtn);
      dashCard.appendChild(xpWrap);

      // M2-7: Preview-before-lock CTA (when Players Phase has no active survivor yet)
      if (isPreviewReady) {
        const beginBtn = el('button', 'btn-primary-sm sb-turn-cta sb-begin-action-btn', '▶ 開始行動');
        beginBtn.type = 'button';
        beginBtn.dataset.cta = 'begin-action';
        beginBtn.dataset.survivorId = inspected.id;
        beginBtn.addEventListener('click', () => this.handlers.onBeginSurvivorAction?.(inspected.id));
        dashCard.appendChild(beginBtn);
      }

      // Compact Turn CTA (Focus Radial Menu + Pure-Move Undo when active)
      if (
        availableActions?.is_active_turn &&
        inspected.id === snap.active_survivor_id &&
        !snap.pending_input
      ) {
        const ctaRow = el('div', 'sb-turn-cta-row');
        const focusRadialBtn = el('button', 'btn-secondary-sm sb-turn-cta', '🎯 行動選單');
        focusRadialBtn.type = 'button';
        focusRadialBtn.dataset.cta = 'focus-radial';
        focusRadialBtn.addEventListener('click', () => this.handlers.onFocusRadialMenu?.());
        ctaRow.appendChild(focusRadialBtn);

        if (canUndoMove) {
          const undoBtn = el('button', 'btn-secondary-sm sb-undo-btn', '↩ 回退一步');
          undoBtn.type = 'button';
          undoBtn.dataset.cta = 'undo-move';
          undoBtn.title = `回退上一步純移動（可回退 ${undoDepth} 步）`;
          undoBtn.addEventListener('click', () => this.handlers.onUndoMove?.());
          ctaRow.appendChild(undoBtn);
        }
        dashCard.appendChild(ctaRow);

        const enchantAct = (availableActions.actions || []).find((a) => a.type === ACTION_TYPES.ENCHANT);
        const enchCards = resolveEnchantmentCards(inspected, enchantAct);
        if (enchCards.length > 0) {
          const enchRow = el('div', 'sb-enchant-bar');
          for (const sp of enchCards) {
            const btn = el(
              'button',
              'btn-xs btn-secondary-sm sb-enchant-btn',
              `✨ ${getCardNameZh(sp)}`
            );
            btn.type = 'button';
            btn.dataset.enchantId = sp.instance_id;
            btn.addEventListener('click', () => this.handlers.onOpenEnchant?.(sp, enchantAct));
            enchRow.appendChild(btn);
          }
          dashCard.appendChild(enchRow);
        }
      }

      // 3. Pure Card-Face 8-Slot Layout (ZERO verbose text inside slots!)
      const foodAction =
        availableActions?.is_active_turn && inspected.id === snap.active_survivor_id
          ? (availableActions.actions || []).find((a) => a.type === ACTION_TYPES.CONSUME_FOOD)
          : null;
      const consumableFoodIds = new Set((foodAction?.food_cards || []).map((c) => c.instance_id));

      const renderPureCardSlot = (slotKey, slotRole, card) => {
        const isEmpty = !card;
        const isUnloaded = Boolean(card?.reload && card?.is_loaded === false);
        const box = el(
          'div',
          `equip-slot slot-${slotKey} is-${slotRole}-slot ${isEmpty ? 'is-empty' : 'has-card'}${isUnloaded ? ' is-unloaded' : ''}`
        );
        box.dataset.slotKey = slotKey;

        if (card) {
          const cardZh = getCardNameZh(card);
          box.title = cardZh;
          const img = el('img', 'equip-art-img');
          img.alt = cardZh;
          applyImageAsset(img, AssetRegistry.getCardAsset(card.id, card.name));
          box.appendChild(img);

          if (isUnloaded) {
            box.appendChild(el('span', 'equip-badge badge-unloaded', '未裝'));
          }
          if (consumableFoodIds.has(card.instance_id)) {
            const eatBtn = el('button', 'equip-food-btn', '🍎');
            eatBtn.type = 'button';
            eatBtn.title = '食用（免費 +1 經驗）';
            eatBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              this.handlers.onConsumeFood?.(card.instance_id);
            });
            box.appendChild(eatBtn);
          }
        } else {
          const glyph = slotRole === 'armor' ? '🛡' : slotRole === 'hand' ? '⚔' : '';
          if (glyph) {
            box.appendChild(el('span', 'equip-empty-glyph', glyph));
          }
        }
        return box;
      };

      // Group 1: 「裝備」 (Top row: 2 Hand slots, Bottom row: 1 centered Armor slot preserving card ratio)
      const equipSection = el('div', 'sb-slot-section sb-equip-section');
      equipSection.appendChild(el('div', 'sb-slot-heading', '裝備'));
      const handRow = el('div', 'equip-slot-grid cols-2 is-hand-row');
      handRow.append(
        renderPureCardSlot('left_hand', 'hand', dashboard.hand_left || null),
        renderPureCardSlot('right_hand', 'hand', dashboard.hand_right || null)
      );
      const armorRow = el('div', 'equip-armor-row');
      armorRow.appendChild(renderPureCardSlot('body', 'armor', dashboard.body_slot || null));
      equipSection.append(handRow, armorRow);

      // Group 2: 「背包」 (5 slots: Row 1 = 2 slots + Row 2 = 3 slots)
      const bagSection = el('div', 'sb-slot-section sb-bag-section');
      bagSection.appendChild(el('div', 'sb-slot-heading', '背包'));
      const bag = dashboard.backpack || [];
      const bagRowTop = el('div', 'equip-slot-grid cols-2 sb-bag-row-2');
      bagRowTop.append(
        renderPureCardSlot('backpack_0', 'reserve', bag[0] || null),
        renderPureCardSlot('backpack_1', 'reserve', bag[1] || null)
      );
      const bagRowBottom = el('div', 'equip-slot-grid cols-3 sb-bag-row-3');
      bagRowBottom.append(
        renderPureCardSlot('backpack_2', 'reserve', bag[2] || null),
        renderPureCardSlot('backpack_3', 'reserve', bag[3] || null),
        renderPureCardSlot('backpack_4', 'reserve', bag[4] || null)
      );
      bagSection.append(bagRowTop, bagRowBottom);

      // Group 3: Compact 4-Tier Pure Chinese Skill List (Press-and-Hold Tooltip Popover)
      const skillsTree = inspected.skills_tree || inspected.skills || {};
      const unlockedSet = new Set(inspected.unlocked_skills || []);
      const skillsSection = el('div', 'sb-skills-section');
      skillsSection.appendChild(el('div', 'sb-slot-heading', '技能（按住看說明）'));
      const skillsList = el('div', 'sb-skills-list');
      for (const tierKey of ['blue', 'yellow', 'orange', 'red']) {
        const ids = Array.isArray(skillsTree[tierKey]) ? skillsTree[tierKey] : [];
        if (ids.length === 0) continue;
        const row = el('div', `skill-tier-row tier-${tierKey}`);
        row.appendChild(el('span', `skill-tier-prefix tier-${tierKey}`, `${DANGER_ZH[tierKey]}：`));
        for (const skId of ids) {
          const meta = getSkillZh(skId);
          const isUnlocked = unlockedSet.has(skId);
          const skBtn = el('button', `skill-tier-name-btn tier-${tierKey}${isUnlocked ? ' is-unlocked' : ' is-locked'}`, meta.zhName);
          skBtn.type = 'button';
          skBtn.dataset.skillId = skId;
          bindPressHoldSkillButton(skBtn, { skillId: skId, tierKey, isUnlocked });
          row.appendChild(skBtn);
        }
        skillsList.appendChild(row);
      }
      skillsSection.appendChild(skillsList);

      dashCard.append(equipSection, bagSection, skillsSection);
      this.scrollBodyEl.appendChild(dashCard);
    }

    // 4. Compact Squad Chips (Portrait / Remaining AP / Done — click inspects only, never errors)
    const squadCard = el('section', 'sb-card sb-squad-chips-card');
    const chipsWrap = el('div', 'sb-squad-chips');
    for (const svId of order) {
      const sv = snap.survivors?.[svId];
      if (!sv) continue;
      const isAct = snap.active_survivor_id === svId;
      const isInsp = inspectedSurvivorId === svId;
      const isDone = Boolean(sv.has_activated_this_turn) && !isAct;

      const chip = el(
        'button',
        `sb-squad-chip${isAct ? ' is-active' : ''}${isInsp ? ' is-inspected' : ''}${isDone ? ' is-done' : ''}${!sv.is_alive ? ' is-dead' : ''}`
      );
      chip.type = 'button';
      chip.dataset.survivorId = svId;
      chip.style.setProperty('--sv-accent', AssetRegistry.getSurvivorAccentColor(svId));

      const img = el('img', 'sb-chip-avatar');
      img.alt = sv.name || svId;
      applyImageAsset(img, AssetRegistry.getSurvivorPortraitAsset(sv));

      const badge = el(
        'span',
        'sb-chip-meta',
        !sv.is_alive ? '✕' : isDone ? '完成' : `◆${sv.ap_remaining ?? 0}`
      );
      chip.append(img, badge);
      chip.title = `${sv.name || svId}（${!sv.is_alive ? '陣亡' : isDone ? '已完成' : `行動 ${sv.ap_remaining ?? 0}`}）`;
      chip.addEventListener('click', () => this.handlers.onInspectSurvivor?.(svId));
      chipsWrap.appendChild(chip);
    }
    squadCard.appendChild(chipsWrap);
    this.scrollBodyEl.appendChild(squadCard);

    // 5. Pinned Orange-Gold Footer Action Button
    if (snap.pending_input) {
      const pLabel = PENDING_ZH_LABELS[snap.pending_input.type] || '待決策項目';
      const waitBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', `⏳ 待決策：${pLabel}`);
      waitBtn.type = 'button';
      waitBtn.addEventListener('click', () => this.handlers.onReopenPendingModal?.());
      this.pinnedFooterEl.appendChild(waitBtn);
    } else if (snap.current_phase === PHASES.ACT_LOOP && snap.active_survivor_id) {
      const endTurnBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', '✓ 結束行動／下一位');
      endTurnBtn.type = 'button';
      endTurnBtn.addEventListener('click', () => this.handlers.onEndSurvivorActivation?.());
      this.pinnedFooterEl.appendChild(endTurnBtn);
    } else if (
      snap.current_phase === PHASES.F_STATE_03A_ZOMBIE_ACT_1 ||
      snap.current_phase === PHASES.F_STATE_03B_RUNNER_ACT_2 ||
      snap.current_phase === PHASES.F_STATE_03C_ZOMBIE_SPAWN
    ) {
      const zBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', `▶ 推進喪屍階段（${PHASE_LABELS[snap.current_phase] || '喪屍'}）`);
      zBtn.type = 'button';
      zBtn.addEventListener('click', () => this.handlers.onAdvanceZombiesPhase?.());
      this.pinnedFooterEl.appendChild(zBtn);
    } else if (snap.current_phase === PHASES.F_STATE_04_END_PHASE) {
      const eBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', '▶ 進入下一回合');
      eBtn.type = 'button';
      eBtn.addEventListener('click', () => this.handlers.onAdvanceEndPhase?.());
      this.pinnedFooterEl.appendChild(eBtn);
    }
  }
}

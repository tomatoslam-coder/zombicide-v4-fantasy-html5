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

import { ACTION_TYPES, DANGER_LEVEL_THRESHOLDS, PHASES } from '../core/Constants.js';
import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';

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

const PHASE_LABELS = Object.freeze({
  [PHASES.F_STATE_00_SETUP]: 'SETUP · 起始裝備',
  [PHASES.F_STATE_01_ROUND_START]: 'ROUND START',
  [PHASES.F_STATE_02_PLAYERS_PHASE]: 'PLAYERS PHASE · 選擇倖存者',
  [PHASES.ACT_LOOP]: 'SURVIVOR TURN · 行動中',
  [PHASES.SURVIVOR_ACT_END]: 'ACT END',
  [PHASES.F_STATE_03A_ZOMBIE_ACT_1]: 'ZOMBIE ACT 1',
  [PHASES.F_STATE_03B_RUNNER_ACT_2]: 'RUNNER ACT 2',
  [PHASES.F_STATE_03C_ZOMBIE_SPAWN]: 'ZOMBIE SPAWN',
  [PHASES.F_STATE_04_END_PHASE]: 'END PHASE',
  [PHASES.F_STATE_99_GAME_OVER]: 'GAME OVER',
});

const ENCHANT_LABELS = Object.freeze({
  healing: '治癒 Healing',
  invisibility: '隱身 Invisibility',
  repulse: '擊退 Repulse',
  speed: '加速 Speed',
});

const ACTION_ICON_MAP = Object.freeze({
  [ACTION_TYPES.ATTACK_MELEE]: 'sword',
  [ACTION_TYPES.ATTACK_RANGED]: 'bow',
  [ACTION_TYPES.ATTACK_MAGIC]: 'staff',
  [ACTION_TYPES.OPEN_DOOR]: 'door',
  [ACTION_TYPES.THROW_DRAGON_BILE]: 'fire',
  [ACTION_TYPES.IGNITE_DRAGON_FIRE]: 'fire',
  [ACTION_TYPES.MAKE_NOISE]: 'noise',
  [ACTION_TYPES.BLOODLUST]: 'sword',
  [ACTION_TYPES.ENCHANT]: 'staff',
  [ACTION_TYPES.CONSUME_FOOD]: 'food',
});

const ACTION_ZH_LABELS = Object.freeze({
  [ACTION_TYPES.MOVE]: '移動',
  [ACTION_TYPES.OPEN_DOOR]: '開門',
  [ACTION_TYPES.SEARCH]: '搜索',
  [ACTION_TYPES.REORGANIZE]: '整理背包',
  [ACTION_TYPES.TRADE]: '交易',
  [ACTION_TYPES.TAKE_OBJECTIVE]: '拾取目標',
  [ACTION_TYPES.TAKE_VAULT_ITEM]: '拿取密室寶物',
  [ACTION_TYPES.MAKE_NOISE]: '製造噪音',
  [ACTION_TYPES.RELOAD]: '裝填武器',
  [ACTION_TYPES.ATTACK_MELEE]: '近戰攻擊',
  [ACTION_TYPES.ATTACK_RANGED]: '遠程射擊',
  [ACTION_TYPES.ATTACK_MAGIC]: '魔法攻擊',
  [ACTION_TYPES.THROW_DRAGON_BILE]: '投擲龍膽',
  [ACTION_TYPES.IGNITE_DRAGON_FIRE]: '點燃龍火',
  [ACTION_TYPES.ENCHANT]: '施放附魔',
  [ACTION_TYPES.CONSUME_FOOD]: '食用食物',
  [ACTION_TYPES.ESCAPE]: '撤離逃脫',
  [ACTION_TYPES.BLOODLUST]: '嗜血突擊',
  [ACTION_TYPES.SPRINT]: '衝刺',
  [ACTION_TYPES.CHARGE]: '衝鋒',
  [ACTION_TYPES.JUMP]: '跳躍',
  [ACTION_TYPES.SHOVE]: '推擊',
  [ACTION_TYPES.BORN_LEADER]: '天生領袖',
  [ACTION_TYPES.LIFESAVER]: '救星',
  [ACTION_TYPES.MANA_BLAST]: '魔力爆破',
  [ACTION_TYPES.TAUNT]: '嘲諷',
  [ACTION_TYPES.LOUD]: '巨響',
  [ACTION_TYPES.TRANSMUTATION]: '鍊金轉換',
});

const CONDITION_ZH_LABELS = Object.freeze({
  COLLECT_OBJECTIVES: '收集目標標記',
  ALL_OBJECTIVES: '收集所有目標',
  COLLECT_COLORED_OBJECTIVES: '收集指定顏色目標',
  ALL_SURVIVORS_REACH_EXIT: '全體倖存者抵達出口',
  REACH_EXIT: '抵達出口區',
  REACH_ZONE: '抵達指定區域',
  KILL_NECROMANCER: '擊殺死靈法師',
  KILL_ABOMINATION: '擊殺憎惡',
  COLLECT_VAULT_ARTIFACTS: '取得密室神器',
  COLLECT_FOOD: '收集食物補給',
  DANGER_LEVEL_RED: '達到紅色危險等級',
  OPEN_DOOR: '開啟指定任務門',
});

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
  }) {
    if (!this.scrollBodyEl || !this.pinnedFooterEl || !snap) return;
    this.scrollBodyEl.innerHTML = '';
    this.pinnedFooterEl.innerHTML = '';

    // Remove legacy mobile tab bar if present (S1 unified compact column)
    const sidebarAside = this.scrollBodyEl.closest?.('.mission-sidebar');
    const legacyTabs = sidebarAside?.querySelector('.sb-mobile-tabs');
    if (legacyTabs) legacyTabs.remove();

    // Compute total noise & zombie horde shorthand (W/R/F/A[/N])
    let totalNoise = 0;
    for (const z of Object.values(snap.zones || {})) {
      totalNoise += Number(z.noise_tokens || 0);
    }
    const zCounts = { walker: 0, runner: 0, fatty: 0, abomination: 0, necromancer: 0 };
    for (const z of Object.values(snap.zombies || {})) {
      if (z.is_alive && zCounts[z.type] !== undefined) zCounts[z.type] += 1;
    }
    const hordeSummary = `W${zCounts.walker} R${zCounts.runner} F${zCounts.fatty} A${zCounts.abomination}${zCounts.necromancer > 0 ? ` N${zCounts.necromancer}` : ''}`;

    // 1. Compact Mission Header (Quest Title + Turn + Phase + Noise + Horde W/R/F/A)
    const headerCard = el('section', 'sb-card sb-quest-header');
    const titleRow = el('div', 'sb-row-between');
    const titleBtn = el('button', 'sb-quest-toggle', `${this._questExpanded ? '▾' : '▸'} ${snap.quest_title || snap.quest_id || 'Black Plague'}`);
    titleBtn.type = 'button';
    titleBtn.addEventListener('click', () => {
      this._questExpanded = !this._questExpanded;
      this.render({ snap, questProgress, inspectedSurvivorId, availableActions, dashboard });
    });
    titleRow.append(
      titleBtn,
      el('span', `danger-badge danger-${String(snap.team_max_danger_level || 'BLUE').toLowerCase()}`, snap.team_max_danger_level || 'BLUE')
    );
    const phaseShort =
      snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE || snap.current_phase === PHASES.ACT_LOOP
        ? '玩家階段'
        : snap.current_phase === PHASES.F_STATE_04_END_PHASE
          ? '結束階段'
          : '喪屍階段';
    const metaRow = el('div', 'sb-meta-line sb-compact-telemetry');
    metaRow.append(
      el('span', '', `T${snap.round_number || 1} · ${phaseShort}`),
      el('span', 'sb-telemetry-pill', `🔊${totalNoise} · ${hordeSummary}`)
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
          const condLabel = CONDITION_ZH_LABELS[c.type] || c.description || c.type;
          const li = el(
            'li',
            `sb-cond-item ${c.satisfied ? 'is-done' : ''}`,
            `${c.satisfied ? '✓' : '○'} ${stepPrefix}${condLabel} (${c.current}/${c.target})`
          );
          list.appendChild(li);
        }
        headerCard.appendChild(list);
      }
      const unlockedDoors = questProgress.unlocked_doors || [];
      const unlockedVaults = questProgress.unlocked_vaults || [];
      if (unlockedDoors.length > 0 || unlockedVaults.length > 0) {
        const unlockRow = el('div', 'sb-unlock-tags');
        for (const d of unlockedDoors) unlockRow.appendChild(el('span', 'sb-unlock-pill', `🔓 ${d}`));
        for (const v of unlockedVaults) unlockRow.appendChild(el('span', `sb-unlock-pill vault-${v}`, `🗝 ${String(v).toUpperCase()}`));
        headerCard.appendChild(unlockRow);
      }
    }
    this.scrollBodyEl.appendChild(headerCard);

    // 2. Active / Inspected Survivor Card + Pure Card-Face 8-Slot Grid
    const order = snap.survivor_order || [];
    const inspected = inspectedSurvivorId ? snap.survivors?.[inspectedSurvivorId] : null;
    if (inspected && dashboard) {
      const dashCard = el('section', 'sb-card sb-dashboard-card');
      dashCard.style.setProperty('--sv-accent', AssetRegistry.getSurvivorAccentColor(inspected.id));

      const isActive = inspected.id === snap.active_survivor_id;
      const isDone = Boolean(inspected.has_activated_this_turn) && !isActive;
      const statusText = !inspected.is_alive ? 'FALLEN' : isActive ? '行動中' : isDone ? 'DONE' : '待命';
      const statusClass = !inspected.is_alive ? 'is-dead' : isActive ? 'is-active' : isDone ? 'is-done' : 'is-ready';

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

      heroRow.append(prevBtn, avatar, heroMeta, idBtn, nextBtn);
      dashCard.appendChild(heroRow);

      // Compact XP Progress Bar (7 / 19 / 43)
      const xpVal = inspected.xp || 0;
      const xpPct = Math.min(100, Math.round((xpVal / DANGER_LEVEL_THRESHOLDS.RED) * 100));
      const xpWrap = el('div', 'sb-xp-wrap');
      const xpTrack = el('div', 'sb-xp-track');
      const xpFill = el('div', `sb-xp-fill danger-${String(inspected.danger_level || 'BLUE').toLowerCase()}`);
      xpFill.style.width = `${xpPct}%`;
      xpTrack.appendChild(xpFill);
      const xpCaption = el('span', 'sb-xp-inline', `XP ${xpVal}/43`);
      xpWrap.append(xpTrack, xpCaption);
      dashCard.appendChild(xpWrap);

      // Compact Turn CTA (Start Turn or Focus Radial Menu)
      const canStartThisTurn = Boolean(
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
          !snap.pending_input &&
          inspected.is_alive &&
          !inspected.has_activated_this_turn
      );
      if (canStartThisTurn) {
        const startTurnBtn = el('button', 'btn-primary-sm sb-turn-cta', '▶ 啟動回合');
        startTurnBtn.type = 'button';
        startTurnBtn.dataset.cta = 'start-turn';
        startTurnBtn.addEventListener('click', () => this.handlers.onActivateSurvivor?.(inspected.id));
        dashCard.append(
          startTurnBtn,
          el('div', 'sb-turn-hint', '點擊「啟動回合」或地圖立牌開始')
        );
      } else if (
        availableActions?.is_active_turn &&
        inspected.id === snap.active_survivor_id &&
        !snap.pending_input
      ) {
        const focusRadialBtn = el('button', 'btn-secondary-sm sb-turn-cta', '🎯 行動選單');
        focusRadialBtn.type = 'button';
        focusRadialBtn.dataset.cta = 'focus-radial';
        focusRadialBtn.addEventListener('click', () => this.handlers.onFocusRadialMenu?.());
        dashCard.appendChild(focusRadialBtn);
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
          box.title = card.name || card.id;
          const img = el('img', 'equip-art-img');
          img.alt = card.name || card.id;
          applyImageAsset(img, AssetRegistry.getCardAsset(card.id, card.name));
          box.appendChild(img);

          if (isUnloaded) {
            box.appendChild(el('span', 'equip-badge badge-unloaded', '未裝'));
          }
          if (consumableFoodIds.has(card.instance_id)) {
            const eatBtn = el('button', 'equip-food-btn', '🍎');
            eatBtn.type = 'button';
            eatBtn.title = '食用 (0 AP +1 XP)';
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

      dashCard.append(equipSection, bagSection);
      this.scrollBodyEl.appendChild(dashCard);
    }

    // 4. Compact Squad Chips (Portrait / Remaining AP / ACTIVE / DONE — click inspects only, never errors)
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
        !sv.is_alive ? '✕' : isDone ? 'DONE' : `◆${sv.ap_remaining ?? 0}`
      );
      chip.append(img, badge);
      chip.title = `${sv.name || svId} (${!sv.is_alive ? 'FALLEN' : isDone ? 'DONE' : `AP ${sv.ap_remaining}`})`;
      chip.addEventListener('click', () => this.handlers.onInspectSurvivor?.(svId));
      chipsWrap.appendChild(chip);
    }
    squadCard.appendChild(chipsWrap);
    this.scrollBodyEl.appendChild(squadCard);

    // 5. Pinned Orange-Gold Footer Action Button
    if (snap.pending_input) {
      const waitBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', `⏳ 待決策: ${snap.pending_input.type}`);
      waitBtn.type = 'button';
      waitBtn.addEventListener('click', () => this.handlers.onReopenPendingModal?.());
      this.pinnedFooterEl.appendChild(waitBtn);
    } else if (snap.current_phase === PHASES.ACT_LOOP && snap.active_survivor_id) {
      const endTurnBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', '✓ 結束此角色行動／下一位');
      endTurnBtn.type = 'button';
      endTurnBtn.addEventListener('click', () => this.handlers.onEndSurvivorActivation?.());
      this.pinnedFooterEl.appendChild(endTurnBtn);
    } else if (snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE) {
      const targetReady =
        (inspected && inspected.is_alive && !inspected.has_activated_this_turn ? inspected : null) ||
        order.map((id) => snap.survivors?.[id]).find((s) => s && s.is_alive && !s.has_activated_this_turn);
      if (targetReady) {
        const goBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', `▶ 啟動：${targetReady.name}`);
        goBtn.type = 'button';
        goBtn.addEventListener('click', () => this.handlers.onActivateSurvivor?.(targetReady.id));
        this.pinnedFooterEl.appendChild(goBtn);
      }
    } else if (
      snap.current_phase === PHASES.F_STATE_03A_ZOMBIE_ACT_1 ||
      snap.current_phase === PHASES.F_STATE_03B_RUNNER_ACT_2 ||
      snap.current_phase === PHASES.F_STATE_03C_ZOMBIE_SPAWN
    ) {
      const zBtn = el('button', 'btn-primary-sm sb-footer-btn is-orange-gold', `▶ 推進喪屍階段 (${PHASE_LABELS[snap.current_phase]})`);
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

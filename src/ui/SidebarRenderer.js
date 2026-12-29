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

    const sidebarAside = this.scrollBodyEl.closest?.('.mission-sidebar');
    if (sidebarAside) {
      sidebarAside.dataset.mobileTab = this._mobileTab;
      let tabBar = sidebarAside.querySelector('.sb-mobile-tabs');
      if (!tabBar) {
        tabBar = el('div', 'sb-mobile-tabs');
        const btnDash = el('button', 'sb-mobile-tab-btn', '裝備 8 格');
        btnDash.type = 'button';
        btnDash.dataset.tab = 'dashboard';
        const btnSquad = el('button', 'sb-mobile-tab-btn', '隊伍 / 任務');
        btnSquad.type = 'button';
        btnSquad.dataset.tab = 'squad';
        tabBar.append(btnDash, btnSquad);
        sidebarAside.insertBefore(tabBar, this.scrollBodyEl);
      }
      tabBar.querySelectorAll('.sb-mobile-tab-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.tab === this._mobileTab);
        btn.onclick = () => {
          this._mobileTab = btn.dataset.tab;
          sidebarAside.dataset.mobileTab = this._mobileTab;
          tabBar.querySelectorAll('.sb-mobile-tab-btn').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.tab === this._mobileTab);
          });
        };
      });
    }

    // 1. Expandable 11-Quest Progress Tracker (driven by engine.getQuestProgress())
    const headerCard = el('section', 'sb-card sb-quest-header sb-tab-squad');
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
    const metaRow = el('div', 'sb-meta-line', `第 ${snap.round_number || 1} 回合 · ${PHASE_LABELS[snap.current_phase] || snap.current_phase}`);
    headerCard.append(titleRow, metaRow);

    if (this._questExpanded && questProgress) {
      if (questProgress.ordered) {
        headerCard.appendChild(el('div', 'sb-ordered-badge', '⛓ 有序任務（必須按步驟順序完成）'));
      }
      if (Array.isArray(questProgress.conditions) && questProgress.conditions.length > 0) {
        const list = el('ul', 'sb-cond-list');
        for (const c of questProgress.conditions) {
          const stepPrefix = questProgress.ordered ? `步驟 ${c.step} · ` : '';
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
        for (const d of unlockedDoors) {
          unlockRow.appendChild(el('span', 'sb-unlock-pill', `🔓 ${d}`));
        }
        for (const v of unlockedVaults) {
          unlockRow.appendChild(el('span', `sb-unlock-pill vault-${v}`, `🗝 ${String(v).toUpperCase()} VAULT`));
        }
        headerCard.appendChild(unlockRow);
      }
    }
    this.scrollBodyEl.appendChild(headerCard);

    // 2. Survivor Roster (Free-order activation in F_STATE_02)
    const rosterCard = el('section', 'sb-card sb-roster-card sb-tab-squad');
    rosterCard.appendChild(el('div', 'sb-section-title', '倖存者小隊 / Survivors'));
    const rosterList = el('div', 'sb-roster-list');

    for (const svId of snap.survivor_order || []) {
      const sv = snap.survivors?.[svId];
      if (!sv) continue;
      const isActive = snap.active_survivor_id === svId;
      const isInspected = inspectedSurvivorId === svId;
      const canActivate =
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
        sv.is_alive &&
        sv.is_in_play &&
        !sv.has_activated_this_turn &&
        !snap.pending_input;

      const row = el(
        'div',
        `sb-survivor-row${isActive ? ' is-active' : ''}${isInspected ? ' is-inspected' : ''}${!sv.is_alive ? ' is-dead' : ''}`
      );
      row.style.setProperty('--sv-accent', AssetRegistry.getSurvivorAccentColor(svId));

      const avatar = el('img', 'sb-sv-avatar');
      avatar.alt = sv.name || svId;
      applyImageAsset(avatar, AssetRegistry.getSurvivorPortraitAsset(sv));

      const info = el('div', 'sb-sv-info');
      const maxHp = sv.max_wounds ?? 3;
      const curHp = Math.max(0, maxHp - (sv.wounds || 0));
      info.append(
        el('div', 'sb-sv-name', `${sv.name || svId} · ${sv.xp} XP`),
        el(
          'div',
          'sb-sv-stats',
          sv.is_alive
            ? `AP ${sv.ap_remaining} · HP ${curHp}/${maxHp}${sv.rotten_active ? ' · ROTTEN' : ''}${sv.has_escaped ? ' · ESCAPED' : ''}`
            : 'FALLEN'
        )
      );

      row.append(avatar, info);

      if (canActivate) {
        const actBtn = el('button', 'btn-xs btn-primary-sm', '啟動');
        actBtn.type = 'button';
        actBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.handlers.onActivateSurvivor?.(svId);
        });
        row.appendChild(actBtn);
      }

      row.addEventListener('click', () => this.handlers.onInspectSurvivor?.(svId));
      rosterList.appendChild(row);
    }
    rosterCard.appendChild(rosterList);
    this.scrollBodyEl.appendChild(rosterCard);

    // 3. Full 8-Slot Black Plague Dashboard + Independent 3-HP Track + XP Bar (7/19/43)
    const inspected = inspectedSurvivorId ? snap.survivors?.[inspectedSurvivorId] : null;
    if (inspected && dashboard) {
      const dashCard = el('section', 'sb-card sb-dashboard-card sb-tab-dashboard');
      const dashHead = el('div', 'sb-row-between');
      dashHead.append(
        el('div', 'sb-section-title', `${inspected.name} · 8-Slot Dashboard`),
        (() => {
          const btnWrap = el('div', 'sb-mini-btns');
          const idBtn = el('button', 'btn-xs btn-ghost-sm', '技能樹');
          idBtn.type = 'button';
          idBtn.addEventListener('click', () => this.handlers.onOpenCharId?.(inspected.id));
          btnWrap.appendChild(idBtn);

          if (availableActions?.is_active_turn && inspected.id === snap.active_survivor_id) {
            const reorgAct = (availableActions.actions || []).find((a) => a.type === ACTION_TYPES.REORGANIZE);
            if (reorgAct) {
              const reorgBtn = el(
                'button',
                'btn-xs btn-primary-sm',
                `整理背包 (${reorgAct.ap_cost ?? 1} AP)`
              );
              reorgBtn.type = 'button';
              reorgBtn.addEventListener('click', () => this.handlers.onOpenReorganize?.(inspected.id));
              btnWrap.appendChild(reorgBtn);
            }
          }
          return btnWrap;
        })()
      );
      dashCard.appendChild(dashHead);

      // M2-6: Prominent Start Turn / Open Action Menu CTA + Pre-Activation Hint
      const canStartThisTurn = Boolean(
        snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE &&
          !snap.pending_input &&
          inspected.is_alive &&
          !inspected.has_activated_this_round
      );
      if (canStartThisTurn) {
        const startTurnBtn = el('button', 'btn-primary-sm sb-turn-cta', '▶ 啟動回合 / 開啟行動選單');
        startTurnBtn.type = 'button';
        startTurnBtn.dataset.cta = 'start-turn';
        startTurnBtn.addEventListener('click', () => this.handlers.onActivateSurvivor?.(inspected.id));
        dashCard.append(
          startTurnBtn,
          el('div', 'sb-turn-hint', '💡 點擊上方「啟動回合」或地圖上角色以開始行動')
        );
      } else if (
        availableActions?.is_active_turn &&
        inspected.id === snap.active_survivor_id &&
        !snap.pending_input
      ) {
        const focusRadialBtn = el('button', 'btn-secondary-sm sb-turn-cta', '🎯 開啟 / 聚焦行動選單');
        focusRadialBtn.type = 'button';
        focusRadialBtn.dataset.cta = 'focus-radial';
        focusRadialBtn.addEventListener('click', () => this.handlers.onFocusRadialMenu?.());
        dashCard.appendChild(focusRadialBtn);
      } else if (!availableActions?.is_active_turn && !snap.pending_input && snap.current_phase === PHASES.F_STATE_02_PLAYERS_PHASE) {
        dashCard.appendChild(
          el('div', 'sb-turn-hint', '💡 點擊右欄「啟動回合」或地圖上角色以開始行動')
        );
      }

      // Independent 3-HP Health Bar (Wounds NEVER occupy equipment slots)
      const hpMax = inspected.max_wounds ?? 3;
      const hpCur = Math.max(0, hpMax - (inspected.wounds || 0));
      const hpRow = el('div', 'sb-hp-row');
      hpRow.appendChild(el('span', 'sb-hp-label', `HP ${hpCur}/${hpMax}`));
      const hpPips = el('div', 'sb-hp-pips');
      for (let i = 0; i < hpMax; i += 1) {
        hpPips.appendChild(el('span', `hp-pip ${i < hpCur ? 'is-full' : 'is-lost'}`, i < hpCur ? '♥' : '♡'));
      }
      hpRow.appendChild(hpPips);
      dashCard.appendChild(hpRow);

      // XP Progress Bar with 7 (Yellow) / 19 (Orange) / 43 (Red) thresholds
      const xpVal = inspected.xp || 0;
      const xpPct = Math.min(100, Math.round((xpVal / DANGER_LEVEL_THRESHOLDS.RED) * 100));
      const xpWrap = el('div', 'sb-xp-wrap');
      const xpHeader = el('div', 'sb-row-between');
      xpHeader.append(
        el('span', 'sb-xp-text', `XP ${xpVal} / 43`),
        el('span', `danger-badge danger-${String(inspected.danger_level || 'BLUE').toLowerCase()}`, inspected.danger_level || 'BLUE')
      );
      const xpTrack = el('div', 'sb-xp-track');
      const xpFill = el('div', `sb-xp-fill danger-${String(inspected.danger_level || 'BLUE').toLowerCase()}`);
      xpFill.style.width = `${xpPct}%`;
      xpTrack.appendChild(xpFill);
      xpWrap.append(xpHeader, xpTrack);
      dashCard.appendChild(xpWrap);

      // Consumable food IDs exposed by getAvailableActions() (0 AP, even at ap_remaining === 0)
      const foodAction =
        availableActions?.is_active_turn && inspected.id === snap.active_survivor_id
          ? (availableActions.actions || []).find((a) => a.type === ACTION_TYPES.CONSUME_FOOD)
          : null;
      const consumableFoodIds = new Set((foodAction?.food_cards || []).map((c) => c.instance_id));

      const renderSlot = (slotKey, slotLabel, card) => {
        const box = el('div', `sb-slot-item slot-${slotKey} ${card ? 'has-card' : 'is-empty'}`);
        box.dataset.slotKey = slotKey;
        box.appendChild(el('span', 'sb-slot-label', slotLabel));
        if (card) {
          const cardRow = el('div', 'sb-slot-card-row');
          const img = el('img', 'sb-slot-thumb');
          img.alt = card.name || card.id;
          applyImageAsset(img, AssetRegistry.getCardAsset(card.id, card.name));
          const meta = el('div', 'sb-slot-card-meta');
          meta.appendChild(el('span', 'sb-slot-name', card.name || card.id));
          if (card.reload && card.is_loaded === false) {
            meta.appendChild(el('span', 'sb-slot-tag is-unloaded', '未裝彈'));
          }
          if (card.armor_value) {
            meta.appendChild(el('span', 'sb-slot-tag is-armor', `護甲 ${card.armor_value}+`));
          }
          cardRow.append(img, meta);
          box.appendChild(cardRow);

          if (consumableFoodIds.has(card.instance_id)) {
            const eatBtn = el('button', 'btn-xs btn-food-eat', '🍎 食用 (0 AP +1 XP)');
            eatBtn.type = 'button';
            eatBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              this.handlers.onConsumeFood?.(card.instance_id);
            });
            box.appendChild(eatBtn);
          }
        } else {
          box.appendChild(el('span', 'sb-slot-empty', '— 空 —'));
        }
        return box;
      };

      const equipGrid = el('div', 'sb-slots-grid');
      equipGrid.appendChild(renderSlot('left_hand', '左手 LEFT HAND', dashboard.hand_left || null));
      equipGrid.appendChild(renderSlot('right_hand', '右手 RIGHT HAND', dashboard.hand_right || null));
      equipGrid.appendChild(renderSlot('body', '護甲槽 BODY ARMOR', dashboard.body_slot || null));
      const bag = dashboard.backpack || [];
      for (let i = 0; i < 5; i += 1) {
        equipGrid.appendChild(renderSlot(`backpack_${i}`, `背包 BAG ${i + 1}`, bag[i] || null));
      }
      dashCard.appendChild(equipGrid);
      this.scrollBodyEl.appendChild(dashCard);
    }

    // 4. Contextual Actions: Combat Preview, Bloodlust, 4 Enchantments, Dragon Bile/Fire
    if (availableActions && availableActions.is_active_turn) {
      const actCard = el('section', 'sb-card sb-actions-card sb-tab-dashboard');
      const actTitle = el('div', 'sb-section-title');
      actTitle.append(createBpIconSvg('ap'), document.createTextNode(` 可用行動 (AP: ${availableActions.ap_remaining})`));
      actCard.appendChild(actTitle);
      const btnGrid = el('div', 'sb-action-grid');

      const makeActionBtn = (cls, iconName, text, actionType, onClick) => {
        const btn = el('button', cls);
        btn.type = 'button';
        btn.dataset.actionType = actionType;
        btn.append(createBpIconSvg(iconName), document.createTextNode(text));
        btn.addEventListener('click', onClick);
        return btn;
      };

      for (const act of availableActions.actions || []) {
        if (act.type === ACTION_TYPES.DO_NOTHING || act.type === ACTION_TYPES.CONSUME_FOOD || act.type === ACTION_TYPES.REORGANIZE) {
          continue;
        }
        if (act.type === ACTION_TYPES.BLOODLUST) {
          const modesText = (act.modes || ['melee']).join('/').toUpperCase();
          btnGrid.appendChild(
            makeActionBtn('sb-action-btn is-skill', 'sword', `BLOODLUST (${modesText})`, ACTION_TYPES.BLOODLUST, () =>
              this.handlers.onOpenBloodlust?.(act)
            )
          );
          continue;
        }
        if (act.type === ACTION_TYPES.ENCHANT) {
          for (const sp of act.spells || []) {
            const label = ENCHANT_LABELS[sp.id] || sp.name || sp.id;
            const btn = makeActionBtn('sb-action-btn is-enchant', 'staff', `${label} (${act.ap_cost ?? 1} AP)`, ACTION_TYPES.ENCHANT, () =>
              this.handlers.onOpenEnchant?.(sp, act)
            );
            btn.dataset.spellId = sp.id;
            btnGrid.appendChild(btn);
          }
          continue;
        }
        if (act.type === ACTION_TYPES.THROW_DRAGON_BILE) {
          btnGrid.appendChild(
            makeActionBtn('sb-action-btn is-fire', 'fire', '投擲龍膽 (0–1)', ACTION_TYPES.THROW_DRAGON_BILE, () =>
              this.handlers.onActionIntent?.(act)
            )
          );
          continue;
        }
        if (act.type === ACTION_TYPES.IGNITE_DRAGON_FIRE) {
          btnGrid.appendChild(
            makeActionBtn('sb-action-btn is-fire', 'fire', '點燃龍火 (0 噪)', ACTION_TYPES.IGNITE_DRAGON_FIRE, () =>
              this.handlers.onActionIntent?.(act)
            )
          );
          continue;
        }
        const iconName = ACTION_ICON_MAP[act.type] || 'ap';
        const zhLabel = ACTION_ZH_LABELS[act.type] || act.type;
        btnGrid.appendChild(
          makeActionBtn('sb-action-btn', iconName, `${zhLabel} (${act.ap_cost ?? 0} AP)`, act.type, () =>
            this.handlers.onActionIntent?.(act)
          )
        );
      }

      actCard.appendChild(btnGrid);
      this.scrollBodyEl.appendChild(actCard);
    }

    // 5. Pinned Footer Phase Action Button
    if (snap.pending_input) {
      const waitBtn = el('button', 'btn-primary-sm sb-footer-btn', `⏳ 待決策: ${snap.pending_input.type}`);
      waitBtn.type = 'button';
      waitBtn.addEventListener('click', () => this.handlers.onReopenPendingModal?.());
      this.pinnedFooterEl.appendChild(waitBtn);
    } else if (snap.current_phase === PHASES.ACT_LOOP && snap.active_survivor_id) {
      const endTurnBtn = el('button', 'btn-primary-sm sb-footer-btn', '✓ 結束此角色行動 / End Turn');
      endTurnBtn.type = 'button';
      endTurnBtn.addEventListener('click', () => this.handlers.onEndSurvivorActivation?.());
      this.pinnedFooterEl.appendChild(endTurnBtn);
    } else if (
      snap.current_phase === PHASES.F_STATE_03A_ZOMBIE_ACT_1 ||
      snap.current_phase === PHASES.F_STATE_03B_RUNNER_ACT_2 ||
      snap.current_phase === PHASES.F_STATE_03C_ZOMBIE_SPAWN
    ) {
      const zBtn = el('button', 'btn-primary-sm sb-footer-btn', `▶ 推進喪屍階段 (${PHASE_LABELS[snap.current_phase]})`);
      zBtn.type = 'button';
      zBtn.addEventListener('click', () => this.handlers.onAdvanceZombiesPhase?.());
      this.pinnedFooterEl.appendChild(zBtn);
    } else if (snap.current_phase === PHASES.F_STATE_04_END_PHASE) {
      const eBtn = el('button', 'btn-primary-sm sb-footer-btn', '▶ 進入下一回合 / End Phase');
      eBtn.type = 'button';
      eBtn.addEventListener('click', () => this.handlers.onAdvanceEndPhase?.());
      this.pinnedFooterEl.appendChild(eBtn);
    }
  }
}

/**
 * Zombicide: Black Plague (V4 Fantasy) — Shared Modal & Overlay Controller (M2-2 Dumb UI)
 *
 * M2-2 Features:
 *  - Pure 0-AP local Reorganize draft helpers (createReorganizeDraft, moveCardInDraft, draftToReorganizeLayout)
 *    + interactive Reorganize Backpack modal (0 AP preview -> 1 AP confirm / cancel 0 side effects)
 *  - Combat Preview modal driven by getCombatPreview() with Friendly Fire warning & Quiver/Bolt reroll toggle
 *  - Full PENDING_INPUT modals:
 *      * BACKPACK_OVERFLOW_CHOICE (DISCARD_NEW + REPLACE_EXISTING per card)
 *      * DESTINY_AAAHH_CHOICE (discard_and_redraw true / false)
 *      * LEVEL_UP_CHOICE (full skill descriptions from getSkillCatalog())
 *      * WOUND_ALLOC & ARMOR_DEFENSE_CHOICE (Armor 3+/4+/5+, Shield Reroll, Discard Equip for Wounds)
 *      * ROOM_ORDER_CHOICE, NECRO_REMOVE, START_EQUIP_ALLOC
 *  - Bloodlust & 4 Enchantment (Healing / Invisibility / Repulse / Speed) target picker modals
 *  - Victory / Defeat settlement overlay with end_reason & kill_counts stats
 */

import { ACTION_TYPES, PENDING_INPUT_TYPES } from '../core/Constants.js';
import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

// =========================================================================
// PURE 0-AP LOCAL REORGANIZE DRAFT HELPERS (Headless-Testable, 0 Core Mutations)
// =========================================================================

export function createReorganizeDraft(dashboard) {
  const hand = [];
  if (dashboard?.hand_left) hand.push(dashboard.hand_left);
  if (dashboard?.hand_right) hand.push(dashboard.hand_right);
  const backpack = (dashboard?.backpack || []).filter(Boolean);
  return {
    hand_slots: hand.map((c) => ({ ...c })),
    body_slot: dashboard?.body_slot ? { ...dashboard.body_slot } : null,
    backpack_slots: backpack.map((c) => ({ ...c })),
    discard: [],
  };
}

export function moveCardInDraft(draft, cardInstanceId, targetZone) {
  const next = {
    hand_slots: [...draft.hand_slots],
    body_slot: draft.body_slot ? { ...draft.body_slot } : null,
    backpack_slots: [...draft.backpack_slots],
    discard: [...draft.discard],
  };

  let card = null;
  const pullFromArr = (arr) => {
    const idx = arr.findIndex((c) => c.instance_id === cardInstanceId);
    if (idx >= 0) {
      [card] = arr.splice(idx, 1);
      return true;
    }
    return false;
  };

  if (!pullFromArr(next.hand_slots)) {
    if (next.body_slot?.instance_id === cardInstanceId) {
      card = next.body_slot;
      next.body_slot = null;
    } else if (!pullFromArr(next.backpack_slots)) {
      pullFromArr(next.discard);
    }
  }
  if (!card) return draft;

  if (targetZone === 'hand') {
    if (next.hand_slots.length >= 2) {
      const displaced = next.hand_slots.pop();
      if (next.backpack_slots.length < 5) next.backpack_slots.push(displaced);
      else next.discard.push(displaced);
    }
    next.hand_slots.push(card);
  } else if (targetZone === 'body') {
    if (next.body_slot) {
      const displaced = next.body_slot;
      if (next.backpack_slots.length < 5) next.backpack_slots.push(displaced);
      else next.discard.push(displaced);
    }
    next.body_slot = card;
  } else if (targetZone === 'backpack') {
    if (next.backpack_slots.length >= 5) {
      const displaced = next.backpack_slots.pop();
      next.discard.push(displaced);
    }
    next.backpack_slots.push(card);
  } else if (targetZone === 'discard') {
    next.discard.push(card);
  }
  return next;
}

export function draftToReorganizeLayout(draft) {
  return {
    hand_slots: draft.hand_slots.map((c) => c.instance_id),
    body_slot: draft.body_slot ? draft.body_slot.instance_id : null,
    backpack_slots: draft.backpack_slots.map((c) => c.instance_id),
    discard: draft.discard.map((c) => c.instance_id),
  };
}

export class ModalController {
  constructor({ backdropEl, containerEl, charIdOverlayEl = null, gameOverOverlayEl = null }) {
    this.backdropEl = backdropEl;
    this.containerEl = containerEl;
    this.charIdOverlayEl = charIdOverlayEl;
    this.gameOverOverlayEl = gameOverOverlayEl;
  }

  close() {
    if (this.backdropEl) this.backdropEl.hidden = true;
    if (this.containerEl) this.containerEl.innerHTML = '';
  }

  closeCharId() {
    if (this.charIdOverlayEl) {
      this.charIdOverlayEl.hidden = true;
      this.charIdOverlayEl.innerHTML = '';
    }
  }

  closeGameOver() {
    if (this.gameOverOverlayEl) {
      this.gameOverOverlayEl.hidden = true;
      this.gameOverOverlayEl.innerHTML = '';
    }
  }

  // =========================================================================
  // 1. REORGANIZE BACKPACK MODAL (0 AP Local Preview -> 1 AP Confirm / Cancel)
  // =========================================================================

  renderReorganizeModal({ survivor, dashboard, apCost = 1, onConfirm, onCancel }) {
    if (!this.backdropEl || !this.containerEl || !dashboard) return;
    let draft = createReorganizeDraft(dashboard);

    const draw = () => {
      this.containerEl.innerHTML = '';
      const card = el('div', 'modal-card modal-wide');
      card.append(
        el('h3', 'modal-title', `🎒 整理背包 · ${survivor?.name || dashboard.survivor_id} (本地預覽 0 AP)`),
        el('p', 'modal-desc', '可自由於手牌、護甲槽、背包與棄牌區之間調換，按下「確認」才扣除 AP。')
      );

      const renderBucket = (title, cards, zoneKey) => {
        const sec = el('div', 'reorg-section');
        sec.appendChild(el('div', 'sb-section-title', title));
        const list = el('div', 'reorg-card-list');
        if (cards.length === 0) {
          list.appendChild(el('span', 'sb-slot-empty', '— 空 —'));
        }
        for (const c of cards) {
          const item = el('div', 'reorg-item');
          const img = el('img', 'sb-slot-thumb');
          img.alt = c.name || c.id;
          applyImageAsset(img, AssetRegistry.getCardAsset(c.id, c.name));
          item.append(img, el('span', 'reorg-item-name', c.name || c.id));
          const btns = el('div', 'reorg-item-btns');
          for (const [dst, lbl] of [
            ['hand', '手牌'],
            ['body', '護甲'],
            ['backpack', '背包'],
            ['discard', '棄置'],
          ]) {
            if (dst === zoneKey) continue;
            if (dst === 'body' && c.slot_type !== 'BODY') continue;
            const b = el('button', 'btn-xs btn-secondary-sm', lbl);
            b.type = 'button';
            b.addEventListener('click', () => {
              draft = moveCardInDraft(draft, c.instance_id, dst);
              draw();
            });
            btns.appendChild(b);
          }
          item.appendChild(btns);
          list.appendChild(item);
        }
        sec.appendChild(list);
        return sec;
      };

      card.append(
        renderBucket(`手牌 HAND (${draft.hand_slots.length}/2)`, draft.hand_slots, 'hand'),
        renderBucket(`護甲槽 BODY (${draft.body_slot ? 1 : 0}/1)`, draft.body_slot ? [draft.body_slot] : [], 'body'),
        renderBucket(`背包 BACKPACK (${draft.backpack_slots.length}/5)`, draft.backpack_slots, 'backpack'),
        renderBucket(`棄牌區 DISCARD (${draft.discard.length})`, draft.discard, 'discard')
      );

      const footer = el('div', 'modal-footer-row');
      const cancelBtn = el('button', 'btn-secondary-sm', '取消 (0 副作用)');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        this.close();
        onCancel?.();
      });
      const okBtn = el('button', 'btn-primary-sm', `確認整理 (${apCost} AP)`);
      okBtn.type = 'button';
      okBtn.addEventListener('click', () => {
        const layout = draftToReorganizeLayout(draft);
        this.close();
        onConfirm?.(layout);
      });
      footer.append(cancelBtn, okBtn);
      card.appendChild(footer);

      this.containerEl.appendChild(card);
      this.backdropEl.hidden = false;
    };

    draw();
  }

  // =========================================================================
  // 2. COMBAT PREVIEW & AMMO REROLL MODAL (Driven by getCombatPreview())
  // =========================================================================

  renderCombatPreviewModal({ preview, weaponIds = [], onConfirmAttack, onCancel }) {
    if (!this.backdropEl || !this.containerEl || !preview) return;
    let useAmmoReroll = false;

    const draw = () => {
      this.containerEl.innerHTML = '';
      const card = el('div', 'modal-card');
      card.appendChild(
        el('h3', 'modal-title', `⚔ 戰前預覽 · ${String(preview.attack_mode || 'ATTACK').toUpperCase()}`)
      );

      const stats = el('div', 'combat-preview-grid');
      stats.append(
        el('div', 'cp-stat', `目標區：${preview.target_zone_id}`),
        el('div', 'cp-stat', `骰數：${preview.total_dice} 粒`),
        el('div', 'cp-stat', `命中門檻：${preview.accuracy ?? '—'}+ (加成 +${preview.roll_bonus || 0})`),
        el('div', 'cp-stat', `傷害值：${preview.damage}`),
        el('div', 'cp-stat', `噪音：${preview.is_noisy ? '🔊 會產生噪音' : '🔇 靜音'}`),
        el('div', 'cp-stat', `花費：${preview.ap_cost} AP`)
      );
      card.appendChild(stats);

      if (!preview.can_attack) {
        card.appendChild(el('div', 'modal-alert is-danger', `⛔ 無法攻擊：${preview.block_reason || 'BLOCKED'}`));
      }

      if (preview.will_trigger_friendly_fire) {
        card.appendChild(
          el(
            'div',
            'modal-alert is-warning',
            `⚠ 友軍誤傷警告 (PATCH-F02)：未命中骰將誤傷同區隊友 (${(preview.friendly_fire_targets || []).join(', ')})！`
          )
        );
      }

      // M2-2 Part 2: Quiver / Bolt Reroll toggle driven strictly by can_reroll_via_equipment
      if (preview.can_reroll_via_equipment && preview.reroll_equipment_id) {
        const rerollBtn = el(
          'button',
          `btn-secondary-sm ${useAmmoReroll ? 'is-selected' : ''}`,
          `${useAmmoReroll ? '☑' : '☐'} 啟用裝備重擲 (${preview.reroll_equipment_id})`
        );
        rerollBtn.type = 'button';
        rerollBtn.addEventListener('click', () => {
          useAmmoReroll = !useAmmoReroll;
          draw();
        });
        card.appendChild(rerollBtn);
      }

      const footer = el('div', 'modal-footer-row');
      const cancelBtn = el('button', 'btn-secondary-sm', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        this.close();
        onCancel?.();
      });
      const fireBtn = el('button', 'btn-primary-sm', '⚔ 確認攻擊 / Roll Dice');
      fireBtn.type = 'button';
      fireBtn.disabled = !preview.can_attack;
      fireBtn.addEventListener('click', () => {
        this.close();
        onConfirmAttack?.({
          weapon_instance_ids: weaponIds,
          target_zone_id: preview.target_zone_id,
          use_ammo_reroll: Boolean(preview.can_reroll_via_equipment && useAmmoReroll),
        });
      });
      footer.append(cancelBtn, fireBtn);
      card.appendChild(footer);

      this.containerEl.appendChild(card);
      this.backdropEl.hidden = false;
    };

    draw();
  }

  // =========================================================================
  // 3. BLOODLUST & 4 ENCHANTMENT TARGET PICKERS
  // =========================================================================

  renderBloodlustModal({ actionSpec, candidateZones = [], onConfirm, onCancel }) {
    if (!this.backdropEl || !this.containerEl) return;
    const modes = actionSpec?.modes?.length ? actionSpec.modes : ['melee'];
    let selectedMode = modes[0];
    let selectedZone = candidateZones[0] || '';

    const draw = () => {
      this.containerEl.innerHTML = '';
      const card = el('div', 'modal-card');
      card.append(
        el('h3', 'modal-title', '🩸 BLOODLUST · 嗜血突襲'),
        el('p', 'modal-desc', '最多移動 2 格進入有喪屍的區域並立即免費攻擊 1 次。')
      );

      const modeRow = el('div', 'modal-btn-row');
      for (const m of modes) {
        const b = el('button', `btn-secondary-sm ${selectedMode === m ? 'is-selected' : ''}`, m.toUpperCase());
        b.type = 'button';
        b.addEventListener('click', () => {
          selectedMode = m;
          draw();
        });
        modeRow.appendChild(b);
      }
      card.appendChild(modeRow);

      const zoneList = el('div', 'modal-btn-list');
      for (const zId of candidateZones) {
        const zb = el('button', `btn-secondary-sm ${selectedZone === zId ? 'is-selected' : ''}`, `突進目標區：${zId}`);
        zb.type = 'button';
        zb.addEventListener('click', () => {
          selectedZone = zId;
          draw();
        });
        zoneList.appendChild(zb);
      }
      card.appendChild(zoneList);

      const footer = el('div', 'modal-footer-row');
      const cancelBtn = el('button', 'btn-secondary-sm', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        this.close();
        onCancel?.();
      });
      const goBtn = el('button', 'btn-primary-sm', '🩸 發動 Bloodlust');
      goBtn.type = 'button';
      goBtn.disabled = !selectedZone;
      goBtn.addEventListener('click', () => {
        this.close();
        onConfirm?.({
          type: ACTION_TYPES.BLOODLUST,
          mode: selectedMode,
          move_target_zone_id: selectedZone,
          target_zone_id: selectedZone,
        });
      });
      footer.append(cancelBtn, goBtn);
      card.appendChild(footer);
      this.containerEl.appendChild(card);
      this.backdropEl.hidden = false;
    };

    draw();
  }

  renderEnchantModal({ spell, snap, activeSurvivor, legalMoves = [], onConfirm, onCancel }) {
    if (!this.backdropEl || !this.containerEl || !spell) return;
    this.containerEl.innerHTML = '';
    const card = el('div', 'modal-card');
    card.appendChild(el('h3', 'modal-title', `✨ 施放附魔法術 · ${spell.name || spell.id}`));

    const sameZoneSurvivors = Object.values(snap.survivors || {}).filter(
      (sv) => sv.is_alive && sv.is_in_play && sv.zone_id === activeSurvivor.zone_id
    );

    const list = el('div', 'modal-btn-list');
    if (spell.id === 'healing') {
      card.appendChild(el('p', 'modal-desc', '選擇同區 1 名倖存者回復 1 點傷害：'));
      for (const sv of sameZoneSurvivors) {
        const b = el('button', 'btn-primary-sm', `治癒 ${sv.name} (目前傷口 ${sv.wounds})`);
        b.type = 'button';
        b.addEventListener('click', () => {
          this.close();
          onConfirm?.({
            type: ACTION_TYPES.ENCHANT,
            card_instance_id: spell.instance_id,
            target_survivor_id: sv.id,
          });
        });
        list.appendChild(b);
      }
    } else if (spell.id === 'invisibility') {
      card.appendChild(el('p', 'modal-desc', '賦予同區指定倖存者隱身（Rotten 狀態至回合結束）：'));
      for (const sv of sameZoneSurvivors) {
        const b = el('button', 'btn-primary-sm', `隱身 ${sv.name}`);
        b.type = 'button';
        b.addEventListener('click', () => {
          this.close();
          onConfirm?.({
            type: ACTION_TYPES.ENCHANT,
            card_instance_id: spell.instance_id,
            target_survivor_id: sv.id,
          });
        });
        list.appendChild(b);
      }
    } else if (spell.id === 'repulse') {
      card.appendChild(el('p', 'modal-desc', '選擇將同區喪屍推遠 1 格的目的區域：'));
      for (const zId of legalMoves) {
        const b = el('button', 'btn-primary-sm', `推至 ${zId}`);
        b.type = 'button';
        b.addEventListener('click', () => {
          this.close();
          onConfirm?.({
            type: ACTION_TYPES.ENCHANT,
            card_instance_id: spell.instance_id,
            target_zone_id: activeSurvivor.zone_id,
            destination_zone_id: zId,
          });
        });
        list.appendChild(b);
      }
    } else if (spell.id === 'speed') {
      card.appendChild(el('p', 'modal-desc', '選擇免費加速移動的目的區域（最多 2 格）：'));
      for (const zId of legalMoves) {
        const b = el('button', 'btn-primary-sm', `加速移動至 ${zId}`);
        b.type = 'button';
        b.addEventListener('click', () => {
          this.close();
          onConfirm?.({
            type: ACTION_TYPES.ENCHANT,
            card_instance_id: spell.instance_id,
            target_survivor_id: activeSurvivor.id,
            destination_zone_id: zId,
          });
        });
        list.appendChild(b);
      }
    }
    card.appendChild(list);

    const cancelBtn = el('button', 'btn-secondary-sm', '取消');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      this.close();
      onCancel?.();
    });
    card.appendChild(cancelBtn);
    this.containerEl.appendChild(card);
    this.backdropEl.hidden = false;
  }

  // =========================================================================
  // 4. COMPLETE PENDING_INPUT MODALS (All Fantasy Interrupt Choices)
  // =========================================================================

  renderPendingInput(pending, snap, onSubmit, { skillCatalog = [] } = {}) {
    if (!this.backdropEl || !this.containerEl || !pending) return;
    this.containerEl.innerHTML = '';

    const card = el('div', 'modal-card');
    card.appendChild(el('h3', 'modal-title', `決策請求 · ${pending.type}`));
    const payload = pending.payload || {};
    const skillById = new Map((skillCatalog || []).map((sk) => [sk.id, sk]));

    if (pending.type === PENDING_INPUT_TYPES.START_EQUIP_ALLOC) {
      card.appendChild(el('p', 'modal-desc', '為每位倖存者分配至少 1 張灰背起始裝備（或點擊「一鍵平均分配」快速開局）。'));
      const autoBtn = el('button', 'btn-primary-sm', '⚡ 一鍵分配起始裝備並開始任務');
      autoBtn.type = 'button';
      autoBtn.addEventListener('click', () => {
        const cards = payload.available_cards || [];
        const svIds = payload.survivor_ids || snap.survivor_order || [];
        const allocations = {};
        svIds.forEach((id, idx) => {
          const c = cards[idx];
          if (c) allocations[id] = [c.instance_id];
        });
        onSubmit({ type: PENDING_INPUT_TYPES.START_EQUIP_ALLOC, allocations });
      });
      card.appendChild(autoBtn);
    } else if (pending.type === PENDING_INPUT_TYPES.LEVEL_UP_CHOICE) {
      card.appendChild(
        el('p', 'modal-desc', `🎖 倖存者 ${payload.survivor_id} 升級至 ${payload.tier}！請選擇 1 項解鎖技能：`)
      );
      const btnRow = el('div', 'modal-btn-list');
      for (const skId of payload.options || []) {
        const skMeta = skillById.get(skId);
        const label = skMeta ? `${skMeta.name} — ${skMeta.description}` : skId;
        const b = el('button', 'btn-secondary-sm modal-skill-btn', label);
        b.type = 'button';
        b.addEventListener('click', () =>
          onSubmit({ type: PENDING_INPUT_TYPES.LEVEL_UP_CHOICE, skill_id: skId })
        );
        btnRow.appendChild(b);
      }
      card.appendChild(btnRow);
    } else if (pending.type === PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE) {
      const img = el('img', 'modal-card-preview');
      img.alt = 'Aaahh!!';
      applyImageAsset(img, AssetRegistry.getCardAsset('aaahh', 'Aaahh!!'));
      card.append(
        img,
        el('p', 'modal-desc', '翻出 Aaahh!! 喪屍伏擊卡！是否發動 Destiny 棄牌重抽？')
      );
      const row = el('div', 'modal-btn-list');
      const yes = el('button', 'btn-primary-sm', '✨ 發動 Destiny 棄牌重抽（免生怪）');
      yes.type = 'button';
      yes.addEventListener('click', () =>
        onSubmit({ type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE, discard_and_redraw: true })
      );
      const no = el('button', 'btn-secondary-sm', '💀 承受伏擊（立即生成 1 隻 Walker）');
      no.type = 'button';
      no.addEventListener('click', () =>
        onSubmit({ type: PENDING_INPUT_TYPES.DESTINY_AAAHH_CHOICE, discard_and_redraw: false })
      );
      row.append(yes, no);
      card.appendChild(row);
    } else if (pending.type === PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE) {
      const incoming = payload.incoming_card;
      const img = el('img', 'modal-card-preview');
      img.alt = incoming?.name || incoming?.id || 'Card';
      applyImageAsset(img, AssetRegistry.getCardAsset(incoming?.id, incoming?.name));
      card.append(
        img,
        el('p', 'modal-desc', `🎒 8 格裝備槽已滿！新獲得：${incoming?.name || incoming?.id}。請選擇棄新或置換舊卡：`)
      );
      const list = el('div', 'modal-btn-list');
      const discardNew = el('button', 'btn-secondary-sm', `🗑 直接棄掉新卡 (${incoming?.name || incoming?.id})`);
      discardNew.type = 'button';
      discardNew.addEventListener('click', () =>
        onSubmit({ type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE, action: 'DISCARD_NEW' })
      );
      list.appendChild(discardNew);

      const sv = snap.survivors?.[payload.survivor_id];
      const existingCards = sv
        ? [...(sv.hand_slots || []), ...(sv.body_slot ? [sv.body_slot] : []), ...(sv.backpack_slots || [])]
        : [];
      for (const oldCard of existingCards) {
        const repBtn = el(
          'button',
          'btn-primary-sm',
          `🔄 置換舊卡：棄置 ${oldCard.name || oldCard.id} 並保留新卡`
        );
        repBtn.type = 'button';
        repBtn.addEventListener('click', () =>
          onSubmit({
            type: PENDING_INPUT_TYPES.BACKPACK_OVERFLOW_CHOICE,
            action: 'REPLACE_EXISTING',
            discard_instance_id: oldCard.instance_id,
          })
        );
        list.appendChild(repBtn);
      }
      card.appendChild(list);
    } else if (pending.type === PENDING_INPUT_TYPES.WOUND_ALLOC) {
      const total = payload.total_wounds || 1;
      const targets = payload.target_survivor_ids || [];
      card.appendChild(el('p', 'modal-desc', `🩸 請分配 ${total} 點傷害給同區倖存者：`));
      const row = el('div', 'modal-btn-list');
      for (const svId of targets) {
        const sv = snap.survivors?.[svId];
        const armorInfo = sv?.body_slot?.armor_value ? ` (護甲 ${sv.body_slot.armor_value}+)` : '';
        const b = el('button', 'btn-secondary-sm', `全額分配給 ${sv?.name || svId}${armorInfo} (${total} 傷)`);
        b.type = 'button';
        b.addEventListener('click', () =>
          onSubmit({ type: PENDING_INPUT_TYPES.WOUND_ALLOC, allocations: { [svId]: total } })
        );
        row.appendChild(b);
      }
      card.appendChild(row);
    } else if (pending.type === PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE) {
      const stage = payload.stage;
      const armorVal = payload.body_armor_value ? `${payload.body_armor_value}+` : '無';
      const shieldVal = payload.shield_value ? `${payload.shield_value}+` : '無';
      card.appendChild(
        el(
          'p',
          'modal-desc',
          `🛡 護甲防禦選擇 (${stage || 'ARMOR'}) · 倖存者 ${payload.survivor_id} · 護甲 ${armorVal} / 盾牌 ${shieldVal}`
        )
      );
      const row = el('div', 'modal-btn-list');
      if (stage === 'DISCARD_EQUIP_FOR_WOUNDS') {
        const sv = snap.survivors?.[payload.survivor_id];
        const owned = sv
          ? [...(sv.hand_slots || []), ...(sv.body_slot ? [sv.body_slot] : []), ...(sv.backpack_slots || [])]
          : [];
        for (const c of owned) {
          const b = el('button', 'btn-primary-sm', `棄置 ${c.name || c.id} 抵銷 1 點傷害`);
          b.type = 'button';
          b.addEventListener('click', () =>
            onSubmit({
              type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE,
              discard_instance_ids: [c.instance_id],
            })
          );
          row.appendChild(b);
        }
        const skip = el('button', 'btn-secondary-sm', '不棄裝（承受剩餘傷害）');
        skip.type = 'button';
        skip.addEventListener('click', () =>
          onSubmit({ type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE, discard_instance_ids: [] })
        );
        row.appendChild(skip);
      } else {
        for (const opt of payload.options || ['BODY_ARMOR_WITH_REROLL', 'SHIELD_VALUE_NO_REROLL']) {
          const label =
            opt === 'BODY_ARMOR_WITH_REROLL'
              ? `🛡 使用護甲 (${armorVal}) ＋ 盾牌重擲 1 次`
              : `🛡 直接使用盾牌防禦 (${shieldVal}，不重擲)`;
          const b = el('button', 'btn-primary-sm', label);
          b.type = 'button';
          b.addEventListener('click', () =>
            onSubmit({ type: PENDING_INPUT_TYPES.ARMOR_DEFENSE_CHOICE, choice: opt })
          );
          row.appendChild(b);
        }
      }
      card.appendChild(row);
    } else if (pending.type === PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE) {
      const rooms = payload.room_zone_ids || [];
      card.appendChild(el('p', 'modal-desc', `多房間建築開門生成（共 ${rooms.length} 房）：確認預設順序或反轉順序。`));
      const row = el('div', 'modal-btn-list');
      const forwardBtn = el('button', 'btn-primary-sm', `預設順序：${rooms.join(' → ')}`);
      forwardBtn.type = 'button';
      forwardBtn.addEventListener('click', () =>
        onSubmit({ type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE, room_order: [...rooms] })
      );
      const revBtn = el('button', 'btn-secondary-sm', `反轉順序：${[...rooms].reverse().join(' → ')}`);
      revBtn.type = 'button';
      revBtn.addEventListener('click', () =>
        onSubmit({ type: PENDING_INPUT_TYPES.ROOM_ORDER_CHOICE, room_order: [...rooms].reverse() })
      );
      row.append(forwardBtn, revBtn);
      card.appendChild(row);
    } else if (pending.type === PENDING_INPUT_TYPES.NECRO_REMOVE) {
      const tokens = payload.removable_token_ids || [];
      card.appendChild(el('p', 'modal-desc', '擊殺死靈法師！請選擇移除 1 枚生成點：'));
      const row = el('div', 'modal-btn-list');
      for (const tid of tokens) {
        const b = el('button', 'btn-primary-sm', tid);
        b.type = 'button';
        b.addEventListener('click', () =>
          onSubmit({ type: PENDING_INPUT_TYPES.NECRO_REMOVE, token_id: tid })
        );
        row.appendChild(b);
      }
      card.appendChild(row);
    } else {
      card.appendChild(el('p', 'modal-desc', `等待確認：${pending.type}`));
      const okBtn = el('button', 'btn-primary-sm', '確認 / Confirm');
      okBtn.type = 'button';
      okBtn.addEventListener('click', () => onSubmit({ type: pending.type }));
      card.appendChild(okBtn);
    }

    this.containerEl.appendChild(card);
    this.backdropEl.hidden = false;
  }

  renderCharId(survivor, skillState) {
    if (!this.charIdOverlayEl || !survivor) return;
    this.charIdOverlayEl.innerHTML = '';
    const card = el('div', 'modal-card char-id-card');
    const head = el('div', 'sb-row-between');
    head.append(
      el('h3', 'modal-title', `${survivor.name} · ${survivor.danger_level} (${survivor.xp} XP)`),
      (() => {
        const closeBtn = el('button', 'drawer-close-btn', '✕');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', () => this.closeCharId());
        return closeBtn;
      })()
    );

    const img = el('img', 'char-id-standee');
    img.alt = survivor.name;
    applyImageAsset(img, AssetRegistry.getSurvivorAsset(survivor));

    const skillsWrap = el('div', 'char-id-skills');
    skillsWrap.appendChild(
      el('div', 'sb-section-title', `已解鎖技能 (${(skillState?.unlocked_skills || survivor.unlocked_skills || []).length})`)
    );
    const ul = el('ul', 'sb-cond-list');
    for (const sk of skillState?.unlocked_skills || survivor.unlocked_skills || []) {
      ul.appendChild(el('li', 'sb-cond-item is-done', `★ ${sk}`));
    }
    skillsWrap.appendChild(ul);
    card.append(head, img, skillsWrap);
    this.charIdOverlayEl.appendChild(card);
    this.charIdOverlayEl.hidden = false;
  }

  renderGameOver(gameOver, { killCounts = null, onRestart, onReturnTitle } = {}) {
    if (!this.gameOverOverlayEl || !gameOver) return;
    this.gameOverOverlayEl.innerHTML = '';
    const isWin = gameOver.result === 'WIN';
    const card = el('div', `modal-card gameover-card ${isWin ? 'is-win' : 'is-loss'}`);
    card.append(
      el('div', 'gameover-kicker', isWin ? 'QUEST COMPLETE' : 'DEFEAT'),
      el('h2', 'gameover-title', isWin ? '🏆 勝利 · VICTORY' : '💀 任務失敗 · DEFEAT'),
      el('p', 'modal-desc', `結算原因：${gameOver.reason || ''}`)
    );

    if (killCounts) {
      const kc = el('div', 'gameover-kills');
      kc.appendChild(
        el(
          'div',
          'sb-meta-line',
          `擊殺統計：Walker ${killCounts.walker || 0} · Runner ${killCounts.runner || 0} · Fatty ${killCounts.fatty || 0} · Abomination ${killCounts.abomination || 0} · Necromancer ${killCounts.necromancer || 0}`
        )
      );
      card.appendChild(kc);
    }

    const actions = el('div', 'modal-btn-list');
    const restartBtn = el('button', 'btn-primary-sm', '🔄 重新開始 / Restart Quest');
    restartBtn.type = 'button';
    restartBtn.addEventListener('click', () => onRestart?.());
    const titleBtn = el('button', 'btn-secondary-sm', '🏠 返回主選單 / Return to Title');
    titleBtn.type = 'button';
    titleBtn.addEventListener('click', () => onReturnTitle?.());
    actions.append(restartBtn, titleBtn);
    card.appendChild(actions);
    this.gameOverOverlayEl.appendChild(card);
    this.gameOverOverlayEl.hidden = false;
  }
}

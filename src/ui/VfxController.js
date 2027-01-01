/**
 * Zombicide: Black Plague (V4 Fantasy) — Visual Effects & Overlay Controller (M2-1)
 *
 * Strictly Dumb UI animation queue:
 *  - Dice roll stage overlay
 *  - Dragon Fire explosion VFX (replaces S1 Molotov)
 *  - Non-blocking Spawn / Aaahh!! flash card
 *  - Mid-game Survivor Death cut-in
 *  - Zone pop text & pulse rings
 */

import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';
import { DANGER_ZH, ZOMBIE_ZH, getCardNameZh } from './SkillDictionary.js';

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

export class VfxController {
  constructor({
    leftStageEl,
    diceStageEl,
    spawnFlashEl,
    searchCardEl = null,
    deathCutinEl = null,
    mapRenderer,
  }) {
    this.leftStageEl = leftStageEl;
    this.diceStageEl = diceStageEl;
    this.spawnFlashEl = spawnFlashEl;
    this.searchCardEl = searchCardEl;
    this.deathCutinEl = deathCutinEl;
    this.mapRenderer = mapRenderer;
    this.speedMultiplier = 1;
    this._queue = Promise.resolve();
    this._activeSkipFns = [];
  }

  _removeSkipFn(fn) {
    const idx = this._activeSkipFns.indexOf(fn);
    if (idx !== -1) this._activeSkipFns.splice(idx, 1);
  }

  setSpeedMultiplier(mult) {
    this.speedMultiplier = Math.max(0.5, Number(mult) || 1);
    this.mapRenderer?.setSlideDurationMs(this.getSlideMs());
  }

  getSlideMs() {
    return Math.round(260 / this.speedMultiplier);
  }

  getSpawnFlashMs() {
    return Math.round(1250 / this.speedMultiplier);
  }

  getDiceHoldMs() {
    return Math.round(1100 / this.speedMultiplier);
  }

  getDeathCutinMs() {
    return Math.round(1400 / this.speedMultiplier);
  }

  enqueue(taskFn) {
    this._queue = this._queue.then(() => taskFn()).catch((err) => {
      console.warn('[VfxController] Non-fatal VFX error:', err);
    });
    return this._queue;
  }

  skipCurrentOverlay() {
    const fns = this._activeSkipFns.splice(0);
    for (const fn of fns) {
      try {
        fn();
      } catch {
        // ignore skip error
      }
    }
  }

  clearAll() {
    this.skipCurrentOverlay();
    if (this.diceStageEl) {
      this.diceStageEl.innerHTML = '';
      this.diceStageEl.hidden = true;
    }
    if (this.spawnFlashEl) {
      this.spawnFlashEl.innerHTML = '';
      this.spawnFlashEl.hidden = true;
    }
    if (this.searchCardEl) {
      this.searchCardEl.innerHTML = '';
      this.searchCardEl.hidden = true;
    }
    if (this.deathCutinEl) {
      this.deathCutinEl.innerHTML = '';
      this.deathCutinEl.hidden = true;
    }
  }

  triggerScreenShake() {
    if (!this.leftStageEl) return;
    this.leftStageEl.classList.remove('is-shaking');
    void this.leftStageEl.offsetWidth;
    this.leftStageEl.classList.add('is-shaking');
    setTimeout(() => this.leftStageEl?.classList.remove('is-shaking'), 360);
  }

  spawnZonePopText(zoneId, text, variant = 'hit') {
    const vfxLayer = this.mapRenderer?.getVfxLayer?.();
    const pt = this.mapRenderer?.getLastSnapMeta?.()?.zoneCenters?.get(zoneId);
    if (!vfxLayer || !pt) return;
    const pop = el('div', `vfx-pop-text is-${variant}`, text);
    pop.style.left = `${pt.x}px`;
    pop.style.top = `${pt.y - 20}px`;
    vfxLayer.appendChild(pop);
    setTimeout(() => pop.remove(), Math.round(950 / this.speedMultiplier));
  }

  playZonePulse(zoneId, variant = 'spawn') {
    const vfxLayer = this.mapRenderer?.getVfxLayer?.();
    const pt = this.mapRenderer?.getLastSnapMeta?.()?.zoneCenters?.get(zoneId);
    if (!vfxLayer || !pt) return;
    const ring = el('div', `vfx-zone-pulse is-${variant}`);
    ring.style.left = `${pt.x}px`;
    ring.style.top = `${pt.y}px`;
    vfxLayer.appendChild(ring);
    setTimeout(() => ring.remove(), Math.round(700 / this.speedMultiplier));
  }

  showDiceRoll(payload) {
    if (!this.diceStageEl || !payload) return Promise.resolve();
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          const rolls = Array.isArray(payload.rolls) ? payload.rolls : [];
          const accuracy = payload.accuracy ?? 4;
          const hits = payload.hits ?? rolls.filter((val) => val >= accuracy).length;
          const weaponNames = (payload.weapon_ids || []).map((w) => getCardNameZh(w));
          const card = el('div', 'dice-stage-card');
          const header = el('div', 'dice-stage-header');
          header.append(
            el('span', 'dice-weapon-label', weaponNames.length > 0 ? weaponNames.join('＋') : '戰鬥擲骰'),
            el('span', 'dice-meta-label', `${accuracy}+ · 命中 ${hits}/${rolls.length}`)
          );
          const tray = el('div', 'dice-tray');
          for (const val of rolls) {
            const die = el('span', `dice-pip ${val >= accuracy ? 'is-hit' : 'is-miss'}`, String(val));
            tray.appendChild(die);
          }

          const killedTypes = Array.isArray(payload.killed_types) ? payload.killed_types : [];
          let summaryText = '';
          if (killedTypes.length > 0) {
            const counts = new Map();
            for (const t of killedTypes) {
              const key = String(t || 'walker').toLowerCase();
              counts.set(key, (counts.get(key) || 0) + 1);
            }
            const parts = Array.from(counts.entries()).map(
              ([t, n]) => `${ZOMBIE_ZH[t] || '喪屍'} ×${n}`
            );
            summaryText = `擊殺：${parts.join('、')}`;
          } else if (hits > 0) {
            summaryText = `命中 ${hits} 次`;
          } else {
            summaryText = '全部未命中';
          }

          card.append(
            header,
            tray,
            el('div', 'dice-result-summary', summaryText),
            el('div', 'vfx-click-continue-hint', '點擊任意處繼續')
          );

          let finished = false;
          const onBackdropClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const onCardClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const finish = () => {
            if (finished) return;
            finished = true;
            this._removeSkipFn(finish);
            this.diceStageEl?.removeEventListener('click', onBackdropClick);
            card.removeEventListener('click', onCardClick);
            if (this.diceStageEl) {
              this.diceStageEl.hidden = true;
              this.diceStageEl.innerHTML = '';
            }
            resolve();
          };

          card.addEventListener('click', onCardClick);
          this.diceStageEl.addEventListener('click', onBackdropClick);
          this.diceStageEl.innerHTML = '';
          this.diceStageEl.appendChild(card);
          this.diceStageEl.hidden = false;
          this._activeSkipFns.push(finish);
        })
    );
  }

  showSearchCardOverlay({
    cardId = null,
    cardNameZh = '',
    title = '搜索獲得',
    summaryText = '',
    isTrap = false,
  } = {}) {
    if (!this.searchCardEl) return Promise.resolve();
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          const displayName = cardNameZh || (cardId ? getCardNameZh(cardId) : '');
          const box = el('div', `search-draw-card${isTrap ? ' is-trap' : ''}`);
          const head = el('div', 'search-draw-head');
          head.appendChild(el('span', 'search-draw-title', title));
          box.appendChild(head);

          if (cardId) {
            const img = el('img', 'search-draw-img');
            img.alt = displayName || title;
            applyImageAsset(img, AssetRegistry.getCardAsset(cardId, displayName || title));
            box.appendChild(img);
          }

          const bodyText =
            summaryText || (displayName ? `搜索獲得：${displayName}` : '未發現可用裝備');
          box.append(
            el('div', 'search-draw-body', bodyText),
            el('div', 'vfx-click-continue-hint', '點擊任意處繼續')
          );

          let finished = false;
          const onBackdropClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const onCardClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const finish = () => {
            if (finished) return;
            finished = true;
            this._removeSkipFn(finish);
            this.searchCardEl?.removeEventListener('click', onBackdropClick);
            box.removeEventListener('click', onCardClick);
            if (this.searchCardEl) {
              this.searchCardEl.hidden = true;
              this.searchCardEl.innerHTML = '';
            }
            resolve();
          };

          box.addEventListener('click', onCardClick);
          this.searchCardEl.addEventListener('click', onBackdropClick);
          this.searchCardEl.innerHTML = '';
          this.searchCardEl.appendChild(box);
          this.searchCardEl.hidden = false;
          this._activeSkipFns.push(finish);
        })
    );
  }

  playDragonFireExplosion(zoneId, killsCount = 0) {
    this.triggerScreenShake();
    this.playZonePulse(zoneId, 'dragon-fire');
    const vfxLayer = this.mapRenderer?.getVfxLayer?.();
    const zoneEl = this.mapRenderer?.zonesLayer?.querySelector?.(`[data-zone-id="${zoneId}"]`);
    if (vfxLayer && zoneEl) {
      const burst = el('div', 'vfx-dragon-fire-zone');
      burst.style.left = zoneEl.style.left;
      burst.style.top = zoneEl.style.top;
      burst.style.width = zoneEl.style.width;
      burst.style.height = zoneEl.style.height;
      vfxLayer.appendChild(burst);
      setTimeout(() => burst.remove(), Math.round(1100 / this.speedMultiplier));
    }
    this.spawnZonePopText(zoneId, `🔥 龍火爆燃（擊殺 ${killsCount}）`, 'fire');
    return Promise.resolve();
  }

  playProjectileTrail(fromZoneId, toZoneId, variant = 'arrow') {
    const vfxLayer = this.mapRenderer?.getVfxLayer?.();
    const centers = this.mapRenderer?.getLastSnapMeta?.()?.zoneCenters;
    if (!vfxLayer || !centers) return Promise.resolve();
    const a = centers.get(fromZoneId);
    const b = centers.get(toZoneId);
    if (!a || !b || fromZoneId === toZoneId) return Promise.resolve();
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const line = el('div', `vfx-projectile-trail is-${variant}`);
    line.style.left = `${a.x}px`;
    line.style.top = `${a.y}px`;
    line.style.width = `${Math.max(16, dist)}px`;
    line.style.transform = `rotate(${angle}deg)`;
    vfxLayer.appendChild(line);
    setTimeout(() => line.remove(), Math.round(450 / this.speedMultiplier));
    return Promise.resolve();
  }

  playSpellAura(zoneId, spellId = 'healing') {
    const key = String(spellId || 'healing').toLowerCase();
    const labels = {
      healing: '✨ 治癒 +1 生命',
      invisibility: '👻 隱身',
      repulse: '💨 擊退',
      speed: '⚡ 加速',
    };
    this.playZonePulse(zoneId, `spell-${key}`);
    this.spawnZonePopText(zoneId, labels[key] || '✨ 附魔法術', key === 'healing' ? 'heal' : 'hit');
    return Promise.resolve();
  }

  playArmorBlockFlash(zoneId, blockedCount = 1) {
    this.playZonePulse(zoneId, 'armor-block');
    this.spawnZonePopText(zoneId, `🛡 護甲抵銷 ×${blockedCount}`, 'shield');
    return Promise.resolve();
  }

  playLevelUpRadiance(zoneId, tier = 'YELLOW') {
    const tKey = String(tier || 'YELLOW').toLowerCase();
    const tierZh = DANGER_ZH[tKey] || '黃';
    this.playZonePulse(zoneId, 'level-up');
    this.spawnZonePopText(zoneId, `★ 升級 · ${tierZh}級`, 'level');
    return Promise.resolve();
  }

  showSpawnFlashCard({
    title = '喪屍生成',
    cardId = null,
    dangerLevel = 'BLUE',
    zoneId = null,
    text = '',
    summaryText = '',
    popText = '',
    isCrisis = false,
    onReveal = null,
  } = {}) {
    if (!this.spawnFlashEl) {
      onReveal?.();
      return Promise.resolve();
    }
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          if (zoneId) this.mapRenderer?.panToZone?.(zoneId);

          const levelKey = String(dangerLevel || 'BLUE').toLowerCase();
          const levelZh = DANGER_ZH[levelKey] || '藍';
          const bodyText = summaryText || text || '';

          const box = el('div', `spawn-flash-card${isCrisis ? ' is-crisis' : ''}`);
          const head = el('div', 'spawn-flash-head');
          head.append(
            el('span', 'spawn-flash-title', title),
            el('span', `danger-badge danger-${levelKey}`, levelZh)
          );
          box.appendChild(head);
          if (cardId) {
            const img = el('img', 'spawn-flash-img');
            img.alt = title;
            applyImageAsset(img, AssetRegistry.getCardAsset(cardId, title));
            box.appendChild(img);
          }
          if (bodyText) {
            box.appendChild(el('div', 'spawn-flash-body', bodyText));
          }
          box.appendChild(el('div', 'vfx-click-continue-hint', '點擊任意處繼續'));

          let revealed = false;
          let finished = false;
          const doReveal = () => {
            if (revealed) return;
            revealed = true;
            try {
              onReveal?.();
            } catch {
              // non-fatal reveal error
            }
            if (zoneId) {
              this.playZonePulse(zoneId, isCrisis ? 'dragon-fire' : 'spawn');
              if (popText) {
                this.spawnZonePopText(zoneId, popText, isCrisis ? 'fire' : 'spawn');
              }
            }
          };

          const onBackdropClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const onCardClick = (ev) => {
            ev.stopPropagation();
            finish();
          };
          const finish = () => {
            if (finished) return;
            finished = true;
            this._removeSkipFn(finish);
            clearTimeout(revealTimer);
            this.spawnFlashEl?.removeEventListener('click', onBackdropClick);
            box.removeEventListener('click', onCardClick);
            doReveal();
            if (this.spawnFlashEl) {
              this.spawnFlashEl.hidden = true;
              this.spawnFlashEl.innerHTML = '';
            }
            resolve();
          };

          box.addEventListener('click', onCardClick);
          this.spawnFlashEl.addEventListener('click', onBackdropClick);
          this.spawnFlashEl.innerHTML = '';
          this.spawnFlashEl.appendChild(box);
          this.spawnFlashEl.hidden = false;

          const revealDelay = Math.round(220 / this.speedMultiplier);
          const revealTimer = setTimeout(doReveal, revealDelay);
          this._activeSkipFns.push(finish);
        })
    );
  }

  showSurvivorDeathCutin(survivorName = '倖存者') {
    if (!this.deathCutinEl) return Promise.resolve();
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          this.deathCutinEl.innerHTML = '';
          const card = el('div', 'death-cutin-card');
          card.append(
            el('div', 'death-cutin-kicker', '倖存者陣亡'),
            el('div', 'death-cutin-name', survivorName)
          );
          this.deathCutinEl.appendChild(card);
          this.deathCutinEl.hidden = false;

          const finish = () => {
            clearTimeout(timer);
            if (this.deathCutinEl) {
              this.deathCutinEl.hidden = true;
              this.deathCutinEl.innerHTML = '';
            }
            resolve();
          };
          const timer = setTimeout(finish, this.getDeathCutinMs());
          this._activeSkipFns.push(finish);
        })
    );
  }
}

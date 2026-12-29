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

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

export class VfxController {
  constructor({ leftStageEl, diceStageEl, spawnFlashEl, deathCutinEl = null, mapRenderer }) {
    this.leftStageEl = leftStageEl;
    this.diceStageEl = diceStageEl;
    this.spawnFlashEl = spawnFlashEl;
    this.deathCutinEl = deathCutinEl;
    this.mapRenderer = mapRenderer;
    this.speedMultiplier = 1;
    this._queue = Promise.resolve();
    this._activeSkipFns = [];
  }

  setSpeedMultiplier(mult) {
    this.speedMultiplier = Math.max(0.5, Number(mult) || 1);
    this.mapRenderer?.setSlideDurationMs(this.getSlideMs());
  }

  getSlideMs() {
    return Math.round(260 / this.speedMultiplier);
  }

  getSpawnFlashMs() {
    return Math.round(1150 / this.speedMultiplier);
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
          const rolls = payload.rolls || [];
          const accuracy = payload.accuracy ?? 4;
          const card = el('div', 'dice-stage-card');
          const header = el('div', 'dice-stage-header');
          header.append(
            el('span', 'dice-weapon-label', (payload.weapon_ids || ['ATTACK']).join(' + ').toUpperCase()),
            el('span', 'dice-meta-label', `${accuracy}+ · ${payload.hits ?? 0} HIT`)
          );
          const tray = el('div', 'dice-tray');
          for (const val of rolls) {
            const die = el('span', `dice-pip ${val >= accuracy ? 'is-hit' : 'is-miss'}`, String(val));
            tray.appendChild(die);
          }
          card.append(header, tray);
          this.diceStageEl.innerHTML = '';
          this.diceStageEl.appendChild(card);
          this.diceStageEl.hidden = false;

          const finish = () => {
            clearTimeout(timer);
            if (this.diceStageEl) {
              this.diceStageEl.hidden = true;
              this.diceStageEl.innerHTML = '';
            }
            resolve();
          };
          const timer = setTimeout(finish, this.getDiceHoldMs());
          this._activeSkipFns.push(finish);
        })
    );
  }

  playDragonFireExplosion(zoneId, killsCount = 0) {
    this.triggerScreenShake();
    this.playZonePulse(zoneId, 'dragon-fire');
    this.spawnZonePopText(zoneId, `🔥 DRAGON FIRE (${killsCount} KILLS)`, 'fire');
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
      healing: '✨ HEALING +1 HP',
      invisibility: '👻 INVISIBILITY',
      repulse: '💨 REPULSE!',
      speed: '⚡ SPEED!',
    };
    this.playZonePulse(zoneId, `spell-${key}`);
    this.spawnZonePopText(zoneId, labels[key] || `✨ ${key.toUpperCase()}`, key === 'healing' ? 'heal' : 'hit');
    return Promise.resolve();
  }

  playArmorBlockFlash(zoneId, blockedCount = 1) {
    this.playZonePulse(zoneId, 'armor-block');
    this.spawnZonePopText(zoneId, `🛡 ARMOR BLOCK ×${blockedCount}`, 'shield');
    return Promise.resolve();
  }

  playLevelUpRadiance(zoneId, tier = 'YELLOW') {
    this.playZonePulse(zoneId, 'level-up');
    this.spawnZonePopText(zoneId, `★ LEVEL UP · ${String(tier).toUpperCase()}!`, 'level');
    return Promise.resolve();
  }

  showSpawnFlashCard({ title = 'ZOMBIE SPAWN', cardId = null, dangerLevel = 'BLUE', text = '' } = {}) {
    if (!this.spawnFlashEl) return Promise.resolve();
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          const box = el('div', 'spawn-flash-card');
          const head = el('div', 'spawn-flash-head');
          head.append(
            el('span', 'spawn-flash-title', title),
            el('span', `danger-badge danger-${String(dangerLevel).toLowerCase()}`, String(dangerLevel).toUpperCase())
          );
          box.appendChild(head);
          if (cardId) {
            const img = el('img', 'spawn-flash-img');
            img.alt = title;
            applyImageAsset(img, AssetRegistry.getCardAsset(cardId, title));
            box.appendChild(img);
          }
          if (text) {
            box.appendChild(el('div', 'spawn-flash-body', text));
          }
          this.spawnFlashEl.innerHTML = '';
          this.spawnFlashEl.appendChild(box);
          this.spawnFlashEl.hidden = false;

          const finish = () => {
            clearTimeout(timer);
            if (this.spawnFlashEl) {
              this.spawnFlashEl.hidden = true;
              this.spawnFlashEl.innerHTML = '';
            }
            resolve();
          };
          const timer = setTimeout(finish, this.getSpawnFlashMs());
          this._activeSkipFns.push(finish);
        })
    );
  }

  showSurvivorDeathCutin(survivorName = 'SURVIVOR') {
    if (!this.deathCutinEl) return Promise.resolve();
    return this.enqueue(
      () =>
        new Promise((resolve) => {
          this.deathCutinEl.innerHTML = '';
          const card = el('div', 'death-cutin-card');
          card.append(
            el('div', 'death-cutin-kicker', 'SURVIVOR FALLEN'),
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

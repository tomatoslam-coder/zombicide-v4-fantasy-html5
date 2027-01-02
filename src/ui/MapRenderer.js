/**
 * Zombicide: Black Plague (V4 Fantasy) — 2.5D Interactive Board Renderer (M2-1)
 *
 * Strictly Dumb UI View Layer:
 *  - Preserves S1 2.5D oblique camera (tilt, pan, zoom, 90° rotation, fitToStage).
 *  - Preserves 5-to-1 Zombie Token Grouping (every 5 zombies merge into 1 Big Token with ×5 badge).
 *  - Zero S1 vehicle/car rendering.
 *  - Renders Fantasy map layers: 18 rotated Black Plague tiles, Yellow/Violet Vaults,
 *    Blue/Green locked doors & Vault doors, Necromancer standees & spawn tokens,
 *    Dragon Bile / Dragon Fire markers, Colored Objectives, and Noise tokens.
 *  - Uses AssetRegistry unified anti-crash API (getTileAsset, getSurvivorAsset, getZombieAsset, getTokenAsset).
 */

import { AssetRegistry, applyImageAsset } from './AssetRegistry.js';

const TILE_PX = 360;
const BIG_TOKEN_GROUP_SIZE = 5;
const DEFAULT_TILT_DEG = 28;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

/**
 * Pure helper: compute 5-to-1 token grouping for any zombie type count.
 * Exported for unit & smoke testing.
 * @param {number} count
 * @returns {{ bigCount: number, smallCount: number }}
 */
export function computeFiveToOneGroups(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return {
    bigCount: Math.floor(n / BIG_TOKEN_GROUP_SIZE),
    smallCount: n % BIG_TOKEN_GROUP_SIZE,
  };
}

function _rayBoxExitPoint(rect, dx, dy) {
  const halfW = Math.max(1, (rect.x2 - rect.x) / 2);
  const halfH = Math.max(1, (rect.y2 - rect.y) / 2);
  const tx = Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  if (!Number.isFinite(t)) {
    return { x: rect.cx, y: rect.cy };
  }
  return {
    x: rect.cx + dx * t,
    y: rect.cy + dy * t,
  };
}

/**
 * Pure helper: compute visual door coordinates along the shared wall between
 * zone_a and zone_b (or clamped inside host room for VAULT_DOOR).
 * Falls back to ray-box boundary intersection midpoint rather than raw center averaging.
 * @param {object} door
 * @param {Map<string, { x: number, y: number, w: number, h: number, x2: number, y2: number, cx: number, cy: number }>} zoneRects
 * @returns {{ x: number, y: number, orientation: 'horizontal' | 'vertical' | 'vault' | 'boundary' } | null}
 */
export function computeDoorRenderPosition(door, zoneRects) {
  if (!door || !zoneRects) return null;
  const rectA = zoneRects.get(door.zone_a);
  const rectB = zoneRects.get(door.zone_b);
  const isVault = door.edge_type === 'VAULT_DOOR';

  if (isVault) {
    const hostRect = door.zone_a?.startsWith('vault:') ? rectB : rectA;
    if (!hostRect) return null;
    const x = hostRect.w < 40
      ? hostRect.x + hostRect.w / 2
      : clamp(hostRect.cx, hostRect.x + 20, hostRect.x2 - 20);
    const y = hostRect.h < 40
      ? hostRect.y + hostRect.h / 2
      : clamp(hostRect.y + Math.min(26, hostRect.h * 0.25), hostRect.y + 20, hostRect.y2 - 20);
    return { x, y, orientation: 'vault' };
  }

  if (!rectA || !rectB) return null;

  const ovX1 = Math.max(rectA.x, rectB.x);
  const ovX2 = Math.min(rectA.x2, rectB.x2);
  const overlapX = ovX2 - ovX1;
  const gapY = Math.max(rectB.y - rectA.y2, rectA.y - rectB.y2);
  const hValid = overlapX > 6 && gapY >= -24 && gapY <= 80;

  const ovY1 = Math.max(rectA.y, rectB.y);
  const ovY2 = Math.min(rectA.y2, rectB.y2);
  const overlapY = ovY2 - ovY1;
  const gapX = Math.max(rectB.x - rectA.x2, rectA.x - rectB.x2);
  const vValid = overlapY > 6 && gapX >= -24 && gapX <= 80;

  if (hValid && (!vValid || overlapX >= overlapY)) {
    const x = (ovX1 + ovX2) / 2;
    const y = rectA.cy <= rectB.cy
      ? (rectA.y2 + rectB.y) / 2
      : (rectB.y2 + rectA.y) / 2;
    return { x, y, orientation: 'horizontal' };
  }

  if (vValid) {
    const x = rectA.cx <= rectB.cx
      ? (rectA.x2 + rectB.x) / 2
      : (rectB.x2 + rectA.x) / 2;
    const y = (ovY1 + ovY2) / 2;
    return { x, y, orientation: 'vertical' };
  }

  const dx = rectB.cx - rectA.cx;
  const dy = rectB.cy - rectA.cy;
  const exitA = _rayBoxExitPoint(rectA, dx, dy);
  const exitB = _rayBoxExitPoint(rectB, -dx, -dy);
  return {
    x: (exitA.x + exitB.x) / 2,
    y: (exitA.y + exitB.y) / 2,
    orientation: 'boundary',
  };
}


export class MapRenderer {
  constructor({
    viewportEl,
    worldEl,
    tilesLayerEl,
    overlayEl,
    zoomReadoutEl = null,
    onZoneClick = null,
    onDoorClick = null,
    onSurvivorClick = null,
    onSpawnTokenClick = null,
    onCameraChange = null,
  }) {
    this.viewportEl = viewportEl;
    this.worldEl = worldEl;
    this.tilesLayerEl = tilesLayerEl;
    this.overlayEl = overlayEl;
    this.zoomReadoutEl = zoomReadoutEl;
    this.onZoneClick = onZoneClick;
    this.onDoorClick = onDoorClick;
    this.onSurvivorClick = onSurvivorClick;
    this.onSpawnTokenClick = onSpawnTokenClick;
    this.onCameraChange = onCameraChange;

    this.boardWidth = TILE_PX * 2;
    this.boardHeight = TILE_PX * 2;
    this.camera = {
      panX: 0,
      panY: 0,
      zoom: 1,
      rotationDeg: 0,
      tiltEnabled: true,
    };
    this.slideDurationMs = 280;
    this._lastTileSig = '';
    this._survivorNodes = new Map();
    this._zombieNodes = new Map();
    this._suppressedZombieIds = new Set();
    this._skipNextSlide = true;
    this._lastSnapMeta = {
      zoneCenters: new Map(),
      tilePx: TILE_PX,
    };
    this._drag = null;
    this._suppressZoneClickUntil = 0;

    this._ensureLayers();
    this._bindInteractions();
  }

  _ensureLayers() {
    if (!this.overlayEl) return;
    this.overlayEl.innerHTML = '';
    this.zonesLayer = el('div', 'map-layer map-zones-layer');
    this.doorsLayer = el('div', 'map-layer map-doors-layer');
    this.tokensLayer = el('div', 'map-layer map-tokens-layer');
    this.actorsLayer = el('div', 'map-layer map-actors-layer');
    this.zombiesLayer = el('div', 'map-layer map-zombies-layer');
    this.survivorsLayer = el('div', 'map-layer map-survivors-layer');
    this.actorsLayer.append(this.zombiesLayer, this.survivorsLayer);
    this.vfxLayer = el('div', 'map-layer map-vfx-layer');
    this.overlayEl.append(
      this.zonesLayer,
      this.doorsLayer,
      this.tokensLayer,
      this.actorsLayer,
      this.vfxLayer
    );
  }

  getVfxLayer() {
    return this.vfxLayer;
  }

  getLastSnapMeta() {
    return this._lastSnapMeta;
  }

  setSlideDurationMs(ms) {
    this.slideDurationMs = Math.max(40, Number(ms) || 280);
    if (this.worldEl) {
      this.worldEl.style.setProperty('--slide-ms', `${this.slideDurationMs}ms`);
    }
  }

  resetPointerState() {
    if (this._activePointers) {
      for (const pid of this._activePointers.keys()) {
        try {
          this.viewportEl?.releasePointerCapture?.(pid);
        } catch {
          // ignore release error
        }
      }
      this._activePointers.clear();
    }
    this._pinch = null;
    this._drag = null;
  }

  _bindInteractions() {
    if (!this.viewportEl) return;

    const DRAG_THRESHOLD_PX = 8;
    const PINCH_MIN_START_DIST = 32;
    const PINCH_DEADZONE_PX = 6;
    const PINCH_MAX_STEP_RATIO = 1.6;
    const STALE_POINTER_MS = 8000;

    this.viewportEl.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.12 : 0.89;
        this.zoomBy(factor, ev.clientX, ev.clientY);
      },
      { passive: false }
    );

    // Suppress accidental clicks on zones/doors/standees right after a drag (>8px) or pinch
    this.viewportEl.addEventListener(
      'click',
      (ev) => {
        if (Date.now() < (this._suppressZoneClickUntil || 0)) {
          ev.stopPropagation();
          ev.preventDefault();
        }
      },
      true
    );

    this._activePointers = new Map();
    this._pinch = null;

    const initPinchFromActive = () => {
      const pts = [...this._activePointers.values()];
      if (pts.length < 2) {
        this._pinch = null;
        return;
      }
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = this.viewportEl.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      this._pinch = {
        startDist: dist,
        lastDist: dist,
        engaged: false,
        origZoom: this.camera.zoom,
        origCenterX: this.camera.panX + this.boardWidth / 2,
        origCenterY: this.camera.panY + this.boardHeight / 2,
        startMidX: midX,
        startMidY: midY,
      };
    };

    this.viewportEl.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const now = Date.now();
      // Prune orphaned pointers left behind by interrupted OS gestures
      for (const [pid, pt] of this._activePointers.entries()) {
        if (now - (pt.ts || 0) > STALE_POINTER_MS) {
          this._activePointers.delete(pid);
        }
      }
      if (ev.pointerType === 'mouse' && ev.isPrimary && this._activePointers.size > 0) {
        this._activePointers.clear();
        this._pinch = null;
      }

      this._activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, ts: now });

      if (this._activePointers.size === 1) {
        this._pinch = null;
        this._drag = {
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          origPanX: this.camera.panX,
          origPanY: this.camera.panY,
          moved: false,
          captured: false,
        };
      } else if (this._activePointers.size === 2) {
        this._drag = null;
        this._suppressZoneClickUntil = now + 350;
        for (const pid of this._activePointers.keys()) {
          try {
            this.viewportEl.setPointerCapture?.(pid);
          } catch {
            // ignore capture error
          }
        }
        initPinchFromActive();
      } else {
        // 3+ touches: reset pinch to avoid erratic jump
        this._drag = null;
        this._pinch = null;
      }
    });

    this.viewportEl.addEventListener('pointermove', (ev) => {
      if (!this._activePointers.has(ev.pointerId)) return;
      const now = Date.now();
      this._activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, ts: now });

      if (this._activePointers.size === 2) {
        if (!this._pinch) {
          initPinchFromActive();
        }
        const pts = [...this._activePointers.values()];
        const rect = this.viewportEl.getBoundingClientRect();
        const curMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const curMidY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

        // Wait until fingers are at least PINCH_MIN_START_DIST apart before locking pinch baseline
        if (this._pinch.startDist < PINCH_MIN_START_DIST) {
          if (curDist >= PINCH_MIN_START_DIST) {
            this._pinch.startDist = curDist;
            this._pinch.lastDist = curDist;
            this._pinch.origZoom = this.camera.zoom;
            this._pinch.origCenterX = this.camera.panX + this.boardWidth / 2;
            this._pinch.origCenterY = this.camera.panY + this.boardHeight / 2;
            this._pinch.startMidX = curMidX;
            this._pinch.startMidY = curMidY;
          }
          return;
        }

        if (curDist < PINCH_MIN_START_DIST) return;

        // Deadzone threshold to prevent jitter / sudden zoom burst on touch start
        if (!this._pinch.engaged) {
          if (Math.abs(curDist - this._pinch.startDist) < PINCH_DEADZONE_PX) {
            return;
          }
          this._pinch.engaged = true;
          this._pinch.startDist = curDist;
          this._pinch.lastDist = curDist;
          this._pinch.origZoom = this.camera.zoom;
          this._pinch.origCenterX = this.camera.panX + this.boardWidth / 2;
          this._pinch.origCenterY = this.camera.panY + this.boardHeight / 2;
          this._pinch.startMidX = curMidX;
          this._pinch.startMidY = curMidY;
          return;
        }

        const stepRatio = curDist / Math.max(PINCH_MIN_START_DIST, this._pinch.lastDist || curDist);
        if (stepRatio > PINCH_MAX_STEP_RATIO || stepRatio < 1 / PINCH_MAX_STEP_RATIO) {
          // Guard against dropped-frame spike: re-anchor smoothly instead of exploding zoom
          this._pinch.startDist = curDist;
          this._pinch.lastDist = curDist;
          this._pinch.origZoom = this.camera.zoom;
          this._pinch.origCenterX = this.camera.panX + this.boardWidth / 2;
          this._pinch.origCenterY = this.camera.panY + this.boardHeight / 2;
          this._pinch.startMidX = curMidX;
          this._pinch.startMidY = curMidY;
          return;
        }
        this._pinch.lastDist = curDist;

        const rawRatio = curDist / this._pinch.startDist;
        const nextZoom = clamp(this._pinch.origZoom * rawRatio, 0.22, 2.4);
        const effRatio = nextZoom / this._pinch.origZoom;
        const nextCenterX = curMidX + (this._pinch.origCenterX - this._pinch.startMidX) * effRatio;
        const nextCenterY = curMidY + (this._pinch.origCenterY - this._pinch.startMidY) * effRatio;
        this.camera.zoom = nextZoom;
        this.camera.panX = nextCenterX - this.boardWidth / 2;
        this.camera.panY = nextCenterY - this.boardHeight / 2;
        this.applyTransform();
        return;
      }

      if (this._drag && ev.pointerId === this._drag.pointerId) {
        const dx = ev.clientX - this._drag.startX;
        const dy = ev.clientY - this._drag.startY;
        const dist = Math.hypot(dx, dy);
        if (!this._drag.moved && dist > DRAG_THRESHOLD_PX) {
          this._drag.moved = true;
          this._suppressZoneClickUntil = now + 350;
          if (!this._drag.captured) {
            this._drag.captured = true;
            try {
              this.viewportEl.setPointerCapture?.(ev.pointerId);
            } catch {
              // ignore capture error
            }
          }
        }
        if (this._drag.moved) {
          this._suppressZoneClickUntil = now + 350;
          this.camera.panX = this._drag.origPanX + dx;
          this.camera.panY = this._drag.origPanY + dy;
          this.applyTransform();
        }
      }
    });

    const endPointer = (ev) => {
      this._activePointers.delete(ev.pointerId);
      if (this._activePointers.size < 2) this._pinch = null;
      if (this._drag && ev.pointerId === this._drag.pointerId) {
        if (this._drag.moved) {
          this._suppressZoneClickUntil = Date.now() + 300;
        }
        if (this._drag.captured) {
          try {
            this.viewportEl.releasePointerCapture?.(ev.pointerId);
          } catch {
            // ignore release error
          }
        }
        this._drag = null;
      }
      if (this._activePointers.size === 1) {
        const [remId, pt] = [...this._activePointers.entries()][0];
        this._drag = {
          pointerId: remId,
          startX: pt.x,
          startY: pt.y,
          origPanX: this.camera.panX,
          origPanY: this.camera.panY,
          moved: true,
          captured: false,
        };
      }
    };
    this.viewportEl.addEventListener('pointerup', endPointer);
    this.viewportEl.addEventListener('pointercancel', endPointer);
    this.viewportEl.addEventListener('lostpointercapture', endPointer);

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('blur', () => this.resetPointerState());
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.resetPointerState();
      });
    }
  }

  _clampPan() {
    if (!this.viewportEl) return;
    const rect = this.viewportEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rotQuarter = Math.abs((this.camera.rotationDeg / 90) % 2) === 1;
    const effW = (rotQuarter ? this.boardHeight : this.boardWidth) * this.camera.zoom;
    const effH = (rotQuarter ? this.boardWidth : this.boardHeight) * this.camera.zoom;
    const marginX = Math.max(100, rect.width * 0.2);
    const marginY = Math.max(80, rect.height * 0.2);
    const centerX = this.camera.panX + this.boardWidth / 2;
    const centerY = this.camera.panY + this.boardHeight / 2;
    const minCX = marginX - effW / 2;
    const maxCX = rect.width - marginX + effW / 2;
    const minCY = marginY - effH / 2;
    const maxCY = rect.height - marginY + effH / 2;
    this.camera.panX = clamp(centerX, Math.min(minCX, maxCX), Math.max(minCX, maxCX)) - this.boardWidth / 2;
    this.camera.panY = clamp(centerY, Math.min(minCY, maxCY), Math.max(minCY, maxCY)) - this.boardHeight / 2;
  }

  applyTransform() {
    if (!this.worldEl) return;
    this._clampPan();
    const { panX, panY, zoom, rotationDeg, tiltEnabled } = this.camera;
    const tiltDeg = tiltEnabled ? DEFAULT_TILT_DEG : 0;
    this.worldEl.style.width = `${this.boardWidth}px`;
    this.worldEl.style.height = `${this.boardHeight}px`;
    this.worldEl.style.setProperty('--tilt-deg', `${tiltDeg}deg`);
    this.worldEl.style.setProperty('--rot-deg', `${rotationDeg}deg`);
    this.worldEl.style.setProperty('--slide-ms', `${this.slideDurationMs}ms`);
    this.worldEl.style.setProperty('--cam-inv-rot', `${-rotationDeg}deg`);
    this.worldEl.style.setProperty('--cam-tilt-inv', tiltEnabled ? `-${tiltDeg}deg` : '0deg');
    this.worldEl.style.transform =
      `translate(${panX}px, ${panY}px) ` +
      `rotateX(${tiltDeg}deg) rotateZ(${rotationDeg}deg) scale(${zoom})`;
    this.worldEl.classList.toggle('is-tilted', Boolean(tiltEnabled));
    if (this.zoomReadoutEl) {
      this.zoomReadoutEl.textContent = `${Math.round(zoom * 100)}%`;
    }
    this.onCameraChange?.({ ...this.camera });
  }

  fitToStage({ resetOrientation = false } = {}) {
    if (resetOrientation) {
      this.camera.rotationDeg = 0;
      this.camera.tiltEnabled = true;
      this._skipNextSlide = true;
    }
    if (!this.viewportEl) {
      this.applyTransform();
      return;
    }
    const rect = this.viewportEl.getBoundingClientRect();
    const stageW = Math.max(240, rect.width);
    const stageH = Math.max(200, rect.height);
    const padX = 56;
    const padY = 64;
    const rotQuarter = Math.abs((this.camera.rotationDeg / 90) % 2) === 1;
    const effW = rotQuarter ? this.boardHeight : this.boardWidth;
    const effH = rotQuarter ? this.boardWidth : this.boardHeight;

    const scale = clamp(
      Math.min((stageW - padX) / effW, (stageH - padY) / effH, 1.25),
      0.22,
      1.6
    );
    this.camera.zoom = scale;
    this.camera.panX = (stageW - this.boardWidth) / 2;
    this.camera.panY = (stageH - this.boardHeight) / 2;
    this.applyTransform();
  }

  zoomBy(factor, pivotClientX = null, pivotClientY = null) {
    const prevScale = this.camera.zoom;
    const nextScale = clamp(prevScale * factor, 0.22, 2.4);
    if (Math.abs(nextScale - prevScale) < 1e-6) return;

    if (this.viewportEl) {
      const rect = this.viewportEl.getBoundingClientRect();
      const mx = pivotClientX !== null ? pivotClientX - rect.left : rect.width / 2;
      const my = pivotClientY !== null ? pivotClientY - rect.top : rect.height / 2;
      const boardCenterX = this.camera.panX + this.boardWidth / 2;
      const boardCenterY = this.camera.panY + this.boardHeight / 2;
      const ratio = nextScale / prevScale;
      this.camera.panX += (mx - boardCenterX) * (1 - ratio);
      this.camera.panY += (my - boardCenterY) * (1 - ratio);
    }
    this.camera.zoom = nextScale;
    this.applyTransform();
  }

  rotateBy(deltaDeg) {
    this.camera.rotationDeg = (this.camera.rotationDeg + deltaDeg + 360) % 360;
    this.applyTransform();
  }

  toggleTilt() {
    this.camera.tiltEnabled = !this.camera.tiltEnabled;
    this.applyTransform();
    return this.camera.tiltEnabled;
  }

  resetView() {
    this.fitToStage({ resetOrientation: true });
  }

  panToZone(zoneId) {
    const pt = this._lastSnapMeta.zoneCenters.get(zoneId);
    if (!pt || !this.viewportEl) return;
    const rect = this.viewportEl.getBoundingClientRect();
    const curPos = this.getZoneClientPos(zoneId);
    const margin = 20;
    if (
      curPos &&
      curPos.x >= rect.left + margin &&
      curPos.x <= rect.right - margin &&
      curPos.y >= rect.top + margin &&
      curPos.y <= rect.bottom - margin
    ) {
      return;
    }
    const dx = pt.x - this.boardWidth / 2;
    const dy = pt.y - this.boardHeight / 2;
    const rad = (this.camera.rotationDeg * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    const tiltFactor = this.camera.tiltEnabled ? Math.cos((DEFAULT_TILT_DEG * Math.PI) / 180) : 1;

    this.worldEl?.classList.add('is-camera-panning');
    this.camera.panX = rect.width / 2 - this.boardWidth / 2 - rx * this.camera.zoom;
    this.camera.panY = rect.height / 2 - this.boardHeight / 2 - ry * this.camera.zoom * tiltFactor;
    this.applyTransform();
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.worldEl?.classList.remove('is-camera-panning');
      }, 360);
    }
  }

  getSurvivorClientPos(survivorId) {
    const node = this._survivorNodes.get(survivorId) || this.actorsLayer?.querySelector(`[data-survivor-id="${survivorId}"]`);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return { x, y, clientX: x, clientY: y };
  }

  getZoneClientPos(zoneId) {
    const node = this.zonesLayer?.querySelector(`[data-zone-id="${zoneId}"]`);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  _syncZombieNodeVisibility() {
    for (const node of this._zombieNodes.values()) {
      const members = (node.dataset.memberIds || '').split(',').filter(Boolean);
      const allSuppressed =
        members.length > 0 && members.every((id) => this._suppressedZombieIds.has(id));
      node.style.visibility = allSuppressed ? 'hidden' : '';
    }
  }

  suppressMovingZombie(zombieId) {
    if (!zombieId) return;
    this._suppressedZombieIds.add(zombieId);
    this._syncZombieNodeVisibility();
  }

  revealMovingZombie(zombieId) {
    if (!zombieId) return;
    this._suppressedZombieIds.delete(zombieId);
    this._syncZombieNodeVisibility();
  }

  suppressSpawningZombies(zombieIds = []) {
    for (const id of zombieIds) {
      if (!id) continue;
      this._suppressedZombieIds.add(id);
    }
    this._syncZombieNodeVisibility();
  }

  revealSpawningZombies(zombieIds = []) {
    for (const id of zombieIds) {
      if (!id) continue;
      this._suppressedZombieIds.delete(id);
    }
    this._syncZombieNodeVisibility();
  }

  async animateZombieSlideGhost(fromZoneId, toZoneId, zombieType = 'walker', stepMs = null) {
    const fromPt = this._lastSnapMeta?.zoneCenters?.get(fromZoneId);
    const toPt = this._lastSnapMeta?.zoneCenters?.get(toZoneId);
    if (!fromPt || !toPt || fromZoneId === toZoneId || !this.vfxLayer) return;

    const ms = Math.max(60, Number(stepMs) || this.slideDurationMs || 280);
    this.setSlideDurationMs(ms);

    const kind =
      zombieType === 'abomination'
        ? 'abomination'
        : zombieType === 'fatty' || zombieType === 'necromancer'
          ? 'big'
          : 'small';
    const haloClass =
      zombieType === 'abomination'
        ? 'halo-red-black'
        : zombieType === 'necromancer'
          ? 'halo-purple'
          : '';

    const ghost = el('div', `board-standee-anchor zombie-anchor zombie-kind-${kind} split-ghost no-slide-transition`);
    ghost.style.left = `${fromPt.x}px`;
    ghost.style.top = `${fromPt.y}px`;
    ghost.style.zIndex = '260';

    const base = el('div', `zombie-base-ring ${haloClass}`.trim());
    const bb = el('div', `standee-billboard zombie-billboard zombie-kind-${kind}`);
    const img = el('img', 'standee-img');
    img.alt = zombieType;
    applyImageAsset(img, AssetRegistry.getZombieAsset(zombieType));
    bb.appendChild(img);
    ghost.append(base, bb);

    this.vfxLayer.appendChild(ghost);
    void ghost.offsetWidth;
    ghost.classList.remove('no-slide-transition');
    ghost.style.left = `${toPt.x}px`;
    ghost.style.top = `${toPt.y}px`;

    await new Promise((r) => setTimeout(r, ms + 35));
    ghost.remove();
  }

  _ensureTiles(snap) {
    const placed = snap.placed_tiles || [];
    const cols = Math.max(1, snap.grid_size?.cols || 2);
    const rows = Math.max(1, snap.grid_size?.rows || 2);
    const hasVaults = Object.values(snap.zones || {}).some((z) => z.zone_type === 'VAULT');
    const vaultStripPx = hasVaults ? 170 : 0;

    this.boardWidth = cols * TILE_PX + vaultStripPx;
    this.boardHeight = rows * TILE_PX;

    const sig = `${snap.quest_id}:${cols}x${rows}:${placed.map((t) => `${t.tile_id}@${t.col},${t.row},${t.rotation_deg}`).join('|')}`;
    if (sig === this._lastTileSig) return;
    this._lastTileSig = sig;
    this._skipNextSlide = true;

    for (const node of this._survivorNodes.values()) node.remove();
    this._survivorNodes.clear();
    for (const node of this._zombieNodes.values()) node.remove();
    this._zombieNodes.clear();
    this._suppressedZombieIds.clear();

    if (!this.tilesLayerEl) return;
    this.tilesLayerEl.innerHTML = '';

    for (const tile of placed) {
      const wrap = el('div', 'board-tile');
      wrap.style.left = `${tile.col * TILE_PX}px`;
      wrap.style.top = `${tile.row * TILE_PX}px`;
      wrap.style.width = `${TILE_PX}px`;
      wrap.style.height = `${TILE_PX}px`;
      wrap.dataset.tileId = tile.tile_id;

      const img = el('img', 'board-tile-img');
      img.alt = `Tile ${tile.tile_id}`;
      img.draggable = false;
      img.style.transform = `rotate(${tile.rotation_deg || 0}deg)`;
      applyImageAsset(img, AssetRegistry.getTileAsset(tile.tile_id));

      const tag = el('span', 'board-tile-label', tile.tile_id);
      wrap.append(img, tag);
      this.tilesLayerEl.appendChild(wrap);
    }

    this.fitToStage({ resetOrientation: false });
  }

  _computeZoneRect(zone, cols, vaultIndex) {
    if (zone.zone_type === 'VAULT') {
      const x = cols * TILE_PX + 16;
      const y = 20 + vaultIndex * 165;
      return { x, y, w: 140, h: 140, x2: x + 140, y2: y + 140, cx: x + 70, cy: y + 70 };
    }
    const bb = Array.isArray(zone.bbox_local_rotated) ? zone.bbox_local_rotated : [0.1, 0.1, 0.9, 0.9];
    const col = zone.col ?? 0;
    const row = zone.row ?? 0;
    const x = (col + bb[0]) * TILE_PX;
    const y = (row + bb[1]) * TILE_PX;
    const w = Math.max(24, (bb[2] - bb[0]) * TILE_PX);
    const h = Math.max(24, (bb[3] - bb[1]) * TILE_PX);
    const cg = Array.isArray(zone.center_global) ? zone.center_global : [col + 0.5, row + 0.5];
    return { x, y, w, h, x2: x + w, y2: y + h, cx: cg[0] * TILE_PX, cy: cg[1] * TILE_PX };
  }

  render(snap, viewOptions = {}) {
    if (!snap || !this.overlayEl) return;
    this._ensureTiles(snap);

    const cols = Math.max(1, snap.grid_size?.cols || 2);
    const legalMoves = new Set(viewOptions.legalMoves || []);
    const combatTargets = new Set(viewOptions.combatTargets || []);
    const mapTargetZones = new Set(viewOptions.mapTargetZones || []);
    const mapSourceZones = new Set(viewOptions.mapSourceZones || []);
    const roomOrderNumbers = viewOptions.roomOrderNumbers instanceof Map ? viewOptions.roomOrderNumbers : null;
    const removableSpawnTokenIds = new Set(viewOptions.removableSpawnTokenIds || []);
    const targetableSurvivorIds = new Set(viewOptions.targetableSurvivorIds || []);
    const openableDoorIds = new Set(viewOptions.openableDoorIds || []);
    const selectedZoneId = viewOptions.selectedZoneId || null;
    const activeSurvivorId = snap.active_survivor_id || null;
    const inspectedSurvivorId = viewOptions.inspectedSurvivorId || activeSurvivorId;

    this.zonesLayer.innerHTML = '';
    this.doorsLayer.innerHTML = '';
    this.tokensLayer.innerHTML = '';

    const zoneCenters = new Map();
    const zoneRects = new Map();
    let vaultIdx = 0;

    // 1. Zones (Street, Building, Yellow/Violet Vault)
    for (const zone of Object.values(snap.zones || {})) {
      const rect = this._computeZoneRect(zone, cols, vaultIdx);
      if (zone.zone_type === 'VAULT') vaultIdx += 1;
      zoneCenters.set(zone.zone_id, { x: rect.cx, y: rect.cy });
      zoneRects.set(zone.zone_id, rect);

      const zoneEl = el('div', 'map-zone');
      zoneEl.dataset.zoneId = zone.zone_id;
      zoneEl.style.left = `${rect.x}px`;
      zoneEl.style.top = `${rect.y}px`;
      zoneEl.style.width = `${rect.w}px`;
      zoneEl.style.height = `${rect.h}px`;

      if (zone.zone_type === 'VAULT') {
        const vc = String(zone.vault_color || 'yellow').toLowerCase();
        zoneEl.classList.add('is-vault', `vault-${vc}`);
        const vImg = el('img', 'vault-floor-img');
        vImg.alt = vc === 'violet' || vc === 'purple' ? '紫密室' : '黃密室';
        applyImageAsset(vImg, AssetRegistry.getTokenAsset(vc === 'violet' || vc === 'purple' ? 'vault_purple' : 'vault_yellow'));
        zoneEl.appendChild(vImg);
        const vaultZh = vc === 'violet' || vc === 'purple' ? '紫密室' : '黃密室';
        const artCount = (zone.vault_artifacts || []).length;
        const itemCount = (zone.custom_contents || []).length;
        const vTitle = el(
          'span',
          'vault-zone-badge',
          `${vaultZh}（神器 ${artCount} · 物品 ${itemCount}）`
        );
        zoneEl.appendChild(vTitle);
      }
      if (legalMoves.has(zone.zone_id)) zoneEl.classList.add('is-legal-move');
      if (combatTargets.has(zone.zone_id)) zoneEl.classList.add('is-combat-target');
      if (mapTargetZones.has(zone.zone_id)) zoneEl.classList.add('is-map-target');
      if (mapSourceZones.has(zone.zone_id)) zoneEl.classList.add('is-map-source');
      if (selectedZoneId === zone.zone_id) zoneEl.classList.add('is-selected-zone');
      if (snap.loud_zone_id === zone.zone_id) zoneEl.classList.add('is-loud-zone');
      if (zone.has_dragon_bile) {
        zoneEl.classList.add('has-dragon-bile');
        zoneEl.appendChild(el('div', 'dragon-bile-floor'));
      }
      if (snap.exit_zone_id === zone.zone_id) {
        zoneEl.classList.add('is-exit-zone');
        zoneEl.appendChild(el('span', 'exit-zone-badge', 'EXIT 撤離'));
      }
      if (roomOrderNumbers && roomOrderNumbers.has(zone.zone_id)) {
        zoneEl.appendChild(el('span', 'room-order-badge', String(roomOrderNumbers.get(zone.zone_id))));
      }

      zoneEl.addEventListener('click', (ev) => {
        if (this._drag?.moved || Date.now() < (this._suppressZoneClickUntil || 0)) return;
        ev.stopPropagation();
        this.onZoneClick?.(zone.zone_id);
      });
      this.zonesLayer.appendChild(zoneEl);
    }

    this._lastSnapMeta = { zoneCenters, zoneRects, tilePx: TILE_PX };

    // 2. Doors (Standard, Blue/Green Locked Doors, Yellow/Violet Vault Doors — Aligned to Shared Walls)
    for (const door of Object.values(snap.doors || {})) {
      const doorPos = computeDoorRenderPosition(door, zoneRects);
      if (!doorPos) continue;
      const isVault = door.edge_type === 'VAULT_DOOR';
      const vaultZoneId = isVault
        ? (door.zone_a.startsWith('vault:') ? door.zone_a : door.zone_b)
        : null;
      const mx = doorPos.x;
      const my = doorPos.y;
      const vaultColor = isVault
        ? (door.zone_a.startsWith('vault:') ? door.zone_a.slice(6) : door.zone_b.slice(6))
        : null;

      if (isVault && vaultZoneId && zoneCenters.has(vaultZoneId)) {
        const vp = zoneCenters.get(vaultZoneId);
        const dx = vp.x - mx;
        const dy = vp.y - my;
        const dist = Math.hypot(dx, dy);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const link = el('div', `vault-link-line vault-${vaultColor || 'yellow'}`);
        link.style.left = `${mx}px`;
        link.style.top = `${my}px`;
        link.style.width = `${Math.max(12, dist)}px`;
        link.style.transform = `rotate(${angle}deg)`;
        this.doorsLayer.appendChild(link);
      }

      const btn = el('button', 'map-door-btn');
      btn.type = 'button';
      btn.dataset.doorId = door.door_id;
      btn.style.left = `${mx}px`;
      btn.style.top = `${my}px`;
      if (door.is_open) btn.classList.add('is-open');
      if (door.is_locked) btn.classList.add('is-locked');
      if (door.color_lock) btn.classList.add(`lock-${door.color_lock}`);
      if (isVault) btn.classList.add('is-vault-door', `vault-${vaultColor}`);
      if (openableDoorIds.has(door.door_id)) btn.classList.add('is-openable');

      const img = el('img', 'map-door-img');
      img.alt = door.door_id;
      applyImageAsset(
        img,
        AssetRegistry.getDoorAsset({
          isOpen: door.is_open,
          colorLock: door.color_lock,
          isVault,
          vaultColor,
        })
      );
      btn.appendChild(img);
      if (door.is_locked) {
        btn.appendChild(el('span', 'door-lock-pip', '🔒'));
      }
      const doorStateZh = door.is_open ? '已開啟' : door.is_locked ? '已上鎖' : '已關閉';
      btn.title = `${isVault ? '密室門' : '房門'}（${doorStateZh}）`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onDoorClick?.(door.door_id);
      });
      this.doorsLayer.appendChild(btn);
    }

    // 3. Zone Tokens (Start, Exit, Spawn/Necro Spawn, Objectives, Noise)
    const tokensByZone = new Map();
    const pushToken = (zoneId, tokenSpec) => {
      if (!zoneId || !zoneCenters.has(zoneId)) return;
      if (!tokensByZone.has(zoneId)) tokensByZone.set(zoneId, []);
      tokensByZone.get(zoneId).push(tokenSpec);
    };

    if (snap.player_start_zone_id) {
      pushToken(snap.player_start_zone_id, { kind: 'player_start', label: '起點' });
    }
    if (snap.exit_zone_id) {
      pushToken(snap.exit_zone_id, { kind: 'exit', label: '撤離點' });
    }
    for (const sp of snap.active_spawn_tokens || []) {
      const kind = sp.is_necromancer_token
        ? 'necromancer_spawn'
        : sp.color === 'green'
          ? 'green_spawn'
          : sp.color === 'blue'
            ? 'blue_spawn'
            : 'red_spawn';
      pushToken(sp.zone_id, {
        kind,
        tokenId: sp.token_id || sp.id || null,
        label: sp.is_active ? (sp.is_necromancer_token ? '死靈生怪點' : '生怪點') : '未啟用',
        inactive: !sp.is_active,
      });
    }
    for (const obj of Object.values(snap.objectives || {})) {
      if (obj.is_taken) continue;
      const color = obj.revealed_color || obj.face_up_color || 'red';
      pushToken(obj.zone_id, {
        kind: 'objective',
        color,
        label: obj.special_id === 'black_book' ? 'BOOK' : '目標',
      });
    }
    for (const zone of Object.values(snap.zones || {})) {
      if ((zone.noise_tokens || 0) > 0) {
        pushToken(zone.zone_id, { kind: 'noise', count: zone.noise_tokens, label: `噪音 ${zone.noise_tokens}` });
      }
    }

    for (const [zoneId, list] of tokensByZone.entries()) {
      const c = zoneCenters.get(zoneId);
      list.forEach((tk, idx) => {
        const offsetX = ((idx % 3) - 1) * 28;
        const offsetY = Math.floor(idx / 3) * 26 - 36;
        const isRemovable = Boolean(tk.tokenId && removableSpawnTokenIds.has(tk.tokenId));
        const node = el(
          'div',
          `map-token token-${tk.kind}${tk.inactive ? ' is-inactive' : ''}${isRemovable ? ' is-removable-spawn' : ''}`
        );
        node.style.left = `${c.x + offsetX}px`;
        node.style.top = `${c.y + offsetY}px`;
        if (tk.tokenId) node.dataset.spawnTokenId = tk.tokenId;
        if (isRemovable) {
          node.title = '點擊移除此生怪點';
          node.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.onSpawnTokenClick?.(tk.tokenId);
          });
        }
        const img = el('img', 'map-token-img');
        img.alt = tk.label || tk.kind;
        const asset =
          tk.kind === 'objective'
            ? AssetRegistry.getObjectiveAsset(tk.color)
            : AssetRegistry.getTokenAsset(tk.kind);
        applyImageAsset(img, asset);
        node.appendChild(img);
        if (tk.count && tk.count > 1) {
          node.appendChild(el('span', 'token-count-badge', `×${tk.count}`));
        } else if (tk.label === 'BOOK') {
          node.appendChild(el('span', 'token-count-badge', '密書'));
        }
        this.tokensLayer.appendChild(node);
      });
    }

    // 4. Actors (Survivors with Stable DOM Reuse & Slide Transitions + Zombies with 5-to-1 Grouping)
    const actorsByZone = new Map();
    const aliveSurvivorIds = new Set();
    for (const sv of Object.values(snap.survivors || {})) {
      if (!sv.is_alive || !sv.is_in_play || !sv.zone_id || !zoneCenters.has(sv.zone_id)) continue;
      aliveSurvivorIds.add(sv.id);
      if (!actorsByZone.has(sv.zone_id)) actorsByZone.set(sv.zone_id, { survivors: [], zombies: [] });
      actorsByZone.get(sv.zone_id).survivors.push(sv);
    }
    for (const z of Object.values(snap.zombies || {})) {
      if (!z.is_alive || !z.zone_id || !zoneCenters.has(z.zone_id)) continue;
      if (!actorsByZone.has(z.zone_id)) actorsByZone.set(z.zone_id, { survivors: [], zombies: [] });
      actorsByZone.get(z.zone_id).zombies.push(z);
    }

    // Prune dead / removed survivor DOM nodes
    for (const [svId, existingNode] of this._survivorNodes.entries()) {
      if (!aliveSurvivorIds.has(svId)) {
        existingNode.remove();
        this._survivorNodes.delete(svId);
      }
    }

    const skipSlideNow = this._skipNextSlide;
    const newlyCreatedNodes = [];
    const newlyCreatedZombieNodes = [];
    const activeZombieKeys = new Set();

    for (const [zoneId, group] of actorsByZone.entries()) {
      const c = zoneCenters.get(zoneId);

      // Survivors — S1 2.5D upright anchor + circular active base halo + smooth slide transitions
      const svCols = Math.min(3, Math.max(1, group.survivors.length));
      const svRows = Math.ceil(group.survivors.length / svCols);
      const svStepX = 52;
      const svStepY = 54;
      group.survivors.forEach((sv, idx) => {
        const col = idx % svCols;
        const row = Math.floor(idx / svCols);
        const sx = c.x + (col - (svCols - 1) / 2) * svStepX;
        const sy = c.y + (row - (svRows - 1) / 2) * svStepY;

        let anchor = this._survivorNodes.get(sv.id);
        let isNew = false;
        if (!anchor) {
          isNew = true;
          anchor = el('div', 'board-standee-anchor survivor-anchor survivor-standee no-slide-transition');
          anchor.dataset.survivorId = sv.id;

          const baseRing = el('div', 'survivor-base-ring');
          const billboard = el('button', 'standee-billboard survivor-billboard');
          billboard.type = 'button';
          const img = el('img', 'standee-img');
          img.alt = sv.name || sv.id;
          applyImageAsset(img, AssetRegistry.getSurvivorAsset(sv));
          const nameTag = el('span', 'standee-name-pill standee-label', sv.name || sv.id);
          const woundPip = el('span', 'standee-wound-pip');
          woundPip.hidden = true;
          billboard.append(img, nameTag, woundPip);
          billboard.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.onSurvivorClick?.(sv.id, { clientX: ev.clientX, clientY: ev.clientY });
          });

          anchor.append(baseRing, billboard);
          this._survivorNodes.set(sv.id, anchor);
          this.survivorsLayer.appendChild(anchor);
          newlyCreatedNodes.push(anchor);
        }

        if (skipSlideNow) {
          anchor.classList.add('no-slide-transition');
        }

        anchor.style.left = `${sx}px`;
        anchor.style.top = `${sy}px`;
        anchor.style.zIndex = String(sv.id === activeSurvivorId ? 800 + Math.round(sy) : 100 + Math.round(sy));
        const accent = AssetRegistry.getSurvivorAccentColor(sv.id);
        anchor.style.setProperty('--sv-accent', accent);
        anchor.style.setProperty('--survivor-accent', accent);

        const isActive = sv.id === activeSurvivorId;
        const isInspected = sv.id === inspectedSurvivorId;
        const isDone = Boolean(sv.has_activated_this_turn) && !isActive;

        anchor.classList.toggle('is-active', isActive);
        anchor.classList.toggle('is-inspected', isInspected);
        anchor.classList.toggle('is-done', isDone);
        anchor.classList.toggle('is-rotten', Boolean(sv.rotten_active));
        anchor.classList.toggle('is-targetable-survivor', targetableSurvivorIds.has(sv.id));

        const billboard = anchor.querySelector('.survivor-billboard');
        if (billboard) {
          billboard.classList.toggle('is-active', isActive);
          const woundPip = billboard.querySelector('.standee-wound-pip');
          if (woundPip) {
            if (sv.wounds > 0) {
              const maxHp = sv.max_wounds ?? 3;
              woundPip.textContent = `♥${Math.max(0, maxHp - sv.wounds)}`;
              woundPip.hidden = false;
            } else {
              woundPip.hidden = true;
            }
          }
        }
      });

      // Zombies grouped by type using 5-to-1 Big Token rule + persistent DOM nodes for smooth sliding
      const byType = new Map();
      for (const z of group.zombies) {
        if (!byType.has(z.type)) byType.set(z.type, []);
        byType.get(z.type).push(z);
      }

      const renderEntries = [];
      for (const [zType, zList] of byType.entries()) {
        const sortedList = [...zList].sort((a, b) => String(a.id).localeCompare(String(b.id)));
        const { bigCount, smallCount } = computeFiveToOneGroups(sortedList.length);
        for (let b = 0; b < bigCount; b += 1) {
          const slice = sortedList.slice(b * BIG_TOKEN_GROUP_SIZE, (b + 1) * BIG_TOKEN_GROUP_SIZE);
          renderEntries.push({
            type: zType,
            isBig: true,
            bigIndex: b,
            count: BIG_TOKEN_GROUP_SIZE,
            hasBoss: false,
            memberIds: slice.map((z) => z.id),
          });
        }
        for (let sIdx = 0; sIdx < smallCount; sIdx += 1) {
          const zObj = sortedList[bigCount * BIG_TOKEN_GROUP_SIZE + sIdx];
          renderEntries.push({
            type: zType,
            isBig: false,
            zombieId: zObj?.id || `${zoneId}:${zType}:${sIdx}`,
            count: 1,
            hasBoss: Boolean(zObj?.tag === 'quest_10_boss_abomination'),
            memberIds: zObj?.id ? [zObj.id] : [],
          });
        }
      }

      const zCols = Math.min(3, Math.max(1, renderEntries.length));
      const zOffsetY = group.survivors.length > 0 ? 44 : 0;
      renderEntries.forEach((entry, idx) => {
        const domKey = entry.isBig ? `big:${zoneId}:${entry.type}:${entry.bigIndex}` : entry.zombieId;
        activeZombieKeys.add(domKey);

        const col = idx % zCols;
        const row = Math.floor(idx / zCols);
        const zx = c.x + (col - (zCols - 1) / 2) * 48;
        const zy = c.y + zOffsetY + row * 50;
        const kindSize =
          entry.type === 'abomination'
            ? 'zombie-kind-abomination'
            : entry.isBig || entry.type === 'fatty' || entry.type === 'necromancer'
              ? 'zombie-kind-big'
              : 'zombie-kind-small';
        const haloClass = entry.hasBoss || entry.type === 'abomination'
          ? 'halo-red-black'
          : entry.type === 'necromancer'
            ? 'halo-purple'
            : entry.isBig
              ? 'halo-gold'
              : '';

        let anchor = this._zombieNodes.get(domKey);
        if (!anchor) {
          anchor = el(
            'div',
            `board-standee-anchor zombie-anchor zombie-standee zombie-${entry.type} ${kindSize} no-slide-transition${entry.isBig ? ' is-big-group' : ''}${entry.hasBoss ? ' is-boss' : ''}`
          );
          anchor.dataset.zombieKey = domKey;
          anchor.dataset.zombieType = entry.type;

          const baseRing = el('div', `zombie-base-ring ${haloClass}`.trim());
          const billboard = el('div', `standee-billboard zombie-billboard ${kindSize}`);
          const img = el('img', 'standee-img');
          img.alt = entry.type;
          applyImageAsset(img, AssetRegistry.getZombieAsset(entry.type));
          billboard.appendChild(img);
          if (entry.isBig) {
            billboard.appendChild(el('span', 'zombie-group-badge', `×${entry.count}`));
          } else if (entry.hasBoss) {
            billboard.appendChild(el('span', 'zombie-group-badge is-boss-badge', '首領'));
          }
          anchor.append(baseRing, billboard);
          this._zombieNodes.set(domKey, anchor);
          this.zombiesLayer.appendChild(anchor);
          newlyCreatedZombieNodes.push(anchor);
        } else {
          anchor.className = `board-standee-anchor zombie-anchor zombie-standee zombie-${entry.type} ${kindSize}${entry.isBig ? ' is-big-group' : ''}${entry.hasBoss ? ' is-boss' : ''}${skipSlideNow ? ' no-slide-transition' : ''}`;
          const baseRing = anchor.querySelector('.zombie-base-ring');
          if (baseRing) baseRing.className = `zombie-base-ring ${haloClass}`.trim();
          const billboard = anchor.querySelector('.zombie-billboard');
          if (billboard) billboard.className = `standee-billboard zombie-billboard ${kindSize}`;
        }

        if (skipSlideNow) {
          anchor.classList.add('no-slide-transition');
        }

        anchor.dataset.memberIds = entry.memberIds.join(',');
        anchor.style.left = `${zx}px`;
        anchor.style.top = `${zy}px`;
        anchor.style.zIndex = String(50 + Math.round(zy));
        const allSuppressed =
          entry.memberIds.length > 0 && entry.memberIds.every((id) => this._suppressedZombieIds.has(id));
        anchor.style.visibility = allSuppressed ? 'hidden' : '';
      });
    }

    for (const [k, node] of this._zombieNodes.entries()) {
      if (!activeZombieKeys.has(k)) {
        node.remove();
        this._zombieNodes.delete(k);
      }
    }

    const allNewNodes = [...newlyCreatedNodes, ...newlyCreatedZombieNodes];
    if (skipSlideNow || allNewNodes.length > 0) {
      this._skipNextSlide = false;
      const clearNodes = skipSlideNow
        ? [...this._survivorNodes.values(), ...this._zombieNodes.values()]
        : allNewNodes;
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            for (const n of clearNodes) n.classList.remove('no-slide-transition');
          });
        });
      } else {
        for (const n of clearNodes) n.classList.remove('no-slide-transition');
      }
    }
  }
}

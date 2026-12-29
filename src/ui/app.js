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
import { SidebarRenderer } from './SidebarRenderer.js';
import { VfxController } from './VfxController.js';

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
      EVENTS.SURVIVOR_MOVED,
      EVENTS.DOOR_OPENED,
      EVENTS.SEARCH_RESOLVED,
      EVENTS.COMBAT_ATTACK_RESOLVED,
      EVENTS.DRAGON_FIRE_IGNITED,
      EVENTS.QUEST_OBJECTIVE_TAKEN,
      EVENTS.QUEST_DOOR_UNLOCKED,
      EVENTS.QUEST_VAULT_UNLOCKED,
      EVENTS.PENDING_INPUT_OPENED,
      EVENTS.PENDING_INPUT_RESOLVED,
      EVENTS.ZOMBIE_SPAWNED,
      EVENTS.SURVIVOR_DIED,
      EVENTS.GAME_VICTORY,
      EVENTS.GAME_DEFEAT,
      EVENTS.ACTION_REJECTED,
    ];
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
    selectedActionMode: null,
    speedMultiplier: 1,
  };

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
    deathCutin: document.getElementById('death-cutin'),
  };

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

  const safeRun = (fn) => {
    try {
      fn();
      refreshMatchView();
    } catch (err) {
      showBanner(err?.message || String(err), true);
    }
  };

  const appendLog = (evName, payload) => {
    if (!dom.actionLogList) return;
    const li = el('li', 'action-log-item', `[${evName}] ${JSON.stringify(payload || {}).slice(0, 120)}`);
    dom.actionLogList.prepend(li);
    while (dom.actionLogList.children.length > 80) {
      dom.actionLogList.lastChild.remove();
    }
  };

  const refreshLoadButton = () => {
    const meta = SaveManager.getSaveMetadata();
    if (!dom.btnLoadGame || !dom.btnLoadGameHint) return;
    if (meta) {
      dom.btnLoadGame.disabled = false;
      dom.btnLoadGameHint.textContent = meta.formatted_label;
    } else {
      dom.btnLoadGame.disabled = true;
      dom.btnLoadGameHint.textContent = '尚無存檔 / No Save Found';
    }
  };

  const refreshMatchView = () => {
    const snap = adapter.getSnapshot();
    const questProgress = adapter.getQuestProgress();
    const activeId = snap.active_survivor_id;
    const inspectedId = activeId || uiState.inspectedSurvivorId || snap.survivor_order?.[0] || null;
    uiState.inspectedSurvivorId = inspectedId;

    const availableActions = activeId ? adapter.getAvailableActions(activeId) : null;
    const dashboard = inspectedId && snap.survivors?.[inspectedId]
      ? adapter.getSurvivorDashboard(inspectedId)
      : null;

    const legalMoves = availableActions?.is_active_turn ? availableActions.legal_moves || [] : [];
    const openableDoorIds = availableActions?.is_active_turn
      ? (availableActions.openable_doors || []).map((d) => d.door_id || d)
      : [];

    let combatTargets = [];
    if (
      activeId &&
      (uiState.selectedActionMode === ACTION_TYPES.ATTACK_RANGED ||
        uiState.selectedActionMode === ACTION_TYPES.ATTACK_MAGIC ||
        uiState.selectedActionMode === ACTION_TYPES.THROW_DRAGON_BILE ||
        uiState.selectedActionMode === ACTION_TYPES.IGNITE_DRAGON_FIRE)
    ) {
      const sv = snap.survivors[activeId];
      combatTargets = sv?.zone_id ? adapter.getVisibleZones(sv.zone_id) : [];
    }

    mapRenderer?.render(snap, {
      legalMoves,
      combatTargets,
      openableDoorIds,
      inspectedSurvivorId: inspectedId,
    });

    sidebar?.render({
      snap,
      questProgress,
      inspectedSurvivorId: inspectedId,
      availableActions,
      dashboard,
    });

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
    } else if (snap.pending_input) {
      modals.renderPendingInput(
        snap.pending_input,
        snap,
        (response) => {
          safeRun(() => {
            adapter.resolvePendingInput(response);
            modals.close();
          });
        },
        { skillCatalog: adapter.getSkillCatalog() }
      );
    } else {
      modals.close();
    }
  };

  const openCombatPreview = (actionType, targetZoneId) => {
    const snap = adapter.getSnapshot();
    const activeId = snap.active_survivor_id;
    if (!activeId) return;
    const preview = adapter.getCombatPreview(activeId, {
      type: actionType,
      target_zone_id: targetZoneId,
    });
    modals.renderCombatPreviewModal({
      preview,
      onConfirmAttack: ({ use_ammo_reroll } = {}) => {
        safeRun(() => {
          modals.close();
          adapter.performAction({
            type: actionType,
            target_zone_id: targetZoneId,
            use_ammo_reroll: Boolean(use_ammo_reroll),
          });
        });
      },
      onCancel: () => {
        modals.close();
      },
    });
  };

  mapRenderer = new MapRenderer({
    viewportEl: dom.boardViewport,
    worldEl: dom.boardWorld,
    tilesLayerEl: dom.tilesLayer,
    overlayEl: dom.boardOverlay,
    zoomReadoutEl: dom.camZoomReadout,
    onZoneClick: (zoneId) => {
      const snap = adapter.getSnapshot();
      const activeId = snap.active_survivor_id;
      if (!activeId || snap.current_phase !== PHASES.ACT_LOOP) return;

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
          adapter.performAction({ type: ACTION_TYPES.MOVE, target_zone_id: zoneId });
        });
      }
    },
    onDoorClick: (doorId) => {
      const snap = adapter.getSnapshot();
      if (!snap.active_survivor_id || snap.current_phase !== PHASES.ACT_LOOP) return;
      safeRun(() => {
        adapter.performAction({ type: ACTION_TYPES.OPEN_DOOR, door_id: doorId });
      });
    },
    onSurvivorClick: (svId) => {
      uiState.inspectedSurvivorId = svId;
      refreshMatchView();
    },
  });

  vfx = new VfxController({
    leftStageEl: dom.leftStage,
    diceStageEl: dom.diceStage,
    spawnFlashEl: dom.spawnFlash,
    deathCutinEl: dom.deathCutin,
    mapRenderer,
  });

  sidebar = new SidebarRenderer({
    scrollBodyEl: dom.sidebarScrollBody,
    pinnedFooterEl: dom.sidebarPinnedFooter,
    handlers: {
      onActivateSurvivor: (svId) => safeRun(() => adapter.activateSurvivor(svId)),
      onInspectSurvivor: (svId) => {
        uiState.inspectedSurvivorId = svId;
        refreshMatchView();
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
        const legal = sv.zone_id ? adapter.getLegalMoves(sv.zone_id) || [] : [];
        const visible = sv.zone_id ? adapter.getVisibleZones(sv.zone_id) : [];
        const candidateZones = Array.from(new Set([sv.zone_id, ...legal, ...visible].filter(Boolean)));
        modals.renderBloodlustModal({
          actionSpec: act,
          candidateZones,
          onConfirm: (intent) => {
            safeRun(() => {
              modals.close();
              adapter.performAction(intent);
            });
          },
          onCancel: () => modals.close(),
        });
      },
      onOpenEnchant: (spell) => {
        const snap = adapter.getSnapshot();
        const activeId = snap.active_survivor_id;
        const sv = snap.survivors?.[activeId];
        if (!sv) return;
        const avail = adapter.getAvailableActions(activeId);
        modals.renderEnchantModal({
          spell,
          snap,
          activeSurvivor: sv,
          legalMoves: avail?.legal_moves || [],
          onConfirm: (intent) => {
            safeRun(() => {
              modals.close();
              adapter.performAction(intent);
            });
          },
          onCancel: () => modals.close(),
        });
      },
      onActionIntent: (act) => {
        const snap = adapter.getSnapshot();
        const activeId = snap.active_survivor_id;
        const sv = activeId ? snap.survivors?.[activeId] : null;
        if (act.type === ACTION_TYPES.MOVE) {
          showBanner('請點擊地圖上高亮的相鄰區域進行移動 / Click a highlighted zone to Move.');
          return;
        }
        if (act.type === ACTION_TYPES.ATTACK_MELEE && sv?.zone_id) {
          openCombatPreview(ACTION_TYPES.ATTACK_MELEE, sv.zone_id);
          return;
        }
        if (act.type === ACTION_TYPES.ATTACK_RANGED || act.type === ACTION_TYPES.ATTACK_MAGIC) {
          uiState.selectedActionMode = act.type;
          showBanner(`請點擊視線內目標區域檢視 ${act.type} 戰鬥預覽。`);
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.THROW_DRAGON_BILE) {
          uiState.selectedActionMode = ACTION_TYPES.THROW_DRAGON_BILE;
          showBanner('請點擊射程 0–1 區域投擲龍膽 / Click a Range 0–1 zone to throw Dragon Bile.');
          refreshMatchView();
          return;
        }
        if (act.type === ACTION_TYPES.IGNITE_DRAGON_FIRE) {
          uiState.selectedActionMode = ACTION_TYPES.IGNITE_DRAGON_FIRE;
          showBanner('請點擊已鋪設龍膽的區域點燃龍火（0 噪音）。');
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
        if (act.type === ACTION_TYPES.SPRINT && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.SPRINT, activeId);
          modals.renderZoneSkillModal({
            title: '🏃 衝刺 · SPRINT',
            description: '選擇 2–3 格內可直達之無喪屍合法落點區域：',
            actionType: ACTION_TYPES.SPRINT,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.CHARGE && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.CHARGE, activeId);
          modals.renderZoneSkillModal({
            title: '⚔ 衝鋒 · CHARGE',
            description: '選擇 1–2 格內含有喪屍之目標區域：',
            actionType: ACTION_TYPES.CHARGE,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.JUMP && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.JUMP, activeId);
          modals.renderZoneSkillModal({
            title: '🦘 跳躍 · JUMP',
            description: '選擇跨越 1 格後之合法落點區域（2 格距離）：',
            actionType: ACTION_TYPES.JUMP,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.SHOVE && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.SHOVE, activeId);
          modals.renderZoneSkillModal({
            title: '🛡 推擊 · SHOVE',
            description: '選擇將同區所有喪屍推開之相鄰開放區域：',
            actionType: ACTION_TYPES.SHOVE,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.BORN_LEADER && sv) {
          const { candidates } = buildActionIntentCandidates(adapter, ACTION_TYPES.BORN_LEADER, activeId);
          modals.renderSurvivorSkillModal({
            title: '🎖 天生領袖 · BORN LEADER',
            description: '選擇獲贈 1 次免費行動的隊友：',
            actionType: ACTION_TYPES.BORN_LEADER,
            candidates,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.LIFESAVER && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.LIFESAVER, activeId);
          modals.renderZoneSkillModal({
            title: '🪢 救星 · LIFESAVER',
            description: '選擇要將隊友拉回目前區域的相鄰危險區域：',
            actionType: ACTION_TYPES.LIFESAVER,
            candidateZones,
            payloadField: 'source_zone_id',
            extraPayload: (zId) => ({ target_zone_id: zId }),
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.MANA_BLAST && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.MANA_BLAST, activeId);
          modals.renderZoneSkillModal({
            title: '🔮 魔力爆破 · MANA BLAST',
            description: '選擇視線內發動魔力爆破的目標區域：',
            actionType: ACTION_TYPES.MANA_BLAST,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.TAUNT && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.TAUNT, activeId);
          modals.renderZoneSkillModal({
            title: '📢 嘲諷 · TAUNT',
            description: '選擇視線內欲吸引喪屍前來的目標區域：',
            actionType: ACTION_TYPES.TAUNT,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.LOUD && sv) {
          const { candidateZones } = buildActionIntentCandidates(adapter, ACTION_TYPES.LOUD, activeId);
          modals.renderZoneSkillModal({
            title: '🔔 製造巨響 · LOUD',
            description: '選擇放置噪音標記的區域：',
            actionType: ACTION_TYPES.LOUD,
            candidateZones,
            onConfirm: (intent) => safeRun(() => { modals.close(); adapter.performAction(intent); }),
            onCancel: () => modals.close(),
          });
          return;
        }
        if (act.type === ACTION_TYPES.TRANSMUTATION && sv) {
          const { cards } = buildActionIntentCandidates(adapter, ACTION_TYPES.TRANSMUTATION, activeId);
          modals.renderCardSkillModal({
            title: '⚗ 鍊金轉換 · TRANSMUTATION',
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
      onEndSurvivorActivation: () => safeRun(() => adapter.endSurvivorActivation()),
      onAdvanceZombiesPhase: () => safeRun(() => adapter.advanceZombiesPhase()),
      onAdvanceEndPhase: () => safeRun(() => adapter.advanceEndPhase()),
      onReopenPendingModal: () => refreshMatchView(),
    },
  });

  adapter.subscribeAll((evName, payload) => {
    appendLog(evName, payload);
    if (evName === EVENTS.COMBAT_ATTACK_RESOLVED) {
      vfx.showDiceRoll(payload);
      const snap = adapter.getSnapshot();
      const sv = payload?.survivor_id ? snap.survivors?.[payload.survivor_id] : null;
      if (sv?.zone_id && payload?.target_zone_id && sv.zone_id !== payload.target_zone_id) {
        const variant = payload.attack_type === ACTION_TYPES.ATTACK_MAGIC ? 'magic' : 'arrow';
        vfx.playProjectileTrail(sv.zone_id, payload.target_zone_id, variant);
      }
    } else if (evName === EVENTS.ENCHANTMENT_CAST) {
      const targetZone = payload?.target_zone_id || adapter.getSnapshot().survivors?.[payload?.target_survivor_id || payload?.survivor_id]?.zone_id;
      if (targetZone) vfx.playSpellAura(targetZone, payload?.spell_id || payload?.card_id || 'healing');
    } else if (evName === EVENTS.ARMOR_ROLL_RESOLVED) {
      if ((payload?.blocked_wounds || 0) > 0) {
        const svZone = adapter.getSnapshot().survivors?.[payload.survivor_id]?.zone_id;
        if (svZone) vfx.playArmorBlockFlash(svZone, payload.blocked_wounds);
      }
    } else if (evName === EVENTS.SURVIVOR_LEVEL_UP) {
      const svZone = adapter.getSnapshot().survivors?.[payload?.survivor_id]?.zone_id;
      if (svZone) vfx.playLevelUpRadiance(svZone, payload?.new_level || payload?.tier || 'YELLOW');
    } else if (evName === EVENTS.DRAGON_FIRE_IGNITED) {
      vfx.playDragonFireExplosion(payload.zone_id, (payload.killed_zombies || []).length);
    } else if (evName === EVENTS.SURVIVOR_DIED) {
      vfx.showSurvivorDeathCutin(payload.survivor_id);
    } else if (evName === EVENTS.ZOMBIE_SPAWNED) {
      vfx.playZonePulse(payload.zone_id, 'spawn');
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
      showBanner('進度已儲存至瀏覽器 / Game Saved!');
      refreshLoadButton();
    });
  });
  dom.btnSysExportSave?.addEventListener('click', () => {
    safeRun(() => {
      const fn = SaveManager.downloadJsonBackup(adapter.exportSavePayload());
      showBanner(`已匯出存檔：${fn}`);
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
      if (dom.systemMenuBackdrop) dom.systemMenuBackdrop.hidden = true;
      showScreen('match');
      refreshMatchView();
      showBanner('已成功匯入並讀取存檔！');
    } catch (err) {
      showBanner(err?.message || String(err), true);
    } finally {
      ev.target.value = '';
    }
  });
  dom.btnSysSpeed?.addEventListener('click', () => {
    uiState.speedMultiplier = uiState.speedMultiplier === 1 ? 2 : 1;
    vfx.setSpeedMultiplier(uiState.speedMultiplier);
    if (dom.btnSysSpeed) {
      dom.btnSysSpeed.textContent = `⏩ 動畫速度 / Speed: ${uiState.speedMultiplier}x`;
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
        btn.append(
          el('div', 'wizard-card-kicker', `${q.quest_id.toUpperCase()} · ${q.difficulty}`),
          el('div', 'wizard-card-title', q.title),
          el('div', 'wizard-card-sub', `${q.tile_count} Tiles${q.required_survivor_count ? ` · Fixed ${q.required_survivor_count} Survivors` : ' · 2–6 Survivors'}`)
        );
        btn.addEventListener('click', () => {
          uiState.selectedQuestId = q.quest_id;
          if (q.required_survivor_count) uiState.survivorCount = q.required_survivor_count;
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
        btn.append(img, el('div', 'wizard-card-title', sv.name), el('div', 'wizard-card-sub', `Blue: ${(sv.skills?.blue || []).join(', ')}`));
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
    if (dom.btnWizardNext) dom.btnWizardNext.hidden = uiState.wizardStep === 3;
    if (dom.btnWizardStart) {
      dom.btnWizardStart.hidden = uiState.wizardStep !== 3;
      dom.btnWizardStart.disabled = uiState.selectedSurvivors.length !== uiState.survivorCount;
    }
    if (dom.wizardFooterHint) {
      dom.wizardFooterHint.textContent = `Quest: ${currentQuest?.title} · Selected ${uiState.selectedSurvivors.length}/${uiState.survivorCount}`;
    }
  };

  dom.btnNewGame?.addEventListener('click', () => {
    uiState.wizardStep = 1;
    showScreen('wizard');
    renderWizard();
  });
  dom.btnLoadGame?.addEventListener('click', () => {
    safeRun(() => {
      const payload = SaveManager.load();
      if (!payload) return;
      adapter.loadFromSavePayload(payload);
      showScreen('match');
      refreshMatchView();
    });
  });
  dom.btnWizardCancel?.addEventListener('click', () => showScreen('title'));
  dom.btnWizardBack?.addEventListener('click', () => {
    uiState.wizardStep = Math.max(1, uiState.wizardStep - 1);
    renderWizard();
  });
  dom.btnWizardNext?.addEventListener('click', () => {
    uiState.wizardStep = Math.min(3, uiState.wizardStep + 1);
    renderWizard();
  });
  dom.btnWizardStart?.addEventListener('click', () => {
    safeRun(() => {
      adapter.startQuest(uiState.selectedQuestId, uiState.selectedSurvivors);
      showScreen('match');
      refreshMatchView();
    });
  });

  // Boot Fantasy Datasets
  try {
    const datasets = await BrowserDataLoader.loadAllFromBrowser('./data');
    const bootRes = adapter.boot(datasets);
    if (!bootRes.ok) {
      throw new Error(`Boot failed: ${JSON.stringify(bootRes.errors)}`);
    }
    if (dom.titleBootStatus) {
      dom.titleBootStatus.textContent = `✓ Black Plague 核心就緒 · ${bootRes.hook_audit.equipment_hooks_audited} Equip Hooks · ${bootRes.hook_audit.quest_rules_audited} Quest Rules`;
    }
    refreshLoadButton();
  } catch (err) {
    if (dom.titleBootStatus) {
      dom.titleBootStatus.textContent = `✕ 載入失敗：${err?.message || err}`;
    }
    showBanner(err?.message || String(err), true);
  }

  return adapter;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    mountFantasyApp();
  });
}

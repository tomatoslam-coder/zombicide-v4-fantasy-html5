# STATUS_REPORT_M2_9 — 戰鬥系統簡化、三大演出畫面正中點擊關閉、右欄精簡與 QA 修復

**Project**: Zombicide: Black Plague (V4 Fantasy) — Production HTML5 Edition  
**Repository**: `https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5` (branch: `main`)  
**Cache Version**: `zombicide-fantasy-v9` (`sw.js`)  
**Automated Tests**: **243 / 243 PASS** (0 fail, 0 cancelled, 0 skipped, `duration_ms: 2716.585635`)  
**Core Integrity (`core_sha256.txt`)**: **19 / 19 OK**（嚴禁且零修改 `src/core/*`、`data/*`）  
**Release Checksums (`release_sha256.txt`)**: **13 / 13 OK**

---

## 1. M2-9 主要交付項目

### (1) 戰鬥系統清理與參數修正
- [`src/ui/app.js`](src/ui/app.js)（`#radial-menu`）：移除「戰鬥」扇區，固定維持 **5 扇區**（`移動`、`搜索`、`開門`、`整理`、`其他`）；所有攻擊統一由底部 `.combat-bar` 發起。
- [`src/ui/app.js`](src/ui/app.js)（`describeWeapon`）：修正讀取 `data/equipment_bp.json` 實際結構 `card.profiles[]`（`range_min/range_max/dice/accuracy/damage`），並保留舊欄位 fallback。
- [`src/ui/app.js`](src/ui/app.js)（`openCombatPreview`）：修正傳給 `GameEngine.getCombatPreview(activeId, ...)` 的參數名為 camelCase `{ targetZoneId, mode, weaponInstanceIds? }`（`mode`: `'melee' | 'ranged' | 'magic'`），並將 `weapon_instance_ids` 與 `snap` 正確傳遞至預覽彈窗及攻擊執行。
- 移除友軍誤傷提示：
  - 刪除底部 `.combat-bar` 紅牌 `⚠ 未命中誤傷友軍`。
  - 刪除 [`src/ui/ModalController.js`](src/ui/ModalController.js) 戰前預覽彈窗內 `友軍誤傷警告` 區塊，並將目標標籤修正為 `formatZoneLabelZh(preview.target_zone_id, snap)`。

### (2) 三大演出全改「畫面正中＋點擊才關閉」（零自動倒數）
- [`index.html`](index.html)：將 `#spawn-flash-slot`、`#dice-stage` 移至頂層 `<body>`，並新增頂層 `#search-card-overlay`（皆掛載 `vfx-center-backdrop`、`role="dialog"`、`aria-modal="true"`、`hidden`），完全脫離 `#left-stage` 裁切與震動層疊上下文。
- [`src/ui/styles.css`](src/ui/styles.css)：統一設定 `.vfx-center-backdrop, .dice-stage, .spawn-flash-slot, .search-card-overlay` 為 `position: fixed; inset: 0; z-index: 950; display: flex; align-items: center; justify-content: center; background: rgba(12, 10, 9, 0.72); backdrop-filter: blur(2px); pointer-events: auto; cursor: pointer;`；新增 `.search-draw-card`、`.dice-result-summary`、`.vfx-click-continue-hint`。
- [`src/ui/VfxController.js`](src/ui/VfxController.js)：
  - 徹底移除 `showDiceRoll` 與 `showSpawnFlashCard` 內所有自動關閉 `setTimeout` 計時器（`spawn` 僅保留 ~220ms 落子揭露延遲）。
  - 新增 `showSearchCardOverlay()`，接入 `EVENTS.SEARCH_RESOLVED`（裝備卡實圖＋中文名、伏擊陷阱卡 `isTrap: true`、雙空提醒），多張卡逐張等待點擊繼續。
  - 升級 `showSpawnFlashCard()` 與 `summarizeSpawnEventZh()`（`雙倍刷怪！下一區連抽 2 張`、依生怪點顏色顯示 `紅點刷怪：`／`藍點刷怪：`／`綠點刷怪：`／`死靈生怪點：`），逐張等待點擊繼續。
  - 升級 `showDiceRoll()`：搭配 `app.js` 內 `pendingAttackDice` + `queueMicrotask` 並含 `flushed` 防重入旗標，收集同步觸發之 `EVENTS.ZOMBIE_KILLED` 類型顯示「擊殺：行屍 ×1」等摘要、武器中文名、骰面綠／灰高亮及「點擊任意處繼續」。

### (3) 右欄多餘按鈕清理與單行 AP
- [`src/ui/SidebarRenderer.js`](src/ui/SidebarRenderer.js)：
  - 移除角色卡內「`▶ 啟動回合`」按鈕與「`點擊「啟動回合」或地圖立牌開始`」提示框（保留行動中的「`🎯 行動選單`」聚焦鈕）。
  - 移除底部固定欄 `F_STATE_02_PLAYERS_PHASE` 狀態下的「`▶ 啟動：XXX`」按鈕；保留待決策、`✓ 結束行動／下一位`、`▶ 推進喪屍階段`、`▶ 進入下一回合`。
  - `.sb-stat-ap` 改為 `◆${apCur} AP` 並於 `styles.css` 加上 `white-space: nowrap;`（`.sb-stat-hp` 同樣加 `white-space: nowrap;`），另加 `.sidebar-pinned-footer:empty { display: none; }`。

### (4) 快取版本
- [`sw.js`](sw.js)：`CACHE_NAME` 升級至 `'zombicide-fantasy-v9'`。

---

## 2. 844×390 實機 E2E QA 發現並修復之 3 項 UI 缺陷

首輪 E2E QA（`http://127.0.0.1:8765/?v=9`）即時攔截以下 3 項實機問題，已全部完成純 UI 修復（零改動核心）：

1. **[Blocking] `.map-zone` 點擊遭 `setPointerCapture` 吞噬**（[`src/ui/MapRenderer.js`](src/ui/MapRenderer.js)）：
   - 原本單指 `pointerdown` 無條件對 `#board-viewport` 呼叫 `setPointerCapture()`，導致 `pointerup`/`click` 目標被重定向，移動格（`.is-legal-move`）與遠程／魔法目標格（`.is-combat-target`）皆無法觸發。
   - **修復**：改為延遲捕獲（僅於雙指縮放或 `pointermove` 超過 `5px` 拖曳門檻後才呼叫 `setPointerCapture()`），並新增 `_suppressZoneClickUntil` 防止拖曳／縮放結束瞬間誤觸格子點擊。
2. **[Moderate] `uiState.selectedActionMode` 換人／換階段未清除**（[`src/ui/app.js`](src/ui/app.js)）：
   - **修復**：於 `refreshMatchView`（非 `ACT_LOOP`）、`openCombatPreview` `onCancel`、角色啟動、`MOVE` 扇區點擊、`onEndSurvivorActivation`、`onAdvanceZombiesPhase` 及 `onAdvanceEndPhase` 統一重設 `uiState.selectedActionMode = null`。
3. **[Visual] 右欄角色列於 `844×390` 空間擠壓導致 `C..` 截斷與 `◆3 AP` 蓋到 `技能樹`**（[`src/ui/SidebarRenderer.js`](src/ui/SidebarRenderer.js)）：
   - **修復**：將 `idBtn`（`技能樹`）由 `heroRow` 下移至 `xpWrap` 經驗條右側；第 1 列保留 `[◀] [頭像] [姓名 + 狀態 + HP + ◆X AP] [▶]`，完全消除截斷與重疊。

---

## 3. 測試與驗證證據

### (A) 單元與回歸測試（`npm test`）
- 新增 [`tests/m2_9_combat_cleanup_center_vfx_and_sidebar.test.js`](tests/m2_9_combat_cleanup_center_vfx_and_sidebar.test.js)（`M2-9-01` ~ `M2-9-03`），並同步更新受右欄按鈕移除／`v9` 版本影響之 `m2_6`、`m2_8` 斷言；另補入延遲 `setPointerCapture`、`idBtn` 移列及 `selectedActionMode` 重設回歸斷言。
- 最終結果：`tests 243 / pass 243 / fail 0 / cancelled 0 / skipped 0 / duration_ms 2716.585635`。

### (B) `844×390` 手機橫屏實機 E2E QA（`http://127.0.0.1:8765`）
- **首輪 QA（`?v=9`，`final_step_126.png`）通過項**：
  - `quest_00` 開局＋`⚡ 一鍵平均分配`：PASS
  - 右欄無 `▶ 啟動回合`／提示框／底部 `▶ 啟動：`：PASS
  - 5 扇區選單無「戰鬥」、`.combat-bar` 無紅牌誤傷提示：PASS
  - **刷怪卡 `#spawn-flash-slot`**：置中顯示、等待 `1700ms` 未自動消失（`黑死病刷怪藍 / 紅點刷怪：未生成喪屍 / 點擊任意處繼續`）、點擊後正常關閉：PASS
  - **判定骰子 `#dice-stage`**：置中顯示、等待 `1700ms` 未自動消失（`戰錘4+ · 命中 0/1`、骰面 `1`、`全部未命中`、`點擊任意處繼續`）、點擊後正常關閉：PASS
- **次輪 Re-QA（`?v=9b`，`final_step_34.png`）全部修復驗證通過**：
  - **右欄標題列無截斷無重疊**：`Ann`／`Baldric`／`Clovis` 全名完整顯示；`◆3 AP` 單行（`height: 13px`, `y: 141.5`），`技能樹` 位於 `y: 163`，垂直間距 `8.5px` 零重疊：PASS
  - **非原點魔法目標點擊與預覽**：點擊 `✨ 魔法` → 點擊非原點格 `9R:street_2` → 開啟「`⚔ 戰前預覽 · 魔法`」（`目標：街道`、`噪音：🔊 會產生噪音`、`友軍誤傷警告: false`）：PASS
  - **攻擊骰子正中點擊關閉**：確認攻擊 → `#dice-stage` 置中（`魔力爆破`、`4+ · 命中 1/1`、骰面 `6`、`擊殺：行屍 ×1`、`點擊任意處繼續`），等待 `1800ms` 仍維持顯示，點擊後關閉：PASS
  - **移動進房＋搜索抽卡 `#search-card-overlay`**：點擊 `.is-legal-move` `9R:room_3` 後 AP `3→2`、`搜索` 扇區解鎖 → `#search-card-overlay` 置中（`搜索獲得`、`搜索獲得：隱身術`、`點擊任意處繼續`），等待 `1800ms` 仍維持顯示，點擊後關閉：PASS
  - **結束行動清除目標高亮**：`.is-combat-target` 由 `2` 歸 `0`：PASS
  - **未捕獲 JS / 頁面錯誤**：**0**（沙盒代理對 `Noise.png`、`INVISIBILITY.png` 的預期 403 噪音不影響流程）。

---

## 4. Checksums

### `core_sha256.txt`（19 / 19 OK）
- 全部 5 份 `data/*.json` 與 14 份 `src/core/*.js` 驗證全數 `OK`（零改動）。

### `release_sha256.txt`（13 / 13 OK）
```text
d47d5a10ace04cd12e27c1d15495e353603f401b6ee035ceb6d8d52cfc72e871  index.html
c5b8c61204f5b8eeb2a69ecb01553b253f879cad6db2d1f82d7665ca62e84667  manifest.json
132dead5e0b74572eb9b2ffe0eb68bcf6b42657efbcf9c980fe4d924aaee16ee  sw.js
9b4056076f350c15caa67b520b7218cad86e0c0f1bad3ad7383f88cc745c208e  src/ui/app.js
f9640c0be97139bb3eb8c6c4bfdf3610f6f2194e234c8509b34a566ce11f3e6d  src/ui/AssetRegistry.js
997ce048918535b36d9a53fd39f16fe505e874ec12fe9dc212ea9ed9b27782a1  src/ui/BrowserDataLoader.js
02f4fe2fdbd3b6f991bf8cbcbfa9f73545b1a36de31cd87fcffe35920f01c9a3  src/ui/MapRenderer.js
fc4b9b8ed8aa3e55320758e75abf01c71557e5ff2ca1f8a98383efdfa836b4ce  src/ui/ModalController.js
04d9d170151fdf1474021291bd62d46763651d7fabfd98d2e18f62dbaa16f71c  src/ui/SaveManager.js
be3e531c6b139144ed4564b0405ebbfe4f1c42e02d9880a17a92ab9545a76915  src/ui/SidebarRenderer.js
a199e9c0ff1e4f7153cf0e6ecccab1570b22e4f439dce4631dae379470b99d3e  src/ui/SkillDictionary.js
54885e8804f1ad3779afbfb8c45f42da1c5ada8764e62e2027c01cbbd354ab5b  src/ui/VfxController.js
849101b827cf2c21f4623160d8bd461ea40f251809d95b3f688dc4b676c33745  src/ui/styles.css
```

# STATUS_REPORT_M2_8 — TASK M2-8 ＋ 追補第 6 項驗收報告

- **專案**：Zombicide: Black Plague (V4 Fantasy) HTML5 正式版
- **分支**：`main`（前置提交 `c95bc85`）
- **核心鎖定驗證**：`core_sha256.txt` **19/19 OK**（未修改 `src/core/*` 或 `data/*`）
- **發佈雜湊簽章**：`release_sha256.txt` **13/13 OK**（已納入 `src/ui/SkillDictionary.js`）
- **自動化測試**：`npm test` **240/240 PASS**（0 fail, 0 skipped, 0 cancelled, `EXIT_CODE=0`）
- **快取版本**：`sw.js` 由 `zombicide-fantasy-v6` 升版至 **`zombicide-fantasy-v7`**（因前置鏡頭中心旋轉修復 `c95bc85` 已佔用 `v6`），並於 `PRECACHE_URLS` 加入 `./src/ui/SkillDictionary.js`。

---

## 交付項目明細（6/6 完成）

### 1. [P0] 修復「其他行動」(`#more-submenu`) 切掣 ＋ 全站視窗邊界防護
- 刪除 `src/ui/styles.css` 舊有衝突定位規則（含 `bottom: 132px; left: 14px;`）。
- 更新 `.more-submenu` 為 `max-height: min(260px, 70vh); overflow: hidden;`，內容區 `.more-submenu-list` 採 `overflow-y: auto; flex: 1 1 auto; min-height: 0;`。
- 於 `src/ui/app.js` 展開 `#more-submenu` 後即時量測 `offsetWidth` / `offsetHeight`，並依 `#left-stage` 邊界 clamp `left` / `top`。
- 同步加固 `.floating-drawer`、`.combat-bar`、`.gameover-card` 捲動與最大高度保護。

### 2. [P0] 刪除多餘頂部提示黑框 (`.global-banner`)
- 移除 `src/ui/app.js` 中所有日常操作 `showBanner()` 呼叫（移動、戰鬥、開門、龍膽、龍火、結束角色行動、存檔／匯出／匯入提示）。
- 進入 `match` 畫面自動隱藏 `#global-banner`，目前全檔僅保留 `bootDatasets()` 嚴重載入錯誤之 `showBanner(msg, true)`（單元測試 `M2-8-03` 斷言非定義處呼叫次數嚴格為 `1`）。

### 3. [P0 照搬 S1] 喪屍移動滑行 ＋ 刷怪閃卡演出
- **`src/ui/MapRenderer.js`**：
  - 移除 `this.zombiesLayer.innerHTML = ''`，改以 `this._zombieNodes = new Map()` 複用 DOM 節點。
  - 實裝 `_syncZombieNodeVisibility()`（涵蓋 5 合 1 大標記）、`suppressMovingZombie()`、`revealMovingZombie()`、`suppressSpawningZombies()`、`revealSpawningZombies()`、`animateZombieSlideGhost()`。
- **`src/ui/VfxController.js`**：
  - 升級 `showSpawnFlashCard()`：支援 `panToZone()`、延遲約 `300ms`（2x 為 `150ms`）或點擊即跳過執行 `onReveal()`、區格脈衝與飄字、`isCrisis` 樣式。
- **`src/ui/app.js`**：
  - `bootDatasets()` 載入 `datasets.spawn.cards` 建立 `spawnCardMap`。
  - 實裝 `runZombiePhaseWithVfx()` 與 `runWithSpawnTracking()`（依 `newZombiesByZone` 逐區解開隱藏並於最後一張兜底全顯），捕捉 `EVENTS.ZOMBIE_MOVED` 逐段播放滑行動畫，並於 `03C`／開門／搜出 `aaahh` 伏擊卡時呼叫 `#spawn-flash-slot` 閃卡。

### 4. [P0] 100% 純繁體中文精簡化（清除雙語與程式碼 ID）
- **`index.html`**：`重置`／`左轉`／`右轉`／`2.5D 視角`、`📜 紀錄`、`⚙ 系統`、`行動紀錄`、`系統選單`、標題與設定精靈全純中文。
- **`src/ui/app.js`**：
  - 擴充 `FantasyUiAdapter.subscribeAll()` 補齊 15 個漏訂核心事件（含 `ZOMBIE_MOVED`、`ZOMBIE_KILLED`、`ZOMBIE_ATTACKED`、`ZOMBIE_EXTRA_ACTIVATION`、`ZOMBIE_POOL_EXHAUSTED`、`NECRO_SPAWNED`、`NECRO_ESCAPED`、`SPAWN_TOKEN_ADDED`、`SPAWN_TOKEN_REMOVED`、`SURVIVOR_ACTIVATION_ENDED`、`BUILDING_REVEALED`、`WEAPON_RELOADED`、`OBJECTIVE_TAKEN`、`SURVIVOR_ESCAPED`、`SKILL_TRIGGERED`）。
  - 匯出純中文 `formatEventLogZh()`（零 JSON、零英文事件碼、零原始 ID）；**於本次 E2E 檢視時另修正 `EVENTS.PHASE_CHANGED` 讀取真實欄位 `p.to`（原誤讀 `p.to_phase`），並補寫斷言鎖定回傳 `'進入喪屍行動'`**。
  - 設定精靈任務卡／難度／藍技名、技能彈窗標題、速度按鈕（`動畫速度：1倍`）與開機狀態全純中文。
- **`src/ui/SidebarRenderer.js`**：完整涵蓋 `data/fantasy_quests.json` 全部 15 種小寫條件類型、解鎖門與密室不印原始 ID、危險等級 `藍／黃／橙／紅`、狀態徽章 `已完成／行動中／待命／陣亡`、底部主按鈕 `結束行動／下一位`（保留 `啟動回合` 入口）。
- **`src/ui/ModalController.js` & `src/ui/SaveManager.js`**：全彈窗標題／按鈕／錯誤訊息純中文化，無 `door_00_02`、`all_survivors_reach_exit` 等內部 ID。

### 5. [追補第 6 項] 中文技能對照表 ＋ 按住顯示／放手關閉解說視窗
- 新增獨立純 UI 字典 [`src/ui/SkillDictionary.js`](src/ui/SkillDictionary.js)：
  - 涵蓋 `SKILL_CATALOG` 全數 **80 個技能**、`data/survivors_bp.json` 全數 **25 個不重複技能 ID**、12 組別名與大小寫／標點模糊正規化（例如 `"Bloodlust: Melee"` → `'嗜血：近戰'`、`"+1 Action"` → `'+1行動'`、`"Roll 6: +1 die: Combat"` → `'擲6加1骰：戰鬥'`、`"iron_hide"` → `'鐵皮'`）。
  - 內含 33 種裝備中文名 (`EQUIPMENT_ZH`) 與 11 關劇本中文標題 (`QUEST_ZH_TITLES`)。
  - 實作單例浮窗控制器：`dismissSkillTooltip()`、`showSkillTooltip()`、`bindPressHoldSkillButton()`（綁定 `pointerdown` 顯示並 clamp、`pointerup`/`pointercancel`/`pointerleave`/全域 `window` 放手即關，搭配 `.skill-tooltip-popover` 與 `.skill-tier-name-btn` 防選取樣式）。
- 同步接線至 `SidebarRenderer.js`（8 格卡面下方 4 階精簡技能列，讀取 `inspected.skills_tree || inspected.skills`）與 `ModalController.js`（`技能樹` 視窗 4 階技能按鈕，關閉時主動收起浮窗）。

---

## 844×390 手機橫屏實機 E2E QA 驗證紀錄

對本機 `http://127.0.0.1:8765/` 以 `844×390` 視口實測：
1. **純中文介面與設定精靈**：標題、Step 1–3（`任務 00 · 簡單 / 死亡之舞`、`藍技：嗜血：近戰` 等）、一鍵平均分配、工具列（`重置`、`−`、`+`、`左轉`、`右轉`、`2.5D 視角`）、右欄任務條件（`○ 全員抵達撤離點 (0/6)`）與門 tooltip 均為純繁體中文，零原始 ID 與雙語殘留。
2. **`#more-submenu` 防切邊**：`#left-stage` 邊界 `x=0..590.81, y=0..390`；`#more-submenu` 邊界 `x=229..425, y=130..380`，4 顆按鈕全數完整可見（`width=178, height=40, bottom=371 <= 380`）。
3. **`.global-banner` 隱藏**：點擊扇形 `移動` 及 `戰鬥`（開啟戰前預覽）後，`#global-banner` 持續保持 `hidden`（`isVisible() === false`）。
4. **按住看技能解說**：
   - 右欄技能列按住 `嗜血：近戰` → `#skill-tooltip-popover` 即時開啟（`x=344, y=126, width=280, height=82.78`，完整位於 `844×390` 內）顯示中文階級、名稱、已解鎖與解說；放手即隱藏。
   - `技能樹` 視窗內 4 階 7 粒純中文按鈕按住 `嗜血：近戰` → 浮窗開啟於 `x=46, y=143, width=280, height=82.78`；放手即隱藏。
5. **喪屍階段滑行、`#spawn-flash-slot` 與行動紀錄**：
   - 推進 `03A` → `03B` → `03C`：`[data-zombie-key]` 節點 `z_walker_1` 穩定複用並透過 inline `left`/`top` 平滑位移（`180.36px, 179.28px` → `182.16px, 341px`）。
   - `03C` 立即彈出 `.spawn-flash-card`（標題 `黑死病生怪`、`藍`、摘要 `街道：行屍 ×2`）。
   - 打開 `📜 紀錄` 全部 43 條 `.action-log-item` 均為純中文短句，零 `{` 原始 JSON、零英文事件碼、零內部 ID。
   - 檢視行動紀錄期間發現 `EVENTS.PHASE_CHANGED` 因 `StateMachine.js` 欄位名為 `to` 而顯示「進入新階段」，已即場修復並通過 `M2-8-04` 單元測試驗證回傳 `'進入喪屍行動'`。
6. **主控台與資產 HTTP 核實**：
   - 未捕獲 JS 錯誤 / `pageerror`：**0**。
   - 註：沙盒瀏覽器代理對本機 PNG 回傳 HTTP `403`（觸發 SVG 備援卡面）；另行以本機 `curl` 直連 `http://127.0.0.1:8765/` 核實：
     - `/Card/Zombic%20deck/01.png` → **HTTP 200**
     - `/Sprite/zombie_standee/walker-black-plague_standee.png` → **HTTP 200**
     - `/standtee/SAMSON.png` → **HTTP 200**
     - `/standtee/SILAS.png` → **HTTP 200**

---

## 測試與雜湊驗證摘要

- `npm test`：`tests 240`, `suites 27`, `pass 240`, `fail 0`, `cancelled 0`, `skipped 0`, `EXIT_CODE=0`
- `sha256sum -c core_sha256.txt`：**19/19 OK**（`data/*.json` × 5 + `src/core/*.js` × 14）
- `sha256sum -c release_sha256.txt`：**13/13 OK**

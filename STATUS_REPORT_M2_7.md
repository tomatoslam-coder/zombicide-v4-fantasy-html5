# STATUS_REPORT_M2_7.md — M2-7 白名單精準修復驗收報告

- **專案**：`tomatoslam-coder/zombicide-v4-fantasy-html5`
- **版本**：`M2-7`（更新時間：`2027-01-02 21:38`）
- **Service Worker 快取版本**：`zombicide-fantasy-v10`
- **驗收結論**：**PASS**（`npm test` 256/256 全數通過，`EXIT_CODE=0`；Playwright 1180×820 橫屏 0 `pageerror` / 0 `console.error`；`sha256sum -c core_sha256.txt` 與 `release_sha256.txt` 全數 `OK`）

---

## 一、白名單合規檢查

`git diff --stat src/core/ data/` 輸出：

```text
 src/core/ActionEngine.js | 13 ++++++++++++-
 src/core/Constants.js    |  1 +
 2 files changed, 13 insertions(+), 1 deletion(-)
```

- `data/*.json`：**0 改動**。
- `src/core/`：僅改動白名單允許之 `Constants.js`（新增 `EVENTS.DOOR_OPEN_FAILED`）與 `ActionEngine.js`（`#handleOpenDoor` 補齊 `accuracy` 與失敗事件廣播）。
- UI／PWA 白名單修改：`index.html`、`sw.js`、`src/ui/styles.css`、`src/ui/MapRenderer.js`、`src/ui/app.js`、`src/ui/SidebarRenderer.js`。
- 校驗與測試更新：`core_sha256.txt`、`release_sha256.txt`、新增 `tests/m2_7_ipad_gesture_door_roll_preview_undo.test.js`，以及更新 5 份舊測試中對 `sw.js` cache 版本字串的 `v10` 正則斷言。

---

## 二、五大修復任務摘要

### 任務 1：封面／標題頁版本號與更新時間 + SW 快取升級
- `index.html` 新增 `#title-version-badge` 顯示：`版本：M2-7 · 更新時間：2027-01-02 21:38`（同步新增 `#ui-action-toast` 供開門擲骰即時提示使用）。
- `src/ui/styles.css` 新增 `.title-version-badge` 樣式，顯眼顯示於封面版面且不遮擋操作按鈕。
- `sw.js` 將 `CACHE_NAME` 由 `zombicide-fantasy-v9` 升級至 `zombicide-fantasy-v10`，確保 iPad Safari 重新整理後強制載入新版檔案。

### 任務 2：修復 iPad 單指拖移失靈與雙指突然爆放大 (`src/ui/MapRenderer.js`)
- 移除 `pointerdown` 遇到 `button, .map-door-btn, .survivor-standee` 就直接 `return` 的限制；單指在互動元件上按下亦納入拖移追蹤。
- 單指移動超過 **8px**（`PAN_DRAG_THRESHOLD_PX = 8`）才切換為拖移狀態、啟用 lazy `setPointerCapture` 並設定 click 抑制旗標（`isClickSuppressed()`＋capture-phase click 攔截），未超過 8px 仍正常觸發選角／開門／點格。
- 雙指 `pinch` 加入起始最小距離 `PINCH_MIN_START_DIST = 32` 與死區門檻 `PINCH_DEADZONE_PX = 6`，以雙指中點平滑縮放，防止殘留指標或微幅抖動造成瞬間爆放大。
- 實作 `resetPointers()`，於 `pointerup`、`pointercancel`、`lostpointercapture`、`window blur` 及 `document visibilitychange` 徹底清理 `_activePointers` 與 `_pinch`。

### 任務 3：補齊開門擲骰點數顯示與失敗提示 (`Constants.js`, `ActionEngine.js`, `app.js`)
- `src/core/Constants.js` 新增 `EVENTS.DOOR_OPEN_FAILED = 'door:open_failed'`。
- `src/core/ActionEngine.js` `#handleOpenDoor`：
  - 擲骰開門失敗（`!opened`）時廣播 `EVENTS.DOOR_OPEN_FAILED`，payload 包含 `{ survivor_id, door_id, rolls, accuracy, noise_added, ap_spent: 1 }`。
  - 開門成功時 `EVENTS.DOOR_OPENED` 一併帶上 `accuracy`（與 `rolls`）。
- `src/ui/app.js`：`formatEventLogZh` 與非阻塞式 `#ui-action-toast` 清楚呈現擲骰結果（例如成功：「擲出 [5]（需 4+）成功開啟房門」；失敗：「擲出 [2]（需 4+）開門失敗，已增加噪音」）。

### 任務 4：角色「先檢視、後鎖定」(`app.js`, `SidebarRenderer.js`)
- 玩家階段尚未激活角色（`active_survivor_id === null`）時，點擊地圖倖存者立牌或側邊欄角色切換按鈕，只更新本地 `previewSurvivorId`／`inspectedSurvivorId` 顯示其裝備、背包、血量、AP、技能，**不再**立即呼叫 `engine.activateSurvivor()`。
- `SidebarRenderer.js` 顯示「`預覽中`」狀態標籤與「`▶ 開始行動`」按鈕（`data-cta="begin-action"`）；只有點擊「開始行動」或對預覽角色直接執行第一個實際動作時，才正式呼叫 `activateSurvivor()` 鎖定進入行動。

### 任務 5：純移動限定回棋 Undo (`app.js`, `SidebarRenderer.js`)
- 於 `src/ui/app.js` 匯出 `MoveUndoController` 與 `UNDO_INVALIDATING_EVENTS`，完全利用既有 `engine.exportSavePayload()`／`engine.loadFromSavePayload()` 於 UI 層運作（不破壞核心規則）：
  - 僅在執行純 `ACTION_TYPES.MOVE` 前推入快照。
  - 一旦觸發任何擲骰（攻擊、開門、護甲、重擲）、抽卡／揭房（搜索、刷怪、開門）、翻開／拾取目標標記、結束角色行動、階段切換或遊戲結束，立即清空 Undo 棧。
- `SidebarRenderer.js` 在 `canUndoMove` 為真時顯示「`↩ 回退一步`」（`data-cta="undo-move"`）；按下即還原純移動前的位置、AP 與地圖／面板狀態。

---

## 三、自動化測試與校驗結果

### 1. 全量 Node 測試 (`npm test`)
- **結果**：**256 / 256 PASS**（74 tests across 27 suites，`fail 0`，`EXIT_CODE=0`）。
- 新增回歸測試 `tests/m2_7_ipad_gesture_door_roll_preview_undo.test.js` 覆蓋：
  - `M2-7-T1`：封面版本標記、`#ui-action-toast` 與 `sw.js` `v10` 快取版本。
  - `M2-7-T2`：拖移 >8px 抑制 click、≤8px 放行 click、pinch 32px 最小距離與死區、`window blur` / `visibilitychange` / `pointercancel` 殘留指標清理。
  - `M2-7-T3`：開門失敗廣播 `DOOR_OPEN_FAILED`（含 `rolls` / `accuracy` / `noise_added` / `ap_spent: 1`）、開門成功 `DOOR_OPENED` 帶 `rolls` / `accuracy`、中文戰報格式化。
  - `M2-7-T4`：未鎖定時點擊角色不激活、保留 `active_survivor_id === null` 與 `▶ 開始行動` 按鈕。
  - `M2-7-T5`：純移動後 Undo 精準還原位置與 AP；一旦觸發擲骰／開門／搜索／結束行動即刻清空 Undo 棧不可回棋。

### 2. SHA-256 校驗
- `sha256sum -c core_sha256.txt`：全數 **OK**。
- `sha256sum -c release_sha256.txt`：全數 **OK**。

### 3. Headless Chromium 實機截圖驗證（1180×820 橫屏，`0 pageerror` / `0 console.error`）
- `screenshots/m2_7_title_version.png`：封面頁右上／底部清楚顯示 `版本：M2-7 · 更新時間：2027-01-02 21:38`。
- `screenshots/m2_7_preview_unlocked.png`：進入關卡後點擊角色僅進入「`Baldric 預覽中`」，側邊欄顯示 `▶ 開始行動`，未提前鎖定。
- `screenshots/m2_7_after_move_undo.png`：鎖定並執行純移動後顯示 `Baldric 行動中 ◆2 AP`，側邊欄行動區出現 `↩ 回退一步` 按鈕。

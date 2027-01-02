# STATUS_REPORT_M2_7 — 白名單精準修復驗收報告

- **專案**：Zombicide: Black Plague (V4 Fantasy) HTML5 正式版
- **倉庫**：`https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5` (`main`)
- **交付目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M2_7/`
- **白名單遵守**：僅修改 `index.html`、`sw.js`、`src/ui/styles.css`、`src/ui/MapRenderer.js`、`src/ui/app.js`、`src/ui/SidebarRenderer.js`、`src/core/Constants.js`、`src/core/ActionEngine.js`，以及雜湊清單（`core_sha256.txt`、`release_sha256.txt`）與測試檔（新增 `tests/m2_7_ux_touch_undo_fix.test.js`，同步放寬 5 份舊測試的 `sw.js` 兩位數版本號正則以相容 `v10+`）。其餘 17/19 核心與資料檔案 100% 未改動。

---

## 1. 修復明細

### 任務 1：封面／標題頁版本號與更新時間 + Service Worker 快取更新
- **`index.html` / `src/ui/styles.css`**：於封面卡片底部新增 `#title-version-badge`（金銅圓角徽章，不阻擋任何按鈕），顯示 `版本：M2-7 · 更新時間：2027-01-02 21:55`。
- **`sw.js`**：將 `CACHE_NAME` 由 `'zombicide-fantasy-v9'` 升版至 `'zombicide-fantasy-v10'`，確保 iPad Safari 重新整理後即時載入新版檔案。

### 任務 2：修復 iPad 單指拖移失靈＋雙指突然爆放大（`src/ui/MapRenderer.js`）
- **單指拖移放寬＋防誤觸**：移除 `pointerdown` 遇 `button, .map-door-btn, .survivor-standee` 直接 `return` 的限制；改為在移動超過 **8px**（`DRAG_THRESHOLD_PX = 8`）後才進入拖移並透過捕獲階段 `click` 監聽抑制該次點擊；未達 8px 仍正常觸發原本 click。
- **雙指縮放死區＋防爆放大**：加入 `PINCH_MIN_START_DIST = 32`、`PINCH_DEADZONE_PX = 6` 與 `PINCH_MAX_STEP_RATIO = 1.6`，起始距離不足或微幅抖動時不觸發縮放，異常跳幀時平滑重錨基準，並依雙指當前中點流暢縮放。
- **殘留指標徹底清理**：新增 `resetPointerState()` 並綁定於 `pointerup`、`pointercancel`、`lostpointercapture`、`window blur`、`document visibilitychange (hidden)`，同時在 `pointerdown` 清除超時殘留指標。

### 任務 3：開門擲骰判定點數顯示與失敗提示（`Constants.js`、`ActionEngine.js`、`app.js`）
- **`src/core/Constants.js`**：新增 `EVENTS.DOOR_OPEN_FAILED = 'door:open_failed'`。
- **`src/core/ActionEngine.js` (`#handleOpenDoor`)**：
  - 開門失敗（`!opened`）時廣播 `EVENTS.DOOR_OPEN_FAILED`，payload 包含 `{ survivor_id, door_id, rolls, accuracy, noise_added, ap_spent: 1 }`。
  - 開門成功時於 `EVENTS.DOOR_OPENED` 一併帶上 `accuracy` 與 `rolls`。
- **`src/ui/app.js` / `index.html` / `src/ui/styles.css`**：
  - `FantasyUiAdapter.subscribeAll` 訂閱 `EVENTS.DOOR_OPEN_FAILED`。
  - `formatEventLogZh` 格式化擲骰點數與目標值（例：「擲出 [5]（需 4+）成功開啟房門」、「擲出 [2]（需 4+）開門失敗，已增加噪音」）。
  - 新增 `#door-roll-toast` 非阻塞提示條，成功（綠框）與失敗（紅框）即時於畫面上方清晰呈現擲骰結果。

### 任務 4：角色「先檢視、後鎖定」（`src/ui/app.js`、`src/ui/SidebarRenderer.js`）
- 玩家階段尚未激活角色（`active_survivor_id === null`）時，點擊地圖倖存者立牌或側邊欄角色切換按鈕僅更新 `inspectedSurvivorId` 檢視裝備、背包、血量、AP、技能，**不再**立即呼叫 `adapter.activateSurvivor()`。
- 於右側角色面板提供顯眼金色「**▶ 開始行動**」按鈕（`data-cta="start-survivor-turn"`），按下後才正式鎖定激活該角色並展開行動選單。

### 任務 5：純移動限定回棋 Undo（`src/ui/app.js`、`src/ui/SidebarRenderer.js`）
- 於 `src/ui/app.js` 匯出 `MoveUndoManager`：僅在純 `ACTION_TYPES.MOVE` 前以 `adapter.exportSavePayload()` 壓入快照。
- 一旦發生任何不可逆事件（攻擊、開門成功／失敗、護甲骰、搜索抽卡、揭露建築、刷怪、拾取目標、施法、裝填、結束行動、階段切換、待決策彈窗、勝負結束等），立即清空 Undo 棧並隱藏「**↩ 回退一步**」按鈕。
- 點擊「**↩ 回退一步**」（`data-cta="undo-move"`）透過 `adapter.loadFromSavePayload()` 精準還原上一步純移動前的位置與 AP。

---

## 2. 測試驗證結果

- **新增回歸測試**：`tests/m2_7_ux_touch_undo_fix.test.js`（4/4 PASS）：
  1. `M2-7 Task 1`：驗證 `index.html` `#title-version-badge` 與 `sw.js` `zombicide-fantasy-v10`。
  2. `M2-7 Task 2`：Headless 模擬驗證 >8px 拖移可於立牌上觸發並抑制 click、<=8px 正常 click、<32px 雙指不爆放大、`window blur` / `pointercancel` / `visibilitychange` 完整清理殘留 pointer。
  3. `M2-7 Task 3`：驗證開門擲出 `[2]`（需 4+）廣播 `DOOR_OPEN_FAILED` 並帶 `rolls / accuracy / noise_added`，擲出 `[5]` 廣播 `DOOR_OPENED` 帶 `rolls / accuracy`，且 `formatEventLogZh` 輸出精準中文提示。
  4. `M2-7 Task 4 & 5`：驗證未鎖定預覽態渲染「▶ 開始行動」、純移動後 Undo 還原精確區域與 AP，以及結束行動／擲骰／抽卡等事件立即清空 Undo 棧。
- **全量 `npm test` 結果**：**256 / 256 PASS**（`suites 27 / pass 256 / fail 0 / skipped 0`，`EXIT_CODE=0`）。

---

## 3. 實機瀏覽器截圖驗收（`http://127.0.0.1:8765/?v=m27`，1024×600，0 JS Error）

| 驗收項目 | 驗證結果 | 證據截圖 |
| :--- | :--- | :--- |
| 封面版本標記 | 清晰顯示 `版本：M2-7 · 更新時間：2027-01-02 21:55`，無任何按鈕遮擋 | `m2_7_title_version.png` |
| 先檢視、後鎖定 | 切換檢視 Samson 時顯示裝備（短劍）、HP、AP、技能與金色 `▶ 開始行動` 按鈕，尚未鎖定亦無自動彈出扇形選單 | `m2_7_preview_before_lock.png` |
| 純移動限定 Undo | 按 `▶ 開始行動` 後純移動 1 格至 `9V:street_5`（AP `◆3 → ◆2`），右側即時出現 `↩ 回退一步`；點擊後還原原位與 `◆3 AP` 且按鈕消失 | `m2_7_move_undo.png` |

---

## 4. 雜湊校驗證明（SHA-256）

### `core_sha256.txt`（17/19 未變，僅更新白名單 `Constants.js` 與 `ActionEngine.js`）
- **原 `src/core/Constants.js`**：`7acec3ab0fbd93d8cbd3556fcbdb1fb04e81d19d0d86e49d482ecc4fa3819aa8`
- **新 `src/core/Constants.js`**：`c377628ad9ef90ea2e6c958b3091a0234d16f436f39e642494cb59dcc03e95d6`
- **原 `src/core/ActionEngine.js`**：`0d4366da53c09a8fb14a2155449e679b0ff1390738e90afd4871e6b4d51532ac`
- **新 `src/core/ActionEngine.js`**：`050b88c2a397b887669154dd97b423a4d9a37d83632edae4935c3a7350ed8821`
- **其餘 17 份檔案**（`data/*.json` ×5 + 其餘 `src/core/*.js` ×12）：更新前 `sha256sum -c` 全數 `OK`。
- **更新後 `sha256sum -c core_sha256.txt`**：**19/19 OK**。
- **更新後 `sha256sum -c release_sha256.txt`**：**13/13 OK**。

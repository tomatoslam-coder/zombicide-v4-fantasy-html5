# STATUS_REPORT_M2_6 — 白名單精準修復驗收報告

- **專案**：Zombicide: Black Plague (V4 Fantasy) HTML5 正式版
- **倉庫**：`https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5` (`main`)
- **交付目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M2_6/`
- **白名單遵守**：僅修改 `src/core/ActionEngine.js`、`src/ui/app.js`、`src/ui/ModalController.js`、`src/ui/MapRenderer.js`，以及對應雜湊清單（`core_sha256.txt`、`release_sha256.txt`）與測試檔（新增 `tests/m2_6_necro_door_fix.test.js`，同步更新 `tests/m1_2_actions_move_door_search.test.js` 舊 stub 斷言）。其餘 18/19 核心與資料檔案 100% 未改動。

---

## 1. 修復明細

### 任務 1：修復開門抽到死靈法師卡片冇生怪（`src/core/ActionEngine.js`）
- **位置**：`#spawnRoomsInOrder()`（L1539–1605）。
- **修復內容**：對齊 `ZombieEngine.js` 正式死靈法師處理邏輯：
  - 當 `s.miniature_pool.necromancer > 0`：
    1. 扣減模型池並於該 `roomId` 實際生成 1 隻 `necromancer`（寫入 `s.zombies[zid]`）。
    2. 新增 1 枚死靈法師生怪點（`is_necromancer_token: true`, `is_necro_spawn: true`, `color: 'necro'`, `is_active: true`）至 `s.active_spawn_tokens`。
    3. 廣播 `EVENTS.NECRO_SPAWNED` 與 `EVENTS.SPAWN_TOKEN_ADDED`，並記錄 `spawned: 1`。
    4. 於該 `roomId` 立即補抽 1 張刷怪卡結算（呼叫 `processRoom(roomId, 1)`，完整遵循 Double Spawn 規則）。
  - 當 `s.miniature_pool.necromancer <= 0`：
    - 推入 `INTERRUPT_TYPES.INT_EXTRA_ACTIVATION`（`zombie_type: 'necromancer'`, `zombie_link_allowed: false`）令場上死靈法師獲得額外行動。

### 任務 2：修復殺死靈法師後 `NECRO_REMOVE` 卡死（`src/ui/app.js`、`src/ui/ModalController.js`）
- **原因**：`CombatEngine.js` 送出的 payload 欄位為 `available_spawn_tokens`（物件陣列），而 UI 舊碼誤讀 `removable_token_ids`，導致空陣列無法高亮、無法點擊移除。
- **修復內容**：
  - 於 `src/ui/app.js` 新增並匯出相容 helper `getRemovableSpawnTokenIds(pPayload)`：
    ```js
    export function getRemovableSpawnTokenIds(pPayload) {
      if (Array.isArray(pPayload?.removable_token_ids)) {
        return pPayload.removable_token_ids.filter(Boolean);
      }
      return (pPayload?.available_spawn_tokens || [])
        .map((t) => (typeof t === 'string' ? t : t?.token_id || t?.id))
        .filter(Boolean);
    }
    ```
  - 全面替換 `app.js` 中 `refreshMatchView`、`onSpawnTokenClick`、`onZoneClick` 以及 `ModalController.js`（L1532–1553）的 `NECRO_REMOVE` 讀取邏輯，確認高亮標記、地圖點擊與 Modal 按鈕均可正常送出 `{ type: PENDING_INPUT_TYPES.NECRO_REMOVE, token_id }` 解除待決策狀態。

### 任務 3：修復地圖房門圖示嚴重錯位（`src/ui/MapRenderer.js`）
- **位置**：`computeDoorRenderPosition(door, zoneRects)`、`render()` 中 `zoneRects` 與 `doorsLayer`。
- **修復內容**：
  - 棄用原本兩格中心點平均 `(a.x + b.x) / 2, (a.y + b.y) / 2` 及密室門硬編碼 `y - 26`。
  - 改以 `zone_a` 與 `zone_b` 兩格的實際旋轉邊界框（`bbox_local_rotated`）計算共用水平／垂直牆線的重疊區段中點；若兩格邊界無直接重疊，則以兩格中心連線與兩格邊界框的射線交點中點作為退回方案（絕不回退中心點平均）。
  - 密室門（`VAULT_DOOR`）鉗位於宿主房間邊界框內部。
  - 僅修改視覺渲染座標，完全未更動 core `doors` 連接關係或開門判定。

---

## 2. 測試驗證結果

- **新增回歸測試**：`tests/m2_6_necro_door_fix.test.js`（4/4 PASS）：
  1. `M2-6 Task 1a`：開門抽到 `NECROMANCER` 卡（模型池 > 0）→ 驗證實際生成死靈法師、模型池扣減、新增死靈法師生怪點、廣播 `NECRO_SPAWNED` / `SPAWN_TOKEN_ADDED`、`spawned === 1`，並於同房補抽 1 張刷怪卡生成喪屍。
  2. `M2-6 Task 1b`：開門抽到 `NECROMANCER` 卡（模型池 === 0）→ 驗證推入 `INT_EXTRA_ACTIVATION`（`zombie_type: 'necromancer'`, `zombie_link_allowed: false`）。
  3. `M2-6 Task 2`：`NECRO_REMOVE` 僅帶 `available_spawn_tokens`（無 `removable_token_ids`）→ 驗證 `getRemovableSpawnTokenIds`、`ModalController` 渲染可點按鈕，以及實機 `GameEngine` 擊殺死靈法師後送出 `NECRO_REMOVE` 成功解除死鎖並停用選定生怪點。
  4. `M2-6 Task 3`：`computeDoorRenderPosition` 於 `quest_01`（含 `door_01_04`）、`quest_00`、`quest_02` 全門校驗，確認門座標精準貼合共用牆線而非中心平均，且密室門位於宿主房界內。
- **同步更新舊測試**：`tests/m1_2_actions_move_door_search.test.js`（M1-2-03 原先驗證舊 `INT_NECROMANCER_EVENT` stub，已更新為驗證真實生成死靈法師＋生怪點）。
- **全量 `npm test` 結果**：
  - `tests 252 / suites 27 / pass 252 / fail 0 / skipped 0`（`EXIT_CODE=0`）。

---

## 3. 實機瀏覽器截圖驗收（門位置貼牆確認）

於本機 `http://127.0.0.1:8765/?v=m26`（1024×600 橫屏，Console / Page Error = `0`）逐一實機開局檢視 3 個任務：

| 任務 | 渲染門總數 | 視覺驗證結果 | 證據截圖 |
| :--- | :--- | :--- | :--- |
| `quest_01`（M01 巨獸狩獵） | 13（9 普通門 + 4 密室門） | 所有房門（含中間長房門與板塊邊界門）均貼齊實際石牆／門口，無任何漂浮於房內或街道中央；密室門緊貼宿主房內 | `quest_01_doors.png` |
| `quest_00`（M00 死亡之舞） | 8（6 普通/鎖門 + 2 黃密室門） | 開啟門、紅門、藍鎖門、綠鎖門全數貼齊對應牆面／門口；密室門位置正確 | `quest_00_doors.png` |
| `quest_02`（M02 黑暗法典） | 10（6 普通/鎖門 + 4 密室門） | 全數紅/藍/綠門精準貼合共用牆線；黃/紫密室門與虛線連線清晰準確 | `quest_02_doors.png` |

---

## 4. 雜湊校驗證明（SHA-256）

### `core_sha256.txt`（18/19 未變，僅更新白名單 `ActionEngine.js`）
- **原 `src/core/ActionEngine.js`**：`400f0021046cb1c0bcc4fdc11e3e24c0f7293f04db15c1595ab0669511e90dd4`
- **新 `src/core/ActionEngine.js`**：`0d4366da53c09a8fb14a2155449e679b0ff1390738e90afd4871e6b4d51532ac`
- **其餘 18 份檔案**（`data/*.json` ×5 + 其餘 `src/core/*.js` ×13）：更新前 `sha256sum -c` 全數 `OK`（零改動）。
- **更新後 `sha256sum -c core_sha256.txt`**：**19/19 OK**。
- **更新後 `sha256sum -c release_sha256.txt`**：**13/13 OK**。

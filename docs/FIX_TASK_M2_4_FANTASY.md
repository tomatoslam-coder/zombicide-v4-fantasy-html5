# Zombicide V4 Fantasy — FIX_TASK_M2_4（GitHub 素材補推 ＋ UI 接漏全數收口）

**管線狀態**：`M1-1..M1-6 ALL PASS（核心鎖死）` → `M2-1..M2-3 PASS` → **▶ M2-4（線上倉庫嚴格重審補漏：補齊圖片素材 ＋ 補齊所有有參數行動／技能選擇器 ＋ 分傷 ＋ `PRIORITY_2_TARGET_CHOICE` ＋ 測試腳本同步） 目標 GitHub 倉庫**：`https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5` **交付資料夾**：`Zombicide V4/Fantasy/AG_Handoff_M2_4/` **最高紅線**：**14 個 `src/core/*.js` 與 5 個 `data/*.json` 絕對唯讀**（`core_sha256.txt` 19/19 雜湊必須與 M2-1/M2-2/M2-3 **100% 相同**）。所有 UI 嚴守 Dumb UI，不得寫入任何規則計算或假數據。


---

## 一、Blocking \#1 — 補推全部圖片素材至 GitHub 倉庫

經嚴格掃描線上倉庫，目前 GitHub 只有 85 個程式碼／數據／報告檔，**圖片素材為 0 檔**，`manifest.json` 與 `index.html` 指向的 `./Sprite/Spwarm/red_spawn.png` 亦為缺檔。

### 執行要求

1. 由 `Zombicide V4/Fantasy/` 完整同步以下素材資料夾至 GitHub 倉庫根目錄（與 `AssetRegistry.js` 路徑 100% 對齊）：
    - `fan_bp_framed/`（18 張地圖圖塊）
    - `standtee/`（6 位倖存者立牌：`CLOVIS.png`, `BALDRIC.png`, `NELLY.png`, `SILAS.png`, `SAMSON.png`, `ANN.png`）
    - `Card/`（`equipment/`、`Zombic deck/`、`aaahh.png`、`wounded.png`）
    - `Sprite/`（`Dashboard/`、`head/`、`zombie/`、`token/`、`Spwarm/`，特別確認 `Sprite/Spwarm/red_spawn.png` 存在）
    - `UI/`（`start page.jpeg`）
1. 確認 `.gitignore` **未**誤擋任何圖片副檔名（`.png` / `.jpg` / `.jpeg` / `.webp`）。
1. **驗證腳本**：於 `STATUS_REPORT_M2_4.md` 附上實測掃描結果——檢查 `AssetRegistry.js`、`index.html`、`manifest.json` 引用的所有靜態圖片路徑，**缺檔數必須為 0**。


---

## 二、Blocking \#2 — 補齊全部「有參數行動／技能」選擇器（消除空參數送出）

目前 `src/ui/app.js:598` 最後兜底寫 `adapter.performAction({ type: act.type })`，導致需要參數的行動／技能會空手送出而被核心拒絕。

### 執行要求（`src/ui/ModalController.js`, `src/ui/app.js`）

為以下行動補上完整的目標選擇彈窗／互動流程（全部選項均直讀 `getSnapshot()` / `getAvailableActions()` / `getLegalMoves()` / `getVisibleZones()`）：


1. **`ACTION_TYPES.TRADE`**（核心 `#handleTrade` 讀取 `intent.target_survivor_id`）：
    - 彈窗列出同區其他可交易隊友（`target_survivor_id`），確認後正確帶入 `target_survivor_id`（並銜接 `REORGANIZE` / 交換流程或傳入所選卡片清單）。
1. **`ACTION_TYPES.RELOAD`**（核心 `#handleReload` 讀取 `intent.weapon_instance_id`）：
    - 彈窗列出角色身上所有需要裝填（`needs_reload`）的武器，點選後送出 `{ type: ACTION_TYPES.RELOAD, weapon_instance_id }`。
1. **7 個主動技能選擇器**（禁止只送 `{ type: act.type }`）：
    - **`SPRINT`**：選擇最多 3 格內之合法目標區域（或依核心要求之移動路徑／`target_zone_id`）。
    - **`CHARGE`**：選擇 2 格內有殭屍之目標區域（`target_zone_id`）。
    - **`JUMP`**：選擇跨 1 格之合法落點（`target_zone_id`）。
    - **`SHOVE`**：選擇要推開的目標方向／區域（`target_zone_id`）並依核心簽名傳參。
    - **`BORN_LEADER`**：選擇要贈送免費行動的隊友（`target_survivor_id`）。
    - **`LIFESAVER`**：選擇要拉回的同視線／鄰區隊友（`target_survivor_id`）或目標格。
    - **`MANA_BLAST`**：選擇視線內目標區域（`target_zone_id`）。
    - *(註：開始寫 UI 參數前，請先核對 `src/core/ActionEngine.js` 對應 `#handle*()` 實際讀取的 `intent` 欄位名稱，確保 100% 精準對齊核心，絕不猜參數名。)*


---

## 三、Moderate \#3 — 補齊 `PRIORITY_2_TARGET_CHOICE` 專用中斷彈窗

- **觸發位置**：`src/core/CombatEngine.js:801`（`subtype: 'PRIORITY_2_TARGET_CHOICE'`）。
- **要求**：於 `ModalController.renderPendingInput()` 新增對應分支，列出所有並列第二順位的殭屍目標類型選項（不可跌落通用 `確認` 掣），玩家點選後將核心要求的回傳欄位送入 `resolvePendingInput()`。


---

## 四、Minor \#4 — 升級 `WOUND_ALLOC` 支援多人自由分傷

- **位置**：`src/ui/ModalController.js:562`。
- **現狀**：目前只有「全額分配給單一倖存者（`allocations: { [svId]: total }`）」，同區 2 位倖存者受 2 點傷時無法各分 1 點。
- **要求**：改為每位同區倖存者提供 `− / +` 分配計數器（顯示即時剩餘未分配點數，並標示各人目前 HP 與護甲值），僅當 `總分配點數 === total` 時啟用「確認分配」按鈕，送出完整 `allocations` 物件。


---

## 五、Minor \#5 — 同步 `package.json` 測試腳本

- 將 `package.json` 的 `scripts.test` 由原本只跑 `m1_1`–`m1_4`，更新為跑齊全部測試：


```
"test": "node --test tests/m1_*.test.js tests/m2_*.test.js"
```
[smart-chip]

---

## 六、驗收標準與交收清單（GitHub ＋ `AG_Handoff_M2_4/`）

1. **新增回歸測試（`tests/m2_4_wiring_gaps_and_assets.test.js`）**：
    - 驗證 `TRADE`、`RELOAD`、`SPRINT`、`CHARGE`、`JUMP`、`SHOVE`、`BORN_LEADER`、`LIFESAVER`、`MANA_BLAST`、`PRIORITY_2_TARGET_CHOICE`、`WOUND_ALLOC` 多人分傷的 UI 接線與核心 `ActionEngine` / `CombatEngine` 實際接收欄位完全吻合。
    - 驗證 `AssetRegistry.js`、`manifest.json`、`index.html` 指向的所有本機圖片路徑存在於倉庫（缺檔數 = 0）。
    - 驗證 `npm test` 實際跑滿全部 M1＋M2 測試（**100% PASS, 0 fail, 0 skip, `EXIT_CODE=0`**）。
1. **核心唯讀證明**：確認 `core_sha256.txt`（19/19）與 M2-3 **0 差異**，並重簽 `release_sha256.txt`。
1. **雙重交付**：
    - 全數變更（含所有圖片素材資料夾）**推上 `https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5 main` 分支**。
    - 上傳修改後的代碼檔（`.txt`）、`release_sha256.txt`、`tests/m2_4_wiring_gaps_and_assets.test.js.txt` 及 `STATUS_REPORT_M2_4.md` 至 `Zombicide V4/Fantasy/AG_Handoff_M2_4/`。


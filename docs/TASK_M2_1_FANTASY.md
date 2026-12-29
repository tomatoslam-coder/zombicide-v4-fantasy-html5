# Zombicide V4 Fantasy — M2-1 任務工單（Quest 4 補門 ＋ S1 UI 骨架移植與核心冒煙接線）

> **管線狀態**：`M1-1..M1-6 ALL GATE: PASS（核心 14 檔 12,305 行已鎖死）` → **▶ M2-1（本工單：Quest 4 兩門數據補丁 ＋ 移植 S1 UI 骨架對齊 Fantasy 核心 ＋ 冒煙通關）** → `M2-2（8 格 Dashboard ＋ 6 項 Fantasy 專屬互動）` → `M2-3（中世紀換皮 ＋ PWA 封版）` **交付資料夾**：`Zombicide V4/Fantasy/AG_Handoff_M2_1/` **S1 UI 移植母版**：`https://github.com/tomatoslam-coder/Zombie_game_V4`（`index.html`、`manifest.json`、`sw.js`、`src/ui/*`）

---

## 最高工程紅線（嚴格審計，違者退回）

1. **核心絕對唯讀**：**嚴禁修改任何 `src/core/*.js`**（14 個核心檔案的 SHA-256 必須與 M1-6 封版 `core_sha256.txt` **100% 一致**）。唯一允許改動之數據檔為下方 Part 0 的 `data/fantasy_quests.json`。  
2. **Dumb UI 鐵律**：`src/ui/*` 嚴禁自寫任何規則判斷、命中率計算、路徑推算或假數據；所有顯示與按鈕啟用狀態必須 100% 由 `GameEngine` 唯讀插座（`getSnapshot()`、`getAvailableActions()`、`getCombatPreview()`、`getSurvivorDashboard()`、`getQuestProgress()`、`getLegalMoves()`、`getVisibleZones()`）與 `EventBus` 驅動。  
3. **零 S1 殘留**：`src/ui/` 內對 `police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1` 掃描必須 **0 命中**。  
4. **無須外部 SVG**：小圖示直接使用簡潔 Inline SVG（劍／弓／法杖／盾／門／火／AP／噪音）或現有 PNG 素材即可。

---

## 一、Part 0 — 1 分鐘純數據修正（Quest 4 `Famine` 兩道官方漏門）

經核對官方《Black Plague》規則書 p.42 **Quest 4（Famine）** 地圖，確認 `data/fantasy_quests.json` 的 `quest_04.doors` 遺漏 2 道跨圖塊標準門（官方地圖共 11 道門，原檔僅 9 道）：

1. 於 `data/fantasy_quests.json` → `quest_04.doors` 追加以下 2 道門：  
   - **`door_04_10`**：`zone_a: 6R:street_1` ↔ `zone_b: 8R:room_1`（`color: "standard"`, `initial_state: "closed"`, `unlock_trigger: null`）  
   - **`door_04_11`**：`zone_a: 2R:street_5` ↔ `zone_b: 3R:room_4`（`color: "standard"`, `initial_state: "closed"`, `unlock_trigger: null`）  
2. 同步更新 `tests/m1_1_topology_all_quests.test.js` 全 11 關總門數斷言：`104` → `106`。  
3. 重跑 `node --test tests/m1_*.test.js`，確認 **205/205 PASS（0 fail, 0 skip）**，並重簽 `core_sha256.txt`（僅 `data/fantasy_quests.json` 雜湊更新，14 個 `src/core/*.js` 雜湊必須完全不變）。

---

## 二、Part 1 — 移植 S1 UI 骨架並對齊 Fantasy 核心 API

以 `https://github.com/tomatoslam-coder/Zombie_game_V4` 的 UI 為底板，完成以下 6 處精準移植與對接：

### 1\. PWA 與資料載入器（`index.html`, `manifest.json`, `sw.js`, `SaveManager.js`, `BrowserDataLoader.js`）

- `manifest.json` & `sw.js`：改名為 `Zombicide: Black Plague`，快取版本改為 `zombicide-fantasy-v1`。  
- `SaveManager.js`：`localStorage` key 前綴改為 `zombicide_fantasy_`。  
- `BrowserDataLoader.js`：改為載入 Fantasy 5 個鎖定 JSON（`zombicide_bp_tiles.json`、`fantasy_quests.json`、`survivors_bp.json`、`equipment_bp.json`、`spawn_bp.json`），直接傳入 `engine.boot(datasets)`。

### 2\. `AssetRegistry.js`（素材對齊 ＋ 防 S1 紅字鎖死 Fallback）

- 對齊 `Zombicide V4/Fantasy/` 實際素材路徑：  
  - 地圖圖塊：`fan_bp_framed/`（18 張圖塊）  
  - 倖存者立牌：`standtee/`（`CLOVIS.png`, `BALDRIC.png`, `NELLY.png`, `SILAS.png`, `SAMSON.png`, `ANN.png`）  
  - 卡牌：`Card/equipment/`、`Card/Zombic deck/`、`Card/aaahh.png`、`Card/wounded.png`  
  - 精靈與標記：`Sprite/Dashboard/`、`Sprite/head/`、`Sprite/zombie/`、`Sprite/token/`、`Sprite/Spwarm/`  
  - 封面：`UI/start page.jpeg`  
- **防紅字鎖死鐵律（杜絕 S1 `getZombieAsset is not a function` 事故）**：  
  - 明確匯出並統一 `getZombieAsset`、`getSurvivorAsset`、`getCardAsset`、`getTileAsset`、`getTokenAsset`。  
  - 任何缺圖、未知 ID 或載入失敗時，必須回傳安全佔位視覺（Canvas/Inline SVG Fallback）並僅輸出 `console.warn`，**嚴禁拋出未捕獲例外導致遊戲鎖死**。

### 3\. `MapRenderer.js`（保留 2.5D 鏡頭與 5 合 1 Token 群組，加入 Fantasy 圖層）

- **完整保留**：S1 2.5D 傾斜鏡頭、平移／縮放／旋轉、多邊形區域高亮、以及**每 5 隻小 Token 視覺合成 1 隻大 Token** 嘅群組顯示邏輯。  
- **徹底清除**：全部 32 處 S1 車輛（`car`、`police_car`、`pimp_car`）渲染代碼。  
- **新增 Fantasy 地圖元素**：  
  - 黃／紫 **Vault 門與地下室標記**  
  - **Necromancer** 立牌與專屬生成點標記  
  - **Dragon Bile / Dragon Fire** 區域火焰標記  
  - **藍／綠鎖門**與對應色目標標記

### 4\. `app.js`（清除車輛 ＋ 完成 7 個核心 API Adapter 對齊）

- 徹底清除全部 31 處 S1 車輛（`car` / `drive`）互動邏輯。  
- 完成以下 **7 個 API 命名／簽名對齊**（完全不改核心）：  
  1. `startMission` → `startQuest`  
  2. `getMissionList` → `getQuestList`  
  3. `advanceZombiesPhaseToEnd` → `advanceZombiesPhase`  
  4. `acknowledgeInterrupt` → `popInterrupt` / `resolvePendingInput`  
  5. 移除舊 `resolveBuildingSpawn`（Fantasy `OPEN_DOOR` 已自動處理建築開門生成）  
  6. 移除 `getRegisteredEvents` / `destroy`，改用 `engine.on` / `engine.off`  
  7. 全面接入 `getQuestProgress()`、`getCombatPreview()`、`getAvailableActions()`、`getSurvivorDashboard()`。

### 5\. `SidebarRenderer.js`、`ModalController.js`、`VfxController.js`、`styles.css`（M2-1 冒煙可用版）

- **M2-1 範圍**：先接通完整核心遊戲迴路（標題頁選關／選角 → 地圖渲染 → 選取倖存者 → 移動、開門、搜尋、基礎攻擊、結束回合 → 殭屍行動與生成階段推進 → 存檔／讀檔），並確保基礎面板與基礎彈窗零報錯運作。（完整 8 格 Dashboard 拖放／重排、全部 6 項 Fantasy 專屬彈窗及中世紀深度換皮將安排於 M2-2 與 M2-3 分批打磨。）

---

## 三、Part 2 — 驗收測試與交收清單（`AG_Handoff_M2_1/`）

1. **自動化冒煙測試（`tests/m2_1_ui_adapter_smoke.test.js`）**：  
   - 驗證 `AssetRegistry` 所有方法存在（含 `getZombieAsset`），且輸入未知 ID 時安全回傳 Fallback、0 拋錯。  
   - 驗證 UI Adapter 完整串接 `boot()` → `getQuestList()` → `startQuest('quest_04', ...)` → 驗證 `door_04_10` 與 `door_04_11` 可正常開門並走入 `8R:room_1` 與 `3R:room_4` → 移動／搜尋／攻擊／結束回合 → `advanceZombiesPhase()` → `exportSavePayload()` / `loadFromSavePayload()` 全鏈路 0 報錯。  
2. **全量回歸**：執行 `node --test tests/m1_*.test.js tests/m2_1_*.test.js`，必須 **100% PASS（0 fail, 0 skip, `EXIT_CODE=0`）**。  
3. **靜態掃描與雜湊證明**：  
   - `src/ui/` 對 S1 遺留關鍵字（`police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1`）為 **0 命中**。  
   - `STATUS_REPORT_M2_1.md` 附上 `core_sha256.txt` 對比，證明 14 個 `src/core/*.js` 雜湊與 M1-6 **100% 一致**。  
4. **上傳至 `Zombicide V4/Fantasy/AG_Handoff_M2_1/`**：  
   - `fantasy_quests.json`（更新版）、`m1_1_topology_all_quests.test.js.txt`、`core_sha256.txt`  
   - `index.html.txt`、`manifest.json.txt`、`sw.js.txt`、`styles.css.txt`  
   - 全部 `src/ui/*.js.txt`（`AssetRegistry`, `BrowserDataLoader`, `MapRenderer`, `ModalController`, `SaveManager`, `SidebarRenderer`, `VfxController`, `app`）  
   - `m2_1_ui_adapter_smoke.test.js.txt` 與 `STATUS_REPORT_M2_1.md`
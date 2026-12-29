# PROJECT\_RULES\_FANTASY.md — Zombicide V4: Fantasy (Black Plague) 正式版開發鐵律

- **專案名稱**：Zombicide V4 — Stage 2: Fantasy (Black Plague)  
- **目標技術棧**：Pure HTML5 / ES6 JavaScript (`src/core/` 純邏輯核心 \+ Node.js `node --test` 自動化測試；未來 M2/M3 接純 HTML5/CSS/JS Dumb UI)  
- **權威法典（唯一真相來源）**：  
  1. `SPEC_LOCK_V4_FANTASY.md`（6/6 Batches \+ `PATCH-F01`–`F10` \+ `F-ADJ-01`–`F-ADJ-26`，`DATA_LOCK_VERIFIED`）  
  2. `ZOMBICIDE_FANTASY_可執行版_v3.1.md`（49 節點閉合狀態機 \+ 守衛旗標 \+ 11 個 `PENDING_INPUT` 子決策）  
  3. `ZOMBICIDE_V4_FANTASY_SYSTEM_TEST_REPORT.md`（`EXT-01`–`EXT-15` 極端壓力測驗黃金用例）  
  4. 5 份已鎖定真實 JSON 數據檔（放於 `data/`）：  
     - `zombicide_bp_tiles.json`（18 塊板塊 `1R`–`9V`、138 區域）  
     - `equipment_bp.json`（71 張裝備卡 / 33 種卡面，含 6 張灰背起始卡 \+ 2 張藍背 Vault Artifact）  
     - `spawn_bp.json`（54 張喪屍卡 `#01`–`#54`）  
     - `survivors_bp.json`（6 名官方倖存者 \+ 4 個 `custom_fantasy_01`–`04` 自訂槽）  
     - `fantasy_quests.json`（11 個官方任務 `quest_00`–`quest_10`，0 錯誤驗證）

---

## 鐵律 1：正式版遊戲架構（嚴禁白盒、原型或測試殼）

1. 你正在編寫 **正式版遊戲（Production Game Engine）** 嘅底層核心，**絕對唔係白盒、Demo、原型或模擬測試殼**。  
2. 嚴禁在正式程式碼 (`src/core/`) 中出現任何 `TODO`、`FIXME`、`STUB`、`MOCK`、`placeholder`、空函式 `pass`/空 `return` 或硬編碼遊戲數值（所有板塊、裝備、喪屍卡、倖存者、任務規則必須 100% 由 `data/*.json` 讀取）。  
3. **嚴禁套用 Season 1 現代版規則**：不得出現汽車、暗渠（Manhole）、Molotov、舊版目標優先序（先打倖存者）或現代版 5 格背包。所有規則 100% 以黑死病 `SPEC_LOCK_V4_FANTASY.md` 為準。  
4. **無行數上限藉口**：不設 450 行檔案上限；嚴禁為節省行數或額度而壓縮、合併或省略任何節點與規則分支。若單一檔案職責過大，請按清晰職責拆分子模組，不可偷工減料。

---

## 鐵律 2：零 UI（M1 階段）＋強制 UI 通電插頭契約

1. **M1 階段絕對零 UI**：`M1-1` 至 `M1-6` 期間禁止建立任何 HTML、CSS、DOM 或畫面渲染檔案；`src/core/` 內除 `DataLoader.js`（Node 檔案讀取用）外，**嚴禁任何 `node:*`、`window`、`document`、`localStorage` 引用**，確保核心 100% 瀏覽器原生相容。  
2. **唯一對外 UI 通電插頭（三件套）**：未來 M2 Dumb UI 只能透過以下 3 個公開介面同核心通訊，因此每個節點從第一天就必須完整通電：  
   - **公開指令入口（`GameEngine` Public Intents）**：所有狀態變更必須經公開方法觸發（如 `boot()`, `startQuest()`, `resolvePendingInput()`, `activateSurvivor()`, `performAction()`, `endSurvivorActivation()`, `advanceZombiesPhase()`, `advanceEndPhase()`, `openInGameMenu()`, `closeInGameMenu()`, `exportSavePayload()`, `loadFromSavePayload()`）。  
   - **事件廣播匯流排（`EventBus` / `engine.on(event, fn)`）**：每一次狀態轉移、行動執行、擲骰、中斷壓棧／彈棧、待決策彈窗、噪音變動、勝負結算，都必須廣播帶完整結構化 payload 嘅強型別事件，供未來 UI 驅動動畫與刷新。  
   - **唯讀深拷貝快照（`engine.getSnapshot()` \+ 公開唯讀查詢方法）**：回傳完整深拷貝 SSOT 狀態（UI 修改回傳物件絕不可污染核心內部狀態），並提供唯讀查詢（如 `getQuestList()`, `getSurvivorRoster()`, `getEquipmentCatalog()`, `getLegalMoves()`, `getVisibleZones()`, `getZoneNoise()`, `getNoisePoolStatus()`）。  
3. **禁止私有滲透**：外部呼叫方與未來 UI 永遠不准存取 `_state`、`_eventBus` 或任何 `_` 開頭私有屬性。

---

## 鐵律 3：全分支覆蓋與零信任審計（嚴禁抽測當全過）

1. **禁止抽測**：如果某個項目有 N 種可能性（例如 11 個 Quest、18 塊地圖、71 張裝備、54 張喪屍卡、80 項技能、多種開門／攻擊／護甲／中斷分支），就必須 **逐一 N/N 實作兼 N/N 獨立測試**。**絕對不准只測頭 3 個就當 PASS**。  
2. **逐節點證明**：交回 `REPORT_M1_x.md` 時，必須按本批次任務書逐個節點 ID 列明：  
   - 實作檔案與精確函式／行號；  
   - UI 通電位對照（對應哪個 `GameEngine` 方法、廣播哪個 `EventBus` 事件、更新哪個 `getSnapshot()` 欄位）；  
   - 對應測試案例名稱與真實 CLI 執行結果。  
3. **完整原始碼與未刪減 CLI Log 必交**：每次審計必須一併提交：  
   - 該批次所有新增／修改嘅 `src/core/*.js` 完整原始碼；  
   - 該批次所有 `tests/*.test.js` 完整原始碼；  
   - 未經刪改嘅真實終端機執行輸出（含執行指令、逐條測試 PASS 紀錄與 `EXIT_CODE=0`）；  
   - 靜態掃描證據（確認 `src/core/` 無 `TODO|FIXME|MOCK|STUB|placeholder`、無 `window|document|localStorage`）。  
   - **只交摘要報告而無程式碼或無原始 Log，一律判定為 `EVIDENCE_MISSING (REJECT)`**。  
4. **分批把關（STOP GATE）**：每完成一個批次（`M1-1` → `M1-6`），必須停喺 STOP GATE 等 Gemini 逐行審核並發出 `GATE PASS` 後，先准進入下一批次。
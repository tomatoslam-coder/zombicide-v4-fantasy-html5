# TASK\_M1\_2\_FANTASY — Batch 2/6: ActionEngine, 8-Slot Dashboard, Building/Search Interrupts & Escape

> **Project**: Zombicide V4 Stage 2 — Fantasy (Black Plague) Production Core Engine (`Pure ES6 JS`, Zero UI)  
> **Status**: M1-1 `GATE PASS` (33/33 PASS, 0 defects) → **M1-2 ACTIVE**  
> **Target Handoff Folder**: `Google Drive / Zombicide V4 / Fantasy / AG_Handoff_M1_2/`  
> **Mandatory Compliance**: `PROJECT_RULES_FANTASY.md` \+ `SPEC_LOCK_V4_FANTASY.md` \+ `ZOMBICIDE_FANTASY_可執行版_v3.1.md`

---

## 0\. 紅線重申（Zero Shortcuts / Zero Sampling）

1. **正式版生產代碼**：本批次必須將 M1-1 中 `GameEngine.performAction()` 的臨時守衛替換為完整生產級 **`ActionEngine.js`** \+ **`InventoryManager.js`**，絕不允許保留任何 stub、TODO、mock 或硬編碼假資料。  
2. **零抽樣測試**：以下 **14 個節點 (`M1-2-01` \~ `M1-2-14`)** 的每一個動作、每一個前置守衛（合法與非法路徑）、每一個 `PENDING_INPUT` 分支與每一個中斷堆疊路徑，都必須有獨立單元測試與斷言。  
3. **100% 瀏覽器原生 ES6**：`src/core/` 除 `DataLoader.js` 外嚴禁任何 `node:*` import，且全核心嚴禁 `window` / `document` / `localStorage`。  
4. **向後相容**：所有 M1-1 的 33 個測試必須繼續 **100% 全綠通過**（不可破壞任何既有 API 或契約）。

---

## 1\. 本批次須交付檔案（放入 `AG_Handoff_M1_2/`）

1. `REPORT_M1_2.md`（含 14 節點證據對照表 \+ 完整無刪節 CLI 測試輸出 \+ UI 通電對照表）  
2. 新增／修改之核心原始碼（以 `.js.txt` 上載以便雲端審查）：  
   - `src/core/InventoryManager.js.txt`（新增：8 格 Dashboard、裝備槽規則、Three Hands 守衛、溢出暫存）  
   - `src/core/ActionEngine.js.txt`（新增：全玩家行動執行器、`INT_BUILDING_SPAWN`、`INT_AAAHH_SPAWN`、`ESCAPE`）  
   - `src/core/Constants.js.txt`（更新：新增行動類型與事件常數）  
   - `src/core/GameState.js.txt`（更新：`pending_overflow_card`、`active_enchantments`、`zombie_link_saved_context` 等 SSOT 欄位）  
   - `src/core/StateMachine.js.txt`（更新：`SURVIVOR_ACT_END` 一次性守衛 \+ `Rotten` 回合末掛鉤 \+ `Zombie link` 上下文還原）  
   - `src/core/GameEngine.js.txt`（更新：完整接線 `performAction()`、`getAvailableActions()`、`getSurvivorDashboard()` 及 `PENDING_INPUT` 對應處理器）  
3. 新增之獨立測試檔（以 `.test.js.txt` 上載）：  
   - `tests/m1_2_inventory_dashboard.test.js.txt`  
   - `tests/m1_2_actions_move_door_search.test.js.txt`  
   - `tests/m1_2_trade_vault_obj_escape_plugs.test.js.txt`

---

## 2\. 14 個強制節點規格與驗收標準

### `M1-2-01` 8 格 Dashboard 與裝備槽管理（`InventoryManager.js`）

- **結構**：每位倖存者精確 8 格：`hand_left` (1)、`hand_right` (1)、`body_slot` (1)、`backpack` (5 格陣列)。  
- **護甲槽紅線**：`body_slot` **只接受** `slot_type === 'body'`（護甲牌）；將武器、魔法、消耗品放入 `body_slot` 必須拋錯拒絕。  
- **Three Hands / Spellbook 守衛（`F-ADJ-09`）**：支援第三手持／法術書配置，但單次行動中生效的裝備／法術卡**最多 2 張**，嚴禁同時觸發 3 張（超額須觸發 `COMBAT_TACTIC_CHOICE` 或拒絕）。  
- **裝備實例唯一性**：所有裝備卡具唯一 `instance_id`，移動／交易／棄置全程不可複製或憑空消失。

### `M1-2-02` `MOVE` 行動

- **AP 消耗**：`1 + 離開格內喪屍數` AP（若角色具 `slippery` 技能旗標則無視喪屍加費，只耗 1 AP）。  
- **守衛**：目標格必須與當前格存在 `is_open === true` 的邊（`OPEN`、已開啟 `DOOR` 或已開啟 `VAULT_DOOR`）；關閉／上鎖門、非相鄰格或 AP 不足必拒絕。  
- **結果**：更新 `survivor.zone_id`，發出 `survivor:moved`，自動觸發存檔快照更新。

### `M1-2-03` `OPEN_DOOR` 行動 \+ `INT_BUILDING_SPAWN` \+ `ROOM_ORDER_CHOICE`

- **前置守衛**：  
  - 門必須與角色所在格相連且 `is_open === false`。  
  - 若 `door.is_locked === true`（例如未解鎖的彩門或 Vault 鎖門），必須拒絕（回傳明確錯誤碼 `DOOR_LOCKED`）。  
  - 角色雙手（或有效手槽）必須持有可開門裝備（依 `equipment_bp.json` 屬性；依裝備為靜音或發聲決定是否呼叫 `addNoiseTokens(zone_id, 1)` 並設 `combat_or_noise_this_turn = true`）。  
- **首次開啟普通建築門（`!building.is_revealed`）**：  
  - 標記 `building.is_revealed = true`，透過 `INT_STACK` 壓入 `INT_BUILDING_SPAWN`。  
  - **多房建築（`room_zone_ids.length > 1`）**：開啟 `PENDING_INPUT -> ROOM_ORDER_CHOICE`，由玩家指定各房抽卡順序後再依序抽卡刷怪。  
  - **單房建築（`room_zone_ids.length === 1`）**：直接對該房抽卡刷怪。  
  - **`PATCH-F04` Double Spawn 傳遞佇列**：使用 `pending_next_zone_draws` 計數佇列；抽中 `DOUBLE_SPAWN` 時將 \+2 抽卡數傳遞至指定順序的下一間房；若是單房或尾房則原地回繞抽 2 張。  
  - **模型耗盡／Necromancer 處理**：若刷怪時模型池耗盡，經 `INT_STACK` 壓入 `INT_EXTRA_ACT`；若抽中 `NECROMANCER` 卡，經 `INT_STACK` 壓入 `INT_NECROMANCER_EVENT`（保留完整 payload 供 M1-4 接線）。  
- **免刷怪守衛**：  
  - 開啟 **Vault 門** 絕不觸發 `INT_BUILDING_SPAWN`。  
  - 已揭露建築（`building.is_revealed === true`）再開其他門絕不重複刷怪。

### `M1-2-04` `SEARCH` 行動 \+ `INT_AAAHH_SPAWN` \+ `DESTINY_AAAHH_CHOICE`

- **前置守衛**：角色必須位於 `zone.searchable === true` 的 `BUILDING` 格（**Street 與 Vault 嚴禁搜索**）、該格 **0 隻喪屍**、且本回合尚未搜索（`has_searched_this_turn === false`）。  
- **抽卡與雙空保護**：從 `equipment_deck` 抽 1 張（具 `search_plus_1_card` 旗標則抽 2 張）；牌庫空時自動洗入 `equipment_discard`；若**牌庫與棄牌堆雙空**，安全回傳 0 張卡而不報錯當機（`F-ADJ-25`）。  
- **`Aaahh!!` 中斷流程（`NODE_FH2_02`, `PATCH-F08`, `F-ADJ-24`）**：  
  - 若角色解鎖 `destiny` 且 `destiny_used_this_turn === false`：開啟 `PENDING_INPUT -> DESTINY_AAAHH_CHOICE`（選擇「棄置並重抽 1 張」或「接受」）。  
  - 若選棄置：`destiny_used_this_turn = true`，`Aaahh!!` 入棄牌堆並重抽 1 張；若重抽仍為 `Aaahh!!`，因本回合 `Destiny` 已消耗，直接結算刷怪，**零無限循環**。  
  - 若接受（或無 `Destiny`）：經 `INT_STACK` 壓入 `INT_AAAHH_SPAWN`，於角色所在格放 1 隻 Walker；若 `miniature_pool.walker === 0`，經 `INT_STACK` 壓入 `INT_EXTRA_ACT`（標記 `zombie_link_allowed: false`）。  
  - **不中斷後續**：觸發 `Aaahh!!` 後不得取消 `Search: +1 card` 的其餘抽卡或搜索後的免費整理窗口。

### `M1-2-05` `BACKPACK_OVERFLOW_CHOICE`（`HOOK-F02`, `F-ADJ-09`）

- 當 `SEARCH`、`TRADE` 或 `TAKE_VAULT_ITEM` 獲得新卡而角色 8 格已滿（或護甲/手槽無合法空位）時，新卡**必須**暫存於 `state.pending_overflow_card`，並開啟 `PENDING_INPUT -> BACKPACK_OVERFLOW_CHOICE`。  
- 玩家可選擇：① 棄置指定舊裝備槽之卡片（移入 `equipment_discard`）並放入新卡；② 直接棄置新卡（移入 `equipment_discard`）。  
- 未解決前鎖定所有其他行動，且 `exportSavePayload()` / `loadFromSavePayload()` 必須完整保留 `pending_overflow_card` 與彈窗狀態（殺 App 重開不吞卡）。

### `M1-2-06` `REORGANIZE` 與 `TRADE` 行動

- **`REORGANIZE`**：耗 1 AP（若處於搜索後免費整理窗口則耗 0 AP），可自由調換自身 8 格裝備位置或棄置裝備至 `equipment_discard`，全程執行 `body_slot` 護甲守衛。  
- **`TRADE`**：耗 1 AP，與**同一格**內另 1 名 `is_in_play` 倖存者交換裝備，雙方同時可免費整理各自 8 格；跨格或目標已撤離／陣亡必拒絕；接收方超載須觸發 `BACKPACK_OVERFLOW_CHOICE`。

### `M1-2-07` `TAKE_VAULT_ITEM` 行動（`F-ADJ-05`）

- 耗 1 AP，僅限角色位於 `zone_type === 'VAULT'` 且格內無喪屍（或指定目標物品存在於 `vault_artifacts` / `custom_contents`）時可執行。  
- 取得指定神器（如 `inferno`、`orcish_crossbow`）或任務特製物品（如 Quest 08 Yellow Vault 的 `dragon_bile` / `torch`、Quest 10 Violet Vault 的 4 瓶 `dragon_bile`），滿格時走 `BACKPACK_OVERFLOW_CHOICE`。

### `M1-2-08` `TAKE_OBJECTIVE` 行動

- 耗 1 AP，僅限角色所在格存在未拾取之 Objective token。  
- 標記 `obj.is_taken = true`、給予 `quest.objectives.xp_per_objective`（預設 5 XP）、重算 `team_max_danger_level`、若跨過 7/19/43 XP 門檻壓入 `INT_XP_LEVEL_UP`、執行該 Objective 關聯的 `unlock_trigger`（如有對應彩門／Vault 解鎖），並執行 `CHECK_WIN_LOSS`。

### `M1-2-09` `MAKE_NOISE` 行動

- 耗 1 AP，呼叫 `TopologyEngine.addNoiseTokens(zone_id, 1)`（嚴格遵守 18 枚實體噪音池上限 `F-ADJ-04`），並設 `combat_or_noise_this_turn = true`。

### `M1-2-10` `RELOAD` 行動

- 耗 1 AP，將手上指定 `reload === true` 且 `is_loaded === false` 的武器重裝為 `is_loaded = true`；若未裝備或已上膛則拒絕。

### `M1-2-11` `ENCHANT` 行動（附魔魔法）

- 耗 1 AP，施放手上裝備的附魔魔法卡（依 `equipment_bp.json` 之附魔類型，支援 Range / LOS 檢定與噪音判定），將效果寫入 `state.active_enchantments` 並發出 `enchantment:cast` 事件。

### `M1-2-12` `ESCAPE` 行動（`NODE_FH2_08`, `PATCH-F01`, `F-ADJ-20`）

- **三條件同時成立守衛（缺一必鎖定拒絕）**：  
  1. 處於該角色回合末（`ap_remaining === 0` 或透過結束啟動撤離路徑）— 行動中途有剩餘 AP 時直接 `ESCAPE` 除非同時結束啟動，否則依守衛鎖定；明確測試「仍有 AP 中途試圖撤離被拒」與「回合末撤離成功」。  
  2. 位於 `quest.exit_zone` 且 **該格 0 隻喪屍**。  
  3. 任務前置目標（如 Quest 7 需取齊目標）已全部完成。  
- **結果**：耗 0 AP；設 `has_escaped = true`、`is_in_play = false`、`zone_id = null`（裝備隨角離場、不再計噪音、不再成為喪屍目標），重算 `team_max_danger_level`，直接銜接 `SURVIVOR_ACT_END`。

### `M1-2-13` `SURVIVOR_ACT_END`、`Rotten` 掛鉤與 `Zombie link` 上下文守衛

- 結束角色啟動時標記 `has_activated_this_turn = true`；若角色具 `rotten` 且 `combat_or_noise_this_turn === false`，設 `rotten_active = true`（`PATCH-F06B`）。  
- **一次性勝負檢查守衛**：以 `win_loss_checked_for = "${survivor_id}:${round}:${activation_seq}"` 確保單次啟動結束只呼叫 `CHECK_WIN_LOSS` 一次，未分勝負即分流至 `F_STATE_02` 或 `F_STATE_03A`（零無限迴圈）。  
- **`Zombie link` 獨立上下文守衛**：提供 `enterZombieLinkActivation(linkedSurvivorId)` / `exitZombieLinkActivation()` 完整上下文保存與還原（保存原啟動者的 `active_survivor_id`, `ap_remaining`, `free_actions`, `has_activated_this_turn`），插隊結束後**不標記原角色完成**且精確還原原角色 AP。

### `M1-2-14` 生產級 UI 通電介面（Dumb UI Contract）

- `engine.performAction(intent)`：統一行動入口，回傳結構化結果，非法操作必拋出明確錯誤碼並發出 `action:rejected`。  
- `engine.getAvailableActions(survivorId)`：唯讀查詢，回傳當前角色所有合法動作列表、各動作 AP 費用、可移動目標格、可開門清單、是否可搜索、是否可撤離（供未來 UI 直接綁定按鈕開關，UI 零規則計算）。  
- `engine.getSurvivorDashboard(survivorId)`：回傳深拷貝 8 格裝備快照。  
- 必須發出的 `EventBus` 事件：`action:executed`、`action:rejected`、`survivor:moved`、`door:opened`、`building:revealed`、`search:resolved`、`inventory:updated`、`objective:taken`、`survivor:escaped`、`enchantment:cast`、`weapon:reloaded`。

---

## 3\. 驗收交付指令

完成後請執行：

```sh
node --test tests/m1_1_*.test.js tests/m1_2_*.test.js
```

確保 **M1-1 \+ M1-2 全部測試 100% PASS（0 fail, 0 skipped）**，並將完整原始碼（`.js.txt`）、測試檔（`.test.js.txt`）與 `REPORT_M1_2.md` 上載至 Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_2/` 後通知審計。
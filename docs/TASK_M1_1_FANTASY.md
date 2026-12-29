# TASK\_M1\_1\_FANTASY — Batch 1 / 6：數據層、空間拓撲、視線與噪音、主狀態機骨架與 UI 通電插頭

- **狀態**：APPROVED TO EXECUTE（M1 分 6 批執行，本批為第 1 批；完成後必須停於 STOP GATE 等審核）  
- **專案目錄建議**：`/home/antigravity/zombicide-v4-fantasy-html5/`（全新獨立目錄，嚴禁與 Season 1 混放）  
- **開發模式**：**正式版遊戲核心（Production Core Engine）** — 非白盒、非原型、非測試殼、零 UI  
- **必讀法典與數據（全部位於 Google Drive `Zombicide V4/Fantasy`）**：  
  - `PROJECT_RULES_FANTASY.md`（先讀並嚴格遵守全部 3 條鐵律）  
  - `SPEC_LOCK_V4_FANTASY.md`（`F-CORE`, `HOOK-F01`, `HOOK-F06`, `F-ADJ-01`–`06`, `F-ADJ-17`, `F-ADJ-26`, `PATCH-F01`, `PATCH-F07`, `PATCH-F09`, `PATCH-F10`）  
  - `ZOMBICIDE_FANTASY_可執行版_v3.1.md`（49 節點閉合流程）  
  - 複製 5 份真 JSON 至本機 `data/`：`zombicide_bp_tiles.json`, `equipment_bp.json`, `spawn_bp.json`, `survivors_bp.json`, `fantasy_quests.json`

---

## 一、M1 六批總覽（禁止跨批偷跑，亦禁止壓縮任何節點）

| 批次 | 負責模組 | 涵蓋範圍 |
| :---: | :---- | :---- |
| **M1-1（本批）** | `DataLoader`, `EventBus`, `GameState`, `TopologyEngine`, `StateMachine`, `GameEngine` | 數據校驗、18 板塊/11 任務拓撲、LOS/Vault/噪音、主狀態機、`INT_STACK` \+ `PENDING_INPUT`、`START_EQUIP_ALLOC`、全套 UI 通電插頭 |
| M1-2 | `ActionEngine` | 玩家階段全行動、8 格 Dashboard（Hands/Body/Three Hands/Backpack）、開門與 `INT_BUILDING_SPAWN`、搜索與 `INT_AAAHH_SPAWN`、`ESCAPE` |
| M1-3 | `CombatEngine` | 近戰/遠程/魔法/龍火、雙持/匕首、肉盾擋彈牆、友軍誤傷、4 層減傷與 `INT_ARMOR_ROLL`、重裝、XP 升級與陣亡 |
| M1-4 | `ZombieEngine` | 喪屍首輪 Attack→Move、零噪音不動、Runner 二動、Double Spawn 佇列回繞、模型耗盡、Necromancer 5 分支與 Cabals |
| M1-5 | `SkillEngine` | 黑死病全 80 項官方技能逐項實作與 80/80 獨立測試（零抽樣） |
| M1-6 | `QuestRulesEngine` \+ Save/Load \+ `EXT-01`\~`15` | 11 個官方任務完整特規、15 項極端壓力測試全過、`exportSavePayload`/`loadFromSavePayload` 中途讀檔續跑、`core_sha256.txt` 封版 |

---

## 二、M1-1 必實作節點清單（15 個節點，逐一交付不可合併省略）

你必須建立以下正式版核心檔案（`src/core/`，純 ES6 Module，除 `DataLoader.js` 外零 `node:*`、零 DOM）：

1. `src/core/Constants.js`（階段列舉、中斷類型、11 種 `PENDING_INPUT` 類型、65 模型庫上限、18 噪音池上限、4 龍膽上限、4 危險等級閾值 0/7/19/43）  
2. `src/core/EventBus.js`（強型別事件匯流排：`on`, `off`, `once`, `emit`, `clear`, `getListenerCount`）  
3. `src/core/DataLoader.js`（Node 讀取）+ `src/core/DataValidator.js`（**純 JS 瀏覽器相容** Schema 與完整性校驗器，未來瀏覽器直接重用）  
4. `src/core/GameState.js`（SSOT 唯一狀態容器 \+ 深拷貝 `getSnapshot()`，涵蓋 `SPEC_LOCK_V4_FANTASY.md` 第三章全部變數與一次性守衛旗標：`start_equip_allocated`, `win_loss_checked_for`, `interrupt_check_token`, `menu_return_to`, `pending_next_zone_draws`, `loud_zone_id`, `spawn_queue_snapshot`）  
5. `src/core/TopologyEngine.js`（動態依 `rotation_deg` `0/90/180/270` 旋轉並拼接多塊板塊之邊界連通性、雙向門狀態、Vault 門連接、`blocks_los=true`、N/S/E/W 正交直線 LOS、建築房間連通分組、喪屍 BFS 噪音尋路含 Vault 通道與全圖 0 噪音不動守衛）  
6. `src/core/StateMachine.js`（主狀態流轉 \+ `INT_STACK` LIFO 壓棧／彈棧 \+ `interrupt_check_token` 防重查守衛 \+ `PENDING_INPUT` 暫停／解決分發 \+ `CHECK_WIN_LOSS` 全域勝負判定 \+ `F_STATE_99` 硬停機）  
7. `src/core/GameEngine.js`（唯一對外公開插頭：整合上述模組、提供完整 UI 意圖方法、唯讀查詢方法、事件轉發與 Fail-Loudly 錯誤拋出）

### 必交節點 ID 與 UI 通電位對照表（每一項都必須有實作 \+ 通電位 \+ 獨立測試）

| 節點 ID | 核心規格要求（引用法典） | 必要 UI 通電位（Intent / EventBus / Snapshot） |
| :---- | :---- | :---- |
| `DATA_JSON` | 讀取並校驗 5 份真實 JSON：18 板塊/138 區、71 裝備/33 種、54 喪屍卡 `#01–#54`、6 官方+4 自訂倖存者、11 任務 `00–10` | `getQuestList()`, `getSurvivorRoster()`, `getEquipmentCatalog()` |
| `APP_BOOT` | `engine.boot(datasets)` 執行完整 Schema/張數/拓撲校驗；成功廣播 `app:boot_ready` | Intent: `boot()` → Event: `app:boot_ready` → Snap: `app_state === 'APP_TITLE'` |
| `APP_ERROR` | 故意破壞任何 JSON（缺檔/錯張數/壞板塊/壞門）必失敗並鎖死進入遊戲，嚴禁靜默進入 `APP_TITLE`；支援 `retryBoot()` | Event: `app:boot_error` (含檔名與詳細原因) → Snap: `app_state === 'APP_ERROR'`, `boot_errors[]` |
| `RULE_PRIORITY` | 建立規則優先級常數與解析輔助：`QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY` (`F-ADJ-26`) | 公開查詢 `getActiveQuestOverrides()` |
| `SSOT_CORE` | 所有狀態只存於 `GameState`；`getSnapshot()` 必回傳深拷貝，外部竄改回傳物件絕不影響內部狀態 | `getSnapshot()` 深拷貝不變性測試 |
| `TOPOLOGY_NOISE` | 18 板塊旋轉拼接、嚴禁對角移動、N/S/E/W 直線 LOS、建築內隔開門最多看 1 格、Vault 門永 `blocks_los=true` 但參與 BFS 尋路 (`F-ADJ-05`)、18 枚實體噪音池上限 (`F-ADJ-04`)、全圖 0 噪音不動守衛 (`PATCH-F07`) | `getLegalMoves(zoneId)`, `getVisibleZones(zoneId)`, `getZoneNoise(zoneId)`, `getNoisePoolStatus()`, `computeZombiePaths(fromZoneId)`；Event: `noise:updated` |
| `F_STATE_00` | 依 Quest 規則驗證人數（一般 2–6 人 `F-ADJ-01`；Q04 強制 6 人 `F-ADJ-26`）、鋪圖/門/Vault/目標/初始喪屍、執行全 11 任務 `deck_modifications`（Q00 移出 `#41–#46`、Q08 移出龍膽與火把並各置 1 入黃 Vault、Q10 移出 4 龍膽入紫 Vault）、分離 6 灰背與 2 藍背；**守衛：`start_equip_allocated=false` 時絕不可入 `F_STATE_01`** | Intent: `startQuest(questId, survivorIds, opts)` → Event: `quest:setup_started`, `pending_input:opened` (`START_EQUIP_ALLOC`), `quest:setup_completed` → Snap: `current_phase`, `start_equip_allocated`, `zones`, `doors`, `vaults`, `decks` |
| `START_EQUIP_ALLOC` | 透過 `PENDING_INPUT` 手動分配 6 張灰背卡（每人至少 1 張；\<6 人時剩餘灰背卡洗入裝備牌庫；藍背 Vault 絕不洗入標準牌庫 `F-ADJ-02`）；完成後設 `start_equip_allocated=true` 且不可重複分配 | Intent: `resolvePendingInput({ type: 'START_EQUIP_ALLOC', allocations })` → Event: `pending_input:resolved`, `survivor:equipment_updated` |
| `F_STATE_01` | `round_number += 1`；僅對 `is_in_play === true`（存活且未撤離）重置 `has_activated_this_turn=false`、基礎 AP（Blue=3 / Yellow+=4）、`searched_this_turn=false`、`killed_zombie_this_round=false`、Enchantment 每回合標記；重算 `team_max_danger_level` | Event: `phase:round_started` → Snap: `round_number`, `current_phase === 'F_STATE_02_PLAYERS_PHASE'`, `team_max_danger_level` |
| `F_STATE_02` | 單人全隊自由選未啟動之在場存活者進入啟動（嚴禁重複啟動同一人，無 First Player 輪換 `F-ADJ-01`）；若 0 名待啟動者自動安全防呆轉入 `F_STATE_03A` | Intent: `activateSurvivor(survivorId)`, `endPlayersPhase()` → Event: `survivor:activated`, `phase:changed` |
| `F_STATE_04` | 清除全圖普通 `noise_tokens` 歸還 18 枚實體池（**保留 `loud_zone_id` 跨回合存續**）、所有 `reload` 武器自動免費重裝 `is_loaded=true`、結算 `Regeneration`（存活者清零 Wounds）、觸發 `CHECK_WIN_LOSS` 後返 `F_STATE_01` | Intent: `advanceEndPhase()` → Event: `phase:end_resolved`, `noise:cleared` |
| `INT_STACK` | 通用 LIFO 堆疊 `InterruptFrame(frame_id, type, caller_state, payload)`；支援巢狀壓棧（A→B→C 嚴格按 C→B→A 彈回原 `caller_state`）；使用一次性 `interrupt_check_token` 送 `CHECK_WIN_LOSS` 一次，防止無限循環 | Event: `interrupt:pushed`, `interrupt:popped` → Snap: `interrupt_stack` |
| `PENDING_INPUT` | 支援全部 11 種 `PENDING_INPUT` 類型註冊與暫停守衛（未 resolve 前拒絕任何其他行動指令）；resolve 後恢復原呼叫點並遞增 token | Intent: `resolvePendingInput(response)` → Event: `pending_input:opened`, `pending_input:resolved` → Snap: `pending_input` |
| `CHECK_WIN_LOSS` | 全域勝負分流：① 達成 Quest Objectives → `WIN`；② `count(is_alive === true) === 0`（絕不可用 `is_in_play === 0` 誤判撤離者！`PATCH-F01`）、場上達 6 刷怪點且 Necromancer 逃脫（`F-ADJ-01`）、或 Quest 4 任一人死亡（`F-ADJ-26`）→ `LOSS`；支援 `win_loss_checked_for` 一次性守衛 | Event: `game:win_loss_checked` |
| `F_STATE_99` | 鎖死 \`game\_over \= { is\_over: true, result: 'WIN' | 'LOSS', reason }`，**立即硬停機**：之後任何` performAction`/`advance\*`/`resolvePendingInput\` 呼叫必須拋錯拒絕 |

---

## 三、強制全覆蓋測試矩陣（嚴禁抽樣！每一條都要有獨立 `test()` 斷言）

請建立以下自動化測試檔（`npm test` 執行 `node --test tests/m1_1_*.test.js`）：

1. `tests/m1_1_data_boot.test.js`：  
   - 驗證全部 5 份真 JSON 正常通過 `boot()`：精確斷言 18 塊板塊、138 區、71 張裝備卡（63 紅背 \+ 6 灰背 \+ 2 藍背）、54 張喪屍卡（36 Standard \+ 4 Extra \+ 6 Necro \+ 8 Double）、6 官方 \+ 4 自訂倖存者、11 個 Quest。  
   - **所有非法／損毀情境**：逐一破壞每份 JSON（缺欄位、裝備張數改 70、喪屍卡改 53、不存在 tile\_id、壞門座標），斷言全部進入 `APP_ERROR` 且嚴禁進入 `APP_TITLE`；修復後 `retryBoot()` 成功。  
2. `tests/m1_1_topology_all_quests.test.js`：  
   - **全 11 個 Quest (`quest_00` 至 `quest_10`，不准只測前 3 個！)** 逐一初始化拼圖：斷言每一關嘅板塊數、區域總數、所有門（104 道門總計）雙向連通性、所有 Vault 門配對、所有出生點與目標點存在、跨板塊街道合併與旋轉後正交鄰接正確。  
   - **LOS & Vault & Noise 全分支**：  
     - 街道直線無限 LOS、轉角/隔牆無 LOS、建築室內隔開門最多看 1 格、關門阻擋 LOS。  
     - **Vault 門 `blocks_los=true`（隔 Vault 門無 LOS）**，但 **喪屍 BFS 尋路能穿過開啟的 Vault 門**（`F-ADJ-05`）。  
     - 嚴禁對角移動。  
     - 18 枚實體噪音池硬上限：放置第 19 枚噪音不超 18 並正確回報池空（`F-ADJ-04`）。  
     - 全圖 0 噪音且無可見非 Rotten 倖存者時，`computeZombiePaths` 回傳原地不動（`PATCH-F07`）。  
3. `tests/m1_1_setup_statemachine_plugs.test.js`：  
   - **人數與任務特規**：測試 1 人（拒）、7 人（拒）、2–6 人（過）、Quest 4 選 5 人（拒，`F-ADJ-26`）、Quest 4 選 6 人（過）。  
   - **全 11 關開局 Deck Overrides 驗證**：特別斷言 Q00 移出 `#41–#46`（剩 48 張）、Q08 移出全數 Dragon Bile & Torch 且黃 Vault 內各有 1 張、Q10 移出 4 張 Dragon Bile 入紫 Vault。  
   - **`START_EQUIP_ALLOC` 守衛全分支**：未分裝嘗試進 `F_STATE_01`（拒）；分裝漏給某名倖存者（拒）；2 人分 2 張灰背，其餘 4 張洗入標準裝備牌庫且 2 張藍背 Vault 絕不在標準牌庫內；重複提交 `START_EQUIP_ALLOC`（拒）。  
   - **狀態機 \+ `INT_STACK` \+ `PENDING_INPUT` \+ `CHECK_WIN_LOSS` \+ `F_STATE_99`**：  
     - `F_STATE_01` → `F_STATE_02`（驗證未啟動者自由順序、不可重複啟動、已撤離者不重置、0 待啟動防呆轉 `03A`）。  
     - `F_STATE_04` 清普通噪音保留 `loud_zone_id`、免費重裝 `is_loaded=true`、`Regeneration` 清傷。  
     - 3 層巢狀 `INT_STACK`（`A -> B -> C`）LIFO 精確彈回原 `caller_state` 且 `interrupt_check_token` 只查一次。  
     - `PENDING_INPUT` 開啟時嘗試執行其他行動（必拒）。  
     - `CHECK_WIN_LOSS` 全 4 種結局（WIN、全滅 LOSS、6 刷怪點 Necro 逃脫 LOSS、Q04 單人亡 LOSS）+ **撤離防誤判測試**：最後一名存活者 `has_escaped=true`（`is_in_play=false, is_alive=true`）絕不可被誤判為全滅 LOSS（`PATCH-F01`）。  
     - `F_STATE_99` 硬停機後呼叫任何指令全部拋錯拒絕。  
   - **UI 通電插頭與 SSOT 深拷貝驗證**：監聽 `engine.on(...)` 驗證本批所有關鍵事件均真實觸發且 payload 完整；修改 `getSnapshot()` 回傳物件，斷言再次呼叫 `getSnapshot()` 時核心狀態 0 污染。

---

## 四、M1-1 交貨與強制審計包（缺一即 REJECT）

完成後，請於 `Zombicide V4/Fantasy` 建立 `AG_Handoff_M1_1/` 資料夾，上傳以下全部檔案後停於 **STOP GATE**：

1. `REPORT_M1_1.md`（包含：逐節點 ID 狀態與函式行號表、UI 通電位對照表、未刪減 `npm test` 原始終端機 Log 與 `EXIT_CODE=0`、靜態掃描 `rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/` 結果為 0）。  
2. `src/core/` 全部新增 `.js` 檔案（存成 `.js.txt` 方便審計員逐行閱讀）。  
3. `tests/` 全部新增 `.test.js` 檔案（存成 `.test.js.txt` 方便審計員核對全分支斷言）。
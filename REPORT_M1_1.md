# REPORT_M1_1.md — Zombicide V4: Fantasy (Black Plague) Batch 1 / 6 交付與審計報告

- **批次**：M1-1（Batch 1 / 6：數據層、空間拓撲、視線與噪音、主狀態機骨架與 UI 通電插頭）
- **專案目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`（全新獨立目錄，與 Season 1 完全隔離）
- **狀態**：**STOP GATE READY — 等待 Gemini 全碼審核放行（嚴禁偷跑 M1-2）**
- **測試執行結果**：**33 / 33 PASS（0 Fail, 0 Skipped, `EXIT_CODE=0`）**
- **靜態掃描結果**：**0 違規**（無 `TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage`；除 `DataLoader.js` 外零 `node:*` 依賴）

---

## 一、核心檔案清點（`src/core/` 與 `tests/`）

| 檔案路徑 | 行數 | 職責說明 | 瀏覽器相容性 |
| :--- | :---: | :--- | :---: |
| `src/core/Constants.js` | 220 | 階段列舉、7 大中斷、11 種 `PENDING_INPUT`、65 模型／18 噪音／4 龍膽硬上限、0/7/19/43 危險等級、`F-ADJ-26` 規則優先級解析 | 100% 純 ES6 |
| `src/core/EventBus.js` | 109 | 強型別事件匯流排（`on`, `off`, `once`, `emit`, `clear`, `getListenerCount`） | 100% 純 ES6 |
| `src/core/DataLoader.js` | 57 | Node.js 檔案讀取器（讀取 5 份真 JSON，捕獲缺檔／壞 JSON 交由 `boot()` 入 `APP_ERROR`） | Node 專用（唯一含 `node:*`） |
| `src/core/DataValidator.js` | 506 | 純 JS Schema、張數、板塊座標、跨檔引用完整性校驗器（未來瀏覽器直接重用） | 100% 純 ES6 |
| `src/core/GameState.js` | 234 | SSOT 唯一狀態容器、`structuredClone` 深拷貝 `getSnapshot()`、一次性守衛旗標、`PATCH-F01` 危險等級重算 | 100% 純 ES6 |
| `src/core/TopologyEngine.js` | 837 | 18 板塊 `0/90/180/270` 旋轉拼接、跨板塊街道與建築開口連接、雙向門與 Vault 門（`blocks_los=true`）、N/S/E/W 直線 LOS、18 噪音池、喪屍 BFS 尋路與零噪音不動守衛 | 100% 純 ES6 |
| `src/core/StateMachine.js` | 655 | 主狀態流轉（`F_STATE_01`–`04`, `99`）、LIFO `INT_STACK`＋`interrupt_check_token`、11 類 `PENDING_INPUT` 暫停守衛、`CHECK_WIN_LOSS` 4 種結局與 `PATCH-F01` 撤離守衛 | 100% 純 ES6 |
| `src/core/GameEngine.js` | 726 | 唯一對外 UI 通電插頭（私有 `#` 封裝、公開 Intent、EventBus 訂閱、唯讀深拷貝查詢、`F_STATE_00`、`START_EQUIP_ALLOC`、`IN_GAME_MENU`、Save/Load） | 100% 純 ES6 |
| `tests/m1_1_data_boot.test.js` | 200 | `DATA_JSON`, `APP_BOOT`, `APP_ERROR`, `retryBoot()`, `RULE_PRIORITY`（9 條測試） | Node `node --test` |
| `tests/m1_1_topology_all_quests.test.js` | 262 | 全 11 關（`quest_00`–`quest_10`）逐關拼圖、104 道門雙向驗證、LOS、Vault 零視線＋BFS、18 噪音池、零噪音不動守衛（16 條測試） | Node `node --test` |
| `tests/m1_1_setup_statemachine_plugs.test.js` | 454 | 人數／Q04 6 人限制、全 11 關 Deck Overrides、`START_EQUIP_ALLOC` 全守衛、`F_STATE_01`–`04`、3 層巢狀 `INT_STACK`、全部 11 種 `PENDING_INPUT`、`CHECK_WIN_LOSS` 4 結局＋撤離守衛、`F_STATE_99` 硬停機、SSOT 深拷貝（8 條測試） | Node `node --test` |

---

## 二、逐節點 ID 交付證明與 UI 通電位對照表（15 / 15 完成）

| # | 節點 ID | 狀態 | 實作檔案與精確函式／行號 | UI 通電位對照（Intent / EventBus / Snapshot） | 對應測試用例與結果 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| 1 | `DATA_JSON` | **已完成** | `DataLoader.js`: `loadDatasetsFromDir` (L24–57)<br>`DataValidator.js`: `validateTilesDataset` (L17), `validateEquipmentDataset` (L127), `validateSpawnDataset` (L231), `validateSurvivorsDataset` (L309), `validateQuestsDataset` (L363), `validateAllDatasets` (L482) | Query: `getQuestList()` (L658), `getSurvivorRoster()` (L674), `getEquipmentCatalog()` (L683) | `m1_1_data_boot.test.js` #1 (**PASS**: 18 板塊/138 區, 71 裝備/33 種, 54 喪屍卡, 6+4 倖存者, 11 Quest) |
| 2 | `APP_BOOT` | **已完成** | `GameEngine.js`: `boot` (L86–116) | Intent: `boot(datasets)`<br>Event: `app:boot_ready`<br>Snap: `app_state === "APP_TITLE"`, `boot_errors: []` | `m1_1_data_boot.test.js` #2 (**PASS**) |
| 3 | `APP_ERROR` | **已完成** | `GameEngine.js`: `boot` (L90–98), `retryBoot` (L118–120), `#assertBooted` (L122–129) | Intent: `boot(bad)`, `retryBoot(good)`<br>Event: `app:boot_error` (含檔名與錯誤碼)<br>Snap: `app_state === "APP_ERROR"`, `boot_errors[]` | `m1_1_data_boot.test.js` #4–#9 (**6/6 PASS**: 缺檔/70 裝備/53 喪屍/缺板塊/壞 tile_id/壞門座標全鎖死 + `retryBoot` 恢復) |
| 4 | `RULE_PRIORITY` | **已完成** | `Constants.js`: `RULE_PRIORITY` (L128–133), `resolveRulePriority` (L144–160)<br>`GameEngine.js`: `getActiveQuestOverrides` (L692–705) | Query: `getActiveQuestOverrides()` | `m1_1_data_boot.test.js` #3 & `m1_1_setup_statemachine_plugs.test.js` #1 (**PASS**: Q04 6 人覆寫核心 2–6 人) |
| 5 | `SSOT_CORE` | **已完成** | `GameState.js`: `deepClone` (L22), `createInitialGameState` (L26–127), `GameState.getSnapshot` (L207–209)<br>`GameEngine.js`: `getSnapshot` (L654–656), `openInGameMenu` (L608), `closeInGameMenu` (L621), `exportSavePayload` (L633), `loadFromSavePayload` (L641) | Query: `getSnapshot()`<br>Intent: `openInGameMenu()`, `closeInGameMenu()`, `exportSavePayload()`, `loadFromSavePayload()` | `m1_1_setup_statemachine_plugs.test.js` #8 (**PASS**: 深拷貝竄改 0 污染 + `menu_return_to` 還原) |
| 6 | `TOPOLOGY_NOISE` | **已完成** | `TopologyEngine.js`: `rotatePointNorm` (L22), `buildQuestTopology` (L91–446), `setDoorState` (L452), `getLegalMoves` (L487), `getVisibleZones` (L512), `getZoneNoise` (L580), `getNoisePoolStatus` (L597), `addNoiseTokens` (L615), `clearNormalNoiseTokens` (L642), `computeZombiePaths` (L666–836) | Query: `getLegalMoves`, `getVisibleZones`, `getZoneNoise`, `getNoisePoolStatus`, `computeZombiePaths`<br>Intent: `setDoorState`, `addNoise`, `setLoudZone`<br>Event: `noise:updated`, `door:state_changed` | `m1_1_topology_all_quests.test.js` #1–#16 (**16/16 PASS**: 全 11 關 104 門 + LOS + Vault `blocks_los=true` 兼 BFS + 18 噪音池上限 + `PATCH-F07` 零噪音不動) |
| 7 | `F_STATE_00` | **已完成** | `GameEngine.js`: `startQuest` (L143–404) | Intent: `startQuest(questId, survivorIds, opts)`<br>Event: `quest:setup_started`, `pending_input:opened`, `quest:setup_completed`<br>Snap: `current_phase`, `start_equip_allocated`, `zones`, `doors`, `vaults`, `decks` | `m1_1_setup_statemachine_plugs.test.js` #1, #2, #3 (**PASS**: 人數/Q04 6 人/全 11 關 Deck Overrides Q00/Q08/Q10/未分裝禁入 `F_STATE_01`) |
| 8 | `START_EQUIP_ALLOC` | **已完成** | `GameEngine.js`: `resolvePendingInput` (L410–423), `#resolveStartEquipAlloc` (L425–508) | Intent: `resolvePendingInput({ type: "START_EQUIP_ALLOC", allocations })`<br>Event: `pending_input:resolved`, `survivor:equipment_updated`, `quest:setup_completed` | `m1_1_setup_statemachine_plugs.test.js` #3 (**PASS**: 漏人拒/剩餘灰背洗入牌庫/藍背絕不入牌庫/重複提交拒) |
| 9 | `F_STATE_01` | **已完成** | `StateMachine.js`: `enterRoundStart` (L70–105)<br>`GameState.js`: `recomputeTeamDangerLevel` (L215–233) | Event: `phase:round_started`, `phase:changed`<br>Snap: `round_number`, `current_phase === "F_STATE_02_PLAYERS_PHASE"`, `team_max_danger_level` | `m1_1_setup_statemachine_plugs.test.js` #3, #4 (**PASS**: 僅 `is_in_play` 重置、`round_number+1`、已撤離不重置) |
| 10 | `F_STATE_02` | **已完成** | `StateMachine.js`: `checkPlayersPhaseFailSafe` (L110–121), `activateSurvivor` (L126–170), `endSurvivorActivation` (L175–223), `endPlayersPhase` (L228–247) | Intent: `activateSurvivor(id)`, `endSurvivorActivation()`, `endPlayersPhase()`<br>Event: `survivor:activated`, `survivor:activation_ended`, `phase:changed` | `m1_1_setup_statemachine_plugs.test.js` #4 (**PASS**: 自由排序、禁重複啟動、已撤離拒啟動、0 待啟動防呆轉 `03A`) |
| 11 | `F_STATE_04` | **已完成** | `StateMachine.js`: `advanceEndPhase` (L297–348) | Intent: `advanceEndPhase()`<br>Event: `noise:cleared`, `phase:end_resolved`, `game:win_loss_checked`, `phase:round_started` | `m1_1_setup_statemachine_plugs.test.js` #4 (**PASS**: 清普通噪音保留 `loud_zone_id`、自動免費重裝、`Regeneration` 清傷) |
| 12 | `INT_STACK` | **已完成** | `StateMachine.js`: `pushInterrupt` (L353–376), `popInterrupt` (L381–418) | Intent: `pushInterrupt`, `popInterrupt`<br>Event: `interrupt:pushed`, `interrupt:popped`, `game:win_loss_checked`<br>Snap: `interrupt_stack`, `interrupt_check_token` | `m1_1_setup_statemachine_plugs.test.js` #5 (**PASS**: A→B→C 嚴格 C→B→A 彈回原 `caller_state`，`interrupt_check_token` 一次性防重查) |
| 13 | `PENDING_INPUT` | **已完成** | `Constants.js`: `PENDING_INPUT_TYPES` (L46–58)<br>`StateMachine.js`: `assertNoPendingInput` (L45–52), `openPendingInput` (L423–446), `resolvePendingInput` (L451–481) | Intent: `openPendingInput`, `resolvePendingInput`<br>Event: `pending_input:opened`, `pending_input:resolved`<br>Snap: `pending_input`, `pending_input_seq` | `m1_1_setup_statemachine_plugs.test.js` #6 (**PASS**: 全部 11 種註冊與開關、未 resolve 前阻擋所有其他指令) |
| 14 | `CHECK_WIN_LOSS` | **已完成** | `StateMachine.js`: `checkWinLoss` (L486–543), `#evaluateWinConditions` (L545–632) | Intent: `checkWinLoss`<br>Event: `game:win_loss_checked`<br>Snap: `game_over` | `m1_1_setup_statemachine_plugs.test.js` #7 (**PASS**: WIN / 全滅 LOSS / 6 點 Necro 逃脫 LOSS / Q04 單人亡 LOSS + `PATCH-F01` 最後一人撤離不誤判 LOSS) |
| 15 | `F_STATE_99` | **已完成** | `StateMachine.js`: `assertNotGameOver` (L36–43), `#enterGameOver` (L637–654) | Event: `game:over`, `phase:changed`<br>Snap: `game_over: { is_over: true, result, reason }`, `current_phase === "F_STATE_99_GAME_OVER"` | `m1_1_setup_statemachine_plugs.test.js` #7 (**PASS**: 硬停機後所有操作一律拋出 `GAME_OVER_HARD_STOP`) |

---

## 三、靜態掃描證據（`src/core/`）

```bash
$ rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/
# (0 matches, exit code 1 -> ZERO VIOLATIONS)

$ rg -n "node:" src/core/
src/core/DataLoader.js:3: * NOTE: This is the ONLY file in src/core/ permitted to import node:* modules.
src/core/DataLoader.js:6:import fs from 'node:fs';
src/core/DataLoader.js:7:import path from 'node:path';
# (Only DataLoader.js imports node:*; all other 7 core modules are 100% browser-native ES6)
```

---

## 四、未刪減 `npm test` 原始終端機輸出（`EXIT_CODE=0`）

```text
$ npm test
npm notice run zombicide-v4-fantasy-html5@1.0.0 test
npm notice run node --test tests/m1_1_*.test.js
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 3.790408
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 2.906803
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.200341
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 0.923763
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 2.946186
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 2.001273
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 2.437172
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 1.93341
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 3.967393
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 22.392761
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 20.621087
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 29.838441
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 8.812904
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 60.135538
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 25.651474
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 8.792355
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 22.598368
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 43.502894
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 7.122367
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 108.027782
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 14.49417
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.783907
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 13.811136
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 12.74426
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.594423
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 12.107789
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.959655
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.015265
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.806406
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 5.765761
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.947035
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
      ---
      duration_ms: 0.104773
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 107.040326
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.378638
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 7.886528
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 4.985823
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 6.982452
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 21.429727
  type: 'suite'
  ...
1..5
# tests 33
# suites 5
# pass 33
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 256.019215
EXIT_CODE=0
```

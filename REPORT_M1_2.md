# REPORT_M1_2.md — Zombicide V4: Fantasy (Black Plague) Batch 2 / 6 交付與審計報告（Audit Remediation v2）

- **批次**：M1-2（Batch 2 / 6：ActionEngine、8 格 Dashboard 裝備槽、開門／搜索中斷與撤離守衛）
- **專案目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`
- **狀態**：**STOP GATE READY（v2 修復重交）— 等待 Gemini 複審放行（嚴禁偷跑 M1-3）**
- **測試執行結果**：**53 / 53 PASS（M1-1 原有 33/33 + M1-2 原 18/18 + 2 項阻斷級回歸測試，0 Fail, 0 Skipped, `EXIT_CODE=0`）**
- **靜態掃描結果**：**0 違規**（`rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/` 回傳 0 命中；除 `DataLoader.js` 外零 `node:*` 依賴）

---

## 零、審計阻斷漏洞修復紀錄（v1 REJECT → v2 FIXED）

| 漏洞編號 | 原問題 | 修復方案與程式碼位置 | 回歸測試證明 |
| :---: | :--- | :--- | :--- |
| **漏洞 1** | `TRADE` 多卡溢出時 `break` 丟棄剩餘已被 `removeCard` 移出之卡片（全局 71 張掉成 70 張） | 1. `GameState.js` (L50) 新增 SSOT 欄位 `pending_trade_context`。<br>2. `ActionEngine.js` `#handleTrade` 將全部待交收卡排入 `pending_trade_context.remaining_transfers` 並由 `#continueTrade()` 逐張處理；`resolveBackpackOverflowChoice` 解決溢出後自動續行 `#continueTrade()` 直到整筆交易清空。<br>3. `InventoryManager.assertGlobalInstanceUniqueness` (L419–423) 同步納管 `pending_trade_context.remaining_transfers`。 | `REGRESSION-1 (M1-2-05/06)` (**PASS**：一次給 2 張入滿格夥伴 → 第 1 張暫停 → Save/Load 重開 → Resolve 第 1 張自動接第 2 張 → Resolve 第 2 張結案，全程 `assertGlobalInstanceUniqueness === 71`) |
| **漏洞 2** | `ENCHANT` 中 `repulse` 先扣 AP／加噪／記錄已用才檢查目標格；`speed` 欠缺格點存在性與 1–2 步無喪屍開啟路徑校驗 | 1. `ActionEngine.js` `#handleEnchant` 將 `repulse`（目標格存在＋相鄰開啟路徑）與 `speed`（目標格存在＋1–2 步開啟路徑且 2 步中間格無喪屍）**全部移至任何狀態修改之前**。<br>2. 驗證全數通過後才原子執行扣 1 AP、記錄 `enchantment_used_this_turn`、清 `rotten_active` 與加 1 噪音。 | `REGRESSION-2 (M1-2-11)` (**PASS**：`repulse` 非法目標格被拒後 AP/Noise/used/rotten 100% 未變；`speed` 攔截不存在格、關鎖門、超 2 步、中間格有喪屍，並通過合法 2 步開啟路徑) |

---

## 一、本批次新增／修改檔案清點

| 檔案路徑 | 狀態 | 行數 | 職責說明 |
| :--- | :---: | :---: | :--- |
| `src/core/InventoryManager.js` | 新增（v2 更新） | 426 | 8 格 Dashboard、`body_slot` 護甲紅線、Three Hands（`F-ADJ-09`）、全域 `instance_id` 唯一性（含 `pending_trade_context`） |
| `src/core/ActionEngine.js` | 新增（v2 更新） | 1764 | 完整玩家行動調度器、`#continueTrade()` 多卡溢出續行、`ENCHANT` 100% 原子前置校驗與 `speed` 1–2 步路徑驗證 |
| `src/core/Constants.js` | 更新 | 247 | `ACTION_TYPES` 及全部 11 個 M1-2 EventBus 事件常數 |
| `src/core/GameState.js` | 更新（v2 更新） | 242 | SSOT 欄位含 `pending_overflow_card`、`pending_search_context`、`pending_trade_context`、`pending_building_spawn`、`active_enchantments` |
| `src/core/StateMachine.js` | 更新 | 747 | `enterZombieLinkActivation` / `exitZombieLinkActivation` 獨立上下文守衛、End Phase 附魔清理 |
| `src/core/GameEngine.js` | 更新 | 764 | `performAction` 正式調度器、`PENDING_INPUT` 分發、`getAvailableActions` 與 `getSurvivorDashboard` |
| `tests/m1_2_inventory_dashboard.test.js` | 新增 | 218 | `M1-2-01` & `M1-2-05`（5 條） |
| `tests/m1_2_actions_move_door_search.test.js` | 新增 | 322 | `M1-2-02`、`M1-2-03`、`M1-2-04`（5 條） |
| `tests/m1_2_trade_vault_obj_escape_plugs.test.js` | 新增（v2 更新） | 545 | `M1-2-06`–`M1-2-14` + `REGRESSION-1` + `REGRESSION-2`（10 條） |

---

## 二、靜態掃描證據（`src/core/`）

```bash
$ rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/
# (0 matches, exit code 1 -> ZERO VIOLATIONS)

$ rg -n "node:" src/core/
src/core/DataLoader.js:3: * NOTE: This is the ONLY file in src/core/ permitted to import node:* modules.
src/core/DataLoader.js:6:import fs from 'node:fs';
src/core/DataLoader.js:7:import path from 'node:path';
```

---

## 三、未刪減完整測試執行輸出（53 / 53 PASS，`EXIT_CODE=0`）

```text
$ node --test tests/m1_1_*.test.js tests/m1_2_*.test.js
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 4.030241
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 5.204548
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.258964
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 1.190746
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 3.738183
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 2.748097
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 2.95112
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 2.33057
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 9.268423
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 35.031002
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 24.438043
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 38.912851
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 9.530565
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 73.958728
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 24.12569
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 10.323365
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 30.698139
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 55.623361
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 8.274901
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 129.527778
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 13.210117
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 10.714055
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.173577
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.249677
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.387387
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.642429
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.414705
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.276578
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.343541
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.325907
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.380585
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
      ---
      duration_ms: 0.13666
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 113.780941
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.656362
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 14.056988
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 5.948734
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 10.841155
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 32.731239
  type: 'suite'
  ...
# Subtest: M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
    # Subtest: M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
    ok 1 - M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
      ---
      duration_ms: 18.490484
      type: 'test'
      ...
    1..1
ok 6 - M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
  ---
  duration_ms: 19.261221
  type: 'suite'
  ...
# Subtest: M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
    # Subtest: M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
    ok 1 - M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
      ---
      duration_ms: 11.558795
      type: 'test'
      ...
    # Subtest: M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
    ok 2 - M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
      ---
      duration_ms: 15.173598
      type: 'test'
      ...
    1..2
ok 7 - M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
  ---
  duration_ms: 26.951045
  type: 'suite'
  ...
# Subtest: M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
    # Subtest: M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
    ok 1 - M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
      ---
      duration_ms: 9.895906
      type: 'test'
      ...
    # Subtest: M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
    ok 2 - M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
      ---
      duration_ms: 12.529633
      type: 'test'
      ...
    1..2
ok 8 - M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
  ---
  duration_ms: 22.568908
  type: 'suite'
  ...
# Subtest: M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
    # Subtest: M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
    ok 1 - M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
      ---
      duration_ms: 13.775664
      type: 'test'
      ...
    # Subtest: M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
    ok 2 - M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
      ---
      duration_ms: 7.687666
      type: 'test'
      ...
    # Subtest: M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
    ok 3 - M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
      ---
      duration_ms: 6.404378
      type: 'test'
      ...
    # Subtest: M1-2-01: global instance_id uniqueness holds across entire initialized game state
    ok 4 - M1-2-01: global instance_id uniqueness holds across entire initialized game state
      ---
      duration_ms: 5.203179
      type: 'test'
      ...
    # Subtest: M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
    ok 5 - M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
      ---
      duration_ms: 21.791372
      type: 'test'
      ...
    1..5
ok 9 - M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
  ---
  duration_ms: 56.079304
  type: 'suite'
  ...
# Subtest: M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
    # Subtest: M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
    ok 1 - M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
      ---
      duration_ms: 20.961931
      type: 'test'
      ...
    # Subtest: M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
    ok 2 - M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
      ---
      duration_ms: 10.387459
      type: 'test'
      ...
    # Subtest: M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
    ok 3 - M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
      ---
      duration_ms: 10.697399
      type: 'test'
      ...
    # Subtest: M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
    ok 4 - M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
      ---
      duration_ms: 8.639041
      type: 'test'
      ...
    # Subtest: M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
    ok 5 - M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
      ---
      duration_ms: 9.427298
      type: 'test'
      ...
    1..5
ok 10 - M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
  ---
  duration_ms: 61.026737
  type: 'suite'
  ...
# Subtest: M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
    # Subtest: M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
    ok 1 - M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
      ---
      duration_ms: 18.939937
      type: 'test'
      ...
    # Subtest: M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
    ok 2 - M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
      ---
      duration_ms: 11.145226
      type: 'test'
      ...
    # Subtest: M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
    ok 3 - M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
      ---
      duration_ms: 4.700324
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
    ok 4 - REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
      ---
      duration_ms: 16.301302
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
    ok 5 - REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
      ---
      duration_ms: 12.570803
      type: 'test'
      ...
    1..5
ok 11 - M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
  ---
  duration_ms: 64.080625
  type: 'suite'
  ...
1..11
# tests 53
# suites 11
# pass 53
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 497.408421
EXIT_CODE=0
```

# STATUS_REPORT_M1_5B_v2 — M1-5B 精準修復交收報告（FIX_TASK_M1_5B_FANTASY）

- **專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) 正式版 HTML5 核心引擎（純 ES6 JS，零 UI）
- **批次**：M1-5B v2（針對獨立審計 `FIX_TASK_M1_5B_FANTASY` 3 項實證缺陷精準修復）
- **工作目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`
- **測試結果**：**169 / 169 PASS（0 fail, 0 skip, 0 todo, `EXIT_CODE=0`）**
- **靜態紅線掃描**：**0 違規**（`TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage` 全 0 命中；`node:` 僅存在於 `src/core/DataLoader.js`）
- **交收目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_5B_v2/`

---

## 1. 缺陷逐項修復對照表（3/3 已修復並通過回歸）

| 缺陷編號 | 嚴重級別 | 修改檔案與位置 | 修復實作摘要 | 對應回歸測試 |
| :--- | :--- | :--- | :--- | :--- |
| **缺陷 #1** | Blocking | `src/core/ActionEngine.js` → `getAvailableActions()`（約 L2888–L2925） | 補上 `ACTION_TYPES.BLOODLUST` 插座：掃描 `['melee', 'ranged', 'magic']`，凡倖存者擁有任何尚未使用（`skill_usage_this_turn < 1`）的 `bloodlust_combat` 或 `bloodlust_${mode}` 且對應攻擊行動可支付成本（唯讀 `previewCost(atkType).can_afford`），即輸出 `{ type: ACTION_TYPES.BLOODLUST, modes, ap_cost, is_free_via_skill, free_skill_id }`。全程唯讀查詢，嚴格 **0 EventBus 事件**。 | `tests/m1_5b_skills_80_matrix_and_stacking.test.js` L296（`FIX_TASK_M1_5B #1 Regression`） |
| **缺陷 #2** | Blocking | `src/core/ActionEngine.js` → `#handleTransmutation()`（約 L1161–L1208） | 抽牌後立即檢查 `drawn.id === 'aaahh'`，**嚴禁進入任何裝備槽**。若倖存者擁有 `destiny` 且本回合尚未使用，設置 `pending_search_context` 並開啟 `PENDING_INPUT -> DESTINY_AAAHH_CHOICE`（玩家棄牌重抽走標準 `resolveDestinyAaahhChoice` 且防無限迴圈）；否則直接呼叫 `#resolveAaahhSpawn(survivor, drawn, null)` 棄置至 `equipment_discard` 並觸發 `INT_AAAHH_SPAWN` 於當前區生成 1 隻 Walker（池空則觸發 Walker Extra Activation）。全程嚴格守恆 71 張唯一 `instance_id`。 | `tests/m1_5b_skills_80_matrix_and_stacking.test.js` L326（`FIX_TASK_M1_5B #2 Regression`） |
| **缺陷 #3** | Moderate | `src/core/ActionEngine.js` → `#handleBloodlust()`（約 L604–L642） | 重寫技能選擇與回退邏輯：同時檢查 `specificSkill = bloodlust_${mode}` 與 `genericSkill = 'bloodlust_combat'`；優先使用尚未使用的 `specificSkill`，若已使用則自動回退至尚未使用的 `bloodlust_combat`。僅當兩者皆未解鎖拋出 `SKILL_NOT_UNLOCKED`，或所有可用對應技皆已用完時拋出 `SKILL_ALREADY_USED_THIS_TURN`。 | `tests/m1_5b_skills_80_matrix_and_stacking.test.js` L397（`FIX_TASK_M1_5B #3 Regression`） |

---

## 2. 本次上傳交付清單（`AG_Handoff_M1_5B_v2/`）

1. `ActionEngine.js.txt`（已修復全部 3 項缺陷的正式版 `src/core/ActionEngine.js` 完整源碼）
2. `m1_5b_skills_80_matrix_and_stacking.test.js.txt`（新增 3 項獨立回歸測試後的完整測試檔）
3. `STATUS_REPORT_M1_5B_v2.md`（本報告，含完整未刪減 169/169 CLI Log）

---

## 3. 靜態紅線掃描證明

```text
$ rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/
(0 matches, exit code 1)

$ rg -n "node:" src/core/
src/core/DataLoader.js:3: * NOTE: This is the ONLY file in src/core/ permitted to import node:* modules.
src/core/DataLoader.js:6:import fs from 'node:fs';
src/core/DataLoader.js:7:import path from 'node:path';
```

---

## 4. 全量回歸測試原始 CLI Log（未刪減，169 / 169 PASS）

```text
$ node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js tests/m1_4_*.test.js tests/m1_5a_*.test.js tests/m1_5b_*.test.js
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 3.104983
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 4.643806
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.270869
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 1.301721
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 2.907038
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 2.957262
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 2.235381
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 3.084111
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 4.668727
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 26.543215
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 27.447555
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 37.059441
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 11.865951
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 77.38436
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 21.791394
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 6.515268
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 35.604677
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 48.308084
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 18.446346
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 131.176663
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 13.250997
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.937749
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.373899
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.818711
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.910944
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.507941
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.699514
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.667283
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.807763
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.322977
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.462112
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
      ---
      duration_ms: 0.111441
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 100.042664
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.13994
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 6.345536
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 5.373273
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 6.481385
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 19.510347
  type: 'suite'
  ...
# Subtest: M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
    # Subtest: M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
    ok 1 - M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
      ---
      duration_ms: 22.411703
      type: 'test'
      ...
    1..1
ok 6 - M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
  ---
  duration_ms: 23.077756
  type: 'suite'
  ...
# Subtest: M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
    # Subtest: M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
    ok 1 - M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
      ---
      duration_ms: 17.973608
      type: 'test'
      ...
    # Subtest: M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
    ok 2 - M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
      ---
      duration_ms: 17.496448
      type: 'test'
      ...
    1..2
ok 7 - M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
  ---
  duration_ms: 35.683816
  type: 'suite'
  ...
# Subtest: M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
    # Subtest: M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
    ok 1 - M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
      ---
      duration_ms: 12.308595
      type: 'test'
      ...
    # Subtest: M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
    ok 2 - M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
      ---
      duration_ms: 14.050815
      type: 'test'
      ...
    1..2
ok 8 - M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
  ---
  duration_ms: 26.507847
  type: 'suite'
  ...
# Subtest: M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
    # Subtest: M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
    ok 1 - M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
      ---
      duration_ms: 12.369481
      type: 'test'
      ...
    # Subtest: M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
    ok 2 - M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
      ---
      duration_ms: 11.610178
      type: 'test'
      ...
    # Subtest: M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
    ok 3 - M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
      ---
      duration_ms: 10.680582
      type: 'test'
      ...
    # Subtest: M1-2-01: global instance_id uniqueness holds across entire initialized game state
    ok 4 - M1-2-01: global instance_id uniqueness holds across entire initialized game state
      ---
      duration_ms: 7.552778
      type: 'test'
      ...
    # Subtest: M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
    ok 5 - M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
      ---
      duration_ms: 28.675527
      type: 'test'
      ...
    1..5
ok 9 - M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
  ---
  duration_ms: 71.925273
  type: 'suite'
  ...
# Subtest: M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
    # Subtest: M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
    ok 1 - M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
      ---
      duration_ms: 27.818601
      type: 'test'
      ...
    # Subtest: M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
    ok 2 - M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
      ---
      duration_ms: 11.028503
      type: 'test'
      ...
    # Subtest: M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
    ok 3 - M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
      ---
      duration_ms: 11.379343
      type: 'test'
      ...
    # Subtest: M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
    ok 4 - M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
      ---
      duration_ms: 8.968726
      type: 'test'
      ...
    # Subtest: M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
    ok 5 - M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
      ---
      duration_ms: 9.851274
      type: 'test'
      ...
    1..5
ok 10 - M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
  ---
  duration_ms: 70.014829
  type: 'suite'
  ...
# Subtest: M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
    # Subtest: M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
    ok 1 - M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
      ---
      duration_ms: 22.510057
      type: 'test'
      ...
    # Subtest: M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
    ok 2 - M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
      ---
      duration_ms: 13.334429
      type: 'test'
      ...
    # Subtest: M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
    ok 3 - M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
      ---
      duration_ms: 6.088671
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
    ok 4 - REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
      ---
      duration_ms: 23.684102
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
    ok 5 - REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
      ---
      duration_ms: 16.991608
      type: 'test'
      ...
    1..5
ok 11 - M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
  ---
  duration_ms: 83.002874
  type: 'suite'
  ...
# Subtest: M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
    # Subtest: M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
    ok 1 - M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
      ---
      duration_ms: 18.393695
      type: 'test'
      ...
    # Subtest: M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
    ok 2 - M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
      ---
      duration_ms: 12.62652
      type: 'test'
      ...
    # Subtest: M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
    ok 3 - M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
      ---
      duration_ms: 17.158995
      type: 'test'
      ...
    # Subtest: M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
    ok 4 - M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
      ---
      duration_ms: 11.308349
      type: 'test'
      ...
    1..4
ok 12 - M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
  ---
  duration_ms: 60.435557
  type: 'suite'
  ...
# Subtest: M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
    # Subtest: M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
    ok 1 - M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
      ---
      duration_ms: 25.088618
      type: 'test'
      ...
    # Subtest: M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
    ok 2 - M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
      ---
      duration_ms: 29.64239
      type: 'test'
      ...
    # Subtest: M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
    ok 3 - M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
      ---
      duration_ms: 9.777541
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
    ok 4 - REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
      ---
      duration_ms: 25.380959
      type: 'test'
      ...
    # Subtest: REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
    ok 5 - REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
      ---
      duration_ms: 7.296117
      type: 'test'
      ...
    1..5
ok 13 - M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
  ---
  duration_ms: 98.355702
  type: 'suite'
  ...
# Subtest: M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
    # Subtest: M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
    ok 1 - M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
      ---
      duration_ms: 24.039814
      type: 'test'
      ...
    # Subtest: M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
    ok 2 - M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
      ---
      duration_ms: 10.402195
      type: 'test'
      ...
    # Subtest: M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
    ok 3 - M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
      ---
      duration_ms: 9.79246
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
    ok 4 - REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
      ---
      duration_ms: 14.893202
      type: 'test'
      ...
    1..4
ok 14 - M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
  ---
  duration_ms: 60.156503
  type: 'suite'
  ...
# Subtest: M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
    # Subtest: M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
    ok 1 - M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
      ---
      duration_ms: 35.33866
      type: 'test'
      ...
    # Subtest: M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
    ok 2 - M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
      ---
      duration_ms: 13.069058
      type: 'test'
      ...
    # Subtest: M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
    ok 3 - M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
      ---
      duration_ms: 15.31898
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
    ok 4 - FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
      ---
      duration_ms: 12.783355
      type: 'test'
      ...
    1..4
ok 15 - M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
  ---
  duration_ms: 77.341943
  type: 'suite'
  ...
# Subtest: M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
    # Subtest: M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
    ok 1 - M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
      ---
      duration_ms: 87.012054
      type: 'test'
      ...
    # Subtest: M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
    ok 2 - M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
      ---
      duration_ms: 13.463281
      type: 'test'
      ...
    # Subtest: M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
    ok 3 - M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
      ---
      duration_ms: 25.271528
      type: 'test'
      ...
    # Subtest: M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
    ok 4 - M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
      ---
      duration_ms: 36.740521
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
    ok 5 - FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
      ---
      duration_ms: 8.877875
      type: 'test'
      ...
    1..5
ok 16 - M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
  ---
  duration_ms: 172.763111
  type: 'suite'
  ...
# Subtest: M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
    # Subtest: M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
    ok 1 - M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
      ---
      duration_ms: 28.326315
      type: 'test'
      ...
    # Subtest: M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
    ok 2 - M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
      ---
      duration_ms: 11.580092
      type: 'test'
      ...
    # Subtest: M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
    ok 3 - M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
      ---
      duration_ms: 12.745181
      type: 'test'
      ...
    # Subtest: M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
    ok 4 - M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
      ---
      duration_ms: 43.832645
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
    ok 5 - FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
      ---
      duration_ms: 12.169363
      type: 'test'
      ...
    1..5
ok 17 - M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
  ---
  duration_ms: 109.677869
  type: 'suite'
  ...
# Subtest: M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
    # Subtest: \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
    ok 1 - \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
      ---
      duration_ms: 34.507035
      type: 'test'
      ...
    # Subtest: \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
    ok 2 - \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
      ---
      duration_ms: 10.342723
      type: 'test'
      ...
    # Subtest: \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
    ok 3 - \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
      ---
      duration_ms: 10.617482
      type: 'test'
      ...
    # Subtest: \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
    ok 4 - \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
      ---
      duration_ms: 8.583534
      type: 'test'
      ...
    # Subtest: \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
    ok 5 - \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
      ---
      duration_ms: 9.698223
      type: 'test'
      ...
    # Subtest: \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
    ok 6 - \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
      ---
      duration_ms: 11.127904
      type: 'test'
      ...
    # Subtest: \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
    ok 7 - \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
      ---
      duration_ms: 10.409521
      type: 'test'
      ...
    # Subtest: \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
    ok 8 - \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
      ---
      duration_ms: 11.14767
      type: 'test'
      ...
    # Subtest: \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
    ok 9 - \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
      ---
      duration_ms: 12.904619
      type: 'test'
      ...
    # Subtest: \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
    ok 10 - \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
      ---
      duration_ms: 17.973654
      type: 'test'
      ...
    # Subtest: \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
    ok 11 - \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
      ---
      duration_ms: 11.893536
      type: 'test'
      ...
    # Subtest: \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
    ok 12 - \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
      ---
      duration_ms: 10.608547
      type: 'test'
      ...
    # Subtest: \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
    ok 13 - \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
      ---
      duration_ms: 8.452002
      type: 'test'
      ...
    # Subtest: \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
    ok 14 - \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
      ---
      duration_ms: 12.180768
      type: 'test'
      ...
    # Subtest: \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
    ok 15 - \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
      ---
      duration_ms: 18.111127
      type: 'test'
      ...
    # Subtest: \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
    ok 16 - \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
      ---
      duration_ms: 12.206448
      type: 'test'
      ...
    1..16
ok 18 - M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
  ---
  duration_ms: 212.238921
  type: 'suite'
  ...
# Subtest: M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
    # Subtest: \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
    ok 1 - \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
      ---
      duration_ms: 30.065959
      type: 'test'
      ...
    # Subtest: \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
    ok 2 - \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
      ---
      duration_ms: 8.833541
      type: 'test'
      ...
    # Subtest: \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
    ok 3 - \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
      ---
      duration_ms: 7.309084
      type: 'test'
      ...
    # Subtest: \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
    ok 4 - \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
      ---
      duration_ms: 7.370094
      type: 'test'
      ...
    # Subtest: \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
    ok 5 - \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
      ---
      duration_ms: 9.585594
      type: 'test'
      ...
    # Subtest: \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
    ok 6 - \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
      ---
      duration_ms: 6.349894
      type: 'test'
      ...
    # Subtest: \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
    ok 7 - \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
      ---
      duration_ms: 6.571221
      type: 'test'
      ...
    # Subtest: \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
    ok 8 - \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
      ---
      duration_ms: 8.561629
      type: 'test'
      ...
    # Subtest: \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
    ok 9 - \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
      ---
      duration_ms: 9.529717
      type: 'test'
      ...
    # Subtest: \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
    ok 10 - \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
      ---
      duration_ms: 13.621176
      type: 'test'
      ...
    # Subtest: \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
    ok 11 - \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
      ---
      duration_ms: 10.781375
      type: 'test'
      ...
    # Subtest: \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
    ok 12 - \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
      ---
      duration_ms: 8.672426
      type: 'test'
      ...
    # Subtest: \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
    ok 13 - \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
      ---
      duration_ms: 6.531546
      type: 'test'
      ...
    # Subtest: \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
    ok 14 - \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
      ---
      duration_ms: 5.168806
      type: 'test'
      ...
    # Subtest: \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
    ok 15 - \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
      ---
      duration_ms: 5.773895
      type: 'test'
      ...
    # Subtest: \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
    ok 16 - \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
      ---
      duration_ms: 7.331879
      type: 'test'
      ...
    # Subtest: \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
    ok 17 - \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
      ---
      duration_ms: 12.482519
      type: 'test'
      ...
    # Subtest: \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
    ok 18 - \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
      ---
      duration_ms: 10.977667
      type: 'test'
      ...
    # Subtest: \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
    ok 19 - \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
      ---
      duration_ms: 12.395882
      type: 'test'
      ...
    # Subtest: \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
    ok 20 - \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
      ---
      duration_ms: 12.320835
      type: 'test'
      ...
    # Subtest: \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
    ok 21 - \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
      ---
      duration_ms: 13.757584
      type: 'test'
      ...
    # Subtest: \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
    ok 22 - \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
      ---
      duration_ms: 15.302855
      type: 'test'
      ...
    # Subtest: \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
    ok 23 - \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
      ---
      duration_ms: 10.397299
      type: 'test'
      ...
    # Subtest: \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
    ok 24 - \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
      ---
      duration_ms: 15.32639
      type: 'test'
      ...
    1..24
ok 19 - M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
  ---
  duration_ms: 256.791747
  type: 'suite'
  ...
# Subtest: M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
    # Subtest: ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
    ok 1 - ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
      ---
      duration_ms: 17.698753
      type: 'test'
      ...
    # Subtest: MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
    ok 2 - MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
      ---
      duration_ms: 10.342287
      type: 'test'
      ...
    # Subtest: MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
    ok 3 - MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
      ---
      duration_ms: 17.414224
      type: 'test'
      ...
    # Subtest: MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
    ok 4 - MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
      ---
      duration_ms: 27.090597
      type: 'test'
      ...
    # Subtest: MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
    ok 5 - MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
      ---
      duration_ms: 7.584284
      type: 'test'
      ...
    # Subtest: MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
    ok 6 - MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
      ---
      duration_ms: 20.039798
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
    ok 7 - FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
      ---
      duration_ms: 9.613316
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
    ok 8 - FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
      ---
      duration_ms: 20.109905
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
    ok 9 - FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
      ---
      duration_ms: 9.312838
      type: 'test'
      ...
    1..9
ok 20 - M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
  ---
  duration_ms: 140.53396
  type: 'suite'
  ...
# Subtest: M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
    # Subtest: \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
    ok 1 - \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
      ---
      duration_ms: 20.747854
      type: 'test'
      ...
    # Subtest: \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
    ok 2 - \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
      ---
      duration_ms: 9.6476
      type: 'test'
      ...
    # Subtest: \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
    ok 3 - \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
      ---
      duration_ms: 13.040526
      type: 'test'
      ...
    # Subtest: \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
    ok 4 - \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
      ---
      duration_ms: 13.03761
      type: 'test'
      ...
    # Subtest: \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
    ok 5 - \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
      ---
      duration_ms: 14.010661
      type: 'test'
      ...
    # Subtest: \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
    ok 6 - \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
      ---
      duration_ms: 11.113972
      type: 'test'
      ...
    # Subtest: \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
    ok 7 - \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
      ---
      duration_ms: 6.779448
      type: 'test'
      ...
    # Subtest: \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
    ok 8 - \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
      ---
      duration_ms: 30.269067
      type: 'test'
      ...
    # Subtest: \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
    ok 9 - \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
      ---
      duration_ms: 11.366293
      type: 'test'
      ...
    # Subtest: \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
    ok 10 - \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
      ---
      duration_ms: 29.504517
      type: 'test'
      ...
    # Subtest: \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
    ok 11 - \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
      ---
      duration_ms: 16.059098
      type: 'test'
      ...
    # Subtest: \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
    ok 12 - \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
      ---
      duration_ms: 6.664073
      type: 'test'
      ...
    # Subtest: \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
    ok 13 - \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
      ---
      duration_ms: 8.079151
      type: 'test'
      ...
    # Subtest: \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
    ok 14 - \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
      ---
      duration_ms: 9.820978
      type: 'test'
      ...
    # Subtest: \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
    ok 15 - \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
      ---
      duration_ms: 7.558213
      type: 'test'
      ...
    # Subtest: \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
    ok 16 - \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
      ---
      duration_ms: 8.599226
      type: 'test'
      ...
    # Subtest: \#75 collector_runner: killing a Runner awards double XP (2 XP)
    ok 17 - \#75 collector_runner: killing a Runner awards double XP (2 XP)
      ---
      duration_ms: 6.486167
      type: 'test'
      ...
    # Subtest: \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
    ok 18 - \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
      ---
      duration_ms: 7.261192
      type: 'test'
      ...
    # Subtest: \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
    ok 19 - \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
      ---
      duration_ms: 7.783388
      type: 'test'
      ...
    # Subtest: \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
    ok 20 - \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
      ---
      duration_ms: 9.655332
      type: 'test'
      ...
    # Subtest: \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
    ok 21 - \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
      ---
      duration_ms: 8.24857
      type: 'test'
      ...
    # Subtest: \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
    ok 22 - \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
      ---
      duration_ms: 5.89056
      type: 'test'
      ...
    1..22
ok 21 - M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
  ---
  duration_ms: 263.832662
  type: 'suite'
  ...
# Subtest: M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
    # Subtest: \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
    ok 1 - \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
      ---
      duration_ms: 24.540476
      type: 'test'
      ...
    # Subtest: \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
    ok 2 - \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
      ---
      duration_ms: 12.906484
      type: 'test'
      ...
    # Subtest: \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
    ok 3 - \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
      ---
      duration_ms: 13.460352
      type: 'test'
      ...
    # Subtest: \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
    ok 4 - \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
      ---
      duration_ms: 16.981381
      type: 'test'
      ...
    # Subtest: \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
    ok 5 - \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
      ---
      duration_ms: 8.678591
      type: 'test'
      ...
    # Subtest: \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
    ok 6 - \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
      ---
      duration_ms: 7.730244
      type: 'test'
      ...
    # Subtest: \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
    ok 7 - \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
      ---
      duration_ms: 9.784256
      type: 'test'
      ...
    # Subtest: \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
    ok 8 - \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
      ---
      duration_ms: 8.846031
      type: 'test'
      ...
    # Subtest: \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
    ok 9 - \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
      ---
      duration_ms: 10.482144
      type: 'test'
      ...
    # Subtest: \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
    ok 10 - \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
      ---
      duration_ms: 18.541592
      type: 'test'
      ...
    # Subtest: \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
    ok 11 - \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
      ---
      duration_ms: 8.147901
      type: 'test'
      ...
    # Subtest: \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
    ok 12 - \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
      ---
      duration_ms: 8.115227
      type: 'test'
      ...
    # Subtest: \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
    ok 13 - \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
      ---
      duration_ms: 20.23189
      type: 'test'
      ...
    # Subtest: \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
    ok 14 - \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
      ---
      duration_ms: 12.378362
      type: 'test'
      ...
    # Subtest: \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
    ok 15 - \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
      ---
      duration_ms: 14.73723
      type: 'test'
      ...
    # Subtest: \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
    ok 16 - \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
      ---
      duration_ms: 19.744749
      type: 'test'
      ...
    # Subtest: \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
    ok 17 - \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
      ---
      duration_ms: 5.602139
      type: 'test'
      ...
    # Subtest: \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
    ok 18 - \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
      ---
      duration_ms: 9.240977
      type: 'test'
      ...
    1..18
ok 22 - M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
  ---
  duration_ms: 231.931142
  type: 'suite'
  ...
1..22
# tests 169
# suites 22
# pass 169
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 1360.191866
EXIT_CODE=0
```

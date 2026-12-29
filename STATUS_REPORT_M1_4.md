# STATUS_REPORT_M1_4.md — Zombicide V4: Fantasy (Black Plague) Batch 4 / 6 交付與審計報告（含 FIX_TASK_M1_4 修正）

- **批次**：M1-4（Batch 4 / 6：ZombieEngine — 03A/03B/03C、Zero-Noise、Splitting、54 張生怪牌庫、PATCH-F04 Double Spawn/Wrap、4 類模型池耗盡、Necromancer 5 大分支與 6-Spawn 口徑同步）
- **專案目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`
- **狀態**：**FIX_TASK_M1_4 全數修復完成 — STOP GATE READY，等待複審放行（嚴禁偷跑 M1-5）**
- **全量測試結果**：**80 / 80 PASS（M1-1 33/33 + M1-2 20/20 + M1-3 13/13 + M1-4 14/14，0 Fail, 0 Skipped, `EXIT_CODE=0`）**
- **靜態掃描結果**：**0 違規**（`rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/` 回傳 0 命中；除 `DataLoader.js` 外零 `node:*` 依賴）

---

## 一、FIX_TASK_M1_4 3 項實測缺陷修正記錄

| 編號 | 級別 | 修正位置 | 修正內容 | 對應回歸測試 |
| :---: | :---: | :--- | :--- | :--- |
| **#1** | BLOCKING | `src/core/ZombieEngine.js` (`#runSpawnPhase`, `#drainExtraActivationQueue`) | 進入 `#runSpawnPhase()` 時優先檢查 `s.zombie_phase_cursor?.is_extra === true && s.zombie_phase_cursor?.saved_spawn_cursor`，續跑暫停中的 Extra Activation；若再次暫停則保留 `saved_spawn_cursor`；完成後還原 `s.zombie_phase_cursor = savedSpawnCursor` 並彈出 `INT_EXTRA_ACTIVATION`，再續跑剩餘 Extra Activation 佇列與 `spawn_index`（絕不重抽前區、絕不遺留中斷），全程支援 Save/Load 無損續玩。 | `m1_4_necro_saveload_plugs.test.js` #4 (**PASS**: 3 區抽牌總數嚴格 = 3、另一同類喪屍續玩完成移動、進入 04 後 `interrupt_stack.length === 0`) |
| **#2** | MEDIUM | `src/core/ZombieEngine.js` (`resolveSplitChoice`) | 當 `ctx.mode === "UNEVEN_SPLIT"` 時，於任何狀態修改前強制驗證每條 `ctx.next_steps` 路徑分配數均符合 `Math.floor(n / k) <= count <= Math.ceil(n / k)`（缺失鍵視作 `0`），否則拋出 `UNBALANCED_SPLIT_ASSIGNMENT` 且零狀態變更。 | `m1_4_zombie_act_runner_noise.test.js` #5 (**PASS**: `{ left: 3, right: 0 }` 與 `{ left: 3 }` 皆被拒且零狀態變更，改交 `{ left: 2, right: 1 }` 成功) |
| **#3** | MEDIUM | `src/core/ZombieEngine.js` (`#runSpawnPhase`) | 先取得並檢查 `const token = tokenMap.get(tokenId); if (!token || !token.is_active) continue;` 後，才消費並清空 `s.pending_next_zone_draws` 與 `s.double_spawn_queue`（Wrap-Around 亦自動尋訪首個有效生怪點），確保 Double Spawn 順延至下一個有效生怪區。 | `m1_4_spawn_doublespawn_pool.test.js` #5 (**PASS**: 區 1 Double Spawn、區 2 `is_active=false` 跳過、區 3 正確繼承 2 張抽牌數) |

---

## 二、本批次新增／修改檔案清點

| 檔案路徑 | 狀態 | 行數 | 職責說明 |
| :--- | :---: | :---: | :--- |
| `src/core/ZombieEngine.js` | 新增（已修正） | 1141 | `F_STATE_03A/03B/03C` 游標式可中斷執行器（含 Extra Activation 暫停＋Save/Load 續玩）、`PATCH-F07` 零噪音守衛、Vault BFS、Splitting（含 `UNEVEN_SPLIT` 平均約束）、54 張生怪牌庫與確定性洗牌、`PATCH-F04` Double Spawn 累加/順延/Wrap、4 類模型池耗盡＋防無限遞迴、Necromancer 5 大分支與 Cabals、唯讀零副作用 UI 查詢 |
| `src/core/Constants.js` | 更新 | 280 | 新增全部 9 個 M1-4 EventBus 事件常數 |
| `src/core/GameState.js` | 更新 | 251 | 新增 `necro_escaped_count`、`double_spawn_queue`、`zombie_phase_cursor`、`pending_split_choice`（全 JSON 序列化支援 Save/Load） |
| `src/core/StateMachine.js` | 更新 | 747 | 修復 6-Spawn 敗北條件口徑：嚴格只計算 `active_spawn_tokens.filter(t => t.is_active === true).length >= 6`，與 `NECRO_REMOVE` 及未啟用彩點完全同步 |
| `src/core/CombatEngine.js` | 更新 | 1466 | `resolveNecroRemove` 補發 `EVENTS.SPAWN_TOKEN_REMOVED` 事件 |
| `src/core/GameEngine.js` | 更新 | 835 | 接入 `ZombieEngine`、`advanceZombiesPhase(opts)`、`PATH_CHOICE`/`SPLIT_CHOICE` 決策分發，公開 `getZombiePoolStatus`、`getSpawnQueuePreview`、`getZombiePathPreview` |
| `tests/m1_4_zombie_act_runner_noise.test.js` | 新增（已補回歸） | 301 | `03A`/`03B`、`PATCH-F07`、Vault LOS/BFS、Splitting 全分支＋`UNEVEN_SPLIT` 平均約束回歸（5 條測試） |
| `tests/m1_4_spawn_doublespawn_pool.test.js` | 新增（已補回歸） | 220 | 54 張牌庫 4 危險等級、`PATCH-F04` 累加/Wrap/跳過失效生怪點回歸、Extra Activation、4 類模型池耗盡（5 條測試） |
| `tests/m1_4_necro_saveload_plugs.test.js` | 新增（已補回歸） | 308 | Necromancer 5 大分支、6-Spawn `is_active` 同步、`NECRO_REMOVE`、Save/Load 中途續玩、03C Extra Activation Save/Load 續玩回歸、UI 通電位零副作用（4 條測試） |

---

## 三、7 大節點（`M1-4-01` ~ `M1-4-07`）逐節點證明與 UI 通電對照表

| 節點 ID | 狀態 | 核心實作位置 | UI 通電位（Intent / EventBus / Snapshot） | 對應測試與結果 |
| :---: | :---: | :--- | :--- | :--- |
| `M1-4-01` | **已完成** | `ZombieEngine.js`: `advanceZombiesPhase`, `#runActivationPhase`<br>`StateMachine.js`: `checkWinLoss` (`is_active === true` 6-Spawn 修復) | Intent: `advanceZombiesPhase(opts)` → Event: `zombie:attacked`, `zombie:moved` → 串接 `CombatEngine.applyZombieAttackWounds` | `m1_4_zombie_act_runner_noise.test.js` #1 (**PASS**) |
| `M1-4-02` | **已完成** | `ZombieEngine.js`: `#runActivationPhase` (MOVE/Split), `resolvePathChoice`, `resolveSplitChoice` | Intent: `resolvePendingInput({ type: "SPLIT_CHOICE" \| "PATH_CHOICE" })` → Snap: `pending_split_choice` | `m1_4_zombie_act_runner_noise.test.js` #2–#5 (**4/4 PASS**，含 `UNEVEN_SPLIT` 平均約束回歸) |
| `M1-4-03` | **已完成** | `ZombieEngine.js`: `#runSpawnPhase`, `#resolveSpawnZoneDraws`, `#resolveSingleSpawnCard`, `#drawOneSpawnCard` | Event: `zombie:spawned`, `zombie:extra_activation` → Snap: `double_spawn_queue`, `pending_next_zone_draws` | `m1_4_spawn_doublespawn_pool.test.js` #1–#3, #5 (**4/4 PASS**，含 Double Spawn 跳過失效生怪點順延回歸) |
| `M1-4-04` | **已完成** | `ZombieEngine.js`: `#resolveSingleSpawnCard`, `#drainExtraActivationQueue` (`MAX_EXTRA_ACTIVATION_DEPTH = 12`) | Event: `zombie:pool_exhausted`, `zombie:extra_activation` | `m1_4_spawn_doublespawn_pool.test.js` #4 (**PASS**) |
| `M1-4-05` | **已完成** | `ZombieEngine.js`: `#computeNecromancerFleePath`, `#executeNecromancerEscape`, `#resolveCabalsDarkRitual`<br>`CombatEngine.js`: `resolveNecroRemove` | Event: `necro:spawned`, `necro:escaped`, `spawn:token_added`, `spawn:token_removed` → Snap: `necro_escaped_count` | `m1_4_necro_saveload_plugs.test.js` #1–#2 (**2/2 PASS**) |
| `M1-4-06` | **已完成** | `GameState.js`: `zombie_phase_cursor`, `double_spawn_queue`, `pending_split_choice`<br>`ZombieEngine.js`: `#runSpawnPhase` (Extra Activation resume) | Intent: `exportSavePayload()`, `loadFromSavePayload()` | `m1_4_necro_saveload_plugs.test.js` #3–#4 (**2/2 PASS**，含 03C Extra Activation Save/Load 續玩回歸) |
| `M1-4-07` | **已完成** | `ZombieEngine.js` & `GameEngine.js`: `getZombiePoolStatus`, `getSpawnQueuePreview`, `getZombiePathPreview` | 全部 9 個 M1-4 EventBus 事件 + 3 個唯讀零副作用查詢 | `m1_4_necro_saveload_plugs.test.js` #3 (**PASS**) |

---

## 四、靜態掃描證據（`src/core/`）

```bash
$ rg -n "TODO|FIXME|MOCK|STUB|placeholder|window|document|localStorage" src/core/
# (0 matches, exit code 1 -> ZERO VIOLATIONS)

$ rg -n "node:" src/core/
src/core/DataLoader.js:3: * NOTE: This is the ONLY file in src/core/ permitted to import node:* modules.
src/core/DataLoader.js:6:import fs from 'node:fs';
src/core/DataLoader.js:7:import path from 'node:path';
```

---

## 五、未刪減完整測試執行輸出（80 / 80 PASS，`EXIT_CODE=0`）

```text
$ node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js tests/m1_4_*.test.js
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 3.160035
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 5.628779
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.238773
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 1.201822
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 3.196332
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 3.09611
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 2.295346
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 3.180279
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 5.02461
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 28.366643
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 27.574104
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 31.476285
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 7.932979
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 67.751274
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 20.351482
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 6.99108
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 22.507056
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 47.650215
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 10.372269
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 108.36058
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.244801
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.442011
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.260142
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.531065
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.352409
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.9599
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.175949
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.858222
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.47113
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.432101
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 10.188328
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 104
      ---
      duration_ms: 0.11081
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 92.361041
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.17591
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 6.526497
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 5.782053
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 8.488254
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 22.200304
  type: 'suite'
  ...
# Subtest: M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
    # Subtest: M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
    ok 1 - M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
      ---
      duration_ms: 20.280078
      type: 'test'
      ...
    1..1
ok 6 - M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
  ---
  duration_ms: 21.045519
  type: 'suite'
  ...
# Subtest: M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
    # Subtest: M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
    ok 1 - M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
      ---
      duration_ms: 13.616871
      type: 'test'
      ...
    # Subtest: M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
    ok 2 - M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
      ---
      duration_ms: 19.056668
      type: 'test'
      ...
    1..2
ok 7 - M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
  ---
  duration_ms: 32.938861
  type: 'suite'
  ...
# Subtest: M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
    # Subtest: M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
    ok 1 - M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
      ---
      duration_ms: 11.405317
      type: 'test'
      ...
    # Subtest: M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
    ok 2 - M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
      ---
      duration_ms: 15.921758
      type: 'test'
      ...
    1..2
ok 8 - M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
  ---
  duration_ms: 27.488972
  type: 'suite'
  ...
# Subtest: M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
    # Subtest: M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
    ok 1 - M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
      ---
      duration_ms: 12.48377
      type: 'test'
      ...
    # Subtest: M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
    ok 2 - M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
      ---
      duration_ms: 6.996819
      type: 'test'
      ...
    # Subtest: M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
    ok 3 - M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
      ---
      duration_ms: 8.013353
      type: 'test'
      ...
    # Subtest: M1-2-01: global instance_id uniqueness holds across entire initialized game state
    ok 4 - M1-2-01: global instance_id uniqueness holds across entire initialized game state
      ---
      duration_ms: 7.132956
      type: 'test'
      ...
    # Subtest: M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
    ok 5 - M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
      ---
      duration_ms: 37.07678
      type: 'test'
      ...
    1..5
ok 9 - M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
  ---
  duration_ms: 72.727464
  type: 'suite'
  ...
# Subtest: M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
    # Subtest: M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
    ok 1 - M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
      ---
      duration_ms: 28.233597
      type: 'test'
      ...
    # Subtest: M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
    ok 2 - M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
      ---
      duration_ms: 15.710305
      type: 'test'
      ...
    # Subtest: M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
    ok 3 - M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
      ---
      duration_ms: 16.278437
      type: 'test'
      ...
    # Subtest: M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
    ok 4 - M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
      ---
      duration_ms: 11.982269
      type: 'test'
      ...
    # Subtest: M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
    ok 5 - M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
      ---
      duration_ms: 13.307618
      type: 'test'
      ...
    1..5
ok 10 - M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
  ---
  duration_ms: 86.658091
  type: 'suite'
  ...
# Subtest: M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
    # Subtest: M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
    ok 1 - M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
      ---
      duration_ms: 24.823009
      type: 'test'
      ...
    # Subtest: M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
    ok 2 - M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
      ---
      duration_ms: 15.852073
      type: 'test'
      ...
    # Subtest: M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
    ok 3 - M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
      ---
      duration_ms: 4.949145
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
    ok 4 - REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
      ---
      duration_ms: 23.400565
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
    ok 5 - REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
      ---
      duration_ms: 18.947327
      type: 'test'
      ...
    1..5
ok 11 - M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
  ---
  duration_ms: 88.323004
  type: 'suite'
  ...
# Subtest: M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
    # Subtest: M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
    ok 1 - M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
      ---
      duration_ms: 32.507863
      type: 'test'
      ...
    # Subtest: M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
    ok 2 - M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
      ---
      duration_ms: 13.194985
      type: 'test'
      ...
    # Subtest: M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
    ok 3 - M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
      ---
      duration_ms: 18.719882
      type: 'test'
      ...
    # Subtest: M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
    ok 4 - M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
      ---
      duration_ms: 11.960007
      type: 'test'
      ...
    1..4
ok 12 - M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
  ---
  duration_ms: 77.572388
  type: 'suite'
  ...
# Subtest: M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
    # Subtest: M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
    ok 1 - M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
      ---
      duration_ms: 29.386543
      type: 'test'
      ...
    # Subtest: M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
    ok 2 - M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
      ---
      duration_ms: 23.355287
      type: 'test'
      ...
    # Subtest: M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
    ok 3 - M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
      ---
      duration_ms: 7.610695
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
    ok 4 - REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
      ---
      duration_ms: 17.013839
      type: 'test'
      ...
    # Subtest: REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
    ok 5 - REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
      ---
      duration_ms: 5.592161
      type: 'test'
      ...
    1..5
ok 13 - M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
  ---
  duration_ms: 83.911745
  type: 'suite'
  ...
# Subtest: M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
    # Subtest: M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
    ok 1 - M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
      ---
      duration_ms: 22.60603
      type: 'test'
      ...
    # Subtest: M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
    ok 2 - M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
      ---
      duration_ms: 17.860067
      type: 'test'
      ...
    # Subtest: M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
    ok 3 - M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
      ---
      duration_ms: 10.894492
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
    ok 4 - REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
      ---
      duration_ms: 14.256626
      type: 'test'
      ...
    1..4
ok 14 - M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
  ---
  duration_ms: 66.530045
  type: 'suite'
  ...
# Subtest: M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
    # Subtest: M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
    ok 1 - M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
      ---
      duration_ms: 43.909217
      type: 'test'
      ...
    # Subtest: M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
    ok 2 - M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
      ---
      duration_ms: 15.796564
      type: 'test'
      ...
    # Subtest: M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
    ok 3 - M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
      ---
      duration_ms: 20.76932
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
    ok 4 - FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
      ---
      duration_ms: 16.495621
      type: 'test'
      ...
    1..4
ok 15 - M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
  ---
  duration_ms: 97.824832
  type: 'suite'
  ...
# Subtest: M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
    # Subtest: M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
    ok 1 - M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
      ---
      duration_ms: 79.15284
      type: 'test'
      ...
    # Subtest: M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
    ok 2 - M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
      ---
      duration_ms: 12.902974
      type: 'test'
      ...
    # Subtest: M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
    ok 3 - M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
      ---
      duration_ms: 22.413233
      type: 'test'
      ...
    # Subtest: M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
    ok 4 - M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
      ---
      duration_ms: 38.515831
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
    ok 5 - FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
      ---
      duration_ms: 9.40687
      type: 'test'
      ...
    1..5
ok 16 - M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
  ---
  duration_ms: 163.579006
  type: 'suite'
  ...
# Subtest: M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
    # Subtest: M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
    ok 1 - M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
      ---
      duration_ms: 29.751963
      type: 'test'
      ...
    # Subtest: M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
    ok 2 - M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
      ---
      duration_ms: 13.786979
      type: 'test'
      ...
    # Subtest: M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
    ok 3 - M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
      ---
      duration_ms: 12.730362
      type: 'test'
      ...
    # Subtest: M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
    ok 4 - M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
      ---
      duration_ms: 45.562764
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
    ok 5 - FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
      ---
      duration_ms: 15.733185
      type: 'test'
      ...
    1..5
ok 17 - M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
  ---
  duration_ms: 118.528714
  type: 'suite'
  ...
1..17
# tests 80
# suites 17
# pass 80
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 794.846475
```

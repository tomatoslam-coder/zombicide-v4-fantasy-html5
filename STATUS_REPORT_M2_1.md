# STATUS_REPORT_M2_1 — Quest 4 補門 ＋ S1 UI 骨架移植與 Fantasy 核心冒煙接線報告

- **專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) HTML5 正式版
- **批次**：**M2-1（Part 0 Quest 4 兩道官方漏門補丁 ＋ Part 1 S1 UI 骨架移植對齊 Fantasy 核心 ＋ Part 2 冒煙驗證）**
- **工作目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`
- **全量測試結果**：**209 / 209 PASS（27 suites, 0 fail, 0 skip, 0 todo, `EXIT_CODE=0`）**
- **核心絕對唯讀證明**：14 個 `src/core/*.js` SHA-256 與 M1-6 封版 **100% 一致（0 bytes 改動）**
- **零 S1 殘留掃描**：`src/ui/`、`index.html`、`manifest.json`、`sw.js` 對 `police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1` **0 命中**
- **交收目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M2_1/`

---

## 1. Part 0 — Quest 4 (`Famine`) 兩道官方漏門修正

- 已於 `data/fantasy_quests.json` → `quest_04.doors` 追加官方規則書 p.42 遺漏之 2 道跨圖塊標準門（總門數 9 → 11）：
  1. `door_04_10`：`6R:street_1` ↔ `8R:room_1`（`standard`, `closed`, `unlock_trigger: null`）
  2. `door_04_11`：`2R:street_5` ↔ `3R:room_4`（`standard`, `closed`, `unlock_trigger: null`）
- 同步更新 `tests/m1_1_topology_all_quests.test.js` 全 11 關總門數斷言：`104` → `106`。
- 已於 `tests/m2_1_ui_adapter_smoke.test.js` 實測開啟 `door_04_10` 走入 `8R:room_1` 及開啟 `door_04_11` 走入 `3R:room_4`，全鏈路通過。

---

## 2. Part 1 — UI 骨架移植與 7 項核心 API 對齊清單

| 模組 | 完成事項 |
| :--- | :--- |
| `manifest.json` & `sw.js` | 更名為 `Zombicide: Black Plague`，快取版本改為 `zombicide-fantasy-v1`，預快取 Fantasy 5 JSON 與核心／UI 模組。 |
| `index.html` | 清除 `vehicle-popover` 與所有 S1 文案，更新為 Black Plague 標題頁、3 步 Quest 設定精靈與中世紀快速規則參考。 |
| `src/ui/SaveManager.js` | `localStorage` 前綴改為 `zombicide_fantasy_`（`zombicide_fantasy_autosave`），對齊 Fantasy `1.0.0` 存檔結構。 |
| `src/ui/BrowserDataLoader.js` | 載入 5 份鎖定 Fantasy JSON（`zombicide_bp_tiles.json`, `fantasy_quests.json`, `survivors_bp.json`, `equipment_bp.json`, `spawn_bp.json`）並直傳 `engine.boot(datasets)`。 |
| `src/ui/AssetRegistry.js` | 對齊 `fan_bp_framed/`、`standtee/`、`Card/`、`Sprite/`、`UI/start page.jpeg`；明確匯出 `getZombieAsset`, `getSurvivorAsset`, `getCardAsset`, `getTileAsset`, `getTokenAsset`，任何未知 ID 回傳安全 Inline SVG Fallback 並僅輸出 `console.warn`（0 拋錯）。 |
| `src/ui/MapRenderer.js` | 完整保留 S1 2.5D 傾斜鏡頭、平移／縮放／旋轉與 **5 合 1 大 Token 群組（`computeFiveToOneGroups`）**；徹底清除 S1 車輛渲染；新增黃／紫 Vault 房間與 Vault 門、Necromancer 立牌與生成點、Dragon Bile／Dragon Fire 區域標記、藍／綠鎖門與彩色目標。 |
| `src/ui/app.js` | 匯出可無頭測試的 `FantasyUiAdapter` 並清除所有車輛邏輯；完成全部 7 項 API 對齊：`startQuest`、`getQuestList`、`advanceZombiesPhase`、`popInterrupt`/`resolvePendingInput`、移除舊 `resolveBuildingSpawn`、改用 `engine.on`/`engine.off`、完整接通 `getQuestProgress()` / `getCombatPreview()` / `getAvailableActions()` / `getSurvivorDashboard()`。 |
| `src/ui/SidebarRenderer.js`, `ModalController.js`, `VfxController.js`, `styles.css` | 接通完整核心遊戲迴路（選關／選角 → 起始裝備 → 移動／開門／搜尋／攻擊／食物／結束回合 → 喪屍階段 → 存檔／讀檔），零報錯運作。 |

---

## 3. 靜態掃描與核心唯讀雜湊對比

### S1 遺留關鍵字掃描
```text
$ rg -n "police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1" src/ui/ index.html manifest.json sw.js
(0 matches, exit code 1)
```

### `core_sha256.txt`（14 個 `src/core/*.js` 與 M1-6 封版 100% 一致，僅 `data/fantasy_quests.json` 更新）
```text
a69b019e24c535914d65e1a5653e6905bf09c3fdfc20e4c67087649311264d1a  data/equipment_bp.json
b4b583a5903c6948365b4f1e82c82a8d6ae19eb4321ed74a2aeaa72b32120fac  data/fantasy_quests.json
ee1b1b2856d69f655a1b96bc3c37c42a19cc94e57eba4da06836dc631ec571ed  data/spawn_bp.json
3edc64d014b84658ee51476b617c9fd3b919771a94167412d91ab9203ddbc65b  data/survivors_bp.json
d1d8d7148a73a2e158d52d5886a4f724004f61f9ff8ffd7ba953d29fa9a3ec85  data/zombicide_bp_tiles.json
400f0021046cb1c0bcc4fdc11e3e24c0f7293f04db15c1595ab0669511e90dd4  src/core/ActionEngine.js
5e2bdd4d033e53f1ce94cd7645ad2c48fd710c4262bce03715b0c324eccebcda  src/core/CombatEngine.js
7acec3ab0fbd93d8cbd3556fcbdb1fb04e81d19d0d86e49d482ecc4fa3819aa8  src/core/Constants.js
ecc34ccb079ff20996ecc1f91985a16fb2211d79f433bff1b0d931e0ad3944b5  src/core/DataLoader.js
c52fdbbc568b7df789583f393322cb3eefe26157de33660951cb5eb4aaea2924  src/core/DataValidator.js
6a89b202d8af83ee5f1d9b46d160ede072c8f8abf45be2867d192f330bf07cca  src/core/EventBus.js
6f4efe094ea2f21aabbba3c839662b5c8fb7fa7a66a20df9affc9557b764bc42  src/core/GameEngine.js
257578c937f35dd38d6b491e8c3f09e540b766ccc3bcad3a5e6f03b34005eace  src/core/GameState.js
39c98ee46d8490033d076f98af4d597e3a3b01fbe27aa8ec4a6a6e9cc325da63  src/core/InventoryManager.js
d2f7b2621baae769d9a7790400c3fb216c0ea0d28403f10d0caef8329cf3cd9a  src/core/QuestRulesEngine.js
dd09d65d66548f21822c4c32b01edfd4db205630890e32f42f7c9925880cc2ab  src/core/SkillEngine.js
6737c1118a55d7c6f5ee258920d6d11d2ef1f01c6f841151234f645389f1e3ca  src/core/StateMachine.js
ca704ea41f02e746335e1723a3a8e8f7c4c1ee276b6e30b1476039798894ee8e  src/core/TopologyEngine.js
b2a138b1126afd4ffe514045780b7a5bdca0600b426fcd8facb32e88895c2ea7  src/core/ZombieEngine.js
```

---

## 4. 全量回歸測試原始 CLI Log（未刪減，209 / 209 PASS）

```text
$ node --test tests/m1_*.test.js tests/m2_1_*.test.js
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 4.674704
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 9.180526
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.414005
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 1.834119
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 4.627747
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 5.27729
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 4.129374
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 4.873892
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 7.978895
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 45.176658
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 39.297242
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 47.195984
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 8.064391
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 96.186828
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 29.61686
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 7.62349
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 24.022939
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 49.437565
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 10.880081
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 122.097676
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 15.630943
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.074613
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.424841
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.748836
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.248912
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.810529
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.010655
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.123932
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.064009
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.220069
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.378907
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 106
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 106
      ---
      duration_ms: 0.132367
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 100.208405
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.383638
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 7.102415
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 6.119549
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 8.07186
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 22.91751
  type: 'suite'
  ...
# Subtest: M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
    # Subtest: M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
    ok 1 - M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
      ---
      duration_ms: 33.83831
      type: 'test'
      ...
    1..1
ok 6 - M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
  ---
  duration_ms: 34.98483
  type: 'suite'
  ...
# Subtest: M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
    # Subtest: M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
    ok 1 - M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
      ---
      duration_ms: 16.053473
      type: 'test'
      ...
    # Subtest: M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
    ok 2 - M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
      ---
      duration_ms: 19.792016
      type: 'test'
      ...
    1..2
ok 7 - M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
  ---
  duration_ms: 36.105742
  type: 'suite'
  ...
# Subtest: M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
    # Subtest: M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
    ok 1 - M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
      ---
      duration_ms: 14.958227
      type: 'test'
      ...
    # Subtest: M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
    ok 2 - M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
      ---
      duration_ms: 20.502696
      type: 'test'
      ...
    1..2
ok 8 - M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
  ---
  duration_ms: 35.651384
  type: 'suite'
  ...
# Subtest: M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
    # Subtest: M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
    ok 1 - M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
      ---
      duration_ms: 14.037906
      type: 'test'
      ...
    # Subtest: M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
    ok 2 - M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
      ---
      duration_ms: 7.894604
      type: 'test'
      ...
    # Subtest: M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
    ok 3 - M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
      ---
      duration_ms: 7.075911
      type: 'test'
      ...
    # Subtest: M1-2-01: global instance_id uniqueness holds across entire initialized game state
    ok 4 - M1-2-01: global instance_id uniqueness holds across entire initialized game state
      ---
      duration_ms: 8.433058
      type: 'test'
      ...
    # Subtest: M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
    ok 5 - M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
      ---
      duration_ms: 29.160896
      type: 'test'
      ...
    1..5
ok 9 - M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
  ---
  duration_ms: 67.780632
  type: 'suite'
  ...
# Subtest: M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
    # Subtest: M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
    ok 1 - M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
      ---
      duration_ms: 28.114792
      type: 'test'
      ...
    # Subtest: M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
    ok 2 - M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
      ---
      duration_ms: 13.861444
      type: 'test'
      ...
    # Subtest: M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
    ok 3 - M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
      ---
      duration_ms: 15.21441
      type: 'test'
      ...
    # Subtest: M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
    ok 4 - M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
      ---
      duration_ms: 10.542005
      type: 'test'
      ...
    # Subtest: M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
    ok 5 - M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
      ---
      duration_ms: 11.791164
      type: 'test'
      ...
    1..5
ok 10 - M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
  ---
  duration_ms: 80.592534
  type: 'suite'
  ...
# Subtest: M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
    # Subtest: M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
    ok 1 - M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
      ---
      duration_ms: 25.054339
      type: 'test'
      ...
    # Subtest: M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
    ok 2 - M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
      ---
      duration_ms: 16.631247
      type: 'test'
      ...
    # Subtest: M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
    ok 3 - M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
      ---
      duration_ms: 5.806312
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
    ok 4 - REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
      ---
      duration_ms: 24.486375
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
    ok 5 - REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
      ---
      duration_ms: 21.794182
      type: 'test'
      ...
    1..5
ok 11 - M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
  ---
  duration_ms: 94.268964
  type: 'suite'
  ...
# Subtest: M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
    # Subtest: M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
    ok 1 - M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
      ---
      duration_ms: 20.961581
      type: 'test'
      ...
    # Subtest: M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
    ok 2 - M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
      ---
      duration_ms: 15.019165
      type: 'test'
      ...
    # Subtest: M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
    ok 3 - M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
      ---
      duration_ms: 18.519897
      type: 'test'
      ...
    # Subtest: M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
    ok 4 - M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
      ---
      duration_ms: 12.657574
      type: 'test'
      ...
    1..4
ok 12 - M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
  ---
  duration_ms: 68.158794
  type: 'suite'
  ...
# Subtest: M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
    # Subtest: M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
    ok 1 - M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
      ---
      duration_ms: 26.902384
      type: 'test'
      ...
    # Subtest: M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
    ok 2 - M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
      ---
      duration_ms: 31.259426
      type: 'test'
      ...
    # Subtest: M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
    ok 3 - M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
      ---
      duration_ms: 13.728233
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
    ok 4 - REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
      ---
      duration_ms: 21.70911
      type: 'test'
      ...
    # Subtest: REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
    ok 5 - REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
      ---
      duration_ms: 7.687288
      type: 'test'
      ...
    1..5
ok 13 - M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
  ---
  duration_ms: 102.502495
  type: 'suite'
  ...
# Subtest: M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
    # Subtest: M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
    ok 1 - M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
      ---
      duration_ms: 25.926561
      type: 'test'
      ...
    # Subtest: M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
    ok 2 - M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
      ---
      duration_ms: 11.440604
      type: 'test'
      ...
    # Subtest: M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
    ok 3 - M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
      ---
      duration_ms: 11.667361
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
    ok 4 - REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
      ---
      duration_ms: 18.994052
      type: 'test'
      ...
    1..4
ok 14 - M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
  ---
  duration_ms: 69.191808
  type: 'suite'
  ...
# Subtest: M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
    # Subtest: M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
    ok 1 - M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
      ---
      duration_ms: 46.478832
      type: 'test'
      ...
    # Subtest: M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
    ok 2 - M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
      ---
      duration_ms: 16.759828
      type: 'test'
      ...
    # Subtest: M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
    ok 3 - M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
      ---
      duration_ms: 22.244498
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
    ok 4 - FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
      ---
      duration_ms: 17.572026
      type: 'test'
      ...
    1..4
ok 15 - M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
  ---
  duration_ms: 104.123729
  type: 'suite'
  ...
# Subtest: M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
    # Subtest: M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
    ok 1 - M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
      ---
      duration_ms: 87.40671
      type: 'test'
      ...
    # Subtest: M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
    ok 2 - M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
      ---
      duration_ms: 14.064819
      type: 'test'
      ...
    # Subtest: M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
    ok 3 - M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
      ---
      duration_ms: 28.670748
      type: 'test'
      ...
    # Subtest: M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
    ok 4 - M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
      ---
      duration_ms: 46.374595
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
    ok 5 - FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
      ---
      duration_ms: 10.249119
      type: 'test'
      ...
    1..5
ok 16 - M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
  ---
  duration_ms: 188.014361
  type: 'suite'
  ...
# Subtest: M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
    # Subtest: M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
    ok 1 - M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
      ---
      duration_ms: 31.937696
      type: 'test'
      ...
    # Subtest: M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
    ok 2 - M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
      ---
      duration_ms: 12.67025
      type: 'test'
      ...
    # Subtest: M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
    ok 3 - M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
      ---
      duration_ms: 15.790439
      type: 'test'
      ...
    # Subtest: M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
    ok 4 - M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
      ---
      duration_ms: 50.146012
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
    ok 5 - FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
      ---
      duration_ms: 13.023261
      type: 'test'
      ...
    1..5
ok 17 - M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
  ---
  duration_ms: 124.672307
  type: 'suite'
  ...
# Subtest: M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
    # Subtest: \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
    ok 1 - \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
      ---
      duration_ms: 34.55699
      type: 'test'
      ...
    # Subtest: \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
    ok 2 - \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
      ---
      duration_ms: 11.929759
      type: 'test'
      ...
    # Subtest: \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
    ok 3 - \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
      ---
      duration_ms: 12.164217
      type: 'test'
      ...
    # Subtest: \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
    ok 4 - \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
      ---
      duration_ms: 9.870068
      type: 'test'
      ...
    # Subtest: \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
    ok 5 - \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
      ---
      duration_ms: 12.60935
      type: 'test'
      ...
    # Subtest: \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
    ok 6 - \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
      ---
      duration_ms: 12.378143
      type: 'test'
      ...
    # Subtest: \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
    ok 7 - \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
      ---
      duration_ms: 15.003807
      type: 'test'
      ...
    # Subtest: \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
    ok 8 - \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
      ---
      duration_ms: 12.0961
      type: 'test'
      ...
    # Subtest: \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
    ok 9 - \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
      ---
      duration_ms: 13.647036
      type: 'test'
      ...
    # Subtest: \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
    ok 10 - \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
      ---
      duration_ms: 15.683615
      type: 'test'
      ...
    # Subtest: \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
    ok 11 - \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
      ---
      duration_ms: 13.043766
      type: 'test'
      ...
    # Subtest: \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
    ok 12 - \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
      ---
      duration_ms: 11.013005
      type: 'test'
      ...
    # Subtest: \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
    ok 13 - \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
      ---
      duration_ms: 8.633825
      type: 'test'
      ...
    # Subtest: \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
    ok 14 - \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
      ---
      duration_ms: 13.104746
      type: 'test'
      ...
    # Subtest: \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
    ok 15 - \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
      ---
      duration_ms: 21.558289
      type: 'test'
      ...
    # Subtest: \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
    ok 16 - \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
      ---
      duration_ms: 15.255953
      type: 'test'
      ...
    1..16
ok 18 - M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
  ---
  duration_ms: 234.294859
  type: 'suite'
  ...
# Subtest: M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
    # Subtest: \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
    ok 1 - \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
      ---
      duration_ms: 31.88433
      type: 'test'
      ...
    # Subtest: \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
    ok 2 - \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
      ---
      duration_ms: 10.425641
      type: 'test'
      ...
    # Subtest: \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
    ok 3 - \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
      ---
      duration_ms: 9.253101
      type: 'test'
      ...
    # Subtest: \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
    ok 4 - \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
      ---
      duration_ms: 8.958296
      type: 'test'
      ...
    # Subtest: \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
    ok 5 - \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
      ---
      duration_ms: 9.976269
      type: 'test'
      ...
    # Subtest: \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
    ok 6 - \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
      ---
      duration_ms: 10.11591
      type: 'test'
      ...
    # Subtest: \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
    ok 7 - \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
      ---
      duration_ms: 8.780421
      type: 'test'
      ...
    # Subtest: \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
    ok 8 - \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
      ---
      duration_ms: 13.90673
      type: 'test'
      ...
    # Subtest: \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
    ok 9 - \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
      ---
      duration_ms: 11.975216
      type: 'test'
      ...
    # Subtest: \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
    ok 10 - \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
      ---
      duration_ms: 12.998396
      type: 'test'
      ...
    # Subtest: \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
    ok 11 - \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
      ---
      duration_ms: 13.951422
      type: 'test'
      ...
    # Subtest: \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
    ok 12 - \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
      ---
      duration_ms: 13.707235
      type: 'test'
      ...
    # Subtest: \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
    ok 13 - \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
      ---
      duration_ms: 13.314343
      type: 'test'
      ...
    # Subtest: \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
    ok 14 - \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
      ---
      duration_ms: 9.590368
      type: 'test'
      ...
    # Subtest: \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
    ok 15 - \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
      ---
      duration_ms: 10.698852
      type: 'test'
      ...
    # Subtest: \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
    ok 16 - \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
      ---
      duration_ms: 13.429903
      type: 'test'
      ...
    # Subtest: \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
    ok 17 - \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
      ---
      duration_ms: 20.086807
      type: 'test'
      ...
    # Subtest: \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
    ok 18 - \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
      ---
      duration_ms: 16.877432
      type: 'test'
      ...
    # Subtest: \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
    ok 19 - \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
      ---
      duration_ms: 16.517393
      type: 'test'
      ...
    # Subtest: \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
    ok 20 - \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
      ---
      duration_ms: 15.27277
      type: 'test'
      ...
    # Subtest: \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
    ok 21 - \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
      ---
      duration_ms: 17.754707
      type: 'test'
      ...
    # Subtest: \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
    ok 22 - \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
      ---
      duration_ms: 18.971547
      type: 'test'
      ...
    # Subtest: \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
    ok 23 - \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
      ---
      duration_ms: 11.446623
      type: 'test'
      ...
    # Subtest: \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
    ok 24 - \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
      ---
      duration_ms: 17.360544
      type: 'test'
      ...
    1..24
ok 19 - M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
  ---
  duration_ms: 339.454707
  type: 'suite'
  ...
# Subtest: M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
    # Subtest: ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
    ok 1 - ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
      ---
      duration_ms: 18.282365
      type: 'test'
      ...
    # Subtest: MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
    ok 2 - MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
      ---
      duration_ms: 10.605056
      type: 'test'
      ...
    # Subtest: MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
    ok 3 - MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
      ---
      duration_ms: 20.382619
      type: 'test'
      ...
    # Subtest: MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
    ok 4 - MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
      ---
      duration_ms: 33.694731
      type: 'test'
      ...
    # Subtest: MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
    ok 5 - MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
      ---
      duration_ms: 13.604173
      type: 'test'
      ...
    # Subtest: MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
    ok 6 - MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
      ---
      duration_ms: 12.864584
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
    ok 7 - FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
      ---
      duration_ms: 9.179011
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
    ok 8 - FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
      ---
      duration_ms: 29.229493
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
    ok 9 - FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
      ---
      duration_ms: 12.584709
      type: 'test'
      ...
    1..9
ok 20 - M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
  ---
  duration_ms: 162.0626
  type: 'suite'
  ...
# Subtest: M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
    # Subtest: \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
    ok 1 - \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
      ---
      duration_ms: 22.116111
      type: 'test'
      ...
    # Subtest: \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
    ok 2 - \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
      ---
      duration_ms: 10.264429
      type: 'test'
      ...
    # Subtest: \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
    ok 3 - \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
      ---
      duration_ms: 14.606213
      type: 'test'
      ...
    # Subtest: \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
    ok 4 - \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
      ---
      duration_ms: 14.37645
      type: 'test'
      ...
    # Subtest: \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
    ok 5 - \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
      ---
      duration_ms: 10.420095
      type: 'test'
      ...
    # Subtest: \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
    ok 6 - \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
      ---
      duration_ms: 11.796776
      type: 'test'
      ...
    # Subtest: \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
    ok 7 - \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
      ---
      duration_ms: 9.541448
      type: 'test'
      ...
    # Subtest: \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
    ok 8 - \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
      ---
      duration_ms: 12.358437
      type: 'test'
      ...
    # Subtest: \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
    ok 9 - \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
      ---
      duration_ms: 14.667036
      type: 'test'
      ...
    # Subtest: \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
    ok 10 - \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
      ---
      duration_ms: 12.40339
      type: 'test'
      ...
    # Subtest: \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
    ok 11 - \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
      ---
      duration_ms: 12.659837
      type: 'test'
      ...
    # Subtest: \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
    ok 12 - \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
      ---
      duration_ms: 8.807902
      type: 'test'
      ...
    # Subtest: \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
    ok 13 - \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
      ---
      duration_ms: 9.923666
      type: 'test'
      ...
    # Subtest: \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
    ok 14 - \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
      ---
      duration_ms: 11.150595
      type: 'test'
      ...
    # Subtest: \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
    ok 15 - \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
      ---
      duration_ms: 8.401339
      type: 'test'
      ...
    # Subtest: \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
    ok 16 - \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
      ---
      duration_ms: 7.465331
      type: 'test'
      ...
    # Subtest: \#75 collector_runner: killing a Runner awards double XP (2 XP)
    ok 17 - \#75 collector_runner: killing a Runner awards double XP (2 XP)
      ---
      duration_ms: 9.775131
      type: 'test'
      ...
    # Subtest: \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
    ok 18 - \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
      ---
      duration_ms: 8.551338
      type: 'test'
      ...
    # Subtest: \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
    ok 19 - \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
      ---
      duration_ms: 8.007074
      type: 'test'
      ...
    # Subtest: \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
    ok 20 - \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
      ---
      duration_ms: 9.689971
      type: 'test'
      ...
    # Subtest: \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
    ok 21 - \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
      ---
      duration_ms: 8.397774
      type: 'test'
      ...
    # Subtest: \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
    ok 22 - \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
      ---
      duration_ms: 5.146639
      type: 'test'
      ...
    1..22
ok 21 - M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
  ---
  duration_ms: 242.609519
  type: 'suite'
  ...
# Subtest: M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
    # Subtest: \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
    ok 1 - \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
      ---
      duration_ms: 24.90112
      type: 'test'
      ...
    # Subtest: \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
    ok 2 - \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
      ---
      duration_ms: 10.797154
      type: 'test'
      ...
    # Subtest: \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
    ok 3 - \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
      ---
      duration_ms: 10.778864
      type: 'test'
      ...
    # Subtest: \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
    ok 4 - \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
      ---
      duration_ms: 17.673388
      type: 'test'
      ...
    # Subtest: \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
    ok 5 - \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
      ---
      duration_ms: 11.720196
      type: 'test'
      ...
    # Subtest: \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
    ok 6 - \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
      ---
      duration_ms: 9.61635
      type: 'test'
      ...
    # Subtest: \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
    ok 7 - \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
      ---
      duration_ms: 10.447876
      type: 'test'
      ...
    # Subtest: \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
    ok 8 - \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
      ---
      duration_ms: 11.665385
      type: 'test'
      ...
    # Subtest: \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
    ok 9 - \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
      ---
      duration_ms: 12.850588
      type: 'test'
      ...
    # Subtest: \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
    ok 10 - \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
      ---
      duration_ms: 22.181727
      type: 'test'
      ...
    # Subtest: \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
    ok 11 - \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
      ---
      duration_ms: 8.034253
      type: 'test'
      ...
    # Subtest: \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
    ok 12 - \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
      ---
      duration_ms: 11.364851
      type: 'test'
      ...
    # Subtest: \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
    ok 13 - \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
      ---
      duration_ms: 8.186254
      type: 'test'
      ...
    # Subtest: \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
    ok 14 - \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
      ---
      duration_ms: 12.368992
      type: 'test'
      ...
    # Subtest: \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
    ok 15 - \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
      ---
      duration_ms: 9.672984
      type: 'test'
      ...
    # Subtest: \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
    ok 16 - \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
      ---
      duration_ms: 12.097092
      type: 'test'
      ...
    # Subtest: \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
    ok 17 - \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
      ---
      duration_ms: 8.757156
      type: 'test'
      ...
    # Subtest: \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
    ok 18 - \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
      ---
      duration_ms: 11.364307
      type: 'test'
      ...
    1..18
ok 22 - M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
  ---
  duration_ms: 226.482803
  type: 'suite'
  ...
# Subtest: M1-6 Part A: Equipment Fixes (A1–A3) & Strict Hook Registry (A4)
    # Subtest: A1-1: plenty_of_arrows in backpack enables reroll for ARROWS ranged weapons, applies +1 roll & Roll 6, and preview has 0 EventBus side effects
    ok 1 - A1-1: plenty_of_arrows in backpack enables reroll for ARROWS ranged weapons, applies +1 roll & Roll 6, and preview has 0 EventBus side effects
      ---
      duration_ms: 24.054227
      type: 'test'
      ...
    # Subtest: A1-2: plenty_of_bolts works for BOLTS ranged weapons, strictly isolated from ARROWS & orcish_crossbow melee mode; missing quiver safely ignored
    ok 2 - A1-2: plenty_of_bolts works for BOLTS ranged weapons, strictly isolated from ARROWS & orcish_crossbow melee mode; missing quiver safely ignored
      ---
      duration_ms: 10.414922
      type: 'test'
      ...
    # Subtest: A2: CONSUME_FOOD (0 AP, 0 noise, preserves Rotten) works at 0 AP, preserves 71-card conservation, triggers XP level-up, and rejects non-food atomically
    ok 3 - A2: CONSUME_FOOD (0 AP, 0 noise, preserves Rotten) works at 0 AP, preserves 71-card conservation, triggers XP level-up, and rejects non-food atomically
      ---
      duration_ms: 17.061808
      type: 'test'
      ...
    # Subtest: A3: \#handleOpenDoor() reads raw weapon melee profile dice/accuracy (great_sword 5d 5+, sword 2d 4+) and ignores combat skill bonuses
    ok 4 - A3: \#handleOpenDoor() reads raw weapon melee profile dice/accuracy (great_sword 5d 5+, sword 2d 4+) and ignores combat skill bonuses
      ---
      duration_ms: 10.38544
      type: 'test'
      ...
    # Subtest: A4: Strict Hook Registry audits 17 equipment hooks, 25 quest rules, 12 win conditions and throws [BOOT_HOOK_AUDIT_FAILED] on any orphan hook
    ok 5 - A4: Strict Hook Registry audits 17 equipment hooks, 25 quest rules, 12 win conditions and throws [BOOT_HOOK_AUDIT_FAILED] on any orphan hook
      ---
      duration_ms: 12.559075
      type: 'test'
      ...
    1..5
ok 23 - M1-6 Part A: Equipment Fixes (A1–A3) & Strict Hook Registry (A4)
  ---
  duration_ms: 75.769899
  type: 'suite'
  ...
# Subtest: M1-6 Part C1: EXT-01 through EXT-15 Extreme Stress Matrix (15/15)
    # Subtest: EXT-01: Damage 2 Friendly Fire x Chainmail 4+ & Shield (PATCH-F02: 1 armor die defends full 2 damage, Shield reroll)
    ok 1 - EXT-01: Damage 2 Friendly Fire x Chainmail 4+ & Shield (PATCH-F02: 1 armor die defends full 2 damage, Shield reroll)
      ---
      duration_ms: 39.416656
      type: 'test'
      ...
    # Subtest: EXT-02: Target Priority Shield-Wall (PATCH-F03: 1 Fatty + 1 Abomination + 3 Runners; Dmg 1 kills 0, Dmg 2 kills only Fatty, 0 Runners)
    ok 2 - EXT-02: Target Priority Shield-Wall (PATCH-F03: 1 Fatty + 1 Abomination + 3 Runners; Dmg 1 kills 0, Dmg 2 kills only Fatty, 0 Runners)
      ---
      duration_ms: 16.052471
      type: 'test'
      ...
    # Subtest: EXT-03: Dual Daggers x Barbarian x +1 to dice roll x Roll 6 (modified 5+1=6 explodes) x Lucky reroll before explode
    ok 3 - EXT-03: Dual Daggers x Barbarian x +1 to dice roll x Roll 6 (modified 5+1=6 explodes) x Lucky reroll before explode
      ---
      duration_ms: 14.336142
      type: 'test'
      ...
    # Subtest: EXT-04: Dragon Fire Range 0 self-burn x 4 Dragon Bile pool cap x RED survivor death drops team_max_danger_level
    ok 4 - EXT-04: Dragon Fire Range 0 self-burn x 4 Dragon Bile pool cap x RED survivor death drops team_max_danger_level
      ---
      duration_ms: 28.404358
      type: 'test'
      ...
    # Subtest: EXT-05: Vault 0 LOS x cross-vault noise pathfinding x Shove into Vault vs Lifesaver blocked across Vault door
    ok 5 - EXT-05: Vault 0 LOS x cross-vault noise pathfinding x Shove into Vault vs Lifesaver blocked across Vault door
      ---
      duration_ms: 10.489009
      type: 'test'
      ...
    # Subtest: EXT-06: Double Spawn triple stacking + tail wraparound + single-room building wraparound (PATCH-F04)
    ok 6 - EXT-06: Double Spawn triple stacking + tail wraparound + single-room building wraparound (PATCH-F04)
      ---
      duration_ms: 11.83657
      type: 'test'
      ...
    # Subtest: EXT-07: Necromancer storm (5 -> 6th spawn token + immediate bonus draw Necromancer -> pool 0 Extra Act + Escape beats attack -> LOSS)
    ok 7 - EXT-07: Necromancer storm (5 -> 6th spawn token + immediate bonus draw Necromancer -> pool 0 Extra Act + Escape beats attack -> LOSS)
      ---
      duration_ms: 13.505701
      type: 'test'
      ...
    # Subtest: EXT-08: All-Rotten + Zero-Noise stall (PATCH-F07) + Rotten still pays extra AP to leave zombie zone + Loud persists across End Phase
    ok 8 - EXT-08: All-Rotten + Zero-Noise stall (PATCH-F07) + Rotten still pays extra AP to leave zombie zone + Loud persists across End Phase
      ---
      duration_ms: 21.826278
      type: 'test'
      ...
    # Subtest: EXT-09: 4-Layer Defense Pipeline vs Abomination + Walkers (Tough -> Abom bypasses Armor -> Iron Hide + Shield + Lucky -> Is that all youve got?)
    ok 9 - EXT-09: 4-Layer Defense Pipeline vs Abomination + Walkers (Tough -> Abom bypasses Armor -> Iron Hide + Shield + Lucky -> Is that all youve got?)
      ---
      duration_ms: 34.484331
      type: 'test'
      ...
    # Subtest: EXT-10: Miniature pool exhaustion Extra Activation (NO Zombie Link) vs Extra Activation card in 03C (triggers Zombie Link) vs Split pool shortage
    ok 10 - EXT-10: Miniature pool exhaustion Extra Activation (NO Zombie Link) vs Extra Activation card in 03C (triggers Zombie Link) vs Split pool shortage
      ---
      duration_ms: 12.954633
      type: 'test'
      ...
    # Subtest: EXT-11: Exit Zone last alive survivor escape on Quest 7 -> has_escaped=true, is_alive=true, NEVER triggers all-dead LOSS -> WIN (PATCH-F01)
    ok 11 - EXT-11: Exit Zone last alive survivor escape on Quest 7 -> has_escaped=true, is_alive=true, NEVER triggers all-dead LOSS -> WIN (PATCH-F01)
      ---
      duration_ms: 24.168645
      type: 'test'
      ...
    # Subtest: EXT-12: Quest 4 fail_on_any_survivor_death & 6-Spawn Necromancer escape LOSS preempts End Phase WIN (PATCH-F09, F-ADJ-26)
    ok 12 - EXT-12: Quest 4 fail_on_any_survivor_death & 6-Spawn Necromancer escape LOSS preempts End Phase WIN (PATCH-F09, F-ADJ-26)
      ---
      duration_ms: 20.50552
      type: 'test'
      ...
    # Subtest: EXT-13: Search +1 card draws Aaahh!! + Destiny discard/redraw + Walker pool 0 Extra Act + double-empty deck safe 0-card return (PATCH-F08)
    ok 13 - EXT-13: Search +1 card draws Aaahh!! + Destiny discard/redraw + Walker pool 0 Extra Act + double-empty deck safe 0-card return (PATCH-F08)
      ---
      duration_ms: 10.754271
      type: 'test'
      ...
    # Subtest: EXT-14: Taunt pulls Runner & Necromancer past intervening survivor directly into taunter zone (PATCH-F06C)
    ok 14 - EXT-14: Taunt pulls Runner & Necromancer past intervening survivor directly into taunter zone (PATCH-F06C)
      ---
      duration_ms: 7.795211
      type: 'test'
      ...
    # Subtest: EXT-15: Spellbook Three Hands max-2 active guard x unloaded Orcish Crossbow (blocks Ranged, allows Melee) x Marksman Dual Hand Crossbow
    ok 15 - EXT-15: Spellbook Three Hands max-2 active guard x unloaded Orcish Crossbow (blocks Ranged, allows Melee) x Marksman Dual Hand Crossbow
      ---
      duration_ms: 11.025647
      type: 'test'
      ...
    1..15
ok 24 - M1-6 Part C1: EXT-01 through EXT-15 Extreme Stress Matrix (15/15)
  ---
  duration_ms: 279.614829
  type: 'suite'
  ...
# Subtest: M1-6 Part B: QuestRulesEngine — All 11 Official Quests (quest_00..quest_10) & 25 Special Rules
    # Subtest: quest_00 (Danse Macabre): q00_no_necromancers, q00_abomination_as_fatty, q00_empty_vault, q00_colored_locks & exit victory (zombies allowed)
    ok 1 - quest_00 (Danse Macabre): q00_no_necromancers, q00_abomination_as_fatty, q00_empty_vault, q00_colored_locks & exit victory (zombies allowed)
      ---
      duration_ms: 28.161551
      type: 'test'
      ...
    # Subtest: quest_01 (Big Game Hunting): q01_blue_objective_boss_spawn (Necromancer if none, Abomination if Necro on board) & win condition
    ok 2 - quest_01 (Big Game Hunting): q01_blue_objective_boss_spawn (Necromancer if none, Abomination if Necro on board) & win condition
      ---
      duration_ms: 26.691577
      type: 'test'
      ...
    # Subtest: quest_02 (The Black Book): q02_colored_locks, q02_black_book & 3-part win condition (black_book + 2 artifacts + RED)
    ok 3 - quest_02 (The Black Book): q02_colored_locks, q02_black_book & 3-part win condition (black_book + 2 artifacts + RED)
      ---
      duration_ms: 19.435447
      type: 'test'
      ...
    # Subtest: quest_03 (The Shepherds): q03_ambush_objectives spawns 1 zombie card in objective zone on blue/green reveal & win on all objectives
    ok 4 - quest_03 (The Shepherds): q03_ambush_objectives spawns 1 zombie card in objective zone on blue/green reveal & win on all objectives
      ---
      duration_ms: 16.433959
      type: 'test'
      ...
    # Subtest: quest_04 (Famine): q04_zero_casualties (6 required, 1 death = immediate LOSS), q04_yellow_vault_locked & ordered Step 1 provisions -> Step 2 vault End Phase
    ok 5 - quest_04 (Famine): q04_zero_casualties (6 required, 1 death = immediate LOSS), q04_yellow_vault_locked & ordered Step 1 provisions -> Step 2 vault End Phase
      ---
      duration_ms: 37.059829
      type: 'test'
      ...
    # Subtest: quest_05 (The Commandry): q05_colored_locks & exit at 6R:room_1 with require_no_zombies_in_exit: true
    ok 6 - quest_05 (The Commandry): q05_colored_locks & exit at 6R:room_1 with require_no_zombies_in_exit: true
      ---
      duration_ms: 22.611535
      type: 'test'
      ...
    # Subtest: quest_06 (In Caligine Abditus): q06_vault_distribution (Yellow=2, Violet=0), q06_colored_locks & exit 5R:room_1
    ok 7 - quest_06 (In Caligine Abditus): q06_vault_distribution (Yellow=2, Violet=0), q06_colored_locks & exit 5R:room_1
      ---
      duration_ms: 17.913255
      type: 'test'
      ...
    # Subtest: quest_07 (Dead Trail): q07_locked_vaults & q07_ordered_exit (F-ADJ-20: Step 1 6 objectives + 2 artifacts before Step 2 exit)
    ok 8 - quest_07 (Dead Trail): q07_locked_vaults & q07_ordered_exit (F-ADJ-20: Step 1 6 objectives + 2 artifacts before Step 2 exit)
      ---
      duration_ms: 21.338274
      type: 'test'
      ...
    # Subtest: quest_08 (The Evil Temple): q08_deck_exclusion (Dragon Bile & Torch removed from deck, 1+1 in Yellow vault), q08_locked_vaults & win
    ok 9 - quest_08 (The Evil Temple): q08_deck_exclusion (Dragon Bile & Torch removed from deck, 1+1 in Yellow vault), q08_locked_vaults & win
      ---
      duration_ms: 16.538088
      type: 'test'
      ...
    # Subtest: quest_09 (The Hellhole): q09_hellhole_double_spawn (2 tokens in 1V:room_1), q09_dragon_bile_objectives & ordered q09_move_spawns_to_hellhole -> Dragon Fire
    ok 10 - quest_09 (The Hellhole): q09_hellhole_double_spawn (2 tokens in 1V:room_1), q09_dragon_bile_objectives & ordered q09_move_spawns_to_hellhole -> Dragon Fire
      ---
      duration_ms: 24.75253
      type: 'test'
      ...
    # Subtest: quest_10 (Trial by Fire): q10_dragon_bile_vault (4 in violet vault locked until all 3 objs), q10_blue_artifact, q10_sealed_room_4v_r4 & q10_boss_target
    ok 11 - quest_10 (Trial by Fire): q10_dragon_bile_vault (4 in violet vault locked until all 3 objs), q10_blue_artifact, q10_sealed_room_4v_r4 & q10_boss_target
      ---
      duration_ms: 28.710067
      type: 'test'
      ...
    # Subtest: Dumb UI Plug: getQuestProgress() returns deep copy and emits strictly 0 EventBus events across all 11 quests
    ok 12 - Dumb UI Plug: getQuestProgress() returns deep copy and emits strictly 0 EventBus events across all 11 quests
      ---
      duration_ms: 5.939412
      type: 'test'
      ...
    1..12
ok 25 - M1-6 Part B: QuestRulesEngine — All 11 Official Quests (quest_00..quest_10) & 25 Special Rules
  ---
  duration_ms: 267.313428
  type: 'suite'
  ...
# Subtest: M1-6 Part C2: Full Save/Load Round-Trip (4 High-Difficulty Breakpoints)
    # Subtest: Breakpoint 1 (ACT_LOOP mid-turn): preserves AP, 71-card conservation, skill_usage_this_turn, noise & XP across fresh engine
    ok 1 - Breakpoint 1 (ACT_LOOP mid-turn): preserves AP, 71-card conservation, skill_usage_this_turn, noise & XP across fresh engine
      ---
      duration_ms: 29.507309
      type: 'test'
      ...
    # Subtest: Breakpoint 2 (INT_PENDING mid-interrupt): BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE & DESTINY_AAAHH_CHOICE all resume cleanly after load
    ok 2 - Breakpoint 2 (INT_PENDING mid-interrupt): BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE & DESTINY_AAAHH_CHOICE all resume cleanly after load
      ---
      duration_ms: 63.349825
      type: 'test'
      ...
    # Subtest: Breakpoint 3 (ZOMBIE_ACT / SPAWN_PHASE mid-phase): preserves quest_09 dual red tokens, Necromancer Spawn & Double Spawn across load
    ok 3 - Breakpoint 3 (ZOMBIE_ACT / SPAWN_PHASE mid-phase): preserves quest_09 dual red tokens, Necromancer Spawn & Double Spawn across load
      ---
      duration_ms: 21.426912
      type: 'test'
      ...
    # Subtest: Breakpoint 4 (Quest progression mid-quest): preserves unlocked doors/vaults, quest_10_boss_abomination tag & ordered Step 1 completion across load
    ok 4 - Breakpoint 4 (Quest progression mid-quest): preserves unlocked doors/vaults, quest_10_boss_abomination tag & ordered Step 1 completion across load
      ---
      duration_ms: 46.673294
      type: 'test'
      ...
    1..4
ok 26 - M1-6 Part C2: Full Save/Load Round-Trip (4 High-Difficulty Breakpoints)
  ---
  duration_ms: 162.180001
  type: 'suite'
  ...
# Subtest: M2-1 UI Adapter, AssetRegistry Fallback & Quest 4 Door Smoke Tests
    # Subtest: AssetRegistry exposes all 5 unified methods and returns safe SVG fallbacks with 0 throws on unknown IDs
    ok 1 - AssetRegistry exposes all 5 unified methods and returns safe SVG fallbacks with 0 throws on unknown IDs
      ---
      duration_ms: 2.549311
      type: 'test'
      ...
    # Subtest: MapRenderer 5-to-1 Big Token grouping helper merges every 5 zombies into 1 Big Token
    ok 2 - MapRenderer 5-to-1 Big Token grouping helper merges every 5 zombies into 1 Big Token
      ---
      duration_ms: 1.138062
      type: 'test'
      ...
    # Subtest: SaveManager uses zombicide_fantasy_ prefix and validates Fantasy 1.0.0 payload round-trip
    ok 3 - SaveManager uses zombicide_fantasy_ prefix and validates Fantasy 1.0.0 payload round-trip
      ---
      duration_ms: 23.602213
      type: 'test'
      ...
    # Subtest: FantasyUiAdapter full E2E smoke chain on quest_04 (door_04_10 -> 8R:room_1, door_04_11 -> 3R:room_4, Search, Attack, Zombie Phase, Save/Load)
    ok 4 - FantasyUiAdapter full E2E smoke chain on quest_04 (door_04_10 -> 8R:room_1, door_04_11 -> 3R:room_4, Search, Attack, Zombie Phase, Save/Load)
      ---
      duration_ms: 46.470749
      type: 'test'
      ...
    1..4
ok 27 - M2-1 UI Adapter, AssetRegistry Fallback & Quest 4 Door Smoke Tests
  ---
  duration_ms: 75.36632
  type: 'suite'
  ...
1..27
# tests 209
# suites 27
# pass 209
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 1935.447032
EXIT_CODE=0
```

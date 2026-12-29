# STATUS REPORT — M2-2 (8-Slot Black Plague Dashboard + 6 Fantasy Exclusive Systems Wiring)

- **專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) HTML5 Production Edition
- **工作目錄**：`/home/antigravity/zombicide-v4-fantasy-html5/`
- **批次**：M2-2（8 格 Dashboard 視覺槽位、3 HP 獨立血條、XP 升級條、Reorganize 0 AP 草稿彈窗、Combat Preview + Quiver/Bolt 重骰、4 層護甲防禦彈窗、Bloodlust、4 大 Enchantment、龍膽/龍火、11 關任務追蹤器與結算覆蓋層）
- **測試結果**：`216 / 216 PASS`（`0 fail`, `0 skipped`, `EXIT_CODE=0`）
- **核心與資料鎖定紅線**：`19 / 19 OK`（`sha256sum -c core_sha256.txt` 零差異，14 份 `src/core/*.js` 與 5 份 `data/*.json` 100% 唯讀未改）

---

## 1. 本批次交付與修改檔案清單

| 檔案 | 變更摘要 |
|---|---|
| `src/ui/SidebarRenderer.js` | 完整 8 格 Black Plague Dashboard（左手、右手、護甲槽 Body Armor、背包 1–5 含卡面縮圖與裝彈/護甲標籤）；獨立 3-HP 血條（傷口不佔槽位）；XP 進度條（7/19/43）；0 AP 食物卡按鈕（即使 `ap_remaining === 0` 亦顯示）；`整理背包` 按鈕；`BLOODLUST`、4 大 `ENCHANT`（Healing / Invisibility / Repulse / Speed）、`THROW_DRAGON_BILE`、`IGNITE_DRAGON_FIRE`；可折疊 11 關任務進度追蹤器（`engine.getQuestProgress()`、有序步驟標記、解鎖門與密室標籤）。 |
| `src/ui/ModalController.js` | 匯出純函式 0-AP 本地草稿工具（`createReorganizeDraft`、`moveCardInDraft`、`draftToReorganizeLayout`）與 `renderReorganizeModal`（0 AP 預覽 → 1 AP 確認 / 取消 0 副作用）；`renderCombatPreviewModal`（`getCombatPreview()`、Friendly Fire `PATCH-F02` 警告、`can_reroll_via_equipment` + `use_ammo_reroll: true` 箭筒/弩箭勾選）；`renderBloodlustModal` 與 `renderEnchantModal`；完整 `PENDING_INPUT` 彈窗（`BACKPACK_OVERFLOW_CHOICE`、`DESTINY_AAAHH_CHOICE`、`LEVEL_UP_CHOICE` 接 `getSkillCatalog()` 說明、`WOUND_ALLOC`、`ARMOR_DEFENSE_CHOICE` 含 3+/4+/5+ 護甲、盾牌重骰與棄裝抵傷）；`renderGameOver` 顯示 `reason` 與 `kill_counts` 統計。 |
| `src/ui/app.js` | `FantasyUiAdapter` 新增 `getSkillCatalog()`；`mountFantasyApp()` 完整接通 `onOpenReorganize`、`onConsumeFood`、`onOpenBloodlust`、`onOpenEnchant`、`openCombatPreview`（攻擊前強制預覽）、`THROW_DRAGON_BILE` / `IGNITE_DRAGON_FIRE` 地圖目標選區、傳遞 `skillCatalog` 至 `renderPendingInput`、傳遞 `killCounts` 至 `renderGameOver`。 |
| `src/ui/styles.css` | 補齊 8 格 Dashboard 視覺槽、獨立 3-HP 血條、XP 條、食物按鈕、Reorganize 草稿桶、Combat Preview 警告/重骰、Bloodlust/Enchant 彈窗、11 關任務折疊與解鎖標籤樣式。 |
| `tests/m2_2_dashboard_modals_and_fantasy_ui.test.js` | 新增 7 項 M2-2 全流程互動與規則通電測試（`M2-2-01` ~ `M2-2-07`），全程驗證 71 張裝備卡守恆與零副作用。 |

---

## 2. 紅線與靜態掃描證明

- **19/19 核心與資料檔 SHA-256 校驗（0 Diff vs M2-1）**：
```text
data/equipment_bp.json: OK
data/fantasy_quests.json: OK
data/spawn_bp.json: OK
data/survivors_bp.json: OK
data/zombicide_bp_tiles.json: OK
src/core/ActionEngine.js: OK
src/core/CombatEngine.js: OK
src/core/Constants.js: OK
src/core/DataLoader.js: OK
src/core/DataValidator.js: OK
src/core/EventBus.js: OK
src/core/GameEngine.js: OK
src/core/GameState.js: OK
src/core/InventoryManager.js: OK
src/core/QuestRulesEngine.js: OK
src/core/SkillEngine.js: OK
src/core/StateMachine.js: OK
src/core/TopologyEngine.js: OK
src/core/ZombieEngine.js: OK
SHA_EXIT=0
```
- **DOM ID 全量交叉檢查**：`DOM_IDS_VERIFIED=53 MISSING=0`（`src/ui/*.js` 內所有 `document.getElementById(...)` 100% 存在於 `index.html`）。
- **Season 1 殘留關鍵字掃描**：`S1_HITS=0`（`police_car|pimp_car|enter_car|exit_car|mission_s1|equipment_s1|survivors_s1|spawn_s1|zombicide_s1`）。
- **佔位符 / 假資料掃描**：`STUB_HITS=0`（`TODO|FIXME|MOCK|STUB`）。

---

## 3. 完整未刪減回歸測試 CLI Log（`node --test tests/m1_*.test.js tests/m2_*.test.js`）

```text
TAP version 13
# Subtest: M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
    # Subtest: DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
    ok 1 - DATA_JSON: all 5 real JSON files load with zero errors and exact locked counts
      ---
      duration_ms: 3.228433
      type: 'test'
      ...
    # Subtest: APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
    ok 2 - APP_BOOT: engine.boot() succeeds, emits app:boot_ready, sets APP_TITLE, and exposes read-only catalogs
      ---
      duration_ms: 5.769483
      type: 'test'
      ...
    # Subtest: RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
    ok 3 - RULE_PRIORITY: QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY (F-ADJ-26)
      ---
      duration_ms: 0.267888
      type: 'test'
      ...
    # Subtest: APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
    ok 4 - APP_ERROR: missing files from nonexistent directory locks into APP_ERROR and blocks startQuest
      ---
      duration_ms: 1.396547
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
    ok 5 - APP_ERROR: corrupt equipment count (70 instead of 71) enters APP_ERROR
      ---
      duration_ms: 2.892609
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
    ok 6 - APP_ERROR: corrupt spawn deck (53 instead of 54) enters APP_ERROR
      ---
      duration_ms: 3.301146
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
    ok 7 - APP_ERROR: corrupt tiles (missing tile) enters APP_ERROR
      ---
      duration_ms: 2.471434
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
    ok 8 - APP_ERROR: corrupt quest referencing nonexistent tile_id enters APP_ERROR
      ---
      duration_ms: 3.413406
      type: 'test'
      ...
    # Subtest: APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
    ok 9 - APP_ERROR: corrupt quest door coordinate enters APP_ERROR and retryBoot() recovers cleanly
      ---
      duration_ms: 5.971104
      type: 'test'
      ...
    1..9
ok 1 - M1-1 Data Integrity, APP_BOOT, APP_ERROR & RULE_PRIORITY
  ---
  duration_ms: 30.133006
  type: 'suite'
  ...
# Subtest: M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
    # Subtest: F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
    ok 1 - F-ADJ-01 & F-ADJ-26: survivor count validation (1 rejected, 7 rejected, 2..6 accepted; Quest 4 enforces exact 6)
      ---
      duration_ms: 27.880455
      type: 'test'
      ...
    # Subtest: F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
    ok 2 - F_STATE_00: ALL 11 Quests deck_modifications (Q00 removes \#41-\#46, Q08 removes Bile+Torch into Yellow Vault, Q10 puts 4 Bile into Violet Vault)
      ---
      duration_ms: 38.745218
      type: 'test'
      ...
    # Subtest: START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
    ok 3 - START_EQUIP_ALLOC guard: blocks F_STATE_01 before alloc, rejects missing survivor, shuffles unallocated grey cards, never shuffles blue Vault cards, rejects duplicate alloc
      ---
      duration_ms: 9.127682
      type: 'test'
      ...
    1..3
ok 2 - M1-1 Setup, Deck Overrides & START_EQUIP_ALLOC Guards
  ---
  duration_ms: 77.25343
  type: 'suite'
  ...
# Subtest: M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
    # Subtest: F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
    ok 1 - F_STATE_01 -> F_STATE_02 -> F_STATE_03A..03C -> F_STATE_04: free activation order, no double activation, escaped exclusion, noise clear preserving loud_zone_id, free reload, Regeneration
      ---
      duration_ms: 21.424334
      type: 'test'
      ...
    # Subtest: INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
    ok 2 - INT_STACK: 3-level nested LIFO (A -> B -> C pops C -> B -> A) and one-shot interrupt_check_token
      ---
      duration_ms: 7.726338
      type: 'test'
      ...
    # Subtest: PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
    ok 3 - PENDING_INPUT: all 11 types registered, open/resolve cycle works, and blocks all other actions while open
      ---
      duration_ms: 22.92884
      type: 'test'
      ...
    # Subtest: CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
    ok 4 - CHECK_WIN_LOSS all 4 outcomes + PATCH-F01 escape non-loss guard + F_STATE_99 hard stop
      ---
      duration_ms: 57.905194
      type: 'test'
      ...
    # Subtest: SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
    ok 5 - SSOT_CORE & IN_GAME_MENU: getSnapshot() deep-copy immutability & menu_return_to restoration
      ---
      duration_ms: 9.989675
      type: 'test'
      ...
    1..5
ok 3 - M1-1 StateMachine, INT_STACK, PENDING_INPUT, CHECK_WIN_LOSS, F_STATE_99 & UI Plugs
  ---
  duration_ms: 120.603149
  type: 'suite'
  ...
# Subtest: M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
    # Subtest: TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 1 - TOPOLOGY_NOISE [quest_00] Danse Macabre: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 16.809427
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 2 - TOPOLOGY_NOISE [quest_01] Big Game Hunting: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.536827
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 3 - TOPOLOGY_NOISE [quest_02] The Black Book: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.454231
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 4 - TOPOLOGY_NOISE [quest_03] The Shepherds: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.019903
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 5 - TOPOLOGY_NOISE [quest_04] Famine: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 10.896016
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 6 - TOPOLOGY_NOISE [quest_05] The Commandry: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 8.327972
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 7 - TOPOLOGY_NOISE [quest_06] In Caligine Abditus: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.84826
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 8 - TOPOLOGY_NOISE [quest_07] Dead Trail: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 6.834247
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 9 - TOPOLOGY_NOISE [quest_08] The Evil Temple: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 9.616189
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 10 - TOPOLOGY_NOISE [quest_09] The Hellhole: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 7.080253
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
    ok 11 - TOPOLOGY_NOISE [quest_10] Trial by Fire: tiles, zones, bidirectional doors, vaults, spawns & objectives
      ---
      duration_ms: 11.84392
      type: 'test'
      ...
    # Subtest: TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 106
    ok 12 - TOPOLOGY_NOISE: aggregate door count across all 11 quests equals 106
      ---
      duration_ms: 0.139645
      type: 'test'
      ...
    1..12
ok 4 - M1-1 Topology: ALL 11 Quests (quest_00..quest_10) Stitch & Integrity
  ---
  duration_ms: 105.929776
  type: 'suite'
  ...
# Subtest: M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
    # Subtest: LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
    ok 1 - LOS: Street unlimited straight line, corner/wall blocked, closed door blocked, building sees max 1 zone through open door
      ---
      duration_ms: 1.262863
      type: 'test'
      ...
    # Subtest: F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
    ok 2 - F-ADJ-05 & F-ADJ-06: Open Vault door ALWAYS blocks LOS, yet Zombie BFS routes through open Vault door
      ---
      duration_ms: 7.564754
      type: 'test'
      ...
    # Subtest: F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
    ok 3 - F-ADJ-04: 18-token physical Noise Pool hard cap rejects 19th token and emits noise:updated
      ---
      duration_ms: 4.947133
      type: 'test'
      ...
    # Subtest: PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
    ok 4 - PATCH-F07: Zero-noise & no visible non-Rotten survivor guard returns should_move=false
      ---
      duration_ms: 8.445162
      type: 'test'
      ...
    1..4
ok 5 - M1-1 LOS, Vault Zero-LOS + BFS Pathing, Noise Pool (18) & Zero-Noise Guard
  ---
  duration_ms: 22.446713
  type: 'suite'
  ...
# Subtest: M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
    # Subtest: M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
    ok 1 - M1-2-02: legal move costs 1 AP, zombie-leaving penalty costs 1+N AP, Slippery ignores penalty, closed door & non-adjacent rejected
      ---
      duration_ms: 26.583178
      type: 'test'
      ...
    1..1
ok 6 - M1-2-02: MOVE Action (AP cost, Zombies in zone, Slippery & Illegal Moves)
  ---
  duration_ms: 27.354367
  type: 'suite'
  ...
# Subtest: M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
    # Subtest: M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
    ok 1 - M1-2-03: locked door rejected, missing door weapon rejected, failed roll still adds noise (F-ADJ-07), success opens & reveals single-room building with PATCH-F04 wrap-around
      ---
      duration_ms: 16.03339
      type: 'test'
      ...
    # Subtest: M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
    ok 2 - M1-2-03: multi-room building opens ROOM_ORDER_CHOICE, Vault door never spawns, already-revealed building never re-spawns
      ---
      duration_ms: 19.404194
      type: 'test'
      ...
    1..2
ok 7 - M1-2-03: OPEN_DOOR + INT_BUILDING_SPAWN + ROOM_ORDER_CHOICE + PATCH-F04 Double Spawn
  ---
  duration_ms: 36.510319
  type: 'suite'
  ...
# Subtest: M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
    # Subtest: M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
    ok 1 - M1-2-04: rejects Street, Vault, Zombie-occupied room, and 2nd search; handles double-empty safely
      ---
      duration_ms: 13.884128
      type: 'test'
      ...
    # Subtest: M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
    ok 2 - M1-2-04: Aaahh!! spawns Walker without cancelling Search:+1 card, handles Walker pool=0 Extra Activation, and Destiny redraw has zero infinite loop
      ---
      duration_ms: 20.084937
      type: 'test'
      ...
    1..2
ok 8 - M1-2-04: SEARCH + INT_AAAHH_SPAWN + DESTINY_AAAHH_CHOICE + Double-Empty Guard
  ---
  duration_ms: 34.278076
  type: 'suite'
  ...
# Subtest: M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
    # Subtest: M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
    ok 1 - M1-2-01: getSurvivorDashboard returns exact 8-slot deep copy (hand_left, hand_right, body_slot, backpack[5])
      ---
      duration_ms: 15.50864
      type: 'test'
      ...
    # Subtest: M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
    ok 2 - M1-2-01: body_slot red line accepts BODY armor and rejects weapons, spells, and consumables
      ---
      duration_ms: 8.442648
      type: 'test'
      ...
    # Subtest: M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
    ok 3 - M1-2-01: F-ADJ-09 Three Hands / Spellbook guard allows max 2 active cards and rejects 3 simultaneous cards
      ---
      duration_ms: 7.261307
      type: 'test'
      ...
    # Subtest: M1-2-01: global instance_id uniqueness holds across entire initialized game state
    ok 4 - M1-2-01: global instance_id uniqueness holds across entire initialized game state
      ---
      duration_ms: 9.534254
      type: 'test'
      ...
    # Subtest: M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
    ok 5 - M1-2-05: BACKPACK_OVERFLOW_CHOICE stages pending_overflow_card, survives Save/Load, blocks actions, and supports DISCARD_NEW & REPLACE_EXISTING
      ---
      duration_ms: 27.912906
      type: 'test'
      ...
    1..5
ok 9 - M1-2-01 & M1-2-05: 8-Slot Dashboard, Body Armor Red Line, Three Hands & Overflow Staging
  ---
  duration_ms: 70.244453
  type: 'suite'
  ...
# Subtest: M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
    # Subtest: M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
    ok 1 - M1-2-06: REORGANIZE (0 AP free window vs 1 AP normal) and TRADE (same-zone ok, cross-zone/dead rejected, overflow guarded)
      ---
      duration_ms: 28.239708
      type: 'test'
      ...
    # Subtest: M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
    ok 2 - M1-2-07: TAKE_VAULT_ITEM rejects outside Vault, succeeds inside Quest 08 Yellow Vault (Dragon Bile & Torch) even with zombie present (F-ADJ-08)
      ---
      duration_ms: 14.32769
      type: 'test'
      ...
    # Subtest: M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
    ok 3 - M1-2-08: TAKE_OBJECTIVE awards XP, crosses Yellow 7 XP (+1 AP immediately), unlocks colored door & emits objective:taken
      ---
      duration_ms: 13.765078
      type: 'test'
      ...
    # Subtest: M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
    ok 4 - M1-2-09 & M1-2-10: MAKE_NOISE respects 18-pool cap & clears Rotten; RELOAD reloads unloaded weapon and rejects already-loaded
      ---
      duration_ms: 10.208966
      type: 'test'
      ...
    # Subtest: M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
    ok 5 - M1-2-11: ENCHANT (Healing & Invisibility) checks LOS, once-per-turn, adds noise, records active_enchantments & emits enchantment:cast
      ---
      duration_ms: 11.694864
      type: 'test'
      ...
    1..5
ok 10 - M1-2-06..11: REORGANIZE, TRADE, TAKE_VAULT_ITEM, TAKE_OBJECTIVE, MAKE_NOISE, RELOAD, ENCHANT
  ---
  duration_ms: 79.413546
  type: 'suite'
  ...
# Subtest: M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
    # Subtest: M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
    ok 1 - M1-2-12: ESCAPE enforces 3-condition guard (turn end, zombie-free exit, Quest 7 prereqs) and chains to SURVIVOR_ACT_END
      ---
      duration_ms: 26.686311
      type: 'test'
      ...
    # Subtest: M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
    ok 2 - M1-2-13: Rotten activates on quiet turn end, stays false on noisy turn; Zombie link saves/restores original survivor context without marking done
      ---
      duration_ms: 14.849117
      type: 'test'
      ...
    # Subtest: M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
    ok 3 - M1-2-14: getAvailableActions returns complete Dumb UI button metadata with zero UI rule calculation
      ---
      duration_ms: 6.650386
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
    ok 4 - REGRESSION-1 (M1-2-05/06): multi-card TRADE into full partner preserves ALL 71 cards across overflow queue and Save/Load
      ---
      duration_ms: 22.537779
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
    ok 5 - REGRESSION-2 (M1-2-11): repulse illegal destination leaves ZERO state side-effects; speed validates 1-2 open steps & blocks wall/over-range/zombie-intermediate
      ---
      duration_ms: 20.703908
      type: 'test'
      ...
    1..5
ok 11 - M1-2-12, M1-2-13 & M1-2-14: ESCAPE 3-Guard, Rotten, Zombie Link Context & Dumb UI Plugs
  ---
  duration_ms: 95.023178
  type: 'suite'
  ...
# Subtest: M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
    # Subtest: M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
    ok 1 - M1-3-01: rejected combat actions (out-of-range, no LOS, unloaded, Three Hands >2) have ZERO state side-effects
      ---
      duration_ms: 22.940454
      type: 'test'
      ...
    # Subtest: M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
    ok 2 - M1-3-02 & M1-3-03: Dual Wield (dual daggers = 4 dice), rejects mismatched/non-dual, Melee free targeting & non-stacking Damage 1 vs Fatty
      ---
      duration_ms: 15.290229
      type: 'test'
      ...
    # Subtest: M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
    ok 3 - M1-3-04: PATCH-F03 Ranged/Magic Shield-Wall absorbs low-damage hits on Fatty/Abomination and pauses COMBAT_TACTIC_CHOICE when both Fatty & Abomination present
      ---
      duration_ms: 20.524439
      type: 'test'
      ...
    # Subtest: M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
    ok 4 - M1-3-07: Dual Hand Crossbows consume is_loaded on both; Orcish Crossbow unloaded blocks Ranged but allows Melee (F-ADJ-11)
      ---
      duration_ms: 12.81337
      type: 'test'
      ...
    1..4
ok 12 - M1-3-01, M1-3-02, M1-3-03, M1-3-04 & M1-3-07: Combat Pre-Validation, Dual Wield, Melee, Shield-Wall & Reload
  ---
  duration_ms: 72.725197
  type: 'suite'
  ...
# Subtest: M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
    # Subtest: M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
    ok 1 - M1-3-08: THROW_DRAGON_BILE 4-pool cap triggers COMBAT_TACTIC_CHOICE; IGNITE_DRAGON_FIRE is 0 noise, kills Abomination, and Range 0 self-burn kills caster bypassing armor
      ---
      duration_ms: 27.244345
      type: 'test'
      ...
    # Subtest: M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
    ok 2 - M1-3-09, M1-3-11 & M1-3-13: Single XP jump crosses Orange (19) & Red (43) sequentially, killing Necromancer opens NECRO_REMOVE, and Save/Load preserves mid-interrupt state
      ---
      duration_ms: 33.221366
      type: 'test'
      ...
    # Subtest: M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
    ok 3 - M1-3-14: getCombatPreview returns complete Dumb UI preview (dice, accuracy, damage, friendly fire, priority tiers) and getAvailableActions lists combat
      ---
      duration_ms: 11.534205
      type: 'test'
      ...
    # Subtest: REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
    ok 4 - REGRESSION-2 (M1-3-09): TAKE_OBJECTIVE crossing 16->21 XP (Orange) and 40->45 XP (Red) triggers LEVEL_UP_CHOICE and unlocks skills
      ---
      duration_ms: 23.35644
      type: 'test'
      ...
    # Subtest: REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
    ok 5 - REGRESSION-3 (M1-3-14): getCombatPreview emits strictly ZERO ACTION_REJECTED events on invalid/out-of-range/no-LOS/unloaded queries
      ---
      duration_ms: 7.858803
      type: 'test'
      ...
    1..5
ok 13 - M1-3-08, M1-3-09, M1-3-11, M1-3-13 & M1-3-14: Dragon Fire, XP 7/19/43, Necro Remove, Save/Load & Combat Preview
  ---
  duration_ms: 104.332011
  type: 'suite'
  ...
# Subtest: M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
    # Subtest: M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
    ok 1 - M1-3-05 & M1-3-06 (PATCH-F02): Crossbow Damage 2 Friendly Fire rolls 1 die per miss (0 or 2 wounds, NEVER 1!), excludes shooter, and enforces Armor+Shield 2-way choice
      ---
      duration_ms: 26.053551
      type: 'test'
      ...
    # Subtest: M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
    ok 2 - M1-3-06 & M1-3-12: Abomination attack skips Layer 3 Armor Roll, keeps Layer 2 Tough AND Layer 4 manual equipment discard (Is that all youve got?)
      ---
      duration_ms: 12.319358
      type: 'test'
      ...
    # Subtest: M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
    ok 3 - M1-3-10: INT_SURVIVOR_DEATH in Zombie Phase discards all 8 slots, recomputes danger, emits survivor:died, and NEVER jumps to Players Phase
      ---
      duration_ms: 11.095966
      type: 'test'
      ...
    # Subtest: REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
    ok 4 - REGRESSION-1 (M1-3-06): DISCARD_EQUIP_FOR_WOUNDS rejects invalid/duplicate card IDs with ZERO discard_resolved pollution and allows valid retry
      ---
      duration_ms: 15.375149
      type: 'test'
      ...
    1..4
ok 14 - M1-3-05, M1-3-06, M1-3-10 & M1-3-12: Friendly Fire, 4-Layer Armor Pipeline, PATCH-F02 & Survivor Death
  ---
  duration_ms: 65.890113
  type: 'suite'
  ...
# Subtest: M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
    # Subtest: M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
    ok 1 - M1-4-05 Branches 1, 2, 3, 4 & 5: Spawn+Redraw, Flee BFS, Escape Priority (F-ADJ-18), 6-Spawn Active Loss vs Inactive Safe, and Pool=0 Extra Move
      ---
      duration_ms: 49.295021
      type: 'test'
      ...
    # Subtest: M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
    ok 2 - M1-4-05 + M1-3-11: NECRO_REMOVE emits spawn:token_removed and keeps active spawn count below 6
      ---
      duration_ms: 18.04211
      type: 'test'
      ...
    # Subtest: M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
    ok 3 - M1-4-06 & M1-4-07: Mid-phase WOUND_ALLOC Save/Load resume + Read-Only UI plugs emit strictly ZERO side-effects
      ---
      duration_ms: 22.811409
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
    ok 4 - FIX_TASK_M1_4 \#1 Regression: 03C Extra Activation pauses on WOUND_ALLOC -> Save/Load -> resolve -> resume completes remaining Extra Activation move, draws strictly 3 cards total, and leaves interrupt_stack empty
      ---
      duration_ms: 17.945874
      type: 'test'
      ...
    1..4
ok 15 - M1-4-05, M1-4-06 & M1-4-07: Necromancer 5 Branches, 6-Spawn is_active Sync, Save/Load & UI Plugs
  ---
  duration_ms: 109.200358
  type: 'suite'
  ...
# Subtest: M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
    # Subtest: M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
    ok 1 - M1-4-03: All 54 spawn cards parse and execute cleanly across BLUE, YELLOW, ORANGE, and RED danger levels + deterministic deck reshuffle
      ---
      duration_ms: 87.574857
      type: 'test'
      ...
    # Subtest: M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
    ok 2 - M1-4-03 (PATCH-F04): Consecutive 2x Double Spawn queues 4 draws on next zone, and tail-zone Double Spawn wraps around to zone 1
      ---
      duration_ms: 13.808919
      type: 'test'
      ...
    # Subtest: M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
    ok 3 - M1-4-03: Extra Activation card activates target zombie type at Yellow+ without touching 03A flags, and is ignored at Blue
      ---
      duration_ms: 31.822928
      type: 'test'
      ...
    # Subtest: M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
    ok 4 - M1-4-04: All 4 zombie types (walker, fatty, runner, abomination) pool exhaustion places remaining, emits zombie:pool_exhausted, triggers Extra Activation, and guards infinite recursion
      ---
      duration_ms: 47.276763
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
    ok 5 - FIX_TASK_M1_4 \#3 Regression: Double Spawn skips inactive spawn token (is_active = false) and carries 2 draws to the next active spawn zone
      ---
      duration_ms: 12.851286
      type: 'test'
      ...
    1..5
ok 16 - M1-4-03 & M1-4-04: 54-Card Spawn Deck, PATCH-F04 Double Spawn/Wrap, Extra Activation & Pool Exhaustion
  ---
  duration_ms: 194.454667
  type: 'suite'
  ...
# Subtest: M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
    # Subtest: M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
    ok 1 - M1-4-01: 03A attacks same-zone survivors (via WOUND_ALLOC + 4-layer armor), excludes dead/escaped/Rotten, and 03B activates ONLY Runners
      ---
      duration_ms: 30.623153
      type: 'test'
      ...
    # Subtest: M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
    ok 2 - M1-4-02 (PATCH-F07): Zero-Noise & all survivors Rotten keeps zombies completely stationary
      ---
      duration_ms: 12.53347
      type: 'test'
      ...
    # Subtest: M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
    ok 3 - M1-4-02: Open Vault door blocks LOS yet Zombie traverses open Vault door via BFS in 03A
      ---
      duration_ms: 13.097904
      type: 'test'
      ...
    # Subtest: M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
    ok 4 - M1-4-02 Splitting: even split (4->2+2), odd split with pool (+1->2+2), odd split with empty pool (SPLIT_CHOICE, 0 Extra Act), single tie (SPLIT_CHOICE) & Abomination tie (PATH_CHOICE)
      ---
      duration_ms: 50.629519
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
    ok 5 - FIX_TASK_M1_4 \#2 Regression: UNEVEN_SPLIT rejects unbalanced assignment (3/0) with UNBALANCED_SPLIT_ASSIGNMENT and zero state mutation, then accepts balanced (2/1)
      ---
      duration_ms: 12.863045
      type: 'test'
      ...
    1..5
ok 17 - M1-4-01 & M1-4-02: 03A Attack->Move, 03B Runner Act 2, PATCH-F07 Zero-Noise, Vault BFS & Splitting
  ---
  duration_ms: 120.821236
  type: 'suite'
  ...
# Subtest: M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
    # Subtest: \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
    ok 1 - \#01 plus_1_action: grants 4 base AP on activation & immediate +1 AP on mid-turn Yellow unlock
      ---
      duration_ms: 35.744093
      type: 'test'
      ...
    # Subtest: \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
    ok 2 - \#02 plus_1_free_combat_action: grants 1 free Melee/Ranged/Magic action per turn, exhausted after 1 use
      ---
      duration_ms: 11.598554
      type: 'test'
      ...
    # Subtest: \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
    ok 3 - \#03 plus_1_free_melee_action: prioritized before free_combat for Melee, does NOT apply to Ranged
      ---
      duration_ms: 10.810818
      type: 'test'
      ...
    # Subtest: \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
    ok 4 - \#04 plus_1_free_ranged_action: grants 1 free Ranged action, does NOT apply to Melee
      ---
      duration_ms: 9.575316
      type: 'test'
      ...
    # Subtest: \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
    ok 5 - \#05 plus_1_free_magic_action: grants 1 free Magic action, does NOT apply to Melee
      ---
      duration_ms: 12.169402
      type: 'test'
      ...
    # Subtest: \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
    ok 6 - \#06 plus_1_free_move_action: grants 1 free Move, but STILL pays zombie leaving AP unless Slippery
      ---
      duration_ms: 12.349624
      type: 'test'
      ...
    # Subtest: \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
    ok 7 - \#07 plus_1_free_search_action: grants 0 AP Search, still obeys 1-search-per-turn guard
      ---
      duration_ms: 11.707852
      type: 'test'
      ...
    # Subtest: \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
    ok 8 - \#08 plus_1_free_enchantment_action: grants 0 AP Enchantment cast, still enforces 1 cast/card/turn
      ---
      duration_ms: 12.770066
      type: 'test'
      ...
    # Subtest: \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
    ok 9 - \#09 free_reload: reloads unloaded Hand Crossbow for 0 AP even at 0 AP remaining
      ---
      duration_ms: 12.803964
      type: 'test'
      ...
    # Subtest: \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
    ok 10 - \#10 sprint: moves 2-3 open zones for 1 AP once/turn; rejects blocked intermediate zombie zone atomically
      ---
      duration_ms: 17.006567
      type: 'test'
      ...
    # Subtest: \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
    ok 11 - \#11 charge: 0 AP free move up to 2 zones into zombie-occupied zone once/turn; rejects empty target
      ---
      duration_ms: 12.926624
      type: 'test'
      ...
    # Subtest: \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
    ok 12 - \#12 hit_and_run: killing >=1 zombie grants 1 free Move ignoring starting-zone zombies; 0 kills grants nothing
      ---
      duration_ms: 11.372966
      type: 'test'
      ...
    # Subtest: \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
    ok 13 - \#13 tactician: exposes turn order flags via getTurnOrderFlags & getSurvivorSkillState and emits SKILL_TRIGGERED on activation
      ---
      duration_ms: 9.157471
      type: 'test'
      ...
    # Subtest: \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
    ok 14 - \#14 born_leader: once/turn 0 AP grants +1 AP to another survivor, persisted across Save/Load
      ---
      duration_ms: 13.04478
      type: 'test'
      ...
    # Subtest: \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
    ok 15 - \#15 hold_your_nose: allows SEARCH in a Building Zone occupied by Zombies; without skill is blocked
      ---
      duration_ms: 19.129845
      type: 'test'
      ...
    # Subtest: \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
    ok 16 - \#16 matching_set: drawing a Dual card on SEARCH pulls 2nd matching copy from deck, reshuffles, preserves 71-card uniqueness
      ---
      duration_ms: 14.754846
      type: 'test'
      ...
    1..16
ok 18 - M1-5A Group A: Action & AP Skills (\#01–\#16, 16/16 Independent Tests)
  ---
  duration_ms: 228.71934
  type: 'suite'
  ...
# Subtest: M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
    # Subtest: \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
    ok 1 - \#17 plus_1_die_combat: adds +1 die per weapon in Melee, Ranged & Magic (dual wield adds +2 dice)
      ---
      duration_ms: 29.650056
      type: 'test'
      ...
    # Subtest: \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
    ok 2 - \#18 plus_1_die_melee: adds +1 die to Melee (+2 dual), does NOT affect Ranged
      ---
      duration_ms: 9.7606
      type: 'test'
      ...
    # Subtest: \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
    ok 3 - \#19 plus_1_die_ranged: adds +1 die to Ranged (+2 dual), does NOT affect Melee
      ---
      duration_ms: 8.016375
      type: 'test'
      ...
    # Subtest: \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
    ok 4 - \#20 plus_1_die_magic: adds +1 die to Magic (+2 dual), does NOT affect Melee
      ---
      duration_ms: 8.121219
      type: 'test'
      ...
    # Subtest: \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
    ok 5 - \#21 plus_1_to_dice_roll_combat: adds +1 to every die (capped at 6) across Melee, Ranged, Magic
      ---
      duration_ms: 13.33442
      type: 'test'
      ...
    # Subtest: \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
    ok 6 - \#22 plus_1_to_dice_roll_melee: adds +1 to Melee rolls only, Ranged unaffected
      ---
      duration_ms: 8.228309
      type: 'test'
      ...
    # Subtest: \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
    ok 7 - \#23 plus_1_to_dice_roll_ranged: adds +1 to Ranged rolls only, Melee unaffected
      ---
      duration_ms: 7.028374
      type: 'test'
      ...
    # Subtest: \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
    ok 8 - \#24 plus_1_to_dice_roll_magic: adds +1 to Magic rolls only, Melee unaffected
      ---
      duration_ms: 9.099108
      type: 'test'
      ...
    # Subtest: \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
    ok 9 - \#25 plus_1_damage_combat: Damage 1->2 kills Fatty, Damage 2->3 kills Abomination across Combat modes
      ---
      duration_ms: 10.930693
      type: 'test'
      ...
    # Subtest: \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
    ok 10 - \#26 plus_1_damage_melee: Damage 1->2 kills Fatty in Melee; Ranged damage stays 1 (cannot kill Fatty)
      ---
      duration_ms: 13.93494
      type: 'test'
      ...
    # Subtest: \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
    ok 11 - \#27 plus_1_damage_ranged: Crossbow Damage 2->3 kills Abomination in Ranged; Melee unaffected
      ---
      duration_ms: 11.077587
      type: 'test'
      ...
    # Subtest: \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
    ok 12 - \#28 plus_1_damage_magic: Mana Blast Damage 1->2 kills Fatty in Magic; Melee unaffected
      ---
      duration_ms: 10.029679
      type: 'test'
      ...
    # Subtest: \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
    ok 13 - \#29 roll_6_plus_1_die_combat: natural 6 chains exploding bonus dice deterministically; non-6 does not explode
      ---
      duration_ms: 8.786026
      type: 'test'
      ...
    # Subtest: \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
    ok 14 - \#30 roll_6_plus_1_die_melee: explodes on natural 6 in Melee only; Ranged 6 does NOT explode
      ---
      duration_ms: 6.613186
      type: 'test'
      ...
    # Subtest: \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
    ok 15 - \#31 roll_6_plus_1_die_ranged: explodes on natural 6 in Ranged only; Melee 6 does NOT explode
      ---
      duration_ms: 7.524655
      type: 'test'
      ...
    # Subtest: \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
    ok 16 - \#32 roll_6_plus_1_die_magic: explodes on natural 6 in Magic only; Melee 6 does NOT explode
      ---
      duration_ms: 9.192132
      type: 'test'
      ...
    # Subtest: \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
    ok 17 - \#33 reaper_combat: 1 hit kills 1 Walker + 1 free identical Walker (with XP); max 1 Reaper kill/Action; ignores different type
      ---
      duration_ms: 14.116857
      type: 'test'
      ...
    # Subtest: \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
    ok 18 - \#34 reaper_melee: triggers free extra identical kill in Melee only; does NOT trigger in Ranged
      ---
      duration_ms: 16.543478
      type: 'test'
      ...
    # Subtest: \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
    ok 19 - \#35 reaper_ranged: triggers free extra identical kill in Ranged only; does NOT kill different zombie type
      ---
      duration_ms: 13.937704
      type: 'test'
      ...
    # Subtest: \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
    ok 20 - \#36 reaper_magic: triggers free extra identical kill in Magic only; Melee unaffected
      ---
      duration_ms: 9.152771
      type: 'test'
      ...
    # Subtest: \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
    ok 21 - \#37 ambidextrous: treats ALL identical hand weapons as Dual (even non-dual Longbow); mismatched weapons still rejected
      ---
      duration_ms: 14.317543
      type: 'test'
      ...
    # Subtest: \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
    ok 22 - \#38 swordmaster: treats non-dual Melee weapons (Great Sword) as Dual; does NOT allow non-dual Ranged (Longbow)
      ---
      duration_ms: 15.465894
      type: 'test'
      ...
    # Subtest: \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
    ok 23 - \#39 barbarian: replaces Melee dice with total zombies in zone (does NOT stack +1 die); rejects 0 zombies atomically
      ---
      duration_ms: 10.190857
      type: 'test'
      ...
    # Subtest: \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
    ok 24 - \#40 point_blank + UI Plugs: Range 0 Ranged allows free target choice & ZERO Friendly Fire; Range 1+ enforces FF; getCombatPreview / getSkillCatalog / getSurvivorSkillState emit ZERO side-effects
      ---
      duration_ms: 16.303845
      type: 'test'
      ...
    1..24
ok 19 - M1-5A Group B: Combat Modifiers & Special Combat Skills (\#17–\#40, 24/24 Independent Tests + UI Plugs)
  ---
  duration_ms: 283.238479
  type: 'suite'
  ...
# Subtest: M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
    # Subtest: ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
    ok 1 - ROSTER 80/80: getSkillCatalog() has strictly 80 unique implemented skills covering 100% of all 6 official survivors in survivors_bp.json
      ---
      duration_ms: 18.425752
      type: 'test'
      ...
    # Subtest: MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
    ok 2 - MATRIX 1: plus_1_die_combat + plus_1_die_melee + Dual Daggers stacks accurately (1+1+2 base + 2 + 2 = 8 dice)
      ---
      duration_ms: 10.998946
      type: 'test'
      ...
    # Subtest: MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
    ok 3 - MATRIX 2: Barbarian & Iron Rain ignore +1 die skills while STILL preserving +1 to dice roll, +1 Damage, Roll 6: +1 die & Reaper
      ---
      duration_ms: 18.042441
      type: 'test'
      ...
    # Subtest: MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
    ok 4 - MATRIX 3: Iron Hide unarmored (5+) vs Chainmail (4+ -> 3+) vs Abomination (ignores Layer 3) conflict matrix
      ---
      duration_ms: 29.108991
      type: 'test'
      ...
    # Subtest: MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
    ok 5 - MATRIX 4: spellcaster (shared 1 slot) + plus_1_free_magic_action (independent 1 slot) consumption order
      ---
      duration_ms: 10.048211
      type: 'test'
      ...
    # Subtest: MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
    ok 6 - MATRIX 5: All 80/80 skills enabled simultaneously -> ALL read-only UI plugs emit strictly ZERO EventBus events
      ---
      duration_ms: 11.866169
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
    ok 7 - FIX_TASK_M1_5B \#1 Regression: getAvailableActions() exposes ACTION_TYPES.BLOODLUST for Ann/Bloodlust survivors with modes & 0 EventBus side effects
      ---
      duration_ms: 8.757512
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
    ok 8 - FIX_TASK_M1_5B \#2 Regression: TRANSMUTATION drawing Aaahh!! NEVER enters inventory, spawns 1 Walker via INT_AAAHH_SPAWN, supports Destiny redraw, and preserves 71-card uniqueness
      ---
      duration_ms: 21.86973
      type: 'test'
      ...
    # Subtest: FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
    ok 9 - FIX_TASK_M1_5B \#3 Regression: BLOODLUST with both bloodlust_melee and bloodlust_combat falls back cleanly to bloodlust_combat on 2nd use
      ---
      duration_ms: 11.811177
      type: 'test'
      ...
    1..9
ok 20 - M1-5B: 80/80 Full Roster Verification & Multi-Skill Stacking / Conflict Matrix
  ---
  duration_ms: 142.507166
  type: 'suite'
  ...
# Subtest: M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
    # Subtest: \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
    ok 1 - \#59 spellcaster: grants 1 shared free Magic OR Enchantment slot; using one consumes slot for the other
      ---
      duration_ms: 20.463907
      type: 'test'
      ...
    # Subtest: \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
    ok 2 - \#60 spellbook: casts Combat Spells & Enchantments from Backpack while enforcing F-ADJ-09 max 2 active cards
      ---
      duration_ms: 9.621946
      type: 'test'
      ...
    # Subtest: \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
    ok 3 - \#61 iron_rain: replaces Ranged dice with total zombies in target zone (ignores +1 die), rejects 0 zombies atomically, wired to getCombatPreview
      ---
      duration_ms: 13.019672
      type: 'test'
      ...
    # Subtest: \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
    ok 4 - \#62 marksman: Ranged/Magic freely picks targets (bypassing Shield-Wall) AND exempt from Friendly Fire
      ---
      duration_ms: 13.310836
      type: 'test'
      ...
    # Subtest: \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
    ok 5 - \#63 sniper: Magic/Ranged freely skips Shield-Wall to hit Runner/Necromancer with zero Friendly Fire
      ---
      duration_ms: 10.578592
      type: 'test'
      ...
    # Subtest: \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
    ok 6 - \#64 steady_hand: STILL obeys Shield-Wall target priority, but misses cause ZERO Friendly Fire
      ---
      duration_ms: 14.022
      type: 'test'
      ...
    # Subtest: \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
    ok 7 - \#65 super_strength: raises Melee base damage to 3 (one-shots Abomination); Ranged unaffected
      ---
      duration_ms: 9.855217
      type: 'test'
      ...
    # Subtest: \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
    ok 8 - \#66 break_in: opens unlocked doors for 0 AP, empty-handed, auto-success, 0 noise; locked colored doors still rejected
      ---
      duration_ms: 12.251959
      type: 'test'
      ...
    # Subtest: \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
    ok 9 - \#67 search_plus_1_card: draws 2 cards on SEARCH and emits SKILL_TRIGGERED
      ---
      duration_ms: 16.433751
      type: 'test'
      ...
    # Subtest: \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
    ok 10 - \#68 destiny: once/turn discards Aaahh!! on SEARCH and redraws 1 replacement card
      ---
      duration_ms: 12.793735
      type: 'test'
      ...
    # Subtest: \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
    ok 11 - \#69 loud: 0 AP once/turn sets loud_zone_id within Range 0-2; rejects Range 3; clears on next activation
      ---
      duration_ms: 10.65066
      type: 'test'
      ...
    # Subtest: \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
    ok 12 - \#70 plus_1_max_range: increases Ranged/Magic max range by +1 (short_bow 0-1 -> 0-2) in attack & getCombatPreview
      ---
      duration_ms: 8.357888
      type: 'test'
      ...
    # Subtest: \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
    ok 13 - \#71 plus_1_zone_per_move: allows 2-zone MOVE for 1 AP through zombie-free intermediate zone; blocked if middle has zombie
      ---
      duration_ms: 11.018888
      type: 'test'
      ...
    # Subtest: \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
    ok 14 - \#72 free_reorganize: both REORGANIZE and TRADE cost 0 AP even when ap_remaining === 0
      ---
      duration_ms: 12.52849
      type: 'test'
      ...
    # Subtest: \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
    ok 15 - \#73 collector_walker: killing a Walker awards double XP (2 XP); Fatty still awards 1 XP
      ---
      duration_ms: 8.251528
      type: 'test'
      ...
    # Subtest: \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
    ok 16 - \#74 collector_fatty: killing a Fatty awards double XP (2 XP)
      ---
      duration_ms: 8.526935
      type: 'test'
      ...
    # Subtest: \#75 collector_runner: killing a Runner awards double XP (2 XP)
    ok 17 - \#75 collector_runner: killing a Runner awards double XP (2 XP)
      ---
      duration_ms: 8.648949
      type: 'test'
      ...
    # Subtest: \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
    ok 18 - \#76 collector_abomination: killing an Abomination awards double XP (10 XP) and triggers Yellow level-up
      ---
      duration_ms: 8.86426
      type: 'test'
      ...
    # Subtest: \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
    ok 19 - \#77 collector_necromancer: killing a Necromancer awards double XP (2 XP)
      ---
      duration_ms: 7.9774
      type: 'test'
      ...
    # Subtest: \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
    ok 20 - \#78 transmutation: 0 AP once/turn discards 1 owned card & draws replacement, preserving 71-card global uniqueness
      ---
      duration_ms: 10.983776
      type: 'test'
      ...
    # Subtest: \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
    ok 21 - \#79 mana_blast: 0 AP once/turn innate Magic attack (2 dice, 4+, dmg 2, noisy) works empty-handed and benefits from Magic modifiers
      ---
      duration_ms: 9.317967
      type: 'test'
      ...
    # Subtest: \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
    ok 22 - \#80 starts_with_equipment: startQuest hook pulls designated card from equipment_deck onto survivor while keeping 71-card uniqueness
      ---
      duration_ms: 6.341569
      type: 'test'
      ...
    1..22
ok 21 - M1-5B Group D: Magic, Precision Shooting, Equipment & Resource Mastery (\#59–\#80, 22/22 Independent Tests)
  ---
  duration_ms: 245.948629
  type: 'suite'
  ...
# Subtest: M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
    # Subtest: \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
    ok 1 - \#41 bloodlust_combat: spends 1 AP to move up to 2 zones and perform 1 free Combat Action once/turn
      ---
      duration_ms: 24.605058
      type: 'test'
      ...
    # Subtest: \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
    ok 2 - \#42 bloodlust_melee: moves up to 2 zones into zombie zone + free Melee; rejects empty destination atomically
      ---
      duration_ms: 11.814992
      type: 'test'
      ...
    # Subtest: \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
    ok 3 - \#43 bloodlust_ranged: moves up to 2 zones + free Ranged attack; rejects Melee mode without bloodlust_melee
      ---
      duration_ms: 10.732392
      type: 'test'
      ...
    # Subtest: \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
    ok 4 - \#44 bloodlust_magic: moves up to 2 zones + free Magic attack; atomic reject if no Magic weapon
      ---
      duration_ms: 20.001805
      type: 'test'
      ...
    # Subtest: \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
    ok 5 - \#45 slippery: leaves zombie-occupied zone for 1 AP (no extra penalty) and emits SKILL_TRIGGERED
      ---
      duration_ms: 10.466118
      type: 'test'
      ...
    # Subtest: \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
    ok 6 - \#46 jump: spends 1 AP once/turn to jump 2 open zones ignoring zombies in middle zone; blocked by closed door
      ---
      duration_ms: 9.437107
      type: 'test'
      ...
    # Subtest: \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
    ok 7 - \#47 shove: 0 AP once/turn pushes all alive zombies in current zone to adjacent open zone silently
      ---
      duration_ms: 11.052766
      type: 'test'
      ...
    # Subtest: \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
    ok 8 - \#48 taunt: 0 AP once/turn pulls ONLY target zone zombies 1 step toward caster (no board-wide Extra Activation)
      ---
      duration_ms: 13.717935
      type: 'test'
      ...
    # Subtest: \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
    ok 9 - \#49 lifesaver: 0 AP once/turn drags allies from adjacent zombie-occupied zone; rejects zombie-free zone
      ---
      duration_ms: 12.602799
      type: 'test'
      ...
    # Subtest: \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
    ok 10 - \#50 iron_hide: grants 5+ unarmored, +1 armor roll when wearing Chainmail (4+ passes on 3), ignored by Abomination
      ---
      duration_ms: 21.497859
      type: 'test'
      ...
    # Subtest: \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
    ok 11 - \#51 tough: ignores first zombie attack wound per Zombie Phase (emits SKILL_TRIGGERED), second wound hits
      ---
      duration_ms: 8.380869
      type: 'test'
      ...
    # Subtest: \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
    ok 12 - \#52 is_that_all_youve_got: discards owned equipment 1:1 at Layer 4 and emits SKILL_TRIGGERED
      ---
      duration_ms: 12.447652
      type: 'test'
      ...
    # Subtest: \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
    ok 13 - \#53 ironclad_walker: completely immune to Walker wounds; Fatty wounds still apply normally
      ---
      duration_ms: 8.396585
      type: 'test'
      ...
    # Subtest: \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
    ok 14 - \#54 low_profile: ally with Low Profile is completely immune to Friendly Fire misses
      ---
      duration_ms: 11.27191
      type: 'test'
      ...
    # Subtest: \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
    ok 15 - \#55 lucky: supports both Attack roll reroll and Armor roll reroll (emitting SKILL_TRIGGERED)
      ---
      duration_ms: 10.7374
      type: 'test'
      ...
    # Subtest: \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
    ok 16 - \#56 regeneration: heals wounds to 0 at F_STATE_04_END_PHASE and emits SKILL_TRIGGERED
      ---
      duration_ms: 14.435564
      type: 'test'
      ...
    # Subtest: \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
    ok 17 - \#57 rotten: enters rotten_active = true on silent turn end (emits SKILL_TRIGGERED); cleared on combat
      ---
      duration_ms: 8.907376
      type: 'test'
      ...
    # Subtest: \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
    ok 18 - \#58 zombie_link: Extra Activation card in 03C triggers bonus turn for linked survivor, then resumes 03C cleanly
      ---
      duration_ms: 11.717304
      type: 'test'
      ...
    1..18
ok 22 - M1-5B Group C: Movement, Crowd Control, Defense & Survival Skills (\#41–\#58, 18/18 Independent Tests)
  ---
  duration_ms: 234.140909
  type: 'suite'
  ...
# Subtest: M1-6 Part A: Equipment Fixes (A1–A3) & Strict Hook Registry (A4)
    # Subtest: A1-1: plenty_of_arrows in backpack enables reroll for ARROWS ranged weapons, applies +1 roll & Roll 6, and preview has 0 EventBus side effects
    ok 1 - A1-1: plenty_of_arrows in backpack enables reroll for ARROWS ranged weapons, applies +1 roll & Roll 6, and preview has 0 EventBus side effects
      ---
      duration_ms: 21.613761
      type: 'test'
      ...
    # Subtest: A1-2: plenty_of_bolts works for BOLTS ranged weapons, strictly isolated from ARROWS & orcish_crossbow melee mode; missing quiver safely ignored
    ok 2 - A1-2: plenty_of_bolts works for BOLTS ranged weapons, strictly isolated from ARROWS & orcish_crossbow melee mode; missing quiver safely ignored
      ---
      duration_ms: 9.899209
      type: 'test'
      ...
    # Subtest: A2: CONSUME_FOOD (0 AP, 0 noise, preserves Rotten) works at 0 AP, preserves 71-card conservation, triggers XP level-up, and rejects non-food atomically
    ok 3 - A2: CONSUME_FOOD (0 AP, 0 noise, preserves Rotten) works at 0 AP, preserves 71-card conservation, triggers XP level-up, and rejects non-food atomically
      ---
      duration_ms: 16.793357
      type: 'test'
      ...
    # Subtest: A3: \#handleOpenDoor() reads raw weapon melee profile dice/accuracy (great_sword 5d 5+, sword 2d 4+) and ignores combat skill bonuses
    ok 4 - A3: \#handleOpenDoor() reads raw weapon melee profile dice/accuracy (great_sword 5d 5+, sword 2d 4+) and ignores combat skill bonuses
      ---
      duration_ms: 9.997907
      type: 'test'
      ...
    # Subtest: A4: Strict Hook Registry audits 17 equipment hooks, 25 quest rules, 12 win conditions and throws [BOOT_HOOK_AUDIT_FAILED] on any orphan hook
    ok 5 - A4: Strict Hook Registry audits 17 equipment hooks, 25 quest rules, 12 win conditions and throws [BOOT_HOOK_AUDIT_FAILED] on any orphan hook
      ---
      duration_ms: 11.003389
      type: 'test'
      ...
    1..5
ok 23 - M1-6 Part A: Equipment Fixes (A1–A3) & Strict Hook Registry (A4)
  ---
  duration_ms: 70.508796
  type: 'suite'
  ...
# Subtest: M1-6 Part C1: EXT-01 through EXT-15 Extreme Stress Matrix (15/15)
    # Subtest: EXT-01: Damage 2 Friendly Fire x Chainmail 4+ & Shield (PATCH-F02: 1 armor die defends full 2 damage, Shield reroll)
    ok 1 - EXT-01: Damage 2 Friendly Fire x Chainmail 4+ & Shield (PATCH-F02: 1 armor die defends full 2 damage, Shield reroll)
      ---
      duration_ms: 24.753622
      type: 'test'
      ...
    # Subtest: EXT-02: Target Priority Shield-Wall (PATCH-F03: 1 Fatty + 1 Abomination + 3 Runners; Dmg 1 kills 0, Dmg 2 kills only Fatty, 0 Runners)
    ok 2 - EXT-02: Target Priority Shield-Wall (PATCH-F03: 1 Fatty + 1 Abomination + 3 Runners; Dmg 1 kills 0, Dmg 2 kills only Fatty, 0 Runners)
      ---
      duration_ms: 10.2374
      type: 'test'
      ...
    # Subtest: EXT-03: Dual Daggers x Barbarian x +1 to dice roll x Roll 6 (modified 5+1=6 explodes) x Lucky reroll before explode
    ok 3 - EXT-03: Dual Daggers x Barbarian x +1 to dice roll x Roll 6 (modified 5+1=6 explodes) x Lucky reroll before explode
      ---
      duration_ms: 11.058976
      type: 'test'
      ...
    # Subtest: EXT-04: Dragon Fire Range 0 self-burn x 4 Dragon Bile pool cap x RED survivor death drops team_max_danger_level
    ok 4 - EXT-04: Dragon Fire Range 0 self-burn x 4 Dragon Bile pool cap x RED survivor death drops team_max_danger_level
      ---
      duration_ms: 13.17067
      type: 'test'
      ...
    # Subtest: EXT-05: Vault 0 LOS x cross-vault noise pathfinding x Shove into Vault vs Lifesaver blocked across Vault door
    ok 5 - EXT-05: Vault 0 LOS x cross-vault noise pathfinding x Shove into Vault vs Lifesaver blocked across Vault door
      ---
      duration_ms: 10.224693
      type: 'test'
      ...
    # Subtest: EXT-06: Double Spawn triple stacking + tail wraparound + single-room building wraparound (PATCH-F04)
    ok 6 - EXT-06: Double Spawn triple stacking + tail wraparound + single-room building wraparound (PATCH-F04)
      ---
      duration_ms: 12.735747
      type: 'test'
      ...
    # Subtest: EXT-07: Necromancer storm (5 -> 6th spawn token + immediate bonus draw Necromancer -> pool 0 Extra Act + Escape beats attack -> LOSS)
    ok 7 - EXT-07: Necromancer storm (5 -> 6th spawn token + immediate bonus draw Necromancer -> pool 0 Extra Act + Escape beats attack -> LOSS)
      ---
      duration_ms: 13.141659
      type: 'test'
      ...
    # Subtest: EXT-08: All-Rotten + Zero-Noise stall (PATCH-F07) + Rotten still pays extra AP to leave zombie zone + Loud persists across End Phase
    ok 8 - EXT-08: All-Rotten + Zero-Noise stall (PATCH-F07) + Rotten still pays extra AP to leave zombie zone + Loud persists across End Phase
      ---
      duration_ms: 19.824056
      type: 'test'
      ...
    # Subtest: EXT-09: 4-Layer Defense Pipeline vs Abomination + Walkers (Tough -> Abom bypasses Armor -> Iron Hide + Shield + Lucky -> Is that all youve got?)
    ok 9 - EXT-09: 4-Layer Defense Pipeline vs Abomination + Walkers (Tough -> Abom bypasses Armor -> Iron Hide + Shield + Lucky -> Is that all youve got?)
      ---
      duration_ms: 14.615121
      type: 'test'
      ...
    # Subtest: EXT-10: Miniature pool exhaustion Extra Activation (NO Zombie Link) vs Extra Activation card in 03C (triggers Zombie Link) vs Split pool shortage
    ok 10 - EXT-10: Miniature pool exhaustion Extra Activation (NO Zombie Link) vs Extra Activation card in 03C (triggers Zombie Link) vs Split pool shortage
      ---
      duration_ms: 13.776483
      type: 'test'
      ...
    # Subtest: EXT-11: Exit Zone last alive survivor escape on Quest 7 -> has_escaped=true, is_alive=true, NEVER triggers all-dead LOSS -> WIN (PATCH-F01)
    ok 11 - EXT-11: Exit Zone last alive survivor escape on Quest 7 -> has_escaped=true, is_alive=true, NEVER triggers all-dead LOSS -> WIN (PATCH-F01)
      ---
      duration_ms: 10.795206
      type: 'test'
      ...
    # Subtest: EXT-12: Quest 4 fail_on_any_survivor_death & 6-Spawn Necromancer escape LOSS preempts End Phase WIN (PATCH-F09, F-ADJ-26)
    ok 12 - EXT-12: Quest 4 fail_on_any_survivor_death & 6-Spawn Necromancer escape LOSS preempts End Phase WIN (PATCH-F09, F-ADJ-26)
      ---
      duration_ms: 10.91142
      type: 'test'
      ...
    # Subtest: EXT-13: Search +1 card draws Aaahh!! + Destiny discard/redraw + Walker pool 0 Extra Act + double-empty deck safe 0-card return (PATCH-F08)
    ok 13 - EXT-13: Search +1 card draws Aaahh!! + Destiny discard/redraw + Walker pool 0 Extra Act + double-empty deck safe 0-card return (PATCH-F08)
      ---
      duration_ms: 9.579329
      type: 'test'
      ...
    # Subtest: EXT-14: Taunt pulls Runner & Necromancer past intervening survivor directly into taunter zone (PATCH-F06C)
    ok 14 - EXT-14: Taunt pulls Runner & Necromancer past intervening survivor directly into taunter zone (PATCH-F06C)
      ---
      duration_ms: 7.842546
      type: 'test'
      ...
    # Subtest: EXT-15: Spellbook Three Hands max-2 active guard x unloaded Orcish Crossbow (blocks Ranged, allows Melee) x Marksman Dual Hand Crossbow
    ok 15 - EXT-15: Spellbook Three Hands max-2 active guard x unloaded Orcish Crossbow (blocks Ranged, allows Melee) x Marksman Dual Hand Crossbow
      ---
      duration_ms: 10.976852
      type: 'test'
      ...
    1..15
ok 24 - M1-6 Part C1: EXT-01 through EXT-15 Extreme Stress Matrix (15/15)
  ---
  duration_ms: 195.274976
  type: 'suite'
  ...
# Subtest: M1-6 Part B: QuestRulesEngine — All 11 Official Quests (quest_00..quest_10) & 25 Special Rules
    # Subtest: quest_00 (Danse Macabre): q00_no_necromancers, q00_abomination_as_fatty, q00_empty_vault, q00_colored_locks & exit victory (zombies allowed)
    ok 1 - quest_00 (Danse Macabre): q00_no_necromancers, q00_abomination_as_fatty, q00_empty_vault, q00_colored_locks & exit victory (zombies allowed)
      ---
      duration_ms: 28.024121
      type: 'test'
      ...
    # Subtest: quest_01 (Big Game Hunting): q01_blue_objective_boss_spawn (Necromancer if none, Abomination if Necro on board) & win condition
    ok 2 - quest_01 (Big Game Hunting): q01_blue_objective_boss_spawn (Necromancer if none, Abomination if Necro on board) & win condition
      ---
      duration_ms: 28.497158
      type: 'test'
      ...
    # Subtest: quest_02 (The Black Book): q02_colored_locks, q02_black_book & 3-part win condition (black_book + 2 artifacts + RED)
    ok 3 - quest_02 (The Black Book): q02_colored_locks, q02_black_book & 3-part win condition (black_book + 2 artifacts + RED)
      ---
      duration_ms: 19.161651
      type: 'test'
      ...
    # Subtest: quest_03 (The Shepherds): q03_ambush_objectives spawns 1 zombie card in objective zone on blue/green reveal & win on all objectives
    ok 4 - quest_03 (The Shepherds): q03_ambush_objectives spawns 1 zombie card in objective zone on blue/green reveal & win on all objectives
      ---
      duration_ms: 14.532053
      type: 'test'
      ...
    # Subtest: quest_04 (Famine): q04_zero_casualties (6 required, 1 death = immediate LOSS), q04_yellow_vault_locked & ordered Step 1 provisions -> Step 2 vault End Phase
    ok 5 - quest_04 (Famine): q04_zero_casualties (6 required, 1 death = immediate LOSS), q04_yellow_vault_locked & ordered Step 1 provisions -> Step 2 vault End Phase
      ---
      duration_ms: 35.337165
      type: 'test'
      ...
    # Subtest: quest_05 (The Commandry): q05_colored_locks & exit at 6R:room_1 with require_no_zombies_in_exit: true
    ok 6 - quest_05 (The Commandry): q05_colored_locks & exit at 6R:room_1 with require_no_zombies_in_exit: true
      ---
      duration_ms: 21.858647
      type: 'test'
      ...
    # Subtest: quest_06 (In Caligine Abditus): q06_vault_distribution (Yellow=2, Violet=0), q06_colored_locks & exit 5R:room_1
    ok 7 - quest_06 (In Caligine Abditus): q06_vault_distribution (Yellow=2, Violet=0), q06_colored_locks & exit 5R:room_1
      ---
      duration_ms: 16.424519
      type: 'test'
      ...
    # Subtest: quest_07 (Dead Trail): q07_locked_vaults & q07_ordered_exit (F-ADJ-20: Step 1 6 objectives + 2 artifacts before Step 2 exit)
    ok 8 - quest_07 (Dead Trail): q07_locked_vaults & q07_ordered_exit (F-ADJ-20: Step 1 6 objectives + 2 artifacts before Step 2 exit)
      ---
      duration_ms: 20.767186
      type: 'test'
      ...
    # Subtest: quest_08 (The Evil Temple): q08_deck_exclusion (Dragon Bile & Torch removed from deck, 1+1 in Yellow vault), q08_locked_vaults & win
    ok 9 - quest_08 (The Evil Temple): q08_deck_exclusion (Dragon Bile & Torch removed from deck, 1+1 in Yellow vault), q08_locked_vaults & win
      ---
      duration_ms: 15.466714
      type: 'test'
      ...
    # Subtest: quest_09 (The Hellhole): q09_hellhole_double_spawn (2 tokens in 1V:room_1), q09_dragon_bile_objectives & ordered q09_move_spawns_to_hellhole -> Dragon Fire
    ok 10 - quest_09 (The Hellhole): q09_hellhole_double_spawn (2 tokens in 1V:room_1), q09_dragon_bile_objectives & ordered q09_move_spawns_to_hellhole -> Dragon Fire
      ---
      duration_ms: 22.336988
      type: 'test'
      ...
    # Subtest: quest_10 (Trial by Fire): q10_dragon_bile_vault (4 in violet vault locked until all 3 objs), q10_blue_artifact, q10_sealed_room_4v_r4 & q10_boss_target
    ok 11 - quest_10 (Trial by Fire): q10_dragon_bile_vault (4 in violet vault locked until all 3 objs), q10_blue_artifact, q10_sealed_room_4v_r4 & q10_boss_target
      ---
      duration_ms: 27.457549
      type: 'test'
      ...
    # Subtest: Dumb UI Plug: getQuestProgress() returns deep copy and emits strictly 0 EventBus events across all 11 quests
    ok 12 - Dumb UI Plug: getQuestProgress() returns deep copy and emits strictly 0 EventBus events across all 11 quests
      ---
      duration_ms: 6.079483
      type: 'test'
      ...
    1..12
ok 25 - M1-6 Part B: QuestRulesEngine — All 11 Official Quests (quest_00..quest_10) & 25 Special Rules
  ---
  duration_ms: 257.558221
  type: 'suite'
  ...
# Subtest: M1-6 Part C2: Full Save/Load Round-Trip (4 High-Difficulty Breakpoints)
    # Subtest: Breakpoint 1 (ACT_LOOP mid-turn): preserves AP, 71-card conservation, skill_usage_this_turn, noise & XP across fresh engine
    ok 1 - Breakpoint 1 (ACT_LOOP mid-turn): preserves AP, 71-card conservation, skill_usage_this_turn, noise & XP across fresh engine
      ---
      duration_ms: 29.112501
      type: 'test'
      ...
    # Subtest: Breakpoint 2 (INT_PENDING mid-interrupt): BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE & DESTINY_AAAHH_CHOICE all resume cleanly after load
    ok 2 - Breakpoint 2 (INT_PENDING mid-interrupt): BACKPACK_OVERFLOW_CHOICE, LEVEL_UP_CHOICE & DESTINY_AAAHH_CHOICE all resume cleanly after load
      ---
      duration_ms: 57.059992
      type: 'test'
      ...
    # Subtest: Breakpoint 3 (ZOMBIE_ACT / SPAWN_PHASE mid-phase): preserves quest_09 dual red tokens, Necromancer Spawn & Double Spawn across load
    ok 3 - Breakpoint 3 (ZOMBIE_ACT / SPAWN_PHASE mid-phase): preserves quest_09 dual red tokens, Necromancer Spawn & Double Spawn across load
      ---
      duration_ms: 19.471086
      type: 'test'
      ...
    # Subtest: Breakpoint 4 (Quest progression mid-quest): preserves unlocked doors/vaults, quest_10_boss_abomination tag & ordered Step 1 completion across load
    ok 4 - Breakpoint 4 (Quest progression mid-quest): preserves unlocked doors/vaults, quest_10_boss_abomination tag & ordered Step 1 completion across load
      ---
      duration_ms: 47.481173
      type: 'test'
      ...
    1..4
ok 26 - M1-6 Part C2: Full Save/Load Round-Trip (4 High-Difficulty Breakpoints)
  ---
  duration_ms: 154.327249
  type: 'suite'
  ...
# Subtest: M2-1 UI Adapter, AssetRegistry Fallback & Quest 4 Door Smoke Tests
    # Subtest: AssetRegistry exposes all 5 unified methods and returns safe SVG fallbacks with 0 throws on unknown IDs
    ok 1 - AssetRegistry exposes all 5 unified methods and returns safe SVG fallbacks with 0 throws on unknown IDs
      ---
      duration_ms: 2.256537
      type: 'test'
      ...
    # Subtest: MapRenderer 5-to-1 Big Token grouping helper merges every 5 zombies into 1 Big Token
    ok 2 - MapRenderer 5-to-1 Big Token grouping helper merges every 5 zombies into 1 Big Token
      ---
      duration_ms: 0.74603
      type: 'test'
      ...
    # Subtest: SaveManager uses zombicide_fantasy_ prefix and validates Fantasy 1.0.0 payload round-trip
    ok 3 - SaveManager uses zombicide_fantasy_ prefix and validates Fantasy 1.0.0 payload round-trip
      ---
      duration_ms: 19.630633
      type: 'test'
      ...
    # Subtest: FantasyUiAdapter full E2E smoke chain on quest_04 (door_04_10 -> 8R:room_1, door_04_11 -> 3R:room_4, Search, Attack, Zombie Phase, Save/Load)
    ok 4 - FantasyUiAdapter full E2E smoke chain on quest_04 (door_04_10 -> 8R:room_1, door_04_11 -> 3R:room_4, Search, Attack, Zombie Phase, Save/Load)
      ---
      duration_ms: 49.788998
      type: 'test'
      ...
    1..4
ok 27 - M2-1 UI Adapter, AssetRegistry Fallback & Quest 4 Door Smoke Tests
  ---
  duration_ms: 73.541519
  type: 'suite'
  ...
# Subtest: M2-2-01: 8-Slot Dashboard & Reorganize 0-AP Local Draft (Cancel 0 side effects, Confirm 1 AP + 71 cards)
ok 28 - M2-2-01: 8-Slot Dashboard & Reorganize 0-AP Local Draft (Cancel 0 side effects, Confirm 1 AP + 71 cards)
  ---
  duration_ms: 34.262426
  type: 'test'
  ...
# Subtest: M2-2-02: 0-AP CONSUME_FOOD at ap_remaining === 0 crosses 19 XP -> LEVEL_UP_CHOICE + getSkillCatalog()
ok 29 - M2-2-02: 0-AP CONSUME_FOOD at ap_remaining === 0 crosses 19 XP -> LEVEL_UP_CHOICE + getSkillCatalog()
  ---
  duration_ms: 17.544504
  type: 'test'
  ...
# Subtest: M2-2-03: getCombatPreview() 0-side-effect + plenty_of_arrows / plenty_of_bolts can_reroll_via_equipment
ok 30 - M2-2-03: getCombatPreview() 0-side-effect + plenty_of_arrows / plenty_of_bolts can_reroll_via_equipment
  ---
  duration_ms: 20.63894
  type: 'test'
  ...
# Subtest: M2-2-04: BACKPACK_OVERFLOW_CHOICE (DISCARD_NEW & REPLACE_EXISTING) + DESTINY_AAAHH_CHOICE
ok 31 - M2-2-04: BACKPACK_OVERFLOW_CHOICE (DISCARD_NEW & REPLACE_EXISTING) + DESTINY_AAAHH_CHOICE
  ---
  duration_ms: 18.20156
  type: 'test'
  ...
# Subtest: M2-2-05: Armor Defense Pipeline (ARMOR_DEFENSE_CHOICE) & Independent 3-HP Health Track
ok 32 - M2-2-05: Armor Defense Pipeline (ARMOR_DEFENSE_CHOICE) & Independent 3-HP Health Track
  ---
  duration_ms: 15.370522
  type: 'test'
  ...
# Subtest: M2-2-06: Bloodlust (ACTION_TYPES.BLOODLUST) + All 4 Enchantments (healing, invisibility, repulse, speed)
ok 33 - M2-2-06: Bloodlust (ACTION_TYPES.BLOODLUST) + All 4 Enchantments (healing, invisibility, repulse, speed)
  ---
  duration_ms: 30.14132
  type: 'test'
  ...
# Subtest: M2-2-07: Dragon Bile + Dragon Fire (0 Noise) + 11-Quest getQuestProgress() + Quest 4 Zero-Casualty GAME_DEFEAT
ok 34 - M2-2-07: Dragon Bile + Dragon Fire (0 Noise) + 11-Quest getQuestProgress() + Quest 4 Zero-Casualty GAME_DEFEAT
  ---
  duration_ms: 26.031026
  type: 'test'
  ...
1..34
# tests 216
# suites 27
# pass 216
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 1965.409222
EXIT_CODE=0
```

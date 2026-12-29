# Zombicide V4 Fantasy — M1-6 任務工單（正式核心引擎最終封版）

> **管線狀態**：`M1-1 PASS` → `M1-2 PASS` → `M1-3 PASS` → `M1-4 PASS` → `M1-5A PASS` → **`M1-5B GATE: PASS`（169/169 PASS，80/80 技能全封版）** → **▶ M1-6（本工單：裝備補漏 \+ Strict Hook Registry \+ 11 任務引擎 \+ EXT-01\~15 \+ Save/Load \+ Core 封版）** **交付資料夾**：`Zombicide V4/Fantasy/AG_Handoff_M1_6/` **最高紅線**：零假殼、零抽樣、零 UI 依賴（`window`/`document`/`localStorage` 禁令）、正式版生產級代碼、全部 Dumb UI 插座嚴守 0 EventBus 副作用與深拷貝。

---

## 一、背景說明（為何納入 3 項裝備修復 \+ Strict Hook Registry）

M1-5B v2 已就原先 3 項技能缺陷全數通過獨立審計（`169/169 PASS`、`0` 靜態違規），正式封版。為免浪費額外一輪往返配額，先前對全庫 71 張裝備卡執行「反向數據到代碼審計（Data-to-Code Orphan-Hook Audit）」時查出的 **3 項裝備補漏**，連同**全域 Strict Hook Registry（強制防遺漏鐵律）**，一併納入本輪 M1-6 完成並統一封版 M1 核心引擎。

---

## 二、Part A — 3 項裝備修復 ＋ Strict Hook Registry（Blocking）

### A1. 補齊 `plenty_of_arrows` 箭袋與 `plenty_of_bolts` 弩箭袋（`CombatEngine.js`）

- **數據依據**：`equipment_bp.json` 內 `plenty_of_arrows`（3 張，`active_in_bag: true`，`special_effect_hook: "REROLL_RANGED_ARROWS_ONCE"`）與 `plenty_of_bolts`（3 張，`active_in_bag: true`，`special_effect_hook: "REROLL_RANGED_BOLTS_ONCE"`）。  
- **實作要求**：  
  1. 掃描倖存者全身所有槽位（`InventoryManager.getAllCards(survivor)`，手牌與背包皆生效）：  
     - 當 `mode === 'ranged'` 且所選武器 `keywords` 含 `'ARROWS'`（`short_bow`, `longbow`），且持有 `plenty_of_arrows` 時，啟用箭袋重擲權限。  
     - 當 `mode === 'ranged'` 且所選武器 `keywords` 含 `'BOLTS'`（`crossbow`, `hand_crossbow`, `repeating_crossbow`, `orcish_crossbow`），且持有 `plenty_of_bolts` 時，啟用弩箭袋重擲權限。  
     - **嚴格隔離**：`plenty_of_arrows` 不可用於 `BOLTS` 武器或 Melee/Magic；`plenty_of_bolts` 不可用於 `ARROWS` 武器或 Melee/Magic（例如 `orcish_crossbow` 近戰模式不吃 `plenty_of_bolts`）。  
  2. 於 `CombatEngine.#resolveAttackRollAndHits()` 支援 `intent.use_ammo_reroll`（搭配 `intent.ammo_reroll_dice` 供確定性測試）：將全部原始攻擊骰重擲 1 次並**以新結果完全取代舊結果**；重擲後如常套用 `+1 to dice roll` 與 `Roll 6: +1 die`；同一攻擊限重擲 1 次；未持有對應箭袋／弩箭袋時傳入 `use_ammo_reroll: true` 必須安全忽略。  
  3. **Dumb UI 插座**：`getCombatPreview()` 必須回傳 `can_reroll_via_equipment: boolean` 及 `reroll_equipment_id: 'plenty_of_arrows' | 'plenty_of_bolts' | null`（嚴守 0 EventBus 副作用）。

### A2. 補齊食物卡 0 AP 棄牌加 1 XP（`Constants.js`, `ActionEngine.js`, `CombatEngine.js`）

- **數據依據**：`equipment_bp.json` 內 `apples`（2 張）、`salted_meat`（2 張）、`water`（2 張），均為 `active_in_bag: true`、`special_effect_hook: "DISCARD_GAIN_1_XP"`。  
- **實作要求**：  
  1. 新增 `ACTION_TYPES.CONSUME_FOOD`（**0 AP**，於 `ap_remaining === 0` 時仍可執行；不產生噪音；不破壞 `Rotten`）。  
  2. 驗證 `intent.card_instance_id` 屬於當前啟動倖存者（手牌或背包皆可）且 `special_effect_hook === 'DISCARD_GAIN_1_XP'`；非食物卡或無效 ID 原子拒絕且零副作用。  
  3. 執行後從角色移除該卡並推入 `s.decks.equipment_discard`（維持全局 71 張裝備卡唯一守恆），發送 `INVENTORY_UPDATED`，並經標準 XP 管線加 **\+1 XP**（確保跨過 **7 / 19 / 43** 時正常升級、Yellow 立即 \+1 AP 及推送 `LEVEL_UP_CHOICE`）。  
  4. **Dumb UI 插座**：`getAvailableActions()` 當角色持有任何食物卡時，暴露 `{ type: ACTION_TYPES.CONSUME_FOOD, ap_cost: 0, food_cards: [{ id, instance_id, name }] }`（0 EventBus 副作用）。

### A3. 修正開門武器擲骰參數 bug（`ActionEngine.js` → `#handleOpenDoor()`）

- **缺陷根因**：現有代碼讀 `weapon.door_dice || 1` 與 `weapon.door_accuracy || 4`，但 `equipment_bp.json` 內開門武器將數據存於 `weapon.profiles`，導致 `great_sword`（應為 **5 骰 5+**）與 `sword`（應為 **2 骰 4+**）錯變 1 骰 4+。  
- **修復要求**：

```js
const meleeProfile = (weapon.profiles || []).find((p) => p.mode === 'melee') || weapon.profiles?.[0];
const diceCount = weapon.door_dice ?? meleeProfile?.dice ?? 1;
const accuracy = weapon.door_accuracy ?? meleeProfile?.accuracy ?? 4;
```

  - 嚴守 `NODE_FH2_03`：開門擲骰**只用武器原始 `dice` / `accuracy`**，不套用戰鬥技能加成（`+1 die` / `+1 to dice roll` 等）。

### A4. Strict Hook Registry（強制防孤兒鉤子鐵律 — `DataValidator.js` / `GameEngine.boot()`）

- 在 `GameEngine.boot()` 載入並校驗完 5 個 JSON 後，強制執行 **Reverse Data-to-Code Hook Audit**：  
  1. **裝備鉤子註冊表（17/17）**：掃描 `equipment_bp.json` 所有非空 `special_effect_hook`，驗證全部存在於 `EQUIPMENT_HOOK_REGISTRY`：  
     - `ARMOR_SAVE_3_PLUS`, `ARMOR_SAVE_4_PLUS`, `ARMOR_SAVE_5_PLUS`, `DAGGER_BONUS_DIE_WITH_OTHER_MELEE`, `DISCARD_GAIN_1_XP`, `ENCHANTMENT_HEALING_RECOVER_1_WOUND`, `ENCHANTMENT_INVISIBILITY_GRANT_ROTTEN_UNTIL_ROUND_END`, `ENCHANTMENT_REPULSE_PUSH_ZOMBIES_1_ZONE_FARTHER`, `ENCHANTMENT_SPEED_FREE_MOVE_UP_TO_2_ZONES`, `INT_AAAHH_SPAWN`, `PLACE_DRAGON_BILE_RANGE_0_1`, `RELOAD_1_AP_FREE_END_PHASE`, `RELOAD_RANGED_ONLY_1_AP_FREE_END_PHASE`, `REROLL_RANGED_ARROWS_ONCE`, `REROLL_RANGED_BOLTS_ONCE`, `SHIELD_ARMOR_4_OR_REROLL_ARMOR_ONCE`, `TORCH_SEARCH_2_CARDS_AND_IGNITE_DRAGON_FIRE`  
  2. **任務特規與勝利條件註冊表（25/25 `special_rules` ＋ 全部 `win_conditions[].type`）**：掃描 `fantasy_quests.json` 全部 11 個任務的 `special_rules[].rule_id` 與 `win_conditions[].type`，驗證全部存在於 `QUEST_RULE_REGISTRY` 與 `QUEST_WIN_CONDITION_REGISTRY`。  
  3. **Fail-Fast 紅線**：任何 JSON 宣告的 hook / rule\_id / win\_condition type 若未註冊於對應 Registry，**`boot()` 必須立即拋出 `[BOOT_HOOK_AUDIT_FAILED]` 錯誤**，禁止靜默跳過！

---

## 三、Part B — `QuestRulesEngine.js`（全部 11 個官方任務 `quest_00`..`quest_10`）

新增獨立模組 `src/core/QuestRulesEngine.js` 並接入 `GameEngine` / `ActionEngine` / `CombatEngine` / `ZombieEngine` / `StateMachine`，完整實作全部 11 個任務的設置改寫、事件特規（25 條 `special_rules`）、勝負條件與 Dumb UI 進度插座：

| 任務 | 名稱 | 必實作 `special_rules`（全部 25 條逐一覆蓋） | 勝利／特殊失敗條件 |
| :---- | :---- | :---- | :---- |
| `quest_00` | Danse Macabre | `q00_no_necromancers`（開局移除全部 6 張 Necromancer 卡 \#41–\#46）、`q00_abomination_as_fatty`（所有 Abomination 生成轉為 Fatty）、`q00_empty_vault`（黃 Vault 0 神器僅作捷徑）、`q00_colored_locks`（藍目標解鎖藍門；綠目標解鎖綠門並啟用綠生成點 `4V:street_4`） | 全倖存者到達 `4V:room_4`（`require_no_zombies_in_exit: false`） |
| `quest_01` | Big Game Hunting | `q01_blue_objective_boss_spawn`（拾取藍目標時立即於該區生成 1 Necromancer；若場上已有 Necromancer 則改生成 1 Abomination） | 擊殺 ≥1 Abomination ＋ 擊殺 ≥1 Necromancer ＋ 拾取全部目標 |
| `quest_02` | The Black Book | `q02_colored_locks`（藍目標解鎖藍門 `7V:street_5 <-> 7V:room_4`；綠目標解鎖綠門 `4V:street_4 <-> 4V:room_4` 並啟用綠生成點 `8R:street_3`）、`q02_black_book`（`8R:room_3` 目標即 `obj_02_01`/`black_book`） | 拾取 `obj_02_01`（`black_book`）＋ 拾取 2 件 Vault 神器 ＋ 任意倖存者達 `RED` 危險等級 |
| `quest_03` | The Shepherds | `q03_ambush_objectives`（翻開並拾取藍或綠目標時，立即抽 1 張殭屍卡於該目標區生成殭屍） | 拾取全部目標 |
| `quest_04` | Famine | `q04_yellow_vault_locked`（黃 Vault 雙門 `3R:room_3` 與 `6R:room_1` 須先拾取藍目標方可開啟）、`q04_zero_casualties`（固定 6 名倖存者開局，**任一倖存者陣亡即立刻判敗**）、`q04_provisions_check`（全隊總庫存須含 ≥2 `apples`、≥2 `salted_meat`、≥2 `water`） | **有序 (`ordered: true`)**：Step 1 集齊物資（各 ≥2）→ Step 2 全部 6 名倖存者於黃 Vault 且無殭屍下結束回合（*註：請順檢 `8R:room_1` / `obj_04_01` 門連通性並於報告註明*） |
| `quest_05` | The Commandry | `q05_colored_locks`（藍目標解鎖藍門 `6R:street_5 <-> 6R:room_1`；綠目標解鎖綠門 `8R:street_2 <-> 8R:room_1`） | 全倖存者到達 `6R:room_1`（`require_no_zombies_in_exit: true`） |
| `quest_06` | In Caligine Abditus | `q06_vault_distribution`（黃 Vault 放全部 2 件神器；紫 Vault 0 件）、`q06_colored_locks`（綠目標解鎖綠門 `3R:room_1 <-> 3R:room_2`；藍目標解鎖藍門 `3R:room_2 <-> 5R:room_3`） | 全倖存者到達 `5R:room_1`（`require_no_zombies_in_exit: true`） |
| `quest_07` | Dead Trail | `q07_locked_vaults`（藍目標解鎖紫 Vault `5V:street_2`/`4R:street_1`；綠目標解鎖黃 Vault `6V:room_2`）、`q07_ordered_exit`（F-ADJ-20：須先完成全部 6 目標＋2 神器後方可於出口勝出） | **有序 (`ordered: true`)**：Step 1 全 6 目標 ＋ 2 神器 → Step 2 全倖存者到達 `3V:street_4`（`require_no_zombies_in_exit: true`） |
| `quest_08` | The Evil Temple | `q08_deck_exclusion`（開局從裝備牌堆移除全部 Dragon Bile 與 Torch，將 1 Dragon Bile 與 1 Torch 放入黃 Vault）、`q08_locked_vaults`（藍目標解鎖紫 Vault `1V:room_1`，內含 2 神器＋1 Abomination；綠目標解鎖黃 Vault `8R:room_3`） | 拾取 2 件 Vault 神器 ＋ 擊殺 ≥1 Abomination |
| `quest_09` | The Hellhole | `q09_hellhole_double_spawn`（F-ADJ-14：`1V:room_1` 同時擁有 2 個獨立紅生成點，每回合各抽 1 張殭屍卡）、`q09_dragon_bile_objectives`（每拾取 1 個紅目標即從裝備牌堆或棄牌堆免費取 1 張 Dragon Bile 並洗牌）、`q09_move_spawns_to_hellhole`（全部生成點含 Necromancer 生成點皆須匯聚至 `1V:room_1`） | **有序 (`ordered: true`)**：Step 1 全部活躍生成點均位於 `1V:room_1` → Step 2 於 `1V:room_1` 點燃龍火（`create_dragon_fire_in_zone`） |
| `quest_10` | Trial by Fire | `q10_dragon_bile_vault`（開局從裝備牌堆移除全部 4 張 Dragon Bile 放入紫 Vault `5R:room_4`，須拾取**全部 3 個目標**後方可解鎖）、`q10_blue_artifact`（拾取藍目標立即獲贈 1 件隨機 Vault 神器）、`q10_sealed_room_4v_r4`（`4V:room_4` 官方設計無門）、`q10_boss_target`（開局於 `1V` 放置帶 `quest_10_boss_abomination` 標籤之特定 Abomination） | 擊殺帶 `quest_10_boss_abomination` 標籤的特定 Abomination（擊殺其他普通 Abomination 不可判勝） |

### Dumb UI 任務插座要求（`GameEngine.js` & `EventBus.js`）

- `GameEngine.getQuestProgress()`（唯讀、深拷貝、**0 EventBus 副作用**）：  
  - 回傳 `{ quest_id, title, ordered, conditions: [{ index, step, type, satisfied, current, target }], special_rules: [...], unlocked_doors: [...], unlocked_vaults: [...], game_status: 'PLAYING' | 'VICTORY' | 'DEFEAT', end_reason: string | null }`。  
- `EventBus` 事件：`QUEST_OBJECTIVE_TAKEN`、`QUEST_SPECIAL_RULE_TRIGGERED`、`QUEST_DOOR_UNLOCKED`、`QUEST_VAULT_UNLOCKED`、`GAME_VICTORY`、`GAME_DEFEAT`。

---

## 四、Part C — `EXT-01`–`EXT-15` 壓力矩陣 ＋ Save/Load 全狀態驗證 ＋ Core 封版

1. **`EXT-01`–`EXT-15` 極端壓力測試（`tests/m1_6_ext_01_to_15_stress.test.js`）**：  
   - 嚴格對照 `Zombicide V4/Fantasy/ZOMBICIDE_V4_FANTASY_SYSTEM_TEST_REPORT.md` 內的 **全部 15 項極端場景（`EXT-01` 至 `EXT-15`）** 逐一撰寫自動化測試並全數通過，**零抽樣、零跳過**。  
2. **全程 Save/Load Round-Trip 測試（`tests/m1_6_saveload_full_roundtrip.test.js`）**：  
   - 測試 `exportSavePayload()` → `JSON.stringify()` → `JSON.parse()` → 全新 `new GameEngine()` 實例 `boot()` \+ `loadFromSavePayload()` 在以下 4 種高難度中途斷點下 100% 精準還原並可繼續推進：  
     1. `ACT_LOOP` 中途（保留 AP、71 張裝備卡守恆、本回合已用技能 `skill_usage_this_turn`、噪音與 XP）。  
     2. `INT_PENDING` 中斷等待中（`BACKPACK_OVERFLOW_CHOICE` / `LEVEL_UP_CHOICE` / `DESTINY_AAAHH_CHOICE` 讀檔後可正常回覆並續跑）。  
     3. `ZOMBIE_ACT` / `SPAWN_PHASE` 中途（保留 Necromancer Spawn、Double Spawn、`quest_09` 雙紅點狀態）。  
     4. Quest 進度中途（保留已解鎖藍／綠門與 Vault、Boss 擊殺紀錄、`quest_10_boss_abomination` 標籤、有序條件 Step 1 完成狀態）。  
3. **M1 核心封版雜湊（`core_sha256.txt`）**：  
   - 測試全過後，對所有 `src/core/*.js` 與 `data/*.json` 計算 SHA-256 並輸出 `core_sha256.txt`，作為進入 M2（UI 接線階段）的唯讀核心基準線（M2 階段嚴禁擅改核心）。

---

## 五、驗收與交付標準（`AG_Handoff_M1_6/`）

1. **新增測試檔（至少 4 份，全部獨立跑通）**：  
   - `tests/m1_6_equipment_fixes_and_hook_registry.test.js`（覆蓋 A1–A4，含故意注入孤兒鉤子驗證 `boot()` 必拋 `[BOOT_HOOK_AUDIT_FAILED]`）  
   - `tests/m1_6_quests_all_11_rules.test.js`（逐一驗證 `quest_00`..`quest_10` 全部 25 條 `special_rules`、有序／無序勝利條件、失敗條件及 `getQuestProgress()` 0 副作用）  
   - `tests/m1_6_ext_01_to_15_stress.test.js`（完整覆蓋 `EXT-01`..`EXT-15`）  
   - `tests/m1_6_saveload_full_roundtrip.test.js`（覆蓋上述 4 類中途斷點讀檔續跑）  
2. **全量回歸**：執行 `node --test tests/m1_*.test.js` 必須 **100% PASS（0 fail, 0 skip, `EXIT_CODE=0`）**，於 `STATUS_REPORT_M1_6.md` 附上完整原始 CLI 輸出。  
3. **靜態掃描**：`src/core/` 全部檔案對 `TODO|FIXME|MOCK|STUB|placeholder|window\.|document\.|localStorage` 必須 **0 違規**。  
4. **上傳清單（`Zombicide V4/Fantasy/AG_Handoff_M1_6/`）**：  
   - 所有新增／修改的 `src/core/*.js`（轉 `.js.txt`）  
   - 全部新增的 `tests/m1_6_*.test.js`（轉 `.test.js.txt`）  
   - `core_sha256.txt`  
   - `STATUS_REPORT_M1_6.md`（含核心檔案清單、UI 插座對照表、25 條任務特規與 17 條裝備鉤子覆蓋表、靜態掃描結果及原始 CLI 測試輸出）
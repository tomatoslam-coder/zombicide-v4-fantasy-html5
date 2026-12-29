# TASK\_M1\_3\_FANTASY — Batch 3/6: CombatEngine, Target Priority, Friendly Fire, 4-Layer Armor Mitigation, Dragon Fire, XP Level-Up & Death

> **Project**: Zombicide V4 Stage 2 — Fantasy (Black Plague) Production Core Engine (`Pure ES6 JS`, Zero UI)  
> **Status**: M1-1 `GATE PASS` (33/33) \+ M1-2 `GATE PASS` (53/53) → **M1-3 ACTIVE**  
> **Target Handoff Folder**: `Google Drive / Zombicide V4 / Fantasy / AG_Handoff_M1_3/`  
> **Mandatory Compliance**: `PROJECT_RULES_FANTASY.md` \+ `SPEC_LOCK_V4_FANTASY.md` \+ `ZOMBICIDE_FANTASY_可執行版_v3.1.md`

---

## 0\. 紅線重申（Zero Shortcuts / Zero Sampling / Zero State Corruption）

1. **正式版生產代碼**：新增完整生產級 **`src/core/CombatEngine.js`**，無 stub、無 TODO、無 mock、無硬編碼假武器資料，全部武器／魔法／護甲／盾牌數值必須由 `equipment_bp.json` 驅動。  
2. **原子性鐵律**：任何被拒絕的戰鬥行動（射程外、無 LOS、未上膛、無效武器組合、Three Hands 超 2 張等）**必須於任何狀態修改之前拒絕**，確保 0 AP 扣除、0 噪音新增、0 彈藥消耗。  
3. **零抽樣測試**：以下 **14 個節點 (`M1-3-01` \~ `M1-3-14`)** 的每條規則分支、每個 `PENDING_INPUT` 決策與每個極端邊界（包括肉盾擋彈牆、誤傷單骰抵整發傷害、Abomination 跳過第 3 層但不跳過第 2/4 層、Dragon Fire 0 噪音自燒致死、XP 7/19/43 即時升級選技、陣亡不錯誤跳回玩家階段），都必須有獨立單元測試與斷言。  
4. **向後相容**：原有 M1-1 \+ M1-2 的 **53 個測試** 必須繼續 **100% PASS**。

---

## 1\. 本批次須交付檔案（放入 `AG_Handoff_M1_3/`）

1. `REPORT_M1_3.md`（含 14 節點證據對照表 \+ 完整無刪節 CLI 測試輸出 \+ UI 通電對照表）  
2. 新增／修改之核心原始碼（以 `.js.txt` 上載）：  
   - `src/core/CombatEngine.js.txt`（新增：近戰／遠程／魔法／龍火、雙持／Dagger、肉盾擋彈牆、友軍誤傷、4 層護甲減傷、XP 升級、倖存者陣亡）  
   - `src/core/Constants.js.txt`（更新：新增戰鬥行動與戰鬥事件常數）  
   - `src/core/GameState.js.txt`（更新：戰鬥暫存上下文、龍膽池列表 `dragon_bile_zones`（上限 4 枚）、待決分傷／護甲／升級／戰術上下文）  
   - `src/core/ActionEngine.js.txt`（更新：接入 `ATTACK_MELEE`、`ATTACK_RANGED`、`ATTACK_MAGIC`、`THROW_DRAGON_BILE`、`IGNITE_DRAGON_FIRE` 及更新 `getAvailableActions()`）  
   - `src/core/GameEngine.js.txt`（更新：接入 `CombatEngine`、`WOUND_ALLOC`、`ARMOR_DEFENSE_CHOICE`、`LEVEL_UP_CHOICE`、`COMBAT_TACTIC_CHOICE` 與戰鬥唯讀查詢 `getCombatPreview()`）  
3. 新增之獨立測試檔（以 `.test.js.txt` 上載）：  
   - `tests/m1_3_combat_melee_ranged_magic.test.js.txt`  
   - `tests/m1_3_friendly_fire_armor_death.test.js.txt`  
   - `tests/m1_3_dragon_fire_xp_levelup_plugs.test.js.txt`

---

## 2\. 14 個強制節點規格與驗收標準

### `M1-3-01` 戰鬥前置校驗與擲骰管線（`PATCH-F06A`）

- 支援 4 類戰鬥動作：`ATTACK_MELEE`（Range 0）、`ATTACK_RANGED`（Range min..max \+ LOS）、`ATTACK_MAGIC`（Combat Spell，Range min..max \+ LOS）、`THROW_DRAGON_BILE` / `IGNITE_DRAGON_FIRE`。  
- **前置原子校驗**：必須檢查 AP、目標格存在性、Range 距離（沿開放邊最短距離，Range 0 \= 同格）、LOS（`TopologyEngine.getVisibleZones`）、Reloadable 武器上膛狀態（`is_loaded === true`）、以及 `F-ADJ-09` Three Hands 單次行動最多 2 張生效卡。  
- **噪音與 `Rotten` 破壞**：戰鬥執行後設 `combat_or_noise_this_turn = true`、`rotten_active = false`；若武器 `attack_noisy === true`（注意：龍火與靜音武器為 false），呼叫 `TopologyEngine.addNoiseTokens(zone_id, 1)`。  
- **可控隨機性**：支援透過 `intent.dice_rolls`（供確定性測試）或引擎 seeded RNG 擲骰，並實作 `PATCH-F06A` 完整擲骰管線（基礎骰數 \+ 雙持/加成 → 擲骰 → 命中判定 `roll >= accuracy` → `6` 點觸發加成預留掛鉤）。

### `M1-3-02` 雙持規則（Dual Wield）與 Dagger 副手規則

- **同名 Dual 武器**：雙手持有 2 張相同 `id` 且具 `dual === true` 的武器／魔法時，單次 1 AP 攻擊可同時發動（骰數相加，兩把 Reloadable 武器同時消耗上膛狀態 `is_loaded = false`）。  
- **不同名或非 Dual 武器**：嚴禁作為雙持合併攻擊（必須拒絕）。  
- **Three Hands / `COMBAT_TACTIC_CHOICE`**：若角色同時擁有 3 張有效手持卡（如 Ann 身體槽 Dagger \+ 雙手武器，或 `Spellbook`），選擇超過 2 張時必須拒絕（`THREE_HANDS_LIMIT_EXCEEDED`），並支援透過 `COMBAT_TACTIC_CHOICE` 鎖定本行動生效的 1–2 張卡。

### `M1-3-03` 近戰攻擊（`ATTACK_MELEE`）與目標自由選擇

- 僅限 Range 0（同格），不觸發友軍誤傷（Friendly Fire）。  
- 近戰可自由指定同格內任意喪屍為目標（不受遠程優先序限制），每顆命中骰按武器 `damage` 檢查目標血量（Walker/Runner/Necromancer 需 `damage >= 1`、Fatty 需 `damage >= 2`、Abomination 需 `damage >= 3`；**多顆低傷害骰不可疊加殺高血怪**，例如兩顆 Damage 1 絕不能殺 Fatty！）。  
- 擊殺喪屍立即移除出 `state.zombies`、歸還 `miniature_pool`、設 `killed_zombie_this_round = true`、給予 XP（Walker/Runner/Fatty/Necromancer \= 1 XP，Abomination \= 5 XP）。

### `M1-3-04` 遠程／魔法目標優先序「肉盾擋彈牆」（`PATCH-F03`）

- 遠程與魔法攻擊（除明確標記無視優先序之武器／技能如 `Sniper` 外）**嚴格鎖死官方 Black Plague 優先序**：  
  - **Priority 1**：Walker  
  - **Priority 2**：Fatty **與** Abomination（同層！若同格同時存在 Fatty 與 Abomination 且命中足以影響排序，必須觸發 `COMBAT_TACTIC_CHOICE` 由玩家指定先打邊隻；如武器 Damage 2 命中 Abomination 則被「擋彈吸收」無法跳層打後面 Runner/Necromancer！）  
  - **Priority 3**：Runner  
  - **Priority 4**：Necromancer  
- **肉盾擋彈牆鐵律（`PATCH-F03`）**：當武器 `damage` 不足以擊殺當前最高優先層的喪屍（例如 Damage 1 射入含 Fatty 的格、或 Damage 2 射入含 Abomination 的格），**該顆命中骰會被該肉盾完全吸收並無效化，絕不可跳過優先層去殺後排的 Runner 或 Necromancer**！  
- **單格同時有 Fatty \+ Abomination**：測試武器 Damage 2 攻擊時，玩家可透過 `COMBAT_TACTIC_CHOICE` 先指定打 Fatty（成功擊殺），而非被系統強制打 Abomination。

### `M1-3-05` 遠程／魔法友軍誤傷（Friendly Fire）與 `WOUND_ALLOC`（`NODE_FH3_03`, `F-ADJ-03`）

- **Black Plague 核心誤傷規則**：當遠程或魔法攻擊射入含有**其他存活隊友**（**絕不包含射手本人**！）的格時，**只有未命中（Miss）的骰子**會擊中該格內的隊友（每顆 Miss \= 1 發 `weapon.damage` 的友軍命中）。  
- **分傷順序鎖死**：  
  1. 計算總 Miss 發數後，若同格有多名隊友（或單名隊友需走統一流程），觸發 `PENDING_INPUT -> WOUND_ALLOC` 讓玩家分配每發 Miss 予同格存活隊友（驗證分配總數 \=== 總 Miss 數，且嚴禁分配給射手本人或不在同格者）。  
  2. Resolve `WOUND_ALLOC` 後，**絕不可直接扣血**，必須回 `INT_STACK` 逐名受擊隊友 `push(INT_ARMOR_ROLL)`（`mode: 'FRIENDLY_FIRE'`, `damage_per_hit: weapon.damage`）先做護甲／減傷檢定，最後先落地剩餘傷口或死亡。

### `M1-3-06` 4 層減傷管線與 `INT_ARMOR_ROLL` \+ `ARMOR_DEFENSE_CHOICE`（`PATCH-F02`, `PATCH-F06A`）

實作完整 4 層減傷管線，並嚴格區分雙模式參數：

- **雙模式紅線（`PATCH-F02`）**：  
  - `mode === 'ZOMBIE_ATTACK'`：每 1 點傷口擲 1 粒護甲骰。  
  - `mode === 'FRIENDLY_FIRE'`：**每 1 發誤傷只擲 1 粒護甲骰**；成功則抵消整發 `weapon.damage`（0 傷），失敗則承受整發 `weapon.damage`（例如 Crossbow Damage 2 的 1 發誤傷，結果**只能是 0 傷或 2 傷，絕無可能出現 1 傷**！）。  
- **4 層順序**：  
  1. **第 1 層（免疫／跳過判定）**：`Dragon Fire` 跳過全 4 層直接致死；`Abomination` 攻擊跳過**第 3 層護甲檢定**，但**不可跳過第 2 層 `Tough` 與第 4 層棄裝**！  
  2. **第 2 層（`Tough` 技能）**：每回合忽略首個喪屍攻擊所造成的第 1 點傷口（測試 Abomination 攻擊仍可觸發 `Tough`）。  
  3. **第 3 層（護甲／盾牌檢定 \+ `ARMOR_DEFENSE_CHOICE`）**：  
     - 穿甲（如 Leather 5+ / Chainmail 4+ / Plate 3+）或持盾（Shield 4+）時擲護甲骰。  
     - **穿甲＋持盾二選一**：觸發 `PENDING_INPUT -> ARMOR_DEFENSE_CHOICE` 讓玩家揀選：① 用身體護甲值並享有盾牌免費重擲失敗骰 1 次；② 改用盾牌護甲值但不重擲。  
     - 具 `Lucky` 技能時亦可於 `ARMOR_DEFENSE_CHOICE` 決定是否重擲。  
  4. **第 4 層（`Is that all you've got?` 棄裝抵傷）**：若仍有剩餘傷口且角色具此技能並持有裝備，透過 `ARMOR_DEFENSE_CHOICE` 讓玩家**手動指定**棄置哪張裝備抵消傷口（嚴禁自動亂棄裝備！）。

### `M1-3-07` Reloadable 武器開火耗膛機制

- 任何 `reload === true` 武器（Crossbow / Hand Crossbow / Orcish Crossbow）：  
  - 未上膛（`is_loaded === false`）時嘗試開火必須拒絕（`WEAPON_NOT_LOADED`）。  
  - 成功開火後立即設 `is_loaded = false`（雙持 Hand Crossbow 時兩把皆設為 `false`）。  
  - 配合 M1-2 的 `RELOAD` 行動（1 AP 重裝）及 M1-1 `F_STATE_04` 回合末免費自動重裝完整閉環。

### `M1-3-08` 龍火系統：`THROW_DRAGON_BILE`（4 枚池上限）與 `IGNITE_DRAGON_FIRE`（`F-ADJ-04/11`）

- **`THROW_DRAGON_BILE`**：1 AP，需手持 `dragon_bile`，目標格須於 Range 0–1 且有 LOS；消耗該 `dragon_bile` 卡入棄牌堆，在目標格放置 1 枚龍膽池（`zone.has_dragon_bile = true`）。  
  - **4 枚實體上限守衛（`F-ADJ-04`）**：場上最多同時存在 4 枚龍膽池；若已有 4 枚而再投擲，必須開啟 `PENDING_INPUT -> COMBAT_TACTIC_CHOICE`（`subtype: 'DRAGON_BILE_POOL_LIMIT'`）讓玩家揀移除哪 1 枚舊龍膽池後再放置新池。  
- **`IGNITE_DRAGON_FIRE`**：1 AP，需手持 `torch`，目標格須有 `has_dragon_bile === true`、於 Range 0–1 且有 LOS；**0 噪音（`attack_noisy = false`）**！  
  - 立即移除該格龍膽池並\*\*消滅該格所有喪屍（包含 Abomination 與 Necromancer，無視血量與護甲）\*\*並結算全部 XP！  
  - **自燒亦死**：該格內\*\*所有倖存者（包含點火者本人在 Range 0 時！）\*\*跳過 4 層護甲管線直接陣亡（壓入 `INT_SURVIVOR_DEATH`）！

### `M1-3-09` `INT_XP_LEVEL_UP` 與 `LEVEL_UP_CHOICE`（7 / 19 / 43 即時升級，`NODE_FH3_05`, `F-ADJ-12`）

- 任何獲得 XP（擊殺喪屍或拾取目標）時即時檢查門檻：  
  - **7 XP（Yellow）**：壓入 `INT_XP_LEVEL_UP`，即時 `base_ap = 4` 且 `ap_remaining += 1`（當回合即刻可用），解鎖黃色技能（`+1 Action`）。  
  - **19 XP（Orange）**：壓入 `INT_XP_LEVEL_UP` 並開啟 `PENDING_INPUT -> LEVEL_UP_CHOICE`（2 選 1，依 `survivors_bp.json` 該角色之 `skills.orange` 清單），玩家選定後即時寫入 `unlocked_skills` 並生效。  
  - **43 XP（Red）**：壓入 `INT_XP_LEVEL_UP` 並開啟 `PENDING_INPUT -> LEVEL_UP_CHOICE`（3 選 1，依 `skills.red` 清單），玩家選定後即時寫入 `unlocked_skills` 並生效。  
  - **單次大額 XP 跨雙門檻（例如 Dragon Fire 一次由 15 XP 跳至 45 XP）**：必須依序處理 Orange 選技與 Red 選技（不可跳過任何一層！）。  
  - **\>43 XP 溢出**：不歸零重計，保留 `ultrared_enabled: false` 旗標。

### `M1-3-10` `INT_SURVIVOR_DEATH`（倖存者陣亡結算，`PATCH-F01`, `F-ADJ-26`）

- 觸發條件：`wounds >= 3` 或 Dragon Fire 直接致死。  
- 結算：設 `is_alive = false`、`is_in_play = false`、`zone_id = null`、將該角色 8 格全部裝備移入 `equipment_discard`、以剩餘 `is_in_play` 存活者重算 `team_max_danger_level`、發出 `survivor:died`。  
- 出口契約：統一經 `INT_STACK` 呼叫 `CHECK_WIN_LOSS`（檢查全滅／Quest 4 單人陣亡即敗）；若未分勝負再 `pop` 回原呼叫點（**在喪屍階段死人絕不可錯跳回玩家階段**；若死者正是 `ACT_LOOP` 當前啟動者，則終止其行動並轉入 `SURVIVOR_ACT_END`）。

### `M1-3-11` 擊殺 Necromancer 觸發 `NECRO_REMOVE` 掛鉤

- 在近戰／遠程／魔法／龍火中擊殺 `type === 'necromancer'` 時，壓入 `INT_NECROMANCER_EVENT`（`event: 'NECROMANCER_KILLED'`）並開啟 `PENDING_INPUT -> NECRO_REMOVE`，讓玩家從場上 `active_spawn_tokens` 揀移除 1 個 Spawn Zone（若未拆其自身 Necromancer 點，則翻為標準紅點 `is_necromancer_token = false, color = 'red'`）。

### `M1-3-12` 統一分傷入口（供 M1-4 喪屍攻擊直連）

- 在 `CombatEngine` 提供公開內部介面 `applyZombieAttackWounds({ zoneId, totalWounds, isAbomination, source })`，供 M1-4 `ZombieEngine` 直接呼叫，確保喪屍攻擊與友軍誤傷 100% 共用同一條 `WOUND_ALLOC -> INT_ARMOR_ROLL -> INT_SURVIVOR_DEATH` 管線，零重複實作。

### `M1-3-13` Save/Load 戰鬥中斷持久化

- 當戰鬥中途暫停於 `WOUND_ALLOC`、`ARMOR_DEFENSE_CHOICE`、`LEVEL_UP_CHOICE`、`COMBAT_TACTIC_CHOICE` 或 `NECRO_REMOVE` 時，`exportSavePayload()` / `loadFromSavePayload()` 必須完整保存並還原所有待決戰鬥上下文，重載後可無縫完成剩餘結算。

### `M1-3-14` 生產級 UI 通電介面（Dumb UI Contract）

- `engine.performAction()` 正式支援 `ATTACK_MELEE`、`ATTACK_RANGED`、`ATTACK_MAGIC`、`THROW_DRAGON_BILE`、`IGNITE_DRAGON_FIRE`。  
- `engine.getAvailableActions(survivorId)` 擴充回傳可攻擊武器清單與合法射程／LOS 目標格。  
- 新增唯讀查詢 `engine.getCombatPreview(survivorId, { weaponInstanceIds, targetZoneId })`：回傳預期骰數、命中門檻、傷害、是否會觸發友軍誤傷、目標格優先序分層預覽（供未來 UI 顯示攻擊預覽框，UI 零計算）。  
- 必須發出的 `EventBus` 事件：`combat:attack_resolved`、`combat:friendly_fire`、`zombie:killed`、`armor:roll_resolved`、`dragon_bile:placed`、`dragon_fire:ignited`、`survivor:leveled_up`、`survivor:died`。

---

## 3\. 驗收交付指令

完成後請執行：

```sh
node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js
```

確保 **M1-1 \+ M1-2 \+ M1-3 全部測試 100% PASS（0 fail, 0 skipped）**，並將完整原始碼（`.js.txt`）、測試檔（`.test.js.txt`）與 `REPORT_M1_3.md` 上載至 Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_3/` 後通知審計。
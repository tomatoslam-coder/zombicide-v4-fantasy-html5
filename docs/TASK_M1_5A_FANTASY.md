# TASK\_M1\_5A\_FANTASY — Zombicide Black Plague 正式版核心引擎：M1-5A（SkillEngine 架構 \+ 前 40 個官方技能全量實作）

> **所屬專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) 正式版 HTML5 核心引擎（純 ES6 JS，零 UI） **前置狀態**：`M1-1 PASS` (33/33) → `M1-2 PASS` (53/53) → `M1-3 PASS` (66/66) → `M1-4 PASS` (80/80) **分批策略**：遵照最高原則「絕不為省額度壓縮節點、零抽樣逐一實測」，80 個官方 Black Plague 技能拆分為 **M1-5A（架構 \+ 技能 \#01–\#40）** 與 **M1-5B（技能 \#41–\#80 \+ 多技疊加衝突矩陣）**，確保每條技能均獨立實作、真實接通核心管線並逐項斷言驗證。 **交付目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_5A/` **最高原則**：  
> 

> 1. 開發**正式版遊戲核心**（純 ES6 JS、零 DOM、零 Node 依賴於 `src/core/`，嚴禁 `TODO/FIXME/MOCK/STUB/placeholder/window./document./localStorage`）。  
> 2. **零抽樣**：本批 40 個技能必須 **40 / 40 逐一有獨立測試案例**（含正向觸發 \+ 邊界／無效條件驗證），嚴禁「測 3 個代表全部」。  
> 3. **規則優先級紅線（F-ADJ-26）**：`QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY`。

---

## 一、`src/core/SkillEngine.js` 核心架構與通電位

### M1-5A-01：統一 Hook 註冊表與技能實例狀態

- 建立 `src/core/SkillEngine.js`，以「**數據驅動 \+ Hook 管線**」管理所有已解鎖技能，接通：  
  - `ActionEngine.js`（免費行動槽、移動、搜查、開門、重整、施法）  
  - `CombatEngine.js`（骰數、命中修正、傷害、爆骰 Roll 6、Reaper 額外殺敵、Dual Wield、射程／目標覆寫、護甲減傷）  
  - `InventoryManager.js`（主動雙持規則、特殊裝備槽位覆寫）  
  - `StateMachine.js`（每回合／每啟動免費行動與 `once_per_turn` 冷卻重置）  
  - `GameEngine.js`（對外公開唯讀 UI 通電位）  
- **免費行動槽機制（SSOT）**：  
  - 每位倖存者於 `activateSurvivor()` 啟動時，由 `SkillEngine.resetTurnSkillStates(survivor)` 根據其 `unlocked_skills` 計算本回合可用的免費行動池（例如 `free_actions: { combat: 1, melee: 1, ranged: 1, magic: 1, move: 1, search: 1, enchantment: 1 }`）及 `skill_usage_this_turn`（支援 Save/Load 完整持久化）。  
  - 執行對應行動時，優先消耗專屬免費行動槽（如 Melee 先耗 `free_melee`，再耗 `free_combat`，最後才耗一般 `ap_remaining`），並寫入 `getAvailableActions()` 讓 Dumb UI 直接顯示「免費（技能）」標記。  
- **UI 通電位（嚴格零副作用，絕不發送 `EventBus` 事件）**：  
  - `GameEngine.getSkillCatalog()`：回傳所有已註冊技能的深拷貝定義（`id`, `name`, `category`, `trigger`, `implemented`）。  
  - `GameEngine.getSurvivorSkillState(survivorId)`：回傳該倖存者已解鎖技能、本回合剩餘免費行動槽、各技能冷卻狀態（深拷貝）。  
  - `EventBus` 事件：新增 `EVENTS.SKILL_TRIGGERED`（`{ survivor_id, skill_id, hook, detail }`），任何技能實際生效時發送，供正式 UI 顯示技能觸發浮字／特效。

---

## 二、本批 40 個官方 Black Plague 技能（40 / 40 全量實作與測試）

> **注意**：`survivors_bp.json` 內 6 位基礎倖存者使用的 `skill_id`（例如 `bloodlust_melee`, `plus_1_action`, `plus_1_free_melee_action`, `plus_1_die_melee`, `plus_1_to_dice_roll_combat`, `roll_6_plus_1_die_combat`, `swordmaster`, `barbarian`, `point_blank`, `hit_and_run` 等）必須 100% 精準對齊，無縫相容 `LEVEL_UP_CHOICE` 解鎖。

### 組別 A：行動與 AP 類（16 個）

1. `plus_1_action`（**\+1 Action**）：每回合 `base_ap` \+1（解鎖當下即時 \+1 `ap_remaining`）。  
2. `plus_1_free_combat_action`（**\+1 free Combat Action**）：每回合 1 次免費 Combat（Melee / Ranged / Magic）行動。  
3. `plus_1_free_melee_action`（**\+1 free Melee Action**）：每回合 1 次免費 Melee 行動。  
4. `plus_1_free_ranged_action`（**\+1 free Ranged Action**）：每回合 1 次免費 Ranged 行動。  
5. `plus_1_free_magic_action`（**\+1 free Magic Action**）：每回合 1 次免費 Magic 行動。  
6. `plus_1_free_move_action`（**\+1 free Move Action**）：每回合 1 次免費 Move 行動（注意：若離開有喪屍區域，仍須支付額外喪屍牽制 AP，除非同時擁有 `slippery`）。  
7. `plus_1_free_search_action`（**\+1 free Search Action**）：每回合 1 次免費 Search 行動（仍遵守每回合搜查次數上限，除非有額外搜查規則）。  
8. `plus_1_free_enchantment_action`（**\+1 free Enchantment Action**）：每回合 1 次免費 Enchantment 施法行動。  
9. `free_reload`（**Free Reload**）：Reload 武器（Crossbow / Hand Crossbow / Orcish Crossbow）改為 0 AP。  
10. `sprint`（**Sprint**）：每回合 1 次，花費 1 個 Move Action 連續移動 2 至 3 格（穿過開放路徑，若起點或途經區有喪屍依規則處理／受阻，須嚴格驗證路徑合法性與原子性）。  
11. `charge`（**Charge**）：每回合 1 次，免費移動最多 2 格進入「至少有 1 隻喪屍」的區域（忽略出發區與途經區的喪屍牽制 AP 懲罰？依官方規則：無視出發區以外的限制，且目標區必有喪屍；不耗 AP）。  
12. `hit_and_run`（**Hit & Run**）：在該次 Combat Action 至少擊殺 1 隻喪屍後，立即獲得 1 次免費 Move Action（該次免費移動無視起點區域的喪屍牽制 AP 懲罰）。  
13. `tactician`（**Tactician**）：該倖存者回合可在 Players Phase 任何時候（甚至喺其他倖存者未啟動前）啟動；提供 `getTurnOrderFlags()` / 優先標記支援。  
14. `born_leader`（**Born Leader**）：每回合 1 次，免費賜予另一名存活在場倖存者 1 次額外 Action（於其下一次／本回合啟動時可用，跨 Save/Load 保留）。  
15. `hold_your_nose`（**Hold Your Nose**）：允許在「仍有喪屍存在」的建築房間內執行 `SEARCH`（仍須受每回合 1 次搜查及建築限制約束）。  
16. `matching_set`（**Matching Set\!**）：執行 `SEARCH` 抽到具 `dual: true` 標籤的裝備卡時，可即時從裝備牌堆中搜尋並額外獲得第 2 張同名卡（抽完重洗裝備牌堆，觸發正常溢出檢查）。

### 組別 B：戰鬥骰數、命中、傷害與特殊戰鬥類（24 個）

17. `plus_1_die_combat`（**\+1 die: Combat**）：所有 Combat（Melee / Ranged / Magic）攻擊額外 \+1 骰（雙持時每把各 \+1 骰或依官方規則：Black Plague p.51 雙持同樣每件武器 \+1 骰，請於程式與測試中嚴格按官方規則實作）。  
18. `plus_1_die_melee`（**\+1 die: Melee**）：Melee 攻擊 \+1 骰。  
19. `plus_1_die_ranged`（**\+1 die: Ranged**）：Ranged 攻擊 \+1 骰。  
20. `plus_1_die_magic`（**\+1 die: Magic**）：Magic 攻擊 \+1 骰。  
21. `plus_1_to_dice_roll_combat`（**\+1 to dice roll: Combat**）：所有 Combat 攻擊每個骰面 \+1（上限 6）。  
22. `plus_1_to_dice_roll_melee`（**\+1 to dice roll: Melee**）：Melee 攻擊骰面 \+1（上限 6）。  
23. `plus_1_to_dice_roll_ranged`（**\+1 to dice roll: Ranged**）：Ranged 攻擊骰面 \+1（上限 6）。  
24. `plus_1_to_dice_roll_magic`（**\+1 to dice roll: Magic**）：Magic 攻擊骰面 \+1（上限 6）。  
25. `plus_1_damage_combat`（**\+1 Damage: Combat**）：所有 Combat 攻擊武器傷害值 \+1（例如 Damage 1 變 Damage 2 可擊殺 Fatty；Damage 2 變 Damage 3 可擊殺 Abomination！）。  
26. `plus_1_damage_melee`（**\+1 Damage: Melee**）：Melee 攻擊武器傷害值 \+1。  
27. `plus_1_damage_ranged`（**\+1 Damage: Ranged**）：Ranged 攻擊武器傷害值 \+1。  
28. `plus_1_damage_magic`（**\+1 Damage: Magic**）：Magic 攻擊武器傷害值 \+1。  
29. `roll_6_plus_1_die_combat`（**Roll 6: \+1 die Combat**）：Combat 攻擊每擲出 1 個自然 6（或修正前 6，依官方 p.54：自然擲出 6）額外加擲 1 骰（支援連鎖再擲 6，附安全上限防無窮迴圈，且支援測試確定性注入骰列）。  
30. `roll_6_plus_1_die_melee`（**Roll 6: \+1 die Melee**）：Melee 攻擊擲出 6 額外加擲 1 骰。  
31. `roll_6_plus_1_die_ranged`（**Roll 6: \+1 die Ranged**）：Ranged 攻擊擲出 6 額外加擲 1 骰。  
32. `roll_6_plus_1_die_magic`（**Roll 6: \+1 die Magic**）：Magic 攻擊擲出 6 額外加擲 1 骰。  
33. `reaper_combat`（**Reaper: Combat**）：每次 Combat Action 分配命中時，每分配 1 次成功擊殺可免費額外消滅同區 1 隻相同類型喪屍（最多每 Action 1 次免費額外擊殺，正常獲得 XP）。  
34. `reaper_melee`（**Reaper: Melee**）：僅限 Melee Action 的 Reaper 效果。  
35. `reaper_ranged`（**Reaper: Ranged**）：僅限 Ranged Action 的 Reaper 效果。  
36. `reaper_magic`（**Reaper: Magic**）：僅限 Magic Action 的 Reaper 效果。  
37. `ambidextrous`（**Ambidextrous**）：所有手持武器均視為具備 `dual: true`（只要兩手裝備相同武器即可雙持，即使原卡 `dual: false`）。  
38. `swordmaster`（**Swordmaster**）：所有 Melee 武器均視為具備 `dual: true`（不影響 Ranged / Magic 非 dual 武器）。  
39. `barbarian`（**Barbarian**）：執行 Melee 攻擊時，可選擇將骰數替換為「目標區域內所有喪屍的總數」（**不可**疊加 `+1 die` 技能，雙持時同樣以區域喪屍總數計）。  
40. `point_blank`（**Point-Blank**）：Ranged 攻擊可攻擊 Range 0（同區），且 Range 0 Ranged 攻擊可**自由選擇目標**並**豁免 Friendly Fire**（Range 1+ 仍遵守正常目標優先級與 Friendly Fire）。

---

## 三、必交測試套件（嚴格 40 / 40 獨立斷言，零抽樣）

請建立 2 份測試檔：

1. `tests/m1_5a_skills_actions_ap.test.js`：逐一獨立測試 **技能 \#01–\#16**（16 個 `test(...)`，每個技能必須測正向效果 \+ 邊界／冷卻／跨 Save-Load 或不可觸發條件）。  
2. `tests/m1_5a_skills_combat_modifiers.test.js`：逐一獨立測試 **技能 \#17–\#40**（24 個 `test(...)`，包含 `plus_1_damage_*` 擊殺 Fatty/Abomination、`roll_6` 連鎖爆骰、`barbarian` 覆寫骰數、`point_blank` Range 0 無 Friendly Fire、`ambidextrous`/`swordmaster` 雙持覆寫、`getCombatPreview()` 反映技能加成且 0 副作用、以及 `getSkillCatalog()` / `getSurvivorSkillState()` UI 通電位）。

## 四、交付要求

- 全量回歸：`node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js tests/m1_4_*.test.js tests/m1_5a_*.test.js`（**0 fail, 0 skip**）。  
- 將新增／修改的源碼（`.js.txt` 或 `.js`）、2 份 `m1_5a_*.test.js` 及含完整原始 CLI log 與 **40/40 技能逐項證據表** 的 `STATUS_REPORT_M1_5A.md` 上傳至 `Zombicide V4/Fantasy/AG_Handoff_M1_5A/`。
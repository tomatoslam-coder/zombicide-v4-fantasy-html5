# TASK\_M1\_5B\_FANTASY — Zombicide Black Plague 正式版核心引擎：M1-5B（技能 \#41–\#80 全量實作 \+ 80/80 完整名冊 \+ 多技疊加衝突矩陣）

> **所屬專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) 正式版 HTML5 核心引擎（純 ES6 JS，零 UI） **前置狀態**：`M1-1 PASS` (33/33) → `M1-2 PASS` (53/53) → `M1-3 PASS` (66/66) → `M1-4 PASS` (80/80) → `M1-5A PASS` (120/120) **交付目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_5B/` **最高原則**：  
> 

> 1. 開發**正式版遊戲核心**（純 ES6 JS、零 DOM、零 Node 依賴於 `src/core/`，嚴禁 `TODO/FIXME/MOCK/STUB/placeholder/window./document./localStorage`）。  
> 2. **零抽樣**：本批 40 個技能（\#41–\#80）必須 **40 / 40 逐一有獨立測試案例**（含正向觸發 \+ 邊界／無效條件驗證），並確保 `getSkillCatalog().length === 80` 且全部 `implemented === true`，同時涵蓋 `survivors_bp.json` 全體 6 位基礎倖存者（Ann, Baldric, Clovis, Nelly, Samson, Silas）100% 技能樹！  
> 3. **規則優先級紅線（F-ADJ-26）**：`QUEST_SPECIAL > SKILL_OR_EQUIP > CORE > SUMMARY`。

---

## 一、本批 40 個官方 Black Plague 技能（\#41–\#80，全量實作與串接）

### 組別 C：突進、控場、防禦與生存類（18 個，\#41–\#58）

41. `bloodlust_combat`（**Bloodlust: Combat**）：每回合 1 次，花費 1 AP（或免費 Combat 槽）先移動最多 2 格進入「至少有 1 隻喪屍」的區域，並立即免費執行 1 次 Combat Action（Melee / Ranged / Magic）。  
42. `bloodlust_melee`（**Bloodlust: Melee** — Ann / Nelly 專屬）：同上，僅限移動最多 2 格進入喪屍區並立即免費執行 1 次 Melee Action。  
43. `bloodlust_ranged`（**Bloodlust: Ranged**）：移動最多 2 格進入可見／射程內喪屍區（或含喪屍區）並免費執行 1 次 Ranged Action。  
44. `bloodlust_magic`（**Bloodlust: Magic**）：移動最多 2 格進入目標區並免費執行 1 次 Magic Action。  
45. `slippery`（**Slippery** — Nelly）：離開有喪屍區域不需額外支付喪屍牽制 AP（統一收歸 `SkillEngine` 並發送 `EVENTS.SKILL_TRIGGERED`）。  
46. `jump`（**Jump**）：每回合 1 次，花費 1 AP 跳躍 2 格（無視中間格的喪屍阻擋，但不可穿過關閉的門或牆壁）。  
47. `shove`（**Shove**）：每回合 1 次，免費（0 AP）將當前區域內**所有存活喪屍**推至 1 個相鄰開放區域（非噪音，不消耗移動 AP）。  
48. `taunt`（**Taunt**）：每回合 1 次，免費（0 AP）指定視線內（最遠 Range 2）1 個含喪屍區域，立即令該區所有存活喪屍獲得 1 次額外移動朝施放者前進（接通 `ZombieEngine` 單區移動，絕不觸發全圖 Extra Activation）。  
49. `lifesaver`（**Lifesaver**）：每回合 1 次，免費（0 AP）選擇 1 個相鄰開放且「至少有 1 隻喪屍」的區域，將該區內所有其他存活在場倖存者拉入自己所在區域（不花費被拉者 AP）。  
50. `iron_hide`（**Iron Hide** — Samson）：即使未穿任何 Body Armor 亦自帶 **5+ 護甲擲骰**；若已穿戴護甲，護甲擲骰結果 **\+1**（例如 4+ 鎖子甲變 3+，上限 6；依然受 Abomination 無視 Layer 3 護甲規則約束）。  
51. `tough`（**Tough**）：每回合／每 Zombie Phase 忽略首次來自喪屍攻擊的 1 點傷害（統一註冊於 `SkillEngine` 並發送 `SKILL_TRIGGERED`）。  
52. `is_that_all_youve_got`（**Is That All You've Got?**）：允許於 Layer 4 棄置裝備卡 1:1 抵銷傷害（統一註冊於 `SkillEngine`）。  
53. `ironclad_walker`（**Ironclad: Walker**）：完全免疫來自 Walker 攻擊造成的傷害（Fatty / Runner / Abomination 傷害不受影響）。  
54. `low_profile`（**Low Profile**）：完全不會成為其他倖存者 Ranged / Magic 射偏時 Friendly Fire 的目標。  
55. `lucky`（**Lucky**）：每回合／每次行動可重擲所有骰子（攻擊骰或護甲骰，統一收歸 `SkillEngine` 並發送 `SKILL_TRIGGERED`）。  
56. `regeneration`（**Regeneration**）：於 `F_STATE_04_END_PHASE` 自動將存活倖存者的 `wounds` 歸零（統一收歸 `SkillEngine` 並發送 `SKILL_TRIGGERED`）。  
57. `rotten`（**Rotten**）：本回合無戰鬥且無製造噪音時於結束啟動進入 `rotten_active = true`（統一註冊於 `SkillEngine`）。  
58. `zombie_link`（**Zombie Link**）：當 `F_STATE_03C` 抽到 Extra Activation 卡時，觸發該倖存者立即插隊執行 1 次額外回合（串接 `ZombieEngine` \+ `StateMachine` `enterZombieLinkActivation`）。

### 組別 D：魔法、精準射擊、裝備與資源專精類（22 個，\#59–\#80）

59. `spellcaster`（**Spellcaster** — Baldric）：每回合獲得 1 次免費「Magic Combat **或** Enchantment」行動槽（兩者共用同 1 個 `spellcaster` 免費槽，用完即歸零）。  
60. `spellbook`（**Spellbook** — Baldric）：背包內所有 Combat Spell 及 Enchantment 卡均視為已裝備於手部可供施放，但仍嚴格受 **F-ADJ-09 最多同時啟用 2 張卡** 紅線約束。  
61. `iron_rain`（**Iron Rain** — Silas）：執行 Ranged 攻擊時，可選擇將總骰數替換為「目標區域內所有存活喪屍總數」（不疊加 `+1 die` 技能；目標區 0 喪屍時原子拒絕；須接通 `getCombatPreview()`）。  
62. `marksman`（**Marksman**）：Ranged 與 Magic 攻擊可自由選擇目標（無視 Shield-Wall 優先級）且射偏時**豁免 Friendly Fire**。  
63. `sniper`（**Sniper**）：Ranged 與 Magic 攻擊可自由選擇目標（跳過 Shield-Wall 優先級），並豁免針對非目標倖存者的 Friendly Fire。  
64. `steady_hand`（**Steady Hand**）：Ranged 與 Magic 攻擊仍須遵守 Shield-Wall 目標優先級，但射偏時**豁免 Friendly Fire**。  
65. `super_strength`（**Super Strength**）：所有 Melee 武器基礎傷害直接提升至 **3**（可單擊擊殺 Abomination！若原武器傷害已 \>= 3 維持原值）。  
66. `break_in`（**Break-In**）：執行 `OPEN_DOOR` 時 0 AP、無需持有開門武器、必成功（免擲骰）且 **0 噪音**（仍不可打開未解鎖之鎖定顏色門）。  
67. `search_plus_1_card`（**Search: \+1 card**）：執行 `SEARCH` 時多抽 1 張裝備卡（統一收歸 `SkillEngine` 並發送 `SKILL_TRIGGERED`）。  
68. `destiny`（**Destiny**）：每回合 1 次於抽牌／Aaahh\!\! 時棄置重抽（統一註冊於 `SkillEngine`）。  
69. `loud`（**Loud**）：每回合 1 次免費（0 AP）於 Range 0–2 任一區域放置 `loud_zone_id`（直至本人下次啟動清除，統一收歸 `SkillEngine`）。  
70. `plus_1_max_range`（**\+1 max Range**）：所有 Ranged 與 Magic 武器最大射程 `range_max + 1`（接通 `#validateAttackSetup` 及 `getCombatPreview()`）。  
71. `plus_1_zone_per_move`（**\+1 Zone per Move**）：每次 `MOVE` 行動可選擇移動 1 格或 2 格（2 格時中間格不可有喪屍，途經開放路徑）。  
72. `free_reorganize`（**Quick Draw / Free Reorganize**）：執行 `REORGANIZE` 與 `TRADE` 永遠為 0 AP（不消耗行動點）。  
73. `collector_walker`（**Collector: Walker**）：擊殺 Walker 獲得雙倍 XP（2 XP）。  
74. `collector_fatty`（**Collector: Fatty**）：擊殺 Fatty 獲得雙倍 XP（2 XP）。  
75. `collector_runner`（**Collector: Runner**）：擊殺 Runner 獲得雙倍 XP（2 XP）。  
76. `collector_abomination`（**Collector: Abomination**）：擊殺 Abomination 獲得雙倍 XP（10 XP）。  
77. `collector_necromancer`（**Collector: Necromancer**）：擊殺 Necromancer 獲得雙倍 XP（2 XP）。  
78. `transmutation`（**Transmutation**）：每回合 1 次，0 AP 棄置身上 1 張裝備卡，立即從裝備牌堆抽 1 張替代卡（含牌堆空重洗及正常溢出檢查，原子驗證卡牌持有權）。  
79. `mana_blast`（**Mana Blast**）：每回合 1 次，0 AP 發動內建 Magic 攻擊（Range 0–1、2 骰、4+ 命中、Damage 2、有噪音，即使雙手空空亦可施放，且受 Magic 戰鬥修正技能加成）。  
80. `starts_with_equipment`（**Starts with \[Equipment\]**）：`F_STATE_00` 開局掛載鉤子——若倖存者定義具 `starts_with_equipment_id`，自動從裝備牌堆取出該卡裝備於其面板（並保持全場 71 張裝備總數不重不漏）。

---

## 二、必交測試套件（40/40 獨立測試 \+ 80/80 完整檢核 \+ 疊加矩陣）

請建立 3 份測試檔：

1. `tests/m1_5b_skills_movement_defense.test.js`：逐一獨立測試 **技能 \#41–\#58**（18 個獨立 `test(...)`，含正向 \+ 邊界／無效條件 \+ Save/Load 檢查）。  
2. `tests/m1_5b_skills_magic_utility.test.js`：逐一獨立測試 **技能 \#59–\#80**（22 個獨立 `test(...)`，含 `spellcaster` 共用槽、`spellbook` F-ADJ-09 紅線、`iron_rain`、`super_strength` 殺 Abomination、`break_in`、`collector_*` 雙倍 XP、`transmutation`、`mana_blast`、`starts_with_equipment`）。  
3. `tests/m1_5b_skills_80_matrix_and_stacking.test.js`：  
   - **80 / 80 完整註冊表驗證**：斷言 `getSkillCatalog().length === 80`、無重複 ID、全部 `implemented === true`、且 `survivors_bp.json` 6 位基礎角色全部技能樹 ID 100% 存在於 `getSkillCatalog()`。  
   - **多技疊加與衝突矩陣**：  
     - `plus_1_die_combat` \+ `plus_1_die_melee` \+ Dual Daggers 疊加；  
     - `barbarian` / `iron_rain` 覆寫時正確忽略 `+1 die` 技能，但仍保留 `+1 to dice roll`、`+1 Damage`、`Roll 6: +1 die`、`Reaper`；  
     - `iron_hide` 無甲（5+）vs 穿鎖子甲（4+ → 3+）vs Abomination（無視 Layer 3）；  
     - `spellcaster`（共用 1 槽）+ `plus_1_free_magic_action`（獨立 1 槽）消耗順序；  
     - 所有唯讀查詢（`getSkillCatalog`, `getSurvivorSkillState`, `getAvailableActions`, `getCombatPreview`）於 80 技能全開下嚴格發送 **0** 個 `EventBus` 事件。

## 三、交付要求

- 全量回歸：`node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js tests/m1_4_*.test.js tests/m1_5a_*.test.js tests/m1_5b_*.test.js`（**0 fail, 0 skip**）。  
- 將新增／修改的源碼、3 份 `m1_5b_*.test.js` 及含完整原始 CLI log 與 **80/80 完整技能證據表** 的 `STATUS_REPORT_M1_5B.md` 上傳至 `Zombicide V4/Fantasy/AG_Handoff_M1_5B/`。
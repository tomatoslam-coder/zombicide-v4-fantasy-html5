# ZOMBICIDE V4 / FANTASY (BLACK PLAGUE) — 閉合工程規格藍圖 (SPEC\_LOCK\_V4\_FANTASY)

- **狀態**：LOCKED — FINAL SEALED \+ 3RD-READING AUDIT PATCHED \+ DATA\_LOCK\_VERIFIED (6 / 6 BATCHES \+ PATCH-F01\~F10, F-ADJ-01\~F-ADJ-26)  
- **已封存數據檔**：`zombicide_bp_tiles.json`、`equipment_bp.json`（71 張裝備卡）、`spawn_bp.json`（54 張喪屍卡 `#01–#54`）  
- **封存時間**：2026-12-28 12:10 (HKT)  
- **唯一權威規則來源**：`rulebook-black-plague (1).pdf`（Drive File ID: `1EML-gXzc8CPRB3Zu0CLYOEoRIi6Fxn0P`，官方第一版規則書，共 56 頁）  
- **審核與確認證明檔**：`ZOMBICIDE_V4_FANTASY_SPEC_LOCK_LOG.md`（同位於 `Zombicide V4/Fantasy` 資料夾）  
- **三讀極端環境測試報告**：`ZOMBICIDE_V4_FANTASY_SYSTEM_TEST_REPORT.md`（同位於 `Zombicide V4/Fantasy` 資料夾）  
- **不可篡改聲明（Anti-Overwrite Lock）**：本文件所有狀態節點、SSOT 變數、4-Field 規則合約、全 80 項官方技能及 `F-ADJ-01` 至 `F-ADJ-17` 裁決均已分 6 批逐項經用戶審核並明確確認鎖死。嚴禁套用現代版 Season 1 規則覆蓋黑死病規則；未經用戶明確指示，禁止任何 AI、審計員或開發代理擅自修改、簡化、替換或忽略任何條款。

---

## 一、規則優先級層級 (Rule Priority Hierarchy)

衝突時嚴格依序覆寫：

1. **Quest Special Rules**（p. 36, 38–50："They have priority over the rules listed here."）  
2. **Skill / Equipment Card Rules**（p. 51："In case of conflict with the general rules, the Skill rules have priority."）  
3. **Core Rules**（Black Plague 核心規則，p. 6–37）  
4. **Game Round Summary**（p. 56："GAME RULES OVERRIDE THIS ROUND SUMMARY RULES."）

---

## 二、主狀態機閉合循環 (Master State Loop)

```
flowchart TD
    S0["F_STATE_00_SETUP (初始化 p.6-7 / F-ADJ-01, F-ADJ-02)"] --> S1["F_STATE_01_ROUND_START (回合重置)"]
    S1 --> S2["F_STATE_02_PLAYERS_PHASE (單人全隊自由排序啟動 p.8, 19-22)"]
    S2 -->|"全體存活倖存者皆已啟動"| S3A["F_STATE_03A_ZOMBIE_ACT_1 (喪屍首輪: 全場Attack含護甲檢定後全場Move p.23-24)"]
    S3A --> S3B["F_STATE_03B_RUNNER_ACT_2 (Runner次輪啟動 p.25)"]
    S3B --> S3C["F_STATE_03C_ZOMBIE_SPAWN (順時針刷怪/Double Spawn/Necromancer逃脫檢核 p.25-30)"]
    S3C --> S4["F_STATE_04_END_PHASE (清普通噪音/免費重裝/Regeneration/End Phase勝利檢查 p.8, 34, 43, 53)"]
    S4 --> S1

    S2 -.->|"觸發中斷 (壓入 interrupt_stack)"| INT["INT_SUBROUTINES (XP升級 / 開門刷怪 / Aaahh / 護甲檢定 / Necromancer事件 / 額外啟動 / 倖存者死亡)"]
    S3A -.->|"觸發中斷"| INT
    S3B -.->|"觸發中斷"| INT
    S3C -.->|"觸發中斷"| INT
    INT -.->|"結算完畢強制彈出返回原節點"| CHK["CHECK_WIN_LOSS (全域勝負檢查 p.8, 29)"]

    S2 --> CHK
    S3A --> CHK
    S3B --> CHK
    S3C --> CHK
    S4 --> CHK
    CHK -->|"達成全Quest目標=WIN / 全滅或場上達6刷怪點有Necromancer逃脫或任務敗北=LOSS"| S99["F_STATE_99_GAME_OVER (終止迴圈)"]
    CHK -.->|"未結束: 返回原執行節點"| S2
```

### 核心狀態節點進出合約

- **F\_STATE\_00\_SETUP**（p. 6–7, `F-ADJ-01`, `F-ADJ-02`, `F-ADJ-04`, `F-ADJ-26`）：載入 Quest → 依 Quest 限制（如 Quest 4 強制 6 人，依 `F-ADJ-26`）或自選 2..6 名倖存者 → 鋪圖板、門、Vault 門與 Vault Zone、目標物與初始標記 → 分離 6 張灰背 Starting Equipment（1 Hammer, 1 Mana Blast, 1 Short Bow, 3 Short Swords）與 2 張藍背 Vault Artifacts（Inferno, Orcish Crossbow）→ 玩家手動自由分配灰背起始卡（每人至少 1 張，未分配完者洗入裝備牌庫）＋發放技能指定起始裝備 → 執行 `quest.setup_deck_overrides`（如 Quest 0 移出 Necromancer 卡；Quest 8 移出全數 Dragon Bile 與 Torch 並各置 1 張入黃 Vault；Quest 10 移出全數 4 張 Dragon Bile 置入紫 Vault）→ 洗牌（Zombie 54 張 `#01–#54`、Equipment 剩餘牌庫）→ 置起點、設 `xp = 0 (BLUE)`、`wounds = 0`、`has_escaped = false` 與起始 Blue 技能。**強制出口**：`F_STATE_01_ROUND_START`。  
- **F\_STATE\_01\_ROUND\_START**：`round_number += 1`；重置所有存活倖存者 `has_activated_this_turn = false`、基礎 AP（Blue=3 / Yellow+=4）＋技能免費行動、`searched_this_turn = false`、各 Enchantment 卡副本每回合施法標記。**強制出口**：`F_STATE_02_PLAYERS_PHASE`。  
- **F\_STATE\_02\_PLAYERS\_PHASE**：單人全隊自由決定啟動順序，逐一（one at a time）完整啟動每名存活倖存者（`HOOK-F02` / `HOOK-F03`）。**強制出口**：全體存活倖存者啟動完畢 → `F_STATE_03A_ZOMBIE_ACT_1`。  
- **F\_STATE\_03A\_ZOMBIE\_ACT\_1 → F\_STATE\_03B\_RUNNER\_ACT\_2 → F\_STATE\_03C\_ZOMBIE\_SPAWN**：嚴格串行執行全場 Attack（含 `INT_ARMOR_ROLL`）→ 全場 Move（含分裂、Necromancer 獨立逃亡 AI）→ Runner 二動 → 進入 `F_STATE_03C` 前鎖定 `spawn_queue_snapshot` 並執行順時針刷怪（含 Double Spawn 佇列累計、模型耗盡、Necromancer 進場／逃脫，詳見 `HOOK-F04`）；若 `quest.cabals_enabled == true`，於本階段結束後、進入 `F_STATE_04_END_PHASE` 前結算相距 Range 0–1 之 Necromancer 黑暗儀式逃脫並立即觸發 `CHECK_WIN_LOSS`（p. 31）。**強制出口**：`F_STATE_04_END_PHASE`。  
- **F\_STATE\_04\_END\_PHASE**：清除全地圖 `zone.noise_tokens` 歸還 18 枚實體噪音池（`loud_zone_id` 仍存續）；所有需重裝武器自動免費重裝（`is_loaded = true`）；結算 `Regeneration`（存活者清零 Wounds）；檢查任務 End Phase 勝利條件（如 Quest 4）。**強制出口**：`F_STATE_01_ROUND_START`。  
- **F\_STATE\_99\_GAME\_OVER**：全域終止態（`WIN` \= 達成全 Quest Objectives；`LOSS` \= `count(survivors where is_alive == true) == 0`、或場上 Spawn Token 總數達 6 時有 Necromancer 逃脫、或任務特規敗北，如 Quest 4 `fail_on_any_survivor_death == true` 時任一初始倖存者陣亡）。  
- **7 大中斷子節點（`interrupt_stack` LIFO 強制返回並經 `CHECK_WIN_LOSS`）**：  
  1. `INT_XP_LEVEL_UP`（7 / 19 / 43 即時升級，p. 16, 51）  
  2. `INT_BUILDING_SPAWN`（首次開普通建築門室內全房刷怪，含 Double Spawn，p. 20）  
  3. `INT_AAAHH_SPAWN`（搜索抽中 `Aaahh!!` 放置 1 Walker，p. 4, 19）  
  4. `INT_ARMOR_ROLL`（喪屍攻擊或友軍誤傷時觸發護甲／盾牌擲骰檢定；Abomination 與 Dragon Fire 跳過，p. 23, 34–35）  
  5. `INT_NECROMANCER_EVENT`（進場加點＋即時刷怪／再抽觸發全場 Necromancer 額外啟動／擊殺任拆 1 刷怪點／逃脫轉標準紅點與 6 點即敗檢核，p. 29–30）  
  6. `INT_EXTRA_ACTIVATION`（Extra Activation 卡或刷怪／開門模型耗盡觸發，允許連續發生；分裂缺模型不觸發，p. 24, 26, 28）  
  7. `INT_SURVIVOR_DEATH`（`wounds >= 3` 立即移除模型、棄置全部裝備、重算 `team_max_danger_level`，p. 16, 23）

---

## 三、核心 SSOT 變數表 (Single Source of Truth)

| 變數名稱 (`snake_case`) | 類型 / 定義域 | 初始值與重置時機 | 規則來源 / Hook |
| :---- | :---- | :---- | :---- |
| `round_number` | `int (>= 1)` | 初始 `0`；進 `F_STATE_01` 時 `+1` | F-CORE |
| `current_phase` | `enum` | 初始 `SETUP`；隨狀態機轉移更新 | F-CORE |
| `first_player_index` | `int (固定 0)` | 單人全隊模式鎖定 `0` | `F-ADJ-01` |
| `survivor_count` | `int (2..6)` | 開局玩家自選 2–6 人 | `F-ADJ-01` |
| `necromancer_spawn_loss_limit` | `int (固定 6)` | 2–6 人局鎖定為 `6` | p. 29, 37 / `F-ADJ-01` |
| `active_survivor_id` | `string | null` | 角色啟動時指派，結束清空 | F-CORE / HOOK-F02 |
| `interrupt_stack` | `array<InterruptFrame>` | 初始 `[]`；LIFO 強制返回 | F-CORE |
| `team_max_danger_level` | `enum (BLUE/YELLOW/ORANGE/RED)` | 動態取 `is_in_play == true`（存活且未撤離）之倖存者最高值（最高者陣亡或撤離即時回落） | p. 16, 25 / PATCH-F01 |
| `miniature_pool` | `map<type, int>` | `{walker: 35, fatty: 14, runner: 14, abomination: 1, necromancer: 1}` | p. 3 / `F-ADJ-04` |
| `noise_token_pool_max` | `int (固定 18)` | 剩餘 \= `18 - sum(zone.noise_tokens)`；達 0 不新增 | p. 4, 15 / `F-ADJ-04` |
| `dragon_bile_token_pool_max` | `int (固定 4)` | 全在場再放時由玩家選擇移動既有 1 枚 | p. 4, 35 / `F-ADJ-04` |
| `zombie_deck / zombie_discard` | `array<card_id>` | 54 張（`#01–#54`）洗牌；抽空即時重洗 | p. 4, 20, 25 |
| `equipment_deck / equipment_discard` | `array<card_id>` | 71 張（扣除已派灰背起始卡與藍背 Vault 卡）；重洗包含灰背卡、排除藍背 Vault 卡 | p. 4, 6, 19 |
| `pending_next_zone_draws` | `int (預設 0)` | 刷怪或開門每抽 1 張 Double Spawn 令下一格抽卡額度 `+2`（2, 4, 6...），進格鎖定快照並歸 0，尾格／單房回繞首格 | p. 26–27 / PATCH-F04 |
| `active_spawn_tokens` | `array<SpawnToken>` | 含 `token_id`, `zone_id`, `color`, `is_active`, `is_necromancer_token`, `clockwise_order`；同格多枚獨立結算 | p. 25–26, 29 / `F-ADJ-14` |
| `survivor.xp / danger_level` | `int / enum` | 初始 `0 (BLUE)`；7/19/43 升級；`>43` 溢出不重計 | p. 16 / `F-ADJ-12` |
| `survivor.wounds / is_alive` | `int (0..3) / bool` | 初始 `0 / true`；達 `3` 觸發 `INT_SURVIVOR_DEATH`（不佔裝備格） | p. 6, 23 |
| `survivor.hand_slots` | `array (上限 2)` | 僅容納 `HAND` 標記卡 | p. 17 |
| `survivor.body_slot` | `card | null (上限 1)` | 容納 `BODY` 標記護甲 OR 角色專屬 `body_special_equipment`（視同手持） | p. 17, 32 / `F-ADJ-09` |
| `survivor.backpack_slots` | `array (上限 5)` | 容納任意卡；`HAND/BODY` 卡在內不生效，`BACKPACK` 卡在內常駐生效 | p. 17 |
| `survivor.rotten_active` | `bool` | 具 `Rotten` 技能者回合無戰鬥與噪音時啟用；不計噪音且喪屍無視 | p. 54 |
| `zone` | `struct` | `zone_id`, `zone_type (STREET/BUILDING/VAULT)`, `building_id`, `vault_color`, `noise_tokens`, `has_dragon_bile`, `vault_artifacts` | p. 9, 35–37 / HOOK-F01 |
| `edge` | `struct` | `from`, `to`, `direction ∈ {N,S,E,W}`, `edge_type (OPEN/DOOR/VAULT_DOOR/WALL)`, `is_open`, `color_lock`, `blocks_los` | p. 10–11, 36 / `F-ADJ-05` |
| `quest.ultrared_enabled` | `bool` | 預設 `false`；僅個別指定任務開啟 | `F-ADJ-12` |
| `quest.cabals_enabled` | `bool` | 預設 `false`；預留 Necromancer Cabals 擴充規則 | p. 31 / `F-ADJ-13` |

| `survivor.has_escaped / is_in_play` | `bool / bool` | 初始 `false / true`；經 Exit Zone 撤離設 `has_escaped = true`、`zone_id = null`（`is_in_play = is_alive && !has_escaped`） | p. 38, 44–46 / PATCH-F01 |
| :---- | :---- | :---- | :---- |
| `loud_zone_id / loud_owner_survivor_id` | `string | null` | 初始 `null`；施放 Loud 覆寫為全圖最高噪音（多人取最後者），跨 End Phase 存續直至施放者下回合開始清空 | p. 53 / PATCH-F06B |
| `survivor.tough_used_this_phase` | `bool` | 進 `F_STATE_03A` 重置為 `false` | p. 54 / PATCH-F06B |
| `survivor.combat_or_noise_this_turn` | `bool` | 角色回合重置 `false`；執行 Melee/Ranged/Magic 或製噪即設 `true` 並清 `rotten_active`；回合末為 `false` 且具 Rotten 則啟用 `rotten_active` | p. 54 / PATCH-F06B |
| `survivor.killed_zombie_this_round` | `bool` | 進 `F_STATE_01` 重置 `false`，供 Hold your nose 判定 | p. 52 / PATCH-F06B |
| `survivor.once_per_turn_used` | `set<skill_id>` | 角色回合重置，追蹤每回合限 1 次技能（Born leader, Destiny, Hold your nose, Jump, Lifesaver, Loud, Shove, Sprint, Taunt） | p. 52–54 / PATCH-F06B |

---

## 四、已鎖定裁決總表 (Locked Adjudications: F-ADJ-01 至 F-ADJ-17)

| ID | 主題 | 鎖定規格 | 影響範圍 |
| :---- | :---- | :---- | :---- |
| `F-ADJ-01` | 單人全隊模式與人數 | 鎖死全單人全隊模式（不設多人 First Player 輪換），開局由玩家選 2–6 名倖存者；Necromancer 逃脫敗北之 Spawn Token 上限固定為 6。 | F-CORE |
| `F-ADJ-02` | 開局 6 張灰背起始裝備分配 | 開局 6 張灰背起始卡（1 Hammer, 1 Mana Blast, 1 Short Bow, 3 Short Swords）由玩家手動自由分配（每人至少 1 張）；選少於 6 人時，剩餘未派發之灰背起始卡洗入裝備牌庫。 | `F_STATE_00_SETUP`, HOOK-F02 |
| `F-ADJ-03` | 黑死病 4 類玩家手動決策中斷 | 同區傷口分配與護甲／盾牌選擇（p. 23）、Abomination/Necromancer 等長路徑方向（p. 24, 29）、分裂缺模型補怪與方向分配（p. 24）、擊殺 Necromancer 後選擇移除哪個 Spawn Zone（p. 30）全面保留為 `PENDING_INPUT` 暫停中斷由玩家手動操作。 | HOOK-F04, `INT_ARMOR_ROLL`, `INT_NECROMANCER_EVENT` |
| `F-ADJ-04` | 基礎盒實體配件 1:1 硬上限 | 嚴格 1:1 保留黑死病實體上限：喪屍池 `{walker: 35, fatty: 14, runner: 14, abomination: 1, necromancer: 1}`、Noise Token 硬上限 18 枚（達上限不新增）、Dragon Bile 標記硬上限 4 枚（全在場再放須移動既有 1 枚）。 | SSOT, HOOK-F01, HOOK-F03, HOOK-F04 |
| `F-ADJ-05` | 直線 LOS 方位圖與 Vault 零視線邊屬性 | 地圖 JSON 每條普通通道標記固定 `N/S/E/W` 方位（街道 LOS 鎖死單向直推不轉彎不斜看）；`VAULT_DOOR` 邊強制 `blocks_los = true`（開門後僅開放移動與尋路，永不穿透視線）。 | `NODE_FH1_01`, `NODE_FH1_02`, HOOK-F03, HOOK-F04 |
| `F-ADJ-06` | Vault 區噪音與喪屍尋路連通 | Vault 區正常參與全地圖噪音比較（`total_noise`）與喪屍 BFS 最短路徑計算（跨開門步數 \= 1），僅因零視線而無法隔門觸發視線偵測。 | `NODE_FH1_03`, `NODE_FH1_04`, HOOK-F04 |
| `F-ADJ-07` | 擲骰開門失敗噪音規則 | 不論擲骰破門成功或失敗，只要執行擲骰開門行動即於所在格產生 1 枚 Noise Token（受 18 枚實體池硬上限約束）。 | `NODE_FH2_03`, `NODE_FH1_04` |
| `F-ADJ-08` | 拿取 Vault Artifact 無喪屍限制 | 身處 Vault 內即使同格有喪屍，仍可花 1 AP 拿取 Vault Artifact（非 Search 行動，可同回合多次拿取）。 | `NODE_FH2_07` |
| `F-ADJ-09` | Three Hands 最多 2 張生效鎖定 | 因 Body 專屬裝備或 `Spellbook` 同時有 `>= 3` 張視同手持卡時，每次行動或檢定前由玩家從中任選最多 2 張生效，嚴禁同時觸發 3 張。 | `NODE_FH2_00`, HOOK-F03, `INT_ARMOR_ROLL` |
| `F-ADJ-10` | Dragon Bile / Torch 消耗、LOS 與自燒 | 放置 Dragon Bile 與投擲 Torch 點燃各自消耗 1 AP、目標格須於 LOS 內（Range 0–1）；若在 Range 0 自格點燃 Dragon Fire，連投擲火把者本人亦一併燒死（0 噪音、無視護甲）。 | `NODE_FH3_04` |
| `F-ADJ-11` | Orcish Crossbow 複合裝彈邊界 | Orcish Crossbow 射擊後設 `is_loaded = false` 僅鎖定其 Ranged Action，未重裝時仍可正常執行 Melee Action。 | `NODE_FH3_01`, `NODE_FH2_07` |
| `F-ADJ-12` | 43 XP 溢出與 Ultrared 開關 | 超過 43 XP 後溢出不重計（維持 RED）；預留 `quest.ultrared_enabled` 布林開關（預設 `false`，僅個別指定任務開啟）。 | `NODE_FH3_05`, HOOK-F06 |
| `F-ADJ-13` | Necromancer Cabals 擴充開關 | 底層預留 `quest.cabals_enabled` 布林開關（預設 `false`）；常規任務嚴格按基礎盒單一 Necromancer 模型規則運行。 | `NODE_FH4_05`, HOOK-F06 |
| `F-ADJ-14` | 同格多枚 Spawn Token 獨立結算 | 單一 Zone 內疊放 2 枚以上 Spawn Token 時（如 Quest 9 或 Necromancer 進場），每枚均為獨立刷怪節點，按順時針清單順序逐枚分別抽卡結算。 | `NODE_FH4_04`, `NODE_FH4_05` |
| `F-ADJ-15` | Slippery 進入有怪格仍強制停步 | 嚴格依黑死病規則書 p. 19 與 p. 54 原文：`Slippery` 僅豁免「離開有喪屍格的額外 AP 消耗」，進入含喪屍之 Zone 時仍強制終止該次 Move Action（不延續現代版 `ADJ-17`）。 | HOOK-F05, `NODE_FH2_01` |
| `F-ADJ-16` | Born leader 與 Zombie link 時序 | `Born leader` 僅對本回合尚未啟動之隊友於其下一次啟動生效，若贈予本回合已啟動完畢者則作廢；`Zombie link` 僅於從 Zombie Deck 抽中「Extra Activation 卡」時觸發（先於額外啟動喪屍插隊行動），模型耗盡觸發之額外啟動不觸發 `Zombie link`。 | HOOK-F05, HOOK-F04 |
| `F-ADJ-17` | 自訂倖存者擴充欄位與正式封存 | 於 HOOK-F06 `fantasy_survivors.json` 開放自訂倖存者欄位（`body_special_equipment`, `is_custom`, `custom_slot_id`, `portrait_asset`, `sprite_asset`, `starting_equipment_override`, `bio_notes`，預留 `custom_fantasy_01` 至 `custom_fantasy_04` 範本槽位），並於 `Zombicide V4/Fantasy` 正式封存本藍圖與鎖定證明檔。 | HOOK-F06, 專案治理 |

| `F-ADJ-18` | Necromancer 逃脫點同格有人優先序 | Escape 優先於 Attack：Necromancer 於逃脫 Spawn Zone 啟動時（含全場 Spawn Token 集中同格），即使同格有倖存者亦即刻逃離版面（不攻擊），將其進場點翻為標準紅點並即刻檢查 6 點敗北（p. 30）。 | `NODE_FH4_05` |
| :---- | :---- | :---- | :---- |
| `F-ADJ-19` | Necromancer 逃脫目標限已啟用刷怪點 | 僅限 `is_active == true` 之 Spawn Zone 才可作為 Necromancer 逃脫目標，未啟用之藍／綠色 Spawn Zone 在觸發前不屬合法逃脫點。 | `NODE_FH4_05` |
| `F-ADJ-20` | 撤離任務前置順序鎖定 | 凡 Quest 規定先完成前置目標再撤離者（如 Quest 7，p. 46），必須待前置目標全數達成後才解鎖 `NODE_FH2_08` 撤離動作。 | `NODE_FH2_08`, HOOK-F06 |
| `F-ADJ-21` | Roll 6 爆骰採修正後結果達 6 | 同時具 `+1 to dice roll` 與 `Roll 6: +1 die` 時，修正後結果達 6（自然 5+1=6，上限鎖 6）可觸發追加 1 骰（p. 51, 53）。 | HOOK-F05, HOOK-F03 |
| `F-ADJ-22` | Barbarian / Iron rain / Mana rain 雙持與匕首算法 | 以目標格喪屍總數取代所使用武器（含雙持合計）之基礎總骰數（絕不 ×2），其後仍正常疊加技能加骰（`+1 die`, `Frenzy`）與匕首裝備互加骰。 | HOOK-F05, HOOK-F03 |
| `F-ADJ-23` | Rotten 與 Dragon Fire 互動 | 依 p. 54 字面：放置 Dragon Bile 與投擲 Torch 點燃 Dragon Fire 不屬 Melee/Ranged/Magic 行動且為 0 噪音，不會失去 Rotten 標記，亦不阻礙回合末獲得 Rotten。 | HOOK-F05, `NODE_FH3_04` |
| `F-ADJ-24` | Destiny 可棄置 Aaahh\!\! 避免刷怪 | Aaahh\!\! 屬搜索抽出之裝備卡，具 Destiny 技能者可於揭露當下直接忽略棄置並重抽 1 張，不觸發 `INT_AAAHH_SPAWN`（p. 52）。 | `NODE_FH2_02`, HOOK-F05 |
| `F-ADJ-25` | Aaahh\!\! 遇 Walker 池空觸發額外啟動 | 搜索抽中 Aaahh\!\! 時若 `miniature_pool.walker == 0`，觸發全場 Walker 執行 1 次 `INT_EXTRA_ACTIVATION`（依 `F-ADJ-16` 不觸發 `Zombie link`）。 | `NODE_FH2_02`, HOOK-F04 |
| `F-ADJ-26` | Quest Special Rules 絕對優先全域原則 | 任何任務特殊限制（含 Quest 4 限定 6 名倖存者開局且任一人陣亡即敗、裝備預置移出、目標順序等）一律優先於核心規則與 F-ADJ 預設（如 `F-ADJ-01` 之 2–6 人自選）；往後相關衝突一律先依照 Quest 規則執行。 | 全域, `F_STATE_00_SETUP`, HOOK-F06 |

---

## 五、模組化 Hook 註冊表與核心規則合約 (All LOCKED)

### HOOK-F01：空間拓撲、視線、移動連通性與噪音 (LOCKED, p. 9–11, 15, 36\)

- **`NODE_FH1_01`（Zone 拓撲）**：Street 由線性標記、版塊邊緣與建築牆界定；Building 由實心牆分隔；Vault Zone 屬建築類別但不可 Search、揭露不刷怪，並經同色 Vault 門雙向連通。  
- **`NODE_FH1_02`（LOS）**：依 `F-ADJ-05` 單一 `N/S/E/W` 方向直推；街道無限格直至牆壁或版邊、室內限 1 格且須有開口、街屋互望限穿透 1 格；`VAULT_DOOR` 邊永遠 `blocks_los = true`（無論開關皆零視線）。  
- **`NODE_FH1_03`（連通性）**：嚴禁對角線移動；街道無阻、街屋進出必經已開之門或開口；已開啟之 Vault 門允許倖存者與喪屍雙向通行（跨門距離 \= 1，依 `F-ADJ-06`）。  
- **`NODE_FH1_04`（噪音）**：單行動至多 1 枚（雙持亦 1 枚）、留在原地、受 `F-ADJ-04` 18 枚實體池硬上限約束；Dragon Fire 為靜音（0 噪音）；存活且 `rotten_active == false` 之倖存者本身計 1 噪音（不耗池）；`total_noise = noise_tokens + count(alive_non_rotten_survivors)`；End Phase 清除全場 Noise Token。

### HOOK-F02：8 格 Dashboard 與玩家階段行動合約 (LOCKED, p. 12–17, 19–22, 32, 36–37)

- **`NODE_FH2_00`（8 格 Dashboard）**：2 Hands \+ 1 Body \+ 5 Backpack；隨時免費棄置任意裝備；Body 槽可裝 `BODY` 標記護甲或角色專屬武器（視同手持）；遇 `Three Hands` 或 `Spellbook` 依 `F-ADJ-09` 每次行動／檢定前任選最多 2 張生效。  
- **`NODE_FH2_01`（MOVE）**：1 AP \+ 同區每隻喪屍 \+1 AP；進入有喪屍格強制終止該次 Move Action（即使持有 `Slippery` 或多格移動技能，依 p. 19, 54 及 `F-ADJ-15`）。  
- **`NODE_FH2_02`（SEARCH）**：僅普通建築無喪屍、每人每回合限 1 次（含免費搜索）、不可搜 Vault；裝備牌庫與棄牌堆同時為空時安全回傳 0 張卡不無限重洗；Search: \+1 card 多抽卡遇首張 Aaahh\!\! 不中斷剩餘抽牌且仍享免費整理；Destiny 可棄 Aaahh\!\!（`F-ADJ-24`）；搜索後免費整理背包；重洗牌庫包含灰背起始卡、排除藍背 Vault 卡；抽中 `Aaahh!!` 觸發 `INT_AAAHH_SPAWN`（若 `miniature_pool.walker == 0` 則觸發全場 Walker 執行 1 次 `INT_EXTRA_ACTIVATION`，依 `F-ADJ-25`）。  
- **`NODE_FH2_03`（OPEN A DOOR）**：免骰開門（依武器噪音屬性）或擲骰開門（僅用武器原始 Dice 與 Accuracy，非 Melee Action，不吃雙持、技能或匕首加成，不論成敗皆生 1 噪音依 `F-ADJ-07`）；首次開啟普通建築門觸發 `INT_BUILDING_SPAWN`；Vault 內不刷怪，但由 Vault 內開未揭露普通建築門會刷怪；重鎖再開不重刷。  
- **`NODE_FH2_04`（REORGANIZE / TRADE）**：1 AP 自整＋與同格至多 1 名隊友任意交換（可無償贈送），對方免費自整。  
- **`NODE_FH2_05`（COMBAT ACTIONS）**：Melee / Ranged / Magic 委派至 `HOOK-F03`。  
- **`NODE_FH2_06`（ENCHANTMENT ACTION）**：手持非戰鬥法術、LOS 內目標（可選自身）、每角色每副本每回合限 1 次，交易予他角後於他角回合可再施。  
- **`NODE_FH2_07`（TAKE\_VAULT\_ITEM / OBJECTIVE / MAKE NOISE / DO NOTHING / RELOAD）**：拿取 Vault 內物品（含藍背 Vault Artifact 及 Quest 8/10 預置於 Vault 之 Dragon Bile / Torch）耗 1 AP、非 Search 行動且無喪屍限制（`F-ADJ-08`）；Reload 耗 1 AP（雙持同名重裝武器 1 AP 全重裝；End Phase 免費全重裝；交給隊友維持未裝彈狀態）；Do Nothing 放棄剩餘 AP 結束該角色啟動。  
- **`NODE_FH2_08`（EXIT\_ZONE\_ESCAPE，PATCH-F01）**：角色回合末位於無喪屍之 Exit Zone 且滿足前置目標（`F-ADJ-20`）時，可耗 0 AP 撤離（`has_escaped = true, zone_id = null`），重算 `team_max_danger_level` 並觸發 `CHECK_WIN_LOSS`。

### HOOK-F03：戰鬥系統、龍火與 XP 升級 (LOCKED, p. 14, 16, 18, 32–35)

- **`NODE_FH3_01`（擲骰、雙持、匕首與傷害門檻）**：同名具 `DUAL` 標記武器／法術雙持 1 AP 同發（遠程／魔法須指同格）；匕首互加 \+1 骰（雙匕首合計 4 骰）；單命中僅殺單目標、溢出浪費；傷害門檻：Walker / Runner / Necromancer \= 1（1 XP）、Fatty \= 2（1 XP）、Abomination \= 3 或 Dragon Fire（5 XP）；Orcish Crossbow 未重裝僅鎖 Ranged、不鎖 Melee（`F-ADJ-11`）。  
- **`NODE_FH3_02`（MELEE）**：`max_range == 0`，自由分配命中，失手絕不造成友軍誤傷。  
- **`NODE_FH3_03`（RANGED / MAGIC）**：Combat Spells 完全沿用 Ranged 規則（Range 0 仍屬 Ranged/Magic）；忽略途經格單位；強制優先序：`1. Walker → 2. Fatty / Abomination（射手自選）→ 3. Runner → 4. Necromancer`（同優先層多目標由玩家選）；**肉盾擋彈牆硬不變量（PATCH-F03）**：僅當當前優先層所有喪屍皆已消滅，剩餘命中才可進入下一優先層；若當前層尚存因傷害不足而殺不死之目標，剩餘命中強制全數浪費吸收於該層，嚴禁跳層命中（Marksman 或 Range 0 Point-blank 除外）；**新版友軍誤傷**：僅 Miss 擊中目標格內其他存活倖存者（絕不傷自身），允許 1 對 1 護甲檢定，未擋每發造成 `weapon.damage` 點傷口，誤殺無 XP。  
- **`NODE_FH3_04`（DRAGON FIRE）**：棄手持 Dragon Bile（1 AP, LOS, Range 0–1）置龍膽池（達 4 枚上限須移既有 1 枚，`F-ADJ-04`）→ 棄手持 Torch（1 AP, LOS, Range 0–1）點燃；0 噪音、無視護甲／傷害門檻／剩餘血量全滅該格所有 Actor（Range 0 自燒亦死，`F-ADJ-10`），移除龍膽池，XP 歸投擲火把者。  
- **`NODE_FH3_05`（INT\_XP\_LEVEL\_UP）**：7 (Yellow, \+1 AP 即時可用) / 19 (Orange, 2 選 1\) / 43 (Red, 3 選 1)，技能即時生效；`>43` 溢出不重計，預留 `quest.ultrared_enabled`（預設 `false`，`F-ADJ-12`）；擊殺歸還 `miniature_pool`。

### HOOK-F04：喪屍階段 AI、護甲檢定、Double Spawn 與 Necromancer (LOCKED, p. 18, 23–31)

- **`NODE_FH4_01`（Attack Pass & `INT_ARMOR_ROLL`，PATCH-F02 雙模式合約）**：全場先結算同區攻擊（Feeding Frenzy 全體出擊），免骰必中 1 傷；同區玩家自由分配傷口（`F-ADJ-03`）；`INT_ARMOR_ROLL` 強制傳入 `source_type (ZOMBIE_ATTACK / FRIENDLY_FIRE)`、`hit_count`、`damage_per_hit`（1 或 `weapon.damage`）、`ignores_armor`；一律按 `hit_count` 擲骰（1 對 1 抵消命中），未擋命中乘以 `damage_per_hit` 計入傷口；Body 護甲每命中擲 1 骰（`>= armor_value` 擋 1 命中）；手持盾牌於無甲時提供護甲擲骰、有甲時提供 1 次全骰重擲或改用盾牌較優護甲值（不重擲）；Abomination 與 Dragon Fire 無視護甲；`wounds >= 3` 觸發 `INT_SURVIVOR_DEATH`。  
- **`NODE_FH4_02`（Move & Split Pass，PATCH-F07 前置守衛）**：視線優先（多格可見選 `total_noise` 最高，無視距離）；若無可視非 Rotten 倖存者，優先取 `loud_zone_id` 為全圖最高噪音格；若 `loud_zone_id == null` 且全地圖 `max(total_noise) == 0`，喪屍原地不動不分裂；有路徑時無開路假設開門尋路但撞關門停步；等長路徑或同噪音目標均分並補模型；Abomination 與 Necromancer 永不分裂（`F-ADJ-03` 手動選路）；**分裂缺模型時不觸發 Extra Activation**，由玩家分配最後補怪與不均等方向（p. 24, `F-ADJ-03`）。  
- **`NODE_FH4_03`（Runner Act 2）**：首輪全場 Attack \+ Move 完畢後，全體存活 Runner 再行一次 Attack 或 Move。  
- **`NODE_FH4_04`（Spawn / Double Spawn / 耗盡，PATCH-F04 計數佇列）**：依順時針順序逐枚結算所有啟用中之 Spawn Token（同格多枚獨立結算，`F-ADJ-14`），色點須觸發任務事件才啟用；進格鎖定抽卡額度並歸 0；先結算非 Double Spawn 卡再結算 Double Spawn 卡，每張 Double Spawn 令 `pending_next_zone_draws += 2`；尾格或單房建築回繞首格直至歸 0；Necromancer 進場即時補抽撞 Double Spawn 亦計入 `pending_next_zone_draws += 2` 而不中斷本格餘牌；依 `team_max_danger_level` 讀行；Extra Activation 於 Blue 無效；**刷怪／開門模型耗盡**：放置剩餘模型後，該類全場喪屍立即觸發 `INT_EXTRA_ACTIVATION`（允許連續發生）。  
- **`NODE_FH4_05`（`INT_NECROMANCER_EVENT`，PATCH-F05 完整分支）**：① 進入 `F_STATE_03C` 先固定 `spawn_queue_snapshot`，新進場 Necromancer Spawn Token 本回合不重刷；② 模型池 \> 0 進場加點並補抽 1 卡，池 \== 0 不加點不補抽直接觸發全場 Necromancer 額外啟動；③ 僅 `is_active == true` 之 Spawn Zone 為逃脫目標（`F-ADJ-19`）；④ 啟動時若身處逃脫 Spawn Zone（含全場 Spawn Token 集中同格），Escape 優先於 Attack，即使同格有人亦即刻逃離版面（`F-ADJ-18`），並將其進場標記翻為標準紅點（**場上總 Spawn Token 數達 6 時若有 Necromancer 逃脫立即敗北**）；非逃脫點啟動時同格有倖存者則攻擊，否則逃往最近非進場點；擊殺 Necromancer 由玩家任選移除場上 1 個 Spawn Zone（含其自身點，若其點尚留則翻為標準紅點，`F-ADJ-03`）；⑤ Cabals 黑暗儀式逃脫移至 `F_STATE_03C` 結束後、`F_STATE_04` 之前並即刻檢查勝負（預留 `quest.cabals_enabled` 預設 `false`，`F-ADJ-13`）。

### HOOK-F05：黑死病全 80 項官方技能覆寫合約 (LOCKED, p. 51–54)

全部優先於核心規則且取得即時生效（實測核對規則書 p. 51–54 完整 80 項條目，零重疊零遺漏）：

1. **行動與移動（26 項）**：`+1 Action`、`+1 free Combat Action`、`+1 free Enchantment Action`、`+1 free Magic Action`、`+1 free Melee Action`、`+1 free Move Action`、`+1 free Ranged Action`、`+1 free Search Action`、`Spellcaster`、`+1 Zone per Move`、`2 Zones per Move Action`、`Blitz`、`Bloodlust: Combat`、`Bloodlust: Magic`、`Bloodlust: Melee`、`Bloodlust: Ranged`、`Born leader`（`F-ADJ-16`）、`Break-in`、`Charge`、`Hit & run`、`Jump`、`Lock it down`、`Slippery`（`F-ADJ-15`）、`Sprint`、`Tactician`、`Zombie link`（`F-ADJ-16`）。  
2. **戰鬥、法術與重擲（37 項）**：`+1 Damage: [Type]`、`+1 Damage with [Equipment]`、`+1 to dice roll: Combat`、`+1 to dice roll: Magic`、`+1 to dice roll: Melee`、`+1 to dice roll: Ranged`、`+1 die: Combat`、`+1 die: Magic`、`+1 die: Melee`、`+1 die: Ranged`、`+1 max Range`、`Ambidextrous`、`Barbarian`、`Collector: [Zombie type]`、`Free reload`、`Frenzy: Combat`、`Frenzy: Magic`、`Frenzy: Melee`、`Frenzy: Ranged`、`Iron rain`、`Lucky`、`Mana rain`、`Marksman`、`Point-blank`、`Reaper: Combat`、`Reaper: Magic`、`Reaper: Melee`、`Reaper: Ranged`、`Roll 6: +1 die Combat`、`Roll 6: +1 die Magic`、`Roll 6: +1 die Melee`、`Roll 6: +1 die Ranged`、`Spellbook`（`F-ADJ-09`）、`Steady hand`、`Super strength`、`Swordmaster`、`Trick shot`。  
3. **搜索與裝備（6 項）**：`Destiny`、`Hold your nose`、`Matching set!`、`Scavenger`、`Search: +1 card`、`Starts with a [Equipment]`。  
4. **防禦、治療、支援與喪屍互動（11 項）**：`Ironclad: [Zombie type]`、`Iron hide`、`Is that all you've got?`、`Lifesaver`、`Loud`、`Low profile`、`Regeneration`、`Rotten`、`Shove`、`Taunt`、`Tough`。  
5. **兩大強制結算管線與特殊互動（PATCH-F06A / PATCH-F06B）**：  
   1. **1\. 戰鬥擲骰與爆骰／重擲管線**：鎖生效卡 → 基礎骰／替換技（Barbarian/Iron rain/Mana rain 以怪數取代基礎總骰絕不 ×2，`F-ADJ-22`）→ 加骰（+1 die, Frenzy）與匕首裝備互加骰 → 重擲（Ambidextrous/Lucky/Plenty）須先於爆骰結算 → \+1 點數與 `Roll 6: +1 die` 連鎖爆骰（修正後達 6 即追加 1 骰，`F-ADJ-21`）→ 優先序結算與 Reaper/Collector 效果。  
   2. **2\. 受創減傷 4 層管線**：Dragon Fire 跳過全管線；第 1 層 Ironclad/Low profile 豁免 → 第 2 層 Tough 每階段首傷抵消（可擋 Abomination 3 傷攻擊中之 1 傷）→ 第 3 層 `INT_ARMOR_ROLL` 護甲檢定（Abomination 跳過，Iron hide \+ Shield \+ Lucky 正常疊加）→ 第 4 層 Is that all you've got? 棄裝備抵消剩餘傷口。  
   3. **3\. 關鍵特殊技能互動**：Rotten 離格仍須付額外 AP、Dragon Fire 為 0 噪音不破 Rotten（`F-ADJ-23`）；Loud 噪音跨 End Phase 存續至下回合開始；Lifesaver 不可跨開關之 Vault 門 vs Shove 可推入或推出已開之 Vault 門；Taunt 令目標格 Runner 仍正常執行 2 次行動且覆寫 Necromancer 逃亡 AI；Hold your nose / Scavenger 允許搜街道與 Vault 但該格仍須無怪。

### HOOK-F06：純數據層 JSON Schema (LOCKED, 含 `F-ADJ-17` 自訂倖存者擴充槽)

#### 1\. `fantasy_survivors.json`（含官方 6 人 Ann, Baldric, Clovis, Nelly, Samson, Silas＋自訂擴充槽）

```json
{
  "survivors": [
    {
      "id": "custom_fantasy_01",
      "name": "",
      "is_custom": true,
      "custom_slot_id": "FANTASY_SLOT_01",
      "portrait_asset": null,
      "sprite_asset": null,
      "body_special_equipment": null,
      "starting_equipment_override": [],
      "skills": {
        "blue": "",
        "yellow": "+1 Action",
        "orange": ["", ""],
        "red": ["", "", ""]
      },
      "bio_notes": ""
    }
  ]
}
```

*(預留 `custom_fantasy_01` 至 `custom_fantasy_04` 四組自訂範本槽位，引擎動態讀取 `fantasy_survivors.json` 陣列，新增角色無需改動核心邏輯。)*

#### 2\. `fantasy_equipment_cards.json`（71 張裝備卡，p. 4, 12–17）

- 欄位：`id`, `name`, `deck_count`, `card_back (STANDARD/STARTING_GREY/VAULT_BLUE)`, `slot_type (HAND/BODY/BACKPACK)`, `categories (MELEE/RANGED/MAGIC/ENCHANTMENT/ARMOR/SHIELD/CONSUMABLE/SUPPORT)`, `danger_gems (BLUE/YELLOW/ORANGE/RED)`, `can_open_door`, `open_door_requires_roll`, `open_door_noisy`, `attack_noisy`, `range_min`, `range_max`, `dice`, `accuracy`, `damage`, `is_dual`, `requires_reload`, `armor_value`, `once_per_turn`, `special_effect_hook`。［**`DATA_LOCK_VERIFIED — 2026-12-28 用戶核對實體卡圖檔確認鎖定，已完整寫入 equipment_bp.json`**］  
  1. `Healing`（×1，Hand，有聲）："ENCHANTMENT. Once per Turn. The targeted Survivor recovers 1 Wound (up to his starting total). Healing can't be used to resurrect a Survivor."  
  2. `Invisibility`（×1，Hand，有聲）："ENCHANTMENT. Once per Turn. The targeted Survivor benefits of the Rotten Skill's effects until the end of Game Round. If he Attacks or makes Noise, the Enchantment is cancelled."  
  3. `Repulse`（×1，Hand，有聲）："ENCHANTMENT. Once per Turn. Select a target Zone the Survivor can see, then a destination Zone at Range 1 from it, sharing an open path, and 1 Zone farther from the Survivor. Zombies standing in the target Zone are pushed to the destination Zone."  
  4. `Speed`（×1，Hand，有聲）："ENCHANTMENT. Once per Turn. Select a Survivor in a Zone without Zombies. He may immediately perform a free Move Action of up to 2 Zones."  
  5. `Torch`（×4，Hand，靜音）："Draw two cards when Searching." \+ "Spend an Action, discard the Torch from Hand and select a Dragon Bile token at Range 0-1: Resolve a Dragon Fire."  
  6. `Apples` / `Salted Meat` / `Water`（各 ×2，共 6 張，Backpack）："Discard this card: gain 1 experience point."  
  7. `Plenty Of Arrows`（×3，Backpack）："You may re-roll all Ranged Attacks once with weapons with the Arrows keyword. The new result takes the place of the previous one."  
  8. `Plenty Of Bolts`（×3，Backpack）："You may re-roll all Ranged Attacks once with weapons with the Bolts keyword. The new result takes the place of the previous one."

#### 3\. `fantasy_zombie_cards.json`（54 張喪屍卡 `#01–#54`，p. 4, 25–30）

- 欄位：`card_id (1..54)`, `card_type (SPAWN/EXTRA_ACTIVATION/DOUBLE_SPAWN/NECROMANCER)`, `tiers {BLUE, YELLOW, ORANGE, RED}`。

#### 4\. `fantasy_quests.json`（Quest 0–10，p. 38–50）

- 欄位：`quest_id (00..10)`, `title`, `tiles`, `zones [zone_id, zone_type, building_id, vault_color, vault_artifacts, initial_zombies]`, `edges [from, to, direction, edge_type, is_open, color_lock, blocks_los]`, `spawn_tokens_clockwise`, `objectives`, `exit_zone`, `required_survivor_count (如 Quest 4 設 6，依 F-ADJ-26 優先)`, `fail_on_any_survivor_death (如 Quest 4 設 true)`, `setup_deck_overrides`, `ultrared_enabled (default: false)`, `cabals_enabled (default: false)`, `special_rules_hooks`。
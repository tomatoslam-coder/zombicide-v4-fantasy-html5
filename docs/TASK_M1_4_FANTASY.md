# TASK\_M1\_4\_FANTASY — Zombicide Black Plague 正式版核心引擎：M1-4（ZombieEngine）

> **所屬專案**：Zombicide V4 Stage 2 — Fantasy (Black Plague) 正式版 HTML5 核心引擎（純 ES6 JS，零 UI） **前置狀態**：`M1-1 PASS` (33/33) → `M1-2 PASS` (53/53) → `M1-3 PASS` (66/66) **交付目錄**：Google Drive `Zombicide V4/Fantasy/AG_Handoff_M1_4/` **最高原則**：  
> 

> 1. 開發**正式版遊戲核心**，非白盒、非測試殼。嚴禁 `TODO/FIXME/MOCK/STUB/placeholder/window./document./localStorage`。  
> 2. 所有節點必須有實作代碼 \+ UI 通電位（`GameEngine` 公開意圖、`EventBus` 事件、`getSnapshot()` 深拷貝唯讀查詢）+ 獨立斷言測試 \+ 完整 CLI log。  
> 3. **零抽樣原則**：所有分支、所有邊界條件、所有 Necromancer 結算路徑均須逐項測試，不可只測頭幾個當 Pass。

---

## 一、本批核心範圍：`src/core/ZombieEngine.js`（並串接 `StateMachine.js` 與 `GameEngine.js`）

### M1-4-01：Zombie Phase 總流程（`F_STATE_03A_ZOMBIE_ACT_1` → `03B` → `03C`）

- 嚴格按官方 Black Plague 順序執行：  
  1. **`F_STATE_03A_ZOMBIE_ACT_1`**：所有場上喪屍（含 Walker / Fatty / Runner / Abomination / Necromancer）按「**能攻擊優先攻擊，否則移動**」結算第 1 次行動。  
     - **同區多名倖存者**：攻擊造成總傷害後，打開 `PENDING_INPUT -> WOUND_ALLOC` 交由玩家分配傷害（**必須完整串接 M1-3 `CombatEngine.applyZombieAttackWounds` 4 層減傷管線**）。  
     - **同一區域多隻喪屍攻擊**：必須以「該區喪屍行動原子批次」統一結算或正確依序串接，嚴禁在 `PENDING_INPUT` 尚未解決時偷跑下一隻或跳過後續喪屍。  
     - **已陣亡／已逃離倖存者**不得被鎖定為攻擊目標。  
     - **隱身 / Rotten（`is_rotten === true`）**：不可見（除非同區有人或規則強制），不成為遠程/移動追蹤目標；若有有效倖存者同區則依規則處理。  
  2. **`F_STATE_03B_RUNNER_ACT_2`**：**僅限 Runner**（`type === 'runner'` 且仍存活、本回合未完成第 2 次行動）執行第 2 次「攻擊 → 移動」結算。若 Runner 在 `03A` 已攻擊並擊殺同區最後一名倖存者，`03B` 必須重新評估是否移動。  
  3. **`F_STATE_03C_ZOMBIE_SPAWN`**：按 `active_spawn_tokens` 順序（若有特殊任務指定順序依任務覆寫，預設依 `spawn_order`）逐個生成區抽卡結算。  
     - **重要審計點**：請同步確認並修復 `StateMachine.js` 中計算場上生怪點數量的條件（`active_spawn_tokens.length` vs `is_active === true`），確保與 Necromancer 6-Spawn 敗北條件完全一致！

### M1-4-02：Zero-Noise Guard（`PATCH-F07`）與 BFS 尋路移動

- **Zero-Noise Guard**：當場上「無任何噪音標記（`zone.noise === 0` 且 `loud_zone_id === null`）」**且**「喪屍視線內無可見非 Rotten 倖存者」時，喪屍原地不動（`should_move = false`），不得錯誤報錯或卡死。  
- **目標選擇優先級**：  
  1. 視線內（LOS，**開啟的 Vault 門永遠阻擋 LOS，但 BFS 可穿越開啟的 Vault 門**）最多可見倖存者的區域。  
  2. 否則前往全圖最高噪音值區域（同噪音值則有多個目標區域時，支援 `ZOMBIE_SPLIT_CHOICE` 或規則分裂）。  
- **平手分裂規則（Splitting）**：若某區喪屍群面臨 `>= 2` 條等長最短路徑前往最高優先目標：  
  - 若數量足夠，平均分裂（奇數多出 1 隻必須依規則處理：**開啟 `PENDING_INPUT -> ZOMBIE_SPLIT_CHOICE` 或於指定情況生成額外 1 隻同類喪屍**，依 `SPEC_LOCK_V4_FANTASY.md` 實作並測試「可整除」與「奇數分裂 / 額外生成」雙路徑）。  
  - 單隻喪屍遇平手時依 `ZOMBIE_SPLIT_CHOICE` 交由玩家決定移動方向。

### M1-4-03：生成牌庫（54 張）與 Double Spawn 隊列／Wrap 機制（`PATCH-F04`）

- 支援官方 `spawn_deck_bp.json` 全部 **54 張**卡片類型：  
  - 標準 Danger Level（`BLUE / YELLOW / ORANGE / RED`）對應生成數量。  
  - **Double Spawn**：將後續生怪區／當前生怪區推入 `double_spawn_queue`，依 `PATCH-F04` 正確處理連續 Double Spawn 累加（例如連續抽 2 張 Double Spawn → 下一區抽 4 張）以及**隊列跨區 wrap-around**（在最後一個生怪區抽到 Double Spawn 時 wrap 回下回合第 1 個生怪區或按規則結算）。  
  - **Extra Activation 卡**（例如 `all_walkers`, `all_fatties`, `all_runners`）：立即觸發場上所有指定類型喪屍額外執行一次「攻擊 → 移動」；**不可消耗 `F_STATE_03A` 的已行動標記**。  
  - **牌庫耗盡重洗**：`spawn_draw_pile` 抽空時，將 `spawn_discard_pile` 洗勻回抽牌堆（保持 deterministic seeded RNG）。

### M1-4-04：模型池耗盡（Miniature Pool Exhaustion）

- 厳格維護 4 種喪屍實體上限（Walker / Fatty / Runner / Abomination）與 Necromancer 上限（預設依 `SPEC_LOCK_V4_FANTASY.md`）：  
  - 當生成某類型喪屍時若**池中剩餘模型 `< 需求數量`**：先放上所有剩餘模型，然後**立即觸發該類型喪屍全體一次 Extra Activation**。  
  - **防無限遞迴**：若 Extra Activation 過程中再次觸發同類型 Extra Activation，必須透過隊列／安全守衛處理，不可 stack overflow。  
  - 死亡／Dragon Fire 擊殺的喪屍必須正確歸還模型至對應模型池。

### M1-4-05：Necromancer 完整 5 大分支與 Cabals（黑死病核心）

- 實作並逐一測試全部 5 條 Necromancer 規則分支：  
  1. **登場（Spawn）**：場上尚未達到 Necromancer 上限時，在該生怪區生成 1 隻 Necromancer \+ 放置 1 個 Necromancer 生怪點標記（`is_necro_spawn = true`），並立即再抽 1 張生成卡。  
  2. **逃跑路徑（Flee BFS）**：Necromancer 不攻擊倖存者（除非同區且規則強制），改為沿 BFS 最短路徑逃往**最近的其他生怪點**（排除自身出發的生怪點）。  
  3. **成功逃脫（Escape）**：Necromancer 踏上另一個生怪點時，移除 Necromancer 模型（歸還模型池）、保留其生怪點標記，並觸發逃脫計數（`necro_escaped_count += 1`）與 `CHECK_WIN_LOSS` 檢查。  
  4. **6-Spawn 敗北條件**：場上**有效**（`is_active === true`）生怪點數量達到 **6 個**（且觸發檢核點符合規則）→ 立即觸發敗北並進入 `F_STATE_99`。  
  5. **場上已有 Necromancer 時再抽到 Necromancer 卡（Cabal / Extra Activation）**：所有場上 Necromancer 立即獲得 1 次額外移動（朝各自逃脫點前進），並按規則檢查是否逃脫或引發敗北。  
- 串接 `M1-3` 的 `NECRO_REMOVE`：當玩家擊殺 Necromancer 後選擇移除哪個生怪點時，正確更新 `active_spawn_tokens`（標記 `is_active = false` 或移除），並同步確保 6-Spawn 敗北判定即時更新。

### M1-4-06：Save/Load 與中斷續玩一致性

- 任何 `PENDING_INPUT`（`WOUND_ALLOC`、`ARMOR_DEFENSE_CHOICE`、`ZOMBIE_SPLIT_CHOICE`）或 `double_spawn_queue`、`zombie_phase_cursor` 開啟中途，呼叫 `exportSavePayload()` → `loadFromSavePayload()` 後必須**完全無損還原**並繼續完成剩餘喪屍行動與生怪。

### M1-4-07：UI 通電位（Dumb-UI Plugs）

- `GameEngine` 暴露：  
  - `advanceZombiesPhase(opts)`（步進或完成 `03A/03B/03C`，遇 `PENDING_INPUT` 即暫停回傳）  
  - `getZombiePoolStatus()`（唯讀：各類型剩餘／在場數量）  
  - `getSpawnQueuePreview()`（唯讀：生怪點列表、`is_active`、`is_necro_spawn`、`double_spawn_queue`）  
  - `getZombiePathPreview(zombieId)`（唯讀：預測下一步目標區域與是否分裂，**零副作用、絕不發送錯誤事件**）  
- `EventBus` 事件（確保於 `Constants.js` 定義並實際 emit）：  
  - `zombie:moved`  
  - `zombie:attacked`  
  - `zombie:spawned`  
  - `zombie:pool_exhausted`  
  - `zombie:extra_activation`  
  - `necro:spawned`  
  - `necro:escaped`  
  - `spawn:token_added`  
  - `spawn:token_removed`

---

## 二、必交測試套件（零抽樣）

請建立（可按模組拆分）：

1. `tests/m1_4_zombie_act_runner_noise.test.js`：  
   - `03A` Attack→Move、同區多倖存者 `WOUND_ALLOC` \+ 4 層減傷整合、陣亡／逃離目標排除。  
   - `03B` 僅 Runner 二次行動，Walker/Fatty/Abomination 不動。  
   - `PATCH-F07` Zero-Noise Guard。  
   - Vault 門開關對 LOS 與 BFS 的雙重驗證。  
   - Splitting 可整除、奇數分裂、單隻平手 `ZOMBIE_SPLIT_CHOICE`。  
2. `tests/m1_4_spawn_doublespawn_pool.test.js`：  
   - 54 張生成牌庫全部危險等級（BLUE/YELLOW/ORANGE/RED）抽牌驗證。  
   - `PATCH-F04` 單次 Double Spawn、連續 Double Spawn 累加、最後生怪區 Wrap-Around。  
   - Extra Activation 卡（不消耗正常回合標記）。  
   - 牌庫抽空 deterministic 洗回。  
   - 4 種喪屍模型池耗盡觸發 Extra Activation、死亡歸還模型、防無限遞迴守衛。  
3. `tests/m1_4_necro_saveload_plugs.test.js`：  
   - Necromancer 5 大分支（登場+補抽、BFS 逃跑、逃脫計數、6-Spawn 敗北、再抽到 Extra Move/Cabal）。  
   - `NECRO_REMOVE` 移除生怪點與 `StateMachine` `is_active` 敗北判定同步。  
   - `WOUND_ALLOC` / `ZOMBIE_SPLIT_CHOICE` / `double_spawn_queue` 中途 Save/Load 無損續玩。  
   - 全部唯讀 UI 通電位（`getZombiePoolStatus`, `getSpawnQueuePreview`, `getZombiePathPreview`）零副作用與 EventBus 事件觸發斷言。

## 三、交付要求

- 完整回歸測試：`node --test tests/m1_1_*.test.js tests/m1_2_*.test.js tests/m1_3_*.test.js tests/m1_4_*.test.js`（**0 fail, 0 skip**）。  
- 將新增／修改的源碼（`.js.txt` 或 `.js`）、所有 `m1_4_*.test.js` 與含完整原始 CLI log 的 `STATUS_REPORT_M1_4.md` 上傳至 `Zombicide V4/Fantasy/AG_Handoff_M1_4/`。
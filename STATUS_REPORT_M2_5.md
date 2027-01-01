# STATUS_REPORT_M2_5 — 全量窮舉 UI 收口 ＋ 統一二段式重擲 ＋ 離線 PWA 圖庫

**Project**: Zombicide: Black Plague (V4 Fantasy) — Production HTML5 Edition  
**Repository**: `https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5` (branch: `main`)  
**Automated Tests**: **248 / 248 PASS** (`0 fail`, `0 cancelled`, `0 skipped`, `duration_ms: 2591.812969`)  
**Core Integrity (`core_sha256.txt`)**: **18 / 19 嚴格零變動**，僅授權微調 `src/core/CombatEngine.js`（已重簽 `19 / 19 OK`）  
**Release Checksums (`release_sha256.txt`)**: **13 / 13 OK**

---

## 1. 授權核心變更與 SHA-256 對照

- **其餘 18 / 19 個核心與資料檔**：全部 `data/*.json`（5 檔）與除 `CombatEngine.js` 外之其餘 13 個 `src/core/*.js` 雜湊值 **100% 未變**。
- **唯一授權微調檔**：`src/core/CombatEngine.js`（僅 WS-1 統一二段式互動重擲，`100%` 向後相容所有 M1／M2 非互動測試）：
  - **Old SHA-256**: `5e2bdd4d033e53f1ce94cd7645ad2c48fd710c4262bce03715b0c324eccebcda`
  - **New SHA-256**: `aca5e7a58187565df8127554ca61f4b12e4503a734ac37bf69123963daad4404`

---

## 2. WS-1 ~ WS-8 逐項收口清單

### WS-1：統一全遊戲 5 項重擲（Reroll）為二段式互動流程
- **`src/core/CombatEngine.js`**：
  - 攻擊重擲（`plenty_of_arrows`、`plenty_of_bolts`、`lucky`）：當 `intent.interactive_reroll === true` 且角色持有可用箭袋／弩箭袋或 `lucky` 時，先擲第一次 `initial_rolls` 並暫停於 `PENDING_INPUT_TYPES.COMBAT_TACTIC_CHOICE`（`subtype: 'ATTACK_REROLL_CHOICE'`）；支援 `KEEP` / `AMMO_REROLL` / `LUCKY_REROLL`，雙重持有時可連續詢問，結算後於 `EVENTS.COMBAT_ATTACK_RESOLVED` 附帶 `initial_rolls`、`ammo_rerolled`、`lucky_rerolled`。
  - 護甲重擲（`shield`、`lucky`）：`SHIELD_MODE` 傳入 `interactive_reroll: true` 且出現失敗骰時，暫停於 `ARMOR_DEFENSE_CHOICE`（`stage: 'SHIELD_REROLL'`）供玩家確認重擲失敗骰或保留，隨後自動接續 `stage: 'LUCKY_REROLL'`；並於 `EVENTS.ARMOR_ROLL_RESOLVED` 補入 `save_target`。
- **`src/ui/ModalController.js` & `src/ui/app.js`**：
  - 移除 `renderCombatPreviewModal` 攻擊前勾選箭袋 checkbox，改為顯示「持有箭袋：擲骰後可決定是否重擲」資訊提示；所有 UI 攻擊一律傳入 `interactive_reroll: true`。
  - `renderPendingInput()` 完整實作 `ATTACK_REROLL_CHOICE`、`SHIELD_REROLL`、`LUCKY_REROLL` 專用互動彈窗（含骰面高亮與重擲／保留掣）。

### WS-2：附魔魔法（`Speed` / `Invisibility` / `Healing` / `Repulse`）完整接通
- **`src/ui/SidebarRenderer.js` & `src/ui/app.js`**：新增並匯出 `resolveEnchantmentCards(survivor, enchantAction)`，正確讀取 `ActionEngine` 回傳之 `act.enchantments`（`instance_id` 陣列，含 Spellbook 背包法術），同時於側欄與 `#more-submenu` 呈現。
- **目標與範圍對齊**：`Healing` / `Invisibility` 允許 LOS 視線內任意存活隊友；`Repulse` 支援 LOS 內含喪屍格＋相鄰推開格兩步地圖直點；`Speed` 支援 LOS 內無喪屍格隊友＋1–2 步 BFS 合法路徑（`target_survivor_id` + `path_zone_ids`）兩步地圖直點。

### WS-3：多武器切換與雙持（Dual Wield）全面接通
- **`src/ui/app.js`（`buildCombatWeaponOptions`、`openCombatPreview`）& `src/ui/ModalController.js`**：
  - 自動列出所有合資格單武器與合法雙持組合（同名 `dual: true`、`ambidextrous`、`swordmaster` 近戰雙持）。
  - 戰前預覽內即時切換武器／雙持即重新呼叫 `adapter.getCombatPreview(...)` 更新骰數／命中／傷害／噪音；確認攻擊（含 `BLOODLUST`）一律傳入已選 `weapon_instance_ids`。

### WS-4：11 / 11 `PENDING_INPUT_TYPES` ＋ 11 個選格技能改為 S1 風格地圖直點
- `ModalController.renderPendingInput()` 完整覆蓋全部 11 / 11 `PENDING_INPUT_TYPES`（含 `ATTACK_REROLL_CHOICE`、`DRAGON_BILE_POOL_LIMIT`、`PRIORITY_2_TARGET_CHOICE` 及 `ARMOR_DEFENSE_CHOICE` 全部 4 個 stage）。
- `app.js` 復用非遮罩頂部提示條 `#building-order-bar` 與 `MapRenderer` 高亮（`.is-map-target`、`.is-map-source`、`.room-order-badge`、`.is-removable-spawn`、`.is-targetable-survivor`）：
  - `PATH_CHOICE`、`SPLIT_CHOICE`、`ROOM_ORDER_CHOICE`、`NECRO_REMOVE` 改為直接點地圖完成選擇（零全螢幕黑幕遮擋）。
  - 全部 11 個主動選格技能與附魔（`BLOODLUST` 1–2 步含轉彎 BFS、`SPRINT`、`CHARGE`、`JUMP`、`SHOVE`、`LIFESAVER`、`MANA_BLAST`、`TAUNT`、`LOUD`、`BORN_LEADER`、`HEALING`、`INVISIBILITY`、`REPULSE`、`SPEED`）全面接入地圖直點模式。

### WS-5：地圖視覺修復
- **龍膽汁全格鋪地**：移除 28×28px `dragon_bile` token，改於 `.map-zone` 內渲染 `width: 100%; height: 100%` 半透明 `.dragon-bile-floor`。
- **龍火一次性特效**：移除依賴 `snap.dragon_fire_zones_triggered` 永久繪製的 `.has-dragon-fire` 與 `dragon_fire` token；`VfxController.playDragonFireExplosion` 改播一次性 1.1 秒全格 `.vfx-dragon-fire-zone` 爆燃特效後自動移除。
- **Vault 綠格與視覺連線**：補上 `.map-zone.is-vault.is-legal-move` 高優先權綠框發光，並繪製 `.vault-link-line` 虛線連接密室門與對應 Vault 區域。
- **Exit 撤離格標示**：為 `snap.exit_zone_id` 加上 `.is-exit-zone` 邊框與 `EXIT 撤離` 角標。

### WS-6：全量 `EVENTS` 訂閱與視覺回饋
- `FantasyUiAdapter.subscribeAll()` 補齊 `EVENTS.DRAGON_BILE_PLACED`、`EVENTS.COMBAT_FRIENDLY_FIRE`、`EVENTS.QUEST_SPECIAL_RULE_TRIGGERED`（共 42 項核心事件，0 `undefined`）。
- 修復 `EVENTS.ARMOR_ROLL_RESOLVED` 改由 `Math.max(0, hit_count - unblocked_hits)` 計算格擋傷數並於紀錄印出 `🛡 護甲 X+ · 骰出 [...] · 格擋 Y 傷`。
- 接通 `EVENTS.ZOMBIE_EXTRA_ACTIVATION` 與 `EVENTS.ZOMBIE_POOL_EXHAUSTED` 危機警示卡演出。

### WS-7：PWA 完全離線圖片預快取（`sw.js`）
- 由磁碟自動生成 **709 份** 圖片預快取清單 `PRECACHE_IMAGE_URLS`（`0 missing`），於 `install` 採分批 `Promise.allSettled` 寫入快取（單檔失敗不中斷安裝）。
- 圖片資源（`.png` / `.jpg` / `.jpeg` / `.webp`）改採 **Cache-First** 策略，確保 iPad 斷網下 100% 正常顯示（維持 `CACHE_NAME = 'zombicide-fantasy-v9'` 相容既有版本檢查）。

---

## 3. 驗收測試結果（WS-8）

- 新增 [`tests/m2_5_exhaustive_ui_closure.test.js`](tests/m2_5_exhaustive_ui_closure.test.js)（5 / 5 PASS）。
- 全量執行 `npm test`：
  ```text
  # tests 248
  # suites 27
  # pass 248
  # fail 0
  # cancelled 0
  # skipped 0
  # todo 0
  # duration_ms 2591.812969
  ```
- 靜態與雜湊驗證：`core_sha256.txt` **19 / 19 OK**，`release_sha256.txt` **13 / 13 OK**。

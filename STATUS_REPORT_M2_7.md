# STATUS_REPORT_M2_7 — TASK M2-7 驗收報告

- **專案**：Zombicide: Black Plague (V4 Fantasy) — Production HTML5 Edition
- **分支**：`main` (`https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5`)
- **核心鎖定守衛**：`sha256sum -c core_sha256.txt` **19/19 OK**（`src/core/*` 14 檔、`data/*` 5 檔零變動）
- **測試結果**：`npm test` **236 / 236 PASS**（0 fail, 0 skip, `EXIT_CODE=0`）
- **新資產 HTTP 驗證**：5 張喪屍立牌 + 38 張門／Token（共 **43/43**）`HTTP 200 OK`（0 404）
- **844×390 手機橫屏實機 E2E QA**：**5/5 全項通過，0 JS Console Errors**

---

## 1. 完成項目明細

### 1. [新美術資產] 同步兩個 Google Drive 資料夾並全面接入 `AssetRegistry.js`
- **`./Sprite/zombie_standee/`（5 張）**：`walker-black-plague_standee.png`、`runner-black-plague_standee.png`、`fatty-black-plague_standee.png`、`abomination-black-plague_standee.png`、`necromancer_standee.png`。
- **`./Sprite/token/`（38 張）**：完整 6 張紅/藍/綠開關門、4 張紫/黃密室開關門、2 張密室地磚（`Vault-Purple.png` / `Vault-Yellow.png`）、3 張紅/藍/綠目標、9 張標準與死靈重生點、14 張特殊標記（`Exit-1/2`, `StaringArea`, `Noise`, `Dragon-Bile`, `Dragon-Fire`, `Rotten`, `Magic-Dome`, `First-Player-Token`, `Extra-Action`, `Locator-1/2`, `AreaBlue`, `AreaRed`）。
- 全數經 `encodeAssetPath()` 映射，取代舊版 placeholder／圓圈字 token。

### 2. [S1 2.5D 立牌＋滑行移動＋修復 DONE 誤報紅框] (`src/ui/MapRenderer.js`, `src/ui/app.js`, `src/ui/styles.css`)
- 地圖平面與 `.board-standee-anchor` 啟用 `transform-style: preserve-3d;`，立牌採 S1 同款反向旋轉：
  `transform: translateX(-50%) rotateZ(calc(var(--rot-deg, 0deg) * -1)) rotateX(calc(var(--tilt-deg, 24deg) * -1));`
- 加入 `.survivor-base-ring` 圓形底座光環（啟動中金色發光、檢視中青藍光暈、已行動 DONE 降飽和標示）。
- 倖存者立牌改以穩定 `this._survivorNodes` DOM 節點複用（`data-survivor-id`），移動平滑滑行 `transition: left var(--slide-ms, 280ms) ease-out, top var(--slide-ms, 280ms) ease-out;`，初次載入／Reset 以 `.no-slide-transition` 防止飛入。
- 修正點擊已行動完畢（`sv.has_activated_this_turn === true`）倖存者時僅切換右欄檢視，絕不再呼叫 `activateSurvivor()` 引發 `SURVIVOR_ALREADY_ACTIVATED` 紅框報錯。

### 3. [S1 半圓鋼藍扇形選單 + 戰鬥武器列] (`src/ui/app.js`, `src/ui/styles.css`)
- `#radial-menu` 升級為貼於當前角色旁之 S1 同款 SVG 半圓鋼藍扇形選單（`.radial-svg` / `#steelFanGrad` / `.radial-wedge` / `.radial-close-hub`，支援 `side-right` / `side-left` 自動防出界）。
- 6 扇區順序：**移動 / 戰鬥 / 搜索 / 開門 / 整理 / 其他**；`#more-submenu` 承載交易、拾取目標、密室寶物、裝填、龍膽/龍火、附魔魔法、主動技能、噪音、食物、撤離與結束回合。
- 底部 `.combat-bar` 顯示武器距離／骰數／命中／傷害、雙持（`雙持 ×2`）與友軍誤傷（`⚠ Miss誤傷友軍`）提示。
- 徹底移除右欄重複之 `.sb-actions-card` 按鈕格。

### 4. [S1 極簡右欄 + 純卡面 8 格排位] (`src/ui/SidebarRenderer.js`, `src/ui/styles.css`)
- 手機橫屏（`@media (max-height: 460px)`）右欄精簡為 `245px–265px`。
- 由上至下：任務＋回合＋階段＋噪音／屍群簡寫（`🔊N · W/R/F/A`）→ 當前角色卡（`◀ ▶` 切換、頭像、技能樹、`HP ♥`、`AP ◆`、`XP` 條、狀態徽章）→ 純卡面 8 格（**裝備：上 2 手＋下 1 置中護甲 5:7 原比例；背包：2＋3 共 5 格**；空格極簡凹槽、有卡滿版覆蓋零冗字）→ 精簡小隊 chip → 底部固定橙金按鈕「`✓ 結束此角色行動／下一位`」（結束後自動切換聚焦下一位未動角色）。

### 5. [P0 全站 Modal 捲動與底部確認掣固定] (`src/ui/ModalController.js`, `src/ui/styles.css`)
- 全數 10 處彈窗掛載統一經 `_mountCard(card)` 結構化：`.modal-card` 鎖定 `max-height: 86vh !important; display: flex; flex-direction: column; overflow: hidden;`、中間內容置入 `.modal-scroll-body`（`flex: 1 1 auto; overflow-y: auto;`）、確認／取消列置於 `.modal-footer-row`（`flex-shrink: 0; position: sticky; bottom: 0;`），確保 844×390 下分傷（`WOUND_ALLOC`）、起始裝備、整理背包等長列表確認掣永遠可見可點。

### 6. [PWA 快取升級] (`sw.js`)
- `CACHE_NAME` 升級為 **`'zombicide-fantasy-v5'`**。

---

## 2. 844×390 手機橫屏實機 E2E 驗收結果

- **新資產 HTTP 200**：`Sprite/zombie_standee/`（5 張）＋ `Sprite/token/`（38 張）= **43/43 HTTP 200 OK**。
- **右欄緊湊寬度與純卡面 8 格**：`.mission-sidebar` 實測寬度 `253.19px`；`.sb-actions-card` 為 `0`；裝備 `2+1` 與背包 `2+3` 皆為純卡面 `.equip-art-img`，`0` 冗字標籤。
- **2.5D 立牌＋SVG 鋼藍扇形選單**：點擊 Ann 出現 `.survivor-anchor.is-active`＋`.survivor-base-ring`＋`.standee-billboard`；`#radial-menu` 於角色旁（`120×188px`）渲染 6 個 `.radial-wedge` 與 `.radial-close-hub`；實測 `其他 -> 製造噪音`（`🔊0 → 🔊1`、`AP 3 → 2`）與 `整理` 彈窗捲動皆通過。
- **結束回合自動切換＋點擊 DONE 零紅框**：點擊 `✓ 結束此角色行動／下一位` 後，Ann 標記 `.is-done`，自動切換聚焦至 `Baldric`；再點擊地圖上已 DONE 之 Ann 立牌僅檢視右欄（顯示 `DONE`、無啟動鈕），**0 紅框報錯、0 JS 錯誤**。

---

## 3. 核心雜湊不變證明 (`sha256sum -c core_sha256.txt`)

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
```

---

## 4. `npm test` 驗收摘要

```text
# tests 236
# suites 27
# pass 236
# fail 0
# cancelled 0
# skipped 0
# todo 0
EXIT_CODE=0
```

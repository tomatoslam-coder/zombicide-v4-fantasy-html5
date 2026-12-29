# STATUS_REPORT_M2_6 — HOTFIX M2-6 驗收報告

- **專案**：Zombicide: Black Plague (V4 Fantasy) — Production HTML5 Edition
- **分支**：`main` (`https://github.com/tomatoslam-coder/zombicide-v4-fantasy-html5`)
- **核心鎖定守衛**：`sha256sum -c core_sha256.txt` **19/19 OK**（`src/core/*` 14 檔、`data/*` 5 檔零變動）
- **測試結果**：`npm test` **232 / 232 PASS**（0 fail, 0 skip, `EXIT_CODE=0`）
- **實機橫屏驗證**：`844×390` Mobile Landscape Live Browser QA **全項通過，0 JS Console Errors**

---

## 1. 修復明細（僅修改 `src/ui/*`、`sw.js`、`tests/*`、`release_sha256.txt`）

### [P0] 技能樹／角色卡爆框＋無法關閉 (`src/ui/styles.css`, `src/ui/ModalController.js`)
- 新增 `.char-id-card` 兩欄格線排版（`grid-template-columns: minmax(140px, 220px) 1fr; width: min(680px, 92vw); max-height: 86vh; overflow-y: auto;`）。
- 標題列加上 `.char-id-header` 並固定 `position: sticky`，確保右上角 `✕`（`.drawer-close-btn`）在任何捲動位置皆清晰可見可點。
- 限制 `.char-id-standee` 為 `max-width: 220px; max-height: 60vh; object-fit: contain; display: block;`，徹底杜絕立繪撐爆視窗。
- 於 `ModalController` 建構子加入點擊黑色背景遮罩（`ev.target === this.charIdOverlayEl`）與鍵盤 `Escape` 鍵自動呼叫 `closeCharId()`。

### [P1] 2.5D 立牌企直（Billboard）＋ 拉開同格間距＋ 2.5D Tilt 高對比 (`src/ui/MapRenderer.js`, `src/ui/styles.css`)
- 於 `.board-world`、`.board-overlay`、`.map-actors-layer` 啟用 `transform-style: preserve-3d`。
- `MapRenderer.applyTransform()` 依 `tiltEnabled` 動態設定 `--cam-tilt-inv`（`-24deg` / `0deg`）並切換 `.is-tilted`；`.survivor-standee` 與 `.zombie-standee` 以 `transform-origin: 50% 90%` 套用 `rotateX(var(--cam-tilt-inv))` 並附底部陰影，在 2.5D 傾斜視角下立直於棋盤面。
- 同格多角色網格間距由 `24px × 20px` 擴大為倖存者 **`52px × 54px`**、喪屍 **`48px × 50px`**（加 Y 軸 `zIndex` 深度排序），開局 6 名角色與名牌完整分開不重疊。
- 強化 `.cam-btn.is-active`（`2.5D Tilt` 啟用態）為深金透底高對比亮字，與旁側 `Rotate L / Rotate R` 一致。

### [P1] 行動選單（`#radial-menu`）直覺入口 (`src/ui/SidebarRenderer.js`, `src/ui/app.js`, `src/ui/styles.css`)
- 在右欄 8-Slot Dashboard 頂部新增顯眼主按鈕：
  - 未啟動回合時顯示 **`▶ 啟動回合 / 開啟行動選單`**（`data-cta="start-turn"`）及簡短中文提示 `💡 點擊上方「啟動回合」或地圖上角色以開始行動`（`.sb-turn-hint`）。
  - 進入行動回合後自動切換為 **`🎯 開啟 / 聚焦行動選單`**（`data-cta="focus-radial"`），點擊可即時重開並以金色脈衝聚焦 `#radial-menu`。
- 地圖上點擊任一未啟動且可行動之倖存者立牌（`F_STATE_02_PLAYERS_PHASE`）時，自動呼叫啟動回合並即時彈出 `#radial-menu`。

### [P2] PWA 快取版本升級 (`sw.js`)
- `CACHE_NAME` 由 `'zombicide-fantasy-v3'` 升級至 **`'zombicide-fantasy-v4'`**。

---

## 2. 844×390 手機橫屏實機瀏覽器 QA 證據

- **Viewport**：`844×390`，目標 `http://127.0.0.1:8765/`，全流程 **0 JS Console Errors**。
- **P0 技能樹彈窗實測**：
  - `.char-id-card`：`{ x: 82, y: 29.5, width: 680, height: 331 }`（完全容納於 844×390 內）
  - `.char-id-standee`：`{ x: 100, y: 108.5, width: 220, height: 234 }`
  - `.drawer-close-btn` (`✕`)：`{ x: 700, y: 39.5, width: 44, height: 44 }` 清晰可點
  - 點擊背景遮罩 `(20, 20)` 關閉通過；重開後按 `Escape` 關閉通過。
- **P1 2.5D 立牌企直與間距實測**：
  - 6 名倖存者（Ann, Baldric, Clovis, Nelly, Samson, Silas）於 Tile 9R 以 `52px × 54px` 兩排整齊展開，無重疊截斷。
  - `.board-world.is-tilted` 啟用 `--cam-tilt-inv: -24deg` 時 Ann 投影高度 `34.21px`，關閉 Tilt 後變為 `28.98px`，證實反向 `rotateX(-24deg)` 立直效果生效。
  - `2.5D Tilt` 按鈕啟用態呈現高對比深底亮金字。
- **P1 行動選單入口實測**：
  - 開局未啟動時顯示 `▶ 啟動回合 / 開啟行動選單` 與中文提示。
  - 點擊 CTA 後立即彈出 `#radial-menu`（`{ x: 8, y: 268, width: 356.08, height: 62 }`），按鈕切換為 `🎯 開啟 / 聚焦行動選單`。
  - 經 `更多 ▾ -> 製造噪音` 執行成功，Ann 的 AP 正確由 `3` 扣減為 `2`。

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
# tests 232
# suites 27
# pass 232
# fail 0
# cancelled 0
# skipped 0
# todo 0
EXIT_CODE=0
```

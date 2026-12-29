# Zombicide V4 Fantasy — M2-3 任務工單（中世紀暗黑視覺換皮 ＋ 觸控 RWD ＋ PWA 正式封版）

**管線狀態**：`M1-1..M1-6 ALL PASS（核心鎖死）` → `M2-1 PASS（209/209）` → **`M2-2 GATE: PASS（216/216 PASS，全套 Fantasy 系統接線完成）`** → **▶ M2-3（本工單：Black Plague 中世紀換皮 ＋ 觸控優化 ＋ PWA 最終封版） 交付資料夾**：`Zombicide V4/Fantasy/AG_Handoff_M2_3/` **最高紅線**：**14 個 `src/core/*.js` 與 5 個 `data/*.json` 絕對唯讀**（`core_sha256.txt` 19/19 雜湊必須與 M2-1/M2-2 **100% 相同**）；嚴禁任何假殼、Mock、或新增核心邏輯至 `src/ui/`。


---

## 一、Black Plague 中世紀暗黑視覺主題換皮（`styles.css`, `index.html`, `SidebarRenderer.js`, `ModalController.js`, `VfxController.js`）

1. **色彩與材質系統（CSS Variables 全面切換）**：
    - 背景／面板：深黑石板灰（`#141210` / `#1e1a16`）、舊羊皮紙米金文字（`#ece0c8` / `#c9b896`）、鍛鐵古銅金邊（`#b88a44` / `#8a6228`）、瘟疫暗紅強調（`#9e2a2b`）與法術幽藍（`#3a7ca5`）。
    - 危險等級色彩對齊官方桌遊：Blue（`#2b6cb0`）、Yellow（`#d69e2e`）、Orange（`#dd6b20`）、Red（`#c53030`）。
    - 字體層級：標題採用中世紀襯線體堆疊（`'Cinzel', 'Georgia', 'Noto Serif TC', serif`），數據與按鈕保持高可讀無襯線體（`'Inter', 'Noto Sans TC', sans-serif`）。
1. **標題頁與封面整合（`UI/start page.jpeg`）**：
    - 標題畫面套用 `UI/start page.jpeg` 全屏暗角背景（載入失敗時無縫回退至中世紀暗紋漸層），呈現「開始新任務（11 關選擇＋6 位官方倖存者配置）」與「繼續上次進度（若 `SaveManager` 有存檔）」主按鈕。
1. **中世紀內嵌 Inline SVG 小圖示與 VFX 特效微調**：
    - 行動列與裝備欄使用統一風格嘅細件 Inline SVG 圖示（劍 Melee、弓箭 Ranged、法杖 Magic、盾牌 Armor、木門 Open Door、火把／龍火 Dragon Fire、蘋果食物 Food、AP 寶石、噪音標記）。
    - `VfxController.js` 補強 Fantasy 專屬視覺回饋：弓箭／弩箭軌跡、法術光環（Healing 綠光、Invisibility 紫霧、Repulse 衝擊波、Speed 金線）、龍火燃燒閃光、護甲格擋閃盾與升級金光提示。


---

## 二、手機橫屏（20:9）與 iPad（4:3）觸控體驗精修（`styles.css`, `MapRenderer.js`）

1. **雙裝置響應式佈局**：
    - **iPad／桌面橫屏**：左側地圖視口佔 68–70%，右側固定 8 格 Dashboard ＋ 隊伍頭像條 ＋ 任務進度卡，不遮擋地圖操作。
    - **手機橫屏（高 ≤ 450px）**：緊湊化頂欄與右側欄（可摺疊／分頁切換「裝備 8 格」與「隊伍／任務」），確保所有可點擊按鈕最小觸控面積 `>= 36px × 36px`、`touch-action: manipulation` 防雙擊縮放誤觸。
1. **地圖手勢優化**：
    - 確保單指拖曳平移、雙指縮放（Pinch-to-Zoom）與頂部快捷掣（Reset / Zoom+ / Zoom- / Rotate L / Rotate R / 2.5D Tilt）喺觸控與滑鼠環境下均零衝突且不鎖死。


---

## 三、PWA 離線快取與資產完整性檢查（`manifest.json`, `sw.js`, `AssetRegistry.js`）

1. **`manifest.json` & `sw.js`**：
    - 確認 `display: "standalone"`、`orientation: "landscape"`、`theme_color: "#141210"`、`background_color: "#141210"`。
    - `sw.js` 預快取核心 HTML/CSS/JS 與 5 個鎖定 JSON，採用 Network-First / Cache-Fallback 策略，確保離線重開可讀取進度並續玩。
1. **AssetRegistry 零崩潰驗證**：
    - 確認全部 6 位倖存者立牌、5 種殭屍（Walker / Runner / Fatty / Abomination / Necromancer）、18 張圖塊、71 張裝備卡及特殊標記均有正確路徑映射＋零報錯 Fallback。


---

## 四、終極封版測試與交收清單（`AG_Handoff_M2_3/`）

1. **新增最終封版測試（`tests/m2_3_release_pwa_and_polish.test.js`）**：
    - 驗證 `manifest.json` 與 `sw.js` 結構合法性與離線清單完整性。
    - 驗證 `styles.css` 包含 Black Plague 主題變數與手機橫屏／iPad `@media` 規則。
    - 驗證 `AssetRegistry` 覆蓋全部 6 倖存者、5 種殭屍、18 張圖塊、71 張裝備卡（含未知 ID Fallback 零拋錯）。
    - 驗證 `index.html` 與全套 `src/ui/*.js` 0 缺漏 DOM ID、0 語法錯誤、0 S1 遺留。
1. **全量回歸**：執行 `node --test tests/m1_*.test.js tests/m2_*.test.js`，必須 **100% PASS（0 fail, 0 skip, `EXIT_CODE=0`）**。
1. **封版雜湊**：
    - 確認 `core_sha256.txt`（19/19 核心＋數據檔）與 M2-1/M2-2 **0 差異**。
    - 另行產生 `release_sha256.txt`，記錄全部上線檔案（`index.html`, `manifest.json`, `sw.js`, `src/core/*`, `src/ui/*`, `data/*`）之正式版雜湊。
1. **上傳至 `Zombicide V4/Fantasy/AG_Handoff_M2_3/`**：
    - 所有更新檔案（`.txt` 格式）＋ `release_sha256.txt` ＋ `tests/m2_3_release_pwa_and_polish.test.js.txt` ＋ `STATUS_REPORT_M2_3.md`（附完整原始 CLI 輸出與核心零篡改證明）。


# Zombicide V4 Fantasy — M2-2 任務工單（8 格 Dashboard 完整互動 ＋ 6 項 Fantasy 專屬系統接線）

> **管線狀態**：`M1-1..M1-6 ALL PASS（核心鎖死）` → **`M2-1 GATE: PASS（209/209 PASS，0 S1 殘留，0 缺 DOM ID）`** → **▶ M2-2（本工單：8 格 Dashboard ＋ 全套中斷彈窗 ＋ 箭袋重擲 ＋ Bloodlust/附魔 ＋ 11 關任務追蹤）** → `M2-3（中世紀換皮 ＋ PWA 封版）` **交付資料夾**：`Zombicide V4/Fantasy/AG_Handoff_M2_2/` **最高紅線**：**14 個 `src/core/*.js` 與 5 個 `data/*.json` 絕對唯讀**（`core_sha256.txt` 19/19 雜湊必須與 M2-1 **100% 相同**）；所有 UI 必須 100% 維持 Dumb UI，由 `GameEngine` 唯讀插座與 `EventBus` 驅動。

---

## 一、8 格 Black Plague Dashboard ＋ 3 HP 血槽 ＋ 0 AP 食物卡（`SidebarRenderer.js`, `ModalController.js`, `app.js`）

1. **8 格視覺化裝備面板（直讀 `getSurvivorDashboard(survivorId)`）**：  
   - 明確分區顯示：**左手（`left_hand`）**、**右手（`right_hand`）**、**護甲槽（`body`）** 及 **5 格背包（`backpack[0..4]`）**，每格貼入 `AssetRegistry.getCardAsset()` 實物圖（含安全 Fallback）。  
   - **3 HP 獨立血槽**：以 3 格生命指示器獨立顯示（傷口絕不佔用任何裝備格），附帶 XP 進度條與藍／黃／橘／紅危險等級（7 / 19 / 43）標示。  
2. **背包整理（`ACTION_TYPES.REORGANIZE` — 0 AP 本地預覽 ＋ 1 AP 一次確認）**：  
   - 點擊「整理背包」進入整理彈窗：玩家可於本地自由調換 8 格位置、或將不要的卡牌移至棄牌區（均為 0 AP 預覽，未扣 AP）。  
   - 按「確認（1 AP）」才向核心發送單次 `performAction({ type: ACTION_TYPES.REORGANIZE, ... })`；按「取消」還原本地預覽、0 副作用。  
3. **食物卡 0 AP 食用（`ACTION_TYPES.CONSUME_FOOD`）**：  
   - 依 `getAvailableActions()` 回傳的 `CONSUME_FOOD` 清單，喺背包內 `apples` / `salted_meat` / `water` 卡牌上顯示「食用（0 AP ＋1 XP）」按鈕，即使 `ap_remaining === 0` 仍可點擊；食用跨過 7 / 19 / 43 XP 時自動銜接升級彈窗。

---

## 二、戰鬥預覽 ＋ 箭袋／弩箭袋重擲 ＋ 護甲／盾牌防禦彈窗（`ModalController.js`, `app.js`）

1. **戰前預覽面板（直讀 `getCombatPreview()`）**：  
   - 攻擊前顯示：所選武器（含雙持／匕首加成）、模式（Melee / Ranged / Magic）、骰數、命中門檻、傷害值、龍火點燃提示、以及**誤傷警告（Friendly Fire `PATCH-F02`）**。  
   - **箭袋／弩箭袋重擲按鈕**：當 `getCombatPreview().can_reroll_via_equipment === true`（持有 `plenty_of_arrows` 或 `plenty_of_bolts`）時，顯示明確的重擲切換／按鈕（寫明 `reroll_equipment_id`），送出 `use_ammo_reroll: true`；不合資格時自動隱藏／禁用。  
2. **護甲擲骰與盾牌重擲中斷（`WOUND_ALLOCATION` / `ARMOR_SAVE`）**：  
   - 監聽 `EventBus` 受傷／護甲中斷事件，清楚展示角色護甲值（3+/4+/5+）、盾牌重擲權限（Shield Reroll）、已擲護甲骰結果與分配傷害選項，並透過 `resolvePendingInput()` 回傳核心。

---

## 三、全套中斷彈窗與 Fantasy 專屬技能／法術接線（`app.js`, `ModalController.js`, `SidebarRenderer.js`）

1. **三大中斷彈窗完整接線（`EventBus` → `ModalController` → `resolvePendingInput()`）**：  
   - **`BACKPACK_OVERFLOW_CHOICE`**：8 格滿載搜尋到新卡時自動彈出，讓玩家選擇「直接棄掉新卡」或「置換指定舊卡（棄舊留新）」。  
   - **`DESTINY_AAAHH_CHOICE`**：擁有 `Destiny` 技能且抽到 `Aaahh!!` 時自動彈出，提供「發動 Destiny 棄牌重抽」或「承受伏擊（生成 Walker）」兩個按鈕。  
   - **`LEVEL_UP_CHOICE`**：跨過 19（Orange）／43（Red）XP 時自動彈出，展示該角色該等級全部可選技能及說明，選擇後立即解鎖。  
2. **Fantasy 主動技能與附魔法術按鈕（直讀 `getAvailableActions()`）**：  
   - **`ACTION_TYPES.BLOODLUST`**：當 `getAvailableActions()` 暴露 `BLOODLUST` 時顯示按鈕與可用模式（Melee / Ranged / Magic），支援「最多移動 2 格進入殭屍區 ＋ 免費攻擊」。  
   - **4 個附魔法術（Enchantments）**：當裝備對應法術卡且 `getAvailableActions()` 暴露時，提供專屬施法掣與目標選擇器：  
     - 治癒（`Healing`：回復同區指定倖存者 1 點傷害）  
     - 隱身（`Invisibility`：賦予 `Rotten` 至回合結束）  
     - 擊退（`Repulse`：將同區殭屍推遠 1 格）  
     - 加速（`Speed`：免費移動最多 2 格）  
   - **龍膽投擲與火把點燃（Dragon Bile / Dragon Fire）**：提供「投擲龍膽（Range 0–1）」與「火把點燃龍火」操作並觸發 `VfxController` 火焰特效。

---

## 四、11 關任務進度追蹤器與勝負結算畫面（`SidebarRenderer.js`, `ModalController.js`）

- 頂欄與可展開的任務面板直讀 `engine.getQuestProgress()`：  
  - 即時顯示當前任務名稱、全部目標條件（`satisfied` 打勾、`current / target` 進度）、`ordered: true` 順序步驟標示（如 Quest 4 物資收集→進黃 Vault、Quest 9 匯聚生成點→點燃龍火）、已解鎖之藍／綠門與 Vault 狀態。  
  - 監聽 `GAME_VICTORY` 與 `GAME_DEFEAT`（含 Quest 4 零傷亡立即判敗），彈出完整勝負結算視窗（顯示 `end_reason`、本局擊殺統計與「重新開始／返回主選單」按鈕）。

---

## 五、驗收標準與交收清單（`AG_Handoff_M2_2/`）

1. **新增互動整合測試（`tests/m2_2_dashboard_modals_and_fantasy_ui.test.js`）**：  
   - 覆蓋：`REORGANIZE` 預覽／確認、`CONSUME_FOOD` 0 AP 升級、`getCombatPreview().can_reroll_via_equipment` 箭袋／弩箭袋重擲、`BACKPACK_OVERFLOW_CHOICE`、`DESTINY_AAAHH_CHOICE`、`LEVEL_UP_CHOICE`、`BLOODLUST`、4 個附魔法術與 `getQuestProgress()` 勝負結算。  
2. **全量回歸**：執行 `node --test tests/m1_*.test.js tests/m2_*.test.js` 必須 **100% PASS（0 fail, 0 skip, `EXIT_CODE=0`）**。  
3. **紅線校驗**：  
   - `core_sha256.txt` 全部 19/19 檔案雜湊與 M2-1 **0 差異**。  
   - `src/ui/` 全部 `getElementById()` 對應 `index.html` 或動態建立 ID **0 缺漏**；0 語法錯誤；0 S1 遺留；0 `TODO|FIXME|MOCK|STUB`。  
4. **上傳至 `Zombicide V4/Fantasy/AG_Handoff_M2_2/`**：  
   - 所有修改後的 `index.html.txt`、`styles.css.txt`、`src/ui/*.js.txt`、`tests/m2_2_dashboard_modals_and_fantasy_ui.test.js.txt`、`STATUS_REPORT_M2_2.md`（附完整原始 CLI 測試輸出與雜湊零差異證明）。
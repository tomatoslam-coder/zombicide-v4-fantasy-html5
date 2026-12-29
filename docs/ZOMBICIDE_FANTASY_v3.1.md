# 遊戲迴路：ZOMBICIDE FANTASY 可執行版（v3.1 最終守衛閉合定版）

> **法典依據**：`SPEC_LOCK_V4_FANTASY.md`（6/6 Batches \+ `PATCH-F01F10` ~~\+ `F-ADJ-01`~~`F-ADJ-26`，15/15 極端環境測驗閉環 PASS）  
> **v3.1 定版摘要**：完整保留 v3 全部守衛升級（一次性旗標 `win_loss_checked_for`／`interrupt_check_token`／`start_equip_allocated`、`Zombie link` 上下文保存還原、11 個 `PENDING_INPUT` 子決策節點涵蓋 12 類場景、全階段可開 `IN_GAME_MENU` 並按 `menu_return_to` 返原位），同時修復 v3 引入的 3 項 P0 邏輯陷阱（刪除 `APP_ERROR → APP_TITLE` 偷渡邊、統一經 `INT_STACK` 壓棧避免子中斷直跳多彈並修正護甲先於扣血落地語意、刪除無退路鬼線 `S04 -.-> INT`）及清零全圖 46 處上下游不對稱斷線。

## 俾寫 code AI 嘅指令

1. 逐個節點交貨：每個節點係一個獨立交付單位，唔好將幾個節點撈埋一齊交。  
2. 交 stage report 時，要逐個節點 ID 回報（例如「`F_STATE_02` 已完成」），逐個 ID 都要出現；冇出現嘅 ID 會當未做處理。  
3. 未做或者做唔齊嘅節點，要明講「未完成」同原因，唔好漏報、唔好含糊帶過。  
4. 「已完成」要有證據：截圖、影片、原始終端測試 log（`EXIT_CODE=0`）或者 commit 連結，寫喺 report 入面對應 ID 隔籬。冇證據唔算完成。  
5. 每個節點嘅「驗收條件」係唯一完成標準：要做到玩家親手操作到嗰一步，唔係淨係寫咗 code 或者有個空殼畫面。  
6. 跟住上游／下游連接接線：節點之間嘅出入口要真係行得通，唔好留死路、孤兒畫面或者中斷堆疊洩漏。

---

## 全遊戲閉合流程總圖（Mermaid）

```
flowchart TD
    OV["OVERVIEW 總覽"] --> BOOT["APP_BOOT 載入與校驗"]
    BOOT -->|數據損毀| ERR["APP_ERROR 報錯止步"]
    ERR -->|重試| BOOT
    ERR -->|退出| EXITAPP["退出 App（終止）"]
    BOOT -->|通過| TITLE["APP_TITLE 標題畫面"]
    TITLE --> MENU["APP_MENU New / Load"]
    MENU -->|New| QUEST["APP_QUEST 揀 Quest 0-10"]
    MENU -->|Load| LOAD["APP_LOAD 讀檔還原"]
    QUEST -->|取消| MENU
    QUEST --> SURV["APP_SURVIVORS 揀倖存者 2-6"]
    SURV -->|取消| QUEST
    SURV -->|確認隊伍| S00["F_STATE_00_SETUP 鋪圖/洗牌"]
    S00 -->|"守衛: start_equip_allocated=false"| PEND["PENDING_INPUT 玩家決策暫停"]
    PEND -->|"分裝 resolve: allocated=true"| S00
    S00 -->|"守衛: allocated=true 先准入局"| S01["F_STATE_01_ROUND_START 回合重置"]

    LOAD -->|失敗| MENU
    LOAD -.->|還原02| S02["F_STATE_02_PLAYERS 玩家階段"]
    LOAD -.->|還原03A| S03A["F_STATE_03A 喪屍 Attack 後 Move"]
    LOAD -.->|還原03B| S03B["F_STATE_03B Runner 二動"]
    LOAD -.->|還原03C| S03C["F_STATE_03C 順時針刷怪 + Cabals"]
    LOAD -.->|還原04| S04["F_STATE_04_END 清噪音/重裝/再生"]
    LOAD -.->|還原待決策| PEND

    S01 --> S02
    S02 -->|揀未啟動存活者| ACT["ACT_LOOP 行動循環"]
    S02 -->|防呆: 0 名待啟動者| S03A
    ACT -->|"守衛: 回合末+無怪Exit+前置完成"| ESC["ESCAPE 撤離"]
    ESC --> ENDACT["SURVIVOR_ACT_END 一位啟動完分流"]
    ACT -->|啟動完畢| ENDACT
    ENDACT -->|"win_loss_checked_for未查: 送查一次"| CHK["CHECK_WIN_LOSS 全域勝負分流"]
    CHK -->|"未分+已查旗標: 只返一次分流"| ENDACT
    ENDACT -->|已查+仲有下一位| S02
    ENDACT -->|已查+全體啟動完| S03A

    ACT -.->|觸發中斷| INT["INT_STACK 中斷 LIFO"]
    S03A -.->|受傷/護甲/分裂/逃脫| INT
    S03B -.->|受傷/護甲/分裂| INT
    S03C -.->|Necro/額外啟動/Double| INT

    INT <-->|push / pop| IXP["INT_XP_LEVEL_UP"]
    INT <-->|push / pop| IBUILD["INT_BUILDING_SPAWN"]
    INT <-->|push / pop| IAAAHH["INT_AAAHH_SPAWN"]
    INT <-->|push / pop| IARMOR["INT_ARMOR_ROLL（護甲先於扣血落地）"]
    INT <-->|push / pop| INECRO["INT_NECROMANCER"]
    INT <-->|push / pop| IEXTRA["INT_EXTRA_ACT"]
    INT <-->|push / pop| IDEATH["INT_SURVIVOR_DEATH"]

    IEXTRA -->|"Zombie link: 保存原上下文插隊"| ACT
    ACT -->|"插隊完: 還原原上下文"| IEXTRA

    INT -.->|需要玩家決策| PEND
    PEND -.->|resolve + token遞增| INT
    INT -->|"interrupt_check_token未查: 送查一次"| CHK
    CHK -.->|"未分+token已查: 只pop一次"| INT
    INT -->|pop返ACT_LOOP| ACT
    INT -->|pop返03A| S03A
    INT -->|pop返03B| S03B
    INT -->|pop返03C| S03C

    S03A --> CHK
    S03B --> CHK
    S03C --> CHK
    S04 --> CHK

    CHK -->|勝負已分| S99["F_STATE_99_GAME_OVER 終止"]
    CHK -->|未分:玩家階段| S02
    CHK -->|未分:03A完| S03B
    CHK -->|未分:03B完| S03C
    CHK -->|未分:03C完| S04
    CHK -->|未分:04完新回合| S01

    S99 --> RES["APP_RESULT 結算 WIN/LOSS"]
    RES -->|再玩| QUEST
    RES -->|返標題| TITLE

    S02 <-->|全階段可開 / 按menu_return_to返原位| IGM["IN_GAME_MENU 局內系統選單"]
    ACT <-->|返原位| IGM
    S03A <-->|返原位| IGM
    S03B <-->|返原位| IGM
    S03C <-->|返原位| IGM
    S04 <-->|返原位| IGM
    PEND <-->|返原彈窗| IGM
    IGM -->|重開本關| S00
    IGM -->|返回選單| MENU

    PEND <-->|resolve| D1["START_EQUIP_ALLOC"]
    PEND <-->|resolve 後經 INT_STACK 逐人 push 護甲| D2["WOUND_ALLOC"]
    PEND <-->|resolve| D3["ARMOR_DEFENSE_CHOICE"]
    PEND <-->|resolve| D4["PATH_CHOICE"]
    PEND <-->|resolve| D5["SPLIT_CHOICE"]
    PEND <-->|resolve| D6["NECRO_REMOVE"]
    PEND <-->|resolve| D7["LEVEL_UP_CHOICE"]
    PEND <-->|resolve| D8["ROOM_ORDER_CHOICE"]
    PEND <-->|resolve| D9["COMBAT_TACTIC_CHOICE"]
    PEND <-->|resolve| D10["BACKPACK_OVERFLOW_CHOICE"]
    PEND <-->|resolve| D11["DESTINY_AAAHH_CHOICE"]
```

---

## 分組：0 總覽

### \[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）

- 狀態：未做  
- 說明： 玩家：由標題開局／讀檔，玩完整局到結算（任何階段均可開系統選單存檔、匯出／匯入 `.json`、重開或返選單）。系統：外層 UI 入核心狀態機，所有中斷嚴格經 `INT_STACK` LIFO 壓棧／彈棧返原呼叫點，紅線約束各階段；詳細裁決／SSOT／Hook／JSON 留喺 `SPEC_LOCK_V4_FANTASY.md` 法典，本圖只引用編號。出口：`APP_BOOT`。  
- 驗收條件： Frankie 親手由標題玩完整一 Round 到結算；死路 0、中斷洩漏 0、上下游不對稱 0、冇驗收 0；嚴禁以 S1 規則覆蓋 Black Plague。法典：`SPEC_LOCK_V4_FANTASY.md`。  
- 證據：來源 `SPEC_LOCK_V4_FANTASY.md`（6/6 Batches \+ PATCH-F01~~F10 \+ F-ADJ-01~~F-ADJ-26）+ `zombicide_v4.md` S1 V4 架構  
- 上游：（冇）  
- 下游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（入外層）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）；\[DATA\_JSON\] 紅線 JSON數據層（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）；\[EXPANSION\_GATE\] 擴充門檻 新內容先入法典（約束）  
- 結局節點：否  
- 位置：40,40

---

## 分組：外層 UI 流程

### \[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔

- 狀態：未做  
- 說明： 玩家：開 Game 等載入。系統：註冊 PWA 離線快取，載入素材、Quest／倖存者／裝備／喪屍 JSON 並校驗欄位與張數，檢查 `localStorage` 有無有效存檔決定 Load 可用。出口：通過→`APP_TITLE`；數據損毀→`APP_ERROR`。  
- 驗收條件： 離線開到；71 裝備／54 喪屍／Quest 0–10 數據校驗通過；故意破壞 JSON 時必入 `APP_ERROR` 唔靜默入局。法典：`HOOK-F06`、`PATCH-F10`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（入外層）；\[DATA\_JSON\] 紅線 JSON數據層（約束）；\[EXPANSION\_GATE\] 擴充門檻 新內容先入法典（新內容入局）；\[APP\_ERROR\] APP\_ERROR 數據校驗失敗報錯（重試）  
- 下游：\[APP\_TITLE\] APP\_TITLE 標題畫面（通過）；\[APP\_ERROR\] APP\_ERROR 數據校驗失敗報錯（數據損毀）  
- 結局節點：否  
- 位置：40,280

### \[APP\_ERROR\] APP\_ERROR 數據校驗失敗報錯

- 狀態：未做  
- 說明： 玩家：睇見明確錯誤檔名與原因，可撳「重試載入」或「退出 App」。系統：徹底阻斷進入 `APP_TITLE` 及開局流程（嚴禁壞數據繞過 `APP_BOOT` 偷渡入標題），列出失敗之 JSON 檔案或 schema 錯誤，防止靜默崩潰。出口：`APP_BOOT`（重試）／退出 App（系統終止）。  
- 驗收條件： 壞數據時顯示清晰錯誤訊息並鎖死進入遊戲；按重試重新觸發 `APP_BOOT`。法典：`HOOK-F06`。  
- 證據：（未有）  
- 上游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（數據損毀）  
- 下游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（重試）  
- 結局節點：否  
- 位置：40,400

### \[APP\_TITLE\] APP\_TITLE 標題畫面

- 狀態：未做  
- 說明： 玩家：撳開始。系統：顯示標題同版本號。出口：`APP_MENU`。  
- 驗收條件： 手機橫屏一屏睇晒，掣大而清楚（觸控目標 \>= 48x48 dp）。法典：`APP_TITLE`。  
- 證據：（未有）  
- 上游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（通過）；\[APP\_RESULT\] APP\_RESULT 結算WIN/LOSS（返標題）  
- 下游：\[APP\_MENU\] APP\_MENU New Game / Load Game  
- 結局節點：否  
- 位置：40,560

### \[APP\_MENU\] APP\_MENU New Game / Load Game

- 狀態：未做  
- 說明： 玩家：二揀一開新局／讀檔（亦可從局內系統選單返回）。系統：無存檔鎖定 Load，有存檔顯示 Quest 編號、回合數與存檔時間。出口：New→`APP_QUEST`；Load→`APP_LOAD`。  
- 驗收條件： 兩出口正確；無存檔唔俾 Load；讀檔失敗返來顯示原因。法典：`APP_MENU`。  
- 證據：（未有）  
- 上游：\[APP\_TITLE\] APP\_TITLE 標題畫面；\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10（取消）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（失敗）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返回選單）  
- 下游：\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10（New）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（Load）  
- 結局節點：否  
- 位置：40,760

### \[APP\_QUEST\] APP\_QUEST 揀Quest 0-10

- 狀態：未做  
- 說明： 玩家：揀 Quest 睇人數限制、目標與特殊規則。系統：載入地圖、目標、特殊規則，`Quest Special Rules` 優先級最高（如 Quest 4 強制 6 人且任一初始倖存者陣亡即敗）。出口：`APP_SURVIVORS`；取消返 `APP_MENU`。  
- 驗收條件： Quest 特殊規則正確帶入，Quest 4 鎖死 6 人。法典：`F-ADJ-26`、`HOOK-F06`、`RULE_PRIORITY`。  
- 證據：（未有）  
- 上游：\[APP\_MENU\] APP\_MENU New Game / Load Game（New）；\[APP\_SURVIVORS\] APP\_SURVIVORS 揀倖存者2-6（取消）；\[APP\_RESULT\] APP\_RESULT 結算WIN/LOSS（再玩）；\[DATA\_JSON\] 紅線 JSON數據層（約束）  
- 下游：\[APP\_SURVIVORS\] APP\_SURVIVORS 揀倖存者2-6；\[APP\_MENU\] APP\_MENU New Game / Load Game（取消）  
- 結局節點：否  
- 位置：40,980

### \[APP\_SURVIVORS\] APP\_SURVIVORS 揀倖存者2-6

- 狀態：未做  
- 說明： 玩家：揀 2–6 名倖存者（含官方 6 人及 `custom_fantasy_01`–`04` 自訂槽）。系統：跟 Quest 限制鎖人數（如 Quest 4 必選 6 人），記隊伍。出口：`F_STATE_00`；取消返 `APP_QUEST`。  
- 驗收條件： 人數違規唔俾確認；單人全隊無 First Player 輪換。法典：`F-ADJ-01`、`F-ADJ-17`、`F-ADJ-26`。  
- 證據：（未有）  
- 上游：\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10  
- 下游：\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（確認隊伍）；\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10（取消）  
- 結局節點：否  
- 位置：400,980

### \[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase

- 狀態：未做  
- 說明： 玩家：揀存檔（或匯入 `.json`）繼續。系統：還原全部 SSOT、牌庫、噪音、`interrupt_stack`、一次性守衛旗標與子引擎續行佇列，重跑拓撲校驗，唔重抽唔重 Setup，按 `current_phase` 動態分發至原階段（若存檔時有未決 `PENDING_INPUT` 則自動重開原彈窗）。出口：動態返 `F_STATE_02` / `F_STATE_03A` / `F_STATE_03B` / `F_STATE_03C` / `F_STATE_04` / `PENDING_INPUT`；失敗返 `APP_MENU` 顯示原因。  
- 驗收條件： 分別於玩家階段、喪屍攻擊分傷彈窗、刷怪 Necromancer 拆點彈窗、背包滿溢出彈窗途中殺 App 重開，還原後為同一階段、同一彈窗與同一抽牌結果。法典：`SSOT`、`DUMB_UI_SAVE`。  
- 證據：（未有）  
- 上游：\[APP\_MENU\] APP\_MENU New Game / Load Game（Load）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[DATA\_JSON\] 紅線 JSON數據層（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）  
- 下游：\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（還原02）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（還原03A）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（還原03B）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（還原03C）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（還原04）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（還原待決策彈窗）；\[APP\_MENU\] APP\_MENU New Game / Load Game（失敗）  
- 結局節點：否  
- 位置：400,760

### \[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單

- 狀態：未做  
- 說明： 玩家：任何階段（`02`／`ACT_LOOP`／`03A`／`03B`／`03C`／`04`／`PENDING_INPUT` 彈窗途中）隨時開啟 `⚙ 系統選單`，可手動存檔、匯出／匯入 `.json`、切換動畫速度、重開或返回主選單。系統：開啟時保存 `menu_return_to`（原階段＋彈窗／中斷上下文），暫停原流程唔破壞 SSOT；「繼續」嚴格按 `menu_return_to` 返原位，唔准一律去 `F_STATE_02`。出口：按 `menu_return_to` 返原位；`F_STATE_00`（重開）；`APP_MENU`（返回選單）。  
- 驗收條件： 全階段隨時開關無卡死；匯出再匯入 `.json` 狀態 100% 一致；重開與返回選單正常釋放舊局狀態。法典：`DUMB_UI_SAVE`。  
- 證據：（未有）  
- 上游：\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（開啟選單）；\[ACT\_LOOP\] ACT\_LOOP 行動循環（開啟選單）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（開啟選單）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（開啟選單）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（開啟選單）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（開啟選單）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（開啟選單）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）  
- 下游：\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（按menu\_return\_to返原位）；\[ACT\_LOOP\] ACT\_LOOP 行動循環（返原位）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（返原位）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（返原位）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（返原位）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（返原位）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（返原彈窗）；\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（重開本關）；\[APP\_MENU\] APP\_MENU New Game / Load Game（返回選單）  
- 結局節點：否  
- 位置：400,560

### \[APP\_RESULT\] APP\_RESULT 結算WIN/LOSS

- 狀態：未做  
- 說明： 玩家：睇 WIN / LOSS 結果與具體原因（完成目標、全滅、6 點 Necromancer 逃脫或 Quest 特規敗北），揀再玩／返標題。系統：收 `F_STATE_99` 結果顯示總結，清本局狀態。出口：再玩→`APP_QUEST`；返標題→`APP_TITLE`。  
- 驗收條件： 4 種結局原因均能正確顯示；兩出口行得通且無殘留舊局資料。法典：`F_STATE_99`。  
- 證據：（未有）  
- 上游：\[F\_STATE\_99\] F\_STATE\_99\_GAME\_OVER 終止（顯示結算）  
- 下游：\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10（再玩）；\[APP\_TITLE\] APP\_TITLE 標題畫面（返標題）  
- 結局節點：否  
- 位置：400,280

---

## 分組：核心狀態機

### \[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌

- 狀態：未做  
- 說明： 玩家：經 `PENDING_INPUT`（`START_EQUIP_ALLOC`）手動分配 6 張灰背起始裝備（每人至少 1 張）。系統：鋪圖／門／Vault／目標／初始喪屍 → 執行 `quest.setup_deck_overrides`（Q0 移出 Necromancer 卡、Q8 移出多餘龍膽與火把並各置 1 張入黃 Vault、Q10 置 4 張龍膽入紫 Vault）→ 派技能指定起始裝備 → 未分配灰背卡洗入裝備牌庫（排除藍背 Vault 卡）、洗 54 張喪屍牌 → 設 `xp=0`、`wounds=0`、`has_escaped=false` 與拓撲校驗。**守衛**：入本節點先設 `start_equip_allocated=false`；分裝 resolve 後先設 `true` 並返本節點完成洗牌／校驗；**未 `true` 絕對唔准入 `F_STATE_01`**，亦唔准重複派裝。出口：`PENDING_INPUT`（`allocated=false`）／`F_STATE_01`（`allocated=true` 且初始化完成）。  
- 驗收條件： 未完成分裝時入唔到 `01`；分裝只行一次唔重派；Q0/Q8/Q10 移牌啱；未派灰背洗入牌庫、藍背 Vault 唔入；65 模型／18 噪音／4 龍膽硬上限啱。法典：`F-ADJ-02`、`F-ADJ-04`、`F-ADJ-26`、`PATCH-F09`。  
- 證據：（未有）  
- 上游：\[APP\_SURVIVORS\] APP\_SURVIVORS 揀倖存者2-6（確認隊伍）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（重開本關）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（完成起始裝備分配）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[DATA\_JSON\] 紅線 JSON數據層（約束）  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（守衛:start\_equip\_allocated=false）；\[F\_STATE\_01\] F\_STATE\_01\_ROUND\_START 回合重置（守衛:start\_equip\_allocated=true且初始化完成）  
- 結局節點：否  
- 位置：760,280

### \[F\_STATE\_01\] F\_STATE\_01\_ROUND\_START 回合重置

- 狀態：未做  
- 說明： 玩家：睇新回合提示。系統：`round_number += 1`；對所有 `is_in_play == true`（存活且未撤離）倖存者重置 `has_activated_this_turn=false`、基礎 AP（藍 3 / 黃+ 4）＋技能免費行動、`searched_this_turn=false`、`killed_zombie_this_round=false`、各 Enchantment 副本每回合標記；重算 `team_max_danger_level`。出口：`F_STATE_02`。  
- 驗收條件： 已撤離／陣亡者唔重置唔啟動；`Hold your nose` 擊殺旗標每回合重置；技能免費行動啱。法典：`SSOT`、`PATCH-F01`、`PATCH-F06B`。  
- 證據：（未有）  
- 上游：\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（守衛:start\_equip\_allocated=true且初始化完成）；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分:04後新回合）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）  
- 下游：\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段  
- 結局節點：否  
- 位置：760,500

### \[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段

- 狀態：未做  
- 說明： 玩家：自由揀未啟動且 `is_in_play == true` 之倖存者逐一啟動（或開局內系統選單）。系統：只俾未啟動在場存活者入 `ACT_LOOP`；角色開始啟動時重置其 `combat_or_noise_this_turn=false`、`once_per_turn_used` 並檢查是否需清除由該角施放之 `loud_zone_id`。若偵測到已無任何待啟動之在場倖存者，自動防呆轉入 `F_STATE_03A`。出口：`ACT_LOOP`／`F_STATE_03A`（0 待啟動防呆）／`IN_GAME_MENU`。  
- 驗收條件： 唔可以同一人重複啟動；次序自由；最後一人撤離或陣亡返來時絕唔卡死，能安全進 `03A`。法典：`HOOK-F02`、`PATCH-F01`、`PATCH-F06B`。  
- 證據：（未有）  
- 上游：\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原02）；\[F\_STATE\_01\] F\_STATE\_01\_ROUND\_START 回合重置；\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流（已查+仲有下一位）；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分:玩家階段）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（按menu\_return\_to返原位）  
- 下游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（揀未啟動者）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（防呆:0名待啟動者）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：760,720

### \[ACT\_LOOP\] ACT\_LOOP 行動循環

- 狀態：未做  
- 說明： 玩家：執行移動／搜索／開門／戰鬥（近戰、遠程、魔法、龍火）／附魔／整理交易／拾取 Vault 物品（`TAKE_VAULT_ITEM`）／目標／噪音／重裝／撤離／技能／結束行動（或開系統選單）。系統：扣 AP、套用戰鬥擲骰管線（`PATCH-F06A`）與優先序肉盾擋彈牆（`PATCH-F03`）、更新 `combat_or_noise_this_turn` 與噪音，每步自動存檔；觸發中斷或背包溢出壓 `INT_STACK`。**`Zombie link` 獨立上下文守衛**：入插隊前保存 `zombie_link_saved_context{原啟動者, 剩餘AP, 免費行動, has_activated, return_to}`，插隊角色用自身 AP／啟動旗標；插隊結束（含正常完／撤離／陣亡）只結算插隊角色，**唔標記原角色完成**，還原上下文先返 `INT_EXTRA_ACT`。出口：`SURVIVOR_ACT_END`／`ESCAPE`／`INT_STACK`／`INT_EXTRA_ACT`（Zombie link 插隊還原）／`IN_GAME_MENU`。  
- 驗收條件： 每行動入口／AP／出口齊；8 格 Dashboard、Three Hands 最多 2 張生效；肉盾擋彈牆唔跳層；龍火 0 噪音自燒亦死；Zombie link 插隊唔會覆寫原角色 AP。法典：`HOOK-F01F03`~~、`HOOK-F05`、`PATCH-F03`、`PATCH-F06A`、`F-ADJ-07`~~`11`、`F-ADJ-15`、`F-ADJ-21`\~`24`。  
- 證據：（未有）  
- 上游：\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（揀未啟動者）；\[INT\_STACK\] INT\_STACK 中斷LIFO（pop返ACT\_LOOP）；\[INT\_EXTRA\_ACT\] INT\_EXTRA 額外啟動（Zombie link插隊回合）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原位）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）  
- 下游：\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流（啟動完）；\[INT\_STACK\] INT\_STACK 中斷LIFO（觸發中斷）；\[ESCAPE\] ESCAPE 撤離Exit Zone（守衛:回合末+無怪Exit+前置完成）；\[INT\_EXTRA\_ACT\] INT\_EXTRA 額外啟動（Zombie link插隊結束）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：760,940

### \[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流

- 狀態：未做  
- 說明： 玩家：一位角色完結回合。系統：標記 `has_activated_this_turn=true`；若該角具 `Rotten` 且 `combat_or_noise_this_turn == false`，啟用 `rotten_active = true`。**一次性守衛**：先以 `win_loss_checked_for=<survivor_id, round, activation_seq>` 送 `CHECK_WIN_LOSS` 一次；CHECK 未分帶已查旗標返來時，本節點**唔准再送查**，直接分流「仲有未啟動且 `is_in_play` 隊友 → `F_STATE_02`；全部已啟動完 → `F_STATE_03A`」。出口：`CHECK_WIN_LOSS`／`F_STATE_02`／`F_STATE_03A`。  
- 驗收條件： 撤離者唔留盤上被打；Rotten 回合末正確掛上；最後一人撤離／陣亡且未分勝負時只查一次即進 `03A`，零無限循環。法典：`NODE_FH2_08`、`PATCH-F01`、`PATCH-F06B`、`F-ADJ-20`。  
- 證據：（未有）  
- 上游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（啟動完）；\[ESCAPE\] ESCAPE 撤離Exit Zone；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分+已查旗標:分流下一位或進03A）  
- 下游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（win\_loss\_checked\_for未查:送查一次）；\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（已查+仲有下一位）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（已查+全體啟動完）  
- 結局節點：否  
- 位置：1120,940

### \[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move

- 狀態：未做  
- 說明： 玩家：睇喪屍首輪行動，必要時於 `PENDING_INPUT` 分傷／選護甲／揀路徑／分配分裂（亦可開系統選單）。系統：進階段先重置全存活者 `tough_used_this_phase = false`；全場先 Attack（先經 `WOUND_ALLOC` 分配，再逐人由 `INT_STACK` 壓入 `INT_ARMOR_ROLL` 走 4 層減傷管線，最後落地扣血／死亡），再 Move（視線非 Rotten 優先 → `loud_zone_id` → 最高 `total_noise`；`max_noise == 0` 守衛原地不動；Vault 零視線但噪音 BFS 連通；Necromancer 獨立逃亡 AI 且 Escape 優先於 Attack）。途中中斷進 `INT_STACK` 完畢必返本節點續跑。出口：`CHECK_WIN_LOSS`／`INT_STACK`／`IN_GAME_MENU`。  
- 驗收條件： 全圖零噪音唔當機；Abomination 跳過護甲但不跳過 `Tough` 與 `Is that all you've got?`；死人後能正確續跑其餘喪屍唔錯跳。法典：`HOOK-F01`、`HOOK-F04`、`PATCH-F02`、`PATCH-F06A`、`PATCH-F07`、`F-ADJ-03/05/06/18/19`。  
- 證據：（未有）  
- 上游：\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流（已查+全體啟動完）；\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（防呆:0名待啟動者）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原03A）；\[INT\_STACK\] INT\_STACK 中斷LIFO（pop返03A續跑）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原位）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）  
- 下游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（03A完畢）；\[INT\_STACK\] INT\_STACK 中斷LIFO（受傷/護甲/分裂/逃脫）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：1120,720

### \[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動

- 狀態：未做  
- 說明： 玩家：睇存活 Runner 二動，必要時處理分傷／護甲／分裂中斷（亦可開系統選單）。系統：`03A` 全完後，全體存活 Runner 再行一次 Attack 或 Move；途中觸發中斷進 `INT_STACK` 完畢必返本節點續跑。出口：`CHECK_WIN_LOSS`／`INT_STACK`／`IN_GAME_MENU`。  
- 驗收條件： 只有 Runner 二動，唔重複全場；Runner 二動擊中／殺死倖存者能正常走 `INT_STACK` 並返 `03B` 續跑。法典：`NODE_FH4_03`。  
- 證據：（未有）  
- 上游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分:03A後）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原03B）；\[INT\_STACK\] INT\_STACK 中斷LIFO（pop返03B續跑）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原位）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）  
- 下游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（03B完畢）；\[INT\_STACK\] INT\_STACK 中斷LIFO（Runner二動受傷/分裂）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：1120,500

### \[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪

- 狀態：未做  
- 說明： 玩家：睇逐點抽卡刷怪（亦可開系統選單）。系統：進階段鎖定 `spawn_queue_snapshot`（新進場 Necromancer 點本回合唔重刷），依順時針逐枚啟用 Spawn Token 抽卡（同格多枚獨立），以 `pending_next_zone_draws` 計數佇列處理 Double Spawn 累加與尾格回繞；模型耗盡或 Necromancer 進場／池空再抽一律壓入 `INT_STACK`。全部刷怪完畢後，若 `quest.cabals_enabled == true`，於本階段末（進 `04` 前）結算相距 Range 0–1 黑暗儀式逃脫。途中中斷完畢必返本節點續跑剩餘刷怪點。出口：`CHECK_WIN_LOSS`／`INT_STACK`／`IN_GAME_MENU`。  
- 驗收條件： 第 1 點抽中 Necromancer 唔會吞掉第 2–4 點；同格 2 張 Double 下格抽 4、3 張抽 6；Cabals 敗北早於 End Phase 勝利。法典：`HOOK-F04`、`PATCH-F04`、`PATCH-F05`、`F-ADJ-04/13/14`。  
- 證據：（未有）  
- 上游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分:03B後）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原03C）；\[INT\_STACK\] INT\_STACK 中斷LIFO（pop返03C續跑）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原位）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）  
- 下游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（03C完畢）；\[INT\_STACK\] INT\_STACK 中斷LIFO（Necro/額外啟動）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：1120,280

### \[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生

- 狀態：未做  
- 說明： 玩家：回合收尾（亦可開系統選單）。系統：清除全圖普通 `noise_tokens` 歸還 18 枚實體池（**保留 `loud_zone_id` 跨回合存續**）；全體需重裝武器自動免費重裝（`is_loaded=true`）；結算 `Regeneration`（存活者清零 Wounds）；檢查任務 End Phase 勝利條件（如 Quest 4 全體初始倖存者齊集無怪黃 Vault）。註：本階段純屬收尾，不觸發 7 大中斷。出口：`CHECK_WIN_LOSS`／`IN_GAME_MENU`。  
- 驗收條件： 噪音池永唔超 18；`Loud` 跨 End Phase 唔會被清；Quest 4 End Phase 勝利條件正確觸發。法典：`SSOT`、`NODE_FH1_04`、`PATCH-F06B`。  
- 證據：（未有）  
- 上游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分:03C後）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原04）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原位）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音（約束）；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）  
- 下游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（04完畢）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：1480,280

### \[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流

- 狀態：未做  
- 說明： 玩家：無需操作。系統：每次階段完畢或中斷結算後查：① 全 Quest Objectives 達成（含撤離任務全存活者撤離）→ `WIN`；② `count(is_alive == true) == 0`（絕唔以 `is_in_play == 0` 判敗）、場上達 6 刷怪點有 Necromancer 逃脫、或 Quest 特規敗北（如 Quest 4 任一人亡）→ `LOSS`。**一次性守衛**：同一 `win_loss_checked_for`／`interrupt_check_token` 只查一次，返 `SURVIVOR_ACT_END`／`INT_STACK` 時帶已查旗標，接收方唔准再送查形成死循環。出口：`F_STATE_99`／`SURVIVOR_ACT_END`／`F_STATE_02`／`F_STATE_03B`／`F_STATE_03C`／`F_STATE_04`／`F_STATE_01`／`INT_STACK`。  
- 驗收條件： 任一檢查點勝負已分即刻停機入 `99`；最後一人撤離判 WIN 唔誤判 LOSS；中斷後勝負未分必返 `INT_STACK` 彈回原呼叫點，絕唔跳階段亦唔重複送查。法典：`F_STATE_99`、`PATCH-F01`、`F-ADJ-01/26`。  
- 證據：（未有）  
- 上游：\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流（win\_loss\_checked\_for未查:送查一次）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（03A完畢）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（03B完畢）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（03C完畢）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（04完畢）；\[INT\_STACK\] INT\_STACK 中斷LIFO（interrupt\_check\_token未查:送查一次）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）  
- 下游：\[F\_STATE\_99\] F\_STATE\_99\_GAME\_OVER 終止（勝負已分）；\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流（未分+已查旗標:分流下一位或進03A）；\[F\_STATE\_02\] F\_STATE\_02\_PLAYERS 玩家階段（未分:玩家階段）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（未分:03A後）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（未分:03B後）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（未分:03C後）；\[F\_STATE\_01\] F\_STATE\_01\_ROUND\_START 回合重置（未分:04後新回合）；\[INT\_STACK\] INT\_STACK 中斷LIFO（未分+token已查:只pop一次）  
- 結局節點：否  
- 位置：1480,500

### \[F\_STATE\_99\] F\_STATE\_99\_GAME\_OVER 終止

- 狀態：未做  
- 說明： 玩家：入結算畫面。系統：鎖死 WIN／LOSS 同原因，立即停止狀態機與一切剩餘中斷／刷怪。出口：`APP_RESULT`。  
- 驗收條件： 終止後唔再有任何刷怪、移動或彈窗。法典：`F_STATE_99`。  
- 證據：（未有）  
- 上游：\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（勝負已分）  
- 下游：\[APP\_RESULT\] APP\_RESULT 結算WIN/LOSS（顯示結算）  
- 結局節點：是  
- 位置：1480,720

---

## 分組：中斷與決策

### \[INT\_STACK\] INT\_STACK 中斷LIFO

- 狀態：未做  
- 說明： 玩家：處理彈出事件。系統：壓入 `InterruptFrame(caller_state, payload)`，統一經本節點 `push()` 分發至對應 `INT_*` 節點或 `PENDING_INPUT`（凡子中斷觸發另個子中斷，如 `WOUND_ALLOC` 觸發逐人 `INT_ARMOR_ROLL`、或 `INT_AAAHH_SPAWN`/`INT_NECROMANCER` 池空觸發 `INT_EXTRA_ACT`，一律經本節點 `push` 新 Frame，嚴禁繞過本節點直跳免導致 `pop` 多彈）。每個中斷結算完以一次性 `interrupt_check_token=<frame_id, seq>` 送 `CHECK_WIN_LOSS` 一次；CHECK 未分帶已查 token 返來即 `pop()` 精確返回原 `caller_state`（**唔准再送查**）。若 `INT_SURVIVOR_DEATH` 死亡者正係 `ACT_LOOP` 當前啟動中角色，彈回 `ACT_LOOP` 時立即終止其行動轉去 `SURVIVOR_ACT_END`。  
- 驗收條件： 巢狀中斷（如開門刷怪→抽 Necromancer→補抽模型耗盡→殺死隊友）LIFO 壓棧／彈棧 100% 平衡，無漏彈無多彈無錯跳階段，中途殺 App 讀檔可續。法典：`F-CORE`、`F-ADJ-03`。  
- 證據：（未有）  
- 上游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（觸發中斷）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（受傷/護甲/分裂/逃脫）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（Runner二動受傷/分裂）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（Necro/額外啟動）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve+token遞增）；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（未分+token已查:只pop一次）；\[INT\_XP\_LEVEL\_UP\] INT\_XP 升級7/19/43（pop）；\[INT\_BUILDING\_SPAWN\] INT\_BUILDING 開門全房刷怪（pop）；\[INT\_AAAHH\_SPAWN\] INT\_AAAHH 搜索刷Walker（pop）；\[INT\_ARMOR\_ROLL\] INT\_ARMOR 護甲/盾檢定（pop）；\[INT\_NECROMANCER\] INT\_NECRO Necromancer事件（pop）；\[INT\_EXTRA\_ACT\] INT\_EXTRA 額外啟動（pop）；\[INT\_SURVIVOR\_DEATH\] INT\_DEATH 倖存者陣亡（pop）；\[RULE\_PRIORITY\] 紅線 規則優先級（約束）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（要玩家揀）；\[INT\_XP\_LEVEL\_UP\] INT\_XP 升級7/19/43；\[INT\_BUILDING\_SPAWN\] INT\_BUILDING 開門全房刷怪；\[INT\_AAAHH\_SPAWN\] INT\_AAAHH 搜索刷Walker；\[INT\_ARMOR\_ROLL\] INT\_ARMOR 護甲/盾檢定；\[INT\_NECROMANCER\] INT\_NECRO Necromancer事件；\[INT\_EXTRA\_ACT\] INT\_EXTRA 額外啟動；\[INT\_SURVIVOR\_DEATH\] INT\_DEATH 倖存者陣亡；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（interrupt\_check\_token未查:送查一次）；\[ACT\_LOOP\] ACT\_LOOP 行動循環（pop返ACT\_LOOP）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（pop返03A續跑）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（pop返03B續跑）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（pop返03C續跑）  
- 結局節點：否  
- 位置：1840,280

### \[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停

- 狀態：未做  
- 說明： 玩家：必須完成選擇先行得落去（亦可開系統選單）。系統：暫停原流程並立即自動存檔待決策狀態，涵蓋全部 **11 個子決策節點（覆蓋 12 類場景）**：開局分裝、分傷、護甲盾牌重擲棄裝、等長路徑、分裂補怪、拆刷怪點、升級選技、開門房序、戰鬥／戰術多選、背包滿／搜索溢出棄裝、Destiny 棄 Aaahh。出口：依決策類型進子節點，`resolve` 後返 `INT_STACK`（或開局 `F_STATE_00`）／`IN_GAME_MENU`。  
- 驗收條件： 11 個子決策彈窗均不可未揀跳過；任何一個彈窗開住時殺 App 重開必重現同一彈窗。法典：`F-ADJ-02/03/04/09`、`PATCH-F02`、`PATCH-F06A`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO（要玩家揀）；\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（守衛:start\_equip\_allocated=false）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（還原待決策彈窗）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（返原彈窗）；\[START\_EQUIP\_ALLOC\] START\_EQUIP\_ALLOC 開局灰背裝分配（resolve）；\[WOUND\_ALLOC\] WOUND\_ALLOC 同格/誤傷分傷（resolve）；\[ARMOR\_DEFENSE\_CHOICE\] ARMOR\_DEFENSE 護甲/盾/重擲/棄裝（resolve）；\[PATH\_CHOICE\] PATH\_CHOICE 等長路徑方向（resolve）；\[SPLIT\_CHOICE\] SPLIT\_CHOICE 分裂補怪分配（resolve）；\[NECRO\_REMOVE\] NECRO\_REMOVE 揀拆刷怪點（resolve）；\[LEVEL\_UP\_CHOICE\] LEVEL\_UP\_CHOICE 升橙/升紅選技（resolve）；\[ROOM\_ORDER\_CHOICE\] ROOM\_ORDER 開門房序選擇（resolve）；\[COMBAT\_TACTIC\_CHOICE\] COMBAT\_TACTIC 優先層/三手/龍膽多選（resolve）；\[BACKPACK\_OVERFLOW\_CHOICE\] BACKPACK\_OVERFLOW 背包滿/搜索溢出棄裝（resolve）；\[DESTINY\_AAAHH\_CHOICE\] DESTINY\_AAAHH Destiny棄Aaahh選擇（resolve）；\[SSOT\_CORE\] 紅線 SSOT單一真相（約束）；\[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔（約束）  
- 下游：\[START\_EQUIP\_ALLOC\] START\_EQUIP\_ALLOC 開局灰背裝分配；\[WOUND\_ALLOC\] WOUND\_ALLOC 同格/誤傷分傷；\[ARMOR\_DEFENSE\_CHOICE\] ARMOR\_DEFENSE 護甲/盾/重擲/棄裝；\[PATH\_CHOICE\] PATH\_CHOICE 等長路徑方向；\[SPLIT\_CHOICE\] SPLIT\_CHOICE 分裂補怪分配；\[NECRO\_REMOVE\] NECRO\_REMOVE 揀拆刷怪點；\[LEVEL\_UP\_CHOICE\] LEVEL\_UP\_CHOICE 升橙/升紅選技；\[ROOM\_ORDER\_CHOICE\] ROOM\_ORDER 開門房序選擇；\[COMBAT\_TACTIC\_CHOICE\] COMBAT\_TACTIC 優先層/三手/龍膽多選；\[BACKPACK\_OVERFLOW\_CHOICE\] BACKPACK\_OVERFLOW 背包滿/搜索溢出棄裝；\[DESTINY\_AAAHH\_CHOICE\] DESTINY\_AAAHH Destiny棄Aaahh選擇；\[INT\_STACK\] INT\_STACK 中斷LIFO（resolve+token遞增）；\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（完成起始裝備分配）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（開啟選單）  
- 結局節點：否  
- 位置：1840,560

### \[INT\_XP\_LEVEL\_UP\] INT\_XP 升級7/19/43

- 狀態：未做  
- 說明： 玩家：19 橙（2 選 1）、43 紅（3 選 1）經 `INT_STACK` 觸發 `PENDING_INPUT → LEVEL_UP_CHOICE` 選技能。系統：7 黃即時 \+1 AP 可用；技能即時生效；\>43 溢出唔重計（預留 `ultrared_enabled=false`）。出口：返 `INT_STACK (pop)`。  
- 驗收條件： 升級即時觸發唔等回合完，升橙／紅必彈選技窗。法典：`NODE_FH3_05`、`F-ADJ-12`、`HOOK-F05`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,40

### \[INT\_BUILDING\_SPAWN\] INT\_BUILDING 開門全房刷怪

- 狀態：未做  
- 說明： 玩家：首次開普通建築門，經 `INT_STACK` 觸發 `PENDING_INPUT → ROOM_ORDER_CHOICE` 逐房指定抽卡次序。系統：按指定順序以 `pending_next_zone_draws` 計數佇列抽卡刷怪（支援單房與尾房回繞）；Vault 唔刷、重鎖再開唔重刷；遇模型耗盡或 Necromancer 經 `INT_STACK` 壓入子中斷。出口：返 `INT_STACK (pop)`。  
- 驗收條件： 多房建築可自定房序，單房抽 Double 原地回繞抽 2 張，喪屍真上板。法典：`NODE_FH2_03`、`PATCH-F04`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,200

### \[INT\_AAAHH\_SPAWN\] INT\_AAAHH 搜索刷Walker

- 狀態：未做  
- 說明： 玩家：搜索抽中 `Aaahh!!`（具 `Destiny` 者先經 `INT_STACK` 觸發 `PENDING_INPUT → DESTINY_AAAHH_CHOICE` 揀棄置重抽或接受）。系統：唔棄置時放 1 Walker；若 `miniature_pool.walker == 0`，經 `INT_STACK` 壓入 `INT_EXTRA_ACT`（不觸發 `Zombie link`）；不中斷 `Search: +1 card` 餘卡抽取及免費整理。出口：返 `INT_STACK (pop)`。  
- 驗收條件： `Destiny` 可棄 `Aaahh!!`；池空經 `INT_STACK` 壓入 Walker 額外啟動；雙空牌庫安全回傳 0 卡唔當機。法典：`NODE_FH2_02`、`PATCH-F08`、`F-ADJ-24/25`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,360

### \[INT\_ARMOR\_ROLL\] INT\_ARMOR 護甲/盾檢定

- 狀態：未做  
- 說明： 玩家：如需選擇護甲／盾牌重擲或替代值、`Lucky` 重擲或 `Is that all you've got?` 棄裝，經 `INT_STACK` 觸發 `PENDING_INPUT → ARMOR_DEFENSE_CHOICE`。系統：於 `WOUND_ALLOC` 分配完各人承受發數後，逐人壓入本節點走 4 層減傷管線與雙模式參數（`ZOMBIE_ATTACK` 每傷 1 骰 vs `FRIENDLY_FIRE` 每發 1 骰抵整發 `weapon.damage`），**護甲檢定先於扣血落地**；Abomination 跳過第 3 層護甲但不跳過第 2 層 `Tough` 與第 4 層棄裝；Dragon Fire 跳過全管線；剩餘傷口令 `wounds >= 3` 時經 `INT_STACK` 壓入 `INT_SURVIVOR_DEATH`。出口：返 `INT_STACK (pop)`。  
- 驗收條件： Crossbow (Damage 2\) 1 發誤傷只擲 1 粒護甲骰（0 傷或 2 傷，絕無 1 傷）；先分傷 → 再護甲 → 最後扣血／死亡。法典：`PATCH-F02`、`PATCH-F06A`、`F-ADJ-03/09`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO；\[SKILLS\_HOOK\] 紅線 80技能覆寫（約束）  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,520

### \[INT\_NECROMANCER\] INT\_NECRO Necromancer事件

- 狀態：未做  
- 說明： 玩家：擊殺後經 `INT_STACK` 觸發 `PENDING_INPUT → NECRO_REMOVE` 揀拆邊個 Spawn Zone。系統：池 \> 0 進場加點並即時補抽 1 張卡（撞 Double Spawn 入 `pending_next_zone_draws += 2`，新點本回合唔重刷）；池 \== 0 不加點不補抽，經 `INT_STACK` 壓入 `INT_EXTRA_ACT` 令全場 Necromancer 額外啟動；僅 `is_active == true` 之點為逃脫目標；到達逃脫點啟動時 **Escape 優先於 Attack**，翻紅點並即查 6 點敗北。出口：返 `INT_STACK (pop)`。  
- 驗收條件： 5 條分支全數通過；逃脫優先攻擊；只去已啟用刷怪點；池空壓棧唔多彈。法典：`NODE_FH4_05`、`PATCH-F05`、`F-ADJ-13/18/19`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,680

### \[INT\_EXTRA\_ACT\] INT\_EXTRA 額外啟動

- 狀態：未做  
- 說明： 玩家：睇額外啟動（若為抽中 Extra Activation 卡且有隊員具 `Zombie link`，保存 `zombie_link_saved_context` 後該隊員先插隊入 `ACT_LOOP` 完整行 1 回合，結束還原原上下文再行喪屍額外啟動）。系統：Extra Activation 卡（Blue 無效）或刷怪／開門／`Aaahh!!` 模型耗盡觸發，允許連續連鎖；分裂缺模型絕唔觸發；模型耗盡唔觸發 `Zombie link`。出口：`ACT_LOOP`（Zombie link 插隊）／`INT_STACK (pop)`。  
- 驗收條件： 抽卡觸發 `Zombie link` 先插隊再怪動且原啟動者上下文完整保留；模型耗盡唔觸發 `Zombie link`。法典：`NODE_FH4_04`、`F-ADJ-16/25`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO；\[ACT\_LOOP\] ACT\_LOOP 行動循環（Zombie link插隊結束）  
- 下游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（Zombie link插隊回合）；\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,840

### \[INT\_SURVIVOR\_DEATH\] INT\_DEATH 倖存者陣亡

- 狀態：未做  
- 說明： 玩家：睇陣亡結算。系統：`wounds >= 3`（或 Dragon Fire 直接致死）立即設 `is_alive = false`、`zone_id = null`，移除模型、棄置全部裝備並以 `is_in_play` 存活者重算 `team_max_danger_level`。出口：統一返 `INT_STACK (pop)`（由 `INT_STACK` 先送 `CHECK_WIN_LOSS` 查全滅／Quest 4 陣亡即敗，未分先 pop 返原呼叫點；若死者係 `ACT_LOOP` 當前啟動者才終止行動去 `SURVIVOR_ACT_END`）。  
- 驗收條件： 喪屍階段死人唔會錯跳返玩家階段；全滅或 Quest 4 陣亡立即 LOSS；危險等級即時回落。法典：`INT_SURVIVOR_DEATH`、`PATCH-F01`、`F-ADJ-26`。  
- 證據：（未有）  
- 上游：\[INT\_STACK\] INT\_STACK 中斷LIFO  
- 下游：\[INT\_STACK\] INT\_STACK 中斷LIFO（pop）  
- 結局節點：否  
- 位置：2200,1000

### \[ESCAPE\] ESCAPE 撤離Exit Zone

- 狀態：未做  
- 說明： 玩家：**三條件守衛同時成立先可進入**：① 當前角色處於回合末（AP 用完或主動結束）② 位於無喪屍之 Exit Zone ③ 任務前置目標全部完成（如 Quest 7）；任一唔成立入口鎖定，行動中途唔准進入。成立時耗 0 AP 撤離。系統：設 `has_escaped = true`、`zone_id = null`（移離版面、裝備跟走、唔再計噪音或被打），重算 `team_max_danger_level`。出口：`SURVIVOR_ACT_END`。  
- 驗收條件： 撤離者唔留盤上；最後一人撤離判 WIN 唔誤判 LOSS；行動中途與前置未完皆不可撤離。法典：`NODE_FH2_08`、`PATCH-F01`、`F-ADJ-20`。  
- 證據：（未有）  
- 上游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（守衛:回合末+無怪Exit+前置完成）  
- 下游：\[SURVIVOR\_ACT\_END\] SURVIVOR\_ACT\_END 一位啟動完分流  
- 結局節點：否  
- 位置：2560,40

### \[START\_EQUIP\_ALLOC\] START\_EQUIP\_ALLOC 開局灰背裝分配

- 狀態：未做  
- 說明： 玩家：開局手動自由分配 6 張灰背起始裝備（1 Hammer, 1 Mana Blast, 1 Short Bow, 3 Short Swords），每人至少 1 張。系統：驗證每人 \>= 1 張，將 `start_equip_allocated` 設為 `true`，剩餘未派發者自動洗入裝備牌庫。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 2–6 人局皆強制每人至少 1 張；未派卡出現在後續裝備牌庫內。法典：`F-ADJ-02`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,160

### \[WOUND\_ALLOC\] WOUND\_ALLOC 同格/誤傷分傷

- 狀態：未做  
- 說明： 玩家：分配同格喪屍攻擊傷口或遠程／魔法友軍誤傷命中予同格存活隊友。系統：驗證分配總數完全等於來襲總傷／總 Miss 數，次序鎖死為「**先分傷指定各人承受發數 → resolve 回 `INT_STACK` 逐人 `push(INT_ARMOR_ROLL)` 結算護甲／盾／棄裝 → 最後落地剩餘傷口／死亡**」，唔准分傷即直接扣血。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 總傷唔多唔少；遠程誤傷絕唔傷射手本人；分傷後必經護甲檢定先扣血。法典：`F-ADJ-03`、`NODE_FH3_03`、`NODE_FH4_01`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,280

### \[ARMOR\_DEFENSE\_CHOICE\] ARMOR\_DEFENSE 護甲/盾/重擲/棄裝

- 狀態：未做  
- 說明： 玩家：穿甲＋持盾時二選一（用護甲值並重擲 1 次 OR 改用盾牌護甲值不重擲）；決定是否用 `Lucky` 重擲或 `Is that all you've got?` 揀棄邊張裝備抵餘傷。系統：按玩家選擇套用第 3／4 層減傷管線。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 盾牌二選一、Lucky 疊加與棄裝抵傷均由玩家實操選擇，唔自動亂棄裝備。法典：`PATCH-F02`、`PATCH-F06A`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,400

### \[PATH\_CHOICE\] PATH\_CHOICE 等長路徑方向

- 狀態：未做  
- 說明： 玩家：揀 Abomination 或 Necromancer 遇等長最短路徑（或等距逃脫點）時嘅前進方向。系統：按玩家選擇移動。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： Abomination 與 Necromancer 永唔分裂，等距時必彈窗唔自動亂揀。法典：`F-ADJ-03`、`NODE_FH4_02`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,520

### \[SPLIT\_CHOICE\] SPLIT\_CHOICE 分裂補怪分配

- 狀態：未做  
- 說明： 玩家：喪屍分裂缺模型時，分配最後補怪去邊一隊同不均等隊伍去邊個方向。系統：扣清餘下模型並移動，絕唔觸發 Extra Activation。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 模型池上限啱；分裂缺模型 0 次額外啟動。法典：`F-ADJ-03/04`、`NODE_FH4_02`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,640

### \[NECRO\_REMOVE\] NECRO\_REMOVE 揀拆刷怪點

- 狀態：未做  
- 說明： 玩家：擊殺 Necromancer 後，從場上所有 Spawn Zone（含其自身 Necromancer 點）中揀移除 1 個。系統：拆點並更新總數；若其自身 Necromancer 點未被拆則翻為標準紅點。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 只拆合法點一次；未拆之 Necromancer 點正確翻紅。法典：`F-ADJ-03`、`NODE_FH4_05`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,760

### \[LEVEL\_UP\_CHOICE\] LEVEL\_UP\_CHOICE 升橙/升紅選技

- 狀態：未做  
- 說明： 玩家：XP 達 19（橙 2 選 1）或 43（紅 3 選 1）時揀選解鎖技能。系統：寫入已解鎖技能清單並即時生效。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 選完即刻可於同一行動回合使用該技能。法典：`NODE_FH3_05`、`HOOK-F05`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,880

### \[ROOM\_ORDER\_CHOICE\] ROOM\_ORDER 開門房序選擇

- 狀態：未做  
- 說明： 玩家：首次開啟多房普通建築門時，逐一指定各未揭露房間嘅抽卡順序。系統：依選定順序驅動 `INT_BUILDING_SPAWN` 與 Double Spawn 傳遞。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 抽中 Double Spawn 時準確落於玩家指定嘅下一間房。法典：`NODE_FH2_03`、`PATCH-F04`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,1000

### \[COMBAT\_TACTIC\_CHOICE\] COMBAT\_TACTIC 優先層/三手/龍膽多選

- 狀態：未做  
- 說明： 玩家：處理 3 類行動決策：① 遠程／魔法同優先層多目標先後（含 Priority 2 同時有 Fatty 與 Abomination）；② Three Hands／`Spellbook` 每次行動前揀最多 2 張生效卡；③ 場上已有 4 枚龍膽池再放時揀移邊 1 枚。系統：鎖定選擇後交回行動結算。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： Three Hands 嚴禁同時觸發 3 張；4 龍膽池滿必先移舊池；Priority 2 可先選殺 Fatty。法典：`F-ADJ-04/09`、`PATCH-F03`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,1120

### \[BACKPACK\_OVERFLOW\_CHOICE\] BACKPACK\_OVERFLOW 背包滿/搜索溢出棄裝

- 狀態：未做  
- 說明： 玩家：8 格 Dashboard 已滿時搜索、交易或拾取 Vault 物品獲得新卡，揀棄邊張舊裝備定係直接棄置新卡。系統：新卡入 `pending_overflow_card` 暫存唔准消失；玩家揀完先落地，棄卡入棄牌堆；未揀唔准繼續行動或被存檔覆蓋。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： 滿格搜索／拾取新卡唔會吞卡消失；殺 App 重開彈窗同暫存卡一致。法典：`HOOK-F02`、`F-ADJ-09`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,1240

### \[DESTINY\_AAAHH\_CHOICE\] DESTINY\_AAAHH Destiny棄Aaahh選擇

- 狀態：未做  
- 說明： 玩家：具 `Destiny`（本回合未用）搜索抽中 `Aaahh!!` 時，揀棄置重抽 1 張定係接受刷 Walker。系統：棄置則消耗本回合 `Destiny`、將 `Aaahh!!` 入棄牌堆並重抽 1 張（若再抽中 `Aaahh!!` 因本回合 `Destiny` 已耗即直接結算刷怪，絕唔無限 loop；牌庫雙空安全回傳 0 卡）；接受則交 `INT_AAAHH_SPAWN` 放 Walker 或池空壓入 `INT_EXTRA_ACT`。出口：返 `PENDING_INPUT (resolve)`。  
- 驗收條件： Destiny 每回合限 1 次可棄可唔棄；重抽唔無限循環；雙空牌庫唔當機。法典：`NODE_FH2_02`、`PATCH-F08`、`F-ADJ-24/25`。  
- 證據：（未有）  
- 上游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停  
- 下游：\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（resolve）  
- 結局節點：否  
- 位置：2560,1360

---

## 分組：架構紅線

### \[RULE\_PRIORITY\] 紅線 規則優先級

- 狀態：未做  
- 說明： 玩家：唔使操作。系統：嚴格依序覆寫 `Quest Special Rules > Skill / Equipment Card Rules > Core Rules > Game Round Summary`（`F-ADJ-26` 全域鐵律：之後相關情況一律先依照 Quest 規則）。出口：約束 `ACT_LOOP`／`F_STATE_03A`／`03B`／`03C`／`04`／`INT_STACK`／`CHECK_WIN_LOSS`。  
- 驗收條件： 衝突測試 100% 跟層級次序。法典：`SPEC_LOCK_V4_FANTASY.md`、`F-ADJ-26`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（約束）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（約束）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（約束）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（約束）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（約束）；\[INT\_STACK\] INT\_STACK 中斷LIFO（約束）；\[CHECK\_WIN\_LOSS\] CHECK\_WIN\_LOSS 全域勝負分流（約束）  
- 結局節點：否  
- 位置：40,1240

### \[SSOT\_CORE\] 紅線 SSOT單一真相

- 狀態：未做  
- 說明： 玩家：唔使操作。系統：`round_number`、`current_phase`、`has_escaped`、`pending_next_zone_draws`、`loud_zone_id`、一次性守衛旗標、AP、噪音、牌庫、模型池、中斷堆疊只存於核心引擎一份，UI 絕唔私藏狀態。出口：約束 `APP_LOAD`／`F_STATE_00`／`ACT_LOOP`／`INT_STACK`／`PENDING_INPUT`／`IN_GAME_MENU`。  
- 驗收條件： 存讀檔前後全部 SSOT 欄位與 4 大子引擎續行佇列 100% 一致。法典：`SPEC_LOCK_V4_FANTASY.md` 第三章。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（約束）；\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（約束）；\[ACT\_LOOP\] ACT\_LOOP 行動循環（約束）；\[INT\_STACK\] INT\_STACK 中斷LIFO（約束）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（約束）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（約束）  
- 結局節點：否  
- 位置：400,1240

### \[TOPOLOGY\_NOISE\] 紅線 拓撲/LOS/噪音

- 狀態：未做  
- 說明： 玩家：唔使操作。系統：N/S/E/W 直線 LOS、Vault 門永 `blocks_los=true`、嚴禁對角移動、Vault 噪音與 BFS 連通、18 枚實體噪音池、全圖 0 噪音不動守衛。出口：約束 `ACT_LOOP`／`F_STATE_03A`／`03B`／`03C`／`04`。  
- 驗收條件： 隔牆與 Vault 門唔透視；全圖零噪音唔分裂；噪音池永唔超 18。法典：`HOOK-F01`、`PATCH-F07`、`F-ADJ-04`\~`06`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（約束）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（約束）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（約束）；\[F\_STATE\_03C\] F\_STATE\_03C 順時針刷怪（約束）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（約束）  
- 結局節點：否  
- 位置：760,1240

### \[SKILLS\_HOOK\] 紅線 80技能覆寫

- 狀態：未做  
- 說明： 玩家：使用技能。系統：80 項官方技能優先核心、即時生效、嚴守戰鬥擲骰管線與受創減傷 4 層管線及 `F-ADJ-15/16/21/22/23/24`。出口：約束 `ACT_LOOP`／`F_STATE_01`／`03A`／`03B`／`04`／`INT_ARMOR_ROLL`。  
- 驗收條件： 80 項技能逐項寫測試覆蓋，唔抽樣，連同 `EXT-01`\~`EXT-15` 全數 `EXIT_CODE=0`。法典：`HOOK-F05`、`PATCH-F06`、`ZOMBICIDE_V4_FANTASY_SYSTEM_TEST_REPORT.md`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[ACT\_LOOP\] ACT\_LOOP 行動循環（約束）；\[F\_STATE\_01\] F\_STATE\_01\_ROUND\_START 回合重置（約束）；\[F\_STATE\_03A\] F\_STATE\_03A 喪屍Attack後Move（約束）；\[F\_STATE\_03B\] F\_STATE\_03B Runner第二次行動（約束）；\[F\_STATE\_04\] F\_STATE\_04\_END 清噪音/重裝/再生（約束）；\[INT\_ARMOR\_ROLL\] INT\_ARMOR 護甲/盾檢定（約束）  
- 結局節點：否  
- 位置：1120,1240

### \[DATA\_JSON\] 紅線 JSON數據層

- 狀態：未做  
- 說明： 玩家：唔使操作。系統：倖存者（含 `custom_fantasy_01`–`04`）／71 裝備／54 喪屍／Quest 0–10 純數據 Schema，零硬編碼。**硬護欄 `[DATA_LOCK_REQUIRED]`**：4 張 Enchantment（`Healing`, `Invisibility`, `Repulse`, `Speed`）、6 張食物卡、4 張 `Torch`、6 張 `Plenty Of Arrows / Bolts` 入檔前必先核對黑死病第一版實體卡面原文並獲用戶確認，禁止 AI 腦補或套用 S1 規則。出口：約束 `APP_BOOT`／`APP_LOAD`／`APP_QUEST`／`F_STATE_00`。  
- 驗收條件： 欄位齊、張數啱、零硬編碼、20 張實體卡面原文已獲確認鎖定。法典：`HOOK-F06`、`PATCH-F10`、`F-ADJ-17`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（約束）；\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（約束）；\[APP\_QUEST\] APP\_QUEST 揀Quest 0-10（約束）；\[F\_STATE\_00\] F\_STATE\_00\_SETUP 鋪圖/派裝備/洗牌（約束）  
- 結局節點：否  
- 位置：1480,1240

### \[DUMB\_UI\_SAVE\] 紅線 Dumb UI/即時存檔

- 狀態：未做  
- 說明： 玩家：隨時殺 App 再開。系統：UI 只負責渲染同派發指令，核心 100% 純邏輯零 DOM 依賴；每行動／抽牌／彈窗即存 `localStorage`，支援 `.json` 匯出／匯入；手機觸控禁於 `touchstart` 調 `preventDefault()`。出口：約束 `APP_LOAD`／`ACT_LOOP`／`PENDING_INPUT`／`IN_GAME_MENU`／`INT_STACK`。  
- 驗收條件： 殺 App 返最後一步唔重抽；手機橫屏 2.5D 觸控順暢唔透底。法典：`SSOT`、`zombicide_v4.md` 第三章。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[APP\_LOAD\] APP\_LOAD 讀檔還原current\_phase（約束）；\[ACT\_LOOP\] ACT\_LOOP 行動循環（約束）；\[PENDING\_INPUT\] PENDING\_INPUT 玩家決策暫停（約束）；\[IN\_GAME\_MENU\] IN\_GAME\_MENU 局內系統選單（約束）；\[INT\_STACK\] INT\_STACK 中斷LIFO（約束）  
- 結局節點：否  
- 位置：1840,1240

### \[EXPANSION\_GATE\] 擴充門檻 新內容先入法典

- 狀態：未做  
- 說明： 玩家：日後加擴充（如 Wulfsburg／Cabals）。系統：新規則必先入 `SPEC_LOCK_V4_FANTASY.md`、過拓撲核對、補 Hook 測試並重跑舊版回歸測試。出口：返 `APP_BOOT`。  
- 驗收條件： 未入法典唔准入執行圖。法典：`SPEC_LOCK_V4_FANTASY.md`。  
- 證據：（未有）  
- 上游：\[OVERVIEW\] Fantasy 可執行版總覽（法典壓縮）（約束）  
- 下游：\[APP\_BOOT\] APP\_BOOT 載入/校驗數據/查存檔（新內容入局）  
- 結局節點：否  
- 位置：2200,1240
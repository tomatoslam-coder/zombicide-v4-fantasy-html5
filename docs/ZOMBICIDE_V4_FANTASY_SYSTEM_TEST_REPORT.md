# **Zombicide V4 / Fantasy (Black Plague) — 獨立三讀審計與極端環境測驗報告**

## **系統測試報告識別碼：ZOMBICIDE\_V4\_FANTASY\_SYSTEM\_TEST\_REPORT**

* 專案版本：Zombicide V4 第二階段 — Fantasy（Black Plague）  
* 審計日期：2026-12-28 12:10 (HKT)  
* 權威規則來源：rulebook-black-plague (1).pdf（官方第一版，56 頁）  
* 對應規格藍圖：[SPEC\_LOCK\_V4\_FANTASY.md](https://docs.google.com/document/d/143TuanUA2NGkJYyccKIv8t0Shye62urpviqN8QgT5CY/edit)  
* 對應鎖定日誌：[ZOMBICIDE\_V4\_FANTASY\_SPEC\_LOCK\_LOG.md](https://docs.google.com/document/d/1oujFBWcqN38wkkvtRjh_yYUqybTX2bknRxMVcKjnGWo/edit)  
* 審計狀態：PATCHED & VERIFIED（15 / 15 極端環境測驗於套用 PATCH-F01 \~ F10 與 F-ADJ-18 \~ F-ADJ-26 後全部閉環 PASS；僅留 20 張實體裝備卡面原文標記為 \[DATA\_LOCK\_REQUIRED\]，須於建立 fantasy\_equipment\_cards.json 前核對實體卡面）

# **一、三讀審計總覽（初審 vs 修補後）**

## **1\. 初審缺陷檢出**

* 初審嚴格比對官方規則書第一版及規格藍圖草案，共檢出 6 項 P0 致命缺陷／規則衝突（RFC-F01 \~ RFC-F06）及 5 項 P1 規格漏洞（RFC-F07 \~ RFC-F10）。  
* 初始 15 項極端邊界壓力測驗矩陣中，初審狀態僅有 2 項 PASS、3 項 PARTIAL，高達 10 項判定為 FAIL，顯示在底層傷害管線、目標優先序判定、生成回繞機制及狀態機生命週期存在多重漏洞。

## **2\. 修補成果與閉環驗證**

* 全數 10 項工程修補程式（PATCH-F01 至 PATCH-F10）與 9 項新增裁決（F-ADJ-18 至 F-ADJ-26）經由三階段深度推演，已獲完全確認並全量回寫至規格藍圖 [SPEC\_LOCK\_V4\_FANTASY.md](https://docs.google.com/document/d/143TuanUA2NGkJYyccKIv8t0Shye62urpviqN8QgT5CY/edit) 與鎖定日誌 [ZOMBICIDE\_V4\_FANTASY\_SPEC\_LOCK\_LOG.md](https://docs.google.com/document/d/1oujFBWcqN38wkkvtRjh_yYUqybTX2bknRxMVcKjnGWo/edit)。  
* 15 項極端壓力測試案例經修補後全數轉為 PASS（15 / 15 PASS），達到邏輯規範層次之完全閉環。

## **3\. 反覆寫鎖定保證（Anti-Overwrite Lock）**

* 基礎資料集完整保留：既有 65 隻喪屍模型庫限制、71 張裝備卡、54 張喪屍卡、80 項技能定義，以及先前鎖定之裁決 F-ADJ-01 至 F-ADJ-17（包括 F-ADJ-16 Born leader 嚴格同回合限觸發一次限制）均完整保留，零非預期改動。  
* 確立 F-ADJ-26 全域最高準則：爾後任何引擎衝突或劇本特殊狀況，一律優先遵循 Quest 特殊規則執行（Quest Specific Rules Override Core Rules）。

# **二、15 項極端環境壓力測試矩陣（EXT-01 至 EXT-15，供 AG M1 必測用例）**

本測試矩陣作為 Antigravity (AG) M1 無頭核心（Headless Engine）單元測試之黃金參考用例集。

| 測驗 ID | 極端輸入狀態 (Input State) | 規則書依據與鎖定條款 | 預期確定輸出 (Expected Output & Invariant) | 初審狀態 | 修補後狀態 |
| :---- | :---- | :---- | :---- | :---- | :---- |
| EXT-01 | **Damage 2 友軍誤傷 × 護甲＋盾牌**Baldric 以 Crossbow (Damage 2\) 射向同格之 Clovis (配備 Chainmail 4+ 及 Shield) 與 1 隻 Walker，擲出 1 中 1 失。 | p. 23, 34PATCH-F02 | 命中骰優先擊殺 Walker；未中骰觸發 INT\_ARMOR\_ROLL(FRIENDLY\_FIRE, hit\_count=1, damage\_per\_hit=2)。Clovis 僅能擲 1 粒護甲骰（可藉由 Shield 獲得 1 次重擲機會），擲出 4+ 則完全免傷，未達 4+ 則直接承受完整 2 點傷害（單次打擊全額結算，絕不可拆分為承受 1 傷）。 | FAIL | PASS |
| EXT-02 | **目標優先序「肉盾擋彈牆」**同格內存在 1 Fatty \+ 1 Abomination \+ 3 Runners。倖存者分別以 Damage 1 武器 (5 命中) 及 Damage 2 武器 (3 命中) 進行遠程射擊。 | p. 34PATCH-F03 | Damage 1 之 5 次命中受限於目標優先序 Priority 2，全數由 Fatty 與 Abomination 吸收（傷害不足無法擊殺），0 隻 Runner 死亡；Damage 2 之 3 次命中中，玩家可指定 1 中擊殺 Fatty，剩餘 2 中依序被 Abomination 吸收（無效），依舊 0 隻 Runner 死亡。未擊殺高優先目標前嚴禁任何傷害溢出至低優先級。 | PARTIAL | PASS |
| EXT-03 | **雙持匕首 × Barbarian × \+1 die: Melee × Roll 6 × Lucky**同格存在 4 隻喪屍，倖存者觸發多項近戰技能疊加進行打擊。 | p. 32, 52–54PATCH-F06F-ADJ-21F-ADJ-22 | Barbarian 判定以當前格喪屍數 4 取代基礎總骰（不進行雙持 ×2）；隨後疊加 \+1 die: Melee (+2) 及雙持匕首互加骰 (+2)；Lucky 重擲權利必須於爆骰結算前完成；最終數值修正後達到 6 (如擲出 5 經 \+1 修正為 6\) 觸發 Roll 6 額外連鎖投骰。 | FAIL | PASS |
| EXT-04 | **龍火 Range 0 自燒 × 4 龍膽硬上限 × 最高級陣亡**圖板已達 4 處 Dragon Bile 硬上限。Red 等級 Ann 於自格投放 Dragon Bile 並投擲 Torch，同格內有 Abomination 及具備 Low profile 技能之隊友。 | p. 16, 35, 53F-ADJ-04F-ADJ-10 | 依法自場上移除非自格之 1 處既有龍膽池至當前格；引燃產生 0 噪音標記；龍火強制跳過所有減傷與防禦管線，直接全滅 Abomination、同格 Low profile 隊友及 Ann；Ann 累計擊殺獲得 5 XP 後陣亡棄置所有裝備；team\_max\_danger\_level 即時自 Red 回落至場上存活者之最高危險等級。 | PASS | PASS |
| EXT-05 | **Vault 零視線 × 跨門噪音尋路 × 開未揭露建築門 × Shove / Lifesaver**室內外喪屍尋路跨越開放之 Vault，倖存者於 Vault 內開啟未探索普通建築門，並測試技能互動。 | p. 36, 53–54F-ADJ-05F-ADJ-06PATCH-F06 | 室外喪屍即便無視線，仍依據 total\_noise 導航經由開啟之 Vault 門（視為距離 1 之通道）移動；於 Vault 內開啟未揭露建築門將正常觸發該建築物之喪屍生成，但不可隔門進行射擊；Shove 技能可合法將喪屍推入或推出 Vault，Lifesaver 則受限於通道限制不可跨 Vault 門拉取隊友。 | PARTIAL | PASS |
| EXT-06 | **Double Spawn 三連疊加＋尾格回繞＋單房建築回繞**連續抽取 Double Spawn 卡，並測試生成序列到達最後一格時的回繞，以及單一房間建築開門生成。 | p. 26–27PATCH-F04 | 採用 pending\_next\_zone\_draws 堆疊結構：Zone 1 抽中 Double (+2)；Zone 2 連續抽取 2 張 Double (+4)；Zone 3（末端格）抽中 4 張（結算 2 張標準卡後再抽 2 張 Double，觸發 \+4）；生成序列回繞至 Zone 1 結算 4 張；單房間建築開門若抽中 Double，則直接於原地房間回繞抽取 2 張卡片。 | FAIL | PASS |
| EXT-07 | **Necromancer 連鎖風暴（5 點變 6 點＋進場補抽再中 Necromancer＋逃脫點同格有人）**場上已有 5 個生成點，新進場之 Necromancer 攜帶第 6 點進場，觸發即時補抽再度抽中 Necromancer 卡，且其逃脫點格內已有倖存者。 | p. 29–30PATCH-F05F-ADJ-18F-ADJ-19 | 放置第 6 個生成點後立即補抽，再次抽中 Necromancer 時因備用指示物池已耗盡 (Pool=0)，不可加點亦不補抽，改為直接觸發該 Necromancer 獲得額外啟動；新設置之生成點受 spawn\_queue\_snapshot 保護，本回合不重複生成；Necromancer 尋路僅錨定 is\_active==true 之逃脫點；抵達逃脫點啟動時，即便同格有倖存者，其 Escape 行為優先權高於攻擊，直接逃脫並因達到 6 點判定任務 LOSS。 | FAIL | PASS |
| EXT-08 | **全隊 Rotten ＋全圖零噪音死結＋Loud 跨回合**全隊皆處於 Rotten 隱匿狀態，全圖無任何噪音標記，且其中一名倖存者上一回合啟動了 Loud 技能。 | p. 24, 53–54PATCH-F06PATCH-F07F-ADJ-23 | 當場上不存在可見之非 Rotten 倖存者、loud\_zone\_id==null 且 max(total\_noise)==0 時，全場喪屍原地滯留不產生移動與分裂；具備 Rotten 狀態之倖存者自喪屍格離開仍須支付常規額外 AP；龍火爆炸不破除 Rotten；Loud 效果跨越 End Phase 存續，直至施放者之下一次主動回合開始時方行失效。 | FAIL | PASS |
| EXT-09 | **受創減傷 4 層管線對決 Abomination**單一倖存者同時具備 Tough, Iron hide, Leather Armor 5+, Shield, Lucky, Is that all you've got?，遭受 1 隻 Abomination 與 2 隻 Walkers 同時攻擊。 | p. 18, 23, 53–54PATCH-F06A | 傷害嚴格依照四層管線結算：1. 第一層 (Ironclad/Low profile)：無效。2. 第二層 (Tough)：成功抵消 Abomination 造成的首 1 點傷害。3. 第三層 (INT\_ARMOR\_ROLL)：Abomination 剩餘 2 點傷害無視護甲直接穿透；Walker 攻擊可觸發檢定，受 Iron hide 修正為 4+ 且疊加 Shield 與 Lucky 之重擲判定。4. 第四層 (Is that all you've got?)：倖存者可選擇棄置裝備抵消第三層穿透之剩餘傷害。 | FAIL | PASS |
| EXT-10 | **模型耗盡連鎖 Extra Activation vs 分裂缺模型 vs Zombie link**生成階段模型庫耗盡、移動分裂時模型不足，以及翻出 Extra Activation 卡時之全場觸發。 | p. 24, 28, 54F-ADJ-03F-ADJ-16 | 生成卡或開門導致模型耗盡時，放置剩餘模型後觸發該類型喪屍之 Extra Activation，此類啟動嚴禁觸發倖存者之 Zombie link；移動分裂若遇模型不足，由玩家手動指派分配走向，不觸發額外啟動；抽中 Extra Activation 喪屍卡時，具備 Zombie link 之倖存者合法插隊立即獲得 1 次完整回合行動。 | PASS | PASS |
| EXT-11 | **Exit Zone 最後倖存者撤離（Quest 0 / 5 / 6 / 7）**以 Quest 7 為例，所有前置任務目標已達成，僅剩最後 1 名存活倖存者抵達 Exit Zone 進行最終撤離。 | p. 38, 44–46PATCH-F01F-ADJ-20 | Quest 7 前置全數滿足後動態解鎖 Exit Zone；最後存活者於無喪屍之 Exit Zone 回合結束時執行撤離，系統寫入 has\_escaped=true、zone\_id=null；該倖存者 is\_alive 判定恆為 true，核心判定機制嚴禁觸發全滅失敗，直接判定關卡 WIN。 | FAIL | PASS |
| EXT-12 | **Quest 4 陣亡即敗＋6 人開局 × Cabals 逃脫與 End Phase 搶先權**Quest 4 開局設定，任一角色陣亡即失敗，同時在 End Phase 判定 Cabals 儀式生成點逃脫與勝利條件之觸發先後順序。 | p. 31, 43PATCH-F05PATCH-F09F-ADJ-26 | 依據 F-ADJ-26 全域鐵律，Quest 4 強制 6 人開局且 fail\_on\_any\_survivor\_death=true，任何角色死亡立即判定任務 LOSS；Cabals 黑暗儀式於 F\_STATE\_03C 末端結算，若觸發逃脫使地圖達 6 個生成點，其敗北判定具備最高優先權，搶先於 End Phase 之勝利檢查。 | FAIL | PASS |
| EXT-13 | **搜索連環極端邊界：Search: \+1 card 抽首張 Aaahh\!\! \+ Destiny \+ Walker 池空 \+ 裝備牌庫雙空**倖存者具備 Search: \+1 card 與 Destiny 進行搜索，首張揭露 Aaahh\!\! 且 Walker 模型庫為空，同時裝備牌庫與棄牌堆皆已無牌。 | p. 19, 28, 52, 54PATCH-F08F-ADJ-24F-ADJ-25 | 觸發 Destiny 時可於揭露瞬間直接棄置 Aaahh\!\! 並重抽，不觸發刷怪；若選擇不棄置且 Walker 模型池為 0，則全場 Walker 觸發額外啟動（嚴禁觸發 Zombie link）；此事件不中斷第 2 張額外卡片之抽取，且依然保留免費物品整理權利；若牌庫與棄牌堆全空，系統安全返回空集合 (0 卡)，核心不得崩潰。 | FAIL | PASS |
| EXT-14 | **Taunt 強拉 Runner 與 Necromancer 穿過隊友**倖存者施展 Taunt 嘲諷相鄰格之 Runner 與 Necromancer，其移動路徑上存在其他倖存者。 | p. 25, 29, 51, 54PATCH-F06C | 技能特性優先於常規尋路規則：兩隻怪物無視中間格內之其他倖存者，直接穿格撲向嘲諷者；Runner 正常執行 2 次行動（第 1 動進入嘲諷格，第 2 動直接撕咬嘲諷者）；Necromancer 之常規逃亡導航暫時被 Taunt 強制覆寫。 | FAIL | PASS |
| EXT-15 | **Spellbook Three Hands × 未裝彈 Orcish Crossbow × Trick shot**倖存者同時具備裝備卡與技能擴充手持限制，裝備未裝彈之 Orcish Crossbow，並施展 Trick shot。 | p. 17, 32, 34, 54F-ADJ-09F-ADJ-11PATCH-F06C | 倖存者每次執行行動或檢定時，系統強制鎖定最多 2 張生效手持卡片；未裝彈之 Orcish Crossbow 僅阻斷遠程攻擊 (Ranged)，不阻斷近戰打擊 (Melee)；Trick shot 技能允許雙持遠程或法術在同一次攻擊行動中分別鎖定不同格子之目標。 | PARTIAL | PASS |

# **三、交付 AG 前僅餘之資料前哨項（\[DATA\_LOCK\_REQUIRED\]）**

## **1\. 邏輯藍圖閉環狀態**

核心架構與規則藍圖 [SPEC\_LOCK\_V4\_FANTASY.md](https://docs.google.com/document/d/143TuanUA2NGkJYyccKIv8t0Shye62urpviqN8QgT5CY/edit) 經由三讀審計已達到 100% 邏輯閉環，完全滿足 Antigravity (AG) M1 無頭核心編程要求。

## **2\. 實體卡面文字核對清單（PATCH-F10 鎖定項）**

為確保資料庫建立之絕對精確，下列 20 張實體裝備卡面之英文原文嚴禁工程團隊自行臆測或沿用現代版 (Season 1\) 規範，必須於建立 `fantasy_equipment_cards.json` 前完成實體卡面核對與文字鎖定：

* 法術卡 (Enchantments / Spells \- 4 張)：  
  * Healing (1 張)  
  * Invisibility (1 張)  
  * Repulse (1 張)  
  * Speed (1 張)  
* 補給與食物卡 (Supplies \- 6 張)：  
  * Apples (2 張)  
  * Salted Meat (2 張)  
  * Water (2 張)  
* 特殊照明道具 (4 張)：  
  * Torch (4 張)  
* 彈藥與重擲輔助卡 (6 張)：  
  * Plenty Of Arrows (3 張)  
  * Plenty Of Bolts (3 張)

上述卡面之具體規則文字於建檔時一律標記 `[DATA_LOCK_REQUIRED]`，核對完成並回寫日誌後方解除前哨鎖定。
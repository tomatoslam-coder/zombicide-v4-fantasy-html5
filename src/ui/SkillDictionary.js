/**
 * Zombicide: Black Plague (V4 Fantasy) — Pure UI Traditional Chinese Dictionary
 * & Press-and-Hold Skill Tooltip Popover Controller (M2-8)
 *
 * Pure ES6 module — safe to import in both Browser and Node.js test environments.
 * Zero core mutations, zero DOM assumptions during module import.
 */

export const SKILL_DICTIONARY = Object.freeze({
  // Group A: Actions & AP (#01–#16)
  plus_1_action: Object.freeze({
    zhName: '+1行動',
    zhDesc: '每回合額外獲得 1 次自由行動點，可用於任何合法行動。',
  }),
  plus_1_free_combat_action: Object.freeze({
    zhName: '+1免費戰鬥行動',
    zhDesc: '每回合額外獲得 1 次免費戰鬥行動（近戰、遠程或魔法）。',
  }),
  plus_1_free_melee_action: Object.freeze({
    zhName: '+1免費近戰行動',
    zhDesc: '每回合額外獲得 1 次免費近戰攻擊行動。',
  }),
  plus_1_free_ranged_action: Object.freeze({
    zhName: '+1免費遠程行動',
    zhDesc: '每回合額外獲得 1 次免費遠程射擊行動。',
  }),
  plus_1_free_magic_action: Object.freeze({
    zhName: '+1免費魔法行動',
    zhDesc: '每回合額外獲得 1 次免費魔法攻擊行動。',
  }),
  plus_1_free_move_action: Object.freeze({
    zhName: '+1免費移動行動',
    zhDesc: '每回合額外獲得 1 次免費移動行動（離開喪屍格仍須額外付費，除非擁有滑溜）。',
  }),
  plus_1_free_search_action: Object.freeze({
    zhName: '+1免費搜索行動',
    zhDesc: '每回合額外獲得 1 次免費搜索行動（仍受每回合限搜 1 次限制）。',
  }),
  plus_1_free_enchantment_action: Object.freeze({
    zhName: '+1免費附魔行動',
    zhDesc: '每回合額外獲得 1 次免費附魔法術行動。',
  }),
  free_reload: Object.freeze({
    zhName: '免費裝填',
    zhDesc: '重新裝填可裝填武器時無需消耗行動點。',
  }),
  sprint: Object.freeze({
    zhName: '衝刺',
    zhDesc: '每回合限 1 次，消耗 1 次移動沿開放路徑移動 2 至 3 格（進入喪屍格立即停止）。',
  }),
  charge: Object.freeze({
    zhName: '衝鋒',
    zhDesc: '每回合限 1 次，免費移動最多 2 格進入至少有 1 隻喪屍的區域。',
  }),
  hit_and_run: Object.freeze({
    zhName: '打了就跑',
    zhDesc: '戰鬥中擊殺至少 1 隻喪屍後，立即獲得 1 次免費移動且離開起始格免付喪屍阻擋費。',
  }),
  tactician: Object.freeze({
    zhName: '戰術家',
    zhDesc: '可在玩家階段任意時機啟動，順序可置於任何其他倖存者前後。',
  }),
  born_leader: Object.freeze({
    zhName: '天生領袖',
    zhDesc: '每回合限 1 次，免費贈送場上另一名存活隊友 1 次額外行動。',
  }),
  hold_your_nose: Object.freeze({
    zhName: '捏住鼻子',
    zhDesc: '即使所在建築區域內有喪屍，仍可進行搜索。',
  }),
  matching_set: Object.freeze({
    zhName: '成雙成對',
    zhDesc: '搜索抽到雙持裝備卡時，立即從裝備牌庫再拿 1 張同名卡並洗牌。',
  }),

  // Group B: Combat Modifiers & Special Combat (#17–#40)
  plus_1_die_combat: Object.freeze({
    zhName: '+1骰：戰鬥',
    zhDesc: '所有戰鬥攻擊使用的每件武器額外多擲 1 顆骰子。',
  }),
  plus_1_die_melee: Object.freeze({
    zhName: '+1骰：近戰',
    zhDesc: '近戰攻擊使用的每件武器額外多擲 1 顆骰子。',
  }),
  plus_1_die_ranged: Object.freeze({
    zhName: '+1骰：遠程',
    zhDesc: '遠程射擊使用的每件武器額外多擲 1 顆骰子。',
  }),
  plus_1_die_magic: Object.freeze({
    zhName: '+1骰：魔法',
    zhDesc: '魔法攻擊使用的每件法術額外多擲 1 顆骰子。',
  }),
  plus_1_to_dice_roll_combat: Object.freeze({
    zhName: '骰值+1：戰鬥',
    zhDesc: '所有戰鬥擲骰結果每顆加 1（上限為 6）。',
  }),
  plus_1_to_dice_roll_melee: Object.freeze({
    zhName: '骰值+1：近戰',
    zhDesc: '近戰擲骰結果每顆加 1（上限為 6）。',
  }),
  plus_1_to_dice_roll_ranged: Object.freeze({
    zhName: '骰值+1：遠程',
    zhDesc: '遠程射擊擲骰結果每顆加 1（上限為 6）。',
  }),
  plus_1_to_dice_roll_magic: Object.freeze({
    zhName: '骰值+1：魔法',
    zhDesc: '魔法攻擊擲骰結果每顆加 1（上限為 6）。',
  }),
  plus_1_damage_combat: Object.freeze({
    zhName: '+1傷害：戰鬥',
    zhDesc: '所有戰鬥武器傷害值加 1。',
  }),
  plus_1_damage_melee: Object.freeze({
    zhName: '+1傷害：近戰',
    zhDesc: '所有近戰武器傷害值加 1。',
  }),
  plus_1_damage_ranged: Object.freeze({
    zhName: '+1傷害：遠程',
    zhDesc: '所有遠程武器傷害值加 1。',
  }),
  plus_1_damage_magic: Object.freeze({
    zhName: '+1傷害：魔法',
    zhDesc: '所有魔法武器傷害值加 1。',
  }),
  roll_6_plus_1_die_combat: Object.freeze({
    zhName: '擲6加1骰：戰鬥',
    zhDesc: '任何戰鬥中每擲出 1 顆天然 6，立即額外多擲 1 顆骰子（可連鎖）。',
  }),
  roll_6_plus_1_die_melee: Object.freeze({
    zhName: '擲6加1骰：近戰',
    zhDesc: '近戰中每擲出 1 顆天然 6，立即額外多擲 1 顆骰子（可連鎖）。',
  }),
  roll_6_plus_1_die_ranged: Object.freeze({
    zhName: '擲6加1骰：遠程',
    zhDesc: '遠程射擊中每擲出 1 顆天然 6，立即額外多擲 1 顆骰子（可連鎖）。',
  }),
  roll_6_plus_1_die_magic: Object.freeze({
    zhName: '擲6加1骰：魔法',
    zhDesc: '魔法攻擊中每擲出 1 顆天然 6，立即額外多擲 1 顆骰子（可連鎖）。',
  }),
  reaper_combat: Object.freeze({
    zhName: '收割：戰鬥',
    zhDesc: '每次戰鬥行動限 1 次，擊殺喪屍時可免費再消滅同格 1 隻同類喪屍。',
  }),
  reaper_melee: Object.freeze({
    zhName: '收割：近戰',
    zhDesc: '每次近戰行動限 1 次，擊殺喪屍時可免費再消滅同格 1 隻同類喪屍。',
  }),
  reaper_ranged: Object.freeze({
    zhName: '收割：遠程',
    zhDesc: '每次遠程行動限 1 次，擊殺喪屍時可免費再消滅同格 1 隻同類喪屍。',
  }),
  reaper_magic: Object.freeze({
    zhName: '收割：魔法',
    zhDesc: '每次魔法行動限 1 次，擊殺喪屍時可免費再消滅同格 1 隻同類喪屍。',
  }),
  ambidextrous: Object.freeze({
    zhName: '雙手靈巧',
    zhDesc: '所有手持武器皆視為具有雙持符號。',
  }),
  swordmaster: Object.freeze({
    zhName: '劍術大師',
    zhDesc: '所有近戰武器皆視為具有雙持符號。',
  }),
  barbarian: Object.freeze({
    zhName: '野蠻人',
    zhDesc: '近戰時可用當前區域喪屍總數取代武器骰數（不疊加 +1骰技能）。',
  }),
  point_blank: Object.freeze({
    zhName: '抵近射擊',
    zhDesc: '可用遠程武器攻擊射程 0 的同格目標，可自由選標且不會誤傷友軍。',
  }),

  // Group C: Movement, Crowd Control, Defense & Survival (#41–#58)
  bloodlust_combat: Object.freeze({
    zhName: '嗜血：戰鬥',
    zhDesc: '每回合限 1 次，花 1 行動移動最多 2 格進入喪屍格並立即免費戰鬥 1 次。',
  }),
  bloodlust_melee: Object.freeze({
    zhName: '嗜血：近戰',
    zhDesc: '每回合限 1 次，花 1 行動移動最多 2 格進入喪屍格並立即免費近戰 1 次。',
  }),
  bloodlust_ranged: Object.freeze({
    zhName: '嗜血：遠程',
    zhDesc: '每回合限 1 次，花 1 行動移動最多 2 格並立即免費遠程射擊 1 次。',
  }),
  bloodlust_magic: Object.freeze({
    zhName: '嗜血：魔法',
    zhDesc: '每回合限 1 次，花 1 行動移動最多 2 格並立即免費施放魔法攻擊 1 次。',
  }),
  slippery: Object.freeze({
    zhName: '滑溜',
    zhDesc: '離開有喪屍的區域時不需額外消耗行動點。',
  }),
  jump: Object.freeze({
    zhName: '跳躍',
    zhDesc: '每回合限 1 次，花 1 行動移動 2 格並無視中繼格喪屍（無法穿牆或關門）。',
  }),
  shove: Object.freeze({
    zhName: '推擊',
    zhDesc: '每回合限 1 次，免費且無聲將同格所有喪屍推入相鄰開放區域。',
  }),
  taunt: Object.freeze({
    zhName: '嘲諷',
    zhDesc: '每回合限 1 次，免費選擇視線內最多 2 格的區域，令該區喪屍朝你移動 1 步。',
  }),
  lifesaver: Object.freeze({
    zhName: '救星',
    zhDesc: '每回合限 1 次，免費將相鄰喪屍格內所有其他隊友拉回目前區域。',
  }),
  iron_hide: Object.freeze({
    zhName: '鐵皮',
    zhDesc: '未穿護甲時自帶 5+ 護甲骰；有穿護甲時護甲骰結果 +1（仍被憎惡穿透）。',
  }),
  tough: Object.freeze({
    zhName: '強韌',
    zhDesc: '每個喪屍階段無視第 1 點來自喪屍攻擊的傷害。',
  }),
  is_that_all_youve_got: Object.freeze({
    zhName: '就這點本事？',
    zhDesc: '受到傷害時可棄置裝備卡，每棄 1 張抵銷 1 點傷害。',
  }),
  ironclad_walker: Object.freeze({
    zhName: '鐵壁：行屍',
    zhDesc: '完全免疫行屍造成的傷害。',
  }),
  low_profile: Object.freeze({
    zhName: '低調閃避',
    zhDesc: '不會被隊友未命中的遠程或魔法攻擊誤傷。',
  }),
  lucky: Object.freeze({
    zhName: '幸運',
    zhDesc: '每次行動可重擲所有骰子 1 次（攻擊骰或護甲骰）。',
  }),
  regeneration: Object.freeze({
    zhName: '再生',
    zhDesc: '結束階段時若仍存活，立即清除所有傷口。',
  }),
  rotten: Object.freeze({
    zhName: '腐臭偽裝',
    zhDesc: '回合內未攻擊或製造噪音時，進入隱身狀態直到下次攻擊或發出噪音。',
  }),
  zombie_link: Object.freeze({
    zhName: '喪屍感應',
    zhDesc: '刷怪階段抽到額外行動卡時，可在喪屍行動前先獲得 1 次額外回合。',
  }),

  // Group D: Magic, Precision Shooting, Equipment & Resource Mastery (#59–#80)
  spellcaster: Object.freeze({
    zhName: '施法者',
    zhDesc: '每回合額外獲得 1 次免費魔法攻擊或附魔法術行動。',
  }),
  spellbook: Object.freeze({
    zhName: '法術書',
    zhDesc: '背包中的所有法術卡皆視同裝備於手上（仍受同時生效上限限制）。',
  }),
  iron_rain: Object.freeze({
    zhName: '箭雨',
    zhDesc: '遠程射擊時可用目標區喪屍總數取代武器骰數（不疊加 +1骰技能）。',
  }),
  marksman: Object.freeze({
    zhName: '神射手',
    zhDesc: '遠程與魔法攻擊可自由選擇目標，且未命中不會誤傷友軍。',
  }),
  sniper: Object.freeze({
    zhName: '狙擊手',
    zhDesc: '遠程與魔法攻擊可自由選擇目標，且不會誤傷非目標隊友。',
  }),
  steady_hand: Object.freeze({
    zhName: '穩手',
    zhDesc: '遠程與魔法未命中時不會誤傷友軍（仍須遵守目標優先序）。',
  }),
  super_strength: Object.freeze({
    zhName: '神力',
    zhDesc: '所有近戰武器基礎傷害提升至 3。',
  }),
  break_in: Object.freeze({
    zhName: '破門',
    zhDesc: '無需開門工具即可免費且無聲開啟普通門（仍無法開上鎖彩門）。',
  }),
  search_plus_1_card: Object.freeze({
    zhName: '搜索+1卡',
    zhDesc: '每次搜索時額外多抽 1 張裝備卡。',
  }),
  destiny: Object.freeze({
    zhName: '命運',
    zhDesc: '每回合限 1 次，抽到伏擊卡時可選擇棄置並重新抽牌。',
  }),
  loud: Object.freeze({
    zhName: '巨響',
    zhDesc: '每回合限 1 次，免費將 0 至 2 格內某區域標記為最吵區域直到下次行動。',
  }),
  plus_1_max_range: Object.freeze({
    zhName: '最大射程+1',
    zhDesc: '所有遠程與魔法武器最大射程增加 1 格。',
  }),
  plus_1_zone_per_move: Object.freeze({
    zhName: '移動+1格',
    zhDesc: '每次移動行動可前進 1 至 2 格（經過中繼格不可有喪屍）。',
  }),
  free_reorganize: Object.freeze({
    zhName: '快速整理',
    zhDesc: '整理裝備與交易行動永遠不消耗行動點。',
  }),
  collector_walker: Object.freeze({
    zhName: '獵人：行屍',
    zhDesc: '每擊殺 1 隻行屍獲得雙倍經驗（2 點）。',
  }),
  collector_fatty: Object.freeze({
    zhName: '獵人：肥屍',
    zhDesc: '每擊殺 1 隻肥屍獲得雙倍經驗（2 點）。',
  }),
  collector_runner: Object.freeze({
    zhName: '獵人：奔跑者',
    zhDesc: '每擊殺 1 隻奔跑者獲得雙倍經驗（2 點）。',
  }),
  collector_abomination: Object.freeze({
    zhName: '獵人：憎惡',
    zhDesc: '每擊殺 1 隻憎惡獲得雙倍經驗（10 點）。',
  }),
  collector_necromancer: Object.freeze({
    zhName: '獵人：死靈',
    zhDesc: '每擊殺 1 隻死靈法師獲得雙倍經驗（2 點）。',
  }),
  transmutation: Object.freeze({
    zhName: '鍊金轉換',
    zhDesc: '每回合限 1 次，免費棄置 1 張裝備並立即從裝備牌庫重抽 1 張。',
  }),
  mana_blast: Object.freeze({
    zhName: '魔力爆破',
    zhDesc: '每回合限 1 次，空手亦可免費施放固有魔法（0–1格、2骰、4+、傷2、有噪音）。',
  }),
  starts_with_equipment: Object.freeze({
    zhName: '自帶裝備',
    zhDesc: '任務開局時自動自裝備牌庫配備指定起始裝備。',
  }),

  // Common Black Plague / Zombicide skill-table aliases
  ironclad_fatty: Object.freeze({ zhName: '鐵壁：肥屍', zhDesc: '完全免疫肥屍造成的傷害。' }),
  ironclad_runner: Object.freeze({ zhName: '鐵壁：奔跑者', zhDesc: '完全免疫奔跑者造成的傷害。' }),
  ironclad_abomination: Object.freeze({ zhName: '鐵壁：憎惡', zhDesc: '完全免疫憎惡造成的傷害。' }),
  blitz: Object.freeze({ zhName: '突襲', zhDesc: '每次移動後獲得強化打擊效果。' }),
  escalation: Object.freeze({ zhName: '戰意升級', zhDesc: '同一回合連續戰鬥時獲得額外加成。' }),
  frenzy: Object.freeze({ zhName: '狂亂', zhDesc: '依已承受傷口數量獲得額外戰鬥骰數。' }),
  lock_it_down: Object.freeze({ zhName: '封鎖', zhDesc: '消耗行動點可再次關閉已開啟的門。' }),
  medic: Object.freeze({ zhName: '醫者', zhDesc: '結束階段可為同區隊友回復傷口。' }),
  scavenger: Object.freeze({ zhName: '拾荒者', zhDesc: '可在街道區域進行搜索。' }),
  shrug_it_off: Object.freeze({ zhName: '皮厚抗打', zhDesc: '提升抵禦傷害的能力。' }),
  trick_shot: Object.freeze({ zhName: '巧射', zhDesc: '遠程射擊無視部分阻擋限制。' }),
  webbing: Object.freeze({ zhName: '彈藥腰帶', zhDesc: '裝備視為隨時處於可取用狀態。' }),
});

const SKILL_ALIASES = Object.freeze({
  quick_draw: 'free_reorganize',
  quick_draw_free_reorganize: 'free_reorganize',
  plus_1_action_point: 'plus_1_action',
  plus_1_free_action_combat: 'plus_1_free_combat_action',
  plus_1_free_action_melee: 'plus_1_free_melee_action',
  plus_1_free_action_ranged: 'plus_1_free_ranged_action',
  plus_1_free_action_magic: 'plus_1_free_magic_action',
  plus_1_free_action_move: 'plus_1_free_move_action',
  plus_1_free_action_search: 'plus_1_free_search_action',
  plus_1_free_action_enchantment: 'plus_1_free_enchantment_action',
  roll_6_plus_1_die_combat: 'roll_6_plus_1_die_combat',
  roll_6_plus_1_die_melee: 'roll_6_plus_1_die_melee',
  roll_6_plus_1_die_ranged: 'roll_6_plus_1_die_ranged',
  roll_6_plus_1_die_magic: 'roll_6_plus_1_die_magic',
  hit_and_run: 'hit_and_run',
  is_that_all_you_ve_got: 'is_that_all_youve_got',
  starts_with_equipment: 'starts_with_equipment',
});

export function normalizeSkillKey(raw) {
  let k = String(raw || '').trim();
  if (!k) return '';
  k = k
    .replace(/\+1/g, 'plus_1')
    .replace(/&/g, ' and ')
    .replace(/['’?!\[\]]/g, '')
    .replace(/[:\-/.,()]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toLowerCase();
  if (SKILL_ALIASES[k]) return SKILL_ALIASES[k];
  return k;
}

export function getSkillZh(skillIdOrName) {
  const norm = normalizeSkillKey(skillIdOrName);
  const hit = SKILL_DICTIONARY[norm];
  if (hit) {
    return { id: norm, zhName: hit.zhName, zhDesc: hit.zhDesc };
  }
  return {
    id: norm,
    zhName: norm ? '特殊技能' : '未知技能',
    zhDesc: '黑死病倖存者專屬技能效果。',
  };
}

export const DANGER_ZH = Object.freeze({
  BLUE: '藍',
  YELLOW: '黃',
  ORANGE: '橙',
  RED: '紅',
  blue: '藍',
  yellow: '黃',
  orange: '橙',
  red: '紅',
});

export const ZOMBIE_ZH = Object.freeze({
  walker: '行屍',
  runner: '奔跑者',
  fatty: '肥屍',
  abomination: '憎惡',
  necromancer: '死靈法師',
});

export const EQUIPMENT_ZH = Object.freeze({
  aaahh: '伏擊卡',
  apples: '蘋果',
  axe: '戰斧',
  broad_sword: '闊劍',
  chainmail_armor: '鎖子甲',
  crossbow: '十字弓',
  dagger: '匕首',
  death_strike: '死亡打擊',
  disintegrate: '瓦解術',
  dragon_bile: '龍膽油',
  fireball: '火球術',
  great_sword: '巨劍',
  hammer: '戰錘',
  hand_crossbow: '手弩',
  healing: '治癒術',
  inferno: '地獄烈焰',
  invisibility: '隱身術',
  leather_armor: '皮甲',
  lightning_bolt: '閃電箭',
  longbow: '長弓',
  mana_blast: '魔力爆破',
  mana_rain: '魔力之雨',
  orcish_crossbow: '獸人弩',
  plate_armor: '板甲',
  plenty_of_arrows: '箭袋',
  plenty_of_bolts: '弩箭袋',
  repeating_crossbow: '連弩',
  repulse: '擊退術',
  salted_meat: '醃肉',
  shield: '盾牌',
  short_bow: '短弓',
  short_sword: '短劍',
  speed: '加速術',
  sword: '長劍',
  torch: '火炬',
  vampire_crossbow: '吸血鬼弩',
  water: '清水',
  wounded: '傷口',
});

export const QUEST_ZH_TITLES = Object.freeze({
  quest_00: '死亡之舞',
  quest_01: '巨獸狩獵',
  quest_02: '黑暗法典',
  quest_03: '牧羊人',
  quest_04: '饑荒',
  quest_05: '騎士團堡',
  quest_06: '迷霧深淵',
  quest_07: '死亡小徑',
  quest_08: '邪惡神殿',
  quest_09: '煉獄之坑',
  quest_10: '烈火試煉',
});

export const DIFFICULTY_ZH = Object.freeze({
  easy: '簡單',
  medium: '中等',
  hard: '困難',
});

export function getCardNameZh(cardOrId) {
  if (!cardOrId) return '裝備';
  const rawId = typeof cardOrId === 'string' ? cardOrId : cardOrId.id || cardOrId.card_id || '';
  const key = String(rawId).toLowerCase().trim();
  if (EQUIPMENT_ZH[key]) return EQUIPMENT_ZH[key];
  return '裝備';
}

export function formatZoneLabelZh(zoneId, snap = null) {
  if (!zoneId) return '區域';
  const z = snap?.zones?.[zoneId];
  if (z) {
    if (z.zone_type === 'VAULT') {
      const vc = String(z.vault_color || 'yellow').toLowerCase();
      return vc === 'violet' || vc === 'purple' ? '紫密室' : '黃密室';
    }
    if (z.zone_type === 'BUILDING') return '房間';
    if (z.zone_type === 'STREET') return '街道';
  }
  const s = String(zoneId).toLowerCase();
  if (s.includes('vault:violet') || s.includes('vault:purple')) return '紫密室';
  if (s.includes('vault:yellow')) return '黃密室';
  if (s.includes('exit')) return '撤離點';
  return '相鄰區域';
}

// =========================================================================
// SHARED PRESS-AND-HOLD SKILL TOOLTIP POPOVER (Sidebar + Skill Tree Modal)
// =========================================================================

let _skillTooltipEl = null;
let _skillTooltipAnchor = null;
let _skillTooltipGlobalBound = false;

function ensureSkillTooltipElement() {
  if (typeof document === 'undefined') return null;
  if (_skillTooltipEl && document.body.contains(_skillTooltipEl)) {
    return _skillTooltipEl;
  }
  const tip = document.createElement('div');
  tip.id = 'skill-tooltip-popover';
  tip.className = 'skill-tooltip-popover';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  _skillTooltipEl = tip;

  if (!_skillTooltipGlobalBound && typeof window !== 'undefined') {
    _skillTooltipGlobalBound = true;
    window.addEventListener('pointerup', () => dismissSkillTooltip());
    window.addEventListener('pointercancel', () => dismissSkillTooltip());
    window.addEventListener('blur', () => dismissSkillTooltip());
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') dismissSkillTooltip();
    });
  }
  return _skillTooltipEl;
}

export function dismissSkillTooltip() {
  if (_skillTooltipEl) {
    _skillTooltipEl.hidden = true;
    _skillTooltipEl.innerHTML = '';
  }
  if (_skillTooltipAnchor) {
    _skillTooltipAnchor.classList.remove('is-tooltip-open');
    _skillTooltipAnchor = null;
  }
}

export function showSkillTooltip(anchorEl, { skillId, tierKey = 'blue', isUnlocked = true } = {}) {
  if (!anchorEl || typeof document === 'undefined') return;
  const tip = ensureSkillTooltipElement();
  if (!tip) return;

  if (_skillTooltipAnchor && _skillTooltipAnchor !== anchorEl) {
    _skillTooltipAnchor.classList.remove('is-tooltip-open');
  }
  _skillTooltipAnchor = anchorEl;
  _skillTooltipAnchor.classList.add('is-tooltip-open');

  const meta = getSkillZh(skillId);
  const tKey = String(tierKey || 'blue').toLowerCase();
  const tierZh = DANGER_ZH[tKey] || '藍';

  tip.innerHTML = '';
  tip.dataset.skillId = meta.id;

  const head = document.createElement('div');
  head.className = 'skill-tooltip-head';

  const tierSpan = document.createElement('span');
  tierSpan.className = `skill-tooltip-tier tier-${tKey}`;
  tierSpan.textContent = tierZh;

  const nameSpan = document.createElement('span');
  nameSpan.className = 'skill-tooltip-name';
  nameSpan.textContent = meta.zhName;

  const statusSpan = document.createElement('span');
  statusSpan.className = `skill-tooltip-status ${isUnlocked ? 'is-unlocked' : 'is-locked'}`;
  statusSpan.textContent = isUnlocked ? '已解鎖' : '未解鎖';

  head.append(tierSpan, nameSpan, statusSpan);

  const desc = document.createElement('p');
  desc.className = 'skill-tooltip-desc';
  desc.textContent = meta.zhDesc;

  tip.append(head, desc);
  tip.hidden = false;

  // Position cleanly clamped inside viewport bounds (844x390 safe)
  const anchorRect = anchorEl.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const vw = window.innerWidth || 844;
  const vh = window.innerHeight || 390;
  const pad = 8;

  let left = anchorRect.left - tipRect.width - 8;
  if (left < pad) {
    left = anchorRect.right + 8;
  }
  if (left + tipRect.width > vw - pad) {
    left = vw - tipRect.width - pad;
  }
  left = Math.max(pad, left);

  let top = anchorRect.top + anchorRect.height / 2 - tipRect.height / 2;
  top = Math.max(pad, Math.min(vh - tipRect.height - pad, top));

  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

export function bindPressHoldSkillButton(btn, meta) {
  if (!btn) return;
  btn.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    showSkillTooltip(btn, meta);
  });
  btn.addEventListener('pointerup', (ev) => {
    ev.stopPropagation();
    dismissSkillTooltip();
  });
  btn.addEventListener('pointercancel', () => dismissSkillTooltip());
  btn.addEventListener('pointerleave', () => dismissSkillTooltip());
  btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

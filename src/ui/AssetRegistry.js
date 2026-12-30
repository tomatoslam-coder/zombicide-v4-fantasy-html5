/**
 * Zombicide: Black Plague (V4 Fantasy) — Central Asset Registry & Inline SVG Fallback Generator (M2-1)
 *
 * Aligns strictly to Zombicide V4/Fantasy/ asset directories:
 *   - Tiles: ./fan_bp_framed/ (18 tiles: 1R..9R, 1V..9V)
 *   - Survivor Standees: ./standtee/ (CLOVIS.png, BALDRIC.png, NELLY.png, SILAS.png, SAMSON.png, ANN.png)
 *   - Cards: ./Card/equipment/, ./Card/Zombic deck/, ./Card/aaahh.png, ./Card/wounded.png
 *   - Sprites & Tokens: ./Sprite/Dashboard/, ./Sprite/head/, ./Sprite/zombie/, ./Sprite/token/, ./Sprite/Spwarm/
 *   - Cover: ./UI/start page.jpeg
 *
 * Anti-Crash Guarantee:
 *   - Explicitly exports unified getZombieAsset, getSurvivorAsset, getCardAsset, getTileAsset, getTokenAsset.
 *   - Any missing artwork, unknown ID, or load failure returns a crisp Inline SVG fallback and logs
 *     console.warn only — NEVER throws uncaught exceptions.
 * Pure ES6 module — safe to import in both Browser and Node.js test environments.
 */

const OFFICIAL_BP_TILES = new Set([
  '1R', '2R', '3R', '4R', '5R', '6R', '7R', '8R', '9R',
  '1V', '2V', '3V', '4V', '5V', '6V', '7V', '8V', '9V',
]);

const SURVIVOR_STANDEE_FILES = Object.freeze({
  ann: 'ANN.png',
  baldric: 'BALDRIC.png',
  clovis: 'CLOVIS.png',
  nelly: 'NELLY.png',
  samson: 'SAMSON.png',
  silas: 'SILAS.png',
});

const SURVIVOR_HEAD_FILES = Object.freeze({
  ann: 'ANN.png',
  baldric: 'BALDRIC.png',
  clovis: 'CLOVIS.png',
  nelly: 'NELLY.png',
  samson: 'SAMSON #5330.png',
  silas: 'SILAS #726.png',
});

const SURVIVOR_ACCENT_COLORS = Object.freeze({
  ann: '#e11d48',
  baldric: '#38bdf8',
  clovis: '#f59e0b',
  nelly: '#22c55e',
  samson: '#a855f7',
  silas: '#10b981',
});

const ZOMBIE_SPRITE_FILES = Object.freeze({
  walker: 'walker-black-plague_standee.png',
  runner: 'runner-black-plague_standee.png',
  fatty: 'fatty-black-plague_standee.png',
  abomination: 'abomination-black-plague_standee.png',
  necromancer: 'necromancer_standee.png',
});

const KNOWN_EQUIPMENT_IDS = new Set([
  'aaahh', 'apples', 'axe', 'chainmail_armor', 'crossbow',
  'dagger', 'death_strike', 'dragon_bile', 'fireball', 'great_sword', 'hammer',
  'hand_crossbow', 'healing', 'inferno', 'invisibility', 'leather_armor',
  'lightning_bolt', 'longbow', 'mana_blast', 'orcish_crossbow', 'plate_armor',
  'plenty_of_arrows', 'plenty_of_bolts', 'repeating_crossbow', 'repulse',
  'salted_meat', 'shield', 'short_bow', 'short_sword', 'speed', 'sword',
  'torch', 'water', 'wounded',
]);

export function encodeAssetPath(rawPath) {
  return String(rawPath || '')
    .split('/')
    .map((seg, i) => (i === 0 && seg === '.' ? '.' : encodeURIComponent(seg)))
    .join('/');
}

function svgToDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function warnMissing(kind, id) {
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(`[AssetRegistry] Missing or unknown ${kind} asset "${String(id)}" — using SVG fallback.`);
  }
}

export function makeSurvivorFallbackSvg(label = 'HERO', accent = '#d97706') {
  const initials = escapeXml(String(label || 'H').slice(0, 2).toUpperCase());
  const safeName = escapeXml(String(label || 'Hero').slice(0, 12));
  return svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 180">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#292524"/>
          <stop offset="100%" stop-color="#141210"/>
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="108" height="168" rx="14" fill="url(#bg)" stroke="${accent}" stroke-width="4"/>
      <circle cx="60" cy="58" r="24" fill="${accent}" opacity="0.25" stroke="${accent}" stroke-width="3"/>
      <path d="M26 146 C28 106, 92 106, 94 146 Z" fill="${accent}" opacity="0.3" stroke="${accent}" stroke-width="3"/>
      <text x="60" y="66" text-anchor="middle" fill="#fef3c7" font-size="22" font-weight="800" font-family="system-ui, sans-serif">${initials}</text>
      <text x="60" y="164" text-anchor="middle" fill="#f5f5f4" font-size="12" font-weight="700" font-family="system-ui, sans-serif">${safeName}</text>
    </svg>
  `);
}

export function makeZombieFallbackSvg(zombieType = 'walker') {
  const colors = {
    walker: '#84cc16',
    runner: '#f97316',
    fatty: '#a855f7',
    abomination: '#dc2626',
    necromancer: '#c026d3',
  };
  const c = colors[zombieType] || '#84cc16';
  const code = escapeXml(String(zombieType || 'ZOM').slice(0, 4).toUpperCase());
  return svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 150">
      <rect x="6" y="6" width="88" height="138" rx="12" fill="#18181b" stroke="${c}" stroke-width="4"/>
      <circle cx="50" cy="48" r="18" fill="${c}" opacity="0.28" stroke="${c}" stroke-width="3"/>
      <path d="M22 126 L36 74 L64 74 L78 126 Z" fill="${c}" opacity="0.24" stroke="${c}" stroke-width="3"/>
      <text x="50" y="140" text-anchor="middle" fill="#fafafa" font-size="13" font-weight="800" font-family="monospace">${code}</text>
    </svg>
  `);
}

export function makeCardFallbackSvg(cardId = 'card', label = null) {
  const key = String(cardId || 'card').toLowerCase();
  const isWound = key === 'wounded';
  const isAaahh = key === 'aaahh';
  const isVault = key === 'inferno' || key === 'vampire_crossbow';
  const accent = isWound ? '#ef4444' : isAaahh ? '#dc2626' : isVault ? '#3b82f6' : '#d97706';
  const title = escapeXml((label || key.replace(/_/g, ' ').toUpperCase()).slice(0, 16));
  const subtitle = isWound ? 'WOUND' : isAaahh ? 'TRAP · WALKER' : isVault ? 'VAULT ARTIFACT' : 'BLACK PLAGUE';
  return svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 200">
      <defs>
        <linearGradient id="cbg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#292524"/>
          <stop offset="100%" stop-color="#141210"/>
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="132" height="192" rx="10" fill="url(#cbg)" stroke="${accent}" stroke-width="3"/>
      <rect x="12" y="14" width="116" height="24" rx="4" fill="#09090b" opacity="0.85"/>
      <text x="70" y="30" text-anchor="middle" fill="#fef3c7" font-size="10.5" font-weight="800" font-family="system-ui, sans-serif">${title}</text>
      <polygon points="70,52 94,96 70,140 46,96" fill="${accent}" opacity="0.22" stroke="${accent}" stroke-width="3"/>
      <text x="70" y="176" text-anchor="middle" fill="${accent}" font-size="9.5" font-weight="700" font-family="monospace">${subtitle}</text>
    </svg>
  `);
}

export function makeTileFallbackSvg(tileId = 'TILE') {
  const safe = escapeXml(String(tileId || 'TILE').slice(0, 8).toUpperCase());
  return svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
      <rect x="0" y="0" width="256" height="256" fill="#1c1917"/>
      <rect x="8" y="8" width="240" height="240" fill="#292524" stroke="#78716c" stroke-width="3"/>
      <line x1="85" y1="8" x2="85" y2="248" stroke="#44403c" stroke-width="2" stroke-dasharray="6 4"/>
      <line x1="170" y1="8" x2="170" y2="248" stroke="#44403c" stroke-width="2" stroke-dasharray="6 4"/>
      <line x1="8" y1="85" x2="248" y2="85" stroke="#44403c" stroke-width="2" stroke-dasharray="6 4"/>
      <line x1="8" y1="170" x2="248" y2="170" stroke="#44403c" stroke-width="2" stroke-dasharray="6 4"/>
      <text x="128" y="138" text-anchor="middle" fill="#d6d3d1" font-size="34" font-weight="800" font-family="monospace">${safe}</text>
    </svg>
  `);
}

export function makeTokenFallbackSvg(label = 'TOKEN', accent = '#f97316') {
  const safe = escapeXml(String(label || 'TKN').slice(0, 8).toUpperCase());
  return svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">
      <circle cx="40" cy="40" r="34" fill="#18181b" stroke="${accent}" stroke-width="4"/>
      <text x="40" y="45" text-anchor="middle" fill="#fafafa" font-size="11.5" font-weight="800" font-family="monospace">${safe}</text>
    </svg>
  `);
}

export function getSurvivorAccentColor(survivorId) {
  const key = String(survivorId || '').toLowerCase();
  return SURVIVOR_ACCENT_COLORS[key] || '#d97706';
}

// =========================================================================
// UNIFIED M2-1 REQUIRED EXPORTS (Guaranteed Fallback, Zero Uncaught Throws)
// =========================================================================

export function getTileAsset(tileIdOrFile) {
  const raw = String(tileIdOrFile || '').trim();
  const baseId = raw.replace(/_BP\.(png|jpg|jpeg|webp)$/i, '').replace(/\.(png|jpg|jpeg|webp)$/i, '').toUpperCase();
  const fallback = makeTileFallbackSvg(baseId || 'TILE');
  if (OFFICIAL_BP_TILES.has(baseId)) {
    const file = /\.(png|jpg|jpeg|webp)$/i.test(raw) ? raw : `${baseId}_BP.jpg`;
    return { src: encodeAssetPath(`./fan_bp_framed/${file}`), fallback, isRealAsset: true, tileId: baseId };
  }
  warnMissing('tile', tileIdOrFile);
  return { src: fallback, fallback, isRealAsset: false, tileId: baseId || 'UNKNOWN' };
}

export function getTileImageUrl(tileIdOrFile) {
  return getTileAsset(tileIdOrFile).src;
}

export function getSurvivorAsset(survivor) {
  const id = typeof survivor === 'string' ? survivor : survivor?.id;
  const name = typeof survivor === 'string' ? survivor : survivor?.name || id;
  const key = String(id || '').toLowerCase();
  const fallback = makeSurvivorFallbackSvg(name || 'Hero', getSurvivorAccentColor(key));

  const customSprite = typeof survivor === 'object' ? survivor?.sprite_asset || survivor?.portrait_asset : null;
  if (customSprite && typeof customSprite === 'string' && customSprite.trim().length > 0) {
    const src = customSprite.startsWith('data:') ? customSprite : encodeAssetPath(customSprite);
    return { src, fallback, isRealAsset: true };
  }
  const file = SURVIVOR_STANDEE_FILES[key];
  if (file) {
    return { src: encodeAssetPath(`./standtee/${file}`), fallback, isRealAsset: true };
  }
  warnMissing('survivor', id);
  return { src: fallback, fallback, isRealAsset: false };
}

export function getSurvivorStandeeAsset(survivor) {
  return getSurvivorAsset(survivor);
}

export function getSurvivorPortraitAsset(survivor) {
  const id = typeof survivor === 'string' ? survivor : survivor?.id;
  const key = String(id || '').toLowerCase();
  const base = getSurvivorAsset(survivor);
  const file = SURVIVOR_HEAD_FILES[key];
  if (file) {
    return { src: encodeAssetPath(`./Sprite/head/${file}`), fallback: base.fallback, isRealAsset: true };
  }
  return base;
}

export function getZombieAsset(zombieType) {
  const key = String(zombieType || '').toLowerCase().trim();
  const fallback = makeZombieFallbackSvg(key || 'walker');
  const file = ZOMBIE_SPRITE_FILES[key];
  if (file) {
    return { src: encodeAssetPath(`./Sprite/zombie_standee/${file}`), fallback, isRealAsset: true };
  }
  warnMissing('zombie', zombieType);
  return { src: fallback, fallback, isRealAsset: false };
}

export function getZombieStandeeAsset(zombieType) {
  return getZombieAsset(zombieType);
}

export function getCardAsset(cardId, label = null) {
  const key = String(cardId || '').toLowerCase().trim();
  const fallback = makeCardFallbackSvg(key || 'card', label);
  if (key === 'aaahh') {
    return { src: encodeAssetPath('./Card/aaahh.png'), fallback, isRealAsset: true };
  }
  if (key === 'wounded') {
    return { src: encodeAssetPath('./Card/wounded.png'), fallback, isRealAsset: true };
  }
  const spawnMatch = key.match(/^(?:bp_)?spawn[_-]?(\d+)$/) || key.match(/^(\d{1,2})$/);
  if (spawnMatch) {
    const num = Number(spawnMatch[1]);
    if (Number.isInteger(num) && num >= 1 && num <= 54) {
      const padded = String(num).padStart(2, '0');
      return { src: encodeAssetPath(`./Card/Zombic deck/${padded}.png`), fallback, isRealAsset: true };
    }
  }
  if (KNOWN_EQUIPMENT_IDS.has(key)) {
    const fileName = `${key.toUpperCase().replace(/_/g, ' ')}.png`;
    return { src: encodeAssetPath(`./Card/equipment/${fileName}`), fallback, isRealAsset: true };
  }
  warnMissing('card', cardId);
  return { src: fallback, fallback, isRealAsset: false };
}

export function getEquipmentAsset(itemId, itemName = null) {
  return getCardAsset(itemId, itemName);
}

export function getTokenAsset(tokenType) {
  const key = String(tokenType || '').toLowerCase().trim();
  const realTokenMap = {
    // Doors (Closed / Open)
    door_closed: { src: './Sprite/token/Door-Closed-Red.png', accent: '#ef4444', label: 'DOOR' },
    door_closed_red: { src: './Sprite/token/Door-Closed-Red.png', accent: '#ef4444', label: 'DOOR' },
    door_open: { src: './Sprite/token/Door-Open-Red.png', accent: '#22c55e', label: 'OPEN' },
    door_open_red: { src: './Sprite/token/Door-Open-Red.png', accent: '#22c55e', label: 'OPEN' },
    door_closed_blue: { src: './Sprite/token/Door-Closed-Blue.png', accent: '#3b82f6', label: 'B-DOOR' },
    door_open_blue: { src: './Sprite/token/Door-Open-Blue.png', accent: '#3b82f6', label: 'B-OPEN' },
    door_closed_green: { src: './Sprite/token/Door-Closed-Green.png', accent: '#22c55e', label: 'G-DOOR' },
    door_open_green: { src: './Sprite/token/Door-Open-Green.png', accent: '#22c55e', label: 'G-OPEN' },

    // Vault Doors & Vaults
    vault_door_purple_closed: { src: './Sprite/token/Vault-Door-Purple-Closed.png', accent: '#a855f7', label: 'V-VLT' },
    vault_door_violet_closed: { src: './Sprite/token/Vault-Door-Purple-Closed.png', accent: '#a855f7', label: 'V-VLT' },
    vault_door_purple_open: { src: './Sprite/token/Vault-Door-Purple-Open.png', accent: '#a855f7', label: 'V-OPEN' },
    vault_door_violet_open: { src: './Sprite/token/Vault-Door-Purple-Open.png', accent: '#a855f7', label: 'V-OPEN' },
    vault_door_yellow_closed: { src: './Sprite/token/Vault-Door-Yellow-Closed.png', accent: '#eab308', label: 'Y-VLT' },
    vault_door_yellow_open: { src: './Sprite/token/Vault-Door-Yellow-Open.png', accent: '#eab308', label: 'Y-OPEN' },
    vault_purple: { src: './Sprite/token/Vault-Purple.png', accent: '#a855f7', label: 'V-VLT' },
    vault_violet: { src: './Sprite/token/Vault-Purple.png', accent: '#a855f7', label: 'V-VLT' },
    vault_yellow: { src: './Sprite/token/Vault-Yellow.png', accent: '#eab308', label: 'Y-VLT' },

    // Objectives
    red_x: { src: './Sprite/token/Objective-Red.png', accent: '#ef4444', label: 'OBJ' },
    objective_red: { src: './Sprite/token/Objective-Red.png', accent: '#ef4444', label: 'OBJ' },
    blue_x: { src: './Sprite/token/Objective-Blue.png', accent: '#3b82f6', label: 'B-OBJ' },
    objective_blue: { src: './Sprite/token/Objective-Blue.png', accent: '#3b82f6', label: 'B-OBJ' },
    green_x: { src: './Sprite/token/Objective-Green.png', accent: '#22c55e', label: 'G-OBJ' },
    objective_green: { src: './Sprite/token/Objective-Green.png', accent: '#22c55e', label: 'G-OBJ' },

    // Spawns & Necromancer Spawns
    red_spawn: { src: './Sprite/token/Spawn-Red.png', accent: '#ef4444', label: 'SPAWN' },
    spawn_red: { src: './Sprite/token/Spawn-Red.png', accent: '#ef4444', label: 'SPAWN' },
    blue_spawn: { src: './Sprite/token/Spawn-Blue.png', accent: '#3b82f6', label: 'B-SPWN' },
    spawn_blue: { src: './Sprite/token/Spawn-Blue.png', accent: '#3b82f6', label: 'B-SPWN' },
    green_spawn: { src: './Sprite/token/Spawn-Green.png', accent: '#22c55e', label: 'G-SPWN' },
    spawn_green: { src: './Sprite/token/Spawn-Green.png', accent: '#22c55e', label: 'G-SPWN' },
    necromancer_spawn: { src: './Sprite/token/Spawn-Necromancer-Red.png', accent: '#c026d3', label: 'NECRO' },
    spawn_necro: { src: './Sprite/token/Spawn-Necromancer-Red.png', accent: '#c026d3', label: 'NECRO' },
    spawn_necromancer_red: { src: './Sprite/token/Spawn-Necromancer-Red.png', accent: '#ef4444', label: 'NECRO' },
    spawn_necromancer_blue: { src: './Sprite/token/Spawn-Necromancer-Blue.png', accent: '#3b82f6', label: 'NECRO' },
    spawn_necromancer_green: { src: './Sprite/token/Spawn-Necromancer-Green.png', accent: '#22c55e', label: 'NECRO' },
    spawn_necromancer_purple: { src: './Sprite/token/Spawn-Necromancer-Purple.png', accent: '#a855f7', label: 'NECRO' },
    spawn_necromancer_brown: { src: './Sprite/token/Spawn-Necromancer-Brown.png', accent: '#a16207', label: 'NECRO' },
    spawn_necromancer_beige: { src: './Sprite/token/Spawn-Necromancer-Beige.png', accent: '#d6d3d1', label: 'NECRO' },

    // Special Markers
    exit: { src: './Sprite/token/Exit-1.png', accent: '#22c55e', label: 'EXIT' },
    exit_1: { src: './Sprite/token/Exit-1.png', accent: '#22c55e', label: 'EXIT' },
    exit_2: { src: './Sprite/token/Exit-2.png', accent: '#22c55e', label: 'EXIT' },
    player_start: { src: './Sprite/token/StaringArea.png', accent: '#38bdf8', label: 'START' },
    starting_area: { src: './Sprite/token/StaringArea.png', accent: '#38bdf8', label: 'START' },
    staring_area: { src: './Sprite/token/StaringArea.png', accent: '#38bdf8', label: 'START' },
    noise: { src: './Sprite/token/Noise.png', accent: '#facc15', label: 'NOISE' },
    dragon_bile: { src: './Sprite/token/Dragon-Bile.png', accent: '#84cc16', label: 'BILE' },
    dragon_fire: { src: './Sprite/token/Dragon-Fire.png', accent: '#f97316', label: 'FIRE' },
    rotten: { src: './Sprite/token/Rotten.png', accent: '#84cc16', label: 'ROTTEN' },
    magic_dome: { src: './Sprite/token/Magic-Dome.png', accent: '#38bdf8', label: 'DOME' },
    first_player: { src: './Sprite/token/First-Player-Token.png', accent: '#facc15', label: '1ST' },
    first_player_token: { src: './Sprite/token/First-Player-Token.png', accent: '#facc15', label: '1ST' },
    extra_action: { src: './Sprite/token/Extra-Action.png', accent: '#f59e0b', label: '+ACT' },
    locator_1: { src: './Sprite/token/Locator-1.png', accent: '#38bdf8', label: 'LOC1' },
    locator_2: { src: './Sprite/token/Locator-2.png', accent: '#38bdf8', label: 'LOC2' },
    area_blue: { src: './Sprite/token/AreaBlue.png', accent: '#3b82f6', label: 'AREA-B' },
    area_red: { src: './Sprite/token/AreaRed.png', accent: '#ef4444', label: 'AREA-R' },
  };
  const entry = realTokenMap[key];
  if (entry) {
    return {
      src: encodeAssetPath(entry.src),
      fallback: makeTokenFallbackSvg(entry.label, entry.accent),
      isRealAsset: true,
    };
  }
  warnMissing('token', tokenType);
  const fallback = makeTokenFallbackSvg(key || 'TKN', '#d97706');
  return { src: fallback, fallback, isRealAsset: false };
}

export function getDoorAsset({ isOpen = false, colorLock = null, isVault = false, vaultColor = null } = {}) {
  if (isVault) {
    const vc = String(vaultColor || 'yellow').toLowerCase();
    const isPurple = vc === 'violet' || vc === 'purple';
    const tokenKey = isPurple
      ? isOpen ? 'vault_door_purple_open' : 'vault_door_purple_closed'
      : isOpen ? 'vault_door_yellow_open' : 'vault_door_yellow_closed';
    return getTokenAsset(tokenKey);
  }
  const color = colorLock ? String(colorLock).toLowerCase() : 'red';
  if (color === 'blue') return getTokenAsset(isOpen ? 'door_open_blue' : 'door_closed_blue');
  if (color === 'green') return getTokenAsset(isOpen ? 'door_open_green' : 'door_closed_green');
  return getTokenAsset(isOpen ? 'door_open_red' : 'door_closed_red');
}

export function getObjectiveAsset(objectiveColor = 'red') {
  const key = String(objectiveColor || 'red').toLowerCase();
  if (key === 'blue') return getTokenAsset('objective_blue');
  if (key === 'green') return getTokenAsset('objective_green');
  return getTokenAsset('objective_red');
}

export function getUiAsset(uiKey) {
  const key = String(uiKey || '').toLowerCase();
  if (key === 'start_page' || key === 'cover') {
    return {
      src: encodeAssetPath('./UI/start page.jpeg'),
      fallback: makeTileFallbackSvg('BLACK PLAGUE'),
      isRealAsset: true,
    };
  }
  if (key === 'dashboard') {
    return {
      src: encodeAssetPath('./Sprite/Dashboard/Background.png'),
      fallback: makeTokenFallbackSvg('DASH', '#d97706'),
      isRealAsset: true,
    };
  }
  warnMissing('ui', uiKey);
  const fallback = makeTokenFallbackSvg(key || 'UI', '#d97706');
  return { src: fallback, fallback, isRealAsset: false };
}

/**
 * Attach a guaranteed zero-broken-image fallback handler to an <img> element.
 */
export function applyImageAsset(imgEl, asset) {
  if (!imgEl || !asset) return;
  imgEl.dataset.fallbackApplied = '0';
  imgEl.onerror = () => {
    if (imgEl.dataset.fallbackApplied === '1') return;
    imgEl.dataset.fallbackApplied = '1';
    imgEl.src = asset.fallback;
  };
  imgEl.src = asset.src;
}

export const AssetRegistry = Object.freeze({
  encodeAssetPath,
  // M2-1 unified API
  getZombieAsset,
  getSurvivorAsset,
  getCardAsset,
  getTileAsset,
  getTokenAsset,
  // Compatibility aliases & specialized helpers
  getTileImageUrl,
  getSurvivorAccentColor,
  getSurvivorStandeeAsset,
  getSurvivorPortraitAsset,
  getZombieStandeeAsset,
  getEquipmentAsset,
  getDoorAsset,
  getObjectiveAsset,
  getUiAsset,
  applyImageAsset,
  // Inline SVG fallback generators
  makeSurvivorFallbackSvg,
  makeZombieFallbackSvg,
  makeCardFallbackSvg,
  makeTileFallbackSvg,
  makeTokenFallbackSvg,
});

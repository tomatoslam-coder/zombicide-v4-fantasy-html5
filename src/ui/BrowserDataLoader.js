/**
 * Zombicide: Black Plague (V4 Fantasy) — Browser Fetch Data Loader (M2-1 Dumb UI Boundary)
 *
 * Fetches all 5 locked Black Plague JSON datasets over HTTP using browser `fetch()`
 * and returns the datasets bundle directly ready for `engine.boot(datasets)`.
 * Pure browser ES6 module using standard Fetch API. Zero game state.
 */

/**
 * Fetch and parse a single JSON file via browser `fetch()`. Fails loudly on HTTP or parse error.
 * @param {string} url
 * @returns {Promise<object>}
 */
async function fetchJsonStrict(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `BrowserDataLoader: Failed to fetch "${url}" (HTTP ${response.status} ${response.statusText}).`
    );
  }
  return response.json();
}

/**
 * Load all 5 locked Fantasy (Black Plague) JSON datasets in the browser via `fetch()`.
 * The returned object matches `GameEngine.boot(datasets)` directly.
 * @param {string} [basePath='./data']
 * @returns {Promise<{ tiles: object, quests: object, survivors: object, equipment: object, spawn: object }>}
 */
export async function loadAllFromBrowser(basePath = './data') {
  const root = String(basePath || './data').replace(/\/+$/, '');

  const [tiles, quests, survivors, equipment, spawn] = await Promise.all([
    fetchJsonStrict(`${root}/zombicide_bp_tiles.json`),
    fetchJsonStrict(`${root}/fantasy_quests.json`),
    fetchJsonStrict(`${root}/survivors_bp.json`),
    fetchJsonStrict(`${root}/equipment_bp.json`),
    fetchJsonStrict(`${root}/spawn_bp.json`),
  ]);

  return {
    tiles,
    quests,
    survivors,
    equipment,
    spawn,
  };
}

export const BrowserDataLoader = Object.freeze({
  loadAllFromBrowser,
});

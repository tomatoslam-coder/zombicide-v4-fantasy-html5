/**
 * Zombicide: Black Plague (V4 Fantasy) — Offline Service Worker (M2-3 Release)
 *
 * Precaches index.html, manifest.json, 5 locked Fantasy JSONs, 14 locked core modules,
 * and UI modules for offline play using a Network-First / Cache-Fallback strategy.
 */

const CACHE_NAME = 'zombicide-fantasy-v7';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './data/zombicide_bp_tiles.json',
  './data/fantasy_quests.json',
  './data/survivors_bp.json',
  './data/equipment_bp.json',
  './data/spawn_bp.json',
  './src/core/ActionEngine.js',
  './src/core/CombatEngine.js',
  './src/core/Constants.js',
  './src/core/DataLoader.js',
  './src/core/DataValidator.js',
  './src/core/EventBus.js',
  './src/core/GameEngine.js',
  './src/core/GameState.js',
  './src/core/InventoryManager.js',
  './src/core/QuestRulesEngine.js',
  './src/core/SkillEngine.js',
  './src/core/StateMachine.js',
  './src/core/TopologyEngine.js',
  './src/core/ZombieEngine.js',
  './src/ui/AssetRegistry.js',
  './src/ui/BrowserDataLoader.js',
  './src/ui/MapRenderer.js',
  './src/ui/ModalController.js',
  './src/ui/SaveManager.js',
  './src/ui/SidebarRenderer.js',
  './src/ui/SkillDictionary.js',
  './src/ui/VfxController.js',
  './src/ui/app.js',
  './src/ui/styles.css',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-First / Cache-Fallback strategy for reliable updates + offline resume
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.ok && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return resp;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline resource unavailable', {
            status: 503,
            statusText: 'Service Unavailable',
          });
        })
      )
  );
});

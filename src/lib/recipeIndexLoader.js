const DB_NAME = 'rasoisakhi_recipe_cache';
const DB_VERSION = 1;
const STORE_NAME = 'recipe_index';
const CACHE_KEY = 'main';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function openCacheDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFromIndexedDb() {
  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CACHE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeToIndexedDb(recipes, signature = '') {
  try {
    const db = await openCacheDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ recipes, signature, savedAt: Date.now() }, CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IndexedDB write failures (e.g. private browsing)
  }
}

function getResponseSignature(res) {
  const etag = res.headers.get('etag') || '';
  const len = res.headers.get('content-length') || '';
  const mod = res.headers.get('last-modified') || '';
  return `${etag}|${len}|${mod}`;
}

/**
 * Loads public/data/recipeIndex.json and caches it in IndexedDB.
 * Checks file headers so updates to recipeIndex.json appear automatically.
 * Returns { recipes, notFound, fromCache }.
 */
export async function loadRecipeIndex({ forceRefresh = false } = {}) {
  const cached = !forceRefresh ? await readFromIndexedDb() : null;
  const cacheValid =
    cached &&
    Array.isArray(cached.recipes) &&
    cached.recipes.length > 0 &&
    Date.now() - (cached.savedAt || 0) < CACHE_TTL_MS;

  if (cacheValid && cached.signature) {
    try {
      const head = await fetch('/data/recipeIndex.json', {
        method: 'HEAD',
        cache: 'no-cache',
      });
      if (head.ok && getResponseSignature(head) === cached.signature) {
        return { recipes: cached.recipes, notFound: false, fromCache: true };
      }
    } catch {
      // Offline: return valid cached copy
      return { recipes: cached.recipes, notFound: false, fromCache: true };
    }
  }

  try {
    const res = await fetch('/data/recipeIndex.json', { cache: 'no-cache' });
    if (res.status === 404) {
      return { recipes: [], notFound: true, fromCache: false };
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      return { recipes: [], notFound: true, fromCache: false };
    }
    await writeToIndexedDb(data, getResponseSignature(res));
    return { recipes: data, notFound: false, fromCache: false };
  } catch {
    // If offline but cached data exists (even stale), use it
    const stale = cached || (await readFromIndexedDb());
    if (stale && Array.isArray(stale.recipes)) {
      return { recipes: stale.recipes, notFound: false, fromCache: true };
    }
    return { recipes: [], notFound: true, fromCache: false };
  }
}

import type {
  BestiaryData,
  CalculatorData,
  ItemDetail,
  MarketItem,
  MarketItemsResponse,
  MarketOrdersResponse,
  MarketTopOrders,
  Meta,
  PatchChangesData,
  PatchNotesData,
  SearchIndexItem,
  VaultData,
} from './types';

const DATA_BASE = `${import.meta.env.BASE_URL}data/`;

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(`${DATA_BASE}${file}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Не удалось загрузить ${file} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

let metaPromise: Promise<Meta> | null = null;
let indexPromise: Promise<SearchIndexItem[]> | null = null;
let calcPromise: Promise<CalculatorData> | null = null;
let newsPromise: Promise<PatchNotesData> | null = null;
let changesPromise: Promise<PatchChangesData> | null = null;
let vaultPromise: Promise<VaultData> | null = null;
let bestiaryPromise: Promise<BestiaryData> | null = null;
const categoryPromises = new Map<string, Promise<Map<string, ItemDetail>>>();

export function loadMeta(): Promise<Meta> {
  if (!metaPromise) {
    metaPromise = getJson<Meta>('meta.json').catch((err) => {
      metaPromise = null;
      throw err;
    });
  }
  return metaPromise;
}

export function loadSearchIndex(): Promise<SearchIndexItem[]> {
  if (!indexPromise) {
    indexPromise = getJson<{ items: SearchIndexItem[] }>('search-index.json')
      .then((data) => data.items || [])
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

export function loadCalculator(): Promise<CalculatorData> {
  if (!calcPromise) {
    calcPromise = getJson<CalculatorData>('calculator.json').catch((err) => {
      calcPromise = null;
      throw err;
    });
  }
  return calcPromise;
}

export function loadPatchNotes(): Promise<PatchNotesData> {
  if (!newsPromise) {
    newsPromise = getJson<PatchNotesData>('patch-notes.json').catch((err) => {
      newsPromise = null;
      throw err;
    });
  }
  return newsPromise;
}

export function loadPatchChanges(): Promise<PatchChangesData> {
  if (!changesPromise) {
    changesPromise = getJson<PatchChangesData>('patch-changes.json').catch((err) => {
      changesPromise = null;
      throw err;
    });
  }
  return changesPromise;
}

export function loadVault(): Promise<VaultData> {
  if (!vaultPromise) {
    vaultPromise = getJson<VaultData>('vault.json').catch((err) => {
      vaultPromise = null;
      throw err;
    });
  }
  return vaultPromise;
}

export function loadBestiary(): Promise<BestiaryData> {
  if (!bestiaryPromise) {
    bestiaryPromise = getJson<BestiaryData>('bestiary.json').catch((err) => {
      bestiaryPromise = null;
      throw err;
    });
  }
  return bestiaryPromise;
}

export function loadCategoryItems(slug: string): Promise<Map<string, ItemDetail>> {
  const cached = categoryPromises.get(slug);
  if (cached) return cached;
  const promise = getJson<ItemDetail[]>(`items/${slug}.json`)
    .then((items) => new Map(items.map((item) => [item.id, item])))
    .catch((err) => {
      categoryPromises.delete(slug);
      throw err;
    });
  categoryPromises.set(slug, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Market proxy config
// ---------------------------------------------------------------------------

const MARKET_PROXY_KEY = 'wf:marketProxy';
const ENV_PROXY = String(import.meta.env.VITE_MARKET_PROXY_URL || '').trim().replace(/\/+$/, '');
const IS_LOCAL =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const DEV_PROXY = import.meta.env.DEV || IS_LOCAL ? '/api/market' : '';

export function defaultMarketProxy(): string {
  return ENV_PROXY || DEV_PROXY;
}

export function getMarketProxy(): string {
  try {
    const stored = localStorage.getItem(MARKET_PROXY_KEY);
    if (stored !== null) return stored.replace(/\/+$/, '');
  } catch {
    /* ignore */
  }
  return defaultMarketProxy();
}

export function setMarketProxy(url: string): void {
  const clean = url.trim().replace(/\/+$/, '');
  try {
    if (!clean) localStorage.removeItem(MARKET_PROXY_KEY);
    else localStorage.setItem(MARKET_PROXY_KEY, clean);
  } catch {
    /* ignore */
  }
}

export function isDevProxy(): boolean {
  return getMarketProxy() === '/api/market';
}

// ---------------------------------------------------------------------------
// Minimal IndexedDB key-value cache (market item list is ~2.5 MB)
// ---------------------------------------------------------------------------

const DB_NAME = 'warframe-pwa';
const STORE = 'kv';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступен'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return undefined;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* cache is best-effort */
  }
}

const MARKET_ITEMS_KEY = 'market-items-v1';
const MARKET_ITEMS_TTL = 6 * 60 * 60 * 1000;

interface CachedMarketItems {
  ts: number;
  items: MarketItem[];
  apiVersion?: string;
}

export async function fetchMarketItems(proxyBase: string, force = false): Promise<{ items: MarketItem[]; apiVersion?: string }> {
  if (!proxyBase) throw new Error('Прокси маркета не настроен');
  if (!force) {
    const cached = await idbGet<CachedMarketItems>(MARKET_ITEMS_KEY);
    if (cached && Array.isArray(cached.items) && Date.now() - cached.ts < MARKET_ITEMS_TTL) {
      return { items: cached.items, apiVersion: cached.apiVersion };
    }
  }
  const res = await fetch(`${proxyBase}/v2/items`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Маркет: HTTP ${res.status}`);
  const data = (await res.json()) as MarketItemsResponse;
  if (!Array.isArray(data.data)) throw new Error('Маркет вернул неожиданный формат списка предметов');
  const itemList = data.data;
  await idbSet<CachedMarketItems>(MARKET_ITEMS_KEY, { ts: Date.now(), items: itemList, apiVersion: data.apiVersion });
  return { items: itemList, apiVersion: data.apiVersion };
}

export async function fetchMarketTopOrders(proxyBase: string, slug: string): Promise<MarketTopOrders> {
  if (!proxyBase) throw new Error('Прокси маркета не настроен');
  const res = await fetch(`${proxyBase}/v2/orders/item/${encodeURIComponent(slug)}/top`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Маркет: HTTP ${res.status}`);
  const data = (await res.json()) as MarketOrdersResponse;
  const payload = data.data;
  if (payload && !Array.isArray(payload) && Array.isArray(payload.sell) && Array.isArray(payload.buy)) {
    return payload;
  }
  throw new Error('Маркет вернул неожиданный формат ордеров');
}

export function clearDataCachesMemory(): void {
  metaPromise = null;
  indexPromise = null;
  calcPromise = null;
  newsPromise = null;
  changesPromise = null;
  vaultPromise = null;
  categoryPromises.clear();
}

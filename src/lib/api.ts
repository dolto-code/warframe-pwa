/**
 * API активностей. Важно: общий endpoint api.warframestat.us/pc/ периодически
 * отвечает слишком долго, поэтому забираем данные по отдельным подресурсам
 * параллельно — каждый маленький и быстрый (проверено 28.12.2026).
 */
const BASE = 'https://api.warframestat.us/pc';
const CACHE_KEY = 'wf:activities:v1';
const REQUEST_TIMEOUT = 8000;

export interface CycleData {
  id?: string;
  activation?: string;
  expiry?: string;
  state?: string;
  isDay?: boolean;
  isWarm?: boolean;
  timeLeft?: string;
  choices?: { category?: string; choices?: string[] }[];
}

export interface Fissure {
  id: string;
  activation?: string;
  expiry?: string;
  node?: string;
  missionType?: string;
  enemy?: string;
  tier?: string;
  tierNum?: number;
  isStorm?: boolean;
  isHard?: boolean;
}

export interface AlertReward {
  countedItems?: { type?: string; count?: number; uniqueName?: string }[];
  credits?: number;
  items?: string[];
  /** Worldstate иногда отдаёт ссылку на превью награды; используем только как подсказку. */
  thumbnail?: string;
  /** Цвет награды в ARGB-виде (как отдаёт API). */
  color?: number;
}

export interface Alert {
  id: string;
  activation?: string;
  expiry?: string;
  tag?: string;
  rewardTypes?: string[];
  mission?: {
    description?: string;
    node?: string;
    type?: string;
    faction?: string;
    reward?: AlertReward;
    minEnemyLevel?: number;
    maxEnemyLevel?: number;
    maxWaveNum?: number;
    nightmare?: boolean;
    levelOverride?: string;
  };
}

export interface SortieVariant {
  missionType?: string;
  node?: string;
  modifier?: string;
  modifierDescription?: string;
}

export interface Sortie {
  id: string;
  activation?: string;
  expiry?: string;
  rewardPool?: string;
  variants?: SortieVariant[];
  boss?: string;
  faction?: string;
}

export interface ArchonHunt {
  id?: string;
  activation?: string;
  expiry?: string;
  rewardPool?: string;
  missions?: { node?: string; type?: string; nightmare?: boolean }[];
  variants?: SortieVariant[];
  boss?: string;
  faction?: string;
}

export interface VoidTrader {
  id?: string;
  activation?: string;
  expiry?: string;
  character?: string;
  location?: string;
  inventory?: { item?: string; ducats?: number; credits?: number; uniqueName?: string }[];
  active?: boolean;
}

export interface VaultTraderItem {
  /** Внутренний путь предмета: помогает отличить вещи от наборов и косметики. */
  uniqueName?: string;
  item?: string;
  ducats?: number | null;
  credits?: number | null;
}

export interface VaultTrader {
  id?: string;
  activation?: string;
  expiry?: string;
  character?: string;
  location?: string;
  inventory?: VaultTraderItem[];
  active?: boolean;
}

export interface SteelPath {
  currentReward?: { name?: string; cost?: number };
  activation?: string;
  expiry?: string;
  remaining?: string;
  rotation?: { name?: string; cost?: number }[];
  incursions?: { activation?: string; expiry?: string };
}

export interface DailyDeal {
  id?: string;
  activation?: string;
  expiry?: string;
  item?: string;
  uniqueName?: string;
  originalPrice?: number;
  salePrice?: number;
  total?: number;
  sold?: number;
  discount?: number;
}

export interface Arbitration {
  id?: string;
  activation?: string;
  expiry?: string;
  node?: string;
  type?: string;
  enemy?: string;
  expired?: boolean;
  archwing?: boolean;
  sharkwing?: boolean;
}

export interface EventItem {
  id?: string;
  description?: string;
  node?: string;
  expiry?: string;
  activation?: string;
  type?: string;
  faction?: string;
  /** В разных версиях worldstate события отдают награды по-разному. */
  reward?: AlertReward;
  rewards?: AlertReward[];
  rewardTypes?: string[];
  thumbnail?: string;
  imageName?: string;
  health?: number;
  maxHealth?: number;
  progress?: number;
  tag?: string;
}

export interface ActivitiesData {
  fetchedAt: number;
  cycles: {
    cetus?: CycleData;
    cambion?: CycleData;
    vallis?: CycleData;
    duviri?: CycleData;
    earth?: CycleData;
  };
  fissures: Fissure[];
  alerts: Alert[];
  sortie?: Sortie | null;
  archonHunt?: ArchonHunt | null;
  voidTrader?: VoidTrader | null;
  steelPath?: SteelPath | null;
  arbitration?: Arbitration | null;
  dailyDeals: DailyDeal[];
  events: EventItem[];
  construction?: { fomorianProgress?: number; razorbackProgress?: number } | null;
  simaris?: { target?: string; isTargetActive?: boolean } | null;
  failed: string[];
}

async function fetchJson<T>(path: string, timeoutMs = REQUEST_TIMEOUT): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Текущая ротация Варии (Прайм-Возрождение). Отдельный лёгкий запрос — отвечает быстро. */
export async function fetchVaultTrader(): Promise<VaultTrader> {
  return fetchJson<VaultTrader>('vaultTrader', 8000);
}

const RESOURCES = [
  'cetusCycle',
  'cambionCycle',
  'vallisCycle',
  'duviriCycle',
  'earthCycle',
  'fissures',
  'alerts',
  'events',
  'sortie',
  'archonHunt',
  'voidTrader',
  'arbitration',
  'steelPath',
  'dailyDeals',
  'constructionProgress',
  'simaris',
] as const;

type ResourceName = (typeof RESOURCES)[number];

export async function fetchActivities(): Promise<ActivitiesData> {
  const entries = await Promise.allSettled(RESOURCES.map((r) => fetchJson<unknown>(r)));
  const raw = new Map<ResourceName, unknown>();
  const failed: string[] = [];
  RESOURCES.forEach((name, i) => {
    const res = entries[i];
    if (res.status === 'fulfilled') raw.set(name, res.value);
    else failed.push(name);
  });

  // If every request failed, there is nothing useful to show.
  if (raw.size === 0) {
    throw new Error('Сервис активностей недоступен');
  }

  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const obj = <T,>(v: unknown): T | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : undefined);

  const constructionRaw = obj<{ fomorianProgress?: string; razorbackProgress?: string }>(raw.get('constructionProgress'));

  return {
    fetchedAt: Date.now(),
    cycles: {
      cetus: obj<CycleData>(raw.get('cetusCycle')),
      cambion: obj<CycleData>(raw.get('cambionCycle')),
      vallis: obj<CycleData>(raw.get('vallisCycle')),
      duviri: obj<CycleData>(raw.get('duviriCycle')),
      earth: obj<CycleData>(raw.get('earthCycle')),
    },
    fissures: arr<Fissure>(raw.get('fissures')),
    alerts: arr<Alert>(raw.get('alerts')),
    sortie: obj<Sortie>(raw.get('sortie')) || null,
    archonHunt: obj<ArchonHunt>(raw.get('archonHunt')) || null,
    voidTrader: obj<VoidTrader>(raw.get('voidTrader')) || null,
    steelPath: obj<SteelPath>(raw.get('steelPath')) || null,
    arbitration: obj<Arbitration>(raw.get('arbitration')) || null,
    dailyDeals: arr<DailyDeal>(raw.get('dailyDeals')),
    events: arr<EventItem>(raw.get('events')),
    construction: constructionRaw
      ? {
          fomorianProgress: Number(constructionRaw.fomorianProgress),
          razorbackProgress: Number(constructionRaw.razorbackProgress),
        }
      : null,
    simaris: obj<{ target?: string; isTargetActive?: boolean }>(raw.get('simaris')) || null,
    failed,
  };
}

export function loadActivitiesCache(): ActivitiesData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActivitiesData;
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveActivitiesCache(data: ActivitiesData): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    /* quota or private mode — ignore */
  }
}

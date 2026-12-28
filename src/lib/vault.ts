import type { VaultTrader } from './api';
import type { VaultItem, VaultResurgence } from './types';

/**
 * Слова, которые не помогают отличить один Prime-предмет от другого:
 * «Prime», тип слота, слова из названий наборов и косметики.
 */
const GENERIC_WORDS = new Set([
  'prime',
  'weapon',
  'weapons',
  'sidearm',
  'sentinel',
  'power',
  'suit',
  'pack',
  'single',
  'dual',
  'accessories',
  'accessory',
  'set',
  'armor',
  'crown',
  'halo',
  'bobble',
  'head',
  'dangle',
  'melee',
  'sigil',
  'glyph',
  'glyphs',
  'relic',
  'projection',
  'void',
  'bronze',
]);

/**
 * Ключ для сопоставления названий: «Prime Epitaph Sidearm Weapon» и «Epitaph Prime»
 * дают одинаковый набор значимых слов. Названия в API английские, поэтому
 * нормализуем только латиницу и цифры.
 */
export function normalizeVaultKey(name: string): string {
  const tokens = String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !GENERIC_WORDS.has(t));
  return [...new Set(tokens)].sort().join(' ');
}

/** В инвентаре Варии есть наборы, косметика и реликвии — берём только сами предметы. */
function isStoreItem(uniqueName: string | undefined): boolean {
  const u = String(uniqueName || '').toLowerCase();
  return [
    '/storeitems/powersuits/',
    '/storeitems/weapons/',
    '/storeitems/types/sentinels/sentinelpowersuits/',
    '/storeitems/types/sentinels/sentinelweapons/',
  ].some((prefix) => u.includes(prefix));
}

function localizeLocation(location: string | null | undefined): string | null {
  if (!location) return null;
  if (/Maroo'?s Bazaar/i.test(location)) return 'Базар Мару (Марс)';
  return location;
}

function localizeCharacter(name: string | null | undefined): string | null {
  if (!name) return null;
  if (/varzia/i.test(name)) return 'Вария';
  return name;
}

export interface ResurgenceView {
  names: string[];
  character: string | null;
  location: string | null;
  expiry: string | null;
  source: 'api' | 'snapshot';
}

/**
 * Сопоставляет живую ротацию Варии с предметами Хранилища.
 * Если API недоступен или ничего не совпало — возвращает снимок на дату сборки.
 */
export function resolveResurgence(
  trader: VaultTrader | null,
  vaultItems: VaultItem[],
  snapshot: VaultResurgence,
): ResurgenceView {
  if (trader) {
    const byKey = new Map<string, string>();
    for (const item of vaultItems) {
      const key = normalizeVaultKey(item.name);
      if (key && !byKey.has(key)) byKey.set(key, item.name);
    }
    const names: string[] = [];
    for (const entry of trader.inventory || []) {
      if (!entry?.item || !isStoreItem(entry.uniqueName)) continue;
      const name = byKey.get(normalizeVaultKey(entry.item));
      if (name && !names.includes(name)) names.push(name);
    }
    if (names.length > 0) {
      return {
        names,
        character: localizeCharacter(trader.character) || snapshot.character,
        location: localizeLocation(trader.location) || snapshot.location,
        expiry: trader.expiry || null,
        source: 'api',
      };
    }
  }
  const known = new Set(vaultItems.map((i) => i.name));
  return {
    names: snapshot.names.filter((n) => known.has(n)),
    character: snapshot.character,
    location: snapshot.location,
    expiry: snapshot.expiry,
    source: 'snapshot',
  };
}

/** Предметы Хранилища для показа в блоке текущей ротации (в порядке имён). */
export function rotationItems(vaultItems: VaultItem[], names: string[]): VaultItem[] {
  const byName = new Map(vaultItems.map((i) => [i.name, i]));
  return names.map((n) => byName.get(n)).filter((i): i is VaultItem => Boolean(i));
}

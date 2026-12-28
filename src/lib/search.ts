import type { SearchIndexItem } from './types';

export const SEARCH_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'warframes', label: 'Варфреймы' },
  { id: 'weapons', label: 'Оружие' },
  { id: 'mods', label: 'Моды' },
  { id: 'arcanes', label: 'Арканы' },
  { id: 'relics', label: 'Реликвии' },
  { id: 'resources', label: 'Ресурсы' },
  { id: 'companions', label: 'Компаньоны' },
  { id: 'gear', label: 'Снаряжение' },
];

const WEAPON_CATS = new Set(['primary', 'secondary', 'melee', 'archwing']);

export function matchesFilter(cat: string, filter: string): boolean {
  if (filter === 'all' || !filter) return true;
  if (filter === 'weapons') return WEAPON_CATS.has(cat);
  return cat === filter;
}

/** Lowercase, ё→е, punctuation → space. Works for Cyrillic and other scripts. */
export function normalizeText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[’'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const namesCache = new WeakMap<SearchIndexItem, string[]>();

export function getNormalizedNames(item: SearchIndexItem): string[] {
  const cached = namesCache.get(item);
  if (cached) return cached;
  const all = [item.name, ...Object.values(item.names || {})]
    .filter((v): v is string => Boolean(v))
    .map(normalizeText)
    .filter(Boolean);
  const unique = [...new Set(all)];
  namesCache.set(item, unique);
  return unique;
}

export interface SearchOutcome {
  items: SearchIndexItem[];
  total: number;
}

/**
 * Поиск по названиям на всех загруженных языках (официальная локализация игры).
 * Поддерживает несколько слов в любом порядке и частичные совпадения слов.
 */
export function searchItems(
  items: SearchIndexItem[],
  query: string,
  filter = 'all',
  limit = 60,
): SearchOutcome {
  const q = normalizeText(query);
  if (!q) return { items: [], total: 0 };
  const tokens = q.split(' ').filter(Boolean);
  const scored: { item: SearchIndexItem; score: number; label: string }[] = [];

  for (const item of items) {
    if (!matchesFilter(item.cat, filter)) continue;
    const names = getNormalizedNames(item);
    if (!names.length) continue;
    let best = 0;
    for (const n of names) {
      if (n === q) {
        best = Math.max(best, 100);
        continue;
      }
      if (n.startsWith(q)) {
        best = Math.max(best, 82 + (q.length / n.length) * 12);
        continue;
      }
      const idx = n.indexOf(q);
      if (idx >= 0) {
        best = Math.max(best, 64 + (q.length / n.length) * 8 - Math.min(idx, 10) * 0.3);
        continue;
      }
      // Multi-word queries: words can be in any order or split across locales.
      if (tokens.length > 1 && tokens.every((t) => n.includes(t))) {
        best = Math.max(best, 48);
      }
    }
    if (best === 0 && tokens.length > 1) {
      const joined = names.join(' ');
      if (tokens.every((t) => joined.includes(t))) best = 40;
    }
    if (best === 0) {
      // Partial-word matches ("некрос прай" → "некрос прайм").
      const words = names.flatMap((n) => n.split(' '));
      if (tokens.every((t) => words.some((w) => w.startsWith(t) || (t.length >= 4 && w.includes(t))))) {
        best = 34;
      }
    }
    if (best > 0) {
      scored.push({
        item,
        score: best,
        label: item.names?.ru || item.name,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, 'ru') || a.item.name.localeCompare(b.item.name));
  return {
    items: scored.slice(0, limit).map((s) => s.item),
    total: scored.length,
  };
}

export function displayName(item: { name: string; names?: Record<string, string | undefined> }): string {
  return item.names?.ru || item.name;
}

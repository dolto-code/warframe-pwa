import { fmtInt, fmtNum, formatDate } from './format';
import type {
  ChangeDirection,
  ChangeTone,
  PatchChangeItem,
  PatchChangesData,
  PatchComparison,
  PatchStatChange,
} from './types';

/**
 * Адрес локальной картинки раздела «Изменения патча».
 * В данных пути относительные («changes/mods/rupture.webp»), поэтому
 * добавляем base сборки (./) — приложение работает и из подпапки GitHub Pages.
 */
export function changeImageUrl(image: string, base = import.meta.env.BASE_URL || './'): string {
  if (!image) return '';
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(image) || image.startsWith('data:')) return image;
  if (image.startsWith('/')) return image;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${image.replace(/^\.?\//, '')}`;
}

/** Число в русском формате: целые — без дробной части, остальные — до двух знаков. */
export function formatStatNumber(value: number): string {
  return Number.isInteger(value) ? fmtInt(value) : fmtNum(value, 2);
}

/**
 * Дата патча в формате «9 декабря 2026 г.». Даты в данных — без времени
 * (YYYY-MM-DD), поэтому собираем локальную дату: иначе в западных часовых
 * поясах UTC-полночь показывала бы предыдущий день.
 */
export function formatPatchDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return formatDate(value);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** Значение характеристики с единицей измерения; строки (диапазоны) возвращаются как есть. */
export function formatStatValue(value: number | string | null | undefined, unit = ''): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  return `${formatStatNumber(value)}${unit}`;
}

/**
 * Значение «стало» в строке изменения. У добавленной характеристики
 * показываем ведущий «+», как в игре («+60%», «+45%»); у базовых
 * характеристик нового предмета (base = true) — обычное значение.
 */
export function formatChangeNow(change: PatchStatChange, base = false): string {
  const text = formatStatValue(change.to, change.unit);
  if (!base && change.from === null && typeof change.to === 'number' && change.to > 0) return `+${text}`;
  return text;
}

/** Безопасно достаёт сравнение по id; при отсутствии — первое (или defaultId). */
export function findComparison(data: PatchChangesData, id: string | null | undefined): PatchComparison | null {
  if (!data.comparisons.length) return null;
  return (
    data.comparisons.find((item) => item.id === id) ||
    data.comparisons.find((item) => item.id === data.defaultId) ||
    data.comparisons[0]
  );
}

export interface ChangeFilter {
  key: string;
  label: string;
  count: number;
}

/** Фильтры для блока с группами (у IPS-модов — Удар / Пронзание / Разрез). */
export function buildChangeFilters(items: PatchChangeItem[]): ChangeFilter[] {
  const groups = new Map<string, ChangeFilter>();
  for (const item of items) {
    if (!item.tagKey || !item.tag) continue;
    const current = groups.get(item.tagKey);
    if (current) current.count += 1;
    else groups.set(item.tagKey, { key: item.tagKey, label: item.tag, count: 1 });
  }
  return [{ key: 'all', label: 'Все', count: items.length }, ...groups.values()];
}

/** Оставляет предметы выбранной группы; 'all' — все. */
export function filterChangeItems(items: PatchChangeItem[], filterKey: string): PatchChangeItem[] {
  if (!filterKey || filterKey === 'all') return items;
  return items.filter((item) => item.tagKey === filterKey);
}

/** CSS-класс строки/дельты по тону изменения. */
export function changeToneClass(tone: ChangeTone): string {
  if (tone === 'good') return 'is-good';
  if (tone === 'bad') return 'is-bad';
  return 'is-neutral';
}

/** Стрелка направления для бейджа разницы. */
export function changeDirectionGlyph(direction: ChangeDirection): string {
  if (direction === 'up') return '↑';
  if (direction === 'down') return '↓';
  return '';
}

/**
 * Подпись бейджа разницы. Сборщик уже кладёт deltaText для числовых изменений;
 * для диапазонов (Кува) и прочих текстовых строк показываем «выше»/«ниже».
 */
export function changeDeltaLabel(change: PatchStatChange): string {
  if (change.deltaText) return change.deltaText;
  switch (change.direction) {
    case 'new':
      return 'новая';
    case 'removed':
      return 'убрано';
    case 'up':
      return 'выше';
    case 'down':
      return 'ниже';
    default:
      return '';
  }
}

/** Собирает id сравнения из hash вида #/changes?c=hotfix-45-0-5. */
export function comparisonFromHash(hash: string): string | null {
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  if (!query) return null;
  const params = new URLSearchParams(query);
  const value = params.get('c');
  return value && /^[a-z0-9-]+$/i.test(value) ? value : null;
}

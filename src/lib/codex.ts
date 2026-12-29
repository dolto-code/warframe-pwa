import coverWarframes from '../assets/codex/warframes.webp';
import coverPrimary from '../assets/codex/primary.webp';
import coverSecondary from '../assets/codex/secondary.webp';
import coverMelee from '../assets/codex/melee.webp';
import coverArchwing from '../assets/codex/archwing.webp';
import coverCompanions from '../assets/codex/companions.webp';
import coverMods from '../assets/codex/mods.webp';
import coverArcanes from '../assets/codex/arcanes.webp';
import coverRelics from '../assets/codex/relics.webp';
import coverResources from '../assets/codex/resources.webp';
import coverGear from '../assets/codex/gear.webp';

export interface CodexBlock {
  /** Совпадает с cat у предметов в поисковом индексе. */
  slug: string;
  title: string;
  description: string;
  cover: string;
  /** Короткая подпись для обложки. */
  kicker: string;
}

/**
 * Разделы Кодекса. Порядок повторяет структуру базы WFCD, а обложки
 * собраны из официальных изображений предметов и лежат локально —
 * блоки не зависят от CDN и доступны офлайн.
 */
export const CODEX_BLOCKS: CodexBlock[] = [
  {
    slug: 'warframes',
    title: 'Варфреймы',
    kicker: 'Боевые оболочки',
    description: 'Характеристики, части, рецепты и источники добычи всех варфреймов.',
    cover: coverWarframes,
  },
  {
    slug: 'primary',
    title: 'Основное оружие',
    kicker: 'Арсенал',
    description: 'Винтовки, дробовики, луки, снайперские винтовки и гранатомёты.',
    cover: coverPrimary,
  },
  {
    slug: 'secondary',
    title: 'Вторичное оружие',
    kicker: 'Арсенал',
    description: 'Пистолеты, пистолеты-пулемёты, метательное и экзотическое оружие.',
    cover: coverSecondary,
  },
  {
    slug: 'melee',
    title: 'Ближний бой',
    kicker: 'Арсенал',
    description: 'Клинки, древковое оружие, кулаки, молоты и тяжёлое оружие.',
    cover: coverMelee,
  },
  {
    slug: 'archwing',
    title: 'Арчвинг',
    kicker: 'Космос',
    description: 'Арчвинги, арч-пушки и арч-клинки для боёв в открытом космосе.',
    cover: coverArchwing,
  },
  {
    slug: 'companions',
    title: 'Компаньоны',
    kicker: 'Спутники',
    description: 'Стражи, питомцы и их оружие — верные помощники Тэнно.',
    cover: coverCompanions,
  },
  {
    slug: 'mods',
    title: 'Моды',
    kicker: 'Усиления',
    description: 'Моды для варфреймов, оружия, стражей и питомцев.',
    cover: coverMods,
  },
  {
    slug: 'arcanes',
    title: 'Арканы',
    kicker: 'Усиления',
    description: 'Арканы для варфреймов, оружия и оператора.',
    cover: coverArcanes,
  },
  {
    slug: 'relics',
    title: 'Реликвии',
    kicker: 'Бездна',
    description: 'Реликвии Бездны: тиры, содержимое и шансы выпадения наград.',
    cover: coverRelics,
  },
  {
    slug: 'resources',
    title: 'Ресурсы и материалы',
    kicker: 'Крафт',
    description: 'Ресурсы, части рыб, самоцветы и компоненты для сборки снаряжения.',
    cover: coverResources,
  },
  {
    slug: 'gear',
    title: 'Снаряжение',
    kicker: 'Инвентарь',
    description: 'Сканеры, удочки, приманки, консервы и другие полезные предметы.',
    cover: coverGear,
  },
];

export function findCodexBlock(slug: string | null | undefined): CodexBlock | undefined {
  if (!slug) return undefined;
  return CODEX_BLOCKS.find((b) => b.slug === slug);
}

/**
 * Состояние страницы Кодекса, на которую нужно вернуться из карточки.
 * Хранится в истории переходов по рецептам вместе с предметом.
 */
export interface CodexPageState {
  blockSlug: string | null;
  query: string;
  visibleCount: number;
}

/** Раздел Кодекса, к которому относится категория предмета (или null). */
export function codexBlockForCat(cat: string | null | undefined): string | null {
  return findCodexBlock(cat)?.slug || null;
}

export interface CodexHashState {
  /** Известный раздел Кодекса или null. */
  cat: string | null;
  q: string;
  item: string | null;
}

/** Разбирает `#/search?cat=…&q=…&item=…`; неизвестные разделы отбрасываются. */
export function readCodexHash(hash: string): CodexHashState {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(hash.split('?')[1] || '');
  } catch {
    params = new URLSearchParams();
  }
  return {
    cat: findCodexBlock(params.get('cat'))?.slug || null,
    q: params.get('q') || '',
    item: params.get('item') || null,
  };
}

/** Собирает hash Кодекса: раздел, поисковый запрос и открытая карточка. */
export function buildCodexHash(state: { cat?: string | null; q?: string; item?: string | null }): string {
  const search = new URLSearchParams();
  if (state.cat) search.set('cat', state.cat);
  const q = (state.q || '').trim();
  if (q) search.set('q', q);
  if (state.item) search.set('item', state.item);
  const qs = search.toString();
  return `#/search${qs ? `?${qs}` : ''}`;
}

/** Русское склонение: 1 предмет, 2 предмета, 5 предметов. */
export function itemsCountLabel(count: number): string {
  const n = Math.abs(count);
  const mod10 = n % 10;
  const mod100 = n % 100;
  let word = 'предметов';
  if (mod10 === 1 && mod100 !== 11) word = 'предмет';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'предмета';
  return `${count.toLocaleString('ru-RU')} ${word}`;
}

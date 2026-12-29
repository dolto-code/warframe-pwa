export type TabId = 'activities' | 'search' | 'vault' | 'market' | 'calculator' | 'patches';

export type LocaleCode = 'ru' | 'uk' | 'de' | 'fr' | 'es' | 'it' | 'pl' | 'pt' | 'ja' | 'ko' | 'zh' | 'tc' | 'tr' | 'th';

export interface SearchIndexItem {
  id: string;
  name: string;
  cat: string;
  type: string;
  /** Изображение предмета (WFCD CDN), для карточек и списков Кодекса. */
  image?: string | null;
  names: Partial<Record<LocaleCode, string>>;
}

export interface Meta {
  generatedAt: string;
  dataVersion: string;
  totalItems: number;
  categories: { slug: string; label: string; count: number }[];
  locales: string[];
  sources: {
    items: string;
    drops: string;
    disclaimer: string;
    updatedAt: Record<string, string | null>;
  };
}

export interface DamageStats {
  totalDamage: number | null;
  types: Record<string, number>;
  critChance: number | null;
  critMult: number | null;
  statusChance: number | null;
  fireRate: number | null;
  magazine: number | null;
  reload: number | null;
  multishot: number | null;
  trigger: string | null;
  accuracy: number | null;
}

export interface FrameStats {
  health: number | null;
  shield: number | null;
  armor: number | null;
  energy: number | null;
  sprintSpeed: number | null;
}

export interface ModInfo {
  rarity: string | null;
  polarity: string | null;
  drain: number | null;
  maxRank: number;
  stats: string[];
  compat: string | null;
}

export interface ArcaneInfo {
  rarity: string | null;
  maxRank: number;
  stats: string[];
}

export interface DropEntry {
  group: string | null;
  place: string;
  rarity: string | null;
  chance: number;
}

/** Рецепт крафта: ресурсы и параметры сборки. */
export interface RecipeInfo {
  ingredients: RecipeIngredient[];
  /** Стоимость сборки в кредитах (buildPrice). */
  credits?: number;
  /** Время сборки в секундах. */
  buildTime?: number;
}

export interface RecipeIngredient {
  /** ID предмета в базе — если у ингредиента есть собственная страница, на неё можно перейти. */
  id?: string;
  name: string;
  count: number;
  /** Если ингредиент сам крафтится из чертежа — его рецепт. */
  craft?: RecipeInfo;
}

export interface RecipeEntry {
  /** ID предмета в базе — для перехода на страницу компонента или ресурса. */
  id?: string;
  name: string;
  count: number;
  /** Ресурсы, необходимые для крафта этого компонента. */
  craft?: RecipeInfo;
}

export interface AcquisitionInfo {
  /** Короткие пояснения: квест, заказы, торговец, Додзё, Маркет и т.п. */
  lines: string[];
  source?: { label: string; url: string };
}

export interface ItemDetail {
  id: string;
  name: string;
  nameRu: string;
  cat: string;
  type: string | null;
  rarity: string | null;
  masteryReq: number | null;
  tradable: boolean | null;
  isPrime?: boolean;
  vaulted?: boolean;
  /** Предмет был в Прайм Хранилище, но больше в него не входит (Prime Legends / снят с хранения). */
  formerVaulted?: boolean;
  /** Доступен навсегда по программе «Легенды Прайм». */
  primeLegend?: boolean;
  image: string | null;
  description: string;
  descriptionEn?: string;
  marketSlug?: string | null;
  wikiUrl?: string;
  stats?: DamageStats;
  frame?: FrameStats | null;
  mod?: ModInfo;
  arcane?: ArcaneInfo;
  relicRewards?: { name: string; rarity: string | null; chance: number }[];
  recipe?: RecipeEntry[];
  drops: DropEntry[];
  dropTotal: number;
  /** Как получить предмет, если он не выпадает из обычных таблиц дропа. */
  acquisition?: AcquisitionInfo;
}

export interface PatchNoteSection {
  key: string;
  label: string;
  en: string;
  ru: string;
  truncated: boolean;
  translated: boolean;
}

export interface PatchNote {
  id: string;
  url: string;
  name: string;
  titleRu: string;
  date: string;
  type: string;
  typeRu: string;
  imgUrl: string | null;
  sections: PatchNoteSection[];
  translated: boolean;
}

export interface PatchNotesData {
  generatedAt: string;
  source: string;
  provider: string;
  notes: PatchNote[];
}

export interface MarketI18n {
  name?: string;
  icon?: string;
  thumb?: string;
}

export interface MarketItem {
  id: string;
  slug: string;
  gameRef?: string;
  tags?: string[];
  maxRank?: number;
  i18n?: Record<string, MarketI18n>;
}

export interface MarketOrderUser {
  id?: string;
  ingameName?: string;
  slug?: string;
  reputation?: number;
  platform?: string;
  crossplay?: boolean;
  locale?: string;
  status?: string;
  lastSeen?: string;
}

export interface MarketOrder {
  id: string;
  type: 'sell' | 'buy';
  platinum: number;
  quantity: number;
  perTrade?: number;
  rank?: number;
  visible?: boolean;
  createdAt?: string;
  updatedAt?: string;
  user?: MarketOrderUser;
}

export interface MarketTopOrders {
  sell: MarketOrder[];
  buy: MarketOrder[];
}

export interface MarketItemsResponse {
  apiVersion?: string;
  data: MarketItem[];
  error?: unknown;
}

export interface MarketOrdersResponse {
  apiVersion?: string;
  data: MarketTopOrders | MarketOrder[];
  error?: unknown;
}

// --- Calculator --------------------------------------------------------------

export type PrimaryElement = 'toxin' | 'electricity' | 'cold' | 'heat';
export type DamageType =
  | 'impact'
  | 'puncture'
  | 'slash'
  | PrimaryElement
  | 'corrosive'
  | 'blast'
  | 'gas'
  | 'radiation'
  | 'magnetic'
  | 'viral'
  | 'void'
  | 'tau'
  | 'true';

export interface Effects {
  damage?: number;
  multishot?: number;
  critChance?: number;
  critDamage?: number;
  fireRate?: number;
  statusChance?: number;
  element?: Partial<Record<DamageType, number>>;
  physical?: Partial<Record<'impact' | 'puncture' | 'slash', number>>;
  faction?: Record<string, number>;
}

export type ConditionalKind =
  | 'multishotPerStack'
  | 'damagePerStatusStack'
  | 'damagePerStack'
  | 'critDamageAndMultishotPerStack'
  | 'damagePerStatus'
  | 'critDamagePerStack'
  | 'damageFlat'
  | 'multishotFlat';

export interface Conditional {
  kind: ConditionalKind;
  label: string;
  perStack?: number;
  perStatus?: number;
  critDamagePerStack?: number;
  multishotPerStack?: number;
  maxStacks: number;
  maxStatuses?: number;
}

export interface CalcWeapon {
  id: string;
  name: string;
  nameRu: string;
  image: string | null;
  /** Врождённые полярности слотов в стандартном порядке (madurai, vazarin, naramon…). */
  polarities?: string[];
  exilusPolarity?: string | null;
  masteryReq: number | null;
  trigger: string | null;
  /** Группа в интерфейсе: основное / вторичное / ближний бой. */
  slot: 'primary' | 'secondary' | 'melee';
  /** Пул совместимых модов: винтовки/луки/снайперки/ракетницы, дробовики, пистолеты, ближний бой. */
  modPool: 'primary' | 'shotgun' | 'secondary' | 'melee';
  /** Тип оружия из данных WFCD (Rifle, Shotgun, Bow, Pistol, Melee и т.д.). */
  type: string | null;
  damage: Partial<Record<DamageType, number>>;
  totalDamage: number;
  critChance: number;
  critMult: number;
  statusChance: number;
  fireRate: number;
  magazine: number | null;
  reload: number | null;
  multishot: number;
}

export interface CalcMod {
  id: string;
  name: string;
  nameRu: string;
  /** Primary Mod / Shotgun Mod / Secondary Mod / Melee Mod. */
  modType: string;
  /** Значение compatName из WFCD (Rifle, Shotgun, Pistol, Melee и т.д.). */
  compat: string;
  rarity: string | null;
  polarity: string | null;
  /** Базовый дренаж (ранг 0). */
  drain: number | null;
  /** Дренаж на максимальном ранге (для расчёта вместимости и Forma). */
  maxDrain?: number;
  /** Картинка карточки мода (WFCD CDN). */
  image?: string | null;
  maxRank: number;
  stats: string[];
  effects: Effects;
  conditional: Conditional | null;
}

export interface CalcArcane {
  id: string;
  name: string;
  nameRu: string;
  /** Primary Arcane / Secondary Arcane / Shotgun Arcane / Bow Arcane. */
  arcaneType: string;
  rarity: string | null;
  maxRank: number;
  stats: string[];
  conditional: Conditional;
}

export interface CalculatorData {
  generatedAt: string;
  weapons: CalcWeapon[];
  mods: CalcMod[];
  arcanes: CalcArcane[];
  unsupportedConditionalMods: string[];
  limits: string[];
}

export interface BuildState {
  /** Выбранные моды в порядке слотов (берётся из modSlots; используется движком для порядка стихий). */
  modIds: string[];
  /**
   * Раскладка модов по 8 слотам оружия (2 ряда × 4, стандартный порядок игры; null — пустой слот).
   * Врождённые полярности оружия привязаны к позициям, поэтому порядок слотов важен.
   * Необязательное поле — старые билды без раскладки восстанавливаются из modIds.
   */
  modSlots?: (string | null)[];
  arcaneId: string | null;
  arcaneStacks: number;
  condStacks: Record<string, number>;
  /** Число типов статусов на цели для Condition Overload / Galvanized Aptitude / Shotgun / Galvanized Shot. */
  statusCount: number;
}

export interface TargetState {
  faction: string;
  armor: number;
}

// ---------------------------------------------------------------------------
// Прайм Хранилище
// ---------------------------------------------------------------------------

export interface VaultItem {
  id: string;
  name: string;
  nameRu: string;
  cat: string;
  type: string | null;
  image: string | null;
  /** Локальная миниатюра в public/vault-icons (файл .webp). */
  icon?: string | null;
  masteryReq: number | null;
  marketSlug: string | null;
  wikiUrl: string | null;
  /** Предмета нет в общей базе поиска — карточка строится по данным Хранилища. */
  manual?: boolean;
  descriptionRu?: string;
  note?: string;
}

export interface VaultFormerItem {
  id: string | null;
  name: string;
  nameRu: string;
  cat: string;
  type: string | null;
  /** Доступен навсегда по программе «Легенды Прайм». */
  primeLegend: boolean;
  note?: string;
}

export interface VaultResurgence {
  names: string[];
  character: string | null;
  location: string | null;
  expiry: string | null;
  asOf: string;
}

export interface VaultData {
  generatedAt: string;
  sourceDate: string;
  source: string;
  sourceUrl: string;
  items: VaultItem[];
  groups: { slug: string; label: string; count: number }[];
  /** Снимок текущей ротации Прайм-Возрождения на дату сборки. */
  resurgence: VaultResurgence;
  /** Предметы, которые были в Хранилище, но больше в него не входят. */
  formerly: VaultFormerItem[];
  notes: string[];
}

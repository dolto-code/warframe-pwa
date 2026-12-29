export type TabId = 'activities' | 'search' | 'bestiary' | 'vault' | 'market' | 'calculator' | 'patches' | 'changes';

export type LocaleCode = 'ru' | 'uk' | 'de' | 'fr' | 'es' | 'it' | 'pl' | 'pt' | 'ja' | 'ko' | 'zh' | 'tc' | 'tr' | 'th';

export interface SearchIndexItem {
  id: string;
  name: string;
  cat: string;
  type: string;
  /** Изображение предмета (WFCD CDN), для карточек и списков Кодекса. */
  image?: string | null;
  /** Локальная миниатюра для быстрой и надёжной загрузки (например, иконки ресурсов). */
  localIcon?: string | null;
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

/** Ссылка из карточки ресурса на моба, с которого он выпадает. */
export interface EnemyDropRef {
  id: string;
  name: string;
  faction: string;
  factionLabel?: string;
  chance: number;
  amount?: number;
}

export interface BestiaryResourceDrop {
  /** ID ресурса в Кодексе. */
  id: string;
  name: string;
  nameRu: string;
  chance: number;
  amount?: number;
}

export interface BestiaryItemDrop {
  name: string;
  rarity: string | null;
  chance: number;
}

export interface BestiaryEnemy {
  id: string;
  name: string;
  faction: string;
  /** Имя файла на WARFRAME Wiki (резервный источник картинки). */
  image?: string | null;
  /** Локальная миниатюра в public/. */
  localIcon?: string | null;
  description?: string;
  health: number | null;
  shield: number | null;
  armor: number | null;
  resourceDrops: BestiaryResourceDrop[];
  modDrops?: BestiaryItemDrop[];
  blueprintDrops?: BestiaryItemDrop[];
}

export interface BestiaryFaction {
  id: string;
  label: string;
  count: number;
}

export interface BestiaryData {
  generatedAt: string;
  total: number;
  summary: {
    enemies: number;
    factions: number;
    enemiesWithResources: number;
    resourcesWithEnemies: number;
    resourcesTotal: number;
  };
  factions: BestiaryFaction[];
  enemies: BestiaryEnemy[];
  sources: { label: string; url: string }[];
  notes: string[];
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
  /** Враги, с которых выпадает ресурс (только для раздела «Ресурсы»). */
  enemyDrops?: EnemyDropRef[];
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
  /** Бонус к длительности статусов (доля, 0.6 = +60%). */
  statusDuration?: number;
  /** Бонус к статусному урону (доля, 0.9 = +90%). */
  statusDamage?: number;
  /** Бонус к размеру магазина (доля, 0.3 = +30%). */
  magazine?: number;
  /** Бонус к скорости перезарядки (доля; отрицательный — медленнее). */
  reload?: number;
  /** Шанс дополнительного Slash-прока при критическом попадании (Hunter Munitions). */
  forcedSlashOnCrit?: number;
  /** Шанс дополнительного Slash-прока от Impact-статуса (Internal Bleeding / Hemorrhage). */
  forcedSlashFromImpact?: number;
  /** Прибавка к максимуму стаков статуса, шт. (например, +1 к Puncture). */
  statusStacks?: Partial<Record<DamageType, number>>;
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
  | 'critChancePerStack'
  | 'statusChancePerStack'
  | 'fireRatePerStack'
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
  /** Есть ли у мода эффекты, которые реально участвуют в расчёте DPS/статуса. */
  modeled?: boolean;
  /** Строки характеристик, не учтённые в расчёте DPS (мод всё равно доступен для вместимости и Forma). */
  unmodeled?: string[];
  /** Мод фиксирует скорострельность на базовой (Cannonade). */
  locksFireRate?: boolean;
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
// Статус и эффекты статуса (результат расчёта)
// ---------------------------------------------------------------------------

export interface StatusTypeResult {
  type: DamageType;
  /** Название эффекта: «Кровотечение», «Вирус», «Коррозия»… */
  label: string;
  /** Доля урона этого типа в пуле проков (0..1). */
  weight: number;
  procsPerShot: number;
  procsPerSecond: number;
  /** Базовая длительность статуса, с. */
  baseDuration: number;
  /** Длительность с учётом модов, с. */
  duration: number;
  /** Максимум стаков с учётом модов; Infinity — без ограничения. */
  maxStacks: number;
  /** Ожидаемые активные стаки в устойчивом бою. */
  activeStacks: number;
  /** Эффективный урон DoT за тик (0, если статус не наносит периодический урон). */
  dotPerTick: number;
  /** Число тиков одного прока. */
  ticks: number;
  /** Суммарный эффективный DoT одного прока. */
  dotPerProc: number;
  /** Ожидаемый DoT этого типа в секунду в устойчивом бою. */
  dotDps: number;
  /** Короткое описание эффекта для интерфейса. */
  effect: string;
}

export interface StatusResult {
  /** Шанс статуса на попадание (паллету) без Tau-уязвимости. */
  baseChancePerHit: number;
  /** Итоговый шанс статуса на попадание с учётом Tau-уязвимости; может быть > 1. */
  chancePerHit: number;
  /** Ожидаемое число проков за выстрел (включая гарантированные Slash-проки). */
  procsPerShot: number;
  /** Ожидаемое число проков в секунду. */
  procsPerSecond: number;
  /** Вероятность хотя бы одного прока за выстрел (0..1). */
  atLeastOnePerShot: number;
  /** Множитель длительности статусов (1 + бонус). */
  durationMult: number;
  /** Множитель статусного урона (1 + бонус). */
  damageMult: number;
  types: StatusTypeResult[];
  /** Суммарный ожидаемый DoT в секунду (в устойчивом бою). */
  dotDps: number;
  /** Ожидаемый суммарный DoT от проков одного выстрела (за всё время действия). */
  dotPerShot: number;
  /** Снижение брони статусами (0..1). */
  armorStrip: number;
  effectiveArmor: number;
  armorDr: number;
  viralStacks: number;
  viralMultiplier: number;
  punctureStacks: number;
  critChanceFlat: number;
  coldStacks: number;
  critMultFlat: number;
  tauStacks: number;
  /** Множитель шанса статуса от Tau (1 + 0.1 × стаки). */
  statusVulnerability: number;
  /** Крит-параметры с учётом Cold/Puncture. */
  critChance: number;
  critMult: number;
  critAvgMult: number;
  /** Прямой урон/ DPS после дебаффов статусов (броня, крит, Viral). */
  directAvgShot: number;
  directBurstDps: number;
  directSustainedDps: number;
  /** Полный DPS с учётом эффектов статуса и DoT. */
  totalBurstDps: number;
  totalSustainedDps: number;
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

// ---------------------------------------------------------------------------
// Изменения патча
// ---------------------------------------------------------------------------

export type ChangeDirection = 'up' | 'down' | 'new' | 'removed' | 'same';
export type ChangeTone = 'good' | 'bad' | 'neutral';

export interface PatchRef {
  /** Оригинальное название патча. */
  name: string;
  nameRu: string;
  version: string;
  /** ISO-дата выхода патча. */
  date: string;
  url: string;
  kind: 'update' | 'hotfix';
}

export interface PatchStatChange {
  key: string;
  label: string;
  /** Числовое или текстовое (диапазон) значение «было»; null — характеристики не было. */
  from: number | string | null;
  to: number | string | null;
  unit?: string;
  direction: ChangeDirection;
  /** good — зелёный, bad — красный, neutral — без оценки. */
  tone: ChangeTone;
  /** Готовая подпись разницы: «+60%», «+30 (+9%)», «−10 000», «новая». */
  deltaText?: string;
  /** Пояснение под строкой: разбивка урона по типам и т. п. */
  detail?: string;
  note?: string;
}

export interface PatchBeforeItem {
  name: string;
  nameRu: string;
  image: string;
}

export interface PatchChangeItem {
  id: string;
  name: string;
  nameRu: string;
  image: string;
  category: string;
  /** Группа для фильтра (у IPS-модов — impact / puncture / slash). */
  tagKey?: string;
  tag?: string;
  badge?: string;
  badgeTone?: 'new' | 'gold';
  /** Короткая метка в шапке карточки: «MR 14» и т. п. */
  meta?: string;
  description?: string;
  /** Новый предмет: строки показывают базовые значения без «было → стало». */
  isNew?: boolean;
  /** Предыдущая версия предмета (например, Раута для Рауты Прайм). */
  before?: PatchBeforeItem;
  changes: PatchStatChange[];
}

export interface PatchChangeBlock {
  id: string;
  kind: 'mods' | 'weapons' | 'values';
  title: string;
  subtitle?: string;
  icon: string;
  columns?: 2 | 3 | 4;
  filterable?: boolean;
  /** Показывать легенду «повышение — зелёный, понижение — красный». */
  legend?: boolean;
  /**
   * Какие подписи использовать в легенде: direction — «повышение/понижение»
   * (характеристики, награды), price — «дороже/дешевле» (цены).
   */
  legendMode?: 'direction' | 'price';
  items: PatchChangeItem[];
  /** Сноска под блоком (Riven ×1.5, опечатка в патч-ноутах и т. п.). */
  note?: string;
}

export interface PatchComparison {
  id: string;
  /** Короткая подпись переключателя: «Update 45: Tau». */
  label: string;
  labelRu: string;
  /** Пояснение к сравнению: «Балансный патч», «Свежий хотфикс». */
  tagline: string;
  current: PatchRef;
  previous: PatchRef;
  headline: string;
  summary: string;
  counters: { value: string; label: string }[];
  blocks: PatchChangeBlock[];
  /** Короткий список прочих изменений comparison, без числовой пары «было → стало». */
  alsoChanged?: string[];
  footerNotes?: string[];
}

export interface PatchChangesData {
  generatedAt: string;
  source: string;
  sourceUrl: string;
  defaultId: string;
  comparisons: PatchComparison[];
  notes: string[];
}

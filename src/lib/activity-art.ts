/**
 * Игровая графика для «Центра активностей».
 *
 * Все картинки лежат локально в src/assets/activities (webp) и собираются Vite
 * через import.meta.glob — внешние URL в рантайме не используются, поэтому
 * раздел выглядит одинаково онлайн и из офлайн-кэша.
 */
import type { Alert, AlertReward, EventItem } from './api';
import { bossLabel } from './labels';

const modules = import.meta.glob('../assets/activities/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const ART: Record<string, string> = {};
for (const [path, url] of Object.entries(modules)) {
  const file = path.split('/').pop() || '';
  ART[file.replace(/\.webp$/i, '')] = url;
}

/** URL локального игрового ассета по ключу (например, `relic-axi`). */
export function artUrl(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  return ART[key];
}

/* ------------------------------------------------------------------ */
/* Разломы Бездны                                                      */
/* ------------------------------------------------------------------ */

const TIER_ART: Record<string, string> = {
  lith: 'relic-lith',
  meso: 'relic-meso',
  neo: 'relic-neo',
  axi: 'relic-axi',
  requiem: 'relic-requiem',
  // В API реликвии Реквиема иногда приходят как Immortal.
  immortal: 'relic-requiem',
};

export function relicArtKey(tier: string | null | undefined): string | null {
  const key = String(tier || '').trim().toLowerCase();
  return TIER_ART[key] || null;
}

/**
 * Omnia — не эра реликвии, а тип разлома: в нём можно открыть реликвию
 * любой эры, кроме Реквиема. Поэтому для Omnia показываем коллаж из четырёх
 * реликвий, а не выдуманную «реликвию Omnia».
 */
export const OMNIA_ERA_KEYS = ['relic-lith', 'relic-meso', 'relic-neo', 'relic-axi'];

/* ------------------------------------------------------------------ */
/* Миссии                                                              */
/* ------------------------------------------------------------------ */

const MISSION_ART: Record<string, string> = {
  defense: 'mission-defense',
  'mobile defense': 'mission-mobile-defense',
  extermination: 'mission-extermination',
  exterminate: 'mission-extermination',
  survival: 'mission-survival',
  interception: 'mission-interception',
  spy: 'mission-spy',
  rescue: 'mission-rescue',
  capture: 'mission-capture',
  sabotage: 'mission-sabotage',
  disruption: 'mission-disruption',
  excavation: 'mission-excavation',
  hijack: 'mission-hijack',
  assassination: 'mission-assassination',
  assassinate: 'mission-assassination',
  arena: 'mission-arena',
  'void flood': 'mission-void-flood',
  'void cascade': 'mission-void-cascade',
  'void armageddon': 'mission-void-flood',
  assault: 'mission-assault',
  skirmish: 'mission-skirmish',
  volatile: 'mission-skirmish',
  alchemy: 'mission-alchemy',
  ascension: 'mission-ascension',
  faceoff: 'mission-faceoff',
  defection: 'mission-defection',
  pursuit: 'mission-pursuit',
  rathuum: 'mission-rathuum',
  index: 'mission-index',
  'the index': 'mission-index',
  'sanctuary onslaught': 'mission-sanctuary',
  'elite sanctuary onslaught': 'mission-sanctuary',
  onslaught: 'mission-sanctuary',
  nightmare: 'mission-nightmare',
  'mirror defense': 'mission-defense',
  'conjunction survival': 'mission-survival',
  'void flood (steel path)': 'mission-void-flood',
};

/** Картинка для типа миссии; для неизвестных типов — нейтральный кадр миссии. */
export function missionArtKey(type: string | null | undefined): string {
  const raw = String(type || '').trim().toLowerCase();
  if (MISSION_ART[raw]) return MISSION_ART[raw];
  if (raw.includes('mobile defense')) return 'mission-mobile-defense';
  if (raw.includes('defense')) return 'mission-defense';
  if (raw.includes('survival')) return 'mission-survival';
  if (raw.includes('interception')) return 'mission-interception';
  if (raw.includes('extermin')) return 'mission-extermination';
  if (raw.includes('disruption')) return 'mission-disruption';
  if (raw.includes('excavation')) return 'mission-excavation';
  if (raw.includes('assassin')) return 'mission-assassination';
  if (raw.includes('onslaught')) return 'mission-sanctuary';
  if (raw.includes('sabotage')) return 'mission-sabotage';
  if (raw.includes('rescue')) return 'mission-rescue';
  if (raw.includes('capture')) return 'mission-capture';
  if (raw.includes('spy')) return 'mission-spy';
  if (raw.includes('hijack')) return 'mission-hijack';
  if (raw.includes('alchemy')) return 'mission-alchemy';
  if (raw.includes('ascension')) return 'mission-ascension';
  if (raw.includes('faceoff')) return 'mission-faceoff';
  if (raw.includes('void flood')) return 'mission-void-flood';
  if (raw.includes('void cascade')) return 'mission-void-cascade';
  if (raw.includes('index')) return 'mission-index';
  return 'mission-default';
}

/* ------------------------------------------------------------------ */
/* Боссы и особые задания                                              */
/* ------------------------------------------------------------------ */

const BOSS_ART: [RegExp, string][] = [
  [/archon\s*nira|нира/i, 'boss-archon-nira'],
  [/archon\s*boreal|бореаль/i, 'boss-archon-boreal'],
  [/archon\s*amar|амар/i, 'boss-archon-amar'],
  [/sargas\s*ruk|саргас\s*рук/i, 'boss-sargas-ruk'],
  [/vay\s*hek|вей\s*хек/i, 'boss-vay-hek'],
  [/kela\s*de\s*thaym|кела/i, 'boss-kela-de-thaym'],
  [/tyl\s*regor|тил\s*регор/i, 'boss-tyl-regor'],
  [/lephantis|лефантис/i, 'boss-lephantis'],
  [/jackal|джекл/i, 'boss-jackal'],
  [/ambulas|амбулас/i, 'boss-ambulas'],
  [/raptor|раптор/i, 'boss-raptors'],
  [/hyena|гиен/i, 'boss-hyena'],
  [/zanuka|harvester|занук/i, 'boss-zanuka'],
  [/sergeant|сержант/i, 'boss-sergeant'],
  [/alad\s*v|алад/i, 'boss-alad-v'],
  [/lech\s*kril|лех\s*крил/i, 'boss-lech-kril'],
  [/\bvor\b|вор/i, 'boss-vor'],
];

export function bossArtKey(boss: string | null | undefined): string | null {
  const raw = String(boss || '').trim();
  if (!raw) return null;
  for (const [re, key] of BOSS_ART) {
    if (re.test(raw)) return key;
  }
  return null;
}

const BOSS_NAME_EXTRA: Record<string, string> = {
  'General Sargas Ruk': 'Генерал Саргас Рук',
  'Sargas Ruk': 'Саргас Рук',
  'The Jackal': 'Джекл',
  Jackal: 'Джекл',
  'Lieutenant Lech Kril': 'Лейтенант Лех Крил',
  'Captain Vor': 'Капитан Вор',
  'Zanuka Hunter': 'Охотник Занука',
  'Hyena Pack': 'Стая Гиен',
  'Archon Nira': 'Архонт Нира',
  'Archon Boreal': 'Архонт Бореаль',
  'Archon Amar': 'Архонт Амар',
  'Mutalist Alad V': 'Заражённый Алад V',
};

/** Имя босса по-русски; для неизвестных имён возвращает исходную строку. */
export function bossName(raw: string | null | undefined): string {
  if (!raw) return '';
  return BOSS_NAME_EXTRA[raw] || bossLabel(raw);
}

/** Награды, которые показывает карточка арбитража. */
export const ARBITRATION_REWARDS: RewardVisual[] = [
  { id: 'arb-mod', label: 'Арбитражный мод', art: 'reward-riven' },
  { id: 'arb-endo', label: 'Эндо', art: 'reward-endo' },
  { id: 'arb-ayatan', label: 'Скульптура Аятан', art: 'reward-ayatan' },
];

/* ------------------------------------------------------------------ */
/* Торговцы и скидки                                                   */
/* ------------------------------------------------------------------ */

export function traderArtKey(character: string | null | undefined): string | null {
  const raw = String(character || '').trim();
  if (!raw || /baro|ки.?тир/i.test(raw)) return 'trader-baro';
  return null;
}

/** Предметы ежедневных скидок (и ассортимента Баро) — картинка по названию. */
export function dealArtKey(item: string | null | undefined): string | null {
  return rewardArtKey(item);
}

/* ------------------------------------------------------------------ */
/* Награды                                                             */
/* ------------------------------------------------------------------ */

const REWARD_ART: [RegExp, string][] = [
  [/mod\s*drop\s*chance\s*booster|усилител.*мод/i, 'reward-booster-mod'],
  [/credit\s*booster|усилител.*кредит/i, 'reward-booster-credit'],
  [/affinity\s*booster|усилител.*синтез/i, 'reward-booster-affinity'],
  [/resource\s*booster|усилител.*ресурс/i, 'reward-booster-resource'],
  [/orokin\s*reactor|реактор\s*орокин/i, 'reward-reactor'],
  [/orokin\s*catalyst|катализатор\s*орокин/i, 'reward-catalyst'],
  [/orokin\s*cells?|ячейк[аи]\s*орокин/i, 'reward-orokin-cell'],
  [/ayatan|аятан|sculpture|статуя/i, 'reward-ayatan'],
  [/riven|разлом/i, 'reward-riven'],
  [/exilus.*(warframe|frame)|адаптер.*варфрейм/i, 'reward-exilus-frame'],
  [/exilus.*weapon|адаптер.*оруж/i, 'reward-exilus-weapon'],
  [/exilus|экзилус/i, 'reward-exilus-frame'],
  [/fieldron|фельдрон/i, 'reward-fieldron'],
  [/detonite|детонит/i, 'reward-detonite'],
  [/mutagen|мутаген/i, 'reward-mutagen'],
  [/\bforma\b|форма/i, 'reward-forma'],
  [/\bendo\b|эндо/i, 'reward-endo'],
  [/\bkuva\b|кува/i, 'reward-kuva'],
  [/kavat\s*genetic|генетическ.*кават/i, 'reward-kavat'],
  [/neurodes|нейрод/i, 'reward-neurodes'],
  [/neural\s*sensors|нейронн/i, 'reward-neural-sensors'],
  [/morphics|морфид/i, 'reward-morphics'],
  [/argon/i, 'reward-argon'],
  [/cryotic|криотик/i, 'reward-cryotic'],
  [/tellurium|теллур/i, 'reward-tellurium'],
  [/gallium|галлий/i, 'reward-gallium'],
  [/circuits|схем/i, 'reward-circuits'],
  [/ferrite|феррит/i, 'reward-ferrite'],
  [/nano\s*spores|наноспор/i, 'reward-nano-spores'],
  [/polymer\s*bundle|полимерн/i, 'reward-polymer'],
  [/salvage|обломк/i, 'reward-salvage'],
  [/alloy\s*plate|пластин/i, 'reward-alloy-plate'],
  [/plastids|пластид/i, 'reward-plastids'],
  [/rubedo|рубедо/i, 'reward-rubedo'],
  [/control\s*module|модуль\s*управлен/i, 'reward-control-module'],
  // Общее «credit» должно идти после credit booster.
  [/credit|кредит/i, 'reward-credits'],
];

export function rewardArtKey(type: string | null | undefined): string | null {
  const raw = String(type || '').trim();
  if (!raw) return null;
  for (const [re, key] of REWARD_ART) {
    if (re.test(raw)) return key;
  }
  return null;
}

const REWARD_LABELS: [RegExp, string][] = [
  [/^orokin\s*reactor(\s*blueprint)?$/i, 'Реактор Орокин'],
  [/^orokin\s*catalyst(\s*blueprint)?$/i, 'Катализатор Орокин'],
  [/^forma(\s*blueprint)?$/i, 'Форма'],
  [/^orokin\s*cells?$/i, 'Ячейки Орокин'],
  [/^endo$/i, 'Эндо'],
  [/^kuva$/i, 'Кува'],
  [/^mutagen\s*mass$/i, 'Мутагенная масса'],
  [/^fieldron$/i, 'Фельдрон'],
  [/^detonite\s*injector$/i, 'Инжектор детонита'],
  [/^exilus\s*warframe\s*adapter$/i, 'Адаптер Экзилуса (варфрейм)'],
  [/^exilus\s*weapon\s*adapter$/i, 'Адаптер Экзилуса (оружие)'],
  [/^ayatan\s*sculpture$/i, 'Скульптура Аятан'],
  [/^riven\s*mod$/i, 'Мод разлома'],
  [/^neurodes$/i, 'Нейроды'],
  [/^neural\s*sensors$/i, 'Нейронные датчики'],
  [/^morphics$/i, 'Морфиды'],
  [/^argon\s*crystal$/i, 'Кристалл аргона'],
  [/^cryotic$/i, 'Криотик'],
  [/^tellurium$/i, 'Теллурий'],
  [/^gallium$/i, 'Галлий'],
  [/^circuits$/i, 'Схемы'],
  [/^ferrite$/i, 'Феррит'],
  [/^nano\s*spores$/i, 'Наноспоры'],
  [/^polymer\s*bundle$/i, 'Полимерный пучок'],
  [/^salvage$/i, 'Обломки'],
  [/^alloy\s*plate$/i, 'Пластины сплава'],
  [/^plastids$/i, 'Пластиды'],
  [/^rubedo$/i, 'Рубедо'],
  [/^control\s*module$/i, 'Модуль управления'],
  [/^kavat\s*genetic\s*code$/i, 'Генетический код кавата'],
  [/^credit\s*booster$/i, 'Усилитель кредитов'],
  [/^affinity\s*booster$/i, 'Усилитель синтеза'],
  [/^resource\s*booster$/i, 'Усилитель ресурсов'],
  [/^mod\s*drop\s*chance\s*booster$/i, 'Усилитель шанса выпадения модов'],
  [/^credit(s)?$/i, 'Кредиты'],
];

/** Название предмета для интерфейса: известные — по-русски, остальные — как в API. */
export function rewardLabel(type: string | null | undefined): string {
  const raw = String(type || '').trim();
  if (!raw) return 'Награда';
  for (const [re, label] of REWARD_LABELS) {
    if (re.test(raw)) return label;
  }
  return raw;
}

/** То же для ассортимента торговцев и ежедневных скидок. */
export function itemDisplayName(item: string | null | undefined): string {
  return rewardLabel(item);
}

export interface RewardVisual {
  id: string;
  label: string;
  /** Количество/сумма для отображения («×2», «10 000»). */
  amount?: string;
  /** Ключ локальной картинки; если нет — рисуем аккуратный SVG-глиф. */
  art?: string;
  /** Исходное название из API (для title-подсказки). */
  original?: string;
  generic?: boolean;
}

const REWARD_TYPE_INFO: Record<string, { label: string; art?: string }> = {
  forma: { label: 'Форма', art: 'reward-forma' },
  reactor: { label: 'Реактор Орокин', art: 'reward-reactor' },
  catalyst: { label: 'Катализатор Орокин', art: 'reward-catalyst' },
  credits: { label: 'Кредиты', art: 'reward-credits' },
  credit: { label: 'Кредиты', art: 'reward-credits' },
  endo: { label: 'Эндо', art: 'reward-endo' },
  kuva: { label: 'Кува', art: 'reward-kuva' },
  ayatan: { label: 'Скульптура Аятан', art: 'reward-ayatan' },
  riven: { label: 'Мод разлома', art: 'reward-riven' },
  exilus: { label: 'Адаптер Экзилуса', art: 'reward-exilus-frame' },
  fieldron: { label: 'Фельдрон', art: 'reward-fieldron' },
  detonite: { label: 'Инжектор детонита', art: 'reward-detonite' },
  mutagen: { label: 'Мутагенная масса', art: 'reward-mutagen' },
  resource: { label: 'Ресурс' },
  mod: { label: 'Мод' },
  weapon: { label: 'Оружие' },
  warframe: { label: 'Варфрейм' },
  cosmetic: { label: 'Косметика' },
};

function formatAmount(value: number | null | undefined): string | undefined {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value);
}

/**
 * Награды тревоги/события в виде готовых к рендеру элементов: иконка + подпись
 * + количество. Неизвестные предметы не теряются — для них будет глиф.
 */
export function rewardVisuals(
  reward?: AlertReward | null,
  rewardTypes?: string[] | null,
): RewardVisual[] {
  const out: RewardVisual[] = [];
  const seen = new Set<string>();
  const push = (visual: RewardVisual) => {
    const dedupeKey = `${visual.label}|${visual.amount || ''}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    out.push(visual);
  };

  for (const [i, it] of (reward?.countedItems || []).entries()) {
    const type = String(it?.type || '').trim();
    if (!type) continue;
    const art = rewardArtKey(type) || undefined;
    push({
      id: `item-${i}-${type}`,
      label: rewardLabel(type),
      amount: it.count && it.count > 1 ? `${formatAmount(it.count) ?? it.count}×` : undefined,
      art,
      original: type,
      generic: !art,
    });
  }

  for (const [i, name] of (reward?.items || []).entries()) {
    const type = String(name || '').trim();
    if (!type) continue;
    const art = rewardArtKey(type) || undefined;
    push({
      id: `legacy-${i}-${type}`,
      label: rewardLabel(type),
      art,
      original: type,
      generic: !art,
    });
  }

  if (reward?.credits) {
    push({
      id: 'credits',
      label: 'Кредиты',
      amount: formatAmount(reward.credits),
      art: 'reward-credits',
      original: 'Credits',
      generic: false,
    });
  }

  // Если API не прислал подробностей, но есть типы наград — показываем хотя бы их.
  if (out.length === 0 && rewardTypes?.length) {
    for (const [i, rawKey] of rewardTypes.entries()) {
      const key = String(rawKey || '').trim().toLowerCase();
      if (!key) continue;
      const info = REWARD_TYPE_INFO[key];
      push({
        id: `type-${i}-${key}`,
        label: info?.label || rewardLabel(key),
        art: info?.art,
        original: rawKey,
        generic: !info?.art,
      });
    }
  }

  return out;
}

/** Награды события: учитываем reward, rewards[] и rewardTypes[] разных версий API. */
export function eventRewardVisuals(event: EventItem): RewardVisual[] {
  const out: RewardVisual[] = [];
  const seen = new Set<string>();
  const push = (visual: RewardVisual) => {
    const key = `${visual.label}|${visual.amount || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(visual);
  };

  const sources = event.rewards && event.rewards.length > 0 ? event.rewards : event.reward ? [event.reward] : [];
  for (const source of sources) {
    for (const visual of rewardVisuals(source)) push(visual);
  }
  if (out.length === 0 && event.rewardTypes?.length) {
    for (const visual of rewardVisuals(null, event.rewardTypes)) push(visual);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Тревоги и события                                                   */
/* ------------------------------------------------------------------ */

/**
 * Заголовок тревоги. В API «Gift From The Lotus» приходит по-английски —
 * переводим известные особые тревоги, остальное оставляем как есть.
 */
export function alertTitle(alert: Alert): string {
  const description = String(alert.mission?.description || '').trim();
  const tag = String(alert.tag || '').trim();
  if (/gift\s+(from|of)\s+the\s+lotus/i.test(description) || /lotusgift/i.test(tag)) {
    return 'Дар от Лотос';
  }
  if (description) return description;
  if (tag) return tag.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return 'Тревога';
}

/** Подпись-категория для тревоги (для киккера карточки). */
export function alertKicker(alert: Alert): string {
  const tag = String(alert.tag || '');
  if (/lotusgift/i.test(tag)) return 'Тревога Лотос';
  return 'Тревога';
}

const EVENT_BANNER_KNOWN: [RegExp, string][] = [
  [/new\s*war|новая\s*война/i, 'event-new-war'],
  [/narmer|нармер/i, 'emblem-narmer'],
];

/** Тематическая картинка события: миссия (если тип известен) или арт события. */
export function eventBannerKey(event: EventItem): string {
  const text = `${event.description || ''} ${event.type || ''}`;
  for (const [re, key] of EVENT_BANNER_KNOWN) {
    if (re.test(text)) return key;
  }
  const missionKey = missionArtKey(event.type);
  if (missionKey !== 'mission-default') return missionKey;
  return 'event-new-war';
}

/** Декоративная фигура Лотос для карточки события. */
export const EVENT_CUTOUT_KEY = 'event-lotus';

/* ------------------------------------------------------------------ */
/* Мелкие помощники                                                    */
/* ------------------------------------------------------------------ */

/**
 * Узлы вида `TauNode151` / `SolNode000` — внутренние ключи, а не названия.
 * Показывать их игроку бессмысленно, поэтому даём аккуратную замену.
 */
export function nodeName(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  if (/^TauNode/i.test(s)) return 'Узел Тау';
  if (/^SolNode/i.test(s)) return 'Узел Солнечной системы';
  if (/^[A-Za-z]+\d+$/.test(s)) return 'Узел скрыт';
  return s;
}

/** «3 этапа», «1 этап», «5 этапов». */
export function stagesLabel(count: number): string {
  const n = Math.max(0, Math.floor(count));
  const mod10 = n % 10;
  const mod100 = n % 100;
  let word = 'этапов';
  if (mod10 === 1 && mod100 !== 11) word = 'этап';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'этапа';
  return `${n} ${word}`;
}

export const CATEGORY_LABELS: Record<string, string> = {
  warframes: 'Варфреймы',
  primary: 'Основное оружие',
  secondary: 'Вторичное оружие',
  melee: 'Ближний бой',
  archwing: 'Арчвинг',
  companions: 'Компаньоны',
  mods: 'Моды',
  arcanes: 'Арканы',
  relics: 'Реликвии',
  resources: 'Ресурсы',
  gear: 'Снаряжение',
};

const TYPE_LABELS: Record<string, string> = {
  Warframe: 'Варфрейм',
  Rifle: 'Винтовка',
  Shotgun: 'Дробовик',
  Bow: 'Лук',
  Sniper: 'Снайперская винтовка',
  Launcher: 'Ракетомёт',
  Pistol: 'Пистолет',
  'Dual Pistols': 'Парные пистолеты',
  Throwing: 'Метательное оружие',
  Melee: 'Ближний бой',
  Archwing: 'Арчвинг',
  'Arch-Gun': 'Арч-пушка',
  'Arch-Melee': 'Арч-клинок',
  Sentinel: 'Страж',
  'Sentinel Weapon': 'Оружие стража',
  'Companion Weapon': 'Оружие компаньона',
  'Kubrow Attachment': 'Ошейник кубрау',
  Pet: 'Компаньон',
  Relic: 'Реликвия',
  Mod: 'Мод',
  'Primary Mod': 'Мод основного оружия',
  'Secondary Mod': 'Мод вторичного оружия',
  'Melee Mod': 'Мод ближнего боя',
  'Shotgun Mod': 'Мод дробовика',
  'Warframe Mod': 'Мод варфрейма',
  'Companion Mod': 'Мод компаньона',
  'Primary Arcane': 'Аркан основного оружия',
  'Secondary Arcane': 'Аркан вторичного оружия',
  'Melee Arcane': 'Аркан ближнего боя',
  'Warframe Arcane': 'Аркан варфрейма',
  'Operator Arcane': 'Аркан оператора',
  Resource: 'Ресурс',
  Gear: 'Снаряжение',
  Fish: 'Рыба',
};

const RARITY_LABELS: Record<string, string> = {
  Common: 'Обычный',
  Uncommon: 'Необычный',
  Rare: 'Редкий',
  Legendary: 'Легендарный',
  'Prime Access': 'Prime Access',
};

const MISSION_TYPE_LABELS: Record<string, string> = {
  Extermination: 'Зачистка',
  Survival: 'Выживание',
  Defense: 'Оборона',
  Interception: 'Перехват',
  Spy: 'Шпионаж',
  Rescue: 'Спасение',
  Capture: 'Захват',
  Sabotage: 'Диверсия',
  'Mobile Defense': 'Мобильная оборона',
  Disruption: 'Нарушение',
  Excavation: 'Раскопки',
  Hijack: 'Угон',
  Assassination: 'Убийство',
  'Assassinate': 'Убийство',
  Arena: 'Арена',
  Infested: 'Заражённые',
  'Void Flood': 'Потоп Бездны',
  'Void Cascade': 'Каскад Бездны',
  'Void Armageddon': 'Армагеддон Бездны',
  'Alchemy': 'Алхимия',
  'Conjunction Survival': 'Совместное выживание',
  'Mirror Defense': 'Зеркальная оборона',
  'Ascension': 'Восхождение',
  'Faceoff': 'Противостояние',
  'Höllvania': 'Хёлвания',
  'Hive': 'Улей',
  'Nightmare': 'Кошмар',
  'Sanctuary Onslaught': 'Резня в Святилище',
  'Elite Sanctuary Onslaught': 'Элитная резня в Святилище',
  'Defection': 'Дезертирство',
  'Pursuit': 'Погоня',
  'Rathuum': 'Ратхум',
  'Index': 'Индекс',
  'Jun Junction': 'Узел',
};

const FACTION_LABELS: Record<string, string> = {
  Grineer: 'Гринир',
  'Kuva Grineer': 'Гринир Кувы',
  Corpus: 'Корпус',
  'Corpus Amalgam': 'Амальгамы Корпуса',
  Infested: 'Заражённые',
  'Infested Deimos': 'Заражённые Деймоса',
  Orokin: 'Орокин',
  Sentient: 'Сентиенты',
  Narmer: 'Нармер',
  'The Murmur': 'Шёпот',
  Murmur: 'Шёпот',
  Zariman: 'Зариман',
  Scaldra: 'Скалдра',
  Techrot: 'Техрот',
  Tenno: 'Тэнно',
  Corrupted: 'Порченые',
  Crossfire: 'Перекрёстный огонь',
};

const ELEMENT_LABELS: Record<string, string> = {
  impact: 'Удар',
  puncture: 'Пронзание',
  slash: 'Разрез',
  heat: 'Жар',
  cold: 'Холод',
  electricity: 'Электричество',
  toxin: 'Токсин',
  blast: 'Взрыв',
  radiation: 'Радиация',
  gas: 'Газ',
  magnetic: 'Магнит',
  viral: 'Вирус',
  corrosive: 'Коррозия',
  void: 'Бездна',
  tau: 'Тау',
  true: 'Истинный',
};

const POLARITY_LABELS: Record<string, string> = {
  madurai: 'Мадурай (V)',
  vazarin: 'Вазарин (D)',
  naramon: 'Нарамон (–)',
  zenurik: 'Зенурик (=)',
  unairu: 'Унайру (R)',
  penjaga: 'Пенджага',
  universal: 'Универсальная',
  none: 'Нет',
};

const CYCLE_STATE_LABELS: Record<string, string> = {
  day: 'День',
  night: 'Ночь',
  warm: 'Тепло',
  cold: 'Холод',
  fass: 'Фасс',
  vome: 'Вом',
  joy: 'Радость',
  anger: 'Гнев',
  sorrow: 'Печаль',
  fear: 'Страх',
  envy: 'Зависть',
  neutral: 'Нейтрально',
};

const TIER_LABELS: Record<string, string> = {
  Lith: 'Лит',
  Meso: 'Мезо',
  Neo: 'Нео',
  Axi: 'Акси',
  Requiem: 'Реквием',
  Omnia: 'Омния',
};

const RARITY_CLASS: Record<string, string> = {
  Common: 'common',
  Uncommon: 'uncommon',
  Rare: 'rare',
  Legendary: 'legendary',
};

export function catLabel(slug: string | null | undefined): string {
  if (!slug) return '';
  return CATEGORY_LABELS[slug] || slug;
}

export function typeLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return TYPE_LABELS[raw] || raw;
}

export function rarityLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return RARITY_LABELS[raw] || raw;
}

export function rarityClass(raw: string | null | undefined): string {
  return raw ? RARITY_CLASS[raw] || 'common' : 'common';
}

export function missionTypeLabel(raw: string | null | undefined): string {
  if (!raw) return 'Миссия';
  return MISSION_TYPE_LABELS[raw] || raw;
}

export function factionLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return FACTION_LABELS[raw] || raw;
}

export function elementLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return ELEMENT_LABELS[raw] || raw;
}

export function polarityLabel(raw: string | null | undefined): string {
  if (!raw) return '—';
  return POLARITY_LABELS[String(raw).toLowerCase()] || raw;
}

export function cycleStateLabel(raw: string | null | undefined): string {
  if (!raw) return '—';
  return CYCLE_STATE_LABELS[raw] || raw;
}

export function tierLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return TIER_LABELS[raw] || raw;
}

/** Replace common English stat terms in mod descriptions with Russian labels. */
export function localizeStatText(text: string): string {
  let out = text;
  const replacements: [RegExp, string][] = [
    [/Critical Chance/g, 'Шанс крита'],
    [/Critical Damage/g, 'Крит. урон'],
    [/Status Chance/g, 'Шанс статуса'],
    [/Status Duration/g, 'Длительность статуса'],
    [/Fire Rate/g, 'Скорость стрельбы'],
    [/Reload Speed/g, 'Скорость перезарядки'],
    [/Magazine Capacity/g, 'Размер магазина'],
    [/Ammo Maximum/g, 'Макс. запас патронов'],
    [/Weapon Recoil/g, 'Отдача'],
    [/Projectile Speed/g, 'Скорость снаряда'],
    [/Punch Through/g, 'Пробитие'],
    [/Headshot Multiplier/g, 'Множитель в голову'],
    [/Weak Point Damage/g, 'Урон по уязвимой точке'],
    [/Multishot/g, 'Мультишот'],
    [/Accuracy/g, 'Точность'],
    [/Damage/g, 'Урон'],
    [/Toxin/g, 'Токсин'],
    [/Electricity/g, 'Электричество'],
    [/Cold/g, 'Холод'],
    [/Heat/g, 'Жар'],
    [/Corrosive/g, 'Коррозия'],
    [/Viral/g, 'Вирус'],
    [/Magnetic/g, 'Магнит'],
    [/Radiation/g, 'Радиация'],
    [/Blast/g, 'Взрыв'],
    [/Gas/g, 'Газ'],
    [/Impact/g, 'Удар'],
    [/Puncture/g, 'Пронзание'],
    [/Slash/g, 'Разрез'],
    [/On Kill:/g, 'За убийство:'],
    [/Stacks up to (\d+)x/g, 'Стакается до $1 раз'],
    [/for (\d+)s/g, 'на $1 сек'],
    [/\bx(\d+(?:\.\d+)?) Damage to ([A-Za-z ]+)/g, '×$1 урона по фракции $2'],
  ];
  for (const [re, rep] of replacements) out = out.replace(re, rep);
  return out;
}

/** Localize a raw category name from Warframe worldstate (e.g. mission types). */
export function localizeMissionNode(node: string | null | undefined): string {
  return node || '—';
}

const BOSS_LABELS: Record<string, string> = {
  'Archon Nira': 'Архонт Нира',
  'Archon Boreal': 'Архонт Бореаль',
  'Archon Amar': 'Архонт Амар',
  'Alad V': 'Алад V',
  'Councilor Vay Hek': 'Советник Вей Хек',
  'Sargas Ruk': 'Саргас Рук',
  'Lephantis': 'Лефантис',
  'The Sergeant': 'Сержант',
  'Vor': 'Вор',
  'Kela De Thaym': 'Кела Де Тейм',
  'Tyl Regor': 'Тил Регор',
  'Raptors': 'Рапторы',
  'Ambulas': 'Амбулас',
  'Hyena': 'Гиена',
  'Mutalist Alad V': 'Заражённый Алад V',
};

export function bossLabel(raw: string | null | undefined): string {
  if (!raw) return '';
  return BOSS_LABELS[raw] || raw;
}

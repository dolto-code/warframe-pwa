/**
 * Ручные источники получения для предметов, которых нет в таблицах дропа:
 * квесты, заказы, торговцы, Додзё, Маркет и особые события.
 *
 * Ключ — английское имя предмета (как в WFCD). Источники: официальные
 * патч-ноуты Warframe и русская WARFRAME Wiki. Генератор build-acquisition.mjs
 * добавляет эти записи поверх автоматически собранных из вики.
 */
const FANDOM = 'https://warframe.fandom.com/ru/wiki/';
const U45 = 'https://www.warframe.com/en/patch-notes/pc/45-0-0';
const U44 = 'https://www.warframe.com/en/patch-notes/pc/44-0-0';
const U43 = 'https://www.warframe.com/en/patch-notes/pc/43-0-0';
const WIKI = 'https://wiki.warframe.com/w/';

const fandom = (label, path) => ({ label: `WARFRAME Wiki (рус.)`, url: FANDOM + path });
const official = (url = U45) => ({ label: 'Официальные патч-ноуты Warframe', url });
const wiki = (path) => ({ label: 'WARFRAME Wiki', url: WIKI + path });

const TENNO_LAB = 'Основной чертёж и чертежи компонентов копируются в лаборатории Тэнно (Додзё) после кланового исследования.';
const MARKET_FRAME = 'Готового варфрейма можно купить в Маркете.';

export const MANUAL_ACQUISITION = {
  // -------------------------------------------------------------------------
  // Варфреймы без данных о дропе
  // -------------------------------------------------------------------------
  Banshee: {
    lines: [TENNO_LAB, MARKET_FRAME],
    source: fandom('', 'Банши'),
  },
  Brysko: {
    lines: [
      'Основной чертёж — награда за завершение квеста «Tau».',
      'Чертежи компонентов — награды заказов Форнакса: Нейрооптика — Lastbloom Lounge, Система — Manifold 90-BF, Каркас — Elder Rustgarden.',
      'Все чертежи также продаются у Таккатаммы в Lastbloom Lounge за репутацию Fornax Alliance; готовый Бриско — в Маркете или в наборе Tau Brysko Bundle.',
    ],
    source: official(U45),
  },
  Dagath: {
    lines: [
      'Чертежи копируются в Крипте Дагас (Додзё) после постройки комнаты.',
      'Для компонентов нужно 102 Вайнторна из Абиссальной Зоны (Церера); доступ к ней открывают Абиссальные Маячки, которые продаются у синдикатов на 2-м ранге.',
      MARKET_FRAME,
    ],
    source: fandom('', 'Дагас'),
  },
  'Excalibur Prime': {
    lines: ['Был доступен только основателям (статус «Охотник» и выше) до 1 ноября 2013 года; сейчас получить нельзя.'],
    source: fandom('', 'Экскалибур/Прайм'),
  },
  'Excalibur Umbra': {
    lines: ['Создаётся в ходе прохождения квеста «Жертва».'],
    source: fandom('', 'Экскалибур/Умбра'),
  },
  Grendel: {
    lines: [
      'Основной чертёж продаётся в Маркете.',
      'Чертежи компонентов гарантированно выдаются за особые усложнённые миссии на Европе; локаторы для доступа к ним продаются у Арбитров Гексиса за 25 Эссенций Витус каждый.',
      MARKET_FRAME,
    ],
    source: fandom('', 'Грендель'),
  },
  Helminth: {
    lines: ['Служебная запись системы Гельминта, а не играбельный варфрейм.'],
    source: wiki('Helminth'),
  },
  Kullervo: {
    lines: [
      'Чертежи продаются у Акритис в Дувири за Проклятия Куллерво: основной — 15, каждый компонент — 9.',
      'Проклятия Куллерво выпадают за победу над боссом Куллерво в его Темнице (Дувири).',
      MARKET_FRAME,
    ],
    source: fandom('', 'Куллерво'),
  },
  Nezha: {
    lines: [TENNO_LAB, MARKET_FRAME],
    source: fandom('', 'Нэчжа'),
  },
  'Orion & Sirius': {
    lines: [
      'Основной чертёж — награда за завершение квеста «Jade Shadows: Constellations».',
      'Чертежи компонентов выпадают в миссиях Railjack в новом Uranus Proxima («Ангел Скории» и «Ведьма Кувы»).',
      'Основной чертёж и компоненты также продаются у секретного торговца в Башне Понтис (Уран) за Изумрудный или Багровый Талант.',
      MARKET_FRAME,
    ],
    source: official(U43),
  },
  Vauban: {
    lines: [
      'Основной чертёж продаётся в Маркете за 35 000 кредитов.',
      'Чертежи компонентов — в магазине Ночной Волны за 25 Доверия каждый; также доступны в ротации режима «Цепь», если Вобан есть в текущей неделе.',
      'Основной чертёж может выпасть как ежедневная награда.',
      MARKET_FRAME,
    ],
    source: fandom('', 'Вобан'),
  },
  Voidrig: {
    lines: [
      'Основной чертёж и чертежи компонентов — награда за квест «Сердце Деймоса».',
      'Также продаются у Некралоида за очки синдиката; повреждённые компоненты — у Отца (Энтрати) и с вражеских Некрамехов в Изолированных Хранилищах.',
    ],
    source: fandom('', 'Войдриг'),
  },
  Wukong: {
    lines: [TENNO_LAB, MARKET_FRAME],
    source: fandom('', 'Вуконг'),
  },
  Zephyr: {
    lines: [TENNO_LAB, MARKET_FRAME],
    source: fandom('', 'Зефир'),
  },

  // Основательские предметы
  'Lato Prime': {
    lines: ['Было доступно только основателям; сейчас получить нельзя.'],
    source: fandom('', 'Лато_Прайм'),
  },
  'Skana Prime': {
    lines: ['Была доступна только основателям; сейчас получить нельзя.'],
    source: fandom('', 'Скана_Прайм'),
  },

  // -------------------------------------------------------------------------
  // Update 45: Tau — новые предметы без таблиц дропа
  // -------------------------------------------------------------------------
  Laika: {
    lines: [
      'Спутник Бриско: появляется рядом автоматически, когда экипирован Бриско.',
      'Отдельно не приобретается; модифицируется в Арсенале вместе с Бриско.',
    ],
    source: wiki('Laika'),
  },
  Vondar: {
    lines: [
      'Чертежи основного оружия и компонентов — награды миссий Форнакса.',
      'Также продаются у Виатан в Manifold 90-BF за репутацию Fornax Alliance.',
      'Готовый Vondar — в Маркете или в наборе Tau Arsenal Bundle.',
    ],
    source: official(U45),
  },
  'Rain & Shine': {
    lines: [
      'Чертежи основного оружия и компонентов — награды миссий Форнакса.',
      'Также продаются у Виатан в Manifold 90-BF за репутацию Fornax Alliance.',
      'Готовое оружие — в Маркете или в наборе Tau Brysko Bundle.',
    ],
    source: official(U45),
  },
  Dabormu: {
    lines: [
      'Чертежи основного оружия и компонентов — награды миссий Форнакса.',
      'Также продаются у Виатан в Manifold 90-BF за репутацию Fornax Alliance.',
      'Готовое оружие — в Маркете или в наборе Tau Arsenal Bundle.',
    ],
    source: official(U45),
  },
  'Kinbound Hornet Strike': {
    lines: [
      'Выдаётся за завершение квеста «Jade Shadows: Constellations»: уже прошедшим игрокам мод доставлен обновлением аккаунта, новым — приходит в письме за квест.',
    ],
    source: official(U45),
  },
  'Kinbound Gunslinger': {
    lines: [
      'Выдаётся за завершение квеста «Jade Shadows: Constellations»: уже прошедшим игрокам мод доставлен обновлением аккаунта, новым — приходит в письме за квест.',
    ],
    source: official(U45),
  },
  'Blazing Glory': {
    lines: ['Аугмент Джейд; продаётся в предложениях Арбитров Гексиса и Красной Вуали.'],
    source: official(U45),
  },
  "Rakhali's Charge": {
    lines: ['Аугмент Дагас; продаётся в предложениях Последовательности Перрина и Красной Вуали.'],
    source: official(U45),
  },
  'Redline Barrage': {
    lines: ['Аугмент Гаусса; продаётся в предложениях Арбитров Гексиса и Последовательности Перрина.'],
    source: official(U45),
  },
  'Undying Rampage': {
    lines: ['Аугмент Инароса; продаётся в предложениях Арбитров Гексиса и Последовательности Перрина.'],
    source: official(U45),
  },
  'Arcane Transposition': {
    lines: [
      'Награда заказов Форнакса; также продаётся у торговца в Elder Rustgarden за репутацию Fornax Alliance.',
    ],
    source: official(U45),
  },
  'Melee Scourge': {
    lines: [
      'Награда заказов Форнакса; также продаётся у торговца в Elder Rustgarden за репутацию Fornax Alliance.',
    ],
    source: official(U45),
  },
  'Secondary Dauntless': {
    lines: [
      'Награда заказов Форнакса; также продаётся у торговца в Elder Rustgarden за репутацию Fornax Alliance.',
    ],
    source: official(U45),
  },
  'Shotgun Chipflip': {
    lines: [
      'Награда заказов Форнакса; также продаётся у торговца в Elder Rustgarden за репутацию Fornax Alliance.',
    ],
    source: official(U45),
  },
  'Chimeric Distillate': {
    lines: [
      'Добывается в миссиях и заказах Форнакса (в том числе во всех трёх хабах), а также из контейнеров, ящиков и тел врагов.',
    ],
    source: official(U45),
  },
  'Sentient Vitalizer': {
    lines: ['Добывается в миссиях и заказах Форнакса, а также из контейнеров, ящиков и тел врагов.'],
    source: official(U45),
  },
  'Universal Amniotika': {
    lines: ['Добывается в миссиях и заказах Форнакса (в том числе в заказах Manifold 90-BF), из контейнеров, ящиков и тел врагов.'],
    source: official(U45),
  },
  'Lastbloom Signet': {
    lines: ['Добывается в миссиях и заказах Форнакса (в том числе в заказах Lastbloom Lounge), из контейнеров, ящиков и тел врагов.'],
    source: official(U45),
  },
  'Hydraulystic Fluid': {
    lines: ['Добывается в миссиях и заказах Форнакса (в том числе в заказах Elder Rustgarden), из контейнеров, ящиков и тел врагов.'],
    source: official(U45),
  },
  'Hive-Drowned Core': {
    lines: ['Выпадает из Hive-Drowned врагов и Fornax Vulchies в Форнаксе.'],
    source: official(U45),
  },
  Chips: {
    lines: ['Валюта Форнакса: зарабатывается в миссиях, заказах и активностях Форнакса (Nightwalk, Ringway и другие).'],
    source: official(U45),
  },

  // -------------------------------------------------------------------------
  // Update 44: Iceblade of Narin
  // -------------------------------------------------------------------------
  Nunchasa: {
    lines: [
      'Чертежи основного оружия и компонентов продаются в «Classroom Supplies» у Цефалона Мелики (Yuvan Peak или Хризалит) за Энтропическую Куву.',
    ],
    source: official(U44),
  },
  Aksondol: {
    lines: [
      'Чертежи основного оружия и компонентов продаются в «Classroom Supplies» у Цефалона Мелики (Yuvan Peak или Хризалит) за Энтропическую Куву.',
    ],
    source: official(U44),
  },
  "Brood's Oversurge": {
    lines: ['Аугмент Ораксии; продаётся в предложениях Новой Локи и Цефалона Суды.'],
    source: official(U44),
  },
  Infernum: {
    lines: ['Аугмент Уриэля; продаётся в предложениях Последовательности Перрина и Стального Меридиана.'],
    source: official(U44),
  },
  'Cold Front': {
    lines: ['Аугмент Фроста; продаётся в предложениях Цефалона Суды и Стального Меридиана.'],
    source: official(U44),
  },
  Gastroparesis: {
    lines: ['Аугмент Гренделя; продаётся в предложениях Стального Меридиана и Красной Вуали.'],
    source: official(U44),
  },

  // -------------------------------------------------------------------------
  // Update 43: Jade Shadows: Constellations
  // -------------------------------------------------------------------------
  'Noctua Swarm': {
    lines: ['Аугмент Данте; продаётся в предложениях Арбитров Гексиса и Цефалона Суды.'],
    source: official(U43),
  },
  'Reroot Rampage': {
    lines: ['Аугмент Нокко; продаётся в предложениях Последовательности Перрина и Красной Вуали.'],
    source: official(U43),
  },
  'Kumihimo Loading': {
    lines: ['Аугмент Комеи; продаётся в предложениях Арбитров Гексиса и Новой Локи.'],
    source: official(U43),
  },
  'Rhythm Guard': {
    lines: ['Аугмент Храма; продаётся в предложениях Новой Локи и Стального Меридиана.'],
    source: official(U43),
  },
};

// Оружие Кода: продаётся у Элеоноры за Live Heartcells, выпадающие из Техноцитной Коды.
const CODA_LINES = [
  'Оружие Кода продаётся у Элеоноры в ТЦ Хёльвании за 10 Live Heartcells (Живых Кардиомиоцитов).',
  'Live Heartcells выпадают при победе над Техноцитной Кодой; ассортимент Элеоноры меняется ротациями (Batch A/B), не больше одного экземпляра каждого оружия за ротацию.',
];
for (const name of [
  'Coda Bassocyst', 'Coda Bubonico', 'Coda Catabolyst', 'Coda Caustacyst', 'Coda Hema',
  'Coda Hirudo', 'Coda Mire', 'Coda Motovore', 'Coda Pathocyst', 'Coda Pox',
  'Coda Sporothrix', 'Coda Synapse', 'Coda Tysis', 'Dual Coda Torxica',
]) {
  MANUAL_ACQUISITION[name] = { lines: CODA_LINES, source: wiki('Coda_Weapons') };
}

// Стартовое оружие: продаётся в Маркете за кредиты.
for (const name of ['Mk1-Braton', 'Mk1-Paris', 'Mk1-Strun', 'Mk1-Furis', 'Mk1-Kunai', 'Mk1-Bo', 'Mk1-Furax']) {
  MANUAL_ACQUISITION[name] = {
    lines: ['Стартовое оружие новичков; готовое продаётся в Маркете за 15 000 кредитов.'],
    source: wiki('Mk1'),
  };
}

MANUAL_ACQUISITION.Scourge = {
  lines: ['Чертёж исследуется в Лаборатории Тэнно (Додзё); готовое оружие продаётся в Маркете за 240 платины.'],
  source: wiki('Scourge'),
};

// Prisma-оружие и стражи: ассортимент Баро Ки'Тира и комплекты со стражами.
MANUAL_ACQUISITION['Prisma Dual Cleavers'] = {
  lines: ["Продаётся у Баро Ки'Тира в зале Реле (Тэнно) за 200 000 кредитов и 490 дукатов, когда есть в ассортименте."],
  source: wiki('Prisma_Dual_Cleavers'),
};
MANUAL_ACQUISITION['Prisma Dual Decurions'] = {
  lines: ["Продаётся у Баро Ки'Тира в зале Реле (Тэнно) за 175 000 кредитов и 525 дукатов, когда есть в ассортименте."],
  source: wiki('Prisma_Dual_Decurion'),
};
const WEAPON_WITH_SENTINEL = {
  'Prisma Burst Laser': ['Идёт в комплекте со стражем Prisma Shade; отдельно продаётся у Баро Ки\'Тира вместе со стражем.', 'Prisma_Burst_Laser'],
  'Burst Laser': ['Идёт в комплекте со стражем Shade.', 'Burst_Laser'],
  'Deth Machine Rifle': ['Идёт в комплекте со стражем Dethcube.', 'Deth_Machine_Rifle'],
  'Laser Rifle': ['Идёт в комплекте со стражем Wyrm.', 'Laser_Rifle'],
  'Prime Laser Rifle': ['Идёт в комплекте со стражем Wyrm Prime; отдельно не продаётся.', 'Prime_Laser_Rifle'],
};
for (const [name, [line, page]] of Object.entries(WEAPON_WITH_SENTINEL)) {
  MANUAL_ACQUISITION[name] = { lines: [line], source: wiki(page) };
}
MANUAL_ACQUISITION.Dethcube = {
  lines: ['Чертёж стража продаётся в Маркете; Dethcube идёт вместе с оружием Deth Machine Rifle.'],
  source: wiki('Dethcube'),
};
MANUAL_ACQUISITION.Venari = {
  lines: ['Спутник Хоры: появляется рядом автоматически, когда экипирована Хора; отдельно не приобретается.'],
  source: wiki('Khora/Abilities/Passive'),
};
MANUAL_ACQUISITION['Venari Prime'] = {
  lines: ['Спутник Хоры Прайм: идёт в комплекте с Хорой Прайм; отдельно не приобретается.'],
  source: wiki('Khora/Prime'),
};

export const MANUAL_SOURCE = {
  official45: official(U45),
  official44: official(U44),
  official43: official(U43),
};

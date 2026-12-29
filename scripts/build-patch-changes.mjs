#!/usr/bin/env node
/**
 * Собирает public/data/patch-changes.json для раздела «Изменения патча».
 *
 * Курируемая часть (тексты, списки модов, пары оружия, цены) лежит в
 * scripts/data/patch-changes.json. Характеристики модов и оружия берутся из
 * public/data/items/*.json (WFCD), локальные webp-картинки — из public/changes/**.
 *
 * Сборщик работает без сети: картинки должны уже лежать в public/changes/**.
 * Для каждого IPS-мода проверяется, что «Now» из исходника (с исправленными
 * опечатками Impact→Puncture у Piercing Caliber, Breach Loader, Bore и Auger
 * Strike) совпадает с текущими mod.stats из mods.json.
 *
 * Запуск: node scripts/build-patch-changes.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, ITEMS_DIR, ROOT, exists, readJson, writeJson } from './lib.mjs';

const SRC_FILE = path.join(ROOT, 'scripts', 'data', 'patch-changes.json');
const OUT_FILE = path.join(DATA_DIR, 'patch-changes.json');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CHANGES_DIR = path.join(PUBLIC_DIR, 'changes');

const NBSP = '\u00A0';
const MINUS = '\u2212';
const NEW_DELTA = 'новая';
const REMOVED_DELTA = 'удалена';

/** Официальные примечания: 13 Impact, 14 Puncture, 13 Slash = 40 модов. */
const EXPECTED_IPS_GROUPS = { impact: 13, puncture: 14, slash: 13 };
const EXPECTED_IPS_TOTAL = 40;
const IPS_GROUP_KEYS = ['impact', 'puncture', 'slash'];

const MOD_CATEGORY = {
  'Primary Mod': 'Основное оружие',
  'Shotgun Mod': 'Дробовик',
  'Secondary Mod': 'Пистолет',
  'Melee Mod': 'Ближний бой',
  'Companion Mod': 'Компаньон',
  'Arch-Gun Mod': 'Арч-пушка',
  'Arch-Melee Mod': 'Арч-ближний бой',
};

const MOD_LABELS = {
  impact: 'Урон: удар',
  puncture: 'Урон: пронзание',
  slash: 'Урон: разрез',
  damage: 'Урон',
  'melee-damage': 'Урон ближнего боя',
  'status-chance': 'Шанс статуса',
  'fire-rate': 'Скорость стрельбы',
  'status-duration': 'Длительность статуса',
  'puncture-stacks': 'Макс. стаков статуса «Пронзание»',
  'tau-damage': 'Урон: Тау',
};

/** Суффиксы характеристик модов (как в патч-ноутах / mod.stats) → ключи строк. */
const MOD_TOKEN_KEYS = {
  Impact: 'impact',
  Puncture: 'puncture',
  Slash: 'slash',
  Damage: 'damage',
  'Melee Damage': 'melee-damage',
  'Status Chance': 'status-chance',
  'Fire Rate': 'fire-rate',
  'Status Duration': 'status-duration',
  'Tau Damage': 'tau-damage',
};

const STACK_RE = /^Increase max stacks of Puncture Status by \+(\d+)$/;
const PERCENT_STAT_RE = /^([+-])(\d+(?:[.,]\d+)?)%\s+(.+)$/;

const PHYSICAL_TYPES = [
  ['impact', 'Удар'],
  ['puncture', 'Пронзание'],
  ['slash', 'Разрез'],
];

/**
 * Поля оружия в порядке вывода. label/unit могут быть строкой (для всех)
 * или парой { ranged, melee }. inverted — рост считается плохим (reload, MR).
 */
const WEAPON_FIELDS = [
  { statsKey: 'totalDamage', key: 'total-damage', label: 'Урон', kind: 'number' },
  { statsKey: 'critChance', key: 'crit-chance', label: 'Крит. шанс', unit: '%', kind: 'percent' },
  { statsKey: 'critMult', key: 'crit-mult', label: 'Крит. множитель', unit: '×', kind: 'number' },
  { statsKey: 'statusChance', key: 'status-chance', label: 'Шанс статуса', unit: '%', kind: 'percent' },
  {
    statsKey: 'fireRate',
    key: 'fire-rate',
    label: { ranged: 'Скорость стрельбы', melee: 'Скорость атаки' },
    unit: { ranged: ' выстр./с', melee: ' атак/с' },
    kind: 'number',
  },
  { statsKey: 'magazine', key: 'magazine', label: 'Магазин', kind: 'number' },
  { statsKey: 'reload', key: 'reload', label: 'Перезарядка', unit: ' с', kind: 'number', inverted: true },
  { statsKey: 'multishot', key: 'multishot', label: 'Множитель', kind: 'number' },
  { statsKey: 'masteryReq', key: 'mastery-req', label: 'Ранг Мастерства', kind: 'mastery', noRelative: true, inverted: true },
];

// ---------------------------------------------------------------------------
// Числа и подписи
// ---------------------------------------------------------------------------

function roundTo(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Число в ru-RU: десятичная запятая, разряды через неразрывный пробел. */
function formatNumber(value, maxDigits = 2) {
  const abs = Math.abs(roundTo(value, maxDigits));
  let text = abs.toFixed(maxDigits);
  if (maxDigits > 0) text = text.replace(/0+$/, '').replace(/\.$/, '');
  const [intPart, fracPart] = text.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return fracPart ? `${grouped},${fracPart}` : grouped;
}

/** Число со знаком: «+30», «−10 000», «+0,7». Минус — U+2212. */
function formatSigned(value, maxDigits = 2) {
  const rounded = roundTo(value, maxDigits);
  if (rounded > 0) return `+${formatNumber(rounded, maxDigits)}`;
  if (rounded < 0) return `${MINUS}${formatNumber(Math.abs(rounded), maxDigits)}`;
  return formatNumber(0, maxDigits);
}

/**
 * Готовая подпись разницы для числовых статов оружия/цен:
 *  - unit === '%' → разница в процентных пунктах: «+4%»;
 *  - noRelative (masteryReq, цены) → только абсолютная разница: «+6», «−10 000»;
 *  - иначе абсолютная разница, а при from != 0 — относительная в скобках: «+30 (+9%)».
 */
function numericDeltaText(from, to, { percent = false, noRelative = false } = {}) {
  const diff = roundTo(to - from, 2);
  const absolute = formatSigned(diff);
  if (percent) return `${absolute}%`;
  if (noRelative || from === 0) return absolute;
  const relative = Math.round((diff / from) * 100);
  return `${absolute} (${formatSigned(relative, 0)}%)`;
}

/** Разбивка урона для нового оружия: «Удар 102,4 · Пронзание 25,6». */
function damageBreakdown(types) {
  const parts = [];
  for (const [key, label] of PHYSICAL_TYPES) {
    const value = Number(types?.[key] ?? 0);
    if (!value) continue;
    parts.push(`${label} ${formatNumber(value)}`);
  }
  return parts.join(' · ');
}

/** Разбивка прироста урона base → prime: «Удар +9 · Пронзание +9 · Разрез +12». */
function damageDeltaDetail(baseTypes, primeTypes) {
  const parts = [];
  for (const [key, label] of PHYSICAL_TYPES) {
    const diff = roundTo(Number(primeTypes?.[key] ?? 0) - Number(baseTypes?.[key] ?? 0), 2);
    if (!diff) continue;
    parts.push(`${label} ${formatSigned(diff)}`);
  }
  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Моды: парсер «Was:» / «Now:»
// ---------------------------------------------------------------------------

/**
 * Разбирает одну характеристику мода: «+150% Impact», «Increase max stacks of
 * Puncture Status by +1». Возвращает { key, value, amount, unit }.
 */
function parseModStatPart(part, context) {
  const stack = STACK_RE.exec(part);
  if (stack) {
    const amount = Number(stack[1]);
    return { key: 'puncture-stacks', value: `+${amount}`, amount, unit: null };
  }
  const match = PERCENT_STAT_RE.exec(part);
  if (!match) throw new Error(`${context}: не удалось разобрать характеристику «${part}»`);
  const key = MOD_TOKEN_KEYS[match[3]];
  if (!key) throw new Error(`${context}: неизвестная характеристика «${match[3]}» в «${part}»`);
  const amount = (match[1] === '-' ? -1 : 1) * Number(match[2].replace(',', '.'));
  return { key, value: roundTo(amount, 2), amount, unit: '%' };
}

/** Строка вида «+150% Impact and +60% Damage» → массив токенов. */
function parseModStatText(text, context) {
  if (typeof text !== 'string' || !text.trim()) throw new Error(`${context}: пустая строка характеристик`);
  const tokens = [];
  for (const raw of text.split(' and ')) {
    const part = raw.trim();
    if (!part) continue;
    tokens.push(parseModStatPart(part, context));
  }
  return tokens;
}

/** mod.stats из mods.json — массив строк; каждая строка обычно один токен. */
function parseModStats(stats, context) {
  if (!Array.isArray(stats) || stats.length === 0) {
    throw new Error(`${context}: в mods.json нет mod.stats`);
  }
  return stats.flatMap((stat) => parseModStatText(stat, context));
}

function tokenSignature(token) {
  return `${token.key}=${token.value}${token.unit ?? ''}`;
}

function describeTokens(tokens) {
  return tokens.length ? tokens.map(tokenSignature).join(', ') : '(пусто)';
}

function sameTokenSet(a, b) {
  const left = a.map(tokenSignature).sort();
  const right = b.map(tokenSignature).sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Сравнивает was и now по ключам. В строки попадают только изменившиеся,
 * добавленные и удалённые характеристики; одинаковые пропускаются.
 */
function buildModChanges(wasTokens, nowTokens) {
  const rows = [];
  const wasByKey = new Map(wasTokens.map((token) => [token.key, token]));
  const nowKeys = new Set(nowTokens.map((token) => token.key));

  for (const now of nowTokens) {
    const was = wasByKey.get(now.key);
    const label = MOD_LABELS[now.key];
    if (!label) throw new Error(`Нет RU-подписи для характеристики мода «${now.key}»`);

    if (!was) {
      const row = { key: now.key, label, from: null, to: now.value };
      if (now.unit) row.unit = now.unit;
      row.direction = 'new';
      row.tone = 'good';
      row.deltaText = NEW_DELTA;
      rows.push(row);
      continue;
    }

    if (was.value === now.value) continue;

    if (now.key === 'puncture-stacks') {
      const diff = roundTo(now.amount - was.amount, 2);
      const direction = diff > 0 ? 'up' : 'down';
      rows.push({
        key: now.key,
        label,
        from: was.value,
        to: now.value,
        direction,
        tone: direction === 'up' ? 'good' : 'bad',
        deltaText: formatSigned(diff),
      });
      continue;
    }

    const direction = now.value > was.value ? 'up' : 'down';
    const row = { key: now.key, label, from: was.value, to: now.value };
    if (now.unit) row.unit = now.unit;
    row.direction = direction;
    row.tone = direction === 'up' ? 'good' : 'bad';
    row.deltaText = numericDeltaText(was.value, now.value, { percent: now.unit === '%' });
    rows.push(row);
  }

  for (const was of wasTokens) {
    if (nowKeys.has(was.key)) continue;
    const row = { key: was.key, label: MOD_LABELS[was.key], from: was.value, to: null, direction: 'removed', tone: 'bad', deltaText: REMOVED_DELTA };
    if (was.unit) row.unit = was.unit;
    rows.push(row);
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Ссылки на картинки
// ---------------------------------------------------------------------------

/** kebab-case от английского имени: «Amar's Contempt» → «amars-contempt», «Rain & Shine» → «rain-and-shine». */
function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function modImagePath(name) {
  return `changes/mods/${slugify(name)}.webp`;
}

function weaponImagePath(name) {
  return `changes/weapons/${slugify(name)}.webp`;
}

// ---------------------------------------------------------------------------
// Блоки
// ---------------------------------------------------------------------------

function buildPatchRef(ref, context) {
  if (!ref || typeof ref !== 'object') throw new Error(`${context}: не задан объект патча`);
  for (const key of ['name', 'nameRu', 'version', 'date', 'url', 'kind']) {
    if (!ref[key]) throw new Error(`${context}: не заполнено поле «${key}»`);
  }
  if (!['update', 'hotfix'].includes(ref.kind)) {
    throw new Error(`${context}: kind должен быть «update» или «hotfix», получено «${ref.kind}»`);
  }
  return {
    name: ref.name,
    nameRu: ref.nameRu,
    version: ref.version,
    date: ref.date,
    url: ref.url,
    kind: ref.kind,
  };
}

function modCategory(type, name) {
  const category = MOD_CATEGORY[type];
  if (!category) throw new Error(`Мод «${name}»: неизвестный type «${type}» — не из чего выбрать категорию`);
  return category;
}

function buildIpsMods(block, context, { modsByName }) {
  const items = [];
  const groupCounts = {};

  for (const group of block.groups) {
    if (!IPS_GROUP_KEYS.includes(group.key)) throw new Error(`${context}: неизвестная группа «${group.key}»`);
    if (groupCounts[group.key] !== undefined) throw new Error(`${context}: группа «${group.key}» повторяется`);
    if (!group.tag) throw new Error(`${context}: у группы «${group.key}» нет tag`);
    groupCounts[group.key] = 0;

    for (const entry of group.mods) {
      const mod = modsByName.get(entry.name);
      if (!mod) throw new Error(`${context}: мод «${entry.name}» не найден в public/data/items/mods.json`);

      const wasTokens = parseModStatText(entry.was, `${entry.name}.was`);
      const nowTokens = parseModStatText(entry.now, `${entry.name}.now`);
      const currentTokens = parseModStats(mod.mod?.stats, `${entry.name} (mods.json)`);

      if (!sameTokenSet(nowTokens, currentTokens)) {
        throw new Error(
          [
            `${context}: у мода «${entry.name}» «Now» из исходника не совпадает с текущими mod.stats из mods.json:`,
            `      исходник (Now): ${describeTokens(nowTokens)}`,
            `      mods.json:      ${describeTokens(currentTokens)}`,
            `      исходник (Was): ${describeTokens(wasTokens)}`,
            '    Проверьте опечатки/исправления (Impact→Puncture у Piercing Caliber, Breach Loader, Bore, Auger Strike) и актуальность данных.',
          ].join('\n'),
        );
      }

      const changes = buildModChanges(wasTokens, nowTokens);
      if (changes.length === 0) {
        throw new Error(`${context}: у мода «${entry.name}» не осталось ни одной изменившейся характеристики`);
      }

      items.push({
        id: mod.id,
        name: mod.name,
        nameRu: mod.nameRu,
        image: modImagePath(mod.name),
        category: modCategory(mod.type, mod.name),
        tagKey: group.key,
        tag: group.tag,
        changes,
      });
      groupCounts[group.key] += 1;
    }
  }

  for (const key of IPS_GROUP_KEYS) {
    const expected = EXPECTED_IPS_GROUPS[key];
    if (groupCounts[key] !== expected) {
      throw new Error(`${context}: в группе «${key}» ${groupCounts[key] ?? 0} модов, а по официальным примечаниям ожидается ${expected}`);
    }
  }
  if (items.length !== EXPECTED_IPS_TOTAL) {
    throw new Error(`${context}: всего ${items.length} IPS-модов, ожидается ${EXPECTED_IPS_TOTAL}`);
  }
  return items;
}

function buildTauMods(block, context, { modsByName }) {
  if (!Array.isArray(block.items)) throw new Error(`${context}: не задан список items`);
  return block.items.map((name) => {
    const mod = modsByName.get(name);
    if (!mod) throw new Error(`${context}: мод «${name}» не найден в public/data/items/mods.json`);

    const tokens = parseModStats(mod.mod?.stats, `${name} (mods.json)`);
    if (tokens.length !== 1 || tokens[0].key !== 'tau-damage') {
      throw new Error(`${context}: у мода «${name}» ожидается одна характеристика «+N% Tau Damage», получено: ${describeTokens(tokens)}`);
    }
    const value = tokens[0].value;

    return {
      id: mod.id,
      name: mod.name,
      nameRu: mod.nameRu,
      image: modImagePath(mod.name),
      category: modCategory(mod.type, mod.name),
      badge: 'Новое',
      badgeTone: 'new',
      isNew: true,
      changes: [
        {
          key: 'tau-damage',
          label: MOD_LABELS['tau-damage'],
          from: null,
          to: value,
          unit: '%',
          direction: 'new',
          tone: 'neutral',
        },
      ],
    };
  });
}

function fieldLabel(field, ranged) {
  return typeof field.label === 'string' ? field.label : field.label[ranged ? 'ranged' : 'melee'];
}

function fieldUnit(field, ranged) {
  if (field.unit === undefined) return undefined;
  return typeof field.unit === 'string' ? field.unit : field.unit[ranged ? 'ranged' : 'melee'];
}

/** Строка «было → стало» для прайм-оружия. null — поле не изменилось. */
function buildPrimeWeaponRow(field, from, to, { ranged, baseStats, primeStats }) {
  if (from === to) return null;
  if (from == null && to == null) return null;

  const label = fieldLabel(field, ranged);
  const unit = fieldUnit(field, ranged);

  if (from == null) {
    const row = { key: field.key, label, from: null, to };
    if (unit) row.unit = unit;
    row.direction = 'new';
    row.tone = field.inverted ? 'bad' : 'good';
    row.deltaText = NEW_DELTA;
    if (field.statsKey === 'totalDamage') {
      const detail = damageBreakdown(primeStats?.types);
      if (detail) row.detail = detail;
    }
    return row;
  }

  if (to == null) {
    const row = { key: field.key, label, from, to: null };
    if (unit) row.unit = unit;
    row.direction = 'removed';
    row.tone = field.inverted ? 'good' : 'bad';
    row.deltaText = REMOVED_DELTA;
    return row;
  }

  const diff = roundTo(to - from, 2);
  const direction = diff > 0 ? 'up' : 'down';
  const good = direction === 'up' ? !field.inverted : Boolean(field.inverted);
  const row = { key: field.key, label, from, to };
  if (unit) row.unit = unit;
  row.direction = direction;
  row.tone = good ? 'good' : 'bad';
  row.deltaText = numericDeltaText(from, to, { percent: field.kind === 'percent', noRelative: Boolean(field.noRelative) });
  if (field.statsKey === 'totalDamage') {
    const detail = damageDeltaDetail(baseStats?.types, primeStats?.types);
    if (detail) row.detail = detail;
  }
  return row;
}

function buildPrimeWeapons(block, context, { weaponsByName }) {
  if (!Array.isArray(block.pairs)) throw new Error(`${context}: не задан список pairs`);
  return block.pairs.map((pair) => {
    const base = weaponsByName.get(pair.base);
    const prime = weaponsByName.get(pair.prime);
    if (!base) throw new Error(`${context}: оружие «${pair.base}» не найдено в public/data/items/{primary,secondary,melee}.json`);
    if (!prime) throw new Error(`${context}: оружие «${pair.prime}» не найдено в public/data/items/{primary,secondary,melee}.json`);
    if (!pair.category) throw new Error(`${context}: для пары «${pair.base}» → «${pair.prime}» не задана категория`);

    const baseStats = base.stats || {};
    const primeStats = prime.stats || {};
    const ranged = prime.cat !== 'melee';

    const changes = [];
    for (const field of WEAPON_FIELDS) {
      // masteryReq лежит на верхнем уровне предмета, остальные поля — в stats.
      const from = field.statsKey === 'masteryReq' ? base.masteryReq : baseStats[field.statsKey];
      const to = field.statsKey === 'masteryReq' ? prime.masteryReq : primeStats[field.statsKey];
      const row = buildPrimeWeaponRow(field, from, to, { ranged, baseStats, primeStats });
      if (row) changes.push(row);
    }
    if (changes.length === 0) throw new Error(`${context}: у пары «${pair.base}» → «${pair.prime}» нет ни одного отличия`);

    return {
      id: slugify(prime.name),
      name: prime.name,
      nameRu: prime.nameRu,
      image: weaponImagePath(prime.name),
      category: pair.category,
      badge: pair.badge ?? 'Прайм',
      badgeTone: pair.badgeTone ?? 'gold',
      before: {
        name: base.name,
        nameRu: base.nameRu,
        image: weaponImagePath(base.name),
      },
      changes,
    };
  });
}

/** Строка нового предмета: from:null, direction:new, tone:neutral, без deltaText. */
function buildNewWeaponRow(field, value, { ranged, stats }) {
  const label = fieldLabel(field, ranged);
  const unit = fieldUnit(field, ranged);
  const row = { key: field.key, label, from: null, to: value };
  if (unit) row.unit = unit;
  row.direction = 'new';
  row.tone = 'neutral';
  if (field.statsKey === 'totalDamage') {
    const detail = damageBreakdown(stats?.types);
    if (detail) row.detail = detail;
  }
  return row;
}

function buildNewWeapons(block, context, { weaponsByName }) {
  if (!Array.isArray(block.items)) throw new Error(`${context}: не задан список items`);
  return block.items.map((config) => {
    const weapon = weaponsByName.get(config.name);
    if (!weapon) throw new Error(`${context}: оружие «${config.name}» не найдено в public/data/items/{primary,secondary,melee}.json`);
    if (!config.category) throw new Error(`${context}: для «${config.name}» не задана категория`);

    const stats = weapon.stats || {};
    const ranged = weapon.cat !== 'melee';
    const changes = [];
    for (const field of WEAPON_FIELDS) {
      if (field.statsKey === 'masteryReq') continue; // ранг идёт в meta, а не в строки
      const value = stats[field.statsKey];
      if (value == null) continue; // только непустые
      changes.push(buildNewWeaponRow(field, value, { ranged, stats }));
    }
    if (changes.length === 0) throw new Error(`${context}: у «${config.name}» нет ни одной характеристики`);

    const item = {
      id: slugify(weapon.name),
      name: weapon.name,
      nameRu: weapon.nameRu,
      image: weaponImagePath(weapon.name),
      category: config.category,
      badge: config.badge ?? 'Новое',
      badgeTone: config.badgeTone ?? 'new',
    };
    if (weapon.masteryReq != null) item.meta = `MR ${weapon.masteryReq}`;
    item.isNew = true;
    item.changes = changes;
    return item;
  });
}

function buildValueRow(row, context) {
  const out = { key: row.key, label: row.label, from: row.from, to: row.to };
  if (row.unit !== undefined) out.unit = row.unit;

  if (typeof row.from === 'number' && typeof row.to === 'number') {
    const diff = roundTo(row.to - row.from, 2);
    const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
    const tone = row.tone ?? (direction === 'up' ? 'good' : direction === 'down' ? 'bad' : 'neutral');
    out.direction = direction;
    out.tone = tone;
    // Для цен и Кувы — только абсолютная разница, без относительной доли.
    out.deltaText = numericDeltaText(row.from, row.to, { noRelative: true });
    return out;
  }

  if (!row.direction || !row.tone) {
    throw new Error(`${context}: для строкового значения «${row.label}» задайте direction и tone явно`);
  }
  out.direction = row.direction;
  out.tone = row.tone;
  return out;
}

function buildValues(block, context) {
  if (!Array.isArray(block.items)) throw new Error(`${context}: не задан список items`);
  return block.items.map((item) => {
    if (!item.changes) throw new Error(`${context}: у «${item.name}» нет changes`);
    const out = {
      id: item.id,
      name: item.name,
      nameRu: item.nameRu,
      image: item.image,
      category: item.category,
    };
    if (item.description !== undefined) out.description = item.description;
    out.changes = item.changes.map((row) => buildValueRow(row, `${context}/${item.id}`));
    return out;
  });
}

function buildBlock(block, comparisonId, ctx) {
  const context = `${comparisonId}/${block.id}`;
  let items;

  if (block.kind === 'mods') {
    items = block.groups ? buildIpsMods(block, context, ctx) : buildTauMods(block, context, ctx);
  } else if (block.kind === 'weapons') {
    items = block.pairs ? buildPrimeWeapons(block, context, ctx) : buildNewWeapons(block, context, ctx);
  } else if (block.kind === 'values') {
    items = buildValues(block, context);
  } else {
    throw new Error(`${context}: неизвестный kind «${block.kind}»`);
  }

  const out = { id: block.id, kind: block.kind, title: block.title };
  if (block.subtitle !== undefined) out.subtitle = block.subtitle;
  out.icon = block.icon;
  if (block.columns !== undefined) out.columns = block.columns;
  if (block.filterable !== undefined) out.filterable = block.filterable;
  if (block.legend !== undefined) out.legend = block.legend;
  if (block.legendMode !== undefined) out.legendMode = block.legendMode;
  out.items = items;
  if (block.note !== undefined) out.note = block.note;
  return out;
}

function buildComparison(comparison, ctx) {
  if (!comparison.id) throw new Error('У сравнения не задан id');
  const blocks = (comparison.blocks || []).map((block) => buildBlock(block, comparison.id, ctx));
  if (blocks.length === 0) throw new Error(`${comparison.id}: нет ни одного блока`);

  const out = {
    id: comparison.id,
    label: comparison.label,
    labelRu: comparison.labelRu,
    tagline: comparison.tagline,
    current: buildPatchRef(comparison.current, `${comparison.id}.current`),
    previous: buildPatchRef(comparison.previous, `${comparison.id}.previous`),
    headline: comparison.headline,
    summary: comparison.summary,
    counters: comparison.counters,
    blocks,
  };
  if (comparison.alsoChanged) out.alsoChanged = comparison.alsoChanged;
  if (comparison.footerNotes) out.footerNotes = comparison.footerNotes;
  return out;
}

// ---------------------------------------------------------------------------
// Данные игры
// ---------------------------------------------------------------------------

async function loadItems() {
  const [mods, primary, secondary, melee] = await Promise.all([
    readJson(path.join(ITEMS_DIR, 'mods.json')),
    readJson(path.join(ITEMS_DIR, 'primary.json')),
    readJson(path.join(ITEMS_DIR, 'secondary.json')),
    readJson(path.join(ITEMS_DIR, 'melee.json')),
  ]);
  if (!Array.isArray(mods)) throw new Error('public/data/items/mods.json: ожидался массив');
  for (const [name, list] of [['primary.json', primary], ['secondary.json', secondary], ['melee.json', melee]]) {
    if (!Array.isArray(list)) throw new Error(`public/data/items/${name}: ожидался массив`);
  }
  return { mods, weapons: [...primary, ...secondary, ...melee] };
}

function indexMods(mods) {
  const map = new Map();
  for (const mod of mods) {
    if (!mod?.name) continue;
    if (map.has(mod.name)) throw new Error(`public/data/items/mods.json: имя мода «${mod.name}» встречается дважды`);
    map.set(mod.name, mod);
  }
  return map;
}

function indexWeapons(weapons) {
  const map = new Map();
  for (const weapon of weapons) {
    if (!weapon?.name || map.has(weapon.name)) continue; // в данных есть одноимённые части Zaw — берём первую
    map.set(weapon.name, weapon);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Проверка картинок
// ---------------------------------------------------------------------------

function collectImageRefs(data) {
  const refs = new Map();
  const add = (image, context) => {
    if (!image) return;
    if (!refs.has(image)) refs.set(image, []);
    refs.get(image).push(context);
  };

  for (const comparison of data.comparisons) {
    for (const block of comparison.blocks) {
      for (const item of block.items) {
        add(item.image, `${comparison.id}/${block.id}/${item.name}`);
        if (item.before?.image) add(item.before.image, `${comparison.id}/${block.id}/${item.name} (before)`);
      }
    }
  }
  return refs;
}

async function walkFiles(dir) {
  const files = [];
  async function walk(current) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries) {
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(abs);
      else if (entry.isFile()) files.push(abs);
    }
  }
  await walk(dir);
  return files;
}

async function checkImages(refs, warnings) {
  const missing = [];
  const invalid = [];
  let totalBytes = 0;

  for (const [ref, contexts] of refs) {
    if (!ref.startsWith('changes/') || !ref.toLowerCase().endsWith('.webp') || ref.includes('\\') || ref.includes('..')) {
      invalid.push({ ref, contexts });
      continue;
    }
    const abs = path.join(PUBLIC_DIR, ...ref.split('/'));
    if (!(await exists(abs))) {
      missing.push({ ref, contexts });
      continue;
    }
    const stat = await fs.stat(abs);
    if (!stat.isFile() || stat.size === 0) {
      invalid.push({ ref, contexts });
      continue;
    }
    totalBytes += stat.size;
  }

  if (missing.length || invalid.length) {
    const lines = [];
    for (const entry of missing) lines.push(`  нет файла: public/${entry.ref} (${entry.contexts.join('; ')})`);
    for (const entry of invalid) lines.push(`  некорректная ссылка: ${entry.ref} (${entry.contexts.join('; ')})`);
    throw new Error(
      `Не хватает локальных webp-картинок или ссылки некорректны (${missing.length + invalid.length}):\n${lines.join('\n')}\n` +
        '  Подготовьте public/changes/** (моды/оружие/ресурсы) и запустите сборку снова.',
    );
  }

  const actualFiles = await walkFiles(CHANGES_DIR);
  const actualWebp = new Map(
    actualFiles
      .filter((abs) => abs.toLowerCase().endsWith('.webp'))
      .map((abs) => [path.relative(PUBLIC_DIR, abs).split(path.sep).join('/'), abs]),
  );
  const orphans = [...actualWebp.keys()].filter((ref) => !refs.has(ref)).sort();
  if (orphans.length) warnings.push(`В public/changes есть webp, не упомянутые в JSON (${orphans.length}): ${orphans.join(', ')}`);

  const otherFiles = actualFiles.filter((abs) => !abs.toLowerCase().endsWith('.webp'));
  if (otherFiles.length) {
    warnings.push(`В public/changes есть не-webp файлы (${otherFiles.length}): ${otherFiles.map((abs) => path.relative(PUBLIC_DIR, abs).split(path.sep).join('/')).join(', ')}`);
  }

  return { count: refs.size, totalBytes };
}

// ---------------------------------------------------------------------------
// Сборка и сводка
// ---------------------------------------------------------------------------

function printSummary(data, refs, imageStats, warnings) {
  let blockCount = 0;
  let itemCount = 0;
  let rowCount = 0;
  const lines = [];

  for (const comparison of data.comparisons) {
    let items = 0;
    let rows = 0;
    for (const block of comparison.blocks) {
      blockCount += 1;
      for (const item of block.items) {
        items += 1;
        rows += item.changes.length;
      }
    }
    itemCount += items;
    rowCount += rows;
    lines.push(`    ${comparison.id}: блоков ${comparison.blocks.length}, карточек ${items}, строк ${rows}`);
  }

  const jsonKb = (Buffer.byteLength(JSON.stringify(data)) / 1024).toFixed(1);
  console.log('[build-patch-changes] Готово');
  console.log(`  Файл: ${path.relative(ROOT, OUT_FILE).split(path.sep).join('/')} (${jsonKb} КБ)`);
  console.log(`  Сравнений: ${data.comparisons.length}; блоков: ${blockCount}; карточек: ${itemCount}; строк изменений: ${rowCount}`);
  for (const line of lines) console.log(line);
  console.log(`  Картинок: ${imageStats.count} (${(imageStats.totalBytes / 1024).toFixed(1)} КБ) — все файлы на месте`);
  if (warnings.length) {
    console.log(`  Предупреждения (${warnings.length}):`);
    for (const warning of warnings) console.log(`    - ${warning}`);
  } else {
    console.log('  Предупреждений нет.');
  }
}

async function main() {
  const source = await readJson(SRC_FILE);

  if (!source || typeof source !== 'object') throw new Error('scripts/data/patch-changes.json: ожидался объект');
  if (!source.defaultId) throw new Error('scripts/data/patch-changes.json: не задан defaultId');
  if (!Array.isArray(source.comparisons) || source.comparisons.length === 0) {
    throw new Error('scripts/data/patch-changes.json: нет ни одного сравнения');
  }
  if (!Array.isArray(source.notes)) throw new Error('scripts/data/patch-changes.json: notes должен быть массивом');

  const { mods, weapons } = await loadItems();
  const ctx = { modsByName: indexMods(mods), weaponsByName: indexWeapons(weapons) };

  const comparisons = source.comparisons.map((comparison) => buildComparison(comparison, ctx));

  const ids = new Set();
  for (const comparison of comparisons) {
    if (ids.has(comparison.id)) throw new Error(`Повторяется id сравнения «${comparison.id}»`);
    ids.add(comparison.id);
  }
  if (!ids.has(source.defaultId)) throw new Error(`defaultId «${source.defaultId}» не найден среди сравнений`);

  const data = {
    generatedAt: new Date().toISOString(),
    source: source.source,
    sourceUrl: source.sourceUrl,
    defaultId: source.defaultId,
    comparisons,
    notes: source.notes,
  };

  const refs = collectImageRefs(data);
  const warnings = [];
  const imageStats = await checkImages(refs, warnings);

  await writeJson(OUT_FILE, data);
  printSummary(data, refs, imageStats, warnings);
}

main().catch((error) => {
  console.error(`\n[build-patch-changes] ОШИБКА: ${error.message}\n`);
  process.exitCode = 1;
});

#!/usr/bin/env node
/**
 * Собирает компактный офлайн-датасет для PWA из открытых данных WFCD:
 *   - WFCD/warframe-items (MIT) — предметы, моды, арканы, официальная локализация
 *   - WFCD/warframe-drop-data (MIT) — шансы выпадения
 *
 * Запуск:  node scripts/build-data.mjs [--refresh]
 * Результат: public/data/search-index.json, public/data/items/*.json,
 *            public/data/calculator.json, public/data/meta.json
 */
import path from 'node:path';
import {
  CACHE_DIR,
  DATA_DIR,
  ITEMS_DIR,
  ROOT,
  cachedDownload,
  cachedJson,
  ensureDir,
  readJson,
  stripMarkup,
  writeJson,
  round,
  exists,
} from './lib.mjs';

const REFRESH = process.argv.includes('--refresh');
const ITEMS_RAW_BASE = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json';
const DROP_SLIM_URL = 'https://raw.githubusercontent.com/WFCD/warframe-drop-data/main/data/all.slim.json';
const CDN_IMG = 'https://cdn.warframestat.us/img/';

const LOCALES = ['ru', 'uk', 'de', 'fr', 'es', 'it', 'pl', 'pt', 'ja', 'ko', 'zh', 'tc', 'tr', 'th'];

const CATEGORIES = [
  { slug: 'warframes', label: 'Варфреймы', files: ['Warframes.json'] },
  { slug: 'primary', label: 'Основное оружие', files: ['Primary.json'] },
  { slug: 'secondary', label: 'Вторичное оружие', files: ['Secondary.json'] },
  { slug: 'melee', label: 'Ближний бой', files: ['Melee.json'] },
  { slug: 'archwing', label: 'Арчвинг', files: ['Arch-Gun.json', 'Arch-Melee.json', 'Archwing.json'] },
  { slug: 'companions', label: 'Компаньоны', files: ['Sentinels.json', 'SentinelWeapons.json', 'Pets.json'] },
  { slug: 'mods', label: 'Моды', files: ['Mods.json'] },
  { slug: 'arcanes', label: 'Арканы', files: ['Arcanes.json'] },
  { slug: 'relics', label: 'Реликвии', files: ['Relics.json'] },
  { slug: 'resources', label: 'Ресурсы', files: ['Resources.json'] },
  { slug: 'gear', label: 'Снаряжение', files: ['Gear.json', 'Fish.json'] },
];

const MAX_DROPS_PER_GROUP = 12;

const COMPONENT_RU = {
  Blueprint: 'Чертеж',
  Chassis: 'Каркас',
  Neuroptics: 'Нейрооптика',
  Systems: 'Система',
  Barrel: 'Ствол',
  Receiver: 'Приёмник',
  Stock: 'Приклад',
  Blade: 'Клинок',
  Handle: 'Рукоять',
  Grip: 'Рукоять',
  Ornament: 'Украшение',
  Pouch: 'Мешочек',
  String: 'Тетива',
  'Lower Limb': 'Нижняя конечность',
  'Upper Limb': 'Верхняя конечность',
  Core: 'Ядро',
  Chain: 'Цепь',
  Gauntlet: 'Рукавица',
  Loader: 'Загрузчик',
  Drum: 'Барабан',
  Link: 'Звено',
  Head: 'Голова',
  Disc: 'Диск',
};

const DAMAGE_KEYS = [
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'radiation',
  'gas',
  'magnetic',
  'viral',
  'corrosive',
  'void',
  'tau',
  'true',
];

// ---------------------------------------------------------------------------
// Download raw sources
// ---------------------------------------------------------------------------

async function loadSources() {
  await ensureDir(CACHE_DIR);
  // Misc.json не попадает в поиск, но нужен для разрешения ресурсов в рецептах
  // (например, Orokin Cell в рецепте Nekros Prime).
  const itemFiles = [...new Set([...CATEGORIES.flatMap((c) => c.files), 'Misc.json'])];
  const raw = {};
  for (const file of itemFiles) {
    // Cache item JSON for a day unless refresh requested.
    const cachePath = path.join(CACHE_DIR, file);
    let fresh = false;
    if (await exists(cachePath)) {
      const stat = await import('node:fs').then((fs) => fs.statSync(cachePath));
      fresh = Date.now() - stat.mtimeMs < 24 * 3600 * 1000;
    }
    const buf = await cachedDownload(file, `${ITEMS_RAW_BASE}/${file}`, { refresh: REFRESH || !fresh, timeout: 180000 });
    raw[file] = JSON.parse(buf.toString('utf8'));
    console.log(`[items] ${file}: ${raw[file].length}`);
  }

  const components = await cachedJson('Components.json', `${ITEMS_RAW_BASE}/Components.json`, {
    refresh: REFRESH,
    timeout: 180000,
  });
  console.log(`[items] Components.json: ${components.length}`);

  const slim = await cachedJson('all.slim.json', DROP_SLIM_URL, { refresh: REFRESH, timeout: 180000 });
  console.log(`[drops] all.slim.json: ${slim.length}`);

  // Load all locale names. For ru we also need descriptions, so keep the whole map.
  const nameMaps = new Map();
  let ruFull = new Map();
  for (const locale of LOCALES) {
    const data = await cachedJson(`i18n_${locale}.json`, `${ITEMS_RAW_BASE}/i18n/${locale}.json`, {
      refresh: REFRESH,
      timeout: 180000,
    });
    if (locale === 'ru') {
      ruFull = new Map(Object.entries(data));
    }
    const names = new Map();
    for (const [id, value] of Object.entries(data)) {
      if (value && value.name) names.set(id, value.name);
    }
    nameMaps.set(locale, names);
    console.log(`[i18n] ${locale}: ${names.size} names`);
  }

  return { raw, components, slim, nameMaps, ruFull };
}

function lookupDrops(dropIndex, name) {
  return sortedDrops(dropIndex.get(String(name).toLowerCase()));
}

// ---------------------------------------------------------------------------
// Drops
// ---------------------------------------------------------------------------

function buildDropIndex(slim) {
  const byName = new Map();
  for (const d of slim) {
    const item = d?.item;
    if (!item) continue;
    const itemKey = item.toLowerCase();
    const place = stripMarkup(d.place || 'Неизвестно').replace(/\s+/g, ' ').trim();
    if (!place) continue;
    let m = byName.get(itemKey);
    if (!m) {
      m = new Map();
      byName.set(itemKey, m);
    }
    const prev = m.get(place);
    const chance = Number(d.chance) || 0;
    if (!prev || chance > prev.chance) {
      m.set(place, { place, rarity: d.rarity || null, chance });
    }
  }
  return byName;
}

function sortedDrops(map) {
  if (!map) return [];
  return [...map.values()].sort((a, b) => b.chance - a.chance || a.place.localeCompare(b.place));
}

// ---------------------------------------------------------------------------
// Details
// ---------------------------------------------------------------------------

function maxRankStats(entity) {
  const levels = entity?.levelStats;
  if (!Array.isArray(levels) || levels.length === 0) return [];
  const last = levels[levels.length - 1];
  const stats = Array.isArray(last?.stats) ? last.stats : [];
  return stats.map((s) => stripMarkup(s)).filter(Boolean);
}

function weaponStats(item) {
  if (item.totalDamage === undefined && item.damage === undefined) return null;
  const types = {};
  if (item.damage && typeof item.damage === 'object') {
    for (const key of DAMAGE_KEYS) {
      const v = Number(item.damage[key]);
      if (Number.isFinite(v) && v > 0) types[key] = round(v, 2);
    }
  }
  const stats = {
    totalDamage: item.totalDamage !== undefined ? round(Number(item.totalDamage), 2) : null,
    types,
    critChance: item.criticalChance !== undefined ? round(Number(item.criticalChance) * 100, 2) : null,
    critMult: item.criticalMultiplier !== undefined ? round(Number(item.criticalMultiplier), 2) : null,
    statusChance: item.procChance !== undefined ? round(Number(item.procChance) * 100, 2) : null,
    fireRate: item.fireRate !== undefined ? round(Number(item.fireRate), 2) : null,
    magazine: item.magazineSize !== undefined ? item.magazineSize : null,
    reload: item.reloadTime !== undefined ? round(Number(item.reloadTime), 2) : null,
    multishot: item.multishot !== undefined ? round(Number(item.multishot), 2) : null,
    trigger: item.trigger || null,
    accuracy: item.accuracy !== undefined ? round(Number(item.accuracy), 1) : null,
  };
  if (Object.values(stats).every((v) => v === null || v === undefined || (typeof v === 'object' && Object.keys(v).length === 0))) {
    return null;
  }
  return stats;
}

function frameStats(item) {
  if (item.health === undefined && item.shield === undefined && item.armor === undefined) return null;
  return {
    health: item.health ?? null,
    shield: item.shield ?? null,
    armor: item.armor ?? null,
    energy: item.power ?? null,
    sprintSpeed: item.sprintSpeed !== undefined ? round(Number(item.sprintSpeed), 2) : null,
  };
}

function buildDetail(item, cat, { ruFull, componentsMap, dropIndex }) {
  const ru = ruFull.get(item.uniqueName) || {};
  const nameRu = ru.name || item.name;
  const directKeys = new Set([item.name]);
  if (cat.slug === 'relics') {
    directKeys.add(item.name.replace(/ (Intact|Exceptional|Flawless|Radiant)$/, ' Relic'));
  }
  const directDrops = [...directKeys].flatMap((key) => lookupDrops(dropIndex, key)).sort(
    (a, b) => b.chance - a.chance || a.place.localeCompare(b.place),
  );
  const drops = [];
  let dropTotal = 0;
  const groupTitles = new Set();

  const pushGroup = (label, list) => {
    if (!list.length) return;
    const shown = list.slice(0, MAX_DROPS_PER_GROUP);
    dropTotal += list.length;
    for (const d of shown) {
      drops.push({ group: label, place: d.place, rarity: d.rarity, chance: d.chance });
    }
  };

  // Crafting recipe + drops of components (warframes / prime weapons, etc.)
  const recipe = [];
  if (Array.isArray(item.components) && item.components.length) {
    for (const comp of item.components) {
      const catEntry = componentsMap.get(comp.uniqueName);
      if (!catEntry) continue;
      const compRu = ruFull.get(comp.uniqueName) || {};
      const compNameEn = catEntry.name || '';
      const label = compRu.name || COMPONENT_RU[compNameEn] || compNameEn;
      const count = comp.itemCount ?? 1;
      if (recipe.length < 12) {
        recipe.push({ name: label, nameEn: compNameEn || null, count });
      }
      if (!compNameEn) continue;
      const candidates =
        compNameEn === 'Blueprint'
          ? [`${item.name} Blueprint`]
          : [`${item.name} ${compNameEn} Blueprint`, `${item.name} ${compNameEn}`];
      let chosen = null;
      for (const cand of candidates) {
        const found = lookupDrops(dropIndex, cand);
        if (found.length) {
          chosen = found;
          break;
        }
      }
      if (chosen && !groupTitles.has(label)) {
        groupTitles.add(label);
        pushGroup(label, chosen);
      }
    }
  }

  // Drops directly tied to the item itself (mods, resources, relics, some parts).
  if (directDrops.length) {
    // For items with recipe groups, only add direct group when the item itself can drop.
    // Skip if the same place set is already covered under components to avoid duplicates.
    const directPlaces = new Set([...groupTitles].flatMap((g) => drops.filter((d) => d.group === g).map((d) => d.place)));
    const remaining = directDrops.filter((d) => !directPlaces.has(d.place));
    if (remaining.length) pushGroup(item.components?.length ? 'Предмет целиком' : null, remaining);
  }

  const parent = {
    id: item.uniqueName,
    name: item.name,
    nameRu,
    cat: cat.slug,
    type: item.type || null,
    rarity: item.rarity || null,
    masteryReq: item.masteryReq ?? null,
    tradable: typeof item.tradable === 'boolean' ? item.tradable : null,
    isPrime: item.isPrime === true ? true : undefined,
    vaulted: item.vaulted === true ? true : undefined,
    image: item.imageName ? `${CDN_IMG}${encodeURIComponent(item.imageName)}` : null,
    description: ru.description || item.description || '',
    descriptionEn:
      ru.description && item.description && ru.description !== item.description ? item.description : undefined,
    marketSlug: item.marketInfo?.urlName || item.warframeMarket?.urlName || null,
    wikiUrl: typeof item.wikiaUrl === 'string' && item.wikiaUrl.startsWith('http') ? item.wikiaUrl : undefined,
  };

  const modLike = maxRankStats(item);
  if (cat.slug === 'mods') {
    parent.mod = {
      rarity: item.rarity || null,
      polarity: item.polarity || null,
      drain: item.baseDrain ?? null,
      maxRank: item.fusionLimit ?? Math.max(0, (item.levelStats?.length || 1) - 1),
      stats: modLike,
      compat: item.compatName || null,
    };
  } else if (cat.slug === 'arcanes') {
    parent.arcane = {
      rarity: item.rarity || null,
      maxRank: item.fusionLimit ?? Math.max(0, (item.levelStats?.length || 1) - 1),
      stats: modLike,
    };
  } else if (cat.slug === 'warframes' || cat.slug === 'companions' || cat.slug === 'archwing') {
    parent.frame = frameStats(item);
  }

  const stats = weaponStats(item);
  if (stats) parent.stats = stats;

  if (Array.isArray(item.rewards) && item.rewards.length) {
    parent.relicRewards = item.rewards
      .map((r) => ({
        name: r.item?.name || r.itemName || r.name || null,
        rarity: r.rarity || null,
        chance: Number(r.chance) || 0,
      }))
      .filter((r) => r.name);
  }

  if (recipe.length) parent.recipe = recipe.map((r) => ({ name: r.name, count: r.count }));

  parent.drops = drops;
  parent.dropTotal = dropTotal;
  return parent;
}

// ---------------------------------------------------------------------------
// Calculator data
// ---------------------------------------------------------------------------

const ELEMENT_NAMES = ['Toxin', 'Electricity', 'Cold', 'Heat', 'Corrosive'];

function parseModStatLine(line) {
  // Returns { effect } | { ignore: true } | null
  const s = line.trim();

  // "+165% Damage" / "-15% Damage"
  let m = s.match(/^([+-]\d+(?:\.\d+)?)% Damage$/);
  if (m) return { effect: { damage: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Multishot$/);
  if (m) return { effect: { multishot: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Critical Chance$/);
  if (m) return { effect: { critChance: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Critical Damage$/);
  if (m) return { effect: { critDamage: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Fire Rate(?: \(x2 for Bows\))?$/);
  if (m) return { effect: { fireRate: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Status Chance$/);
  if (m) return { effect: { statusChance: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% (Toxin|Electricity|Cold|Heat|Corrosive)$/);
  if (m) return { effect: { element: { [m[2].toLowerCase()]: Number(m[1]) / 100 } } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% (Impact|Puncture|Slash)$/);
  if (m) return { effect: { physical: { [m[2].toLowerCase()]: Number(m[1]) / 100 } } };

  // Faction damage: "x1.3 Damage to Grineer"
  m = s.match(/^x(\d+(?:\.\d+)?) Damage to (Corpus|Grineer|Infested|Orokin|(?:The )?Murmur)$/);
  if (m) {
    const key = m[2].replace(/^The /, '').toLowerCase();
    return { effect: { faction: { [key]: Number(m[1]) - 1 } } };
  }

  // Harmless stats that do not change our direct-hit DPS model.
  const ignored = [
    /^[+-]?\d+(?:\.\d+)?% Accuracy$/,
    /^[+-]?\d+(?:\.\d+)?% Weapon Recoil$/,
    /^[+-]?\d+(?:\.\d+)?% Zoom$/,
    /^[+-]?\d+(?:\.\d+)?% Projectile Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Status Duration$/,
    /^[+-]?\d+(?:\.\d+)?% Sprint Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Movement Speed when Aiming$/,
    /^[+-]?\d+(?:\.\d+)?% Accuracy when Aiming$/,
    /^[+-]?\d+(?:\.\d+)?% Blast Range$/,
    /^[+-]?\d+(?:\.\d+)? Punch Through$/,
    /^[+-]?\d+(?:\.\d+)? '.*'$/,
  ];
  if (ignored.some((re) => re.test(s))) return { ignore: true };

  return null;
}

function mergeEffect(effects, effect) {
  for (const [k, v] of Object.entries(effect)) {
    if (k === 'element' || k === 'physical' || k === 'faction') {
      effects[k] = effects[k] || {};
      for (const [k2, v2] of Object.entries(v)) {
        effects[k][k2] = (effects[k][k2] || 0) + v2;
      }
    } else {
      effects[k] = (effects[k] || 0) + v;
    }
  }
}

function hasModeledEffect(effects) {
  return ['damage', 'multishot', 'critChance', 'critDamage', 'fireRate', 'element', 'physical', 'faction'].some(
    (k) => effects[k] && (typeof effects[k] === 'number' ? Math.abs(effects[k]) > 1e-9 : Object.keys(effects[k]).length > 0),
  );
}

function hasPositiveModeledEffect(effects) {
  for (const k of ['damage', 'multishot', 'critChance', 'critDamage', 'fireRate']) {
    if ((effects[k] || 0) > 1e-9) return true;
  }
  for (const k of ['element', 'physical', 'faction']) {
    if (Object.values(effects[k] || {}).some((v) => v > 1e-9)) return true;
  }
  return false;
}

function isRifleCompatible(mod) {
  const compat = String(mod.compatName || '').trim().toLowerCase();
  if (!['rifle', 'primary'].includes(compat)) return false;
  // Trigger-specific and otherwise special mods are intentionally out of v1 scope.
  if (/Cannonade/i.test(mod.name || '')) return false;
  return true;
}

function modVariantRank(mod) {
  const id = mod.id || mod.uniqueName || '';
  if (id.includes('/Beginner/')) return 0;
  if (id.includes('/Intermediate/')) return 1;
  if (id.includes('/Expert/')) return 2;
  return 3; // canonical version
}

const CONDITIONAL_MOD_PARSERS = {
  'Galvanized Chamber': (stats) => {
    const stat = stats.find((s) => /^On Kill:/i.test(s) && /Multishot/i.test(s));
    const m = stat?.match(/\+(\d+(?:\.\d+)?)% Multishot.*?Stacks up to (\d+)x/is);
    if (!m) return null;
    return {
      kind: 'multishotPerStack',
      perStack: Number(m[1]) / 100,
      maxStacks: Number(m[2]),
      label: `За убийство: +${m[1]}% мультишота за стак (до ${m[2]} стаков)`,
    };
  },
  'Galvanized Aptitude': (stats) => {
    const stat = stats.find((s) => /Direct Damage per Status Type/i.test(s));
    const m = stat?.match(/\+(\d+(?:\.\d+)?)% Direct Damage per Status Type.*?Stacks up to (\d+)x/is);
    if (!m) return null;
    return {
      kind: 'damagePerStatusStack',
      perStatus: Number(m[1]) / 100,
      maxStacks: Number(m[2]),
      maxStatuses: 5,
      label: `За убийство: +${m[1]}% прямого урона за тип статуса (до ${m[2]} стаков; v1 — до 5 типов статусов)`,
    };
  },
};

const CONDITIONAL_ARCANE_NAMES = [
  'Primary Merciless',
  'Primary Deadhead',
  'Primary Dexterity',
  'Primary Frostbite',
  'Primary Blight',
];

function parseArcaneConditional(name, stats) {
  const text = stats.join(' ');
  const stacks = Number(text.match(/Stacks up to (\d+)x/i)?.[1] || 0);
  if (name === 'Primary Frostbite' || name === 'Primary Blight') {
    const m = text.match(/\+(\d+(?:\.\d+)?)% Critical Damage and \+(\d+(?:\.\d+)?)% Multishot/i);
    if (!m || !stacks) return null;
    return {
      kind: 'critDamageAndMultishotPerStack',
      critDamagePerStack: Number(m[1]) / 100,
      multishotPerStack: Number(m[2]) / 100,
      maxStacks: stacks,
      label: `За статус: +${m[1]}% крит. урона и +${m[2]}% мультишота за стак (до ${stacks} стаков)`,
    };
  }
  const m = text.match(/\+(\d+(?:\.\d+)?)% Damage for/i);
  if (!m || !stacks) return null;
  return {
    kind: 'damagePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: stacks,
    label: `За убийство: +${m[1]}% урона за стак (до ${stacks} стаков)`,
  };
}

function buildCalculator({ raw, ruFull }) {
  const ruName = (id) => ruFull.get(id)?.name;

  // --- Weapons: v1 supports primary rifles only --------------------------------
  const weapons = [];
  for (const w of raw['Primary.json'] || []) {
    if (w.type !== 'Rifle') continue;
    if (!w.uniqueName || !w.name) continue;
    if (!(Number(w.fireRate) > 0) || !(Number(w.magazineSize) > 0)) continue;
    if (!Number.isFinite(Number(w.reloadTime))) continue;
    if (!(Number(w.totalDamage) > 0)) continue;
    const damage = {};
    for (const k of DAMAGE_KEYS) {
      const v = Number(w.damage?.[k]);
      if (Number.isFinite(v) && v > 0) damage[k] = round(v, 2);
    }
    weapons.push({
      id: w.uniqueName,
      name: w.name,
      nameRu: ruName(w.uniqueName) || w.name,
      image: w.imageName ? `${CDN_IMG}${encodeURIComponent(w.imageName)}` : null,
      masteryReq: w.masteryReq ?? null,
      trigger: w.trigger || null,
      damage,
      totalDamage: round(Number(w.totalDamage), 2),
      critChance: round(Number(w.criticalChance || 0), 4),
      critMult: round(Number(w.criticalMultiplier || 1), 3),
      statusChance: round(Number(w.procChance || 0), 4),
      fireRate: round(Number(w.fireRate), 3),
      magazine: Number(w.magazineSize),
      reload: round(Number(w.reloadTime), 2),
      multishot: round(Number(w.multishot || 1), 3),
    });
  }
  weapons.sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));

  // --- Unconditional primary mods ---------------------------------------------
  const modCandidates = [];
  const skippedConditionalNames = new Set();
  for (const m of raw['Mods.json'] || []) {
    if (m.type !== 'Primary Mod') continue;
    if (!m.uniqueName || !m.name) continue;
    if (!isRifleCompatible(m)) continue;
    if (CONDITIONAL_MOD_PARSERS[m.name]) continue; // added separately
    const stats = maxRankStats(m);
    if (!stats.length) continue;
    let effects = {};
    let supported = true;
    let sawConditional = false;
    for (const line of stats) {
      const parsed = parseModStatLine(line);
      if (parsed?.effect) {
        mergeEffect(effects, parsed.effect);
      } else if (parsed?.ignore) {
        // ok
      } else {
        supported = false;
        if (/On |while |when |per |Stacks|for \d/i.test(line)) sawConditional = true;
        break;
      }
    }
    if (!supported) {
      if (sawConditional) skippedConditionalNames.add(m.name);
      continue;
    }
    if (!hasModeledEffect(effects)) continue; // pure utility/status mods are not modeled
    if (!hasPositiveModeledEffect(effects)) continue; // negative-only mods are not useful here
    modCandidates.push({
      id: m.uniqueName,
      name: m.name,
      nameRu: ruName(m.uniqueName) || m.name,
      rarity: m.rarity || null,
      polarity: m.polarity || null,
      drain: m.baseDrain ?? null,
      maxRank: m.fusionLimit ?? Math.max(0, (m.levelStats?.length || 1) - 1),
      stats,
      effects: compactEffects(effects),
      conditional: null,
    });
  }

  // Deduplicate same-name mods (keep the strongest variant).
  const power = (mod) => {
    const e = mod.effects;
    return (
      Math.abs(e.damage || 0) * 100 +
      Math.abs(e.multishot || 0) * 100 +
      Math.abs(e.critChance || 0) * 100 +
      Math.abs(e.critDamage || 0) * 80 +
      Math.abs(e.fireRate || 0) * 60 +
      Object.values(e.element || {}).reduce((a, b) => a + Math.abs(b) * 100, 0) +
      Object.values(e.physical || {}).reduce((a, b) => a + Math.abs(b) * 100, 0) +
      Object.values(e.faction || {}).reduce((a, b) => a + Math.abs(b) * 100, 0)
    );
  };
  const bestByName = new Map();
  for (const mod of modCandidates) {
    const prev = bestByName.get(mod.name);
    if (!prev) {
      bestByName.set(mod.name, mod);
      continue;
    }
    const rankDiff = modVariantRank(mod) - modVariantRank(prev);
    if (rankDiff > 0 || (rankDiff === 0 && power(mod) > power(prev))) bestByName.set(mod.name, mod);
  }
  const mods = [...bestByName.values()];

  // Curated conditional mods
  for (const m of raw['Mods.json'] || []) {
    if (m.type !== 'Primary Mod' || !CONDITIONAL_MOD_PARSERS[m.name]) continue;
    if (!isRifleCompatible(m)) continue;
    const stats = maxRankStats(m);
    const conditional = CONDITIONAL_MOD_PARSERS[m.name](stats);
    if (!conditional) {
      console.warn(`[calc] cannot parse conditional mod ${m.name}`);
      continue;
    }
    let effects = {};
    for (const line of stats) {
      if (/^On /i.test(line)) continue;
      const parsed = parseModStatLine(line);
      if (parsed?.effect) mergeEffect(effects, parsed.effect);
    }
    mods.push({
      id: m.uniqueName,
      name: m.name,
      nameRu: ruName(m.uniqueName) || m.name,
      rarity: m.rarity || null,
      polarity: m.polarity || null,
      drain: m.baseDrain ?? null,
      maxRank: m.fusionLimit ?? Math.max(0, (m.levelStats?.length || 1) - 1),
      stats,
      effects: compactEffects(effects),
      conditional,
    });
  }
  mods.sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));

  // --- Arcane selection --------------------------------------------------------
  const arcanes = [];
  for (const a of raw['Arcanes.json'] || []) {
    if (a.type !== 'Primary Arcane' || !CONDITIONAL_ARCANE_NAMES.includes(a.name)) continue;
    const stats = maxRankStats(a);
    const conditional = parseArcaneConditional(a.name, stats);
    if (!conditional) {
      console.warn(`[calc] cannot parse arcane ${a.name}`);
      continue;
    }
    arcanes.push({
      id: a.uniqueName,
      name: a.name,
      nameRu: ruName(a.uniqueName) || a.name,
      rarity: a.rarity || null,
      maxRank: a.fusionLimit ?? Math.max(0, (a.levelStats?.length || 1) - 1),
      stats,
      conditional,
    });
  }
  arcanes.sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));

  const unsupportedNames = [...skippedConditionalNames].filter((n) => !CONDITIONAL_MOD_PARSERS[n]).sort();

  return {
    generatedAt: new Date().toISOString(),
    weapons,
    mods,
    arcanes,
    unsupportedConditionalMods: unsupportedNames,
    limits: [
      'Только основное оружие типа «Винтовка» (Rifle), прямой урон основного огня.',
      'Только моды максимального ранга; моды с условными эффектами поддержаны выборочно (Galvanized Chamber, Galvanized Aptitude) и арканы Primary Merciless / Deadhead / Dexterity / Frostbite / Blight.',
      'Не моделируются: статусы и DoT (кроме бонусов от статусов у Galvanized Aptitude и Frostbite/Blight), способности, ривены, инкарнон-формы, Alt-fire/AoE, хедшоты, разброс, пробитие, смена магазина/перезарядка модами, фракционные моды (Bane) поддерживаются только как множитель к урону.',
      'Средний урон с учётом критов считается по формуле 1 + шанс крита × (множитель − 1); тиры критов не отображаются.',
      'Броня цели: DR = 90% × √(броня / 2700), как в текущей формуле для врагов; учитывается как общий множитель, без учёта щитов, Overguard и снижения брони.',
      'Числа — теоретическая оценка для сравнения билдов в одинаковых условиях, а не точная симуляция урона в игре.',
    ],
  };
}

function compactEffects(effects) {
  const out = {};
  for (const [k, v] of Object.entries(effects)) {
    if (typeof v === 'number') {
      if (Math.abs(v) > 1e-9) out[k] = round(v, 6);
    } else if (v && typeof v === 'object') {
      const clean = {};
      for (const [k2, v2] of Object.entries(v)) {
        if (Math.abs(v2) > 1e-9) clean[k2] = round(v2, 6);
      }
      if (Object.keys(clean).length) out[k] = clean;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('Сборка датасета Warframe-PWA');
  await ensureDir(DATA_DIR);
  await ensureDir(ITEMS_DIR);

  const { raw, components, slim, nameMaps, ruFull } = await loadSources();
  const componentsMap = new Map(components.map((c) => [c.uniqueName, c]));
  // Рецепты ссылаются не только на детали из Components.json, но и на обычные ресурсы
  // (например, Orokin Cell). Добавляем их в каталог, чтобы рецепт был полным.
  for (const file of Object.keys(raw)) {
    for (const item of raw[file] || []) {
      if (item?.uniqueName && !componentsMap.has(item.uniqueName)) componentsMap.set(item.uniqueName, item);
    }
  }
  const dropIndex = buildDropIndex(slim);

  const seen = new Set();
  const indexItems = [];
  const counts = {};
  const buildDate = new Date().toISOString().slice(0, 10);

  for (const cat of CATEGORIES) {
    const details = [];
    let sourceItems = cat.files.flatMap((file) => raw[file] || []);
    if (cat.slug === 'mods') {
      // В данных WFCD один и тот же мод встречается в вариантах Beginner / Intermediate / Expert.
      // Оставляем канонический вариант (как в игре), чтобы не дублировать «Serration» трижды.
      const byName = new Map();
      for (const item of sourceItems) {
        if (!item?.name) continue;
        const prev = byName.get(item.name);
        if (!prev || modVariantRank(item) > modVariantRank(prev)) byName.set(item.name, item);
      }
      sourceItems = [...byName.values()];
    }
    for (const item of sourceItems) {
      if (!item?.uniqueName || !item?.name) continue;
      if (cat.slug === 'relics' && !/ Intact$/.test(item.name)) continue;
      if (seen.has(item.uniqueName)) continue;
      seen.add(item.uniqueName);

      const detail = buildDetail(item, cat, { ruFull, componentsMap, dropIndex });
      // Search-index record uses short keys to keep the initial payload small.
      const names = {};
      for (const locale of LOCALES) {
        const nm = nameMaps.get(locale)?.get(item.uniqueName);
        if (nm && nm !== item.name) names[locale] = nm;
      }
      indexItems.push({
        id: item.uniqueName,
        name: item.name,
        cat: cat.slug,
        type: item.type || '',
        names,
      });
      details.push(detail);
    }
    counts[cat.slug] = details.length;
    await writeJson(path.join(ITEMS_DIR, `${cat.slug}.json`), details);
    console.log(`[category] ${cat.slug}: ${details.length}`);
  }

  await writeJson(path.join(DATA_DIR, 'search-index.json'), { items: indexItems });
  console.log(`[search] ${indexItems.length} items`);

  const calc = buildCalculator({ raw, ruFull });
  await writeJson(path.join(DATA_DIR, 'calculator.json'), calc);
  console.log(
    `[calc] weapons=${calc.weapons.length}, mods=${calc.mods.length}, arcanes=${calc.arcanes.length}, unsupportedConditional=${calc.unsupportedConditionalMods.length}`,
  );

  // Data freshness from GitHub (best effort, does not fail the build).
  let sourcesUpdatedAt = {};
  try {
    for (const repo of ['warframe-items', 'warframe-drop-data']) {
      const res = await fetch(`https://api.github.com/repos/WFCD/${repo}`, {
        headers: { 'User-Agent': 'warframe-pwa-build', Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const j = await res.json();
        sourcesUpdatedAt[repo] = j.pushed_at || null;
      }
    }
  } catch {
    /* optional */
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    dataVersion: buildDate,
    totalItems: indexItems.length,
    categories: CATEGORIES.map((c) => ({ slug: c.slug, label: c.label, count: counts[c.slug] || 0 })),
    locales: LOCALES,
    sources: {
      items: 'https://github.com/WFCD/warframe-items (MIT)',
      drops: 'https://github.com/WFCD/warframe-drop-data (MIT)',
      disclaimer: 'Фанатский неофициальный проект. Warframe и все связанные названия принадлежат Digital Extremes.',
      updatedAt: sourcesUpdatedAt,
    },
  };
  await writeJson(path.join(DATA_DIR, 'meta.json'), meta);
  console.log(`Готово. Датасет от ${buildDate}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

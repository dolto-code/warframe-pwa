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
  cachedText,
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
const ENEMY_WIKI_URL = 'https://wiki.warframe.com/w/Module:Codex/data?action=raw';
const CDN_IMG = 'https://cdn.warframestat.us/img/';
// Рецепты и ингредиенты (Public Export): https://github.com/calamity-inc/warframe-public-export-plus
const EXPORT_RECIPES_URL = 'https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/ExportRecipes.json';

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

  const exportRecipes = await cachedJson('warframe-public-export-recipes.json', EXPORT_RECIPES_URL, {
    refresh: REFRESH,
    timeout: 180000,
  });
  console.log(`[recipes] ExportRecipes.json: ${Object.keys(exportRecipes).length}`);

  const slim = await cachedJson('all.slim.json', DROP_SLIM_URL, { refresh: REFRESH, timeout: 180000 });
  console.log(`[drops] all.slim.json: ${slim.length}`);

  // Бестиарий: WFCD Enemy.json даёт характеристики и моды/чертежи врагов,
  // Module:Codex/data с WARFRAME Wiki — фракции и имена файлов иконок.
  const enemies = await cachedJson('Enemy.json', `${ITEMS_RAW_BASE}/Enemy.json`, {
    refresh: REFRESH,
    timeout: 180000,
  });
  console.log(`[bestiary] Enemy.json: ${enemies.length}`);
  let enemyWikiText = '';
  try {
    enemyWikiText = await cachedText('enemy-codex-wiki.txt', ENEMY_WIKI_URL, {
      refresh: REFRESH,
      timeout: 180000,
    });
    console.log(`[bestiary] wiki codex: ${enemyWikiText.length} chars`);
  } catch (err) {
    console.warn(`[bestiary] wiki Codex недоступен, используем только WFCD: ${err.message}`);
  }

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

  return { raw, components, slim, nameMaps, ruFull, exportRecipes, enemies, enemyWikiText };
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

// ---------------------------------------------------------------------------
// Рецепты крафта (Public Export)
// ---------------------------------------------------------------------------

const MAX_RECIPE_DEPTH = 4;

function recipeStem(key) {
  return String(key).split('/').pop().replace(/Blueprint$/i, '');
}

function normalizeRecipeName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildRecipeIndex(exportRecipes) {
  const byResult = new Map();
  for (const [key, recipe] of Object.entries(exportRecipes || {})) {
    if (!recipe || !Array.isArray(recipe.ingredients) || !recipe.resultType) continue;
    const ingredients = recipe.ingredients
      .map((ing) => ({ id: ing?.ItemType || '', count: Number(ing?.ItemCount) || 0 }))
      .filter((ing) => ing.id && ing.count > 0);
    if (!ingredients.length) continue;
    const entry = {
      key,
      resultType: recipe.resultType,
      ingredients,
      buildPrice: Number(recipe.buildPrice) || 0,
      buildTime: Number(recipe.buildTime) || 0,
    };
    const list = byResult.get(entry.resultType);
    if (list) list.push(entry);
    else byResult.set(entry.resultType, [entry]);
  }
  return byResult;
}

/** Из нескольких рецептов одного предмета выбираем канонический чертёж. */
function pickRecipe(candidates, resultType, nameHint) {
  if (!candidates?.length) return null;
  if (candidates.length === 1) return candidates[0];
  let pool = candidates.filter((c) => !/convert|conversion|statless|althelm/i.test(recipeStem(c.key)));
  if (!pool.length) pool = candidates;
  const hints = [nameHint, String(resultType || '').split('/').pop()].filter(Boolean).map(normalizeRecipeName);
  for (const hint of hints) {
    const found = pool.find((c) => {
      const stem = normalizeRecipeName(recipeStem(c.key));
      return stem === hint || stem.includes(hint) || hint.includes(stem);
    });
    if (found) return found;
  }
  return pool[0];
}

function buildRecipeContext({ exportRecipes, ruFull, componentsMap, rawByUid, resourceIds, searchableIds }) {
  const byResult = buildRecipeIndex(exportRecipes);
  const nameCache = new Map();
  const nameOf = (id) => {
    if (nameCache.has(id)) return nameCache.get(id);
    let name = ruFull.get(id)?.name;
    if (!name) {
      const entry = rawByUid.get(id) || componentsMap.get(id);
      const en = entry?.name || String(id).split('/').pop() || '';
      name = COMPONENT_RU[en] || en.replace(/([a-z])([A-Z])/g, '$1 $2');
    }
    nameCache.set(id, name);
    return name;
  };
  return { byResult, nameOf, rawByUid, resourceIds, searchableIds };
}

function buildRecipeInfo(resultId, depth, seen, ctx) {
  if (!resultId || depth > MAX_RECIPE_DEPTH || seen.has(resultId)) return null;
  const candidates = ctx.byResult.get(resultId);
  if (!candidates?.length) return null;
  const recipe = pickRecipe(candidates, resultId, ctx.rawByUid.get(resultId)?.name);
  if (!recipe) return null;
  const nextSeen = new Set(seen);
  nextSeen.add(resultId);
  const ingredients = [];
  for (const ing of recipe.ingredients) {
    if (!ing?.id || !(ing.count > 0)) continue;
    const entry = {
      name: ctx.nameOf(ing.id),
      count: ing.count,
      ...(ctx.searchableIds?.has(ing.id) ? { id: ing.id } : {}),
    };
    if (depth < MAX_RECIPE_DEPTH && !ctx.resourceIds.has(ing.id)) {
      const nested = buildRecipeInfo(ing.id, depth + 1, nextSeen, ctx);
      if (nested) entry.craft = nested;
    }
    ingredients.push(entry);
  }
  if (!ingredients.length) return null;
  return {
    ingredients,
    ...(recipe.buildPrice > 0 ? { credits: recipe.buildPrice } : {}),
    ...(recipe.buildTime > 0 ? { buildTime: recipe.buildTime } : {}),
  };
}

function buildDetail(item, cat, { ruFull, componentsMap, dropIndex, recipeCtx, enemyNameKeys }) {
  const ru = ruFull.get(item.uniqueName) || {};
  const nameRu = ru.name || item.name;
  const directKeys = new Set([item.name]);
  if (cat.slug === 'relics') {
    directKeys.add(item.name.replace(/ (Intact|Exceptional|Flawless|Radiant)$/, ' Relic'));
  }
  let directDrops = [...directKeys].flatMap((key) => lookupDrops(dropIndex, key)).sort(
    (a, b) => b.chance - a.chance || a.place.localeCompare(b.place),
  );
  // Для ресурсов дропы с конкретных врагов показываем отдельным блоком
  // «Выпадает с врагов» (со ссылками в бестиарий), чтобы не дублировать их в «Где найти».
  if (cat.slug === 'resources' && enemyNameKeys?.size) {
    directDrops = directDrops.filter((drop) => !enemyNameKeys.has(normalizeEnemyKey(drop.place)));
  }
  // Для части ресурсов (Феррит, Рубедо, Пластиды и др.) нет записей в таблицах наград,
  // зато WFCD хранит их дроп прямо в карточке предмета — используем его как запасной источник.
  if (cat.slug === 'resources' && !directDrops.length && Array.isArray(item.drops) && item.drops.length) {
    directDrops.push(
      ...item.drops
        .map((d) => ({
          place: stripMarkup(d.location || '').replace(/\s+/g, ' ').trim(),
          rarity: d.rarity || null,
          chance: Number(d.chance) || 0,
        }))
        .filter((d) => d.place && d.chance > 0 && !(enemyNameKeys?.size && enemyNameKeys.has(normalizeEnemyKey(d.place))))
        .sort((a, b) => b.chance - a.chance || a.place.localeCompare(b.place)),
    );
  }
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
        const row = {
          name: label,
          count,
          ...(recipeCtx?.searchableIds?.has(comp.uniqueName) ? { id: comp.uniqueName } : {}),
        };
        // «Чертеж» — основной чертёж предмета, его рецепт уже показан списком ниже.
        if (recipeCtx && compNameEn && compNameEn !== 'Blueprint' && !recipeCtx.resourceIds.has(comp.uniqueName)) {
          const craft = buildRecipeInfo(comp.uniqueName, 0, new Set([item.uniqueName]), recipeCtx);
          if (craft) row.craft = craft;
        }
        recipe.push(row);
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

  if (recipe.length) {
    parent.recipe = recipe.map((r) => ({
      name: r.name,
      count: r.count,
      ...(r.id ? { id: r.id } : {}),
      ...(r.craft ? { craft: r.craft } : {}),
    }));
  }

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

  // "+165% Damage", "+120% Melee Damage", "-15% Damage"
  let m = s.match(/^([+-]\d+(?:\.\d+)?)% (?:Melee |Rifle |Shotgun |Pistol )?Damage$/);
  if (m) return { effect: { damage: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Multishot$/);
  if (m) return { effect: { multishot: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Critical Chance(?: \(x2 for Heavy Attacks\))?$/);
  if (m) return { effect: { critChance: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Critical Damage(?: \(x2 for Heavy Attacks\))?$/);
  if (m) return { effect: { critDamage: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% (?:Fire Rate(?: \(x2 for Bows\))?|Attack Speed)$/);
  if (m) return { effect: { fireRate: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Status Chance$/);
  if (m) return { effect: { statusChance: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Status Duration$/);
  if (m) return { effect: { statusDuration: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Status Damage$/);
  if (m) return { effect: { statusDamage: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Magazine Capacity$/);
  if (m) return { effect: { magazine: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% Reload Speed$/);
  if (m) return { effect: { reload: Number(m[1]) / 100 } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% (Toxin|Electricity|Cold|Heat|Corrosive|Radiation|Viral|Magnetic|Gas|Blast|Tau)(?: Damage)?$/);
  if (m) return { effect: { element: { [m[2].toLowerCase()]: Number(m[1]) / 100 } } };

  m = s.match(/^([+-]\d+(?:\.\d+)?)% (Impact|Puncture|Slash)$/);
  if (m) return { effect: { physical: { [m[2].toLowerCase()]: Number(m[1]) / 100 } } };

  // Faction damage: "x1.3 Damage to Grineer" / "x1.33 Damage to Sentients"
  m = s.match(/^x(\d+(?:\.\d+)?) Damage to (Corpus|Grineer|Infested|Orokin|(?:The )?Murmur|Sentients?)$/);
  if (m) {
    let key = m[2].replace(/^The /, '').toLowerCase();
    if (key === 'sentients' || key === 'sentient') key = 'sentient';
    return { effect: { faction: { [key]: Number(m[1]) - 1 } } };
  }

  // Новые IPS-моды Update 45: «Increase max stacks of Puncture Status by +1».
  m = s.match(
    /^Increase max stacks of (Impact|Puncture|Slash|Heat|Cold|Electricity|Toxin|Blast|Corrosive|Gas|Magnetic|Radiation|Viral|Tau|Void) Status by \+(\d+)$/,
  );
  if (m) return { effect: { statusStacks: { [m[1].toLowerCase()]: Number(m[2]) } } };

  // Гарантированные Slash-проки: Hunter Munitions и Internal Bleeding / Hemorrhage.
  m = s.match(/^\+?(\d+(?:\.\d+)?)% chance to apply .* on Critical$/i);
  if (m) return { effect: { forcedSlashOnCrit: Number(m[1]) / 100 } };

  m = s.match(/^Impact Status Effects have (\d+(?:\.\d+)?)% chance to apply a Slash Status Effect(?: \(x2 when Fire Rate is below 2\.5\))?$/i);
  if (m) return { effect: { forcedSlashFromImpact: Number(m[1]) / 100 } };

  // Harmless stats that do not change our direct-hit DPS model.
  const ignored = [
    /^[+-]?\d+(?:\.\d+)?% Accuracy$/,
    /^[+-]?\d+(?:\.\d+)?% Weapon Recoil$/,
    /^[+-]?\d+(?:\.\d+)?% Zoom$/,
    /^[+-]?\d+(?:\.\d+)?% Projectile Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Sprint Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Movement Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Movement Speed when Aiming$/,
    /^[+-]?\d+(?:\.\d+)?% Accuracy when Aiming$/,
    /^[+-]?\d+(?:\.\d+)?% Movement Speed when Sliding$/,
    /^[+-]?\d+(?:\.\d+)?% (?:Slide|Aim Glide) Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Blast Range$/,
    /^[+-]?\d+(?:\.\d+)?% Blast Radius$/,
    /^[+-]?\d+(?:\.\d+)?% Ammo Maximum$/,
    /^[+-]?\d+(?:\.\d+)?% Magazine Reloaded\/s when Holstered$/,
    /^[+-]?\d+(?:\.\d+)?% Damage Block$/,
    /^[+-]?\d+(?:\.\d+)?% Chance to Resist Knockdown$/,
    /^[+-]?\d+(?:\.\d+)?% Heavy Attack Efficiency$/,
    /^[+-]?\d+(?:\.\d+)?% Heavy Attack Wind Up Speed$/,
    /^[+-]?\d+(?:\.\d+)?% Combo Count Chance$/,
    /^[+-]?\d+(?:\.\d+)?% Additional Combo Count Chance$/,
    /^[+-]?\d+(?:\.\d+)?% Finisher Damage$/,
    /^[+-]?\d+(?:\.\d+)?% Slam Attack Damage$/,
    /^[+-]?\d+(?:\.\d+)?% (?:Rifle|Shotgun|Pistol|Melee) Damage on Heavy Attack$/,
    /^[+-]?\d+(?:\.\d+)?% Melee Damage on Heavy Attack$/,
    /^[+-]?\d+ (?:Initial Combo|Parry Angle)$/,
    /^[+-]?\d+(?:\.\d+)?%? Combo Duration$/,
    /^[+-]?\d+(?:\.\d+)?s Combo Duration$/,
    /^[+-]?\d+(?:\.\d+)? Punch Through$/,
    /^[+-]?\d+(?:\.\d+)? (?:Range|m .*Range|Meters?)$/,
    /^\+?\d+(?:\.\d+)?m .*Range$/,
    /^Converts .*ammo pickups to .*$/i,
    /^Reduces the chance an enemy will hear gunfire by \d+%\.?$/i,
    /^With Melee Weapon equipped, unchanneled hits .*$/i,
    /^Blocking reduces damage taken from enemy abilities by \d+%\.?$/i,
    /^[+-]?\d+(?:\.\d+)? '.*'$/,
  ];
  if (ignored.some((re) => re.test(s))) return { ignore: true };

  return null;
}

function mergeEffect(effects, effect) {
  for (const [k, v] of Object.entries(effect)) {
    if (k === 'element' || k === 'physical' || k === 'faction' || k === 'statusStacks') {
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
  return ['damage', 'multishot', 'critChance', 'critDamage', 'fireRate', 'statusChance', 'statusDuration', 'statusDamage', 'magazine', 'reload', 'forcedSlashOnCrit', 'forcedSlashFromImpact'].some(
    (k) => typeof effects[k] === 'number' && Math.abs(effects[k]) > 1e-9,
  ) || ['element', 'physical', 'faction', 'statusStacks'].some(
    (k) => effects[k] && Object.keys(effects[k]).length > 0,
  );
}

function hasPositiveModeledEffect(effects) {
  for (const k of ['damage', 'multishot', 'critChance', 'critDamage', 'fireRate', 'statusChance', 'statusDuration', 'statusDamage', 'magazine', 'reload', 'forcedSlashOnCrit', 'forcedSlashFromImpact']) {
    if ((effects[k] || 0) > 1e-9) return true;
  }
  for (const k of ['element', 'physical', 'faction', 'statusStacks']) {
    if (Object.values(effects[k] || {}).some((v) => v > 1e-9)) return true;
  }
  return false;
}

// В калькулятор попадают все моды четырёх оружейных классов, включая
// оружейно-специфичные (Syndicate / Amalgam / Set / Nightwave и т.п.).
// Совместимость с конкретным оружием проверяет src/lib/calc/compat.ts.
const CALC_MOD_TYPES = new Set(['Primary Mod', 'Shotgun Mod', 'Secondary Mod', 'Melee Mod']);

function isCalculatorMod(m) {
  return CALC_MOD_TYPES.has(m.type);
}

function modVariantRank(mod) {
  const id = mod.id || mod.uniqueName || '';
  if (id.includes('/Beginner/')) return 0;
  if (id.includes('/Intermediate/')) return 1;
  if (id.includes('/Expert/')) return 2;
  return 3; // canonical version
}

// --- Условные моды (курируемый список; парсеры общие для классов) ---------------

function parseMultishotPerStack(stats) {
  const stat = stats.find((s) => /^On Kill:/i.test(s) && /Multishot/i.test(s));
  const m = stat?.match(/\+(\d+(?:\.\d+)?)% Multishot.*?Stacks up to (\d+)x/is);
  if (!m) return null;
  return {
    kind: 'multishotPerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: Number(m[2]),
    label: `За убийство: +${m[1]}% мультишота за стак (до ${m[2]} стаков)`,
  };
}

function parseDamagePerStatusStack(stats, maxStatuses = 5) {
  const stat = stats.find((s) => /Direct Damage per Status Type/i.test(s));
  const m = stat?.match(/\+(\d+(?:\.\d+)?)% Direct Damage per Status Type.*?Stacks up to (\d+)x/is);
  if (!m) return null;
  return {
    kind: 'damagePerStatusStack',
    perStatus: Number(m[1]) / 100,
    maxStacks: Number(m[2]),
    maxStatuses,
    label: `За убийство: +${m[1]}% прямого урона за тип статуса (до ${m[2]} стаков; v1 — до ${maxStatuses} типов статусов)`,
  };
}

function parseCritDamagePerStack(stats) {
  const stat = stats.find((s) => /On Melee Kill:/i.test(s) && /Critical Damage/i.test(s));
  const m = stat?.match(/\+(\d+(?:\.\d+)?)% Critical Damage.*?Stacks up to (\d+)x/is);
  if (!m) return null;
  return {
    kind: 'critDamagePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: Number(m[2]),
    label: `За убийство ближним боем: +${m[1]}% крит. урона за стак (до ${m[2]} стаков)`,
  };
}

function parseConditionOverload(stats) {
  const stat = stats.find((s) => /Melee Damage per Status Type/i.test(s));
  const m = stat?.match(/\+(\d+(?:\.\d+)?)% Melee Damage per Status Type/i);
  if (!m) return null;
  return {
    kind: 'damagePerStatus',
    perStatus: Number(m[1]) / 100,
    maxStatuses: 5,
    label: `За каждый тип статуса на цели: +${m[1]}% урона (v1 — до 5 типов статусов)`,
  };
}

function parseComboStatusChance(stats) {
  const m = stats.join(' ').match(/\+(\d+(?:\.\d+)?)% Status Chance per Combo Multiplier/i);
  if (!m) return null;
  return {
    kind: 'statusChancePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: 12,
    label: `За множитель комбо: +${m[1]}% шанса статуса (0–12×)`,
  };
}

function parseComboCritChance(stats) {
  const m = stats.join(' ').match(/\+(\d+(?:\.\d+)?)% Critical Chance stacks with Combo Multiplier/i);
  if (!m) return null;
  return {
    kind: 'critChancePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: 12,
    label: `За множитель комбо: +${m[1]}% шанса крита (0–12×)`,
  };
}

function parseBerserkerFury(stats) {
  const m = stats.join(' ').match(/\+(\d+(?:\.\d+)?)% Attack Speed.*?Stacks up to (\d+)x/is);
  if (!m) return null;
  return {
    kind: 'fireRatePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: Number(m[2]),
    label: `За убийство ближним боем: +${m[1]}% скорости атаки за стак (до ${m[2]})`,
  };
}

function parseAimCritChance(stats) {
  const m = stats.join(' ').match(/\+(\d+(?:\.\d+)?)% Critical Chance when Aiming/i);
  if (!m) return null;
  return {
    kind: 'critChancePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: 1,
    label: `После попадания в уязвимую точку (при прицеливании): +${m[1]}% шанса крита`,
  };
}

function parseAimCritDamage(stats) {
  const m = stats.join(' ').match(/\+(\d+(?:\.\d+)?)% Critical Damage when Aiming/i);
  if (!m) return null;
  return {
    kind: 'critDamagePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: 1,
    label: `После убийства (при прицеливании): +${m[1]}% крит. урона`,
  };
}

function parseGalvanizedElementalist(stats) {
  const m = stats.join(' ').match(/On Melee Kill:.*?\+(\d+(?:\.\d+)?)% Status Chance.*?Stacks up to (\d+)x/is);
  if (!m) return null;
  return {
    kind: 'statusChancePerStack',
    perStack: Number(m[1]) / 100,
    maxStacks: Number(m[2]),
    label: `За убийство ближним боем: +${m[1]}% шанса статуса за стак (до ${m[2]})`,
  };
}

const CONDITIONAL_MOD_PARSERS = {
  'Primary Mod::Galvanized Chamber': (stats) => parseMultishotPerStack(stats),
  'Primary Mod::Galvanized Aptitude': (stats) => parseDamagePerStatusStack(stats, 5),
  'Shotgun Mod::Galvanized Hell': (stats) => parseMultishotPerStack(stats),
  'Shotgun Mod::Galvanized Savvy': (stats) => parseDamagePerStatusStack(stats, 5),
  'Secondary Mod::Galvanized Diffusion': (stats) => parseMultishotPerStack(stats),
  'Secondary Mod::Galvanized Shot': (stats) => parseDamagePerStatusStack(stats, 5),
  'Melee Mod::Condition Overload': (stats) => parseConditionOverload(stats),
  'Melee Mod::Galvanized Steel': (stats) => parseCritDamagePerStack(stats),
  'Melee Mod::Weeping Wounds': (stats) => parseComboStatusChance(stats),
  'Melee Mod::Blood Rush': (stats) => parseComboCritChance(stats),
  'Melee Mod::Berserker Fury': (stats) => parseBerserkerFury(stats),
  'Primary Mod::Argon Scope': (stats) => parseAimCritChance(stats),
  'Primary Mod::Bladed Rounds': (stats) => parseAimCritDamage(stats),
  'Secondary Mod::Sharpened Bullets': (stats) => parseAimCritDamage(stats),
  'Melee Mod::Galvanized Elementalist': (stats) => parseGalvanizedElementalist(stats),
};

// --- Арканы (курируемый список по классам) -------------------------------------

const CONDITIONAL_ARCANE_NAMES = [
  'Primary Merciless',
  'Primary Deadhead',
  'Primary Dexterity',
  'Primary Frostbite',
  'Primary Blight',
  'Shotgun Vendetta',
  'Longbow Sharpshot',
  'Secondary Merciless',
  'Secondary Deadhead',
  'Secondary Dexterity',
  'Conjunction Voltage',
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

  if (name === 'Shotgun Vendetta') {
    const m = text.match(/\+(\d+(?:\.\d+)?)% Multishot/i);
    if (!m) return null;
    return {
      kind: 'multishotFlat',
      perStack: Number(m[1]) / 100,
      maxStacks: 1,
      label: `При убийстве вблизи: +${m[1]}% мультишота (15 с)`,
    };
  }

  if (name === 'Longbow Sharpshot') {
    const m = text.match(/\+(\d+(?:\.\d+)?)% damage/i);
    if (!m) return null;
    return {
      kind: 'damageFlat',
      perStack: Number(m[1]) / 100,
      maxStacks: 1,
      label: `После попадания в уязвимую точку: +${m[1]}% урона на следующий выстрел`,
    };
  }

  if (name === 'Conjunction Voltage') {
    const m = text.match(/\+(\d+(?:\.\d+)?)% Multishot for .*?Stacks up to (\d+)x/is);
    if (!m) return null;
    return {
      kind: 'multishotPerStack',
      perStack: Number(m[1]) / 100,
      maxStacks: Number(m[2]),
      label: `За статус электричества: +${m[1]}% мультишота за стак (до ${m[2]} стаков)`,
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

  // --- Weapons: основное (все типы), вторичное, ближний бой ---------------------
  const slotOrder = ['primary', 'secondary', 'melee'];
  const weapons = [];
  const seenWeaponIds = new Set();
  // В WFCD у Lanka fireRate = 0 (заряжаемое оружие); по вики заряд 0.33 с.
  // Для сравнения билдов это лучше, чем отсутствие оружия в калькуляторе.
  const FIRE_RATE_FALLBACK = { Lanka: 1 / 0.33 };
  const weaponSources = [
    { file: 'Primary.json', slot: 'primary', types: ['Rifle', 'Shotgun', 'Sniper', 'Launcher', 'Bow', 'Pistol'] },
    { file: 'Secondary.json', slot: 'secondary', types: ['Pistol', 'Dual Pistols', 'Throwing'] },
    // В Melee.json часть клинков (Paracesis, Prova, Prisma Skana, Venato и др.)
    // ошибочно помечена типом «Rifle» — берём их как ближний бой.
    { file: 'Melee.json', slot: 'melee', types: ['Melee', 'Rifle'] },
  ];

  for (const source of weaponSources) {
    for (const w of raw[source.file] || []) {
      if (!w.uniqueName || !w.name) continue;
      if (!source.types.includes(w.type)) continue;
      if (seenWeaponIds.has(w.uniqueName)) continue;
      const baseFireRate = Number(w.fireRate) > 0 ? Number(w.fireRate) : FIRE_RATE_FALLBACK[w.name] || 0;
      if (!(baseFireRate > 0) || !(Number(w.totalDamage) > 0)) continue;

      let slot = source.slot;
      let modPool = 'primary';
      if (source.file === 'Primary.json') {
        if (w.type === 'Pistol') {
          // Sirocco лежит в Primary.json, но по механике это пистолет.
          slot = 'secondary';
          modPool = 'secondary';
        } else if (w.type === 'Shotgun') {
          modPool = 'shotgun';
        } else {
          modPool = 'primary';
        }
      } else if (source.file === 'Secondary.json') {
        slot = 'secondary';
        modPool = 'secondary';
      } else {
        slot = 'melee';
        modPool = 'melee';
      }

      seenWeaponIds.add(w.uniqueName);
      const damage = {};
      for (const k of DAMAGE_KEYS) {
        const v = Number(w.damage?.[k]);
        if (Number.isFinite(v) && v > 0) damage[k] = round(v, 2);
      }
      const isMelee = slot === 'melee';
      const magazine = !isMelee && w.magazineSize != null && Number(w.magazineSize) > 0 ? Math.round(Number(w.magazineSize)) : null;
      const reload = !isMelee && w.reloadTime != null && Number.isFinite(Number(w.reloadTime)) ? round(Number(w.reloadTime), 2) : null;

      weapons.push({
        id: w.uniqueName,
        name: w.name,
        nameRu: ruName(w.uniqueName) || w.name,
        image: w.imageName ? `${CDN_IMG}${encodeURIComponent(w.imageName)}` : null,
        polarities: Array.isArray(w.polarities) ? w.polarities.filter(Boolean) : [],
        exilusPolarity: w.exilusPolarity || null,
        masteryReq: w.masteryReq ?? null,
        trigger: w.trigger || null,
        slot,
        modPool,
        type: source.file === 'Melee.json' ? 'Melee' : w.type || null,
        damage,
        totalDamage: round(Number(w.totalDamage), 2),
        critChance: round(Number(w.criticalChance || 0), 4),
        critMult: round(Number(w.criticalMultiplier || 1), 3),
        statusChance: round(Number(w.procChance || 0), 4),
        fireRate: round(baseFireRate, 3),
        magazine,
        reload,
        multishot: isMelee ? 1 : round(Number(w.multishot || 1), 3),
      });
    }
  }
  weapons.sort((a, b) => slotOrder.indexOf(a.slot) - slotOrder.indexOf(b.slot) || a.nameRu.localeCompare(b.nameRu, 'ru'));

  // --- Моды: разбираем общие моды всех классов ----------------------------------
  const modCandidates = [];
  const unmodeledNames = new Set();
  for (const m of raw['Mods.json'] || []) {
    if (!m.uniqueName || !m.name) continue;
    if (!isCalculatorMod(m)) continue;
    const stats = maxRankStats(m);
    if (!stats.length) continue;
    const key = `${m.type}::${m.name}`;
    const conditionalParser = CONDITIONAL_MOD_PARSERS[key];
    let conditional = null;
    if (conditionalParser) {
      conditional = conditionalParser(stats);
      if (!conditional) console.warn(`[calc] cannot parse conditional mod ${key}`);
    }
    let effects = {};
    const unmodeled = [];
    for (const line of stats) {
      // Строки, которые покрывает условный парсер, не считаем неучтёнными.
      if (
        conditional &&
        (/^On /i.test(line) ||
          /per Status Type/i.test(line) ||
          /per Combo Multiplier/i.test(line) ||
          /stacks with Combo Multiplier/i.test(line) ||
          /when Aiming/i.test(line) ||
          /Stacks up to \d+x/i.test(line))
      ) {
        continue;
      }
      const parsed = parseModStatLine(line);
      if (parsed?.effect) {
        mergeEffect(effects, parsed.effect);
      } else if (parsed?.ignore) {
        // ok
      } else {
        unmodeled.push(line);
      }
    }
    const modeled = Boolean(conditional) || hasModeledEffect(effects);
    if (unmodeled.length && modeled) unmodeledNames.add(m.name);
    const maxRank = m.fusionLimit ?? Math.max(0, (m.levelStats?.length || 1) - 1);
    modCandidates.push({
      id: m.uniqueName,
      name: m.name,
      nameRu: ruName(m.uniqueName) || m.name,
      modType: m.type,
      compat: m.compatName || '',
      rarity: m.rarity || null,
      polarity: m.polarity || null,
      drain: m.baseDrain ?? null,
      maxDrain: (Number(m.baseDrain) || 0) + maxRank,
      image: m.imageName ? `${CDN_IMG}${encodeURIComponent(m.imageName)}` : null,
      maxRank,
      stats,
      effects: compactEffects(effects),
      conditional,
      modeled,
      // Cannonade фиксирует скорострельность на базовой (см. engine.ts).
      ...(/^Semi-(Rifle|Shotgun|Pistol) Cannonade$/i.test(m.name) ? { locksFireRate: true } : {}),
      ...(unmodeled.length ? { unmodeled } : {}),
    });
  }

  // Deduplicate same-name mods within a class (keep the canonical/strongest variant).
  const power = (mod) => {
    const e = mod.effects;
    return (
      Math.abs(e.damage || 0) * 100 +
      Math.abs(e.multishot || 0) * 100 +
      Math.abs(e.critChance || 0) * 100 +
      Math.abs(e.critDamage || 0) * 80 +
      Math.abs(e.fireRate || 0) * 60 +
      Math.abs(e.statusChance || 0) * 80 +
      Math.abs(e.statusDuration || 0) * 60 +
      Math.abs(e.statusDamage || 0) * 70 +
      Math.abs(e.magazine || 0) * 40 +
      Math.abs(e.reload || 0) * 30 +
      Math.abs(e.forcedSlashOnCrit || 0) * 200 +
      Math.abs(e.forcedSlashFromImpact || 0) * 100 +
      Object.values(e.element || {}).reduce((a, b) => a + Math.abs(b) * 100, 0) +
      Object.values(e.physical || {}).reduce((a, b) => a + Math.abs(b) * 100, 0) +
      Object.values(e.faction || {}).reduce((a, b) => a + Math.abs(b) * 100, 0) +
      Object.values(e.statusStacks || {}).reduce((a, b) => a + Math.abs(b) * 20, 0)
    );
  };
  const bestByName = new Map();
  for (const mod of modCandidates) {
    const key = `${mod.modType}::${mod.name}`;
    const prev = bestByName.get(key);
    if (!prev) {
      bestByName.set(key, mod);
      continue;
    }
    const rankDiff = modVariantRank(mod) - modVariantRank(prev);
    if (rankDiff > 0 || (rankDiff === 0 && power(mod) > power(prev))) bestByName.set(key, mod);
  }
  const mods = [...bestByName.values()];
  mods.sort((a, b) => a.modType.localeCompare(b.modType) || a.nameRu.localeCompare(b.nameRu, 'ru'));

  // --- Арканы --------------------------------------------------------------------
  const arcanes = [];
  for (const a of raw['Arcanes.json'] || []) {
    if (!CONDITIONAL_ARCANE_NAMES.includes(a.name)) continue;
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
      arcaneType: a.type,
      rarity: a.rarity || null,
      maxRank: a.fusionLimit ?? Math.max(0, (a.levelStats?.length || 1) - 1),
      stats,
      conditional,
    });
  }
  arcanes.sort((a, b) => a.arcaneType.localeCompare(b.arcaneType) || a.nameRu.localeCompare(b.nameRu, 'ru'));

  const unsupportedNames = [...unmodeledNames].sort();

  return {
    generatedAt: new Date().toISOString(),
    weapons,
    mods,
    arcanes,
    unsupportedConditionalMods: unsupportedNames,
    limits: [
      'Охват: основное оружие (винтовки, дробовики, луки, снайперские винтовки, ракетницы), вторичное оружие и ближний бой. Арчвинг, оружие стражей и моды для оружия, которого нет в калькуляторе, не включены. В список входят общие и оружейно-специфичные моды (Syndicate / Amalgam / Set / Nightwave и т.п.); совместимость определяется по классу, подклассу и семейству оружия (Prime / Wraith / Vandal / Rakta и другие варианты считаются семейством базы). В данных также присутствуют моды Conclave (PvP).',
      'Доступны все совместимые моды максимального ранга. Часть эффектов (условные проки, хедшоты, конверсия урона, тяжёлые атаки и т.п.) не влияет на расчёт DPS — такие моды помечены в списке выбора и учитываются во вместимости и Forma.',
      'Cannonade (Semi-Rifle / Semi-Shotgun / Semi-Pistol) доступны только оружию с триггером Semi и фиксируют скорострельность на базовой: моды скорости стрельбы в расчёте не действуют. Остальные ограничения совместимости (например, отдельные исключения для Incarnon-оружия) не воспроизводятся.',
      'Статус: считаются шанс статуса (включая мультишот и Tau-уязвимость), ожидаемые проков за выстрел и в секунду, длительность и статусный урон. Учтены DoT (Slash, Heat, Toxin, Electricity, Gas, Blast), гарантированные Slash-проки (Hunter Munitions, Internal Bleeding / Hemorrhage), Viral, Corrosive, Heat, Cold, Puncture и Tau. Impact, Magnetic, Radiation и Void показаны, но не меняют DPS в этой модели (щиты и Overguard не учитываются).',
      'Эффекты статуса считаются в устойчивом бою по одной цели: ожидаемые стаки = проков/с × длительность (с ограничением максимума), значения дробные. Corrosive и Heat снижают броню, Viral умножает урон (в модели весь урон идёт по здоровью), Puncture/Cold меняют крит. Броня цели: DR = 90% × √(броня / 2700); щиты, Overguard и иммунитет к статусам не моделируются. Статусный урон учитывает крит, фракционный бонус (двойное применение), броню (кроме Slash) и Viral; типовые фракционные множители для DoT не применяются.',
      'Условные моды: Galvanized Chamber / Aptitude / Hell / Savvy / Diffusion / Shot, Condition Overload, Galvanized Steel, Weeping Wounds, Blood Rush, Berserker Fury, Argon Scope, Bladed Rounds, Sharpened Bullets, Galvanized Elementalist. Для комбо-модов множитель комбо задаётся стаками 0–12 (0 — без комбо). Арканы: Primary Merciless / Deadhead / Dexterity / Frostbite / Blight, Secondary Merciless / Deadhead / Dexterity, Conjunction Voltage, Shotgun Vendetta, Longbow Sharpshot.',
      'Не моделируются: способности, ривены, инкарнон-формы, Alt-fire/AoE, хедшоты/weak point, разброс, пробитие, комбо-множитель и стойки ближнего боя, тяжёлые атаки, арканы ближнего боя, конверсия урона, новые комбинированные типы Bind / Marrow / Rend (Tau-урон и Tau-статус учитываются отдельно).',
      'Дробовики: урон и шанс статуса считаются по базовым pellet-значениям, мультишот — число дробин. Луки/заряжаемое оружие и оружие без магазина/перезарядки считаются по упрощённой модели темпа. Магазин и перезарядка учитывают моды. В исходных данных 12 клинков ошибочно помечены типом Rifle — они отнесены к ближнему бою; у Lanka fireRate = 0 заменён на 1/0,33 с по вики.',
      'Средний урон с учётом критов считается по формуле 1 + шанс крита × (множитель − 1); тиры критов не отображаются. Числа — теоретическая оценка для сравнения билдов, а не точная симуляция боя.',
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
// Прайм Хранилище
// ---------------------------------------------------------------------------
// Состав сверен с таблицей «The Vault» на WARFRAME Wiki (Prime_Vault, 29.12.2026).
// WFCD-флаг vaulted не сбрасывается при постоянной разблокировке (Prime Legends),
// поэтому бывшие в Хранилище и основательские Prime-предметы исключаем явно.
// Оружейные стражи идут в комплекте со своим стражем: Deconstructor Prime — с
// Helios Prime (в Хранилище), Sweeper Prime — с Carrier Prime (Легенды Прайм).

const VAULT_CATEGORIES = ['warframes', 'primary', 'secondary', 'melee', 'companions', 'archwing'];

const VAULT_GROUPS = [
  { slug: 'warframes', label: 'Варфреймы' },
  { slug: 'primary', label: 'Основное оружие' },
  { slug: 'secondary', label: 'Вторичное оружие' },
  { slug: 'melee', label: 'Ближний бой' },
  { slug: 'companions', label: 'Компаньоны и стражи' },
  { slug: 'archwing', label: 'Арчвинг' },
];

const VAULT_SOURCE_FILES = [
  'Warframes.json',
  'Primary.json',
  'Secondary.json',
  'Melee.json',
  'Arch-Gun.json',
  'Arch-Melee.json',
  'Archwing.json',
  'Sentinels.json',
  'SentinelWeapons.json',
  'Pets.json',
];

const PRIME_VAULT_FORMERLY = new Set([
  'Ash Prime', 'Ember Prime', 'Frost Prime', 'Loki Prime', 'Mag Prime', 'Mesa Prime',
  'Nova Prime', 'Nyx Prime', 'Rhino Prime', 'Valkyr Prime', 'Volt Prime',
  'Akjagara Prime', 'Ankyros Prime', 'Bo Prime', 'Boar Prime', 'Boltor Prime',
  'Cernos Prime', 'Hikou Prime', 'Dakra Prime', 'Glaive Prime', 'Latron Prime',
  'Reaper Prime', 'Redeemer Prime', 'Scindo Prime', 'Sicarus Prime', 'Soma Prime',
  'Vasto Prime', 'Vectis Prime', 'Venka Prime', 'Carrier Prime', 'Wyrm Prime', 'Odonata Prime',
]);

const PRIME_LEGENDS = new Set([
  'Ash Prime', 'Ember Prime', 'Frost Prime', 'Loki Prime', 'Mag Prime', 'Mesa Prime',
  'Nova Prime', 'Nyx Prime', 'Rhino Prime', 'Volt Prime',
  'Akjagara Prime', 'Hikou Prime', 'Sicarus Prime', 'Vasto Prime',
  'Ankyros Prime', 'Bo Prime', 'Dakra Prime', 'Glaive Prime', 'Reaper Prime',
  'Redeemer Prime', 'Scindo Prime', 'Boar Prime', 'Boltor Prime', 'Latron Prime',
  'Soma Prime', 'Vectis Prime', 'Carrier Prime', 'Wyrm Prime', 'Odonata Prime',
]);

const FOUNDER_PRIMES = new Set(['Excalibur Prime', 'Lato Prime', 'Skana Prime']);
const VAULT_EXTRA_INCLUDE = new Set(['Deconstructor Prime']);
const VAULT_EXTRA_FORMER = new Map([['Sweeper Prime', 'Идёт в комплекте с Carrier Prime']]);
const VAULT_NOTES = {
  'Deconstructor Prime': 'Идёт в комплекте с Helios Prime',
};

// Снимок ротации Прайм-Возрождения на дату сборки (таблица Prime Vault).
// В браузере список обновляется с warframestat.us/vaultTrader.
const PRIME_RESURGENCE_SNAPSHOT = [
  'Ballistica Prime',
  'Epitaph Prime',
  'Hydroid Prime',
  'Nami Skyla Prime',
  'Nautilus Prime',
  'Sevagoth Prime',
];

// Ошейник Каваса есть в Хранилище, но не попадает в категории предметов WFCD.
const PRIME_VAULT_MANUAL = [
  {
    id: 'manual:kavasa-prime-kubrow-collar',
    name: 'Kavasa Prime Kubrow Collar',
    nameRu: 'Ошейник кубрау: Каваса Прайм',
    cat: 'companions',
    type: 'Kubrow Attachment',
    image: 'https://cdn.warframestat.us/img/KubrowCollarPrimeA.png',
    masteryReq: null,
    marketSlug: null,
    wikiUrl: 'https://wiki.warframe.com/w/Kavasa_Prime_Collar',
    manual: true,
    descriptionRu:
      'Ошейник, использовавшийся в честь особо преданных кубрау в эпоху Орокин. Отдельной карточки в поиске по предметам пока нет.',
  },
];

/** Имя локальной миниатюры Хранилища по URL изображения WFCD. */
function vaultIconName(image) {
  const base = String(image || '').split('/').pop() || '';
  const stem = base.replace(/\.[a-z0-9]+$/i, '');
  return stem ? `${stem}.webp` : null;
}

function computeVaultSets(raw) {
  const current = new Set();
  const former = new Set();
  for (const file of VAULT_SOURCE_FILES) {
    for (const item of raw[file] || []) {
      if (!item?.name) continue;
      if (PRIME_VAULT_FORMERLY.has(item.name) || VAULT_EXTRA_FORMER.has(item.name)) {
        former.add(item.name);
        continue;
      }
      if (item.vaulted && !FOUNDER_PRIMES.has(item.name)) current.add(item.name);
    }
  }
  for (const name of VAULT_EXTRA_INCLUDE) current.add(name);
  for (const name of FOUNDER_PRIMES) current.delete(name);
  return { current, former, primeLegend: PRIME_LEGENDS };
}

/** Приводит WFCD-флаг vaulted к актуальному статусу Прайм Хранилища. */
function applyVaultStatus(detail, sets) {
  if (!VAULT_CATEGORIES.includes(detail.cat) || !detail.isPrime) return;
  const name = detail.name;
  if (sets.current.has(name)) {
    detail.vaulted = true;
  } else if (sets.former.has(name) || FOUNDER_PRIMES.has(name)) {
    detail.vaulted = false;
  }
  if (sets.former.has(name)) {
    detail.formerVaulted = true;
    if (sets.primeLegend.has(name)) detail.primeLegend = true;
  }
  if (VAULT_EXTRA_FORMER.has(name)) {
    detail.vaulted = false;
    detail.formerVaulted = true;
    detail.primeLegend = true;
  }
}

function buildVault(allDetails, buildDate) {
  const items = [];
  for (const d of allDetails) {
    if (!d.vaulted || !VAULT_CATEGORIES.includes(d.cat)) continue;
    items.push({
      id: d.id,
      name: d.name,
      nameRu: d.nameRu,
      cat: d.cat,
      type: d.type || null,
      image: d.image || null,
      masteryReq: d.masteryReq ?? null,
      marketSlug: d.marketSlug || null,
      wikiUrl: d.wikiUrl || null,
      ...(VAULT_NOTES[d.name] ? { note: VAULT_NOTES[d.name] } : {}),
    });
  }
  for (const manual of PRIME_VAULT_MANUAL) items.push({ ...manual });
  for (const item of items) item.icon = vaultIconName(item.image);
  items.sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));

  const groups = VAULT_GROUPS.map((g) => ({
    ...g,
    count: items.filter((i) => i.cat === g.slug).length,
  })).filter((g) => g.count > 0);

  const formerly = allDetails
    .filter((d) => d.formerVaulted && VAULT_CATEGORIES.includes(d.cat))
    .map((d) => ({
      id: d.id,
      name: d.name,
      nameRu: d.nameRu,
      cat: d.cat,
      type: d.type || null,
      primeLegend: d.primeLegend === true,
      ...(VAULT_EXTRA_FORMER.has(d.name) ? { note: VAULT_EXTRA_FORMER.get(d.name) } : {}),
    }))
    .sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));

  return {
    generatedAt: new Date().toISOString(),
    sourceDate: buildDate,
    source: 'WARFRAME Wiki (Prime Vault) + WFCD/warframe-items',
    sourceUrl: 'https://wiki.warframe.com/w/Prime_Vault',
    items,
    groups,
    resurgence: {
      names: PRIME_RESURGENCE_SNAPSHOT,
      character: 'Вария',
      location: 'Базар Мару (Марс)',
      expiry: null,
      asOf: buildDate,
    },
    formerly,
    notes: [
      'Прайм Хранилище — архив Prime-предметов, убранных из таблиц дропа. Часть из них возвращается в Прайм-Возрождении, часть навсегда разблокирована программой «Легенды Прайм» (с 9 декабря 2026).',
      'Состав Хранилища сверен с таблицей «The Vault» на WARFRAME Wiki. В список включены Deconstructor Prime (идёт в комплекте с Helios Prime) и ошейник Каваса; бывшие в Хранилище и основательские Prime-предметы сюда не входят.',
      'Ротация Прайм-Возрождения обновляется с warframestat.us при открытии вкладки; если API недоступен, показывается снимок на дату сборки.',
    ],
  };
}

// ---------------------------------------------------------------------------
// Бестиарий врагов
// ---------------------------------------------------------------------------

/**
 * Фракции врагов. Section в Module:Codex/data и type/путь WFCD сводятся
 * к этим ключам; порядок задаёт порядок групп в интерфейсе.
 */
const BESTIARY_FACTIONS = [
  { id: 'grineer', label: 'Гринир' },
  { id: 'corpus', label: 'Корпус' },
  { id: 'infested', label: 'Заражённые' },
  { id: 'orokin', label: 'Орокин' },
  { id: 'sentient', label: 'Сентанты' },
  { id: 'stalker', label: 'Сталкер' },
  { id: 'narmer', label: 'Нармер' },
  { id: 'murmur', label: 'Мурмур' },
  { id: 'scaldra', label: 'Скальдра' },
  { id: 'techrot', label: 'Техрот' },
  { id: 'anarchs', label: 'Анархисты' },
  { id: 'fornax', label: 'Форнакс' },
  { id: 'sump', label: 'Сампа Дазанна' },
  { id: 'neutral', label: 'Нейтральные' },
  { id: 'other', label: 'Прочие' },
];
const BESTIARY_FACTION_ORDER = new Map(BESTIARY_FACTIONS.map((f, i) => [f.id, i]));

function decodeEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function normalizeEnemyKey(value) {
  return decodeEntities(stripMarkup(value)).toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
}

function enemySlug(name, used) {
  const base = decodeEntities(name)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'enemy';
  let slug = base;
  let n = 2;
  while (used.has(slug)) slug = `${base}-${n++}`;
  used.add(slug);
  return slug;
}

function bestiaryFactionFromSection(section) {
  const s = decodeEntities(section).trim().toLowerCase();
  const map = {
    grineer: 'grineer',
    corpus: 'corpus',
    infestation: 'infested',
    unaffiliated: 'neutral',
    other: 'other',
    orokin: 'orokin',
    sentient: 'sentient',
    stalker: 'stalker',
    narmer: 'narmer',
    'the murmur': 'murmur',
    'fornax drowners': 'fornax',
    anarchs: 'anarchs',
    anarch: 'anarchs',
    'sump dazannah': 'sump',
    scaldra: 'scaldra',
    techrot: 'techrot',
  };
  return map[s] || 'other';
}

function bestiaryFallbackFaction(enemy) {
  const p = String(enemy.uniqueName || '').toLowerCase();
  const t = String(enemy.type || '').toLowerCase();
  if (p.includes('/enemies/grineer/') || p.includes('/enemies/grineerchampions/') || p.includes('/enemies/water/') || t === 'grineer') return 'grineer';
  if (p.includes('/enemies/corpus/') || p.includes('/enemies/corpuschampions/') || p.includes('/enemies/capturetargets/') || t === 'corpus') return 'corpus';
  if (p.includes('/enemies/infested/') || t === 'infestation') return 'infested';
  if (p.includes('/enemies/orokin/') || t === 'orokin') return 'orokin';
  if (p.includes('/enemies/sentients/') || t === 'sentient') return 'sentient';
  if (p.includes('/enemies/stalker/') || p.includes('/acolytes/') || t === 'stalker') return 'stalker';
  if (t === 'neutral' || t === 'predator' || t === 'prey' || t === 'warframe' || p.includes('/neutralcreatures/')) return 'neutral';
  if (t === 'tenno' || p.includes('/tennoreplicants/')) return 'other';
  if (p.includes('/enemies/spacebattles/')) {
    if (t === 'orbiter') return 'corpus';
    if (t === 'grineer') return 'grineer';
    if (t === 'corpus') return 'corpus';
  }
  return 'other';
}

/** Разбирает таблицу Enemy из Module:Codex/data, оставляя базовые (не Eximus) типы. */
function parseWikiEnemyRoster(text) {
  const roster = new Map();
  if (!text) return roster;
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((line) => /^    Enemy = \{/.test(line));
  if (start < 0) return roster;
  const end = lines.findIndex((line, i) => i > start && /^    [A-Za-z]+ = \{/.test(line));
  const chunk = lines.slice(start, end > start ? end : lines.length).join('\n');
  const re = /\["((?:[^"\\]|\\.)*)"\]\s*=\s*\{([^}]*)\}/g;
  let match;
  while ((match = re.exec(chunk))) {
    const body = match[2];
    const rawName = (body.match(/Name\s*=\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || match[1];
    const name = decodeEntities(rawName.replace(/\\"/g, '"')).trim();
    if (!name || /\beximus\b/i.test(name)) continue;
    const key = normalizeEnemyKey(name);
    if (!key || roster.has(key)) continue;
    const image = (body.match(/Image\s*=\s*"([^"]+)"/) || [])[1] || null;
    const section = (body.match(/Section\s*=\s*"([^"]+)"/) || [])[1] || '';
    roster.set(key, { name, image, faction: bestiaryFactionFromSection(section) });
  }
  return roster;
}

function pickPreferredWfcdEnemy(entries) {
  return entries
    .slice()
    .sort((a, b) => {
      const leader = (e) => (/Leader|BossAvatar|Eximus/i.test(e.uniqueName || '') ? 10 : 0);
      const drops = (e) => ((e.drops || []).length ? 0 : 1);
      return leader(a) - leader(b) || drops(a) - drops(b) || String(a.uniqueName).localeCompare(String(b.uniqueName));
    })[0];
}

/** Названия чертежей в WFCD иногда дублируются («Cronus Blueprint Cronus Blueprint»). */
function cleanDropLocation(value) {
  let name = decodeEntities(stripMarkup(value)).replace(/\s+/g, ' ').trim();
  if (name.length > 8 && name.length % 2 === 0) {
    const half = name.slice(0, name.length / 2).trim();
    if (half && name.slice(name.length / 2).trim() === half) name = half;
  }
  return name;
}

function wfcdPercent(chance) {
  const n = Number(chance);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return round(n <= 1 ? n * 100 : n, 2);
}

/** Моды и чертежи из Enemy.json: только реальные предметы, без ссылок-таблиц и Endo. */
function collectWfcdEnemyDrops(entries) {
  const mods = new Map();
  const blueprints = new Map();
  for (const enemy of entries) {
    for (const drop of enemy.drops || []) {
      const location = cleanDropLocation(drop.location || '');
      if (!location) continue;
      const chance = wfcdPercent(drop.chance);
      if (chance <= 0) continue;
      if (drop.type === 'Mod Locations') {
        if (/^\d+\s+Endo$/i.test(location)) continue;
        const prev = mods.get(location);
        if (!prev || chance > prev.chance) {
          mods.set(location, { name: location, rarity: drop.rarity || null, chance });
        }
      } else if (drop.type === 'Blueprint Locations') {
        const prev = blueprints.get(location);
        if (!prev || chance > prev.chance) {
          blueprints.set(location, { name: location, rarity: drop.rarity || null, chance });
        }
      }
    }
  }
  const sortDrops = (map) =>
    [...map.values()].sort((a, b) => b.chance - a.chance || a.name.localeCompare(b.name));
  return { modDrops: sortDrops(mods), blueprintDrops: sortDrops(blueprints) };
}

/** Ресурсы, которые по all.slim.json выпадают с конкретных врагов. */
function buildEnemyResourceDrops(slim, rosterKeys, resourcesByLowerName) {
  const byEnemy = new Map();
  for (const row of slim || []) {
    const rawItem = decodeEntities(stripMarkup(row.item || '')).trim();
    const amountMatch = rawItem.match(/^(\d+)\s*X\s*(.+)$/i) || rawItem.match(/^(\d+)\s+(.+)$/);
    const amount = amountMatch ? Number(amountMatch[1]) : 1;
    const itemName = (amountMatch ? amountMatch[2] : rawItem).trim();
    const resource = resourcesByLowerName.get(itemName.toLowerCase());
    if (!resource) continue;
    const enemyKey = normalizeEnemyKey(row.place || '');
    if (!rosterKeys.has(enemyKey)) continue;
    const chance = Number(row.chance);
    if (!Number.isFinite(chance) || chance <= 0) continue;
    const enemyMap = byEnemy.get(enemyKey) || new Map();
    const prev = enemyMap.get(resource.id);
    const next = {
      id: resource.id,
      name: resource.name,
      nameRu: resource.nameRu || resource.name,
      chance: round(chance, 2),
      ...(amount > 1 ? { amount } : {}),
    };
    if (!prev || next.chance > prev.chance) enemyMap.set(resource.id, next);
    byEnemy.set(enemyKey, enemyMap);
  }
  return byEnemy;
}

function buildBestiary({ enemyWikiText, enemies, slim, resources, iconManifest }) {
  const wfcdGroups = new Map();
  for (const enemy of enemies || []) {
    if (!enemy?.name) continue;
    const key = normalizeEnemyKey(enemy.name);
    if (!key) continue;
    const arr = wfcdGroups.get(key) || [];
    arr.push(enemy);
    wfcdGroups.set(key, arr);
  }
  const roster = parseWikiEnemyRoster(enemyWikiText);
  for (const [key, entries] of wfcdGroups) {
    if (roster.has(key)) continue;
    const e = pickPreferredWfcdEnemy(entries);
    roster.set(key, { name: e.name, image: null, faction: bestiaryFallbackFaction(e) });
  }
  const resourcesByLowerName = new Map(resources.map((r) => [r.name.toLowerCase(), r]));
  const resourceDropsByEnemy = buildEnemyResourceDrops(slim, new Set(roster.keys()), resourcesByLowerName);

  const usedSlugs = new Set();
  const enemiesOut = [];
  for (const [key, item] of roster) {
    const entries = wfcdGroups.get(key) || [];
    const base = entries.length ? pickPreferredWfcdEnemy(entries) : null;
    const drops = collectWfcdEnemyDrops(entries);
    const description = entries.map((e) => decodeEntities(stripMarkup(e.description || ''))).find(Boolean) || '';
    const resourceDrops = [...(resourceDropsByEnemy.get(key)?.values() || [])].sort(
      (a, b) => b.chance - a.chance || a.nameRu.localeCompare(b.nameRu, 'ru'),
    );
    const hasStats = Boolean(base);
    enemiesOut.push({
      id: enemySlug(item.name, usedSlugs),
      name: item.name,
      faction: item.faction,
      ...(item.image ? { image: item.image } : {}),
      ...(item.image && iconManifest[item.image] ? { localIcon: iconManifest[item.image] } : {}),
      ...(description ? { description } : {}),
      ...(hasStats
        ? {
            health: Number.isFinite(Number(base.health)) ? Number(base.health) : null,
            shield: Number.isFinite(Number(base.shield)) ? Number(base.shield) : null,
            armor: Number.isFinite(Number(base.armor)) ? Number(base.armor) : null,
          }
        : { health: null, shield: null, armor: null }),
      ...(drops.modDrops.length ? { modDrops: drops.modDrops } : {}),
      ...(drops.blueprintDrops.length ? { blueprintDrops: drops.blueprintDrops } : {}),
      resourceDrops,
    });
  }
  enemiesOut.sort(
    (a, b) =>
      (BESTIARY_FACTION_ORDER.get(a.faction) ?? 99) - (BESTIARY_FACTION_ORDER.get(b.faction) ?? 99) ||
      a.name.localeCompare(b.name, 'en'),
  );

  const factions = BESTIARY_FACTIONS.map((f) => ({
    id: f.id,
    label: f.label,
    count: enemiesOut.filter((e) => e.faction === f.id).length,
  })).filter((f) => f.count > 0);
  const factionLabel = new Map(factions.map((f) => [f.id, f.label]));
  const resourceEnemyRefs = new Map();
  for (const enemy of enemiesOut) {
    for (const drop of enemy.resourceDrops) {
      const refs = resourceEnemyRefs.get(drop.id) || [];
      refs.push({
        id: enemy.id,
        name: enemy.name,
        faction: enemy.faction,
        factionLabel: factionLabel.get(enemy.faction) || '',
        chance: drop.chance,
        ...(drop.amount ? { amount: drop.amount } : {}),
      });
      resourceEnemyRefs.set(drop.id, refs);
    }
  }
  for (const refs of resourceEnemyRefs.values()) {
    refs.sort((a, b) => b.chance - a.chance || a.name.localeCompare(b.name));
  }
  const enemiesWithResources = enemiesOut.filter((e) => e.resourceDrops.length > 0).length;
  const data = {
    generatedAt: new Date().toISOString(),
    total: enemiesOut.length,
    summary: {
      enemies: enemiesOut.length,
      factions: factions.length,
      enemiesWithResources,
      resourcesWithEnemies: resourceEnemyRefs.size,
      resourcesTotal: resources.length,
    },
    factions,
    enemies: enemiesOut,
    sources: [
      { label: 'WFCD/warframe-items — Enemy.json', url: 'https://github.com/WFCD/warframe-items' },
      { label: 'WFCD/warframe-drop-data — all.slim.json', url: 'https://github.com/WFCD/warframe-drop-data' },
      { label: 'WARFRAME Wiki — Module:Codex/data', url: 'https://wiki.warframe.com/w/Module:Codex/data' },
    ],
    notes: [
      'Базовые типы врагов из Кодекса; Eximus-версии не включены.',
      'Характеристики — базовые значения WFCD (зависят от уровня в игре). Для части новых врагов их нет в источнике.',
      'Имена врагов — на английском, как в игровых данных WFCD.',
      'Привязка ресурсов к конкретным врагам есть только у части ресурсов; у остальных в официальных таблицах указаны локации или контейнеры.',
    ],
  };
  return { data, resourceEnemyRefs };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('Сборка датасета PrimeWiki');
  await ensureDir(DATA_DIR);
  await ensureDir(ITEMS_DIR);

  const { raw, components, slim, nameMaps, ruFull, exportRecipes, enemies, enemyWikiText } = await loadSources();
  const componentsMap = new Map(components.map((c) => [c.uniqueName, c]));
  // Рецепты ссылаются не только на детали из Components.json, но и на обычные ресурсы
  // (например, Orokin Cell). Добавляем их в каталог, чтобы рецепт был полным.
  for (const file of Object.keys(raw)) {
    for (const item of raw[file] || []) {
      if (item?.uniqueName && !componentsMap.has(item.uniqueName)) componentsMap.set(item.uniqueName, item);
    }
  }
  const dropIndex = buildDropIndex(slim);
  const vaultSets = computeVaultSets(raw);
  const rawByUid = new Map();
  for (const file of Object.keys(raw)) {
    for (const it of raw[file] || []) if (it?.uniqueName && !rawByUid.has(it.uniqueName)) rawByUid.set(it.uniqueName, it);
  }
  for (const comp of components) if (comp?.uniqueName && !rawByUid.has(comp.uniqueName)) rawByUid.set(comp.uniqueName, comp);
  // Ресурсы (в том числе крафтящиеся вроде морфидов) не раскрываем: показываем их
  // как готовые ингредиенты, а кнопка «Развернуть» остаётся у чертежей и компонентов.
  const resourceIds = new Set();
  for (const file of ['Misc.json', 'Resources.json', 'Fish.json']) {
    for (const it of raw[file] || []) if (it?.uniqueName) resourceIds.add(it.uniqueName);
  }
  for (const file of Object.keys(raw)) {
    for (const it of raw[file] || []) {
      if (it?.uniqueName && (it.type === 'Resource' || it.type === 'Misc')) resourceIds.add(it.uniqueName);
    }
  }

  // Ресурсы и материалы из Misc.json, которые встречаются в рецептах (базовые ресурсы,
  // части рыб, самоцветы, адаптеры и т.п.), добавляем в раздел «Ресурсы». Без этого
  // на них нельзя было бы перейти из рецепта и посмотреть источники добычи.
  const categoryFileUids = new Set();
  for (const cat of CATEGORIES) {
    for (const file of cat.files) {
      for (const it of raw[file] || []) if (it?.uniqueName) categoryFileUids.add(it.uniqueName);
    }
  }
  const miscByUid = new Map((raw['Misc.json'] || []).filter((it) => it?.uniqueName).map((it) => [it.uniqueName, it]));
  const extraResourceIds = new Set();
  for (const recipe of Object.values(exportRecipes || {})) {
    if (!recipe || !Array.isArray(recipe.ingredients)) continue;
    for (const ing of recipe.ingredients) {
      const id = ing?.ItemType;
      if (id && miscByUid.has(id) && !categoryFileUids.has(id)) extraResourceIds.add(id);
    }
  }
  const extraResources = [...extraResourceIds]
    .map((id) => miscByUid.get(id))
    .filter(Boolean)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'en'));
  const searchableIds = new Set(categoryFileUids);
  for (const it of extraResources) searchableIds.add(it.uniqueName);
  console.log(`[resources] дополнительно из Misc.json: ${extraResources.length}`);

  const recipeCtx = buildRecipeContext({
    exportRecipes,
    ruFull,
    componentsMap,
    rawByUid,
    resourceIds,
    searchableIds,
  });
  // Источники получения (квесты, заказы, торговцы, Додзё, Маркет) — собираются
  // скриптом scripts/build-acquisition.mjs из официальных патч-ноутов и вики.
  const acquisitionFile = path.join(ROOT, 'scripts', 'data', 'acquisition.json');
  const acquisition = (await exists(acquisitionFile)) ? (await readJson(acquisitionFile))?.items || {} : {};
  // Локальные миниатюры Кодекса (сейчас — иконки ресурсов), чтобы список
  // ресурсов не зависел от доступности CDN и загружался мгновенно.
  const iconManifestFile = path.join(ROOT, 'scripts', 'data', 'codex-icons.json');
  const iconManifest = (await exists(iconManifestFile)) ? (await readJson(iconManifestFile)) || {} : {};
  const bestiaryIconManifestFile = path.join(ROOT, 'scripts', 'data', 'bestiary-icons.json');
  const bestiaryIconManifest = (await exists(bestiaryIconManifestFile)) ? (await readJson(bestiaryIconManifestFile)) || {} : {};
  // Имена врагов нужны ещё при сборке карточек ресурсов: их дропы с мобов
  // выносятся в отдельный блок (см. buildDetail).
  const enemyNameKeys = new Set(parseWikiEnemyRoster(enemyWikiText).keys());
  for (const enemy of enemies || []) {
    if (enemy?.name) enemyNameKeys.add(normalizeEnemyKey(enemy.name));
  }

  const seen = new Set();
  const indexItems = [];
  const allDetails = [];
  const counts = {};
  const buildDate = new Date().toISOString().slice(0, 10);

  for (const cat of CATEGORIES) {
    const details = [];
    let sourceItems = cat.files.flatMap((file) => raw[file] || []);
    if (cat.slug === 'resources') sourceItems = [...sourceItems, ...extraResources];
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

      const detail = buildDetail(item, cat, { ruFull, componentsMap, dropIndex, recipeCtx, enemyNameKeys });
      applyVaultStatus(detail, vaultSets);
      if (acquisition[detail.id]) detail.acquisition = acquisition[detail.id];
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
        image: item.imageName ? `${CDN_IMG}${encodeURIComponent(item.imageName)}` : null,
        ...(iconManifest[item.uniqueName] ? { localIcon: iconManifest[item.uniqueName] } : {}),
        names,
      });
      details.push(detail);
    }
    counts[cat.slug] = details.length;
    allDetails.push(...details);
    await writeJson(path.join(ITEMS_DIR, `${cat.slug}.json`), details);
    console.log(`[category] ${cat.slug}: ${details.length}`);
  }

  await writeJson(path.join(DATA_DIR, 'search-index.json'), { items: indexItems });
  console.log(`[search] ${indexItems.length} items`);

  // Бестиарий и обратные ссылки «ресурс → враги».
  const resourceDetails = allDetails.filter((detail) => detail.cat === 'resources');
  const bestiaryResult = buildBestiary({
    enemyWikiText,
    enemies,
    slim,
    resources: resourceDetails,
    iconManifest: bestiaryIconManifest,
  });
  for (const detail of resourceDetails) {
    const refs = bestiaryResult.resourceEnemyRefs.get(detail.id);
    if (refs?.length) detail.enemyDrops = refs;
  }
  // resources.json уже записан выше — перезаписываем с блоком enemyDrops.
  await writeJson(path.join(ITEMS_DIR, 'resources.json'), resourceDetails);
  await writeJson(path.join(DATA_DIR, 'bestiary.json'), bestiaryResult.data);
  console.log(
    `[bestiary] enemies=${bestiaryResult.data.total}, factions=${bestiaryResult.data.factions.length}, enemiesWithResources=${bestiaryResult.data.summary.enemiesWithResources}, resourcesWithEnemies=${bestiaryResult.data.summary.resourcesWithEnemies}`,
  );

  const vault = buildVault(allDetails, buildDate);
  await writeJson(path.join(DATA_DIR, 'vault.json'), vault);
  console.log(
    `[vault] items=${vault.items.length}, groups=${vault.groups.map((g) => `${g.label}:${g.count}`).join(', ')}, formerly=${vault.formerly.length}`,
  );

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

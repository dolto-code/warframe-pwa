import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_ACQUISITION } from './acquisition-manual.mjs';

const PROJ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(PROJ, '.cache', 'fandom-acq-pages.json');
const API = 'https://warframe.fandom.com/ru/api.php';
const CATS = ['warframes', 'primary', 'secondary', 'melee', 'archwing', 'companions'];
const ALL_CATS = ['warframes', 'primary', 'secondary', 'melee', 'archwing', 'companions', 'mods', 'arcanes', 'resources', 'gear'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};

async function fetchBatch(titles) {
  const body = new URLSearchParams({
    action: 'query', prop: 'revisions', rvslots: 'main', rvprop: 'content',
    titles: titles.join('|'), redirects: '1', format: 'json', formatversion: '2',
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(API, {
        method: 'POST',
        headers: { 'User-Agent': 'PrimeWiki/1.0 (acquisition data)', 'Content-Type': 'application/x-www-form-urlencoded' },
        body, signal: AbortSignal.timeout(45000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const pages = j.query?.pages || [];
      const byTitle = new Map();
      for (const p of pages) {
        const content = p.missing ? null : (p.revisions?.[0]?.slots?.main?.content ?? null);
        byTitle.set(p.title, content);
        cache[p.title] = content;
      }
      const redirects = new Map((j.query?.redirects || []).map((x) => [x.from, x.to]));
      const normalized = new Map((j.query?.normalized || []).map((x) => [x.from, x.to]));
      for (const t of titles) {
        let cur = t;
        for (let i = 0; i < 4; i++) {
          const next = redirects.get(cur) || normalized.get(cur);
          if (!next || next === cur) break;
          cur = next;
        }
        if (byTitle.has(cur)) cache[t] = byTitle.get(cur);
        else if (!(t in cache)) cache[t] = null;
      }
      return true;
    } catch (e) {
      console.error('batch error', e.message, 'attempt', attempt + 1);
      await sleep(1500 * (attempt + 1));
    }
  }
  return false;
}

function cleanWiki(wt, itemName) {
  let s = String(wt || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<ref[^>]*\/>/g, ' ').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/\{\{PAGENAME\}\}/gi, itemName);
  const units = {
    'Кредиты': 'кредитов', 'Платина': 'платины', 'Дукаты': 'дукатов',
    'Очки синдиката': 'очков синдиката', 'Доверие': 'Доверия', 'Эссенция Витус': 'Эссенций Витус',
    'Проклятие Куллерво': 'Проклятий Куллерво', 'Изумрудный Талант': 'Изумрудного Таланта',
    'Багровый Талант': 'Багрового Таланта', 'Активные Кардиомиоциты': 'Активных Кардиомиоцитов',
    'Испорченные Голоключи': 'Испорченных Голоключей', 'Изумрудный/Багровый Талант': 'Изумрудного/Багрового Таланта',
    'Эссенций Витус': 'Эссенций Витус', 'Проклятий Куллерво': 'Проклятий Куллерво',
    'Капилляры Сосуда': 'Капилляров Сосуда', 'Фрагменты Кристалла Белрика': 'Фрагментов Кристалла Белрика',
    'Фрагменты Кристалла Рании': 'Фрагментов Кристалла Рании', 'Проклятия Куллерво': 'Проклятий Куллерво',
    'Изумрудные Таланты': 'Изумрудных Талантов', 'Багровые Таланты': 'Багровых Талантов',
  };
  s = s.replace(/\{\{(?:И|Иконка)\|([^}|]+)(?:\|[^}]*)?\}\}\s*([\d][\d.,]*)/g, (m, unit, num) => units[unit] ? `${num} ${units[unit]}` : `${num} ${unit}`);
  s = s.replace(/([\d][\d.,]*)\s*\{\{(?:И|Иконка)\|([^}|]+)(?:\|[^}]*)?\}\}/g, (m, num, unit) => units[unit] ? `${num} ${units[unit]}` : `${num} ${unit}`);
  s = s.replace(/\{\{Иконка\|([^}|]+)\|([^}|]+)\}\}/g, '$2');
  s = s.replace(/\{\{Иконка\|([^}|]+)\}\}/g, '$1');
  s = s.replace(/\{\{И\|([^}|]+)(?:\|([^}|]+))?\}\}/g, (m, a, b) => b || a);
  for (let i = 0; i < 5; i++) s = s.replace(/\{\{[^{}]*\}\}/g, ' ');
  s = s.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[https?:\/\/[^\s\]]+\s*([^\]]*)\]/g, '$1');
  s = s.replace(/'{2,}/g, '');
  s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  s = s.replace(/\r/g, '');
  s = s.split('\n').map((line) => {
    let l = line.trim();
    if (/^\|-/.test(l) || /^\|\s/.test(l)) return '';
    l = l.replace(/^[:*#]+\s*/, '');
    l = l.replace(/^•\s*/, '');
    return l;
  }).filter(Boolean).join('\n');
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/(\d),(\d{3})\b/g, '$1 $2');
  s = s.replace(/синдиката\s+синдиката/gi, 'синдиката');
  // «25 000. кредитов» / «350, платины» → «25 000 кредитов» / «350 платины».
  const cur = 'кредитов|платины|дукатов|очков синдиката|Доверия|Эссенций Витус|Проклятий Куллерво|Изумрудного Таланта|Багрового Таланта|Активных Кардиомиоцитов|Испорченных Голоключей|Капилляров Сосуда|Фрагментов Кристалла [А-Яа-я]+';
  s = s.replace(new RegExp('(\\d[\\d\\s]*)[.,]\\s+(?=(?:' + cur + '))', 'g'), '$1 ');
  s = s.replace(new RegExp('(' + cur + ')\\s+(?=[А-ЯЁ])', 'g'), '$1. ');
  // «…за 225 платины чертёж…» → «…за 225 платины. Чертёж…»
  s = s.replace(new RegExp('(' + cur + ')\\s+(?=(?:основной\\s+|готовый\\s+)?черт[её]ж)', 'gi'), '$1. ');
  return s;
}

function rawBullets(raw, itemName) {
  // Таблицы шансов внутри раздела получения не нужны — там дублируется дроп.
  let noTables = String(raw || '');
  for (let i = 0; i < 3; i++) noTables = noTables.replace(/\{\|[\s\S]*?\|\}/g, ' ');
  noTables = noTables.replace(/<table[\s\S]*?<\/table>/gi, ' ');
  noTables = noTables.replace(/<gallery[\s\S]*?<\/gallery>/gi, ' ');
  const cleaned = cleanWiki(noTables, itemName);
  // Иногда вики-текст идёт одной строкой с «* » внутри.
  let parts = cleaned.split(/\n+|\s+\*\s+/);
  parts = parts.map((p) => p.replace(/^\*+\s*/, '').replace(/\s+/g, ' ').trim()).filter((p) => {
    if (!p) return false;
    if (/^(Создание\/Авто|Clr|Скины оружия)$/i.test(p)) return false;
    if (/^\|-/.test(p) || /^\|\s/.test(p)) return false;
    if (/px\|link=|\|link=|\[\[|\{\|/.test(p)) return false;
    if (/^\d+(?:[.,]\d+)?%$/.test(p)) return false;
    if (/^[,;:.…]/.test(p)) return false;
    if (/^==/.test(p)) return false;
    if (/^[^.!?]{0,55}=\s*$/.test(p)) return false;
    if (p.length < 3) return false;
    return true;
  });
  return parts;
}

function extractRaw(wt, itemName) {
  if (!wt) return null;
  const fld = wt.match(/\|\s*(?:Получение|Acquisition)\s*=\s*([\s\S]*?)(?=\n\s*\|\s*[А-Яа-яA-Za-z][^=\n]*=|\n\}\})/i);
  if (fld && fld[1].trim()) {
    const b = rawBullets(fld[1], itemName);
    if (b.length) return b;
  }
  const re = /^==\s*([^=\n]+?)\s*==\s*$/gm;
  const marks = []; let m;
  while ((m = re.exec(wt))) marks.push({ title: m[1].trim(), start: m.index, bodyStart: re.lastIndex });
  for (let i = 0; i < marks.length; i++) {
    if (!/^(Приобретение|Получение|Способы получения|Как получить|Добыча|Acquisition)$/i.test(marks[i].title)) continue;
    const body = wt.slice(marks[i].bodyStart, i + 1 < marks.length ? marks[i + 1].start : wt.length);
    const b = rawBullets(body, itemName);
    if (b.length) return b;
  }
  return null;
}

const detailCache = {};

function loadDetails(cat) {
  if (!detailCache[cat]) {
    detailCache[cat] = JSON.parse(fs.readFileSync(path.join(PROJ, 'public', 'data', 'items', `${cat}.json`), 'utf8'));
  }
  return detailCache[cat];
}

const items = [];
for (const cat of CATS) {
  const arr = loadDetails(cat);
  for (const d of arr) if (!d.isPrime || !d.drops.length) items.push({ id: d.id, cat, name: d.name, nameRu: d.nameRu, isPrime: !!d.isPrime, hasDrops: d.drops.length > 0 });
}
console.log('targets', items.length);

function candidateTitles(it, pass) {
  const out = [];
  if (pass === 1) {
    out.push(it.nameRu);
    if (it.cat === 'warframes' || it.cat === 'companions') out.push(it.nameRu + '/Главная');
  } else {
    out.push(it.name, it.name + '/Главная');
    if (!(it.cat === 'warframes' || it.cat === 'companions')) out.push(it.nameRu + '/Главная');
  }
  return out;
}

function titleValid(title, wt, it) {
  const base = title.replace(/\/Главная$/, '');
  const titleOk = base.toLowerCase() === it.nameRu.toLowerCase() || base.toLowerCase() === it.name.toLowerCase();
  const nm = wt.match(/\|\s*name\s*=\s*([^\n|]+)/i);
  if (nm) {
    const val = nm[1].trim().toLowerCase();
    if (val === it.name.toLowerCase()) return true;
    // Некоторые инфобоксы хранят русское имя или имеют суффикс
    if (val.includes(it.name.toLowerCase())) return true;
    if (titleOk && !/^[a-z0-9 .&'\-]+$/i.test(val)) return true;
    return false;
  }
  return titleOk;
}

const KEYWORDS = /магазин|маркет|черт[её]ж|лаборатор|исследован|квест|наград|заказ|синдикат|событ|операц|баро|вход|ежедневн|рынок|додз|крипт|кузниц|реликви|прайм|покуп|обмен|выпад|миссия|босс|найд|доступ|получ|выда|дарован|фарм|фарм|торгов|предложен|магазин/i;

function tryExtract(it) {
  const titles = [...new Set([...candidateTitles(it, 1), ...candidateTitles(it, 2)])];
  for (const t of titles) {
    const wt = cache[t];
    if (!wt) continue;
    if (!titleValid(t, wt, it)) continue;
    const bullets = extractRaw(wt, it.nameRu);
    if (!bullets || !bullets.length) continue;
    const joined = bullets.join(' ');
    if (joined.length < 15) continue;
    if (!KEYWORDS.test(joined)) continue;
    return { bullets, pageTitle: t.replace(/\/Главная$/, '') };
  }
  return null;
}

async function main() {
  // Pass 1
  let titles = [];
  for (const it of items) for (const t of candidateTitles(it, 1)) if (!(t in cache)) titles.push(t);
  titles = [...new Set(titles)];
  console.log('pass1 titles to fetch', titles.length);
  for (let i = 0; i < titles.length; i += 30) {
    const chunk = titles.slice(i, i + 30);
    const ok = await fetchBatch(chunk);
    if (!ok) console.log('batch failed for chunk', i);
    if (i % 300 === 0) console.log('fetched', i + chunk.length, '/', titles.length);
    await sleep(150);
  }
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  console.log('cache size', fs.statSync(CACHE).size);

  // Pass 2 for unresolved
  const pass1 = new Map();
  const unresolved1 = [];
  for (const it of items) {
    const r = tryExtract(it);
    if (r) pass1.set(it.id, r); else unresolved1.push(it);
  }
  console.log('pass1 resolved', pass1.size, 'unresolved', unresolved1.length);
  let titles2 = [];
  for (const it of unresolved1) for (const t of candidateTitles(it, 2)) if (!(t in cache)) titles2.push(t);
  titles2 = [...new Set(titles2)];
  console.log('pass2 titles to fetch', titles2.length);
  for (let i = 0; i < titles2.length; i += 30) {
    const chunk = titles2.slice(i, i + 30);
    const ok = await fetchBatch(chunk);
    if (!ok) console.log('batch failed for chunk', i);
    if (i % 300 === 0) console.log('fetched', i + chunk.length, '/', titles2.length);
    await sleep(150);
  }
  fs.writeFileSync(CACHE, JSON.stringify(cache));

  const results = {};
  const unresolved = [];
  const stats = {};
  for (const it of items) {
    const r = tryExtract(it);
    if (r) {
      results[it.id] = {
        name: it.name, nameRu: it.nameRu, cat: it.cat,
        lines: r.bullets.map((b) => (b.length > 280 ? b.slice(0, 277).replace(/\s+\S*$/, '') + '…' : b)).slice(0, 4),
        source: { label: 'WARFRAME Wiki (рус.)', url: `https://warframe.fandom.com/ru/wiki/${encodeURIComponent(r.pageTitle.replace(/ /g, '_'))}` },
      };
      stats[it.cat] = stats[it.cat] || { resolved: 0, total: 0, missing: 0 };
      stats[it.cat].resolved++; stats[it.cat].total++; if (!it.hasDrops) stats[it.cat].missing++;
    } else {
      unresolved.push(it);
      stats[it.cat] = stats[it.cat] || { resolved: 0, total: 0, missing: 0 };
      stats[it.cat].total++;
    }
  }
  // Ручные записи (квесты, заказы, торговцы, Додзё, новинки обновлений) имеют приоритет.
  const byName = new Map();
  for (const cat of ALL_CATS) for (const d of loadDetails(cat)) if (!byName.has(d.name)) byName.set(d.name, d);
  let manualApplied = 0;
  const manualMissing = [];
  for (const [name, info] of Object.entries(MANUAL_ACQUISITION)) {
    const d = byName.get(name);
    if (!d) { manualMissing.push(name); continue; }
    results[d.id] = {
      name: d.name, nameRu: d.nameRu, cat: d.cat,
      lines: info.lines.map((b) => (b.length > 280 ? b.slice(0, 277).replace(/\s+\S*$/, '') + '…' : b)).slice(0, 4),
      source: info.source,
      manual: true,
    };
    manualApplied++;
  }
  if (manualMissing.length) console.log('manual names not found in dataset:', manualMissing.join(', '));
  const outFile = path.join(PROJ, 'scripts', 'data', 'acquisition.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), items: results }, null, 2));
  console.log('resolved', Object.keys(results).length, '/', items.length);
  console.log('manual applied', manualApplied, '/', Object.keys(MANUAL_ACQUISITION).length);
  console.log('stats', JSON.stringify(stats));
  console.log('written', outFile, fs.statSync(outFile).size, 'bytes');
  console.log('\n--- sample resolved');
  for (const [id, r] of Object.entries(results).slice(0, 14)) console.log(`\n[${r.cat}] ${r.name} / ${r.nameRu}\n  ` + r.lines.join('\n  ') + `\n  src: ${r.source.url}`);
  console.log('\n--- unresolved sample');
  for (const it of unresolved.slice(0, 60)) console.log(`[${it.cat}] ${it.name} / ${it.nameRu}${it.hasDrops ? '' : ' (no drops)'}`);
}
export { cleanWiki, rawBullets, extractRaw, tryExtract, items };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

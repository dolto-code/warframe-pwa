#!/usr/bin/env node
/**
 * Собирает патч-ноуты Warframe из @wfcd/patchlogs (MIT) и переводит их на русский
 * на этапе сборки. Ключи переводчика в браузер не попадают.
 *
 * Провайдеры перевода (по приоритету):
 *   1. DEEPL_API_KEY       — DeepL API (Free или Pro)
 *   2. GOOGLE_TRANSLATE_API_KEY — Google Cloud Translation v2
 *   3. без ключа           — публичный endpoint Google Translate (неофициальный, best-effort)
 *
 * Если перевод недоступен, секция остаётся на английском (translated: false).
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as tar from 'tar';
import {
  CACHE_DIR,
  DATA_DIR,
  ROOT,
  cachedDownload,
  ensureDir,
  exists,
  readJson,
  sleep,
  stripHtml,
  writeJson,
} from './lib.mjs';

const OUT_FILE = path.join(DATA_DIR, 'patch-notes.json');
const CACHE_FILE = path.join(CACHE_DIR, 'translations.json');
const TRANSLATE_CACHE_FILE = path.join(CACHE_DIR, 'translation-cache.json');
const NOTES_TO_KEEP = 10;
const MAX_SECTION_CHARS = 5000;
const CHUNK_SIZE = 1600;

const SECTION_DEFS = [
  { key: 'additions', label: 'Добавлено' },
  { key: 'changes', label: 'Изменения' },
  { key: 'fixes', label: 'Исправления' },
];

const TYPE_RU = {
  Update: 'Обновление',
  Hotfix: 'Хотфикс',
  'Prime Access': 'Prime Access',
  Event: 'Событие',
};

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function trimSection(text) {
  const clean = stripHtml(text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return { text: '', truncated: false };
  if (clean.length <= MAX_SECTION_CHARS) return { text: clean, truncated: false };
  let cut = clean.slice(0, MAX_SECTION_CHARS);
  const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
  if (lastBreak > MAX_SECTION_CHARS * 0.6) cut = cut.slice(0, lastBreak + 1);
  return { text: `${cut.trim()}\n\n[…текст сокращён; полная версия — по ссылке на оригинал]`, truncated: true };
}

function splitForTranslation(text) {
  const chunks = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current);
    current = '';
  };
  for (const line of text.split('\n')) {
    const piece = line.length > CHUNK_SIZE ? line.match(new RegExp(`.{1,${CHUNK_SIZE}}(?:\\s|$)`, 'g')) || [line] : [line];
    for (const part of piece) {
      if ((current + '\n' + part).length > CHUNK_SIZE) push();
      current = current ? `${current}\n${part}` : part;
    }
  }
  push();
  return chunks;
}

async function translateGoogleFree(text) {
  const parts = [];
  for (const chunk of splitForTranslation(text)) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=${encodeURIComponent(chunk)}`;
    let lastErr;
    let ok = false;
    for (let attempt = 0; attempt < 3 && !ok; attempt += 1) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const translated = Array.isArray(data?.[0]) ? data[0].map((x) => x?.[0] || '').join('') : '';
        if (!translated.trim()) throw new Error('пустой ответ переводчика');
        parts.push(translated.trim());
        ok = true;
      } catch (err) {
        lastErr = err;
        await sleep(700 * (attempt + 1));
      }
    }
    if (!ok) throw lastErr;
    await sleep(120);
  }
  return parts.join('\n');
}

async function translateDeepL(text, key) {
  const parts = [];
  for (const chunk of splitForTranslation(text)) {
    const body = new URLSearchParams({ auth_key: key, text: chunk, source_lang: 'EN', target_lang: 'RU' });
    const res = await fetch('https://api-free.deepl.com/v2/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`DeepL HTTP ${res.status}`);
    const data = await res.json();
    parts.push(data.translations?.[0]?.text || '');
    await sleep(120);
  }
  return parts.join('\n');
}

async function translateGoogleCloud(text, key) {
  const parts = [];
  for (const chunk of splitForTranslation(text)) {
    const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: chunk, source: 'en', target: 'ru', format: 'text' }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`Google Cloud Translate HTTP ${res.status}`);
    const data = await res.json();
    parts.push(data.data?.translations?.[0]?.translatedText || '');
    await sleep(120);
  }
  return parts.join('\n');
}

function pickProvider() {
  if (process.env.DEEPL_API_KEY) {
    return {
      name: 'deepl',
      translate: (text) => translateDeepL(text, process.env.DEEPL_API_KEY),
    };
  }
  if (process.env.GOOGLE_TRANSLATE_API_KEY) {
    return {
      name: 'google-cloud',
      translate: (text) => translateGoogleCloud(text, process.env.GOOGLE_TRANSLATE_API_KEY),
    };
  }
  return { name: 'google-free', translate: translateGoogleFree };
}

async function loadPatchlogs() {
  const meta = await fetch('https://registry.npmjs.org/@wfcd%2fpatchlogs', {
    headers: { 'User-Agent': 'warframe-pwa-build', Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  }).then((r) => r.json());
  const version = meta['dist-tags']?.latest;
  if (!version) throw new Error('Не удалось определить последнюю версию @wfcd/patchlogs');
  const tarball = meta.versions[version].dist.tarball;
  const tgzPath = path.join(CACHE_DIR, `patchlogs-${version}.tgz`);
  await cachedDownload(`patchlogs-${version}.tgz`, tarball, { refresh: false, timeout: 120000 });
  const extractDir = path.join(CACHE_DIR, 'patchlogs-extract');
  await ensureDir(extractDir);
  await tar.x({ file: tgzPath, cwd: extractDir, strip: 1, filter: (p) => p.endsWith('data/patchlogs.json') });
  const data = JSON.parse(await fs.readFile(path.join(extractDir, 'data', 'patchlogs.json'), 'utf8'));
  return { version, data };
}

async function main() {
  console.log('Сборка патч-ноутов Warframe');
  const provider = pickProvider();
  console.log(`[news] переводчик: ${provider.name}`);

  const { version, data } = await loadPatchlogs();
  console.log(`[news] @wfcd/patchlogs@${version}: ${data.length} записей`);

  const existing = await readJson(OUT_FILE, { notes: [] });
  const existingByUrl = new Map((existing.notes || []).map((n) => [n.url, n]));

  let cache = await readJson(TRANSLATE_CACHE_FILE, {});
  const cacheKey = (text) => `${provider.name}:${sha256(text)}`;

  async function translateCached(text, label) {
    if (!text.trim()) return { ru: '', ok: true };
    const key = cacheKey(text);
    if (cache[key]) return { ru: cache[key], ok: true, cached: true };
    try {
      const ru = await provider.translate(text);
      if (!ru.trim()) throw new Error('пустой перевод');
      cache[key] = ru;
      return { ru, ok: true };
    } catch (err) {
      console.warn(`[news] перевод не удался (${label}): ${err.message}`);
      return { ru: '', ok: false };
    }
  }

  // Unique by URL, newest first; skip entries with no body at all.
  const seenUrls = new Set();
  const unique = [];
  for (const p of [...data].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))) {
    if (!p?.url || !p?.name) continue;
    if (seenUrls.has(p.url)) continue;
    const hasBody = [p.additions, p.changes, p.fixes].some((s) => (s || '').trim());
    if (!hasBody) continue;
    seenUrls.add(p.url);
    unique.push(p);
  }

  // Sometimes one hotfix has both a base post and a cumulative "+ x.y.z" post on the same date.
  // Keep only the cumulative one so the feed does not repeat the same notes twice.
  const deduped = [];
  for (const p of unique) {
    const day = String(p.date || '').slice(0, 10);
    const idx = deduped.findIndex(
      (x) =>
        String(x.date || '').slice(0, 10) === day &&
        (p.name.startsWith(`${x.name} +`) || x.name.startsWith(`${p.name} +`)),
    );
    if (idx >= 0) {
      if (p.name.length > deduped[idx].name.length) deduped[idx] = p;
      continue;
    }
    deduped.push(p);
  }
  const picked = deduped.slice(0, NOTES_TO_KEEP);

  const notes = [];
  for (const p of picked) {
    const prev = existingByUrl.get(p.url);
    const titleClean = stripHtml(p.name || '').trim();
    let titleRu = '';
    let titleOk = false;
    const titleRes = await translateCached(titleClean, 'title');
    if (titleRes.ok) {
      titleRu = titleRes.ru;
      titleOk = true;
    } else if (prev?.titleRu) {
      titleRu = prev.titleRu;
      titleOk = true;
    }

    const sections = [];
    let allOk = titleOk;
    for (const def of SECTION_DEFS) {
      const raw = p[def.key];
      if (!raw || !String(raw).trim()) continue;
      const { text, truncated } = trimSection(raw);
      if (!text) continue;
      const prevSec = prev?.sections?.find((s) => s.key === def.key);
      let ru = '';
      let ok = false;
      if (prevSec && prevSec.en === text && prevSec.ru) {
        ru = prevSec.ru;
        ok = true;
      } else {
        const res = await translateCached(text, def.key);
        if (res.ok) {
          ru = res.ru;
          ok = true;
        } else if (prevSec?.ru) {
          ru = prevSec.ru;
          ok = true;
        }
      }
      if (!ok) allOk = false;
      sections.push({ key: def.key, label: def.label, en: text, ru, truncated, translated: ok });
    }

    const note = {
      id: p.url,
      url: p.url,
      name: titleClean,
      titleRu: titleRu || titleClean,
      date: p.date,
      type: p.type || 'Update',
      typeRu: TYPE_RU[p.type] || p.type || 'Обновление',
      imgUrl: p.imgUrl || null,
      sections,
      translated: allOk,
    };
    notes.push(note);
    console.log(`[news] ${note.date} | ${note.name} | translated=${note.translated}`);
  }

  await writeJson(TRANSLATE_CACHE_FILE, cache);
  await writeJson(OUT_FILE, {
    generatedAt: new Date().toISOString(),
    source: `@wfcd/patchlogs@${version}`,
    provider: provider.name,
    notes,
  });
  console.log(`[news] сохранено ${notes.length} заметок в ${path.relative(ROOT, OUT_FILE)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

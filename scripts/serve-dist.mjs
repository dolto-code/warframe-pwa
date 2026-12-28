#!/usr/bin/env node
/**
 * Простой локальный сервер для уже собранного приложения (dist/).
 * Нужен для двойного клика по «Запустить.bat»: не требует pnpm/Vite,
 * раздаёт статику, поддерживает /api/market (прокси warframe.market) и
 * автоматически открывает браузер.
 *
 * Запуск: node scripts/serve-dist.mjs [--no-open]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const NO_OPEN = process.argv.includes('--no-open');
const BASE_PORT = Number(process.env.PORT || 4173);
const START_PORT = Number.isFinite(BASE_PORT) ? BASE_PORT : 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const marketCache = new Map();

async function proxyMarket(pathname, res) {
  const isItems = pathname === '/v2/items';
  const isTop = /^\/v2\/orders\/item\/[a-z0-9_-]+\/top$/.test(pathname);
  if (!isItems && !isTop) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const now = Date.now();
  const cached = marketCache.get(pathname);
  const ttl = isItems ? 6 * 60 * 60 * 1000 : 30 * 1000;
  if (cached && now - cached.ts < ttl) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Proxy-Cache': 'HIT' });
    res.end(cached.body);
    return;
  }

  try {
    const upstream = await fetch(`https://api.warframe.market${pathname}`, {
      headers: {
        'Accept': 'application/json',
        'Language': 'ru',
        'Platform': 'pc',
        'Crossplay': 'true',
        'User-Agent': 'warframe-pwa-local/0.1',
      },
      signal: AbortSignal.timeout(25000),
    });
    const body = await upstream.text();
    if (!upstream.ok) {
      console.warn(`[маркет] warframe.market ответил HTTP ${upstream.status} на ${pathname}`);
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          error: 'Upstream error',
          status: upstream.status,
          hint:
            upstream.status === 403
              ? 'Cloudflare временно ограничил запросы к warframe.market с этого IP. Попробуйте позже.'
              : 'warframe.market временно недоступен.',
        }),
      );
      return;
    }
    marketCache.set(pathname, { ts: now, body });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Proxy-Cache': 'MISS' });
    res.end(body);
  } catch (err) {
    console.warn(`[маркет] ошибка запроса ${pathname}: ${err.message}`);
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Upstream unavailable', detail: String(err.message || err) }));
  }
}

function serveStatic(pathname, req, res) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  if (decoded.endsWith('/')) decoded += 'index.html';
  const resolved = path.resolve(DIST, '.' + decoded);
  if (resolved !== DIST && !resolved.startsWith(DIST + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    let file = resolved;
    if (err || !stat.isFile()) {
      // SPA-фолбэк (на случай прямых путей без хэша).
      file = path.join(DIST, 'index.html');
    }
    fs.readFile(file, (readErr, data) => {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.length,
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') res.end();
      else res.end(data);
    });
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    if (pathname === '/api/market/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, service: 'local-market-proxy' }));
      return;
    }
    if (pathname.startsWith('/api/market/')) {
      void proxyMarket(pathname.slice('/api/market'.length), res);
      return;
    }
    serveStatic(pathname, req, res);
  });
}

function openBrowser(url) {
  if (NO_OPEN) return;
  try {
    let cmd;
    let args;
    if (process.platform === 'win32') {
      cmd = 'cmd.exe';
      args = ['/c', 'start', '', url];
    } else if (process.platform === 'darwin') {
      cmd = 'open';
      args = [url];
    } else {
      cmd = 'xdg-open';
      args = [url];
    }
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => {
      console.log(`Не удалось автоматически открыть браузер. Открой вручную: ${url}`);
    });
    child.unref();
  } catch {
    console.log(`Открой в браузере вручную: ${url}`);
  }
}

function listenOn(port, attemptsLeft) {
  const server = createServer();
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listenOn(port + 1, attemptsLeft - 1);
    } else {
      console.error(`Не удалось запустить сервер: ${err.message}`);
      process.exitCode = 1;
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log('');
    console.log('  Тэнно·Справка запущена.');
    console.log(`  Адрес: ${url}`);
    console.log('');
    console.log('  Не закрывай это окно, пока пользуешься приложением.');
    console.log('  Остановить сервер: Ctrl+C или просто закрой окно.');
    console.log('');
    if (port !== START_PORT) console.log(`  Порт ${START_PORT} занят, поэтому выбран ${port}.`);
    openBrowser(url);
  });
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('Не найдена сборка dist/index.html.');
  console.error('Запусти "pnpm install && pnpm build" в папке проекта или используй архив с готовым dist.');
  process.exit(1);
}

listenOn(START_PORT, 10);

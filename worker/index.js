/**
 * wf-market-proxy — минимальный Cloudflare Worker для публичных цен warframe.market.
 *
 * Зачем: API warframe.market не отдаёт CORS-заголовки, поэтому PWA на GitHub Pages
 * не может обращаться к нему из браузера. Worker проксирует только два безопасных
 * read-only эндпоинта, кэширует ответы и не требует аккаунта/токена маркета.
 *
 * Разрешённые пути:
 *   GET /v2/items
 *   GET /v2/orders/item/{slug}/top
 *
 * Переменные окружения (wrangler.toml):
 *   ALLOWED_ORIGINS — "*" или список origin через запятую, например
 *                     "https://username.github.io"
 *   LANGUAGE        — язык имён (по умолчанию "ru")
 *   PLATFORM        — "pc" (по умолчанию), "ps4", "xb1", "switch"
 *   CROSSPLAY       — "true" (по умолчанию)
 */
const ALLOWED_PATH = /^\/v2\/(?:items|orders\/item\/[a-z0-9_-]+\/top)$/;

function resolveOrigin(env, origin) {
  const raw = String(env.ALLOWED_ORIGINS || '*').trim();
  if (raw === '*') return '*';
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin) return list[0] || null;
  return list.includes(origin) ? origin : null;
}

function corsHeaders(allowOrigin) {
  const headers = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
  return headers;
}

function jsonResponse(body, status, allowOrigin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(allowOrigin) },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowOrigin = resolveOrigin(env, origin);
    if (!allowOrigin) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Vary': 'Origin' },
      });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(allowOrigin),
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Accept, Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405, allowOrigin);
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'wf-market-proxy',
          endpoints: ['/v2/items', '/v2/orders/item/{slug}/top'],
        },
        200,
        allowOrigin,
      );
    }

    if (!ALLOWED_PATH.test(url.pathname)) {
      return jsonResponse({ error: 'Not found' }, 404, allowOrigin);
    }

    const cache = caches.default;
    const cacheKey = new Request(`https://wf-market-proxy.invalid${url.pathname}`, { method: 'GET' });
    let upstreamResponse = await cache.match(cacheKey);

    let cacheStatus = 'HIT';
    if (!upstreamResponse) {
      cacheStatus = 'MISS';
      try {
        const upstream = await fetch(`https://api.warframe.market${url.pathname}`, {
          headers: {
            'Accept': 'application/json',
            'Language': String(env.LANGUAGE || 'ru'),
            'Platform': String(env.PLATFORM || 'pc'),
            'Crossplay': String(env.CROSSPLAY || 'true'),
            'User-Agent': 'wf-market-proxy/0.1 (fan-made Warframe PWA)',
          },
          cf: { cacheTtl: 30, cacheEverything: true },
        });
        if (!upstream.ok) {
          return jsonResponse({ error: 'Upstream error', status: upstream.status }, 502, allowOrigin);
        }
        const body = await upstream.arrayBuffer();
        const ttl = url.pathname === '/v2/items' ? 60 * 60 * 6 : 30;
        const headers = new Headers({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttl}`,
        });
        upstreamResponse = new Response(body, { status: 200, headers });
        ctx.waitUntil(cache.put(cacheKey, upstreamResponse.clone()));
      } catch (err) {
        return jsonResponse({ error: 'Upstream unavailable', detail: String(err && err.message ? err.message : err) }, 502, allowOrigin);
      }
    }

    const headers = new Headers(upstreamResponse.headers);
    for (const [key, value] of Object.entries(corsHeaders(allowOrigin))) headers.set(key, value);
    headers.set('X-Proxy-Cache', cacheStatus);
    return new Response(upstreamResponse.body, { status: upstreamResponse.status, headers });
  },
};

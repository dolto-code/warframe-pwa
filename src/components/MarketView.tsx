import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { MarketItem, MarketOrder, MarketTopOrders } from '../lib/types';
import { fetchMarketItems, fetchMarketTopOrders, getMarketProxy, isDevProxy, setMarketProxy } from '../lib/data';
import { normalizeText } from '../lib/search';
import { fmtInt, timeAgo } from '../lib/format';
import { Icon } from './Icon';

interface Props {
  seed: { name: string; nameRu: string } | null;
  onSeedHandled: () => void;
}

const POPULAR_SLUGS = ['primed_continuity', 'arcane_energize', 'khora_prime_set', 'primed_fury', 'arcane_avenger', 'gauss_prime_set'];
const STATUS_LABELS: Record<string, string> = { ingame: 'в игре', online: 'онлайн', offline: 'офлайн' };

function marketName(item: MarketItem): string {
  return item.i18n?.ru?.name || item.i18n?.en?.name || item.slug;
}

function englishName(item: MarketItem): string {
  return item.i18n?.en?.name || item.slug;
}

function marketKind(item: MarketItem): string {
  const tags = item.tags || [];
  if (tags.includes('mod')) return 'Мод';
  if (tags.includes('relic')) return 'Реликвия';
  if (tags.includes('arcane_enhancement')) return 'Аркан';
  if (tags.includes('set')) return 'Набор';
  if (tags.includes('warframe')) return 'Варфрейм';
  if (tags.includes('primary')) return 'Основное оружие';
  if (tags.includes('secondary')) return 'Вторичное оружие';
  if (tags.includes('melee')) return 'Ближний бой';
  if (tags.includes('weapon')) return 'Оружие';
  if (tags.includes('component')) return 'Компонент';
  if (tags.includes('blueprint')) return 'Чертеж';
  if (tags.includes('key')) return 'Ключ';
  return 'Предмет';
}

function searchMarket(items: MarketItem[], query: string, limit = 40): MarketItem[] {
  const q = normalizeText(query);
  if (!q) return [];
  const tokens = q.split(' ');
  const scored: { item: MarketItem; score: number; name: string }[] = [];
  for (const item of items) {
    const names = [item.i18n?.ru?.name, item.i18n?.en?.name, ...Object.values(item.i18n || {}).map((v) => v?.name)]
      .filter((n): n is string => Boolean(n))
      .map(normalizeText);
    let best = 0;
    for (const n of names) {
      if (n === q) best = Math.max(best, 100);
      else if (n.startsWith(q)) best = Math.max(best, 80 + (q.length / n.length) * 10);
      else if (n.includes(q)) best = Math.max(best, 60);
      else if (tokens.length > 1 && tokens.every((t) => n.includes(t))) best = Math.max(best, 45);
    }
    if (best > 0) scored.push({ item, score: best, name: marketName(item) });
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ru'));
  return scored.slice(0, limit).map((s) => s.item);
}

function OrderList({ title, orders, side, max = 6 }: { title: string; orders: MarketOrder[]; side: 'sell' | 'buy'; max?: number }) {
  const list = orders.filter((o) => o.visible !== false).slice(0, max);
  if (!list.length) {
    return (
      <div class="order-col">
        <h4>{title}</h4>
        <p class="muted small">Нет активных ордеров в верхушке.</p>
      </div>
    );
  }
  return (
    <div class="order-col">
      <h4>{title}</h4>
      <ul class="order-list">
        {list.map((o) => {
          const status = o.user?.status || 'offline';
          const name = o.user?.ingameName || '—';
          return (
            <li key={o.id} class={`order-row order-${side}`}>
              <span class="order-price">{fmtInt(o.platinum)} <small>пл.</small></span>
              <span class="order-main">
                <span class="order-user">
                  <span class={`status-dot status-${status}`} aria-hidden="true" />
                  {name}
                  {o.user?.reputation !== undefined ? <span class="muted"> · {o.user.reputation} реп.</span> : null}
                </span>
                <span class="muted small">
                  {o.quantity} шт.{(o.perTrade || 1) > 1 ? ` · по ${o.perTrade} за сделку` : ''}
                  {o.rank !== undefined && o.rank > 0 ? ` · ранг ${o.rank}` : ''} · {STATUS_LABELS[status] || status}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function MarketView({ seed, onSeedHandled }: Props) {
  const [proxyBase, setProxyBase] = useState(() => getMarketProxy());
  const [proxyInput, setProxyInput] = useState(() => (isDevProxy() ? '' : getMarketProxy()));
  const [showSettings, setShowSettings] = useState(false);
  const [items, setItems] = useState<MarketItem[] | null>(null);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<MarketItem | null>(null);
  const [orders, setOrders] = useState<MarketTopOrders | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersAt, setOrdersAt] = useState<number | null>(null);
  const ordersRequest = useRef(0);

  const loadItems = async (force = false) => {
    if (!proxyBase) return;
    setItemsLoading(true);
    setItemsError(null);
    try {
      const { items: list } = await fetchMarketItems(proxyBase, force);
      setItems(list);
    } catch (err) {
      setItemsError(err instanceof Error ? err.message : 'Не удалось загрузить список предметов маркета');
    } finally {
      setItemsLoading(false);
    }
  };

  useEffect(() => {
    if (proxyBase) void loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proxyBase]);

  // Resolve a seed coming from the item card ("Цены на маркете").
  useEffect(() => {
    if (!seed || !items) return;
    const nameNorm = normalizeText(seed.name);
    const ruNorm = normalizeText(seed.nameRu);
    const found =
      items.find((it) => normalizeText(it.i18n?.en?.name || '') === nameNorm) ||
      items.find((it) => normalizeText(it.i18n?.ru?.name || '') === ruNorm) ||
      items.find((it) => normalizeText(it.i18n?.en?.name || '') === ruNorm);
    if (found) {
      setSelected(found);
      setQuery(marketName(found));
    } else {
      setQuery(seed.nameRu || seed.name);
    }
    onSeedHandled();
  }, [seed, items, onSeedHandled]);

  const results = useMemo(() => {
    if (!items) return [];
    return searchMarket(items, query);
  }, [items, query]);

  const popular = useMemo(() => {
    if (!items) return [];
    return POPULAR_SLUGS.map((slug) => items.find((it) => it.slug === slug)).filter((x): x is MarketItem => Boolean(x));
  }, [items]);

  const loadOrders = async (item: MarketItem) => {
    if (!proxyBase) return;
    const id = ++ordersRequest.current;
    setOrdersLoading(true);
    setOrdersError(null);
    setOrders(null);
    try {
      const top = await fetchMarketTopOrders(proxyBase, item.slug);
      if (id !== ordersRequest.current) return;
      setOrders(top);
      setOrdersAt(Date.now());
    } catch (err) {
      if (id !== ordersRequest.current) return;
      setOrdersError(err instanceof Error ? err.message : 'Не удалось загрузить ордера');
    } finally {
      if (id === ordersRequest.current) setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (selected) void loadOrders(selected);
    else {
      setOrders(null);
      setOrdersError(null);
      setOrdersLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, proxyBase]);

  const saveProxy = () => {
    const clean = proxyInput.trim().replace(/\/+$/, '');
    setMarketProxy(clean);
    const next = getMarketProxy();
    setProxyBase(next);
    setShowSettings(false);
    setSelected(null);
    setItems(null);
    setItemsError(null);
    if (!next) setItemsLoading(false);
  };

  const sellOrders = orders ? [...orders.sell].sort((a, b) => a.platinum - b.platinum) : [];
  const buyOrders = orders ? [...orders.buy].sort((a, b) => b.platinum - a.platinum) : [];
  const minSell = sellOrders.find((o) => o.visible !== false)?.platinum;
  const maxBuy = buyOrders.find((o) => o.visible !== false)?.platinum;

  const setupPanel = (
    <div class="state-panel setup-panel">
      <Icon name="tag" size={28} />
      <h3>Нужен прокси для цен</h3>
      <p>
        Warframe.market не отдаёт CORS-заголовки, поэтому браузер не может обращаться к нему напрямую. Разверни
        бесплатный Cloudflare Worker из папки <code>worker/</code> (инструкция — в README) и вставь его адрес сюда.
        Ключи и аккаунт маркета не нужны.
      </p>
      <div class="proxy-form">
        <input
          type="url"
          value={proxyInput}
          onInput={(e) => setProxyInput((e.currentTarget as HTMLInputElement).value)}
          placeholder="https://wf-market-proxy.твой-логин.workers.dev"
          aria-label="URL прокси маркета"
          spellcheck={false}
        />
        <button class="btn btn-primary" type="button" onClick={saveProxy}>Сохранить</button>
      </div>
      <p class="muted small">
        В режиме разработки (<code>pnpm dev</code>) прокси уже подставлен автоматически. Если адрес Worker изменён,
        его можно поменять в настройках в любой момент.
      </p>
      {isDevProxy() ? (
        <button class="btn btn-ghost btn-small" type="button" onClick={() => { setProxyInput(''); setMarketProxy(''); setProxyBase(getMarketProxy()); setShowSettings(false); }}>
          Вернуть прокси разработки
        </button>
      ) : null}
    </div>
  );

  return (
    <div class="view">
      <div class="view-head">
        <div>
          <h1>Маркет</h1>
          <p class="view-sub">Публичные цены warframe.market: минимальная продажа, максимальная покупка и топ ордеров</p>
        </div>
        <div class="head-actions">
          <button class="btn btn-ghost btn-small" type="button" onClick={() => { setProxyInput(proxyBase.startsWith('/') ? '' : proxyBase); setShowSettings((v) => !v); }}>
            <Icon name="tip" size={14} /> Прокси
          </button>
        </div>
      </div>

      {!proxyBase ? (
        setupPanel
      ) : showSettings ? (
        <div class="state-panel setup-panel">
          <h3>Адрес прокси маркета</h3>
          <p>Сейчас используется: <code>{proxyBase || '—'}</code>. В dev-режиме это встроенный прокси Vite; для GitHub Pages укажи URL Worker.</p>
          <div class="proxy-form">
            <input
              type="url"
              value={proxyInput}
              onInput={(e) => setProxyInput((e.currentTarget as HTMLInputElement).value)}
              placeholder="https://wf-market-proxy.твой-логин.workers.dev"
              aria-label="URL прокси маркета"
              spellcheck={false}
            />
            <button class="btn btn-primary" type="button" onClick={saveProxy}>Применить</button>
          </div>
          {!isDevProxy() && proxyBase ? (
            <button class="btn btn-ghost btn-small" type="button" onClick={() => { setProxyInput(''); setMarketProxy(''); setProxyBase(getMarketProxy()); setShowSettings(false); setSelected(null); setItems(null); }}>
              Сбросить на значение по умолчанию
            </button>
          ) : null}
        </div>
      ) : selected ? (
        <div class="market-detail">
          <div class="market-detail-head">
            <button class="btn btn-ghost btn-small" type="button" onClick={() => setSelected(null)}>
              <Icon name="arrowLeft" size={15} /> К поиску
            </button>
            <div class="market-detail-title">
              <h2>{marketName(selected)}</h2>
              <div class="muted small">{englishName(selected)} · {marketKind(selected)}</div>
            </div>
            <div class="head-actions">
              <button class="btn btn-ghost btn-small" type="button" onClick={() => void loadOrders(selected)} disabled={ordersLoading}>
                <Icon name="refresh" size={14} class={ordersLoading ? 'spin' : ''} /> Обновить
              </button>
            </div>
          </div>

          {ordersLoading ? (
            <div class="loading-line"><span class="spinner" /> Загружаем ордера…</div>
          ) : ordersError ? (
            <div class="state-panel error-panel">
              <Icon name="warning" size={24} />
              <p>{ordersError}</p>
              <p class="muted small">Проверь, что Worker отвечает и URL указан без <code>/v2</code>.</p>
              <button class="btn btn-primary" type="button" onClick={() => void loadOrders(selected)}>Повторить</button>
            </div>
          ) : orders ? (
            <>
              <div class="market-stats">
                <div class="market-stat">
                  <span>Мин. продажа</span>
                  <b>{minSell !== undefined ? `${fmtInt(minSell)} пл.` : '—'}</b>
                </div>
                <div class="market-stat">
                  <span>Макс. покупка</span>
                  <b>{maxBuy !== undefined ? `${fmtInt(maxBuy)} пл.` : '—'}</b>
                </div>
                <div class="market-stat">
                  <span>Спрэд</span>
                  <b>{minSell !== undefined && maxBuy !== undefined ? `${fmtInt(minSell - maxBuy)} пл.` : '—'}</b>
                </div>
                <div class="market-stat">
                  <span>Обновлено</span>
                  <b>{ordersAt ? timeAgo(ordersAt) : '—'}</b>
                </div>
              </div>
              <div class="orders-grid">
                <OrderList title="Продавцы (топ)" orders={sellOrders} side="sell" />
                <OrderList title="Покупатели (топ)" orders={buyOrders} side="buy" />
              </div>
              <p class="muted small">
                Показаны верхние публичные ордера PC / Crossplay (отображаемые в API). Свои ордера не запрашиваются.
                Данные кэшируются на прокси на 30 секунд; нажми «Обновить», чтобы перезапросить.
              </p>
              <div class="market-links">
                <a class="btn btn-ghost btn-small" href={`https://warframe.market/items/${selected.slug}`} target="_blank" rel="noopener noreferrer">
                  Открыть все ордера на warframe.market <Icon name="external" size={14} />
                </a>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <>
          <div class="search-box">
            <Icon name="search" size={20} />
            <input
              type="search"
              value={query}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
              placeholder="Поиск предмета на маркете: Primed Continuity, Arcane Energize, Khora Prime Set…"
              aria-label="Поиск по маркету"
              autoComplete="off"
              spellcheck={false}
            />
            {query ? (
              <button class="icon-btn" type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>
                <Icon name="close" size={18} />
              </button>
            ) : null}
          </div>

          {itemsLoading ? (
            <div class="loading-line"><span class="spinner" /> Загружаем список предметов маркета…</div>
          ) : itemsError ? (
            <div class="state-panel error-panel">
              <Icon name="warning" size={26} />
              <h3>Маркет не отвечает</h3>
              <p>{itemsError}</p>
              <p class="muted small">Проверь адрес прокси в настройках и что Worker развёрнут. В dev-режиме убедись, что запущен <code>pnpm dev</code>.</p>
              <div class="btn-row">
                <button class="btn btn-primary" type="button" onClick={() => void loadItems(true)}>Повторить</button>
                <button class="btn btn-ghost" type="button" onClick={() => { setProxyInput(proxyBase.startsWith('/') ? '' : proxyBase); setShowSettings(true); }}>Настройки прокси</button>
              </div>
            </div>
          ) : query.trim() ? (
            results.length === 0 ? (
              <div class="state-panel">
                <Icon name="search" size={28} />
                <h3>Ничего не найдено</h3>
                <p>Попробуй название на русском или английском, например «Непрерывность Прайм» или «Primed Continuity».</p>
              </div>
            ) : (
              <ul class="result-list">
                {results.map((item) => (
                  <li key={item.id}>
                    <button type="button" class="result-item" onClick={() => { setSelected(item); setQuery(marketName(item)); }}>
                      <span class="result-main">
                        <span class="result-name">{marketName(item)}</span>
                        {englishName(item) !== marketName(item) ? <span class="result-latin">{englishName(item)}</span> : null}
                      </span>
                      <span class="result-tags">
                        <span class="badge badge-muted">{marketKind(item)}</span>
                        {(item.tags || []).includes('prime') ? <span class="badge badge-gold">Prime</span> : null}
                      </span>
                      <Icon name="chevronRight" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <>
              <div class="example-block">
                <div class="muted small">Популярные предметы:</div>
                <div class="filter-chips">
                  {popular.map((item) => (
                    <button key={item.id} type="button" class="chip-btn" onClick={() => { setSelected(item); setQuery(marketName(item)); }}>
                      {marketName(item)}
                    </button>
                  ))}
                </div>
              </div>
              <div class="info-cards">
                <div class="info-card">
                  <h3>Что показываем</h3>
                  <p>Топ ордеров на продажу и покупку, минимальную продажу, максимальную покупку и спрэд. Это публичные данные; вход в аккаунт warframe.market не нужен. {items ? `В базе ${fmtInt(items.length)} предметов.` : ''}</p>
                </div>
                <div class="info-card">
                  <h3>Почему через прокси</h3>
                  <p>API маркета не разрешает запросы из браузера (CORS). Cloudflare Worker бесплатно проксирует только чтение публичных ордеров и кэширует ответы на 30 секунд.</p>
                </div>
                <div class="info-card">
                  <h3>Ограничение v1</h3>
                  <p>Только публичные цены и чужие ордера. Свои покупки/продажи не показываются: для них нужны токены, а мы сознательно отказались от этой ветки в пользу безопасности и простоты.</p>
                </div>
              </div>
            </>
          )}
          <p class="muted small proxy-hint">Прокси: <code>{proxyBase}</code> · <button class="link-btn" type="button" onClick={() => { setProxyInput(proxyBase.startsWith('/') ? '' : proxyBase); setShowSettings(true); }}>изменить</button></p>
        </>
      )}
    </div>
  );
}

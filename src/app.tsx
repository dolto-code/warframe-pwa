import { useCallback, useEffect, useState } from 'preact/hooks';
import type { TabId } from './lib/types';
import { ActivitiesView } from './components/ActivitiesView';
import { CodexView } from './components/CodexView';
import { BestiaryView } from './components/BestiaryView';
import { MarketView } from './components/MarketView';
import { CalculatorView } from './components/CalculatorView';
import { PatchesView } from './components/PatchesView';
import { PatchChangesView } from './components/PatchChangesView';
import { VaultView } from './components/VaultView';
import { Icon } from './components/Icon';

const TABS: { id: TabId; label: string; short?: string; icon: string }[] = [
  { id: 'activities', label: 'Центр активностей', short: 'Актив.', icon: 'activity' },
  { id: 'search', label: 'Кодекс', icon: 'search' },
  { id: 'bestiary', label: 'Бестиарий', short: 'Мобы', icon: 'beast' },
  { id: 'vault', label: 'Хранилище', short: 'Хранил.', icon: 'vault' },
  { id: 'market', label: 'Маркет', icon: 'tag' },
  { id: 'calculator', label: 'Калькулятор', short: 'Кальк.', icon: 'calculator' },
  { id: 'patches', label: 'Новости', icon: 'news' },
  { id: 'changes', label: 'Изменения патча', short: 'Измен.', icon: 'changes' },
];

const LAST_TAB_KEY = 'wf:lastTab';

function formatBuildTime(): string {
  if (typeof __BUILD_ID__ === 'undefined') return '';
  const date = new Date(__BUILD_ID__);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function tabFromHash(): TabId | null {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return TABS.some((t) => t.id === raw) ? (raw as TabId) : null;
}

function initialTab(): TabId {
  const fromHash = tabFromHash();
  if (fromHash) return fromHash;
  try {
    const saved = localStorage.getItem(LAST_TAB_KEY);
    if (saved && TABS.some((t) => t.id === saved)) return saved as TabId;
  } catch {
    /* ignore */
  }
  return 'activities';
}

function BrandMark({ id = 'brand' }: { id?: string }) {
  const gradientId = `${id}-gold`;
  return (
    <svg class="brand-mark" viewBox="0 0 64 64" width="38" height="38" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff5d4" />
          <stop offset="0.5" stop-color="#f4cc63" />
          <stop offset="1" stop-color="#c58f2f" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="#0a0907" stroke={`url(#${gradientId})`} stroke-width="1.5" opacity="0.9" />
      <path d="M32 9c5.5 9.4 12.3 15.8 21 19-8.7 3.2-15.5 9.6-21 19-5.5-9.4-12.3-15.8-21-19 8.7-3.2 15.5-9.6 21-19Z" fill="none" stroke={`url(#${gradientId})`} stroke-width="2" />
      <path d="M32 19c3.2 5.8 7.3 9.9 13 13-5.7 3.1-9.8 7.2-13 13-3.2-5.8-7.3-9.9-13-13 5.7-3.1 9.8-7.2 13-13Z" fill={`url(#${gradientId})`} opacity="0.9" />
      <circle cx="32" cy="32" r="3.4" fill="#0a0907" />
    </svg>
  );
}

export function App() {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [marketSeed, setMarketSeed] = useState<{ name: string; nameRu: string } | null>(null);

  useEffect(() => {
    if (!tabFromHash()) {
      try {
        window.history.replaceState(null, '', `#/${tab}`);
      } catch {
        /* ignore */
      }
    }
    const onHash = () => {
      const next = tabFromHash();
      if (next) setTab(next);
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const navigate = useCallback((id: TabId) => {
    setTab(id);
    if (window.location.hash !== `#/${id}`) window.location.hash = `#/${id}`;
    try {
      localStorage.setItem(LAST_TAB_KEY, id);
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openMarket = useCallback((seed: { name: string; nameRu: string }) => {
    setMarketSeed(seed);
    navigate('market');
  }, [navigate]);

  // Переход из рецепта в Хранилище к ресурсу: открываем карточку ресурса в Кодексе.
  const openCodexItem = useCallback((id: string) => {
    setTab('search');
    const nextHash = `#/search?item=${encodeURIComponent(id)}`;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    try {
      localStorage.setItem(LAST_TAB_KEY, 'search');
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Переход из ресурса Кодекса к мобу бестиария (и из бестиария к ресурсу).
  const openBestiaryEnemy = useCallback((id: string) => {
    setTab('bestiary');
    const nextHash = `#/bestiary?mob=${encodeURIComponent(id)}`;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    try {
      localStorage.setItem(LAST_TAB_KEY, 'bestiary');
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const activeLabel = TABS.find((t) => t.id === tab)?.label || '';

  return (
    <div class="app">
      <aside class="sidebar" aria-label="Навигация PrimeWiki">
        <div class="sidebar-inner">
          <button
            class="brand sidebar-brand"
            type="button"
            onClick={() => navigate('activities')}
            aria-label="На главную — Центр активностей"
          >
            <BrandMark id="brand-sidebar" />
            <span class="brand-text">
              <span class="brand-title">PrimeWiki</span>
              <span class="brand-sub">неофициальный PWA для Warframe</span>
            </span>
          </button>

          <nav class="tabs tabs-desktop" aria-label="Разделы приложения">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                class={`tab ${tab === t.id ? 'active' : ''}`}
                aria-current={tab === t.id ? 'page' : undefined}
                onClick={() => navigate(t.id)}
              >
                <Icon name={t.icon} size={19} />
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <div class="sidebar-foot">
            <span class="sidebar-foot-orn" aria-hidden="true" />
            <span class="sidebar-foot-title">Кодекс Тэнно</span>
            <span class="sidebar-foot-text">Активности, знания и инструменты Warframe — в одном месте.</span>
          </div>
        </div>
      </aside>

      <div class="shell">
        <header class="mobilebar">
          <div class="mobilebar-inner">
            <button
              class="brand"
              type="button"
              onClick={() => navigate('activities')}
              aria-label="На главную — Центр активностей"
            >
              <BrandMark id="brand-mobile" />
              <span class="brand-text">
                <span class="brand-title">PrimeWiki</span>
                <span class="brand-sub">неофициальный PWA для Warframe</span>
              </span>
            </button>
            <span class="mobilebar-current">{activeLabel}</span>
          </div>
        </header>

        {!online ? (
          <div class="offline-banner" role="status">
            <Icon name="wifiOff" size={16} /> Нет сети — показаны сохранённые данные, если они есть
          </div>
        ) : null}

        <main class="main">
          {tab === 'activities' ? <ActivitiesView /> : null}
          {tab === 'search' ? <CodexView onOpenMarket={openMarket} onOpenBestiary={openBestiaryEnemy} /> : null}
          {tab === 'bestiary' ? <BestiaryView onOpenCodexItem={openCodexItem} /> : null}
          {tab === 'vault' ? <VaultView onOpenMarket={openMarket} onOpenCodexItem={openCodexItem} /> : null}
          {tab === 'market' ? <MarketView seed={marketSeed} onSeedHandled={() => setMarketSeed(null)} /> : null}
          {tab === 'calculator' ? <CalculatorView /> : null}
          {tab === 'patches' ? <PatchesView /> : null}
          {tab === 'changes' ? <PatchChangesView /> : null}
        </main>

        <footer class="footer">
          <div class="footer-inner">
            <span>Фанатский неофициальный проект. Warframe и связанные названия принадлежат Digital Extremes.</span>
            <span class="footer-links">
              <a href="https://github.com/WFCD/warframe-items" target="_blank" rel="noopener noreferrer">данные: WFCD</a>
              <span class="muted">·</span>
              <a href="https://api.warframestat.us/" target="_blank" rel="noopener noreferrer">активности: warframestat.us</a>
              <span class="muted">·</span>
              <span class="footer-build" title="Время сборки загруженной версии. Если на сайте уже есть более новая, страница обновится сама.">
                сборка {formatBuildTime()}
              </span>
            </span>
          </div>
        </footer>
      </div>

      <nav class="tabs tabs-mobile" aria-label="Разделы приложения">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            class={`tab ${tab === t.id ? 'active' : ''}`}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => navigate(t.id)}
          >
            <Icon name={t.icon} size={21} />
            <span>{t.short || t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

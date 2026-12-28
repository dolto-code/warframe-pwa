import { useCallback, useEffect, useState } from 'preact/hooks';
import type { TabId } from './lib/types';
import { ActivitiesView } from './components/ActivitiesView';
import { SearchView } from './components/SearchView';
import { MarketView } from './components/MarketView';
import { CalculatorView } from './components/CalculatorView';
import { PatchesView } from './components/PatchesView';
import { VaultView } from './components/VaultView';
import { Icon } from './components/Icon';

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'activities', label: 'Активности', icon: 'activity' },
  { id: 'search', label: 'Поиск', icon: 'search' },
  { id: 'vault', label: 'Хранилище', icon: 'vault' },
  { id: 'market', label: 'Маркет', icon: 'tag' },
  { id: 'calculator', label: 'Калькулятор', icon: 'calculator' },
  { id: 'patches', label: 'Патчи', icon: 'news' },
];

const LAST_TAB_KEY = 'wf:lastTab';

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

function BrandMark() {
  return (
    <svg class="brand-mark" viewBox="0 0 64 64" width="38" height="38" aria-hidden="true">
      <defs>
        <linearGradient id="brand-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffe6a3" />
          <stop offset="0.55" stop-color="#e7b95a" />
          <stop offset="1" stop-color="#b47a24" />
        </linearGradient>
        <linearGradient id="brand-cyan" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#8ff4ff" />
          <stop offset="1" stop-color="#2aa6c9" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="#0b1020" stroke="url(#brand-cyan)" stroke-width="1.5" opacity="0.9" />
      <path d="M32 9c5.5 9.4 12.3 15.8 21 19-8.7 3.2-15.5 9.6-21 19-5.5-9.4-12.3-15.8-21-19 8.7-3.2 15.5-9.6 21-19Z" fill="none" stroke="url(#brand-gold)" stroke-width="2" />
      <path d="M32 19c3.2 5.8 7.3 9.9 13 13-5.7 3.1-9.8 7.2-13 13-3.2-5.8-7.3-9.9-13-13 5.7-3.1 9.8-7.2 13-13Z" fill="url(#brand-gold)" opacity="0.9" />
      <circle cx="32" cy="32" r="3.4" fill="#0b1020" />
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

  return (
    <div class="app">
      <header class="topbar">
        <div class="topbar-inner">
          <button class="brand" type="button" onClick={() => navigate('activities')} aria-label="На главную — Активности">
            <BrandMark />
            <span class="brand-text">
              <span class="brand-title">Тэнно<span class="brand-dot">·</span>Справка</span>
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
                <Icon name={t.icon} size={18} />
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </header>

      {!online ? (
        <div class="offline-banner" role="status">
          <Icon name="wifiOff" size={16} /> Нет сети — показаны сохранённые данные, если они есть
        </div>
      ) : null}

      <main class="main">
        {tab === 'activities' ? <ActivitiesView /> : null}
        {tab === 'search' ? <SearchView onOpenMarket={openMarket} /> : null}
        {tab === 'vault' ? <VaultView onOpenMarket={openMarket} /> : null}
        {tab === 'market' ? <MarketView seed={marketSeed} onSeedHandled={() => setMarketSeed(null)} /> : null}
        {tab === 'calculator' ? <CalculatorView /> : null}
        {tab === 'patches' ? <PatchesView /> : null}
      </main>

      <footer class="footer">
        <div class="footer-inner">
          <span>Фанатский неофициальный проект. Warframe и связанные названия принадлежат Digital Extremes.</span>
          <span class="footer-links">
            <a href="https://github.com/WFCD/warframe-items" target="_blank" rel="noopener noreferrer">данные: WFCD</a>
            <span class="muted">·</span>
            <a href="https://api.warframestat.us/" target="_blank" rel="noopener noreferrer">активности: warframestat.us</a>
          </span>
        </div>
      </footer>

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
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

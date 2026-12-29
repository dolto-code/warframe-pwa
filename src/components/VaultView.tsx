import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ItemDetail, SearchIndexItem, VaultData, VaultFormerItem, VaultItem } from '../lib/types';
import type { VaultTrader } from '../lib/api';
import { fetchVaultTrader } from '../lib/api';
import { loadCategoryItems, loadVault } from '../lib/data';
import { typeLabel } from '../lib/labels';
import { normalizeText } from '../lib/search';
import { resolveResurgence, rotationItems } from '../lib/vault';
import { Icon } from './Icon';
import { ItemModal } from './ItemModal';

interface Props {
  onOpenMarket: (seed: { name: string; nameRu: string }) => void;
  /** Переход из рецепта к ресурсу: открываем его карточку в Кодексе. */
  onOpenCodexItem?: (id: string) => void;
}

const VAULT_ICON_BASE = `${import.meta.env.BASE_URL}vault-icons/`;

/** Локальная миниатюра (быстро и без внешнего CDN); внешний image — запасной вариант. */
function vaultThumb(item: VaultItem): string | null {
  return item.icon ? `${VAULT_ICON_BASE}${item.icon}` : item.image;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function VaultView({ onOpenMarket, onOpenCodexItem }: Props) {
  const [data, setData] = useState<VaultData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [traderResult, setTraderResult] = useState<{ trader: VaultTrader | null; error: string | null } | null>(null);
  const [selected, setSelected] = useState<VaultItem | null>(null);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const vault = await loadVault();
      setData(vault);
      setGroupFilter('all');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить данные Хранилища');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // Текущая ротация Прайм-Возрождения (Вария). Если API недоступен — используем снимок.
  useEffect(() => {
    let cancelled = false;
    fetchVaultTrader()
      .then((trader) => {
        if (!cancelled) setTraderResult({ trader, error: null });
      })
      .catch((err) => {
        if (!cancelled) {
          setTraderResult({ trader: null, error: err instanceof Error ? err.message : 'API недоступен' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rotation = useMemo(() => {
    if (!data || !traderResult) return null;
    return resolveResurgence(traderResult.trader, data.items, data.resurgence);
  }, [data, traderResult]);

  const rotationNames = useMemo(() => new Set(rotation?.names || []), [rotation]);
  const rotationList = useMemo(
    () => (data && rotation ? rotationItems(data.items, rotation.names) : []),
    [data, rotation],
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalizeText(query);
    return data.items.filter((item) => {
      if (groupFilter !== 'all' && item.cat !== groupFilter) return false;
      if (!q) return true;
      const hay = normalizeText(`${item.nameRu} ${item.name} ${typeLabel(item.type || '')}`);
      return q.split(' ').every((token) => hay.includes(token));
    });
  }, [data, groupFilter, query]);

  const grouped = useMemo(() => {
    if (!data) return [];
    return data.groups
      .map((g) => ({ ...g, items: filtered.filter((i) => i.cat === g.slug) }))
      .filter((g) => g.items.length > 0);
  }, [data, filtered]);

  const isFiltering = groupFilter !== 'all' || query.trim().length > 0;

  const openItem = async (item: VaultItem) => {
    setSelected(item);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      if (item.manual) {
        setDetail({
          id: item.id,
          name: item.name,
          nameRu: item.nameRu,
          cat: item.cat,
          type: item.type,
          rarity: null,
          masteryReq: null,
          tradable: null,
          isPrime: true,
          vaulted: true,
          image: vaultThumb(item),
          description: item.descriptionRu || '',
          marketSlug: item.marketSlug,
          wikiUrl: item.wikiUrl || undefined,
          drops: [],
          dropTotal: 0,
        });
      } else {
        const items = await loadCategoryItems(item.cat);
        const found = items.get(item.id);
        if (!found) throw new Error('Предмет не найден в локальной базе');
        setDetail({ ...found, image: vaultThumb(item) || found.image });
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Ошибка загрузки карточки');
    } finally {
      setDetailLoading(false);
    }
  };

  const openFormer = (item: VaultFormerItem) => {
    if (!item.id) return;
    void openItem({
      id: item.id,
      name: item.name,
      nameRu: item.nameRu,
      cat: item.cat,
      type: item.type,
      image: null,
      icon: data?.items.find((i) => i.name === item.name)?.icon || null,
      masteryReq: null,
      marketSlug: null,
      wikiUrl: null,
    });
  };

  const selectedIndex: SearchIndexItem | null = selected
    ? { id: selected.id, name: selected.name, cat: selected.cat, type: selected.type || '', names: { ru: selected.nameRu } }
    : null;

  if (loading) {
    return (
      <div class="view">
        <div class="view-head">
          <div>
            <h1>Прайм Хранилище</h1>
            <p class="view-sub">Что сейчас находится в Прайм Хранилище Warframe и что доступно в Прайм-Возрождении</p>
          </div>
        </div>
        <div class="skeleton-line" />
        <div class="skeleton-grid">
          {[0, 1, 2, 3, 4, 5].map((i) => <div class="skeleton-card small" key={i} />)}
        </div>
        <div class="loading-line"><span class="spinner" /> Загружаем состав Хранилища…</div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div class="view">
        <div class="view-head">
          <div>
            <h1>Прайм Хранилище</h1>
            <p class="view-sub">Что сейчас находится в Прайм Хранилище Warframe и что доступно в Прайм-Возрождении</p>
          </div>
        </div>
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
          <h3>Хранилище не загрузилось</h3>
          <p>{loadError || 'Нет данных'}</p>
          <button class="btn btn-primary" type="button" onClick={() => void load()}>
            <Icon name="refresh" size={16} /> Повторить
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="view">
      <div class="view-head">
        <div>
          <h1>Прайм Хранилище</h1>
          <p class="view-sub">
            Что сейчас находится в Прайм Хранилище Warframe: состав Хранилища, доступное в Прайм-Возрождении и предметы, которые Хранилище уже покинули.
          </p>
        </div>
      </div>

      <div class="notice notice-muted">
        <Icon name="tip" size={16} />
        <span>
          <b>Прайм Хранилище</b> — архив Prime-предметов, убранных из таблиц дропа. Вернуть их можно в <b>Прайм-Возрождении</b> у Варии,
          купить у других игроков или получить по программе <b>«Легенды Прайм»</b> (она навсегда разблокировала часть старых предметов).
          Ниже — то, что находится в Хранилище сейчас; предметы из текущей ротации Возрождения отмечены отдельно.
        </span>
      </div>

      {rotation && rotationList.length > 0 ? (
        <section class="vault-rotation">
          <div class="vault-rotation-head">
            <div>
              <h2>Сейчас в Прайм-Возрождении</h2>
              <p class="muted small">
                {rotation.character || 'Вария'} · {rotation.location || 'Базар Мару (Марс)'}
                {rotation.expiry ? ` · до ${fmtDateTime(rotation.expiry)}` : ''}
              </p>
            </div>
            {rotation.source === 'api' ? (
              <span class="badge badge-good">ротация актуальна</span>
            ) : (
              <span class="badge badge-muted">снимок на {fmtDate(data.sourceDate)}</span>
            )}
          </div>
          <div class="vault-rotation-grid">
            {rotationList.map((item) => (
              <button key={item.id} type="button" class="vault-rotation-item" onClick={() => void openItem(item)}>
                <span class="vault-rotation-thumb">
                  <span class="vault-card-letter">{item.nameRu.slice(0, 1)}</span>
                  {vaultThumb(item) ? (
                    <img
                      src={vaultThumb(item) || undefined}
                      alt=""
                      decoding="async"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : null}
                </span>
                <span class="vault-rotation-text">
                  <b>{item.nameRu}</b>
                  <span class="result-latin">{item.name}</span>
                </span>
                <Icon name="chevronRight" size={15} />
              </button>
            ))}
          </div>
          {rotation.source === 'snapshot' ? (
            <p class="muted small">
              Не удалось обновить ротацию с warframestat.us — показан снимок на дату сборки ({fmtDate(data.sourceDate)}).
              {traderResult?.error ? ` Причина: ${traderResult.error}.` : ''}
            </p>
          ) : null}
        </section>
      ) : !rotation ? (
        <div class="vault-rotation vault-rotation-loading">
          <span class="spinner" /> Проверяем текущую ротацию Прайм-Возрождения…
        </div>
      ) : null}

      <div class="vault-toolbar">
        <div class="search-box">
          <Icon name="search" size={20} />
          <input
            type="search"
            value={query}
            onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
            placeholder="Поиск по Хранилищу: Атлас Прайм, Nikana Prime…"
            aria-label="Поиск по Прайм Хранилищу"
            autoComplete="off"
            spellcheck={false}
          />
          {query ? (
            <button class="icon-btn" type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>
              <Icon name="close" size={18} />
            </button>
          ) : null}
        </div>
        <div class="filter-chips filter-row" role="tablist" aria-label="Категория предметов в Хранилище">
          <button
            type="button"
            role="tab"
            aria-selected={groupFilter === 'all'}
            class={`chip-btn ${groupFilter === 'all' ? 'active' : ''}`}
            onClick={() => setGroupFilter('all')}
          >
            Все ({data.items.length})
          </button>
          {data.groups.map((g) => (
            <button
              key={g.slug}
              type="button"
              role="tab"
              aria-selected={groupFilter === g.slug}
              class={`chip-btn ${groupFilter === g.slug ? 'active' : ''}`}
              onClick={() => setGroupFilter(g.slug)}
            >
              {g.label} ({g.count})
            </button>
          ))}
        </div>
      </div>

      <div class="result-meta">
        {isFiltering
          ? `Найдено: ${filtered.length} из ${data.items.length}${query.trim() ? ` · запрос «${query.trim()}»` : ''}`
          : `В Хранилище сейчас: ${data.items.length} предметов · состав на ${fmtDate(data.sourceDate)}`}
      </div>

      {grouped.length === 0 ? (
        <div class="state-panel">
          <Icon name="search" size={28} />
          <h3>Ничего не найдено</h3>
          <p>Попробуй другое название или сбрось фильтр категории. Например, «Атлас Прайм», «Nikana Prime» или «Баллистика».</p>
          <button
            class="btn btn-primary"
            type="button"
            onClick={() => {
              setQuery('');
              setGroupFilter('all');
            }}
          >
            <Icon name="refresh" size={16} /> Сбросить поиск
          </button>
        </div>
      ) : (
        <div class="vault-groups">
          {grouped.map((group) => (
            <section class="vault-group" key={group.slug}>
              <div class="vault-group-head">
                <h2>{group.label}</h2>
                <span class="muted small">{group.items.length}</span>
              </div>
              <div class="vault-grid">
                {group.items.map((item) => {
                  const availableNow = rotationNames.has(item.name);
                  return (
                    <button key={item.id} type="button" class="vault-card" onClick={() => void openItem(item)}>
                      <span class="vault-card-thumb">
                        <span class="vault-card-letter">{item.nameRu.slice(0, 1)}</span>
                        {vaultThumb(item) ? (
                          <img
                            src={vaultThumb(item) || undefined}
                            alt=""
                            decoding="async"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                      </span>
                      <span class="vault-card-body">
                        <span class="vault-card-name">{item.nameRu}</span>
                        {item.nameRu !== item.name ? <span class="result-latin">{item.name}</span> : null}
                        <span class="badge-row">
                          {item.type ? <span class="badge badge-muted">{typeLabel(item.type)}</span> : null}
                          {item.masteryReq ? <span class="badge badge-muted">Мастерство: {item.masteryReq}</span> : null}
                          {availableNow ? (
                            <span class="badge badge-good">Доступно сейчас</span>
                          ) : (
                            <span class="badge badge-danger">В Хранилище</span>
                          )}
                        </span>
                        {item.note ? <span class="vault-card-note">{item.note}</span> : null}
                      </span>
                      <Icon name="chevronRight" size={16} />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {data.formerly.length > 0 ? (
        <details class="assumptions vault-former">
          <summary><Icon name="warning" size={16} /> Бывшие в Хранилище ({data.formerly.length})</summary>
          <p class="muted small">
            Эти Prime-предметы были в Хранилище, но больше в него не входят. С 9 декабря 2026 года программа «Легенды Прайм» навсегда
            разблокировала часть старых предметов; ещё несколько было снято с хранения ранее — они могут вернуться в Прайм-Возрождение.
          </p>
          <div class="vault-former-grid">
            {data.formerly.map((item) => (
              <button
                key={item.id || item.name}
                type="button"
                class={`vault-former-item ${item.primeLegend ? 'is-legend' : ''}`}
                title={item.note || (item.primeLegend ? 'Доступно по программе «Легенды Прайм»' : 'Снято с хранения; может вернуться в Прайм-Возрождение')}
                onClick={() => openFormer(item)}
              >
                <span class="vault-former-name">{item.nameRu}</span>
                <span class={`badge ${item.primeLegend ? 'badge-gold' : 'badge-muted'}`}>
                  {item.primeLegend ? 'Легенды Прайм' : 'Снято с хранения'}
                </span>
              </button>
            ))}
          </div>
        </details>
      ) : null}

      <p class="muted small vault-source">
        Состав Хранилища — по таблице{' '}
        <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer">Prime Vault на WARFRAME Wiki</a>{' '}
        и данным WFCD, актуально на {fmtDate(data.sourceDate)}. Ротация Прайм-Возрождения:{' '}
        {rotation?.source === 'api' ? 'warframestat.us (обновляется при открытии вкладки)' : 'снимок на дату сборки'}.{' '}
        Предметы в Хранилище меняются с обновлениями игры.
      </p>

      {selected && selectedIndex ? (
        <ItemModal
          item={selectedIndex}
          detail={detail}
          loading={detailLoading}
          error={detailError}
          onClose={() => setSelected(null)}
          onOpenItem={
            onOpenCodexItem
              ? (id) => {
                  setSelected(null);
                  onOpenCodexItem(id);
                }
              : undefined
          }
          onOpenMarket={(seed) => {
            setSelected(null);
            onOpenMarket(seed);
          }}
        />
      ) : null}
    </div>
  );
}

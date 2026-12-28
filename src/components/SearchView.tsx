import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ItemDetail, RecipeInfo, SearchIndexItem } from '../lib/types';
import { loadCategoryItems, loadSearchIndex } from '../lib/data';
import { SEARCH_FILTERS, matchesFilter, searchItems } from '../lib/search';
import {
  catLabel,
  elementLabel,
  localizeStatText,
  polarityLabel,
  rarityClass,
  rarityLabel,
  typeLabel,
} from '../lib/labels';
import { fmtInt, fmtNum, fmtPercent } from '../lib/format';
import { Icon } from './Icon';

interface Props {
  onOpenMarket: (seed: { name: string; nameRu: string }) => void;
}

/** Сколько предметов показываем сразу; остальные — по кнопке «Развернуть». */
const PAGE_SIZE = 10;

function itemLabel(item: SearchIndexItem): string {
  return item.names.ru || item.name;
}

function dropGroups(detail: ItemDetail): { label: string; items: ItemDetail['drops'] }[] {
  const groups = new Map<string, ItemDetail['drops']>();
  for (const d of detail.drops) {
    const key = d.group || '';
    const arr = groups.get(key) || [];
    arr.push(d);
    groups.set(key, arr);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }));
}

function buildTimeText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `${Math.round(seconds)} с`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} мин`;
  if (seconds < 86400) {
    const hours = seconds / 3600;
    return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} ч`;
  }
  const days = seconds / 86400;
  return `${Number.isInteger(days) ? days : days.toFixed(1)} дн.`;
}

/** Раскрывающийся список ингредиентов; вложенные чертежи тоже можно раскрыть. */
function RecipeDetails({ recipe, depth = 0 }: { recipe: RecipeInfo; depth?: number }) {
  return (
    <div class={`recipe-craft ${depth > 0 ? 'recipe-craft-nested' : ''}`}>
      {depth === 0 ? <div class="recipe-craft-label">Нужно для крафта</div> : null}
      <ul class="recipe-ingredients">
        {recipe.ingredients.map((ing, i) => (
          <li key={`${ing.name}-${i}`}>
            {ing.craft ? (
              <details class="recipe-details recipe-sub">
                <summary class="recipe-row">
                  <span class="recipe-name">{ing.name}</span>
                  <span class="recipe-side">
                    <b>×{fmtInt(ing.count)}</b>
                    <span class="recipe-toggle">
                      <span class="label-closed">Развернуть</span>
                      <span class="label-open">Свернуть</span>
                      <Icon name="chevronDown" size={14} />
                    </span>
                  </span>
                </summary>
                <RecipeDetails recipe={ing.craft} depth={depth + 1} />
              </details>
            ) : (
              <div class="recipe-row">
                <span class="recipe-name">{ing.name}</span>
                <span class="recipe-side"><b>×{fmtInt(ing.count)}</b></span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {recipe.credits || recipe.buildTime ? (
        <div class="recipe-craft-meta">
          {recipe.credits ? <span>Сборка: {fmtInt(recipe.credits)} кредитов</span> : null}
          {recipe.buildTime ? <span>Время: {buildTimeText(recipe.buildTime)}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export function ItemModal({
  item,
  detail,
  loading,
  error,
  onClose,
  onOpenMarket,
}: {
  item: SearchIndexItem;
  detail: ItemDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onOpenMarket: Props['onOpenMarket'];
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const d = detail;
  const title = d?.nameRu || itemLabel(item);

  return (
    <div class="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Предмет: ${title}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="modal-head">
          <div class="modal-title-row">
            <div class="modal-icon" aria-hidden="true">
              {d?.image ? (
                <img
                  src={d.image}
                  alt=""
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <span class="icon-placeholder">{(d?.name || item.name).slice(0, 1)}</span>
              )}
            </div>
            <div class="modal-heading">
              <h2>{title}</h2>
              {d && d.name && d.name !== title ? <div class="latin-name">{d.name}</div> : null}
              <div class="badge-row">
                <span class="badge">{catLabel(d?.cat || item.cat)}</span>
                {(d?.type || item.type) ? <span class="badge badge-muted">{typeLabel(d?.type || item.type)}</span> : null}
                {d?.rarity ? <span class={`badge rarity-${rarityClass(d.rarity)}`}>{rarityLabel(d.rarity)}</span> : null}
                {d?.isPrime ? <span class="badge badge-gold">Prime</span> : null}
                {d?.vaulted ? <span class="badge badge-danger">В хранилище</span> : null}
                {d?.formerVaulted ? (
                  <span class="badge badge-gold">{d.primeLegend ? 'Легенды Прайм' : 'Больше не в хранилище'}</span>
                ) : null}
                {d?.masteryReq ? <span class="badge badge-muted">Мастерство: {d.masteryReq}</span> : null}
                {d?.tradable === true ? <span class="badge badge-muted">Обмен</span> : null}
              </div>
            </div>
          </div>
          <button class="icon-btn" type="button" onClick={onClose} aria-label="Закрыть" ref={closeRef}>
            <Icon name="close" size={20} />
          </button>
        </div>

        <div class="modal-body">
          {loading ? (
            <div class="loading-line"><span class="spinner" /> Загружаем карточку…</div>
          ) : error ? (
            <div class="state-panel error-panel">
              <Icon name="warning" size={24} />
              <p>{error}</p>
            </div>
          ) : d ? (
            <>
              {d.description ? <p class="item-desc">{d.description}</p> : null}
              {d.descriptionEn ? (
                <details class="en-desc">
                  <summary>Оригинальное описание (EN)</summary>
                  <p>{d.descriptionEn}</p>
                </details>
              ) : null}

              {d.stats ? (
                <section class="detail-section">
                  <h3>Характеристики</h3>
                  <div class="stat-grid">
                    {d.stats.totalDamage !== null ? <div><span>Урон</span><b>{fmtNum(d.stats.totalDamage, 1)}</b></div> : null}
                    {d.stats.critChance !== null ? <div><span>Шанс крита</span><b>{fmtPercent(d.stats.critChance, 1)}</b></div> : null}
                    {d.stats.critMult !== null ? <div><span>Множитель крита</span><b>×{fmtNum(d.stats.critMult, 2)}</b></div> : null}
                    {d.stats.statusChance !== null ? <div><span>Шанс статуса</span><b>{fmtPercent(d.stats.statusChance, 1)}</b></div> : null}
                    {d.stats.fireRate !== null ? <div><span>Скорость стрельбы</span><b>{fmtNum(d.stats.fireRate, 2)}</b></div> : null}
                    {d.stats.magazine !== null ? <div><span>Магазин</span><b>{fmtInt(d.stats.magazine)}</b></div> : null}
                    {d.stats.reload !== null ? <div><span>Перезарядка</span><b>{fmtNum(d.stats.reload, 2)} с</b></div> : null}
                    {d.stats.multishot !== null ? <div><span>Мультишот</span><b>{fmtNum(d.stats.multishot, 2)}</b></div> : null}
                    {d.stats.accuracy !== null ? <div><span>Точность</span><b>{fmtNum(d.stats.accuracy, 1)}</b></div> : null}
                    {d.stats.trigger ? <div><span>Тип огня</span><b>{d.stats.trigger}</b></div> : null}
                  </div>
                  {Object.keys(d.stats.types).length > 0 ? (
                    <div class="damage-types">
                      {Object.entries(d.stats.types).map(([k, v]) => (
                        <span class="type-chip" key={k}>
                          {elementLabel(k)} <b>{fmtNum(v, 2)}</b>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {d.frame ? (
                <section class="detail-section">
                  <h3>Базовые показатели</h3>
                  <div class="stat-grid">
                    {d.frame.health !== null ? <div><span>Здоровье</span><b>{fmtInt(d.frame.health)}</b></div> : null}
                    {d.frame.shield !== null ? <div><span>Щиты</span><b>{fmtInt(d.frame.shield)}</b></div> : null}
                    {d.frame.armor !== null ? <div><span>Броня</span><b>{fmtInt(d.frame.armor)}</b></div> : null}
                    {d.frame.energy !== null ? <div><span>Энергия</span><b>{fmtInt(d.frame.energy)}</b></div> : null}
                    {d.frame.sprintSpeed !== null ? <div><span>Скорость бега</span><b>{fmtNum(d.frame.sprintSpeed, 2)}</b></div> : null}
                  </div>
                </section>
              ) : null}

              {d.mod ? (
                <section class="detail-section">
                  <h3>Мод</h3>
                  <div class="stat-grid">
                    <div><span>Редкость</span><b>{rarityLabel(d.mod.rarity) || '—'}</b></div>
                    <div><span>Полярность</span><b>{polarityLabel(d.mod.polarity)}</b></div>
                    <div><span>Базовая цена</span><b>{d.mod.drain ?? '—'}</b></div>
                    <div><span>Макс. ранг</span><b>{d.mod.maxRank}</b></div>
                  </div>
                  {d.mod.stats.length > 0 ? (
                    <div class="mod-stats">
                      {d.mod.stats.map((s, i) => <div key={i}>{localizeStatText(s)}</div>)}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {d.arcane ? (
                <section class="detail-section">
                  <h3>Аркан</h3>
                  <div class="stat-grid">
                    <div><span>Редкость</span><b>{rarityLabel(d.arcane.rarity) || '—'}</b></div>
                    <div><span>Макс. ранг</span><b>{d.arcane.maxRank}</b></div>
                  </div>
                  {d.arcane.stats.length > 0 ? (
                    <div class="mod-stats">
                      {d.arcane.stats.map((s, i) => <div key={i}>{localizeStatText(s)}</div>)}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {d.recipe && d.recipe.length > 0 ? (
                <section class="detail-section">
                  <h3>Рецепт</h3>
                  <ul class="recipe-list">
                    {d.recipe.map((r, i) => (
                      <li class="recipe-item" key={`${r.name}-${i}`}>
                        {r.craft ? (
                          <details class="recipe-details">
                            <summary class="recipe-row">
                              <span class="recipe-name">{r.name}</span>
                              <span class="recipe-side">
                                <b>×{fmtInt(r.count)}</b>
                                <span class="recipe-toggle">
                                  <span class="label-closed">Развернуть</span>
                                  <span class="label-open">Свернуть</span>
                                  <Icon name="chevronDown" size={14} />
                                </span>
                              </span>
                            </summary>
                            <RecipeDetails recipe={r.craft} />
                          </details>
                        ) : (
                          <div class="recipe-row">
                            <span class="recipe-name">{r.name}</span>
                            <span class="recipe-side"><b>×{fmtInt(r.count)}</b></span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {d.recipe.some((r) => r.craft) ? (
                    <p class="muted small recipe-hint">
                      Нажмите «Развернуть» у компонента, чтобы увидеть ресурсы и стоимость его крафта.
                    </p>
                  ) : null}
                </section>
              ) : null}

              {d.relicRewards && d.relicRewards.length > 0 ? (
                <section class="detail-section">
                  <h3>Содержимое реликвии</h3>
                  <ul class="drop-list">
                    {d.relicRewards.map((r, i) => (
                      <li key={`${r.name}-${i}`}>
                        <span>{r.name}</span>
                        <span class="drop-chance">{fmtNum(r.chance, 2)}%</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {d.acquisition && d.acquisition.lines.length > 0 ? (
                <section class="detail-section acquisition-section">
                  <h3>Как получить</h3>
                  <ul class="acquisition-list">
                    {d.acquisition.lines.map((line, i) => <li key={i}>{line}</li>)}
                  </ul>
                  {d.acquisition.source ? (
                    <p class="acquisition-source muted small">
                      Источник:{' '}
                      <a href={d.acquisition.source.url} target="_blank" rel="noopener noreferrer">
                        {d.acquisition.source.label} <Icon name="external" size={12} />
                      </a>
                    </p>
                  ) : null}
                </section>
              ) : null}

              {d.drops.length > 0 || !d.acquisition ? (
                <section class="detail-section">
                  <h3>Где найти{d.dropTotal ? ` (${d.dropTotal} источников)` : ''}</h3>
                  {d.drops.length === 0 ? (
                    <p class="muted small">Совпадений в официальных таблицах дропа не найдено. Предмет может покупаться, крафтиться, выдаваться за задания или событийно.</p>
                  ) : (
                    dropGroups(d).map((group) => (
                      <div class="drop-group" key={group.label || 'base'}>
                        {group.label ? <h4>{group.label}</h4> : null}
                        <ul class="drop-list">
                          {group.items.map((drop, i) => (
                            <li key={`${drop.place}-${i}`}>
                              <span class="drop-place">{drop.place}</span>
                              <span class="drop-meta">
                                {drop.rarity ? <span class={`rarity-text rarity-${rarityClass(drop.rarity)}`}>{rarityLabel(drop.rarity)}</span> : null}
                                <span class="drop-chance">{fmtNum(drop.chance, 2)}%</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                  {d.dropTotal > d.drops.length ? (
                    <p class="muted small">
                      Показано {d.drops.length} из {d.dropTotal} источников (самые высокие шансы). Названия локаций — на английском, как в официальных таблицах.
                    </p>
                  ) : null}
                  {d.recipe && d.recipe.length > 0 && d.drops.length > 0 ? (
                    <p class="muted small">Часть предметов получается крафтом; дропы показаны по компонентам.</p>
                  ) : null}
                </section>
              ) : null}
            </>
          ) : (
            <div class="state-panel"><Icon name="warning" size={24} /><p>Не удалось открыть карточку предмета.</p></div>
          )}
        </div>

        <div class="modal-foot">
          {d ? (
            <button
              class="btn btn-primary"
              type="button"
              onClick={() => onOpenMarket({ name: d.name, nameRu: d.nameRu })}
            >
              Цены на маркете <Icon name="chevronRight" size={16} />
            </button>
          ) : null}
          {d?.wikiUrl ? (
            <a class="btn btn-ghost" href={d.wikiUrl} target="_blank" rel="noopener noreferrer">
              Вики <Icon name="external" size={14} />
            </a>
          ) : null}
          <button class="btn btn-ghost" type="button" onClick={onClose}>Закрыть</button>
        </div>
      </div>
    </div>
  );
}

export function SearchView({ onOpenMarket }: Props) {
  const [index, setIndex] = useState<SearchIndexItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(() => {
    try {
      return new URLSearchParams(window.location.hash.split('?')[1] || '').get('q') || '';
    } catch {
      return '';
    }
  });
  const [filter, setFilter] = useState(() => {
    try {
      return new URLSearchParams(window.location.hash.split('?')[1] || '').get('cat') || 'all';
    } catch {
      return 'all';
    }
  });
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<SearchIndexItem | null>(null);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const deepLinkHandled = useRef(false);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setIndex(await loadSearchIndex());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить базу предметов');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // Глубокие ссылки: #/search?q=Некрос и #/search?item=<uniqueName>.
  useEffect(() => {
    if (!index || deepLinkHandled.current) return;
    try {
      const itemId = new URLSearchParams(window.location.hash.split('?')[1] || '').get('item');
      if (itemId) {
        deepLinkHandled.current = true;
        const found = index.find((i) => i.id === itemId);
        if (found) {
          if (!query) setQuery(found.names.ru || found.name);
          void openItem(found);
        }
      }
    } catch {
      /* ignore malformed hash */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const outcome = useMemo(() => {
    if (!index) return null;
    const q = query.trim();
    if (!q) {
      const list = index.filter((item) => matchesFilter(item.cat, filter));
      return { items: list, total: list.length };
    }
    return searchItems(index, q, filter, index.length);
  }, [index, query, filter]);

  // При смене запроса или категории снова показываем первые 10 предметов.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, filter]);

  const visibleItems = outcome ? outcome.items.slice(0, visibleCount) : [];
  const hasMore = outcome ? visibleItems.length < outcome.total : false;

  const openItem = async (item: SearchIndexItem) => {
    setSelected(item);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const items = await loadCategoryItems(item.cat);
      const found = items.get(item.id);
      if (!found) throw new Error('Предмет не найден в локальной базе');
      setDetail(found);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Ошибка загрузки карточки');
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading) {
    return (
      <div class="view">
        <div class="view-head">
          <div><h1>Поиск по предметам</h1><p class="view-sub">Сжатая база знаний: что это, где выпадает и с каким шансом</p></div>
        </div>
        <div class="skeleton-line" />
        <div class="skeleton-grid">
          {[0, 1, 2, 3, 4, 5].map((i) => <div class="skeleton-card small" key={i} />)}
        </div>
        <div class="loading-line"><span class="spinner" /> Загружаем индекс предметов…</div>
      </div>
    );
  }

  if (loadError || !index) {
    return (
      <div class="view">
        <div class="view-head">
          <div><h1>Поиск по предметам</h1><p class="view-sub">Сжатая база знаний: что это, где выпадает и с каким шансом</p></div>
        </div>
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
          <h3>База предметов не загрузилась</h3>
          <p>{loadError || 'Неизвестная ошибка'}</p>
          <button class="btn btn-primary" type="button" onClick={() => void load()}><Icon name="refresh" size={16} /> Повторить</button>
        </div>
      </div>
    );
  }

  return (
    <div class="view">
      <div class="view-head">
        <div>
          <h1>Поиск по предметам</h1>
          <p class="view-sub">
            Что это, где выпадает и как получить. Все предметы показаны сразу — по 10, остальные открываются кнопкой «Развернуть».
            Поиск работает по официальным названиям на 14 языках.
          </p>
        </div>
      </div>

      <div class="search-box">
        <Icon name="search" size={20} />
        <input
          type="search"
          value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          placeholder="Например: Некрос Прайм, Braton Prime, Зазубрины, Axi A1…"
          aria-label="Поиск по предметам"
          autoComplete="off"
          spellcheck={false}
        />
        {query ? (
          <button class="icon-btn" type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>
            <Icon name="close" size={18} />
          </button>
        ) : null}
      </div>

      <div class="filter-chips filter-row" role="tablist" aria-label="Категория предметов">
        {SEARCH_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            class={`chip-btn ${filter === f.id ? 'active' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {outcome ? (
        outcome.total === 0 ? (
          <div class="state-panel">
            <Icon name="search" size={28} />
            <h3>Ничего не найдено</h3>
            <p>Проверь написание или попробуй другое название — можно искать на русском или английском. Например, «Некрос Прайм» или «Serration».</p>
          </div>
        ) : (
          <>
            <div class="result-meta">
              {query.trim() ? `Найдено: ${outcome.total}` : `Все предметы: ${outcome.total}`}
              {' · '}показано {visibleItems.length} из {outcome.total}
            </div>
            <ul class="result-list">
              {visibleItems.map((item) => (
                <li key={item.id}>
                  <button type="button" class="result-item" onClick={() => void openItem(item)}>
                    <span class="result-main">
                      <span class="result-name">{itemLabel(item)}</span>
                      {item.names.ru && item.name !== item.names.ru ? <span class="result-latin">{item.name}</span> : null}
                    </span>
                    <span class="result-tags">
                      <span class="badge">{catLabel(item.cat)}</span>
                      {item.type ? <span class="badge badge-muted">{typeLabel(item.type)}</span> : null}
                    </span>
                    <Icon name="chevronRight" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            {hasMore ? (
              <div class="load-more-wrap">
                <button
                  type="button"
                  class="btn btn-ghost load-more-btn"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  Развернуть <Icon name="chevronDown" size={16} />
                </button>
                <span class="muted small">
                  ещё {Math.min(PAGE_SIZE, outcome.total - visibleItems.length)} из {outcome.total - visibleItems.length}
                </span>
              </div>
            ) : (
              <div class="load-more-wrap load-more-done muted small">Показаны все {outcome.total} предметов</div>
            )}
          </>
        )
      ) : null}

      {selected ? (
        <ItemModal
          item={selected}
          detail={detail}
          loading={detailLoading}
          error={detailError}
          onClose={() => setSelected(null)}
          onOpenMarket={(seed) => {
            setSelected(null);
            onOpenMarket(seed);
          }}
        />
      ) : null}
    </div>
  );
}

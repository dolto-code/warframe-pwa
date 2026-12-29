import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type {
  PatchChangeBlock,
  PatchChangeItem,
  PatchChangesData,
  PatchComparison,
  PatchStatChange,
} from '../lib/types';
import { loadPatchChanges } from '../lib/data';
import { formatDate } from '../lib/format';
import {
  buildChangeFilters,
  changeDeltaLabel,
  changeDirectionGlyph,
  changeImageUrl,
  changeToneClass,
  comparisonFromHash,
  filterChangeItems,
  findComparison,
  formatChangeNow,
  formatPatchDate,
  formatStatValue,
} from '../lib/changes';
import { Icon } from './Icon';

const VIEW_SUB =
  'Что изменилось по сравнению с предыдущим патчем: характеристики, цены и новое снаряжение — в одном месте.';

/** Строка «характеристика: было → стало». Для нового предмета — просто значение. */
function ChangeRow({ change, base = false }: { change: PatchStatChange; base?: boolean }) {
  const toneClass = changeToneClass(change.tone);
  const glyph = changeDirectionGlyph(change.direction);
  const delta = changeDeltaLabel(change);
  const deltaTitle = change.unit === '%' ? 'Изменение в процентных пунктах' : undefined;
  const nowText = formatChangeNow(change, base);
  return (
    <li class={`chg-row ${toneClass}${base ? ' is-base' : ''}`}>
      <div class="chg-row-top">
        <span class="chg-row-label">{change.label}</span>
        {!base && delta ? (
          <span class="chg-delta" title={deltaTitle}>
            {glyph ? (
              <span class="chg-delta-glyph" aria-hidden="true">
                {glyph}
              </span>
            ) : null}
            {delta}
          </span>
        ) : null}
      </div>
      <div class="chg-row-values">
        {base ? (
          <span class="chg-now">{nowText}</span>
        ) : (
          <>
            <span class="chg-was">{formatStatValue(change.from, change.unit)}</span>
            <span class="chg-arrow" aria-hidden="true">
              <Icon name="arrowRight" size={13} />
            </span>
            <span class="chg-now">{nowText}</span>
          </>
        )}
      </div>
      {change.detail ? <div class="chg-row-detail">{change.detail}</div> : null}
    </li>
  );
}

function ModCard({ item }: { item: PatchChangeItem }) {
  return (
    <article class={`chg-card chg-mod-card${item.isNew ? ' is-new' : ''}`}>
      <div class="chg-mod-head">
        <span class="chg-mod-art">
          <img
            src={changeImageUrl(item.image)}
            alt=""
            width="64"
            height="64"
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        </span>
        <div class="chg-mod-id">
          <div class="chg-card-top">
            <span class="chg-cat">{item.category}</span>
            {item.tag ? <span class={`chg-tag chg-tag--${item.tagKey || 'neutral'}`}>{item.tag}</span> : null}
            {item.badge ? <span class={`chg-badge chg-badge--${item.badgeTone || 'gold'}`}>{item.badge}</span> : null}
          </div>
          <h3 class="chg-name">{item.nameRu}</h3>
          <span class="chg-name-en">{item.name}</span>
        </div>
      </div>
      <ul class="chg-rows">
        {item.changes.map((change) => (
          <ChangeRow key={change.key} change={change} base={item.isNew} />
        ))}
      </ul>
    </article>
  );
}

function WeaponCard({ item }: { item: PatchChangeItem }) {
  return (
    <article class={`chg-card chg-weapon-card${item.isNew ? ' is-new' : ''}${item.before ? ' has-before' : ''}`}>
      <div class="chg-weapon-head">
        <div class="chg-card-top">
          <span class="chg-cat">{item.category}</span>
          {item.badge ? <span class={`chg-badge chg-badge--${item.badgeTone || 'gold'}`}>{item.badge}</span> : null}
          {item.meta ? <span class="chg-meta">{item.meta}</span> : null}
        </div>
        {item.before ? (
          <>
            <h3 class="chg-name">
              {item.before.nameRu}
              <span class="chg-name-arrow" aria-hidden="true"> → </span>
              {item.nameRu}
            </h3>
            <span class="chg-name-en">
              {item.before.name} → {item.name}
            </span>
          </>
        ) : (
          <>
            <h3 class="chg-name">{item.nameRu}</h3>
            <span class="chg-name-en">{item.name}</span>
          </>
        )}
      </div>
      <div class="chg-weapon-art" aria-hidden="true">
        {item.before ? (
          <div class="chg-weapon-pair">
            <div class="chg-weapon-side chg-weapon-side--before">
              <img
                src={changeImageUrl(item.before.image)}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <span class="chg-weapon-caption">
                <small>Было</small>
                {item.before.nameRu}
              </span>
            </div>
            <span class="chg-weapon-arrow">
              <Icon name="arrowRight" size={20} />
            </span>
            <div class="chg-weapon-side chg-weapon-side--after">
              <img src={changeImageUrl(item.image)} alt="" loading="lazy" decoding="async" draggable={false} />
              <span class="chg-weapon-caption">
                <small>Стало</small>
                {item.nameRu}
              </span>
            </div>
          </div>
        ) : (
          <div class="chg-weapon-solo">
            <img src={changeImageUrl(item.image)} alt="" loading="lazy" decoding="async" draggable={false} />
          </div>
        )}
      </div>
      <ul class="chg-rows">
        {item.changes.map((change) => (
          <ChangeRow key={change.key} change={change} base={item.isNew} />
        ))}
      </ul>
      {item.description ? <p class="chg-weapon-desc">{item.description}</p> : null}
    </article>
  );
}

function ValueCard({ item }: { item: PatchChangeItem }) {
  return (
    <article class="chg-value-card">
      <div class="chg-value-art" aria-hidden="true">
        <img src={changeImageUrl(item.image)} alt="" loading="lazy" decoding="async" draggable={false} />
      </div>
      <div class="chg-value-body">
        <div class="chg-card-top">
          <span class="chg-cat">{item.category}</span>
          {item.badge ? <span class={`chg-badge chg-badge--${item.badgeTone || 'gold'}`}>{item.badge}</span> : null}
        </div>
        <h3 class="chg-name">{item.nameRu}</h3>
        <span class="chg-name-en">{item.name}</span>
        {item.description ? <p class="chg-value-desc">{item.description}</p> : null}
        <ul class="chg-rows">
          {item.changes.map((change) => (
            <ChangeRow key={change.key} change={change} />
          ))}
        </ul>
      </div>
    </article>
  );
}

interface BlockProps {
  block: PatchChangeBlock;
  filter: string;
  onFilter: (key: string) => void;
}

function ChangeBlockView({ block, filter, onFilter }: BlockProps) {
  const filters = useMemo(() => (block.filterable ? buildChangeFilters(block.items) : []), [block]);
  const items = useMemo(() => filterChangeItems(block.items, filter), [block, filter]);
  const columns = block.columns || 3;
  return (
    <section class={`section chg-block chg-block--${block.kind}`} id={`chg-${block.id}`}>
      <div class="section-head chg-block-head">
        <div class="section-title-wrap">
          <span class="section-icon">
            <Icon name={block.icon} size={19} />
          </span>
          <div class="chg-block-title">
            <h2>
              {block.title}
              {block.kind !== 'values' ? <span class="chg-count">{block.items.length}</span> : null}
            </h2>
            {block.subtitle ? <p class="section-sub">{block.subtitle}</p> : null}
          </div>
        </div>
        {block.legend ? (
          <div class="chg-legend" aria-label="Обозначения изменений">
            {block.legendMode === 'price' ? (
              <>
                <span class="chg-legend-item is-good">
                  <span aria-hidden="true">↓</span> дешевле
                </span>
                <span class="chg-legend-item is-bad">
                  <span aria-hidden="true">↑</span> дороже
                </span>
              </>
            ) : (
              <>
                <span class="chg-legend-item is-good">
                  <span aria-hidden="true">↑</span> повышение
                </span>
                <span class="chg-legend-item is-bad">
                  <span aria-hidden="true">↓</span> понижение
                </span>
              </>
            )}
          </div>
        ) : null}
      </div>

      {block.filterable && filters.length > 1 ? (
        <div class="filter-chips chg-filters" role="tablist" aria-label={`Фильтр: ${block.title}`}>
          {filters.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={filter === entry.key}
              class={`chip-btn chg-filter ${filter === entry.key ? 'active' : ''}`}
              onClick={() => onFilter(entry.key)}
            >
              {entry.label}
              <span class="chg-filter-count">{entry.count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <p class="chg-empty">В этой группе пока нет изменений.</p>
      ) : block.kind === 'values' ? (
        <div class="chg-values">
          {items.map((item) => (
            <ValueCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <div class={`chg-grid chg-grid--${columns}`}>
          {items.map((item) =>
            block.kind === 'weapons' ? <WeaponCard key={item.id} item={item} /> : <ModCard key={item.id} item={item} />,
          )}
        </div>
      )}

      {block.note ? (
        <p class="chg-block-note">
          <Icon name="tip" size={14} />
          <span>{block.note}</span>
        </p>
      ) : null}
    </section>
  );
}

function ComparisonBanner({
  comparison,
  comparisons,
  onSelect,
}: {
  comparison: PatchComparison;
  comparisons: PatchComparison[];
  onSelect: (id: string) => void;
}) {
  const prev = comparison.previous;
  const cur = comparison.current;
  return (
    <section
      class="chg-compare"
      aria-label={`Сравнение патчей: ${prev.nameRu} → ${cur.nameRu}`}
      data-comparison={comparison.id}
    >
      <div class="chg-compare-bar">
        <div class="chg-switcher" role="tablist" aria-label="Доступные сравнения патчей">
          {comparisons.map((entry) => {
            const isActive = entry.id === comparison.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                class={`chip-btn chg-switch ${isActive ? 'active' : ''}`}
                onClick={() => onSelect(entry.id)}
                title={entry.tagline}
              >
                <Icon name="changes" size={14} />
                <span class="chg-switch-label">{entry.label}</span>
              </button>
            );
          })}
        </div>
        <div class="chg-counters" aria-label="Кратко об изменениях">
          {comparison.counters.map((counter) => (
            <span class="chg-counter" key={`${counter.label}-${counter.value}`}>
              <strong>{counter.value}</strong>
              <span>{counter.label}</span>
            </span>
          ))}
        </div>
      </div>

      <div class="chg-panels">
        <div class="chg-patch chg-patch--prev">
          <span class="chg-kicker">
            <Icon name="clock" size={13} /> Предыдущий патч
          </span>
          <h2 class="chg-patch-name">{prev.nameRu}</h2>
          <div class="chg-patch-meta">
            <span>{formatPatchDate(prev.date)}</span>
            <span class="chg-version">v{prev.version}</span>
            <a href={prev.url} target="_blank" rel="noopener noreferrer">
              Патч-ноуты <Icon name="external" size={12} />
            </a>
          </div>
        </div>
        <div class="chg-panel-arrow" aria-hidden="true">
          <Icon name="arrowRight" size={24} />
        </div>
        <div class="chg-patch chg-patch--cur">
          <span class="chg-kicker">
            <Icon name="check" size={13} /> Текущий патч
            <span class="chg-tagline">{comparison.tagline}</span>
          </span>
          <h2 class="chg-patch-name">{cur.nameRu}</h2>
          <div class="chg-patch-meta">
            <span>{formatPatchDate(cur.date)}</span>
            <span class="chg-version">v{cur.version}</span>
            <a href={cur.url} target="_blank" rel="noopener noreferrer">
              Патч-ноуты <Icon name="external" size={12} />
            </a>
          </div>
        </div>
      </div>

      <div class="chg-banner-summary">
        <h2 class="chg-headline">{comparison.headline}</h2>
        <p>{comparison.summary}</p>
      </div>
    </section>
  );
}

function ChangesShell({ children }: { children: ComponentChildren }) {
  return (
    <div class="view changes-view">
      <div class="view-head">
        <div>
          <h1>Изменения патча</h1>
          <p class="view-sub">{VIEW_SUB}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function PatchChangesView() {
  const [data, setData] = useState<PatchChangesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => comparisonFromHash(window.location.hash));
  const [filters, setFilters] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await loadPatchChanges();
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить изменения патча');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const onHash = () => setActiveId(comparisonFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const comparison = useMemo(() => (data ? findComparison(data, activeId) : null), [data, activeId]);

  const selectComparison = (id: string) => {
    setActiveId(id);
    setFilters({});
    try {
      window.history.replaceState(null, '', `#/changes?c=${id}`);
    } catch {
      /* ignore */
    }
  };

  const scrollToBlock = (blockId: string) => {
    const target = document.getElementById(`chg-${blockId}`);
    if (!target) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  if (loading) {
    return (
      <ChangesShell>
        <div class="skeleton-line" />
        <div class="skeleton-line chg-skeleton-line" />
        <div class="chg-skeleton-grid">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div class="skeleton-card" key={i} />
          ))}
        </div>
        <div class="loading-line">
          <span class="spinner" /> Загружаем изменения патчей…
        </div>
      </ChangesShell>
    );
  }

  if (error || !data || !comparison) {
    return (
      <ChangesShell>
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
          <h3>Не удалось загрузить изменения патча</h3>
          <p>{error || 'Неизвестная ошибка'}</p>
          <button class="btn btn-primary" type="button" onClick={() => void load()}>
            <Icon name="refresh" size={16} /> Повторить
          </button>
        </div>
      </ChangesShell>
    );
  }

  return (
    <div class="view changes-view">
      <div class="view-head">
        <div>
          <h1>Изменения патча</h1>
          <p class="view-sub">{VIEW_SUB}</p>
        </div>
        <div class="head-actions">
          <span class="updated-at">Сборка: {formatDate(data.generatedAt)}</span>
        </div>
      </div>

      {data.notes.length > 0 ? (
        <div class="notice notice-muted chg-notice">
          <Icon name="tip" size={16} />
          <div class="chg-notice-text">
            {data.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </div>
      ) : null}

      <ComparisonBanner comparison={comparison} comparisons={data.comparisons} onSelect={selectComparison} />

      <nav class="chg-jump" aria-label="Быстрый переход к блокам сравнения">
        <span class="chg-jump-label">В сравнении</span>
        {comparison.blocks.map((block) => (
          <button key={block.id} type="button" class="chg-jump-link" onClick={() => scrollToBlock(block.id)}>
            <Icon name={block.icon} size={14} />
            <span>{block.title}</span>
            <span class="chg-jump-count">{block.items.length}</span>
          </button>
        ))}
      </nav>

      {comparison.blocks.map((block) => (
        <ChangeBlockView
          key={block.id}
          block={block}
          filter={filters[block.id] || 'all'}
          onFilter={(key) => setFilters((prev) => ({ ...prev, [block.id]: key }))}
        />
      ))}

      {comparison.alsoChanged && comparison.alsoChanged.length > 0 ? (
        <section class="section chg-also">
          <div class="section-head">
            <div class="section-title-wrap">
              <span class="section-icon">
                <Icon name="tip" size={18} />
              </span>
              <div>
                <h2>Что ещё изменилось</h2>
                <p class="section-sub">Новое в патче и изменения без пары «было → стало»</p>
              </div>
            </div>
          </div>
          <ul class="chg-also-list">
            {comparison.alsoChanged.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <div class="chg-footer">
        <div class="chg-footer-notes">
          {(comparison.footerNotes || []).map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
        <a class="btn btn-ghost" href="#/patches">
          <Icon name="news" size={16} /> Открыть «Новости»
        </a>
      </div>
    </div>
  );
}

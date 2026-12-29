import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BestiaryData, BestiaryEnemy } from '../lib/types';
import { loadBestiary } from '../lib/data';
import { fmtInt, fmtNum } from '../lib/format';
import { publicImageUrl } from '../lib/images';
import { rarityClass, rarityLabel } from '../lib/labels';
import { Icon } from './Icon';

const PAGE_SIZE = 48;

function readMobFromHash(): string | null {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const q = raw.indexOf('?');
  if (q < 0) return null;
  try {
    return new URLSearchParams(raw.slice(q + 1)).get('mob');
  } catch {
    return null;
  }
}

function normalizeQuery(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function factionLabelFor(enemy: BestiaryEnemy, labels: Map<string, string>): string {
  return labels.get(enemy.faction) || enemy.faction;
}

/** Миниатюра врага: локальный WebP → файл WARFRAME Wiki → буква. */
function BestiaryThumb({ enemy, large = false }: { enemy: BestiaryEnemy; large?: boolean }) {
  const local = publicImageUrl(enemy.localIcon);
  const remote = enemy.image
    ? `https://wiki.warframe.com/w/Special:FilePath/${encodeURIComponent(enemy.image)}`
    : null;
  const sources = [local, remote].filter((src, index, all): src is string => Boolean(src) && all.indexOf(src) === index);
  const [stage, setStage] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setStage(0);
    // Картинка из кэша может загрузиться до эффекта — не оставляем её под буквой.
    const img = imgRef.current;
    setLoaded(Boolean(img && img.complete && img.naturalWidth > 0));
  }, [enemy.id]);
  const src = sources[stage] || null;
  return (
    <span class={`bestiary-thumb${large ? ' bestiary-thumb-large' : ''}`} aria-hidden="true">
      {src ? (
        <img
          ref={imgRef}
          class={`bestiary-thumb-img${loaded ? ' is-loaded' : ''}`}
          src={src}
          alt=""
          width="96"
          height="96"
          loading={large ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage((value) => value + 1);
          }}
        />
      ) : null}
      {!loaded ? <span class="bestiary-thumb-letter">{enemy.name.trim().charAt(0).toUpperCase() || '?'}</span> : null}
    </span>
  );
}

function EnemyModal({
  enemy,
  factionLabel,
  onClose,
  onOpenCodexItem,
}: {
  enemy: BestiaryEnemy;
  factionLabel: string;
  onClose: () => void;
  onOpenCodexItem?: (id: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const hasStats = enemy.health !== null || enemy.shield !== null || enemy.armor !== null;
  const hasDrops = enemy.resourceDrops.length > 0 || (enemy.modDrops?.length || 0) > 0 || (enemy.blueprintDrops?.length || 0) > 0;

  return (
    <div class="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        class="modal bestiary-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Враг: ${enemy.name}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div class="modal-head">
          <div class="modal-title-row">
            <div class="modal-icon bestiary-modal-icon">
              <BestiaryThumb enemy={enemy} large />
            </div>
            <div class="modal-heading">
              <h2>{enemy.name}</h2>
              <div class="badge-row">
                <span class="badge bestiary-faction-badge" data-faction={enemy.faction}>
                  {factionLabel}
                </span>
                <span class="badge badge-muted">Бестиарий</span>
              </div>
            </div>
          </div>
          <button class="icon-btn" type="button" onClick={onClose} aria-label="Закрыть карточку врага" ref={closeRef}>
            <Icon name="close" size={20} />
          </button>
        </div>

        <div class="modal-body">
          {enemy.description ? (
            <details class="en-desc bestiary-en-desc">
              <summary>Описание (EN)</summary>
              <p>{enemy.description}</p>
            </details>
          ) : null}

          <section class="detail-section">
            <h3>Базовые характеристики</h3>
            {hasStats ? (
              <>
                <div class="stat-grid bestiary-stats">
                  <div><span>Здоровье</span><b>{enemy.health !== null ? fmtInt(enemy.health) : '—'}</b></div>
                  <div><span>Щит</span><b>{enemy.shield !== null ? fmtInt(enemy.shield) : '—'}</b></div>
                  <div><span>Броня</span><b>{enemy.armor !== null ? fmtInt(enemy.armor) : '—'}</b></div>
                </div>
                <p class="muted small">Базовые значения из WFCD; в игре зависят от уровня и модификаторов миссии.</p>
              </>
            ) : (
              <p class="muted small">В источнике нет характеристик для этого врага — он добавлен по таблицам дропа и Кодексу Wiki.</p>
            )}
          </section>

          <section class="detail-section">
            <h3>Ресурсы с этого врага{enemy.resourceDrops.length ? ` (${enemy.resourceDrops.length})` : ''}</h3>
            {enemy.resourceDrops.length ? (
              <>
                <ul class="drop-list bestiary-resource-list">
                  {enemy.resourceDrops.map((drop) => (
                    <li key={drop.id}>
                      {onOpenCodexItem ? (
                        <button
                          type="button"
                          class="bestiary-resource-link"
                          onClick={() => onOpenCodexItem(drop.id)}
                          title="Открыть ресурс в Кодексе"
                        >
                          <span>{drop.nameRu}</span>
                          <Icon name="chevronRight" size={13} />
                        </button>
                      ) : (
                        <span class="drop-place">{drop.nameRu}</span>
                      )}
                      <span class="drop-meta">
                        {drop.amount ? <span class="bestiary-amount">×{fmtInt(drop.amount)}</span> : null}
                        <span class="drop-chance">{fmtNum(drop.chance, 2)}%</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p class="muted small">Шанс — из официальных таблиц дропа; нажмите на ресурс, чтобы открыть его карточку в Кодексе.</p>
              </>
            ) : (
              <p class="muted small">В таблицах дропа ресурсы для этого врага не указаны.</p>
            )}
          </section>

          {enemy.modDrops && enemy.modDrops.length ? (
            <details class="bestiary-more">
              <summary>Моды ({enemy.modDrops.length})</summary>
              <ul class="drop-list">
                {enemy.modDrops.map((drop) => (
                  <li key={drop.name}>
                    <span class="drop-place">{drop.name}</span>
                    <span class="drop-meta">
                      {drop.rarity ? <span class={`rarity-text rarity-${rarityClass(drop.rarity)}`}>{rarityLabel(drop.rarity)}</span> : null}
                      <span class="drop-chance">{fmtNum(drop.chance, 2)}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {enemy.blueprintDrops && enemy.blueprintDrops.length ? (
            <details class="bestiary-more">
              <summary>Чертежи ({enemy.blueprintDrops.length})</summary>
              <ul class="drop-list">
                {enemy.blueprintDrops.map((drop) => (
                  <li key={drop.name}>
                    <span class="drop-place">{drop.name}</span>
                    <span class="drop-meta">
                      {drop.rarity ? <span class={`rarity-text rarity-${rarityClass(drop.rarity)}`}>{rarityLabel(drop.rarity)}</span> : null}
                      <span class="drop-chance">{fmtNum(drop.chance, 2)}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {!hasDrops ? <p class="muted small">Записей о дропе для этого врага в официальных таблицах нет.</p> : null}

          <p class="muted small bestiary-source-note">
            Иконка и фракция — WARFRAME Wiki (Module:Codex/data), характеристики и дроп — WFCD. Eximus-версии в бестиарий не включены.
          </p>
        </div>
      </div>
    </div>
  );
}

export function BestiaryView({ onOpenCodexItem }: { onOpenCodexItem?: (id: string) => void }) {
  const [data, setData] = useState<BestiaryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => readMobFromHash());
  const [factionFilter, setFactionFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;
    loadBestiary()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить бестиарий');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onHash = () => setSelectedId(readMobFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [factionFilter, query]);

  const factionLabels = useMemo(() => new Map((data?.factions || []).map((f) => [f.id, f.label])), [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalizeQuery(query);
    return data.enemies.filter((enemy) => {
      if (factionFilter !== 'all' && enemy.faction !== factionFilter) return false;
      if (!q) return true;
      const haystack = [
        enemy.name,
        enemy.faction,
        factionLabelFor(enemy, factionLabels),
        enemy.description || '',
        ...enemy.resourceDrops.flatMap((drop) => [drop.name, drop.nameRu]),
        ...(enemy.modDrops || []).map((drop) => drop.name),
        ...(enemy.blueprintDrops || []).map((drop) => drop.name),
      ]
        .join(' ')
        .toLowerCase()
        .replace(/ё/g, 'е');
      return q.split(' ').every((token) => haystack.includes(token));
    });
  }, [data, factionFilter, query, factionLabels]);

  const selected = selectedId ? data?.enemies.find((enemy) => enemy.id === selectedId) || null : null;

  const openMob = useCallback((id: string) => {
    setSelectedId(id);
    const next = `#/bestiary?mob=${encodeURIComponent(id)}`;
    if (window.location.hash !== next) window.location.hash = next;
  }, []);

  const closeMob = useCallback(() => {
    setSelectedId(null);
    if (window.location.hash.includes('?')) {
      window.history.replaceState(null, '', window.location.hash.split('?')[0] || '#/bestiary');
    }
  }, []);

  const openCodexItem = useCallback(
    (id: string) => {
      onOpenCodexItem?.(id);
    },
    [onOpenCodexItem],
  );

  const visible = filtered.slice(0, limit);

  return (
    <div class="view bestiary-view">
      <div class="view-head">
        <div>
          <h1>Бестиарий</h1>
          <p class="view-sub">
            Враги Warframe по фракциям: базовые характеристики, моды, чертежи и ресурсы, которые с них выпадают.
            Нажмите на врага, чтобы открыть карточку; ресурсы ведут в Кодекс, а из Кодекса — обратно к мобам.
          </p>
        </div>
      </div>

      <div class="notice notice-muted">
        <Icon name="tip" size={16} />
        <span>
          Базовые типы врагов без Eximus-версий. Имена — на английском, как в игровых данных; характеристики базовые и зависят
          от уровня. Привязка ресурсов к конкретным врагам есть у части ресурсов — для остальных в таблицах указаны локации или контейнеры.
        </span>
      </div>

      {data ? (
        <>
          <div class="bestiary-summary muted small">
            <span><b>{fmtInt(data.total)}</b> врагов</span>
            <span><b>{data.factions.length}</b> фракций</span>
            <span><b>{fmtInt(data.summary.enemiesWithResources)}</b> с ресурсами</span>
            <span><b>{fmtInt(data.summary.resourcesWithEnemies)}</b> ресурсов связано с мобами</span>
          </div>

          <div class="search-box bestiary-search">
            <Icon name="search" size={20} />
            <input
              type="search"
              value={query}
              placeholder="Поиск по названию, фракции или ресурсу…"
              aria-label="Поиск по бестиарию"
              onInput={(event) => setQuery((event.currentTarget as HTMLInputElement).value)}
            />
          </div>

          <div class="bestiary-factions" role="group" aria-label="Фракции врагов">
            <button
              type="button"
              class={`chip-btn ${factionFilter === 'all' ? 'active' : ''}`}
              aria-pressed={factionFilter === 'all'}
              onClick={() => setFactionFilter('all')}
            >
              Все <span class="bestiary-faction-count">{fmtInt(data.total)}</span>
            </button>
            {data.factions.map((faction) => (
              <button
                key={faction.id}
                type="button"
                class={`chip-btn bestiary-faction-chip ${factionFilter === faction.id ? 'active' : ''}`}
                data-faction={faction.id}
                aria-pressed={factionFilter === faction.id}
                onClick={() => setFactionFilter(faction.id)}
              >
                {faction.label} <span class="bestiary-faction-count">{fmtInt(faction.count)}</span>
              </button>
            ))}
          </div>

          <div class="bestiary-results-head">
            <span class="bestiary-results-count">
              {filtered.length ? `Показано ${fmtInt(visible.length)} из ${fmtInt(filtered.length)}` : 'Ничего не найдено'}
            </span>
            {factionFilter !== 'all' ? (
              <button type="button" class="bestiary-reset" onClick={() => setFactionFilter('all')}>
                Сбросить фракцию
              </button>
            ) : null}
          </div>

          {visible.length ? (
            <div class="bestiary-grid">
              {visible.map((enemy) => (
                <button
                  key={enemy.id}
                  type="button"
                  class="bestiary-card"
                  onClick={() => openMob(enemy.id)}
                  aria-label={`Открыть карточку врага: ${enemy.name}`}
                >
                  <BestiaryThumb enemy={enemy} />
                  <span class="bestiary-card-main">
                    <span class="bestiary-card-top">
                      <span class="bestiary-card-name">{enemy.name}</span>
                      <span class="bestiary-faction-tag" data-faction={enemy.faction}>
                        {factionLabelFor(enemy, factionLabels)}
                      </span>
                    </span>
                    {enemy.health !== null || enemy.shield !== null || enemy.armor !== null ? (
                      <span class="bestiary-card-stats">
                        {enemy.health !== null ? `HP ${fmtInt(enemy.health)}` : null}
                        {enemy.shield !== null ? ` · Щит ${fmtInt(enemy.shield)}` : null}
                        {enemy.armor !== null ? ` · Броня ${fmtInt(enemy.armor)}` : null}
                      </span>
                    ) : (
                      <span class="bestiary-card-stats bestiary-card-nostats">характеристики не указаны</span>
                    )}
                    {enemy.resourceDrops.length ? (
                      <span class="bestiary-card-resources">
                        {enemy.resourceDrops.slice(0, 3).map((drop) => (
                          <span key={drop.id} class="bestiary-resource-chip">
                            {drop.nameRu}
                          </span>
                        ))}
                        {enemy.resourceDrops.length > 3 ? (
                          <span class="bestiary-resource-chip bestiary-resource-more">+{enemy.resourceDrops.length - 3}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div class="state-panel">
              <Icon name="search" size={28} />
              <h3>Ничего не найдено</h3>
              <p>Попробуйте другое название, фракцию или ресурс.</p>
            </div>
          )}

          {limit < filtered.length ? (
            <div class="load-more-wrap">
              <button type="button" class="btn btn-ghost" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
                Показать ещё ({fmtInt(Math.min(PAGE_SIZE, filtered.length - limit))})
              </button>
            </div>
          ) : filtered.length ? (
            <div class="load-more-wrap load-more-done muted small">Показаны все {fmtInt(filtered.length)} врагов</div>
          ) : null}

          <p class="muted small bestiary-footnote">
            Фракции и иконки: WARFRAME Wiki (Module:Codex/data). Характеристики, моды и чертежи: WFCD/warframe-items.
            Ресурсы: WFCD/warframe-drop-data. Eximus-версии не включены; для части новых врагов характеристики в источнике отсутствуют.
          </p>
        </>
      ) : error ? (
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
          <h3>Не удалось загрузить бестиарий</h3>
          <p>{error}</p>
        </div>
      ) : (
        <div class="state-panel">
          <span class="spinner" />
          <h3>Загружаем бестиарий…</h3>
        </div>
      )}

      {selected ? (
        <EnemyModal
          enemy={selected}
          factionLabel={factionLabels.get(selected.faction) || selected.faction}
          onClose={closeMob}
          onOpenCodexItem={onOpenCodexItem ? openCodexItem : undefined}
        />
      ) : null}
    </div>
  );
}

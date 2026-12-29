import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ItemDetail, SearchIndexItem } from '../lib/types';
import { loadCategoryItems, loadSearchIndex } from '../lib/data';
import { searchItems } from '../lib/search';
import {
  CODEX_BLOCKS,
  buildCodexHash,
  codexBlockForCat,
  findCodexBlock,
  itemsCountLabel,
  readCodexHash,
  type CodexBlock,
  type CodexPageState,
} from '../lib/codex';
import { catLabel, typeLabel } from '../lib/labels';
import { imageFallbackUrl, publicImageUrl } from '../lib/images';
import { Icon } from './Icon';
import { ItemModal } from './ItemModal';

interface Props {
  onOpenMarket: (seed: { name: string; nameRu: string }) => void;
  /** Переход из карточки ресурса к мобу в бестиарии. */
  onOpenBestiary: (id: string) => void;
}

/** Сколько предметов показываем сразу; остальные открываются кнопками «Развернуть» и «Показать все». */
const PAGE_SIZE = 10;

function itemLabel(item: SearchIndexItem): string {
  return item.names.ru || item.name;
}

/** Меняем hash без перезагрузки и без события hashchange — вкладка остаётся «Кодексом». */
function applyCodexHash(params: { cat?: string | null; q?: string; item?: string | null }): void {
  const next = buildCodexHash(params);
  try {
    if (window.location.hash !== next) window.history.replaceState(null, '', next);
  } catch {
    /* ignore */
  }
}

/** Страница раздела, в котором лежит предмет: ресурсы открываются поверх «Ресурсов и материалов». */
function itemPage(item: SearchIndexItem): CodexPageState {
  return { blockSlug: codexBlockForCat(item.cat), query: '', visibleCount: PAGE_SIZE };
}

interface InitialState {
  cat: string | null;
  q: string;
}

function readInitialState(): InitialState {
  const params = readCodexHash(window.location.hash);
  // При глубокой ссылке на предмет сначала открываем его раздел, а карточку покажем после загрузки индекса.
  return { cat: params.cat, q: params.item ? '' : params.q };
}

interface CodexBackEntry {
  item: SearchIndexItem;
  /** Раздел и поиск, которые были видны за карточкой этого предмета. */
  page: CodexPageState;
}

/**
 * Игровая миниатюра предмета в списке Кодекса. Картинка декоративная (имя рядом),
 * грузится лениво, а при ошибке CDN заменяется буквой на тёмной подложке.
 */
function CodexThumb({ item }: { item: SearchIndexItem }) {
  const [stage, setStage] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setStage(0);
    // Картинка из кэша может успеть загрузиться до этого эффекта: не сбрасываем
    // её в «пустое» состояние, иначе под буквой-заглушкой она так и останется скрытой.
    const img = imgRef.current;
    setLoaded(Boolean(img && img.complete && img.naturalWidth > 0));
  }, [item.id]);
  const letter = (itemLabel(item).trim().charAt(0) || '?').toUpperCase();
  const localSrc = publicImageUrl(item.localIcon);
  const fallbackSrc = imageFallbackUrl(item.image);
  const sources = [localSrc, item.image, fallbackSrc].filter(
    (src, index, all): src is string => Boolean(src) && all.indexOf(src) === index,
  );
  const src = sources[stage] || null;
  return (
    <span class="codex-thumb" aria-hidden="true">
      {src ? (
        <img
          ref={imgRef}
          class={`codex-thumb-img${loaded ? ' is-loaded' : ''}`}
          src={src}
          alt=""
          width="58"
          height="58"
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage((value) => value + 1);
          }}
        />
      ) : null}
      {!loaded ? <span class="codex-thumb-fallback">{letter}</span> : null}
    </span>
  );
}

export function CodexView({ onOpenMarket, onOpenBestiary }: Props) {
  const [index, setIndex] = useState<SearchIndexItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [initial] = useState(readInitialState);
  const [blockSlug, setBlockSlug] = useState<string | null>(initial.cat);
  const [query, setQuery] = useState(initial.q);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<SearchIndexItem | null>(null);
  const [backStack, setBackStack] = useState<CodexBackEntry[]>([]);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailCache = useRef(new Map<string, ItemDetail>());
  const detailRequest = useRef(0);
  const deepLinkHandled = useRef(false);

  const block = findCodexBlock(blockSlug);
  const currentPage = (): CodexPageState => ({ blockSlug, query, visibleCount });
  const applyPage = (page: CodexPageState) => {
    setBlockSlug(page.blockSlug);
    setQuery(page.query);
    setVisibleCount(page.visibleCount);
  };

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

  /**
   * Открывает карточку предмета, не сбрасывая раздел/поиск позади неё.
   * `page` — страница, которая должна остаться за модалкой (по умолчанию текущая),
   * `push` — сохранить текущий предмет и страницу в историю возврата.
   */
  const openItem = async (item: SearchIndexItem, opts: { page?: CodexPageState; push?: boolean } = {}) => {
    const request = ++detailRequest.current;
    const page = opts.page ?? currentPage();
    if (opts.push && selected && selected.id !== item.id) {
      setBackStack((stack) => [...stack, { item: selected, page: currentPage() }]);
    }
    if (opts.page) applyPage(opts.page);
    setSelected(item);
    // В hash храним и раздел, и запрос: закрытие карточки оставляет нужный раздел, а ссылку можно открыть заново.
    applyCodexHash({ cat: page.blockSlug, q: page.query, item: item.id });

    const cached = detailCache.current.get(item.id);
    if (cached) {
      setDetail(cached);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const items = await loadCategoryItems(item.cat);
      const found = items.get(item.id);
      if (!found) throw new Error('Предмет не найден в локальной базе');
      detailCache.current.set(item.id, found);
      if (request !== detailRequest.current) return;
      setDetail(found);
    } catch (err) {
      if (request !== detailRequest.current) return;
      setDetailError(err instanceof Error ? err.message : 'Ошибка загрузки карточки');
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  };

  // Глубокие ссылки: #/search?item=<uniqueName>.
  useEffect(() => {
    if (!index || deepLinkHandled.current) return;
    deepLinkHandled.current = true;
    const itemId = readCodexHash(window.location.hash).item;
    if (!itemId) return;
    const found = index.find((i) => i.id === itemId);
    if (found) {
      void openItem(found, { page: itemPage(found) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Синхронизация с адресной строкой: внешние ссылки, кнопки «назад/вперёд»
  // браузера и переходы из Хранилища к ресурсу. Свои замены hash делаем через
  // replaceState, поэтому этот обработчик срабатывает только на внешние изменения.
  useEffect(() => {
    const onHash = () => {
      if (!window.location.hash.startsWith('#/search')) return;
      const params = readCodexHash(window.location.hash);
      if (params.item) {
        if (!index) return;
        const found = index.find((i) => i.id === params.item);
        if (!found || found.id === selected?.id) return;
        setBackStack([]);
        void openItem(found, { page: itemPage(found) });
        return;
      }
      setSelected(null);
      setBackStack([]);
      setBlockSlug(params.cat);
      setQuery(params.q);
      setVisibleCount(PAGE_SIZE);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, selected]);

  const closeModal = useCallback(() => {
    setSelected(null);
    setBackStack([]);
    // Закрытие карточки ресурса оставляет раздел «Ресурсы и материалы», а не старые результаты поиска.
    applyCodexHash({ cat: blockSlug, q: query });
  }, [blockSlug, query]);

  const openBlock = (block: CodexBlock) => {
    setBlockSlug(block.slug);
    setQuery('');
    setVisibleCount(PAGE_SIZE);
    applyCodexHash({ cat: block.slug });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const goHome = () => {
    setBlockSlug(null);
    setQuery('');
    setVisibleCount(PAGE_SIZE);
    applyCodexHash({});
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleLinkedItem = (id: string) => {
    if (!index || id === selected?.id) return;
    const found = index.find((i) => i.id === id);
    if (!found) return;
    // Ресурс/компонент открывается в своём разделе (для ресурсов — blockSlug='resources').
    const page = itemPage(found);
    const sectionChanged = page.blockSlug !== blockSlug || page.query !== query;
    // В историю возврата попадает и предмет, и страница, с которой ушли (раздел + поиск).
    void openItem(found, { page, push: true });
    if (sectionChanged) window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleBack = () => {
    const prev = backStack[backStack.length - 1];
    if (!prev) return;
    setBackStack((stack) => stack.slice(0, -1));
    const sectionChanged = prev.page.blockSlug !== blockSlug || prev.page.query !== query;
    void openItem(prev.item, { page: prev.page });
    if (sectionChanged) window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const blockCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (index) {
      for (const item of index) counts.set(item.cat, (counts.get(item.cat) || 0) + 1);
    }
    return counts;
  }, [index]);

  const outcome = useMemo(() => {
    if (!index) return null;
    const q = query.trim();
    if (blockSlug) {
      if (q) return searchItems(index, q, blockSlug, index.length);
      const list = index
        .filter((item) => item.cat === blockSlug)
        .sort((a, b) => itemLabel(a).localeCompare(itemLabel(b), 'ru') || a.name.localeCompare(b.name));
      return { items: list, total: list.length };
    }
    if (q) return searchItems(index, q, 'all', index.length);
    return null;
  }, [index, query, blockSlug]);

  const visibleItems = outcome ? outcome.items.slice(0, visibleCount) : [];
  const hasMore = outcome ? visibleItems.length < outcome.total : false;
  const blockCount = block ? blockCounts.get(block.slug) || 0 : 0;
  const backEntry = backStack[backStack.length - 1];

  if (loading) {
    return (
      <div class="view codex-view">
        <div class="view-head">
          <div>
            <h1>Кодекс</h1>
            <p class="view-sub">База знаний Тэнно: разделы, предметы, рецепты и источники добычи</p>
          </div>
        </div>
        <div class="codex-grid codex-grid-skeleton">
          {[0, 1, 2, 3, 4, 5].map((i) => <div class="skeleton-card codex-skeleton-card" key={i} />)}
        </div>
        <div class="loading-line"><span class="spinner" /> Загружаем Кодекс…</div>
      </div>
    );
  }

  if (loadError || !index) {
    return (
      <div class="view codex-view">
        <div class="view-head">
          <div>
            <h1>Кодекс</h1>
            <p class="view-sub">База знаний Тэнно: разделы, предметы, рецепты и источники добычи</p>
          </div>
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

  const searching = query.trim().length > 0;
  const showBlocks = !block && !searching;

  return (
    <div class="view codex-view">
      <div class="view-head">
        <div>
          <h1>Кодекс</h1>
          <p class="view-sub">
            {block
              ? `Раздел «${block.title}»: ${itemsCountLabel(blockCount)}. Ищите внутри раздела или разверните список целиком.`
              : 'База знаний Тэнно: выбирайте раздел, ищите предметы внутри блока и открывайте карточки с характеристиками, рецептами и источниками добычи.'}
          </p>
        </div>
        {block ? (
          <div class="head-actions">
            <button class="btn btn-ghost" type="button" onClick={goHome}>
              <Icon name="arrowLeft" size={16} /> Все разделы
            </button>
          </div>
        ) : null}
      </div>

      {block ? (
        <div class="codex-banner">
          <div class="codex-banner-text">
            <span class="codex-banner-kicker">Раздел Кодекса · {block.kicker}</span>
            <h2>{block.title}</h2>
            <p>{block.description}</p>
            <span class="codex-banner-count">{itemsCountLabel(blockCount)}</span>
          </div>
          <img class="codex-banner-cover" src={block.cover} alt="" width="960" height="540" />
        </div>
      ) : null}

      <div class="search-box codex-search">
        <Icon name="search" size={20} />
        <input
          type="search"
          value={query}
          onInput={(e) => {
            setQuery((e.currentTarget as HTMLInputElement).value);
            // При смене запроса снова показываем первые 10 предметов.
            setVisibleCount(PAGE_SIZE);
          }}
          placeholder={block ? `Поиск в разделе «${block.title}»…` : 'Поиск по всему Кодексу: Некрос Прайм, Braton Prime, Зазубрины, Axi A1…'}
          aria-label={block ? `Поиск в разделе «${block.title}»` : 'Поиск по Кодексу'}
          autoComplete="off"
          spellcheck={false}
        />
        {query ? (
          <button
            class="icon-btn"
            type="button"
            aria-label="Очистить поиск"
            onClick={() => {
              setQuery('');
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <Icon name="close" size={18} />
          </button>
        ) : null}
      </div>

      {showBlocks ? (
        <>
          <div class="codex-section-head">
            <div>
              <h2>Разделы Кодекса</h2>
              <p class="codex-section-sub">Выберите блок — внутри можно искать по разделу и развернуть список полностью.</p>
            </div>
            <span class="codex-section-meta">{CODEX_BLOCKS.length} разделов · {itemsCountLabel(index.length)}</span>
          </div>
          <div class="codex-grid">
            {CODEX_BLOCKS.map((b) => {
              const count = blockCounts.get(b.slug) || 0;
              return (
                <button
                  key={b.slug}
                  type="button"
                  class="codex-card"
                  onClick={() => openBlock(b)}
                  aria-label={`Открыть раздел «${b.title}» — ${itemsCountLabel(count)}`}
                >
                  <span class="codex-card-media">
                    <img src={b.cover} alt="" width="960" height="540" loading="lazy" />
                    <span class="codex-card-kicker">{b.kicker}</span>
                    <span class="codex-card-count">{itemsCountLabel(count)}</span>
                  </span>
                  <span class="codex-card-body">
                    <span class="codex-card-title-row">
                      <span class="codex-card-title">{b.title}</span>
                      <span class="codex-card-arrow" aria-hidden="true"><Icon name="chevronRight" size={18} /></span>
                    </span>
                    <span class="codex-card-desc">{b.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : outcome ? (
        outcome.total === 0 ? (
          <div class="state-panel">
            <Icon name="search" size={28} />
            <h3>{block ? `В разделе «${block.title}» ничего не найдено` : 'Ничего не найдено'}</h3>
            <p>
              Проверь написание или попробуй другое название — можно искать на русском или английском. Например, «Некрос Прайм» или «Serration».
            </p>
            {block ? (
              <button class="btn btn-ghost" type="button" onClick={goHome}>
                <Icon name="arrowLeft" size={16} /> Ко всем разделам
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <div class="result-meta">
              {searching
                ? `Найдено: ${outcome.total}`
                : block
                  ? `В разделе: ${outcome.total}`
                  : `Все предметы: ${outcome.total}`}
              {' · '}показано {visibleItems.length} из {outcome.total}
            </div>
            <ul class="result-list codex-results">
              {visibleItems.map((item) => (
                <li key={item.id}>
                  <button type="button" class="result-item codex-result-item" onClick={() => void openItem(item)}>
                    <CodexThumb item={item} />
                    <span class="result-main">
                      <span class="result-name">{itemLabel(item)}</span>
                      {item.names.ru && item.name !== item.names.ru ? <span class="result-latin">{item.name}</span> : null}
                    </span>
                    <span class="result-tags">
                      {!block ? <span class="badge">{catLabel(item.cat)}</span> : null}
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
                <button
                  type="button"
                  class="btn btn-ghost load-more-btn load-all-btn"
                  onClick={() => setVisibleCount(outcome.total)}
                >
                  Показать все ({outcome.total})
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
          onClose={closeModal}
          onOpenItem={handleLinkedItem}
          onOpenBestiary={onOpenBestiary}
          onBack={backEntry ? handleBack : undefined}
          backLabel={backEntry ? itemLabel(backEntry.item) : undefined}
          onOpenMarket={(seed) => {
            setSelected(null);
            setBackStack([]);
            onOpenMarket(seed);
          }}
        />
      ) : null}
    </div>
  );
}

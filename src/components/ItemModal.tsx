import { useEffect, useRef, useState } from 'preact/hooks';
import type { ItemDetail, RecipeInfo, SearchIndexItem } from '../lib/types';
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
import { imageFallbackUrl, publicImageUrl } from '../lib/images';
import { Icon } from './Icon';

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

function sourcesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'источник';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'источника';
  return 'источников';
}

interface RecipeRowData {
  id?: string;
  name: string;
  count: number;
  craft?: RecipeInfo;
}

/** Строка рецепта: название ресурса кликабельно, если у него есть страница в Кодексе. */
function RecipeRow({
  entry,
  depth,
  onOpenItem,
}: {
  entry: RecipeRowData;
  depth: number;
  onOpenItem?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const clickable = Boolean(entry.id && onOpenItem);

  return (
    <li class={depth === 0 ? 'recipe-item' : 'recipe-ingredient'}>
      <div class={`recipe-row${entry.craft ? ' recipe-row-craftable' : ''}${clickable ? ' recipe-row-link' : ''}`}>
        <span class="recipe-name">
          {clickable ? (
            <button
              class="recipe-link"
              type="button"
              onClick={() => onOpenItem?.(entry.id!)}
              title="Открыть карточку в Кодексе"
              aria-label={`Открыть карточку в Кодексе: ${entry.name}`}
            >
              <span>{entry.name}</span>
              <Icon name="chevronRight" size={13} />
            </button>
          ) : (
            entry.name
          )}
        </span>
        <span class="recipe-side">
          <b>×{fmtInt(entry.count)}</b>
          {entry.craft ? (
            <button
              type="button"
              class="recipe-toggle"
              aria-expanded={open}
              aria-label={`${open ? 'Свернуть' : 'Развернуть'} рецепт: ${entry.name}`}
              onClick={() => setOpen((v) => !v)}
            >
              <span class="label-closed">Развернуть</span>
              <span class="label-open">Свернуть</span>
              <Icon name="chevronDown" size={14} />
            </button>
          ) : null}
        </span>
      </div>
      {entry.craft && open ? <RecipeDetails recipe={entry.craft} depth={depth} onOpenItem={onOpenItem} /> : null}
    </li>
  );
}

/** Раскрывающийся список ингредиентов; вложенные чертежи тоже можно раскрыть. */
function RecipeDetails({
  recipe,
  depth = 0,
  onOpenItem,
}: {
  recipe: RecipeInfo;
  depth?: number;
  onOpenItem?: (id: string) => void;
}) {
  return (
    <div class={`recipe-craft ${depth > 0 ? 'recipe-craft-nested' : ''}`}>
      {depth === 0 ? <div class="recipe-craft-label">Нужно для крафта</div> : null}
      <ul class="recipe-ingredients">
        {recipe.ingredients.map((ing, i) => (
          <RecipeRow key={`${ing.name}-${i}`} entry={ing} depth={depth + 1} onOpenItem={onOpenItem} />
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
  onOpenItem,
  onOpenBestiary,
  onBack,
  backLabel,
}: {
  item: SearchIndexItem;
  detail: ItemDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onOpenMarket: (seed: { name: string; nameRu: string }) => void;
  /** Переход к связанному ресурсу или компоненту внутри приложения. */
  onOpenItem?: (id: string) => void;
  /** Переход из ресурса к мобу, с которого он выпадает. */
  onOpenBestiary?: (id: string) => void;
  /** Возврат к предыдущей карточке (например, от ресурса к рецепту). */
  onBack?: () => void;
  backLabel?: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [imageStage, setImageStage] = useState(0);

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

  // При переходе по рецепту (ресурс → другой ресурс) возвращаем содержимое карточки к началу.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    setImageStage(0);
  }, [item.id]);

  const d = detail;
  const title = d?.nameRu || itemLabel(item);
  const localIcon = publicImageUrl(item.localIcon);
  const imageFallback = imageFallbackUrl(d?.image);
  const imageSources = [localIcon, d?.image, imageFallback].filter(
    (src, index, all): src is string => Boolean(src) && all.indexOf(src) === index,
  );
  const imageSrc = imageSources[imageStage] || null;
  const hasRecipeLinks = Boolean(d?.recipe?.some((r) => r.id));
  const hasCraftable = Boolean(d?.recipe?.some((r) => r.craft));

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
              {imageSrc ? (
                <img
                  src={imageSrc}
                  alt=""
                  onError={() => setImageStage((value) => value + 1)}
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

        <div class="modal-body" ref={bodyRef}>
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
                      <RecipeRow key={`${r.name}-${i}`} entry={r} depth={0} onOpenItem={onOpenItem} />
                    ))}
                  </ul>
                  {hasRecipeLinks || hasCraftable ? (
                    <p class="muted small recipe-hint">
                      {hasRecipeLinks
                        ? 'Названия ресурсов кликабельны — откроется карточка в разделе «Ресурсы и материалы» с местами добычи и шансами.'
                        : 'Нажмите «Развернуть» у компонента, чтобы увидеть ресурсы и стоимость его крафта.'}
                      {hasRecipeLinks && hasCraftable ? ' У составных частей можно нажать «Развернуть», чтобы увидеть их рецепт.' : ''}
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

              {d.enemyDrops && d.enemyDrops.length > 0 ? (
                <section class="detail-section enemy-drops-section">
                  <h3>Выпадает с врагов ({d.enemyDrops.length})</h3>
                  <p class="muted small">
                    Нажмите на врага, чтобы открыть его карточку в бестиарии. Шанс — из официальных таблиц дропа.
                  </p>
                  <ul class="drop-list bestiary-enemy-links">
                    {d.enemyDrops.map((enemy) => (
                      <li key={enemy.id}>
                        {onOpenBestiary ? (
                          <button
                            type="button"
                            class="bestiary-enemy-link"
                            onClick={() => onOpenBestiary(enemy.id)}
                            title="Открыть врага в бестиарии"
                          >
                            <span>{enemy.name}</span>
                            <Icon name="chevronRight" size={13} />
                          </button>
                        ) : (
                          <span class="drop-place">{enemy.name}</span>
                        )}
                        <span class="drop-meta">
                          {enemy.factionLabel ? <span class="enemy-faction-label">{enemy.factionLabel}</span> : null}
                          <span class="drop-chance">{fmtNum(enemy.chance, 2)}%</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {d.drops.length > 0 || (!d.acquisition && !d.enemyDrops?.length) ? (
                <section class="detail-section">
                  <h3>Где найти{d.dropTotal ? ` (${d.dropTotal} ${sourcesWord(d.dropTotal)})` : ''}</h3>
                  {d.cat === 'resources' && !d.enemyDrops?.length ? (
                    <p class="muted small">
                      Отдельной привязки к конкретным врагам в официальных таблицах дропа нет — показаны локации, контейнеры и другие источники.
                    </p>
                  ) : null}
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
                      Показано {d.drops.length} из {d.dropTotal} {sourcesWord(d.dropTotal)} (самые высокие шансы). Названия локаций — на английском, как в официальных таблицах.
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
          {onBack && backLabel ? (
            <button class="btn btn-ghost modal-back-btn" type="button" onClick={onBack}>
              <Icon name="arrowLeft" size={16} /> К «{backLabel}»
            </button>
          ) : null}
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

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { fetchActivities, loadActivitiesCache, saveActivitiesCache } from '../lib/api';
import type { ActivitiesData, Alert, CycleData, DailyDeal, EventItem, Fissure, VoidTrader } from '../lib/api';
import {
  ARBITRATION_REWARDS,
  EVENT_CUTOUT_KEY,
  OMNIA_ERA_KEYS,
  alertKicker,
  alertTitle,
  artUrl,
  bossArtKey,
  bossName,
  dealArtKey,
  eventBannerKey,
  eventRewardVisuals,
  itemDisplayName,
  missionArtKey,
  nodeName,
  relicArtKey,
  rewardVisuals,
  stagesLabel,
  traderArtKey,
  type RewardVisual,
} from '../lib/activity-art';
import { formatDateTime, formatDuration, formatTime, isFuture, safeDateMs } from '../lib/format';
import { cycleStateLabel, factionLabel, missionTypeLabel, tierLabel } from '../lib/labels';
import { Icon } from './Icon';

const AUTO_REFRESH_MS = 60_000;
const FISSURE_PREVIEW = 12;
const TIER_ORDER = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function remainingMs(expiry: string | undefined, now: number): number {
  const t = safeDateMs(expiry);
  return t === null ? 0 : t - now;
}

/** Faction API иногда отдаёт внутренними кодами (FC_DAZANNAH) — такие не показываем. */
function factionName(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  if (!s || /^FC_|_/.test(s)) return '';
  return factionLabel(s);
}

function arbTypeLabel(type?: string): string {
  if (!type || /^unknown$/i.test(type.trim())) return 'Арбитраж';
  return missionTypeLabel(type);
}

/** Небольшой орокинский росчерк, который используется в киккерах карточек. */
function Rune() {
  return <span class="act-rune" aria-hidden="true">✦</span>;
}

/** Запасной глиф для награды, для которой нет игровой иконки. */
function RewardGlyph() {
  return (
    <svg class="act-glyph" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2.6 21 12l-9 9.4L3 12l9-9.4Z" stroke="currentColor" stroke-width="1.3" />
      <path d="M12 7.3 16.4 12 12 16.7 7.6 12 12 7.3Z" fill="currentColor" opacity="0.5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}

function Section({
  title,
  subtitle,
  icon,
  children,
  right,
  className = '',
}: {
  title: string;
  subtitle?: string;
  icon?: string;
  children: ComponentChildren;
  right?: ComponentChildren;
  className?: string;
}) {
  return (
    <section class={`section act-section ${className}`.trim()}>
      <div class="section-head act-section-head">
        <div class="section-title-wrap act-section-title">
          {icon ? (
            <span class="section-icon act-section-icon">
              <Icon name={icon} size={18} />
            </span>
          ) : null}
          <div class="act-section-titles">
            <h2>{title}</h2>
            {subtitle ? <p class="section-sub">{subtitle}</p> : null}
          </div>
        </div>
        {right ? <div class="act-section-right">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}

function ActivitiesHead({ children }: { children?: ComponentChildren }) {
  return (
    <div class="view-head act-head">
      <div class="act-head-copy">
        <span class="act-eyebrow">
          <Rune /> Терминал Тэнно
          <span class="act-eyebrow-sep" aria-hidden="true" />
          <span class="act-eyebrow-extra">оперативная сводка</span>
        </span>
        <h1>Центр активностей</h1>
        <p class="view-sub">Циклы, разломы, тревоги и события Warframe в реальном времени</p>
      </div>
      {children ? <div class="head-actions act-head-actions">{children}</div> : null}
    </div>
  );
}

function CycleCard({
  title,
  world,
  data,
  now,
}: {
  title: string;
  world: string;
  data: CycleData | undefined;
  now: number;
}) {
  if (!data || !data.expiry) return null;
  const state = data.state || (data.isDay ? 'day' : data.isWarm ? 'warm' : '');
  const msLeft = remainingMs(data.expiry, now);
  const stale = msLeft <= 0;
  const activation = safeDateMs(data.activation);
  const expiry = safeDateMs(data.expiry);
  const progress =
    activation !== null && expiry !== null && expiry > activation
      ? Math.min(100, Math.max(0, ((now - activation) / (expiry - activation)) * 100))
      : 0;
  const isDayState = state === 'day' || state === 'warm' || state === 'fass' || state === 'joy';
  return (
    <article class={`cycle-card ${isDayState ? 'tone-warm' : 'tone-cool'} ${stale ? 'is-stale' : ''}`}>
      <div class="cycle-world">{world}</div>
      <h3 class="cycle-title">{title}</h3>
      <div class="cycle-state-row">
        <span class={`state-pill ${isDayState ? 'pill-warm' : 'pill-cool'}`}>{cycleStateLabel(state)}</span>
        <span class="cycle-time">
          {stale ? 'нет свежих данных' : <><Icon name="clock" size={14} /> {formatDuration(msLeft)}</>}
        </span>
      </div>
      <div class="progress" aria-hidden="true">
        <div class="progress-bar" style={{ width: `${progress}%` }} />
      </div>
      <div class="cycle-foot">{stale ? 'Источник ещё не обновил цикл' : `до ${formatTime(data.expiry)}`}</div>
      {data.choices && data.choices.length > 0 ? (
        <div class="cycle-choices">
          {data.choices
            .filter((c) => c.choices && c.choices.length)
            .map((c) => (
              <div class="cycle-choice" key={c.category || 'c'}>
                <span class="muted">{c.category === 'hard' ? 'Сложный' : 'Обычный'}:</span>{' '}
                {c.choices?.slice(0, 5).join(' · ')}
              </div>
            ))}
        </div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Разломы Бездны                                                      */
/* ------------------------------------------------------------------ */

function FissureCard({ fissure, now }: { fissure: Fissure; now: number }) {
  const msLeft = remainingMs(fissure.expiry, now);
  const tierRaw = String(fissure.tier || '').trim();
  const tierKey = tierRaw.toLowerCase() || 'unknown';
  const isOmnia = tierKey === 'omnia';
  const relicArt = artUrl(relicArtKey(tierRaw));
  const urgent = msLeft > 0 && msLeft < 15 * 60_000;
  return (
    <article class={`act-fissure act-fissure--${tierKey}`}>
      <div class="act-fissure-copy">
        <div class="act-fissure-kicker">
          <span class="act-tier-pill">{tierLabel(tierRaw) || 'Разлом'}</span>
          {tierRaw ? <span class="act-tier-latin">{tierRaw}</span> : null}
        </div>
        <h3 class="act-fissure-mission">{missionTypeLabel(fissure.missionType)}</h3>
        <p class="act-fissure-node" title={fissure.node || undefined}>{nodeName(fissure.node)}</p>
        {fissure.isHard || fissure.isStorm ? (
          <div class="act-fissure-flags">
            {fissure.isHard ? <span class="act-badge act-badge--steel">Стальной путь</span> : null}
            {fissure.isStorm ? <span class="act-badge act-badge--storm">Буря Бездны</span> : null}
          </div>
        ) : null}
        <div class="act-fissure-foot">
          <span class="act-fissure-enemy">{factionLabel(fissure.enemy) || '—'}</span>
          <span class={`act-timer act-fissure-timer ${urgent ? 'is-urgent' : ''}`}>
            <Icon name="clock" size={13} /> {formatDuration(msLeft)}
          </span>
        </div>
      </div>
      <div
        class="act-fissure-art"
        aria-hidden="true"
        title={isOmnia ? 'Омния: подойдёт реликвия любой эры, кроме Реквиема' : undefined}
      >
        {isOmnia ? (
          <div class="act-omnia-stack">
            {OMNIA_ERA_KEYS.map((key) => (
              <img key={key} src={artUrl(key)} alt="" loading="lazy" decoding="async" width="48" height="48" />
            ))}
          </div>
        ) : relicArt ? (
          <img class="act-relic-img" src={relicArt} alt="" loading="lazy" decoding="async" width="104" height="104" />
        ) : (
          <span class="act-fissure-art-fallback">
            <Icon name="orb" size={46} />
          </span>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Особые задания                                                      */
/* ------------------------------------------------------------------ */

interface StageInfo {
  missionType?: string;
  node?: string;
  modifier?: string;
  modifierDescription?: string;
}

function SpecialMissionCard({
  kind,
  title,
  kicker,
  stages,
  expiry,
  boss,
  faction,
  banner,
  emblem,
  note,
  now,
  children,
}: {
  kind: 'sortie' | 'archon' | 'arbitration';
  title: string;
  kicker: string;
  stages?: StageInfo[];
  expiry?: string;
  boss?: string;
  faction?: string;
  banner: string;
  emblem?: string | null;
  note?: string;
  now: number;
  children?: ComponentChildren;
}) {
  const msLeft = remainingMs(expiry, now);
  const bossArt = artUrl(bossArtKey(boss));
  const emblemArt = artUrl(emblem);
  const stageList = stages || [];
  return (
    <article class={`act-card act-mission act-mission--${kind}`}>
      <div class="act-mission-hero">
        <img class="act-mission-hero-bg" src={artUrl(banner)} alt="" loading="lazy" decoding="async" />
        {bossArt ? (
          <img class="act-mission-hero-boss" src={bossArt} alt="" loading="lazy" decoding="async" />
        ) : emblemArt ? (
          <img class="act-mission-hero-emblem" src={emblemArt} alt="" loading="lazy" decoding="async" />
        ) : null}
        <div class="act-mission-hero-copy">
          <div class="act-mission-hero-top">
            <span class="act-mission-kicker"><Rune /> {kicker}</span>
            <span class="act-timer act-mission-timer"><Icon name="clock" size={13} /> {formatDuration(msLeft)}</span>
          </div>
          <h3 class="act-mission-title">{title}</h3>
          {note ? <span class="act-mission-note">{note}</span> : null}
        </div>
      </div>
      <div class="act-mission-body">
        {stageList.length > 0 ? (
          <ol class="act-stage-list">
            {stageList.map((s, i) => (
              <li class="act-stage" key={`${s.node || 'stage'}-${i}`}>
                <span class="act-stage-num">{i + 1}</span>
                <span class="act-stage-thumb" aria-hidden="true">
                  <img src={artUrl(missionArtKey(s.missionType))} alt="" loading="lazy" decoding="async" />
                </span>
                <div class="act-stage-copy">
                  <div class="act-stage-title">
                    {missionTypeLabel(s.missionType)} <span class="act-stage-node">· {nodeName(s.node)}</span>
                  </div>
                  {s.modifier ? (
                    <div class="act-stage-mod" title={s.modifierDescription || ''}>{s.modifier}</div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : null}
        {children}
        {boss || faction ? (
          <div class="act-mission-foot">
            {boss ? (
              <span class="act-mission-foot-item">
                <span class="act-foot-label">Босс</span>
                <b>{bossName(boss)}</b>
              </span>
            ) : null}
            {faction ? (
              <span class="act-mission-foot-item">
                <span class="act-foot-label">Фракция</span>
                <b>{factionLabel(faction)}</b>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Торговцы и предложения                                              */
/* ------------------------------------------------------------------ */

function TraderCard({ trader, active, now }: { trader: VoidTrader; active: boolean; now: number }) {
  const activation = safeDateMs(trader.activation);
  const msUntil = active ? remainingMs(trader.expiry, now) : Math.max(0, (activation ?? now) - now);
  const inventory = trader.inventory || [];
  const isBaro = /baro|ки.?тир/i.test(trader.character || '');
  const name = trader.character && !isBaro ? trader.character : "Баро Ки'Тир";
  const art = artUrl(traderArtKey(trader.character));
  const timerText = active ? `Уходит через ${formatDuration(msUntil)}` : `Прибывает через ${formatDuration(msUntil)}`;
  return (
    <article class={`act-card act-trader ${active ? 'is-active' : 'is-upcoming'}`}>
      <div class="act-trader-art">
        {art ? (
          <img src={art} alt="" loading="lazy" decoding="async" />
        ) : (
          <span class="act-trader-fallback">
            <Icon name="tag" size={42} />
          </span>
        )}
        <span class={`act-trader-status ${active ? 'is-active' : 'is-upcoming'}`}>
          <i aria-hidden="true" /> {active ? 'На реле' : 'Ожидается'}
        </span>
      </div>
      <div class="act-trader-body">
        <div class="act-trader-head">
          <div class="act-trader-id">
            <span class="act-trader-kicker">Торговец Бездны</span>
            <h3 class="act-trader-name">{name}</h3>
            <p class="act-trader-location">
              <Icon name="orb" size={13} /> {trader.location || 'Локация уточняется'}
            </p>
          </div>
          <span class="act-timer act-trader-timer">
            <Icon name="clock" size={13} /> {timerText}
          </span>
        </div>
        {active ? (
          inventory.length > 0 ? (
            <ul class="act-trader-inventory" aria-label="Ассортимент торговца">
              {inventory.map((it, i) => {
                const icon = artUrl(dealArtKey(it.item));
                return (
                  <li class="act-trader-item" key={`${it.item || 'item'}-${i}`}>
                    <span class="act-trader-item-icon" aria-hidden="true">
                      {icon ? <img src={icon} alt="" loading="lazy" decoding="async" /> : <RewardGlyph />}
                    </span>
                    <span class="act-trader-item-main">
                      <span class="act-trader-item-name" title={it.item || undefined}>
                        {itemDisplayName(it.item)}
                      </span>
                      <span class="act-trader-price">
                        {it.ducats ? (
                          <span><b>{it.ducats.toLocaleString('ru-RU')}</b> дукатов</span>
                        ) : null}
                        {it.credits ? (
                          <span><b>{it.credits.toLocaleString('ru-RU')}</b> кр.</span>
                        ) : null}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div class="act-trader-empty">
              <Icon name="tip" size={16} />
              <span>Баро на реле, но ассортимент ещё не синхронизирован. Загляни чуть позже — список появится здесь.</span>
            </div>
          )
        ) : (
          <div class="act-trader-window">
            <div class="act-trader-window-row">
              <span>Прибытие</span>
              <b>{trader.activation ? formatDateTime(trader.activation) : '—'}</b>
            </div>
            <div class="act-trader-window-row">
              <span>Уход</span>
              <b>{trader.expiry ? formatDateTime(trader.expiry) : '—'}</b>
            </div>
            <p class="act-trader-note">Ассортимент и цены появятся, когда Баро прибудет на реле.</p>
          </div>
        )}
      </div>
    </article>
  );
}

function DealCard({ deal, now }: { deal: DailyDeal; now: number }) {
  const msLeft = remainingMs(deal.expiry, now);
  const art = artUrl(dealArtKey(deal.item));
  const discount = typeof deal.discount === 'number' && Number.isFinite(deal.discount) ? deal.discount : 0;
  const total = typeof deal.total === 'number' && deal.total > 0 ? deal.total : 0;
  const sold = typeof deal.sold === 'number' && deal.sold > 0 ? deal.sold : 0;
  const progress = total > 0 ? Math.min(100, Math.max(0, (sold / total) * 100)) : 0;
  const name = itemDisplayName(deal.item) || 'Предложение дня';
  return (
    <article class="act-card act-deal" data-discount={discount > 0 ? `−${discount}%` : undefined}>
      <div class="act-deal-top">
        <div class={`act-deal-art ${art ? '' : 'is-generic'}`}>
          {art ? (
            <img src={art} alt="" loading="lazy" decoding="async" />
          ) : (
            <Icon name="tag" size={32} />
          )}
          {discount > 0 ? <span class="act-deal-discount">−{discount}%</span> : null}
        </div>
        <div class="act-deal-head">
          <span class="act-deal-kicker">Ежедневная скидка</span>
          <h3 class="act-deal-name" title={deal.item || undefined}>{name}</h3>
          <div class="act-deal-prices">
            <span class="act-price-now">{deal.salePrice ?? '—'} <small>пл.</small></span>
            {deal.originalPrice ? <span class="act-price-old">{deal.originalPrice} пл.</span> : null}
          </div>
        </div>
      </div>
      <div class="act-deal-meta">
        <div class="act-deal-sold">
          <div class="act-deal-sold-text">
            <span>{discount > 0 ? `Скидка −${discount}%` : 'Предложение дня'}</span>
            <span>Продано {sold}{total ? ` из ${total}` : ''}</span>
          </div>
          <div
            class="act-deal-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            aria-label="Продано по скидке"
          >
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
        <span class="act-timer act-deal-timer"><Icon name="clock" size={13} /> до {formatDuration(msLeft)}</span>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Тревоги и события                                                   */
/* ------------------------------------------------------------------ */

function RewardList({ rewards, empty }: { rewards: RewardVisual[]; empty?: string }) {
  if (rewards.length === 0) {
    return (
      <div class="act-rewards act-rewards--empty">
        <span class="act-rewards-label">Награда</span>
        <span class="act-reward-none">{empty || 'Награда уточняется'}</span>
      </div>
    );
  }
  return (
    <div class="act-rewards">
      <span class="act-rewards-label">Награда</span>
      <ul class="act-reward-list">
        {rewards.map((r) => {
          const src = artUrl(r.art);
          return (
            <li
              class="act-reward"
              key={r.id}
              title={r.original ? `${r.original}${r.amount ? ` · ${r.amount}` : ''}` : r.label}
            >
              <span class={`act-reward-icon ${src ? '' : 'is-generic'}`} aria-hidden="true">
                {src ? (
                  <img src={src} alt="" loading="lazy" decoding="async" width="38" height="38" />
                ) : (
                  <RewardGlyph />
                )}
              </span>
              <span class="act-reward-text">
                <span class="act-reward-name">{r.label}</span>
                {r.amount ? <span class="act-reward-count">{r.amount}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AlertCard({ alert, now }: { alert: Alert; now: number }) {
  const m = alert.mission;
  const msLeft = remainingMs(alert.expiry, now);
  const banner = missionArtKey(m?.type);
  const rewards = rewardVisuals(m?.reward, alert.rewardTypes);
  const title = alertTitle(alert);
  const minLvl = m?.minEnemyLevel;
  const maxLvl = m?.maxEnemyLevel;
  const level = minLvl || maxLvl ? `${minLvl ?? '?'}–${maxLvl ?? '?'}` : '';
  const facts: { label: string; value: string }[] = [];
  const location = nodeName(m?.node);
  if (location !== '—') facts.push({ label: 'Локация', value: location });
  const faction = factionName(m?.faction);
  if (faction) facts.push({ label: 'Фракция', value: faction });
  if (level) facts.push({ label: 'Уровень', value: level });
  return (
    <article class="act-card act-alert act-alert--alert">
      <div class="act-alert-art">
        <img class="act-alert-bg" src={artUrl(banner)} alt="" loading="lazy" decoding="async" />
        <div class="act-alert-art-top">
          <span class="act-alert-kind"><Rune /> {alertKicker(alert)}</span>
          <span class="act-timer act-alert-timer">
            <Icon name="clock" size={13} /> {formatDuration(msLeft)}
          </span>
        </div>
        <div class="act-alert-art-bottom">
          <h3 class="act-alert-title">{title}</h3>
          <p class="act-alert-sub">{missionTypeLabel(m?.type)}{m?.node ? ` · ${location}` : ''}</p>
        </div>
      </div>
      <div class="act-alert-body">
        {facts.length > 0 ? (
          <div class="act-alert-facts">
            {facts.map((f) => (
              <span class="act-fact" key={f.label}>
                <span class="act-fact-label">{f.label}</span>
                <b>{f.value}</b>
              </span>
            ))}
          </div>
        ) : null}
        <RewardList rewards={rewards} />
      </div>
    </article>
  );
}

function EventCard({ event, now }: { event: EventItem; now: number }) {
  const msLeft = remainingMs(event.expiry, now);
  const banner = eventBannerKey(event);
  const cutout = artUrl(EVENT_CUTOUT_KEY);
  const rewards = eventRewardVisuals(event);
  const title = event.description || event.type || 'Событие';
  const typeText = event.type && event.type !== title ? event.type : '';
  const facts: { label: string; value: string }[] = [];
  if (typeText) facts.push({ label: 'Тип', value: typeText });
  if (event.node) facts.push({ label: 'Локация', value: nodeName(event.node) });
  const faction = factionName(event.faction);
  if (faction) facts.push({ label: 'Фракция', value: faction });
  if (event.activation) facts.push({ label: 'Начало', value: formatDateTime(event.activation) });
  return (
    <article class="act-card act-alert act-alert--event">
      <div class="act-alert-art">
        <img class="act-alert-bg" src={artUrl(banner)} alt="" loading="lazy" decoding="async" />
        {cutout ? <img class="act-event-lotus" src={cutout} alt="" loading="lazy" decoding="async" /> : null}
        <div class="act-alert-art-top">
          <span class="act-alert-kind act-alert-kind--event"><Rune /> Событие</span>
          <span class="act-timer act-alert-timer">
            <Icon name="clock" size={13} /> {formatDuration(msLeft)}
          </span>
        </div>
        <div class="act-alert-art-bottom">
          <h3 class="act-alert-title">{title}</h3>
          {event.node ? <p class="act-alert-sub">{nodeName(event.node)}</p> : null}
        </div>
      </div>
      <div class="act-alert-body">
        {facts.length > 0 ? (
          <div class="act-alert-facts">
            {facts.map((f) => (
              <span class="act-fact" key={f.label}>
                <span class="act-fact-label">{f.label}</span>
                <b>{f.value}</b>
              </span>
            ))}
          </div>
        ) : null}
        <RewardList rewards={rewards} empty="Источник пока не передал состав наград события" />
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Экран                                                               */
/* ------------------------------------------------------------------ */

export function ActivitiesView() {
  const now = useNow(1000);
  const [data, setData] = useState<ActivitiesData | null>(() => loadActivitiesCache());
  const [loading, setLoading] = useState(!data);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [tierFilter, setTierFilter] = useState('all');
  const [showAllFissures, setShowAllFissures] = useState(false);

  const load = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    try {
      const fresh = await fetchActivities();
      saveActivitiesCache(fresh);
      setData(fresh);
      setStale(false);
      setError(null);
    } catch (err) {
      const cached = loadActivitiesCache();
      if (cached) {
        setData(cached);
        setStale(true);
        setError(err instanceof Error ? err.message : 'Не удалось обновить данные');
      } else {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить активности');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load('initial');
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void load('refresh');
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const activeFissures = useMemo(
    () =>
      (data?.fissures || [])
        .filter((f) => isFuture(f.expiry, now))
        .sort((a, b) => (safeDateMs(a.expiry) || 0) - (safeDateMs(b.expiry) || 0)),
    [data, now],
  );
  const staleFissures = useMemo(
    () => (data?.fissures || []).filter((f) => !isFuture(f.expiry, now)),
    [data, now],
  );
  const tiers = useMemo(() => {
    const set = new Set(activeFissures.map((f) => f.tier).filter(Boolean) as string[]);
    return TIER_ORDER.filter((t) => set.has(t));
  }, [activeFissures]);
  // Если выбранный тир исчез после обновления, показываем все разломы.
  const effectiveTier = tierFilter !== 'all' && tiers.includes(tierFilter) ? tierFilter : 'all';
  const fissures = effectiveTier === 'all' ? activeFissures : activeFissures.filter((f) => f.tier === effectiveTier);
  const visibleFissures = showAllFissures ? fissures : fissures.slice(0, FISSURE_PREVIEW);

  const activeAlerts = useMemo(
    () => (data?.alerts || []).filter((a) => isFuture(a.expiry, now)),
    [data, now],
  );
  const sortie = data?.sortie && isFuture(data.sortie.expiry, now) && (data.sortie.variants?.length || 0) > 0 ? data.sortie : null;
  const archon =
    data?.archonHunt && isFuture(data.archonHunt.expiry, now) && (data.archonHunt.missions?.length || 0) > 0
      ? data.archonHunt
      : null;
  const archonStages: StageInfo[] = archon?.variants?.length
    ? archon.variants
    : (archon?.missions || []).map((m) => ({ missionType: m.type, node: m.node }));
  const arbitration =
    data?.arbitration && !data.arbitration.expired && isFuture(data.arbitration.expiry, now) && data.arbitration.node
      ? data.arbitration
      : null;
  const trader = data?.voidTrader;
  const traderActivation = safeDateMs(trader?.activation);
  const traderExpiry = safeDateMs(trader?.expiry);
  const traderActive = traderActivation !== null && traderExpiry !== null && now >= traderActivation && now <= traderExpiry;
  const traderUpcoming = traderActivation !== null && now < traderActivation;
  const traderVisible = Boolean(trader && (traderActive || traderUpcoming));
  const deals = (data?.dailyDeals || []).filter((d) => isFuture(d.expiry, now));
  const events = (data?.events || []).filter((e) => isFuture(e.expiry, now));

  if (loading && !data) {
    return (
      <div class="view activities-view">
        <ActivitiesHead />
        <div class="act-skeleton-grid" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div class="act-skeleton-card" key={i} />
          ))}
        </div>
        <div class="loading-line"><span class="spinner" /> Загружаем данные мира…</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div class="view activities-view">
        <ActivitiesHead />
        <div class="state-panel error-panel act-state-panel">
          <Icon name="warning" size={28} />
          <h3>Не удалось получить данные</h3>
          <p>{error || 'Сервис активностей временно недоступен.'}</p>
          <p class="muted small">Проверь соединение с интернетом и попробуй ещё раз. Ранее полученные данные сохраняются на устройстве для офлайна.</p>
          <button class="btn btn-primary" type="button" onClick={() => void load('initial')}>
            <Icon name="refresh" size={16} /> Повторить
          </button>
        </div>
      </div>
    );
  }

  const offline = stale || Boolean(error && data);

  return (
    <div class="view activities-view">
      <ActivitiesHead>
        <span class={`act-live ${offline ? 'is-stale' : ''}`}>
          <span class="act-live-dot" aria-hidden="true" /> {offline ? 'офлайн-снимок' : 'на связи'}
        </span>
        <span class="updated-at">Обновлено: {formatTime(data.fetchedAt)}</span>
        <button class="btn btn-ghost act-refresh-btn" type="button" onClick={() => void load('refresh')} disabled={refreshing}>
          <Icon name="refresh" size={16} class={refreshing ? 'spin' : ''} /> {refreshing ? 'Обновляем…' : 'Обновить'}
        </button>
      </ActivitiesHead>

      {offline ? (
        <div class="notice notice-warn">
          <Icon name="warning" size={16} />
          <span>Не удалось обновить: {error}. Показаны сохранённые данные от {new Date(data.fetchedAt).toLocaleString('ru-RU')}.</span>
        </div>
      ) : null}
      {data.failed.length > 0 && !stale ? (
        <div class="notice notice-muted">
          <Icon name="tip" size={16} />
          <span>Часть источников не ответила: {data.failed.join(', ')}. Остальные данные актуальны.</span>
        </div>
      ) : null}

      <Section title="Циклы" subtitle="Открытые локации и смена времени суток" icon="orb" className="act-section--cycles">
        <div class="cycles-grid">
          <CycleCard title="Равнины Эйдолона" world="Цетус" data={data.cycles.cetus} now={now} />
          <CycleCard title="Камбионский дрейф" world="Деймос" data={data.cycles.cambion} now={now} />
          <CycleCard title="Долина Орб" world="Венера" data={data.cycles.vallis} now={now} />
          <CycleCard title="Дувири" world="Парадокс Дувири" data={data.cycles.duviri} now={now} />
          <CycleCard title="Земля" world="Земля" data={data.cycles.earth} now={now} />
        </div>
      </Section>

      <Section
        title="Разломы Бездны"
        subtitle={`Активных разломов: ${activeFissures.length}`}
        icon="activity"
        className="act-section--fissures"
        right={
          <div class="filter-chips act-tier-filter" role="tablist" aria-label="Фильтр по тиру реликвий">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTier === 'all'}
              class={`chip-btn act-tier-chip ${effectiveTier === 'all' ? 'active' : ''}`}
              onClick={() => {
                setTierFilter('all');
                setShowAllFissures(false);
              }}
            >
              Все
            </button>
            {tiers.map((t) => {
              const isOmnia = t.toLowerCase() === 'omnia';
              const icon = artUrl(relicArtKey(t));
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTier === t}
                  class={`chip-btn act-tier-chip ${effectiveTier === t ? 'active' : ''}`}
                  title={isOmnia ? 'Омния: подойдёт реликвия любой эры, кроме Реквиема' : undefined}
                  onClick={() => {
                    setTierFilter(t);
                    setShowAllFissures(false);
                  }}
                >
                  {icon ? (
                    <img src={icon} alt="" loading="lazy" decoding="async" width="18" height="18" />
                  ) : (
                    <span class="act-tier-chip-rune" aria-hidden="true">✦</span>
                  )}
                  {tierLabel(t)}
                </button>
              );
            })}
          </div>
        }
      >
        {activeFissures.length === 0 ? (
          <>
            {staleFissures.length > 0 ? (
              <div class="notice notice-warn">
                <Icon name="warning" size={16} />
                <span>
                  Источник вернул только просроченные разломы (последний истёк в {formatTime(staleFissures[0]?.expiry)}).
                  Похоже, API временно не обновляет этот раздел — попробуй «Обновить» чуть позже.
                </span>
              </div>
            ) : null}
            <div class="empty-line act-empty">
              <Icon name="activity" size={18} />
              <span>Сейчас активных разломов нет. Загляни позже — обновление раз в минуту.</span>
            </div>
          </>
        ) : (
          <>
            <ul class="act-fissures-grid">
              {visibleFissures.map((f) => (
                <li class="act-fissures-cell" key={f.id}>
                  <FissureCard fissure={f} now={now} />
                </li>
              ))}
            </ul>
            {fissures.length > FISSURE_PREVIEW ? (
              <div class="act-more-row">
                <button
                  class="btn btn-ghost act-more-btn"
                  type="button"
                  onClick={() => setShowAllFissures((v) => !v)}
                  aria-expanded={showAllFissures}
                >
                  <Icon name="chevronDown" size={15} class={showAllFissures ? 'is-open' : ''} />
                  {showAllFissures ? 'Свернуть список' : `Показать все (${fissures.length})`}
                </button>
              </div>
            ) : null}
          </>
        )}
      </Section>

      {sortie || archon || arbitration ? (
        <Section
          title="Особые задания"
          subtitle="Вылазка, охота на Архонтов и арбитраж"
          icon="card"
          className="act-section--missions"
        >
          <div class="act-missions-grid">
            {sortie ? (
              <SpecialMissionCard
                kind="sortie"
                title="Вылазка"
                kicker="Ежедневная вылазка"
                stages={sortie.variants || []}
                expiry={sortie.expiry}
                boss={sortie.boss}
                faction={sortie.faction}
                banner={missionArtKey(sortie.variants?.[0]?.missionType)}
                note={stagesLabel((sortie.variants || []).length)}
                now={now}
              />
            ) : null}
            {archon ? (
              <SpecialMissionCard
                kind="archon"
                title="Охота на Архонтов"
                kicker="Еженедельная охота"
                stages={archonStages}
                expiry={archon.expiry}
                boss={archon.boss}
                faction={archon.faction}
                banner={missionArtKey(archonStages[0]?.missionType)}
                emblem="emblem-narmer"
                note={stagesLabel(archonStages.length)}
                now={now}
              />
            ) : null}
            {arbitration ? (
              <SpecialMissionCard
                kind="arbitration"
                title="Арбитраж"
                kicker="Бесконечный арбитраж"
                expiry={arbitration.expiry}
                banner="emblem-arbitration"
                note="Бесконечный режим"
                now={now}
              >
                <div class="act-arb-facts">
                  <div class="act-arb-fact">
                    <span class="act-arb-label">Режим</span>
                    <span class="act-arb-value">{arbTypeLabel(arbitration.type)}</span>
                  </div>
                  <div class="act-arb-fact">
                    <span class="act-arb-label">Локация</span>
                    <span class="act-arb-value">{nodeName(arbitration.node)}</span>
                  </div>
                  <div class="act-arb-fact">
                    <span class="act-arb-label">Фракция</span>
                    <span class="act-arb-value">{factionName(arbitration.enemy) || '—'}</span>
                  </div>
                </div>
                <RewardList rewards={ARBITRATION_REWARDS} />
              </SpecialMissionCard>
            ) : null}
          </div>
        </Section>
      ) : null}

      {traderVisible || deals.length > 0 ? (
        <Section
          title="Торговцы и предложения"
          subtitle="Баро Ки'Тир и ежедневные скидки"
          icon="tag"
          className="act-section--traders"
        >
          <div class="act-traders-grid">
            {traderVisible && trader ? <TraderCard trader={trader} active={traderActive} now={now} /> : null}
            {deals.length > 0 ? (
              <div class="act-deals-col">
                {deals.map((d, i) => (
                  <DealCard key={d.id || `${d.item || 'deal'}-${i}`} deal={d} now={now} />
                ))}
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {activeAlerts.length > 0 || events.length > 0 ? (
        <Section
          title="Тревоги и события"
          subtitle="Временные задания и награды"
          icon="warning"
          className="act-section--alerts"
        >
          <div class="act-alerts-grid">
            {activeAlerts.map((a) => (
              <AlertCard key={a.id} alert={a} now={now} />
            ))}
            {events.map((e, i) => (
              <EventCard key={e.id || `${e.description || 'event'}-${i}`} event={e} now={now} />
            ))}
          </div>
        </Section>
      ) : null}

      {data.steelPath || (data.construction && (data.construction.fomorianProgress || data.construction.razorbackProgress)) || data.simaris?.isTargetActive ? (
        <Section title="Ещё в мире" subtitle="Стальной путь, угрозы и Симэрис" icon="tip">
          <div class="cards-grid">
            {data.steelPath?.currentReward?.name ? (
              <div class="panel-card">
                <div class="panel-card-head">
                  <div>
                    <h3>Стальной путь</h3>
                    <p class="muted small">Награда недели: {data.steelPath.currentReward.name} · {data.steelPath.currentReward.cost} очков</p>
                  </div>
                  <div class="deadline"><Icon name="clock" size={14} /> {formatDuration(remainingMs(data.steelPath.expiry, now))}</div>
                </div>
                {data.steelPath.incursions?.expiry ? (
                  <p class="muted small">Ежедневные вылазки: до {formatTime(data.steelPath.incursions.expiry)}</p>
                ) : null}
                {data.steelPath.rotation && data.steelPath.rotation.length > 0 ? (
                  <div class="rotation-list">
                    {data.steelPath.rotation.slice(0, 8).map((r) => (
                      <span class="rotation-item" key={r.name}>{r.name} <span class="muted">· {r.cost}</span></span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {data.construction ? (
              <div class="panel-card">
                <h3>Угрозы</h3>
                <p class="muted small">Фомориан: {Number.isFinite(data.construction.fomorianProgress) ? `${data.construction.fomorianProgress}%` : '—'} · Разоритель: {Number.isFinite(data.construction.razorbackProgress) ? `${data.construction.razorbackProgress}%` : '—'}</p>
              </div>
            ) : null}
            {data.simaris?.isTargetActive ? (
              <div class="panel-card">
                <h3>Симэрис</h3>
                <p class="muted small">Цель синтеза: {data.simaris.target || '—'}</p>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      <p class="foot-note">
        Данные: <a href="https://api.warframestat.us/" target="_blank" rel="noopener noreferrer">api.warframestat.us</a>.
        Время обновляется автоматически раз в минуту; при отсутствии сети показывается последний сохранённый снимок.
      </p>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { fetchActivities, loadActivitiesCache, saveActivitiesCache } from '../lib/api';
import type { ActivitiesData, Alert, CycleData, Fissure } from '../lib/api';
import { formatDuration, formatTime, isFuture, safeDateMs } from '../lib/format';
import {
  bossLabel,
  cycleStateLabel,
  factionLabel,
  missionTypeLabel,
  tierLabel,
} from '../lib/labels';
import { Icon } from './Icon';

const AUTO_REFRESH_MS = 60_000;
const FISSURE_PREVIEW = 12;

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

function Section({
  title,
  subtitle,
  icon,
  children,
  right,
}: {
  title: string;
  subtitle?: string;
  icon?: string;
  children: ComponentChildren;
  right?: ComponentChildren;
}) {
  return (
    <section class="section">
      <div class="section-head">
        <div class="section-title-wrap">
          {icon ? <span class="section-icon"><Icon name={icon} size={18} /></span> : null}
          <div>
            <h2>{title}</h2>
            {subtitle ? <p class="section-sub">{subtitle}</p> : null}
          </div>
        </div>
        {right}
      </div>
      {children}
    </section>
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

function FissureRow({ fissure, now }: { fissure: Fissure; now: number }) {
  const msLeft = remainingMs(fissure.expiry, now);
  return (
    <li class="row-card fissure-row">
      <span class={`tier-badge tier-${(fissure.tier || '').toLowerCase()}`}>{tierLabel(fissure.tier)}</span>
      <div class="row-main">
        <div class="row-title">
          {missionTypeLabel(fissure.missionType)} <span class="muted">·</span> {fissure.node || '—'}
        </div>
        <div class="row-sub">
          {factionLabel(fissure.enemy)}
          {fissure.isHard ? <span class="chip chip-danger">Стальной путь</span> : null}
          {fissure.isStorm ? <span class="chip chip-storm">Буря Бездны</span> : null}
        </div>
      </div>
      <div class="row-time">
        <Icon name="clock" size={13} /> {formatDuration(msLeft)}
      </div>
    </li>
  );
}

function AlertCard({ alert, now }: { alert: Alert; now: number }) {
  const m = alert.mission;
  const rewardParts: string[] = [];
  for (const it of m?.reward?.countedItems || []) {
    if (it?.type) rewardParts.push(it.count && it.count > 1 ? `${it.count}× ${it.type}` : it.type);
  }
  if (m?.reward?.credits) rewardParts.push(`${m.reward.credits.toLocaleString('ru-RU')} кредитов`);
  const msLeft = remainingMs(alert.expiry, now);
  return (
    <article class="row-card alert-card">
      <div class="row-main">
        <div class="row-title">{m?.description || alert.tag || 'Тревога'}</div>
        <div class="row-sub">
          {missionTypeLabel(m?.type)} · {m?.node || '—'}
          {m?.faction ? ` · ${factionLabel(m.faction)}` : ''}
          {m?.minEnemyLevel ? ` · ур. ${m.minEnemyLevel}–${m.maxEnemyLevel}` : ''}
        </div>
        {rewardParts.length ? <div class="reward-line">Награда: {rewardParts.join(', ')}</div> : null}
      </div>
      <div class="row-time"><Icon name="clock" size={13} /> {formatDuration(msLeft)}</div>
    </article>
  );
}

function SortieCard({ title, stages, expiry, footer, now }: {
  title: string;
  stages: { missionType?: string; node?: string; modifier?: string; modifierDescription?: string }[];
  expiry?: string;
  footer?: string;
  now: number;
}) {
  const msLeft = remainingMs(expiry, now);
  return (
    <div class="panel-card">
      <div class="panel-card-head">
        <div>
          <h3>{title}</h3>
          {footer ? <p class="muted small">{footer}</p> : null}
        </div>
        <div class="deadline"><Icon name="clock" size={14} /> {formatDuration(msLeft)}</div>
      </div>
      <ol class="stage-list">
        {stages.map((s, i) => (
          <li key={`${s.node || i}-${i}`}>
            <span class="stage-num">{i + 1}</span>
            <div>
              <div class="stage-title">{missionTypeLabel(s.missionType)} <span class="muted">·</span> {s.node || '—'}</div>
              {s.modifier ? (
                <div class="stage-mod" title={s.modifierDescription || ''}>{s.modifier}</div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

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
    const order = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];
    return order.filter((t) => set.has(t));
  }, [activeFissures]);
  const fissures = tierFilter === 'all' ? activeFissures : activeFissures.filter((f) => f.tier === tierFilter);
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
  const archonStages =
    archon?.variants?.length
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
      <div class="view">
        <div class="view-head">
          <div>
            <h1>Центр активностей</h1>
            <p class="view-sub">Циклы, разломы, тревоги и события Warframe в реальном времени</p>
          </div>
        </div>
        <div class="skeleton-grid">
          {[0, 1, 2, 3].map((i) => <div class="skeleton-card" key={i} />)}
        </div>
        <div class="loading-line"><span class="spinner" /> Загружаем данные мира…</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div class="view">
        <div class="view-head">
          <div>
            <h1>Центр активностей</h1>
            <p class="view-sub">Циклы, разломы, тревоги и события Warframe в реальном времени</p>
          </div>
        </div>
        <div class="state-panel error-panel">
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

  return (
    <div class="view">
      <div class="view-head">
        <div>
          <h1>Центр активностей</h1>
          <p class="view-sub">Циклы, разломы, тревоги и события Warframe в реальном времени</p>
        </div>
        <div class="head-actions">
          <span class="updated-at">Обновлено: {formatTime(data.fetchedAt)}</span>
          <button class="btn btn-ghost" type="button" onClick={() => void load('refresh')} disabled={refreshing}>
            <Icon name="refresh" size={16} class={refreshing ? 'spin' : ''} /> {refreshing ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </div>

      {stale || (error && data) ? (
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

      <Section title="Циклы" subtitle="Открытые локации и смена времени суток" icon="orb">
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
        right={
          <div class="filter-chips" role="tablist" aria-label="Фильтр по тиру реликвий">
            <button type="button" class={`chip-btn ${tierFilter === 'all' ? 'active' : ''}`} onClick={() => setTierFilter('all')}>Все</button>
            {tiers.map((t) => (
              <button key={t} type="button" class={`chip-btn ${tierFilter === t ? 'active' : ''}`} onClick={() => setTierFilter(t)}>
                {tierLabel(t)}
              </button>
            ))}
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
            <div class="empty-line">Сейчас активных разломов нет. Загляни позже — обновление раз в минуту.</div>
          </>
        ) : (
          <>
            <ul class="row-list">
              {visibleFissures.map((f) => <FissureRow key={f.id} fissure={f} now={now} />)}
            </ul>
            {fissures.length > FISSURE_PREVIEW ? (
              <button class="btn btn-ghost btn-small" type="button" onClick={() => setShowAllFissures((v) => !v)}>
                {showAllFissures ? 'Свернуть список' : `Показать все (${fissures.length})`}
              </button>
            ) : null}
          </>
        )}
      </Section>

      {(sortie || archon || arbitration) ? (
        <Section title="Особые задания" subtitle="Вылазка, охота на Архонтов и арбитраж" icon="card">
          <div class="cards-grid">
            {sortie ? (
              <SortieCard
                title="Вылазка"
                stages={sortie.variants || []}
                expiry={sortie.expiry}
                footer={[sortie.boss ? `Босс: ${bossLabel(sortie.boss)}` : '', sortie.faction ? `Фракция: ${factionLabel(sortie.faction)}` : ''].filter(Boolean).join(' · ')}
                now={now}
              />
            ) : null}
            {archon ? (
              <SortieCard
                title="Охота на Архонтов"
                stages={archonStages}
                expiry={archon.expiry}
                footer={[archon.boss ? `Босс: ${bossLabel(archon.boss)}` : '', archon.faction ? `Фракция: ${factionLabel(archon.faction)}` : ''].filter(Boolean).join(' · ')}
                now={now}
              />
            ) : null}
            {arbitration ? (
              <div class="panel-card">
                <div class="panel-card-head">
                  <div>
                    <h3>Арбитраж</h3>
                    <p class="muted small">{missionTypeLabel(arbitration.type)} · {arbitration.node} · {factionLabel(arbitration.enemy)}</p>
                  </div>
                  <div class="deadline"><Icon name="clock" size={14} /> {formatDuration(remainingMs(arbitration.expiry, now))}</div>
                </div>
                <p class="muted small">Награда: Арбитражный мод / Эндо / статуя Аятан.</p>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {traderVisible || deals.length > 0 ? (
        <Section title="Торговцы и предложения" subtitle="Баро Ки'Тир и ежедневные скидки" icon="tag">
          <div class="cards-grid">
            {traderVisible && trader ? (
              <div class="panel-card trader-card">
                <div class="panel-card-head">
                  <div>
                    <h3>{trader.character?.includes('Baro') ? "Баро Ки'Тир" : (trader.character || "Баро Ки'Тир")}</h3>
                    <p class="muted small">{trader.location || 'Локация уточняется'}</p>
                  </div>
                  <div class="deadline">
                    <Icon name="clock" size={14} />
                    {traderActive
                      ? `Уходит через ${formatDuration(remainingMs(trader.expiry, now))}`
                      : `Прибывает через ${formatDuration((traderActivation || now) - now)}`}
                  </div>
                </div>
                {traderActive ? (
                  trader.inventory && trader.inventory.length > 0 ? (
                    <ul class="inventory-list">
                      {trader.inventory.map((it, i) => (
                        <li key={`${it.item}-${i}`}>
                          <span>{it.item || '—'}</span>
                          <span class="muted">{it.ducats ? `${it.ducats} дукатов` : ''}{it.credits ? ` · ${it.credits.toLocaleString('ru-RU')} кр.` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p class="muted small">Ассортимент появится, когда Баро прибудет.</p>
                  )
                ) : (
                  <p class="muted small">
                    Прибытие: {trader.activation ? new Date(trader.activation).toLocaleString('ru-RU') : '—'}
                    {trader.expiry ? ` · Уход: ${new Date(trader.expiry).toLocaleString('ru-RU')}` : ''}
                  </p>
                )}
              </div>
            ) : null}
            {deals.map((d) => (
              <div class="panel-card deal-card" key={d.id || d.item}>
                <div class="panel-card-head">
                  <div>
                    <h3>{d.item || 'Предложение дня'}</h3>
                    <p class="muted small">Скидка {d.discount ?? 0}% · продано {d.sold ?? 0} из {d.total ?? '—'}</p>
                  </div>
                  <div class="deal-price">
                    <span class="price-now">{d.salePrice ?? '—'} <small>пл.</small></span>
                    {d.originalPrice ? <span class="price-old">{d.originalPrice} пл.</span> : null}
                  </div>
                </div>
                <div class="deadline"><Icon name="clock" size={14} /> до {formatDuration(remainingMs(d.expiry, now))}</div>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {activeAlerts.length > 0 || events.length > 0 ? (
        <Section title="Тревоги и события" subtitle="Временные задания и награды" icon="warning">
          <div class="stack">
            {activeAlerts.map((a) => <AlertCard key={a.id} alert={a} now={now} />)}
            {events.map((e) => (
              <article class="row-card" key={e.id || e.description}>
                <div class="row-main">
                  <div class="row-title">{e.description || e.type || 'Событие'}</div>
                  <div class="row-sub">{e.node || ''}{e.faction ? ` · ${factionLabel(e.faction)}` : ''}</div>
                </div>
                <div class="row-time"><Icon name="clock" size={13} /> {formatDuration(remainingMs(e.expiry, now))}</div>
              </article>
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

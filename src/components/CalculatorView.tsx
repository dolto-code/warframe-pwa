import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BuildResult } from '../lib/calc/engine';
import { arcanesToMap, computeBuild, modsToMap } from '../lib/calc/engine';
import { arcanesForWeapon, modsForWeapon, SLOT_LABELS, SLOT_ORDER } from '../lib/calc/compat';
import { ARMOR_PRESETS, FACTIONS, enemyDamageReduction } from '../lib/calc/factions';
import type { CapacityResult } from '../lib/calc/capacity';
import { analyzeCapacity, MOD_SLOT_COUNT } from '../lib/calc/capacity';
import type { ModSlots } from '../lib/calc/layout';
import {
  buildSlots,
  emptySlots,
  placeModInSlot,
  pruneSlots,
  removeSlot,
  slotIds,
  slotsFromIds,
  withSlots,
} from '../lib/calc/layout';
import { loadCalculator } from '../lib/data';
import { fmtInt, fmtNum, fmtPercent } from '../lib/format';
import { elementLabel, typeLabel } from '../lib/labels';
import { imageFallbackUrl } from '../lib/images';
import { normalizeText } from '../lib/search';
import type { BuildState, CalcArcane, CalcMod, CalcWeapon, CalculatorData, TargetState } from '../lib/types';
import { Icon } from './Icon';
import { CapacityPanel, FormaIcon, ModPicker, ModSlotGrid, PolarityIcon } from './ModSlots';

const SAMPLE_WEAPON = 'Braton Prime';
const SAMPLE_MODS = ['Serration', 'Split Chamber', 'Point Strike', 'Vital Sense', 'Infected Clip', 'Cryo Rounds'];
const VIEW_SUB = 'Основное и вторичное оружие, ближний бой: прямой урон, криты, стихии, броня и фракции';
const MODS_HINT =
  'Нажмите на слот, чтобы выбрать или заменить мод. Моды можно перетаскивать между слотами; на телефоне занятый мод перемещается через список слота.';

type Slot = CalcWeapon['slot'];
type SlotFilter = 'all' | Slot;

function emptyBuild(): BuildState {
  return {
    modIds: [],
    modSlots: emptySlots(),
    arcaneId: null,
    arcaneStacks: 0,
    condStacks: {},
    statusCount: 0,
  };
}

function cloneBuild(build: BuildState): BuildState {
  return {
    ...build,
    modIds: [...build.modIds],
    modSlots: [...buildSlots(build)],
    condStacks: { ...build.condStacks },
  };
}

function sampleBuild(calc: CalculatorData, weapon: CalcWeapon): BuildState {
  const allowed = new Set(modsForWeapon(calc.mods, weapon).map((m) => m.id));
  const modIds = SAMPLE_MODS.map((name) => calc.mods.find((m) => m.name === name)?.id)
    .filter((id): id is string => Boolean(id && allowed.has(id)))
    .slice(0, MOD_SLOT_COUNT);
  const arcanes = arcanesForWeapon(calc.arcanes, weapon);
  const arcane = arcanes.find((a) => a.name === 'Primary Merciless') || arcanes[0];
  const base: BuildState = {
    modIds: [],
    arcaneId: arcane?.id || null,
    arcaneStacks: 0,
    condStacks: {},
    statusCount: 0,
  };
  // Пример раскладки: моды по порядку занимают первые слоты; дальше их можно двигать.
  return withSlots(base, slotsFromIds(modIds));
}

/** Убирает из билда моды и аркан, несовместимые с выбранным оружием, сохраняя позиции слотов. */
function pruneBuild(build: BuildState, weapon: CalcWeapon, calc: CalculatorData): BuildState {
  const allowedMods = new Set(modsForWeapon(calc.mods, weapon).map((m) => m.id));
  const allowedArcanes = new Set(arcanesForWeapon(calc.arcanes, weapon).map((a) => a.id));
  const modSlots = pruneSlots(buildSlots(build), allowedMods);
  const modIds = slotIds(modSlots);
  const condStacks: Record<string, number> = {};
  for (const id of modIds) {
    if (build.condStacks[id] != null) condStacks[id] = build.condStacks[id];
  }
  const arcaneId = build.arcaneId && allowedArcanes.has(build.arcaneId) ? build.arcaneId : null;
  return {
    ...build,
    modIds,
    modSlots,
    arcaneId,
    arcaneStacks: arcaneId ? build.arcaneStacks : 0,
    condStacks,
  };
}

/** Моды раскладки для расчёта вместимости (null — пустой слот). */
function modsForSlots(slots: ModSlots, modsById: Map<string, CalcMod>): (CalcMod | null)[] {
  return slots.map((id) => (id ? modsById.get(id) ?? null : null));
}

function dps(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value);
}

function fmtDelta(current: number, base: number): { text: string; tone: 'good' | 'bad' | 'neutral' } {
  if (!Number.isFinite(current) || !Number.isFinite(base) || base === 0) {
    return { text: '—', tone: 'neutral' };
  }
  const pct = ((current - base) / base) * 100;
  if (Math.abs(pct) < 0.05) return { text: '0%', tone: 'neutral' };
  return { text: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`, tone: pct > 0 ? 'good' : 'bad' };
}

function signedDiff(diff: number): string {
  if (diff === 0) return '= 0';
  return `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`;
}

/**
 * Фон карточки билда: арт выбранного оружия (weapon.image) с мягкой маской.
 * Слой абсолютный, pointer-events: none, контент карточки выше по z-index.
 * Если картинки нет или она не загрузилась — крупная буква названия оружия.
 */
function WeaponBackdrop({ weapon }: { weapon: CalcWeapon }) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    setStage(0);
  }, [weapon.id]);
  const initial = (weapon.nameRu || weapon.name || '?').trim().charAt(0).toUpperCase() || '?';
  const fallbackSrc = imageFallbackUrl(weapon.image);
  const src = stage === 0 ? weapon.image : stage === 1 ? fallbackSrc : null;
  const showImage = Boolean(src);
  return (
    <div class={`build-art ${showImage ? '' : 'is-fallback'}`} aria-hidden="true">
      {showImage ? (
        <img
          src={src as string}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setStage((value) => value + 1)}
        />
      ) : (
        <span class="build-art-letter">{initial}</span>
      )}
    </div>
  );
}

interface BuildCardProps {
  label: 'A' | 'B';
  build: BuildState;
  result: BuildResult | null;
  target: TargetState;
  weapon: CalcWeapon;
  modsById: Map<string, CalcMod>;
  arcanesById: Map<string, CalcArcane>;
  availableArcanes: CalcArcane[];
  capacity: CapacityResult;
  onChange: (next: BuildState) => void;
  onSlotsChange: (nextSlots: ModSlots) => void;
  onOpenSlot: (index: number) => void;
  onCopy: () => void;
  onClear: () => void;
}

function BuildCard({
  label,
  build,
  result,
  target,
  weapon,
  modsById,
  arcanesById,
  availableArcanes,
  capacity,
  onChange,
  onSlotsChange,
  onOpenSlot,
  onCopy,
  onClear,
}: BuildCardProps) {
  const arcane = build.arcaneId ? arcanesById.get(build.arcaneId) || null : null;
  const slots = buildSlots(build);
  const selectedMods = build.modIds.map((id) => modsById.get(id)).filter((m): m is CalcMod => Boolean(m));
  const conditionalMods = selectedMods.filter((mod) => mod.conditional != null);
  const statusMods = conditionalMods.filter(
    (mod) => mod.conditional?.kind === 'damagePerStatusStack' || mod.conditional?.kind === 'damagePerStatus',
  );
  const maxStatuses = statusMods.reduce((max, mod) => Math.max(max, mod.conditional?.maxStatuses ?? 5), 5);
  const isMelee = weapon.slot === 'melee';
  const speedLabel = isMelee ? 'Скорость атаки' : 'Скорострельность';
  const hitLabel = isMelee ? 'удар' : 'выстрел';
  const hitLabelCap = isMelee ? 'Удар' : 'Выстрел';

  const setCond = (modId: string, stacks: number) => {
    onChange({ ...build, condStacks: { ...build.condStacks, [modId]: stacks } });
  };
  const setStatusCount = (value: number) => {
    onChange({ ...build, statusCount: value });
  };

  return (
    <section class={`build-card build-${label.toLowerCase()}`}>
      <WeaponBackdrop weapon={weapon} />
      <div class="build-head">
        <div class="build-title">
          <span class={`build-letter letter-${label.toLowerCase()}`}>{label}</span>
          <div>
            <h2>Билд {label}</h2>
            <span class="muted small build-weapon-name">
              {weapon.nameRu}
              {weapon.nameRu !== weapon.name ? ` (${weapon.name})` : ''}
            </span>
          </div>
        </div>
        <div class="build-head-actions">
          <button type="button" class="btn btn-ghost btn-small" onClick={onCopy} title={`Скопировать раскладку и настройки билда ${label} в другой`}>
            <Icon name="copy" size={14} /> В {label === 'A' ? 'B' : 'A'}
          </button>
          <button type="button" class="btn btn-ghost btn-small" onClick={onClear} title="Очистить все 8 слотов модов (аркан сохраняется)">
            <Icon name="trash" size={14} /> Очистить
          </button>
        </div>
      </div>

      {result ? (
        <div class="dps-headline">
          <div class="dps-main">
            <span class="dps-label">Устойчивый DPS</span>
            <span class="dps-value">{dps(result.sustainedDps)}</span>
          </div>
          <div class="dps-secondary">
            <div><span>Залп</span><b>{dps(result.burstDps)}</b></div>
            <div><span>{hitLabelCap}</span><b>{dps(result.avgShot)}</b></div>
            <div><span>Крит</span><b>{fmtPercent(result.critChance * 100, 1)} × {fmtNum(result.critMult, 2)}</b></div>
            {isMelee ? null : <div><span>Мультишот</span><b>{fmtNum(result.multishot, 2)}</b></div>}
          </div>
        </div>
      ) : null}

      <div class="build-section build-mods-section">
        <div class="build-section-head">
          <h3>Моды</h3>
          <span class="mod-slots-count" title="Занято слотов из 8">
            {build.modIds.length} / {MOD_SLOT_COUNT}
          </span>
        </div>
        <CapacityPanel capacity={capacity} />
        <ModSlotGrid
          slots={slots}
          modsById={modsById}
          capacity={capacity}
          onOpenSlot={onOpenSlot}
          onSlotsChange={onSlotsChange}
        />
        <div class="mod-legend" aria-hidden="true">
          <span class="mod-legend-item"><span class="pol-chip slot-pol"><PolarityIcon polarity="madurai" size={10} /></span> полярность слота</span>
          <span class="mod-legend-item"><span class="pol-chip mod-pol"><PolarityIcon polarity="madurai" size={10} /></span> полярность мода</span>
          <span class="mod-legend-item"><span class="mod-legend-drain">14</span> дренаж</span>
          <span class="mod-legend-item"><span class="mod-legend-forma"><FormaIcon size={10} /> Forma</span> поляризация</span>
          <span class="mod-legend-item"><span class="mod-legend-good">−50%</span> совпадение</span>
          <span class="mod-legend-item"><span class="mod-legend-bad">+25%</span> несовпадение</span>
        </div>
        <p class="mod-grid-hint muted small">{MODS_HINT}</p>
      </div>

      {conditionalMods.length > 0 ? (
        <div class="build-section build-conditions">
          <div class="build-section-head">
            <h3>Условия модов</h3>
            <span class="muted small">стаки и типы статусов</span>
          </div>
          <div class="cond-list">
            {statusMods.length > 0 ? (
              <div class="cond-card">
                <div class="cond-card-head">
                  <span class="cond-mod-name">Типы статусов на цели</span>
                  <span class="cond-shared-tag">общий параметр</span>
                </div>
                <div class="cond-label">Сколько разных типов статусов на цели учитывать в условных модах.</div>
                <div class="cond-controls">
                  <label>
                    <span>Типов статусов: <b>{build.statusCount}</b> / {maxStatuses}</span>
                    <input
                      type="range"
                      min={0}
                      max={maxStatuses}
                      step={1}
                      value={Math.min(build.statusCount, maxStatuses)}
                      aria-label="Число типов статусов на цели"
                      onInput={(e) => setStatusCount(Number((e.currentTarget as HTMLInputElement).value))}
                    />
                  </label>
                </div>
              </div>
            ) : null}
            {conditionalMods.map((mod) => {
              const cond = mod.conditional;
              if (!cond) return null;
              return (
                <div class="cond-card" key={mod.id}>
                  <div class="cond-card-head">
                    <span class="cond-mod-name">{mod.nameRu}</span>
                    <span class="chip chip-cond">условный</span>
                  </div>
                  <div class="cond-label">{cond.label}</div>
                  {cond.kind !== 'damagePerStatus' ? (
                    <div class="cond-controls">
                      <label>
                        <span>Стаки: <b>{build.condStacks[mod.id] ?? 0}</b> / {cond.maxStacks}</span>
                        <input
                          type="range"
                          min={0}
                          max={cond.maxStacks}
                          step={1}
                          value={Math.min(build.condStacks[mod.id] ?? 0, cond.maxStacks)}
                          aria-label={`Стаки мода ${mod.nameRu}`}
                          onInput={(e) => setCond(mod.id, Number((e.currentTarget as HTMLInputElement).value))}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div class="build-section">
        <div class="build-section-head">
          <h3>Аркан</h3>
        </div>
        {availableArcanes.length > 0 ? (
          <>
            <select
              class="select"
              value={build.arcaneId || ''}
              onChange={(e) => {
                const id = (e.currentTarget as HTMLSelectElement).value || null;
                onChange({ ...build, arcaneId: id, arcaneStacks: 0 });
              }}
              aria-label={`Аркан билда ${label}`}
            >
              <option value="">Без аркана</option>
              {availableArcanes.map((a) => (
                <option key={a.id} value={a.id}>{a.nameRu} ({a.name})</option>
              ))}
            </select>
            {arcane ? (
              <div class="cond-card">
                <div class="cond-card-head">
                  <span class="cond-mod-name">{arcane.nameRu}</span>
                  <span class="cond-arcane-tag">аркан</span>
                </div>
                <div class="cond-label">{arcane.conditional.label}</div>
                <div class="cond-controls">
                  <label>
                    <span>Стаки: <b>{build.arcaneStacks}</b> / {arcane.conditional.maxStacks}</span>
                    <input
                      type="range"
                      min={0}
                      max={arcane.conditional.maxStacks}
                      step={1}
                      value={build.arcaneStacks}
                      aria-label={`Стаки аркана ${arcane.nameRu}`}
                      onInput={(e) => onChange({ ...build, arcaneStacks: Number((e.currentTarget as HTMLInputElement).value) })}
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <p class="muted small">Для этого класса оружия арканы в v1 не учитываются.</p>
        )}
      </div>

      {result ? (
        <details class="build-breakdown">
          <summary>Разбивка по типам урона и защите</summary>
          <div class="breakdown-grid">
            <div class="breakdown-stats">
              <div><span>Бонус урона от модов/арканов</span><b>{fmtPercent(result.damageBonus * 100, 1)}</b></div>
              <div><span>{speedLabel}</span><b>{fmtNum(result.fireRate, 2)} /с</b></div>
              <div><span>Средний крит-множитель</span><b>×{fmtNum(result.critAvgMult, 3)}</b></div>
              <div><span>Снижение урона бронёй</span><b>{fmtPercent(result.armorDr * 100, 1)}</b></div>
              <div><span>Бонус по фракции</span><b>{fmtPercent(result.factionBonus * 100, 1)}</b></div>
              <div><span>До защиты (средний {hitLabel})</span><b>{fmtNum(result.rawAvgShot, 1)}</b></div>
              <div><span>Цель</span><b>{FACTIONS.find((f) => f.id === target.faction)?.label || target.faction} · броня {fmtInt(target.armor)}</b></div>
            </div>
            <table class="breakdown-table">
              <thead>
                <tr><th>Тип</th><th>За {hitLabel}</th><th>Множ. фракции</th><th>С защитой</th></tr>
              </thead>
              <tbody>
                {result.types.map((t) => (
                  <tr key={t.type}>
                    <td>{elementLabel(t.type)}</td>
                    <td>{fmtNum(t.raw, 1)}</td>
                    <td class={t.factionMult > 1 ? 'mult-good' : t.factionMult < 1 ? 'mult-bad' : ''}>×{fmtNum(t.factionMult, 2)}</td>
                    <td>{fmtNum(t.effective, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}

interface CompareRow {
  label: string;
  valueA: string;
  valueB: string;
  rawA: number;
  rawB: number;
  /** Явная дельта вместо процентного сравнения rawB к rawA. */
  delta?: { text: string; tone: 'good' | 'bad' | 'neutral' };
}

function CompareTable({
  a,
  b,
  isMelee,
  capacityA,
  capacityB,
}: {
  a: BuildResult;
  b: BuildResult;
  isMelee: boolean;
  capacityA: CapacityResult;
  capacityB: CapacityResult;
}) {
  const hitLabel = isMelee ? 'удар' : 'выстрел';
  const formaDelta = capacityB.formaCount - capacityA.formaCount;
  const formaTone: 'good' | 'bad' | 'neutral' = formaDelta === 0 ? 'neutral' : formaDelta < 0 ? 'good' : 'bad';
  const drainDelta = capacityB.finalTotal - capacityA.finalTotal;
  const capLabel = (cap: CapacityResult) =>
    `${fmtNum(cap.finalTotal, 0)} / ${fmtNum(cap.capacity, 0)}${cap.fits ? '' : ' ⚠'}`;
  const rows: CompareRow[] = [
    { label: 'Устойчивый DPS', valueA: dps(a.sustainedDps), valueB: dps(b.sustainedDps), rawA: a.sustainedDps, rawB: b.sustainedDps },
    { label: isMelee ? 'Мгновенный DPS' : 'Залповый DPS', valueA: dps(a.burstDps), valueB: dps(b.burstDps), rawA: a.burstDps, rawB: b.burstDps },
    { label: `Средний урон за ${hitLabel}`, valueA: fmtNum(a.avgShot, 1), valueB: fmtNum(b.avgShot, 1), rawA: a.avgShot, rawB: b.avgShot },
    { label: `Урон за ${hitLabel} до защиты`, valueA: fmtNum(a.rawAvgShot, 1), valueB: fmtNum(b.rawAvgShot, 1), rawA: a.rawAvgShot, rawB: b.rawAvgShot },
    { label: 'Шанс крита', valueA: fmtPercent(a.critChance * 100, 1), valueB: fmtPercent(b.critChance * 100, 1), rawA: a.critChance, rawB: b.critChance },
    { label: 'Множитель крита', valueA: `×${fmtNum(a.critMult, 2)}`, valueB: `×${fmtNum(b.critMult, 2)}`, rawA: a.critMult, rawB: b.critMult },
    ...(isMelee ? [] : [{ label: 'Мультишот', valueA: fmtNum(a.multishot, 2), valueB: fmtNum(b.multishot, 2), rawA: a.multishot, rawB: b.multishot }]),
    { label: isMelee ? 'Скорость атаки' : 'Скорострельность', valueA: `${fmtNum(a.fireRate, 2)} /с`, valueB: `${fmtNum(b.fireRate, 2)} /с`, rawA: a.fireRate, rawB: b.fireRate },
    { label: 'Бонус урона (моды/арканы)', valueA: fmtPercent(a.damageBonus * 100, 1), valueB: fmtPercent(b.damageBonus * 100, 1), rawA: a.damageBonus, rawB: b.damageBonus },
    {
      label: 'Forma (минимум)',
      valueA: fmtNum(capacityA.formaCount, 0),
      valueB: fmtNum(capacityB.formaCount, 0),
      rawA: capacityA.formaCount,
      rawB: capacityB.formaCount,
      delta: { text: signedDiff(formaDelta), tone: formaTone },
    },
    {
      label: 'Дренаж / вместимость',
      valueA: capLabel(capacityA),
      valueB: capLabel(capacityB),
      rawA: capacityA.finalTotal,
      rawB: capacityB.finalTotal,
      delta: { text: signedDiff(drainDelta), tone: 'neutral' },
    },
  ];
  return (
    <div class="compare-wrap">
      <table class="compare-table">
        <thead>
          <tr>
            <th>Показатель</th>
            <th><span class="build-letter letter-a">A</span> Билд A</th>
            <th><span class="build-letter letter-b">B</span> Билд B</th>
            <th>B к A</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const d = row.delta ?? fmtDelta(row.rawB, row.rawA);
            return (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{row.valueA}</td>
                <td>{row.valueB}</td>
                <td class={`delta delta-${d.tone}`}>{d.text}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!capacityA.fits || !capacityB.fits ? (
        <p class="muted small compare-warn">
          <Icon name="warning" size={14} />{' '}
          {!capacityA.fits && !capacityB.fits
            ? 'Оба билда не помещаются в доступную вместимость'
            : !capacityA.fits
              ? 'Билд A не помещается в доступную вместимость'
              : 'Билд B не помещается в доступную вместимость'}
          {' '}— Forma и катализатор учтены. DPS всё равно посчитан по всем выбранным модам.
        </p>
      ) : null}
    </div>
  );
}

function weaponOptionLabel(w: CalcWeapon): string {
  return `${w.nameRu}${w.nameRu !== w.name ? ` (${w.name})` : ''}${w.type ? ` · ${typeLabel(w.type)}` : ''}`;
}

/**
 * Поле выбора оружия с поиском: можно листать список по классу или сразу
 * начать вводить название (русское, английское или тип оружия).
 */
function WeaponCombobox({
  weapons,
  selected,
  slotFilter,
  onSelect,
}: {
  weapons: CalcWeapon[];
  selected: CalcWeapon | null;
  slotFilter: SlotFilter;
  onSelect: (weapon: CalcWeapon) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = 'calc-weapon-list';

  const q = normalizeText(query);
  const matches = useMemo(() => {
    if (!q) return weapons.filter((w) => slotFilter === 'all' || w.slot === slotFilter);
    const tokens = q.split(' ').filter(Boolean);
    return weapons.filter((w) => {
      const hay = normalizeText(`${w.nameRu} ${w.name} ${w.type ? typeLabel(w.type) : ''}`);
      return tokens.every((token) => hay.includes(token));
    });
  }, [weapons, slotFilter, q]);

  const groups = useMemo(
    () => SLOT_ORDER
      .map((slot) => ({ slot, label: SLOT_LABELS[slot], weapons: matches.filter((w) => w.slot === slot) }))
      .filter((g) => g.weapons.length > 0),
    [matches],
  );
  const indexById = useMemo(() => new Map(matches.map((w, i) => [w.id, i])), [matches]);
  const activeWeapon = matches[active] || null;

  useEffect(() => {
    setActive(0);
  }, [q, open]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, [open]);

  const openList = () => {
    if (open) return;
    setOpen(true);
    setQuery('');
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (w: CalcWeapon) => {
    onSelect(w);
    close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) openList();
      else setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && activeWeapon) choose(activeWeapon);
      else if (!open) openList();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
      (e.currentTarget as HTMLInputElement).blur();
    }
  };

  return (
    <div
      class="weapon-combo"
      ref={wrapRef}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !wrapRef.current?.contains(next)) close();
      }}
    >
      <div class="weapon-combo-input-wrap">
        <Icon name="search" size={18} />
        <input
          id="calc-weapon"
          class="weapon-combo-input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && activeWeapon ? `calc-weapon-opt-${active}` : undefined}
          value={open ? query : selected ? weaponOptionLabel(selected) : ''}
          placeholder={
            open
              ? selected
                ? `Сейчас выбрано: ${selected.nameRu}. Начните вводить название…`
                : 'Начните вводить название — например, Хек или Hek'
              : 'Выберите оружие или начните вводить название'
          }
          autoComplete="off"
          spellcheck={false}
          onFocus={openList}
          onInput={(e) => {
            setOpen(true);
            setQuery((e.currentTarget as HTMLInputElement).value);
          }}
          onKeyDown={onKeyDown}
        />
        {open && query ? (
          <button
            class="icon-btn"
            type="button"
            aria-label="Очистить поле"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setQuery('')}
          >
            <Icon name="close" size={16} />
          </button>
        ) : null}
        <Icon name="chevronDown" size={18} />
      </div>
      {open ? (
        <div class="weapon-combo-list" id={listId} role="listbox" aria-label="Оружие">
          {matches.length === 0 ? (
            <div class="weapon-combo-empty">Ничего не найдено. Попробуйте русское или английское название.</div>
          ) : null}
          {groups.map((group) => (
            <div class="weapon-combo-group" key={group.slot}>
              <div class="weapon-combo-group-label">{group.label}</div>
              {group.weapons.map((w) => {
                const idx = indexById.get(w.id) ?? 0;
                return (
                  <button
                    key={w.id}
                    id={`calc-weapon-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={selected?.id === w.id}
                    class={`weapon-combo-option ${idx === active ? 'active' : ''} ${selected?.id === w.id ? 'selected' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(idx)}
                    onClick={() => choose(w)}
                  >
                    {weaponOptionLabel(w)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function CalculatorView() {
  const [calc, setCalc] = useState<CalculatorData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [weaponId, setWeaponId] = useState('');
  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');
  const [faction, setFaction] = useState('grineer');
  const [armor, setArmor] = useState(500);
  const [builds, setBuilds] = useState<{ A: BuildState; B: BuildState } | null>(null);
  const [picker, setPicker] = useState<{ key: 'A' | 'B'; slot: number } | null>(null);
  const [catalyst, setCatalyst] = useState(true);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await loadCalculator();
      setCalc(data);
      setSlotFilter('all');
      const defaultWeapon = data.weapons.find((w) => w.name === SAMPLE_WEAPON) || data.weapons[0];
      if (defaultWeapon) {
        setWeaponId(defaultWeapon.id);
        const sample = sampleBuild(data, defaultWeapon);
        setBuilds({ A: sample, B: cloneBuild(sample) });
      } else {
        setWeaponId('');
        setBuilds({ A: emptyBuild(), B: emptyBuild() });
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить данные калькулятора');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const weapon: CalcWeapon | null = useMemo(
    () => calc?.weapons.find((w) => w.id === weaponId) || null,
    [calc, weaponId],
  );
  const modsById = useMemo(() => (calc ? modsToMap(calc.mods) : new Map<string, CalcMod>()), [calc]);
  const arcanesById = useMemo(() => (calc ? arcanesToMap(calc.arcanes) : new Map<string, CalcArcane>()), [calc]);
  const target: TargetState = useMemo(() => ({ faction, armor }), [faction, armor]);

  const availableMods = useMemo(
    () => (calc && weapon ? modsForWeapon(calc.mods, weapon) : []),
    [calc, weapon],
  );
  const availableArcanes = useMemo(
    () => (calc && weapon ? arcanesForWeapon(calc.arcanes, weapon) : []),
    [calc, weapon],
  );
  const slotCounts = useMemo(() => {
    const counts: Record<string, number> = { all: calc?.weapons.length || 0 };
    for (const w of calc?.weapons || []) counts[w.slot] = (counts[w.slot] || 0) + 1;
    return counts;
  }, [calc]);

  const resultA = useMemo(
    () => (calc && weapon && builds ? computeBuild(weapon, builds.A, modsById, arcanesById, target) : null),
    [calc, weapon, builds, modsById, arcanesById, target],
  );
  const resultB = useMemo(
    () => (calc && weapon && builds ? computeBuild(weapon, builds.B, modsById, arcanesById, target) : null),
    [calc, weapon, builds, modsById, arcanesById, target],
  );

  // Вместимость и минимальный план Forma пересчитываются мгновенно при любой
  // перестановке/замене: полярности берутся из позиций слотов оружия.
  const capacityA = useMemo(
    () =>
      weapon && builds
        ? analyzeCapacity(modsForSlots(buildSlots(builds.A), modsById), weapon.polarities ?? [], { catalyst })
        : null,
    [weapon, builds, modsById, catalyst],
  );
  const capacityB = useMemo(
    () =>
      weapon && builds
        ? analyzeCapacity(modsForSlots(buildSlots(builds.B), modsById), weapon.polarities ?? [], { catalyst })
        : null,
    [weapon, builds, modsById, catalyst],
  );

  const updateBuild = (key: 'A' | 'B', next: BuildState) => {
    setBuilds((prev) => (prev ? { ...prev, [key]: next } : prev));
  };

  /** Любое изменение слотов: раскладка нормализуется, modIds синхронизируется, лишние стаки условий удаляются. */
  const updateSlots = (key: 'A' | 'B', nextSlots: ModSlots) => {
    setBuilds((prev) => {
      if (!prev) return prev;
      const build = prev[key];
      const ids = new Set(slotIds(nextSlots));
      const condStacks: Record<string, number> = {};
      for (const [id, value] of Object.entries(build.condStacks)) {
        if (ids.has(id)) condStacks[id] = value;
      }
      return { ...prev, [key]: withSlots({ ...build, condStacks }, nextSlots) };
    });
  };

  const copyBuild = (from: 'A' | 'B') => {
    const to = from === 'A' ? 'B' : 'A';
    setBuilds((prev) => (prev ? { ...prev, [to]: cloneBuild(prev[from]) } : prev));
  };

  /** «Очистить» убирает модули из всех 8 слотов; выбранный аркан сохраняется. */
  const clearBuild = (key: 'A' | 'B') => {
    setBuilds((prev) => {
      if (!prev) return prev;
      const next = withSlots({ ...prev[key], condStacks: {}, statusCount: 0 }, emptySlots());
      return { ...prev, [key]: next };
    });
  };

  const openSlot = (key: 'A' | 'B', index: number) => setPicker({ key, slot: index });

  const pickMod = (modId: string) => {
    if (!picker || !builds) return;
    const slots = buildSlots(builds[picker.key]);
    updateSlots(picker.key, placeModInSlot(slots, modId, picker.slot));
    setPicker(null);
  };

  const removePickedSlot = () => {
    if (!picker || !builds) return;
    const slots = buildSlots(builds[picker.key]);
    updateSlots(picker.key, removeSlot(slots, picker.slot));
    setPicker(null);
  };

  const switchWeapon = (next: CalcWeapon) => {
    if (!calc) return;
    setWeaponId(next.id);
    setBuilds((prev) => (prev ? { A: pruneBuild(prev.A, next, calc), B: pruneBuild(prev.B, next, calc) } : prev));
    setPicker(null);
  };
  const handleSlotFilter = (filter: SlotFilter) => {
    setSlotFilter(filter);
    if (!calc) return;
    if (filter !== 'all' && weapon?.slot !== filter) {
      const next = calc.weapons.find((w) => w.slot === filter);
      if (next) switchWeapon(next);
    }
  };

  if (loading) {
    return (
      <div class="view">
        <div class="view-head"><div><h1>Калькулятор урона</h1><p class="view-sub">{VIEW_SUB}</p></div></div>
        <div class="skeleton-line" />
        <div class="skeleton-grid">{[0, 1, 2, 3].map((i) => <div class="skeleton-card" key={i} />)}</div>
        <div class="loading-line"><span class="spinner" /> Загружаем оружие и моды…</div>
      </div>
    );
  }

  if (loadError || !calc || !builds) {
    return (
      <div class="view">
        <div class="view-head"><div><h1>Калькулятор урона</h1><p class="view-sub">{VIEW_SUB}</p></div></div>
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
          <h3>Калькулятор не загрузился</h3>
          <p>{loadError || 'Нет данных'}</p>
          <button class="btn btn-primary" type="button" onClick={() => void load()}><Icon name="refresh" size={16} /> Повторить</button>
        </div>
      </div>
    );
  }

  const armorDr = enemyDamageReduction(armor);
  const unsupported = calc.unsupportedConditionalMods || [];
  const isMelee = weapon?.slot === 'melee';
  const pickerState = picker && builds ? { key: picker.key, slot: picker.slot, slots: buildSlots(builds[picker.key]) } : null;
  const pickerPolarity = pickerState && weapon ? weapon.polarities?.[pickerState.slot] ?? null : null;

  return (
    <div class="view">
      <div class="view-head">
        <div>
          <h1>Калькулятор урона</h1>
          <p class="view-sub">
            v1: основное оружие (винтовки, дробовики, луки, снайперские винтовки, ракетницы), вторичное оружие и ближний бой.
            Арчвинг и оружие стражей не включены. Сравни два билда на одном оружии и одной цели.
          </p>
        </div>
      </div>

      <div class="notice notice-muted">
        <Icon name="tip" size={16} />
        <span>
          Это <b>упрощённая модель</b> для сравнения билдов, а не симуляция боя: не учитываются статусы и DoT, способности, ривены,
          инкарнон-формы, Alt-fire/AoE, хедшоты, разброс, смена магазина/перезарядки модами и арканы ближнего боя. Для ближнего боя
          мультишот равен 1, а перезарядка не учитывается. Числа — оценка; подробные допущения — внизу страницы.
        </span>
      </div>

      <div class="calc-top">
        <div class="calc-field">
          <label for="calc-weapon">Оружие</label>
          <div class="filter-chips" role="group" aria-label="Класс оружия">
            <button type="button" class={`chip-btn ${slotFilter === 'all' ? 'active' : ''}`} onClick={() => handleSlotFilter('all')}>
              Все ({slotCounts.all})
            </button>
            {SLOT_ORDER.map((slot) => (
              <button
                key={slot}
                type="button"
                class={`chip-btn ${slotFilter === slot ? 'active' : ''}`}
                onClick={() => handleSlotFilter(slot)}
              >
                {SLOT_LABELS[slot]} ({slotCounts[slot] || 0})
              </button>
            ))}
          </div>
          <WeaponCombobox
            weapons={calc.weapons}
            selected={weapon}
            slotFilter={slotFilter}
            onSelect={(next) => {
              switchWeapon(next);
              setSlotFilter(next.slot);
            }}
          />
          {weapon ? (
            <div class="weapon-base">
              <span class="muted small">База:</span>
              {Object.entries(weapon.damage).map(([k, v]) => <span class="type-chip" key={k}>{elementLabel(k)} <b>{fmtNum(v, 1)}</b></span>)}
              <span class="type-chip">Крит <b>{fmtPercent(weapon.critChance * 100, 1)} × {fmtNum(weapon.critMult, 2)}</b></span>
              <span class="type-chip">Статус <b>{fmtPercent(weapon.statusChance * 100, 1)}</b></span>
              <span class="type-chip">{isMelee ? 'Скорость атаки' : 'Скорострельность'} <b>{fmtNum(weapon.fireRate, 2)}/с</b></span>
              {weapon.magazine != null ? <span class="type-chip">Магазин <b>{fmtInt(weapon.magazine)}</b></span> : null}
              {weapon.reload != null ? <span class="type-chip">Перезарядка <b>{fmtNum(weapon.reload, 2)} с</b></span> : null}
              {!isMelee && weapon.multishot > 1 ? <span class="type-chip">Мультишот <b>{fmtNum(weapon.multishot, 2)}</b></span> : null}
            </div>
          ) : null}
        </div>

        <div class="calc-field">
          <label for="calc-faction">Цель</label>
          <select id="calc-faction" class="select" value={faction} onChange={(e) => setFaction((e.currentTarget as HTMLSelectElement).value)}>
            {FACTIONS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <div class="armor-row">
            <label for="calc-armor">Броня цели: <b>{fmtInt(armor)}</b> · снижение урона <b>{fmtPercent(armorDr * 100, 1)}</b></label>
            <input
              id="calc-armor"
              type="range"
              min={0}
              max={2700}
              step={25}
              value={armor}
              onInput={(e) => setArmor(Number((e.currentTarget as HTMLInputElement).value))}
            />
            <div class="filter-chips">
              {ARMOR_PRESETS.map((p) => (
                <button key={p.value} type="button" class={`chip-btn ${armor === p.value ? 'active' : ''}`} onClick={() => setArmor(p.value)}>
                  {p.label}
                </button>
              ))}
            </div>
            <p class="muted small">DR = 90% × √(броня / 2700). Щиты, Overguard и снижение брони в v1 не учитываются.</p>
          </div>
        </div>
      </div>

      {weapon ? (
        <>
          <div class="calc-catalyst">
            <label
              class="catalyst-toggle"
              title="Орокин-катализатор удваивает вместимость модов: 30 → 60 на 30 ранге оружия"
            >
              <input
                type="checkbox"
                checked={catalyst}
                onChange={(e) => setCatalyst((e.currentTarget as HTMLInputElement).checked)}
              />
              <span class="catalyst-switch" aria-hidden="true" />
              <span class="catalyst-label">Орокин-катализатор</span>
            </label>
            <span class="catalyst-hint">
              <Icon name="tip" size={14} />
              <span>
                Ранг оружия 30 · вместимость модов <b>{catalyst ? '60' : '30'} ед.</b>
                {catalyst ? ' (30 × 2 с катализатором)' : ' (без катализатора; с ним — 60)'}. Моды — максимального ранга.
              </span>
            </span>
          </div>

          <div class="builds-grid">
            <BuildCard
              label="A"
              build={builds.A}
              result={resultA}
              target={target}
              weapon={weapon}
              modsById={modsById}
              arcanesById={arcanesById}
              availableArcanes={availableArcanes}
              capacity={capacityA as CapacityResult}
              onChange={(next) => updateBuild('A', next)}
              onSlotsChange={(next) => updateSlots('A', next)}
              onOpenSlot={(index) => openSlot('A', index)}
              onCopy={() => copyBuild('A')}
              onClear={() => clearBuild('A')}
            />
            <BuildCard
              label="B"
              build={builds.B}
              result={resultB}
              target={target}
              weapon={weapon}
              modsById={modsById}
              arcanesById={arcanesById}
              availableArcanes={availableArcanes}
              capacity={capacityB as CapacityResult}
              onChange={(next) => updateBuild('B', next)}
              onSlotsChange={(next) => updateSlots('B', next)}
              onOpenSlot={(index) => openSlot('B', index)}
              onCopy={() => copyBuild('B')}
              onClear={() => clearBuild('B')}
            />
          </div>
        </>
      ) : null}

      {resultA && resultB && weapon && capacityA && capacityB ? (
        <section class="section">
          <div class="section-head"><div class="section-title-wrap"><div><h2>Сравнение</h2><p class="section-sub">B относительно A · {FACTIONS.find((f) => f.id === faction)?.label} · броня {fmtInt(armor)} (DR {fmtPercent(armorDr * 100, 1)})</p></div></div></div>
          <CompareTable a={resultA} b={resultB} isMelee={isMelee} capacityA={capacityA} capacityB={capacityB} />
          <p class="muted small">
            «Устойчивый DPS» учитывает перезарядку: залповый DPS × время стрельбы / (время стрельбы + перезарядка).
            Для ближнего боя перезарядки нет — устойчивый DPS совпадает с залповым. Крит — средний ожидаемый множитель 1 + шанс × (множитель − 1).
            «Forma (минимум)» — минимальное число поляризаций, чтобы раскладка поместилась в вместимость; «Дренаж / вместимость» — суммарный дренаж после этих Forma.
          </p>
        </section>
      ) : null}

      <details class="assumptions">
        <summary><Icon name="warning" size={16} /> Допущения и ограничения v1</summary>
        <ul>
          {calc.limits.map((limit, i) => <li key={i}>{limit}</li>)}
        </ul>
        <p class="muted small">
          Вместимость и Forma: мод в слоте с совпадающей полярностью — ceil(дренаж / 2); в слоте с другой полярностью — дренаж + round(дренаж × 0.25);
          в пустом слоте или у мода без полярности — полный дренаж. Вместимость на 30 ранге: 30 ед. без катализатора и 60 ед. с Орокин-катализатором.
          Одна Forma поляризует один слот под полярность стоящего в нём мода; минимальное число поляризаций подбирается автоматически по наибольшей экономии.
          Учитываются только 8 основных слотов: Эксилус-слот, Умбра-Forma и смена полярности вручную не моделируются.
        </p>
        <p class="muted small">
          Условные моды, не вошедшие в v1 ({unsupported.length}): {unsupported.slice(0, 24).join(', ')}{unsupported.length > 24 ? '…' : ''}.
          Базовые данные: WFCD/warframe-items (моды и оружие), формулы — Damage 3.0 (вики, версия 36+); сформировано {new Date(calc.generatedAt).toLocaleDateString('ru-RU')}.
        </p>
      </details>

      {pickerState && weapon ? (
        <ModPicker
          buildKey={pickerState.key}
          slotIndex={pickerState.slot}
          slots={pickerState.slots}
          slotPolarity={pickerPolarity}
          mods={availableMods}
          modsById={modsById}
          weaponName={weapon.nameRu}
          isMelee={isMelee}
          onPlace={pickMod}
          onRemove={removePickedSlot}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </div>
  );
}

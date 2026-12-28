import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BuildResult } from '../lib/calc/engine';
import { arcanesToMap, computeBuild, modsToMap, summarizeEffects } from '../lib/calc/engine';
import { arcanesForWeapon, modsForWeapon, SLOT_LABELS, SLOT_ORDER } from '../lib/calc/compat';
import { ARMOR_PRESETS, FACTIONS, enemyDamageReduction } from '../lib/calc/factions';
import { loadCalculator } from '../lib/data';
import { fmtInt, fmtNum, fmtPercent } from '../lib/format';
import { elementLabel, typeLabel } from '../lib/labels';
import { normalizeText } from '../lib/search';
import type { BuildState, CalcArcane, CalcMod, CalcWeapon, CalculatorData, TargetState } from '../lib/types';
import { Icon } from './Icon';

const MAX_MODS = 8;
const SAMPLE_WEAPON = 'Braton Prime';
const SAMPLE_MODS = ['Serration', 'Split Chamber', 'Point Strike', 'Vital Sense', 'Infected Clip', 'Cryo Rounds'];
const VIEW_SUB = 'Основное и вторичное оружие, ближний бой: прямой урон, криты, стихии, броня и фракции';

type Slot = CalcWeapon['slot'];
type SlotFilter = 'all' | Slot;

function emptyBuild(): BuildState {
  return { modIds: [], arcaneId: null, arcaneStacks: 0, condStacks: {}, statusCount: 0 };
}

function cloneBuild(build: BuildState): BuildState {
  return {
    modIds: [...build.modIds],
    arcaneId: build.arcaneId,
    arcaneStacks: build.arcaneStacks,
    condStacks: { ...build.condStacks },
    statusCount: build.statusCount,
  };
}

function sampleBuild(calc: CalculatorData, weapon: CalcWeapon): BuildState {
  const allowed = new Set(modsForWeapon(calc.mods, weapon).map((m) => m.id));
  const modIds = SAMPLE_MODS.map((name) => calc.mods.find((m) => m.name === name)?.id)
    .filter((id): id is string => Boolean(id && allowed.has(id)))
    .slice(0, MAX_MODS);
  const arcanes = arcanesForWeapon(calc.arcanes, weapon);
  const arcane = arcanes.find((a) => a.name === 'Primary Merciless') || arcanes[0];
  return {
    modIds,
    arcaneId: arcane?.id || null,
    arcaneStacks: 0,
    condStacks: {},
    statusCount: 0,
  };
}

/** Убирает из билда моды и аркан, несовместимые с выбранным оружием. */
function pruneBuild(build: BuildState, weapon: CalcWeapon, calc: CalculatorData): BuildState {
  const allowedMods = new Set(modsForWeapon(calc.mods, weapon).map((m) => m.id));
  const allowedArcanes = new Set(arcanesForWeapon(calc.arcanes, weapon).map((a) => a.id));
  const modIds = build.modIds.filter((id) => allowedMods.has(id));
  const condStacks: Record<string, number> = {};
  for (const id of modIds) {
    if (build.condStacks[id] != null) condStacks[id] = build.condStacks[id];
  }
  const arcaneId = build.arcaneId && allowedArcanes.has(build.arcaneId) ? build.arcaneId : null;
  return {
    modIds,
    arcaneId,
    arcaneStacks: arcaneId ? build.arcaneStacks : 0,
    condStacks,
    statusCount: build.statusCount,
  };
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

function EffectChips({ mod, isMelee }: { mod: CalcMod; isMelee: boolean }) {
  const summary = summarizeEffects(mod.effects, isMelee);
  return (
    <span class="mod-effect-summary">
      {summary || '—'}
      {mod.conditional ? <span class="chip chip-cond">условный</span> : null}
    </span>
  );
}

function ModPicker({
  buildKey,
  build,
  mods,
  weaponName,
  isMelee,
  onAdd,
  onClose,
}: {
  buildKey: 'A' | 'B';
  build: BuildState;
  mods: CalcMod[];
  weaponName: string;
  isMelee: boolean;
  onAdd: (modId: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const selected = useMemo(() => new Set(build.modIds), [build.modIds]);
  const full = build.modIds.length >= MAX_MODS;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const list = useMemo(() => {
    const q = normalizeText(query);
    return mods
      .filter((m) => !selected.has(m.id))
      .filter((m) => {
        if (!q) return true;
        const hay = normalizeText(`${m.nameRu} ${m.name}`);
        return q.split(' ').every((t) => hay.includes(t));
      })
      .sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));
  }, [mods, query, selected]);

  return (
    <div class="modal-backdrop" role="presentation" onClick={onClose}>
      <div class="modal modal-picker" role="dialog" aria-modal="true" aria-label={`Добавить мод в билд ${buildKey}`} onClick={(e) => e.stopPropagation()}>
        <div class="modal-head">
          <div class="modal-heading">
            <h2>Добавить мод · билд {buildKey}</h2>
            <div class="muted small">
              Слотов: {build.modIds.length}/{MAX_MODS}. Моды — максимального ранга; показаны совместимые с «{weaponName}».
            </div>
          </div>
          <button class="icon-btn" type="button" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={20} /></button>
        </div>
        <div class="modal-body">
          <div class="search-box compact">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
              placeholder="Поиск мода на русском или английском…"
              aria-label="Поиск мода"
              autoComplete="off"
            />
          </div>
          {full ? (
            <div class="notice notice-warn"><Icon name="warning" size={14} /><span>В билде уже {MAX_MODS} модов. Убери один, чтобы добавить другой.</span></div>
          ) : null}
          {list.length === 0 ? (
            <p class="muted">Ничего не найдено.</p>
          ) : (
            <ul class="picker-list">
              {list.map((mod) => (
                <li key={mod.id}>
                  <button type="button" class="picker-item" disabled={full} onClick={() => onAdd(mod.id)}>
                    <span class="picker-main">
                      <span class="result-name">{mod.nameRu}</span>
                      <span class="result-latin">{mod.name}</span>
                      <EffectChips mod={mod} isMelee={isMelee} />
                    </span>
                    <span class="picker-add"><Icon name="plus" size={16} /> Добавить</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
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
  onChange,
  onPicker,
  onCopy,
  onClear,
}: {
  label: 'A' | 'B';
  build: BuildState;
  result: BuildResult | null;
  target: TargetState;
  weapon: CalcWeapon;
  modsById: Map<string, CalcMod>;
  arcanesById: Map<string, CalcArcane>;
  availableArcanes: CalcArcane[];
  onChange: (next: BuildState) => void;
  onPicker: () => void;
  onCopy: () => void;
  onClear: () => void;
}) {
  const arcane = build.arcaneId ? arcanesById.get(build.arcaneId) || null : null;
  const selectedMods = build.modIds.map((id) => modsById.get(id)).filter((m): m is CalcMod => Boolean(m));
  const isMelee = weapon.slot === 'melee';
  const speedLabel = isMelee ? 'Скорость атаки' : 'Скорострельность';
  const hitLabel = isMelee ? 'удар' : 'выстрел';
  const hitLabelCap = isMelee ? 'Удар' : 'Выстрел';

  const setCond = (modId: string, stacks: number) => {
    onChange({ ...build, condStacks: { ...build.condStacks, [modId]: stacks } });
  };
  const removeMod = (modId: string) => {
    const condStacks = { ...build.condStacks };
    delete condStacks[modId];
    onChange({ ...build, modIds: build.modIds.filter((id) => id !== modId), condStacks });
  };

  return (
    <section class={`build-card build-${label.toLowerCase()}`}>
      <div class="build-head">
        <div class="build-title">
          <span class={`build-letter letter-${label.toLowerCase()}`}>{label}</span>
          <div>
            <h2>Билд {label}</h2>
            <span class="muted small">Моды: {build.modIds.length}/{MAX_MODS}</span>
          </div>
        </div>
        <div class="build-head-actions">
          <button type="button" class="btn btn-ghost btn-small" onClick={onCopy} title={`Скопировать билд ${label} в другой`}>
            <Icon name="copy" size={14} /> В {label === 'A' ? 'B' : 'A'}
          </button>
          <button type="button" class="btn btn-ghost btn-small" onClick={onClear} title="Очистить билд">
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

      <div class="build-section">
        <div class="build-section-head">
          <h3>Моды</h3>
          <button type="button" class="btn btn-primary btn-small" onClick={onPicker} disabled={build.modIds.length >= MAX_MODS}>
            <Icon name="plus" size={14} /> Добавить мод
          </button>
        </div>
        {selectedMods.length === 0 ? (
          <p class="muted small">Модов пока нет. Добавь моды, чтобы увидеть расчёт.</p>
        ) : (
          <ul class="selected-mod-list">
            {selectedMods.map((mod) => (
              <li key={mod.id} class="selected-mod">
                <div class="selected-mod-top">
                  <div>
                    <div class="selected-mod-name">{mod.nameRu}</div>
                    <div class="muted small">{mod.name} · {mod.drain ?? '—'} ед. · {summarizeEffects(mod.effects, isMelee) || '—'}</div>
                  </div>
                  <button type="button" class="icon-btn small" aria-label={`Убрать ${mod.nameRu}`} onClick={() => removeMod(mod.id)}>
                    <Icon name="close" size={15} />
                  </button>
                </div>
                {mod.conditional ? (
                  <div class="cond-box">
                    <div class="cond-label">{mod.conditional.label}</div>
                    <div class="cond-controls">
                      {mod.conditional.kind !== 'damagePerStatus' ? (
                        <label>
                          <span>Стаки: <b>{build.condStacks[mod.id] ?? 0}</b> / {mod.conditional.maxStacks}</span>
                          <input
                            type="range"
                            min={0}
                            max={mod.conditional.maxStacks}
                            step={1}
                            value={build.condStacks[mod.id] ?? 0}
                            onInput={(e) => setCond(mod.id, Number((e.currentTarget as HTMLInputElement).value))}
                          />
                        </label>
                      ) : null}
                      {mod.conditional.kind === 'damagePerStatusStack' || mod.conditional.kind === 'damagePerStatus' ? (
                        <label>
                          <span>Типов статусов на цели: <b>{build.statusCount}</b> / {mod.conditional.maxStatuses ?? 5}</span>
                          <input
                            type="range"
                            min={0}
                            max={mod.conditional.maxStatuses ?? 5}
                            step={1}
                            value={build.statusCount}
                            onInput={(e) => onChange({ ...build, statusCount: Number((e.currentTarget as HTMLInputElement).value) })}
                          />
                        </label>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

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
              <div class="cond-box">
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

function CompareTable({ a, b, isMelee }: { a: BuildResult; b: BuildResult; isMelee: boolean }) {
  const hitLabel = isMelee ? 'удар' : 'выстрел';
  const rows: { label: string; valueA: string; valueB: string; rawA: number; rawB: number; delta?: boolean }[] = [
    { label: 'Устойчивый DPS', valueA: dps(a.sustainedDps), valueB: dps(b.sustainedDps), rawA: a.sustainedDps, rawB: b.sustainedDps, delta: true },
    { label: isMelee ? 'Мгновенный DPS' : 'Залповый DPS', valueA: dps(a.burstDps), valueB: dps(b.burstDps), rawA: a.burstDps, rawB: b.burstDps, delta: true },
    { label: `Средний урон за ${hitLabel}`, valueA: fmtNum(a.avgShot, 1), valueB: fmtNum(b.avgShot, 1), rawA: a.avgShot, rawB: b.avgShot, delta: true },
    { label: `Урон за ${hitLabel} до защиты`, valueA: fmtNum(a.rawAvgShot, 1), valueB: fmtNum(b.rawAvgShot, 1), rawA: a.rawAvgShot, rawB: b.rawAvgShot, delta: true },
    { label: 'Шанс крита', valueA: fmtPercent(a.critChance * 100, 1), valueB: fmtPercent(b.critChance * 100, 1), rawA: a.critChance, rawB: b.critChance },
    { label: 'Множитель крита', valueA: `×${fmtNum(a.critMult, 2)}`, valueB: `×${fmtNum(b.critMult, 2)}`, rawA: a.critMult, rawB: b.critMult, delta: true },
    ...(isMelee ? [] : [{ label: 'Мультишот', valueA: fmtNum(a.multishot, 2), valueB: fmtNum(b.multishot, 2), rawA: a.multishot, rawB: b.multishot, delta: true }]),
    { label: isMelee ? 'Скорость атаки' : 'Скорострельность', valueA: `${fmtNum(a.fireRate, 2)} /с`, valueB: `${fmtNum(b.fireRate, 2)} /с`, rawA: a.fireRate, rawB: b.fireRate, delta: true },
    { label: 'Бонус урона (моды/арканы)', valueA: fmtPercent(a.damageBonus * 100, 1), valueB: fmtPercent(b.damageBonus * 100, 1), rawA: a.damageBonus, rawB: b.damageBonus },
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
            const d = fmtDelta(row.rawB, row.rawA);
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
  const [picker, setPicker] = useState<'A' | 'B' | null>(null);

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

  const updateBuild = (key: 'A' | 'B', next: BuildState) => {
    setBuilds((prev) => (prev ? { ...prev, [key]: next } : prev));
  };
  const copyBuild = (from: 'A' | 'B') => {
    const to = from === 'A' ? 'B' : 'A';
    setBuilds((prev) => (prev ? { ...prev, [to]: cloneBuild(prev[from]) } : prev));
  };
  const clearBuild = (key: 'A' | 'B') => {
    setBuilds((prev) => (prev ? { ...prev, [key]: emptyBuild() } : prev));
  };
  const addMod = (key: 'A' | 'B', modId: string) => {
    setBuilds((prev) => {
      if (!prev) return prev;
      const b = prev[key];
      if (b.modIds.length >= MAX_MODS || b.modIds.includes(modId)) return prev;
      return { ...prev, [key]: { ...b, modIds: [...b.modIds, modId] } };
    });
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
            onChange={(next) => updateBuild('A', next)}
            onPicker={() => setPicker('A')}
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
            onChange={(next) => updateBuild('B', next)}
            onPicker={() => setPicker('B')}
            onCopy={() => copyBuild('B')}
            onClear={() => clearBuild('B')}
          />
        </div>
      ) : null}

      {resultA && resultB && weapon ? (
        <section class="section">
          <div class="section-head"><div class="section-title-wrap"><div><h2>Сравнение</h2><p class="section-sub">B относительно A · {FACTIONS.find((f) => f.id === faction)?.label} · броня {fmtInt(armor)} (DR {fmtPercent(armorDr * 100, 1)})</p></div></div></div>
          <CompareTable a={resultA} b={resultB} isMelee={isMelee} />
          <p class="muted small">
            «Устойчивый DPS» учитывает перезарядку: залповый DPS × время стрельбы / (время стрельбы + перезарядка).
            Для ближнего боя перезарядки нет — устойчивый DPS совпадает с залповым. Крит — средний ожидаемый множитель 1 + шанс × (множитель − 1).
          </p>
        </section>
      ) : null}

      <details class="assumptions">
        <summary><Icon name="warning" size={16} /> Допущения и ограничения v1</summary>
        <ul>
          {calc.limits.map((limit, i) => <li key={i}>{limit}</li>)}
        </ul>
          <p class="muted small">
            Условные моды, не вошедшие в v1 ({unsupported.length}): {unsupported.slice(0, 24).join(', ')}{unsupported.length > 24 ? '…' : ''}.
            Базовые данные: WFCD/warframe-items (моды и оружие), формулы — Damage 3.0 (вики, версия 36+); сформировано {new Date(calc.generatedAt).toLocaleDateString('ru-RU')}.
          </p>
        </details>

      {picker && weapon ? (
        <ModPicker
          buildKey={picker}
          build={builds[picker]}
          mods={availableMods}
          weaponName={weapon.nameRu}
          isMelee={isMelee}
          onAdd={(modId) => addMod(picker, modId)}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </div>
  );
}

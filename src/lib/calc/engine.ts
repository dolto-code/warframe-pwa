import { clamp, fmtNum } from '../format';
import type {
  ArcaneInfo,
  BuildState,
  CalcArcane,
  CalcMod,
  CalcWeapon,
  DamageType,
  Effects,
  PrimaryElement,
  StatusResult,
  TargetState,
} from '../types';
import { enemyDamageReduction, factionMultiplier } from './factions';
import { computeStatus } from './status';

export const PRIMARY_ELEMENTS: PrimaryElement[] = ['toxin', 'electricity', 'cold', 'heat'];

const COMBO: Record<string, DamageType> = {
  'electricity+toxin': 'corrosive',
  'cold+heat': 'blast',
  'heat+toxin': 'gas',
  'electricity+heat': 'radiation',
  'cold+electricity': 'magnetic',
  'cold+toxin': 'viral',
};

const DISPLAY_ORDER: DamageType[] = [
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'viral',
  'corrosive',
  'radiation',
  'magnetic',
  'gas',
  'blast',
  'void',
  'tau',
  'true',
];

export interface DamageTypeBreakdown {
  type: DamageType;
  raw: number;
  factionMult: number;
  effective: number;
}

export interface BuildResult {
  /** Суммарный урон за выстрел до защиты цели (с мультишотом и критами, без фракции/брони). */
  rawAvgShot: number;
  /** Средний урон за выстрел с учётом защиты цели. */
  avgShot: number;
  /** Урон за выстрел до защиты, без критов. */
  rawPerShotNoCrit: number;
  burstDps: number;
  sustainedDps: number;
  critChance: number;
  critMult: number;
  critAvgMult: number;
  multishot: number;
  fireRate: number;
  /** Cannonade зафиксировал скорострельность на базовой. */
  fireRateLocked: boolean;
  magazine: number;
  reload: number;
  damageBonus: number;
  factionBonus: number;
  armorDr: number;
  types: DamageTypeBreakdown[];
  effects: Effects;
  elementOrder: PrimaryElement[];
  /** Статус, DoT и эффекты статуса (устойчивый бой по одной цели). */
  status: StatusResult;
}

export function emptyEffects(): Effects {
  return {
    damage: 0,
    multishot: 0,
    critChance: 0,
    critDamage: 0,
    fireRate: 0,
    statusChance: 0,
    statusDuration: 0,
    statusDamage: 0,
    magazine: 0,
    reload: 0,
    forcedSlashOnCrit: 0,
    forcedSlashFromImpact: 0,
    element: {},
    physical: {},
    faction: {},
    statusStacks: {},
  };
}

function addNumber(
  target: Effects,
  key:
    | 'damage'
    | 'multishot'
    | 'critChance'
    | 'critDamage'
    | 'fireRate'
    | 'statusChance'
    | 'statusDuration'
    | 'statusDamage'
    | 'magazine'
    | 'reload'
    | 'forcedSlashOnCrit'
    | 'forcedSlashFromImpact',
  value: number | undefined,
) {
  if (typeof value === 'number' && Number.isFinite(value)) target[key] = (target[key] || 0) + value;
}

function addNested(
  target: Effects,
  key: 'element' | 'physical' | 'faction' | 'statusStacks',
  add: Record<string, number> | undefined,
) {
  if (!add) return;
  for (const [k, v] of Object.entries(add)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      (target[key] as Record<string, number>)[k] = ((target[key] as Record<string, number>)[k] || 0) + v;
    }
  }
}

function mergeModEffects(target: Effects, source: Effects | undefined) {
  if (!source) return;
  addNumber(target, 'damage', source.damage);
  addNumber(target, 'multishot', source.multishot);
  addNumber(target, 'critChance', source.critChance);
  addNumber(target, 'critDamage', source.critDamage);
  addNumber(target, 'fireRate', source.fireRate);
  addNumber(target, 'statusChance', source.statusChance);
  addNumber(target, 'statusDuration', source.statusDuration);
  addNumber(target, 'statusDamage', source.statusDamage);
  addNumber(target, 'magazine', source.magazine);
  addNumber(target, 'reload', source.reload);
  addNumber(target, 'forcedSlashOnCrit', source.forcedSlashOnCrit);
  addNumber(target, 'forcedSlashFromImpact', source.forcedSlashFromImpact);
  addNested(target, 'element', source.element as Record<string, number> | undefined);
  addNested(target, 'physical', source.physical as Record<string, number> | undefined);
  addNested(target, 'faction', source.faction);
  addNested(target, 'statusStacks', source.statusStacks as Record<string, number> | undefined);
}

export function combineElements(a: PrimaryElement, b: PrimaryElement): DamageType {
  const key = [a, b].sort().join('+');
  return COMBO[key] || a;
}

/** Собирает все эффекты билда: моды (с порядком стихий), условные стаки, аркан. */
export function collectEffects(
  build: BuildState,
  modsById: Map<string, CalcMod>,
  arcanesById: Map<string, CalcArcane>,
): { effects: Effects; elementOrder: PrimaryElement[] } {
  const effects = emptyEffects();
  effects.element = {};
  effects.physical = {};
  effects.faction = {};
  const elementOrder: PrimaryElement[] = [];

  for (const modId of build.modIds) {
    const mod = modsById.get(modId);
    if (!mod) continue;
    mergeModEffects(effects, mod.effects);

    const element = mod.effects.element || {};
    for (const key of PRIMARY_ELEMENTS) {
      if ((element[key] || 0) > 1e-9 && !elementOrder.includes(key)) elementOrder.push(key);
    }

    const cond = mod.conditional;
    if (!cond) continue;
    const stacks = clamp(build.condStacks[modId] ?? 0, 0, cond.maxStacks);
    const statuses = clamp(build.statusCount ?? 0, 0, cond.maxStatuses ?? 5);
    if (cond.kind === 'multishotPerStack') {
      addNumber(effects, 'multishot', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'damagePerStatusStack') {
      addNumber(effects, 'damage', (cond.perStatus || 0) * stacks * statuses);
    } else if (cond.kind === 'damagePerStatus') {
      addNumber(effects, 'damage', (cond.perStatus || 0) * statuses);
    } else if (cond.kind === 'critDamagePerStack') {
      addNumber(effects, 'critDamage', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'critChancePerStack') {
      addNumber(effects, 'critChance', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'statusChancePerStack') {
      addNumber(effects, 'statusChance', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'fireRatePerStack') {
      addNumber(effects, 'fireRate', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'damageFlat') {
      addNumber(effects, 'damage', (cond.perStack || 0) * stacks);
    } else if (cond.kind === 'multishotFlat') {
      addNumber(effects, 'multishot', (cond.perStack || 0) * stacks);
    }
  }

  if (build.arcaneId) {
    const arcane = arcanesById.get(build.arcaneId);
    if (arcane) {
      const cond = arcane.conditional;
      const stacks = clamp(build.arcaneStacks ?? 0, 0, cond.maxStacks);
      if (cond.kind === 'damagePerStack') {
        addNumber(effects, 'damage', (cond.perStack || 0) * stacks);
      } else if (cond.kind === 'critDamageAndMultishotPerStack') {
        addNumber(effects, 'critDamage', (cond.critDamagePerStack || 0) * stacks);
        addNumber(effects, 'multishot', (cond.multishotPerStack || 0) * stacks);
      } else if (cond.kind === 'multishotPerStack') {
        addNumber(effects, 'multishot', (cond.perStack || 0) * stacks);
      } else if (cond.kind === 'damageFlat') {
        addNumber(effects, 'damage', (cond.perStack || 0) * stacks);
      } else if (cond.kind === 'multishotFlat') {
        addNumber(effects, 'multishot', (cond.perStack || 0) * stacks);
      }
    }
  }

  return { effects, elementOrder };
}

/**
 * Упрощённая, но прозрачная модель прямого урона оружия:
 *  - база + физические/элементальные моды → (1 + бонус урона) → × мультишот;
 *  - средний крит: 1 + шанс крита × (множитель − 1);
 *  - фракционные множители Damage 3.0 и броня врага: DR = 90% × √(броня / 2700).
 *  - для ближнего боя: мультишот = 1, перезарядка не учитывается (устойчивый DPS = залповый),
 *    «скорострельность» — базовая скорость атаки оружия с учётом модов.
 */
export function computeBuild(
  weapon: CalcWeapon,
  build: BuildState,
  modsById: Map<string, CalcMod>,
  arcanesById: Map<string, CalcArcane>,
  target: TargetState,
): BuildResult {
  const { effects, elementOrder } = collectEffects(build, modsById, arcanesById);
  const fireRateLocked = build.modIds.some((id) => modsById.get(id)?.locksFireRate);

  const baseTotal = Object.values(weapon.damage).reduce((acc, v) => acc + (v || 0), 0);
  const finalTypes = new Map<DamageType, number>();
  for (const [type, value] of Object.entries(weapon.damage) as [DamageType, number][]) {
    if (value > 0) finalTypes.set(type, (finalTypes.get(type) || 0) + value);
  }

  // Physical (IPS) mods scale only the matching base physical portion.
  for (const [type, bonus] of Object.entries(effects.physical || {})) {
    if (type !== 'impact' && type !== 'puncture' && type !== 'slash') continue;
    const basePart = weapon.damage[type] || 0;
    if (basePart > 0 && bonus) finalTypes.set(type, (finalTypes.get(type) || 0) + basePart * bonus);
  }

  // Elemental mods add a % of total base damage. Primary elements combine in mod order.
  const element = (effects.element || {}) as Record<string, number>;
  const added = new Map<DamageType, number>();
  const addElement = (type: DamageType, value: number) => {
    if (value > 1e-9) added.set(type, (added.get(type) || 0) + value);
  };

  // Direct combined-element bonuses (e.g. +60% Corrosive from Caustic Induction).
  for (const [type, bonus] of Object.entries(element)) {
    if (primarySet.has(type)) continue;
    if (bonus > 0) addElement(type as DamageType, baseTotal * bonus);
  }

  const remaining = [...elementOrder];
  while (remaining.length >= 2) {
    const a = remaining.shift() as PrimaryElement;
    const b = remaining.shift() as PrimaryElement;
    const combined = combineElements(a, b);
    const totalBonus = (element[a] || 0) + (element[b] || 0);
    if (combined === a || combined === b) {
      addElement(a, baseTotal * (element[a] || 0));
      addElement(b, baseTotal * (element[b] || 0));
    } else {
      addElement(combined, baseTotal * totalBonus);
    }
  }
  if (remaining.length === 1) {
    const last = remaining[0];
    addElement(last, baseTotal * (element[last] || 0));
  }
  for (const [type, value] of added) {
    finalTypes.set(type, (finalTypes.get(type) || 0) + value);
  }

  const isMelee = weapon.slot === 'melee';
  const damageMult = Math.max(0, 1 + (effects.damage || 0));
  const multishot = isMelee ? 1 : Math.max(0, (weapon.multishot || 1) * (1 + (effects.multishot || 0)));
  const critChance = Math.max(0, weapon.critChance * (1 + (effects.critChance || 0)));
  const critMult = Math.max(1, weapon.critMult * (1 + (effects.critDamage || 0)));
  const critAvgMult = 1 + critChance * (critMult - 1);
  // Cannonade фиксирует скорострельность на базовой: бонусы/штрафы скорости не действуют.
  const fireRate = Math.max(0.01, weapon.fireRate * (fireRateLocked ? 1 : 1 + (effects.fireRate || 0)));
  const armorDr = enemyDamageReduction(target.armor);
  const factionBonus = clamp(effects.faction?.[target.faction] || 0, -0.95, 100);

  const types: DamageTypeBreakdown[] = [];
  let effectivePerShotNoCrit = 0;
  let rawPerShotNoCrit = 0;
  for (const [type, base] of finalTypes) {
    const raw = base * damageMult * multishot;
    if (raw <= 1e-9) continue;
    const fm = factionMultiplier(target.faction, type);
    const effective = raw * fm * (1 - armorDr) * (1 + factionBonus);
    rawPerShotNoCrit += raw;
    effectivePerShotNoCrit += effective;
    types.push({ type, raw, factionMult: fm, effective });
  }
  types.sort((a, b) => DISPLAY_ORDER.indexOf(a.type) - DISPLAY_ORDER.indexOf(b.type));

  const avgShot = effectivePerShotNoCrit * critAvgMult;
  const rawAvgShot = rawPerShotNoCrit * critAvgMult;
  const burstDps = avgShot * fireRate;
  const isReloadable = !isMelee && weapon.magazine != null && weapon.reload != null;
  const magazine = isReloadable ? Math.max(1, (weapon.magazine as number) * (1 + (effects.magazine || 0))) : 0;
  const reload = isReloadable
    ? Math.max(0, (weapon.reload as number) / Math.max(0.05, 1 + (effects.reload || 0)))
    : 0;
  let sustainedDps = burstDps;
  if (isReloadable) {
    const shootingTime = magazine / fireRate;
    const proportion = shootingTime / (shootingTime + reload);
    sustainedDps = burstDps * proportion;
  }

  const status = computeStatus({
    weapon,
    target,
    effects,
    rawTypes: types.map((t) => ({ type: t.type, raw: t.raw })),
    multishot,
    fireRate,
    critChance,
    critMult,
    damageBonus: effects.damage || 0,
    factionBonus,
    isMelee,
    reloadable: isReloadable,
    magazine,
    reload,
  });

  return {
    rawAvgShot,
    avgShot,
    rawPerShotNoCrit,
    burstDps,
    sustainedDps,
    critChance,
    critMult,
    critAvgMult,
    multishot,
    fireRate,
    fireRateLocked,
    magazine,
    reload,
    damageBonus: effects.damage || 0,
    factionBonus,
    armorDr,
    types,
    effects,
    elementOrder,
    status,
  };
}

const primarySet = new Set<string>(PRIMARY_ELEMENTS);

/** Форматирование эффекта мода в краткую строку для UI. */
export function summarizeEffects(effects: Effects, isMelee = false): string {
  const parts: string[] = [];
  const pct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 1000) / 10}%`;
  if (effects.damage) parts.push(`${pct(effects.damage)} урона`);
  if (effects.multishot) parts.push(`${pct(effects.multishot)} мультишота`);
  if (effects.critChance) parts.push(`${pct(effects.critChance)} шанса крита`);
  if (effects.critDamage) parts.push(`${pct(effects.critDamage)} крит. урона`);
  if (effects.fireRate) parts.push(`${pct(effects.fireRate)} ${isMelee ? 'скорости атаки' : 'скорости стрельбы'}`);
  if (effects.statusChance) parts.push(`${pct(effects.statusChance)} шанса статуса`);
  if (effects.statusDuration) parts.push(`${pct(effects.statusDuration)} длительности статуса`);
  if (effects.statusDamage) parts.push(`${pct(effects.statusDamage)} статусного урона`);
  if (effects.magazine) parts.push(`${pct(effects.magazine)} магазина`);
  if (effects.reload) parts.push(`${pct(effects.reload)} скорости перезарядки`);
  if (effects.forcedSlashOnCrit) parts.push(`${pct(effects.forcedSlashOnCrit)} шанса Slash при крите`);
  if (effects.forcedSlashFromImpact) parts.push(`${pct(effects.forcedSlashFromImpact)} шанса Slash от Impact`);
  for (const [k, v] of Object.entries(effects.element || {})) {
    if (v) parts.push(`${pct(v)} ${ELEMENT_RU[k] || k}`);
  }
  for (const [k, v] of Object.entries(effects.physical || {})) {
    if (v) parts.push(`${pct(v)} ${ELEMENT_RU[k] || k}`);
  }
  for (const [k, v] of Object.entries(effects.faction || {})) {
    if (v) parts.push(`×${(1 + v).toFixed(2)} по фракции ${FACTION_RU[k] || k}`);
  }
  for (const [k, v] of Object.entries(effects.statusStacks || {})) {
    if (v) parts.push(`+${fmtNum(v, 0)} к макс. стакам статуса ${ELEMENT_RU[k] || k}`);
  }
  return parts.join(', ');
}

const ELEMENT_RU: Record<string, string> = {
  impact: 'удара',
  puncture: 'пронзания',
  slash: 'разреза',
  heat: 'жара',
  cold: 'холода',
  electricity: 'электричества',
  toxin: 'токсина',
  corrosive: 'коррозии',
  viral: 'вируса',
  magnetic: 'магнита',
  radiation: 'радиации',
  blast: 'взрыва',
  gas: 'газа',
  tau: 'Тау',
  void: 'Бездны',
};

const FACTION_RU: Record<string, string> = {
  grineer: 'Гринир',
  corpus: 'Корпус',
  infested: 'Заражённые',
  orokin: 'Орокин',
  murmur: 'Шёпот',
};

/** Хелпер для тестов и UI: id мода → эффект. */
export function modsToMap(mods: CalcMod[]): Map<string, CalcMod> {
  return new Map(mods.map((m) => [m.id, m]));
}

export function arcanesToMap(arcanes: CalcArcane[]): Map<string, CalcArcane> {
  return new Map(arcanes.map((a) => [a.id, a]));
}

export type { ArcaneInfo };

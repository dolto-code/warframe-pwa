import { fmtNum } from '../format';
import type {
  CalcWeapon,
  DamageType,
  Effects,
  StatusResult,
  StatusTypeResult,
  TargetState,
} from '../types';
import { enemyDamageReduction, factionMultiplier } from './factions';

/**
 * Упрощённая, но прозрачная модель статуса и эффектов статуса.
 *
 * Считается «устойчивый бой» по одной цели: ожидаемые стаки = проков/с × длительность
 * (с ограничением максимума), поэтому стаки и активные эффекты могут быть дробными.
 * Источник формул — WARFRAME Wiki (Status Effect / Damage over Time, 2025–2026):
 *  - Slash: 35% базового урона в секунду, 6 с, игнорирует броню;
 *  - Heat / Toxin / Electricity / Gas: 50% базового урона в секунду, 6 с;
 *  - Blast: 30% базового урона одной детонацией (1,5 с);
 *  - Viral: +100% урона по здоровью, +25% за каждый дополнительный стак (до +325%);
 *  - Corrosive: −26% брони, −6% за стак (до −80% на 10 стаках);
 *  - Heat: Melt — до −50% брони; Puncture: +5% шанса крита за стак (до +25% на 5);
 *  - Cold: +0,1 крит-множителя, +0,05 за стак (до +0,5 на 9), +1,0 на 10 стаках;
 *  - Tau: +10% шанса статуса за стак (до +100% на 10).
 *
 * «Эффективный» DoT уже включает крит (средний множитель), фракционный бонус
 * (double-dip: один раз в базе, второй раз в формуле DoT), броню (кроме Slash),
 * статусный урон и Viral (модель считает, что весь урон идёт по здоровью).
 * Типовые фракционные множители к DoT не применяются.
 */

export interface StatusInput {
  weapon: CalcWeapon;
  target: TargetState;
  effects: Effects;
  /** raw-урон по типам за выстрел: после damageMult и multishot, до крита/фракции/брони. */
  rawTypes: { type: DamageType; raw: number }[];
  multishot: number;
  fireRate: number;
  /** Крит до статусов (с учётом модов). */
  critChance: number;
  critMult: number;
  /** Суммарный бонус урона от модов и арканов (доля). */
  damageBonus: number;
  /** Фракционный бонус по цели (доля). */
  factionBonus: number;
  isMelee: boolean;
  reloadable: boolean;
  /** Магазин и перезарядка с учётом модов. */
  magazine: number;
  reload: number;
}

interface StatusMeta {
  label: string;
  baseDuration: number;
  baseMaxStacks: number;
  dotCoefficient?: number;
  /** Для DoT: один тик (Blast) или floor(длительность) тиков. */
  singleTick?: boolean;
  /** Slash-кровотечение игнорирует броню. */
  bypassArmor?: boolean;
  /** Элемент, моды которого усиливают DoT этого типа (Gas — только буквальный Gas). */
  dotElement?: DamageType | null;
}

const STATUS_META: Partial<Record<DamageType, StatusMeta>> = {
  impact: { label: 'Оглушение', baseDuration: 6, baseMaxStacks: 5 },
  puncture: { label: 'Пронзание', baseDuration: 10, baseMaxStacks: 5 },
  slash: { label: 'Кровотечение', baseDuration: 6, baseMaxStacks: Infinity, dotCoefficient: 0.35, bypassArmor: true },
  heat: { label: 'Поджог', baseDuration: 6, baseMaxStacks: Infinity, dotCoefficient: 0.5, dotElement: 'heat' },
  cold: { label: 'Заморозка', baseDuration: 6, baseMaxStacks: 10 },
  electricity: { label: 'Цепь Теслы', baseDuration: 6, baseMaxStacks: Infinity, dotCoefficient: 0.5, dotElement: 'electricity' },
  toxin: { label: 'Отравление', baseDuration: 6, baseMaxStacks: Infinity, dotCoefficient: 0.5, dotElement: 'toxin' },
  blast: { label: 'Детонация', baseDuration: 1.5, baseMaxStacks: 10, dotCoefficient: 0.3, singleTick: true },
  corrosive: { label: 'Коррозия', baseDuration: 8, baseMaxStacks: 10 },
  gas: { label: 'Газовое облако', baseDuration: 6, baseMaxStacks: 10, dotCoefficient: 0.5, dotElement: 'gas' },
  magnetic: { label: 'Магнит', baseDuration: 6, baseMaxStacks: 10 },
  radiation: { label: 'Радиация', baseDuration: 12, baseMaxStacks: 10 },
  viral: { label: 'Вирус', baseDuration: 6, baseMaxStacks: 10 },
  void: { label: 'Притяжение пуль', baseDuration: 3, baseMaxStacks: 1 },
  tau: { label: 'Усиление', baseDuration: 8, baseMaxStacks: 10 },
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
];

function baseMax(type: DamageType, effects: Effects): number {
  const meta = STATUS_META[type];
  if (!meta) return 0;
  const bonus = effects.statusStacks?.[type] || 0;
  if (!Number.isFinite(meta.baseMaxStacks)) return Infinity;
  return Math.max(0, meta.baseMaxStacks + bonus);
}

function baseDuration(type: DamageType): number {
  return STATUS_META[type]?.baseDuration ?? 6;
}

function coldCritBonus(stacks: number): number {
  if (!Number.isFinite(stacks) || stacks <= 0) return 0;
  if (stacks >= 10) return 1;
  if (stacks > 9) return 0.5 + 0.5 * (stacks - 9);
  if (stacks >= 1) return 0.1 + 0.05 * (stacks - 1);
  return 0.1 * stacks;
}

function corrosiveStrip(stacks: number): number {
  if (!Number.isFinite(stacks) || stacks <= 0) return 0;
  if (stacks < 1) return 0.26 * stacks;
  return Math.min(0.8, 0.26 + 0.06 * (stacks - 1));
}

function viralBonus(stacks: number): number {
  if (!Number.isFinite(stacks) || stacks <= 0) return 0;
  if (stacks < 1) return stacks;
  return Math.min(3.25, 0.75 + 0.25 * stacks);
}

function nonNegative(value: number, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

export function computeStatus(input: StatusInput): StatusResult {
  const { weapon, target, effects, rawTypes, multishot, fireRate, critChance, critMult, damageBonus, factionBonus, isMelee, reloadable, magazine, reload } = input;

  const metaFor = (type: DamageType) => STATUS_META[type];
  const durationMult = Math.max(0, 1 + (effects.statusDuration || 0));
  const damageMult = Math.max(0, 1 + (effects.statusDamage || 0));
  const baseChance = Math.max(0, weapon.statusChance * (1 + (effects.statusChance || 0)));

  const safeMultishot = nonNegative(multishot, 1);
  const safeFireRate = nonNegative(fireRate);
  const safeCritChance = nonNegative(critChance);
  const safeCritMult = Math.max(1, Number.isFinite(critMult) ? critMult : 1);

  // Типы, которые реально могут дать статус (true — не может).
  const rawByType = new Map<DamageType, number>();
  for (const entry of rawTypes) {
    if (!metaFor(entry.type) || entry.type === 'true') continue;
    if (!(entry.raw > 1e-9)) continue;
    rawByType.set(entry.type, (rawByType.get(entry.type) || 0) + entry.raw);
  }
  const totalRaw = [...rawByType.values()].reduce((sum, value) => sum + value, 0);
  const weights = new Map<DamageType, number>();
  if (totalRaw > 0) {
    for (const [type, raw] of rawByType) weights.set(type, raw / totalRaw);
  }

  const durationOf = (type: DamageType) => baseDuration(type) * durationMult;
  const maxStacksOf = (type: DamageType) => baseMax(type, effects);

  // Tau: статус-уязвимость повышает шанс статуса, поэтому решаем неподвижную точку.
  let chancePerHit = totalRaw > 0 ? baseChance : 0;
  let tauStacks = 0;
  const tauWeight = weights.get('tau') || 0;
  if (totalRaw > 0 && tauWeight > 0 && baseChance > 0) {
    for (let i = 0; i < 60; i += 1) {
      const procsPerSec = chancePerHit * safeMultishot * safeFireRate;
      const nextTau = Math.min(maxStacksOf('tau'), procsPerSec * tauWeight * durationOf('tau'));
      const nextChance = baseChance * (1 + 0.1 * nextTau);
      if (Math.abs(nextChance - chancePerHit) < 1e-10) {
        chancePerHit = nextChance;
        tauStacks = nextTau;
        break;
      }
      chancePerHit = nextChance;
      tauStacks = nextTau;
    }
  }
  const statusVulnerability = 1 + 0.1 * tauStacks;

  const rawProcsPerShot = chancePerHit * safeMultishot;

  const procsPerShotByType = new Map<DamageType, number>();
  for (const [type, weight] of weights) procsPerShotByType.set(type, rawProcsPerShot * weight);
  const procsPerSecondByType = () => {
    const out = new Map<DamageType, number>();
    for (const [type, procs] of procsPerShotByType) out.set(type, procs * safeFireRate);
    return out;
  };

  // Гарантированные Slash-проки: Hunter Munitions и Internal Bleeding / Hemorrhage.
  const forcedOnCrit = nonNegative(effects.forcedSlashOnCrit || 0);
  if (forcedOnCrit > 0) {
    const extra = forcedOnCrit * Math.min(1, safeCritChance) * safeMultishot;
    procsPerShotByType.set('slash', (procsPerShotByType.get('slash') || 0) + extra);
  }
  const forcedFromImpact = nonNegative(effects.forcedSlashFromImpact || 0);
  if (forcedFromImpact > 0) {
    const impactProcsPerShot = rawProcsPerShot * (weights.get('impact') || 0);
    const multiplier = safeFireRate < 2.5 ? 2 : 1;
    const extra = impactProcsPerShot * forcedFromImpact * multiplier;
    if (extra > 0) procsPerShotByType.set('slash', (procsPerShotByType.get('slash') || 0) + extra);
  }

  const procTypes = new Set<DamageType>([...weights.keys()]);
  for (const type of procsPerShotByType.keys()) procTypes.add(type);
  const orderedTypes = [...procTypes].sort((a, b) => DISPLAY_ORDER.indexOf(a) - DISPLAY_ORDER.indexOf(b));

  const perSecond = procsPerSecondByType();
  const baseStacks = new Map<DamageType, number>();
  const activeStacksOf = (type: DamageType) => {
    const meta = metaFor(type);
    if (!meta) return 0;
    const max = maxStacksOf(type);
    const procsPerSec = perSecond.get(type) || 0;
    return Math.min(max, procsPerSec * durationOf(type));
  };
  for (const type of orderedTypes) baseStacks.set(type, activeStacksOf(type));

  const corrosionStacks = baseStacks.get('corrosive') || 0;
  const heatStacks = baseStacks.get('heat') || 0;
  const corrStrip = corrosiveStrip(corrosionStacks);
  const heatStrip = 0.5 * Math.min(1, heatStacks);
  const armorStrip = Math.min(0.9, 1 - (1 - corrStrip) * (1 - heatStrip));
  const effectiveArmor = Math.max(0, target.armor * (1 - armorStrip));
  const armorDr = enemyDamageReduction(effectiveArmor);
  const armorFactor = (type: DamageType) => (type === 'slash' ? 1 : 1 - armorDr);

  const punctureStacks = baseStacks.get('puncture') || 0;
  const critChanceFlat = 0.05 * Math.min(punctureStacks, maxStacksOf('puncture'));
  const coldStacks = baseStacks.get('cold') || 0;
  const critMultFlat = coldCritBonus(coldStacks);
  const effectiveCritChance = safeCritChance + critChanceFlat;
  const effectiveCritMult = safeCritMult + critMultFlat;
  const critAvgMult = 1 + effectiveCritChance * (effectiveCritMult - 1);

  const viralStacks = baseStacks.get('viral') || 0;
  const viralMultiplier = 1 + viralBonus(viralStacks);

  const safeDamageMult = Math.max(0, 1 + damageBonus);
  const safeFaction = Math.max(0, 1 + factionBonus);
  const moddedBase = nonNegative(weapon.totalDamage) * safeDamageMult * safeFaction;

  const dotPerType = new Map<DamageType, { dotPerTick: number; ticks: number; dotPerProc: number; dotDps: number }>();
  let totalDotDps = 0;
  let dotPerShot = 0;

  for (const type of orderedTypes) {
    const meta = metaFor(type);
    if (!meta || meta.dotCoefficient == null) {
      dotPerType.set(type, { dotPerTick: 0, ticks: 0, dotPerProc: 0, dotDps: 0 });
      continue;
    }
    const duration = durationOf(type);
    const ticks = meta.singleTick ? 1 : Math.max(0, Math.floor(duration));
    const elementBonus = meta.dotElement ? effects.element?.[meta.dotElement] || 0 : 0;
    const perTickBase =
      meta.dotCoefficient * moddedBase * Math.max(0, 1 + elementBonus) * damageMult;
    const perTickEffective =
      perTickBase *
      critAvgMult *
      safeFaction *
      armorFactor(type) *
      viralMultiplier;
    const dotPerProc = perTickEffective * ticks;
    const activeStacks = baseStacks.get(type) || 0;
    const dotDps = duration > 0 ? (activeStacks * dotPerProc) / duration : 0;
    dotPerType.set(type, { dotPerTick: perTickEffective, ticks, dotPerProc, dotDps });
    totalDotDps += dotDps;
    dotPerShot += (procsPerShotByType.get(type) || 0) * dotPerProc;
  }

  let directNoCrit = 0;
  for (const entry of rawTypes) {
    if (!(entry.raw > 1e-9)) continue;
    const fm = factionMultiplier(target.faction, entry.type);
    directNoCrit += entry.raw * fm * (1 - armorDr) * safeFaction;
  }
  const directAvgShot = directNoCrit * critAvgMult * viralMultiplier;
  const directBurstDps = directAvgShot * safeFireRate;
  const directSustainedDps = (() => {
    if (!reloadable || isMelee || safeFireRate <= 0 || magazine <= 0) return directBurstDps;
    const shootingTime = magazine / safeFireRate;
    const proportion = shootingTime / (shootingTime + Math.max(0, reload));
    return directBurstDps * proportion;
  })();
  const totalBurstDps = directBurstDps + totalDotDps;
  const totalSustainedDps = directSustainedDps + totalDotDps;

  const effectText = (type: DamageType): string => {
    const stacks = baseStacks.get(type) || 0;
    switch (type) {
      case 'impact':
        return 'Оглушение; порог добивания +8% за стак (до 5). На DPS не влияет.';
      case 'puncture':
        return `+${fmtNum(critChanceFlat * 100, 1)}% к шансу крита (${fmtNum(stacks, 2)} стак.; макс. ${fmtNum(maxStacksOf(type), 0)}).`;
      case 'slash': {
        const dot = dotPerType.get('slash');
        return `Кровотечение: 35% базы/с × ${dot?.ticks ?? 0} тиков; игнорирует броню.`;
      }
      case 'heat': {
        const dot = dotPerType.get('heat');
        return `Поджог: 50% базы/с × ${dot?.ticks ?? 0} тиков; −${Math.round(heatStrip * 100)}% брони (Melt).`;
      }
      case 'cold':
        return `Заморозка: +${fmtNum(critMultFlat, 2)} к крит-множителю (${fmtNum(stacks, 2)} стак.; до +1,0 на 10).`;
      case 'electricity': {
        const dot = dotPerType.get('electricity');
        return `Цепь Теслы: 50% базы/с × ${dot?.ticks ?? 0} тиков по области 3 м.`;
      }
      case 'toxin': {
        const dot = dotPerType.get('toxin');
        return `Отравление: 50% базы/с × ${dot?.ticks ?? 0} тиков; игнорирует щиты (в модели щитов нет).`;
      }
      case 'blast':
        return 'Детонация: 30% базы одним взрывом после 1,5 с; до 10 стаков.';
      case 'corrosive':
        return `Коррозия: −${Math.round(corrStrip * 100)}% брони (${fmtNum(stacks, 2)} стак.; до −80% на 10).`;
      case 'gas': {
        const dot = dotPerType.get('gas');
        return `Газовое облако: 50% базы/с × ${dot?.ticks ?? 0} тиков по области; до 10 стаков.`;
      }
      case 'magnetic':
        return 'Магнит: +100% урона по щитам/Overguard, +25% за стак; щиты в модели не учитываются.';
      case 'radiation':
        return 'Радиация: замешательство; на DPS не влияет.';
      case 'viral':
        return `Вирус: +${Math.round((viralMultiplier - 1) * 100)}% урона по здоровью (${fmtNum(stacks, 2)} стак.; до +325%).`;
      case 'void':
        return 'Притяжение пуль 3 с; на DPS не влияет.';
      case 'tau':
        return `Усиление: +${Math.round((statusVulnerability - 1) * 100)}% к шансу статуса (${fmtNum(stacks, 2)} стак.; до +100%).`;
      default:
        return '';
    }
  };

  const types: StatusTypeResult[] = orderedTypes.map((type) => {
    const meta = metaFor(type) as StatusMeta;
    const dot = dotPerType.get(type) || { dotPerTick: 0, ticks: 0, dotPerProc: 0, dotDps: 0 };
    return {
      type,
      label: meta.label,
      weight: weights.get(type) || 0,
      procsPerShot: procsPerShotByType.get(type) || 0,
      procsPerSecond: perSecond.get(type) || 0,
      baseDuration: meta.baseDuration,
      duration: durationOf(type),
      maxStacks: maxStacksOf(type),
      activeStacks: baseStacks.get(type) || 0,
      dotPerTick: dot.dotPerTick,
      ticks: dot.ticks,
      dotPerProc: dot.dotPerProc,
      dotDps: dot.dotDps,
      effect: effectText(type),
    };
  });

  const procsPerShot = types.reduce((sum, entry) => sum + entry.procsPerShot, 0);
  const procsPerSecond = types.reduce((sum, entry) => sum + entry.procsPerSecond, 0);
  const atLeastOnePerShot =
    totalRaw > 0
      ? 1 - Math.pow(Math.max(0, 1 - Math.min(chancePerHit, 1)), safeMultishot)
      : 0;

  return {
    baseChancePerHit: baseChance,
    chancePerHit,
    procsPerShot,
    procsPerSecond,
    atLeastOnePerShot,
    durationMult,
    damageMult,
    types,
    dotDps: totalDotDps,
    dotPerShot,
    armorStrip,
    effectiveArmor,
    armorDr,
    viralStacks,
    viralMultiplier,
    punctureStacks,
    critChanceFlat,
    coldStacks,
    critMultFlat,
    tauStacks,
    statusVulnerability,
    critChance: effectiveCritChance,
    critMult: effectiveCritMult,
    critAvgMult,
    directAvgShot,
    directBurstDps,
    directSustainedDps,
    totalBurstDps,
    totalSustainedDps,
  };
}

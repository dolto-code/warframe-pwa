import { describe, expect, it } from 'vitest';
import { computeBuild, modsToMap } from '../src/lib/calc/engine';
import type { BuildState, CalcMod, CalcWeapon, Conditional, Effects, TargetState } from '../src/lib/types';

function mkWeapon(overrides: Partial<CalcWeapon> = {}): CalcWeapon {
  return {
    id: 'test-weapon',
    name: 'Test Weapon',
    nameRu: 'Тестовое оружие',
    image: null,
    masteryReq: 0,
    trigger: 'Auto',
    slot: 'primary',
    modPool: 'primary',
    type: 'Rifle',
    damage: { impact: 10, puncture: 10, slash: 10 },
    totalDamage: 30,
    critChance: 0.2,
    critMult: 2,
    statusChance: 0.1,
    fireRate: 10,
    magazine: 30,
    reload: 2,
    multishot: 1,
    ...overrides,
  };
}

function mkMod(id: string, effects: Effects, conditional: Conditional | null = null): CalcMod {
  return {
    id,
    name: id,
    nameRu: id,
    modType: 'Primary Mod',
    compat: 'Rifle',
    rarity: 'Rare',
    polarity: null,
    drain: 4,
    maxRank: 5,
    stats: [],
    effects,
    conditional,
  };
}

const neutral: TargetState = { faction: 'tenno', armor: 0 };
const armored: TargetState = { faction: 'tenno', armor: 1000 };

function run(
  weapon: CalcWeapon,
  modList: CalcMod[],
  extra: Partial<BuildState> = {},
  target: TargetState = neutral,
) {
  const build: BuildState = {
    modIds: modList.map((m) => m.id),
    arcaneId: null,
    arcaneStacks: 0,
    condStacks: {},
    statusCount: 0,
    ...extra,
  };
  return computeBuild(weapon, build, modsToMap(modList), new Map(), target);
}

describe('статус: базовая модель', () => {
  it('10% статус на 3 равных IPS: по 1/30 прока за выстрел, Slash DoT и Puncture-крит', () => {
    const r = run(mkWeapon(), []);
    const s = r.status;
    expect(s.chancePerHit).toBeCloseTo(0.1);
    expect(s.procsPerShot).toBeCloseTo(0.1);
    expect(s.procsPerSecond).toBeCloseTo(1);
    expect(s.atLeastOnePerShot).toBeCloseTo(0.1);
    expect(s.types.map((t) => t.type)).toEqual(['impact', 'puncture', 'slash']);
    expect(s.types.map((t) => t.procsPerShot)).toEqual([
      expect.closeTo(1 / 30, 10),
      expect.closeTo(1 / 30, 10),
      expect.closeTo(1 / 30, 10),
    ]);

    // Puncture: 1/3 прока в секунду × 10 с = 3.33 стака → +16.67% шанса крита.
    expect(s.punctureStacks).toBeCloseTo(10 / 3);
    expect(s.critChanceFlat).toBeCloseTo(0.05 * (10 / 3));
    expect(s.critChance).toBeCloseTo(0.2 + 0.05 * (10 / 3));
    expect(s.critMult).toBeCloseTo(2);
    expect(s.critAvgMult).toBeCloseTo(1 + s.critChance);
    expect(s.armorStrip).toBe(0);
    expect(s.viralMultiplier).toBe(1);

    // Slash: 35% базы × средний крит 1.3667 = 14.35 за тик; 6 тиков; 2 активных стака.
    const slash = s.types.find((t) => t.type === 'slash')!;
    expect(slash.ticks).toBe(6);
    expect(slash.dotPerTick).toBeCloseTo(0.35 * 30 * s.critAvgMult);
    expect(slash.dotPerProc).toBeCloseTo(0.35 * 30 * s.critAvgMult * 6);
    expect(slash.activeStacks).toBeCloseTo(2);
    expect(slash.dotDps).toBeCloseTo(2 * slash.dotPerProc / 6);
    expect(s.dotDps).toBeCloseTo(slash.dotDps);

    // Прямой урон после дебаффов статуса (Puncture), затем DoT.
    const direct = 30 * s.critAvgMult;
    expect(s.directAvgShot).toBeCloseTo(direct);
    expect(s.directBurstDps).toBeCloseTo(direct * 10);
    expect(s.directSustainedDps).toBeCloseTo(direct * 10 * (3 / 5));
    expect(s.totalBurstDps).toBeCloseTo(direct * 10 + s.dotDps);
    expect(s.totalSustainedDps).toBeCloseTo(direct * 10 * (3 / 5) + s.dotDps);
    // Прямые поля BuildResult остаются прямыми (без статусов).
    expect(r.avgShot).toBeCloseTo(36);
    expect(r.sustainedDps).toBeCloseTo(216);
  });

  it('Impact/Magnetic/Radiation/Void не меняют DPS; их эффекты описаны', () => {
    const r = run(mkWeapon({ damage: { impact: 30 }, totalDamage: 30, statusChance: 0.5 }), []);
    const impact = r.status.types.find((t) => t.type === 'impact')!;
    expect(impact.procsPerSecond).toBeCloseTo(5);
    expect(impact.dotDps).toBe(0);
    expect(impact.effect).toContain('На DPS не влияет');
    expect(r.status.types.some((t) => t.type === 'slash')).toBe(false);
  });
});

describe('статус: шанс, мультишот, длительность и статусный урон', () => {
  it('Rifle Aptitude и Split Chamber: шанс × (1 + бонус), проков = шанс × мультишот', () => {
    const r = run(mkWeapon(), [mkMod('aptitude', { statusChance: 0.9 }), mkMod('split', { multishot: 0.9 })]);
    expect(r.multishot).toBeCloseTo(1.9);
    expect(r.status.baseChancePerHit).toBeCloseTo(0.19);
    expect(r.status.chancePerHit).toBeCloseTo(0.19);
    expect(r.status.procsPerShot).toBeCloseTo(0.19 * 1.9);
    expect(r.status.procsPerSecond).toBeCloseTo(0.19 * 1.9 * 10);
    expect(r.status.atLeastOnePerShot).toBeCloseTo(1 - Math.pow(0.81, 1.9));
  });

  it('Continuous Misery (+100% длительности): 12 тиков Slash и вдвое больший DoT', () => {
    // Только Slash: иначе удлинение Puncture добавило бы стаки и крит-бонус.
    const slashWeapon = mkWeapon({ damage: { slash: 30 }, totalDamage: 30 });
    const base = run(slashWeapon, []);
    const r = run(slashWeapon, [mkMod('misery', { statusDuration: 1 })]);
    const slash = r.status.types.find((t) => t.type === 'slash')!;
    const baseSlash = base.status.types.find((t) => t.type === 'slash')!;
    expect(slash.duration).toBeCloseTo(12);
    expect(slash.ticks).toBe(12);
    expect(slash.dotPerProc).toBeCloseTo(baseSlash.dotPerProc * 2);
    expect(slash.dotDps).toBeCloseTo(baseSlash.dotDps * 2);
  });

  it('Rifle Elementalist (+90% статусного урона): DoT × 1.9', () => {
    const base = run(mkWeapon(), []);
    const r = run(mkWeapon(), [mkMod('elementalist', { statusDamage: 0.9 })]);
    const slash = r.status.types.find((t) => t.type === 'slash')!;
    const baseSlash = base.status.types.find((t) => t.type === 'slash')!;
    expect(slash.dotPerTick).toBeCloseTo(baseSlash.dotPerTick * 1.9);
    expect(slash.dotDps).toBeCloseTo(baseSlash.dotDps * 1.9);
    expect(r.status.dotDps).toBeCloseTo(base.status.dotDps * 1.9);
  });

  it('магазин и перезарядка от модов меняют устойчивый DPS', () => {
    const weapon = mkWeapon({ damage: { impact: 30 }, totalDamage: 30 });
    const base = run(weapon, []);
    const mag = run(weapon, [mkMod('mag', { magazine: 0.3 })]);
    expect(mag.magazine).toBeCloseTo(39);
    expect(mag.reload).toBeCloseTo(2);
    expect(mag.status.directSustainedDps).toBeCloseTo(base.status.directBurstDps * (3.9 / 5.9));
    expect(mag.sustainedDps).toBeCloseTo(mag.status.directSustainedDps);
    const reload = run(weapon, [mkMod('reload', { reload: 0.5 })]);
    expect(reload.reload).toBeCloseTo(2 / 1.5);
    expect(reload.status.directSustainedDps).toBeCloseTo(base.status.directBurstDps * (3 / (3 + 2 / 1.5)));
  });
});

describe('статус: DoT, броня и эффекты', () => {
  it('Slash-кровотечение игнорирует броню, Heat — нет и снимает 50% брони', () => {
    const slashW = mkWeapon({ damage: { slash: 100 }, totalDamage: 100, statusChance: 0.5, critMult: 2 });
    const slash = run(slashW, [], {}, armored);
    const slashType = slash.status.types.find((t) => t.type === 'slash')!;
    // 5 проков/с × 6 с = 30 стаков; тик = 35% × 100 × 1.2; броня не применяется.
    expect(slash.status.armorStrip).toBe(0);
    expect(slashType.dotPerTick).toBeCloseTo(0.35 * 100 * 1.2);
    expect(slashType.dotDps).toBeCloseTo(5 * 0.35 * 100 * 1.2 * 6);

    const heatW = mkWeapon({ damage: { heat: 100 }, totalDamage: 100, statusChance: 0.5, critMult: 2 });
    const heat = run(heatW, [], {}, armored);
    expect(heat.status.armorStrip).toBeCloseTo(0.5);
    expect(heat.status.effectiveArmor).toBeCloseTo(500);
    expect(heat.status.armorDr).toBeCloseTo(0.9 * Math.sqrt(500 / 2700));
    const heatType = heat.status.types.find((t) => t.type === 'heat')!;
    expect(heatType.dotPerTick).toBeCloseTo(0.5 * 100 * 1.2 * (1 - heat.status.armorDr));
    expect(heatType.dotDps).toBeCloseTo(5 * 0.5 * 100 * 1.2 * (1 - heat.status.armorDr) * 6);
  });

  it('Corrosive: −26% за первый стак и −6% за каждый следующий, до 80%', () => {
    const corrosiveW = mkWeapon({ damage: { corrosive: 100 }, totalDamage: 100, statusChance: 0.1, fireRate: 10 });
    const r = run(corrosiveW, [], {}, armored);
    // 1 прок/с × 8 с = 8 стаков → 0.26 + 7 × 0.06 = 0.68.
    expect(r.status.armorStrip).toBeCloseTo(0.68);
    expect(r.status.effectiveArmor).toBeCloseTo(320);
    expect(r.status.armorDr).toBeCloseTo(0.9 * Math.sqrt(320 / 2700));
    expect(r.status.directAvgShot).toBeCloseTo(100 * 1.2 * (1 - r.status.armorDr));

    const maxW = mkWeapon({ damage: { corrosive: 100 }, totalDamage: 100, statusChance: 1, fireRate: 10 });
    const max = run(maxW, [], {}, armored);
    // 10 проков/с × 8 с = 80 стаков, но броня снимается максимум на 80%.
    expect(max.status.armorStrip).toBeCloseTo(0.8);
    expect(max.status.effectiveArmor).toBeCloseTo(200);
  });

  it('Puncture: +5% шанса крита за стак (до 5), Piercing Caliber добавляет 6-й стак', () => {
    const w = mkWeapon({ damage: { puncture: 100 }, totalDamage: 100, statusChance: 0.1, fireRate: 10 });
    const base = run(w, []);
    expect(base.status.punctureStacks).toBeCloseTo(5);
    expect(base.status.critChanceFlat).toBeCloseTo(0.25);
    expect(base.status.critChance).toBeCloseTo(0.45);
    expect(base.status.directAvgShot).toBeCloseTo(100 * (1 + 0.45));

    const caliber = run(w, [mkMod('caliber', { physical: { puncture: 1.8 }, statusStacks: { puncture: 1 } })]);
    // 6-й стак: 1 прок/с × 10 с = 10 → clamp к 6, +30% шанса крита.
    expect(caliber.status.punctureStacks).toBeCloseTo(6);
    expect(caliber.status.critChanceFlat).toBeCloseTo(0.3);
  });

  it('Cold: +0,1 крит-множителя за стак; на 10 стаках +1,0', () => {
    const w = mkWeapon({ damage: { cold: 100 }, totalDamage: 100, statusChance: 0.1, fireRate: 20 });
    const r = run(w, []);
    // 2 прока/с × 6 с = 12 → 10 стаков → +1,0.
    expect(r.status.coldStacks).toBeCloseTo(10);
    expect(r.status.critMultFlat).toBeCloseTo(1);
    expect(r.status.critMult).toBeCloseTo(3);
    expect(r.status.critAvgMult).toBeCloseTo(1 + 0.2 * 2);
    expect(r.status.directAvgShot).toBeCloseTo(100 * 1.4);
  });

  it('Viral: +100% на первом стаке и +25% за каждый следующий, до +325%', () => {
    const w = mkWeapon({ damage: { viral: 100 }, totalDamage: 100, statusChance: 0.1, fireRate: 20 });
    const r = run(w, []);
    // 2 прока/с × 6 с = 12 → 10 стаков → +325%, множитель 4.25.
    expect(r.status.viralStacks).toBeCloseTo(10);
    expect(r.status.viralMultiplier).toBeCloseTo(4.25);
    expect(r.status.directAvgShot).toBeCloseTo(100 * 1.2 * 4.25);
    expect(r.status.directBurstDps).toBeCloseTo(100 * 1.2 * 4.25 * 20);

    const low = run(mkWeapon({ damage: { viral: 100 }, totalDamage: 100, statusChance: 0.05, fireRate: 10 }), []);
    // 0.5 прока/с × 6 с = 3 стака → +100% + 2×25% = +150%, множитель 2.5.
    expect(low.status.viralStacks).toBeCloseTo(3);
    expect(low.status.viralMultiplier).toBeCloseTo(2.5);
  });
});

describe('статус: Tau и гарантированные Slash-проки', () => {
  it('Tau: +10% шанса статуса за стак, до +100%; шанс статуса удваивается на 10 стаках', () => {
    const w = mkWeapon({ damage: { tau: 90, impact: 10 }, totalDamage: 100, statusChance: 0.2, fireRate: 10 });
    const r = run(w, []);
    // Tau-вес 0.9, 8 с: уже при 20% статуса набирается 10 стаков → шанс 40%.
    expect(r.status.tauStacks).toBeCloseTo(10);
    expect(r.status.statusVulnerability).toBeCloseTo(2);
    expect(r.status.baseChancePerHit).toBeCloseTo(0.2);
    expect(r.status.chancePerHit).toBeCloseTo(0.4);
    expect(r.status.procsPerShot).toBeCloseTo(0.4);
  });

  it('Hunter Munitions: 30% шанс Slash при крите (только криты)', () => {
    const w = mkWeapon({ statusChance: 0, critChance: 0.5, critMult: 2 });
    const r = run(w, [mkMod('hunter', { forcedSlashOnCrit: 0.3 })]);
    // 0.5 крита × 0.3 = 0.15 Slash-проков за выстрел; обычных проков нет.
    const slash = r.status.types.find((t) => t.type === 'slash')!;
    expect(r.status.chancePerHit).toBe(0);
    expect(slash.procsPerShot).toBeCloseTo(0.15);
    expect(r.status.procsPerShot).toBeCloseTo(0.15);
    expect(slash.dotDps).toBeCloseTo(0.15 * 10 * 0.35 * 30 * (1 + 0.5) * 6);
    expect(slash.dotDps).toBeGreaterThan(0);

    const noCrit = run(mkWeapon({ statusChance: 0, critChance: 0 }), [mkMod('hunter', { forcedSlashOnCrit: 0.3 })]);
    expect(noCrit.status.procsPerShot).toBe(0);
    expect(noCrit.status.dotDps).toBe(0);
  });

  it('Internal Bleeding: 35% шанс Slash от Impact-статуса, ×2 при скорострельности ниже 2.5', () => {
    const w = mkWeapon({ damage: { impact: 100 }, totalDamage: 100, statusChance: 0.5, fireRate: 2, critChance: 0.2 });
    const r = run(w, [mkMod('bleeding', { forcedSlashFromImpact: 0.35 })]);
    // Impact-проков 0.5; Slash: 0.5 × 0.35 × 2 = 0.35.
    expect(r.status.types.find((t) => t.type === 'impact')!.procsPerShot).toBeCloseTo(0.5);
    expect(r.status.types.find((t) => t.type === 'slash')!.procsPerShot).toBeCloseTo(0.35);
    expect(r.status.procsPerShot).toBeCloseTo(0.85);

    const fast = run(mkWeapon({ damage: { impact: 100 }, totalDamage: 100, statusChance: 0.5, fireRate: 3, critChance: 0.2 }), [
      mkMod('bleeding', { forcedSlashFromImpact: 0.35 }),
    ]);
    expect(fast.status.types.find((t) => t.type === 'slash')!.procsPerShot).toBeCloseTo(0.5 * 0.35);
  });
});

describe('статус: классы оружия и комбо-моды', () => {
  it('дробовик: шанс статуса на паллету, проков за выстрел = шанс × число дробин', () => {
    const shotgun = mkWeapon({
      type: 'Shotgun',
      modPool: 'shotgun',
      damage: { impact: 60, slash: 15 },
      totalDamage: 75,
      critChance: 0.1,
      critMult: 2,
      statusChance: 0.2,
      fireRate: 2,
      multishot: 7,
      magazine: 4,
    });
    const r = run(shotgun, []);
    expect(r.status.chancePerHit).toBeCloseTo(0.2);
    expect(r.status.procsPerShot).toBeCloseTo(1.4);
    expect(r.status.atLeastOnePerShot).toBeCloseTo(1 - Math.pow(0.8, 7));
    const slash = r.status.types.find((t) => t.type === 'slash')!;
    expect(slash.weight).toBeCloseTo(15 / 75);
    expect(slash.procsPerShot).toBeCloseTo(1.4 * (15 / 75));
    expect(slash.dotPerTick).toBeCloseTo(0.35 * 75 * r.status.critAvgMult);
  });

  it('Weeping Wounds / Blood Rush: комбо-стаки добавляют шанс статуса и крита', () => {
    const melee = mkWeapon({
      slot: 'melee',
      modPool: 'melee',
      type: 'Melee',
      damage: { slash: 100, puncture: 20 },
      totalDamage: 120,
      critChance: 0.2,
      critMult: 2,
      statusChance: 0.2,
      fireRate: 2,
      magazine: null,
      reload: null,
      multishot: 1,
    });
    const mods = [
      mkMod('weeping', {}, { kind: 'statusChancePerStack', perStack: 0.4, maxStacks: 12, label: '' }),
      mkMod('blood', {}, { kind: 'critChancePerStack', perStack: 0.4, maxStacks: 12, label: '' }),
    ];
    const r = run(melee, mods, { condStacks: { weeping: 5, blood: 5 } });
    // +200% шанса статуса и +200% шанса крита от базы.
    expect(r.status.chancePerHit).toBeCloseTo(0.2 * 3);
    expect(r.status.critChance).toBeGreaterThan(0.6);
    expect(r.status.procsPerShot).toBeCloseTo(0.6);
    expect(r.status.types.find((t) => t.type === 'slash')!.procsPerShot).toBeCloseTo(0.6 * (100 / 120));
    expect(r.multishot).toBe(1);
    expect(r.magazine).toBe(0);
    expect(r.reload).toBe(0);
    expect(r.status.directSustainedDps).toBeCloseTo(r.status.directBurstDps);
  });
});

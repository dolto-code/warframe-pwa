import { describe, expect, it } from 'vitest';
import { computeBuild, modsToMap } from '../src/lib/calc/engine';
import { enemyDamageReduction } from '../src/lib/calc/factions';
import type {
  BuildState,
  CalcArcane,
  CalcMod,
  CalcWeapon,
  Conditional,
  Effects,
  TargetState,
} from '../src/lib/types';

const weapon: CalcWeapon = {
  id: 'test-rifle',
  name: 'Test Rifle',
  nameRu: 'Тестовая винтовка',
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
};

const shotgun: CalcWeapon = {
  ...weapon,
  id: 'test-shotgun',
  name: 'Test Shotgun',
  nameRu: 'Тестовый дробовик',
  slot: 'primary',
  modPool: 'shotgun',
  type: 'Shotgun',
  damage: { impact: 60, slash: 15 },
  totalDamage: 75,
  critChance: 0.1,
  critMult: 2,
  statusChance: 0.2,
  fireRate: 2,
  magazine: 4,
  reload: 2,
  multishot: 7,
};

const melee: CalcWeapon = {
  ...weapon,
  id: 'test-melee',
  name: 'Test Melee',
  nameRu: 'Тестовый клинок',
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
};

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

const mods = [
  mkMod('serration', { damage: 1.65 }),
  mkMod('split_chamber', { multishot: 0.9 }),
  mkMod('point_strike', { critChance: 1.5 }),
  mkMod('vital_sense', { critDamage: 1.2 }),
  mkMod('cold', { element: { cold: 0.9 } }),
  mkMod('toxin', { element: { toxin: 0.6 } }),
  mkMod('heat', { element: { heat: 0.9 } }),
  mkMod('bane', { faction: { grineer: 0.3 } }),
  mkMod('fire_rate', { fireRate: 1.0 }),
  mkMod('galv_chamber', { multishot: 0.8 }, { kind: 'multishotPerStack', perStack: 0.3, maxStacks: 5, label: '' }),
  mkMod('galv_aptitude', { statusChance: 0.8 }, { kind: 'damagePerStatusStack', perStatus: 0.4, maxStacks: 2, maxStatuses: 5, label: '' }),
  mkMod('cond_overload', {}, { kind: 'damagePerStatus', perStatus: 0.8, maxStacks: 1, maxStatuses: 5, label: '' }),
  mkMod('galv_steel', { critChance: 1.1 }, { kind: 'critDamagePerStack', perStack: 0.3, maxStacks: 4, label: '' }),
  mkMod('longbow', {}, { kind: 'damageFlat', perStack: 3, maxStacks: 1, label: '' }),
  mkMod('vendetta', {}, { kind: 'multishotFlat', perStack: 1.8, maxStacks: 1, label: '' }),
];

const arcaneMerciless: CalcArcane = {
  id: 'merciless',
  name: 'Primary Merciless',
  nameRu: 'Primary Merciless',
  arcaneType: 'Primary Arcane',
  rarity: 'Rare',
  maxRank: 5,
  stats: [],
  conditional: { kind: 'damagePerStack', perStack: 0.3, maxStacks: 12, label: '' },
};

const arcaneFrostbite: CalcArcane = {
  id: 'frostbite',
  name: 'Primary Frostbite',
  nameRu: 'Primary Frostbite',
  arcaneType: 'Primary Arcane',
  rarity: 'Rare',
  maxRank: 5,
  stats: [],
  conditional: { kind: 'critDamageAndMultishotPerStack', critDamagePerStack: 0.03, multishotPerStack: 0.0225, maxStacks: 40, label: '' },
};

const arcaneVoltage: CalcArcane = {
  id: 'voltage',
  name: 'Conjunction Voltage',
  nameRu: 'Conjunction Voltage',
  arcaneType: 'Secondary Arcane',
  rarity: 'Rare',
  maxRank: 5,
  stats: [],
  conditional: { kind: 'multishotPerStack', perStack: 0.03, maxStacks: 40, label: '' },
};

const modsMap = modsToMap(mods);
const arcanesMap = new Map([
  [arcaneMerciless.id, arcaneMerciless],
  [arcaneFrostbite.id, arcaneFrostbite],
  [arcaneVoltage.id, arcaneVoltage],
]);

const neutral: TargetState = { faction: 'tenno', armor: 0 };
const grineer: TargetState = { faction: 'grineer', armor: 0 };
const grineerArmored: TargetState = { faction: 'grineer', armor: 675 };

function build(modIds: string[], extra: Partial<BuildState> = {}): BuildState {
  return { modIds, arcaneId: null, arcaneStacks: 0, condStacks: {}, statusCount: 0, ...extra };
}

function calc(b: BuildState, target: TargetState = neutral) {
  return computeBuild(weapon, b, modsMap, arcanesMap, target);
}

describe('калькулятор урона: базовая модель', () => {
  it('пустой билд: выстрел, криты, залповый и устойчивый DPS', () => {
    const r = calc(build([]));
    expect(r.critChance).toBeCloseTo(0.2);
    expect(r.critMult).toBeCloseTo(2);
    expect(r.critAvgMult).toBeCloseTo(1.2);
    expect(r.rawPerShotNoCrit).toBeCloseTo(30);
    expect(r.avgShot).toBeCloseTo(36);
    expect(r.burstDps).toBeCloseTo(360);
    expect(r.sustainedDps).toBeCloseTo(216);
  });

  it('Serration +165% умножает урон', () => {
    const r = calc(build(['serration']));
    expect(r.rawPerShotNoCrit).toBeCloseTo(79.5);
    expect(r.avgShot).toBeCloseTo(95.4);
    expect(r.burstDps).toBeCloseTo(954);
    expect(r.sustainedDps).toBeCloseTo(572.4);
  });

  it('Split Chamber +90% мультишота', () => {
    const r = calc(build(['split_chamber']));
    expect(r.multishot).toBeCloseTo(1.9);
    expect(r.rawPerShotNoCrit).toBeCloseTo(57);
    expect(r.avgShot).toBeCloseTo(68.4);
    expect(r.sustainedDps).toBeCloseTo(410.4);
  });

  it('Point Strike и Vital Sense: крит-шанс и множитель', () => {
    const r = calc(build(['point_strike', 'vital_sense']));
    expect(r.critChance).toBeCloseTo(0.5);
    expect(r.critMult).toBeCloseTo(4.4);
    expect(r.critAvgMult).toBeCloseTo(2.7);
    expect(r.avgShot).toBeCloseTo(81);
    expect(r.burstDps).toBeCloseTo(810);
    expect(r.sustainedDps).toBeCloseTo(486);
  });

  it('скорострельность +100% меняет устойчивый DPS через время перезарядки', () => {
    const r = calc(build(['fire_rate']));
    expect(r.fireRate).toBeCloseTo(20);
    expect(r.burstDps).toBeCloseTo(720);
    expect(r.sustainedDps).toBeCloseTo((720 * 3) / 7);
  });
});

describe('калькулятор урона: стихии и комбинирование', () => {
  it('Cold + Toxin → Viral, урон считается от полной базы', () => {
    const r = calc(build(['cold', 'toxin']));
    expect(r.elementOrder).toEqual(['cold', 'toxin']);
    const viral = r.types.find((t) => t.type === 'viral');
    expect(viral?.raw).toBeCloseTo(45);
    expect(r.rawPerShotNoCrit).toBeCloseTo(75);
    expect(r.avgShot).toBeCloseTo(90);
  });

  it('порядок модов определяет комбинацию: Cold, Toxin, Heat → Viral + Heat', () => {
    const r = calc(build(['cold', 'toxin', 'heat']));
    expect(r.types.find((t) => t.type === 'viral')?.raw).toBeCloseTo(45);
    expect(r.types.find((t) => t.type === 'heat')?.raw).toBeCloseTo(27);
    expect(r.rawPerShotNoCrit).toBeCloseTo(102);
  });

  it('Heat, Cold, Toxin → Blast + Toxin', () => {
    const r = calc(build(['heat', 'cold', 'toxin']));
    // heat 0.9 + cold 0.9 → Blast 180% базы = 54; оставшийся Toxin 60% = 18.
    expect(r.types.find((t) => t.type === 'blast')?.raw).toBeCloseTo(54);
    expect(r.types.find((t) => t.type === 'toxin')?.raw).toBeCloseTo(18);
    expect(r.rawPerShotNoCrit).toBeCloseTo(102);
  });
});

describe('калькулятор урона: фракции и броня', () => {
  it('формула брони: DR = 90% × √(броня / 2700)', () => {
    expect(enemyDamageReduction(0)).toBe(0);
    expect(enemyDamageReduction(675)).toBeCloseTo(0.45);
    expect(enemyDamageReduction(2700)).toBeCloseTo(0.9);
    expect(enemyDamageReduction(99999)).toBeCloseTo(0.9);
  });

  it('Гринир: Impact ×1.5, броня 675 снижает урон на 45%', () => {
    const r = calc(build([]), grineerArmored);
    expect(r.armorDr).toBeCloseTo(0.45);
    // 10*1.5 + 10 + 10 = 35 до крита; * 0.55 = 19.25; * 1.2 = 23.1
    expect(r.avgShot).toBeCloseTo(23.1);
    expect(r.burstDps).toBeCloseTo(231);
    expect(r.sustainedDps).toBeCloseTo(138.6);
    expect(r.types.find((t) => t.type === 'impact')?.factionMult).toBe(1.5);
  });

  it('Bane of Grineer работает только по своей фракции', () => {
    const vsGrineer = calc(build(['bane']), grineer);
    expect(vsGrineer.factionBonus).toBeCloseTo(0.3);
    // Гринир: impact ×1.5 → 35 за выстрел; ×1.3 от Bane; ×1.2 от крита = 54.6.
    expect(vsGrineer.avgShot).toBeCloseTo(54.6);
    const vsNeutral = calc(build(['bane']), neutral);
    expect(vsNeutral.factionBonus).toBe(0);
    expect(vsNeutral.avgShot).toBeCloseTo(36);
  });

  it('Corrosive ×1.5 по Гринир', () => {
    // Corrosive добавляем напрямую через элемент (как у мода Caustic Induction).
    const modsMap2 = modsToMap([...mods, mkMod('caustic', { element: { corrosive: 0.6 } })]);
    const r = computeBuild(weapon, build(['caustic']), modsMap2, arcanesMap, grineerArmored);
    // база 30 + corrosive 18 = 48; impact 10*1.5 + puncture 10 + slash 10 + corrosive 18*1.5 = 62; *0.55*1.2
    expect(r.avgShot).toBeCloseTo(62 * 0.55 * 1.2);
  });
});

describe('калькулятор урона: условные моды и арканы', () => {
  it('Galvanized Chamber: +30% мультишота за стак, максимум 5', () => {
    const r = calc(build(['galv_chamber'], { condStacks: { galv_chamber: 5 } }));
    expect(r.multishot).toBeCloseTo(1 * (1 + 0.8 + 0.3 * 5));
    expect(r.avgShot).toBeCloseTo(30 * 3.3 * 1.2);
    const capped = calc(build(['galv_chamber'], { condStacks: { galv_chamber: 99 } }));
    expect(capped.multishot).toBeCloseTo(3.3);
  });

  it('Galvanized Aptitude: +40% за тип статуса × стаки (до 2) и складывается с Serration', () => {
    const r = calc(
      build(['serration', 'galv_aptitude'], { condStacks: { galv_aptitude: 2 }, statusCount: 3 }),
    );
    expect(r.damageBonus).toBeCloseTo(1.65 + 0.4 * 2 * 3);
    expect(r.rawPerShotNoCrit).toBeCloseTo(30 * 5.05);
    expect(r.avgShot).toBeCloseTo(30 * 5.05 * 1.2);
    const zeroStatuses = calc(build(['galv_aptitude'], { condStacks: { galv_aptitude: 2 }, statusCount: 0 }));
    expect(zeroStatuses.damageBonus).toBeCloseTo(0);
  });

  it('Primary Merciless: +30% урона за стак, до 12', () => {
    const r = calc(build([], { arcaneId: 'merciless', arcaneStacks: 12 }));
    expect(r.damageBonus).toBeCloseTo(3.6);
    expect(r.avgShot).toBeCloseTo(30 * 4.6 * 1.2);
    const capped = calc(build([], { arcaneId: 'merciless', arcaneStacks: 999 }));
    expect(capped.damageBonus).toBeCloseTo(3.6);
  });

  it('Primary Frostbite: крит-урон и мультишот за стаки', () => {
    const r = calc(build([], { arcaneId: 'frostbite', arcaneStacks: 40 }));
    expect(r.critMult).toBeCloseTo(2 * (1 + 0.03 * 40));
    expect(r.multishot).toBeCloseTo(1 + 0.0225 * 40);
    expect(r.critAvgMult).toBeCloseTo(1 + 0.2 * (4.4 - 1));
    expect(r.avgShot).toBeCloseTo(30 * 1.9 * 1.68);
  });
});

describe('калькулятор урона: классы оружия', () => {
  it('дробовик: базовый мультишот 7 и аддитивный мод на мультишот', () => {
    const r = computeBuild(shotgun, build(['split_chamber']), modsMap, arcanesMap, neutral);
    expect(r.multishot).toBeCloseTo(7 * 1.9);
    expect(r.rawPerShotNoCrit).toBeCloseTo(75 * 7 * 1.9);
    expect(r.critAvgMult).toBeCloseTo(1.1);
    expect(r.avgShot).toBeCloseTo(75 * 7 * 1.9 * 1.1);
    expect(r.burstDps).toBeCloseTo(75 * 7 * 1.9 * 1.1 * 2);
    // Магазин 4, скорострельность 2/с → стрельба 2 с, перезарядка 2 с → половина залпового DPS.
    expect(r.sustainedDps).toBeCloseTo((75 * 7 * 1.9 * 1.1 * 2) / 2);
  });

  it('ближний бой: мультишот 1, нет перезарядки, скорость атаки от модов', () => {
    const r = computeBuild(melee, build(['serration', 'fire_rate']), modsMap, arcanesMap, neutral);
    expect(r.multishot).toBe(1);
    expect(r.magazine).toBe(0);
    expect(r.reload).toBe(0);
    expect(r.fireRate).toBeCloseTo(4);
    expect(r.sustainedDps).toBeCloseTo(r.burstDps);
    expect(r.rawPerShotNoCrit).toBeCloseTo(120 * 2.65);
    expect(r.burstDps).toBeCloseTo(120 * 2.65 * 1.2 * 4);
  });

  it('ближний бой: моды на мультишот не применяются', () => {
    const r = computeBuild(melee, build(['split_chamber']), modsMap, arcanesMap, neutral);
    expect(r.multishot).toBe(1);
    expect(r.rawPerShotNoCrit).toBeCloseTo(120);
  });

  it('Condition Overload: +80% урона за каждый тип статуса на цели', () => {
    const r = computeBuild(melee, build(['cond_overload'], { statusCount: 3 }), modsMap, arcanesMap, neutral);
    expect(r.damageBonus).toBeCloseTo(0.8 * 3);
    expect(r.rawPerShotNoCrit).toBeCloseTo(120 * 3.4);
    expect(r.avgShot).toBeCloseTo(120 * 3.4 * 1.2);
    const none = computeBuild(melee, build(['cond_overload'], { statusCount: 0 }), modsMap, arcanesMap, neutral);
    expect(none.damageBonus).toBeCloseTo(0);
    const capped = computeBuild(melee, build(['cond_overload'], { statusCount: 99 }), modsMap, arcanesMap, neutral);
    expect(capped.damageBonus).toBeCloseTo(0.8 * 5);
  });

  it('Galvanized Steel: +110% шанса крита и +30% крит-урона за стак, до 4', () => {
    const r = computeBuild(melee, build(['galv_steel'], { condStacks: { galv_steel: 4 } }), modsMap, arcanesMap, neutral);
    expect(r.critChance).toBeCloseTo(0.2 * 2.1);
    expect(r.critMult).toBeCloseTo(2 * (1 + 0.3 * 4));
    expect(r.critAvgMult).toBeCloseTo(1 + 0.2 * 2.1 * (4.4 - 1));
    expect(r.avgShot).toBeCloseTo(120 * (1 + 0.2 * 2.1 * 3.4));
    const capped = computeBuild(melee, build(['galv_steel'], { condStacks: { galv_steel: 99 } }), modsMap, arcanesMap, neutral);
    expect(capped.critMult).toBeCloseTo(2 * (1 + 0.3 * 4));
  });

  it('Longbow Sharpshot: +300% урона (damageFlat)', () => {
    const r = computeBuild(weapon, build(['longbow'], { condStacks: { longbow: 1 } }), modsMap, arcanesMap, neutral);
    expect(r.damageBonus).toBeCloseTo(3);
    expect(r.rawPerShotNoCrit).toBeCloseTo(30 * 4);
    const zero = computeBuild(weapon, build(['longbow'], { condStacks: { longbow: 0 } }), modsMap, arcanesMap, neutral);
    expect(zero.damageBonus).toBeCloseTo(0);
  });

  it('Shotgun Vendetta: +180% мультишота (multishotFlat)', () => {
    const r = computeBuild(shotgun, build(['vendetta'], { condStacks: { vendetta: 1 } }), modsMap, arcanesMap, neutral);
    expect(r.multishot).toBeCloseTo(7 * (1 + 1.8));
    const zero = computeBuild(shotgun, build(['vendetta'], { condStacks: { vendetta: 0 } }), modsMap, arcanesMap, neutral);
    expect(zero.multishot).toBeCloseTo(7);
  });

  it('Secondary Arcane Conjunction Voltage: +3% мультишота за стак, до 40', () => {
    const r = computeBuild(shotgun, build([], { arcaneId: 'voltage', arcaneStacks: 40 }), modsMap, arcanesMap, neutral);
    expect(r.multishot).toBeCloseTo(7 * (1 + 0.03 * 40));
    const capped = computeBuild(shotgun, build([], { arcaneId: 'voltage', arcaneStacks: 999 }), modsMap, arcanesMap, neutral);
    expect(capped.multishot).toBeCloseTo(7 * (1 + 0.03 * 40));
  });
});

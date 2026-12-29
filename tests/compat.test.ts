import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { modsForWeapon } from '../src/lib/calc/compat';
import { computeBuild, modsToMap } from '../src/lib/calc/engine';
import type { BuildState, CalcMod, CalcWeapon, CalculatorData } from '../src/lib/types';

const calc = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data', 'calculator.json'), 'utf8')) as CalculatorData;
const weapon = (name: string) => calc.weapons.find((w) => w.name === name) as CalcWeapon;
const mod = (name: string) => calc.mods.find((m) => m.name === name) as CalcMod | undefined;
const namesFor = (w: CalcWeapon) => modsForWeapon(calc.mods, w).map((m) => m.name);
const build = (modIds: string[]): BuildState => ({ modIds, arcaneId: null, arcaneStacks: 0, condStacks: {}, statusCount: 0 });

describe('калькулятор: совместимость модов', () => {
  it('оружейно-специфичные моды выдаются только своему оружию и его вариантам', () => {
    expect(namesFor(weapon('Hek'))).toEqual(expect.arrayContaining(['Scattered Justice']));
    expect(namesFor(weapon('Kuva Hek'))).toEqual(expect.arrayContaining(['Scattered Justice']));
    expect(namesFor(weapon('Hek'))).not.toContain('Deadly Sequence');
    expect(namesFor(weapon('Grinlok'))).toEqual(expect.arrayContaining(['Deadly Sequence']));
    expect(namesFor(weapon('Burston Prime'))).toEqual(expect.arrayContaining(['Gilded Truth']));
    expect(namesFor(weapon('Supra'))).toEqual(expect.arrayContaining(['Entropy Burst']));
    expect(namesFor(weapon('Supra Vandal'))).toEqual(expect.arrayContaining(['Entropy Burst']));
    expect(namesFor(weapon('Sobek'))).toEqual(expect.arrayContaining(['Acid Shells', 'Clip Delegation', 'Shattering Justice']));
    expect(namesFor(weapon('Sobek'))).not.toContain('Scattered Justice');
    expect(namesFor(weapon('Skana'))).toEqual(expect.arrayContaining(['Bright Purity']));
    expect(namesFor(weapon('Prisma Skana'))).toEqual(expect.arrayContaining(['Bright Purity']));
    expect(namesFor(weapon('Nikana Prime'))).not.toContain('Bright Purity');
    expect(namesFor(weapon('Furax'))).toEqual(expect.arrayContaining(['Amalgam Furax Body Count']));
    expect(namesFor(weapon('Prova'))).toEqual(expect.arrayContaining(['Static Discharge']));
    expect(namesFor(weapon('Venato Prime'))).toEqual(expect.arrayContaining(['Sentient Incision']));
    expect(namesFor(weapon('Lanka'))).toEqual(expect.arrayContaining(['Voltage Sequence']));
    expect(namesFor(weapon('Rubico'))).toEqual(expect.arrayContaining(['Ambush Optics']));
  });

  it('PRIMARY-моды работают на всех основных, включая дробовики', () => {
    for (const name of ['Braton Prime', 'Hek', 'Kuva Bramma', 'Lanka', 'Ogris']) {
      const w = calc.weapons.find((x) => x.name === name);
      if (!w) continue;
      expect(namesFor(w), name).toEqual(expect.arrayContaining(['Hunter Munitions', 'Vigilante Armaments', 'Vigilante Fervor']));
    }
    expect(namesFor(weapon('Lex Prime'))).not.toContain('Hunter Munitions');
    expect(namesFor(weapon('Hek'))).toContain('Motus Setup');
  });

  it('Motus Setup, Cannonade и Adhesive Blast — по типу оружия и триггеру', () => {
    expect(namesFor(weapon('Hek'))).toEqual(expect.arrayContaining(['Motus Setup', 'Semi-Shotgun Cannonade']));
    // Sobek автоматический: Motus Setup можно, Cannonade — нельзя.
    expect(namesFor(weapon('Sobek'))).toEqual(expect.arrayContaining(['Motus Setup']));
    expect(namesFor(weapon('Sobek'))).not.toContain('Semi-Shotgun Cannonade');

    expect(namesFor(weapon('Grinlok'))).toEqual(expect.arrayContaining(['Semi-Rifle Cannonade']));
    expect(namesFor(weapon('Braton Prime'))).not.toContain('Semi-Rifle Cannonade');
    expect(namesFor(weapon('Burston Prime'))).not.toContain('Semi-Rifle Cannonade');
    expect(namesFor(weapon('Rubico'))).toEqual(expect.arrayContaining(['Semi-Rifle Cannonade']));
    expect(namesFor(weapon('Lanka'))).not.toContain('Semi-Rifle Cannonade');

    expect(namesFor(weapon('Lex Prime'))).toEqual(expect.arrayContaining(['Semi-Pistol Cannonade']));
    expect(namesFor(weapon('Ogris'))).toEqual(expect.arrayContaining(['Adhesive Blast']));
    expect(namesFor(weapon('Braton Prime'))).not.toContain('Adhesive Blast');
  });

  it('подклассы ближнего боя: метательное, кинжалы, посохи, хлысты, томы', () => {
    const glaive = namesFor(weapon('Glaive Prime'));
    for (const name of ['Power Throw', 'Quick Return', 'Rebound', 'Whirlwind', 'Volatile Quick Return', 'Volatile Rebound', 'Combo Fury', 'Combo Killer', 'Mark Of The Beast']) {
      expect(glaive, name).toContain(name);
    }
    expect(glaive).not.toContain('Covert Lethality');
    expect(glaive).not.toContain('Nira\'s Contempt');
    expect(namesFor(weapon('Kestrel Prime'))).toContain('Power Throw');
    expect(namesFor(weapon('Xoris'))).toContain('Whirlwind');

    expect(namesFor(weapon('Karyst'))).toEqual(expect.arrayContaining(['Covert Lethality', 'Heartseeker']));
    expect(namesFor(weapon('Karyst'))).not.toContain('Amar\'s Contempt');
    expect(namesFor(weapon('Skana'))).not.toContain('Covert Lethality');
    expect(namesFor(weapon('Fang Prime'))).toEqual(expect.arrayContaining(['Amar\'s Contempt']));
    expect(namesFor(weapon('Fang Prime'))).not.toContain('Covert Lethality');
    expect(namesFor(weapon('Atterax'))).toEqual(expect.arrayContaining(['Nira\'s Contempt']));
    expect(namesFor(weapon('Guandao Prime'))).toEqual(expect.arrayContaining(['Boreal\'s Contempt']));
    expect(namesFor(weapon('Atterax'))).not.toContain('Boreal\'s Contempt');
    expect(namesFor(weapon('Paracesis'))).not.toContain('Power Throw');

    expect(namesFor(weapon('Grimoire'))).toEqual(expect.arrayContaining(['Fass Canticle', 'Netra Invocation', 'Vome Invocation', 'Xata Invocation']));
    expect(namesFor(weapon('Lex Prime'))).not.toContain('Fass Canticle');
  });

  it('все моды датасета достижимы хотя бы одним оружием', () => {
    const used = new Set<string>();
    for (const w of calc.weapons) for (const m of modsForWeapon(calc.mods, w)) used.add(m.id);
    expect(used.size).toBe(calc.mods.length);
    expect(calc.mods.length).toBeGreaterThanOrEqual(540);
    expect(calc.weapons.length).toBeGreaterThanOrEqual(576);
  });

  it('исправленные клинки и Lanka присутствуют с корректным типом', () => {
    for (const name of ['Paracesis', 'Prisma Skana', 'Prova', 'Prova Vandal', 'Venato Prime', 'Mk1-Bo', 'Mk1-Furax', 'Ruvox']) {
      const w = calc.weapons.find((x) => x.name === name);
      expect(w, name).toBeTruthy();
      expect(w?.slot, name).toBe('melee');
      expect(w?.type, name).toBe('Melee');
    }
    const lanka = weapon('Lanka');
    expect(lanka?.slot).toBe('primary');
    expect(lanka?.type).toBe('Sniper');
    expect(lanka?.fireRate).toBeCloseTo(1 / 0.33, 2);
  });
});

describe('калькулятор: Cannonade фиксирует скорострельность', () => {
  const grinlok = weapon('Grinlok');
  const speed = mod('Speed Trigger')!;
  const cannonade = mod('Semi-Rifle Cannonade')!;
  const modsMap = modsToMap(calc.mods);
  const target = { faction: 'tenno' as const, armor: 0 };
  const arcanes = new Map();

  it('без Cannonade скорострельность растёт от мода, с Cannonade — остаётся базовой', () => {
    const fast = computeBuild(grinlok, build([speed.id]), modsMap, arcanes, target);
    const locked = computeBuild(grinlok, build([speed.id, cannonade.id]), modsMap, arcanes, target);
    expect(fast.fireRateLocked).toBe(false);
    expect(fast.fireRate).toBeGreaterThan(grinlok.fireRate);
    expect(locked.fireRateLocked).toBe(true);
    expect(locked.fireRate).toBeCloseTo(grinlok.fireRate, 5);
    // +240% урона при этом применяются.
    expect(locked.damageBonus).toBeCloseTo(2.4, 5);
  });

  it('в данных размечен только Semi-* Cannonade', () => {
    expect(calc.mods.filter((m) => m.locksFireRate).map((m) => m.name).sort()).toEqual([
      'Semi-Pistol Cannonade',
      'Semi-Rifle Cannonade',
      'Semi-Shotgun Cannonade',
    ]);
  });
});

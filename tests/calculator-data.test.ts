import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { modsForWeapon } from '../src/lib/calc/compat';
import type { CalcMod, CalcWeapon, CalculatorData } from '../src/lib/types';

const root = process.cwd();
const calc = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'calculator.json'), 'utf8')) as CalculatorData;
const byName = new Map(calc.mods.map((m) => [m.name, m]));
const weapon = (name: string) => calc.weapons.find((w) => w.name === name) as CalcWeapon;
const mod = (name: string) => byName.get(name) as CalcMod | undefined;

describe('калькулятор: полный набор совместимых модов', () => {
  it('в датасете все моды классов, включая оружейно-специфичные', () => {
    expect(calc.mods.length).toBeGreaterThanOrEqual(540);
    expect(calc.mods.filter((m) => m.modeled).length).toBeGreaterThanOrEqual(280);
    // Все моды максимального ранга и с типом класса.
    for (const m of calc.mods) {
      expect(['Primary Mod', 'Shotgun Mod', 'Secondary Mod', 'Melee Mod']).toContain(m.modType);
      expect(m.maxRank).toBeGreaterThanOrEqual(0);
      expect(m.stats.length).toBeGreaterThan(0);
      expect(typeof m.modeled).toBe('boolean');
    }
    // Оружейно-специфичные и Cannonade-моды теперь в датасете.
    for (const name of ['Higasa Serration', 'Gilded Truth', 'Deadly Sequence', 'Scattered Justice', 'Semi-Rifle Cannonade', 'Amalgam Javlok Magazine Warp', 'Motus Setup', 'Fass Canticle', 'Power Throw']) {
      expect(mod(name), name).toBeTruthy();
    }
    expect(mod('Semi-Rifle Cannonade')?.locksFireRate).toBe(true);
  });

  it('ранее отсутствовавшие статусные, IPS- и Tau-моды теперь на месте', () => {
    const expected = [
      'Rifle Aptitude',
      'Continuous Misery',
      'Hunter Munitions',
      'Internal Bleeding',
      'Hemorrhage',
      'Weeping Wounds',
      'Blood Rush',
      'Berserker Fury',
      'Argon Scope',
      'Bladed Rounds',
      'Sharpened Bullets',
      'Galvanized Elementalist',
      'Piercing Caliber',
      'Bore',
      'Breach Loader',
      'Auger Strike',
      'Sensate Rounds',
      'Sensate Shell',
      'Sensate Shot',
      'Sensate Strike',
      'Fast Hands',
      'Primed Fast Hands',
      'Tainted Mag',
      'Wildfire',
      'Magazine Warp',
      'Ice Storm',
      'Atomic Fallout',
      'Chilling Reload',
      'Rifle Elementalist',
      'Shotgun Elementalist',
      'Pistol Elementalist',
      'Melee Elementalist',
      'Stunning Speed',
      'Shotgun Savvy',
      'Sure Shot',
      'Melee Prowess',
      'Drifting Contact',
    ];
    for (const name of expected) expect(mod(name), name).toBeTruthy();
  });

  it('эффекты новых характеристик разобраны корректно', () => {
    expect(mod('Rifle Aptitude')?.effects.statusChance).toBeCloseTo(0.9);
    expect(mod('Continuous Misery')?.effects.statusDuration).toBeCloseTo(1);
    expect(mod('Rifle Elementalist')?.effects.statusDamage).toBeCloseTo(0.9);
    expect(mod('Fast Hands')?.effects.reload).toBeCloseTo(0.3);
    expect(mod('Tainted Mag')?.effects).toMatchObject({ magazine: 0.66, reload: -0.33 });
    expect(mod('Wildfire')?.effects).toMatchObject({ magazine: 0.2, element: { heat: 0.6 } });
    expect(mod('Sensate Rounds')?.effects.element?.tau).toBeCloseTo(0.9);
    expect(mod('Sensate Shell')?.effects.element?.tau).toBeCloseTo(0.9);
    expect(mod('Sensate Shot')?.effects.element?.tau).toBeCloseTo(0.9);
    expect(mod('Sensate Strike')?.effects.element?.tau).toBeCloseTo(0.9);
    expect(mod('Sensate Rounds')?.modeled).toBe(true);

    for (const name of ['Piercing Caliber', 'Bore', 'Breach Loader', 'Auger Strike']) {
      const m = mod(name)!;
      expect(m.effects.physical?.puncture, name).toBeCloseTo(1.8);
      expect(m.effects.statusStacks?.puncture, name).toBe(1);
      expect(m.modeled, name).toBe(true);
      expect(m.unmodeled || [], name).toEqual([]);
    }
    expect(mod('Hunter Munitions')?.effects.forcedSlashOnCrit).toBeCloseTo(0.3);
    expect(mod('Internal Bleeding')?.effects.forcedSlashFromImpact).toBeCloseTo(0.35);
    expect(mod('Hemorrhage')?.effects.forcedSlashFromImpact).toBeCloseTo(0.35);
  });

  it('условные моды получили типы для стаков', () => {
    expect(mod('Weeping Wounds')?.conditional).toMatchObject({ kind: 'statusChancePerStack', perStack: 0.4, maxStacks: 12 });
    expect(mod('Blood Rush')?.conditional).toMatchObject({ kind: 'critChancePerStack', perStack: 0.4, maxStacks: 12 });
    expect(mod('Berserker Fury')?.conditional).toMatchObject({ kind: 'fireRatePerStack', perStack: 0.35, maxStacks: 2 });
    expect(mod('Argon Scope')?.conditional).toMatchObject({ kind: 'critChancePerStack', perStack: 1.35, maxStacks: 1 });
    expect(mod('Bladed Rounds')?.conditional).toMatchObject({ kind: 'critDamagePerStack', perStack: 1.2, maxStacks: 1 });
    expect(mod('Sharpened Bullets')?.conditional).toMatchObject({ kind: 'critDamagePerStack', perStack: 0.75, maxStacks: 1 });
    expect(mod('Galvanized Elementalist')?.effects.statusDamage).toBeCloseTo(0.8);
    expect(mod('Galvanized Elementalist')?.conditional).toMatchObject({ kind: 'statusChancePerStack', perStack: 0.3, maxStacks: 4 });
    for (const name of ['Weeping Wounds', 'Blood Rush', 'Berserker Fury', 'Argon Scope', 'Bladed Rounds', 'Sharpened Bullets', 'Galvanized Elementalist']) {
      expect(mod(name)?.modeled, name).toBe(true);
    }
  });

  it('совместимость: у Braton Prime 105 модов, включая status/IPS/Tau', () => {
    const braton = weapon('Braton Prime');
    const list = modsForWeapon(calc.mods, braton);
    expect(list.length).toBe(105);
    expect(list.filter((m) => m.modeled).length).toBe(64);
    expect(list.filter((m) => m.conditional).length).toBe(4);
    const names = list.map((m) => m.name);
    for (const name of [
      'Rifle Aptitude',
      'Continuous Misery',
      'Hunter Munitions',
      'Internal Bleeding',
      'Piercing Caliber',
      'Sensate Rounds',
      'Fast Hands',
      'Tainted Mag',
      'Wildfire',
      'Bladed Rounds',
      'Argon Scope',
      'Rifle Elementalist',
      'Mending Shot',
    ]) {
      expect(names, name).toContain(name);
    }
    expect(names).not.toContain('Point Blank');
    expect(names).not.toContain('Hornet Strike');
    // Часть модов влияет только на вместимость/Forma — они доступны и помечены.
    expect(list.find((m) => m.name === 'Ammo Drum')?.modeled).toBe(false);
    expect(list.find((m) => m.name === 'Hush')?.modeled).toBe(false);
    // Мод с частично неучтённым эффектом (weak point + стихия) доступен и помечен.
    const focusFire = list.find((m) => m.name === 'Focus Fire');
    expect(focusFire?.modeled).toBe(true);
    expect((focusFire?.unmodeled || []).join(' ')).toMatch(/Weak Point/i);
  });

  it('совместимость по классам: дробовики, пистолеты и ближний бой получили новые моды', () => {
    const hek = weapon('Hek');
    const shotgun = modsForWeapon(calc.mods, hek).map((m) => m.name);
    expect(shotgun.length).toBe(103);
    expect(shotgun).toEqual(expect.arrayContaining(['Shotgun Savvy', 'Shotgun Elementalist', 'Chilling Reload', 'Atomic Fallout', 'Incendiary Coat']));
    // PRIMARY-моды (Hunter Munitions, Vigilante Armaments и др.) работают и на дробовиках.
    expect(shotgun).toEqual(expect.arrayContaining(['Hunter Munitions', 'Vigilante Armaments', 'Motus Setup', 'Scattered Justice', 'Semi-Shotgun Cannonade']));
    expect(shotgun).not.toContain('Rifle Aptitude');
    expect(shotgun).not.toContain('Magazine Warp');
    expect(shotgun).not.toContain('Deadly Sequence');
    expect(shotgun).not.toContain('Semi-Rifle Cannonade');

    const lex = weapon('Lex Prime');
    const pistol = modsForWeapon(calc.mods, lex).map((m) => m.name);
    expect(pistol).toEqual(expect.arrayContaining(['Sure Shot', 'Stunning Speed', 'Sharpened Bullets', 'Hemorrhage', 'Pistol Elementalist']));
    expect(pistol).not.toContain('Shotgun Savvy');

    const nikana = weapon('Nikana Prime');
    const melee = modsForWeapon(calc.mods, nikana).map((m) => m.name);
    expect(melee).toEqual(expect.arrayContaining(['Weeping Wounds', 'Blood Rush', 'Berserker Fury', 'Melee Prowess', 'Galvanized Elementalist', 'Drifting Contact']));
    expect(melee).not.toContain('Rifle Aptitude');
  });
});

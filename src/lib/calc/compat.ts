import type { CalcArcane, CalcMod, CalcWeapon } from '../types';

export const SLOT_ORDER = ['primary', 'secondary', 'melee'] as const;

export const SLOT_LABELS: Record<string, string> = {
  primary: 'Основное оружие',
  secondary: 'Вторичное оружие',
  melee: 'Ближний бой',
};

/**
 * Совместимость мода с оружием. Повторяет правила игры на уровне классов:
 *  - Primary Mod: общие (Rifle / PRIMARY) подходят всем винтовкам, лукам,
 *    снайперским винтовкам и ракетницам; Assault Rifle — только винтовкам;
 *    Bow / Sniper — только соответствующему типу; Shotgun Mod — дробовикам.
 *  - Secondary Mod: Pistol — всем пистолетам, парным и метательным; Thrown — метательным.
 *  - Melee Mod: Melee — всему ближнему бою.
 */
export function isModCompatible(mod: CalcMod, weapon: CalcWeapon): boolean {
  const compat = (mod.compat || '').trim().toLowerCase();
  const wType = (weapon.type || '').trim().toLowerCase();

  if (mod.modType === 'Primary Mod') {
    if (weapon.modPool !== 'primary') return false;
    if (compat === 'rifle' || compat === 'primary') return true;
    if (compat === 'assault rifle') return wType === 'rifle';
    if (compat === 'bow') return wType === 'bow';
    if (compat === 'sniper') return wType === 'sniper';
    if (compat === 'launcher') return wType === 'launcher';
    return false;
  }
  if (mod.modType === 'Shotgun Mod') {
    return weapon.modPool === 'shotgun' && compat === 'shotgun';
  }
  if (mod.modType === 'Secondary Mod') {
    if (weapon.modPool !== 'secondary') return false;
    if (compat === 'pistol' || compat === 'secondary') return true;
    if (compat === 'thrown') return wType === 'throwing';
    return false;
  }
  if (mod.modType === 'Melee Mod') {
    return weapon.modPool === 'melee' && compat === 'melee';
  }
  return false;
}

export function modsForWeapon(mods: CalcMod[], weapon: CalcWeapon | null | undefined): CalcMod[] {
  if (!weapon) return [];
  return mods.filter((mod) => isModCompatible(mod, weapon));
}

/** Какие арканы доступны для класса оружия в v1. */
export function arcanesForWeapon(arcanes: CalcArcane[], weapon: CalcWeapon | null | undefined): CalcArcane[] {
  if (!weapon) return [];
  if (weapon.slot === 'primary') {
    if (weapon.type === 'Shotgun') return arcanes.filter((a) => a.arcaneType === 'Shotgun Arcane');
    if (weapon.type === 'Bow') return arcanes.filter((a) => a.arcaneType === 'Bow Arcane');
    return arcanes.filter((a) => a.arcaneType === 'Primary Arcane');
  }
  if (weapon.slot === 'secondary') {
    return arcanes.filter((a) => a.arcaneType === 'Secondary Arcane');
  }
  return [];
}

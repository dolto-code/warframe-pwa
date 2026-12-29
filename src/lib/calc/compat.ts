import type { CalcArcane, CalcMod, CalcWeapon } from '../types';

export const SLOT_ORDER = ['primary', 'secondary', 'melee'] as const;

export const SLOT_LABELS: Record<string, string> = {
  primary: 'Основное оружие',
  secondary: 'Вторичное оружие',
  melee: 'Ближний бой',
};

/**
 * Подклассы оружия, которые встречаются в compatName модов, но не выводятся
 * из WFCD-поля type (у ближнего боя оно всегда «Melee»). Списки — по категориям
 * WARFRAME Wiki (Dagger, Dual Daggers, Polearm, Whip, Glaive, Tome).
 * Варианты вроде Prime/Wraith/Rakta нормализуются перед сравнением.
 */
const WEAPON_CLASSES: Record<string, ReadonlySet<string>> = {
  daggers: new Set(['ceramic dagger', 'dark dagger', 'heat dagger', 'innodem', 'karyst', 'rumblejack', 'sheev']),
  'dual daggers': new Set(['ether daggers', 'fang', 'nepheri', 'okina']),
  polearms: new Set(['amanata', 'cassowar', 'edun', 'guandao', 'kesheg', 'korumm', 'lesion', 'orthos', 'pupacyst', 'serro', 'sydon', 'tonbo']),
  whips: new Set(['atterax', 'galvacord', 'lecta', 'scoliac', 'spinnerex', 'verdilac']),
  'thrown melee': new Set(['glaive', 'kestrel', 'xoris', 'orvius', 'falcor', 'cerata', 'halikar', 'pathocyst']),
  tome: new Set(['grimoire']),
};

const VARIANT_PREFIXES = ['kuva ', 'tenet ', 'prisma ', 'rakta ', 'secura ', 'sancti ', 'telos ', 'synoid ', 'vaykor ', 'dex ', 'mara ', 'coda '];
const VARIANT_SUFFIXES = [' prime', ' wraith', ' vandal'];

/** Убирает вариантные приставки/суффиксы, чтобы «Kuva Hek» и «Hek» считались одним семейством. */
function normalizeWeaponName(name: string): string {
  let value = name.trim().toLowerCase();
  for (const prefix of VARIANT_PREFIXES) {
    if (value.startsWith(prefix)) {
      value = value.slice(prefix.length);
      break;
    }
  }
  for (const suffix of VARIANT_SUFFIXES) {
    if (value.endsWith(suffix)) {
      value = value.slice(0, -suffix.length);
      break;
    }
  }
  return value.trim();
}

function hasVariantAffix(name: string): boolean {
  const value = name.trim().toLowerCase();
  return VARIANT_PREFIXES.some((p) => value.startsWith(p)) || VARIANT_SUFFIXES.some((s) => value.endsWith(s));
}

/**
 * Мод для конкретного оружия (Syndicate / Amalgam / Nightwave / Set и т.п.).
 * Если в compatName уже указан вариант (Paris Prime, Akbronco Prime), требуем
 * точное совпадение; если база (Hek, Skana, Supra) — допускаем и варианты
 * семейства (Kuva Hek, Skana Prime, Supra Vandal).
 */
export function matchesWeaponName(modCompat: string, weaponName: string): boolean {
  const compat = modCompat.trim().toLowerCase();
  const weapon = weaponName.trim().toLowerCase();
  if (!compat || !weapon) return false;
  if (hasVariantAffix(compat)) return compat === weapon;
  return normalizeWeaponName(compat) === normalizeWeaponName(weapon);
}

/**
 * Совместимость мода с оружием. Повторяет правила игры на уровне классов и семейств:
 *  - Primary Mod: Rifle — винтовки, луки, снайперские винтовки и ракетницы;
 *    PRIMARY (Hunter Munitions, Vigilante Armaments и др.) — все основные, включая дробовики;
 *    Assault Rifle / Bow / Sniper / Launcher — только соответствующий тип;
 *    Motus Setup (Primary + Shotgun) — дробовики.
 *  - Secondary Mod: Pistol/Secondary — все пистолеты и метательное; Thrown — метательное.
 *  - Melee Mod: Melee — весь ближний бой; Thrown Melee, Daggers, Dual Daggers,
 *    Polearms, Whips — соответствующие подклассы.
 *  - Оружейно-специфичные моды — по имени оружия/семейства.
 *  - Semi-* Cannonade — только оружие с триггером Semi.
 */
export function isModCompatible(mod: CalcMod, weapon: CalcWeapon): boolean {
  const compat = (mod.compat || '').trim().toLowerCase().replace(/\s*\(no aoe\)$/i, '');
  const weaponType = (weapon.type || '').trim().toLowerCase();
  const trigger = (weapon.trigger || '').trim().toLowerCase();
  const isPrimary = weapon.modPool === 'primary';
  const isShotgun = weapon.modPool === 'shotgun';
  const isSecondary = weapon.modPool === 'secondary';
  const isMelee = weapon.modPool === 'melee';
  const weaponName = weapon.name || '';

  // Cannonade фиксирует скорострельность и ставится только на Semi-Auto оружие.
  if (/^Semi-(Rifle|Shotgun|Pistol) Cannonade$/i.test(mod.name || '') && trigger !== 'semi') return false;

  if (mod.modType === 'Primary Mod') {
    if (compat === 'shotgun') return isShotgun; // Motus Setup
    if (compat === 'primary') return weapon.slot === 'primary';
    if (compat === 'rifle' || compat === 'assault rifle' || compat === 'bow' || compat === 'sniper' || compat === 'launcher' || compat === 'unique') {
      if (!isPrimary) return false;
      if (compat === 'rifle') return true;
      if (compat === 'assault rifle') return weaponType === 'rifle';
      if (compat === 'bow') return weaponType === 'bow';
      if (compat === 'sniper') return weaponType === 'sniper';
      return weaponType === 'launcher';
    }
  } else if (mod.modType === 'Shotgun Mod') {
    if (compat === 'shotgun') return isShotgun;
  } else if (mod.modType === 'Secondary Mod') {
    if (compat === 'pistol' || compat === 'secondary') return isSecondary;
    if (compat === 'thrown') return isSecondary && weaponType === 'throwing';
  } else if (mod.modType === 'Melee Mod') {
    if (compat === 'melee') return isMelee;
  }

  const cls = WEAPON_CLASSES[compat];
  if (cls) {
    const matchesClass =
      compat === 'thrown melee' || compat === 'daggers' || compat === 'dual daggers' || compat === 'polearms' || compat === 'whips'
        ? isMelee
        : compat === 'tome'
          ? isSecondary
          : false;
    return matchesClass && cls.has(normalizeWeaponName(weaponName));
  }

  return matchesWeaponName(compat, weaponName);
}

export function modsForWeapon(mods: CalcMod[], weapon: CalcWeapon | null | undefined): CalcMod[] {
  if (!weapon) return [];
  return mods.filter((mod) => isModCompatible(mod, weapon));
}

/** Какие арканы доступны для класса оружия. */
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

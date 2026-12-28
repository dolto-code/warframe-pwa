import type { DamageType } from '../types';

export interface FactionDef {
  id: string;
  label: string;
  /** Multiplier per damage type; missing = 1.0 (neutral). Source: Damage/Overview Table (ver. 36+). */
  multipliers: Partial<Record<DamageType, number>>;
}

/**
 * Модификаторы урона по фракциям (Damage 3.0 / версия 36+):
 * уязвимость = ×1.5, сопротивление = ×0.5, иначе ×1.0.
 * Источник: https://warframe.fandom.com/wiki/Damage/Overview_Table (проверено 28.12.2026).
 */
export const FACTIONS: FactionDef[] = [
  {
    id: 'grineer',
    label: 'Гринир',
    multipliers: { impact: 1.5, corrosive: 1.5 },
  },
  {
    id: 'kuva-grineer',
    label: 'Гринир Кувы',
    multipliers: { impact: 1.5, heat: 0.5, corrosive: 1.5 },
  },
  {
    id: 'corpus',
    label: 'Корпус',
    multipliers: { puncture: 1.5, magnetic: 1.5 },
  },
  {
    id: 'corpus-amalgam',
    label: 'Амальгамы Корпуса',
    multipliers: { electricity: 1.5, blast: 0.5, magnetic: 1.5 },
  },
  {
    id: 'infested',
    label: 'Заражённые',
    multipliers: { slash: 1.5, heat: 1.5 },
  },
  {
    id: 'infested-deimos',
    label: 'Заражённые Деймоса',
    multipliers: { blast: 1.5, gas: 1.5, viral: 0.5 },
  },
  {
    id: 'orokin',
    label: 'Орокин',
    multipliers: { puncture: 1.5, radiation: 0.5, viral: 1.5 },
  },
  {
    id: 'sentient',
    label: 'Сентиенты',
    multipliers: { cold: 1.5, corrosive: 0.5, radiation: 1.5 },
  },
  {
    id: 'narmer',
    label: 'Нармер',
    multipliers: { slash: 1.5, toxin: 1.5, magnetic: 0.5 },
  },
  {
    id: 'murmur',
    label: 'Шёпот',
    multipliers: { electricity: 1.5, radiation: 1.5, viral: 0.5 },
  },
  {
    id: 'zariman',
    label: 'Зариман',
    multipliers: { void: 1.5 },
  },
  {
    id: 'scaldra',
    label: 'Скалдра',
    multipliers: { impact: 1.5, corrosive: 1.5, gas: 0.5 },
  },
  {
    id: 'techrot',
    label: 'Техрот',
    multipliers: { cold: 0.5, gas: 1.5, magnetic: 1.5 },
  },
  {
    id: 'tenno',
    label: 'Нейтральная цель (Тэнно)',
    multipliers: {},
  },
];

export const FACTION_BY_ID = new Map(FACTIONS.map((f) => [f.id, f]));

export const ARMOR_CONSTANT = 2700;
export const MAX_ARMOR = 2700;

/** Текущая формула снижения урона бронёй врагов: DR = 90% × √(броня / 2700). */
export function enemyDamageReduction(armor: number): number {
  const a = Math.min(MAX_ARMOR, Math.max(0, Number.isFinite(armor) ? armor : 0));
  return 0.9 * Math.sqrt(a / ARMOR_CONSTANT);
}

export function factionMultiplier(factionId: string, type: DamageType): number {
  return FACTION_BY_ID.get(factionId)?.multipliers[type] ?? 1;
}

export const ARMOR_PRESETS = [
  { label: 'Без брони', value: 0 },
  { label: '500', value: 500 },
  { label: '1000', value: 1000 },
  { label: '1500', value: 1500 },
  { label: '2000', value: 2000 },
  { label: '2700 (макс. DR 90%)', value: 2700 },
];

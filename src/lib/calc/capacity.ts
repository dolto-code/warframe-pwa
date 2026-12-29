import type { CalcMod } from '../types';

/**
 * Чистый расчёт вместимости модов и минимального числа Forma (поляризаций).
 *
 * Формула дренажа (моды максимального ранга, оружие 30 ранга):
 *  - полярность мода совпадает с полярностью слота: ceil(drain / 2);
 *  - полярность мода отличается от полярности слота: drain + round(drain * 0.25)
 *    (округление half-up, Math.round для положительных чисел);
 *  - слот без полярности или мод без полярности: drain.
 *
 * Вместимость: 30 без Орокин-катализатора и 60 с ним.
 *
 * Одна Forma меняет полярность одного слота на полярность стоящего в нём мода
 * и стоит 1. Экономия на слоте = текущий дренаж − ceil(drain / 2). Жадный выбор
 * слотов с наибольшей экономией даёт минимальное число поляризаций: для любого
 * фиксированного k он максимизирует суммарную экономию, поэтому если не хватает
 * даже k самых выгодных, не хватит и любых других k.
 */

/** Число основных слотов модов у оружия: 2 ряда × 4. */
export const MOD_SLOT_COUNT = 8;

/** Вместимость оружия 30 ранга без катализатора. */
export const BASE_CAPACITY = 30;

/** Вместимость оружия 30 ранга с Орокин-катализатором (30 × 2). */
export const CATALYST_CAPACITY = 60;

/** Базовая полярность слота, если в данных её нет. */
export type SlotPolarity = string | null;

/** Состояние слота без учёта запланированной Forma. */
export type SlotState =
  /** Слот пуст. */
  | 'empty'
  /** Полярность мода совпала с полярностью слота: дренаж уменьшен вдвое (вверх). */
  | 'matched'
  /** Полярность мода не совпала с полярностью слота: +25% (округление вверх/к ближайшему). */
  | 'mismatched'
  /** В слоте нет полярности, а у мода она есть: полный дренаж, Forma может дать экономию. */
  | 'unpolarized'
  /** У мода нет полярности: полный дренаж, поляризация ничего не меняет. */
  | 'neutral';

export interface CapacityOptions {
  /** Установлен ли Орокин-катализатор (вместимость 60 вместо 30). По умолчанию да. */
  catalyst?: boolean;
  /** Число слотов (по умолчанию 8). */
  slotCount?: number;
}

export interface SlotCapacity {
  /** Номер слота, 0…7 (1…8 в интерфейсе). */
  index: number;
  mod: CalcMod | null;
  modId: string | null;
  /** Полярность мода (null — у мода нет полярности). */
  modPolarity: string | null;
  /** Врождённая полярность слота (до Forma). */
  inherentPolarity: string | null;
  /** Полярность слота после запланированной Forma (иначе равна врождённой). */
  effectivePolarity: string | null;
  /** Дренаж мода на максимальном ранге. */
  drain: number;
  /** Дренаж до Forma с учётом врождённой полярности слота. */
  currentDrain: number;
  /** Дренаж после запланированной Forma. */
  finalDrain: number;
  /** Запланирована ли поляризация этого слота. */
  forma: boolean;
  /** Экономия от Forma на этом слоте (0, если Forma не планируется). */
  formaSaving: number;
  /** Состояние без учёта Forma. */
  state: SlotState;
  /** Совпадает ли полярность мода с итоговой полярностью слота. */
  matched: boolean;
}

export interface CapacityResult {
  slots: SlotCapacity[];
  catalyst: boolean;
  capacity: number;
  /** Суммарный дренаж до Forma (с врождёнными полярностями). */
  currentTotal: number;
  /** Суммарный дренаж после минимально необходимых Forma. */
  finalTotal: number;
  /** Минимальное число Forma (0, если Forma не нужна). */
  formaCount: number;
  /** Индексы слотов, которые нужно поляризовать (в порядке применения жадного алгоритма). */
  formaSlots: number[];
  /** Помещается ли раскладка в вместимость. */
  fits: boolean;
  /** Сколько единиц не хватает после всех возможных Forma (0, если помещается). */
  deficit: number;
  /** Свободный остаток вместимости (0, если не помещается). */
  spare: number;
  /** Сколько единиц не хватило бы при вместимости 60 (0, если хватает). */
  deficitWithCatalyst: number;
  /** Не хватает без катализатора, но с катализатором (60) хватит. */
  needsCatalyst: boolean;
}

/** Дренаж мода на максимальном ранге. Для старых данных — drain + maxRank. */
export function modDrain(mod: Pick<CalcMod, 'drain' | 'maxDrain' | 'maxRank'>): number {
  const value = mod.maxDrain ?? ((mod.drain ?? 0) + (mod.maxRank ?? 0));
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

/** Дренаж мода в слоте с совпадающей полярностью: ceil(drain / 2). */
export function matchedDrain(drain: number): number {
  if (!Number.isFinite(drain) || drain <= 0) return 0;
  return Math.ceil(drain / 2);
}

/** Дренаж мода в слоте с другой полярностью: drain + round(drain * 0.25). */
export function mismatchedDrain(drain: number): number {
  if (!Number.isFinite(drain) || drain <= 0) return 0;
  return drain + Math.round(drain * 0.25);
}

/** Вместимость для указанного катализатора. */
export function capacityFor(catalyst: boolean): number {
  return catalyst ? CATALYST_CAPACITY : BASE_CAPACITY;
}

/** Нормализует полярность: пустые значения и 'none' → null. */
export function normalizePolarity(value: string | null | undefined): string | null {
  if (!value) return null;
  const key = String(value).trim().toLowerCase();
  if (!key || key === 'none' || key === 'null' || key === 'undefined') return null;
  return key;
}

/**
 * Состояние и дренаж одного слота до Forma.
 * Вынесено отдельно, чтобы UI и тесты могли проверить формулу по одному слоту.
 */
export function slotDrain(
  drain: number,
  slotPolarity: string | null | undefined,
  modPolarity: string | null | undefined,
  hasMod = true,
): { state: SlotState; currentDrain: number; matched: boolean } {
  const slot = normalizePolarity(slotPolarity);
  const mod = normalizePolarity(modPolarity);
  const cost = Number.isFinite(drain) && drain > 0 ? drain : 0;
  if (!hasMod) return { state: 'empty', currentDrain: 0, matched: false };
  if (!mod) return { state: 'neutral', currentDrain: cost, matched: false };
  if (!slot) return { state: 'unpolarized', currentDrain: cost, matched: false };
  if (slot === mod) return { state: 'matched', currentDrain: matchedDrain(cost), matched: true };
  return { state: 'mismatched', currentDrain: mismatchedDrain(cost), matched: false };
}

/**
 * Считает вместимость и минимальный план поляризаций для раскладки по слотам.
 *
 * @param mods Моды по слотам (null — пустой слот). Длина может быть меньше 8.
 * @param polarities Врождённые полярности слотов в стандартном порядке (индекс = позиция).
 * @param options Катализатор и число слотов.
 */
export function analyzeCapacity(
  mods: readonly (CalcMod | null | undefined)[],
  polarities: readonly (string | null | undefined)[] = [],
  options: CapacityOptions = {},
): CapacityResult {
  const catalyst = options.catalyst ?? true;
  const rawCount = options.slotCount ?? MOD_SLOT_COUNT;
  const slotCount = Math.max(1, Math.floor(Number.isFinite(rawCount) ? rawCount : MOD_SLOT_COUNT));
  const capacity = capacityFor(catalyst);

  // 1. Базовый дренаж и состояние каждого слота.
  const base = Array.from({ length: slotCount }, (_, index) => {
    const mod = mods[index] ?? null;
    const inherent = normalizePolarity(polarities[index]);
    const modPolarity = mod ? normalizePolarity(mod.polarity) : null;
    const drain = mod ? modDrain(mod) : 0;
    const { state, currentDrain, matched } = slotDrain(drain, inherent, modPolarity, Boolean(mod));
    return { index, mod, modId: mod?.id ?? null, modPolarity, inherent, drain, currentDrain, matched, state };
  });

  const currentTotal = base.reduce((sum, slot) => sum + slot.currentDrain, 0);

  // 2. Кандидаты на Forma: слоты, где поляризация реально уменьшает дренаж.
  const candidates = base
    .filter((slot) => Boolean(slot.mod) && Boolean(slot.modPolarity) && slot.currentDrain > matchedDrain(slot.drain))
    .map((slot) => ({
      index: slot.index,
      saving: slot.currentDrain - matchedDrain(slot.drain),
    }))
    .sort((a, b) => b.saving - a.saving || a.index - b.index);

  // 3. Жадный выбор: поляризуем самые выгодные слоты, пока не влезем в вместимость.
  const savingsByIndex = new Map<number, number>();
  let finalTotal = currentTotal;
  for (const candidate of candidates) {
    if (finalTotal <= capacity) break;
    savingsByIndex.set(candidate.index, candidate.saving);
    finalTotal -= candidate.saving;
  }

  // 4. Итоговые данные по слотам.
  const slots: SlotCapacity[] = base.map((slot) => {
    const saving = savingsByIndex.get(slot.index) ?? 0;
    const forma = savingsByIndex.has(slot.index);
    const finalDrain = slot.currentDrain - saving;
    const effectivePolarity = forma ? slot.modPolarity : slot.inherent;
    const matched = Boolean(slot.mod) && Boolean(slot.modPolarity) && normalizePolarity(effectivePolarity) === slot.modPolarity;
    return {
      index: slot.index,
      mod: slot.mod,
      modId: slot.modId,
      modPolarity: slot.modPolarity,
      inherentPolarity: slot.inherent,
      effectivePolarity,
      drain: slot.drain,
      currentDrain: slot.currentDrain,
      finalDrain,
      forma,
      formaSaving: saving,
      state: slot.state,
      matched,
    };
  });

  const fits = finalTotal <= capacity;
  const deficit = Math.max(0, finalTotal - capacity);
  const spare = Math.max(0, capacity - finalTotal);
  const deficitWithCatalyst = Math.max(0, finalTotal - CATALYST_CAPACITY);
  const needsCatalyst = !catalyst && deficit > 0 && deficitWithCatalyst === 0;

  return {
    slots,
    catalyst,
    capacity,
    currentTotal,
    finalTotal,
    formaCount: savingsByIndex.size,
    formaSlots: candidates.filter((candidate) => savingsByIndex.has(candidate.index)).map((candidate) => candidate.index),
    fits,
    deficit,
    spare,
    deficitWithCatalyst,
    needsCatalyst,
  };
}

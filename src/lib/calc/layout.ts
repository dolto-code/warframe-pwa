import type { BuildState } from '../types';
import { MOD_SLOT_COUNT } from './capacity';

/**
 * Чистые операции с раскладкой модов по 8 слотам оружия (2 ряда × 4).
 * Раскладка — массив из 8 элементов: id мода или null. Позиция слота важна,
 * потому что врождённые полярности оружия привязаны к позициям, а порядок
 * слотов задаёт порядок стихий в расчёте урона.
 */
export type ModSlots = (string | null)[];

/** Пустая раскладка: 8 пустых слотов. */
export function emptySlots(): ModSlots {
  return Array.from({ length: MOD_SLOT_COUNT }, () => null);
}

/**
 * Приводит произвольный массив к раскладке из 8 слотов:
 * обрезает лишнее, добивает null, убирает дубликаты (первое вхождение остаётся).
 */
export function normalizeSlots(slots: readonly (string | null | undefined)[] | null | undefined): ModSlots {
  const out = emptySlots();
  if (!slots) return out;
  const seen = new Set<string>();
  for (let i = 0; i < MOD_SLOT_COUNT; i += 1) {
    const id = slots[i] ?? null;
    if (id && !seen.has(id)) {
      out[i] = id;
      seen.add(id);
    }
  }
  return out;
}

/**
 * Восстанавливает раскладку из старого билда: modIds по порядку занимают
 * первые свободные слоты. Дубликаты и лишние моды отбрасываются.
 */
export function slotsFromIds(ids: readonly (string | null | undefined)[] | null | undefined): ModSlots {
  const out = emptySlots();
  let cursor = 0;
  if (!ids) return out;
  for (const id of ids) {
    if (!id || cursor >= MOD_SLOT_COUNT) continue;
    if (out.includes(id)) continue;
    out[cursor] = id;
    cursor += 1;
  }
  return out;
}

/** Раскладка билда: modSlots, а для старых билдов без неё — modIds по порядку. */
export function buildSlots(build: Pick<BuildState, 'modSlots' | 'modIds'>): ModSlots {
  if (build.modSlots && build.modSlots.length > 0) return normalizeSlots(build.modSlots);
  return slotsFromIds(build.modIds);
}

/** Список выбранных модов в порядке слотов (без пустых). */
export function slotIds(slots: readonly (string | null | undefined)[] | null | undefined): string[] {
  if (!slots) return [];
  return normalizeSlots(slots).filter((id): id is string => Boolean(id));
}

/**
 * Синхронизирует билд с раскладкой: modSlots нормализуется, modIds собирается
 * из непустых слотов в порядке позиций (его использует computeBuild).
 */
export function withSlots<T extends BuildState>(build: T, slots: readonly (string | null | undefined)[]): T {
  const normalized = normalizeSlots(slots);
  return { ...build, modSlots: normalized, modIds: slotIds(normalized) };
}

/** Убирает мод из слота. */
export function removeSlot(slots: readonly (string | null | undefined)[], index: number): ModSlots {
  const next = normalizeSlots(slots);
  if (index >= 0 && index < MOD_SLOT_COUNT) next[index] = null;
  return next;
}

/** Меняет местами содержимое двух слотов (пустой слот — это перемещение). */
export function swapSlots(slots: readonly (string | null | undefined)[], from: number, to: number): ModSlots {
  const next = normalizeSlots(slots);
  if (from === to || from < 0 || to < 0 || from >= MOD_SLOT_COUNT || to >= MOD_SLOT_COUNT) return next;
  const a = next[from];
  const b = next[to];
  next[from] = b;
  next[to] = a;
  return next;
}

/**
 * Кладёт мод в слот:
 *  - мод уже стоит в этом слоте — без изменений;
 *  - мод стоит в другом слоте: перемещается сюда, а прежний мод целевого слота
 *    (если он есть) встаёт на освободившееся место — обмен;
 *  - мод не выбран: заменяет содержимое слота (или занимает пустой слот).
 */
export function placeModInSlot(
  slots: readonly (string | null | undefined)[],
  modId: string,
  index: number,
): ModSlots {
  const next = normalizeSlots(slots);
  if (!modId || index < 0 || index >= MOD_SLOT_COUNT) return next;
  const current = next[index];
  if (current === modId) return next;
  const existing = next.indexOf(modId);
  if (existing >= 0) {
    // Перемещение/обмен: прежний мод слота отправляется на место выбранного.
    next[index] = modId;
    next[existing] = current;
    return next;
  }
  next[index] = modId;
  return next;
}

/** Очищает все слоты. */
export function clearSlots(): ModSlots {
  return emptySlots();
}

/** Убирает из раскладки моды, не входящие в allowed (например, при смене оружия). */
export function pruneSlots(slots: readonly (string | null | undefined)[], allowed: ReadonlySet<string>): ModSlots {
  const next = normalizeSlots(slots);
  for (let i = 0; i < MOD_SLOT_COUNT; i += 1) {
    const id = next[i];
    if (id && !allowed.has(id)) next[i] = null;
  }
  return next;
}

/** Индекс слота с модом или −1. */
export function slotOfMod(slots: readonly (string | null | undefined)[], modId: string): number {
  return normalizeSlots(slots).indexOf(modId);
}

/** Сколько слотов занято. */
export function filledSlotCount(slots: readonly (string | null | undefined)[]): number {
  return slotIds(slots).length;
}

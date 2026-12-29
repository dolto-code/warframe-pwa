import { describe, expect, it } from 'vitest';
import { analyzeCapacity } from '../src/lib/calc/capacity';
import {
  buildSlots,
  clearSlots,
  emptySlots,
  filledSlotCount,
  normalizeSlots,
  placeModInSlot,
  pruneSlots,
  removeSlot,
  slotIds,
  slotOfMod,
  slotsFromIds,
  swapSlots,
  withSlots,
  type ModSlots,
} from '../src/lib/calc/layout';
import type { BuildState, CalcMod } from '../src/lib/types';

/**
 * Тесты чистой логики раскладки модов по 8 слотам: выбор, замена, перемещение
 * (drag&drop и клик-выбор используют одни и те же функции), очистка, копирование
 * и синхронизация с modIds для computeBuild.
 */

function mkBuild(patch: Partial<BuildState> = {}): BuildState {
  return { modIds: [], arcaneId: null, arcaneStacks: 0, condStacks: {}, statusCount: 0, ...patch };
}

function mkMod(id: string, polarity: string | null, drain: number): CalcMod {
  return {
    id,
    name: id,
    nameRu: id,
    modType: 'Primary Mod',
    compat: 'Rifle',
    rarity: 'Rare',
    polarity,
    drain,
    maxDrain: drain,
    maxRank: 5,
    stats: [],
    effects: {},
    conditional: null,
  };
}

function slotsOf(...ids: (string | null)[]): ModSlots {
  return normalizeSlots(ids);
}

describe('emptySlots / normalizeSlots / slotsFromIds', () => {
  it('пустая раскладка — ровно 8 пустых слотов, каждый вызов возвращает новый массив', () => {
    const a = emptySlots();
    const b = emptySlots();
    expect(a).toHaveLength(8);
    expect(a.every((id) => id === null)).toBe(true);
    expect(a).not.toBe(b);
    a[0] = 'x';
    expect(b[0]).toBeNull();
  });

  it('normalizeSlots добивает до 8, обрезает лишнее и убирает дубликаты', () => {
    expect(normalizeSlots(['a', 'b', 'a', 'c'])).toEqual(['a', 'b', null, 'c', null, null, null, null]);
    const ten = normalizeSlots(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
    expect(ten).toHaveLength(8);
    expect(ten).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    expect(normalizeSlots(null)).toEqual(emptySlots());
    expect(normalizeSlots(undefined)).toEqual(emptySlots());
    expect(normalizeSlots([])).toEqual(emptySlots());
  });

  it('slotsFromIds раскладывает старые modIds по порядку, пропуская дубликаты и лишнее', () => {
    // Дубликат пропускается без дыры в раскладке: c встаёт в следующий свободный слот.
    expect(slotsFromIds(['a', 'b', 'a', 'c'])).toEqual(['a', 'b', 'c', null, null, null, null, null]);
    const ids = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10'];
    const slots = slotsFromIds(ids);
    expect(slots).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
    expect(slotsFromIds([])).toEqual(emptySlots());
  });

  it('buildSlots использует modSlots, а для старых билдов восстанавливает из modIds', () => {
    const legacy = mkBuild({ modIds: ['a', 'b'] });
    expect(buildSlots(legacy)).toEqual(['a', 'b', null, null, null, null, null, null]);

    const withLayout = mkBuild({ modIds: ['b', 'a'], modSlots: [null, 'a', null, 'b', null, null, null, null] });
    expect(buildSlots(withLayout)).toEqual([null, 'a', null, 'b', null, null, null, null]);

    // Пустой modSlots не считается раскладкой — fallback на modIds.
    const emptyLayout = mkBuild({ modIds: ['a'], modSlots: [] });
    expect(buildSlots(emptyLayout)).toEqual(['a', null, null, null, null, null, null, null]);
  });
});

describe('slotIds / withSlots', () => {
  it('slotIds возвращает id в порядке слотов без пустых', () => {
    expect(slotIds([null, 'a', null, 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(slotIds([])).toEqual([]);
    expect(slotIds(null)).toEqual([]);
  });

  it('withSlots синхронизирует modIds с раскладкой и не мутирует исходный билд', () => {
    const build = mkBuild({
      modIds: ['old'],
      condStacks: { a: 3 },
      arcaneId: 'arc',
      arcaneStacks: 7,
      statusCount: 4,
    });
    const slots = slotsOf('a', null, 'b');
    const next = withSlots(build, slots);
    expect(next.modIds).toEqual(['a', 'b']);
    expect(next.modSlots).toEqual(['a', null, 'b', null, null, null, null, null]);
    expect(next.condStacks).toEqual({ a: 3 });
    expect(next.arcaneId).toBe('arc');
    expect(next.arcaneStacks).toBe(7);
    expect(next.statusCount).toBe(4);
    // Исходный объект не изменился.
    expect(build.modIds).toEqual(['old']);
    expect(build.modSlots).toBeUndefined();
  });

  it('withSlots сохраняет порядок слотов в modIds (порядок стихий для computeBuild)', () => {
    const slots = slotsOf(null, 'cold', null, 'toxin');
    const build = withSlots(mkBuild(), slots);
    expect(build.modIds).toEqual(['cold', 'toxin']);

    const swapped = withSlots(build, swapSlots(slots, 1, 3));
    expect(swapped.modIds).toEqual(['toxin', 'cold']);
  });
});

describe('placeModInSlot — выбор мода кликом', () => {
  it('ставит мод в пустой слот', () => {
    const slots = emptySlots();
    const next = placeModInSlot(slots, 'a', 3);
    expect(next).toEqual([null, null, null, 'a', null, null, null, null]);
    expect(slots).toEqual(emptySlots()); // исходный массив не мутирован
  });

  it('заменяет мод в занятом слоте', () => {
    const next = placeModInSlot(slotsOf('a', 'b'), 'c', 0);
    expect(next.slice(0, 3)).toEqual(['c', 'b', null]);
    expect(next).toHaveLength(8);
  });

  it('перемещает мод в пустой слот', () => {
    const next = placeModInSlot(slotsOf('a', 'b'), 'a', 5);
    expect(next[0]).toBeNull();
    expect(next[1]).toBe('b');
    expect(next[5]).toBe('a');
    expect(filledSlotCount(next)).toBe(2);
  });

  it('обменивает моды, если целевой слот занят другим модом', () => {
    const next = placeModInSlot(slotsOf('a', 'b', 'c'), 'c', 0);
    expect(next.slice(0, 3)).toEqual(['c', 'b', 'a']);
  });

  it('перемещает мод из другого слота и меняет его с модом целевого слота', () => {
    const next = placeModInSlot(slotsOf('a', 'b', 'c', 'd'), 'd', 1);
    expect(next.slice(0, 4)).toEqual(['a', 'd', 'c', 'b']);
  });

  it('повторный выбор мода в его же слоте ничего не меняет', () => {
    const slots = slotsOf('a', 'b');
    expect(placeModInSlot(slots, 'a', 0)).toEqual(slots);
  });

  it('некорректный индекс или пустой id — без изменений', () => {
    const slots = slotsOf('a');
    expect(placeModInSlot(slots, 'b', -1)).toEqual(slots);
    expect(placeModInSlot(slots, 'b', 8)).toEqual(slots);
    expect(placeModInSlot(slots, '', 1)).toEqual(slots);
  });
});

describe('swapSlots — drag&drop между слотами', () => {
  it('меняет местами два занятых слота', () => {
    const next = swapSlots(slotsOf('a', 'b', 'c'), 0, 2);
    expect(next.slice(0, 3)).toEqual(['c', 'b', 'a']);
  });

  it('перетаскивание в пустой слот = перемещение', () => {
    const next = swapSlots(slotsOf('a', 'b'), 0, 5);
    expect(next[0]).toBeNull();
    expect(next[5]).toBe('a');
    expect(filledSlotCount(next)).toBe(2);
  });

  it('обмен с пустым слотом из пустого слота ничего не добавляет', () => {
    const next = swapSlots(slotsOf(null, 'b'), 0, 1);
    expect(next[0]).toBe('b');
    expect(next[1]).toBeNull();
  });

  it('тот же слот или выход за границы — без изменений', () => {
    const slots = slotsOf('a', 'b');
    expect(swapSlots(slots, 1, 1)).toEqual(slots);
    expect(swapSlots(slots, -1, 0)).toEqual(slots);
    expect(swapSlots(slots, 0, 8)).toEqual(slots);
  });

  it('не мутирует исходную раскладку', () => {
    const slots = slotsOf('a', 'b');
    swapSlots(slots, 0, 1);
    expect(slots.slice(0, 2)).toEqual(['a', 'b']);
  });
});

describe('removeSlot / clearSlots', () => {
  it('убирает мод из слота', () => {
    const next = removeSlot(slotsOf('a', 'b', 'c'), 1);
    expect(next.slice(0, 3)).toEqual(['a', null, 'c']);
    expect(filledSlotCount(next)).toBe(2);
  });

  it('удаление из пустого слота или с неверным индексом безопасно', () => {
    const slots = slotsOf('a');
    expect(removeSlot(slots, 4)).toEqual(slots);
    expect(removeSlot(slots, -1)).toEqual(slots);
    expect(removeSlot(slots, 8)).toEqual(slots);
  });

  it('Очистить: все слоты пусты, результат — новый массив', () => {
    const cleared = clearSlots();
    expect(cleared).toEqual(emptySlots());
    expect(cleared.every((id) => id === null)).toBe(true);
    cleared[0] = 'x';
    expect(clearSlots()[0]).toBeNull();
  });
});

describe('pruneSlots — смена оружия', () => {
  it('убирает несовместимые моды, сохраняя позиции совместимых', () => {
    const slots = slotsOf('a', 'b', 'c', 'd');
    const next = pruneSlots(slots, new Set(['a', 'c', 'd']));
    expect(next.slice(0, 4)).toEqual(['a', null, 'c', 'd']);
    expect(filledSlotCount(next)).toBe(3);
  });

  it('если не подходит ни один мод — раскладка пустая', () => {
    expect(pruneSlots(slotsOf('a', 'b'), new Set(['z']))).toEqual(emptySlots());
  });

  it('не мутирует исходную раскладку', () => {
    const slots = slotsOf('a', 'b');
    pruneSlots(slots, new Set(['a']));
    expect(slots.slice(0, 2)).toEqual(['a', 'b']);
  });
});

describe('slotOfMod / filledSlotCount', () => {
  it('находит слот мода и считает занятые слоты', () => {
    const slots = slotsOf(null, 'a', null, 'b');
    expect(slotOfMod(slots, 'a')).toBe(1);
    expect(slotOfMod(slots, 'b')).toBe(3);
    expect(slotOfMod(slots, 'z')).toBe(-1);
    expect(filledSlotCount(slots)).toBe(2);
    expect(filledSlotCount(emptySlots())).toBe(0);
  });
});

describe('раскладка + вместимость: порядок слотов важен', () => {
  // Слот 1 — Мадурай, слот 2 — Вазарин.
  const polarities = ['madurai', 'vazarin'];
  const mods = new Map<string, CalcMod>([
    ['serration', mkMod('serration', 'madurai', 14)],
    ['naramon10', mkMod('naramon10', 'naramon', 10)],
  ]);
  const modsAt = (slots: ModSlots) => slots.map((id) => (id ? mods.get(id) ?? null : null));

  it('перестановка модов меняет дренаж, потому что полярности привязаны к слотам', () => {
    const build = withSlots(mkBuild(), slotsOf('serration', 'naramon10'));
    expect(build.modIds).toEqual(['serration', 'naramon10']);

    const before = analyzeCapacity(modsAt(buildSlots(build)), polarities);
    expect(before.currentTotal).toBe(7 + 13); // Мадурай→Мадурай 7, Нарамон→Вазарин 13
    expect(before.fits).toBe(true);

    const moved = withSlots(build, swapSlots(buildSlots(build), 0, 1));
    expect(moved.modIds).toEqual(['naramon10', 'serration']);
    const after = analyzeCapacity(modsAt(buildSlots(moved)), polarities);
    expect(after.currentTotal).toBe(13 + 18); // Нарамон→Мадурай 13, Мадурай→Вазарин 18
    expect(after.fits).toBe(true);
  });

  it('замена мода в слоте сразу учитывается в вместимости', () => {
    const polarities2 = ['madurai'];
    const alt = mkMod('alt', 'madurai', 9);
    const mods2 = new Map<string, CalcMod>([
      ['serration', mods.get('serration') as CalcMod],
      ['alt', alt],
    ]);
    const build = withSlots(mkBuild(), slotsOf('serration'));
    const before = analyzeCapacity(build.modSlots!.map((id) => (id ? mods2.get(id) ?? null : null)), polarities2);
    expect(before.currentTotal).toBe(7);

    const replaced = withSlots(build, placeModInSlot(buildSlots(build), 'alt', 0));
    expect(replaced.modIds).toEqual(['alt']);
    const after = analyzeCapacity(replaced.modSlots!.map((id) => (id ? mods2.get(id) ?? null : null)), polarities2);
    expect(after.currentTotal).toBe(5);
  });

  it('удаление мода освобождает слот и уменьшает дренаж', () => {
    const build = withSlots(mkBuild(), slotsOf('serration', 'naramon10'));
    const removed = withSlots(build, removeSlot(buildSlots(build), 0));
    expect(removed.modIds).toEqual(['naramon10']);
    expect(removed.modSlots?.[0]).toBeNull();
    const cap = analyzeCapacity(modsAt(buildSlots(removed)), polarities);
    expect(cap.currentTotal).toBe(13);
    expect(cap.slots[0].state).toBe('empty');
  });
});

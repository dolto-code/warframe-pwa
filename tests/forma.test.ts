import { describe, expect, it } from 'vitest';
import {
  analyzeCapacity,
  BASE_CAPACITY,
  capacityFor,
  CATALYST_CAPACITY,
  matchedDrain,
  mismatchedDrain,
  MOD_SLOT_COUNT,
  modDrain,
  normalizePolarity,
  slotDrain,
} from '../src/lib/calc/capacity';
import type { CalcMod } from '../src/lib/types';

/**
 * Фикстуры намеренно не используют public/data: тесты проверяют только формулу
 * вместимости и Forma, поэтому не зависят от пересборки данных.
 */
function mkMod(id: string, polarity: string | null, drain: number, patch: Partial<CalcMod> = {}): CalcMod {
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
    ...patch,
  };
}

/** Serration: 14 дренажа, полярность Мадурай. */
const serration = mkMod('serration', 'madurai', 14);
/** Split Chamber: 15 дренажа, полярность Мадурай. */
const splitChamber = mkMod('split_chamber', 'madurai', 15);
const noPolarityMod = mkMod('no_polarity', null, 10);

describe('дренаж мода', () => {
  it('берёт maxDrain, если он есть', () => {
    expect(modDrain(mkMod('s', 'madurai', 4, { maxDrain: 14, maxRank: 10 }))).toBe(14);
    expect(modDrain(serration)).toBe(14);
    expect(modDrain(splitChamber)).toBe(15);
  });

  it('без maxDrain использует fallback drain + maxRank', () => {
    const legacy = mkMod('legacy', 'madurai', 4, { maxDrain: undefined, maxRank: 10 });
    expect(legacy.maxDrain).toBeUndefined();
    expect(modDrain(legacy)).toBe(14);
    expect(modDrain({ drain: 6, maxRank: 5 })).toBe(11);
    expect(modDrain({ drain: null, maxRank: 3 })).toBe(3);
  });

  it('maxDrain = 0 уважается и не подменяется fallback', () => {
    expect(modDrain(mkMod('zero', 'madurai', 4, { maxDrain: 0, maxRank: 10 }))).toBe(0);
  });
});

describe('формула стоимости слота', () => {
  it('совпадение полярности: ceil(drain / 2)', () => {
    expect(matchedDrain(14)).toBe(7); // Serration
    expect(matchedDrain(15)).toBe(8); // Split Chamber
    expect(matchedDrain(9)).toBe(5);
    expect(matchedDrain(11)).toBe(6);
    expect(matchedDrain(1)).toBe(1);
    expect(matchedDrain(0)).toBe(0);
  });

  it('несовпадение полярности: drain + round(drain * 0.25)', () => {
    expect(mismatchedDrain(14)).toBe(18); // 14 + round(3.5) = 18
    expect(mismatchedDrain(15)).toBe(19); // 15 + round(3.75) = 19
    expect(mismatchedDrain(10)).toBe(13); // 10 + round(2.5) = 13
    expect(mismatchedDrain(11)).toBe(14); // 11 + round(2.75) = 14
    expect(mismatchedDrain(9)).toBe(11); // 9 + round(2.25) = 11
    expect(mismatchedDrain(13)).toBe(16); // 13 + round(3.25) = 16
    expect(mismatchedDrain(0)).toBe(0);
  });
});

describe('slotDrain — один слот', () => {
  it('совпадение', () => {
    expect(slotDrain(14, 'madurai', 'madurai')).toEqual({ state: 'matched', currentDrain: 7, matched: true });
    expect(slotDrain(15, 'madurai', 'madurai')).toEqual({ state: 'matched', currentDrain: 8, matched: true });
  });

  it('несовпадение', () => {
    expect(slotDrain(14, 'naramon', 'madurai')).toEqual({ state: 'mismatched', currentDrain: 18, matched: false });
    expect(slotDrain(15, 'vazarin', 'madurai')).toEqual({ state: 'mismatched', currentDrain: 19, matched: false });
  });

  it('пустой слот без полярности — полный дренаж, без штрафа', () => {
    expect(slotDrain(14, null, 'madurai')).toEqual({ state: 'unpolarized', currentDrain: 14, matched: false });
    expect(slotDrain(15, undefined, 'madurai')).toEqual({ state: 'unpolarized', currentDrain: 15, matched: false });
  });

  it('мод без полярности — полный дренаж независимо от слота', () => {
    expect(slotDrain(10, 'madurai', null)).toEqual({ state: 'neutral', currentDrain: 10, matched: false });
    expect(slotDrain(10, 'naramon', null)).toEqual({ state: 'neutral', currentDrain: 10, matched: false });
  });

  it('пустой слот', () => {
    expect(slotDrain(0, 'madurai', null, false)).toEqual({ state: 'empty', currentDrain: 0, matched: false });
  });

  it('нормализует регистр и пробелы в полярности', () => {
    expect(normalizePolarity(' Madurai ')).toBe('madurai');
    expect(normalizePolarity('none')).toBeNull();
    expect(normalizePolarity('')).toBeNull();
    expect(slotDrain(14, 'MADURAI', 'madurai').state).toBe('matched');
  });
});

describe('вместимость', () => {
  it('30 без катализатора и 60 с катализатором', () => {
    expect(BASE_CAPACITY).toBe(30);
    expect(CATALYST_CAPACITY).toBe(60);
    expect(capacityFor(false)).toBe(30);
    expect(capacityFor(true)).toBe(60);
  });

  it('Serration 14 в слоте Мадурай: 7, Forma не нужна', () => {
    const result = analyzeCapacity([serration], ['madurai']);
    expect(result.catalyst).toBe(true);
    expect(result.capacity).toBe(60);
    expect(result.currentTotal).toBe(7);
    expect(result.finalTotal).toBe(7);
    expect(result.formaCount).toBe(0);
    expect(result.formaSlots).toEqual([]);
    expect(result.fits).toBe(true);
    expect(result.deficit).toBe(0);
    expect(result.spare).toBe(53);
    expect(result.needsCatalyst).toBe(false);

    const slot = result.slots[0];
    expect(slot.state).toBe('matched');
    expect(slot.matched).toBe(true);
    expect(slot.forma).toBe(false);
    expect(slot.drain).toBe(14);
    expect(slot.currentDrain).toBe(7);
    expect(slot.finalDrain).toBe(7);
    expect(slot.inherentPolarity).toBe('madurai');
    expect(slot.modPolarity).toBe('madurai');
    expect(slot.effectivePolarity).toBe('madurai');
    expect(slot.modId).toBe('serration');
  });

  it('Split Chamber 15: 8 при совпадении и 19 при несовпадении', () => {
    const matched = analyzeCapacity([splitChamber], ['madurai']);
    expect(matched.slots[0].finalDrain).toBe(8);
    expect(matched.currentTotal).toBe(8);

    const mismatched = analyzeCapacity([splitChamber], ['naramon']);
    expect(mismatched.slots[0].state).toBe('mismatched');
    expect(mismatched.slots[0].matched).toBe(false);
    expect(mismatched.slots[0].currentDrain).toBe(19);
    expect(mismatched.slots[0].finalDrain).toBe(19);
    expect(mismatched.currentTotal).toBe(19);
    // Вместимости хватает — Forma не нужна, штраф просто остаётся в дренаже.
    expect(mismatched.formaCount).toBe(0);
    expect(mismatched.fits).toBe(true);
  });

  it('Serration 14 при несовпадении: 18', () => {
    const result = analyzeCapacity([serration], ['naramon']);
    expect(result.slots[0].currentDrain).toBe(18);
    expect(result.slots[0].finalDrain).toBe(18);
    expect(result.slots[0].state).toBe('mismatched');
    expect(result.currentTotal).toBe(18);
    expect(result.formaCount).toBe(0);
    expect(result.fits).toBe(true);
  });

  it('пустой слот с модом Мадурай: полный дренаж 14, слот остаётся без полярности', () => {
    const result = analyzeCapacity([serration], []);
    const slot = result.slots[0];
    expect(slot.state).toBe('unpolarized');
    expect(slot.inherentPolarity).toBeNull();
    expect(slot.effectivePolarity).toBeNull();
    expect(slot.currentDrain).toBe(14);
    expect(slot.finalDrain).toBe(14);
    expect(result.formaCount).toBe(0);
    expect(result.fits).toBe(true);
  });

  it('мод без полярности нельзя поляризовать: полный дренаж, Forma не помогает', () => {
    const mods = Array.from({ length: MOD_SLOT_COUNT }, (_, i) => mkMod(`m${i}`, null, 10));
    const result = analyzeCapacity(mods, []);
    expect(result.currentTotal).toBe(80);
    expect(result.slots.every((slot) => slot.state === 'neutral')).toBe(true);
    expect(result.slots.every((slot) => slot.matched === false)).toBe(true);
    expect(result.formaCount).toBe(0);
    expect(result.finalTotal).toBe(80);
    expect(result.fits).toBe(false);
    expect(result.deficit).toBe(20);
    expect(result.needsCatalyst).toBe(false);
  });

  it('пустой слот сохраняет врождённую полярность для отображения', () => {
    const result = analyzeCapacity([null, null], ['madurai', 'vazarin']);
    expect(result.slots).toHaveLength(MOD_SLOT_COUNT);
    expect(result.slots[0].state).toBe('empty');
    expect(result.slots[0].inherentPolarity).toBe('madurai');
    expect(result.slots[0].effectivePolarity).toBe('madurai');
    expect(result.slots[1].effectivePolarity).toBe('vazarin');
    expect(result.slots[2].effectivePolarity).toBeNull();
    expect(result.slots[2].mod).toBeNull();
    expect(result.finalTotal).toBe(0);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(60);
  });
});

describe('полярность привязана к позиции слота', () => {
  it('одинаковые моды в разных слотах дают разный дренаж', () => {
    // Слот 1 — Мадурай, слот 2 — Вазарин.
    const polarities = ['madurai', 'vazarin'];
    const naramonTen = mkMod('naramon10', 'naramon', 10);

    const a = analyzeCapacity([serration, naramonTen], polarities);
    expect(a.slots[0].currentDrain).toBe(7); // Мадурай в Мадурай
    expect(a.slots[1].currentDrain).toBe(13); // Нарамон в Вазарин: 10 + round(2.5) = 13
    expect(a.slots[1].state).toBe('mismatched');
    expect(a.currentTotal).toBe(20);

    // Меняем моды местами — полярности остаются на своих позициях.
    const b = analyzeCapacity([naramonTen, serration], polarities);
    expect(b.slots[0].state).toBe('mismatched'); // Нарамон в Мадурай
    expect(b.slots[0].currentDrain).toBe(13);
    expect(b.slots[1].state).toBe('mismatched'); // Мадурай в Вазарин
    expect(b.slots[1].currentDrain).toBe(18);
    expect(b.currentTotal).toBe(31);
  });

  it('пустой слот в середине не сдвигает полярности', () => {
    const result = analyzeCapacity([null, serration], ['vazarin', 'madurai']);
    expect(result.slots[0].state).toBe('empty');
    expect(result.slots[0].inherentPolarity).toBe('vazarin');
    expect(result.slots[1].inherentPolarity).toBe('madurai');
    expect(result.slots[1].finalDrain).toBe(7);
    expect(result.finalTotal).toBe(7);
  });
});

describe('минимальное число Forma', () => {
  it('жадный алгоритм выбирает самые выгодные слоты (5 Forma из 8)', () => {
    // 8 модов без врождённых полярностей: 14, 15, 11, 11, 9, 9, 9, 9 → 87 дренажа.
    // Экономии: 7, 7, 5, 5, 4, 4, 4, 4. Нужно уложиться в 60 (не хватает 27).
    // 7 + 7 + 5 + 5 = 24 < 27, значит 4 Forma мало; с пятой (4) → 59 ≤ 60.
    const mods = [
      mkMod('a', 'madurai', 14),
      mkMod('b', 'madurai', 15),
      mkMod('c', 'madurai', 11),
      mkMod('d', 'madurai', 11),
      mkMod('e', 'madurai', 9),
      mkMod('f', 'madurai', 9),
      mkMod('g', 'madurai', 9),
      mkMod('h', 'madurai', 9),
    ];
    const result = analyzeCapacity(mods, []);
    expect(result.currentTotal).toBe(87);
    expect(result.capacity).toBe(60);
    expect(result.formaCount).toBe(5);
    expect(result.formaSlots).toEqual([0, 1, 2, 3, 4]);
    expect(result.finalTotal).toBe(59);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(1);
    expect(result.deficit).toBe(0);

    // Слоты 1–5 поляризованы под Мадурай, слоты 6–8 остались без полярности.
    expect(result.slots.slice(0, 5).every((slot) => slot.forma && slot.effectivePolarity === 'madurai')).toBe(true);
    expect(result.slots[0].finalDrain).toBe(7);
    expect(result.slots[0].formaSaving).toBe(7);
    expect(result.slots[1].finalDrain).toBe(8);
    expect(result.slots[2].finalDrain).toBe(6);
    expect(result.slots[3].finalDrain).toBe(6);
    expect(result.slots[4].finalDrain).toBe(5);
    expect(result.slots[4].formaSaving).toBe(4);
    expect(result.slots.slice(5).every((slot) => !slot.forma && slot.effectivePolarity === null)).toBe(true);
    expect(result.slots[5].finalDrain).toBe(9);
    expect(result.slots[5].formaSaving).toBe(0);
  });

  it('при равной экономии выбирает слоты по порядку (детерминированно)', () => {
    const mods = Array.from({ length: 8 }, (_, i) => mkMod(`m${i}`, 'madurai', 10));
    const result = analyzeCapacity(mods, []);
    expect(result.currentTotal).toBe(80);
    expect(result.formaCount).toBe(4); // 5 экономии × 4 = 20 → 60
    expect(result.formaSlots).toEqual([0, 1, 2, 3]);
    expect(result.finalTotal).toBe(60);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(0);
  });

  it('поляризация несовпадающего слота выгоднее: штраф +25% снимается', () => {
    // Слот 1 — Нарамон с модом Мадурай 14: 18 → 7 (экономия 11).
    // Слоты 2–5 — без полярности с модами Мадурай 14: 14 → 7 (экономия 7).
    // Итого 18 + 14 × 4 = 74. Нужно 60: сначала слот 1 (63 > 60), затем слот 2 (56).
    const mods = [serration, serration, serration, serration, serration];
    const polarities = ['naramon', null, null, null, null];
    const result = analyzeCapacity(mods, polarities);
    expect(result.currentTotal).toBe(74);
    expect(result.formaCount).toBe(2);
    expect(result.formaSlots).toEqual([0, 1]);
    expect(result.finalTotal).toBe(56);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(4);

    expect(result.slots[0].state).toBe('mismatched');
    expect(result.slots[0].forma).toBe(true);
    expect(result.slots[0].formaSaving).toBe(11);
    expect(result.slots[0].finalDrain).toBe(7);
    expect(result.slots[0].effectivePolarity).toBe('madurai'); // поляризация меняет слот на Мадурай
    expect(result.slots[1].forma).toBe(true);
    expect(result.slots[1].formaSaving).toBe(7);
    expect(result.slots[2].forma).toBe(false);
    expect(result.slots[2].finalDrain).toBe(14);
    expect(result.slots[2].effectivePolarity).toBeNull();
  });

  it('Forma не нужна, если вместимость уже позволяет (даже при несовпадениях)', () => {
    const result = analyzeCapacity([serration, splitChamber, noPolarityMod], ['naramon', null, 'naramon']);
    expect(result.currentTotal).toBe(18 + 15 + 10);
    expect(result.formaCount).toBe(0);
    expect(result.formaSlots).toEqual([]);
    expect(result.finalTotal).toBe(result.currentTotal);
    expect(result.slots.every((slot) => !slot.forma)).toBe(true);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(60 - 43);
  });

  it('ровно 60 дренажа — Forma не нужна', () => {
    const mods = [
      mkMod('a', 'madurai', 10),
      mkMod('b', 'madurai', 10),
      mkMod('c', 'madurai', 10),
      mkMod('d', 'madurai', 10),
      mkMod('e', 'madurai', 10),
      mkMod('f', 'madurai', 10),
    ];
    const result = analyzeCapacity(mods, []);
    expect(result.currentTotal).toBe(60);
    expect(result.formaCount).toBe(0);
    expect(result.finalTotal).toBe(60);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(0);
  });
});

describe('Орокин-катализатор и нехватка вместимости', () => {
  // 14 + 15 + 11 = 40 без полярностей; экономии 7, 7, 5.
  const threeMods = [serration, splitChamber, mkMod('eleven', 'madurai', 11)];

  it('без катализатора: вместимость 30, нужны 2 Forma', () => {
    const result = analyzeCapacity(threeMods, [], { catalyst: false });
    expect(result.catalyst).toBe(false);
    expect(result.capacity).toBe(30);
    expect(result.currentTotal).toBe(40);
    expect(result.formaCount).toBe(2);
    expect(result.formaSlots).toEqual([0, 1]);
    expect(result.finalTotal).toBe(26); // 40 − 7 − 7
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(4);
    expect(result.deficit).toBe(0);
    expect(result.needsCatalyst).toBe(false);
  });

  it('с катализатором те же 3 мода помещаются без Forma', () => {
    const result = analyzeCapacity(threeMods, [], { catalyst: true });
    expect(result.capacity).toBe(60);
    expect(result.currentTotal).toBe(40);
    expect(result.formaCount).toBe(0);
    expect(result.finalTotal).toBe(40);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(20);
  });

  it('Forma не хватает: показывает недостачу и советует катализатор', () => {
    const mods = [
      mkMod('a', 'madurai', 14),
      mkMod('b', 'madurai', 15),
      mkMod('c', 'madurai', 11),
      mkMod('d', 'madurai', 11),
      mkMod('e', 'madurai', 9),
      mkMod('f', 'madurai', 9),
      mkMod('g', 'madurai', 9),
      mkMod('h', 'madurai', 9),
    ];
    // Без катализатора: 87 − все экономии 40 = 47 > 30 → не хватает 17.
    const off = analyzeCapacity(mods, [], { catalyst: false });
    expect(off.currentTotal).toBe(87);
    expect(off.formaCount).toBe(8);
    expect(off.formaSlots).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(off.finalTotal).toBe(47);
    expect(off.fits).toBe(false);
    expect(off.deficit).toBe(17);
    expect(off.spare).toBe(0);
    expect(off.needsCatalyst).toBe(true);
    expect(off.deficitWithCatalyst).toBe(0);

    // С катализатором тот же билд помещается (5 Forma, 59 / 60).
    const on = analyzeCapacity(mods, [], { catalyst: true });
    expect(on.capacity).toBe(60);
    expect(on.formaCount).toBe(5);
    expect(on.finalTotal).toBe(59);
    expect(on.fits).toBe(true);
    expect(on.deficit).toBe(0);
  });

  it('не хватает даже с катализатором: 64 > 60, Forma не спасает', () => {
    const mods = Array.from({ length: 8 }, (_, i) => mkMod(`m${i}`, 'madurai', 16));
    // 128 дренажа, экономии по 8 → после всех 8 поляризаций 64.
    const on = analyzeCapacity(mods, [], { catalyst: true });
    expect(on.currentTotal).toBe(128);
    expect(on.formaCount).toBe(8);
    expect(on.finalTotal).toBe(64);
    expect(on.fits).toBe(false);
    expect(on.deficit).toBe(4);
    expect(on.spare).toBe(0);
    expect(on.needsCatalyst).toBe(false);
    expect(on.deficitWithCatalyst).toBe(4);

    const off = analyzeCapacity(mods, [], { catalyst: false });
    expect(off.formaCount).toBe(8);
    expect(off.finalTotal).toBe(64);
    expect(off.fits).toBe(false);
    expect(off.deficit).toBe(34);
    expect(off.needsCatalyst).toBe(false); // даже 64 не влезает в 60
    expect(off.deficitWithCatalyst).toBe(4);
  });

  it('fallback drain + maxRank участвует в расчёте вместимости', () => {
    const legacy = mkMod('legacy', 'madurai', 4, { maxDrain: undefined, maxRank: 10 });
    const result = analyzeCapacity([legacy], ['naramon'], { catalyst: false });
    expect(result.slots[0].drain).toBe(14);
    expect(result.slots[0].currentDrain).toBe(18);
    expect(result.currentTotal).toBe(18);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(12);
  });

  it('пустая раскладка помещается всегда и не требует Forma', () => {
    const result = analyzeCapacity([], []);
    expect(result.slots).toHaveLength(MOD_SLOT_COUNT);
    expect(result.currentTotal).toBe(0);
    expect(result.finalTotal).toBe(0);
    expect(result.formaCount).toBe(0);
    expect(result.fits).toBe(true);
    expect(result.spare).toBe(60);
    expect(result.deficit).toBe(0);
    expect(result.needsCatalyst).toBe(false);
    expect(result.slots.every((slot) => slot.state === 'empty' && slot.finalDrain === 0)).toBe(true);
  });

  it('количество слотов можно переопределить (slotCount)', () => {
    const result = analyzeCapacity([serration, null, splitChamber], ['madurai'], { slotCount: 4, catalyst: false });
    expect(result.slots).toHaveLength(4);
    expect(result.slots[0].finalDrain).toBe(7);
    expect(result.slots[2].state).toBe('unpolarized');
    expect(result.currentTotal).toBe(7 + 15);
    expect(result.capacity).toBe(30);
  });
});

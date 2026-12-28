import { describe, expect, it } from 'vitest';
import { matchesFilter, normalizeText, searchItems } from '../src/lib/search';
import type { SearchIndexItem } from '../src/lib/types';

const items: SearchIndexItem[] = [
  { id: 'nekros', name: 'Nekros Prime', cat: 'warframes', type: 'Warframe', names: { ru: 'Некрос Прайм', de: 'Nekros Prime', zh: 'Nekros Prime 中文', uk: 'Некрос Прайм' } },
  { id: 'braton', name: 'Braton Prime', cat: 'primary', type: 'Rifle', names: { ru: 'Брэйтон Прайм' } },
  { id: 'serration', name: 'Serration', cat: 'mods', type: 'Primary Mod', names: { ru: 'Зазубрины' } },
  { id: 'axi', name: 'Axi A1 Intact', cat: 'relics', type: 'Relic', names: { ru: 'Акси A1 (Целая)' } },
];

describe('поиск по предметам', () => {
  it('нормализует регистр, ё и пунктуацию', () => {
    expect(normalizeText('  Некрос-Прайм! ')).toBe('некрос прайм');
    expect(normalizeText('Ёлка')).toBe('елка');
    expect(normalizeText("Baro Ki'Teer")).toBe('baro kiteer');
  });

  it('находит русское название', () => {
    const res = searchItems(items, 'некрос прайм');
    expect(res.items[0]?.id).toBe('nekros');
    expect(res.total).toBe(1);
  });

  it('находит английское название и частичное совпадение', () => {
    expect(searchItems(items, 'braton').items[0]?.id).toBe('braton');
    expect(searchItems(items, 'некрос прай').items[0]?.id).toBe('nekros');
  });

  it('слова в другом порядке тоже работают', () => {
    const res = searchItems(items, 'прайм некрос');
    expect(res.items.map((i) => i.id)).toContain('nekros');
  });

  it('ищет по другим языкам официальной локализации', () => {
    const res = searchItems(items, '中文');
    expect(res.items.map((i) => i.id)).toEqual(['nekros']);
  });

  it('фильтр категорий: оружие включает primary/secondary/melee/archwing', () => {
    expect(matchesFilter('primary', 'weapons')).toBe(true);
    expect(matchesFilter('mods', 'weapons')).toBe(false);
    const res = searchItems(items, 'прайм', 'weapons');
    expect(res.items.map((i) => i.id)).toEqual(['braton']);
  });

  it('пустой запрос ничего не возвращает', () => {
    expect(searchItems(items, '   ')).toEqual({ items: [], total: 0 });
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  CalculatorData,
  ItemDetail,
  Meta,
  PatchNotesData,
  SearchIndexItem,
} from '../src/lib/types';

const root = process.cwd();
function readData<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', file), 'utf8')) as T;
}

const meta = readData<Meta>('meta.json');
const index = readData<{ items: SearchIndexItem[] }>('search-index.json').items;
const calc = readData<CalculatorData>('calculator.json');
const warframes = readData<ItemDetail[]>('items/warframes.json');
const mods = readData<ItemDetail[]>('items/mods.json');
const arcanes = readData<ItemDetail[]>('items/arcanes.json');
const relics = readData<ItemDetail[]>('items/relics.json');
const notes = readData<PatchNotesData>('patch-notes.json');

const names = (items: SearchIndexItem[]) => items.map((i) => i.name);

describe('сгенерированный датасет предметов', () => {
  it('индекс, meta и категории согласованы', () => {
    expect(meta.totalItems).toBeGreaterThan(4000);
    expect(meta.totalItems).toBe(index.length);
    expect(names(index)).toContain('Nekros Prime');
    expect(names(index)).toContain('Braton Prime');
    expect(names(index)).toContain('Serration');
    expect(names(index)).toContain('Primary Merciless');
    expect(meta.categories.reduce((sum, c) => sum + c.count, 0)).toBe(index.length);
    expect(warframes.length).toBe(meta.categories.find((c) => c.slug === 'warframes')?.count);
    expect(arcanes.length).toBeGreaterThan(150);
  });

  it('русская локализация подтянута из официальных данных', () => {
    const nekros = index.find((i) => i.name === 'Nekros Prime');
    expect(nekros?.names.ru).toBe('Некрос Прайм');
    expect(index.find((i) => i.name === 'Serration')?.names.ru).toBe('Зазубрины');
    expect(index.find((i) => i.name === 'Braton Prime')?.names.ru).toBe('Брэйтон Прайм');
    const nk = warframes.find((w) => w.name === 'Nekros Prime');
    expect(nk?.nameRu).toBe('Некрос Прайм');
    expect(nk?.description.length).toBeGreaterThan(10);
    expect(nk?.recipe?.length).toBeGreaterThan(0);
  });

  it('Nekros Prime: дропы сгруппированы по компонентам и взяты из реальных данных', () => {
    const nk = warframes.find((w) => w.name === 'Nekros Prime')!;
    const groups = new Set(nk.drops.map((d) => d.group));
    expect(groups.has('Чертеж')).toBe(true);
    expect(groups.has('Каркас')).toBe(true);
    expect(nk.dropTotal).toBeGreaterThan(20);
    const bpDrops = nk.drops.filter((d) => d.group === 'Чертеж').map((d) => d.place);
    // Проверяем структуру, а не конкретные названия реликвий: таблицы дропа меняются с патчами,
    // и автосборка не должна падать из-за нового реликвии или ротации.
    expect(bpDrops.length).toBeGreaterThan(0);
    expect(bpDrops.some((p) => p.includes('Relic'))).toBe(true);
    for (const d of nk.drops) {
      expect(d.chance).toBeGreaterThan(0);
      expect(d.chance).toBeLessThanOrEqual(100);
    }
  });

  it('моды и арканы содержат описание, статы и дропы', () => {
    const serration = mods.find((m) => m.name === 'Serration')!;
    expect(serration.nameRu).toBe('Зазубрины');
    expect(serration.mod?.stats).toContain('+165% Damage');
    expect(serration.drops.length).toBeGreaterThan(0);
    expect(serration.dropTotal).toBeGreaterThanOrEqual(serration.drops.length);

    const merciless = arcanes.find((a) => a.name === 'Primary Merciless')!;
    expect(merciless.nameRu).toBeTruthy();
    expect(merciless.arcane?.stats.length).toBeGreaterThan(0);

    const relicWithRewards = relics.find((r) => (r.relicRewards?.length || 0) > 0);
    expect(relicWithRewards).toBeTruthy();
    expect(relicWithRewards?.relicRewards?.[0]?.chance).toBeGreaterThan(0);
  });

  it('сырые данные не тащим целиком: индекс и категории компактны', () => {
    const indexSize = fs.statSync(path.join(root, 'public', 'data', 'search-index.json')).size;
    expect(indexSize).toBeLessThan(4 * 1024 * 1024);
    const primariesFile = fs.statSync(path.join(root, 'public', 'data', 'items', 'primary.json')).size;
    expect(primariesFile).toBeLessThan(1 * 1024 * 1024);
    // 14 официальных локалей в индексе используются для поиска на разных языках.
    expect(meta.locales.length).toBe(14);
  });
});

describe('датасет калькулятора', () => {
  const mod = (name: string) => calc.mods.find((m) => m.name === name);

  it('только винтовки и только совместимые моды', () => {
    // Нижняя граница, а не точное число: после обновления игры винтовок может стать больше.
    expect(calc.weapons.length).toBeGreaterThanOrEqual(100);
    expect(calc.weapons.some((w) => w.name === 'Braton Prime')).toBe(true);
    expect(calc.weapons.every((w) => w.trigger !== undefined)).toBe(true);
  });

  it('канонические значения модов, а не «Expert»-варианты', () => {
    expect(mod('Serration')?.effects.damage).toBeCloseTo(1.65);
    expect(mod('Split Chamber')?.effects.multishot).toBeCloseTo(0.9);
    expect(mod('Point Strike')?.effects.critChance).toBeCloseTo(1.5);
    expect(mod('Vital Sense')?.effects.critDamage).toBeCloseTo(1.2);
    expect(mod('Infected Clip')?.effects.element?.toxin).toBeCloseTo(0.9);
    expect(mod('Primed Cryo Rounds')?.effects.element?.cold).toBeCloseTo(1.65);
  });

  it('отсечены оружейно-специфичные и trigger-specific моды', () => {
    for (const bad of ['Higasa Serration', 'Gilded Truth', 'Deadly Sequence', 'Scattered Justice', 'Semi-Rifle Cannonade', 'Amalgam Javlok Magazine Warp']) {
      expect(mod(bad)).toBeUndefined();
    }
    expect(mod('Galvanized Chamber')?.conditional?.kind).toBe('multishotPerStack');
    expect(mod('Galvanized Aptitude')?.conditional?.kind).toBe('damagePerStatusStack');
    expect(calc.arcanes.map((a) => a.name).sort()).toEqual([
      'Primary Blight',
      'Primary Deadhead',
      'Primary Dexterity',
      'Primary Frostbite',
      'Primary Merciless',
    ]);
  });
});

describe('патч-ноуты', () => {
  it('заметки на месте, переводы консистентны, дубли «база / +версия» схлопнуты', () => {
    // Количество и заголовки заметок меняются с выходом патчей; проверяем структуру и качество.
    expect(notes.notes.length).toBeGreaterThan(0);
    expect(notes.notes.length).toBeLessThanOrEqual(10);
    expect(notes.notes.filter((n) => n.translated).length).toBeGreaterThan(0);
    for (const note of notes.notes) {
      expect(note.sections.length).toBeGreaterThan(0);
      for (const s of note.sections) {
        expect(s.en.length).toBeGreaterThan(0);
        if (note.translated && s.translated) expect(s.ru.length).toBeGreaterThan(0);
      }
    }
    // Для одной даты не должно оставаться пары «Hotfix X» и «Hotfix X + Y».
    for (const a of notes.notes) {
      for (const b of notes.notes) {
        if (a === b) continue;
        const sameDay = a.date.slice(0, 10) === b.date.slice(0, 10);
        expect(sameDay && b.name.startsWith(`${a.name} +`)).toBe(false);
      }
    }
  });

  it('есть признак машинного перевода и ссылки на оригинал', () => {
    expect(['google-free', 'google-cloud', 'deepl']).toContain(notes.provider);
    expect(notes.notes.every((n) => n.url.startsWith('https://'))).toBe(true);
  });
});

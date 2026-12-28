import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { arcanesForWeapon, isModCompatible, modsForWeapon } from '../src/lib/calc/compat';
import type {
  CalculatorData,
  ItemDetail,
  Meta,
  PatchNotesData,
  SearchIndexItem,
  VaultData,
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
const vault = readData<VaultData>('vault.json');
const vaultCategories = ['warframes', 'primary', 'secondary', 'melee', 'companions', 'archwing'];
const allItemDetails = vaultCategories.flatMap((slug) => readData<ItemDetail[]>(`items/${slug}.json`));
const detailByName = new Map(allItemDetails.map((d) => [d.name, d]));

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
  const weaponByName = (name: string) => calc.weapons.find((w) => w.name === name);

  it('все классы оружия: основное, вторичное и ближний бой', () => {
    // Нижние границы, а не точные числа: после обновления игры оружия может стать больше.
    expect(calc.weapons.length).toBeGreaterThanOrEqual(500);
    expect(weaponByName('Braton Prime')).toBeTruthy();
    expect(calc.weapons.every((w) => w.trigger !== undefined)).toBe(true);
    for (const slot of ['primary', 'secondary', 'melee']) {
      expect(calc.weapons.some((w) => w.slot === slot)).toBe(true);
    }
    const types = new Set(calc.weapons.map((w) => w.type));
    for (const type of ['Rifle', 'Shotgun', 'Bow', 'Sniper', 'Launcher', 'Pistol', 'Dual Pistols', 'Throwing', 'Melee']) {
      expect(types.has(type)).toBe(true);
    }
    // Арчвинг и оружие стражей в калькулятор пока не входят.
    expect(calc.weapons.every((w) => ['primary', 'secondary', 'melee'].includes(w.slot))).toBe(true);
    const nikana = weaponByName('Nikana Prime');
    expect(nikana?.slot).toBe('melee');
    expect(nikana?.magazine).toBeNull();
    expect(nikana?.reload).toBeNull();
    expect(weaponByName('Hek')?.slot).toBe('primary');
    expect(weaponByName('Hek')?.modPool).toBe('shotgun');
    expect(weaponByName('Lex Prime')?.modPool).toBe('secondary');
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
    expect(mod('Galvanized Hell')?.conditional?.kind).toBe('multishotPerStack');
    expect(mod('Galvanized Savvy')?.conditional?.kind).toBe('damagePerStatusStack');
    expect(mod('Galvanized Diffusion')?.conditional?.kind).toBe('multishotPerStack');
    expect(mod('Galvanized Shot')?.conditional?.kind).toBe('damagePerStatusStack');
    expect(mod('Condition Overload')?.conditional?.kind).toBe('damagePerStatus');
    expect(mod('Galvanized Steel')?.conditional?.kind).toBe('critDamagePerStack');
    expect(calc.arcanes.map((a) => a.name).sort()).toEqual([
      'Conjunction Voltage',
      'Longbow Sharpshot',
      'Primary Blight',
      'Primary Deadhead',
      'Primary Dexterity',
      'Primary Frostbite',
      'Primary Merciless',
      'Secondary Deadhead',
      'Secondary Dexterity',
      'Secondary Merciless',
      'Shotgun Vendetta',
    ]);
  });

  it('моды и арканы подбираются под класс оружия', () => {
    const hek = weaponByName('Hek')!;
    const hekMods = modsForWeapon(calc.mods, hek);
    expect(hekMods.map((m) => m.name)).toContain('Point Blank');
    expect(hekMods.map((m) => m.name)).toContain("Hell's Chamber");
    expect(hekMods.map((m) => m.name)).toContain('Galvanized Hell');
    expect(hekMods.map((m) => m.name)).not.toContain('Serration');
    expect(hekMods.map((m) => m.name)).not.toContain('Hornet Strike');
    expect(hekMods.every((m) => isModCompatible(m, hek))).toBe(true);

    const lex = weaponByName('Lex Prime')!;
    const lexMods = modsForWeapon(calc.mods, lex).map((m) => m.name);
    expect(lexMods).toContain('Hornet Strike');
    expect(lexMods).toContain('Barrel Diffusion');
    expect(lexMods).toContain('Galvanized Diffusion');
    expect(lexMods).not.toContain('Serration');
    expect(lexMods).not.toContain('Point Blank');

    const nikana = weaponByName('Nikana Prime')!;
    const nikanaMods = modsForWeapon(calc.mods, nikana).map((m) => m.name);
    expect(nikanaMods).toContain('Pressure Point');
    expect(nikanaMods).toContain('Condition Overload');
    expect(nikanaMods).toContain('Galvanized Steel');
    expect(nikanaMods).not.toContain('Serration');
    expect(nikanaMods).not.toContain('Hornet Strike');

    // У каждого оружия есть хотя бы один совместимый мод — иначе им нельзя пользоваться в калькуляторе.
    const withoutMods = calc.weapons.filter((w) => modsForWeapon(calc.mods, w).length === 0).map((w) => w.name);
    expect(withoutMods).toEqual([]);

    expect(arcanesForWeapon(calc.arcanes, hek).map((a) => a.name)).toEqual(['Shotgun Vendetta']);
    expect(arcanesForWeapon(calc.arcanes, weaponByName('Dread')!).map((a) => a.name)).toEqual(['Longbow Sharpshot']);
    const lexArcanes = arcanesForWeapon(calc.arcanes, lex).map((a) => a.name);
    expect(lexArcanes).toContain('Conjunction Voltage');
    expect(lexArcanes).toContain('Secondary Merciless');
    expect(lexArcanes).not.toContain('Primary Merciless');
    expect(arcanesForWeapon(calc.arcanes, nikana)).toEqual([]);
    expect(arcanesForWeapon(calc.arcanes, weaponByName('Braton Prime')!).map((a) => a.name)).toContain('Primary Merciless');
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

describe('Прайм Хранилище', () => {
  it('состав согласован с группами и включает ключевые предметы', () => {
    expect(vault.items.length).toBeGreaterThanOrEqual(90);
    expect(vault.items.length).toBe(vault.groups.reduce((sum, g) => sum + g.count, 0));
    const names = new Set(vault.items.map((i) => i.name));
    for (const name of ['Atlas Prime', 'Hydroid Prime', 'Nami Skyla Prime', 'Deconstructor Prime', 'Kavasa Prime Kubrow Collar']) {
      expect(names.has(name), name).toBe(true);
    }
    // Бывшие в Хранилище (Prime Legends), основательские и не-Prime предметы сюда не входят.
    for (const name of ['Ash Prime', 'Carrier Prime', 'Sweeper Prime', 'Excalibur Prime', 'Lato Prime', 'Skana Prime', 'Braton Prime']) {
      expect(names.has(name), name).toBe(false);
    }
    expect([...new Set(vault.items.map((i) => i.cat))].sort()).toEqual([...vaultCategories].sort());
    expect(vault.groups.map((g) => g.label)).toEqual([
      'Варфреймы',
      'Основное оружие',
      'Вторичное оружие',
      'Ближний бой',
      'Компаньоны и стражи',
      'Арчвинг',
    ]);
    for (const item of vault.items) {
      expect(item.name).toBeTruthy();
      expect(item.nameRu).toBeTruthy();
      expect(item.type).toBeTruthy();
      expect(item.cat).toBeTruthy();
    }
  });

  it('ротация Возрождения — подмножество Хранилища; бывшие предметы размечены', () => {
    const names = new Set(vault.items.map((i) => i.name));
    expect(vault.resurgence.names.length).toBeGreaterThan(0);
    expect(vault.resurgence.names.every((n) => names.has(n))).toBe(true);
    const former = new Map(vault.formerly.map((f) => [f.name, f]));
    expect(former.get('Ash Prime')?.primeLegend).toBe(true);
    expect(former.get('Valkyr Prime')?.primeLegend).toBe(false);
    expect(former.get('Sweeper Prime')?.primeLegend).toBe(true);
    expect(former.has('Atlas Prime')).toBe(false);
    expect(former.has('Braton Prime')).toBe(false);
    for (const f of vault.formerly) {
      expect(detailByName.get(f.name)?.formerVaulted).toBe(true);
    }
  });

  it('флаги предметов: текущее Хранилище, Легенды Прайм и основательские', () => {
    for (const item of vault.items) {
      if (item.manual) continue;
      const detail = detailByName.get(item.name);
      expect(detail, item.name).toBeTruthy();
      expect(detail?.vaulted, item.name).toBe(true);
    }
    expect(detailByName.get('Atlas Prime')?.vaulted).toBe(true);
    expect(detailByName.get('Deconstructor Prime')?.vaulted).toBe(true);
    expect(detailByName.get('Ash Prime')?.vaulted).toBe(false);
    expect(detailByName.get('Ash Prime')?.formerVaulted).toBe(true);
    expect(detailByName.get('Ash Prime')?.primeLegend).toBe(true);
    expect(detailByName.get('Valkyr Prime')?.vaulted).toBe(false);
    expect(detailByName.get('Valkyr Prime')?.formerVaulted).toBe(true);
    expect(detailByName.get('Valkyr Prime')?.primeLegend).toBeFalsy();
    expect(detailByName.get('Sweeper Prime')?.vaulted).toBe(false);
    expect(detailByName.get('Sweeper Prime')?.formerVaulted).toBe(true);
    expect(detailByName.get('Sweeper Prime')?.primeLegend).toBe(true);
    expect(detailByName.get('Excalibur Prime')?.vaulted).toBe(false);
    expect(detailByName.get('Excalibur Prime')?.formerVaulted).toBeFalsy();
    expect(detailByName.get('Braton Prime')?.vaulted).toBeFalsy();
  });
});

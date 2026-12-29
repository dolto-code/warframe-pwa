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
    expect(meta.totalItems).toBeGreaterThanOrEqual(4255);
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

  it('рецепты компонентов раскрываются до ресурсов', () => {
    const ash = warframes.find((w) => w.name === 'Ash')!;
    expect(ash.recipe?.length).toBe(5);
    const rows = new Map((ash.recipe || []).map((r) => [r.name, r]));

    const chassis = rows.get('Каркас')!;
    expect(chassis.craft, 'у «Каркаса» должен быть рецепт').toBeTruthy();
    expect(chassis.craft?.credits).toBe(15000);
    expect(chassis.craft?.buildTime).toBe(43200);
    expect(Object.fromEntries(chassis.craft!.ingredients.map((i) => [i.name, i.count]))).toEqual({
      'Морфиды': 1,
      'Феррит': 1000,
      'Рубедо': 300,
    });

    const neuro = rows.get('Нейрооптика')!;
    expect(neuro.craft?.ingredients.map((i) => i.name)).toEqual(
      expect.arrayContaining(['Сплавы', 'Нейронные датчики', 'Полимеры', 'Рубедо']),
    );
    const systems = rows.get('Система')!;
    expect(systems.craft?.ingredients.some((i) => i.name === 'Модуль контроля' && i.count === 1)).toBe(true);

    // Основной чертёж и обычный ресурс не раскрываются: их рецепт не нужен для сборки.
    expect(rows.get('Чертеж')?.craft).toBeFalsy();
    expect(rows.get('Элемент питания Орокин')?.craft).toBeFalsy();
  });

  it('ресурсы из рецептов стали страницами Кодекса и получили источники добычи', () => {
    const resources = readData<ItemDetail[]>('items/resources.json');
    const byId = new Map(resources.map((r) => [r.id, r]));
    const indexById = new Map(index.map((i) => [i.id, i]));
    const baseResources: [string, string][] = [
      ['Morphics', '/Lotus/Types/Items/MiscItems/Morphic'],
      ['Ferrite', '/Lotus/Types/Items/MiscItems/Ferrite'],
      ['Rubedo', '/Lotus/Types/Items/MiscItems/Rubedo'],
      ['Orokin Cell', '/Lotus/Types/Items/MiscItems/OrokinCell'],
      ['Salvage', '/Lotus/Types/Items/MiscItems/Salvage'],
      ['Neural Sensors', '/Lotus/Types/Items/MiscItems/NeuralSensor'],
      ['Polymer Bundle', '/Lotus/Types/Items/MiscItems/PolymerBundle'],
      ['Control Module', '/Lotus/Types/Items/MiscItems/ControlModule'],
      ['Alloy Plate', '/Lotus/Types/Items/MiscItems/AlloyPlate'],
      ['Plastids', '/Lotus/Types/Items/MiscItems/Plastids'],
      ['Nano Spores', '/Lotus/Types/Items/MiscItems/Nanospores'],
      ['Circuits', '/Lotus/Types/Items/MiscItems/Circuits'],
      ['Cryotic', '/Lotus/Types/Items/MiscItems/Cryotic'],
      ['Gallium', '/Lotus/Types/Items/MiscItems/Gallium'],
      ['Argon Crystal', '/Lotus/Types/Items/MiscItems/ArgonCrystal'],
    ];
    expect(resources.length).toBeGreaterThanOrEqual(460);
    for (const [name, id] of baseResources) {
      const res = byId.get(id);
      expect(res, name).toBeTruthy();
      expect(res?.name).toBe(name);
      expect(res?.cat).toBe('resources');
      expect(indexById.get(id)?.cat).toBe('resources');
      expect(res?.drops.length, `${name}: должны быть источники добычи`).toBeGreaterThan(0);
      expect(res?.drops.some((d) => d.chance > 0 && d.chance <= 100), name).toBe(true);
    }

    // В рецепте Аша ресурсы ссылаются на свои страницы, а у компонентов (без страницы) id нет.
    const ash = warframes.find((w) => w.name === 'Ash')!;
    const chassis = ash.recipe!.find((r) => r.name === 'Каркас')!;
    expect(chassis.craft?.ingredients.map((i) => i.name)).toEqual(['Морфиды', 'Феррит', 'Рубедо']);
    for (const ing of chassis.craft!.ingredients) {
      expect(ing.id, ing.name).toBeTruthy();
      expect(byId.get(ing.id!), ing.name).toBeTruthy();
    }
    expect(chassis.id).toBeUndefined();
    expect(ash.recipe!.find((r) => r.name === 'Элемент питания Орокин')?.id).toBe('/Lotus/Types/Items/MiscItems/OrokinCell');

    // Крафтящиеся ингредиенты (оружие) тоже ведут на свою страницу.
    const akjagara = allItemDetails.find((i) => i.name === 'Akjagara')!;
    const akbolto = akjagara.recipe!.find((r) => r.name === 'Акболто')!;
    expect(akbolto.id).toBe('/Lotus/Weapons/Tenno/Akimbo/AkimboBolto');
    expect(indexById.has(akbolto.id!)).toBe(true);
  });

  it('вложенные рецепты корректны и поддерживают несколько уровней', () => {
    const akjagara = allItemDetails.find((i) => i.name === 'Akjagara')!;
    const bolto = akjagara.recipe
      ?.find((r) => r.name === 'Акболто')
      ?.craft?.ingredients.find((i) => i.name === 'Болто');
    expect(bolto?.craft?.ingredients.some((i) => i.name === 'Лато')).toBe(true);

    let itemsWithCraft = 0;
    let expandableRows = 0;
    const walk = (craft: NonNullable<ItemDetail['recipe']>[number]['craft'], depth = 0) => {
      expect(depth).toBeLessThanOrEqual(5);
      expect(craft!.ingredients.length).toBeGreaterThan(0);
      for (const ing of craft!.ingredients) {
        expect(ing.name).toBeTruthy();
        expect(ing.count).toBeGreaterThan(0);
        if (ing.craft) walk(ing.craft, depth + 1);
      }
    };
    for (const item of allItemDetails) {
      let has = false;
      for (const row of item.recipe || []) {
        if (!row.craft) continue;
        has = true;
        expandableRows++;
        walk(row.craft);
      }
      if (has) itemsWithCraft++;
    }
    expect(itemsWithCraft).toBeGreaterThanOrEqual(150);
    expect(expandableRows).toBeGreaterThanOrEqual(400);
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

  it('в данных есть картинки для Кодекса и полярности/дренаж для слотов модов', () => {
    const ash = index.find((i) => i.name === 'Ash');
    expect(ash?.image).toMatch(/^https:\/\/cdn\.warframestat\.us\/img\/Ash\.png$/);

    const braton = calc.weapons.find((w) => w.name === 'Braton Prime');
    const soma = calc.weapons.find((w) => w.name === 'Soma Prime');
    const boltor = calc.weapons.find((w) => w.name === 'Boltor');
    expect(braton?.polarities).toEqual([]);
    expect(braton?.exilusPolarity).toBe('naramon');
    expect(soma?.polarities).toEqual(['madurai', 'madurai']);
    expect(boltor?.polarities).toEqual(['vazarin']);
    expect(braton?.image).toMatch(/^https:\/\/cdn\.warframestat\.us\/img\//);

    const serration = calc.mods.find((m) => m.name === 'Serration')!;
    const splitChamber = calc.mods.find((m) => m.name === 'Split Chamber')!;
    expect(serration.polarity).toBe('madurai');
    expect(serration.maxDrain).toBe(14);
    expect(serration.image).toMatch(/^https:\/\/cdn\.warframestat\.us\/img\//);
    expect(splitChamber.maxDrain).toBe(15);
    // maxDrain — дренаж максимального ранга: базовый дренаж + число рангов.
    for (const mod of calc.mods) {
      expect(mod.maxDrain, mod.name).toBe((mod.drain ?? 0) + mod.maxRank);
    }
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

  it('оружейно-специфичные моды включены, совместимость проверяется отдельно', () => {
    for (const name of ['Higasa Serration', 'Gilded Truth', 'Deadly Sequence', 'Scattered Justice', 'Semi-Rifle Cannonade', 'Amalgam Javlok Magazine Warp']) {
      expect(mod(name), name).toBeTruthy();
    }
    expect(mod('Semi-Rifle Cannonade')?.locksFireRate).toBe(true);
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

  it('у каждого предмета Хранилища есть локальная картинка', () => {
    for (const item of vault.items) {
      expect(item.icon, item.name).toMatch(/^[A-Za-z0-9_-]+\.webp$/);
      const file = path.join(root, 'public', 'vault-icons', item.icon!);
      expect(fs.existsSync(file), file).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(500);
    }
    // Каваса раньше оставалась без изображения — теперь есть и внешняя, и локальная.
    const kavasa = vault.items.find((i) => i.name === 'Kavasa Prime Kubrow Collar');
    expect(kavasa?.image).toBeTruthy();
    expect(kavasa?.icon).toBe('KubrowCollarPrimeA.webp');
    expect(fs.statSync(path.join(root, 'public', 'data', 'vault.json')).size).toBeGreaterThan(1000);
  });
});

describe('источники получения предметов', () => {
  const acquisitionFile = path.join(root, 'scripts', 'data', 'acquisition.json');
  const acquisition = (
    JSON.parse(fs.readFileSync(acquisitionFile, 'utf8')) as {
      items: Record<string, { lines: string[]; source?: { label: string; url: string } }>;
    }
  ).items;
  const everyDetail = [
    ...allItemDetails,
    ...mods,
    ...arcanes,
    ...readData<ItemDetail[]>('items/resources.json'),
    ...readData<ItemDetail[]>('items/gear.json'),
  ];
  const everyByName = new Map(everyDetail.map((d) => [d.name, d]));
  const byName = (name: string) => everyByName.get(name);

  it('покрыты варфреймы, которые не выпадают из обычных миссий', () => {
    const noDrops = warframes.filter((w) => w.drops.length === 0);
    expect(noDrops.length).toBeGreaterThanOrEqual(14);
    for (const w of noDrops) {
      expect(w.acquisition?.lines.length, w.name).toBeGreaterThan(0);
    }
    expect(byName('Brysko')?.acquisition?.lines.join(' ')).toMatch(/Tau/);
    expect(byName('Brysko')?.acquisition?.lines.join(' ')).toMatch(/Форнакс/);
    expect(byName('Excalibur Umbra')?.acquisition?.lines.join(' ')).toMatch(/Жертва/);
    expect(byName('Kullervo')?.acquisition?.lines.join(' ')).toMatch(/Дувири/);
    expect(byName('Voidrig')?.acquisition?.lines.join(' ')).toMatch(/Сердце Деймоса/);
    expect(byName('Grendel')?.acquisition?.lines.join(' ')).toMatch(/Европ/);
  });

  it('квестовые и особые предметы получили понятное описание', () => {
    expect(byName('Skiajati')?.acquisition?.lines.join(' ')).toMatch(/Жертва/);
    expect(byName('Laika')?.acquisition?.lines.join(' ')).toMatch(/Бриско/);
    expect(byName('Arcane Transposition')?.acquisition?.lines.join(' ')).toMatch(/Форнакс/);
    expect(byName('Chimeric Distillate')?.acquisition?.lines.join(' ')).toMatch(/Форнакс/);
    expect(byName('Kinbound Hornet Strike')?.acquisition?.lines.join(' ')).toMatch(/Constellations/);
    expect(byName('Nunchasa')?.acquisition?.lines.join(' ')).toMatch(/Мелик/);
    expect(byName('Amprex')?.acquisition?.lines.join(' ')).toMatch(/Лаборатории/);
    expect(byName('Dex Sybaris')?.acquisition?.lines.join(' ')).toMatch(/годовщин/);
    expect(byName('Orion & Sirius')?.acquisition?.lines.join(' ')).toMatch(/Constellations/);
  });

  it('записи валидны: id существуют, строки и ссылки на месте', () => {
    const ids = new Set(index.map((i) => i.id));
    const entries = Object.entries(acquisition);
    expect(entries.length).toBeGreaterThanOrEqual(600);
    for (const [id, info] of entries) {
      expect(ids.has(id), id).toBe(true);
      expect(Array.isArray(info.lines), id).toBe(true);
      expect(info.lines.length, id).toBeGreaterThan(0);
      expect(info.lines.length, id).toBeLessThanOrEqual(4);
      for (const line of info.lines) {
        expect(typeof line).toBe('string');
        expect(line.trim().length, id).toBeGreaterThan(5);
        expect(line.length, id).toBeLessThanOrEqual(285);
      }
      if (info.source) {
        expect(info.source.label).toBeTruthy();
        expect(info.source.url).toMatch(/^https:\/\//);
      }
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildChangeFilters,
  changeDeltaLabel,
  changeDirectionGlyph,
  changeImageUrl,
  changeToneClass,
  comparisonFromHash,
  filterChangeItems,
  findComparison,
  formatChangeNow,
  formatPatchDate,
  formatStatValue,
} from '../src/lib/changes';
import type {
  PatchChangeBlock,
  PatchChangeItem,
  PatchChangesData,
  PatchComparison,
  PatchStatChange,
} from '../src/lib/types';

const root = process.cwd();
const data = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'patch-changes.json'), 'utf8')) as PatchChangesData;
const publicDir = path.join(root, 'public');

function comparison(id: string): PatchComparison {
  const found = data.comparisons.find((entry) => entry.id === id);
  if (!found) throw new Error(`Нет сравнения ${id}`);
  return found;
}

function block(comp: PatchComparison, id: string): PatchChangeBlock {
  const found = comp.blocks.find((entry) => entry.id === id);
  if (!found) throw new Error(`Нет блока ${id}`);
  return found;
}

function item(b: PatchChangeBlock, name: string): PatchChangeItem {
  const found = b.items.find((entry) => entry.name === name);
  if (!found) throw new Error(`Нет предмета ${name}`);
  return found;
}

function change(entry: PatchChangeItem, key: string): PatchStatChange {
  const found = entry.changes.find((entryChange) => entryChange.key === key);
  if (!found) throw new Error(`Нет изменения ${key} у ${entry.name}`);
  return found;
}

const IMG_DIR = path.join(publicDir, 'changes');

function expectLocalWebp(image: string) {
  expect(image.startsWith('changes/'), `${image} должен быть локальным путём`).toBe(true);
  expect(image.endsWith('.webp'), `${image} должен быть WebP`).toBe(true);
  const full = path.join(publicDir, image);
  expect(fs.existsSync(full), `нет файла ${full}`).toBe(true);
  expect(fs.statSync(full).size).toBeGreaterThan(500);
  const head = fs.readFileSync(full).subarray(0, 12);
  expect(head.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(head.subarray(8, 12).toString('ascii')).toBe('WEBP');
}

const update45 = comparison('update-45');
const hotfix = comparison('hotfix-45-0-5');
const ips = block(update45, 'ips-mods');
const primes = block(update45, 'prime-weapons');
const newWeapons = block(update45, 'new-weapons');
const newTauMods = block(update45, 'new-tau-mods');
const kuva = block(update45, 'kuva');
const prices = block(hotfix, 'prices');

describe('изменения патча: структура датасета', () => {
  it('два сравнения, корректные ссылки на патчи и уникальные id', () => {
    expect(data.defaultId).toBe('update-45');
    expect(data.comparisons.map((entry) => entry.id)).toEqual(['update-45', 'hotfix-45-0-5']);
    expect(data.source).toContain('Warframe');
    expect(data.sourceUrl).toMatch(/^https:\/\/www\.warframe\.com\//);
    expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false);
    expect(data.notes.length).toBeGreaterThanOrEqual(2);
    expect(data.notes.join(' ')).toMatch(/хотфикс/i);
    expect(findComparison(data, null)?.id).toBe('update-45');
    expect(findComparison(data, 'hotfix-45-0-5')?.id).toBe('hotfix-45-0-5');
    expect(findComparison(data, 'нет-такого')?.id).toBe('update-45');

    for (const comp of data.comparisons) {
      expect(comp.label.length).toBeGreaterThan(2);
      expect(comp.labelRu.length).toBeGreaterThan(2);
      expect(comp.tagline.length).toBeGreaterThan(2);
      expect(comp.headline.length).toBeGreaterThan(5);
      expect(comp.summary.length).toBeGreaterThan(20);
      expect(comp.counters.length).toBeGreaterThan(0);
      expect(comp.blocks.length).toBeGreaterThan(0);
      expect(comp.current.date >= comp.previous.date).toBe(true);
      for (const ref of [comp.current, comp.previous]) {
        expect(ref.name).toBeTruthy();
        expect(ref.nameRu).toBeTruthy();
        expect(ref.version).toBeTruthy();
        expect(ref.url).toMatch(/^https:\/\/www\.warframe\.com\/ru\/patch-notes\/pc\//);
        expect(['update', 'hotfix']).toContain(ref.kind);
        expect(Number.isNaN(Date.parse(ref.date))).toBe(false);
      }
      const blockIds = comp.blocks.map((entry) => entry.id);
      expect(new Set(blockIds).size).toBe(blockIds.length);
      for (const b of comp.blocks) {
        expect(['mods', 'weapons', 'values']).toContain(b.kind);
        expect(b.title.length).toBeGreaterThan(3);
        expect(b.icon).toBeTruthy();
        expect(b.items.length).toBeGreaterThan(0);
        const ids = b.items.map((entry) => entry.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const entry of b.items) {
          expect(entry.name).toBeTruthy();
          expect(entry.nameRu).toBeTruthy();
          expect(entry.category).toBeTruthy();
          expect(entry.changes.length).toBeGreaterThan(0);
          const keys = entry.changes.map((c) => c.key);
          expect(new Set(keys).size).toBe(keys.length);
          for (const c of entry.changes) {
            expect(c.label).toBeTruthy();
            expect(['up', 'down', 'new', 'removed', 'same']).toContain(c.direction);
            expect(['good', 'bad', 'neutral']).toContain(c.tone);
            expect(c.from !== undefined).toBe(true);
            expect(c.to !== undefined).toBe(true);
            if (entry.isNew) {
              expect(c.from).toBeNull();
              expect(c.direction).toBe('new');
              expect(c.tone).toBe('neutral');
            }
          }
        }
      }
    }
  });

  it('все картинки раздела лежат локально в WebP', () => {
    const images = new Set<string>();
    for (const comp of data.comparisons) {
      for (const b of comp.blocks) {
        for (const entry of b.items) {
          expectLocalWebp(entry.image);
          images.add(entry.image);
          if (entry.before) {
            expectLocalWebp(entry.before.image);
            images.add(entry.before.image);
          }
        }
      }
    }
    expect(images.size).toBeGreaterThanOrEqual(55);
    expect(fs.existsSync(IMG_DIR)).toBe(true);
    // В разделе не должно быть ссылок на внешние картинки.
    const raw = fs.readFileSync(path.join(root, 'public', 'data', 'patch-changes.json'), 'utf8');
    expect(raw).not.toMatch(/https?:\/\/[^"]+\.(?:png|jpe?g|webp)/i);
  });
});

describe('Update 45: Tau — переработка IPS-модов', () => {
  it('40 модов, группы 13 / 14 / 13 и 53 строки изменений', () => {
    expect(ips.kind).toBe('mods');
    expect(ips.filterable).toBe(true);
    expect(ips.legend).toBe(true);
    expect(ips.items).toHaveLength(40);
    expect(ips.items.reduce((sum, entry) => sum + entry.changes.length, 0)).toBe(53);
    const filters = buildChangeFilters(ips.items);
    expect(filters).toEqual([
      { key: 'all', label: 'Все', count: 40 },
      { key: 'impact', label: 'Удар', count: 13 },
      { key: 'puncture', label: 'Пронзание', count: 14 },
      { key: 'slash', label: 'Разрез', count: 13 },
    ]);
    expect(filterChangeItems(ips.items, 'all')).toHaveLength(40);
    expect(filterChangeItems(ips.items, 'puncture')).toHaveLength(14);
    expect(filterChangeItems(ips.items, 'puncture').every((entry) => entry.tagKey === 'puncture')).toBe(true);
    expect(filterChangeItems(ips.items, 'slash')).toHaveLength(13);
    for (const entry of ips.items) {
      expect(entry.isNew).toBeUndefined();
      expect(['impact', 'puncture', 'slash']).toContain(entry.tagKey);
      expect(['Удар', 'Пронзание', 'Разрез']).toContain(entry.tag);
      expect(entry.image).toMatch(/^changes\/mods\/[a-z0-9-]+\.webp$/);
      expect(entry.category.length).toBeGreaterThan(3);
      for (const c of entry.changes) {
        expect(c.tone, `${entry.name}: ${c.key}`).toBe('good');
        expect(['up', 'new']).toContain(c.direction);
        expect(typeof c.from === 'number' || c.from === null).toBe(true);
        expect(typeof c.to === 'number' || typeof c.to === 'string').toBe(true);
        expect(c.deltaText).toBeTruthy();
      }
    }
    expect(ips.note).toContain('Rivens');
    expect(ips.note).toContain('1,5');
  });

  it('точечно: Rupture, Crash Course, Saxum Spittle, Rending Strike, Amar’s Contempt, Primed Heavy Trauma', () => {
    const rupture = item(ips, 'Rupture');
    expect(rupture.nameRu).toBe('Разрыв');
    expect(rupture.changes).toHaveLength(1);
    expect(change(rupture, 'impact')).toMatchObject({ from: 90, to: 150, unit: '%', direction: 'up', tone: 'good', deltaText: '+60%' });

    const crash = item(ips, 'Crash Course');
    expect(change(crash, 'impact')).toMatchObject({ from: 120, to: 180, deltaText: '+60%' });
    expect(change(crash, 'damage')).toMatchObject({ from: null, to: 60, unit: '%', direction: 'new', tone: 'good', deltaText: 'новая' });

    const spittle = item(ips, 'Saxum Spittle');
    expect(spittle.changes).toHaveLength(1);
    expect(change(spittle, 'impact')).toMatchObject({ from: 90, to: 120, deltaText: '+30%' });

    const rending = item(ips, 'Rending Strike');
    expect(rending.changes).toHaveLength(2);
    expect(change(rending, 'puncture')).toMatchObject({ from: 80, to: 110, deltaText: '+30%' });
    expect(change(rending, 'slash')).toMatchObject({ from: 60, to: 90, deltaText: '+30%' });

    const amar = item(ips, "Amar's Contempt");
    expect(amar.changes).toHaveLength(1);
    expect(change(amar, 'slash')).toMatchObject({ from: 30, to: 60, deltaText: '+30%' });
    expect(amar.changes.some((c) => c.key === 'melee-damage')).toBe(false);

    const primed = item(ips, 'Primed Heavy Trauma');
    expect(change(primed, 'impact')).toMatchObject({ from: 165, to: 275, deltaText: '+110%' });

    const fanged = item(ips, 'Fanged Fusillade');
    expect(change(fanged, 'slash')).toMatchObject({ from: 120, to: 180, deltaText: '+60%' });
    expect(change(fanged, 'status-duration')).toMatchObject({ from: null, to: 45, unit: '%', direction: 'new', tone: 'good', deltaText: 'новая' });
  });

  it('опечатка патч-ноутов исправлена: Piercing Caliber, Breach Loader, Bore и Auger Strike повышают Puncture', () => {
    for (const name of ['Piercing Caliber', 'Breach Loader', 'Bore', 'Auger Strike']) {
      const entry = item(ips, name);
      expect(entry.changes.some((c) => c.key === 'impact'), `${name}: не должно быть Impact`).toBe(false);
      expect(change(entry, 'puncture'), `${name}: Puncture`).toMatchObject({
        from: 120,
        to: 180,
        unit: '%',
        direction: 'up',
        tone: 'good',
        deltaText: '+60%',
      });
      expect(change(entry, 'puncture-stacks'), `${name}: стаки`).toMatchObject({
        from: null,
        to: '+1',
        direction: 'new',
        tone: 'good',
        deltaText: 'новая',
      });
    }
    expect(ips.note).toContain('Piercing Caliber');
    expect(ips.note).toContain('Puncture');
  });
});

describe('Update 45: Tau — оружие и новые моды', () => {
  it('Kullervo Prime Access: Раута → Раута Прайм и Витрика → Витрика Прайм', () => {
    expect(primes.kind).toBe('weapons');
    expect(primes.items).toHaveLength(2);
    const rauta = item(primes, 'Rauta Prime');
    expect(rauta.nameRu).toBe('Раута Прайм');
    expect(rauta.before?.name).toBe('Rauta');
    expect(rauta.before?.nameRu).toBe('Раута');
    expect(rauta.before?.image).toBe('changes/weapons/rauta.webp');
    expect(rauta.image).toBe('changes/weapons/rauta-prime.webp');
    expect(rauta.category).toBe('Дробовик');
    expect(rauta.badge).toBe('Прайм');
    expect(rauta.badgeTone).toBe('gold');
    expect(rauta.isNew).toBeUndefined();
    expect(rauta.changes.map((c) => c.key)).toEqual(['crit-chance', 'status-chance', 'magazine', 'multishot', 'mastery-req']);
    expect(change(rauta, 'crit-chance')).toMatchObject({ from: 6, to: 10, unit: '%', direction: 'up', tone: 'good', deltaText: '+4%' });
    expect(change(rauta, 'status-chance')).toMatchObject({ from: 12, to: 30, unit: '%', tone: 'good', deltaText: '+18%' });
    expect(change(rauta, 'magazine')).toMatchObject({ from: 4, to: 8, tone: 'good', deltaText: '+4 (+100%)' });
    expect(change(rauta, 'multishot')).toMatchObject({ from: 8, to: 10, tone: 'good', deltaText: '+2 (+25%)' });
    expect(change(rauta, 'mastery-req')).toMatchObject({ from: 8, to: 14, direction: 'up', tone: 'bad', deltaText: '+6' });

    const vitrica = item(primes, 'Vitrica Prime');
    expect(vitrica.nameRu).toBe('Витрика Прайм');
    expect(vitrica.before?.name).toBe('Vitrica');
    expect(vitrica.before?.nameRu).toBe('Витрика');
    expect(vitrica.category).toBe('Меч');
    expect(change(vitrica, 'total-damage')).toMatchObject({ from: 333, to: 363, direction: 'up', tone: 'good', deltaText: '+30 (+9%)' });
    expect(change(vitrica, 'total-damage').detail).toContain('Удар +9');
    expect(change(vitrica, 'total-damage').detail).toContain('Пронзание +9');
    expect(change(vitrica, 'total-damage').detail).toContain('Разрез +12');
    expect(change(vitrica, 'crit-mult')).toMatchObject({ from: 2.3, to: 3, unit: '×', tone: 'good', deltaText: '+0,7 (+30%)' });
    expect(change(vitrica, 'status-chance')).toMatchObject({ from: 33, to: 43, deltaText: '+10%' });
    expect(change(vitrica, 'mastery-req')).toMatchObject({ from: 13, to: 17, tone: 'bad', deltaText: '+4' });
    // Неизменившиеся характеристики в карточку не попадают.
    expect(vitrica.changes.some((c) => c.key === 'crit-chance' || c.key === 'fire-rate')).toBe(false);
  });

  it('новое оружие Тау: Вондар, «Дождь и Свет», Даборму — с картинками и базовыми статами', () => {
    expect(newWeapons.kind).toBe('weapons');
    expect(newWeapons.items).toHaveLength(3);
    const vondar = item(newWeapons, 'Vondar');
    expect(vondar).toMatchObject({
      nameRu: 'Вондар',
      category: 'Дробовик',
      badge: 'Новое',
      badgeTone: 'new',
      isNew: true,
      image: 'changes/weapons/vondar.webp',
      meta: 'MR 14',
    });
    expect(change(vondar, 'total-damage')).toMatchObject({ from: null, to: 128, direction: 'new', tone: 'neutral' });
    expect(change(vondar, 'total-damage').detail).toBe('Удар 102,4 · Пронзание 25,6');
    expect(change(vondar, 'crit-chance')).toMatchObject({ to: 27, unit: '%' });
    expect(change(vondar, 'crit-mult')).toMatchObject({ to: 2.3, unit: '×' });
    expect(change(vondar, 'status-chance')).toMatchObject({ to: 11, unit: '%' });
    expect(change(vondar, 'fire-rate')).toMatchObject({ to: 1.33, unit: ' выстр./с' });
    expect(change(vondar, 'magazine')).toMatchObject({ to: 12 });
    expect(change(vondar, 'reload')).toMatchObject({ to: 2.5, unit: ' с' });
    expect(change(vondar, 'multishot')).toMatchObject({ to: 6 });

    const rain = item(newWeapons, 'Rain & Shine');
    expect(rain).toMatchObject({ nameRu: 'Дождь и Свет', category: 'Кулачное оружие', isNew: true, meta: 'MR 14' });
    expect(change(rain, 'total-damage')).toMatchObject({ to: 225 });
    expect(change(rain, 'total-damage').detail).toBe('Удар 157,5 · Разрез 67,5');
    expect(change(rain, 'crit-chance')).toMatchObject({ to: 27 });
    expect(change(rain, 'crit-mult')).toMatchObject({ to: 2.5 });
    expect(change(rain, 'status-chance')).toMatchObject({ to: 26 });
    expect(change(rain, 'fire-rate')).toMatchObject({ to: 1.12, unit: ' атак/с' });
    expect(rain.changes.some((c) => c.key === 'magazine' || c.key === 'reload' || c.key === 'multishot')).toBe(false);

    const dabormu = item(newWeapons, 'Dabormu');
    expect(dabormu).toMatchObject({ nameRu: 'Даборму', category: 'Тонфы', isNew: true, meta: 'MR 14' });
    expect(change(dabormu, 'total-damage')).toMatchObject({ to: 215 });
    expect(change(dabormu, 'total-damage').detail).toBe('Пронзание 53,75 · Разрез 161,25');
    expect(change(dabormu, 'crit-chance')).toMatchObject({ to: 18 });
    expect(change(dabormu, 'crit-mult')).toMatchObject({ to: 2.7 });
    expect(change(dabormu, 'status-chance')).toMatchObject({ to: 24 });
    expect(change(dabormu, 'fire-rate')).toMatchObject({ to: 1.17 });
  });

  it('новые моды Тау: 7 Sensate с +90% / +120% урона Тау', () => {
    expect(newTauMods.kind).toBe('mods');
    expect(newTauMods.items).toHaveLength(7);
    const expected: [string, string, number][] = [
      ['Sensate Rounds', 'Основное оружие', 90],
      ['Sensate Shell', 'Дробовик', 90],
      ['Sensate Shot', 'Пистолет', 90],
      ['Sensate Strike', 'Ближний бой', 90],
      ['Sensate Claws', 'Компаньон', 90],
      ['Sensate Edge', 'Арч-ближний бой', 120],
      ['Sensate Barrel', 'Арч-пушка', 120],
    ];
    for (const [name, category, value] of expected) {
      const entry = item(newTauMods, name);
      expect(entry, name).toMatchObject({ category, isNew: true, badge: 'Новое', badgeTone: 'new' });
      expect(entry.image).toMatch(/^changes\/mods\/[a-z0-9-]+\.webp$/);
      expect(entry.changes).toHaveLength(1);
      expect(change(entry, 'tau-damage')).toMatchObject({ from: null, to: value, unit: '%', direction: 'new', tone: 'neutral' });
    }
  });

  it('награды Кувы: диапазоны выросли и подсвечены зелёным', () => {
    expect(kuva.kind).toBe('values');
    expect(kuva.items).toHaveLength(1);
    const entry = kuva.items[0];
    expect(entry).toMatchObject({ name: 'Kuva', nameRu: 'Кува', category: 'Ресурс', image: 'changes/resources/kuva.webp' });
    expect(entry.changes.map((c) => [c.key, c.label, c.from, c.to, c.direction, c.tone])).toEqual([
      ['siphon', 'Сифон Кувы', '550–700', '1 100–1 400', 'up', 'good'],
      ['flood', 'Потоп Кувы', '1 100–1 400', '2 000–2 800', 'up', 'good'],
      ['survival', 'Выживание Кувы', '200', '500', 'up', 'good'],
    ]);
    for (const c of entry.changes) expect(changeDeltaLabel(c)).toBe('выше');
    expect(changeDirectionGlyph('up')).toBe('↑');
  });
});

describe('Хотфикс 45.0.5 + 5.1 — цены и стоимость', () => {
  it('сравнение с 45.0.4: свежий хотфикс, 3 позиции', () => {
    expect(hotfix.tagline).toBe('Свежий хотфикс');
    expect(hotfix.current).toMatchObject({
      name: 'Tau: Hotfix 45.0.5 + 5.1',
      nameRu: 'Тау: исправление 45.0.5 + 5.1',
      date: '2026-12-17',
      kind: 'hotfix',
    });
    expect(hotfix.previous).toMatchObject({
      name: 'Tau: Hotfix 45.0.4',
      nameRu: 'Тау: исправление 45.0.4',
      date: '2026-12-16',
      kind: 'hotfix',
    });
    expect(hotfix.current.url).toBe('https://www.warframe.com/ru/patch-notes/pc/45-0-5');
    expect(hotfix.previous.url).toBe('https://www.warframe.com/ru/patch-notes/pc/45-0-4');
    expect(prices.kind).toBe('values');
    expect(prices.items).toHaveLength(3);
    expect(prices.legend).toBe(true);
    expect(prices.legendMode).toBe('price');
    expect(ips.legendMode).toBeUndefined();
    expect(hotfix.counters).toHaveLength(2);
  });

  it('«Дождь и Свет» подешевел, «Вепрь Прайм» и «Клыки Прайм» подорожали в Дукатах', () => {
    const rain = item(prices, 'Rain & Shine Right Gauntlet Blueprint');
    expect(rain.nameRu).toBe('Чертёж правой перчатки «Дождь и Свет»');
    expect(rain.image).toBe('changes/weapons/rain-and-shine.webp');
    expect(rain.changes).toHaveLength(1);
    expect(change(rain, 'standing')).toMatchObject({
      label: 'Цена у Вьятана',
      from: 15000,
      to: 5000,
      unit: ' репутации',
      direction: 'down',
      tone: 'good',
    });
    expect(change(rain, 'standing').deltaText).toBe('−10\u00A0000');

    for (const [name, nameRu] of [
      ['Boar Prime Blueprint', 'Чертёж «Вепрь Прайм»'],
      ['Fang Prime Blueprint', 'Чертёж «Клыки Прайм»'],
    ] as const) {
      const entry = item(prices, name);
      expect(entry.nameRu).toBe(nameRu);
      expect(entry.changes).toHaveLength(1);
      expect(change(entry, 'ducats')).toMatchObject({
        label: 'Цена в Дукатах',
        from: 15,
        to: 25,
        unit: ' дуката',
        direction: 'up',
        tone: 'bad',
        deltaText: '+10',
      });
    }
    expect(item(prices, 'Boar Prime Blueprint').image).toBe('changes/weapons/boar-prime.webp');
    expect(item(prices, 'Fang Prime Blueprint').image).toBe('changes/weapons/fang-prime.webp');
    // Рост цены — красный, снижение — зелёный.
    expect(changeToneClass('good')).toBe('is-good');
    expect(changeToneClass('bad')).toBe('is-bad');
    expect(changeToneClass('neutral')).toBe('is-neutral');
  });
});

describe('изменения патча: вспомогательные функции', () => {
  it('значения и единицы форматируются по-русски', () => {
    expect(formatStatValue(150, '%')).toBe('150%');
    expect(formatStatValue(2.3, '×')).toBe('2,3×');
    expect(formatStatValue(1.33, ' выстр./с')).toBe('1,33 выстр./с');
    expect(formatStatValue(15000, ' репутации')).toBe('15\u00A0000 репутации');
    expect(formatStatValue(0, '%')).toBe('0%');
    expect(formatStatValue('550–700', '')).toBe('550–700');
    expect(formatStatValue(null, '%')).toBe('—');
    expect(formatStatValue(undefined, '')).toBe('—');
    expect(formatPatchDate('2026-12-09')).toBe('9 декабря 2026 г.');
    expect(formatPatchDate('2026-12-17')).toBe('17 декабря 2026 г.');
  });

  it('у добавленной характеристики ведущий «+», у базовых значений нового предмета — без него', () => {
    const added: PatchStatChange = {
      key: 'damage',
      label: 'Урон',
      from: null,
      to: 60,
      unit: '%',
      direction: 'new',
      tone: 'good',
    };
    expect(formatChangeNow(added)).toBe('+60%');
    expect(formatChangeNow({ ...added, key: 'tau-damage', to: 90, tone: 'neutral' }, true)).toBe('90%');
    expect(formatChangeNow({ ...added, key: 'impact', from: 90, to: 150, direction: 'up' })).toBe('150%');
    expect(formatChangeNow({ ...added, key: 'removed', to: null, direction: 'removed', tone: 'bad' })).toBe('—');
  });

  it('адреса картинок, hash сравнения и подписи', () => {
    expect(changeImageUrl('changes/mods/rupture.webp', './')).toBe('./changes/mods/rupture.webp');
    expect(changeImageUrl('changes/mods/rupture.webp', '/warframe-pwa/')).toBe('/warframe-pwa/changes/mods/rupture.webp');
    expect(changeImageUrl('https://example.com/a.webp')).toBe('https://example.com/a.webp');
    expect(comparisonFromHash('#/changes?c=hotfix-45-0-5')).toBe('hotfix-45-0-5');
    expect(comparisonFromHash('#/changes')).toBeNull();
    expect(comparisonFromHash('#/changes?foo=bar')).toBeNull();
    expect(comparisonFromHash('#/changes?c=<script>')).toBeNull();
    expect(changeDeltaLabel({ key: 'k', label: 'l', from: 1, to: 2, direction: 'up', tone: 'good' })).toBe('выше');
    expect(changeDeltaLabel({ key: 'k', label: 'l', from: 2, to: 1, direction: 'down', tone: 'bad' })).toBe('ниже');
    expect(changeDeltaLabel({ key: 'k', label: 'l', from: null, to: 1, direction: 'new', tone: 'good' })).toBe('новая');
    expect(changeDeltaLabel({ key: 'k', label: 'l', from: 1, to: null, direction: 'removed', tone: 'bad' })).toBe('убрано');
    expect(changeDirectionGlyph('down')).toBe('↓');
    expect(changeDirectionGlyph('new')).toBe('');
  });
});

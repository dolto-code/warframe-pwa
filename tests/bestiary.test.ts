import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BestiaryData, BestiaryEnemy, ItemDetail } from '../src/lib/types';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const bestiary = JSON.parse(fs.readFileSync(path.join(publicDir, 'data', 'bestiary.json'), 'utf8')) as BestiaryData;
const resources = JSON.parse(fs.readFileSync(path.join(publicDir, 'data', 'items', 'resources.json'), 'utf8')) as ItemDetail[];
const iconManifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'data', 'bestiary-icons.json'), 'utf8')) as Record<string, string>;
const byId = new Map(bestiary.enemies.map((enemy) => [enemy.id, enemy]));
const enemyByName = (name: string) => bestiary.enemies.find((enemy) => enemy.name === name) as BestiaryEnemy;
const resourceByName = (name: string) => resources.find((resource) => resource.name === name) as ItemDetail;

describe('бестиарий: состав и фракции', () => {
  it('997 врагов в 15 фракциях, без Eximus-версий и дублей id', () => {
    expect(bestiary.enemies).toHaveLength(997);
    expect(bestiary.total).toBe(997);
    expect(bestiary.factions).toHaveLength(15);
    expect(bestiary.factions.reduce((sum, faction) => sum + faction.count, 0)).toBe(997);
    expect(new Set(bestiary.enemies.map((enemy) => enemy.id)).size).toBe(997);
    expect(bestiary.enemies.every((enemy) => !/eximus/i.test(enemy.name))).toBe(true);
    expect(bestiary.enemies.every((enemy) => bestiary.factions.some((faction) => faction.id === enemy.faction))).toBe(true);
    expect(bestiary.factions.find((faction) => faction.id === 'grineer')?.count).toBe(269);
    expect(bestiary.factions.find((faction) => faction.id === 'corpus')?.count).toBe(343);
    expect(bestiary.factions.find((faction) => faction.id === 'neutral')?.label).toBe('Нейтральные');
  });

  it('ключевые враги: характеристики, моды и ресурсы', () => {
    const lancer = enemyByName('Lancer');
    expect(lancer).toMatchObject({ id: 'lancer', faction: 'grineer', health: 100, shield: 0, armor: 100 });
    expect(lancer.localIcon).toMatch(/^bestiary-icons\/[a-z0-9-]+\.webp$/);
    expect((lancer.modDrops || []).length).toBeGreaterThan(0);
    expect((lancer.modDrops || []).some((drop) => drop.name === 'Vitality')).toBe(true);

    const thumper = enemyByName('Tusk Thumper Doma');
    expect(thumper.faction).toBe('grineer');
    const maprico = thumper.resourceDrops.find((drop) => drop.name === 'Maprico');
    expect(maprico?.nameRu).toBe('Маприко');
    expect(maprico?.chance).toBe(50);
    expect(thumper.resourceDrops.length).toBeGreaterThan(20);

    // Врага нет в вики-таблице — он добавлен из WFCD с фракцией по type/пути.
    const ambulas = enemyByName('Ambulas');
    expect(ambulas).toMatchObject({ faction: 'corpus', health: 1100, shield: 500, armor: 150 });
    expect(ambulas.resourceDrops.some((drop) => drop.name === 'Orokin Cell')).toBe(true);

    // Tome-моды и чертежи не теряются.
    const vor = enemyByName('Corrupted Vor');
    expect((vor.modDrops || []).length).toBeGreaterThan(0);
    expect(byId.has('corrupted-vor')).toBe(true);
  });

  it('сводка и источники заполнены', () => {
    expect(bestiary.summary).toEqual({
      enemies: 997,
      factions: 15,
      enemiesWithResources: 287,
      resourcesWithEnemies: 68,
      resourcesTotal: 460,
    });
    expect(bestiary.sources.some((source) => /WARFRAME Wiki/.test(source.label))).toBe(true);
    expect(bestiary.sources.some((source) => /WFCD/.test(source.label))).toBe(true);
    expect(bestiary.notes.length).toBeGreaterThanOrEqual(4);
  });
});

describe('бестиарий: локальные иконки врагов', () => {
  it('у 950 изображений есть локальные WebP-файлы', () => {
    expect(Object.keys(iconManifest)).toHaveLength(950);
    for (const [image, rel] of Object.entries(iconManifest)) {
      expect(rel, image).toMatch(/^bestiary-icons\/[a-z0-9-]+\.webp$/);
      const full = path.join(publicDir, rel);
      expect(fs.existsSync(full), full).toBe(true);
      const size = fs.statSync(full).size;
      expect(size, full).toBeGreaterThan(300);
      expect(size, full).toBeLessThan(80_000);
      const head = fs.readFileSync(full).subarray(0, 12);
      expect(head.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(head.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
    expect(fs.readdirSync(path.join(publicDir, 'bestiary-icons')).filter((name) => name.endsWith('.webp'))).toHaveLength(950);
  });

  it('иконка назначена 987 врагам; у остальных есть буква-заглушка', () => {
    const withIcon = bestiary.enemies.filter((enemy) => enemy.localIcon);
    expect(withIcon).toHaveLength(987);
    for (const enemy of withIcon) expect(iconManifest[enemy.image || ''], enemy.name).toBe(enemy.localIcon);
    expect(bestiary.enemies.filter((enemy) => !enemy.localIcon)).toHaveLength(10);
  });
});

describe('бестиарий ↔ Кодекс: двусторонние ссылки на ресурсы', () => {
  it('в Кодексе у 68 ресурсов есть блок «Выпадает с врагов»', () => {
    const linked = resources.filter((resource) => resource.enemyDrops?.length);
    expect(linked).toHaveLength(68);
    expect(linked.reduce((sum, resource) => sum + (resource.enemyDrops?.length || 0), 0)).toBeGreaterThan(700);
    expect(resourceByName('Morphics').enemyDrops).toBeUndefined();
    const cell = resourceByName('Orokin Cell');
    expect(cell.enemyDrops?.length).toBe(58);
    expect(cell.enemyDrops?.some((ref) => ref.name === 'Corrupted Vor' && ref.chance === 50)).toBe(true);
    expect(cell.enemyDrops?.every((ref) => Boolean(ref.factionLabel))).toBe(true);
  });

  it('все ссылки ресурс → враг ведут на существующего моба с этим ресурсом', () => {
    for (const resource of resources) {
      for (const ref of resource.enemyDrops || []) {
        const enemy = byId.get(ref.id);
        expect(enemy, `${resource.name} → ${ref.id}`).toBeTruthy();
        expect(enemy?.resourceDrops.some((drop) => drop.id === resource.id), `${resource.name} → ${ref.name}`).toBe(true);
      }
    }
  });

  it('все ресурсы из карточек врагов существуют в Кодексе и имеют обратную ссылку', () => {
    const resourceById = new Map(resources.map((resource) => [resource.id, resource]));
    let links = 0;
    for (const enemy of bestiary.enemies) {
      for (const drop of enemy.resourceDrops) {
        const resource = resourceById.get(drop.id);
        expect(resource, `${enemy.name} → ${drop.name}`).toBeTruthy();
        expect(resource?.enemyDrops?.some((ref) => ref.id === enemy.id), `${enemy.name} → ${drop.name}`).toBe(true);
        links += 1;
      }
    }
    expect(links).toBeGreaterThan(700);
  });
});

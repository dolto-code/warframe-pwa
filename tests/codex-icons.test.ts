import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SearchIndexItem } from '../src/lib/types';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'data', 'codex-icons.json'), 'utf8')) as Record<string, string>;
const index = JSON.parse(fs.readFileSync(path.join(publicDir, 'data', 'search-index.json'), 'utf8')).items as SearchIndexItem[];
const resources = index.filter((item) => item.cat === 'resources');

describe('локальные иконки ресурсов Кодекса', () => {
  it('у всех 460 ресурсов есть локальная WebP-миниатюра', () => {
    expect(resources).toHaveLength(460);
    expect(Object.keys(manifest)).toHaveLength(460);
    for (const item of resources) {
      expect(item.localIcon, `${item.name}: нет localIcon`).toBeTruthy();
      expect(item.localIcon).toBe(manifest[item.id]);
    }
    expect(resources.filter((item) => item.localIcon).length).toBe(460);
  });

  it('файлы миниатюр существуют, это WebP и они лёгкие', () => {
    let total = 0;
    for (const [id, rel] of Object.entries(manifest)) {
      expect(rel, id).toMatch(/^codex-icons\/resources\/[a-z0-9-]+\.webp$/);
      const full = path.join(publicDir, rel);
      expect(fs.existsSync(full), full).toBe(true);
      const size = fs.statSync(full).size;
      expect(size).toBeGreaterThan(300);
      expect(size).toBeLessThan(60_000);
      total += size;
      const head = fs.readFileSync(full).subarray(0, 12);
      expect(head.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(head.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
    // 460 иконок должны занимать порядка 1–3 МБ, а не десятки.
    expect(total).toBeGreaterThan(300_000);
    expect(total).toBeLessThan(4_000_000);
    expect(fs.readdirSync(path.join(publicDir, 'codex-icons', 'resources')).filter((f) => f.endsWith('.webp'))).toHaveLength(460);
  });

  it('локальные иконки не назначены предметам других разделов', () => {
    const otherWithIcon = index.filter((item) => item.cat !== 'resources' && item.localIcon);
    expect(otherWithIcon).toEqual([]);
  });
});

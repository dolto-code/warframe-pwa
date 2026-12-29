/**
 * Запасной источник картинок предметов.
 *
 * Основные изображения отдаёт cdn.warframestat.us; при его недоступности или
 * ограничении запросов пробуем тот же файл из репозитория WFCD/warframe-items
 * на GitHub (raw). Если не загрузился и он — компоненты показывают буквенный
 * fallback, поэтому интерфейс остаётся читаемым.
 */
const CDN_IMG = 'https://cdn.warframestat.us/img/';
const RAW_IMG = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/';

/** Локальный файл из public/ → URL с учётом base сборки (./ для GitHub Pages). */
export function publicImageUrl(file: string | null | undefined, base = import.meta.env.BASE_URL || './'): string | null {
  if (!file) return null;
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(file) || file.startsWith('data:')) return file;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${file.replace(/^\.?\//, '')}`;
}

export function imageFallbackUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith(CDN_IMG)) return RAW_IMG + url.slice(CDN_IMG.length);
  return null;
}

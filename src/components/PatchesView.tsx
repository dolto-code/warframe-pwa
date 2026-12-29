import { useEffect, useState } from 'preact/hooks';
import type { PatchNotesData } from '../lib/types';
import { loadPatchNotes } from '../lib/data';
import { formatDate } from '../lib/format';
import { Icon } from './Icon';

const PROVIDER_LABELS: Record<string, string> = {
  'google-free': 'Google Translate (публичный endpoint)',
  'google-cloud': 'Google Cloud Translation',
  deepl: 'DeepL',
};

export function PatchesView() {
  const [data, setData] = useState<PatchNotesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState<Record<string, boolean>>({});

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const notes = await loadPatchNotes();
      setData(notes);
      setExpanded((prev) => prev || notes.notes[0]?.id || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить новости');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div class="view news-view">
        <div class="view-head"><div><h1>Новости</h1><p class="view-sub">Обновления, хотфиксы и события Warframe на русском</p></div></div>
        <div class="skeleton-line" />
        {[0, 1, 2, 3].map((i) => <div class="skeleton-card" key={i} />)}
        <div class="loading-line"><span class="spinner" /> Загружаем заметки…</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div class="view news-view">
        <div class="view-head"><div><h1>Новости</h1><p class="view-sub">Обновления, хотфиксы и события Warframe на русском</p></div></div>
        <div class="state-panel error-panel">
          <Icon name="warning" size={28} />
        <h3>Не удалось загрузить новости</h3>
          <p>{error || 'Неизвестная ошибка'}</p>
          <button class="btn btn-primary" type="button" onClick={() => void load()}><Icon name="refresh" size={16} /> Повторить</button>
        </div>
      </div>
    );
  }

  return (
    <div class="view news-view">
      <div class="view-head">
        <div>
          <h1>Новости</h1>
          <p class="view-sub">Обновления, хотфиксы и события Warframe на русском. Перевод машинный; оригинал всегда доступен.</p>
        </div>
        <div class="head-actions">
          <span class="updated-at">Сборка: {formatDate(data.generatedAt)}</span>
        </div>
      </div>

      <div class="notice notice-muted">
        <Icon name="tip" size={16} />
        <span>
          Источник: {data.source} · перевод: {PROVIDER_LABELS[data.provider] || data.provider}. Термины и имена собственные могут переводиться неточно —
          для точных формулировок открывай оригинал.
        </span>
      </div>

      {data.notes.length === 0 ? (
        <div class="state-panel"><Icon name="news" size={28} /><h3>Пока нет заметок</h3><p>Данные появятся после следующей сборки.</p></div>
      ) : (
        <div class="patch-list">
          {data.notes.map((note) => {
            const open = expanded === note.id;
            const original = Boolean(showOriginal[note.id]);
            return (
              <article class={`patch-card ${open ? 'open' : ''}`} key={note.id}>
                <button
                  type="button"
                  class="patch-head"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? null : note.id)}
                >
                  <div class="patch-head-main">
                    <div class="patch-meta">
                      <span class={`badge ${note.type === 'Hotfix' ? 'badge-muted' : 'badge-gold'}`}>{note.typeRu}</span>
                      <span class="muted small">{formatDate(note.date)}</span>
                    </div>
                    <h2>{note.titleRu}</h2>
                    {note.titleRu !== note.name ? <div class="latin-name">{note.name}</div> : null}
                  </div>
                  <Icon name="chevronDown" size={20} class={open ? 'rotated' : ''} />
                </button>
                {open ? (
                  <div class="patch-body">
                    {!note.translated ? (
                      <div class="notice notice-warn"><Icon name="warning" size={14} /><span>Для этой заметки перевод недоступен — показан оригинальный текст.</span></div>
                    ) : null}
                    {note.sections.map((section) => (
                      <section class="patch-section" key={section.key}>
                        <h3>{section.label}</h3>
                        <div class="patch-text">{original || !section.ru ? section.en : section.ru}</div>
                        {section.truncated ? (
                          <p class="muted small">Текст сокращён для перевода; полная версия — в оригинале.</p>
                        ) : null}
                      </section>
                    ))}
                    <div class="patch-actions">
                      <button
                        type="button"
                        class="btn btn-ghost btn-small"
                        onClick={() => setShowOriginal((prev) => ({ ...prev, [note.id]: !prev[note.id] }))}
                      >
                        {original ? 'Показать перевод' : 'Показать оригинал (EN)'}
                      </button>
                      <a class="btn btn-ghost btn-small" href={note.url} target="_blank" rel="noopener noreferrer">
                        Оригинал на форуме <Icon name="external" size={14} />
                      </a>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <p class="foot-note">
        Новости собираются на этапе сборки из <a href="https://www.npmjs.com/package/@wfcd/patchlogs" target="_blank" rel="noopener noreferrer">@wfcd/patchlogs</a> (MIT),
        перевод выполняется там же и кладётся в статический JSON — ключи переводчика не попадают в браузер.
      </p>
    </div>
  );
}

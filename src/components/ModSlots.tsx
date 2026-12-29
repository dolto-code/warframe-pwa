import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CapacityResult, SlotCapacity } from '../lib/calc/capacity';
import { modDrain, MOD_SLOT_COUNT } from '../lib/calc/capacity';
import { summarizeEffects } from '../lib/calc/engine';
import type { ModSlots } from '../lib/calc/layout';
import { filledSlotCount, swapSlots } from '../lib/calc/layout';
import { fmtNum } from '../lib/format';
import { imageFallbackUrl } from '../lib/images';
import { normalizeText } from '../lib/search';
import type { CalcMod } from '../lib/types';
import { Icon } from './Icon';

/* ------------------------------------------------------------------------- */
/* Полярности                                                                */
/* ------------------------------------------------------------------------- */

/**
 * Глифы полярностей. Контуры повторяют игровые символы Warframe
 * (Madurai V, Vazarin D, Naramon –, Zenurik, Unairu R, Penjaga Y, Umbra U)
 * по изображениям из Warframe Wiki (Polarity); заливка — currentColor,
 * чтобы иконки подчинялись тёмно-золотой теме.
 */
interface PolarityGlyph {
  viewBox: string;
  paths: string[];
  transform?: string;
  evenodd?: boolean;
}

const POLARITY_RU: Record<string, string> = {
  madurai: 'Мадурай',
  vazarin: 'Вазарин',
  naramon: 'Нарамон',
  zenurik: 'Зенурик',
  unairu: 'Унайру',
  penjaga: 'Пенджага',
  umbra: 'Умбра',
  aura: 'Аура',
  universal: 'Универсальная',
  omni: 'Омни',
};

const POLARITY_GLYPHS: Record<string, PolarityGlyph> = {
  madurai: {
    viewBox: '0 0 50 50',
    evenodd: true,
    paths: [
      'm 10.59322,45.127118 0.635593,-29.449152 c 0,0 -2.3305077,-2.542373 -5.5084737,-4.025424 C 13.559322,8.2627119 19.915254,4.8728813 19.915254,4.8728813 l 0.211865,18.6440677 c 8.68644,-6.991526 16.313559,-13.9830507 16.313559,-13.9830507 5.932204,-1.2711865 9.322034,5.2966097 9.322034,5.2966097 0,0 -26.483051,7.415255 -35.169492,30.29661 z',
    ],
  },
  naramon: {
    viewBox: '0 0 50 50',
    evenodd: true,
    paths: [
      'm 10.242086,35.426443 c 0,0 -2.7932962,-7.44879 -6.8901312,-15.642458 l 20.6703922,-0.558659 15.828677,-0.18622 0.744879,-5.027933 3.165736,7.63501 3.351955,6.89013 -22.346368,0.186219 -12.849162,-0.186219 z',
    ],
  },
  vazarin: {
    viewBox: '0 0 50 50',
    paths: [
      'M 37.640856,5.1003873 C 36.765017,5.2841879 37.028695,6.7637876 35.901504,6.308675 26.719831,6.602264 17.523026,6.6025768 8.3526715,7.15241 7.5312902,7.0176536 6.7787941,7.9655835 7.6243876,8.5229078 11.40461,11.59298 15.425424,14.356797 18.925202,17.760941 c 7.318042,6.861254 13.4384,15.241864 16.215076,24.977241 0.705891,1.031852 1.741461,-0.291445 2.158368,-0.93601 C 41.62747,35.649636 43.195017,27.881506 42.40768,20.465226 41.853131,15.267761 40.540519,10.085642 38.225966,5.3904595 38.100324,5.1997821 37.878597,5.0560634 37.640856,5.1003873 Z m 0.525938,11.8751657 c 0.841342,4.226753 -0.293565,8.723053 -2.760444,12.237653 -3.277079,-3.736753 -6.494106,-7.526665 -9.656797,-11.35585 4.074873,-0.432813 8.315945,-0.644555 12.417241,-0.881803 z',
      'M 7.0101176,7.2193778 C 6.5475877,7.255502 6.3929253,7.8639901 6.7369076,8.1492846 7.0042471,8.5658337 7.745735,8.3471082 7.6887024,7.8401981 7.6791581,7.5065169 7.3290564,7.2277311 7.0101176,7.2193778 Z',
    ],
  },
  zenurik: {
    viewBox: '0 0 50 50',
    evenodd: true,
    transform: 'translate(2.9033123,12.232624)',
    paths: [
      'M -0.29103557,0.1444304 C 1.5711614,5.451692 6.9715343,9.8278559 6.9715343,9.8278559 12.092577,3.8688249 30.621441,6.7552299 30.621441,6.7552299 c 0,0 -6.517691,-8.7523273 -30.91247657,-6.6107995 z',
      'm 11.440807,14.297129 c 1.955307,4.841713 7.91434,9.869646 7.91434,9.869646 8.752327,-6.517691 24.487895,-2.048417 24.487895,-2.048417 0,0 -9.217877,-10.800743 -32.402235,-7.821229 z',
    ],
  },
  unairu: {
    viewBox: '0 0 50 50',
    evenodd: true,
    paths: [
      'm 45.24285,24.981603 c -23.070858,-2.696593 -31.010828,0.299621 -31.010828,0.299621 -3.895079,1.947541 -1.94754,13.632779 -1.94754,13.632779 0.125247,4.420632 -3.3480364,1.041886 -3.5954584,0.299622 C 0.14981062,22.43482 12.883725,12.54731 12.883725,12.54731 18.276914,7.3039335 31.759881,7.0043121 31.759881,7.0043121 c 1.198486,2.3969718 -1.498107,4.9437549 -1.498107,4.9437549 -9.438078,4.044891 -5.393187,6.741484 -5.393187,6.741484 16.179561,3.295838 20.374263,6.292052 20.374263,6.292052 z',
    ],
  },
  penjaga: {
    viewBox: '0 0 50 50',
    evenodd: true,
    paths: [
      'm 30.528858,39.849889 c 0,0 -7.44879,2.793296 -15.642457,6.890131 L 14.327742,26.069628 14.141522,10.240951 9.1135894,9.4960727 l 7.6350086,-3.165736 6.89013,-3.351955 0.186219,22.3463673 -0.186219,12.849162 z',
      'm 30.167597,31.564245 0,-0.558659 0.18622,-10.893855 11.080074,-4.748603 0.27933,11.824953 z',
    ],
  },
  umbra: {
    viewBox: '0 0 52 52',
    paths: [
      'M47.9,1.2c-5.2,1.9-9.3,6.9-9.3,6.9l0,0c2.1,2.2,3.4,5,3.4,8c0,5.9-4.9,10.9-11.5,12.5c0,0,0,0,0,0l0,0 C27.6,26.1,27.9,18,27.9,18c0-1.5-0.7-3.1-1.9-3.1s-1.9,1.6-1.9,3.1c0,0,0.3,8.2-2.6,10.7C14.9,27,10,22.1,10,16.1 c0-3,1.3-5.8,3.4-8c0,0-4.5-5.2-9.4-7C8.6,5.5,7.4,10,6.9,12s-1.7,5-1.3,8.2c0,0,0,0,0-0.1c0,0,0,0,0,0.1c0,7.2,5.7,13.4,13.7,15.6 c0,0.7,0,1.5,0,2.4c0,2.1,0.9,3.7,2.2,4.7v3.3c0,2.5,2,4.6,4.4,4.6s4.4-2.1,4.4-4.6v-3.3c1.4-1,2.2-2.6,2.2-4.7c0-0.9,0-1.7,0-2.4 c8-2.2,13.7-8.4,13.7-15.6c0.4-3.2-0.8-6.3-1.3-8.2S43.4,5.5,47.9,1.2z M28.4,45.2c0,1.6-1.1,3-2.4,3s-2.4-1.3-2.4-3v-5.9 c0-1.6,1.1-3,2.4-3s2.4,1.3,2.4,3V45.2z',
    ],
  },
};

function polarityKey(polarity: string | null | undefined): string {
  return polarity ? String(polarity).trim().toLowerCase() : '';
}

/** Человекочитаемое название полярности для подсказок и бейджей Forma. */
export function polarityName(polarity: string | null | undefined): string {
  const key = polarityKey(polarity);
  if (!key) return 'нет полярности';
  const ru = POLARITY_RU[key];
  if (ru) return ru;
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/**
 * SVG-иконка полярности. null — пунктирный пустой слот, неизвестное значение —
 * нейтральный ромб (например, «aura» в данных оружия).
 */
export function PolarityIcon({ polarity, size = 14 }: { polarity: string | null | undefined; size?: number }) {
  const key = polarityKey(polarity);
  const glyph = key ? POLARITY_GLYPHS[key] : undefined;
  if (!glyph) {
    return (
      <svg
        class={`pol-icon ${key ? `pol-${key}` : 'pol-none'}`}
        width={size}
        height={size}
        viewBox="0 0 50 50"
        aria-hidden="true"
        focusable="false"
      >
        {key ? (
          <path d="M25 6 44 25 25 44 6 25Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" />
        ) : (
          <circle cx="25" cy="25" r="13" fill="none" stroke="currentColor" stroke-width="3.5" stroke-dasharray="5 5" />
        )}
      </svg>
    );
  }
  return (
    <svg
      class={`pol-icon pol-${key}`}
      width={size}
      height={size}
      viewBox={glyph.viewBox}
      aria-hidden="true"
      focusable="false"
    >
      <g transform={glyph.transform} fill="currentColor" fill-rule={glyph.evenodd ? 'evenodd' : undefined}>
        {glyph.paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** Звёздочка-маркер Forma (поляризации). */
export function FormaIcon({ size = 12 }: { size?: number }) {
  return (
    <svg class="forma-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 1.6 14.8 8.1 21.6 9.3 16.5 14 17.9 21.1 12 17.4 6.1 21.1 7.5 14 2.4 9.3 9.2 8.1Z"
        fill="currentColor"
      />
    </svg>
  );
}

function PlusGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function MoveGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3" />
    </svg>
  );
}

/* ------------------------------------------------------------------------- */
/* Картинки модов                                                            */
/* ------------------------------------------------------------------------- */

/** Картинка мода с fallback-буквой, если URL пуст или изображение не загрузилось. */
function ModArtwork({
  mod,
  imgClass,
  fallbackClass,
}: {
  mod: CalcMod;
  imgClass: string;
  fallbackClass: string;
}) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    setStage(0);
  }, [mod.id]);
  const initial = (mod.nameRu || mod.name || '?').trim().charAt(0).toUpperCase() || '?';
  const fallbackSrc = imageFallbackUrl(mod.image);
  const src = stage === 0 ? mod.image : stage === 1 ? fallbackSrc : null;
  if (src) {
    return (
      <img
        class={imgClass}
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setStage((value) => value + 1)}
      />
    );
  }
  return (
    <span class={fallbackClass} aria-hidden="true">
      {initial}
    </span>
  );
}

type ModFilter = 'all' | 'dps' | 'status' | 'conditional';

/** Строки неучтённых эффектов, которые реально могут влиять на урон/статус. */
function combatUnmodeled(mod: CalcMod): string[] {
  if (!mod.modeled || !mod.unmodeled?.length) return [];
  return mod.unmodeled.filter((line) =>
    /(damage|critical|status|weak point|headshot|convert|explode|explosion|on kill|on hit|on reload|when aiming|chance to|per stack|combo|heavy attack|finisher|slam|tennokai|multishot|fire rate)/i.test(
      line,
    ),
  );
}

/** Влияет ли мод на статус/DoT или на пул типов статуса (стихии/IPS). */
function statusRelevant(mod: CalcMod): boolean {
  const e = mod.effects;
  return Boolean(
    e.statusChance ||
      e.statusDuration ||
      e.statusDamage ||
      e.forcedSlashOnCrit ||
      e.forcedSlashFromImpact ||
      (e.statusStacks && Object.keys(e.statusStacks).length > 0) ||
      mod.conditional?.kind === 'statusChancePerStack' ||
      (e.element && Object.keys(e.element).length > 0) ||
      (e.physical && Object.keys(e.physical).length > 0),
  );
}

function EffectChips({ mod, isMelee }: { mod: CalcMod; isMelee: boolean }) {
  const summary = summarizeEffects(mod.effects, isMelee);
  const partial = combatUnmodeled(mod);
  return (
    <span class="mod-effect-summary">
      {summary ? <span>{summary}</span> : !mod.modeled ? <span>эффект не учитывается</span> : null}
      {mod.locksFireRate ? (
        <span class="chip" title="Cannonade фиксирует скорострельность на базовой: моды скорости стрельбы не действуют">
          фиксирует скорострельность
        </span>
      ) : null}
      {mod.conditional ? <span class="chip chip-cond">условный</span> : null}
      {!mod.modeled ? <span class="chip chip-storm">только вместимость</span> : null}
      {mod.modeled && partial.length > 0 ? (
        <span class="chip chip-danger" title={`Не учтено в расчёте: ${partial.join('; ')}`}>
          часть эффектов не учтена
        </span>
      ) : null}
    </span>
  );
}

/* ------------------------------------------------------------------------- */
/* Сетка слотов 2 × 4                                                        */
/* ------------------------------------------------------------------------- */

interface ModSlotCardProps {
  index: number;
  mod: CalcMod | null;
  info: SlotCapacity | undefined;
  dragging: boolean;
  dropTarget: boolean;
  onOpen: (index: number) => void;
  onRemove: (index: number) => void;
  onDragStart: (index: number, e: DragEvent) => void;
  onDragOver: (index: number, e: DragEvent) => void;
  onDrop: (index: number, e: DragEvent) => void;
  onDragEnd: () => void;
}

function ModSlotCard({
  index,
  mod,
  info,
  dragging,
  dropTarget,
  onOpen,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: ModSlotCardProps) {
  const hasMod = Boolean(mod);
  const slotPolarity = info?.effectivePolarity ?? null;
  const inherent = info?.inherentPolarity ?? null;
  const modPolarity = info?.modPolarity ?? null;
  const forma = info?.forma ?? false;
  const state = info?.state ?? 'empty';
  const matched = Boolean(hasMod && info?.matched);
  const mismatch = Boolean(hasMod && state === 'mismatched' && !forma);
  const finalDrain = info?.finalDrain ?? 0;
  const currentDrain = info?.currentDrain ?? finalDrain;

  const tooltip: string[] = [];
  if (mod) {
    tooltip.push(`Слот ${index + 1}: ${mod.nameRu}${mod.nameRu !== mod.name ? ` (${mod.name})` : ''}`);
    tooltip.push(`Полярность слота: ${polarityName(inherent)}${forma ? ` → ${polarityName(modPolarity)} (Forma)` : ''}`);
    tooltip.push(`Полярность мода: ${polarityName(modPolarity)}`);
    tooltip.push(
      forma
        ? `Дренаж: ${currentDrain} → ${finalDrain} после Forma`
        : `Дренаж: ${finalDrain} на максимальном ранге`,
    );
    if (state === 'matched') tooltip.push('Совпадение полярностей: стоимость −50% (округление вверх)');
    if (state === 'mismatched' && !forma) tooltip.push('Несовпадение полярностей: стоимость +25% (округление)');
    if (state === 'unpolarized') tooltip.push('В слоте нет полярности: полная стоимость; Forma уменьшит её вдвое');
    if (state === 'neutral') tooltip.push('У мода нет полярности: поляризация слота ничего не изменит');
    tooltip.push('Нажмите, чтобы заменить мод. Перетаскивайте, чтобы поменять слоты.');
  } else {
    tooltip.push(`Слот ${index + 1}: пусто`);
    tooltip.push(inherent ? `Врождённая полярность слота: ${polarityName(inherent)}` : 'Врождённой полярности нет');
    tooltip.push('Нажмите, чтобы выбрать мод');
  }
  const title = tooltip.join(' · ');
  const ariaLabel = mod
    ? `Слот ${index + 1}: ${mod.nameRu}, дренаж ${finalDrain}. Заменить мод`
    : `Слот ${index + 1}: пусто${inherent ? `, полярность ${polarityName(inherent)}` : ''}. Выбрать мод`;

  return (
    <div
      class={[
        'mod-slot',
        hasMod ? 'is-filled' : 'is-empty',
        forma ? 'is-forma' : '',
        mismatch ? 'is-mismatch' : '',
        matched ? 'is-matched' : '',
        dragging ? 'is-dragging' : '',
        dropTarget ? 'is-drop-target' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      draggable={hasMod}
      onDragStart={(e) => {
        if (!mod) {
          e.preventDefault();
          return;
        }
        onDragStart(index, e);
      }}
      onDragOver={(e) => onDragOver(index, e)}
      onDrop={(e) => onDrop(index, e)}
      onDragEnd={onDragEnd}
    >
      <button
        type="button"
        class="mod-slot-main"
        draggable={hasMod}
        onClick={() => onOpen(index)}
        title={title}
        aria-label={ariaLabel}
      >
        <span class="mod-slot-art">
          {mod ? (
            <ModArtwork mod={mod} imgClass="mod-slot-img" fallbackClass="mod-slot-fallback" />
          ) : (
            <span class="mod-slot-plus" aria-hidden="true">
              <PlusGlyph size={20} />
            </span>
          )}
          <span class="mod-slot-top">
            <span
              class={[
                'pol-chip',
                'slot-pol',
                forma ? 'is-forma' : '',
                inherent || forma ? '' : 'is-none',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <PolarityIcon polarity={slotPolarity} size={11} />
            </span>
            {modPolarity ? (
              <span class={['pol-chip', 'mod-pol', matched ? 'is-good' : '', mismatch ? 'is-bad' : ''].filter(Boolean).join(' ')}>
                <PolarityIcon polarity={modPolarity} size={11} />
              </span>
            ) : null}
          </span>
          {mod ? (
            <span
              class={[
                'mod-drain',
                forma ? 'is-forma' : '',
                matched ? 'is-good' : '',
                mismatch ? 'is-bad' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-hidden="true"
            >
              {fmtNum(finalDrain, 0)}
            </span>
          ) : null}
          {forma ? (
            <span class="slot-forma-pill" aria-hidden="true">
              <FormaIcon size={9} /> <span class="slot-forma-text">Forma</span>
            </span>
          ) : null}
        </span>
        <span class="mod-slot-name">{mod ? mod.nameRu : 'Пусто'}</span>
      </button>
      {mod ? (
        <button
          type="button"
          class="mod-slot-remove"
          aria-label={`Убрать ${mod.nameRu} из слота ${index + 1}`}
          title="Убрать мод из слота"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(index);
          }}
        >
          <Icon name="close" size={12} />
        </button>
      ) : null}
    </div>
  );
}

export interface ModSlotGridProps {
  slots: ModSlots;
  modsById: Map<string, CalcMod>;
  capacity: CapacityResult;
  onOpenSlot: (index: number) => void;
  onSlotsChange: (next: ModSlots) => void;
}

/**
 * Игровая панель модов: 2 ряда × 4 слота. Клик открывает выбор мода,
 * drag&drop меняет слоты местами (в пустой слот — переносит), крестик убирает мод.
 */
export function ModSlotGrid({ slots, modsById, capacity, onOpenSlot, onSlotsChange }: ModSlotGridProps) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);

  const endDrag = () => {
    setDragFrom(null);
    setDropTarget(null);
  };

  const handleDragStart = (index: number, e: DragEvent) => {
    setDragFrom(index);
    setDropTarget(null);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(index));
    }
  };
  const handleDragOver = (index: number, e: DragEvent) => {
    if (dragFrom == null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (dropTarget !== index) setDropTarget(index);
  };
  const handleDrop = (index: number, e: DragEvent) => {
    if (dragFrom == null) return;
    e.preventDefault();
    if (dragFrom !== index) onSlotsChange(swapSlots(slots, dragFrom, index));
    endDrag();
  };
  const handleRemove = (index: number) => {
    const next = [...slots];
    next[index] = null;
    onSlotsChange(next);
  };

  return (
    <div class={`mod-grid ${dragFrom != null ? 'is-dragging' : ''}`} role="group" aria-label="Слоты модов: 2 ряда по 4">
      {Array.from({ length: MOD_SLOT_COUNT }, (_, index) => {
        const id = slots[index] ?? null;
        const mod = id ? modsById.get(id) ?? null : null;
        return (
          <ModSlotCard
            key={index}
            index={index}
            mod={mod}
            info={capacity.slots[index]}
            dragging={dragFrom === index}
            dropTarget={dropTarget === index && dragFrom !== index}
            onOpen={onOpenSlot}
            onRemove={handleRemove}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onDragEnd={endDrag}
          />
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Вместимость и Forma                                                       */
/* ------------------------------------------------------------------------- */

/** Панель «Вместимость X / Y», бар заполнения, минимальное число Forma и слоты под поляризацию. */
export function CapacityPanel({ capacity }: { capacity: CapacityResult }) {
  const { fits, deficit, needsCatalyst, catalyst, capacity: max, finalTotal, currentTotal, formaCount, spare } = capacity;
  const over = !fits;
  const percent = max > 0 ? Math.min(100, (finalTotal / max) * 100) : 0;
  const targets = capacity.slots.filter((slot) => slot.forma);

  let warning = '';
  if (over) {
    if (needsCatalyst) {
      warning = `Не хватает ${fmtNum(deficit, 0)} ед. вместимости. Включите Орокин-катализатор — с ним доступно 60 ед., и билд поместится.`;
    } else if (catalyst) {
      warning = `Не хватает ${fmtNum(deficit, 0)} ед. даже после всех поляризаций. Уберите или замените моды на более дешёвые.`;
    } else {
      warning = `Не хватает ${fmtNum(deficit, 0)} ед. даже с Орокин-катализатором (60 ед.). Уберите или замените моды.`;
    }
  }

  return (
    <div
      class={['capacity-panel', over ? 'is-over' : spare === 0 ? 'is-tight' : 'is-ok', needsCatalyst ? 'needs-catalyst' : ''].filter(Boolean).join(' ')}
      role="group"
      aria-label="Вместимость модов и Forma"
    >
      <div class="capacity-head">
        <span
          class="capacity-title"
          title="Мод в совпадающем слоте: ceil(дренаж / 2); в несовпадающем: дренаж + round(дренаж × 0.25); пустой слот или мод без полярности: полный дренаж."
        >
          Вместимость
        </span>
        <span class="capacity-value">
          <b>{fmtNum(finalTotal, 0)}</b> <span class="capacity-slash">/</span> {fmtNum(max, 0)}
        </span>
      </div>
      <div
        class="capacity-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(finalTotal, max)}
        aria-label={`Занято ${fmtNum(finalTotal, 0)} из ${fmtNum(max, 0)} единиц вместимости`}
      >
        <span class={`capacity-bar-fill ${over ? 'is-over' : ''}`} style={{ width: `${percent}%` }} />
      </div>
      <div class="capacity-forma">
        {formaCount > 0 ? (
          <>
            <span class="forma-chip">
              <FormaIcon size={11} /> Forma: <b>{formaCount}</b>
            </span>
            <span class="forma-targets">
              {targets.map((slot) => (
                <span class="forma-target" key={slot.index}>
                  Слот {slot.index + 1} → {polarityName(slot.modPolarity)}
                </span>
              ))}
            </span>
          </>
        ) : (
          <span class="forma-chip is-none">Forma не нужна</span>
        )}
      </div>
      {over ? (
        <div class="capacity-warning" role="status">
          <Icon name="warning" size={14} />
          <span>{warning}</span>
        </div>
      ) : formaCount > 0 ? (
        <div class="capacity-note">
          До Forma: {fmtNum(currentTotal, 0)} → после: {fmtNum(finalTotal, 0)}. Свободно {fmtNum(spare, 0)} ед.
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Выбор мода для слота                                                      */
/* ------------------------------------------------------------------------- */

export interface ModPickerProps {
  buildKey: 'A' | 'B';
  slotIndex: number;
  slots: ModSlots;
  /** Текущая (врождённая) полярность слота — для подсказки в заголовке. */
  slotPolarity: string | null;
  /** Совместимые с оружием моды. */
  mods: CalcMod[];
  modsById: Map<string, CalcMod>;
  weaponName: string;
  isMelee: boolean;
  onPlace: (modId: string) => void;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * Модальное окно выбора мода для конкретного слота: поиск RU/EN, только
 * совместимые моды. Мод из другого слота можно переместить сюда (обмен),
 * текущий мод слота — убрать.
 */
export function ModPicker({
  buildKey,
  slotIndex,
  slots,
  slotPolarity,
  mods,
  modsById,
  weaponName,
  isMelee,
  onPlace,
  onRemove,
  onClose,
}: ModPickerProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ModFilter>('all');
  const currentId = slots[slotIndex] ?? null;
  const currentMod = currentId ? modsById.get(currentId) ?? null : null;

  const placedAt = useMemo(() => {
    const map = new Map<string, number>();
    slots.forEach((id, index) => {
      if (id) map.set(id, index);
    });
    return map;
  }, [slots]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const filterCounts = useMemo(
    () => ({
      all: mods.length,
      dps: mods.filter((m) => m.modeled).length,
      status: mods.filter(statusRelevant).length,
      conditional: mods.filter((m) => m.conditional).length,
    }),
    [mods],
  );

  const list = useMemo(() => {
    const q = normalizeText(query);
    return mods
      .filter((m) => {
        if (filter === 'dps' && !m.modeled) return false;
        if (filter === 'status' && !statusRelevant(m)) return false;
        if (filter === 'conditional' && !m.conditional) return false;
        if (!q) return true;
        const hay = normalizeText(`${m.nameRu} ${m.name}`);
        return q.split(' ').filter(Boolean).every((token) => hay.includes(token));
      })
      .slice()
      .sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru') || a.name.localeCompare(b.name, 'en'));
  }, [mods, query, filter]);

  const filled = filledSlotCount(slots);

  return (
    <div class="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        class="modal modal-picker mod-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mod-picker-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="modal-head">
          <div class="modal-heading">
            <h2 id="mod-picker-title">Слот {slotIndex + 1} · билд {buildKey}</h2>
            <div class="muted small">
              Полярность слота: <b>{polarityName(slotPolarity)}</b>.{' '}
              {currentMod ? `Сейчас стоит ${currentMod.nameRu}.` : 'Слот пуст.'} Показаны совместимые с «{weaponName}» моды
              максимального ранга. Моды без влияния на DPS помечены и учитываются во вместимости и Forma.
            </div>
          </div>
          <button class="icon-btn" type="button" onClick={onClose} aria-label="Закрыть выбор мода">
            <Icon name="close" size={20} />
          </button>
        </div>
        <div class="modal-body">
          <div class="search-box compact">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
              placeholder="Поиск мода на русском или английском…"
              aria-label="Поиск мода"
              autoComplete="off"
              spellcheck={false}
            />
          </div>
          <div class="filter-chips mod-picker-filters" role="tablist" aria-label="Фильтр модов">
            {(
              [
                { key: 'all', label: 'Все', count: filterCounts.all },
                { key: 'dps', label: 'Влияют на DPS', count: filterCounts.dps },
                { key: 'status', label: 'Статус', count: filterCounts.status },
                { key: 'conditional', label: 'Условные', count: filterCounts.conditional },
              ] as { key: ModFilter; label: string; count: number }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={filter === opt.key}
                class={`chip-btn mod-picker-filter ${filter === opt.key ? 'active' : ''}`}
                onClick={() => setFilter(opt.key)}
              >
                {opt.label}
                <span class="mod-picker-filter-count">{opt.count}</span>
              </button>
            ))}
          </div>
          <div class="mod-picker-tools">
            <span class="muted small">
              Занято слотов: {filled}/{MOD_SLOT_COUNT}. Мод из другого слота можно переместить сюда — слоты поменяются местами.
            </span>
            {currentMod ? (
              <button type="button" class="btn btn-ghost btn-small" onClick={onRemove}>
                <Icon name="trash" size={14} /> Убрать из слота
              </button>
            ) : null}
          </div>
          {list.length === 0 ? (
            <p class="muted mod-picker-empty">Ничего не найдено. Попробуйте русское или английское название мода.</p>
          ) : (
            <ul class="mod-pick-list">
              {list.map((mod) => {
                const at = placedAt.get(mod.id);
                const isCurrent = at === slotIndex;
                const isElsewhere = at != null && !isCurrent;
                const action = isCurrent ? 'Здесь' : isElsewhere ? `Из слота ${(at as number) + 1}` : 'Выбрать';
                const actionTitle = isCurrent
                  ? 'Мод уже стоит в этом слоте'
                  : isElsewhere
                    ? `Переместить из слота ${(at as number) + 1} (слоты поменяются местами)`
                    : 'Поставить мод в этот слот';
                return (
                  <li key={mod.id}>
                    <button
                      type="button"
                      class={['mod-pick-item', isCurrent ? 'is-current' : '', isElsewhere ? 'is-elsewhere' : ''].filter(Boolean).join(' ')}
                      onClick={() => {
                        if (isCurrent) {
                          onClose();
                          return;
                        }
                        onPlace(mod.id);
                      }}
                      aria-label={`${mod.nameRu}${isCurrent ? ' — уже в этом слоте' : isElsewhere ? ` — переместить из слота ${(at as number) + 1}` : ' — выбрать'}`}
                    >
                      <span class="mod-pick-art">
                        <ModArtwork mod={mod} imgClass="mod-pick-img" fallbackClass="mod-pick-fallback" />
                      </span>
                      <span class="mod-pick-main">
                        <span class="mod-pick-name">{mod.nameRu}</span>
                        <span class="mod-pick-latin">{mod.name}</span>
                        <EffectChips mod={mod} isMelee={isMelee} />
                      </span>
                      <span class="mod-pick-side">
                        <span class="mod-pick-drain" title={`Дренаж на максимальном ранге: ${fmtNum(modDrain(mod), 0)}`}>
                          {mod.polarity ? (
                            <span class="pol-chip mod-pol">
                              <PolarityIcon polarity={mod.polarity} size={11} />
                            </span>
                          ) : (
                            <span class="pol-chip slot-pol is-none">
                              <PolarityIcon polarity={null} size={11} />
                            </span>
                          )}
                          <b>{fmtNum(modDrain(mod), 0)}</b>
                        </span>
                        <span class={`mod-pick-action ${isCurrent ? 'is-current' : isElsewhere ? 'is-elsewhere' : 'is-free'}`} title={actionTitle}>
                          {isCurrent ? <Icon name="check" size={13} /> : isElsewhere ? <MoveGlyph size={13} /> : <PlusGlyph size={13} />}
                          {action}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

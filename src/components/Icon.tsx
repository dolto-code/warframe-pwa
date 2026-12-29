interface IconProps {
  name: string;
  size?: number;
  class?: string;
  title?: string;
}

const PATHS: Record<string, string> = {
  activity:
    'M22 12h-4l-3 9L9 3l-3 9H2',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35',
  tag: 'M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82ZM7 7h.01',
  calculator:
    'M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm2 4h10v3H7V6Zm0 6h2v2H7v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2ZM7 16h2v2H7v-2Zm4 0h2v4h-2v-4Zm4 0h2v2h-2v-2Z',
  news:
    'M4 3h16v18H4V3Zm3 4h10v2H7V7Zm0 4h10v2H7v-2Zm0 4h7v2H7v-2Z',
  refresh:
    'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  close: 'M18 6 6 18M6 6l12 12',
  external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  warning:
    'M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z',
  wifiOff:
    'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.75a10 10 0 0 1 5-2.6M2 8.8a15 15 0 0 1 4.2-2.6M13.5 5.4A15 15 0 0 1 22 8.8M1 1l22 22',
  check: 'M20 6 9 17l-5-5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',
  tip: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V18h6v-1.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z',
  chevronDown: 'm6 9 6 6 6-6',
  chevronRight: 'm9 18 6-6-6-6',
  arrowLeft: 'M19 12H5m7-7-7 7 7 7',
  copy: 'M8 8h12v12H8V8Zm-4-4h12v4M4 8v8',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6m5 4v6m4-6v6',
  card: 'M2 5h20v14H2V5Zm0 4h20',
  orb: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-6a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  vault: 'M3 4h18v5H3V4Zm2 5v11h14V9M9 13h6',
  changes: 'M4 7h15m0 0-3.5-3.5M19 7l-3.5 3.5M20 17H5m0 0 3.5-3.5M5 17l3.5 3.5',
  mod: 'M12 2 3 7l9 5 9-5-9-5ZM3 12l9 5 9-5M3 17l9 5 9-5',
  weapon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v4m0 4v4M4 12h4m8 0h4',
  price: 'M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82ZM7 7h.01',
  resource: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-6a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  beast:
    'M12 2a8 8 0 0 0-8 8c0 3 1.8 5.1 4 6.4V20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-3.6c2.2-1.3 4-3.4 4-6.4a8 8 0 0 0-8-8ZM9 11a1.5 1.5 0 1 0 0 .01M15 11a1.5 1.5 0 1 0 0 .01M10 17v2m4-2v2',
  arrowRight: 'M5 12h14m-7-7 7 7-7 7',
};

export function Icon({ name, size = 20, class: className = '', title }: IconProps) {
  const d = PATHS[name] || PATHS.orb;
  return (
    <svg
      class={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <path d={d} />
    </svg>
  );
}

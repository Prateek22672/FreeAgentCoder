const PATHS = {
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6M3 10h18M9 20v-6h6v6',
  home: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  people: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M16 4a4 4 0 010 7M18 14a7 7 0 014 7',
  wallet: 'M4 6h14v3M4 6v13h16v-10H4zM16 14h.01',
  bell: 'M6 10a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7zM10 21h4',
  check: 'M4 12l5 5L20 6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  tag: 'M3 12l9-9h8v8l-9 9zM15.5 8.5h.01',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  box: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
  invoice: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  share: 'M4 20l1.5-4.5A8 8 0 1112 20a8 8 0 01-3.6-.9z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  close: 'M6 6l12 12M18 6L6 18',
  out: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
};

/** A small line icon from the desk's own set: no icon package, no emoji. */
export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.list} />
    </svg>
  );
}

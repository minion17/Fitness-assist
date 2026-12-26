// Line icons in the tab bar's style (24 px grid, 1.8 stroke, round caps) for cards and rows instead of emoji.
const PATHS = {
  sunrise: 'M2 17h20M6 21h12M6 17a6 6 0 0 1 12 0M12 8V3m-3 3 3-3 3 3M3 9l2 2m14 0 2-2',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20.8 14a9 9 0 0 1-10.9-11 9.1 9.1 0 1 0 10.9 11ZM18 3v5m-2.5-2.5h5',
  apple: 'M12 8C3 3 1 13 7 20c2 2 3 0 5 0s3 2 5 0C23 13 21 3 12 8Zm0 0c0-3-1-4-3-5m4 2q0-3 5-3-1 4-5 3Z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  exit: 'M10 4H4v16h6M10 12h11M17 8l4 4-4 4',
  plus: 'M12 5v14M5 12h14',
  tick: 'M5 12.5 9.5 17 19 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  drop: 'M12 3C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-12zM8 15a4 4 0 0 0 4 4',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M10 14v6',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  progress: 'M4 20V11M10 20V5M16 20v-6M3 20h18',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  kettlebell: 'M8 9V7a4 4 0 0 1 8 0v2M12 8a7 7 0 0 0-7 7v2a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4v-2a7 7 0 0 0-7-7z',
  dumbbell: 'M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11',
  check: 'M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM8.5 12.5l2.5 2.5 4.5-5',
  share: 'M12 15V3M8 7l4-4 4 4M5 11v9h14v-9',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4',
  scale: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 9.5a5 5 0 0 1 7 0M12 12l1.5-2.5',
  utensils: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7v3h3',
  cookbook: 'M12 5.5C9.3 3.5 6.4 3.4 3 4.5v15c3.4-1.1 6.3-1 9 1 2.7-2 5.6-2.1 9-1v-15c-3.4-1.1-6.3-1-9 1v15M6 8.5h3M6 12h3M15.5 8v3a2 2 0 0 0 4 0V8M17.5 8v8',
  book: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 12h.01',
  leaf: 'M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7',
  repeat: 'M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.8 6.7 19.6l1.1-5.8L3.5 9.7l5.9-.8z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  close: 'M6 6l12 12M18 6 6 18',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  shuffle: 'M4 7h3.5c4 0 5 10 9 10H20M17 14l3 3-3 3M4 17h3.5c1.4 0 2.4-.8 3.2-2M13.3 9c.8-1.2 1.8-2 3.2-2H20M17 4l3 3-3 3',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4zM4 7l11-3v3M16 13.5h.01',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6zM12 15v2',
  unlock: 'M7 11V8a5 5 0 0 1 9.5-2M6 11h12v9H6zM12 15v2',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z',
  fullscreen: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  flag: 'M5 21V4M5 5h12l-2 4 2 4H5',
  flame: 'M12 21c3.5 0 6-2.4 6-5.800 0-2.800-1.800-4.400-3-6-.4 1.600-1.200 2.400-2 2.800.4-3.200-.8-6-3.500-8C9.500 6.600 6 9 6 15.200 6 18.600 8.500 21 12 21z',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
  )
}

// Tab bar: each icon is an outline plus a solid "fill" shape under it that lights up on the current tab (styled in index.css).
const NAV = {
  home: { line: 'M4 10.3 12 4l8 6.3v8.2a2 2 0 0 1-2 2h-3.2v-5.2a1 1 0 0 0-1-1h-3.6a1 1 0 0 0-1 1v5.2H6a2 2 0 0 1-2-2z',
    fill: 'M4 10.3 12 4l8 6.3v8.2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z' },
  food: { line: 'M3.5 11.5h17a8.5 8.5 0 0 1-8.5 8.5h0a8.5 8.5 0 0 1-8.5-8.5zM9 8c0-1.2 1.2-1.6 1.2-2.8M13.5 8c0-1.2 1.2-1.6 1.2-2.8',
    fill: 'M3.5 11.5h17a8.5 8.5 0 0 1-8.5 8.5h0a8.5 8.5 0 0 1-8.5-8.5z' },
  workouts: { line: 'M4.75 7.75a1.75 1.75 0 0 1 3.5 0v8.5a1.75 1.75 0 0 1-3.5 0zM15.75 7.75a1.75 1.75 0 0 1 3.5 0v8.5a1.75 1.75 0 0 1-3.5 0zM8.25 12h7.5M2 10.25v3.5M22 10.25v3.5',
    fill: 'M4.75 7.75a1.75 1.75 0 0 1 3.5 0v8.5a1.75 1.75 0 0 1-3.5 0zM15.75 7.75a1.75 1.75 0 0 1 3.5 0v8.5a1.75 1.75 0 0 1-3.5 0z' },
  progress: { line: 'M4 15.5a1.5 1.5 0 0 1 3 0V20H4zM10.5 10.5a1.5 1.5 0 0 1 3 0V20h-3zM17 5.5a1.5 1.5 0 0 1 3 0V20h-3zM3 20h18',
    fill: 'M4 15.5a1.5 1.5 0 0 1 3 0V20H4zM10.5 10.5a1.5 1.5 0 0 1 3 0V20h-3zM17 5.5a1.5 1.5 0 0 1 3 0V20h-3z' },
  profile: { line: 'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM4.5 20c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5',
    fill: 'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM4.5 20c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5z' },
} as const

export function NavIcon({ tab }: { tab: keyof typeof NAV }) {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" aria-hidden="true">
      <path className="nav-fill" d={NAV[tab].fill} /><path d={NAV[tab].line} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

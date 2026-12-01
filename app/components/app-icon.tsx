export type IconName =
  | 'home'
  | 'diary'
  | 'goals'
  | 'archive'
  | 'sun'
  | 'moon'
  | 'chevron'
  | 'plus'
  | 'arrow'
  | 'dots'
  | 'search'
  | 'clock'
  | 'fire'
  | 'dumbbell'
  | 'run'
  | 'apple'
  | 'heart'
  | 'sparkle'
  | 'check'
  | 'close';

const iconPaths: Record<IconName, string> = {
  home: 'M3 10.8 12 3l9 7.8v9.1a1.1 1.1 0 0 1-1.1 1.1h-5.3v-6.2h-5.2V21H4.1A1.1 1.1 0 0 1 3 19.9z',
  diary: 'M5 3.5h14A1.5 1.5 0 0 1 20.5 5v14a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5ZM7.5 8h9m-9 4h9m-9 4h5',
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm0-1 6-6',
  archive: 'M4 4.5h16v4H4zm1 4h14v11H5zm4 3h6m-6 3h6',
  sun: 'M12 3v2m0 14v2M5.64 5.64l1.42 1.42m9.88 9.88 1.42 1.42M3 12h2m14 0h2M5.64 18.36l1.42-1.42m9.88-9.88 1.42-1.42M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  moon: 'M20.2 15.1A8.4 8.4 0 0 1 8.9 3.8 8.5 8.5 0 1 0 20.2 15Z',
  chevron: 'm7 10 5 5 5-5',
  plus: 'M12 5v14m-7-7h14',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'm20 20-4.5-4.5m2-5.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  fire: 'M12 22c4.4 0 7-2.9 7-6.7 0-2.6-1.4-4.8-4.5-7.3.2 2-1 3.2-2.2 3.6C12.8 7.7 11 4.7 8.4 2 8.4 6 7 8.7 5.1 11.1 3.8 12.7 3 14.2 3 16c0 3.6 3 6 7 6m2-5c0-1.5-.7-2.6-2-3.8-.1 1.1-.5 1.8-1.1 2.4-.7.7-1.1 1.3-1.1 2.2a2.1 2.1 0 0 0 4.2-.8Z',
  dumbbell: 'm6.5 6.5 11 11m-13-7 5-5m6 13 5-5M4 4l4 4m8 8 4 4m-15-9-2 2m16-9 2 2',
  run: 'M13 5.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM5 11l4-3 3 1 2 3 4 1m-9-4-1 5-4 3m9-7-2 5 3 5m-6-8 4 1',
  apple: 'M12 8c-3-4-7-1-7 4 0 5 3 9 7 9s7-4 7-9c0-5-4-8-7-4Zm0 0c-.5-3 1-5 4-6-1 3-2.5 4.5-4 6Z',
  heart: 'M20.8 8.8c0 5.4-8.8 11-8.8 11s-8.8-5.6-8.8-11A4.8 4.8 0 0 1 12 6.2a4.8 4.8 0 0 1 8.8 2.6Z',
  sparkle: 'm12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Zm7 12 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M18 6 6 18',
};

export function Icon({
  name,
  size = 20,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

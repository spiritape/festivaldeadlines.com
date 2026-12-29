/** The app's symbols, drawn in line on a 24 by 24 grid. */
const DRAWN = {
  sliders: 'M3 7h9m6 0h3M3 17h3m6 0h9M15 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM9 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  gear: 'M12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6ZM10.3 3h3.4l.5 2.5 1.9 1.1 2.4-.9 1.7 3-1.9 1.6v2.2l1.9 1.7-1.7 2.9-2.4-.8-1.9 1.1-.5 2.6h-3.4l-.5-2.6L7.9 16.3l-2.4.8-1.7-2.9 1.9-1.7v-2.2L3.8 8.7l1.7-3 2.4.9 1.9-1.1Z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20.5 20.5',
  clear: 'm8.5 8.5 7 7m0-7-7 7M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  flip: 'm8 9.5 4-4 4 4M8 14.5l4 4 4-4',
  back: 'M14.5 5 7.5 12l7 7',
  on: 'm9 5 7 7-7 7',
  submit: 'M21 3 10 14M21 3l-6.5 18L10 14 3 9.5Z',
  about: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5.5M12 7.5h.01',
  mail: 'M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.5ZM3.5 7l8.5 6 8.5-6',
  lock: 'M6.5 10.5h11A1.5 1.5 0 0 1 19 12v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5ZM8 10.5V7.5a4 4 0 0 1 8 0v3',
};

/** The filters' icons, on a 20 by 20 grid. */
const CHIPS = {
  short: 'M10 5.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM10 8.5v3l2 1.4M8 2.5h4', // a stopwatch
  feature: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM10 6.2h.01M13.8 10h.01M10 13.8h.01M6.2 10h.01M10 10h.01', // a reel
  documentary: 'M4.5 5.5h6a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2ZM12.5 9l5-2.7v7.4l-5-2.7', // a camera
  experimental: 'M7.5 2.5h5M8.5 2.5V8l-4.7 7.6a1.3 1.3 0 0 0 1.1 1.9h10.2a1.3 1.3 0 0 0 1.1-1.9L11.5 8V2.5M6.2 12.5h7.6', // a flask
  us: 'M4 17.5V3.2h12.5l-2.7 4.1 2.7 4.2H4', // a flag
  international: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM2.5 10h15M10 2.5c-4.4 4.6-4.4 10.4 0 15 4.4-4.6 4.4-10.4 0-15Z', // a globe
  onlyBafta: 'M3.5 4.2q6.5-2.4 13 0V10c0 4-2.8 6.7-6.5 7.7C6.3 16.7 3.5 14 3.5 10ZM6.6 8.3h1.8M11.6 8.3h1.8M7.3 12.2q2.7 2 5.4 0', // a mask
  onlyMovieMaker: 'm10 2.6 2.3 4.7 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.7Z', // a star
  fee: 'M3 3.2h6.6l7.6 7.6-6.4 6.4L3 9.6ZM6.6 6.8h.01', // a price tag
};
export type ChipIcon = keyof typeof CHIPS | 'onlyAcademy';

/** A filter's icon. The Academy's is the statuette its festivals carry in the list. */
export function ChipMark({ name }: { name: ChipIcon }) {
  return name === 'onlyAcademy'
    ? <svg className="icon solid" viewBox="0 0 100 200" aria-hidden="true"><use href="#statuette" /></svg>
    : <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d={CHIPS[name]} /></svg>;
}

export default function Icon({ name }: { name: keyof typeof DRAWN }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={DRAWN[name]} /></svg>;
}

/** The App Store, in the manner of its icon. Apple's own badge takes this place once the app is out. */
export function AppStore() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <defs><linearGradient id="app-store" x2="0" y2="1"><stop stopColor="#1ac8fc" /><stop offset="1" stopColor="#1d6ff2" /></linearGradient></defs>
      <rect width="48" height="48" rx="11" fill="url(#app-store)" />
      <path d="M26.7 11.5 16.6 29M14.4 32.8l-1.3 2.2M21.3 11.5l3 5.2M26.4 20.3 34.9 35M10.5 29H25.6M32.2 29h5.3" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}

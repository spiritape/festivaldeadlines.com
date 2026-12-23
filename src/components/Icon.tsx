/** The header's icons, drawn in line on a 20 by 20 grid. */
const DRAWN: Record<string, string> = {
  Shorts: 'M10 5.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM10 8.5v3l2 1.4M8 2.5h4', // a stopwatch
  Features: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM10 6.2h.01M13.8 10h.01M10 13.8h.01M6.2 10h.01M10 10h.01', // a reel
  Docs: 'M4.5 5.5h6a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2ZM12.5 9l5-2.7v7.4l-5-2.7', // a camera
  Experimental: 'M7.5 2.5h5M8.5 2.5V8l-4.7 7.6a1.3 1.3 0 0 0 1.1 1.9h10.2a1.3 1.3 0 0 0 1.1-1.9L11.5 8V2.5M6.2 12.5h7.6', // a flask
  US: 'M4 17.5V3.2h12.5l-2.7 4.1 2.7 4.2H4', // a flag
  International: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM2.5 10h15M10 2.5c-4.4 4.6-4.4 10.4 0 15 4.4-4.6 4.4-10.4 0-15Z', // a globe
  BAFTA: 'M3.5 4.2q6.5-2.4 13 0V10c0 4-2.8 6.7-6.5 7.7C6.3 16.7 3.5 14 3.5 10ZM6.6 8.3h1.8M11.6 8.3h1.8M7.3 12.2q2.7 2 5.4 0', // a mask
  'MovieMaker 50': 'm10 2.6 2.3 4.7 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.7Z', // a star
  App: 'M7 2.5h6a1.8 1.8 0 0 1 1.8 1.8v11.4a1.8 1.8 0 0 1-1.8 1.8H7a1.8 1.8 0 0 1-1.8-1.8V4.3A1.8 1.8 0 0 1 7 2.5ZM9 15h2', // a phone
  Fee: 'M3 3.2h6.6l7.6 7.6-6.4 6.4L3 9.6ZM6.6 6.8h.01', // a price tag
};

export default function Icon({ name }: { name: string }) {
  return name === 'Academy' // the same statuette as in the list
    ? <svg className="solid" viewBox="0 0 100 200" aria-hidden="true"><use href="#statuette" /></svg>
    : <svg viewBox="0 0 20 20" aria-hidden="true"><path d={DRAWN[name]} /></svg>;
}

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

// The iPhone app's month wheel (MonthWheel.swift): the months on a ribbon under a fixed needle.
// Drag it anywhere and the list follows; scroll the list and the ribbon turns. As in the app, turning
// it moves only the list: everything over the list stays where it is, and leaves when the reader scrolls.

/** `n` rows are listed under a stop; with none, it is greyed and passed over. */
export type Stop = { id: string; title: string; n: number; kind?: 'past' | 'none' };

const NOTCH = 84; // a chip and its gap, as in site.css

/** "October" is Oct, "January 2027" is Jan ’27. */
function short(s: Stop): string {
  if (s.kind) return s.title;
  const [month, year] = s.title.split(' ');
  return month.slice(0, 3) + (year ? ` ’${year.slice(2)}` : '');
}

/** The scroll position at which each listed section is reached. Those too near the page's end to
    reach the top share what scrolling is left, so every month can still be reached. */
function marks(ids: string[], bar: number): number[] {
  const end = document.documentElement.scrollHeight - innerHeight;
  const ys = ids.map((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? 0) + scrollY - bar);
  const k = ys.findIndex((y) => y > end);
  if (k < 0) return ys;
  const from = k ? ys[k - 1] : 0;
  return ys.map((y, i) => (i < k ? y : from + ((end - from) * (i - k + 1)) / (ys.length - k)));
}

/** What stays over the list: the whole top of the page, `up` pixels of which may scroll out of sight.
    Usually that is all but the search and the wheel, its last child. */
export type Over = { el: RefObject<HTMLDivElement | null>; up: RefObject<number> };
const most = (o: Over) => (o.el.current!.lastElementChild as HTMLElement).offsetTop;
/** How far down the screen the list starts, once scrolled under what's over it. */
export const bar = (o: Over) => o.el.current!.offsetHeight - Math.min(o.up.current, most(o));
function setUp(o: Over, up: number) {
  o.up.current = up >= most(o) ? Infinity : Math.max(0, up);
  o.el.current!.style.setProperty('--up', `${-Math.min(o.up.current, most(o))}px`);
}
const ROOM = 200; // the least of the list to leave in sight below

export default function MonthWheel({ stops, over, pastOpen, openPast }: {
  stops: Stop[]; over: Over; pastOpen: boolean; openPast: () => void;
}) {
  const first = Math.max(0, stops.findIndex((s) => s.kind !== 'past' && s.n > 0));
  const [resting, rest] = useState(first);
  const [carried, carry] = useState<number | null>(null); // how far the finger has the ribbon from rest
  const drag = useRef<{ x: number; from: number; moved: boolean; last: number; at: number; speed: number; shown: number } | null>(null);
  const gliding = useRef(0);
  const at = Math.min(resting, stops.length - 1);

  const follow = useCallback(() => {
    if (drag.current || gliding.current) return;
    // The past stays folded away above this month until it is asked for.
    const listed = stops.map((s, i) => [s, i] as const).filter(([s]) => s.n > 0 && (s.kind !== 'past' || pastOpen));
    if (!listed.length) return;
    const ys = marks(listed.map(([s]) => s.id), bar(over));
    rest(listed[Math.max(0, ys.findLastIndex((y) => y <= scrollY + 2))][1]);
  }, [stops, pastOpen, over]);
  useEffect(() => {
    let frame = 0, last = scrollY;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; follow(); }); };
    const scrolled = () => {
      const down = scrollY - last; last = scrollY;
      if (!gliding.current) {
        // Back where the page would have it anyway; or leaving as the reader scrolls on.
        if (scrollY <= over.up.current) setUp(over, Infinity);
        else if (down > 0) setUp(over, over.up.current + down);
      }
      soon();
    };
    const stop = () => { cancelAnimationFrame(gliding.current); gliding.current = 0; };
    const resized = () => { setUp(over, over.up.current); soon(); };
    resized();
    addEventListener('scroll', scrolled, { passive: true });
    // The reader's own hand on the page ends a glide.
    addEventListener('wheel', stop, { passive: true });
    addEventListener('touchstart', stop, { passive: true });
    addEventListener('keydown', stop, true);
    // The list's height settles as its rows come on screen, moving the months under a still page.
    const settled = new ResizeObserver(resized);
    settled.observe(over.el.current!.parentElement!);
    addEventListener('resize', resized);
    return () => { cancelAnimationFrame(frame); settled.disconnect();
      removeEventListener('scroll', scrolled); removeEventListener('resize', resized);
      removeEventListener('wheel', stop); removeEventListener('touchstart', stop); removeEventListener('keydown', stop, true);
    };
  }, [follow, over]);
  // Opening the past redoes the above mid-glide; only the wheel going away ends the glide itself.
  useEffect(() => () => cancelAnimationFrame(gliding.current), []);

  const land = (i: number) => {
    const s = stops[i];
    if (s.kind === 'past') openPast();
    cancelAnimationFrame(gliding.current);
    // Hold what's over the list where it is on screen, unless that leaves the list no room.
    const o = over.el.current!;
    setUp(over, Math.min(scrollY, over.up.current));
    const want = Math.max(Math.min(over.up.current, most(over)), Math.min(most(over), o.offsetHeight - (innerHeight - ROOM)));
    const ids = stops.filter((x) => x.n > 0).map((x) => x.id), k = ids.indexOf(s.id);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let before = performance.now(), y = scrollY, close = 0;
    // The mark is measured anew each frame: rows take their real height only once on screen.
    const glide = (now: number) => {
      const ease = still ? 1 : 1 - Math.exp(-Math.max(0, now - before) / 80);
      before = now;
      const up = Math.min(over.up.current, most(over));
      setUp(over, Math.abs(want - up) < 1 ? want : up + (want - up) * ease);
      const to = Math.ceil(marks(ids, bar(over))[k]);
      y = Math.abs(to - y) < 1 ? to : y + (to - y) * ease;
      scrollTo({ top: y, behavior: 'instant' });
      close = y === to ? close + 1 : 0;
      // Rows arrived among go on settling for a moment, so the landing is held a little.
      gliding.current = close < 15 ? requestAnimationFrame(glide) : 0;
    };
    gliding.current = requestAnimationFrame(glide);
  };
  /** The nearest month with something listed, looking the way the reader was heading first. */
  const filled = (want: number, heading: number): number | undefined => {
    const i = Math.min(stops.length - 1, Math.max(0, want));
    for (let step = 0; step < stops.length; step++) {
      for (const j of [i + step * heading, i - step * heading]) if (stops[j]?.n) return j;
    }
  };
  const settle = (want: number, heading: number) => {
    const i = filled(want, heading);
    if (i === undefined) return;
    rest(i); land(i);
  };

  const down = (e: PointerEvent) => {
    if (e.button) return;
    drag.current = { x: e.clientX, from: at, moved: false, last: e.clientX, at: e.timeStamp, speed: 0, shown: at };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 5)) return;
    d.moved = true;
    const dt = Math.max(1, e.timeStamp - d.at);
    d.speed = 0.6 * ((e.clientX - d.last) / dt) + 0.4 * d.speed;
    d.last = e.clientX; d.at = e.timeStamp;
    const ends = [(d.from - stops.length + 1) * NOTCH, d.from * NOTCH];
    const dx = e.clientX - d.x, held = Math.min(ends[1], Math.max(ends[0], dx));
    carry(held + (dx - held) * 0.3); // past either end it gives, like a rubber band
    const now = Math.round(d.from - held / NOTCH);
    // The list turns with the wheel. The past waits for the finger to let go of it.
    if (now !== d.shown && stops[now].n && stops[now].kind !== 'past') land(now);
    d.shown = now;
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null; carry(null);
    if (!d || e.type !== 'pointerup') return;
    if (!d.moved) {
      const t = e.currentTarget.getBoundingClientRect();
      const i = Math.round(at + (e.clientX - t.left - t.width / 2) / NOTCH);
      // The past's chip reaches further left than its place.
      const back = i < 0 && i > -2 && stops[0]?.kind === 'past' ? 0 : i;
      if (stops[back]) settle(back, back < at ? -1 : 1);
      return;
    }
    // A flick coasts on, up to three months.
    const coast = e.timeStamp - d.at < 60 ? Math.max(-3, Math.min(3, (-d.speed * 220) / NOTCH)) : 0;
    const want = Math.round(d.from - (e.clientX - d.x) / NOTCH + coast);
    settle(want, want < d.from ? -1 : 1);
  };
  const key = (e: KeyboardEvent) => {
    // The next month along with something listed, however many empty ones lie between.
    const next = stops.findIndex((s, i) => i > at && s.n > 0), back = stops.findLastIndex((s, i) => i < at && s.n > 0);
    const to = { ArrowRight: next, ArrowUp: next, ArrowLeft: back, ArrowDown: back, Home: first, End: stops.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to >= 0) settle(to, to < at ? -1 : 1);
  };

  const pos = at - (carried ?? 0) / NOTCH;
  const needle = Math.min(stops.length - 1, Math.max(0, Math.round(pos)));
  return (
    <div className="wheel" role="slider" tabIndex={0} aria-label="Month" aria-valuemin={0} aria-valuemax={stops.length - 1}
      aria-valuenow={needle} aria-valuetext={`${stops[needle].title}, ${stops[needle].n} festivals`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <div className={carried === null ? 'ribbon' : 'ribbon held'} style={{ '--pos': pos } as CSSProperties}>
        {stops.map((s, i) => (
          <span key={s.id} className={['notch', s.kind, !s.n && 'empty', i === needle && 'on'].filter(Boolean).join(' ')}
            style={{ opacity: Math.max(0.45, 1 - 0.16 * Math.abs(i - pos)) }}><b>{short(s)}</b></span>
        ))}
      </div>
    </div>
  );
}

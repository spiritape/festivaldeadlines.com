import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { click, prepare, ready } from '../lib/click';

// The iPhone app's month wheel (MonthWheel.swift): the months on a ribbon under a fixed needle.
// Drag it anywhere and it clicks from month to month; let go and the list lands where it stops.
// Scroll the list and the ribbon turns. It is moved by hand, outside React, so that it keeps up with a
// finger: React hears only which month is at the needle.

/** `n` rows are listed under a stop; with none, it is greyed and passed over. */
export type Stop = { id: string; title: string; n: number; kind?: 'past' | 'none' };

const NOTCH = 84; // a chip and its gap, as in site.css
const SLACK = 24; // px: a hand this unsteady is still pressing, and a list this far off its month is still on it
const REACH = 3; // how many months a flick may coast past where it was let go

/** Past either end the ribbon gives like a rubber band: the further, the less. */
const rubber = (x: number) => { const span = 160 / NOTCH; return (1 - 1 / ((x * 0.55) / span + 1)) * span; };
const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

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

/** What stays over the list, whose height is how far down the screen the list starts. */
export type Over = RefObject<HTMLElement | null>;
export const bar = (over: Over) => over.current!.offsetHeight;

export default function MonthWheel({ stops, over, pastOpen, openPast }: {
  stops: Stop[]; over: Over; pastOpen: boolean; openPast: () => void;
}) {
  const first = Math.max(0, stops.findIndex((s) => s.kind !== 'past' && s.n > 0));
  const end = stops.length - 1;
  const [at, point] = useState(first); // the month at the needle
  const needle = Math.min(at, end);
  const ribbon = useRef<HTMLDivElement>(null);
  // Where the ribbon stands and how fast it turns, in months; the month it rests on, or is on its way to.
  const w = useRef({ pos: first, speed: 0, resting: first, shown: first, frame: 0, loud: false }).current;
  const drag = useRef<{ x: number; from: number; far: number; on: number; path: { x: number; t: number }[] } | null>(null);
  const gliding = useRef(0);

  const draw = useCallback(() => {
    const el = ribbon.current;
    if (!el) return;
    el.style.transform = `translate3d(${-(w.pos + 0.5) * NOTCH}px, 0, 0)`;
    for (let i = 0; i < el.children.length; i++)
      (el.children[i] as HTMLElement).style.opacity = String(Math.max(0.45, 1 - 0.16 * Math.abs(i - w.pos)));
    const now = Math.min(el.children.length - 1, Math.max(0, Math.round(w.pos)));
    if (now === w.shown) return;
    w.shown = now;
    if (w.loud) click();
    point(now);
  }, [w]);
  useLayout(draw);

  /** Springs the ribbon to a month from wherever it is, at whatever speed it has. */
  const rest = useCallback((to: number, seconds = 0.35) => {
    w.resting = to;
    cancelAnimationFrame(w.frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { w.pos = to; w.speed = 0; draw(); w.loud = false; return; }
    const pull = (2 * Math.PI) / seconds, h = 0.002;
    let before = performance.now(), owed = 0;
    const turn = (now: number) => {
      // A frame that came late is made up only in part, so the ribbon slows and never jumps.
      owed += Math.min(0.032, Math.max(0, now - before) / 1000);
      before = now;
      for (; owed >= h; owed -= h) {
        w.speed += (-1.76 * pull * w.speed - pull * pull * (w.pos - to)) * h;
        w.pos += w.speed * h;
      }
      const there = Math.abs(w.pos - to) < 0.003 && Math.abs(w.speed) < 0.05;
      if (there) { w.pos = to; w.speed = 0; }
      draw();
      if (there) w.loud = false; else w.frame = requestAnimationFrame(turn);
    };
    w.frame = requestAnimationFrame(turn);
  }, [w, draw]);
  useEffect(() => {
    // Any press on the page readies the click, so it is there by the time the wheel is turned.
    const heard = () => { if (ready()) for (const e of presses) removeEventListener(e, heard, true); };
    const presses = ['pointerup', 'touchend', 'keydown'];
    for (const e of presses) addEventListener(e, heard, true);
    // Making the sound takes a moment, which would show as a hitch if it came mid-turn.
    const early = setTimeout(prepare, 1200);
    return () => { clearTimeout(early); cancelAnimationFrame(w.frame); cancelAnimationFrame(gliding.current); for (const e of presses) removeEventListener(e, heard, true); };
  }, [w]);

  const follow = useCallback(() => {
    if (drag.current || gliding.current) return;
    // The past stays folded away above this month until it is asked for.
    const listed = stops.map((s, i) => [s, i] as const).filter(([s]) => s.n > 0 && (s.kind !== 'past' || pastOpen));
    if (!listed.length) return;
    const ys = marks(listed.map(([s]) => s.id), bar(over));
    const i = listed[Math.max(0, ys.findLastIndex((y) => y <= scrollY + SLACK))][1];
    if (i !== w.resting) rest(i);
  }, [stops, pastOpen, over, rest, w]);
  useEffect(() => {
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; follow(); }); };
    soon();
    addEventListener('scroll', soon, { passive: true });
    // The list's height settles as its rows come on screen, moving the months under a still page.
    const settled = new ResizeObserver(soon);
    settled.observe(over.current!.parentElement!);
    addEventListener('resize', soon);
    return () => { cancelAnimationFrame(frame); settled.disconnect(); removeEventListener('scroll', soon); removeEventListener('resize', soon); };
  }, [follow, over]);

  /** Takes the list to a month, at once, while the ribbon is still springing into place. */
  const land = (i: number) => {
    const s = stops[i];
    if (s.kind === 'past') openPast();
    cancelAnimationFrame(gliding.current);
    const ids = stops.filter((x) => x.n > 0).map((x) => x.id), k = ids.indexOf(s.id);
    // A stray scroll in the moment it takes, from the hand that pressed the mouse, doesn't undo it.
    let still = 0, left = 30;
    // The mark is measured anew each frame: rows take their real height only once on screen.
    const arrive = () => {
      const to = Math.ceil(marks(ids, bar(over))[k]);
      still = Math.abs(scrollY - to) < 1 ? still + 1 : 0;
      if (!still) scrollTo({ top: to, behavior: 'instant' });
      gliding.current = still < 3 && left-- ? requestAnimationFrame(arrive) : 0;
    };
    gliding.current = requestAnimationFrame(arrive);
  };
  /** The nearest month with something listed, looking the way the reader was heading first. */
  const filled = (want: number, heading: number): number | undefined => {
    const i = Math.min(end, Math.max(0, want));
    // Sent to an empty month whose nearest neighbor is the one it is on, it goes on past the empty ones:
    // every press and every turn takes it somewhere.
    if (i !== w.resting && !stops[i].n) {
      const to = near(i, heading);
      if (to !== w.resting) return to;
      for (let j = i; j >= 0 && j <= end; j += heading) if (stops[j].n) return j;
      return to;
    }
    return near(i, heading);
  };
  const near = (i: number, heading: number): number | undefined => {
    for (let step = 0; step < stops.length; step++) {
      for (const j of [i + step * heading, i - step * heading]) if (stops[j]?.n) return j;
    }
  };
  const settle = (want: number, heading: number, seconds?: number) => {
    const i = filled(want, heading);
    if (i === undefined) { rest(w.resting); return; }
    // The hand's own speed carries into the spring, held to what the way left can take.
    const left = i - w.pos;
    w.speed = Math.abs(left) < 0.01 ? 0 : left * Math.max(-12, Math.min(12, w.speed / left));
    rest(i, seconds); land(i);
  };

  const down = (e: PointerEvent) => {
    if (e.button || drag.current) return;
    ready();
    cancelAnimationFrame(w.frame); // a turning wheel is caught where it is
    w.speed = 0;
    const t = e.currentTarget.getBoundingClientRect(), on = Math.round(w.pos + (e.clientX - t.left - t.width / 2) / NOTCH);
    // The past's chip reaches further left than its place.
    drag.current = { x: e.clientX, from: w.pos, far: 0, on: on === -1 && stops[0]?.kind === 'past' ? 0 : on, path: [{ x: e.clientX, t: e.timeStamp }] };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.far = Math.max(d.far, Math.abs(e.clientX - d.x));
    d.path.push({ x: e.clientX, t: e.timeStamp });
    while (d.path.length > 2 && e.timeStamp - d.path[0].t > 80) d.path.shift();
    const raw = d.from - (e.clientX - d.x) / NOTCH;
    w.pos = raw < 0 ? -rubber(-raw) : raw > end ? end + rubber(raw - end) : raw;
    w.loud = true;
    draw();
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // The page took the touch, to scroll: the wheel goes back.
    if (e.type !== 'pointerup') { rest(w.resting); return; }
    ready();
    w.loud = true;
    // Pressing a month goes there, even if the hand slid a little.
    if (d.far < 8 || (d.far < SLACK && d.on !== w.resting && stops[d.on])) {
      if (stops[d.on]) settle(d.on, d.on < w.resting ? -1 : 1); else rest(w.resting);
      return;
    }
    const a = d.path[0], b = d.path.at(-1)!;
    w.speed = e.timeStamp - b.t < 60 && b.t > a.t ? (-(b.x - a.x) / (b.t - a.t) / NOTCH) * 1000 : 0;
    const letGo = Math.round(w.pos), coast = Math.round(w.pos + w.speed * 0.22);
    const want = Math.max(letGo - REACH, Math.min(letGo + REACH, coast));
    settle(want, want < w.resting ? -1 : 1, 0.42);
  };
  const key = (e: KeyboardEvent) => {
    // The next month along with something listed, however many empty ones lie between.
    const next = stops.findIndex((s, i) => i > w.resting && s.n > 0), back = stops.findLastIndex((s, i) => i < w.resting && s.n > 0);
    const to = { ArrowRight: next, ArrowUp: next, ArrowLeft: back, ArrowDown: back, Home: first, End: end }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to >= 0) { w.loud = true; settle(to, to < w.resting ? -1 : 1); }
  };

  return (
    <div className="wheel" role="slider" tabIndex={0} aria-label="Month" aria-valuemin={0} aria-valuemax={end}
      aria-valuenow={needle} aria-valuetext={`${stops[needle].title}, ${stops[needle].n === 1 ? '1 festival' : `${stops[needle].n} festivals`}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={key}>
      <div className="ribbon" ref={ribbon} style={{ '--pos': first } as CSSProperties}>
        {stops.map((s, i) => (
          <span key={s.id} className={['notch', s.kind, !s.n && 'empty', i === needle && 'on'].filter(Boolean).join(' ')}
            style={{ opacity: Math.max(0.45, 1 - 0.16 * Math.abs(i - needle)) }}><b>{short(s)}</b></span>
        ))}
      </div>
    </div>
  );
}

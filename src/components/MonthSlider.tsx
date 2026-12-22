import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

export type Stop = { id: string; title: string; n: number };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "m-2027-01" is Jan; after the months come the festivals with no date and the ones just closed. */
const short = (id: string) => MONTHS[Number(/\d{4}-(\d\d)$/.exec(id)?.[1]) - 1] ?? (id.endsWith('past') ? 'Past' : 'TBA');

/** A handle that names the month it is on. `at` counts stops and may fall between two. */
export function Slider({ stops, at, go, sticky }: { stops: Stop[]; at: number; go: (at: number) => void; sticky?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; grip: number; moved: boolean } | null>(null);
  const [held, setHeld] = useState<number | null>(null); // where the finger is, while dragging
  const last = stops.length - 1;
  if (last < 1) return null;
  const clamp = (p: number) => Math.min(last, Math.max(0, p));
  const pos = clamp(held ?? at);
  const now = stops[Math.floor(clamp(at) + 0.001)];

  const under = (x: number) => {
    const t = track.current!.getBoundingClientRect(), w = handle.current!.offsetWidth;
    return clamp(((x - t.left - w / 2) / (t.width - w)) * last);
  };
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const h = handle.current!.getBoundingClientRect();
    const onHandle = e.clientX >= h.left && e.clientX <= h.right;
    drag.current = { x: e.clientX, grip: onHandle ? e.clientX - (h.left + h.width / 2) : 0, moved: false };
    track.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 4)) return;
    d.moved = true;
    const p = under(e.clientX - d.grip);
    setHeld(p); go(p);
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null; setHeld(null);
    // A tap goes to the start of the nearest month; a tap on the handle, to the start of its own.
    if (d && !d.moved && e.type === 'pointerup') go(d.grip ? Math.floor(pos + 0.001) : Math.round(under(e.clientX)));
  };
  const key = (e: KeyboardEvent) => {
    const i = Math.floor(pos + 0.001);
    const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault(); go(clamp(to));
  };
  const place = (p: number) => ({ '--at': p / last }) as CSSProperties;

  return (
    <div className={sticky ? 'slider sticky' : 'slider'}>
      <div className="track" ref={track} role="slider" tabIndex={0} aria-label="Month" aria-valuemin={0} aria-valuemax={last}
        aria-valuenow={Math.floor(pos + 0.001)} aria-valuetext={`${now.title}, ${now.n}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        {stops.map((s, i) => <span key={s.id} className="stop" style={place(i)} data-letter={/\d$/.test(s.id) ? short(s.id)[0] : '•'}>{short(s.id)}</span>)}
        <div className="handle" ref={handle} style={place(pos)}><b data-short={short(now.id)}>{now.title}</b> <span>{now.n}</span></div>
      </div>
    </div>
  );
}

/** The scroll position at which each stop is reached. Sections too near the page's end to reach
    the top share what scrolling is left, so every stop can still be reached. */
function marks(stops: Stop[], bar: number): number[] {
  const end = document.documentElement.scrollHeight - innerHeight;
  const ys = stops.map((s) => (document.getElementById(s.id)?.getBoundingClientRect().top ?? 0) + scrollY - bar);
  const k = ys.findIndex((y) => y > end);
  if (k < 0) return ys;
  const from = k ? ys[k - 1] : 0;
  return ys.map((y, i) => (i < k ? y : from + ((end - from) * (i - k + 1)) / (ys.length - k)));
}

/** The slider for a page of month sections: it follows the scroll, and dragging it scrolls. */
export function ScrollSlider({ stops }: { stops: Stop[] }) {
  const [at, setAt] = useState(0);
  const BAR = 60; // .slider's height in site.css
  const read = useCallback(() => {
    const ys = marks(stops, BAR), y = scrollY + 1;
    const i = ys.findLastIndex((m) => m <= y);
    if (i < 0) return setAt(0);
    setAt(i === ys.length - 1 ? i : i + Math.min(0.998, (y - 1 - ys[i]) / Math.max(1, ys[i + 1] - ys[i])));
  }, [stops]);
  useEffect(() => {
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; read(); }); };
    soon();
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => { cancelAnimationFrame(frame); removeEventListener('scroll', soon); removeEventListener('resize', soon); };
  }, [read]);
  const again = useRef(0);
  const go = (p: number) => {
    const land = () => {
      const ys = marks(stops, BAR), i = Math.floor(p);
      scrollTo({ top: Math.ceil(ys[i] + (p - i) * ((ys[i + 1] ?? ys[i]) - ys[i])), behavior: 'instant' });
    };
    land();
    // Rows take their real height only once on screen, which can move the mark: land again on it.
    cancelAnimationFrame(again.current);
    again.current = requestAnimationFrame(() => { land(); again.current = requestAnimationFrame(land); });
  };
  return <Slider stops={stops} at={at} go={go} sticky />;
}

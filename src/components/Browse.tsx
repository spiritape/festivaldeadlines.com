import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, byDeadline, byEvent, dayLong, dayShort, daysLeft, deck, detail, isFiltering,
  localToday, matches, monthTitle, noFilters, place, rowFee, runs, undatedText, urgency,
  type Day, type Deck, type Entry, type Feed, type Festival, type Filters, type Place,
} from '../lib/rules';
import Logo from './Logo';
import { ScrollSlider, Slider, type Stop } from './MonthSlider';

type View = 'deadlines' | 'month' | 'dates';
const VIEWS: [View, string][] = [['deadlines', 'By deadline'], ['month', 'Month'], ['dates', 'Festival dates']];
const CATEGORY_NAMES: Record<string, string> = {
  short: 'Shorts', feature: 'Features', documentary: 'Documentaries', experimental: 'Experimental',
};
const LISTS = [['onlyAcademy', 'Academy qualifying'], ['onlyBafta', 'BAFTA qualifying'], ['onlyMovieMaker', 'MovieMaker Top 50']] as const;

// What's chosen is kept after the # in the address, so Back and a copied link restore it. A
// browser never sends that part to a server.
function toHash(v: View, f: Filters): string {
  const p = new URLSearchParams();
  if (v !== 'deadlines') p.set('view', v);
  if (f.search.trim()) p.set('q', f.search.trim());
  if (f.categories.length) p.set('for', f.categories.join(','));
  if (f.place !== 'anywhere') p.set('in', f.place);
  const lists = LISTS.filter(([k]) => f[k]).map(([k]) => k.slice(4).toLowerCase());
  if (lists.length) p.set('list', lists.join(','));
  return p.toString().replace(/%2C/g, ',');
}
function fromHash(hash: string): [View, Filters] {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const lists = (p.get('list') ?? '').split(',');
  const has = (k: string) => lists.includes(k.slice(4).toLowerCase());
  const at = p.get('in');
  return [
    VIEWS.find(([v]) => v === p.get('view'))?.[0] ?? 'deadlines',
    {
      search: p.get('q') ?? '',
      categories: (p.get('for') ?? '').split(',').filter((c) => (CATEGORIES as readonly string[]).includes(c)),
      place: at === 'us' || at === 'international' ? at : 'anywhere',
      onlyAcademy: has('onlyAcademy'), onlyBafta: has('onlyBafta'), onlyMovieMaker: has('onlyMovieMaker'),
    },
  ];
}

export default function Browse({ feed }: { feed: Feed }) {
  // The page is built with the feed's day; the visitor's own today takes over once it loads.
  const [today, setToday] = useState<Day>(feed.generated_on);
  const [view, setView] = useState<View>('deadlines');
  const [filters, setFilters] = useState<Filters>(noFilters);
  const ready = useRef(false);

  useEffect(() => {
    const restore = () => { const [v, f] = fromHash(location.hash); setView(v); setFilters(f); };
    const wake = () => setToday(localToday());
    restore(); wake();
    addEventListener('hashchange', restore);
    document.addEventListener('visibilitychange', wake);
    return () => { removeEventListener('hashchange', restore); document.removeEventListener('visibilitychange', wake); };
  }, []);
  useEffect(() => {
    if (!ready.current) { ready.current = true; return; }
    const h = toHash(view, filters);
    try { history.replaceState(null, '', h ? '#' + h : location.pathname); } catch { /* a frame may refuse */ }
  }, [view, filters]);

  const wanted = useDeferredValue(filters);
  const d = useMemo(() => deck(feed, today, wanted), [feed, today, wanted]);
  const count = new Set([...d.entries.map((e) => e.festival.id), ...d.undated.map((u) => u.festival.id)]).size;
  const change = (f: Partial<Filters>) => setFilters((old) => ({ ...old, ...f }));
  const elsewhere = count === 0 && wanted.search.trim() !== '' && feed.festivals.some((f) => matches(f, wanted.search));

  return (
    <div className="browse">
      <div className="tools">
        <div className="top">
          <label className="search">
            <span className="hide">Search festivals by name or place</span>
            <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
            <input id="search" type="search" placeholder="Search by name, city or country" autoComplete="off"
              value={filters.search} onChange={(e) => change({ search: e.target.value })} />
          </label>
          <div className="views" role="group" aria-label="View">
            {VIEWS.map(([v, name]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>)}
          </div>
        </div>
        <div className="chips" role="group" aria-label="Filters">
          {CATEGORIES.map((c) => {
            const on = filters.categories.includes(c);
            return <Chip key={c} on={on} set={() => change({ categories: on ? filters.categories.filter((x) => x !== c) : [...filters.categories, c] })}>{CATEGORY_NAMES[c]}</Chip>;
          })}
          <i />
          {(['us', 'international'] as Place[]).map((p) => (
            <Chip key={p} on={filters.place === p} set={() => change({ place: filters.place === p ? 'anywhere' : p })}>
              {p === 'us' ? 'US' : 'International'}
            </Chip>
          ))}
          <i />
          {LISTS.map(([k, name]) => <Chip key={k} on={filters[k]} set={() => change({ [k]: !filters[k] })}>{name}</Chip>)}
        </div>
        <p className="count" role="status">
          {count === feed.festivals.length ? `All ${count} festivals` : `${count} of ${feed.festivals.length} festivals`}
          {isFiltering(filters) && <button onClick={() => setFilters(noFilters)}>Show all</button>}
        </p>
      </div>

      {count === 0 ? (
        <p className="none">
          {elsewhere ? 'That festival is here, but the other filters hide it.'
            : wanted.search.trim() ? <>No festival matches “{wanted.search.trim()}”.</> : 'No festival fits all of those filters.'}
        </p>
      ) : view === 'month' ? <MonthView d={d} today={today} />
        : view === 'dates' ? <Dates feed={feed} d={d} today={today} /> : <Deadlines d={d} today={today} />}
    </div>
  );
}

function Chip({ on, set, children }: { on: boolean; set: () => void; children: ReactNode }) {
  return <button className="chip" aria-pressed={on} onClick={set}>{children}</button>;
}

const href = (f: Festival) => `/festivals/${f.id}/`;

function Row({ f, when, tone, line, side }: { f: Festival; when?: string; tone?: string; line: string; side?: ReactNode }) {
  return (
    <li>
      <a className={`row ${tone ?? ''}`} href={href(f)}>
        <span className="when">{when}</span>
        <Logo festival={f} />
        <span className="what">
          <b>{f.name}</b>
          <small>{line}</small>
        </span>
        <span className="side">{side}</span>
      </a>
    </li>
  );
}

function EntryRow({ e, when = dayShort(e.closes) }: { e: Entry; when?: string }) {
  const fee = rowFee(e);
  return (
    <Row f={e.festival} when={when} tone={urgency(e.daysLeft)}
      line={[detail(e.festival, e.tiers, e.categories, 2), place(e.festival)].filter(Boolean).join(' · ')}
      side={<><b>{daysLeft(e.daysLeft)}</b>{fee && <small>{fee}</small>}</>} />
  );
}

function Section({ id, title, n, children }: { id: string; title: string; n: number; children: ReactNode }) {
  return (
    <section className="month" id={id} aria-label={title}>
      <h2>{title} <span>{n}</span></h2>
      <ul>{children}</ul>
    </section>
  );
}

function Deadlines({ d, today }: { d: Deck; today: Day }) {
  const y = useMemo(() => byDeadline(d, today), [d, today]);
  const stops = useMemo((): Stop[] => [
    ...y.months.map((m) => ({ id: 'm-' + m.key, title: m.title, n: m.rows.length })),
    ...(y.undated.length ? [{ id: 'm-none', title: 'No deadline yet', n: y.undated.length }] : []),
    ...(y.past.length ? [{ id: 'm-past', title: 'Just closed', n: y.past.length }] : []),
  ], [y]);
  return (
    <>
      <ScrollSlider stops={stops} />
      {!y.months.length && <p className="none">None of these has a deadline ahead on record yet.</p>}
      {y.months.map((m) => (
        <Section key={m.key} id={'m-' + m.key} title={m.title} n={m.rows.length}>
          {m.rows.map((e) => <EntryRow key={e.festival.id} e={e} />)}
        </Section>
      ))}
      {y.undated.length > 0 && (
        <Section id="m-none" title="No deadline yet" n={y.undated.length}>
          {y.undated.map((u) => <Row key={u.festival.id} f={u.festival} tone="quiet" line={place(u.festival)} side={<small>{undatedText(u)}</small>} />)}
        </Section>
      )}
      {y.past.length > 0 && (
        <Section id="m-past" title={`Closed in the last ${PAST_DAYS} days`} n={y.past.length}>
          {[...y.past].reverse().map((e) => <EntryRow key={e.festival.id} e={e} />)}
        </Section>
      )}
    </>
  );
}

function Dates({ feed, d, today }: { feed: Feed; d: Deck; today: Day }) {
  const y = useMemo(() => byEvent(feed, d, today), [feed, d, today]);
  const stops = useMemo((): Stop[] => [
    ...y.months.map((m) => ({ id: 'e-' + m.key, title: m.title, n: m.rows.length })),
    ...(y.without.length ? [{ id: 'e-none', title: 'Not announced', n: y.without.length }] : []),
  ], [y]);
  return (
    <>
      <ScrollSlider stops={stops} />
      {y.months.map((m) => (
        <Section key={m.key} id={'e-' + m.key} title={m.title} n={m.rows.length}>
          {m.rows.map((r) => (
            <Row key={r.festival.id} f={r.festival} when={r.runs.precision === 'day' ? dayShort(r.runs.from) : ''} line={place(r.festival)}
              side={<>{r.runs.from <= today && r.runs.precision === 'day' && <b>On now</b>}<small>{runs(r.runs)}</small></>} />
          ))}
        </Section>
      ))}
      {y.without.length > 0 && (
        <Section id="e-none" title="No dates announced" n={y.without.length}>
          {y.without.map((f) => <Row key={f.id} f={f} tone="quiet" line={place(f)} />)}
        </Section>
      )}
    </>
  );
}

/** One month as a calendar: every deadline on its day, later tiers included. */
function MonthView({ d, today }: { d: Deck; today: Day }) {
  const step = (k: string, n: number) => {
    const [y, m] = k.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  };
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, pick] = useState<Day | null>(null);
  const days = useMemo(() => {
    const m = new Map<Day, Entry[]>();
    for (const e of d.entries) m.set(e.closes, [...(m.get(e.closes) ?? []), e]);
    return m;
  }, [d]);
  const now = today.slice(0, 7);
  const first = [now, ...days.keys()].reduce((a, b) => (a.slice(0, 7) < b.slice(0, 7) ? a : b)).slice(0, 7);
  const last = [now, ...days.keys()].reduce((a, b) => (a.slice(0, 7) > b.slice(0, 7) ? a : b)).slice(0, 7);
  const stops = useMemo(() => {
    const all: Stop[] = [];
    for (let k = first; k <= last; k = step(k, 1)) {
      all.push({ id: k, title: monthTitle(k, today), n: [...days].reduce((n, [x, es]) => n + (x.startsWith(k) ? es.length : 0), 0) });
    }
    return all;
  }, [first, last, days, today]);
  const [y, m] = month.split('-').map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const dates = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const day = picked?.startsWith(month) ? picked : dates.find((x) => x >= today && days.has(x)) ?? dates.find((x) => days.has(x));
  const total = dates.reduce((n, x) => n + (days.get(x)?.length ?? 0), 0);
  const listed = (day && days.get(day)) || [];

  return (
    <>
    <Slider stops={stops} at={stops.findIndex((s) => s.id === month)} go={(p) => setMonth(stops[Math.round(p)].id)} />
    <div className="calendar">
      <header>
        <h2>{monthTitle(month, today)} <span>{total}</span></h2>
        <button onClick={() => setMonth(step(month, -1))} disabled={month <= first} aria-label="Previous month">‹</button>
        <button onClick={() => setMonth(now)} disabled={month === now}>Today</button>
        <button onClick={() => setMonth(step(month, 1))} disabled={month >= last} aria-label="Next month">›</button>
      </header>
      <div className="split">
        <div className="grid">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => <span key={w} className="dow" aria-hidden="true">{w}</span>)}
          {dates.map((x, i) => {
            const es = days.get(x) ?? [];
            const cls = [x === today && 'today', x < today && 'gone', es.length && 'has'].filter(Boolean).join(' ');
            return (
              <button key={x} className={cls} disabled={!es.length} aria-pressed={x === day} onClick={() => pick(x)}
                style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}
                aria-label={`${dayLong(x)}: ${es.length} ${es.length === 1 ? 'deadline' : 'deadlines'}`}>
                <b>{i + 1}</b>
                {es.slice(0, 3).map((e) => <span key={e.festival.id}>{e.festival.name}</span>)}
                {es.length > 3 && <em>{es.length - 3} more</em>}
                {es.length > 0 && <strong>{es.length}</strong>}
              </button>
            );
          })}
        </div>
        <section className="month day" aria-live="polite">
          <h2>{day ? dayLong(day) : 'Nothing closes this month'}</h2>
          <ul>{listed.map((e) => <EntryRow key={e.festival.id} e={e} when="" />)}</ul>
        </section>
      </div>
    </div>
    </>
  );
}

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, byDeadline, byEvent, dayShort, daysLeft, deck, detail, isFiltering,
  localToday, matches, monthTitle, noFilters, place, rowFee, runs, shorthand, summary, undatedText, urgency, wheelMonths,
  type Day, type Entry, type Feed, type Festival, type Filters, type Place,
} from '../lib/rules';
import Logo from './Logo';
import MonthWheel, { bar, type Over, type Stop } from './MonthWheel';

// Laid out as the iPhone app is: one year in two orders, the month wheel, the same rows and filters.
type View = 'deadlines' | 'dates';
const VIEWS: [View, string][] = [['deadlines', 'Deadlines'], ['dates', 'Festival Dates']];
const CATEGORY_NAMES: Record<string, string> = {
  short: 'Shorts', feature: 'Features', documentary: 'Documentaries', experimental: 'Experimental',
};
const LISTS = [['onlyMovieMaker', 'Top 50'], ['onlyAcademy', 'Academy qualifying'], ['onlyBafta', 'BAFTA qualifying']] as const;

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

/** `children` is the page's own heading, which stays over the list with the wheel. */
export default function Browse({ feed, children }: { feed: Feed; children?: ReactNode }) {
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

  // The list and the wheel share their months, whichever order the year is in.
  const y = useMemo(() => byDeadline(d, today), [d, today]);
  const ev = useMemo(() => byEvent(feed, d, today), [feed, d, today]);
  const [pastOpen, openPast] = useState(false);
  const stops = useMemo((): Stop[] => {
    if (view === 'deadlines') return [
      { id: 'm-past', title: `Past ${PAST_DAYS} Days`, n: y.past.length, kind: 'past' },
      ...stopsFor('m-', y.months, today),
      { id: 'm-none', title: 'No date', n: y.undated.length, kind: 'none' },
    ];
    const wheel = stopsFor('e-', ev.months, today);
    // One already running since an earlier month is listed under the month it began.
    const before = ev.months.filter((m) => !wheel.some((s) => s.id === 'e-' + m.key));
    return [...before.map((m) => ({ id: 'e-' + m.key, title: m.title, n: m.rows.length })), ...wheel,
      { id: 'e-none', title: 'No date', n: ev.without.length, kind: 'none' }];
  }, [view, y, ev, today]);

  // What was asked for shows from its start, not from wherever the last list was scrolled to.
  const page = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null), up = useRef(Infinity);
  const over = useMemo((): Over => ({ el, up }), []);
  const sheet = useRef<HTMLDialogElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const top = page.current!.getBoundingClientRect().top + scrollY - bar(over);
    if (scrollY > top) scrollTo({ top, behavior: 'instant' });
  }, [wanted, view, over]);

  const chips = <Chips filters={filters} change={change} />;
  const showing = <>{summary(filters)} <b>{count === 1 ? '1 festival' : `${count} festivals`}</b></>;
  return (
    <div className="browse">
      <div className="over" ref={el}>
        {children}
        <div className="tools">
          <div className="views" role="group" aria-label="Show">
            {VIEWS.map(([v, name]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>)}
          </div>
          {chips}
          <p className="summary" role="status">
            <span>{showing}</span>
            {isFiltering(filters) && <button onClick={() => setFilters(noFilters)}>Show all</button>}
          </p>
        </div>
  
        <div className="head">
          <div className="find">
            <label className="search">
              <span className="hide">Search festivals by name or place</span>
              <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
              <input id="search" type="search" placeholder="Search festivals" autoComplete="off" enterKeyHint="search"
                value={filters.search} onChange={(e) => change({ search: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </label>
            <button className={isFiltering({ ...filters, search: '' }) ? 'adjust on' : 'adjust'} aria-label="Filters" onClick={() => sheet.current?.showModal()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h9m6 0h3M3 17h3m6 0h9" /><circle cx="15" cy="7" r="3" /><circle cx="9" cy="17" r="3" /></svg>
            </button>
          </div>
          {/* A fresh wheel for each order: the two hold different months. */}
          <MonthWheel key={view} stops={stops} over={over} pastOpen={pastOpen} openPast={() => openPast(true)} />
        </div>
      </div>

      <div ref={page}>
        {count === 0 ? (
          <Nothing>
            {elsewhere ? 'That festival is here, but the other filters hide it.'
              : wanted.search.trim() ? <>No festival matches “{wanted.search.trim()}”.</> : 'No festival clears the filters.'}
          </Nothing>
        ) : view === 'dates' ? <Dates y={ev} today={today} /> : <Deadlines y={y} pastOpen={pastOpen} openPast={openPast} />}
      </div>

      <dialog ref={sheet} className="sheet" aria-label="Filters" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <header>
            <button onClick={() => setFilters({ ...noFilters, search: filters.search })} disabled={!isFiltering({ ...filters, search: '' })}>Show all</button>
            <h2>Filters</h2>
            <button onClick={() => sheet.current?.close()}><b>Done</b></button>
          </header>
          {chips}
          <p>{showing}</p>
          <p className="fine">Top 50 is MovieMaker’s “50 Film Festivals Worth the Entry Fee”. Academy qualifying follows the
            Academy’s short film lists; BAFTA qualifying, BAFTA’s qualifying festivals list.</p>
        </div>
      </dialog>
    </div>
  );
}

function Chips({ filters, change }: { filters: Filters; change: (f: Partial<Filters>) => void }) {
  return (
    <div className="chips" role="group" aria-label="Filters">
      {CATEGORIES.map((c) => {
        const on = filters.categories.includes(c);
        return <Chip key={c} on={on} set={() => change({ categories: on ? filters.categories.filter((x) => x !== c) : [...filters.categories, c] })}>{CATEGORY_NAMES[c]}</Chip>;
      })}
      {(['us', 'international'] as Place[]).map((p) => (
        <Chip key={p} on={filters.place === p} set={() => change({ place: filters.place === p ? 'anywhere' : p })}>
          {p === 'us' ? 'United States' : 'International'}
        </Chip>
      ))}
      {LISTS.map(([k, name]) => <Chip key={k} on={filters[k]} set={() => change({ [k]: !filters[k] })}>{name}</Chip>)}
    </div>
  );
}

function Chip({ on, set, children }: { on: boolean; set: () => void; children: ReactNode }) {
  return <button className="chip" aria-pressed={on} onClick={set}>{children}</button>;
}

function Nothing({ children }: { children: ReactNode }) {
  return <div className="nothing"><i className="laurel" /><h2>Nothing to show</h2><p>{children}</p></div>;
}

function Name({ f }: { f: Festival }) {
  const brief = shorthand(f.name);
  return (
    <b className="name">
      {brief === f.name ? f.name : <><span className="wide">{f.name}</span><span className="narrow">{brief}</span></>}
      {f.academy && <svg className="statuette" viewBox="0 0 100 200" role="img" aria-label="Academy Award qualifying"><use href="#statuette" /></svg>}
    </b>
  );
}

function Row({ f, tone, children, side }: { f: Festival; tone?: string; children: ReactNode; side?: ReactNode }) {
  return (
    <li>
      <a className={`row ${tone ?? ''}`} href={`/festivals/${f.id}/`}>
        <Logo festival={f} />
        <span className="what"><Name f={f} /><small>{children}</small></span>
        {side && <span className="side">{side}</span>}
        <svg className="chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" /></svg>
      </a>
    </li>
  );
}

/** The day it closes, in its urgency's colour, then which Deadline and whose Categories. */
function EntryRow({ e }: { e: Entry }) {
  const fee = rowFee(e), where = place(e.festival);
  return (
    <Row f={e.festival} tone={urgency(e.daysLeft)} side={<><b>{daysLeft(e.daysLeft)}</b>{fee && <small>{fee}</small>}</>}>
      <b className="when">{dayShort(e.closes)}</b> · {detail(e.festival, e.tiers, e.categories, 2)}
      {where && <span className="wide"> · {where}</span>}
    </Row>
  );
}

function Section({ id, title, n, children }: { id: string; title: string; n: number; children: ReactNode }) {
  return <section className="month" id={id} aria-label={title}><h2>{title} <span>{n}</span></h2><ul>{children}</ul></section>;
}

/** Every month the wheel offers, those with nothing listed included. */
const stopsFor = (prefix: string, months: { key: string; rows: unknown[] }[], today: Day): Stop[] =>
  wheelMonths(months.map((m) => m.key), today).map((key) => ({
    id: prefix + key, title: monthTitle(key, today), n: months.find((m) => m.key === key)?.rows.length ?? 0,
  }));

function Deadlines({ y, pastOpen, openPast }: { y: ReturnType<typeof byDeadline>; pastOpen: boolean; openPast: (open: boolean) => void }) {
  return (
    <>
      {y.past.length > 0 && (
        <section className="month past" id="m-past" aria-label={`Past ${PAST_DAYS} Days`}>
          <h2><button aria-expanded={pastOpen} onClick={() => openPast(!pastOpen)}>
            Past {PAST_DAYS} Days <span>{y.past.length}</span><svg className="chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" /></svg>
          </button></h2>
          {pastOpen && <ul>{y.past.map((e) => <EntryRow key={e.festival.id} e={e} />)}</ul>}
        </section>
      )}
      {y.months.map((m) => (
        <Section key={m.key} id={'m-' + m.key} title={m.title} n={m.rows.length}>
          {m.rows.map((e) => <EntryRow key={e.festival.id} e={e} />)}
        </Section>
      ))}
      {y.undated.length > 0 && (
        <Section id="m-none" title="No deadline yet" n={y.undated.length}>
          {y.undated.map((u) => <Row key={u.festival.id} f={u.festival}>{undatedText(u)}<Where f={u.festival} /></Row>)}
        </Section>
      )}
    </>
  );
}

function Dates({ y, today }: { y: ReturnType<typeof byEvent>; today: Day }) {
  return (
    <>
      {y.months.map((m) => (
        <Section key={m.key} id={'e-' + m.key} title={m.title} n={m.rows.length}>
          {m.rows.map((r) => (
            <Row key={r.festival.id} f={r.festival}>
              {r.runs.from <= today && <b className="on-now">Now · </b>}<b className="when">{runs(r.runs)}</b>
              {place(r.festival) && ` · ${place(r.festival)}`}
            </Row>
          ))}
        </Section>
      ))}
      {y.without.length > 0 && (
        <Section id="e-none" title="No dates announced" n={y.without.length}>
          {y.without.map((f) => <Row key={f.id} f={f}>No dates announced<Where f={f} /></Row>)}
        </Section>
      )}
    </>
  );
}

const Where = ({ f }: { f: Festival }) => (place(f) ? <span className="wide"> · {place(f)}</span> : null);

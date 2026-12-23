import { Fragment, memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, dayFull, dayShort, daysLeft, detail, isFiltering, localToday, monthTitle, noFilters, place, portalName,
  rowFee, runs, undatedText, type Day, type Entry, type Feed, type Filters, type Place,
} from '../lib/rules';
import { kinds, lane, only, size, table, type Row, type Table } from '../lib/rows';
import Logo from './Logo';

type Toggle = [name: string, on: (f: Filters) => boolean, flip: (f: Filters) => Partial<Filters>];
const FILTERS: [title: string, toggles: Toggle[]][] = [
  ['Films', CATEGORIES.map((c): Toggle => [
    { short: 'Shorts', feature: 'Features', documentary: 'Documentaries', experimental: 'Experimental' }[c],
    (f) => f.categories.includes(c),
    (f) => ({ categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] }),
  ])],
  ['Where', ([['us', 'United States'], ['international', 'International']] as [Place, string][]).map(([p, name]): Toggle => [
    name, (f) => f.place === p, (f) => ({ place: f.place === p ? 'anywhere' : p }),
  ])],
  ['Counts for', ([['onlyAcademy', 'Academy'], ['onlyBafta', 'BAFTA'], ['onlyMovieMaker', 'MovieMaker 50']] as const).map(([k, name]): Toggle => [
    name, (f) => f[k], (f) => ({ [k]: !f[k] }),
  ])],
];
const FEES = [0, 25, 50, 75, 100];

// What's chosen is kept after the # in the address, so Back and a copied link restore it. A
// browser never sends that part to a server.
interface Chosen { filters: Filters; maxFee?: number }
const LISTS = ['onlyMovieMaker', 'onlyAcademy', 'onlyBafta'] as const;
function toHash({ filters: f, maxFee }: Chosen): string {
  const p = new URLSearchParams();
  if (f.search.trim()) p.set('q', f.search.trim());
  if (f.categories.length) p.set('for', f.categories.join(','));
  if (f.place !== 'anywhere') p.set('in', f.place);
  const lists = LISTS.filter((k) => f[k]).map((k) => k.slice(4).toLowerCase());
  if (lists.length) p.set('list', lists.join(','));
  if (maxFee !== undefined) p.set('fee', String(maxFee));
  return p.toString().replace(/%2C/g, ',');
}
function fromHash(hash: string): Chosen {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const lists = (p.get('list') ?? '').split(','), has = (k: string) => lists.includes(k.slice(4).toLowerCase());
  const at = p.get('in');
  return {
    filters: {
      search: p.get('q') ?? '',
      categories: (p.get('for') ?? '').split(',').filter((c) => (CATEGORIES as readonly string[]).includes(c)),
      place: at === 'us' || at === 'international' ? at : 'anywhere',
      onlyAcademy: has('onlyAcademy'), onlyBafta: has('onlyBafta'), onlyMovieMaker: has('onlyMovieMaker'),
    },
    maxFee: FEES.find((x) => String(x) === p.get('fee')),
  };
}

const say = (n: number) => (n === 1 ? '1 festival' : `${n} festivals`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A row's own id. A festival just closed can also be higher up, for its next deadline. */
const rowId = (r: Row) => (r.steps || r.undated ? 'r-' : 'p-') + r.f.id;
const SHOWN = 4; // the steps a row has room for
// Before the first paint in a browser; on the server there is nothing to measure.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** `children` is the page's own name and clock, which lead the header. */
export default function List({ feed, children }: { feed: Feed; children?: ReactNode }) {
  // The page is built with the feed's day; the visitor's own today takes over once it loads.
  const [today, setToday] = useState<Day>(feed.generated_on);
  const [chosen, setChosen] = useState<Chosen>({ filters: noFilters });
  const [opened, open] = useState<string>(); // the festival whose row is unfolded
  const [menu, openMenu] = useState(false);
  const [show, setShow] = useState<{ undated?: boolean; past?: boolean }>({}); // the two folded parts at the end
  const ready = useRef(false), find = useRef<HTMLInputElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const was = useRef(''); // what the list last showed, as in the address
  const held = useRef<{ id: string; top: number }>(undefined); // the row just pressed, and where it was
  const { filters, maxFee } = chosen;
  const change = (f: Partial<Filters>) => setChosen((old) => ({ ...old, filters: { ...old.filters, ...f } }));

  useEffect(() => {
    const restore = () => { const c = fromHash(location.hash); was.current = toHash(c); setChosen(c); }, wake = () => setToday(localToday());
    restore(); wake();
    addEventListener('hashchange', restore);
    document.addEventListener('visibilitychange', wake);
    return () => { removeEventListener('hashchange', restore); document.removeEventListener('visibilitychange', wake); };
  }, []);
  useEffect(() => {
    if (!ready.current) { ready.current = true; return; }
    const h = toHash(chosen);
    try { history.replaceState(null, '', h ? '#' + h : location.pathname); } catch { /* a frame may refuse */ }
  }, [chosen]);

  // Each set of kinds is worked out once a day; the other filters then only pick from its rows.
  const tables = useMemo(() => {
    const made = new Map<string, Table>();
    return (c: string[]) => {
      const k = [...c].sort().join();
      if (!made.has(k)) made.set(k, table(feed, today, c));
      return made.get(k)!;
    };
  }, [feed, today]);
  const wanted = useDeferredValue(chosen);
  const t = useMemo(() => only(tables(wanted.filters.categories), wanted.filters, wanted.maxFee), [tables, wanted]);
  const n = size(t);
  const asked = !!wanted.filters.search.trim();
  const undatedShown = show.undated ?? asked, pastShown = show.past ?? asked;

  const months = useMemo(() => {
    const made = new Map<string, Row[]>();
    for (const r of t.ahead) {
      const k = r.steps![0].closes.slice(0, 7);
      made.set(k, [...(made.get(k) ?? []), r]);
    }
    return [...made];
  }, [t]);

  // What was asked for shows from the top; what the address restored stays where the browser put it.
  const before = useRef(wanted);
  useEffect(() => {
    const now = toHash(wanted);
    if (before.current === wanted || was.current === now) return;
    before.current = wanted;
    was.current = now;
    if (scrollY) scrollTo({ top: 0, behavior: 'instant' });
  }, [wanted]);

  // Unfolding one row folds the last, so the row pressed is put back where it was.
  const pick = (id?: string) => {
    const el = id && document.getElementById(id);
    if (el) held.current = { id, top: el.getBoundingClientRect().top };
    open(id);
  };
  useBeforePaint(() => {
    const h = held.current, el = h && document.getElementById(h.id);
    held.current = undefined;
    if (el) scrollBy({ top: el.getBoundingClientRect().top - h.top, behavior: 'instant' });
  }, [opened]);

  // "/" goes to the search from anywhere; with a festival unfolded, the arrows move to the next one.
  const order = useMemo(() => [...t.ahead, ...(undatedShown ? t.undated : []), ...(pastShown ? t.past : [])].map(rowId), [t, undatedShown, pastShown]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const field = (e.target as Element).matches?.('input, select');
      if (e.key === '/' && !field) { e.preventDefault(); find.current?.focus(); find.current?.select(); }
      if (e.key === 'Escape' && menu) { openMenu(false); toggle.current?.focus(); return; }
      if (!opened || field) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (e.key === 'Escape') { document.getElementById(opened)?.focus(); open(undefined); }
      else if (step) {
        e.preventDefault();
        const id = order[Math.min(order.length - 1, Math.max(0, order.indexOf(opened) + step))];
        if (!id || id === opened) return;
        pick(id);
        document.getElementById(id)?.focus({ preventScroll: true });
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest' }));
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [opened, order, menu]);

  const press = (e: MouseEvent) => {
    const card = (e.target as Element).closest<HTMLElement>('[data-id]');
    // A new tab or window still gets the festival's own page.
    if (!card || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (card.id === opened) open(undefined); else pick(card.id);
  };
  const sieved = isFiltering(filters) || maxFee !== undefined;
  const picked = FILTERS.flatMap(([, g]) => g).filter(([, on]) => on(filters)).length + (maxFee === undefined ? 0 : 1);
  const clear = () => setChosen({ filters: noFilters });
  const row = (r: Row) => (
    <Fragment key={r.f.id}>
      <Line r={r} on={rowId(r) === opened} />
      {rowId(r) === opened && <Unfolded r={r} feed={feed} today={today} chosen={wanted.filters.categories.length > 0} />}
    </Fragment>
  );

  return (
    <div className="home">
      <header className="top">
        {children}
        <label className="search">
          <span className="hide">Search festivals by name or place</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
          <input id="search" ref={find} type="search" placeholder="Name, city or country" autoComplete="off" enterKeyHint="search"
            value={filters.search} onChange={(e) => change({ search: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <div className="tools">
          <p role="status" className={sieved ? undefined : 'hide'}>{say(n)}</p>
          {sieved && <button className="clear" onClick={clear}>Clear</button>}
          <button className="sift" ref={toggle} aria-label={picked ? `Filters, ${picked} on` : 'Filters'} aria-expanded={menu} aria-controls="sieve" onClick={() => openMenu(!menu)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M6 10.5h8M8.5 15h3" /></svg><span>Filters</span>{picked > 0 && <b>{picked}</b>}</button>
        </div>
        <div className="sieve" id="sieve" role="group" aria-label="Filters" hidden={!menu}>
          {FILTERS.map(([title, g]) => <div key={title} role="group" aria-label={title}><b>{title}</b>{g.map(([name, on, flip]) => (
            <button key={name} aria-pressed={on(filters)} onClick={() => change(flip(filters))}>{name}</button>))}</div>)}
          <div role="group" aria-label="Highest entry fee"><b>Fee</b>{FEES.map((x) => (
            <button key={x} aria-pressed={maxFee === x} onClick={() => setChosen((old) => ({ ...old, maxFee: old.maxFee === x ? undefined : x }))}>{x ? `Up to ${x}` : 'Free'}</button>))}
            <small>In each festival’s own currency. Festivals with no published fee are hidden.</small></div>
          <footer><button className="clear" disabled={!sieved} onClick={clear}>Clear</button><button className="go" onClick={() => openMenu(false)}>Show {say(n)}</button></footer>
        </div>
      </header>
      {menu && <div className="away" onClick={() => openMenu(false)} />}

      <div className="list" onClick={press}>
        {months.map(([key, rows]) => (
          <section key={key}>
            <h2>{monthTitle(key, today)} <span>{rows.length}</span></h2>
            {rows.map(row)}
          </section>
        ))}
        {!n && <p className="nothing">Nothing matches. Try fewer filters, or another spelling.</p>}
        {t.undated.length > 0 && (
          <details open={undatedShown} onToggle={(e) => { const undated = e.currentTarget.open; if (undated !== undatedShown) setShow((old) => ({ ...old, undated })); }}>
            <summary><h2>No date yet <span>{t.undated.length}</span></h2></summary>
            {t.undated.map(row)}
          </details>)}
        {t.past.length > 0 && (
          <details open={pastShown} onToggle={(e) => { const past = e.currentTarget.open; if (past !== pastShown) setShow((old) => ({ ...old, past })); }}>
            <summary><h2>Closed in the past {PAST_DAYS} days <span>{t.past.length}</span></h2></summary>
            {t.past.map(row)}
          </details>)}
      </div>
    </div>
  );
}

/** One festival: its name, then every deadline still ahead of it as a step, the nearest first. */
const Line = memo(function Line({ r, on }: { r: Row; on: boolean }) {
  const { f, steps = [], entry } = r;
  const where = f.city ? [f.city, f.region && f.country === 'United States' ? f.region : f.country].filter(Boolean).join(', ') : place(f);
  const end = f.name.lastIndexOf(' ') + 1; // the statuette stays with the last word
  const shown = steps.length > SHOWN ? steps.slice(0, SHOWN - 1) : steps, rest = steps.length - shown.length;
  const known = r.undated ? undatedText(r.undated) : !steps.length && entry ? `Closed ${dayShort(entry.closes)}` : '';
  return (
    <a className={on ? 'row on' : 'row'} id={rowId(r)} data-id={f.id} href={`/festivals/${f.id}/`} aria-expanded={on}>
      <Logo festival={f} />
      <span className="what">
        <strong>{f.academy
          ? <>{f.name.slice(0, end)}<span className="keep">{f.name.slice(end)}<svg className="statuette" viewBox="0 0 100 200" role="img" aria-label="Academy Award qualifying"><use href="#statuette" /></svg></span></>
          : f.name}</strong>
        {where && <small>{where}</small>}
      </span>
      {known ? <span className="known">{known}</span> : (
        <span className="steps">
          {shown.map((e) => <Step key={e.closes} e={e} kind={kinds(steps, e)} />)}
          {rest > 0 && <span className="step"><b>+{rest}</b><small>more</small></span>}
        </span>)}
    </a>
  );
}, (a, b) => a.r === b.r && a.on === b.on);

function Step({ e, kind }: { e: Entry; kind: string }) {
  const about = [e.tiers.map(cap).join(', '), rowFee(e)].filter(Boolean);
  return (
    <span className={'step ' + lane(e.daysLeft)}>
      <b>{dayShort(e.closes)}<span className="hide">, {daysLeft(e.daysLeft)}</span></b>
      <small>{(about.length ? about : ['Deadline']).map((x) => <span key={x}>{x}</span>)}</small>
      {kind && <small>{kind}</small>}
    </span>
  );
}

/** Everything ahead for a festival, unfolded under its row without leaving the page. */
function Unfolded({ r, feed, today, chosen }: { r: Row; feed: Feed; today: Day; chosen: boolean }) {
  const { f } = r;
  // With kinds of film chosen the row holds only theirs; here every deadline shows.
  const days = useMemo(() => (chosen ? table({ ...feed, festivals: [f] }, today, []).ahead[0]?.steps : r.steps) ?? [], [chosen, f, feed, r, today]);
  const portal = portalName(f);
  const lists = [f.academy && 'Academy qualifying', f.bafta && 'BAFTA qualifying', f.moviemaker_year && 'MovieMaker Top 50'].filter(Boolean);
  return (
    <div className="unfolded" role="group" aria-label={f.name}>
      {days.length > 0 && <ol>{days.map((e) => (
        <li key={e.closes}><b className={'chip ' + lane(e.daysLeft)}>{cap(daysLeft(e.daysLeft))}</b>
          <div><b>{dayFull(e.closes)}</b><small>{detail(f, e.tiers, e.categories)}</small></div><span>{rowFee(e)}</span></li>
      ))}</ol>}
      {r.runs && <p className="fact">Festival runs <b>{runs(r.runs)}</b></p>}
      {lists.length > 0 && <p className="fact">Counts for <b>{lists.join(', ')}</b></p>}
      <div className="links">
        {f.submit && f.entry !== 'none' && <a className="go" href={f.submit} rel="noopener">{portal ? `Submit on ${portal}` : 'Submit'} <span aria-hidden="true">↗</span></a>}
        <a href={`/festivals/${f.id}/`}>Full page</a>
      </div>
    </div>
  );
}

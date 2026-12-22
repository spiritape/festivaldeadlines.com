import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, dayFull, dayShort, daysLeft, deck, detail, isFiltering, localToday, money, noFilters, place, portalName,
  rowFee, runs, shorthand, undatedText, type Day, type Feed, type Festival, type Filters, type Place,
} from '../lib/rules';
import { LANES, lane, only, size, table, type Row, type Table } from '../lib/rows';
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
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `children` is the page's own name and clock, which lead the header. */
export default function Lanes({ feed, children }: { feed: Feed; children?: ReactNode }) {
  // The page is built with the feed's day; the visitor's own today takes over once it loads.
  const [today, setToday] = useState<Day>(feed.generated_on);
  const [chosen, setChosen] = useState<Chosen>({ filters: noFilters });
  const [opened, open] = useState<string>();
  const [menu, openMenu] = useState(false);
  const [pastOpen, openPast] = useState(false);
  const [at, setAt] = useState(0); // the lane a phone shows
  const ready = useRef(false), box = useRef<HTMLDivElement>(null), find = useRef<HTMLInputElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const { filters, maxFee } = chosen;
  const change = (f: Partial<Filters>) => setChosen((old) => ({ ...old, filters: { ...old.filters, ...f } }));

  useEffect(() => {
    const restore = () => setChosen(fromHash(location.hash)), wake = () => setToday(localToday());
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
  const lanes = useMemo(() => LANES.map((l) => ({ ...l, rows: t.ahead.filter((r) => lane(r.entry!.daysLeft) === l.id) })), [t]);
  const pastShown = pastOpen || !!wanted.filters.search.trim();

  // What was asked for shows from the top of each lane; a phone turns to the first lane with something in it.
  const first = useRef(true);
  const turn = (i: number, smooth = true) => box.current!.scrollTo({ left: i * box.current!.clientWidth, behavior: smooth && !still() ? 'smooth' : 'instant' });
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    for (const el of box.current!.children) el.scrollTop = 0;
    const i = lanes.findIndex((l) => l.rows.length);
    turn(i >= 0 ? i : t.undated.length + t.past.length ? 3 : 0, false);
  }, [wanted]);

  // "/" goes to the search from anywhere; with a festival open, the arrows walk the rows.
  const order = useMemo(() => [...lanes.flatMap((l) => l.rows), ...t.undated, ...(pastShown ? t.past : [])].map((r) => r.f.id), [lanes, t, pastShown]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const field = (e.target as Element).matches?.('input, select');
      if (e.key === '/' && !field) { e.preventDefault(); find.current?.focus(); find.current?.select(); }
      if (e.key === 'Escape' && menu) { openMenu(false); toggle.current?.focus(); return; }
      if (!opened) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (e.key === 'Escape') open(undefined);
      else if (step && !(e.target as Element).matches?.('select')) {
        e.preventDefault();
        const id = order[Math.min(order.length - 1, Math.max(0, order.indexOf(opened) + step))];
        if (!id) return;
        open(id);
        document.getElementById('r-' + id)?.scrollIntoView({ block: 'nearest' });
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
    open(card.dataset.id === opened ? undefined : card.dataset.id);
  };
  const sieved = isFiltering(filters) || maxFee !== undefined;
  const picked = FILTERS.flatMap(([, g]) => g).filter(([, on]) => on(filters)).length + (maxFee === undefined ? 0 : 1);
  const clear = () => setChosen({ filters: noFilters });
  const shown = opened ? feed.festivals.find((f) => f.id === opened) : undefined;
  // The panel opens on the far side from the festival pressed, so both stay in view.
  const right = !!opened && !lanes.slice(0, 2).some((l) => l.rows.some((r) => r.f.id === opened));

  return (
    <div className="home">
      <header className="top">
        <label className={filters.search ? 'search full' : 'search'}>
          <span className="hide">Search festivals by name or place</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
          <input id="search" ref={find} type="search" placeholder="Name, city or country" autoComplete="off" enterKeyHint="search"
            value={filters.search} onChange={(e) => change({ search: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <kbd aria-hidden="true">/</kbd>
        </label>
        {children}
        <div className="tools">
          <p role="status" className={sieved ? undefined : 'hide'}>{say(n)}</p>
          {sieved && <button className="clear" onClick={clear}>Clear</button>}
          <button className="sift" ref={toggle} aria-expanded={menu} aria-controls="sieve" onClick={() => openMenu(!menu)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M6 10.5h8M8.5 15h3" /></svg><span>Filters</span>{picked > 0 && <b>{picked}</b>}</button>
        </div>
      </header>
      {menu && <div className="away" onClick={() => openMenu(false)} />}
      <div className="sieve" id="sieve" role="group" aria-label="Filters" hidden={!menu}>
        {FILTERS.map(([title, g]) => <div key={title} role="group" aria-label={title}><b>{title}</b>{g.map(([name, on, flip]) => (
          <button key={name} aria-pressed={on(filters)} onClick={() => change(flip(filters))}>{name}</button>))}</div>)}
        <div role="group" aria-label="Highest entry fee"><b>Fee</b>{FEES.map((x) => (
          <button key={x} aria-pressed={maxFee === x} onClick={() => setChosen((old) => ({ ...old, maxFee: old.maxFee === x ? undefined : x }))}>{x ? `Up to ${x}` : 'Free'}</button>))}
          <small>In each festival’s own currency. Festivals with no published fee are hidden.</small></div>
        <footer><button className="clear" disabled={!sieved} onClick={clear}>Clear</button><button className="go" onClick={() => openMenu(false)}>Show {say(n)}</button></footer>
      </div>
      <div className="tabs" role="group" aria-label="How soon">{lanes.map((l, i) => (
        <button key={l.id} className={l.id} aria-pressed={i === at} onClick={() => turn(i)}>{l.short}<b>{l.rows.length}</b></button>))}</div>

      <main className="lanes" ref={box} onClick={press} onScroll={(e) => { const b = e.currentTarget; if (e.target === b) setAt(Math.round(b.scrollLeft / b.clientWidth)); }}>
        {lanes.map((l) => (
          <section key={l.id} className={'lane ' + l.id} aria-label={l.name}>
            <h2>{l.name} <span>{l.rows.length}</span></h2>
            {l.rows.map((r) => <Card key={r.f.id} r={r} at={l.id} on={r.f.id === opened} />)}
            {!l.rows.length && <p className="nothing">{n || !sieved ? 'Nothing closes here.' : 'Nothing matches. Try fewer filters, or another spelling.'}</p>}
            {l.id === 'later' && t.undated.length > 0 && <>
              <h3>No date yet <span>{t.undated.length}</span></h3>
              {t.undated.map((r) => <Card key={r.f.id} r={r} at="later" on={r.f.id === opened} />)}</>}
            {l.id === 'later' && t.past.length > 0 && <>
              <h3><button aria-expanded={pastShown} onClick={() => openPast(!pastOpen)}>Closed in the past {PAST_DAYS} days <span>{t.past.length}</span></button></h3>
              {pastShown && t.past.map((r) => <Card key={r.f.id} r={r} at="later" on={r.f.id === opened} />)}</>}
          </section>
        ))}
      </main>
      {shown && <Pane f={shown} feed={feed} today={today} left={right} close={() => open(undefined)} />}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

/** One festival: everything worth knowing in the first lane, less in each one after. */
const Card = memo(function Card({ r, at, on }: { r: Row; at: (typeof LANES)[number]['id']; on: boolean }) {
  const { f, entry: e } = r, n = e?.daysLeft ?? 0, loud = at === 'now', brief = at === 'later';
  const where = f.city ? [f.city, f.region && f.country === 'United States' ? f.region : f.country].filter(Boolean).join(', ') : place(f);
  const tier = e?.tiers.map(cap).join(', '), lists = [f.academy && 'Academy', f.bafta && 'BAFTA', f.moviemaker_year && 'MovieMaker 50'].filter(Boolean);
  const name = loud ? f.name : shorthand(f.name), end = name.lastIndexOf(' ') + 1; // the statuette stays with the last word
  const kinds = e && loud ? detail(f, [], e.categories).replace('By invitation · ', '') : '';
  const day = r.runs && (r.runs.precision === 'day' ? (r.runs.approximate ? 'about ' : '') + dayShort(r.runs.from) : runs(r.runs));
  const left = !e ? '' : n < 0 ? 'Closed' : loud && n > 1 ? `${n} days` : loud ? cap(daysLeft(n)) : at === 'soon' ? `${n} days` : dayShort(e.closes);
  const fee = r.feeText && <span className="fee">{r.feeText}{r.next && <i>, then {money(r.next)}</i>}</span>;
  return (
    <a className={['card', on && 'on'].filter(Boolean).join(' ')} id={'r-' + f.id} data-id={f.id} href={`/festivals/${f.id}/`}>
      <Logo festival={f} />
      <em>{left}</em>
      <span className="what">
        <strong title={f.name}>{f.academy && !loud
          ? <>{name.slice(0, end)}<span className="keep">{name.slice(end)}<svg className="statuette" viewBox="0 0 100 200" role="img" aria-label="Academy Award qualifying"><use href="#statuette" /></svg></span></>
          : name}</strong>
        {loud && e
          ? <><small className="when"><b>{weekday.format(new Date(e.closes))} {dayShort(e.closes)}</b>{[tier, where].filter(Boolean).map((x) => ' · ' + x)}</small>
            {kinds && <small>{kinds}</small>}</>
          : <small>{e ? [at === 'soon' && dayShort(e.closes), at === 'soon' && tier, where].filter(Boolean).join(' · ') : [where, undatedText(r.undated!)].filter(Boolean).join(' · ')}</small>}
        {(fee || (loud && day)) && !(brief && !fee) && <small className="more">{fee}{loud && day && <span>Runs {day}</span>}</small>}
        {loud && lists.length > 0 && <small className="lists">{lists.map((x) => <span key={String(x)}>{x}</span>)}</small>}
      </span>
    </a>
  );
}, (a, b) => a.r === b.r && a.on === b.on && a.at === b.at);

/** A festival beside the lanes: every deadline still ahead of it, without leaving the page. */
function Pane({ f, feed, today, left, close }: { f: Festival; feed: Feed; today: Day; left: boolean; close: () => void }) {
  const days = useMemo(() => deck({ ...feed, festivals: [f] }, today).entries.filter((e) => e.daysLeft >= 0), [f, feed, today]);
  const undated = useMemo(() => deck({ ...feed, festivals: [f] }, today).undated[0], [f, feed, today]);
  const event = feed.events.filter((e) => e.festival === f.id && e.runs && e.runs.to >= today).sort((a, b) => (a.runs!.from < b.runs!.from ? -1 : 1))[0];
  const portal = portalName(f), where = place(f);
  const lists = [f.academy && 'Academy qualifying', f.bafta && 'BAFTA qualifying', f.moviemaker_year && 'MovieMaker Top 50'].filter(Boolean);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current!.scrollTop = 0; }, [f]);
  return (
    <>
      <div className="shade" onClick={close} />
      <aside className={left ? 'pane left' : 'pane'} ref={box} aria-label={f.name}>
        <button className="x" onClick={close} aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" /></svg></button>
        <header><Logo key={f.id} festival={f} /><div><h2>{f.name}</h2>{where && <p>{where}</p>}</div></header>
        {days.length ? <ol>{days.map((e) => (
          <li key={e.closes}><b className={'chip ' + lane(e.daysLeft)}>{e.daysLeft || 'Today'}</b>
            <div><b>{dayFull(e.closes)}</b><small>{detail(f, e.tiers, e.categories)}</small></div><span>{rowFee(e)}</span></li>
        ))}</ol> : undated && <p className="known">{undatedText(undated)}</p>}
        {event && <p className="fact">Festival runs <b>{runs(event.runs!)}</b></p>}
        {lists.length > 0 && <p className="fact">Counts for <b>{lists.join(', ')}</b></p>}
        <div className="links">
          {f.submit && f.entry !== 'none' && <a className="go" href={f.submit} rel="noopener">{portal ? `Submit on ${portal}` : 'Submit'} <span aria-hidden="true">↗</span></a>}
          <a href={`/festivals/${f.id}/`}>Full page</a>
        </div>
      </aside>
    </>
  );
}

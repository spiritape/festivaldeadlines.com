import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, dayFull, dayShort, daysLeft, deck, detail, isFiltering, localToday, money, monthTitle, noFilters, place, portalName,
  rowFee, runs, shorthand, undatedText, wheelMonths, type Day, type Feed, type Festival, type Filters, type Place,
} from '../lib/rules';
import { heat, only, size, sorted, table, SORTS, type Row, type Sort, type Table } from '../lib/ledger';
import Logo from './Logo';

const FACETS: { title: string; items: [name: string, on: (f: Filters) => boolean, flip: (f: Filters) => Partial<Filters>, alone: Partial<Filters>][] }[] = [
  { title: 'Your film', items: CATEGORIES.map((c) => [
    { short: 'Shorts', feature: 'Features', documentary: 'Documentaries', experimental: 'Experimental' }[c],
    (f) => f.categories.includes(c),
    (f) => ({ categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] }),
    { categories: [c] },
  ]) },
  { title: 'Where', items: ([['us', 'United States'], ['international', 'International']] as [Place, string][]).map(([p, name]) => [
    name, (f) => f.place === p, (f) => ({ place: f.place === p ? 'anywhere' : p }), { place: p },
  ]) },
  { title: 'Counts for', items: ([['onlyAcademy', 'Academy Awards'], ['onlyBafta', 'BAFTA'], ['onlyMovieMaker', 'MovieMaker Top 50']] as const).map(([k, name]) => [
    name, (f) => f[k], (f) => ({ [k]: !f[k] }), { [k]: true },
  ]) },
];
const COLUMNS: [title: string, cls: string, sort?: Sort][] = [
  ['Closes', 'closes', 'closes'], ['Days', 'days'], ['Festival', 'fest', 'name'], ['Place', 'place', 'place'], ['Deadline', 'tier'],
  ['Open to', 'cats'], ['Fee', 'fee', 'fee'], ['Next fee', 'next', 'next'], ['Festival runs', 'runs', 'runs'],
];
const SORT_NAMES: Record<Sort, string> = { closes: 'Closing soonest', name: 'Name', place: 'Country', fee: 'Lowest fee', next: 'Next fee', runs: 'Festival date' };
const TOP = 160, STEP = 10; // the fee slider: its far end is any fee

// What's chosen is kept after the # in the address, so Back and a copied link restore it. A
// browser never sends that part to a server.
interface Chosen { filters: Filters; maxFee?: number; sort: Sort; down: boolean }
const LISTS = ['onlyMovieMaker', 'onlyAcademy', 'onlyBafta'] as const;
const start: Chosen = { filters: noFilters, sort: 'closes', down: false };
function toHash({ filters: f, maxFee, sort, down }: Chosen): string {
  const p = new URLSearchParams();
  if (f.search.trim()) p.set('q', f.search.trim());
  if (f.categories.length) p.set('for', f.categories.join(','));
  if (f.place !== 'anywhere') p.set('in', f.place);
  const lists = LISTS.filter((k) => f[k]).map((k) => k.slice(4).toLowerCase());
  if (lists.length) p.set('list', lists.join(','));
  if (maxFee !== undefined) p.set('fee', String(maxFee));
  if (sort !== 'closes' || down) p.set('sort', (down ? '-' : '') + sort);
  return p.toString().replace(/%2C/g, ',');
}
function fromHash(hash: string): Chosen {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const lists = (p.get('list') ?? '').split(','), has = (k: string) => lists.includes(k.slice(4).toLowerCase());
  const at = p.get('in'), fee = Number(p.get('fee') ?? NaN), s = p.get('sort') ?? '';
  // A link to the old "Festival Dates" view lands on the same order.
  const sort = SORTS.find((x) => x === s.replace('-', '')) ?? (p.get('view') === 'dates' ? 'runs' : 'closes');
  return {
    filters: {
      search: p.get('q') ?? '',
      categories: (p.get('for') ?? '').split(',').filter((c) => (CATEGORIES as readonly string[]).includes(c)),
      place: at === 'us' || at === 'international' ? at : 'anywhere',
      onlyAcademy: has('onlyAcademy'), onlyBafta: has('onlyBafta'), onlyMovieMaker: has('onlyMovieMaker'),
    },
    maxFee: fee >= 0 && fee < TOP ? fee : undefined, sort, down: s.startsWith('-'),
  };
}

/** `children` is the page's own name and clock, which lead the header. */
export default function Ledger({ feed, children }: { feed: Feed; children?: ReactNode }) {
  // The page is built with the feed's day; the visitor's own today takes over once it loads.
  const [today, setToday] = useState<Day>(feed.generated_on);
  const [chosen, setChosen] = useState<Chosen>(start);
  const [opened, open] = useState<string>();
  const [pastOpen, openPast] = useState(false);
  const ready = useRef(false);
  const { filters, maxFee, sort, down } = chosen;
  const choose = (c: Partial<Chosen>) => setChosen((old) => ({ ...old, ...c }));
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
  const t = useMemo(() => only(tables(wanted.filters.categories), wanted.filters, wanted.maxFee), [tables, wanted.filters, wanted.maxFee]);
  const n = size(t);
  const counts = useMemo(() => FACETS.map((g) => g.items.map(([, , , alone]) => {
    const f = { ...wanted.filters, ...alone };
    return size(only(tables(f.categories), f, wanted.maxFee));
  })), [tables, wanted.filters, wanted.maxFee]);

  const groups = useMemo(() => grouped(t, wanted.sort, wanted.down, today), [t, wanted.sort, wanted.down, today]);
  const months = useMemo(() => {
    const at = new Map(groups.filter((g) => g.month).map((g) => [g.month!, g.rows.length]));
    return wheelMonths([...at.keys()].sort(), today).map((key) => ({ key, n: at.get(key) ?? 0 }));
  }, [groups, today]);

  // What was asked for shows from its start, not from wherever the last list was scrolled to.
  const body = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDialogElement>(null), find = useRef<HTMLInputElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const top = body.current!.offsetTop - stuck();
    if (scrollY > top) scrollTo({ top, behavior: 'instant' });
  }, [wanted]);

  // "/" goes to the search from anywhere; with a festival open, the arrows walk the rows.
  const order = useMemo(() => groups.flatMap((g) => (g.id === 'past' && !pastOpen ? [] : g.rows.map((r) => r.f.id))), [groups, pastOpen]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || sheet.current?.open) return;
      const typing = (e.target as Element).matches?.('input, select');
      if (e.key === '/' && !typing) { e.preventDefault(); find.current?.focus(); find.current?.select(); }
      if (!opened) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (e.key === 'Escape') open(undefined);
      else if (step && !(e.target as Element).matches?.('input[type=range], select')) {
        e.preventDefault();
        const id = order[Math.min(order.length - 1, Math.max(0, order.indexOf(opened) + step))];
        if (!id) return;
        open(id);
        document.getElementById('r-' + id)?.scrollIntoView({ block: 'nearest' });
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [opened, order]);

  const press = (e: MouseEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('tr[data-id]');
    // A new tab or window still gets the festival's own page.
    if (!row || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(row.dataset.id === opened ? undefined : row.dataset.id);
  };

  const sieved = isFiltering(filters) || maxFee !== undefined;
  const active = FACETS.flatMap((g) => g.items).filter(([, on]) => on(filters)).length + +(maxFee !== undefined);
  const clear = () => choose({ filters: noFilters, maxFee: undefined });
  const say = (k: number) => (k === 1 ? '1 festival' : `${k} festivals`);
  const facets = (where: string) => (
    <>
      {FACETS.map((g, i) => (
        <fieldset key={g.title}>
          <legend>{g.title}</legend>
          {g.items.map(([name, on, flip], j) => (
            <label key={name} className={counts[i][j] || on(filters) ? '' : 'none'}>
              <input type="checkbox" checked={on(filters)} onChange={() => change(flip(filters))} />{name}<i>{counts[i][j]}</i>
            </label>
          ))}
        </fieldset>
      ))}
      <fieldset className="fees">
        <legend>Entry fee</legend>
        <input id={'fee-' + where} type="range" aria-label="Highest entry fee" min={0} max={TOP} step={STEP} value={maxFee ?? TOP}
          aria-valuetext={maxFee === undefined ? 'Any' : `Up to ${maxFee}`}
          onChange={(e) => choose({ maxFee: +e.target.value >= TOP ? undefined : +e.target.value })} />
        <p><b>{maxFee === undefined ? 'Any' : maxFee === 0 ? 'Free only' : `Up to ${maxFee}`}</b>
          {maxFee !== undefined && ' in the festival’s own currency. Festivals with no published fee are hidden.'}</p>
      </fieldset>
    </>
  );
  const shown = opened ? feed.festivals.find((f) => f.id === opened) : undefined;

  return (
    <div className="ledger">
      <header className="top">
        {children}
        <label className="search">
          <span className="hide">Search festivals by name or place</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
          <input id="search" ref={find} type="search" placeholder="Search name, city or country" autoComplete="off" enterKeyHint="search"
            value={filters.search} onChange={(e) => change({ search: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <button className="adjust" onClick={() => sheet.current?.showModal()}>Filters{active > 0 && <b>{active}</b>}</button>
      </header>

      <nav className="facets" aria-label="Filters">
        <p role="status"><b>{say(n)}</b>{sieved && <button onClick={clear}>Clear all</button>}</p>
        {facets('side')}
      </nav>

      <div className="sheet-of" ref={body}>
        <div className="over">
          <Year months={months} by={wanted.sort === 'runs' ? 'runs' : 'closes'} listed={groups.some((g) => g.month)} today={today}
            back={() => choose({ sort: 'closes', down: false })} />
          <p className="brief"><b>{say(n)}</b>{sieved && <button onClick={clear}>Clear</button>}
            <label>Sort <select id="sort" value={sort} onChange={(e) => choose({ sort: e.target.value as Sort, down: false })}>
              {SORTS.filter((s) => s !== 'next').map((s) => <option key={s} value={s}>{SORT_NAMES[s]}</option>)}</select></label></p>
        </div>
        <table onClick={press}>
          <caption className="hide">Film festivals and their next submission deadline</caption>
          <thead><tr>{COLUMNS.map(([title, cls, by]) => (
            <th key={cls} scope="col" className={cls} aria-sort={by === sort ? (down ? 'descending' : 'ascending') : undefined}>
              {by ? <button onClick={() => choose(by === sort ? { down: !down } : { sort: by, down: false })}>{title}</button> : title}
            </th>
          ))}</tr></thead>
          {groups.map((g) => (
            <tbody key={g.id} id={'m-' + g.id} data-month={g.month}>
              {g.title && <tr className="group"><th colSpan={COLUMNS.length} scope="rowgroup">
                {g.id === 'past'
                  ? <button aria-expanded={pastOpen} onClick={() => openPast(!pastOpen)}>{g.title} <span>{g.rows.length}</span></button>
                  : <>{g.title} <span>{g.rows.length}</span></>}
              </th></tr>}
              {(g.id !== 'past' || pastOpen) && g.rows.map((r) => <Line key={r.f.id} r={r} on={r.f.id === opened} />)}
            </tbody>
          ))}
        </table>
        {n === 0 && <div className="nothing"><h2>Nothing matches</h2>
          <p>{filters.search.trim() && size(only(tables([]), { ...noFilters, search: filters.search })) > 0
            ? 'That festival is here, but the other filters hide it.' : 'Try fewer filters, or another spelling.'}</p>
          <button onClick={clear}>Clear all</button></div>}
      </div>

      {shown && <Pane f={shown} feed={feed} today={today} close={() => open(undefined)} />}

      <dialog ref={sheet} className="sheet" aria-label="Filters" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>{facets('sheet')}
          <p className="done">{sieved && <button onClick={clear}>Clear all</button>}<button className="go" onClick={() => sheet.current?.close()}>Show {say(n)}</button></p></div>
      </dialog>
    </div>
  );
}

interface Group { id: string; title?: string; month?: string; rows: Row[] }
/** By month while the order is a date's, soonest or latest first; one plain list otherwise. */
function grouped(t: Table, sort: Sort, down: boolean, today: Day): Group[] {
  const past = { id: 'past', title: `Closed in the past ${PAST_DAYS} days`, rows: t.past };
  const rows = sorted([...t.ahead, ...t.undated], sort, down);
  if (sort !== 'closes' && sort !== 'runs') return [{ id: 'all', rows }].filter((g) => g.rows.length);
  const m = new Map<string, Row[]>(), none: Row[] = [];
  for (const r of rows) {
    const day = sort === 'closes' ? r.entry?.closes : r.runs?.from;
    if (!day) { none.push(r); continue; }
    const k = day.slice(0, 7), xs = m.get(k);
    if (xs) xs.push(r); else m.set(k, [r]);
  }
  return [
    ...(sort === 'closes' ? [past] : []),
    ...[...m].map(([month, rows]) => ({ id: month, month, title: monthTitle(month, today), rows })),
    { id: 'none', title: sort === 'closes' ? 'No deadline yet' : 'No dates announced', rows: none },
  ].filter((g) => g.rows.length);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One festival. Drawn again only when something in it has changed. */
const Line = memo(function Line({ r, on }: { r: Row; on: boolean }) {
  const { f, entry: e } = r, brief = shorthand(f.name), where = place(f), n = e?.daysLeft;
  const tier = e ? e.tiers.map(cap).join(' · ') : '';
  const kinds = e ? detail(f, [], e.categories).replace('By invitation · ', '') : '';
  const day = r.runs && (r.runs.precision === 'day' ? (r.runs.approximate ? '~' : '') + dayShort(r.runs.from) : runs(r.runs));
  return (
    <tr id={'r-' + f.id} data-id={f.id} className={[on && 'on', !e && 'undated'].filter(Boolean).join(' ') || undefined}>
      <td className="closes">{e ? dayShort(e.closes) : ''}</td>
      <td className="days">{n !== undefined && <b className={heat(n)} title={cap(daysLeft(n))}>{n === 0 ? 'Today' : Math.abs(n)}</b>}</td>
      <td className="fest"><a href={`/festivals/${f.id}/`}><Logo festival={f} />
        <span><b title={f.name}><span className="wide">{f.name}</span><span className="narrow">{brief}</span></b>
          {f.academy && <svg className="statuette" viewBox="0 0 100 200" role="img" aria-label="Academy Award qualifying"><use href="#statuette" /></svg>}
          <small>{e ? [dayShort(e.closes), tier, f.city ?? f.country].filter(Boolean).join(' · ') : undatedText(r.undated!)}</small></span></a></td>
      <td className="place" title={where}>{f.city ? [f.city, f.region && f.country === 'United States' ? f.region : f.country].filter(Boolean).join(', ') : where}</td>
      <td className="tier">{e ? tier || '–' : undatedText(r.undated!)}</td>
      <td className="cats" title={kinds}>{kinds}</td>
      <td className="fee">{r.feeText}</td>
      <td className="next">{r.next && money(r.next)}</td>
      <td className="runs">{day}</td>
    </tr>
  );
}, (a, b) => a.r === b.r && a.on === b.on);

/** What stays over the rows: on a computer the header, the year and the headings; on a phone the year. */
const stuck = () => [...document.querySelectorAll<HTMLElement>('.top, .over, thead')]
  .filter((e) => getComputedStyle(e).position === 'sticky' || getComputedStyle(e.querySelector('th') ?? e).position === 'sticky')
  .reduce((h, e) => h + e.offsetHeight, 0);

/** The year at a glance: a bar for each month, as tall as it is busy. Press or drag along it and the
 *  rows keep up; scroll the rows and it follows. */
function Year({ months, by, listed, today, back }: {
  months: { key: string; n: number }[]; by: 'closes' | 'runs'; listed: boolean; today: Day; back: () => void;
}) {
  const [at, set] = useState(months[0].key);
  const top = Math.max(1, ...months.map((m) => m.n));
  const el = useRef<HTMLDivElement>(null), held = useRef(false);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const y = stuck() + 4;
      let now = months.find((m) => m.n)?.key ?? months[0].key;
      for (const b of document.querySelectorAll<HTMLElement>('tbody[data-month]')) if (b.getBoundingClientRect().top <= y) now = b.dataset.month!;
      if (!held.current) set(now);
    };
    const soon = () => { frame ||= requestAnimationFrame(look); };
    look();
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => { cancelAnimationFrame(frame); removeEventListener('scroll', soon); removeEventListener('resize', soon); };
  }, [months]);

  const go = (i: number) => {
    const m = months[Math.max(0, Math.min(months.length - 1, i))], b = document.getElementById('m-' + m.key);
    if (!b) return;
    set(m.key);
    scrollTo({ top: Math.ceil(b.getBoundingClientRect().top + scrollY - stuck() + 1), behavior: 'instant' });
  };
  const point = (x: number) => { const r = el.current!.getBoundingClientRect(); go(Math.floor(((x - r.left) / r.width) * months.length)); };
  const i = Math.max(0, months.findIndex((m) => m.key === at));
  if (!listed) return <p className="year-off"><button onClick={back}>Back to closing dates</button></p>;
  return (
    <div className="year" ref={el} role="slider" tabIndex={0} aria-label={by === 'closes' ? 'Closing month' : 'Festival month'}
      aria-valuemin={0} aria-valuemax={months.length - 1} aria-valuenow={i} aria-valuetext={`${monthTitle(at, today)}, ${months[i].n} festivals`}
      onPointerDown={(e) => { if (e.button) return; held.current = true; e.currentTarget.setPointerCapture(e.pointerId); point(e.clientX); }}
      onPointerMove={(e) => { if (held.current) point(e.clientX); }}
      onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        let j = i + step;
        while (months[j] && !months[j].n) j += step;
        if (months[j]) go(j);
      }}>
      {months.map((m) => (
        <span key={m.key} className={m.key === at ? 'on' : m.n ? undefined : 'none'} title={`${monthTitle(m.key, today)}: ${m.n}`}>
          <i style={{ height: m.n ? 4 + Math.sqrt(m.n / top) * 20 : 1 }} />{monthTitle(m.key, today).slice(0, 3)}
        </span>
      ))}
    </div>
  );
}

/** A festival beside the table: every deadline still ahead of it, without leaving the page. */
function Pane({ f, feed, today, close }: { f: Festival; feed: Feed; today: Day; close: () => void }) {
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
      <aside className="pane" ref={box} aria-label={f.name}>
        <button className="x" onClick={close} aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" /></svg></button>
        <header><Logo key={f.id} festival={f} /><div><h2>{f.name}</h2>{where && <p>{where}</p>}</div></header>
        {days.length ? <ol>{days.map((e) => (
          <li key={e.closes}><b className={'chip ' + heat(e.daysLeft)}>{e.daysLeft || 'Today'}</b>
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

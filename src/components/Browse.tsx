import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import {
  CATEGORIES, PAST_DAYS, byDeadline, byEvent, dayShort, deck, detail, isFiltering, localToday, matches, monthTitle,
  noFilters, place, runs, shorthand, summary, undatedText, urgency, wheelMonths,
  type Day, type Deck, type Entry, type Feed, type Festival, type Filters,
} from '../lib/rules';
import { freshen } from '../lib/live';
import Icon, { AppStore, ChipMark, type ChipIcon } from './Icon';
import Logo from './Logo';
import MonthWheel, { bar, type Stop } from './MonthWheel';

// The iPhone app's home (HomeView.swift, YearView.swift): one year in two orders, turned by the title,
// under the month wheel. A computer has room for the app's other screens beside it, so its filters stay
// open on the left and the festival's card on the right.
type Order = 'deadlines' | 'dates';
const CATEGORY_NAMES: Record<string, string> = {
  short: 'Shorts', feature: 'Features', documentary: 'Documentaries', experimental: 'Experimental',
};
const LISTS = [['onlyMovieMaker', 'Top 50'], ['onlyAcademy', 'Academy qualifying'], ['onlyBafta', 'BAFTA qualifying']] as const;
const FEES = [0, 25, 50, 75, 100];
const WIDE = '(min-width: 1120px)'; // as in site.css

// What's chosen is kept after the # in the address, so Back and a copied link restore it. A
// browser never sends that part to a server.
interface Chosen { order: Order; filters: Filters; maxFee?: number }
const all: Chosen = { order: 'deadlines', filters: noFilters };
function toHash({ order, filters: f, maxFee }: Chosen): string {
  const p = new URLSearchParams();
  if (order !== 'deadlines') p.set('view', order);
  if (f.search.trim()) p.set('q', f.search.trim());
  if (f.categories.length) p.set('for', f.categories.join(','));
  if (f.place !== 'anywhere') p.set('in', f.place);
  const lists = LISTS.filter(([k]) => f[k]).map(([k]) => k.slice(4).toLowerCase());
  if (lists.length) p.set('list', lists.join(','));
  if (maxFee !== undefined) p.set('fee', String(maxFee));
  return p.toString().replace(/%2C/g, ',');
}
function fromHash(hash: string): Chosen {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const lists = (p.get('list') ?? '').split(','), has = (k: string) => lists.includes(k.slice(4).toLowerCase());
  const at = p.get('in');
  return {
    order: p.get('view') === 'dates' ? 'dates' : 'deadlines',
    filters: {
      search: p.get('q') ?? '',
      categories: (p.get('for') ?? '').split(',').filter((c) => (CATEGORIES as readonly string[]).includes(c)),
      place: at === 'us' || at === 'international' ? at : 'anywhere',
      onlyAcademy: has('onlyAcademy'), onlyBafta: has('onlyBafta'), onlyMovieMaker: has('onlyMovieMaker'),
    },
    maxFee: FEES.find((x) => String(x) === p.get('fee')),
  };
}

/** Only the festivals whose next deadline costs no more than this, in each one's own currency. */
function within(d: Deck, maxFee?: number): Deck {
  if (maxFee === undefined) return d;
  const next = new Map<string, Entry>();
  for (const e of d.entries) if (e.daysLeft >= 0 && !next.has(e.festival.id)) next.set(e.festival.id, e);
  const cheap = (e: Entry) => {
    const fees = (next.get(e.festival.id) ?? e).deadlines.flatMap((x) => x.fee ?? []);
    return fees.length > 0 && fees.every((x) => x.currency === fees[0].currency) && Math.min(...fees.map((x) => x.amount)) <= maxFee;
  };
  return { entries: d.entries.filter(cheap), undated: [] };
}

const say = (n: number) => (n === 1 ? '1 festival' : `${n} festivals`);

/** `children` is the site's clock and name, which only a computer's screen has room for. */
export default function Browse({ feed, children }: { feed: Feed; children?: ReactNode }) {
  // The page is built with the feed's day; the visitor's own today takes over once it loads.
  const [today, setToday] = useState<Day>(feed.generated_on);
  const [chosen, choose] = useState<Chosen>(all);
  const [pastOpen, openPast] = useState(false);
  const [wide, setWide] = useState(false);
  const [picked, pick] = useState<string>();
  const { filters, maxFee, order } = chosen;
  const change = (f: Partial<Filters>) => choose((old) => ({ ...old, filters: { ...old.filters, ...f } }));
  const ready = useRef(false), was = useRef('');

  useEffect(() => {
    const restore = () => { const c = fromHash(location.hash); was.current = toHash(c); choose(c); };
    const wake = () => setToday(localToday());
    const room = matchMedia(WIDE), resized = () => setWide(room.matches);
    restore(); wake(); resized();
    addEventListener('hashchange', restore);
    document.addEventListener('visibilitychange', wake);
    room.addEventListener('change', resized);
    return () => { removeEventListener('hashchange', restore); document.removeEventListener('visibilitychange', wake); room.removeEventListener('change', resized); };
  }, []);
  useEffect(() => {
    if (!ready.current) { ready.current = true; return; }
    const h = toHash(chosen);
    try { history.replaceState(history.state, '', h ? '#' + h : location.pathname); } catch { /* a frame may refuse */ }
  }, [chosen]);

  const wanted = useDeferredValue(chosen);
  const d = useMemo(() => within(deck(feed, today, wanted.filters), wanted.maxFee), [feed, today, wanted.filters, wanted.maxFee]);
  const y = useMemo(() => byDeadline(d, today), [d, today]);
  const ev = useMemo(() => byEvent(feed, d, today), [feed, d, today]);
  const count = new Set([...d.entries.map((e) => e.festival.id), ...d.undated.map((u) => u.festival.id)]).size;
  const asked = wanted.filters.search.trim();
  const elsewhere = !count && asked !== '' && feed.festivals.some((f) => matches(f, asked));
  // A search that finds only festivals already closed opens them.
  const past = pastOpen || (asked !== '' && !y.months.length && !y.undated.length);

  const stops = useMemo((): Stop[] => {
    if (wanted.order === 'deadlines') return [
      { id: 'm-past', title: `Past ${PAST_DAYS} Days`, n: y.past.length, kind: 'past' },
      ...stopsFor('m-', y.months, today),
      { id: 'm-none', title: 'No date', n: y.undated.length, kind: 'none' },
    ];
    const wheel = stopsFor('e-', ev.months, today);
    // One already running since an earlier month is listed under the month it began.
    const before = ev.months.filter((m) => !wheel.some((s) => s.id === 'e-' + m.key));
    return [...before.map((m) => ({ id: 'e-' + m.key, title: m.title, n: m.rows.length })), ...wheel,
      { id: 'e-none', title: 'No date', n: ev.without.length, kind: 'none' }];
  }, [wanted.order, y, ev, today]);

  // What was asked for shows from the top; what the address restored stays where the browser put it.
  const over = useRef<HTMLElement>(null), before = useRef(wanted);
  useEffect(() => {
    const now = toHash(wanted);
    if (before.current === wanted || was.current === now) return;
    before.current = wanted;
    was.current = now;
    if (scrollY) scrollTo({ top: 0, behavior: 'instant' });
  }, [wanted]);

  // The card beside the list: the festival pressed, or the first one listed until then.
  const first = wanted.order === 'dates' ? (ev.months[0]?.rows[0]?.festival ?? ev.without[0])
    : (y.months[0]?.rows[0]?.festival ?? y.undated[0]?.festival ?? y.past[0]?.festival);
  const shown = wide ? picked ?? first?.id : undefined;

  const press = (e: MouseEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-id]');
    // A phone goes to the festival's own page, and so does a new tab or window.
    if (!row || !wide || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    pick(row.dataset.id);
  };
  const step = (e: KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key], row = (e.target as Element).closest<HTMLElement>('[data-id]');
    if (!by || !row || !wide) return;
    e.preventDefault();
    const rows = [...document.querySelectorAll<HTMLElement>('.year [data-id]')], next = rows[rows.indexOf(row) + by];
    if (!next) return;
    next.focus({ preventScroll: true });
    pick(next.dataset.id);
    const r = next.getBoundingClientRect(), top = bar(over) + 40;
    if (r.top < top) scrollBy({ top: r.top - top, behavior: 'instant' });
    else if (r.bottom > innerHeight - 20) scrollBy({ top: r.bottom - innerHeight + 20, behavior: 'instant' });
  };

  const find = useRef<HTMLInputElement>(null), foot = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).matches?.('input, select')) return;
      e.preventDefault(); find.current?.focus(); find.current?.select();
    };
    // On a phone the search is at the foot of the screen, and rides up on the keyboard.
    const v = window.visualViewport;
    const lift = () => foot.current?.style.setProperty('--keys', `${Math.max(0, Math.round(innerHeight - v!.height - v!.offsetTop))}px`);
    addEventListener('keydown', key);
    v?.addEventListener('resize', lift); v?.addEventListener('scroll', lift);
    return () => { removeEventListener('keydown', key); v?.removeEventListener('resize', lift); v?.removeEventListener('scroll', lift); };
  }, []);

  const narrowed = isFiltering({ ...filters, search: '' }) || maxFee !== undefined;
  const showAll = () => choose((old) => ({ ...old, filters: { ...noFilters, search: old.filters.search }, maxFee: undefined }));
  // Holds the place of the App Store's own badge until the app is out; About us says what it will do. A
  // computer has it under the filters, a phone beside the search.
  const store = <a className="store" href="/about/" aria-label="iPhone app: coming soon to the App Store" title="Coming soon to the App Store"><AppStore /><b>Coming soon</b></a>;
  const picker = (
    <>
      <Chips chosen={chosen} change={change} setFee={(x) => choose((old) => ({ ...old, maxFee: x }))} />
      <div className="showing">
        <p>{summary(wanted.filters)}{wanted.maxFee !== undefined && (wanted.maxFee ? ` Fee up to ${wanted.maxFee}.` : ' Free to enter.')} <b>{say(count)}.</b></p>
        <p className="fine">Top 50 is MovieMaker’s “50 Film Festivals Worth the Entry Fee”; Academy qualifying follows the Academy’s
          short-film lists; BAFTA qualifying, BAFTA’s qualifying festivals list. Fees are in each festival’s own currency.</p>
      </div>
    </>
  );

  return (
    <div className="home">
      <aside className="rail">
        {children}
        <div className="foot-bar" ref={foot}>
          <label className="search glass">
            <span className="hide">Search festivals by name or place</span>
            <Icon name="search" />
            <input id="search" ref={find} type="search" placeholder="Search festivals" autoComplete="off" enterKeyHint="search"
              value={filters.search} onChange={(e) => change({ search: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            {filters.search ? <button aria-label="Clear search" onClick={() => { change({ search: '' }); find.current?.focus(); }}><Icon name="clear" /></button>
              : <kbd aria-hidden="true">/</kbd>}
          </label>
          {store}
        </div>
        <section className="filters" aria-label="Filters">
          <header><h2>Filters</h2>{narrowed && <button onClick={showAll}>Show All</button>}</header>
          {picker}
          {store}
        </section>
      </aside>

      <div className="year" onClick={press} onKeyDown={step}>
        <header className="over" ref={over}>
          <div className="bar">
            <button className={narrowed ? 'round glass sieve on' : 'round glass sieve'} aria-label={narrowed ? 'Filters, on' : 'Filters'} onClick={() => sheet.current?.showModal()}><Icon name="sliders" /></button>
            <h1><Title order={order} flip={() => choose((old) => ({ ...old, order: old.order === 'deadlines' ? 'dates' : 'deadlines' }))} /></h1>
            <button className="round glass" aria-label="Settings" data-settings><Icon name="gear" /></button>
          </div>
          {/* A fresh wheel for each order: the two hold different months. */}
          <MonthWheel key={wanted.order} stops={stops} over={over} pastOpen={past} openPast={() => openPast(true)} />
        </header>
        {!count ? (
          <div className="nothing"><i className="laurel" /><h2>Nothing to show</h2><p>
            {elsewhere ? 'That festival is here, but the filters hide it. Show All in Filters brings it back.'
              : asked ? `No festival matches “${asked}”.` : 'No festival clears the filters. Show All in Filters brings them back.'}
          </p></div>
        ) : wanted.order === 'dates' ? <Dates y={ev} today={today} at={shown} /> : <Deadlines y={y} past={past} at={shown} />}
      </div>

      <aside className="beside" aria-label="Festival">{shown && <Card key={shown} id={shown} />}</aside>

      <dialog ref={sheet} className="sheet" aria-label="Filters" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <header>
            <button onClick={showAll} disabled={!narrowed}>Show All</button>
            <h2>Filters</h2>
            <button className="glass done" onClick={() => sheet.current?.close()}>Done</button>
          </header>
          {picker}
        </div>
      </dialog>
    </div>
  );
}

/** The title turns the year over: its last word falls back out of sight as the other comes forward. */
function Title({ order, flip }: { order: Order; flip: () => void }) {
  const button = useRef<HTMLButtonElement>(null), was = useRef<number[]>(undefined);
  const lefts = () => [...button.current!.children].map((x) => x.getBoundingClientRect().left);
  // The two words differ in width, so what stands either side of them slides to its new place.
  useLayoutEffect(() => {
    const from = was.current;
    was.current = undefined;
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = lefts();
    [...button.current!.children].forEach((x, i) =>
      x.animate([{ transform: `translateX(${from[i] - to[i]}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3, .9, .3, 1)' }));
  }, [order]);
  return (
    <button ref={button} className="title" title={order === 'deadlines' ? 'Show festival dates' : 'Show festival deadlines'}
      onClick={() => { was.current = lefts(); flip(); }}>
      <span>Festival <span className="turn">
        {([['deadlines', 'Deadlines'], ['dates', 'Dates']] as const).map(([o, word]) =>
          <span key={o} className={o === order ? 'on' : undefined} aria-hidden={o !== order}>{word}</span>)}
      </span></span>
      <Icon name="flip" />
    </button>
  );
}

function Chips({ chosen: { filters, maxFee }, change, setFee }: { chosen: Chosen; change: (f: Partial<Filters>) => void; setFee: (x?: number) => void }) {
  const chip = (icon: ChipIcon, name: string, on: boolean, set: () => void) => <button key={name} className="chip glass" aria-pressed={on} onClick={set}><ChipMark name={icon} />{name}</button>;
  return (
    <div className="chips">
      {CATEGORIES.map((c) => {
        const on = filters.categories.includes(c);
        return chip(c, CATEGORY_NAMES[c], on, () => change({ categories: on ? filters.categories.filter((x) => x !== c) : [...filters.categories, c] }));
      })}
      {([['us', 'United States'], ['international', 'International']] as ['us' | 'international', string][]).map(([p, name]) =>
        chip(p, name, filters.place === p, () => change({ place: filters.place === p ? 'anywhere' : p })))}
      {LISTS.map(([k, name]) => chip(k, name, filters[k], () => change({ [k]: !filters[k] })))}
      <span className="fee"><ChipMark name="fee" />
        <select className={maxFee === undefined ? 'chip glass' : 'chip glass on'} aria-label="Highest entry fee" value={maxFee ?? ''}
          onChange={(e) => setFee(e.target.value ? Number(e.target.value) : undefined)}>
          <option value="">Any fee</option>
          {FEES.map((x) => <option key={x} value={x}>{x ? `Fee up to ${x}` : 'Free to enter'}</option>)}
        </select>
      </span>
    </div>
  );
}

/** One festival, as the app's rows have it. The name goes to the shorthand filmmakers use; its card has it in full. */
function Row({ f, on, tone, children }: { f: Festival; on: boolean; tone?: string; children: ReactNode }) {
  const brief = shorthand(f.name), end = brief.lastIndexOf(' ') + 1; // the statuette stays with the last word
  return (
    <li>
      <a className={['row', tone, on && 'on'].filter(Boolean).join(' ')} data-id={f.id} href={`/festivals/${f.id}/`} aria-current={on || undefined}>
        <Logo festival={f} />
        <span className="what">
          <b title={brief === f.name ? undefined : f.name}>{f.academy
            ? <>{brief.slice(0, end)}<span className="keep">{brief.slice(end)}<svg className="statuette" viewBox="0 0 100 200" role="img" aria-label="Academy Award qualifying"><use href="#statuette" /></svg></span></>
            : brief}</b>
          <small>{children}</small>
        </span>
        <Icon name="on" />
      </a>
    </li>
  );
}

function Section({ id, title, n, children }: { id: string; title: string; n: number; children: ReactNode }) {
  return <section className="month" id={id} aria-label={title}><h2>{title} <span>{say(n)}</span></h2><ul className="card">{children}</ul></section>;
}

/** Every month the wheel offers, those with nothing listed included. */
const stopsFor = (prefix: string, months: { key: string; rows: unknown[] }[], today: Day): Stop[] =>
  wheelMonths(months.map((m) => m.key), today).map((key) => ({
    id: prefix + key, title: monthTitle(key, today), n: months.find((m) => m.key === key)?.rows.length ?? 0,
  }));

function Deadlines({ y, past, at }: { y: ReturnType<typeof byDeadline>; past: boolean; at?: string }) {
  // The day it closes, in its urgency's color, then which Deadline and whose Categories.
  const row = (e: Entry) => (
    <Row key={e.festival.id} f={e.festival} on={e.festival.id === at} tone={urgency(e.daysLeft)}>
      <b>{dayShort(e.closes)}</b> · {detail(e.festival, e.tiers, e.categories, 2)}
    </Row>
  );
  return (
    <>
      {past && y.past.length > 0 && <Section id="m-past" title={`Past ${PAST_DAYS} Days`} n={y.past.length}>{y.past.map(row)}</Section>}
      {y.months.map((m) => <Section key={m.key} id={'m-' + m.key} title={m.title} n={m.rows.length}>{m.rows.map(row)}</Section>)}
      {y.undated.length > 0 && (
        <Section id="m-none" title="No deadline yet" n={y.undated.length}>
          {y.undated.map((u) => <Row key={u.festival.id} f={u.festival} on={u.festival.id === at}>{undatedText(u)}</Row>)}
        </Section>
      )}
    </>
  );
}

function Dates({ y, today, at }: { y: ReturnType<typeof byEvent>; today: Day; at?: string }) {
  return (
    <>
      {y.months.map((m) => (
        <Section key={m.key} id={'e-' + m.key} title={m.title} n={m.rows.length}>
          {m.rows.map((r) => (
            <Row key={r.festival.id} f={r.festival} on={r.festival.id === at}>
              {r.runs.from <= today && <><b className="running">Now</b> · </>}<b>{runs(r.runs)}</b>{place(r.festival) && ` · ${place(r.festival)}`}
            </Row>
          ))}
        </Section>
      ))}
      {y.without.length > 0 && (
        <Section id="e-none" title="No dates announced" n={y.without.length}>
          {y.without.map((f) => <Row key={f.id} f={f} on={f.id === at}>No dates announced</Row>)}
        </Section>
      )}
    </>
  );
}

// ---------- The card beside the list: the festival's own page, fetched as it is asked for.

const cards = new Map<string, Promise<string>>();
function card(id: string): Promise<string> {
  let c = cards.get(id);
  if (!c) {
    c = fetch(`/festivals/${id}/`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const html = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('.festival')?.innerHTML;
      if (!html) throw new Error('No card on the page');
      return html.replace(/<(\/?)h1\b/g, '<$1h2');
    });
    c.catch(() => cards.delete(id)); // so it is tried again when next asked for
    cards.set(id, c);
  }
  return c;
}

function Card({ id }: { id: string }) {
  const [html, set] = useState<string | null>();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false;
    card(id).then((h) => { if (!gone) set(h); }, () => { if (!gone) set(null); });
    return () => { gone = true; };
  }, [id]);
  useEffect(() => { if (html) freshen(el.current!); }, [html]);
  return (
    <>
      {html && <div className="festival" ref={el} dangerouslySetInnerHTML={{ __html: html }} />}
      {html !== undefined && <p className="own"><a href={`/festivals/${id}/`}>Open this festival’s page</a></p>}
    </>
  );
}

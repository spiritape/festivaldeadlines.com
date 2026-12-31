// The apps' rules, in TypeScript: a port of FestivalCore (Day, Board, Year, Wording,
// CardContents) from the festivals repo. The Swift is the original. test/rules.test.ts runs
// the same rule-cases.json the apps run, so the two can't disagree on what a filter shows.

/** "YYYY-MM-DD". ISO days compare correctly as strings. */
export type Day = string;

export interface FeedDate {
  precision: string; from: Day; to: Day; approximate: boolean;
  time?: string; tz?: string; label?: string;
}
export interface Fee { amount: number; currency: string; note?: string }
export interface Festival {
  id: string; name: string; entry: string;
  page?: string; submit?: string; website?: string; portal?: string;
  city?: string; region?: string; country?: string; logo?: string;
  academy?: { lists: string[]; year?: number }; bafta?: boolean; moviemaker_year?: number;
}
export interface Edition { festival: string; cycle: number; ordinal?: number; runs?: FeedDate; verified_on?: Day }
export interface Deadline {
  festival: string; cycle: number; ordinal?: number; tier?: string; categories: string[];
  closes: FeedDate; fee?: Fee; fee_unknown?: boolean; note?: string;
}
export interface Feed {
  format: number; generated_on: Day;
  festivals: Festival[]; editions: Edition[]; deadlines: Deadline[]; previous: Deadline[]; events: Edition[];
}

// ---------- Days

const MS = 86_400_000;
const utc = (d: Day) => Date.parse(d + 'T00:00:00Z');
export const daysBetween = (a: Day, b: Day) => Math.round((utc(b) - utc(a)) / MS);
export const addDays = (d: Day, n: number): Day => new Date(utc(d) + n * MS).toISOString().slice(0, 10);
/** The viewer's own today, in their time zone. */
export function localToday(now = new Date()): Day {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// ---------- Filters

export const CATEGORIES = ['short', 'feature', 'documentary', 'experimental'] as const;
export type Place = 'anywhere' | 'us' | 'international';
export interface Filters {
  categories: string[]; place: Place; search: string;
  onlyAcademy: boolean; onlyBafta: boolean; onlyMovieMaker: boolean;
}
export const noFilters: Filters = {
  categories: [], place: 'anywhere', search: '', onlyAcademy: false, onlyBafta: false, onlyMovieMaker: false,
};
export const isFiltering = (f: Filters) =>
  f.categories.length > 0 || f.place !== 'anywhere' || f.search.trim() !== '' ||
  f.onlyAcademy || f.onlyBafta || f.onlyMovieMaker;

const US = new Set(['united states', 'usa', 'us', 'u.s.', 'u.s.a.', 'united states of america']);
export const isUS = (country: string) => US.has(country.trim().toLowerCase());

const inPlace = (f: Festival, place: Place) =>
  place === 'anywhere' || (!!f.country?.trim() && isUS(f.country) === (place === 'us'));

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every word typed must appear in the name or place, ignoring case and accents. */
export function matches(f: Festival, search: string): boolean {
  const words = fold(search).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([f.name, f.city, f.region, f.country].filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
}

/** A Deadline that names no Category applies to all of them. */
export const isIn = (d: Deadline, chosen: string[]) =>
  !chosen.length || !d.categories.length || d.categories.some((c) => chosen.includes(c));

// ---------- The deck: what the filters leave

export const PAST_DAYS = 30;

/** One Festival closing on one day: all its Deadlines that day. */
export interface Entry {
  festival: Festival; deadlines: Deadline[]; closes: Day; daysLeft: number; cycle: number;
  tiers: string[]; categories: string[];
}
/** A Festival with no exact-day Deadline ahead. */
export interface Undated { festival: Festival; lastClosed?: Deadline; roughly?: Deadline }
export interface Deck { entries: Entry[]; undated: Undated[] }

const byName = (a: Festival, b: Festival) => a.name.localeCompare(b.name, 'en', { numeric: true });
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

export function deck(feed: Feed, today: Day, f: Filters = noFilters): Deck {
  const shown = new Map(
    feed.festivals
      .filter((x) => (!f.onlyMovieMaker || x.moviemaker_year != null) &&
        (!f.onlyAcademy || !!x.academy?.lists.length) && (!f.onlyBafta || !!x.bafta) &&
        inPlace(x, f.place) && matches(x, f.search))
      .map((x) => [x.id, x]),
  );
  const groups = new Map<string, Deadline[]>();
  const byFestival = new Map<string, Deadline[]>();
  for (const d of feed.deadlines) {
    if (!shown.has(d.festival)) continue;
    push(byFestival, d.festival, d);
    // A vague date is never presented as a specific day.
    if (d.closes.precision !== 'day' || !isIn(d, f.categories)) continue;
    if (daysBetween(today, d.closes.to) < -PAST_DAYS) continue;
    push(groups, `${d.festival}|${d.closes.to}`, d);
  }
  const entries = [...groups.values()].map((ds): Entry => ({
    festival: shown.get(ds[0].festival)!, deadlines: ds, closes: ds[0].closes.to,
    daysLeft: daysBetween(today, ds[0].closes.to), cycle: ds[0].cycle,
    tiers: uniq(ds.flatMap((d) => d.tier ?? [])),
    // One Deadline covering every Category makes the whole line cover them all.
    categories: ds.some((d) => !d.categories.length) ? [] : uniq(ds.flatMap((d) => d.categories)),
  })).sort((a, b) => a.daysLeft - b.daysLeft || byName(a.festival, b.festival));

  const undated: Undated[] = [];
  for (const x of shown.values()) {
    const all = byFestival.get(x.id) ?? [];
    const ahead = all.filter((d) => d.closes.to >= today);
    if (ahead.some((d) => d.closes.precision === 'day')) continue;
    // With no Deadlines on record a Category can't judge it, so it stays.
    if (all.length && !all.some((d) => isIn(d, f.categories))) continue;
    const mine = (d: Deadline) => isIn(d, f.categories);
    const sorted = (ds: Deadline[]) => ds.filter(mine).sort((a, b) => (a.closes.to < b.closes.to ? -1 : 1));
    undated.push({
      festival: x,
      lastClosed: sorted(all.filter((d) => d.closes.to < today)).at(-1),
      roughly: sorted(ahead)[0],
    });
  }
  undated.sort((a, b) => byName(a.festival, b.festival));
  return { entries, undated };
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const xs = m.get(k);
  if (xs) xs.push(v); else m.set(k, [v]);
}

// ---------- The year, by month

export interface Month<Row> { key: string; title: string; rows: Row[] }
export interface EventRow { festival: Festival; edition: Edition; runs: FeedDate }

function grouped<Row>(rows: Row[], today: Day, day: (r: Row) => Day): Month<Row>[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) push(m, day(r).slice(0, 7), r);
  return [...m].map(([key, rows]) => ({ key, title: monthTitle(key, today), rows }));
}

/** Each Festival at its soonest Deadline still to come, by month; then the rest. Those that
 *  closed in the last 30 days come separately, each once, at the last one it closed. */
export function byDeadline(d: Deck, today: Day) {
  const seen = new Set<string>();
  const ahead = d.entries.filter((e) => e.daysLeft >= 0 && !seen.has(e.festival.id) && seen.add(e.festival.id));
  const last = new Map<string, Entry>();
  for (const e of d.entries) if (e.daysLeft < 0) last.set(e.festival.id, e);
  const past = [...last.values()].sort((a, b) => a.daysLeft - b.daysLeft || byName(a.festival, b.festival));
  return { past, months: grouped(ahead, today, (e) => e.closes), undated: d.undated };
}

/** Each Festival the deck allows at its next Event Window, by month; then those without. */
export function byEvent(feed: Feed, d: Deck, today: Day) {
  const allowed = new Map<string, Festival>();
  for (const e of d.entries) if (e.daysLeft >= 0) allowed.set(e.festival.id, e.festival);
  for (const u of d.undated) allowed.set(u.festival.id, u.festival);
  const next = new Map<string, EventRow>();
  for (const e of feed.events) {
    const festival = allowed.get(e.festival);
    if (!festival || !e.runs || e.runs.to < today) continue;
    const kept = next.get(e.festival);
    if (kept && kept.runs.from <= e.runs.from) continue;
    next.set(e.festival, { festival, edition: e, runs: e.runs });
  }
  const rows = [...next.values()].sort((a, b) =>
    a.runs.from < b.runs.from ? -1 : a.runs.from > b.runs.from ? 1 : byName(a.festival, b.festival));
  return {
    months: grouped(rows, today, (r) => r.runs.from),
    without: [...allowed.values()].filter((f) => !next.has(f.id)).sort(byName),
  };
}

/** Every month the wheel offers, whatever the filters leave: this month and the eleven after it,
 *  and on to the last one listed. Keys, as in `Month`. */
export function wheelMonths(listed: string[], today: Day): string[] {
  const keys: string[] = [], last = listed.at(-1) ?? '';
  for (let i = 0; i < 60 && (i < 12 || keys[i - 1] < last); i++) {
    keys.push(new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 7));
  }
  return keys;
}

// ---------- One festival's card

const byClose = (a: Deadline, b: Deadline) =>
  a.closes.to.localeCompare(b.closes.to) || a.closes.from.localeCompare(b.closes.from);
/** An Edition's Deadlines, soonest first, those known only to the month included. */
export const deadlinesOf = (ds: Deadline[], festival: string, cycle: number) =>
  ds.filter((d) => d.festival === festival && d.cycle === cycle).sort(byClose);

/** The Edition a festival's card opens at: its soonest Deadline's still open, else its latest
 *  Deadline's, else its latest Edition. None when only its name is on record. */
export function opening(feed: Feed, festival: string, today: Day): number | undefined {
  const all = feed.deadlines.filter((d) => d.festival === festival).sort(byClose);
  const d = all.find((x) => x.closes.to >= today) ?? all.at(-1);
  if (d) return d.cycle;
  const cycles = feed.editions.filter((e) => e.festival === festival).map((e) => e.cycle);
  return cycles.length ? Math.max(...cycles) : undefined;
}

// ---------- Wording

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' });
const F = {
  day: fmt({ month: 'short', day: 'numeric' }),
  full: fmt({ month: 'short', day: 'numeric', year: 'numeric' }),
  weekday: fmt({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  long: fmt({ weekday: 'long', month: 'long', day: 'numeric' }),
  month: fmt({ month: 'short', year: 'numeric' }),
  monthName: fmt({ month: 'long' }),
};
const say = (f: Intl.DateTimeFormat, d: Day) => f.format(utc(d));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const dayShort = (d: Day) => say(F.day, d);
export const dayFull = (d: Day) => say(F.full, d);
export const dayLong = (d: Day) => say(F.long, d);
/** "October", and "January 2027" once the year turns. `key` is "2027-01". */
export function monthTitle(key: string, today: Day): string {
  const name = say(F.monthName, key + '-01');
  return key.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${key.slice(0, 4)}`;
}

export function daysLeft(n: number): string {
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n < 0 ? `${-n} days ago` : `in ${n} days`;
}
export const urgency = (n: number) => (n < 0 ? 'closed' : n <= 1 ? 'now' : n <= 6 ? 'soon' : 'later');

export function detail(f: Festival, tiers: string[], categories: string[], named = Infinity): string {
  const tier = f.entry === 'invitation' ? 'By invitation' : tiers.map(cap).join(' · ');
  const cats = !categories.length ? 'All categories'
    : categories.length <= named ? categories.map(cap).join(', ') : `${categories.length} categories`;
  return [tier, cats].filter(Boolean).join(' · ');
}

export function vague(d: FeedDate): string {
  const a = say(F.month, d.from), b = say(F.month, d.to);
  return a === b ? a : `${a} – ${b}`;
}
/** When a Deadline closes, only as exactly as it's known. */
export function closes(d: FeedDate): string {
  const when = d.label ?? (d.precision === 'day' ? say(F.weekday, d.to) : vague(d));
  const time = d.time ? ` · ${d.time}${d.tz ? ' ' + d.tz : ''}` : '';
  return (d.approximate && !d.label ? '~' : '') + when + time;
}
export function runs(d: FeedDate): string {
  if (d.label) return d.label;
  const text = d.precision !== 'day' ? vague(d) : d.from === d.to ? dayFull(d.from) : F.full.formatRange(utc(d.from), utc(d.to));
  return (d.approximate ? '~' : '') + text;
}

export function money(f: Fee): string {
  if (f.amount === 0) return 'Free';
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: f.currency, minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(f.amount);
}
export const fee = (d: Deadline) =>
  d.fee ? money(d.fee) + (d.fee.note ? ` (${d.fee.note})` : '') : d.fee_unknown ? 'Fee not published' : undefined;
/** A list row's fee: the lowest that day, when they share a currency. */
export function rowFee(e: Entry): string | undefined {
  const known = e.deadlines.flatMap((d) => d.fee ?? []);
  if (!known.length || known.some((f) => f.currency !== known[0].currency)) return undefined;
  const s = known.sort((a, b) => a.amount - b.amount);
  return s[0].amount === s.at(-1)!.amount ? money(s[0]) : `from ${money(s[0])}`;
}

export function undatedText(u: Undated): string {
  if (u.festival.entry === 'rolling') return 'Rolling: submissions any time';
  if (u.festival.entry === 'invitation') return 'By invitation';
  if (u.festival.entry === 'none') return 'No public call';
  if (u.roughly) return `Closes around ${u.roughly.closes.label ?? vague(u.roughly.closes)}`;
  if (u.lastClosed) {
    const c = u.lastClosed.closes;
    return `Last closed ${c.label ?? (c.precision === 'day' ? dayFull(c.to) : vague(c))}`;
  }
  return 'No dates on record yet';
}

/** A card's Deadlines, when it has none. */
export const noDeadline = (f: Festival) =>
  ({ rolling: 'Rolling: it takes submissions any time.', none: 'No public call for entries.' } as Record<string, string>)[f.entry]
  ?? 'No deadlines on record yet.';

export function editionTitle(cycle: number, ordinal?: number): string {
  if (!ordinal) return `${cycle} edition`;
  const teen = ordinal % 100 >= 11 && ordinal % 100 <= 13;
  return `${cycle} edition · ${ordinal}${teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[ordinal % 10] ?? 'th'}`;
}

export const place = (f: Festival) => [f.city, f.region, f.country].filter(Boolean).join(', ');

// FilmFreeway is left out on purpose: the site doesn't name it (Micah, 2026-12-30), only links to it.
const PORTALS: Record<string, string> = {
  festhome: 'Festhome', eventival: 'Eventival', shortfilmdepot: 'Short Film Depot',
};
export const portalName = (f: Festival) => (f.portal ? PORTALS[f.portal.toLowerCase()] : undefined);

const LISTS = ['live-action', 'animated', 'documentary'];
export function academySummary(a: NonNullable<Festival['academy']>): string {
  const names = [...a.lists].sort((x, y) => (LISTS.indexOf(x) + 9) % 9 - (LISTS.indexOf(y) + 9) % 9)
    .map((l) => l.split('-').map(cap).join(' '));
  return names.join(', ') + (a.year ? ` (${a.year})` : '');
}

/** A name as a narrow list prints it, in the shorthand filmmakers use. */
export const shorthand = (name: string) => name.replaceAll('Film Festival', 'FF').replaceAll('International', 'Int’l');

/** What the lit filters show, in a sentence. */
export function summary(f: Filters): string {
  const words: Record<string, string> = { short: 'shorts', feature: 'features', documentary: 'documentaries', experimental: 'experimental films' };
  const names = CATEGORIES.filter((c) => f.categories.includes(c)).map((c) => words[c]);
  const kinds = !names.length ? 'every kind of film' : names.length === CATEGORIES.length ? 'all kinds of film'
    : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const clauses = [
    f.onlyMovieMaker && 'on MovieMaker’s Top 50',
    f.onlyBafta && f.onlyAcademy && 'also BAFTA-qualifying',
    f.place === 'us' && 'based in the United States',
    f.place === 'international' && 'based outside the United States',
  ].filter(Boolean);
  const festivals = f.onlyAcademy ? 'Academy-qualifying festivals' : f.onlyBafta ? 'BAFTA-qualifying festivals'
    : clauses.length ? 'festivals' : 'every festival';
  return `Showing ${kinds} at ${[festivals, clauses.join(', ')].filter(Boolean).join(' ')}.`;
}

/** Two letters to stand in for a logo. */
export function initials(name: string): string {
  const skip = new Set(['the', 'of', 'and', 'de', 'du', 'la', 'le', 'film', 'festival', 'international', '-', '&']);
  const words = name.split(/\s+/).filter((w) => !skip.has(w.toLowerCase()));
  return (words.length ? words : [name]).slice(0, 2).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '').charAt(0)).join('').toUpperCase();
}

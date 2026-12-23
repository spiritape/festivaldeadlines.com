// The home page's rows: one for each festival, with every deadline still ahead of it, and what the
// filters leave. The rules themselves stay in rules.ts, the port the apps share.
import {
  byDeadline, deck, isUS, noFilters,
  type Day, type Entry, type Fee, type Feed, type FeedDate, type Festival, type Filters, type Undated,
} from './rules';

export interface Row {
  f: Festival; hay: string;
  /** Its soonest day still to come, or the last one gone; without either, `undated` says what is known. */
  entry?: Entry; undated?: Undated;
  /** Every day still to come, soonest first. */
  steps?: Entry[];
  /** The lowest fee on the soonest day. */
  fee?: Fee;
  runs?: FeedDate;
}
/** `ahead` has each festival once, in the order of its next deadline. */
export interface Table { ahead: Row[]; undated: Row[]; past: Row[] }

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The day's lowest fee, when that day's fees share a currency. */
function lowest(e: Entry): Fee | undefined {
  const known = e.deadlines.flatMap((d) => d.fee ?? []);
  if (!known.length || known.some((x) => x.currency !== known[0].currency)) return undefined;
  return known.reduce((a, b) => (b.amount < a.amount ? b : a));
}

/** Every festival with a deadline for these kinds of film, before the other filters. */
export function table(feed: Feed, today: Day, categories: string[]): Table {
  const d = deck(feed, today, { ...noFilters, categories }), y = byDeadline(d, today);
  const ahead = new Map<string, Entry[]>();
  for (const e of d.entries) if (e.daysLeft >= 0) ahead.set(e.festival.id, [...(ahead.get(e.festival.id) ?? []), e]);
  const events = new Map<string, FeedDate>();
  for (const { festival, runs } of feed.events) {
    if (!runs || runs.to < today) continue;
    const kept = events.get(festival);
    if (!kept || runs.from < kept.from) events.set(festival, runs);
  }
  const base = (f: Festival) => ({ f, hay: fold([f.name, f.city, f.region, f.country].filter(Boolean).join(' ')), runs: events.get(f.id) });
  const row = (e: Entry): Row => ({ ...base(e.festival), entry: e, fee: lowest(e) });
  return {
    ahead: y.months.flatMap((m) => m.rows).map((e) => ({ ...row(e), steps: ahead.get(e.festival.id) })),
    undated: y.undated.map((undated) => ({ ...base(undated.festival), undated })),
    past: y.past.map(row),
  };
}

/** Everything but the kinds of film, which `table` has seen to. `maxFee` is in each festival's own currency. */
export function passes(r: Row, f: Filters, maxFee?: number): boolean {
  const { f: x } = r;
  if (f.onlyMovieMaker && x.moviemaker_year == null) return false;
  if (f.onlyAcademy && !x.academy?.lists.length) return false;
  if (f.onlyBafta && !x.bafta) return false;
  if (f.place !== 'anywhere' && !(x.country?.trim() && isUS(x.country) === (f.place === 'us'))) return false;
  if (maxFee !== undefined && !(r.fee && r.fee.amount <= maxFee)) return false;
  const words = fold(f.search).split(/\s+/).filter(Boolean);
  return words.every((w) => r.hay.includes(w));
}

export const only = (t: Table, f: Filters, maxFee?: number): Table => {
  const keep = (r: Row) => passes(r, f, maxFee);
  return { ahead: t.ahead.filter(keep), undated: t.undated.filter(keep), past: t.past.filter(keep) };
};
export const size = (t: Table) => new Set([...t.ahead, ...t.undated, ...t.past].map((r) => r.f.id)).size;

const KINDS: Record<string, string> = { short: 'Shorts', feature: 'Features', documentary: 'Docs', experimental: 'Experi\u00ADmental', animation: 'Animation', student: 'Student' };
/** Which films a step is for, when a festival's steps differ in that; otherwise nothing. */
export function kinds(steps: Entry[], e: Entry): string {
  const of = (x: Entry) => x.categories.slice().sort().join();
  if (steps.every((x) => of(x) === of(e))) return '';
  if (!e.categories.length) return 'All films';
  if (e.categories.length > 2) return `${e.categories.length} kinds of film`;
  return e.categories.map((c) => KINDS[c] ?? c.charAt(0).toUpperCase() + c.slice(1)).join(', ');
}

/** How near a deadline is, by days left. The same four colour one wherever it appears. */
const LANES = [['now', 10], ['soon', 21], ['next', 42], ['later', Infinity]] as const;
export const lane = (daysLeft: number) => (daysLeft < 0 ? 'closed' : LANES.find(([, to]) => daysLeft <= to)![0]);

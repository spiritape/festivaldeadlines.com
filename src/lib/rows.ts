// The home page's rows: every deadline in order for the sidebar, one per festival for the lanes, what
// the filters leave, and which lane each belongs in. The rules themselves stay in rules.ts, the port the apps share.
import {
  byDeadline, deck, isUS, noFilters, rowFee,
  type Day, type Entry, type Fee, type Feed, type FeedDate, type Festival, type Filters, type Undated,
} from './rules';

export interface Row {
  f: Festival; hay: string;
  /** Its soonest day still to come; without one, `undated` says what is known. */
  entry?: Entry; undated?: Undated;
  fee?: Fee; feeText?: string;
  /** What the same kinds of film pay at the next, dearer deadline. */
  next?: Fee;
  runs?: FeedDate;
}
/** `ahead` has each festival once, at its next deadline; `every` has a row for each deadline still to come, in order. */
export interface Table { ahead: Row[]; every: Row[]; undated: Row[]; past: Row[] }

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
  const row = (e: Entry): Row => {
    const fee = lowest(e), same = e.categories.slice().sort().join();
    const next = fee && ahead.get(e.festival.id)?.filter((x) => x.closes > e.closes && x.categories.slice().sort().join() === same)
      .map(lowest).find((x) => x && x.currency === fee.currency && x.amount > fee.amount);
    return { ...base(e.festival), entry: e, fee, feeText: rowFee(e), next: next || undefined };
  };
  return {
    every: d.entries.filter((e) => e.daysLeft >= 0).map(row),
    ahead: y.months.flatMap((m) => m.rows).map(row),
    undated: y.undated.map((undated) => ({ ...base(undated.festival), undated })),
    past: y.past.map((e) => ({ ...row(e), next: undefined })),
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
  return { ahead: t.ahead.filter(keep), every: t.every.filter(keep), undated: t.undated.filter(keep), past: t.past.filter(keep) };
};
export const size = (t: Table) => new Set([...t.every, ...t.undated, ...t.past].map((r) => r.f.id)).size;

/** The lanes, by days left. The same four colour a deadline wherever it appears. */
export const LANES = [
  { id: 'now', name: 'Next 10 days', short: '10 days', to: 10 },
  { id: 'soon', name: 'Within 3 weeks', short: '3 weeks', to: 21 },
  { id: 'next', name: 'Within 6 weeks', short: '6 weeks', to: 42 },
  { id: 'later', name: 'Later', short: 'Later', to: Infinity },
] as const;
export const lane = (daysLeft: number) => (daysLeft < 0 ? 'closed' : LANES.find((l) => daysLeft <= l.to)!.id);

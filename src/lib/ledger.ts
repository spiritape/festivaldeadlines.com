// The table on the home page: one row per festival, what each filter would leave, and how the
// columns sort. The rules themselves stay in rules.ts, the port the apps share.
import {
  byDeadline, deck, isUS, noFilters, rowFee, urgency,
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
  const row = (e: Entry): Row => {
    const fee = lowest(e), same = e.categories.slice().sort().join();
    const next = fee && ahead.get(e.festival.id)?.filter((x) => x.closes > e.closes && x.categories.slice().sort().join() === same)
      .map(lowest).find((x) => x && x.currency === fee.currency && x.amount > fee.amount);
    return { ...base(e.festival), entry: e, fee, feeText: rowFee(e), next: next || undefined };
  };
  return {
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
  return { ahead: t.ahead.filter(keep), undated: t.undated.filter(keep), past: t.past.filter(keep) };
};
export const size = (t: Table) => new Set([...t.ahead, ...t.undated, ...t.past].map((r) => r.f.id)).size;

export const SORTS = ['closes', 'name', 'place', 'fee', 'next', 'runs'] as const;
export type Sort = (typeof SORTS)[number];
const KEY: Record<Sort, (r: Row) => string | number | undefined> = {
  closes: (r) => r.entry?.closes, name: (r) => fold(r.f.name),
  place: (r) => (r.f.country ? fold([r.f.country, r.f.region, r.f.city].filter(Boolean).join(' ')) : undefined),
  fee: (r) => r.fee?.amount, next: (r) => r.next?.amount, runs: (r) => r.runs?.from,
};
/** Rows without a value go last whichever way the column runs; ties keep the soonest first. */
export function sorted(rows: Row[], by: Sort, down: boolean): Row[] {
  const key = KEY[by];
  return rows.map((r) => [key(r), r] as const).sort(([a], [b]) => {
    if (a === undefined || b === undefined) return +(a === undefined) - +(b === undefined);
    return (a < b ? -1 : a > b ? 1 : 0) * (down ? -1 : 1);
  }).map(([, r]) => r);
}

/** How loudly the days left are shown: the apps' urgencies, with the calm end drawn out. */
export const heat = (n: number) => (n > 6 ? (n <= 14 ? 'fortnight' : n <= 30 ? 'month' : 'later') : urgency(n));

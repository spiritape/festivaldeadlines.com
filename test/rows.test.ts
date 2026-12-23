import { readFileSync } from 'node:fs';
import { describe, expect, it, test } from 'vitest';
import { forBrowsing, parseFeed } from '../src/lib/feed';
import { lane, only, size, table, type Row } from '../src/lib/rows';
import { noFilters, type Feed, type Filters } from '../src/lib/rules';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const cases = read('fixtures/rule-cases.json');

// The lanes pick their rows from ones already worked out, so they are held to the apps' cases too.
describe("the apps' rule cases", () => {
  const feed = forBrowsing(parseFeed(cases.feed));
  test.each(cases.cases as { name: string; filters: Partial<Filters>; shows: string[] }[])('$name', (c) => {
    const f = { ...noFilters, ...c.filters }, t = only(table(feed, cases.today, f.categories), f);
    const ids = new Set([...t.ahead, ...t.undated, ...t.past].map((r) => r.f.id));
    expect([...ids].sort()).toEqual(c.shows);
    expect(size(t)).toBe(c.shows.length);
  });
});

const day = (d: string) => ({ precision: 'day', from: d, to: d, approximate: false });
const due = (festival: string, d: string, amount?: number, categories: string[] = [], currency = 'USD') =>
  ({ festival, cycle: 2027, categories, closes: day(d), ...(amount === undefined ? {} : { fee: { amount, currency } }) });
const feed = (deadlines: object[]): Feed => parseFeed({
  format: 1, generated_on: '2026-12-01', deadlines,
  festivals: [...new Set((deadlines as { festival: string }[]).map((d) => d.festival))].map((id) => ({ id, name: id })),
});
const rows = (ds: object[]) => table(feed(ds), '2026-12-01', []).ahead;
const ids = (rs: Row[]) => rs.map((r) => r.f.id);

describe('the next fee', () => {
  it('is the next dearer one for the same kinds of film', () => {
    expect(rows([due('a', '2026-12-05', 20), due('a', '2026-12-10', 20), due('a', '2026-12-20', 35)])[0].next).toEqual({ amount: 35, currency: 'USD' });
  });
  it('never compares shorts with features, or one currency with another', () => {
    expect(rows([due('a', '2026-12-05', 20, ['short']), due('a', '2026-12-20', 60, ['feature'])])[0].next).toBeUndefined();
    expect(rows([due('a', '2026-12-05', 20), due('a', '2026-12-20', 60, [], 'EUR')])[0].next).toBeUndefined();
  });
});

it('lists every deadline still to come in order, a festival once for each', () => {
  const t = table(feed([due('a', '2026-12-20'), due('b', '2026-12-10'), due('a', '2026-12-05'), due('b', '2026-11-20')]), '2026-12-01', []);
  expect(t.every.map((r) => r.f.id + r.entry!.closes.slice(5))).toEqual(['a12-05', 'b12-10', 'a12-20']);
  expect(ids(t.ahead)).toEqual(['a', 'b']);
});

it('filters by fee, leaving out those with none published', () => {
  const t = only(table(feed([due('a', '2026-12-05'), due('b', '2026-12-06', 50), due('c', '2026-12-07', 0)]), '2026-12-01', []), noFilters, 40);
  expect(ids(t.ahead)).toEqual(['c']);
});

it('puts each deadline in the lane its days left call for', () => {
  expect([-1, 0, 10, 11, 21, 22, 42, 43, 400].map(lane)).toEqual(
    ['closed', 'now', 'now', 'soon', 'soon', 'next', 'next', 'later', 'later']);
});

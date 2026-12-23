import { readFileSync } from 'node:fs';
import { describe, expect, it, test } from 'vitest';
import { forBrowsing, parseFeed } from '../src/lib/feed';
import { kinds, lane, only, size, table, type Row } from '../src/lib/rows';
import { noFilters, type Feed, type Filters } from '../src/lib/rules';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const cases = read('fixtures/rule-cases.json');

// The list picks its rows from ones already worked out, so they are held to the apps' cases too.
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
const ids = (rs: Row[]) => rs.map((r) => r.f.id);

it('lists each festival once, by its next deadline, with the later ones as steps', () => {
  const t = table(feed([due('a', '2026-12-20'), due('b', '2026-12-10'), due('a', '2026-12-05'), due('b', '2026-11-20')]), '2026-12-01', []);
  expect(ids(t.ahead)).toEqual(['a', 'b']);
  expect(t.ahead.map((r) => r.steps!.map((e) => e.closes))).toEqual([['2026-12-05', '2026-12-20'], ['2026-12-10']]);
});

it('keeps only the steps for the kinds of film chosen', () => {
  const t = table(feed([due('a', '2026-12-05', 20, ['short']), due('a', '2026-12-20', 60, ['feature'])]), '2026-12-01', ['feature']);
  expect(t.ahead[0].steps!.map((e) => e.closes)).toEqual(['2026-12-20']);
});

it('says which films a step is for only when the steps differ', () => {
  const of = (...ds: object[]) => { const s = table(feed(ds), '2026-12-01', []).ahead[0].steps!; return s.map((e) => kinds(s, e)); };
  expect(of(due('a', '2026-12-05', 20, ['short']), due('a', '2026-12-20', 30, ['short']))).toEqual(['', '']);
  expect(of(due('a', '2026-12-05', 20, ['short', 'documentary']), due('a', '2026-12-20', 30))).toEqual(['Shorts, Docs', 'All films']);
  expect(of(due('a', '2026-12-05', 20, ['short', 'documentary', 'feature']), due('a', '2026-12-20', 30, ['short'])))
    .toEqual(['3 kinds of film', 'Shorts']);
});

it('filters by fee, leaving out those with none published', () => {
  const t = only(table(feed([due('a', '2026-12-05'), due('b', '2026-12-06', 50), due('c', '2026-12-07', 0)]), '2026-12-01', []), noFilters, 40);
  expect(ids(t.ahead)).toEqual(['c']);
});

it('gives each deadline the color its days left call for', () => {
  expect([-1, 0, 10, 11, 21, 22, 42, 43, 400].map(lane)).toEqual(
    ['closed', 'now', 'now', 'soon', 'soon', 'next', 'next', 'later', 'later']);
});

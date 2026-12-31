import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, test } from 'vitest';
import { byDeadline, byEvent, closes, daysLeft, deadlinesOf, deck, initials, noFilters, opening, portalName, runs, shorthand, summary, undatedText, wheelMonths, type Filters } from '../src/lib/rules';
import { forBrowsing, parseFeed } from '../src/lib/feed';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const cases = JSON.parse(read('fixtures/rule-cases.json'));
const sample = parseFeed(JSON.parse(read('fixtures/feed-sample.json')));

describe("the apps' rule cases", () => {
  const feed = parseFeed(cases.feed);
  test.each(cases.cases as { name: string; filters: Partial<Filters>; shows: string[] }[])('$name', (c) => {
    // Through the trimmed feed too, since that is what the page filters.
    for (const f of [feed, forBrowsing(feed)]) {
      const d = deck(f, cases.today, { ...noFilters, ...c.filters });
      const ids = new Set([...d.entries.map((e) => e.festival.id), ...d.undated.map((u) => u.festival.id)]);
      expect([...ids].sort()).toEqual(c.shows);
    }
  });
});

// The copies here must be the festivals repo's own, where that repo sits beside this one.
test.each(['rule-cases.json', 'feed-sample.json'])('%s is the current one', (name) => {
  const theirs = new URL(`../../festivals/festival-wheel/${name}`, import.meta.url);
  if (existsSync(theirs)) expect(read(`fixtures/${name}`)).toBe(readFileSync(theirs, 'utf8'));
});

describe('the feed sample', () => {
  it('never names FilmFreeway, and keeps its link', () => {
    const sundance = sample.festivals.find((f) => f.id === 'sundance')!;
    expect(portalName(sundance)).toBeUndefined();
    expect(sundance.submit).toContain('filmfreeway.com');
    expect(portalName({ ...sundance, portal: 'festhome' })).toBe('Festhome');
  });
  it('lists each festival once ahead, or as undated', () => {
    const y = byDeadline(deck(sample, '2026-09-14'), '2026-09-14');
    const ids = [...y.months.flatMap((m) => m.rows.map((r) => r.festival.id)), ...y.undated.map((u) => u.festival.id)];
    expect(ids.sort()).toEqual(sample.festivals.map((f) => f.id).sort());
  });
  it('counts a deadline closing today as open, and yesterday as closed', () => {
    const on = (today: string) => deck(sample, today).entries.find((e) => e.closes === '2026-09-15')!.daysLeft;
    expect([on('2026-09-15'), on('2026-09-16')]).toEqual([0, -1]);
  });
  it('drops a deadline 31 days after it closes', () => {
    const has = (today: string) => deck(sample, today).entries.some((e) => e.closes === '2026-09-15');
    expect([has('2026-10-15'), has('2026-10-16')]).toEqual([true, false]);
  });
  it('puts festival dates under the next event window', () => {
    const e = byEvent(sample, deck(sample, '2026-09-14'), '2026-09-14');
    expect(e.months.flatMap((m) => m.rows).every((r) => r.runs.to >= '2026-09-14')).toBe(true);
  });
});

describe('wording', () => {
  const d = (o: object) => ({ precision: 'day', from: '2026-11-01', to: '2026-11-30', approximate: false, ...o });
  it('never words a month as a day', () => {
    expect(closes(d({ precision: 'month' }))).toBe('Nov 2026');
    expect(closes(d({ precision: 'season', to: '2027-01-31' }))).toBe('Nov 2026 – Jan 2027');
  });
  it('gives the time, and marks an approximate date', () => {
    expect(closes(d({ from: '2026-09-21', to: '2026-09-21', time: '23:59', tz: 'PT', approximate: true })))
      .toBe('~Mon, Sep 21, 2026 · 23:59 PT');
  });
  it('says the rest', () => {
    expect(runs(d({})).replace(/\s/g, ' ')).toBe('Nov 1 – 30, 2026');
    expect([0, 1, -1, 5, -5].map(daysLeft)).toEqual(['Today', 'Tomorrow', 'Yesterday', 'in 5 days', '5 days ago']);
    expect(undatedText({ festival: { id: 'a', name: 'A', entry: 'rolling' } })).toBe('Rolling: submissions any time');
    expect(initials('The Málaga Film Festival')).toBe('M');
  });
});

it('refuses a feed newer than it reads, or an empty one', () => {
  expect(() => parseFeed({ ...cases.feed, format: 2 })).toThrow(/newer/);
  expect(() => parseFeed({ format: 1, festivals: [], deadlines: [] })).toThrow();
});

describe('what the page shares with the iPhone app', () => {
  it('offers every month on the wheel, and on to the last one listed', () => {
    const w = wheelMonths(['2026-11'], '2026-10-13');
    expect([w.length, w[0], w.at(-1)]).toEqual([12, '2026-10', '2027-09']);
    expect(wheelMonths(['2028-02'], '2026-10-13').at(-1)).toBe('2028-02');
  });
  it('prints names in shorthand', () => {
    expect(shorthand('Berlin International Film Festival')).toBe('Berlin Int’l FF');
  });
  it('says what the filters show', () => {
    expect(summary(noFilters)).toBe('Showing every kind of film at every festival.');
    expect(summary({ ...noFilters, categories: ['feature', 'short'], onlyAcademy: true, place: 'us' }))
      .toBe('Showing shorts and features at Academy-qualifying festivals based in the United States.');
  });
  it('opens a card at the Edition still taking films, else the latest', () => {
    const d = (cycle: number, to: string) => ({ festival: 'a', cycle, closes: { precision: 'day', from: to, to }, categories: [] });
    const deadlines = [d(2028, '2027-06-01'), d(2027, '2026-12-01'), d(2027, '2026-10-01')];
    const feed = { festivals: [], events: [], previous: [], deadlines, editions: [{ festival: 'b', cycle: 2025 }, { festival: 'b', cycle: 2026 }] } as any;
    expect(['2026-11-01', '2026-12-01', '2026-12-02', '2028-01-01'].map((today) => opening(feed, 'a', today))).toEqual([2027, 2027, 2028, 2028]);
    expect([opening(feed, 'b', '2027-01-01'), opening(feed, 'c', '2027-01-01')]).toEqual([2026, undefined]);
    expect(deadlinesOf(feed.deadlines, 'a', 2027).map((x) => x.closes.to)).toEqual(['2026-10-01', '2026-12-01']);
  });
});

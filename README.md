# festivaldeadlines.com

The Festival Deadlines website: search, filters, a month view and a page for each festival, plus
the support and privacy pages the App Store listing links to. Browsing is free here; the watchlist,
reminders, widgets and submission tracking are only in the paid iPhone app (Micah's choice,
2026-12-21), so none of them belongs on this site.

Built with Astro from the published feed, https://spiritape.github.io/festival-feed/deadlines.json.
React runs only the home page's search, filters and month view.

    npm install
    npm run dev        # http://localhost:4321
    npm test           # the rules, against the apps' own cases
    npm run check      # types
    npm run build      # into dist/

`FEED_FILE=../festival-feed/deadlines.json` builds from a local copy of the feed.

- **`src/lib/rules.ts` is a port of FestivalCore** (the festivals repo), which stays the original.
  `test/fixtures/` holds copies of its `rule-cases.json` and `feed-sample.json`; the tests fail if
  they fall behind the ones in `../festivals/festival-wheel/`.
- **Logos load in the visitor's browser from each festival's own site**, never from here (the
  festivals repo's ADR 0007). The few addresses that are Google's icon service show initials.
- **A bad feed fails the build**, which leaves the last good site up.
- Pages are built with the feed's date; day counts then follow the visitor's own today.

## Going live

`main` still holds the coming-soon page that GitHub Pages serves. Until the move:

1. Set the date in `src/pages/privacy.astro`, and check it names the host's logging fairly.
2. Host `dist/` on Cloudflare, with a build after each daily feed update.
3. Point festivaldeadlines.com at it, then redirect filmfestivaldeadlines.app and
   festivaldeadlines.app to it. `/privacy/` and `/support/` must keep their addresses: the App
   Store listing uses them.

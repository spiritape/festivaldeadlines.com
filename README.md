# festivaldeadlines.com

The Festival Deadlines website, made to look and work like the iPhone app: the year's deadlines under the
month wheel, turned to the festivals' own dates by the title, with search, filters and a card for each
festival. A phone gets the app's screens; a computer has the filters, the list and the card side by side.
It also has the support and privacy pages the App Store listing links to. Browsing is free here; the watchlist,
reminders, widgets and submission tracking are only in the paid iPhone app (Micah's choice,
2026-12-21), so none of them belongs on this site. The About page only pictures them (`AppPreview.astro`):
drawn in HTML after the app's own screens, with made-up festivals, so change it when those screens change.

Built with Astro from the published feed, https://spiritape.github.io/festival-feed/deadlines.json.
React runs only the home page (`Browse.tsx` and `MonthWheel.tsx`). The card beside its list is fetched from the
festival's own page, so there is one card to keep, in `src/pages/festivals/[id].astro`.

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
  festivals repo's ADR 0007). The few addresses that are Google's icon service show initials,
  unless `src/data/website-logos.json` names one on the festival's own site that a browser can load.
  That file also names larger copies of icons the feed has only small. Icons of 64 pixels or less are smoothed
  on a festival's card as they are drawn (`src/lib/live.ts`).
- **Logos are checked once a week** by `.github/workflows/logo-check.yml` (`scripts/logo_check.mjs`),
  because a festival that rebuilds its site breaks its address here. The newest result is
  `logo-check.json` on the `logo-check` release, and Micah's Festival Roster dashboard lists it.
- **A bad feed fails the build**, which leaves the last good site up.
- Pages are built with the feed's date; day counts then follow the visitor's own today.

## Hosting

Live at https://festivaldeadlines.com since 2026-12-21. Cloudflare Workers (`festivaldeadlines` in
Micah's account) builds every commit to `main`: `npm run build`, then `npx wrangler deploy`.
`wrangler.jsonc` says what is served and `public/_headers` its headers.
`.github/workflows/new-feed.yml` commits the feed's fingerprint when the feed changes, which is what
rebuilds the site each day. https://festivaldeadlines.spiritapes.workers.dev is the same site,
hidden from search engines, and a commit pushed to any other branch gets a preview copy of its own.

Set in Cloudflare's dashboard, not in this repo:

- Builds use the account's "snakeoilsong build token", shared with that site: deleting it stops both.
- A Workers route, `festivaldeadlines.com/*`, sends the domain to the Worker. The domain's web DNS
  records still name GitHub Pages, which is off; they only have to exist and be proxied for the
  route to answer. The MX and TXT records are the hello@ email's.
- Redirect rules send http and www to https://festivaldeadlines.com, and everything on
  festivaldeadlines.app and filmfestivaldeadlines.app to the same path here.

## Earlier designs

Kept as branches: `date-boxes` (one light list with a date box on each row and all its deadlines as steps, live
until 2026-12-25), `sidebar` (four lanes with every deadline down the left), `light` (the four lanes,
live until 2026-12-23), `lanes` (the same, dark) and `ledger` (a sortable table).

`/privacy/` and `/support/` must keep their addresses: the App Store listing uses them.

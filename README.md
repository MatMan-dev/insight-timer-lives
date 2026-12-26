# Every Insight Timer live session

An unofficial public page that lists every upcoming Insight Timer live session, not just the featured ones the website shows. Each session links to its page on insighttimer.com, where it plays.

A GitHub Action, started every 30 minutes by the Cloudflare Worker in `relay/`, rebuilds the page from the same public feed Insight Timer's old "Browse all Live" page used, and publishes it with GitHub Pages.

Ask the Expert has its own page, and each teacher's page lists their replays. A page of every teacher's replays works at `?view=replays` but the menu doesn't lead to it yet (`REPLAYS_ON` in `template.html`). The replay list is refreshed twice a day (`replays.mjs`) and reused from the published site in between.

"Teachers near you" is switched off for now (`NEAR_ON` in `template.html`). It uses the town on each teacher's Insight Timer profile, which arrives with the sessions, and looks up visitors' towns in `places/` ([GeoNames](https://www.geonames.org), CC BY 4.0; remade with `scripts/make-places.mjs`). A visitor's town stays in their browser.

Not affiliated with or endorsed by Insight Timer.

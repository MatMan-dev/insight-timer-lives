# Every Insight Timer live session

An unofficial public page that lists every upcoming Insight Timer live session, not just the featured ones the website shows. Each session links to its page on insighttimer.com, where it plays.

A GitHub Action, started every 30 minutes by the Cloudflare Worker in `relay/`, rebuilds the page from the same public feed Insight Timer's old "Browse all Live" page used, and publishes it with GitHub Pages.

Ask the Expert has its own page, and each teacher's page lists their replays. The Replays page (`?view=replays`) lists every teacher's. The replay list is refreshed twice a day (`replays.mjs`) and reused from the published site in between.

"Add to calendar" on each card offers that one live, or a subscription to all of that teacher's lives. Tapping a type offers a subscription to that type. The calendar page (`?view=calendar`) has all of these in one place, plus every live (`cal/all.ics`), with a teacher search at the top.

"Teachers near you" is switched off for now (`NEAR_ON` in `template.html`). It uses the town on each teacher's Insight Timer profile, which arrives with the sessions, and looks up visitors' towns in `places/` ([GeoNames](https://www.geonames.org), CC BY 4.0; remade with `scripts/make-places.mjs`). A visitor's town stays in their browser. Teachers' towns are only used while the page is being built and are never saved in this repository, so if it's switched on it covers only teachers with a session coming up.

The world map (`?view=map`, `MAP_ON` in `template.html`) is in `map.js`, which only loads on that page. It shows lives by the teacher's country, or US state (`areas.mjs`), and never their town, with no outside map service: the outline in `world.json` is from [Natural Earth](https://www.naturalearthdata.com) (public domain), remade with `scripts/make-world.mjs`. Town data is published only while "Teachers near you" is on.

Not affiliated with or endorsed by Insight Timer.

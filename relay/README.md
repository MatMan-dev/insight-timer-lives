# Live check relay

The page asks this small Cloudflare Worker once a minute which sessions are live right now,
so each card can show **LIVE** or **Ended** without waiting for the next rebuild.
Browsers can't ask Insight Timer's feed directly, so the Worker relays it.
It runs on Cloudflare's free plan and caches each answer for 60 seconds.

## Setting it up (once)

1. Sign in at https://dash.cloudflare.com and open Workers & Pages directly: https://dash.cloudflare.com/?to=/:account/workers-and-pages
2. Click **Create application**, choose to import a repository, connect GitHub, and pick `insight-timer-lives`.
3. Set the root directory to `relay` (the name and settings come from `wrangler.toml`), then **Deploy**.
4. Copy the Worker's address (like `https://insight-timer-lives.<you>.workers.dev`) and set `LIVE_API` near the top of the script in `template.html` to it.

If the Worker is down or Insight Timer's feed fails, the page quietly goes back to the schedule.

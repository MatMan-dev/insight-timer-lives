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

## Rebuilding the page on time

GitHub's own schedule often runs the rebuild hours late. The Worker fixes that: every 30 minutes
Cloudflare runs it on a timer, and it asks GitHub to rebuild the page. It needs a GitHub token:

1. Make a fine-grained token at https://github.com/settings/personal-access-tokens/new with
   access to only `insight-timer-lives` and the permission **Actions: Read and write**.
2. In Cloudflare, open the Worker, go to **Settings → Variables and Secrets**, add a **Secret**
   named `GH_TOKEN`, paste the token, and save.

Without the secret the timer does nothing, and the page only rebuilds when you run the "Update live list" workflow by hand or push a change to it, since GitHub's own schedule was removed.

## Who's on the page now

`/now` on the Worker shows roughly how many people have the page open and which countries they're in.
Only someone with the private link (`/now#<key>`) sees the numbers. The repo holds only a fingerprint
of the key, `NOW_KEY_HASH`. To change the key, make a new long random one and replace the
fingerprint with its SHA-256: `printf %s "<key>" | sha256sum`.

Each open page sends a random number with its once-a-minute live check. The number is new on every page load
and isn't stored in the browser. The Worker keeps it with the country, and deletes both
within about five minutes of the page closing. Tabs in the background aren't counted, and two open tabs count as two.

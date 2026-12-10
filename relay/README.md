# Live check relay

The page asks this small Cloudflare Worker once a minute which sessions are live right now,
so each card can show **LIVE** or **Ended** without waiting for the next rebuild.
Browsers can't ask Insight Timer's feed directly, so the Worker relays it.
It runs on Cloudflare's free plan and caches each answer for 60 seconds.

## Setting it up (once)

1. Sign up free at https://dash.cloudflare.com/sign-up
2. Go to **Workers & Pages** → **Create** → **Create Worker** (the "Hello World" starter), name it `insight-timer-live`, and click **Deploy**.
3. Click **Edit code**, replace everything with the contents of `worker.js`, and click **Deploy**.
4. Copy the Worker's address (like `https://insight-timer-live.<you>.workers.dev`) and set `LIVE_API` near the top of the script in `template.html` to it.

If the Worker is down or Insight Timer's feed fails, the page quietly goes back to the schedule.

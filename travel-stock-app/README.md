# Commute & Stocks PWA

A phone-installable web app with two parts:

1. **Travel** — shift-aware Thameslink commute alerts for Streatham ⇄ St Pancras
   International, tuned to a 4-on/4-off shift pattern (4 days on 07:00–19:00,
   4 off, 4 days on 19:00–07:00, 4 off, repeat), with a walk on to 11-21 Canal
   Reach factored into the recommended departure time.
2. **Stocks** — a daily digest of news, upcoming earnings dates and dividend
   (ex-date/pay-date) info for a watchlist you manage in the app. This is a
   news/calendar feed, not a portfolio tracker — no holdings or values are
   stored.

It's built as a **PWA** (installable via "Add to Home Screen"), backed by a
small **Node/Express server** that does the polling and sends real push
notifications even when the app is closed.

## How it's put together

```
travel-stock-app/
  server/     Node/Express backend: shift math, rail + stock APIs, cron jobs, web push
  web/        Static PWA frontend served by the same backend
```

- **Rail data**: [Huxley2](https://github.com/jpsingleton/Huxley2), a free
  open wrapper around National Rail's live Darwin departure boards. No API
  key needed against the public instance. Station codes used: `STE`
  (Streatham) and `STP` (St Pancras International).
- **Stock data**: [Finnhub](https://finnhub.io) free tier — company news,
  earnings calendar, dividend dates. Needs a free API key.
- **Push notifications**: [Web Push](https://web.dev/push-notifications-overview/)
  with VAPID keys — works on Android/desktop Chrome/Firefox everywhere, and
  on iOS **only after** the app has been added to the Home Screen (iOS
  16.4+).
- **Scheduling**: `node-cron` inside the server checks every minute whether
  a commute alert is due, and once a day (07:00 server time) builds the
  stock digest.

## 1. Local setup

```bash
cd travel-stock-app/server
npm install
cp ../.env.example .env
```

Edit `.env`:

- `SHIFT_CYCLE_START` — the date of the **first day of a day-shift on-block**
  you can remember (any date, past or future, that was/is a `07:00–19:00`
  day 1 of a 4-on run). Everything else is calculated from that anchor.
- `FINNHUB_API_KEY` — free key from https://finnhub.io/register
- `STOCK_WATCHLIST` — comma-separated tickers, e.g. `AAPL,MSFT,VOD.L`
  (editable later from the app's Settings tab too)
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — generate with:
  ```bash
  npx web-push generate-vapid-keys
  ```
- Journey/walk/alert-lead minutes are pre-filled with sensible defaults —
  tweak if your actual times differ.

Run it:

```bash
npm start
# -> http://localhost:3000
```

Open that URL on your phone (same Wi-Fi network) to try it before deploying.

## 2. Deploying so alerts work with your phone locked

Push notifications only work while the server is actually running and
reachable from the internet (so it can talk to your phone's push service).
Easiest free options:

- **Render.com** (free web service tier) — connect this repo, set the root
  directory to `travel-stock-app/server`, build command `npm install`, start
  command `npm start`, and add all the `.env` values as environment
  variables in the dashboard.
- **Fly.io** — `fly launch` from `travel-stock-app/server`, then
  `fly secrets set KEY=value` for each `.env` entry.
- Self-hosting (e.g. a Raspberry Pi or home server with a domain/HTTPS in
  front of it via something like Cloudflare Tunnel) also works fine — the
  server has no external dependencies beyond outbound HTTPS calls to Huxley2
  and Finnhub.

**Important**: set `TZ=Europe/London` as an environment variable wherever
you deploy, so the shift schedule and 07:00 digest cron line up with UK
local time (including BST).

Whatever URL you deploy to (e.g. `https://your-app.onrender.com`) is what
you'll open on your phone in step 3.

## 3. Installing on your phone

**Android (Chrome)**: open the deployed URL → menu → "Add to Home screen".

**iOS (Safari)**: open the deployed URL → Share icon → "Add to Home
Screen". You must launch the app **from the Home Screen icon** (not Safari)
for push notifications to work — this is an Apple restriction, not a bug.

Then in the app, tap **"Enable alerts"** in the top bar and accept the
notification permission prompt. That registers your phone with the server.

## Notes on the shift schedule logic

`server/src/shiftSchedule.js` treats the pattern as a repeating 16-day
cycle from `SHIFT_CYCLE_START`:

| Days | Status |
|------|--------|
| 1–4  | On, day shift 07:00–19:00 |
| 5–8  | Off |
| 9–12 | On, night shift 19:00–07:00 (next day) |
| 13–16 | Off |

For every on-shift day it derives two commute "legs" — to work and back
home — each with a recommended departure time (arrival time minus journey
time minus walk time) and an alert-check time (`ALERT_LEAD_MINUTES` before
departure, default 50 min), when the scheduler pulls the live Huxley2 board
and pushes a notification with the next train, platform, and any
delay/cancellation it finds.

## Notes on the stock digest

Finnhub's free tier can be rate-limited and some endpoints (dividend
calendar in particular) vary in what they return depending on plan and
exchange coverage — the server treats each ticker/endpoint independently,
so one missing data point doesn't blank the whole report. If a ticker shows
"No recent news" or no dividend badge, that's most likely a free-tier data
gap rather than an app bug — worth checking finnhub.io's docs/dashboard if
it looks consistently wrong for a symbol you care about.

## Extending

- Multiple people/phones can subscribe — every registered push subscription
  gets every alert (there's no per-user split).
- The watchlist can be edited any time from the Settings tab in the app; it
  persists in `server/data/db.json` (gitignored).
- Want additional home/office pairs later? Everything routes through
  `STATION_HOME`/`STATION_WORK` in config, plus the CRS codes passed to
  `/api/travel/live` — extending to more stations/lines is mostly a matter
  of parameterising those instead of hardcoding two.

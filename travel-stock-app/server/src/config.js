import 'dotenv/config';

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  port: num(process.env.PORT, 3000),

  shiftCycleStart: process.env.SHIFT_CYCLE_START || '2026-08-17',

  journeyMinutes: num(process.env.JOURNEY_MINUTES, 25),
  walkMinutes: num(process.env.WALK_MINUTES, 12),
  alertLeadMinutes: num(process.env.ALERT_LEAD_MINUTES, 50),

  huxleyBaseUrl: process.env.HUXLEY_BASE_URL || 'https://huxley2.azurewebsites.net',
  huxleyAccessToken: process.env.HUXLEY_ACCESS_TOKEN || '',
  stationHome: process.env.STATION_HOME || 'STE',
  stationWork: process.env.STATION_WORK || 'STP',

  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidContactEmail: process.env.VAPID_CONTACT_EMAIL || 'mailto:example@example.com',

  finnhubApiKey: process.env.FINNHUB_API_KEY || '',
  stockWatchlist: (process.env.STOCK_WATCHLIST || 'AAPL,MSFT')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean),
};

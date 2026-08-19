import { config } from '../config.js';
import { getWatchlist } from '../store.js';

const BASE_URL = 'https://finnhub.io/api/v1';
const FETCH_TIMEOUT_MS = 8000;

function fmt(date) {
  return date.toISOString().slice(0, 10);
}

async function fetchJson(path, params = {}) {
  if (!config.finnhubApiKey) {
    throw new Error('FINNHUB_API_KEY is not set - see .env.example');
  }
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('token', config.finnhubApiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Finnhub ${path} failed: ${res.status} ${res.statusText}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

/** Company news for one ticker over the last `hoursBack` hours. */
async function getNewsForSymbol(symbol, hoursBack = 24) {
  const to = new Date();
  const from = new Date(to.getTime() - hoursBack * 60 * 60000);
  const items = await fetchJson('/company-news', { symbol, from: fmt(from), to: fmt(to) });
  return items.slice(0, 5).map((n) => ({
    symbol,
    headline: n.headline,
    summary: n.summary,
    url: n.url,
    source: n.source,
    datetime: new Date(n.datetime * 1000).toISOString(),
  }));
}

/** Upcoming earnings dates for one ticker in the next `daysAhead` days. */
async function getEarningsForSymbol(symbol, daysAhead = 14) {
  const from = new Date();
  const to = new Date(from.getTime() + daysAhead * 24 * 60 * 60000);
  const data = await fetchJson('/calendar/earnings', { symbol, from: fmt(from), to: fmt(to) });
  return (data.earningsCalendar || []).map((e) => ({
    symbol,
    date: e.date,
    hour: e.hour, // 'bmo' (before market open), 'amc' (after market close), or ''
    epsEstimate: e.epsEstimate,
    revenueEstimate: e.revenueEstimate,
  }));
}

/** Upcoming/recent dividend events for one ticker. */
async function getDividendsForSymbol(symbol, daysAhead = 30) {
  const from = new Date();
  const to = new Date(from.getTime() + daysAhead * 24 * 60 * 60000);
  const data = await fetchJson('/stock/dividend', { symbol, from: fmt(from), to: fmt(to) });
  const list = Array.isArray(data) ? data : [];
  return list.map((d) => ({
    symbol,
    exDate: d.date,
    payDate: d.payDate,
    recordDate: d.recordDate,
    declarationDate: d.declarationDate,
    amount: d.amount,
    currency: d.currency,
  }));
}

/**
 * Builds the full daily digest across the watchlist. Each ticker is fetched
 * independently so one failing symbol/endpoint doesn't blank the report.
 */
export async function getDailyDigest() {
  const watchlist = getWatchlist();
  const results = await Promise.all(
    watchlist.map(async (symbol) => {
      const [news, earnings, dividends] = await Promise.all([
        getNewsForSymbol(symbol).catch((err) => ({ error: err.message })),
        getEarningsForSymbol(symbol).catch((err) => ({ error: err.message })),
        getDividendsForSymbol(symbol).catch((err) => ({ error: err.message })),
      ]);
      return { symbol, news, earnings, dividends };
    })
  );

  return {
    generatedAt: new Date().toISOString(),
    watchlist,
    tickers: results,
  };
}

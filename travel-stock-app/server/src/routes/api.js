import { Router } from 'express';
import { config } from '../config.js';
import { getTodayStatus, getScheduleWindow, getUpcomingLegs } from '../shiftSchedule.js';
import { getDepartureBoard } from '../services/rail.js';
import { getDailyDigest } from '../services/stocks.js';
import { getLastDigest } from '../jobs/scheduler.js';
import { addPushSubscription, removePushSubscription, getWatchlist, setWatchlist } from '../store.js';

export const api = Router();

// ---- Shift / travel ----

api.get('/shift/today', (req, res) => {
  res.json(getTodayStatus());
});

api.get('/shift/schedule', (req, res) => {
  const days = Math.min(Number(req.query.days) || 16, 60);
  res.json(getScheduleWindow(days));
});

api.get('/travel/next-legs', (req, res) => {
  const days = Math.min(Number(req.query.days) || 4, 16);
  res.json(getUpcomingLegs(days));
});

api.get('/travel/live', async (req, res) => {
  const from = req.query.from || config.stationHome;
  const to = req.query.to || config.stationWork;
  try {
    const board = await getDepartureBoard(from, to, Number(req.query.rows) || 6);
    res.json(board);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// ---- Stocks ----

api.get('/stocks/digest', async (req, res) => {
  const cached = getLastDigest();
  if (cached && !req.query.fresh) {
    return res.json(cached);
  }
  try {
    const digest = await getDailyDigest();
    res.json(digest);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

api.get('/stocks/watchlist', (req, res) => {
  res.json({ watchlist: getWatchlist() });
});

api.put('/stocks/watchlist', async (req, res) => {
  const { watchlist } = req.body || {};
  if (!Array.isArray(watchlist)) {
    return res.status(400).json({ error: 'watchlist must be an array of ticker strings' });
  }
  await setWatchlist(watchlist);
  res.json({ watchlist: getWatchlist() });
});

// ---- Push notifications ----

api.get('/push/public-key', (req, res) => {
  res.json({ publicKey: config.vapidPublicKey });
});

api.post('/push/subscribe', async (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint) {
    return res.status(400).json({ error: 'invalid subscription object' });
  }
  await addPushSubscription(sub);
  res.status(201).json({ ok: true });
});

api.post('/push/unsubscribe', async (req, res) => {
  const { endpoint } = req.body || {};
  if (!endpoint) return res.status(400).json({ error: 'endpoint required' });
  await removePushSubscription(endpoint);
  res.json({ ok: true });
});

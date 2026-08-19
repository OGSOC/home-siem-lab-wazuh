import { JSONFilePreset } from 'lowdb/node';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbFile = path.join(__dirname, '..', 'data', 'db.json');

const defaultData = {
  pushSubscriptions: [], // web-push subscription objects
  watchlist: config.stockWatchlist,
  sentAlerts: {}, // legId -> ISO timestamp, so we don't spam duplicate alerts
};

const db = await JSONFilePreset(dbFile, defaultData);

export async function addPushSubscription(sub) {
  const exists = db.data.pushSubscriptions.some((s) => s.endpoint === sub.endpoint);
  if (!exists) {
    db.data.pushSubscriptions.push(sub);
    await db.write();
  }
}

export async function removePushSubscription(endpoint) {
  db.data.pushSubscriptions = db.data.pushSubscriptions.filter((s) => s.endpoint !== endpoint);
  await db.write();
}

export function getPushSubscriptions() {
  return db.data.pushSubscriptions;
}

export function getWatchlist() {
  return db.data.watchlist;
}

export async function setWatchlist(tickers) {
  db.data.watchlist = tickers.map((t) => t.trim().toUpperCase()).filter(Boolean);
  await db.write();
}

export function wasAlertSent(legId) {
  return Boolean(db.data.sentAlerts[legId]);
}

export async function markAlertSent(legId) {
  db.data.sentAlerts[legId] = new Date().toISOString();
  // Keep the dedup table from growing forever - prune anything older than 3 days.
  const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
  for (const [id, ts] of Object.entries(db.data.sentAlerts)) {
    if (new Date(ts).getTime() < cutoff) delete db.data.sentAlerts[id];
  }
  await db.write();
}

export default db;

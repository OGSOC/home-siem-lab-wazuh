import webpush from 'web-push';
import { config } from '../config.js';
import { getPushSubscriptions, removePushSubscription } from '../store.js';

let configured = false;

function ensureConfigured() {
  if (configured) return true;
  if (!config.vapidPublicKey || !config.vapidPrivateKey) {
    console.warn('[push] VAPID keys not set - push notifications are disabled. See .env.example.');
    return false;
  }
  webpush.setVapidDetails(config.vapidContactEmail, config.vapidPublicKey, config.vapidPrivateKey);
  configured = true;
  return true;
}

/**
 * Sends a notification payload to every registered subscription. Dead
 * subscriptions (410/404) are pruned automatically.
 */
export async function sendPushToAll(payload) {
  if (!ensureConfigured()) return { sent: 0, skipped: true };

  const subs = getPushSubscriptions();
  const body = JSON.stringify(payload);

  const results = await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(sub, body);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await removePushSubscription(sub.endpoint);
        }
        throw err;
      }
    })
  );

  const sent = results.filter((r) => r.status === 'fulfilled').length;
  return { sent, total: subs.length, skipped: false };
}

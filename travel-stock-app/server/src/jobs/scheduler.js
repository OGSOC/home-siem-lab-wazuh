import cron from 'node-cron';
import { getUpcomingLegs } from '../shiftSchedule.js';
import { getLiveBoardForLeg, summariseBoard } from '../services/rail.js';
import { getDailyDigest } from '../services/stocks.js';
import { sendPushToAll } from '../services/push.js';
import { wasAlertSent, markAlertSent } from '../store.js';

let lastDigest = null;

export function getLastDigest() {
  return lastDigest;
}

/**
 * Every minute: look at upcoming commute legs, and for any leg whose
 * alert-check time has just passed, pull the live board and push a
 * recommendation (with delay/cancellation info if there is any).
 */
async function checkCommuteAlerts() {
  const now = new Date();
  const legs = getUpcomingLegs(2, now).filter((leg) => leg.alertCheckAt <= now);

  for (const leg of legs) {
    if (wasAlertSent(leg.id)) continue;

    try {
      const board = await getLiveBoardForLeg(leg);
      const summary = summariseBoard(board);
      const direction = leg.direction === 'to_work' ? 'Commute to work' : 'Commute home';

      await sendPushToAll({
        title: `${direction} - ${leg.from} -> ${leg.to}`,
        body: `${summary.headline}. Aim to leave by ${leg.recommendedDeparture.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`,
        tag: leg.id,
        data: { type: 'travel', legId: leg.id },
      });

      await markAlertSent(leg.id);
    } catch (err) {
      console.error(`[scheduler] failed to check leg ${leg.id}:`, err.message);
    }
  }
}

/** Once a day: build the stock digest and push a summary notification. */
async function runStockDigest() {
  try {
    lastDigest = await getDailyDigest();

    const earningsToday = lastDigest.tickers.filter((t) =>
      Array.isArray(t.earnings) && t.earnings.some((e) => e.date === new Date().toISOString().slice(0, 10))
    );
    const exDivSoon = lastDigest.tickers.filter((t) => Array.isArray(t.dividends) && t.dividends.length > 0);

    const parts = [];
    if (earningsToday.length) parts.push(`Earnings today: ${earningsToday.map((t) => t.symbol).join(', ')}`);
    if (exDivSoon.length) parts.push(`Dividend dates coming up: ${exDivSoon.map((t) => t.symbol).join(', ')}`);
    if (!parts.length) parts.push('No earnings or dividend dates in the next window.');

    await sendPushToAll({
      title: 'Daily stock digest ready',
      body: parts.join(' | '),
      tag: 'stock-digest',
      data: { type: 'stocks' },
    });
  } catch (err) {
    console.error('[scheduler] stock digest failed:', err.message);
  }
}

export function startScheduler() {
  // Every minute, check whether any commute alert is due.
  cron.schedule('* * * * *', () => {
    checkCommuteAlerts().catch((err) => console.error('[scheduler] checkCommuteAlerts error:', err));
  });

  // Every day at 07:00 server time - build & push the stock digest.
  cron.schedule('0 7 * * *', () => {
    runStockDigest().catch((err) => console.error('[scheduler] runStockDigest error:', err));
  });

  // Populate an initial digest on boot so the UI has something to show.
  runStockDigest().catch((err) => console.error('[scheduler] initial stock digest failed:', err));

  console.log('[scheduler] started (commute check every minute, stock digest daily at 07:00)');
}

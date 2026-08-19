import { config } from '../config.js';

const FETCH_TIMEOUT_MS = 8000;

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Huxley2 request failed: ${res.status} ${res.statusText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Live departure board from `fromCrs`, filtered to services calling at
 * `toCrs`, via Huxley2 (a free wrapper around National Rail's Darwin feed).
 * https://github.com/jpsingleton/Huxley2
 */
export async function getDepartureBoard(fromCrs, toCrs, numRows = 6) {
  const base = config.huxleyBaseUrl.replace(/\/$/, '');
  let url = `${base}/departures/${fromCrs}/to/${toCrs}/${numRows}`;
  if (config.huxleyAccessToken) {
    url += `?accessToken=${encodeURIComponent(config.huxleyAccessToken)}`;
  }

  const board = await fetchJson(url);
  const services = (board.trainServices || []).map((s) => ({
    scheduledDeparture: s.std,
    estimatedDeparture: s.etd, // "On time", "Delayed", "Cancelled", or a HH:mm
    platform: s.platform || null,
    operator: s.operator,
    isCancelled: s.isCancelled || s.etd === 'Cancelled',
    isDelayed: !s.isCancelled && s.etd !== 'On time' && s.etd !== s.std,
    delayReason: s.cancelReason || s.delayReason || null,
  }));

  return {
    locationName: board.locationName,
    filterLocationName: board.filterLocationName,
    generatedAt: board.generatedAt,
    nrccMessages: (board.nrccMessages || []).map((m) => m.value),
    services,
  };
}

/**
 * Convenience wrapper for a commute leg produced by shiftSchedule.js.
 */
export async function getLiveBoardForLeg(leg, numRows = 6) {
  return getDepartureBoard(leg.from, leg.to, numRows);
}

/**
 * Summarises a board for a push notification: is anything disrupted, and
 * what's the best next service.
 */
export function summariseBoard(board) {
  const next = board.services[0];
  const disrupted = board.services.filter((s) => s.isCancelled || s.isDelayed);

  if (!next) {
    return { headline: 'No services found', disrupted: [], next: null };
  }

  if (disrupted.length === 0) {
    return {
      headline: `Next train ${next.scheduledDeparture} - on time${next.platform ? `, platform ${next.platform}` : ''}`,
      disrupted: [],
      next,
    };
  }

  const worst = disrupted[0];
  const headline = worst.isCancelled
    ? `Train ${worst.scheduledDeparture} CANCELLED${worst.delayReason ? `: ${worst.delayReason}` : ''}`
    : `Train ${worst.scheduledDeparture} delayed (now ${worst.estimatedDeparture})${worst.delayReason ? `: ${worst.delayReason}` : ''}`;

  return { headline, disrupted, next };
}

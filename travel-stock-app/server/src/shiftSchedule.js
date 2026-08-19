import { config } from './config.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const CYCLE_LENGTH = 16; // 4 days on (day shift) / 4 off / 4 days on (night shift) / 4 off

function atMidnight(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function withTime(date, hours, minutes = 0) {
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

/**
 * Classifies a calendar date within the 16-day cycle.
 * Days 0-3: on, day shift (07:00-19:00)
 * Days 4-7: off
 * Days 8-11: on, night shift (19:00-07:00 next day)
 * Days 12-15: off
 */
export function getDayIndex(date) {
  const start = atMidnight(new Date(config.shiftCycleStart));
  const target = atMidnight(date);
  const diffDays = Math.round((target - start) / DAY_MS);
  return mod(diffDays, CYCLE_LENGTH);
}

/**
 * Returns the shift instance (if any) that STARTS on the given calendar date.
 * Night shifts that start the previous day and run past midnight are only
 * returned when queried by their start date, not the date they end on.
 */
export function getShiftForDate(date) {
  const idx = getDayIndex(date);
  const day = atMidnight(date);

  if (idx >= 0 && idx <= 3) {
    return {
      shiftType: 'day',
      onDayNumber: idx + 1, // 1-4
      start: withTime(day, 7, 0),
      end: withTime(day, 19, 0),
    };
  }

  if (idx >= 8 && idx <= 11) {
    const next = new Date(day.getTime() + DAY_MS);
    return {
      shiftType: 'night',
      onDayNumber: idx - 8 + 1, // 1-4
      start: withTime(day, 19, 0),
      end: withTime(next, 7, 0),
    };
  }

  return null; // off day
}

/**
 * Builds the list of commute "legs" (a train journey you need to make) for a
 * single shift instance: one leg to get to work, one to get home.
 */
function legsForShift(shift) {
  const travelToWork = config.journeyMinutes + config.walkMinutes;
  const travelHome = config.journeyMinutes + config.walkMinutes;

  const departHomeBy = new Date(shift.start.getTime() - travelToWork * 60000);
  const departWorkAt = new Date(shift.end.getTime() + config.walkMinutes * 60000);

  return [
    {
      id: `${shift.start.toISOString()}-to-work`,
      direction: 'to_work',
      from: config.stationHome,
      to: config.stationWork,
      shiftType: shift.shiftType,
      mustArriveBy: shift.start,
      recommendedDeparture: departHomeBy,
      alertCheckAt: new Date(departHomeBy.getTime() - config.alertLeadMinutes * 60000),
    },
    {
      id: `${shift.start.toISOString()}-from-work`,
      direction: 'from_work',
      from: config.stationWork,
      to: config.stationHome,
      shiftType: shift.shiftType,
      mustArriveBy: null,
      recommendedDeparture: departWorkAt,
      alertCheckAt: new Date(departWorkAt.getTime() - config.alertLeadMinutes * 60000),
    },
  ];
}

/**
 * Returns { date, onShift, shift } for `days` consecutive calendar days
 * starting today.
 */
export function getScheduleWindow(days = 16, from = new Date()) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(atMidnight(from).getTime() + i * DAY_MS);
    const shift = getShiftForDate(date);
    out.push({ date, onShift: Boolean(shift), shift });
  }
  return out;
}

/**
 * Flattens the schedule window into individual commute legs, sorted by time,
 * for everything from `from` up to `days` ahead.
 */
export function getUpcomingLegs(days = 16, from = new Date()) {
  const legs = getScheduleWindow(days, from)
    .filter((d) => d.onShift)
    .flatMap((d) => legsForShift(d.shift));
  return legs
    .filter((leg) => leg.recommendedDeparture.getTime() >= from.getTime() - 12 * 60 * 60000)
    .sort((a, b) => a.recommendedDeparture - b.recommendedDeparture);
}

export function getTodayStatus(from = new Date()) {
  const shift = getShiftForDate(from);
  if (!shift) return { onShift: false };
  return { onShift: true, ...shift, legs: legsForShift(shift) };
}

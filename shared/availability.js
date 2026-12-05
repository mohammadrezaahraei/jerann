import { isoDateTime, tehranClock, timeMinutes, timeText } from "./booking.js";

// Older reservations keep their original time interval. Each new booking holds one configured start time.
export const freeSlot = `NOT EXISTS (
  SELECT 1 FROM bookings AS reserved
  WHERE reserved.booking_date=slot.booking_date AND reserved.status IN ('pending','confirmed')
    AND reserved.start_time<=slot.start_time
    AND (reserved.start_time=slot.start_time OR reserved.end_time>slot.start_time)
)`;

const inFuture = "(slot.booking_date>? OR (slot.booking_date=? AND slot.start_time>=?))";
const openSlots = `${inFuture} AND ${freeSlot}`;

export function isFutureSlot(date, time, now = tehranClock()) {
  const minute = timeMinutes(time);
  return Number.isFinite(isoDateTime(date)) && Number.isFinite(minute)
    && (date > now.date || (date === now.date && minute > now.minutes));
}

export function monthRange(params) {
  const from = params.get("from");
  const until = params.get("until");
  const span = (isoDateTime(until) - isoDateTime(from)) / 86_400_000;
  return span >= 0 && span <= 31 ? { from, until } : null;
}

function clockParameters(now) {
  return [now.date, now.date, timeText(Math.floor(now.minutes) + 1)];
}

export function scheduleQuery(db, range, includeNearest = false, now = tehranClock()) {
  const { from, until } = range;
  const future = clockParameters(now);
  if (!includeNearest) {
    return db.prepare(`
      SELECT slot.booking_date, slot.start_time FROM salon_slots AS slot
      WHERE slot.booking_date BETWEEN ? AND ? AND ${openSlots}
      ORDER BY slot.booking_date, slot.start_time
    `).bind(from, until, ...future);
  }

  return db.prepare(`
    WITH first_open AS (
      SELECT slot.booking_date FROM salon_slots AS slot WHERE slot.booking_date>=? AND ${openSlots}
      ORDER BY slot.booking_date, slot.start_time LIMIT 1
    )
    SELECT slot.booking_date, slot.start_time FROM salon_slots AS slot
    WHERE (slot.booking_date BETWEEN ? AND ? OR slot.booking_date=(SELECT booking_date FROM first_open))
      AND ${openSlots}
    ORDER BY slot.booking_date, slot.start_time
  `).bind(from, ...future, from, until, ...future);
}

export function groupSchedule(rows) {
  const dates = new Map();
  for (const { booking_date, start_time } of rows) {
    if (!dates.has(booking_date)) dates.set(booking_date, []);
    dates.get(booking_date).push(start_time);
  }
  return [...dates].map(([date, times]) => ({ date, times }));
}

export async function legacyAvailability(db, date, serviceId, suggest) {
  const now = tehranClock();
  if (!Number.isFinite(isoDateTime(date)) || date < now.date) {
    return { slots: [], nextDate: null, reason: "past" };
  }
  if (!Number.isSafeInteger(serviceId) || serviceId <= 0) return { slots: [], nextDate: null, reason: "invalid_service" };

  const [service, schedule] = await db.batch([
    db.prepare("SELECT id FROM services WHERE id=? AND active=1").bind(serviceId),
    scheduleQuery(db, { from: date, until: date }, suggest, now),
  ]);
  if (!service.results.length) return { slots: [], nextDate: null, reason: "invalid_service" };

  const days = groupSchedule(schedule.results);
  const slots = days.find(day => day.date === date)?.times ?? [];
  return { slots, nextDate: slots.length ? null : days[0]?.date ?? null, reason: slots.length ? null : "closed" };
}

export async function saveSchedule(db, updates, now = tehranClock()) {
  if (!Array.isArray(updates) || updates.length === 0 || updates.length > 31) return false;
  const dates = new Set();
  const inputs = [];
  for (const update of updates) {
    if (!update || !Number.isFinite(isoDateTime(update.date)) || update.date < now.date || dates.has(update.date)) return false;
    if (!Array.isArray(update.times) || update.times.length > 1440 ||
      update.times.some(time => !Number.isFinite(timeMinutes(time)))) return false;
    dates.add(update.date);
    inputs.push({ date: update.date, times: [...new Set(update.times)] });
  }

  const payload = JSON.stringify(inputs);
  await db.batch([
    db.prepare("DELETE FROM salon_slots WHERE booking_date IN (SELECT json_extract(value,'$.date') FROM json_each(?))").bind(payload),
    db.prepare(`
      INSERT INTO salon_slots(booking_date,start_time)
      SELECT json_extract(day.value,'$.date'), slot.value
      FROM json_each(?) AS day JOIN json_each(day.value,'$.times') AS slot
    `).bind(payload),
  ]);
  return true;
}

import { addDays, isoDateTime, tehranClock, timeMinutes, timeText, weekday } from "./booking.js";

export const availabilityWindowDays = 30;

function forDay(date, service, hours, blocked, busy, now) {
  if (blocked.has(date)) return { slots: [], reason: "blocked" };

  const schedule = hours.get(weekday(date));
  if (!schedule?.is_open) return { slots: [], reason: "closed" };

  const start = timeMinutes(schedule.start_time);
  const end = timeMinutes(schedule.end_time);
  const duration = Number(service.duration_minutes);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isInteger(duration) || duration <= 0) {
    return { slots: [], reason: "closed" };
  }

  const reserved = busy.get(date) ?? [];
  const slots = [];

  for (let minute = start; minute + duration <= end; minute += 30) {
    if (date === now.date && minute < now.minutes) continue;
    if (reserved.some(booking => minute < booking.end && minute + duration > booking.start)) continue;
    slots.push(timeText(minute));
  }

  return { slots, reason: slots.length ? null : "full" };
}

export async function getAvailability(db, date, serviceId, { suggestNext = false, now = tehranClock() } = {}) {
  if (!Number.isFinite(isoDateTime(date)) || date < now.date) {
    return { response: { slots: [], reason: "past", nextDate: null } };
  }
  if (!Number.isSafeInteger(serviceId) || serviceId <= 0) {
    return { response: { slots: [], reason: "invalid_service", nextDate: null } };
  }

  const lastDate = suggestNext ? addDays(date, availabilityWindowDays) || "9999-12-31" : date;
  const [serviceRows, hourRows, blockedRows, bookingRows] = await db.batch([
    db.prepare("SELECT * FROM services WHERE id=? AND active=1").bind(serviceId),
    db.prepare("SELECT weekday,is_open,start_time,end_time FROM business_hours"),
    db.prepare("SELECT date FROM blocked_dates WHERE date BETWEEN ? AND ?").bind(date, lastDate),
    db.prepare(`
      SELECT booking_date,start_time,end_time FROM bookings
      WHERE booking_date BETWEEN ? AND ? AND status IN ('pending','confirmed')
    `).bind(date, lastDate),
  ]);
  const service = serviceRows.results?.[0];
  if (!service) return { response: { slots: [], reason: "invalid_service", nextDate: null } };

  const hours = new Map((hourRows.results ?? []).map(row => [Number(row.weekday), row]));
  const blocked = new Set((blockedRows.results ?? []).map(row => row.date));
  const busy = new Map();
  for (const booking of bookingRows.results ?? []) {
    const list = busy.get(booking.booking_date) ?? [];
    list.push({ start: timeMinutes(booking.start_time), end: timeMinutes(booking.end_time) });
    busy.set(booking.booking_date, list);
  }

  const response = { ...forDay(date, service, hours, blocked, busy, now), nextDate: null };
  if (suggestNext && response.slots.length === 0) {
    for (let next = addDays(date, 1); next && next <= lastDate; next = addDays(next, 1)) {
      if (forDay(next, service, hours, blocked, busy, now).slots.length) {
        response.nextDate = next;
        break;
      }
    }
  }

  return { service, response };
}

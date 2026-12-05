import { addDays, isoDateTime, weekday } from "../shared/booking.js";

const persianParts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric",
});
const persianLong = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "UTC", weekday: "long", year: "numeric", month: "long", day: "numeric",
});
const persianMonth = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "UTC", year: "numeric", month: "long",
});
const persianDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "UTC", month: "long", day: "numeric" });
const localTimestamp = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
});
const numbers = new Intl.NumberFormat("fa-IR");

export const iranWeekdays = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
export const monthWeekdays = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
export const faNumber = value => numbers.format(value);
export const faTime = value => String(value).replace(/[0-9]/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

function dateParts(formatter, timestamp) {
  return Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
}

export function formatDate(date) {
  const value = isoDateTime(date);
  if (!Number.isFinite(value)) return "—";
  const { weekday, day, month, year } = dateParts(persianLong, value);
  return `${weekday} ${day} ${month} ${year}`;
}

export function formatDay(date) {
  const { day, month } = dateParts(persianDay, isoDateTime(date));
  return `${day} ${month}`;
}

export function formatMonth(date) {
  const { month, year } = dateParts(persianMonth, isoDateTime(date));
  return `${month} ${year}`;
}

export function formatTimestamp(value) {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : value.replace(" ", "T") + "Z";
  const time = Date.parse(normalized);
  if (!Number.isFinite(time)) return "—";
  const { day, month, year, hour, minute } = dateParts(localTimestamp, time);
  return `${day} ${month} ${year} · ${hour}:${minute}`;
}

function getPersianParts(date) {
  return Object.fromEntries(persianParts.formatToParts(isoDateTime(date)).map(({ type, value }) => [type, Number(value)]));
}

export function firstOfMonth(date) {
  return addDays(date, 1 - getPersianParts(date).day);
}

export function shiftMonth(first, direction) {
  return firstOfMonth(addDays(first, direction < 0 ? -1 : 32));
}

export function calendarDays(first) {
  const { month, year } = getPersianParts(first);
  const offset = (weekday(first) + 1) % 7;
  const days = Array.from({ length: offset }, () => null);

  for (let day = 0; day < 31; day++) {
    const date = addDays(first, day);
    if (!date) break;
    const parts = getPersianParts(date);
    if (parts.month !== month || parts.year !== year) break;
    days.push({ date, day: parts.day });
  }

  return days;
}

export function formatNotification(body) {
  return String(body ?? "")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, date => Number.isFinite(isoDateTime(date)) ? formatDate(date) : date)
    .replace(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g, faTime);
}

export function monthParams(first, options = {}) {
  const until = calendarDays(first).at(-1).date;
  return new URLSearchParams({ from: first, until, ...options });
}

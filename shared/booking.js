const dayMs = 86_400_000;

const tehranFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tehran",
  calendar: "gregory",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export const bookingLabels = {
  pending: "در انتظار تأیید",
  confirmed: "تأیید شده",
  rejected: "رد شده",
  cancelled: "لغو شده",
  completed: "انجام شده",
};

export function tehranClock(now = new Date()) {
  const parts = Object.fromEntries(tehranFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute) + Number(parts.second) / 60,
  };
}

export function isoDateTime(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return NaN;
  return time;
}

export function addDays(date, days) {
  const time = isoDateTime(date) + days * dayMs;
  if (!Number.isFinite(time)) return "";
  const iso = new Date(time).toISOString();
  return iso[0] === "+" || iso[0] === "-" ? "" : iso.slice(0, 10);
}

export function weekday(date) {
  return new Date(isoDateTime(date)).getUTCDay();
}

export function timeMinutes(value) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function timeText(minutes) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

export function latinDigits(value) {
  const localDigits = "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩";
  return String(value ?? "").replace(/[۰-۹٠-٩]/g, digit => String(localDigits.indexOf(digit) % 10));
}

export function needsDecisionReason(status) {
  return status === "rejected" || status === "cancelled";
}

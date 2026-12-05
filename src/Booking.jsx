import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Check, RefreshCw, Scissors } from "lucide-react";
import { latinDigits, tehranClock, timeMinutes, weekday } from "../shared/booking.js";
import Calendar from "./Calendar.jsx";
import { api } from "./http.js";
import { faNumber, faTime, firstOfMonth, formatDate, formatDay, iranWeekdays, monthParams } from "./persian-date.js";
import PushSetting from "./PushSetting.jsx";
import { Notice, SectionHeading } from "./ui.jsx";

const emptyContact = { name: "", phone: "", note: "" };
const monthLifetime = 30_000;

function timeList(day, clock) {
  if (!day || day.date < clock.date) return [];
  return day.date > clock.date ? day.times : day.times.filter(slot => timeMinutes(slot) > clock.minutes);
}

export default function Booking({ active, onTrack, onCode }) {
  const [services, setServices] = useState(null);
  const [serviceId, setServiceId] = useState("");
  const [initialError, setInitialError] = useState("");
  const [retry, setRetry] = useState(0);
  const [today, setToday] = useState(() => tehranClock().date);
  const [first, setFirst] = useState(() => firstOfMonth(today));
  const [selection, setSelection] = useState({ date: "", time: "" });
  const [calendar, setCalendar] = useState({ first: "", days: [], next: "" });
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [contact, setContact] = useState(emptyContact);
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [receipt, setReceipt] = useState("");
  const months = useRef(new Map());

  useEffect(() => {
    if (!active || services) return undefined;
    const controller = new AbortController();
    const initialMonth = firstOfMonth(tehranClock().date);
    setInitialError("");
    api(`booking-options?${monthParams(initialMonth)}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      const nearest = result.days[0]?.date;
      const next = nearest && firstOfMonth(nearest);
      const month = {
        first: initialMonth,
        days: result.days.filter(day => firstOfMonth(day.date) === initialMonth),
        next: next && next !== initialMonth ? nearest : "",
        updated: Date.now(),
      };
      months.current.set(initialMonth, month);
      setServices(result.services);
      setServiceId(String(result.services[0]?.id ?? ""));
      setToday(result.today);
      setFirst(next || initialMonth);
      setSelection({ date: nearest || "", time: "" });
      setCalendar(month);
    }).catch(error => {
      if (!controller.signal.aborted) setInitialError(error.message);
    });
    return () => controller.abort();
  }, [active, services, retry]);

  useEffect(() => {
    if (!active || !services?.length) return undefined;
    const cached = months.current.get(first);
    if (cached) {
      setCalendar(cached);
      if (Date.now() - cached.updated < monthLifetime) {
        setScheduleLoading(false);
        setScheduleError("");
        return undefined;
      }
    }
    const controller = new AbortController();
    setScheduleError("");
    setScheduleLoading(true);
    api(`schedule?${monthParams(first, { next: "1" })}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      const days = result.days.filter(day => firstOfMonth(day.date) === first);
      const next = result.days.find(day => firstOfMonth(day.date) !== first)?.date ?? "";
      const month = { first, days, next, updated: Date.now() };
      months.current.set(first, month);
      setCalendar(month);
      setToday(result.today);
      setSelection(previous => {
        const selectedDay = days.find(day => day.date === previous.date);
        return selectedDay?.times.includes(previous.time) ? previous : { date: selectedDay?.date ?? days[0]?.date ?? "", time: "" };
      });
    }).catch(error => {
      if (!controller.signal.aborted) setScheduleError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setScheduleLoading(false);
    });
    return () => controller.abort();
  }, [active, services, first, revision]);

  useEffect(() => {
    if (!active || !services?.length) return undefined;
    const refreshVisible = () => {
      if (document.visibilityState === "visible") setRevision(value => value + 1);
    };
    const timer = setInterval(refreshVisible, monthLifetime);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [active, services]);

  const selected = services?.find(item => String(item.id) === serviceId);
  const { date, time } = selection;
  const days = calendar.first === first ? calendar.days : [];
  const now = tehranClock();
  const dayTimes = timeList(days.find(day => day.date === date), now);
  const availableDays = days.filter(day => timeList(day, now).length);
  const canBook = selected && dayTimes.includes(time) && !scheduleError;

  function refreshMonth() {
    const cached = months.current.get(first);
    if (cached) months.current.set(first, { ...cached, updated: 0 });
    setRevision(value => value + 1);
  }

  function chooseMonth(month, nextDate = "") {
    if (month !== first) {
      setFirst(month);
      const cached = months.current.get(month);
      setSelection({ date: nextDate || cached?.days[0]?.date || "", time: "" });
      setScheduleError("");
    }
  }

  function chooseDate(nextDate) {
    setSelection({ date: nextDate, time: "" });
    setBookingError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting || !canBook) return;
    setSubmitting(true);
    setBookingError("");
    setReceipt("");
    try {
      const { bookingCode } = await api("bookings", {
        method: "POST",
        data: { ...contact, serviceId: Number(serviceId), date, time },
      });
      setReceipt(bookingCode);
      onCode(bookingCode);
      setContact(emptyContact);
      setSelection({ date, time: "" });
      const cached = months.current.get(first);
      if (cached) {
        const updatedDays = cached.days.map(day => day.date === date
          ? { ...day, times: day.times.filter(slot => slot !== time) } : day).filter(day => day.times.length);
        const updated = { ...cached, days: updatedDays, updated: 0 };
        months.current.set(first, updated);
        setCalendar(updated);
        if (!updatedDays.some(day => day.date === date)) setSelection({ date: updatedDays[0]?.date ?? "", time: "" });
      }
      setRevision(value => value + 1);
      requestAnimationFrame(() => document.getElementById("booking-code")?.focus());
    } catch (error) {
      setBookingError(error.message);
      if (error.status === 409) {
        setSelection({ date, time: "" });
        refreshMonth();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="glass-panel" aria-labelledby="booking-heading">
    <SectionHeading id="booking-heading" icon={CalendarDays} title="درخواست رزرو نوبت" description="خدمت، تاریخ و ساعت دلخواهتان را انتخاب کنید." />
    {initialError ? <Notice tone="error">
      <p>{initialError}</p><button className="text-button" type="button" onClick={() => setRetry(value => value + 1)}>تلاش دوباره</button>
    </Notice> : !services ? <p className="field-note" role="status">در حال دریافت خدمات و ساعت‌های آزاد…</p> :
      !services.length ? <Notice>در حال حاضر خدمتی برای رزرو آنلاین فعال نیست.</Notice> :
      <form className="booking-form" onSubmit={submit}>
        <div className="booking-fields">
          <label className="field"><span>خدمت</span>
            <span className="select-shell">
              <Scissors aria-hidden="true" />
              <select value={serviceId} disabled={submitting} onChange={event => {
                setServiceId(event.target.value);
                setBookingError("");
              }}>
                {services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </span>
          </label>
          {selected && <div className="service-details">
            {selected.price_toman > 0 ? `${faNumber(selected.price_toman)} تومان` : "استعلام قیمت"}
          </div>}
          <div className="field">
            <span>تاریخ شمسی</span>
            <Calendar first={first} date={date} today={today} available={new Set(availableDays.map(day => day.date))}
              disabled={submitting} onMonth={chooseMonth} onChange={chooseDate} />
            {availableDays.length > 0 && <div className="day-shortcuts" aria-label="روزهای قابل رزرو">
              {availableDays.slice(0, 3).map(day => <button type="button" className="shortcut" aria-pressed={day.date === date}
                key={day.date} disabled={submitting} onClick={() => chooseDate(day.date)}>
                <b>{day.date === today ? "امروز" : iranWeekdays[weekday(day.date)]}</b>
                <span>{formatDay(day.date)}</span>
              </button>)}
            </div>}
          </div>
          <div className="field">
            <div className="row slot-heading">
              <span>ساعت آزاد <small>به وقت تهران</small></span>
              <button className="icon-button" type="button" aria-label="به‌روزرسانی ساعت‌های آزاد"
                title="به‌روزرسانی ساعت‌های آزاد" onClick={refreshMonth} disabled={scheduleLoading || submitting}>
                <RefreshCw aria-hidden="true" />
              </button>
            </div>
            {scheduleError ? <Notice tone="error"><p>{scheduleError}</p>
              <button className="text-button" type="button" onClick={refreshMonth}>تلاش دوباره</button></Notice> :
              dayTimes.length > 0 ? <div className="time-grid" aria-label="ساعت‌های آزاد">
                {dayTimes.map(slot => <button className="time-chip" type="button" aria-pressed={time === slot}
                  key={slot} disabled={submitting} onClick={() => setSelection({ date, time: slot })}>{faTime(slot)}</button>)}
              </div> : <div className="availability-empty" role="status">
                <p>{scheduleLoading || calendar.first !== first ? "در حال دریافت ساعت‌های آزاد…" :
                  availableDays.length ? "یک روز آزاد از تقویم انتخاب کنید." : "در این ماه ساعت آزادی برای رزرو وجود ندارد."}</p>
                {calendar.first === first && calendar.next && !scheduleLoading &&
                  <button className="secondary-button nearest-day" type="button"
                    onClick={() => chooseMonth(firstOfMonth(calendar.next), calendar.next)}>
                    <CalendarDays aria-hidden="true" />
                    <span>نزدیک‌ترین نوبت <b>{formatDate(calendar.next)}</b></span>
                    <ArrowLeft aria-hidden="true" />
                  </button>}
              </div>}
          </div>
        </div>
        <div className="contact-fields">
          <label className="field"><span>نام و نام خانوادگی</span>
            <input autoComplete="name" name="name" required minLength={2} maxLength={80}
              value={contact.name} onChange={event => setContact({ ...contact, name: event.target.value })} />
          </label>
          <label className="field"><span>شماره موبایل</span>
            <input dir="ltr" type="tel" inputMode="tel" autoComplete="tel-national" name="phone"
              placeholder="0912xxxxxxx" pattern="09[0-9]{9}" required
              value={contact.phone} onChange={event => setContact({ ...contact, phone: latinDigits(event.target.value).replace(/[^0-9]/g, "").slice(0, 11) })} />
          </label>
          <label className="field"><span>توضیحات <small>اختیاری</small></span>
            <textarea name="note" rows={3} maxLength={500}
              value={contact.note} onChange={event => setContact({ ...contact, note: event.target.value })} />
          </label>
          <p className="field-note">نوبت پس از تأیید سالن قطعی می‌شود. پرداخت در سالن انجام می‌شود.</p>
          {bookingError && <Notice tone="error">{bookingError}</Notice>}
          <button type="submit" className="primary-button" disabled={!canBook || submitting}>
            <Check aria-hidden="true" /> {submitting ? "در حال ثبت…" : "ثبت درخواست رزرو"}
          </button>
        </div>
      </form>}
    {receipt && <div className="booking-receipt">
      <span>درخواست ثبت شد. کد پیگیری را نگه دارید.</span>
      <b id="booking-code" tabIndex={-1} dir="ltr">{receipt}</b>
      <button type="button" className="secondary-button" onClick={() => onTrack(receipt)}>پیگیری درخواست <ArrowLeft aria-hidden="true" /></button>
      <PushSetting key={receipt} code={receipt} />
    </div>}
  </section>;
}

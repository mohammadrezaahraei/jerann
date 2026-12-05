import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Check, Clock3, Scissors } from "lucide-react";
import { addDays, latinDigits, tehranClock, weekday } from "../shared/booking.js";
import { availabilityWindowDays } from "../shared/availability.js";
import Calendar from "./Calendar.jsx";
import { api } from "./http.js";
import { faNumber, faTime, formatDate, formatDay, iranWeekdays } from "./persian-date.js";
import { Notice, SectionHeading } from "./ui.jsx";

const emptyContact = { name: "", phone: "", note: "" };
const emptyReasons = {
  closed: "سالن در این روز تعطیل است.",
  blocked: "رزرو برای این تاریخ بسته است.",
  full: "برای این خدمت در این روز ساعت آزادی باقی نمانده است.",
  past: "این تاریخ گذشته است. یک روز دیگر را انتخاب کنید.",
  invalid_service: "این خدمت در حال حاضر برای رزرو فعال نیست.",
};

function AppointmentTimes({ availability, time, onTime, onDate, onRetry }) {
  if (availability.phase === "loading") {
    return <p className="field-note" role="status">در حال بررسی ساعت‌های آزاد…</p>;
  }
  if (availability.phase === "error") {
    return <Notice tone="error"><p>{availability.message}</p><button className="text-button" type="button" onClick={onRetry}>بررسی دوباره</button></Notice>;
  }
  if (!availability.slots.length) {
    return <div className="availability-empty" role="status">
      <p>{emptyReasons[availability.reason] || "ساعت آزادی برای این روز پیدا نشد."}</p>
      {availability.nextDate
        ? <button className="secondary-button nearest-day" type="button" onClick={() => onDate(availability.nextDate)}>
            <CalendarDays aria-hidden="true" />
            <span>نزدیک‌ترین نوبت <b>{formatDate(availability.nextDate)}</b></span>
            <ArrowLeft aria-hidden="true" />
          </button>
        : ["closed", "blocked", "full"].includes(availability.reason) && <small>تا {faNumber(availabilityWindowDays)} روز بعد نوبتی پیدا نشد. می‌توانید تاریخ‌های بعدتر را بررسی کنید.</small>}
    </div>;
  }

  return <div className="time-grid" aria-label="ساعت‌های آزاد">
    {availability.slots.map(slot => <button className="time-chip" type="button" aria-pressed={time === slot}
      key={slot} onClick={() => onTime(slot)}>
      {faTime(slot)}
    </button>)}
  </div>;
}

export default function Booking({ active, onTrack, onCode }) {
  const [services, setServices] = useState([]);
  const [serviceId, setServiceId] = useState("");
  const [servicesLoading, setServicesLoading] = useState(true);
  const [serviceError, setServiceError] = useState("");
  const [serviceRefresh, setServiceRefresh] = useState(0);
  const [date, setDate] = useState(() => tehranClock().date);
  const [time, setTime] = useState("");
  const [slotRefresh, setSlotRefresh] = useState(0);
  const [availability, setAvailability] = useState({ key: "", phase: "loading" });
  const [contact, setContact] = useState(emptyContact);
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [receipt, setReceipt] = useState("");
  const pickedDate = useRef(false);
  const today = tehranClock().date;
  const availableKey = `${serviceId}:${date}`;
  const selected = services.find(item => String(item.id) === serviceId);
  const currentAvailability = availability.key === availableKey ? availability : { phase: "loading" };

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    setServicesLoading(true);
    setServiceError("");
    api("services", { signal: controller.signal }).then(items => {
      if (controller.signal.aborted) return;
      setServices(items);
      setServiceId(previous => items.some(item => String(item.id) === previous) ? previous : String(items[0]?.id ?? ""));
      setServicesLoading(false);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setServiceError(error.message);
      setServicesLoading(false);
    });
    return () => controller.abort();
  }, [active, serviceRefresh]);

  useEffect(() => {
    if (!active || !serviceId) return undefined;
    if (date < today) {
      setDate(today);
      setTime("");
      return undefined;
    }

    const controller = new AbortController();
    setAvailability({ key: availableKey, phase: "loading" });
    const params = new URLSearchParams({ date, serviceId, next: "1" });
    api(`availability?${params}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!pickedDate.current && date === today && !result.slots.length && result.nextDate) {
        setDate(result.nextDate);
        setTime("");
        return;
      }
      setAvailability({ ...result, key: availableKey, phase: "ready" });
      setTime(previous => result.slots.includes(previous) ? previous : "");
    }).catch(error => {
      if (!controller.signal.aborted) setAvailability({ key: availableKey, phase: "error", message: error.message });
    });
    return () => controller.abort();
  }, [active, serviceId, date, today, availableKey, slotRefresh]);

  function chooseDate(nextDate) {
    pickedDate.current = true;
    setDate(nextDate);
    setTime("");
    setBookingError("");
  }

  function chooseService(nextService) {
    setServiceId(nextService);
    if (!pickedDate.current) setDate(today);
    setTime("");
    setBookingError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting || currentAvailability.phase !== "ready" || !currentAvailability.slots.includes(time)) return;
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
      setTime("");
      setSlotRefresh(previous => previous + 1);
    } catch (error) {
      setBookingError(error.message);
      if (error.status === 409) {
        setTime("");
        setSlotRefresh(previous => previous + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const shortcuts = [0, 1, 2].map(offset => addDays(today, offset));
  const canBook = !servicesLoading && selected && currentAvailability.phase === "ready" && currentAvailability.slots.includes(time);

  return <section className="glass-panel" aria-labelledby="booking-heading">
    <SectionHeading id="booking-heading" icon={CalendarDays} title="درخواست رزرو نوبت" description="خدمت، تاریخ و ساعت دلخواهتان را انتخاب کنید." />
    {serviceError ? <Notice tone="error">
      <p>{serviceError}</p><button className="text-button" type="button" onClick={() => setServiceRefresh(count => count + 1)}>بارگذاری دوبارهٔ خدمات</button>
    </Notice> : !servicesLoading && !services.length ? <Notice>در حال حاضر خدمتی برای رزرو آنلاین فعال نیست.</Notice> :
      <form className="booking-form" onSubmit={submit}>
        <div className="booking-fields">
          <label className="field"><span>خدمت</span>
            <span className="select-shell">
              <Scissors aria-hidden="true" />
              <select value={serviceId} onChange={event => chooseService(event.target.value)} disabled={servicesLoading || submitting}>
                {services.length ? services.map(item => <option key={item.id} value={item.id}>{item.name}</option>) : <option value="">در حال دریافت خدمات…</option>}
              </select>
            </span>
          </label>
          {selected && <div className="service-details">
            <span><Clock3 aria-hidden="true" /> {faNumber(selected.duration_minutes)} دقیقه</span>
            <span>{selected.price_toman > 0 ? `${faNumber(selected.price_toman)} تومان` : "استعلام قیمت"}</span>
          </div>}
          <div className="field">
            <span>تاریخ شمسی</span>
            <Calendar date={date} today={today} onChange={chooseDate} />
            <div className="day-shortcuts" aria-label="روزهای نزدیک">
              {shortcuts.map((day, offset) => <button type="button" className="shortcut" aria-pressed={day === date}
                key={day} onClick={() => chooseDate(day)}>
                <b>{offset === 0 ? "امروز" : iranWeekdays[weekday(day)]}</b>
                <span>{formatDay(day)}</span>
              </button>)}
            </div>
          </div>
          {selected && <div className="field" aria-live="polite">
            <span>ساعت آزاد <small>به وقت تهران</small></span>
            <AppointmentTimes availability={currentAvailability} time={time}
              onTime={setTime} onDate={chooseDate} onRetry={() => setSlotRefresh(count => count + 1)} />
          </div>}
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
    {receipt && <div className="booking-receipt" role="status">
      <span>درخواست ثبت شد. کد پیگیری را نگه دارید.</span>
      <b dir="ltr">{receipt}</b>
      <button type="button" className="secondary-button" onClick={() => onTrack(receipt)}>پیگیری درخواست <ArrowLeft aria-hidden="true" /></button>
    </div>}
  </section>;
}

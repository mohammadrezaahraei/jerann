import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Clock3, Search } from "lucide-react";
import { latinDigits, needsDecisionReason } from "../shared/booking.js";
import { api } from "./http.js";
import { faTime, formatDate, formatTimestamp } from "./persian-date.js";
import PushSetting from "./PushSetting.jsx";
import { BookingStatus, Notice, SectionHeading } from "./ui.jsx";

export default function Tracking({ code, onCode, requested }) {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef(null);
  const currentBooking = booking?.booking_code === latinDigits(code).trim().toUpperCase() ? booking : null;

  async function track(value) {
    const normalized = latinDigits(value).trim().toUpperCase();
    if (!normalized) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setBooking(null);
    setError("");
    try {
      const result = await api(`tracking/${encodeURIComponent(normalized)}`, { signal: controller.signal });
      if (!controller.signal.aborted) setBooking(result);
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    if (requested) track(requested.code);
    return () => pending.current?.abort();
  }, [requested]);

  return <section className="glass-panel compact-panel" aria-labelledby="tracking-heading">
    <SectionHeading icon={Search} id="tracking-heading" title="پیگیری درخواست" description="کدی که بعد از ثبت نوبت دریافت کردید وارد کنید." />
    <form className="small-form" onSubmit={event => {
      event.preventDefault();
      track(code);
    }}>
      <label className="field"><span>کد پیگیری</span>
        <input dir="ltr" placeholder="JYR-…" value={code} disabled={loading} required onChange={event => {
          onCode(event.target.value);
          setBooking(null);
          setError("");
        }} />
      </label>
      <button className="primary-button" type="submit" disabled={loading}>
        <Search aria-hidden="true" /> {loading ? "در حال بررسی…" : "بررسی وضعیت"}
      </button>
    </form>
    {error && <Notice tone="error">{error}</Notice>}
    {currentBooking && <div className="tracking-result">
      <div className="row"><h3>{currentBooking.service_name}</h3><BookingStatus status={currentBooking.status} /></div>
      <div className="booking-meta">
        <span><CalendarDays aria-hidden="true" /> {formatDate(currentBooking.booking_date)}</span>
        <span><Clock3 aria-hidden="true" /> {faTime(currentBooking.start_time)}</span>
      </div>
      {needsDecisionReason(currentBooking.status) && currentBooking.admin_note?.trim() && <div className="decision-note">
        <b>{currentBooking.status === "rejected" ? "دلیل رد درخواست" : "دلیل لغو نوبت"}</b>
        <p>{currentBooking.admin_note}</p>
      </div>}
      <PushSetting key={currentBooking.booking_code} code={currentBooking.booking_code} />
      {currentBooking.notifications?.length > 0 && <section className="tracking-notices" aria-label="اعلان‌های نوبت">
        <h3>اعلان‌های نوبت</h3>
        {currentBooking.notifications.map(item => <article key={item.id}>
          <b>{item.title}</b><p>{item.body}</p><small>{formatTimestamp(item.created_at)}</small>
        </article>)}
      </section>}
    </div>}
  </section>;
}

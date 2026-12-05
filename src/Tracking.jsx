import React, { useState } from "react";
import { CalendarDays, Clock3, Search } from "lucide-react";
import { latinDigits, needsDecisionReason } from "../shared/booking.js";
import { api } from "./http.js";
import { faTime, formatDate } from "./persian-date.js";
import { BookingStatus, Notice, SectionHeading } from "./ui.jsx";

export default function Tracking({ code, onCode }) {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const currentBooking = booking?.booking_code === latinDigits(code).trim().toUpperCase() ? booking : null;

  async function track(event) {
    event.preventDefault();
    if (loading) return;
    const normalized = latinDigits(code).trim().toUpperCase();
    if (!normalized) return;
    setLoading(true);
    setBooking(null);
    setError("");
    try {
      setBooking(await api(`tracking/${encodeURIComponent(normalized)}`));
    } catch (issue) {
      setError(issue.message);
    } finally {
      setLoading(false);
    }
  }

  return <section className="glass-panel compact-panel" aria-labelledby="tracking-heading">
    <SectionHeading icon={Search} id="tracking-heading" title="پیگیری درخواست" description="کدی که بعد از ثبت نوبت دریافت کردید وارد کنید." />
    <form className="small-form" onSubmit={track}>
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
    {currentBooking && <div className="tracking-result" role="status">
      <div className="row"><h3>{currentBooking.service_name}</h3><BookingStatus status={currentBooking.status} /></div>
      <div className="booking-meta">
        <span><CalendarDays aria-hidden="true" /> {formatDate(currentBooking.booking_date)}</span>
        <span><Clock3 aria-hidden="true" /> {faTime(currentBooking.start_time)}</span>
      </div>
      {needsDecisionReason(currentBooking.status) && currentBooking.admin_note?.trim() && <div className="decision-note">
        <b>{currentBooking.status === "rejected" ? "دلیل رد درخواست" : "دلیل لغو نوبت"}</b>
        <p>{currentBooking.admin_note}</p>
      </div>}
    </div>}
  </section>;
}

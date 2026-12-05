import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CalendarDays, Check, Clock3, LockKeyhole, LogOut, RefreshCw, Scissors, ShieldCheck } from "lucide-react";
import { bookingLabels, needsDecisionReason } from "../shared/booking.js";
import { api } from "./http.js";
import { faNumber, faTime, formatDate, formatNotification, formatTimestamp, iranWeekdays } from "./persian-date.js";
import { BookingStatus, Notice, SectionHeading } from "./ui.jsx";

const sections = [
  ["bookings", "نوبت‌ها", CalendarDays],
  ["notifications", "اعلان‌ها", Bell],
  ["services", "خدمات", Scissors],
  ["hours", "ساعات کاری", Clock3],
];

function BookingRow({ booking, working, decision, onDecide, onClose, onReason, onSave }) {
  const reasonLabel = decision?.status === "cancelled" ? "دلیل لغو نوبت" : "دلیل رد درخواست";
  return <article className="manager-row">
    <div className="row"><h3>{booking.customer_name}</h3><BookingStatus status={booking.status} /></div>
    <div className="booking-meta">
      <span><Scissors aria-hidden="true" /> {booking.service_name}</span>
      <span><CalendarDays aria-hidden="true" /> {formatDate(booking.booking_date)}</span>
      <span><Clock3 aria-hidden="true" /> {faTime(booking.start_time)}</span>
      <span className="booking-phone" dir="ltr">{booking.phone}</span>
    </div>
    {booking.note && <p className="field-note">{booking.note}</p>}
    {needsDecisionReason(booking.status) && booking.admin_note && <div className="decision-note">
      <b>{booking.status === "rejected" ? "دلیل رد درخواست" : "دلیل لغو نوبت"}</b>
      <p>{booking.admin_note}</p>
    </div>}
    {decision ? <form className="decision-form" onSubmit={event => {
      event.preventDefault();
      if (decision.reason.trim()) onSave(decision.status, decision.reason);
    }}>
      <label className="field"><span>{reasonLabel} <small>برای مشتری نمایش داده می‌شود</small></span>
        <textarea value={decision.reason} required maxLength={300} rows={3} disabled={working}
          autoFocus onChange={event => onReason(event.target.value)} />
      </label>
      <div className="actions">
        <button className="danger-button" type="submit" disabled={working || !decision.reason.trim()}>
          {working ? "در حال ثبت…" : decision.status === "rejected" ? "ثبت رد درخواست" : "ثبت لغو نوبت"}
        </button>
        <button className="secondary-button" type="button" disabled={working} onClick={onClose}>بازگشت</button>
      </div>
    </form> : booking.status === "pending" ? <div className="actions">
      <button className="secondary-button" type="button" disabled={working} onClick={() => onSave("confirmed")}>تأیید نوبت</button>
      <button className="danger-button" type="button" disabled={working} onClick={() => onDecide("rejected")}>رد درخواست</button>
    </div> : booking.status === "confirmed" && <div className="actions">
      <button className="secondary-button" type="button" disabled={working} onClick={() => onSave("completed")}>ثبت انجام نوبت</button>
      <button className="danger-button" type="button" disabled={working} onClick={() => onDecide("cancelled")}>لغو نوبت</button>
    </div>}
  </article>;
}

function ServiceEditor({ service, save }) {
  const [values, setValues] = useState(service);
  const [saving, setSaving] = useState(false);

  return <form className="manager-row editor" onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    try { await save(values); } finally { setSaving(false); }
  }}>
    <h3>{service.name}</h3>
    <label className="field"><span>نام خدمت</span><input value={values.name} required minLength={2}
      onChange={event => setValues({ ...values, name: event.target.value })} /></label>
    <div className="editor-grid">
      <label className="field"><span>مدت به دقیقه</span><input type="number" min={15} max={600} required value={values.duration_minutes}
        onChange={event => setValues({ ...values, duration_minutes: event.target.value })} /></label>
      <label className="field"><span>قیمت به تومان</span><input type="number" min={0} required value={values.price_toman}
        onChange={event => setValues({ ...values, price_toman: event.target.value })} /></label>
    </div>
    <div className="row">
      <label className="checkbox"><input type="checkbox" checked={!!values.active}
        onChange={event => setValues({ ...values, active: event.target.checked })} /> رزرو فعال</label>
      <button className="secondary-button" type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیرهٔ خدمت"}</button>
    </div>
  </form>;
}

function HoursEditor({ hours, save }) {
  const [values, setValues] = useState(hours);
  const [saving, setSaving] = useState(false);

  return <form className="manager-row editor" onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    try { await save(values); } finally { setSaving(false); }
  }}>
    <h3>{iranWeekdays[hours.weekday]}</h3>
    <div className="editor-grid">
      <label className="field"><span>شروع</span><input type="time" required value={values.start_time}
        onChange={event => setValues({ ...values, start_time: event.target.value })} /></label>
      <label className="field"><span>پایان</span><input type="time" required value={values.end_time}
        onChange={event => setValues({ ...values, end_time: event.target.value })} /></label>
    </div>
    <div className="row">
      <label className="checkbox"><input type="checkbox" checked={!!values.is_open}
        onChange={event => setValues({ ...values, is_open: event.target.checked })} /> روز کاری</label>
      <button className="secondary-button" type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیرهٔ ساعات"}</button>
    </div>
  </form>;
}

export default function Salon({ active, onExit }) {
  const [signedIn, setSignedIn] = useState(false);
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [section, setSection] = useState("bookings");
  const [filter, setFilter] = useState("all");
  const [decision, setDecision] = useState(null);
  const [workingBooking, setWorkingBooking] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const loadVersion = useRef(0);

  const load = useCallback(async (signal) => {
    const version = ++loadVersion.current;
    try {
      const data = await api("admin/dashboard", { signal });
      if (!signal?.aborted && version === loadVersion.current) setDashboard(data);
    } catch (issue) {
      if (signal?.aborted || version !== loadVersion.current) return;
      if (issue.status === 401) {
        setSignedIn(false);
        setDashboard(null);
      }
      setError(issue.message);
    }
  }, []);

  useEffect(() => {
    if (!active || !signedIn) return undefined;
    const controller = new AbortController();
    load(controller.signal);
    const timer = setInterval(() => load(controller.signal), 20_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [active, signedIn, load]);

  async function login(event) {
    event.preventDefault();
    if (signingIn) return;
    setSigningIn(true);
    setError("");
    try {
      await api("admin/login", { method: "POST", data: { password } });
      setPassword("");
      setSignedIn(true);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSigningIn(false);
    }
  }

  async function update(path, data, message) {
    setError("");
    setSaved("");
    try {
      await api(`admin/${path}`, { method: "PATCH", data });
      setSaved(message);
      await load();
      return true;
    } catch (issue) {
      setError(issue.message);
      return false;
    }
  }

  async function changeStatus(id, status, adminNote = "") {
    if (workingBooking === id) return;
    setWorkingBooking(id);
    try {
      if (await update(`bookings/${id}`, { status, adminNote }, "وضعیت درخواست ثبت شد.")) {
        setDecision(previous => previous?.bookingId === id ? null : previous);
      }
    } finally {
      setWorkingBooking(null);
    }
  }

  async function logout() {
    try {
      await api("admin/logout", { method: "POST" });
      ++loadVersion.current;
      setSignedIn(false);
      setDashboard(null);
      setDecision(null);
      setSaved("");
      setError("");
      onExit();
    } catch (issue) {
      setError(issue.message);
    }
  }

  if (!signedIn) return <section className="glass-panel compact-panel" aria-labelledby="salon-heading">
    <SectionHeading id="salon-heading" icon={LockKeyhole} title="ورود به پنل سالن" />
    <form className="small-form" onSubmit={login}>
      <label className="field"><span>رمز مدیریت</span><input dir="ltr" type="password" autoComplete="current-password"
        value={password} required onChange={event => setPassword(event.target.value)} /></label>
      <button className="primary-button" type="submit" disabled={signingIn}>
        <ShieldCheck aria-hidden="true" /> {signingIn ? "در حال ورود…" : "ورود"}
      </button>
    </form>
    {error && <Notice tone="error">{error}</Notice>}
  </section>;

  const bookings = dashboard?.bookings ?? [];
  const notifications = dashboard?.notifications ?? [];
  const visible = bookings.filter(item => filter === "all" || item.status === filter);
  const unread = notifications.filter(item => !item.is_read).length;

  return <section className="glass-panel" aria-labelledby="salon-heading">
    <div className="row manager-heading">
      <SectionHeading id="salon-heading" icon={ShieldCheck} title="مدیریت جیران" />
      <button type="button" className="secondary-button" onClick={() => load()}><RefreshCw aria-hidden="true" /> به‌روزرسانی</button>
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    {saved && <Notice tone="success">{saved}</Notice>}
    {!dashboard && !error && <p className="field-note" role="status">در حال بارگذاری پنل…</p>}
    {dashboard && <>
      <div className="manager-stats">
        <div><b>{faNumber(bookings.length)}</b><span>کل رزرو</span></div>
        <div><b>{faNumber(bookings.filter(item => item.status === "pending").length)}</b><span>در انتظار تأیید</span></div>
        <div><b>{faNumber(bookings.filter(item => item.status === "confirmed").length)}</b><span>تأیید شده</span></div>
      </div>
      <nav className="manager-nav" aria-label="بخش‌های پنل سالن">
        {sections.map(([key, title, Icon]) => <button key={key} type="button" aria-pressed={section === key}
          onClick={() => { setSection(key); setError(""); setSaved(""); }}>
          <Icon aria-hidden="true" /> {title} {key === "notifications" && unread > 0 && <span className="unread-count">{faNumber(unread)}</span>}
        </button>)}
      </nav>
      {section === "bookings" && <>
        <label className="field status-filter"><span>وضعیت نوبت‌ها</span>
          <select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">همه وضعیت‌ها</option>
            {Object.entries(bookingLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        {!visible.length && <p className="field-note">نوبتی در این فهرست نیست.</p>}
        <div className="manager-list">
          {visible.map(booking => <BookingRow key={booking.id} booking={booking} working={workingBooking === booking.id}
            decision={decision?.bookingId === booking.id ? decision : null}
            onDecide={status => setDecision({ bookingId: booking.id, status, reason: "" })}
            onClose={() => setDecision(null)}
            onReason={reason => setDecision(previous => ({ ...previous, reason }))}
            onSave={(status, reason) => changeStatus(booking.id, status, reason)} />)}
        </div>
      </>}
      {section === "notifications" && <>
        {unread > 0 && <button className="secondary-button" type="button"
          onClick={() => update("notifications/read-all", undefined, "اعلان‌ها خوانده شدند.")}>خواندن همه</button>}
        {!notifications.length && <p className="field-note">اعلانی وجود ندارد.</p>}
        <div className="manager-list">
          {notifications.map(item => <article className="manager-row" key={item.id}>
            <h3>{item.title}</h3><p>{formatNotification(item.body)}</p><small>{formatTimestamp(item.created_at)}</small>
          </article>)}
        </div>
      </>}
      {section === "services" && <div className="manager-list manager-editors">
        {dashboard.services.map(service => <ServiceEditor key={service.id} service={service}
          save={values => update(`services/${service.id}`, values, "خدمت ذخیره شد.")} />)}
      </div>}
      {section === "hours" && <div className="manager-list manager-editors">
        {[...dashboard.hours].sort((a, b) => (a.weekday + 1) % 7 - (b.weekday + 1) % 7).map(hours =>
          <HoursEditor key={hours.weekday} hours={hours}
            save={values => update(`hours/${hours.weekday}`, values, "ساعات کاری ذخیره شد.")} />)}
      </div>}
    </>}
    <button className="text-button logout" type="button" onClick={logout}><LogOut aria-hidden="true" /> خروج از پنل</button>
  </section>;
}

import React, { useEffect, useState } from "react";
import { Bell, CalendarDays, Clock3, LockKeyhole, LogOut, RefreshCw, Scissors, ShieldCheck } from "lucide-react";
import { bookingLabels, needsDecisionReason } from "../shared/booking.js";
import { api } from "./http.js";
import { faNumber, faTime, formatDate, formatNotification, formatTimestamp } from "./persian-date.js";
import PushSetting from "./PushSetting.jsx";
import Schedule from "./Schedule.jsx";
import { BookingStatus, Notice, SectionHeading } from "./ui.jsx";

const sections = [
  ["bookings", "نوبت‌ها", CalendarDays],
  ["schedule", "تقویم نوبت‌دهی", Clock3],
  ["notifications", "اعلان‌ها", Bell],
  ["services", "خدمات", Scissors],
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
  const [values, setValues] = useState(() => {
    const { duration_minutes, ...values } = service;
    return values;
  });
  const [saving, setSaving] = useState(false);

  return <form className="manager-row editor" onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    try { await save(values); } finally { setSaving(false); }
  }}>
    <h3>{service.name}</h3>
    <label className="field"><span>نام خدمت</span><input value={values.name} required minLength={2}
      onChange={event => setValues({ ...values, name: event.target.value })} /></label>
    <label className="field"><span>قیمت به تومان</span><input type="number" min={0} required value={values.price_toman}
      onChange={event => setValues({ ...values, price_toman: event.target.value })} /></label>
    <div className="row">
      <label className="checkbox"><input type="checkbox" checked={!!values.active}
        onChange={event => setValues({ ...values, active: event.target.checked })} /> رزرو فعال</label>
      <button className="secondary-button" type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیرهٔ خدمت"}</button>
    </div>
  </form>;
}

export default function Salon({ active, onExit }) {
  const [signedIn, setSignedIn] = useState(null);
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [section, setSection] = useState("bookings");
  const [showSchedule, setShowSchedule] = useState(false);
  const [filter, setFilter] = useState("all");
  const [cursors, setCursors] = useState([]);
  const [decision, setDecision] = useState(null);
  const [workingBooking, setWorkingBooking] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [revision, setRevision] = useState(0);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const before = cursors.at(-1) ?? "";
  const query = new URLSearchParams({ section, ...(section === "bookings" ? { status: filter, before } : {}) }).toString();
  const canLoad = active && signedIn !== false && section !== "schedule";

  useEffect(() => {
    if (!canLoad) return undefined;
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const data = await api(`admin/overview?${query}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setSignedIn(true);
        setDashboard({ query, ...data });
      } catch (issue) {
        if (controller.signal.aborted) return;
        if (issue.status === 401) {
          setSignedIn(false);
          setDashboard(null);
          setDecision(null);
        } else {
          setSignedIn(previous => previous ?? false);
          setError(issue.message);
        }
      } finally {
        loading = false;
      }
    }

    function refreshVisible() {
      if (document.visibilityState === "visible") load();
    }
    load();
    const timer = ["bookings", "notifications"].includes(section) ? setInterval(refreshVisible, 20_000) : null;
    if (timer) document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller.abort();
      if (timer) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refreshVisible);
      }
    };
  }, [canLoad, query, revision, section]);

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
      setRevision(value => value + 1);
      return true;
    } catch (issue) {
      setError(issue.message);
      return false;
    }
  }

  async function changeStatus(id, status, adminNote = "") {
    if (workingBooking !== null) return;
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
      setSignedIn(false);
      setDashboard(null);
      setDecision(null);
      setShowSchedule(false);
      setSection("bookings");
      setFilter("all");
      setCursors([]);
      setSaved("");
      setError("");
      onExit();
    } catch (issue) {
      setError(issue.message);
    }
  }

  if (signedIn !== true) return <section className="glass-panel compact-panel" aria-labelledby="salon-heading">
    <SectionHeading id="salon-heading" icon={LockKeyhole} title="ورود به پنل سالن" />
    <form className="small-form" onSubmit={login}>
      <label className="field"><span>رمز مدیریت</span><input dir="ltr" type="password" autoComplete="current-password"
        value={password} required onChange={event => setPassword(event.target.value)} /></label>
      <button className="primary-button" type="submit" disabled={signingIn || signedIn === null}>
        <ShieldCheck aria-hidden="true" /> {signingIn || signedIn === null ? "در حال بررسی…" : "ورود"}
      </button>
    </form>
    {error && <Notice tone="error">{error}</Notice>}
  </section>;

  const stats = dashboard?.stats;
  const current = dashboard?.query === query ? dashboard : null;
  const items = current?.items ?? [];
  const unread = stats?.unread ?? 0;

  return <section className="glass-panel" aria-labelledby="salon-heading">
    <div className="row manager-heading">
      <SectionHeading id="salon-heading" icon={ShieldCheck} title="مدیریت جیران" />
      <button type="button" className="secondary-button" onClick={() => {
        setError("");
        setRevision(value => value + 1);
        if (section === "schedule") setCalendarRevision(value => value + 1);
      }}><RefreshCw aria-hidden="true" /> به‌روزرسانی</button>
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    {saved && <Notice tone="success">{saved}</Notice>}
    {stats && <div className="manager-stats">
      <div><b>{faNumber(stats.total)}</b><span>کل رزرو</span></div>
      <div><b>{faNumber(stats.pending)}</b><span>در انتظار تأیید</span></div>
      <div><b>{faNumber(stats.confirmed)}</b><span>تأیید شده</span></div>
    </div>}
    <nav className="manager-nav" aria-label="بخش‌های پنل سالن">
      {sections.map(([key, title, Icon]) => <button key={key} type="button" aria-pressed={section === key}
        onClick={() => {
          if (key === "schedule") setShowSchedule(true);
          setSection(key);
          setError("");
          setSaved("");
        }}>
        <Icon aria-hidden="true" /> {title} {key === "notifications" && unread > 0 && <span className="unread-count">{faNumber(unread)}</span>}
      </button>)}
    </nav>
    {showSchedule && <div hidden={section !== "schedule"}>
      <Schedule active={active && section === "schedule"} refresh={calendarRevision} />
    </div>}
    {!current && section !== "schedule" && !error && <p className="field-note" role="status">در حال بارگذاری…</p>}
    {section === "bookings" && <>
      <label className="field status-filter"><span>وضعیت نوبت‌ها</span>
        <select value={filter} onChange={event => {
          setFilter(event.target.value);
          setCursors([]);
          setDecision(null);
        }}>
          <option value="all">همه وضعیت‌ها</option>
          {Object.entries(bookingLabels).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      {current && !items.length && <p className="field-note">نوبتی در این فهرست نیست.</p>}
      <div className="manager-list">
        {items.map(booking => <BookingRow key={booking.id} booking={booking} working={workingBooking !== null}
          decision={decision?.bookingId === booking.id ? decision : null}
          onDecide={status => setDecision({ bookingId: booking.id, status, reason: "" })}
          onClose={() => setDecision(null)}
          onReason={reason => setDecision(previous => ({ ...previous, reason }))}
          onSave={(status, reason) => changeStatus(booking.id, status, reason)} />)}
      </div>
      {(current?.older || cursors.length > 0) && <div className="actions booking-pages">
        {cursors.length > 0 && <button className="secondary-button" type="button" onClick={() => setCursors(values => values.slice(0, -1))}>صفحهٔ قبل</button>}
        {current?.older && <button className="secondary-button" type="button" onClick={() => setCursors(values => [...values, current.older])}>نوبت‌های بیشتر</button>}
      </div>}
    </>}
    {section === "notifications" && <>
      <PushSetting />
      {unread > 0 && <button className="secondary-button" type="button"
        onClick={() => update("notifications/read-all", undefined, "اعلان‌ها خوانده شدند.")}>خواندن همه</button>}
      {current && !items.length && <p className="field-note">اعلانی وجود ندارد.</p>}
      <div className="manager-list">
        {items.map(item => <article className="manager-row" key={item.id}>
          <h3>{item.title}</h3><p>{formatNotification(item.body)}</p><small>{formatTimestamp(item.created_at)}</small>
        </article>)}
      </div>
    </>}
    {section === "services" && <div className="manager-list manager-editors">
      {items.map(service => <ServiceEditor key={service.id} service={service}
        save={values => update(`services/${service.id}`, values, "خدمت ذخیره شد.")} />)}
    </div>}
    <button className="text-button logout" type="button" onClick={logout}><LogOut aria-hidden="true" /> خروج از پنل</button>
  </section>;
}

import React, { useEffect, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { tehranClock, timeMinutes } from "../shared/booking.js";
import { MonthCalendar } from "./Calendar.jsx";
import { api } from "./http.js";
import { faNumber, faTime, firstOfMonth, formatDate, monthParams } from "./persian-date.js";
import { Notice } from "./ui.jsx";

export default function Schedule({ active, refresh }) {
  const [first, setFirst] = useState(() => firstOfMonth(tehranClock().date));
  const [calendar, setCalendar] = useState({ first: "", days: [], today: tehranClock().date });
  const [drafts, setDrafts] = useState({});
  const [time, setTime] = useState("");
  const [repeat, setRepeat] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const hasMonth = calendar.first === first;
  const published = new Map((hasMonth ? calendar.days : []).map(day => [day.date, day.times]));
  const selected = Object.keys(drafts).filter(date => firstOfMonth(date) === first).sort();
  const validTime = Number.isFinite(timeMinutes(time));
  const changed = selected.some(date => (published.get(date) ?? []).join() !== drafts[date].join());

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    setError("");
    api(`admin/schedule?${monthParams(first)}`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setCalendar({ first, ...result });
    }).catch(issue => {
      if (!controller.signal.aborted) setError(issue.message);
    });
    return () => controller.abort();
  }, [active, first, refresh, repeat]);

  function toggleDay(date) {
    if (!hasMonth) return;
    setSaved(false);
    setDrafts(previous => {
      const updated = { ...previous };
      if (Object.hasOwn(previous, date)) delete updated[date];
      else updated[date] = published.get(date) ?? [];
      return updated;
    });
  }

  function addTime(event) {
    event.preventDefault();
    if (!selected.length || !validTime) return;
    setError("");
    setSaved(false);
    setDrafts(previous => {
      const updated = { ...previous };
      for (const date of selected) updated[date] = [...new Set([...updated[date], time])].sort();
      return updated;
    });
  }

  async function saveDays() {
    setSaving(true);
    setError("");
    setSaved(false);
    const updates = selected.map(date => ({ date, times: drafts[date] }));
    try {
      await api("admin/schedule", { method: "PUT", data: { days: updates } });
      setCalendar(previous => {
        const byDate = new Map(previous.days.map(day => [day.date, day]));
        for (const day of updates) {
          if (day.times.length) byDate.set(day.date, day);
          else byDate.delete(day.date);
        }
        return { ...previous, days: [...byDate.values()] };
      });
      setSaved(true);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="schedule-editor" aria-labelledby="salon-schedule">
    <div>
      <h3 id="salon-schedule">تقویم نوبت‌دهی</h3>
      <p className="field-note">یک یا چند روز را انتخاب کنید و ساعت شروع نوبت‌ها را اضافه کنید.</p>
    </div>
    <div className="schedule-layout">
      <div>
        <MonthCalendar first={first} today={calendar.today} selected={new Set(selected)}
          available={new Set(published.keys())} onDay={toggleDay} disabled={saving} loading={!hasMonth}
          onMonth={month => { setFirst(month); setSaved(false); }} />
        <div className="schedule-legend"><span>روز منتشرشده</span><span>روز انتخاب‌شده</span></div>
        {!hasMonth && !error && <p className="field-note" role="status">در حال دریافت تقویم…</p>}
      </div>
      <div className="schedule-controls">
        <h4>{selected.length ? `${faNumber(selected.length)} روز انتخاب شد` : "یک روز را از تقویم انتخاب کنید"}</h4>
        <form className="schedule-time-form" onSubmit={addTime}>
          <label className="field"><span>ساعت شروع <small>به وقت تهران</small></span>
            <input type="time" required dir="ltr" value={time} onChange={event => setTime(event.target.value)}
              disabled={!hasMonth || !selected.length || saving} />
          </label>
          <button type="submit" className="secondary-button" disabled={!hasMonth || !selected.length || !validTime || saving}>
            <Plus aria-hidden="true" /> افزودن ساعت
          </button>
        </form>
        <div className="schedule-days">
          {selected.map(date => <article className="schedule-date" key={date}>
            <h4>{formatDate(date)}</h4>
            {drafts[date].length ? <div className="schedule-times">
              {drafts[date].map(slot => <button key={slot} type="button" className="time-chip slot-remove"
                aria-label={`حذف ساعت ${faTime(slot)} از ${formatDate(date)}`} disabled={saving}
                onClick={() => {
                  setSaved(false);
                  setDrafts(previous => ({ ...previous, [date]: previous[date].filter(value => value !== slot) }));
                }}>
                {faTime(slot)} <X aria-hidden="true" />
              </button>)}
            </div> : <p className="field-note">ساعتی برای رزرو باز نیست.</p>}
          </article>)}
        </div>
        {selected.length > 0 && <button className="primary-button" type="button" onClick={saveDays}
          disabled={!hasMonth || !changed || saving}>
          <Check aria-hidden="true" /> {saving ? "در حال ذخیره…" : "ذخیرهٔ روزها و ساعت‌ها"}
        </button>}
      </div>
    </div>
    {error && <Notice tone="error"><p>{error}</p>{!hasMonth &&
      <button className="text-button" type="button" onClick={() => setRepeat(value => value + 1)}>تلاش دوباره</button>}</Notice>}
    {saved && <Notice tone="success">زمان‌های قابل رزرو برای مشتری به‌روزرسانی شد.</Notice>}
  </section>;
}

import React, { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarDays, faNumber, firstOfMonth, formatDate, formatMonth, monthWeekdays, shiftMonth } from "./persian-date.js";

export function MonthCalendar({ first, today, selected, available, onMonth, onDay, customer = false, disabled = false, loading = false, titleRef }) {
  const titleId = useId();
  return <div className="calendar" aria-labelledby={titleId}>
    <div className="calendar-heading">
      <button type="button" className="icon-button" aria-label="ماه قبل"
        disabled={disabled || first <= firstOfMonth(today)} onClick={() => onMonth(shiftMonth(first, -1))}>
        <ChevronRight aria-hidden="true" />
      </button>
      <b id={titleId} tabIndex={-1} ref={titleRef} aria-live="polite">{formatMonth(first)}</b>
      <button type="button" className="icon-button" aria-label="ماه بعد"
        disabled={disabled} onClick={() => onMonth(shiftMonth(first, 1))}>
        <ChevronLeft aria-hidden="true" />
      </button>
    </div>
    <div className="calendar-grid" aria-busy={loading}>
      {monthWeekdays.map(day => <span className="calendar-weekday" key={day} title={day}>{day.slice(0, 1)}</span>)}
      {calendarDays(first).map((day, index) => day ? <button className="calendar-day" key={day.date} type="button"
        disabled={disabled || loading || day.date < today || (customer && !available.has(day.date))}
        aria-label={formatDate(day.date)} aria-pressed={selected.has(day.date)}
        data-open={available.has(day.date)}
        aria-current={day.date === today ? "date" : undefined} onClick={() => onDay(day.date)}>
        {faNumber(day.day)}
      </button> : <span aria-hidden="true" key={`blank-${index}`} />)}
    </div>
  </div>;
}

export default function Calendar({ first, date, today, available, disabled, onMonth, onChange }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const monthTitle = useRef(null);
  const calendarId = useId();

  useEffect(() => {
    if (open) monthTitle.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="calendar-control" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }}>
    <button className="field-control date-trigger" type="button" ref={trigger}
      aria-expanded={open} aria-controls={open ? calendarId : undefined} disabled={disabled}
      onClick={() => open ? close() : setOpen(true)}>
      <CalendarDays aria-hidden="true" />
      <span>{date ? formatDate(date) : "انتخاب روز از تقویم شمسی"}</span>
      <ChevronDown className="date-chevron" aria-hidden="true" />
    </button>
    {open && <div id={calendarId}>
      <MonthCalendar first={first} today={today} selected={new Set([date])} available={available}
        customer disabled={disabled} titleRef={monthTitle} onMonth={onMonth} onDay={day => {
          onChange(day);
          close();
        }} />
    </div>}
  </div>;
}

import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarDays, faNumber, firstOfMonth, formatDate, formatMonth, monthWeekdays, shiftMonth } from "./persian-date.js";

export default function Calendar({ date, today, onChange }) {
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState(() => firstOfMonth(date));
  const trigger = useRef(null);
  const monthTitle = useRef(null);
  const days = open ? calendarDays(first) : [];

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
      aria-expanded={open} aria-controls="jalali-calendar" onClick={() => {
        if (open) close();
        else {
          setFirst(firstOfMonth(date));
          setOpen(true);
        }
      }}>
      <CalendarDays aria-hidden="true" />
      <span>{formatDate(date)}</span>
      <ChevronDown className="date-chevron" aria-hidden="true" />
    </button>
    {open && <div className="calendar" id="jalali-calendar" aria-labelledby="calendar-month">
      <div className="calendar-heading">
        <button type="button" className="icon-button" aria-label="ماه قبل"
          disabled={first <= firstOfMonth(today)} onClick={() => setFirst(shiftMonth(first, -1))}>
          <ChevronRight aria-hidden="true" />
        </button>
        <b id="calendar-month" tabIndex={-1} ref={monthTitle} aria-live="polite">{formatMonth(first)}</b>
        <button type="button" className="icon-button" aria-label="ماه بعد" onClick={() => setFirst(shiftMonth(first, 1))}>
          <ChevronLeft aria-hidden="true" />
        </button>
      </div>
      <div className="calendar-grid">
        {monthWeekdays.map(day => <span className="calendar-weekday" key={day} title={day}>{day.slice(0, 1)}</span>)}
        {days.map((day, index) => day ? <button className="calendar-day" key={day.date} type="button"
          disabled={day.date < today} aria-label={formatDate(day.date)} aria-pressed={day.date === date}
          aria-current={day.date === today ? "date" : undefined} onClick={() => {
            onChange(day.date);
            close();
          }}>
          {faNumber(day.day)}
        </button> : <span aria-hidden="true" key={`blank-${index}`} />)}
      </div>
    </div>}
  </div>;
}

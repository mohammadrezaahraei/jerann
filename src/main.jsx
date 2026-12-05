import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDown, CalendarDays, Search, UserRound } from "lucide-react";
import "@fontsource-variable/vazirmatn";
import Booking from "./Booking.jsx";
import Tracking from "./Tracking.jsx";
import Salon from "./Salon.jsx";
import "./style.css";

const navigation = [
  ["book", "رزرو نوبت", CalendarDays],
  ["track", "پیگیری رزرو", Search],
  ["salon", "پنل سالن", UserRound],
];

function App() {
  const [view, setView] = useState("book");
  const [code, setCode] = useState("");

  function selectView(next) {
    setView(next);
    if (next !== view) {
      requestAnimationFrame(() => document.getElementById("booking-content")?.focus({ preventScroll: true }));
    }
  }

  return <>
    <a className="skip-link" href="#booking-content">رفتن به فرم نوبت‌دهی</a>
    <div className="page-shell">
      <header className="site-header">
        <a className="salon-brand" href="/" aria-label="صفحهٔ اصلی سالن جیران">
          <img src="/icon.svg" width="48" height="48" alt="" />
          <span><b>جیران</b><small>سالن زیبایی</small></span>
        </a>
        <span className="brand-signature" lang="en" dir="ltr">JEYRAN BEAUTY SALON</span>
      </header>

      {view === "book" ? <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">رزرو آنلاین<br /><strong>سالن زیبایی جیران</strong></h1>
          <p>خدمت و زمان دلخواهتان را انتخاب کنید و درخواست نوبت را برای سالن بفرستید.</p>
          <a className="primary-button hero-action" href="#booking-content">انتخاب نوبت <ArrowDown aria-hidden="true" /></a>
        </div>
        <div className="hero-visual">
          <img src="/booking-art.webp" width="960" height="720" fetchPriority="high" alt="" />
        </div>
      </section> : <h1 className="visually-hidden">رزرو آنلاین سالن زیبایی جیران</h1>}

      <nav className="site-nav" aria-label="بخش‌های جیران">
        {navigation.map(([key, title, Icon]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => selectView(key)}>
          <Icon aria-hidden="true" /><span>{title}</span>
        </button>)}
      </nav>

      <main id="booking-content" tabIndex={-1}>
        <div hidden={view !== "book"}><Booking active={view === "book"} onCode={setCode} onTrack={value => {
          setCode(value);
          selectView("track");
        }} /></div>
        <div hidden={view !== "track"}><Tracking code={code} onCode={setCode} /></div>
        <div hidden={view !== "salon"}><Salon active={view === "salon"} onExit={() => selectView("book")} /></div>
      </main>

      <footer className="site-footer"><b>سالن زیبایی جیران</b><span>شهریار</span></footer>
    </div>
  </>;
}

createRoot(document.getElementById("root")).render(<App />);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

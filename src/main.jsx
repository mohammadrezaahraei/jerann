import React, { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDown, CalendarDays, Search, UserRound } from "lucide-react";
import "@fontsource-variable/vazirmatn";
import Booking from "./Booking.jsx";
import "./style.css";

const Tracking = lazy(() => import("./Tracking.jsx"));
const Salon = lazy(() => import("./Salon.jsx"));
const navigation = [
  ["book", "رزرو نوبت", CalendarDays],
  ["track", "پیگیری رزرو", Search],
  ["salon", "پنل سالن", UserRound],
];

function fromHash(hash) {
  if (hash === "#salon") return { view: "salon", code: "" };
  const match = /^#track=(JYR-(?:[0-9A-F]{10}|[0-9A-F]{24}))$/.exec(hash);
  return match ? { view: "track", code: match[1] } : null;
}

function App() {
  const [entry] = useState(() => fromHash(location.hash));
  const [view, setView] = useState(entry?.view ?? "book");
  const [visited, setVisited] = useState(() => new Set([entry?.view ?? "book"]));
  const [code, setCode] = useState(entry?.code ?? "");
  const [requested, setRequested] = useState(() => entry?.code ? { code: entry.code } : null);

  function show(next) {
    setView(next);
    setVisited(previous => previous.has(next) ? previous : new Set([...previous, next]));
  }

  function selectView(next) {
    if (fromHash(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    show(next);
    if (next !== view) requestAnimationFrame(() => document.getElementById("booking-content")?.focus({ preventScroll: true }));
  }

  useEffect(() => {
    function open(hash) {
      const route = fromHash(hash);
      if (!route) return;
      if (route.code) {
        setCode(route.code);
        setRequested({ code: route.code });
      }
      show(route.view);
    }

    const hashChanged = () => open(location.hash);
    const notification = event => {
      if (event.data?.type === "open-notification") open(event.data.hash);
    };
    window.addEventListener("hashchange", hashChanged);
    navigator.serviceWorker?.addEventListener("message", notification);
    return () => {
      window.removeEventListener("hashchange", hashChanged);
      navigator.serviceWorker?.removeEventListener("message", notification);
    };
  }, []);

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
        {visited.has("book") && <div hidden={view !== "book"}><Booking active={view === "book"} onCode={setCode} onTrack={value => {
          setCode(value);
          setRequested({ code: value });
          selectView("track");
        }} /></div>}
        {visited.has("track") && <div hidden={view !== "track"}>
          <Suspense fallback={<p className="field-note">در حال باز کردن پیگیری…</p>}>
            <Tracking code={code} onCode={setCode} requested={requested} />
          </Suspense>
        </div>}
        {visited.has("salon") && <div hidden={view !== "salon"}>
          <Suspense fallback={<p className="field-note">در حال باز کردن پنل سالن…</p>}>
            <Salon active={view === "salon"} onExit={() => selectView("book")} />
          </Suspense>
        </div>}
      </main>

      <footer className="site-footer"><b>سالن زیبایی جیران</b><span>شهریار</span></footer>
    </div>
  </>;
}

createRoot(document.getElementById("root")).render(<App />);

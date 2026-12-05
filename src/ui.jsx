import React from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { bookingLabels } from "../shared/booking.js";

export function SectionHeading({ icon: Icon, title, description, id }) {
  return <div className="section-heading">
    <span className="icon-tile" aria-hidden="true"><Icon /></span>
    <div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>
  </div>;
}

export function Notice({ children, tone = "info" }) {
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return <div className={`notice notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
    <Icon aria-hidden="true" /><div>{children}</div>
  </div>;
}

export function BookingStatus({ status }) {
  return <span className={`booking-status status--${status}`}>{bookingLabels[status] || status}</span>;
}

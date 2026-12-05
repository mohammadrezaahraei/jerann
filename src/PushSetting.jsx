import React, { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { api } from "./http.js";

const workerReady = import.meta.env.PROD && "serviceWorker" in navigator
  ? navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready, () => null)
  : Promise.resolve(null);
let configuration;

function storedPreference(key) {
  try {
    return localStorage.getItem(key) === "enabled";
  } catch {
    return false;
  }
}

function savePreference(key, enabled) {
  try {
    if (enabled) localStorage.setItem(key, "enabled");
    else localStorage.removeItem(key);
  } catch {
    // The device subscription can still work with browser storage disabled.
  }
}

function decodeKey(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), value => value.charCodeAt(0));
}

function pushConfiguration() {
  configuration ??= Promise.all([workerReady, api("push/key")]).then(([worker, { publicKey }]) => {
    if (!worker) throw new Error("مرورگر اعلان این سایت را آماده نکرد. صفحه را تازه کنید.");
    return { manager: worker.pushManager, options: { userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) } };
  }).catch(error => {
    configuration = undefined;
    throw error;
  });
  return configuration;
}

export default function PushSetting({ code }) {
  const supported = window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const preference = `jeyran:push:${code ?? "salon"}`;
  const [enabled, setEnabled] = useState(() => supported && Notification.permission === "granted" && storedPreference(preference));
  const [settings, setSettings] = useState(null);
  const [setupError, setSetupError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endpoint = code ? "push/customer" : "admin/push";

  useEffect(() => {
    if (!supported) return undefined;
    let active = true;
    setSetupError("");
    pushConfiguration().then(value => {
      if (active) setSettings(value);
    }).catch(issue => {
      if (active) setSetupError(issue.message);
    });
    return () => { active = false; };
  }, [supported, retry]);

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const { manager, options } = settings;
      const subscription = enabled ? await manager.getSubscription() : await manager.subscribe(options);
      if (subscription) {
        await api(endpoint, {
          method: enabled ? "DELETE" : "POST",
          data: { code, subscription: subscription.toJSON() },
        });
      }
      savePreference(preference, !enabled);
      setEnabled(!enabled);
    } catch (issue) {
      const denied = Notification.permission === "denied" || issue.name === "NotAllowedError";
      setError(denied ? "برای دریافت اعلان، دسترسی اعلان را در مرورگر مجاز کنید." :
        issue.status ? issue.message : "تنظیم اعلان انجام نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="push-setting">
    {supported ? <>
      <button type="button" className="secondary-button" disabled={busy || !settings} onClick={toggle}>
        {enabled ? <BellOff aria-hidden="true" /> : <Bell aria-hidden="true" />}
        {busy ? "در حال تنظیم اعلان…" : enabled ? "خاموش‌کردن اعلان این دستگاه" : "فعال‌کردن اعلان این دستگاه"}
      </button>
      {enabled && <span className="field-note" role="status">اعلان این دستگاه فعال است.</span>}
      {setupError && <div className="push-error" role="alert">
        {setupError} <button type="button" className="text-button" onClick={() => setRetry(value => value + 1)}>تلاش دوباره</button>
      </div>}
      {error && <span className="push-error" role="alert">{error}</span>}
    </> : <p className="field-note">اعلان‌ها در همین صفحه نمایش داده می‌شوند. در آیفون، سایت را به صفحهٔ اصلی اضافه و از آنجا باز کنید تا اعلان دستگاه فعال شود.</p>}
  </div>;
}

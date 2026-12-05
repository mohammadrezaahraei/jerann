import { buildPushPayload } from "@block65/webcrypto-web-push";

export function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

const keyQuery = "SELECT public_key,private_key FROM push_keys WHERE id=1";

export async function pushKeys(db) {
  const existing = await db.prepare(keyQuery).first();
  if (existing) return existing;

  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const [publicKey, privateKey] = await Promise.all([
    crypto.subtle.exportKey("raw", keyPair.publicKey),
    crypto.subtle.exportKey("jwk", keyPair.privateKey),
  ]);
  const [, stored] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO push_keys VALUES(1,?,?)").bind(base64Url(publicKey), privateKey.d),
    db.prepare(keyQuery),
  ]);
  return stored.results[0];
}

function allowedEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const { protocol, hostname, username, password, port } = new URL(value);
    return protocol === "https:" && !username && !password && !port && (
      ["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com", "web.push.apple.com"].includes(hostname)
      || hostname.endsWith(".push.apple.com") || hostname.endsWith(".notify.windows.com")
      || hostname.endsWith(".push.microsoft.com")
    );
  } catch {
    return false;
  }
}

export function validSubscription(subscription) {
  const { endpoint, keys } = subscription ?? {};
  return allowedEndpoint(endpoint) && typeof keys?.p256dh === "string" && typeof keys?.auth === "string"
    && /^B[A-Za-z0-9_-]{86}$/.test(keys.p256dh) && /^[A-Za-z0-9_-]{22}$/.test(keys.auth);
}

export async function updateSubscription(db, method, audience, bookingId, subscription) {
  const { endpoint, keys } = subscription ?? {};
  if (!allowedEndpoint(endpoint) || (method === "POST" && !validSubscription(subscription))) return false;
  if (method === "DELETE") {
    await db.prepare("DELETE FROM push_subscriptions WHERE audience=? AND booking_id=? AND endpoint=?")
      .bind(audience, bookingId, endpoint).run();
  } else {
    await db.prepare(`
      INSERT INTO push_subscriptions(audience,booking_id,endpoint,p256dh,auth) VALUES (?,?,?,?,?)
      ON CONFLICT(audience,booking_id,endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth
    `).bind(audience, bookingId, endpoint, keys.p256dh, keys.auth).run();
  }
  return true;
}

export async function sendPush(db, origin, audience, bookingId, notification) {
  try {
    const [devices, keys] = await db.batch([
      db.prepare("SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE audience=? AND booking_id=?").bind(audience, bookingId),
      db.prepare(keyQuery),
    ]);
    if (!devices.results.length || !keys.results.length) return;
    const { public_key: publicKey, private_key: privateKey } = keys.results[0];
    const vapid = { subject: origin, publicKey, privateKey };
    for (let index = 0; index < devices.results.length; index += 8) {
      await Promise.allSettled(devices.results.slice(index, index + 8).map(async ({ endpoint, p256dh, auth }) => {
        if (!allowedEndpoint(endpoint)) return;
        const payload = await buildPushPayload(
          { data: notification, options: { ttl: 43_200 } },
          { endpoint, keys: { p256dh, auth } },
          vapid,
        );
        const response = await fetch(endpoint, { ...payload, redirect: "error", signal: AbortSignal.timeout(6000) });
        if (response.status === 404 || response.status === 410) {
          await db.prepare("DELETE FROM push_subscriptions WHERE audience=? AND booking_id=? AND endpoint=? AND p256dh=? AND auth=?")
            .bind(audience, bookingId, endpoint, p256dh, auth).run();
        } else if (!response.ok) {
          console.warn("Web Push provider response", audience, response.status);
        }
        await response.body?.cancel();
      }));
    }
  } catch (error) {
    console.warn("Web Push processing failed", audience, error.name);
  }
}

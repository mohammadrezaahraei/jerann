import { getAvailability } from "../../shared/availability.js";
import { bookingLabels, latinDigits, needsDecisionReason, timeMinutes, timeText } from "../../shared/booking.js";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function sign(value, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

const cookieName = "jyr_admin=";
const cookieOptions = "HttpOnly; Secure; SameSite=Lax; Path=/";
const dashboardLists = {
  bookings: "SELECT * FROM bookings ORDER BY booking_date DESC,start_time DESC LIMIT 300",
  notifications: "SELECT * FROM notifications WHERE audience='admin' ORDER BY id DESC LIMIT 60",
  services: "SELECT * FROM services ORDER BY sort_order",
  hours: "SELECT * FROM business_hours ORDER BY weekday",
};

async function isAdmin(request, env) {
  if (!env.ADMIN_SECRET) return false;
  const cookie = (request.headers.get("cookie") || "").split(";").map(item => item.trim()).find(item => item.startsWith(cookieName));
  const [expires, signature] = cookie?.slice(cookieName.length).split(".") ?? [];
  return !!signature && Number(expires) > Date.now() / 1000 && await sign(expires, env.ADMIN_SECRET) === signature;
}

async function login(request, env) {
  const { password } = await request.json();
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SECRET) return json({ error: "رمز مدیریت روی هاست تنظیم نشده" }, 500);
  if (password !== env.ADMIN_PASSWORD) return json({ error: "رمز اشتباه است" }, 401);

  const expires = String(Math.floor(Date.now() / 1000) + 43_200);
  const signature = await sign(expires, env.ADMIN_SECRET);
  return json({ ok: true }, 200, { "set-cookie": `${cookieName}${expires}.${signature}; ${cookieOptions}; Max-Age=43200` });
}

async function createBooking(request, db) {
  const input = await request.json();
  const name = String(input.name ?? "").trim();
  const phone = latinDigits(input.phone).trim();
  const date = String(input.date ?? "");
  const time = String(input.time ?? "");
  const serviceId = Number(input.serviceId);

  if (name.length < 2 || name.length > 80 || !/^09\d{9}$/.test(phone)) {
    return json({ error: "نام یا شماره موبایل معتبر نیست" }, 400);
  }

  const { service, response } = await getAvailability(db, date, serviceId);
  if (response.reason === "invalid_service") return json({ error: "خدمت معتبر نیست" }, 400);
  if (!service || !response.slots.includes(time)) {
    return json({ error: "این ساعت آزاد نیست؛ دوباره زمان را انتخاب کنید" }, 409);
  }

  const end = timeText(timeMinutes(time) + Number(service.duration_minutes));
  const randomCode = Array.from(crypto.getRandomValues(new Uint8Array(5)), byte => byte.toString(16).padStart(2, "0")).join("");
  const code = `JYR-${randomCode.toUpperCase()}`;
  const [created] = await db.batch([
    db.prepare(`
      INSERT INTO bookings(booking_code,customer_name,phone,service_id,service_name,service_duration,service_price,booking_date,start_time,end_time,note)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (
        SELECT 1 FROM bookings WHERE booking_date=? AND status IN ('pending','confirmed') AND start_time<? AND end_time>?
      )
    `).bind(code, name, phone, service.id, service.name, service.duration_minutes, service.price_toman, date, time, end, String(input.note ?? "").slice(0, 500), date, end, time),
    db.prepare(`
      INSERT INTO notifications(audience,booking_id,title,body)
      SELECT 'admin',id,?,? FROM bookings WHERE booking_code=?
    `).bind("درخواست رزرو جدید", `${name} · ${service.name} · ${date} · ${time}`, code),
  ]);

  if (!created.meta.changes) return json({ error: "این ساعت همین حالا رزرو شد؛ زمان دیگری انتخاب کنید" }, 409);
  return json({ ok: true, bookingCode: code }, 201);
}

async function changeBookingStatus(request, db, id) {
  const input = await request.json();
  const status = input.status;
  const note = String(input.adminNote ?? "").trim();

  if (!["confirmed", "rejected", "cancelled", "completed"].includes(status)) {
    return json({ error: "وضعیت نامعتبر است" }, 400);
  }
  if (needsDecisionReason(status) && !note) {
    return json({ error: status === "rejected" ? "دلیل رد درخواست را بنویسید" : "دلیل لغو نوبت را بنویسید" }, 400);
  }
  if (note.length > 300) return json({ error: "دلیل باید حداکثر ۳۰۰ کاراکتر باشد" }, 400);

  const booking = await db.prepare("SELECT booking_code,status,admin_note FROM bookings WHERE id=?").bind(id).first();
  if (!booking) return json({ error: "رزرو پیدا نشد" }, 404);
  if (booking.status === status && (booking.admin_note ?? "") === note) return json({ ok: true });

  const [updated] = await db.batch([
    db.prepare(`
      UPDATE bookings SET status=?, admin_note=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND status=? AND (? <> 'confirmed' OR NOT EXISTS (
        SELECT 1 FROM bookings AS other
        WHERE other.booking_date=bookings.booking_date AND other.status='confirmed' AND other.id<>bookings.id
        AND other.start_time<bookings.end_time AND other.end_time>bookings.start_time
      ))
    `).bind(status, note, id, booking.status, status),
    db.prepare(`
      INSERT INTO notifications(audience,booking_id,title,body)
      SELECT 'customer',id,?,? FROM bookings WHERE id=? AND changes()=1
    `).bind("تغییر وضعیت درخواست", `وضعیت درخواست ${booking.booking_code} تغییر کرد: ${bookingLabels[status]}`, id),
  ]);

  if (!updated.meta.changes) {
    return json({ error: "وضعیت یا ساعت این نوبت تغییر کرده است. فهرست را به‌روزرسانی کنید" }, 409);
  }
  return json({ ok: true });
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "");
  const method = request.method;
  const db = env.DB;
  if (!db) return json({ error: "D1 database binding DB is missing" }, 500);

  try {
    if (method === "GET" && path === "health") return json({ ok: true });
    if (method === "GET" && path === "services") {
      const result = await db.prepare("SELECT id,name,description,duration_minutes,price_toman FROM services WHERE active=1 ORDER BY sort_order").all();
      return json(result.results);
    }
    if (method === "GET" && path === "availability") {
      const { response } = await getAvailability(db, url.searchParams.get("date"), Number(url.searchParams.get("serviceId")), {
        suggestNext: url.searchParams.get("next") === "1",
      });
      return json(response);
    }
    if (method === "POST" && path === "bookings") return await createBooking(request, db);

    if (method === "GET" && path.startsWith("tracking/")) {
      const code = path.split("/")[1];
      const booking = await db.prepare(`
        SELECT booking_code,service_name,booking_date,start_time,status,admin_note FROM bookings WHERE booking_code=?
      `).bind(code).first();
      return booking ? json(booking) : json({ error: "کد پیگیری پیدا نشد" }, 404);
    }

    if (method === "POST" && path === "admin/login") return await login(request, env);
    if (path.startsWith("admin/") && !await isAdmin(request, env)) {
      return json({ error: "ابتدا وارد پنل مدیریت شوید" }, 401);
    }
    if (method === "POST" && path === "admin/logout") {
      return json({ ok: true }, 200, { "set-cookie": `${cookieName}; ${cookieOptions}; Max-Age=0` });
    }
    if (method === "GET" && path === "admin/dashboard") {
      const entries = Object.entries(dashboardLists);
      const results = await db.batch(entries.map(([, query]) => db.prepare(query)));
      return json(Object.fromEntries(entries.map(([name], index) => [name, results[index].results])));
    }
    if (method === "GET" && /^admin\/(bookings|notifications|services|hours)$/.test(path)) {
      const list = path.split("/")[1];
      return json((await db.prepare(dashboardLists[list]).all()).results);
    }
    if (method === "PATCH" && path === "admin/notifications/read-all") {
      await db.prepare("UPDATE notifications SET is_read=1 WHERE audience='admin'").run();
      return json({ ok: true });
    }
    if (method === "PATCH" && path.startsWith("admin/bookings/")) {
      return await changeBookingStatus(request, db, Number(path.split("/").pop()));
    }
    if (method === "PATCH" && path.startsWith("admin/services/")) {
      const id = Number(path.split("/").pop());
      const input = await request.json();
      const name = String(input.name ?? "").trim();
      const duration = Number(input.duration_minutes);
      const price = Number(input.price_toman);
      if (name.length < 2 || !Number.isInteger(duration) || duration < 15 || duration > 600 || !Number.isFinite(price) || price < 0) {
        return json({ error: "اطلاعات خدمت معتبر نیست" }, 400);
      }
      await db.prepare("UPDATE services SET name=?,duration_minutes=?,price_toman=?,description=?,active=? WHERE id=?")
        .bind(name, duration, price, String(input.description ?? ""), input.active ? 1 : 0, id).run();
      return json({ ok: true });
    }
    if (method === "PATCH" && path.startsWith("admin/hours/")) {
      const day = Number(path.split("/").pop());
      const input = await request.json();
      const start = timeMinutes(input.start_time);
      const end = timeMinutes(input.end_time);
      if (!Number.isInteger(day) || day < 0 || day > 6 || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
        return json({ error: "ساعت کاری معتبر نیست" }, 400);
      }
      await db.prepare("UPDATE business_hours SET is_open=?,start_time=?,end_time=? WHERE weekday=?")
        .bind(input.is_open ? 1 : 0, input.start_time, input.end_time, day).run();
      return json({ ok: true });
    }
    return json({ error: "مسیر پیدا نشد" }, 404);
  } catch {
    return json({ error: "خطای داخلی سرور" }, 500);
  }
}

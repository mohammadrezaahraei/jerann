import { freeSlot, groupSchedule, isFutureSlot, legacyAvailability, monthRange, saveSchedule, scheduleQuery } from "../../shared/availability.js";
import { bookingLabels, isoDateTime, latinDigits, needsDecisionReason, tehranClock, timeMinutes } from "../../shared/booking.js";
import { base64Url, pushKeys, sendPush, updateSubscription } from "../../shared/push.js";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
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
const bookingCodePattern = /^JYR-(?:[0-9A-F]{10}|[0-9A-F]{24})$/;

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

async function createBooking({ request, env: { DB: db }, waitUntil }, origin) {
  const input = await request.json();
  const name = String(input.name ?? "").trim();
  const phone = latinDigits(input.phone).trim();
  const date = String(input.date ?? "");
  const time = String(input.time ?? "");
  const serviceId = Number(input.serviceId);

  if (name.length < 2 || name.length > 80 || !/^09\d{9}$/.test(phone)) {
    return json({ error: "نام یا شماره موبایل معتبر نیست" }, 400);
  }

  if (!Number.isSafeInteger(serviceId) || serviceId <= 0) return json({ error: "خدمت معتبر نیست" }, 400);
  if (!isFutureSlot(date, time)) return json({ error: "یک تاریخ و ساعت آینده انتخاب کنید" }, 409);

  const randomCode = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, "0")).join("");
  const code = `JYR-${randomCode.toUpperCase()}`;
  const [created] = await db.batch([
    db.prepare(`
      INSERT INTO bookings(booking_code,customer_name,phone,service_id,service_name,service_duration,service_price,booking_date,start_time,end_time,note)
      SELECT ?,?,?,service.id,service.name,0,service.price_toman,slot.booking_date,slot.start_time,slot.start_time,?
      FROM salon_slots AS slot JOIN services AS service ON service.id=? AND service.active=1
      WHERE slot.booking_date=? AND slot.start_time=? AND ${freeSlot}
    `).bind(code, name, phone, String(input.note ?? "").slice(0, 500), serviceId, date, time),
    db.prepare(`
      INSERT INTO notifications(audience,booking_id,title,body)
      SELECT 'admin',id,?,customer_name || ' · ' || service_name || ' · ' || booking_date || ' · ' || start_time
      FROM bookings WHERE booking_code=?
    `).bind("درخواست رزرو جدید", code),
    db.prepare(`
      INSERT INTO notifications(audience,booking_id,title,body)
      SELECT 'customer',id,?,? FROM bookings WHERE booking_code=?
    `).bind("درخواست ثبت شد", "درخواست نوبت در انتظار بررسی سالن است.", code),
  ]);

  if (!created.meta.changes) return json({ error: "این نوبت دیگر قابل رزرو نیست. یک ساعت آزاد دیگر انتخاب کنید." }, 409);
  waitUntil(sendPush(db, origin, "admin", 0, {
    title: "جیران | درخواست رزرو جدید",
    body: "برای بررسی درخواست تازه، پنل سالن را باز کنید.",
    url: "/#salon",
    tag: code,
  }));
  return json({ ok: true, bookingCode: code }, 201);
}

async function changeBookingStatus({ request, env: { DB: db }, waitUntil }, id, origin) {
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
        AND (other.start_time=bookings.start_time
          OR (other.start_time<bookings.start_time AND other.end_time>bookings.start_time)
          OR (bookings.start_time<other.start_time AND bookings.end_time>other.start_time))
      ))
    `).bind(status, note, id, booking.status, status),
    db.prepare(`
      INSERT INTO notifications(audience,booking_id,title,body)
      SELECT 'customer',id,?,? FROM bookings WHERE id=? AND changes()=1
    `).bind("تغییر وضعیت نوبت", `وضعیت درخواست شما اکنون «${bookingLabels[status]}» است.`, id),
  ]);

  if (!updated.meta.changes) {
    return json({ error: "وضعیت یا ساعت این نوبت تغییر کرده است. فهرست را به‌روزرسانی کنید" }, 409);
  }
  waitUntil(sendPush(db, origin, "customer", id, {
    title: "جیران | تغییر وضعیت نوبت",
    body: `وضعیت درخواست شما اکنون «${bookingLabels[status]}» است.`,
    url: `/#track=${booking.booking_code}`,
    tag: booking.booking_code,
  }));
  return json({ ok: true });
}

async function adminOverview(db, params) {
  const section = params.get("section");
  const status = params.get("status");
  const [beforeDate, beforeTime, beforeId] = (params.get("before") ?? "").split(",");
  const statements = [db.prepare(`
    SELECT COUNT(*) AS total,
      COUNT(CASE WHEN status='pending' THEN 1 END) AS pending,
      COUNT(CASE WHEN status='confirmed' THEN 1 END) AS confirmed,
      (SELECT COUNT(*) FROM notifications WHERE audience='admin' AND is_read=0) AS unread
    FROM bookings
  `)];

  if (section === "bookings") {
    const conditions = [];
    const parameters = [];
    if (Object.hasOwn(bookingLabels, status)) {
      conditions.push("status=?");
      parameters.push(status);
    }
    if (Number.isFinite(isoDateTime(beforeDate)) && Number.isFinite(timeMinutes(beforeTime))
      && Number.isSafeInteger(Number(beforeId)) && Number(beforeId) > 0) {
      conditions.push("(booking_date,start_time,id)<(?,?,?)");
      parameters.push(beforeDate, beforeTime, Number(beforeId));
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    statements.push(db.prepare(`SELECT * FROM bookings ${where} ORDER BY booking_date DESC,start_time DESC,id DESC LIMIT 26`).bind(...parameters));
  } else if (section === "notifications" || section === "services") {
    statements.push(db.prepare(dashboardLists[section]));
  }

  const [stats, items] = await db.batch(statements);
  const list = items?.results ?? [];
  const last = section === "bookings" && list.length === 26 ? list[24] : null;
  const older = last ? [last.booking_date, last.start_time, last.id].join(",") : null;
  return { stats: stats.results[0], items: older ? list.slice(0, 25) : list, older };
}

export async function onRequest(context) {
  const { request, env } = context;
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
    if (method === "GET" && (path === "booking-options" || path === "schedule")) {
      const range = monthRange(url.searchParams);
      if (!range) return json({ error: "بازهٔ تاریخ نامعتبر است" }, 400);
      const now = tehranClock();
      const query = scheduleQuery(db, range, path === "booking-options" || url.searchParams.get("next") === "1", now);
      if (path === "schedule") return json({ days: groupSchedule((await query.all()).results), today: now.date });
      const [services, days] = await db.batch([
        db.prepare("SELECT id,name,description,price_toman FROM services WHERE active=1 ORDER BY sort_order"),
        query,
      ]);
      return json({ services: services.results, days: groupSchedule(days.results), today: now.date });
    }
    if (method === "GET" && path === "availability") {
      const params = url.searchParams;
      return json(await legacyAvailability(db, params.get("date"), Number(params.get("serviceId")), params.get("next") === "1"));
    }
    if (method === "GET" && path === "push/key") {
      return json({ publicKey: (await pushKeys(db)).public_key });
    }
    if (method === "POST" && path === "bookings") return await createBooking(context, url.origin);

    if (method === "GET" && path.startsWith("tracking/")) {
      const code = path.slice("tracking/".length);
      if (!bookingCodePattern.test(code)) return json({ error: "کد پیگیری پیدا نشد" }, 404);
      const [bookings, notices] = await db.batch([
        db.prepare("SELECT booking_code,service_name,booking_date,start_time,status,admin_note FROM bookings WHERE booking_code=?").bind(code),
        db.prepare(`
          SELECT notifications.id,title,body,notifications.created_at
          FROM notifications JOIN bookings ON bookings.id=notifications.booking_id
          WHERE booking_code=? AND audience='customer' ORDER BY notifications.id DESC LIMIT 20
        `).bind(code),
      ]);
      const booking = bookings.results[0];
      return booking ? json({ ...booking, notifications: notices.results }) : json({ error: "کد پیگیری پیدا نشد" }, 404);
    }

    if ((method === "POST" || method === "DELETE") && path === "push/customer") {
      const { code, subscription } = await request.json();
      if (typeof code !== "string" || !bookingCodePattern.test(code)) return json({ error: "کد پیگیری معتبر نیست" }, 404);
      const booking = await db.prepare("SELECT id FROM bookings WHERE booking_code=?").bind(code).first();
      if (!booking) return json({ error: "کد پیگیری پیدا نشد" }, 404);
      const saved = await updateSubscription(db, method, "customer", booking.id, subscription);
      return saved ? json({ ok: true }) : json({ error: "اشتراک اعلان این مرورگر معتبر نیست" }, 400);
    }

    if (method === "POST" && path === "admin/login") return await login(request, env);
    if (path.startsWith("admin/") && !await isAdmin(request, env)) {
      return json({ error: "ابتدا وارد پنل مدیریت شوید" }, 401);
    }
    if (method === "POST" && path === "admin/logout") {
      return json({ ok: true }, 200, { "set-cookie": `${cookieName}; ${cookieOptions}; Max-Age=0` });
    }
    if (method === "GET" && path === "admin/overview") return json(await adminOverview(db, url.searchParams));
    if (method === "GET" && path === "admin/schedule") {
      const range = monthRange(url.searchParams);
      if (!range) return json({ error: "بازهٔ تاریخ نامعتبر است" }, 400);
      const { results } = await db.prepare(`
        SELECT booking_date,start_time FROM salon_slots WHERE booking_date BETWEEN ? AND ? ORDER BY booking_date,start_time
      `).bind(range.from, range.until).all();
      return json({ days: groupSchedule(results), today: tehranClock().date });
    }
    if (method === "PUT" && path === "admin/schedule") {
      const { days } = await request.json();
      const saved = await saveSchedule(db, days);
      return saved ? json({ ok: true }) : json({ error: "روزها یا ساعت‌های انتخاب‌شده معتبر نیستند." }, 400);
    }
    if ((method === "POST" || method === "DELETE") && path === "admin/push") {
      const { subscription } = await request.json();
      const saved = await updateSubscription(db, method, "admin", 0, subscription);
      return saved ? json({ ok: true }) : json({ error: "اشتراک اعلان این مرورگر معتبر نیست" }, 400);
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
      return await changeBookingStatus(context, Number(path.split("/").pop()), url.origin);
    }
    if (method === "PATCH" && path.startsWith("admin/services/")) {
      const id = Number(path.split("/").pop());
      const input = await request.json();
      const name = String(input.name ?? "").trim();
      const duration = input.duration_minutes == null ? null : Number(input.duration_minutes);
      const price = Number(input.price_toman);
      if (name.length < 2 || (duration !== null && (!Number.isInteger(duration) || duration < 15 || duration > 600))
        || !Number.isFinite(price) || price < 0) {
        return json({ error: "اطلاعات خدمت معتبر نیست" }, 400);
      }
      await db.prepare("UPDATE services SET name=?,duration_minutes=COALESCE(?,duration_minutes),price_toman=?,description=?,active=? WHERE id=?")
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
  } catch (error) {
    console.error("API request failed", method, path.split("/")[0], error.name);
    return json({ error: "خطای داخلی سرور" }, 500);
  }
}

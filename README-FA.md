# JEYRAN BOOKING — راهنمای راه‌اندازی

## فناوری
React + Vite، Cloudflare Pages Functions، Cloudflare D1 و PWA. پرداخت حضوری است. پیامک وجود ندارد؛ اعلان‌های درخواست در پنل مدیریت ذخیره و نمایش داده می‌شوند و پنل هر ۲۰ ثانیه به‌روزرسانی می‌شود.

## راه‌اندازی
۱. در Cloudflare یک D1 Database با نام `jeyran-booking-db` بسازید و شناسه آن را در `wrangler.toml` جایگزین `REPLACE_WITH_D1_DATABASE_ID` کنید.

۲. پروژه را در GitHub repository قرار دهید.

۳. در Cloudflare Workers & Pages یک Pages project بسازید و repository را متصل کنید. Build command برابر `npm run build` و output directory برابر `dist` باشد.

۴. در Settings → Functions → D1 database bindings یک binding اضافه کنید:
Variable name: `DB`
Database: `jeyran-booking-db`
سپس دوباره deploy کنید.

۵. در ترمینال داخل پروژه:
```bash
npm install
npx wrangler login
npx wrangler d1 migrations apply jeyran-booking-db --remote
```

۶. در Settings → Variables and Secrets دو Secret تعریف کنید:
`ADMIN_PASSWORD` = رمز مدیریت قوی
`ADMIN_SECRET` = رشته تصادفی حداقل ۳۲ کاراکتری
برای ساخت secret می‌توانید اجرا کنید:
```bash
openssl rand -hex 32
```
پس از افزودن secrets دوباره deploy کنید.

۷. سایت را باز کنید، از بخش پنل سالن با رمز مدیریت وارد شوید، خدمات و ساعات کاری را تنظیم کنید و یک رزرو آزمایشی ثبت کنید.

## نکات ضروری
- دامنه `pages.dev` رایگان است؛ دامنه اختصاصی معمولاً هزینه دارد.
- سهمیه رایگان و شرایط دسترسی سرویس‌ها ممکن است تغییر کند؛ دسترسی Cloudflare و GitHub را از اینترنت داخل ایران پیش از راه‌اندازی بررسی کنید.
- انتخاب‌گر تاریخ در نسخه فعلی از تاریخ‌گیر بومی مرورگر استفاده می‌کند و ممکن است میلادی نمایش داده شود. برای تجربه کاملاً شمسی باید date picker شمسی اضافه شود.
- اعلان‌ها درون برنامه و در پنل هستند؛ در این نسخه Web Push در زمان بسته بودن برنامه پیاده‌سازی نشده است.
- ساعات نمونه و قیمت‌ها را قبل از استفاده واقعی اصلاح کنید.
- این نسخه برای سالن تک‌آرایشگر طراحی شده است.
- پیش از دریافت رزرو واقعی، تست هم‌زمانی و پشتیبان‌گیری دیتابیس را انجام دهید.
- رایگان بودن به معنی تضمین دائمی یا دسترسی بدون اختلال از ایران نیست.

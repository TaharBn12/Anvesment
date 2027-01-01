# KORA TIPS — تشغيل لوحة الإدارة والخادم

## متطلبات
- Node.js 18 أو أحدث.
- مشروع Supabase (الجدول `kora_settings`, `kora_match_overrides`, `kora_posts`).

## تشغيل الخادم
1. انسخ `.env.example` إلى `.env` في مجلد `docs/kora-tips`.
2. املأ `SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY` (من لوحة Supabase → Settings → API).
3. (اختياري) املأ `AI_API_KEY` لتفعيل تحليلات الذكاء الاصطناعي.
4. شغّل: `node server.mjs` (المنفذ الافتراضي 3000).

## لوحة الإدارة
- افتح `/admin.html`.
- كلمة المرور الافتراضية: `admin123` (غيّرها من الإعدادات؛ تُحفظ في Supabase).
- إن كان الخادم يعمل، تُزامن التعديلات تلقائياً (Supabase) وتظهر لجميع الزوار.
- إن لم يكن الخادم متاحاً، تُحفظ التعديلات محلياً (localStorage) ويمكن تصديرها كـ `admin.json`.

## ربط الواجهة بخادم خارجي (Render/Koyeb)
- عند نشر `server.mjs` على host منفصل، اضبط عنوان API في المتصفح:
  - `localStorage.setItem('kt_api_base', 'https://your-api.onrender.com/')` (أو عيّن `window.KORA_API_BASE` قبل تحميل السكربت).
- `data/admin.json` يبقى يُقرأ من الموقع المنشور (static).

## أتمتة البيانات
- workflow: `.github/workflows/kora-tips-update.yml` (يومياً 23:00 UTC).
- أضف Secret `FOOTBALL_API_KEY` في GitHub (Settings → Secrets → Actions).

## أمان
- كلمة المرور لا تُخزّن في المتصفح؛ يُصدر الخادم رمزاً (8 ساعات).
- قراءة `kora_settings` (بما فيها كلمة المرور) مقيّدة على service role فقط.
- endpoints الإدارة محمية بتحديد معدل (30 طلب/دقيقة/IP).
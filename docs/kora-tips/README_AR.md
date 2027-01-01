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

## نشر على Render (استضافة واحدة)
- هذا المشروع مصمم للعمل على Render كخدمة ويب واحدة: `server.mjs` يخدم الواجهة (static) والـ API معاً (same-origin).
- أنشئ Web Service على Render: Root Directory `docs/kora-tips`، Start Command `node server.mjs`، Health Check `/api/health`.
- اضبط متغيرات البيئة في لوحة Render: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, (اختياري) `AI_API_KEY`.
- لا حاجة لـ `kt_api_base`: الواجهة تستخدم same-origin تلقائياً.
- Blueprints: ملف `render.yaml` في جذر المستودع.

## (اختياري) ربط الواجهة بخادم خارجي
- إن نشرت `server.mjs` على host منفصل، اضبط عنوان API في المتصفح:
  - `localStorage.setItem('kt_api_base', 'https://your-api.onrender.com/')` (أو عيّن `window.KORA_API_BASE` قبل تحميل السكربت).

## أتمتة البيانات
- الخادم على Render يجلب البيانات بنفسه يومياً (23:00 UTC = 00:00 الجزائر): يشغّل `fetch.mjs day` ثم `build.mjs`.
- اضبط `FOOTBALL_API_KEY` (أو `FOOTBALL_API_KEYS`) في Environment على Render لتفعيل الجلب التلقائي.
- نتائج الأمس تُجلب من API-Football (`fixtures?date=أمس`) وتُكتب في `data/results.json` فتُغلق المباريات المنتهية.
- (اختياري) `SPORTMONKS_API_KEY` لنتائج SportMonks؛ تُدمج مع LiveScore في `data/results.json`.
- (اختياري) `FETCH_ON_START=1` لتشغيل جلب عند إقلاع الخادم.
- لتشغيل جلب يدوي: `POST /api/admin-fetch` مع ترويسة `X-Admin-Token` (بعد تسجيل الدخول).
- البيانات التي يجلبها الخادم تُحفظ في جدول Supabase `kora_data` بعد كل جلب، وتُستعاد تلقائياً عند إقلاع الخادم (ثم يُعاد البناء) حتى لا تُفقد عند إعادة تشغيل Render.
- workflow GitHub `.github/workflows/kora-tips-update.yml` أصبح يدوياً فقط (`workflow_dispatch`)؛ لا يعمل مجدولاً حتى لا يتكرر الجلب. أضف Secret `FOOTBALL_API_KEY` أو `FOOTBALL_API_KEYS` إن أردت تشغيله يدوياً.

## أمان
- كلمة المرور لا تُخزّن في المتصفح؛ يُصدر الخادم رمزاً (8 ساعات).
- قراءة `kora_settings` (بما فيها كلمة المرور) مقيّدة على service role فقط.
- endpoints الإدارة محمية بتحديد معدل (30 طلب/دقيقة/IP).
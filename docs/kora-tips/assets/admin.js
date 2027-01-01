/* KORA TIPS — admin panel (local browser storage) */
(function () {
  const D = window.KT_DATA || { matches: [], posts: [], today: '', brand: 'KORA TIPS', freeCount: 7 };
  const OV_KEY = 'kt_overrides', SUBS_KEY = 'kt_subs', SESSION = 'kt_admin_ok';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const CODES = { H: 'فوز المضيف (1)', D: 'تعادل (X)', A: 'فوز الضيف (2)', '1X': 'مضيف أو تعادل (1X)', X2: 'ضيف أو تعادل (X2)', '12': 'لا تعادل (12)', O25: 'أكثر من 2.5', U25: 'أقل من 2.5', BTTS: 'الفريقان يسجلان: نعم', BTTSN: 'الفريقان يسجلان: لا' };

  const SCRIPT_BASE = (() => { try { return (document.currentScript && document.currentScript.src || location.href).replace(/assets\/[^\/?#]+.*$/, ''); } catch { return ''; } })();
  // Optional external API base (Render/Koyeb backend). Set via window.KORA_API_BASE or localStorage 'kt_api_base'.
  const API_BASE = (() => { try { const cfg = (window.KORA_API_BASE || localStorage.getItem('kt_api_base') || '').trim(); if (cfg) return cfg.replace(/\/+$/, '') + '/'; } catch {} return SCRIPT_BASE; })();
  let BASE_OV = null;
  async function loadBase() {
    try {
      const r = await fetch(API_BASE + 'api/admin-overrides', { cache: 'no-store' });
      if (r.ok) { const j = await r.json(); if (j && j.ok) { BASE_OV = { matches: j.matches || {}, settings: j.settings || {}, posts: j.posts || [] }; return; } }
    } catch {}
    try { const r = await fetch(SCRIPT_BASE + 'data/admin.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (j && typeof j === 'object') BASE_OV = j; } } catch {}
  }
  function readOV() {
    let local = {}; try { local = JSON.parse(localStorage.getItem(OV_KEY) || '{}'); } catch {}
    if (!BASE_OV) return local;
    const base = BASE_OV;
    const out = Object.assign({}, base, local, { matches: {}, settings: Object.assign({}, base.settings || {}, local.settings || {}) });
    const ids = new Set([...Object.keys(base.matches || {}), ...Object.keys(local.matches || {})]);
    ids.forEach((id) => { out.matches[id] = Object.assign({}, (base.matches || {})[id] || {}, (local.matches || {})[id] || {}); });
    out.posts = local.posts != null ? local.posts : (base.posts || []);
    return out;
  }
  function saveOV(o) { try { localStorage.setItem(OV_KEY, JSON.stringify(o)); } catch {} 
    // Sync to backend (Supabase) if a session token is available.
    try {
      const token = sessionStorage.getItem('kt_admin_token');
      if (token) {
        const payload = {
          settings: o.settings || {},
          matches: Object.keys(o.matches || {}).map((id) => Object.assign({ match_id: id }, o.matches[id] || {})),
          posts: o.posts || []
        };
        const headers = { 'Content-Type': 'application/json', 'X-Admin-Token': token };
        fetch(API_BASE + 'api/admin-overrides', { method: 'POST', headers, body: JSON.stringify(payload) })
          .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then((j) => { if (!j || !j.ok) throw new Error((j && j.error) || 'Save failed'); })
          .catch((e) => { console.warn('backend sync failed:', e && e.message); try { toast('تعذّر المزامنة مع الخادم؛ حُفظ محلياً.'); } catch {} });
      }
    } catch {}
  }
  function passOf(ov) { return ov.settings?.adminPass || ov.settings?.pass || 'admin123'; }
  function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 1800); }
  function subs() { try { return JSON.parse(localStorage.getItem(SUBS_KEY) || '[]'); } catch { return []; } }
  function saveSubs(s) { localStorage.setItem(SUBS_KEY, JSON.stringify(s)); }

  /* ---------- login ---------- */
  function initLogin() {
    const lv = $('#login-view'), av = $('#app-view');
    const ok = sessionStorage.getItem(SESSION) === '1';
    lv.hidden = ok; av.hidden = !ok;
    $('#admin-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = $('#admin-pass').value;
      // Try server-side login first (Supabase-backed). Fall back to client-side password on failure.
      let ok = false, token = null;
      try {
        const r = await fetch(API_BASE + 'api/admin-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: p }) });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.ok && j.token) { ok = true; token = j.token; }
        else if (r.status === 401) { ok = false; }
        else { // backend unavailable: fall back to client-side check
          if (p === passOf(readOV())) { ok = true; }
        }
      } catch {
        if (p === passOf(readOV())) { ok = true; }
      }
      if (ok) {
        sessionStorage.setItem(SESSION, '1');
        if (token) sessionStorage.setItem('kt_admin_token', token);
        lv.hidden = true; av.hidden = false; render('overview');
      } else {
        $('#login-err').textContent = 'كلمة المرور غير صحيحة. الافتراضية: admin123';
      }
    });
    $$('.admin-side button[data-tab]').forEach((b) => b.addEventListener('click', () => render(b.dataset.tab)));
    $('#admin-logout').addEventListener('click', () => { sessionStorage.removeItem(SESSION); sessionStorage.removeItem('kt_admin_pass'); sessionStorage.removeItem('kt_admin_token'); location.reload(); });
    if (!ok) return;
    render('overview');
  }

  /* ---------- overview ---------- */
  function overview() {
    const ov = readOV();
    const ms = D.matches.map((m) => Object.assign({}, m, { o: (ov.matches || {})[m.id] || {} }));
    const resOf = (m) => m.o.result || m.res || '';
    const graded = ms.filter((m) => resOf(m) && grade(m.o.tip || m.tip.code, resOf(m)) !== null);
    const settled = graded.length;
    const won = graded.filter((m) => grade(m.o.tip || m.tip.code, resOf(m)) === true).length;
    const bank = ms.filter((m) => m.o.banker === true || (m.o.banker == null && m.banker)).length;
    const posts = (ov.posts || []).length;
    const s = subs().length;
    const main = $('#admin-main');
    main.innerHTML = `<h1>نظرة عامة</h1><p class="sub">مرحباً بك في لوحة إدارة ${esc(ov.settings?.brand || D.brand)}. كل التعديلات تُحفظ تلقائياً في هذا المتصفح.</p>
      <div class="kpis">
        <div class="kpi"><span>المباريات المقيَّمة</span><b class="ltr">${ms.length}</b></div>
        <div class="kpi"><span>توقعات مميزة (Bankers)</span><b class="ltr">${bank}</b></div>
        <div class="kpi"><span>نتائج مسجلة</span><b class="ltr">${settled}</b></div>
        <div class="kpi"><span>نسبة الصحيح</span><b class="ltr">${settled ? (won / settled * 100).toFixed(1) + '%' : '—'}</b></div>
        <div class="kpi"><span>المقالات</span><b class="ltr">${posts}</b></div>
        <div class="kpi"><span>المشتركون</span><b class="ltr">${s}</b></div>
        <div class="kpi"><span>توقعات اليوم</span><b class="ltr">${ms.filter((m) => m.date === D.today).length}</b></div>
        <div class="kpi"><span>توقعات مجانية يومياً</span><b class="ltr">${ov.settings?.freeCount || D.freeCount}</b></div>
        <div class="kpi"><span>تحليلات AI محفوظة</span><b class="ltr" id="ov-ai-total">—</b></div>
        <div class="kpi"><span>تحليلات AI جديدة اليوم</span><b class="ltr" id="ov-ai-today">—</b></div>
      </div>
      <div class="panel"><h3>اختصارات</h3>
        <div class="toolbar"><button class="btn primary sm" data-go="matches">تعديل المباريات والنتائج</button><button class="btn sm" data-go="posts">إضافة مقال</button><button class="btn sm" data-go="settings">الإعدادات والنسخ الاحتياطي</button><button class="btn sm" id="ov-fetch">جلب البيانات الآن</button><a class="btn sm" href="../index.html" target="_blank">عرض الموقع</a></div>
        <p class="note">ملاحظة: تُحفظ التعديلات في هذا الجهاز. إن كان الخادم متصلاً (Supabase) فتُزامن تلقائياً لتظهر لجميع الزوار. وإلا فاستخدم «تنزيل البيانات» ثم ارفع الملف admin.json (انظر الإعدادات).</p>
      </div>
      <div class="panel"><h3>التحديث التلقائي للنتائج (كل دقيقتين)</h3>
        <p class="note" id="ov-results-info">جاري التحقق…</p>
      </div>`;
    $$('[data-go]', main).forEach((b) => b.addEventListener('click', () => render(b.dataset.go)));
    const fb = $('#ov-fetch');
    if (fb) fb.addEventListener('click', async () => {
      const token = sessionStorage.getItem('kt_admin_token');
      if (!token) return toast('أعد الدخول أولاً.');
      fb.disabled = true; const old = fb.textContent; fb.textContent = 'جاري الجلب…';
      try {
        const r = await fetch(API_BASE + 'api/admin-fetch', { method: 'POST', headers: { 'X-Admin-Token': token } });
        const j = await r.json().catch(() => null);
        if (r.status === 401) {
          sessionStorage.removeItem(SESSION); sessionStorage.removeItem('kt_admin_token');
          toast('انتهت الجلسة. سجّل الدخول من جديد.');
          setTimeout(() => location.reload(), 1200);
          fb.disabled = false; fb.textContent = old; return;
        }
        if (r.ok && j && j.ok) toast('بدأ الجلب. انتظر دقيقة ثم حدّث الصفحة.');
        else toast((j && j.error) || 'تعذّر الجلب.');
      } catch { toast('تعذّر الاتصال بالخادم.'); }
      fb.disabled = false; fb.textContent = old;
    });
    // AI usage counters (saved analyses + new ones generated today in Riyadh time).
    fetch(API_BASE + 'api/ai-analyses', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || !j.ok || !j.stats) return;
      const a = $('#ov-ai-total'), b = $('#ov-ai-today');
      if (a) a.textContent = j.stats.total; if (b) b.textContent = j.stats.today;
    }).catch(() => {});
    // Auto results refresh status (from /api/health), refreshed every 15s.
    const showResults = async () => {
      const el = $('#ov-results-info'); if (!el) return;
      try {
        const r = await fetch(API_BASE + 'api/health', { cache: 'no-store' });
        const j = await r.json();
        const s = j && j.fetch && j.fetch.results_last;
        if (!s || !s.started_at) { el.textContent = 'لا يوجد تحديث بعد منذ تشغيل الخادم.'; return; }
        const fmt = (x) => { const d = new Date(x); return isNaN(d) ? '—' : d.toLocaleString('ar-DZ', { hour12: false }); };
        const running = j.fetch.results_running;
        const st = running ? 'يعمل الآن' : (s.ok === true ? 'نجح ✓' : s.ok === false ? 'فشل ✗' : 'قيد التشغيل');
        el.innerHTML = `آخر تحديث: <b class="ltr">${esc(fmt(s.started_at))}</b> — الحالة: <b>${st}</b>` +
          (s.finished_at ? ` — انتهى: <span class="ltr">${esc(fmt(s.finished_at))}</span>` : '') +
          (s.ok === false && s.message ? `<br>سبب الفشل: ${esc(s.message)}` : '');
      } catch { el.textContent = 'تعذّر الاتصال بالخادم.'; }
    };
    showResults();
    resultsPoll = setInterval(showResults, 15000);
  }
  function grade(code, res) {
    const mm = String(res).match(/(\d+)\s*[-:]\s*(\d+)/); if (!mm) return null;
    const hs = +mm[1], as = +mm[2]; const r = hs > as ? 'H' : hs === as ? 'D' : 'A'; const tot = hs + as, btts = hs > 0 && as > 0;
    switch (code) {
      case 'H': return r === 'H'; case 'D': return r === 'D'; case 'A': return r === 'A';
      case '1X': return r !== 'A'; case 'X2': return r !== 'H'; case '12': return r !== 'D';
      case 'O25': return tot > 2.5; case 'U25': return tot < 2.5; case 'BTTS': return btts; case 'BTTSN': return !btts;
    }
    return null;
  }

  /* ---------- matches ---------- */
  function matchesView() {
    const ov = readOV(); ov.matches = ov.matches || {};
    const main = $('#admin-main');
    const dates = [...new Set(D.matches.map((m) => m.date))].sort();
    main.innerHTML = `<h1>المباريات والتوقعات</h1><p class="sub">عدّل أفضل توقع أو الثقة أو التمييز المجاني أو القفل، وأدخل النتيجة النهائية (مثال: 2-1) ليُحسب التوقع فوراً.</p>
      <div class="toolbar">
        <input class="inp" id="m-search" placeholder="ابحث باسم فريق أو دوري…" style="min-width:220px">
        <select class="inp" id="m-date"><option value="">كل التواريخ</option>${dates.map((d) => `<option value="${d}">${d}</option>`).join('')}</select>
        <select class="inp" id="m-free"><option value="">الكل</option><option value="1">المجاني فقط</option><option value="0">المقفل فقط</option><option value="s">مسجّل النتيجة</option></select>
        <span class="pill" id="m-count"></span>
      </div>
      <div class="card" style="padding:8px"><div class="picks-wrap"><table class="admin-table">
        <thead><tr><th>التاريخ</th><th>المباراة</th><th>أفضل توقع</th><th>الثقة</th><th>مميز</th><th>مجاني</th><th>مقفل</th><th>النتيجة</th><th>الحالة</th></tr></thead>
        <tbody id="m-rows"></tbody></table></div></div>`;
    const draw = () => {
      const q = $('#m-search').value.trim().toLowerCase(), df = $('#m-date').value, ff = $('#m-free').value;
      const rows = D.matches.filter((m) => {
        if (df && m.date !== df) return false;
        const o = ov.matches[m.id] || {};
        if (ff === '1' && !(o.free != null ? o.free : m.free)) return false;
        if (ff === '0' && (o.free != null ? o.free : m.free)) return false;
        if (ff === 's' && !(o.result || m.res)) return false;
        if (q && !(m.h.name + ' ' + m.a.name + ' ' + m.lg.name).toLowerCase().includes(q)) return false;
        return true;
      }).sort((a, b) => a.ts - b.ts);
      $('#m-count').textContent = rows.length + ' مباراة';
      $('#m-rows').innerHTML = rows.map((m) => {
        const o = ov.matches[m.id] || {};
        const tip = o.tip || m.tip.code, res = o.result || m.res || '';
        const g = res ? grade(tip, res) : null;
        const freeNow = o.free != null ? o.free : m.free;
        const lockedNow = o.locked != null ? o.locked : !freeNow;
        return `<tr data-id="${m.id}">
          <td class="ltr" style="white-space:nowrap;color:var(--muted)">${esc(m.date.slice(5))} ${esc(m.time)}</td>
          <td><div class="t-teams" style="min-width:180px"><span class="t-team">${m.h.logo ? `<img src="${esc(m.h.logo)}" alt="">` : ''}${esc(m.h.name)}</span><span class="t-team">${m.a.logo ? `<img src="${esc(m.a.logo)}" alt="">` : ''}${esc(m.a.name)}</span><small style="color:var(--muted);font-size:11px">${esc(m.lg.name)}</small></div></td>
          <td><select class="inp" data-f="tip">${Object.entries(CODES).map(([k, v]) => `<option value="${k}" ${k === tip ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
          <td><input class="inp ltr" data-f="conf" type="number" step="0.1" min="0" max="10" value="${o.conf != null ? o.conf : m.tip.conf.toFixed(1)}" style="width:64px"></td>
          <td><label class="switch"><input type="checkbox" data-f="banker" ${(o.banker != null ? o.banker : m.banker) ? 'checked' : ''}><i></i></label></td>
          <td><label class="switch"><input type="checkbox" data-f="free" ${freeNow ? 'checked' : ''}><i></i></label></td>
          <td><label class="switch"><input type="checkbox" data-f="locked" ${lockedNow ? 'checked' : ''}><i></i></label></td>
          <td><input class="inp ltr" data-f="result" placeholder="2-1" value="${esc(res)}" style="width:64px"></td>
          <td>${res ? (g === true ? '<span class="pill g">فاز</span>' : g === false ? '<span class="pill r">خسر</span>' : '<span class="pill">—</span>') : '<span class="pill">لم تبدأ</span>'}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="9" class="empt" style="padding:20px;text-align:center">لا نتائج</td></tr>';
    };
    $('#m-rows').addEventListener('change', (e) => {
      const el = e.target; if (!el.dataset.f) return;
      const id = el.closest('tr').dataset.id;
      const m = D.matches.find((x) => String(x.id) === id);
      const o = ov.matches[id] || (ov.matches[id] = {});
      if (el.dataset.f === 'tip') o.tip = el.value;
      else if (el.dataset.f === 'conf') o.conf = el.value === '' ? null : Math.min(10, Math.max(0, Number(el.value)));
      else if (el.dataset.f === 'result') {
        const v = el.value.trim();
        if (v && !/^\d+\s*[-:]\s*\d+$/.test(v)) { toast('اكتب النتيجة بصيغة 2-1'); draw(); return; }
        o.result = v;
      }
      else o[el.dataset.f] = el.checked;
      saveOV(ov); toast('تم الحفظ');
      // refresh derived cells (status, locked default) when needed
      if (['result', 'tip', 'free'].includes(el.dataset.f)) draw();
    });
    ['m-search', 'm-date', 'm-free'].forEach((id) => $('#' + id).addEventListener('input', draw));
    draw();
  }

  /* ---------- posts ---------- */
  function postsView() {
    const ov = readOV(); ov.posts = ov.posts || [];
    const main = $('#admin-main');
    const draw = () => {
      $('#p-list').innerHTML = ov.posts.length ? ov.posts.map((p, i) => `<tr data-i="${i}">
        <td><b>${esc(p.title)}</b><br><small style="color:var(--muted)">${esc((p.excerpt || '').slice(0, 90))}</small></td>
        <td><span class="pill p">${esc(p.tag || 'مقال')}</span></td><td class="ltr">${esc(p.date || '')}</td>
        <td><button class="btn sm" data-act="edit">تعديل</button> <button class="btn sm danger" data-act="del">حذف</button></td></tr>`).join('') : '<tr><td colspan="4" class="empt" style="padding:18px;text-align:center">لا مقالات مضافة من الإدارة.</td></tr>';
    };
    main.innerHTML = `<h1>المقالات</h1><p class="sub">أضف مقالات أو تعدّلها. تظهر هذه المقالات في صفحة المدونة أسفل المقالات الجاهزة.</p>
      <div class="grid2" style="align-items:start">
        <div class="card"><h3 style="margin-bottom:10px;font-weight:800">مقال جديد أو تعديل</h3>
          <input type="hidden" id="p-i">
          <div class="toolbar"><input class="inp" id="p-title" placeholder="العنوان" style="flex:1;min-width:200px"><input class="inp" id="p-tag" placeholder="التصنيف (تحليل / دليل)" style="width:150px"></div>
          <input class="inp" id="p-excerpt" placeholder="ملخص قصير يظهر في البطاقة" style="width:100%;margin-bottom:10px">
          <textarea class="inp" id="p-body" placeholder="نص المقال…"></textarea>
          <div class="toolbar" style="margin-top:10px"><button class="btn primary sm" id="p-save">حفظ المقال</button><button class="btn sm ghost" id="p-clear">تفريغ الحقول</button></div>
        </div>
        <div class="card" style="padding:8px"><div class="picks-wrap"><table class="admin-table"><thead><tr><th>المقال</th><th>التصنيف</th><th>التاريخ</th><th></th></tr></thead><tbody id="p-list"></tbody></table></div></div>
      </div>`;
    const clear = () => { $('#p-i').value = ''; $('#p-title').value = ''; $('#p-tag').value = ''; $('#p-excerpt').value = ''; $('#p-body').value = ''; };
    $('#p-save').addEventListener('click', () => {
      const title = $('#p-title').value.trim(); if (!title) return toast('اكتب عنواناً');
      const i = $('#p-i').value;
      const post = { id: i === '' ? 'p' + Date.now().toString(36) : ov.posts[+i].id, title, tag: $('#p-tag').value.trim() || 'مقال', excerpt: $('#p-excerpt').value.trim(), body: $('#p-body').value.trim(), date: i === '' ? new Date().toISOString().slice(0, 10) : ov.posts[+i].date };
      if (i === '') ov.posts.push(post); else ov.posts[+i] = post;
      saveOV(ov); clear(); draw(); toast('تم حفظ المقال');
    });
    $('#p-clear').addEventListener('click', clear);
    $('#p-list').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const i = +b.closest('tr').dataset.i;
      if (b.dataset.act === 'del') { if (!confirm('حذف هذا المقال؟')) return; ov.posts.splice(i, 1); saveOV(ov); draw(); toast('تم الحذف'); }
      else { const p = ov.posts[i]; $('#p-i').value = i; $('#p-title').value = p.title; $('#p-tag').value = p.tag || ''; $('#p-excerpt').value = p.excerpt || ''; $('#p-body').value = p.body || ''; window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });
    draw();
  }

  /* ---------- subscribers ---------- */
  function subsView() {
    const main = $('#admin-main'); const local = subs();
    const baseList = (BASE_OV && Array.isArray(BASE_OV.subscribers)) ? BASE_OV.subscribers : [];
    const list = [...local.map((s, i) => Object.assign({}, s, { _i: i })), ...baseList.filter((b) => !local.some((l) => l.email === b.email)).map((s) => Object.assign({}, s, { _base: true }))];
    main.innerHTML = `<h1>المشتركون في القائمة</h1><p class="sub">كل من سجّل أو أدخل بريده في صفحات الموقع من هذا الجهاز، ومن ملف <b class="ltr">admin.json</b> المنشور إن وُجد.</p>
      <div class="card" style="padding:8px"><div class="picks-wrap"><table class="admin-table"><thead><tr><th>#</th><th>البريد</th><th>الاسم / الخطة</th><th>التاريخ</th><th></th></tr></thead><tbody>
      ${list.length ? list.map((s, i) => `<tr><td class="ltr">${i + 1}</td><td class="ltr">${esc(s.email)}</td><td>${esc(s.name || '—')}</td><td class="ltr">${esc(s.date || '')}</td><td>${s._base ? '<span class="note">من الملف المنشور</span>' : `<button class="btn sm danger" data-i="${s._i}">حذف</button>`}</td></tr>`).join('') : '<tr><td colspan="5" class="empt" style="padding:18px;text-align:center">لا مشتركين بعد.</td></tr>'}
      </tbody></table></div></div>`;
    $$('button[data-i]', main).forEach((b) => b.addEventListener('click', () => { const l = subs(); l.splice(+b.dataset.i, 1); saveSubs(l); subsView(); }));
  }

  /* ---------- settings ---------- */
  function settingsView() {
    const ov = readOV(); ov.settings = ov.settings || {};
    const main = $('#admin-main');
    main.innerHTML = `<h1>الإعدادات والنسخ الاحتياطي</h1><p class="sub">إعدادات عامة وكلمة مرور اللوحة.</p>
      <div class="grid2" style="align-items:start">
        <div class="card"><h3 style="margin-bottom:10px;font-weight:800">إعدادات الموقع</h3>
          <label class="note">اسم الموقع</label><input class="inp" id="s-brand" value="${esc(ov.settings.brand || D.brand)}" style="width:100%;margin:6px 0 10px">
          <label class="note">عدد التوقعات المجانية يومياً</label><input class="inp ltr" id="s-free" type="number" min="1" max="30" value="${esc(ov.settings.freeCount || D.freeCount)}" style="width:100%;margin:6px 0 10px">
          <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><input type="checkbox" id="s-reveal" ${ov.settings.revealAll ? 'checked' : ''}> إظهار كل التوقعات للزوار (فتح القفل)</label>
          <label class="note">كلمة مرور اللوحة</label><input class="inp ltr" id="s-pass" placeholder="اتركها فارغة للإبقاء على الحالية" style="width:100%;margin:6px 0 10px">
          <button class="btn primary sm" id="s-save">حفظ الإعدادات</button>
        </div>
        <div class="card"><h3 style="margin-bottom:10px;font-weight:800">النسخ الاحتياطي</h3>
          <p class="note">«تنزيل البيانات» ينشئ ملف JSON فيه تعديلاتك (التوقعات، النتائج، المقالات، المشتركين). ضعه في مجلد <b class="ltr">data/</b> باسم <b class="ltr">admin.json</b> ليعمل لكل الزوار عند رفعه مع الموقع.</p>
          <div class="toolbar" style="margin-top:10px">
            <button class="btn primary sm" id="s-export">تنزيل البيانات</button>
            <label class="btn sm" style="cursor:pointer">استيراد ملف<input type="file" id="s-import" accept="application/json" hidden></label>
            <button class="btn sm danger" id="s-reset">إلغاء كل التعديلات</button>
          </div>
        </div>
      </div>`;
    $('#s-save').addEventListener('click', () => {
      ov.settings.brand = $('#s-brand').value.trim() || D.brand;
      ov.settings.freeCount = Number($('#s-free').value) || D.freeCount;
      ov.settings.revealAll = $('#s-reveal').checked;
      const p = $('#s-pass').value.trim(); if (p) ov.settings.adminPass = p;
      saveOV(ov); toast('تم حفظ الإعدادات');
    });
    $('#s-export').addEventListener('click', () => {
      const data = Object.assign({ exportedAt: new Date().toISOString() }, ov, { subscribers: subs() });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'admin.json'; a.click(); URL.revokeObjectURL(a.href);
    });
    $('#s-import').addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => {
        try { const d = JSON.parse(r.result); if (d.subscribers) { saveSubs(d.subscribers); delete d.subscribers; } saveOV(d); toast('تم الاستيراد'); render('overview'); }
        catch { toast('ملف غير صالح'); }
      }; r.readAsText(f);
    });
    $('#s-reset').addEventListener('click', () => { if (confirm('إلغاء كل التعديلات المحلية؟')) { localStorage.removeItem(OV_KEY); toast('تم الإلغاء'); render('overview'); } });
  }

  /* ---------- AI analyses ---------- */
  // Maps one AI bet (Arabic market + pick) to a site tip code (H/D/A/1X/X2/12/O25/U25/BTTS/BTTSN).
  function toCode(home, away, b) {
    const mk = String((b && b.market) || ''), pk = String((b && b.pick) || '');
    const hasHome = (home && pk.includes(home)) || pk.includes('المضيف');
    const hasAway = (away && pk.includes(away)) || pk.includes('الضيف');
    const draw = pk.includes('تعادل');
    if (mk.includes('نتيجة المباراة')) {
      if (draw && !hasHome && !hasAway) return 'D';
      if (hasHome && !draw) return 'H';
      if (hasAway && !draw) return 'A';
    }
    if (mk.includes('مزدوجة')) {
      if (pk.includes('لا تعادل')) return '12';
      if (hasHome) return '1X';
      if (hasAway) return 'X2';
    }
    if (mk.includes('مجموع الأهداف')) {
      if (pk.includes('أكثر')) return 'O25';
      if (pk.includes('أقل')) return 'U25';
    }
    if (mk.includes('الفريقان يسجلان')) {
      if (pk.includes('نعم')) return 'BTTS';
      if (pk.includes('لا')) return 'BTTSN';
    }
    return null;
  }
  function copyToMatch(rec, btn) {
    const bets = ((rec.data && rec.data.bets) || []).slice().sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0));
    const m = D.matches.find((x) => String(x.id) === String(rec.match_id));
    const home = m ? m.h.name : rec.home, away = m ? m.a.name : rec.away;
    let chosen = null;
    for (const b of bets) { const code = toCode(home, away, b); if (code) { chosen = { b, code }; break; } }
    if (!chosen) return toast('لا يوجد في هذا التحليل رهان يمكن نسخه إلى توقع المباراة.');
    const ov = readOV(); ov.matches = ov.matches || {};
    const o = ov.matches[rec.match_id] || (ov.matches[rec.match_id] = {});
    o.tip = chosen.code;
    const conf = Number(chosen.b.confidence);
    o.conf = isFinite(conf) ? Math.min(10, Math.max(0, Math.round(conf * 10) / 10)) : null;
    saveOV(ov);
    toast('تم نسخ التوقع: ' + CODES[chosen.code] + ' — الثقة ' + (o.conf != null ? o.conf : '—'));
    btn.textContent = 'تم النسخ ✓';
  }
  function aiView() {
    const main = $('#admin-main');
    let items = [], stats = null;
    const draw = () => {
      $('#ai-count').textContent = items.length + ' تحليل محفوظ';
      if (stats) { $('#ai-total').textContent = stats.total; $('#ai-today').textContent = stats.today; }
      const list = $('#ai-list');
      if (!items.length) { list.innerHTML = '<div class="card"><p class="note" style="margin:0">لا توجد تحليلات محفوظة بعد. كل ضغطة على زر «توقّع الآن» في صفحة مباراة تُحفظ هنا تلقائياً.</p></div>'; return; }
      list.innerHTML = items.map((r) => {
        const d = r.data || {}, bets = d.bets || [];
        const when = r.generated_at ? new Date(r.generated_at) : null;
        const whenTxt = when && !isNaN(when) ? when.toLocaleString('ar-SA', { dateStyle: 'short', timeStyle: 'short' }) : '';
        return `<div class="card ai-admin-rec" data-id="${esc(r.id)}">
          <div class="ai-rec-head">
            <div><b>${esc(r.home || '')} × ${esc(r.away || '')}</b><div class="note">${esc(r.league || '')}${r.date ? ' · ' + esc(r.date) + (r.time ? ' ' + esc(r.time) : '') : ''}</div></div>
            <div class="toolbar" style="margin:0"><button class="btn sm primary" data-act="copy">نسخ إلى توقع المباراة</button><button class="btn sm danger" data-act="del">حذف</button></div>
          </div>
          <div class="ai-top"><span class="pill p">${esc(r.model || 'AI')}</span>${d.predicted_score ? `<span class="chip">النتيجة الأرجح: <b class="ltr">${esc(String(d.predicted_score).replace('-', ' - '))}</b></span>` : ''}${d.risk_level ? `<span class="chip">المخاطرة: <b>${esc(d.risk_level)}</b></span>` : ''}<span class="note">${esc(whenTxt)}</span></div>
          ${d.summary ? `<p class="ai-summary">${esc(d.summary)}</p>` : ''}
          <details class="ai-rec-more"><summary>عرض الرهانات (${bets.length})</summary>
            <div class="picks-wrap" style="margin-top:8px"><table class="admin-table"><thead><tr><th>السوق</th><th>الاختيار</th><th>السعر</th><th>الثقة</th><th>الحجم</th><th>السبب</th></tr></thead><tbody>
            ${bets.map((b) => `<tr><td>${esc(b.market || '')}</td><td><b>${esc(b.pick || '')}</b></td><td class="ltr">${esc(b.odds || '')}</td><td class="ltr">${esc(b.confidence || '')}/10</td><td class="ltr">${esc(b.stake || '')}/3</td><td class="ai-reason-cell">${esc(b.reason || '')}</td></tr>`).join('')}
            </tbody></table></div>
          </details>
        </div>`;
      }).join('');
    };
    const load = async () => {
      try {
        const r = await fetch(API_BASE + 'api/ai-analyses', { cache: 'no-store' });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error('bad');
        items = j.items || [];
        stats = j.stats || null;
        draw();
      } catch {
        $('#ai-count').textContent = '';
        $('#ai-list').innerHTML = '<div class="card"><div class="msg warn">تعذّر جلب التحليلات. شغّل الموقع بالأمر node server.mjs حتى تعمل لوحة تحليلات الذكاء الاصطناعي.</div></div>';
      }
    };
    main.innerHTML = `<h1>تحليلات الذكاء الاصطناعي</h1><p class="sub">كل تحليل يولّده زر «توقّع الآن» في صفحات المباريات يُحفظ هنا تلقائياً مع الرهانات والأسباب. يمكنك نسخ أقوى رهان إلى توقع المباراة (يظهر في «المباريات والتوقعات») أو حذف التحليل.</p>
      <div class="kpis">
        <div class="kpi"><span>التحليلات المحفوظة</span><b class="ltr" id="ai-total">—</b></div>
        <div class="kpi"><span>تحليلات جديدة اليوم</span><b class="ltr" id="ai-today">—</b></div>
      </div>
      <p class="note" style="margin:-4px 0 12px">كل تحليل جديد = طلب واحد يستهلك المفتاح. تُحسب «اليوم» بتوقيت السعودية وتتجدّد منتصف الليل، والحذف لا يغيّر عدّاد اليوم.</p>
      <div class="toolbar"><button class="btn sm" id="ai-refresh">تحديث القائمة</button><span class="pill" id="ai-count"></span></div>
      <div id="ai-list" class="ai-admin-list"><p class="note">جارٍ التحميل…</p></div>`;
    $('#ai-refresh').addEventListener('click', load);
    $('#ai-list').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const recEl = b.closest('.ai-admin-rec'); const id = recEl.dataset.id;
      const rec = items.find((x) => x.id === id); if (!rec) return;
      if (b.dataset.act === 'copy') return copyToMatch(rec, b);
      if (b.dataset.act === 'del') {
        if (!confirm('حذف هذا التحليل نهائياً؟')) return;
        try {
          const r = await fetch(API_BASE + 'api/ai-analyses?id=' + encodeURIComponent(id), { method: 'DELETE' });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error('bad');
          items = items.filter((x) => x.id !== id); draw(); toast('تم حذف التحليل');
        } catch { toast('تعذّر الحذف. تحقق من اتصال الخادم.'); }
      }
    });
    load();
  }

  /* ---------- router ---------- */
  let resultsPoll = null;
  function render(tab) {
    if (resultsPoll) { clearInterval(resultsPoll); resultsPoll = null; }
    $$('.admin-side button[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'matches') matchesView();
    else if (tab === 'posts') postsView();
    else if (tab === 'ai') aiView();
    else if (tab === 'subs') subsView();
    else if (tab === 'settings') settingsView();
    else overview();
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await loadBase();
    // apply saved brand to the admin header
    const b = readOV().settings?.brand; if (b) $$('.brand b').forEach((el) => el.textContent = b);
    initLogin();
  });
})();

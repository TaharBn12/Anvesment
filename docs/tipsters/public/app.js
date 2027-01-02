// TIPSTERS frontend — single page app, no dependencies.
const API = '/api';
const state = { token: localStorage.getItem('tp_token') || '', me: null };

/* ---------- tiny helpers ---------- */
const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtOdds = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n, cur) => `${Number(n || 0).toLocaleString('en-US')} ${cur || 'دج'}`;
const fdate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-DZ-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
};
const fdatetime = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-DZ-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return fdate(iso);
  }
};
const daysLeft = (endAt) => Math.max(0, Math.ceil((new Date(endAt).getTime() - Date.now()) / 86400000));
const RES_LABELS = { pending: 'قيد الانتظار', won: 'رابح', lost: 'خاسر', void: 'ملغى' };
const ROLE_LABELS = { user: 'مستخدم عادي', tipster: 'متوقع', admin: 'مشرف' };

/* ---------- icons (one stroke set) ---------- */
const ICONS = {
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  trash: '<path d="M4 7h16M9 4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16v4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  doc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  chart: '<path d="M4 19V5M4 19h16M8 15l4-5 3 3 4-6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  userplus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  usercheck: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 11l2 2 4-4"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3"/>',
  send: '<path d="M21 3L3 10l7 3 3 7 8-17z"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
};
function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function visBadge(vis) {
  return vis === 'premium'
    ? `<span class="badge premium">${icon('lock')} مميزة</span>`
    : `<span class="badge free">${icon('globe')} مجانية</span>`;
}
function resBadge(r) {
  return `<span class="res res-${esc(r)}">${esc(RES_LABELS[r] || r)}</span>`;
}
function avatarHtml(u, size = 'md') {
  if (u && u.avatarImage) {
    return `<span class="avatar avatar-${size}"><img src="${esc(u.avatarImage)}" alt=""></span>`;
  }
  const color = /^#[0-9a-fA-F]{6}$/.test(String(u && u.avatarColor)) ? u.avatarColor : '#22c55e';
  const emoji = (u && u.avatarEmoji) || (u && u.displayName ? String(u.displayName).trim().charAt(0) : '?');
  return `<span class="avatar avatar-${size}" style="background:${esc(color)}">${esc(emoji)}</span>`;
}
function isTipsterRole(role) {
  return role === 'tipster' || role === 'admin';
}

let toastTimer = null;
function toast(msg, type = 'ok') {
  const el = qs('#toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}

async function copyText(txt) {
  try {
    await navigator.clipboard.writeText(txt);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/* ---------- avatar photo (client-side resize) ---------- */
const AVATAR_MAX = 200000;
function readAvatarFile(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('اختر صورة PNG أو JPG أو WebP.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('حجم الصورة كبير. الحد 8 ميغابايت.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 512;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const g = c.getContext('2d');
        const scale = Math.max(size / img.width, size / img.height);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        g.drawImage(img, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
        let out = c.toDataURL('image/jpeg', 0.82);
        if (out.length > AVATAR_MAX) out = c.toDataURL('image/jpeg', 0.65);
        URL.revokeObjectURL(url);
        if (out.length > AVATAR_MAX) return reject(new Error('تعذّر تصغير الصورة. جرّب صورة أخرى.'));
        resolve(out);
      } catch {
        URL.revokeObjectURL(url);
        reject(new Error('تعذّر قراءة الصورة.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذّر قراءة الصورة.'));
    };
    img.src = url;
  });
}

/* ---------- API ---------- */
async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  const res = await fetch(API + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok || (data && data.ok === false)) {
    const err = new Error((data && data.error) || 'حدث خطأ. حاول مرة أخرى.');
    err.status = res.status;
    err.code = data && data.code;
    if (res.status === 401 && state.token) {
      state.token = '';
      state.me = null;
      localStorage.removeItem('tp_token');
    }
    throw err;
  }
  return data;
}

function requireLogin() {
  const cur = location.hash || '#/';
  if (cur.startsWith('#/login')) return;
  location.hash = '#/login?next=' + encodeURIComponent(cur);
}

/* ---------- nav ---------- */
function renderNav() {
  const el = qs('#nav');
  if (!el) return;
  const me = state.me;
  const cur = location.hash || '#/';
  const link = (href, label, activeCheck) => `<a class="nav-link ${activeCheck(cur) ? 'active' : ''}" href="${href}">${label}</a>`;
  const parts = [];
  parts.push(link('#/', 'الرئيسية', (c) => c === '#/' || c === '#' || c.startsWith('#/?') || c.startsWith('#/slip/')));
  parts.push(link('#/tipsters', 'المتوقعون', (c) => c.startsWith('#/tipsters') || c.startsWith('#/tipster/')));
  if (me && isTipsterRole(me.role)) {
    parts.push(link('#/create', 'إنشاء ورقة', (c) => c.startsWith('#/create') || c.startsWith('#/edit/')));
    parts.push(link('#/dashboard', 'لوحتي', (c) => c.startsWith('#/dashboard')));
  }
  if (me && me.role === 'admin') parts.push(link('#/admin', 'الإدارة', (c) => c.startsWith('#/admin')));
  if (me) {
    parts.push(`<a class="nav-user" href="#/tipster/${esc(me.id)}" title="ملفي">${avatarHtml(me, 'sm')}<span>${esc(me.displayName)}</span></a>`);
    parts.push('<button class="btn btn-sm btn-ghost" id="nav-logout" type="button">خروج</button>');
  } else {
    parts.push('<a class="btn btn-sm btn-ghost" href="#/login">دخول</a>');
    parts.push('<a class="btn btn-sm btn-primary" href="#/signup">إنشاء حساب</a>');
  }
  el.innerHTML = parts.join('');
  const out = qs('#nav-logout');
  if (out) out.addEventListener('click', () => {
    state.token = '';
    state.me = null;
    localStorage.removeItem('tp_token');
    toast('تم تسجيل الخروج.');
    if (location.hash === '#/') route({ scroll: false }); else location.hash = '#/';
  });
}

/* ---------- router ---------- */
async function route(opts = {}) {
  const scroll = opts.scroll !== false;
  const raw = (location.hash || '#/').slice(1);
  const [pathPart, queryPart] = raw.split('?');
  const query = new URLSearchParams(queryPart || '');
  const seg = pathPart.split('/').filter(Boolean);
  renderNav();
  const app = qs('#app');
  if (scroll) window.scrollTo(0, 0);
  app.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
  try {
    if (!seg.length) return await pageHome(app, query);
    if (seg[0] === 'tipsters') return await pageTipsters(app, query);
    if (seg[0] === 'tipster' && seg[1]) return await pageTipster(app, seg[1], query);
    if (seg[0] === 'slip' && seg[1]) return await pageSlip(app, seg[1]);
    if (seg[0] === 'create') return await pageCreate(app, null, query);
    if (seg[0] === 'edit' && seg[1]) return await pageCreate(app, seg[1], query);
    if (seg[0] === 'dashboard') return await pageDashboard(app, query);
    if (seg[0] === 'admin') return await pageAdmin(app, query);
    if (seg[0] === 'subscribe' && seg[1]) return await pageSubscribe(app, seg[1], query);
    if (seg[0] === 'login') return pageLogin(app, query);
    if (seg[0] === 'signup') return pageSignup(app, query);
    app.innerHTML = '<div class="panel empty"><h2>الصفحة غير موجودة</h2><a class="btn btn-primary" href="#/">العودة للرئيسية</a></div>';
  } catch (e) {
    if (e && e.status === 401) return requireLogin();
    app.innerHTML = `<div class="panel error-panel"><h2>تعذّر تحميل الصفحة</h2><p>${esc(e.message || 'خطأ')}</p><a class="btn btn-primary" href="#/">العودة للرئيسية</a></div>`;
  }
}

/* ---------- shared components ---------- */
function slipCard(s) {
  const a = s.author;
  const preview = s.canView && s.picks && s.picks.length
    ? `<ul class="pick-preview">${s.picks.slice(0, 3).map((p) => `<li><span class="p-match">${esc(p.match)}</span><span class="p-sel">${esc(p.selection)}</span><span class="p-odds">${fmtOdds(p.odds)}</span></li>`).join('')}${s.picks.length > 3 ? `<li class="more">+${s.picks.length - 3} أخرى</li>` : ''}</ul>`
    : '';
  return `<article class="slip-card ${s.locked ? 'is-locked' : ''}">
    <a class="slip-link" href="#/slip/${esc(s.id)}" aria-label="فتح الورقة"></a>
    <div class="slip-head">
      ${visBadge(s.visibility)}
      ${s.status === 'draft' ? '<span class="badge draft">مسودة</span>' : ''}
      <span class="slip-date">${esc(fdate(s.createdAt))}</span>
    </div>
    <h3 class="slip-title">${esc(s.title)}</h3>
    <div class="slip-meta">
      <span><b>${esc(s.pickCount)}</b> توقع</span>
      <span>المعامل <b>${fmtOdds(s.totalOdds)}</b></span>
    </div>
    ${s.locked ? `<div class="locked-strip">${icon('lock')} ورقة مميزة — اشترك لفتح التوقعات</div>` : preview}
    <footer class="slip-foot">
      <a class="author-mini" href="#/tipster/${esc(a.id)}">
        ${avatarHtml(a, 'sm')}
        <span><b>${esc(a.displayName)}</b><small>${a.stats.winRate != null ? `${esc(a.stats.winRate)}% نجاح` : 'متوقع'}</small></span>
      </a>
      <span class="like-chip">${icon('heart')} ${esc(s.likeCount)}</span>
    </footer>
  </article>`;
}

function tipsterCard(t) {
  const self = state.me && state.me.id === t.id;
  return `<article class="tipster-card panel">
    <a class="tipster-card-main" href="#/tipster/${esc(t.id)}">
      ${avatarHtml(t, 'lg')}
      <div>
        <h3>${esc(t.displayName)}</h3>
        <span class="handle">@${esc(t.username)}</span>
        ${t.bio ? `<p class="bio small">${esc(t.bio)}</p>` : ''}
      </div>
    </a>
    <div class="tipster-stats">
      <div><b data-followers="${esc(t.id)}">${esc(t.stats.followers)}</b><span>متابع</span></div>
      <div><b>${t.stats.winRate != null ? esc(t.stats.winRate) + '%' : '—'}</b><span>نجاح</span></div>
      <div><b>${esc(t.stats.slips)}</b><span>ورقة</span></div>
      <div><b>${esc(t.stats.likes)}</b><span>إعجاب</span></div>
    </div>
    <div class="tipster-card-actions">
      ${self ? '<a class="btn btn-sm btn-ghost btn-block" href="#/tipster/' + esc(t.id) + '">ملفي الشخصي</a>' : `<button class="btn btn-sm ${t.isFollowing ? 'btn-following' : 'btn-ghost'}" data-follow-id="${esc(t.id)}" data-following="${t.isFollowing ? '1' : '0'}">${t.isFollowing ? 'متابَع ✓' : 'متابعة'}</button>
      <a class="btn btn-sm btn-gold" href="#/subscribe/${esc(t.id)}">اشترك</a>`}
    </div>
  </article>`;
}

function tipsterMini(t) {
  const self = state.me && state.me.id === t.id;
  return `<div class="mini-tipster">
    <a class="author-mini" href="#/tipster/${esc(t.id)}">${avatarHtml(t, 'md')}<span><b>${esc(t.displayName)}</b><small>${t.stats.winRate != null ? `${esc(t.stats.winRate)}% نجاح` : 'متوقع'} · ${esc(t.stats.followers)} متابع</small></span></a>
    ${self ? '' : `<button class="btn btn-sm ${t.isFollowing ? 'btn-following' : 'btn-primary'}" data-follow-id="${esc(t.id)}" data-following="${t.isFollowing ? '1' : '0'}">${t.isFollowing ? 'متابَع ✓' : 'متابعة'}</button>`}
  </div>`;
}

function activatePanelHtml() {
  return `<section class="panel center-panel">
    <div class="big-emoji">${icon('chart', 'icon-xl')}</div>
    <h1>فعّل حسابك كمتوقع</h1>
    <p class="muted">كمتوقع تستطيع إنشاء أوراق (مجانية أو مميزة)، متابعة إحصائياتك، واستقبال اشتراكات وأكواد برومو خاصة بك.</p>
    <button class="btn btn-gold" id="btn-become" type="button">تفعيل حساب المتوقع</button>
  </section>`;
}
function bindBecome(root = document) {
  const b = qs('#btn-become', root);
  if (!b) return;
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const d = await api('/me/become-tipster', { method: 'POST', body: {} });
      state.me = d.user;
      toast('تم تفعيل حساب المتوقع.');
      route({ scroll: false });
    } catch (e) {
      toast(e.message, 'err');
      b.disabled = false;
    }
  });
}

/* ---------- global actions: follow & like ---------- */
document.addEventListener('click', async (e) => {
  const f = e.target.closest('[data-follow-id]');
  if (f) {
    e.preventDefault();
    if (!state.me) return requireLogin();
    const following = f.dataset.following === '1';
    f.disabled = true;
    try {
      const d = await api(`/tipsters/${f.dataset.followId}/follow`, { method: following ? 'DELETE' : 'POST', body: {} });
      f.dataset.following = d.following ? '1' : '0';
      if (f.dataset.iconFollow === '1') {
        f.innerHTML = icon(d.following ? 'usercheck' : 'userplus');
        f.title = d.following ? 'إلغاء المتابعة' : 'متابعة';
        f.setAttribute('aria-label', f.title);
        f.classList.toggle('is-on', d.following);
      } else {
        f.textContent = d.following ? 'متابَع ✓' : 'متابعة';
        f.classList.toggle('btn-following', d.following);
      }
      qsa(`[data-followers="${CSS.escape(f.dataset.followId)}"]`).forEach((c) => { c.textContent = d.followers; });
      toast(d.following ? 'تمت المتابعة.' : 'أُلغيت المتابعة.');
    } catch (err) {
      toast(err.message, 'err');
      if (err.status === 401) requireLogin();
    }
    f.disabled = false;
    return;
  }
  const l = e.target.closest('[data-like-id]');
  if (l) {
    e.preventDefault();
    if (!state.me) return requireLogin();
    l.disabled = true;
    try {
      const d = await api(`/slips/${l.dataset.likeId}/like`, { method: 'POST', body: {} });
      l.dataset.liked = d.liked ? '1' : '0';
      l.classList.toggle('liked', d.liked);
      const c = qs('.like-count', l);
      if (c) c.textContent = d.likeCount;
      else l.innerHTML = `${icon('heart')} <span class="like-count">${d.likeCount}</span>`;
      toast(d.liked ? 'أعجبتك الورقة.' : 'أُلغي الإعجاب.');
    } catch (err) {
      toast(err.message, 'err');
      if (err.status === 401) requireLogin();
    }
    l.disabled = false;
  }
});

/* ---------- home ---------- */
function homeHref(filter, sort, q) {
  const p = new URLSearchParams();
  if (filter !== 'all') p.set('filter', filter);
  if (sort !== 'new') p.set('sort', sort);
  if (q) p.set('q', q);
  const s = p.toString();
  return '#/' + (s ? '?' + s : '');
}

async function pageHome(app, query) {
  const filter = ['all', 'free', 'premium'].includes(query.get('filter')) ? query.get('filter') : 'all';
  const sort = ['new', 'popular'].includes(query.get('sort')) ? query.get('sort') : 'new';
  const q = query.get('q') || '';
  const [feed, tip] = await Promise.all([
    api(`/feed?filter=${filter}&sort=${sort}&q=${encodeURIComponent(q)}`),
    api('/tipsters?sort=followers&limit=4'),
  ]);
  const tot = feed.totals;
  const canCreate = state.me && isTipsterRole(state.me.role);
  app.innerHTML = `
  <section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">منصة المتوقعين</span>
      <h1>توقعات من صنّاع حقيقيين.<br>اشترك عند من تثق به.</h1>
      <p>تابع المتوقعين، اقرأ أوراقهم المجانية، وافتح الأوراق المميزة باشتراك يخص صاحب التوقعات فقط — بكود برومو أو دفع يدوي.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#/tipsters">استكشف المتوقعين</a>
        ${canCreate ? '<a class="btn btn-ghost" href="#/create">أنشئ ورقة</a>' : '<a class="btn btn-ghost" href="#/signup">كن متوقعاً</a>'}
      </div>
    </div>
    <div class="hero-stats">
      <div class="stat"><b>${esc(tot.slips)}</b><span>ورقة منشورة</span></div>
      <div class="stat"><b>${esc(tot.tipsters)}</b><span>متوقع</span></div>
      <div class="stat"><b>${esc(tot.picks)}</b><span>توقع</span></div>
      <div class="stat"><b>${esc(tot.likes)}</b><span>إعجاب</span></div>
    </div>
  </section>

  <div class="feed-layout">
    <section class="feed-main">
      <div class="feed-controls panel">
        <div class="chips">
          <a class="chip ${filter === 'all' ? 'active' : ''}" href="${homeHref('all', sort, q)}">الكل</a>
          <a class="chip ${filter === 'free' ? 'active' : ''}" href="${homeHref('free', sort, q)}">مجانية</a>
          <a class="chip ${filter === 'premium' ? 'active' : ''}" href="${homeHref('premium', sort, q)}">مميزة</a>
        </div>
        <div class="feed-tools">
          <form id="feed-search" class="search-form">
            <input id="feed-q" type="search" placeholder="ابحث عن ورقة أو متوقع…" value="${esc(q)}">
          </form>
          <div class="chips">
            <a class="chip chip-sm ${sort === 'new' ? 'active' : ''}" href="${homeHref(filter, 'new', q)}">الأحدث</a>
            <a class="chip chip-sm ${sort === 'popular' ? 'active' : ''}" href="${homeHref(filter, 'popular', q)}">الأكثر إعجاباً</a>
          </div>
        </div>
      </div>
      <h2 class="section-title">أحدث الأوراق ${q ? `— نتائج «${esc(q)}»` : ''}</h2>
      ${feed.slips.length ? `<div class="slip-grid">${feed.slips.map(slipCard).join('')}</div>` : `<div class="empty panel"><div class="empty-icon">${icon('doc', 'icon-xl')}</div><h3>لا توجد أوراق بعد</h3><p>${q ? 'جرّب بحثاً آخر.' : 'كن أول متوقع ينشر ورقة على المنصة.'}</p>${!q ? '<a class="btn btn-primary" href="#/signup">ابدأ كمتوقع</a>' : ''}</div>`}
    </section>
    <aside class="feed-side">
      <h2 class="section-title">أبرز المتوقعين</h2>
      <div class="side-list">
        ${tip.tipsters.length ? tip.tipsters.map(tipsterMini).join('') : '<div class="muted small">لا يوجد متوقعون بعد.</div>'}
      </div>
      <a class="btn btn-ghost btn-block" href="#/tipsters">كل المتوقعين</a>
    </aside>
  </div>`;
  qs('#feed-search').addEventListener('submit', (e) => {
    e.preventDefault();
    location.hash = homeHref(filter, sort, qs('#feed-q').value.trim());
  });
}

/* ---------- explore tipsters ---------- */
async function pageTipsters(app, query) {
  const sort = ['followers', 'winrate', 'likes', 'slips', 'new'].includes(query.get('sort')) ? query.get('sort') : 'followers';
  const q = query.get('q') || '';
  const data = await api(`/tipsters?sort=${sort}&q=${encodeURIComponent(q)}`);
  const href = (s, qq) => {
    const p = new URLSearchParams();
    if (s !== 'followers') p.set('sort', s);
    if (qq) p.set('q', qq);
    const t = p.toString();
    return '#/tipsters' + (t ? '?' + t : '');
  };
  const sorts = [['followers', 'الأكثر متابعة'], ['winrate', 'أفضل نسبة نجاح'], ['likes', 'الأكثر إعجاباً'], ['slips', 'الأكثر أوراقاً'], ['new', 'الأحدث']];
  app.innerHTML = `
  <div class="page-head">
    <div><h1>المتوقعون</h1><p class="muted">اختر متوقعاً تثق به، تابع أوراقه المجانية، واشترك لفتح أوراقه المميزة.</p></div>
  </div>
  <div class="feed-controls panel">
    <form id="tp-search" class="search-form">
      <input id="tp-q" type="search" placeholder="ابحث باسم المتوقع…" value="${esc(q)}">
    </form>
    <div class="chips">
      ${sorts.map(([k, label]) => `<a class="chip chip-sm ${sort === k ? 'active' : ''}" href="${href(k, q)}">${label}</a>`).join('')}
    </div>
  </div>
  ${data.tipsters.length ? `<div class="tipster-grid">${data.tipsters.map(tipsterCard).join('')}</div>` : `<div class="empty panel"><div class="empty-icon">${icon('target', 'icon-xl')}</div><h3>لا يوجد متوقعون</h3><p>${q ? 'جرّب بحثاً آخر.' : 'أول متوقع سيظهر هنا فور التسجيل.'}</p><a class="btn btn-primary" href="#/signup">أضف نفسك كمتوقع</a></div>`}`;
  qs('#tp-search').addEventListener('submit', (e) => {
    e.preventDefault();
    location.hash = href(sort, qs('#tp-q').value.trim());
  });
}

/* ---------- tipster profile ---------- */
async function pageTipster(app, id) {
  const data = await api('/tipsters/' + encodeURIComponent(id));
  const p = data.profile;
  const st = p.stats;
  const isSelf = state.me && state.me.id === p.id;
  const isT = isTipsterRole(p.role);
  const sub = data.subscription;
  let subLabel = 'اشترك الآن';
  let subBanner = '';
  if (sub && sub.active) {
    subLabel = 'اشتراكك فعّال';
    subBanner = `<div class="notice ok">اشتراكك عند ${esc(p.displayName)} فعّال حتى ${fdate(sub.endAt)} (متبقٍ ${daysLeft(sub.endAt)} يوم).</div>`;
  } else if (sub && sub.status === 'pending') {
    subLabel = 'طلبك قيد المراجعة';
    subBanner = `<div class="notice warn">طلب اشتراكك عند ${esc(p.displayName)} قيد المراجعة. ستُفتح أوراقه المميزة بعد موافقته.</div>`;
  } else if (sub && sub.status === 'rejected') {
    subLabel = 'أعد المحاولة';
    subBanner = `<div class="notice err">لم يُقبل طلب اشتراكك الأخير. جرّب مرة أخرى أو تواصل مع المتوقع.</div>`;
  }
  const premiumLocked = isT && !isSelf && !(sub && sub.active);
  const coverColor = /^#[0-9a-fA-F]{6}$/.test(String(p.avatarColor || '')) ? p.avatarColor : '#22c55e';
  const coverMark = p.avatarEmoji || (p.displayName ? String(p.displayName).trim().charAt(0) : '?');
  const subActive = !!(sub && sub.active);
  const ctaIcon = subActive ? 'check' : 'lock';
  const followTitle = data.isFollowing ? 'إلغاء المتابعة' : 'متابعة';
  app.innerHTML = `
  <section class="panel profile-card">
    <div class="profile-cover" style="background:${esc(coverColor)}">
      ${p.avatarImage ? `<img class="cover-img" src="${esc(p.avatarImage)}" alt="${esc(p.displayName)}">` : `<span class="cover-mark" aria-hidden="true">${esc(coverMark)}</span>`}
      ${!isSelf && isT ? `<button class="cover-btn ${data.isFollowing ? 'is-on' : ''}" data-follow-id="${esc(p.id)}" data-following="${data.isFollowing ? '1' : '0'}" data-icon-follow="1" type="button" title="${followTitle}" aria-label="${followTitle}">${icon(data.isFollowing ? 'usercheck' : 'userplus')}</button>` : ''}
    </div>
    <div class="profile-body">
      <h1 class="profile-name">${esc(p.displayName)}</h1>
      <div class="profile-meta">
        <span class="handle">@${esc(p.username)}</span>
        <span class="role-badge role-${esc(p.role)}">${esc(ROLE_LABELS[p.role] || p.role)}</span>
      </div>
      ${p.bio ? `<p class="profile-bio">${esc(p.bio)}</p>` : ''}
      <div class="profile-kpis">
        <div class="kpi"><b data-followers="${esc(p.id)}">${esc(st.followers)}</b><span>${icon('users')} متابع</span></div>
        <div class="kpi"><b>${st.winRate != null ? esc(st.winRate) + '%' : '—'}</b><span>${icon('target')} نسبة النجاح</span></div>
        <div class="kpi"><b>${esc(st.slips)}</b><span>${icon('doc')} ورقة</span></div>
      </div>
      ${isT ? `<div class="profile-substats">
        <span><b>${esc(st.subscribers)}</b> مشترك</span>
        <span><b>${esc(st.likes)}</b> إعجاب</span>
        <span><b>${esc(st.won)}–${esc(st.lost)}</b> رابح–خاسر</span>
      </div>` : `<div class="profile-substats"><span><b>${esc(st.likes)}</b> إعجاب</span></div>`}
      ${subBanner}
      <div class="profile-cta">
        ${isSelf && p.role === 'user' ? '<button class="btn btn-primary btn-block" id="btn-become" type="button">تفعيل حساب المتوقع</button>' : ''}
        ${isSelf && isT ? `<a class="btn btn-primary btn-block" href="#/create">${icon('plus')} ورقة جديدة</a><a class="btn btn-ghost btn-block" href="#/dashboard">لوحة التحكم</a>` : ''}
        ${!isSelf && isT ? `<a class="btn btn-primary btn-block" href="#/subscribe/${esc(p.id)}">${icon(ctaIcon)} ${subLabel}</a>` : ''}
      </div>
    </div>
  </section>

  ${isT ? `<section class="panel profile-plan">
    <div><b>الاشتراك عند ${esc(p.displayName)}</b><span class="muted small">${Number(p.price) === 0 ? 'مجاني عبر كود البرومو' : money(p.price, p.currency) + ' لمدة ' + esc(p.durationDays) + ' يوم'} · يفتح أوراقه المميزة فقط</span></div>
    ${!isSelf ? `<a class="btn btn-sm btn-gold" href="#/subscribe/${esc(p.id)}">${subLabel}</a>` : '<a class="btn btn-sm btn-ghost" href="#/dashboard?tab=settings">إعدادات الاشتراك</a>'}
  </section>` : ''}

  <h2 class="section-title">${isSelf ? 'أوراقي' : 'أوراق ' + esc(p.displayName)} ${premiumLocked && data.slips.some((s) => s.visibility === 'premium') ? '<small class="muted">(المميزة تُفتح بالاشتراك)</small>' : ''}</h2>
  ${data.slips.length
    ? `<div class="slip-grid">${data.slips.map(slipCard).join('')}</div>`
    : `<div class="empty panel"><div class="empty-icon">${icon('doc', 'icon-xl')}</div><h3>${isSelf ? 'لم تنشر أوراقاً بعد' : 'لا توجد أوراق بعد'}</h3>${isSelf && isT ? '<a class="btn btn-primary" href="#/create">+ أنشئ أول ورقة</a>' : ''}</div>`}`;
  bindBecome(app);
}

/* ---------- subscribe page ---------- */
const SUB_STATUS = {
  active: ['ok', 'اشتراكك فعّال'],
  pending: ['warn', 'طلبك قيد المراجعة عند المتوقع'],
  rejected: ['err', 'لم يُقبل طلبك الأخير'],
  expired: ['muted', 'انتهى اشتراكك'],
  cancelled: ['muted', 'أُلغي اشتراكك'],
};
async function pageSubscribe(app, id) {
  const data = await api('/tipsters/' + encodeURIComponent(id));
  const p = data.profile;
  const sub = data.subscription;
  const isSelf = state.me && state.me.id === p.id;
  const isT = isTipsterRole(p.role);
  if (!isT) {
    app.innerHTML = '<div class="panel empty"><h2>هذا الحساب لا يقبل الاشتراكات.</h2><a class="btn btn-primary" href="#/tipster/' + esc(p.id) + '">عرض الملف</a></div>';
    return;
  }
  const active = !!(sub && sub.active);
  let statusHtml = '';
  if (sub) {
    const [cls, label] = SUB_STATUS[sub.status] || ['muted', sub.status];
    const extra = sub.active ? ` حتى ${fdate(sub.endAt)} (متبقٍ ${daysLeft(sub.endAt)} يوم)` : sub.status === 'pending' ? ` — أُرسل ${fdatetime(sub.createdAt)}` : '';
    statusHtml = `<div class="notice ${cls}">${label}${extra}</div>`;
  }
  const methods = p.methods || [];
  app.innerHTML = `
  <a class="back-link" href="#/tipster/${esc(p.id)}">${icon('arrow')} ملف ${esc(p.displayName)}</a>
  <section class="panel sub-head">
    <a class="author-mini" href="#/tipster/${esc(p.id)}">${avatarHtml(p, 'lg')}<span><b>${esc(p.displayName)}</b><small>@${esc(p.username)} · ${p.stats.winRate != null ? esc(p.stats.winRate) + '% نجاح' : 'متوقع'} · ${esc(p.stats.followers)} متابع</small></span></a>
    <h1>اشترك عند ${esc(p.displayName)}</h1>
    <p class="muted">الاشتراك يفتح <b>أوراق هذا المتوقع المميزة فقط</b> — لا يفتح أوراق بقية المتوقعين.</p>
  </section>
  <div class="sub-grid">
    <section class="panel sub-price">
      <h2>سعر الاشتراك</h2>
      <div class="price-big">${Number(p.price) === 0 ? 'مجاني' : money(p.price, p.currency)}</div>
      <div class="muted">لمدة ${esc(p.durationDays)} يوم</div>
      ${statusHtml}
      ${active ? `<div class="notice ok">يمكنك فتح كل أوراق ${esc(p.displayName)} المميزة الآن.</div><a class="btn btn-primary btn-block" href="#/tipster/${esc(p.id)}">شاهد أوراقه</a>` : ''}
      ${isSelf ? '<div class="notice warn">هذا حسابك. عدّل السعر ووسائل الدفع من لوحة التحكم.</div><a class="btn btn-primary btn-block" href="#/dashboard?tab=settings">إعدادات الاشتراك</a>' : ''}
    </section>
    ${isSelf ? '' : !state.me ? `<section class="panel sub-login">
      <h2>سجّل الدخول لإتمام الاشتراك</h2>
      <p class="muted">تحتاج حساباً لتستعمل كود البرومو أو ترسل طلب دفع يدوي.</p>
      <a class="btn btn-primary" href="#/login?next=${encodeURIComponent('#/subscribe/' + p.id)}">تسجيل الدخول</a>
      <a class="btn btn-ghost" href="#/signup?next=${encodeURIComponent('#/subscribe/' + p.id)}">إنشاء حساب</a>
    </section>` : `
    <section class="panel">
      <h2>1) كود البرومو</h2>
      <p class="muted small">إذا أعطاك ${esc(p.displayName)} كود برومو، أدخله هنا ليُفتح الاشتراك فوراً.</p>
      <form id="promo-form" class="form inline-form">
        <input id="promo-code" placeholder="أدخل الكود هنا" maxlength="24" autocomplete="off" required>
        <button class="btn btn-primary" type="submit">تفعيل الكود</button>
      </form>
      <p class="hint">أكواد البرومو ينشئها المتوقع بنفسه من لوحته، وتعمل عند حسابه فقط.</p>
    </section>
    <section class="panel">
      <h2>2) الدفع اليدوي</h2>
      ${methods.length ? `
      <p class="muted small">حوّل المبلغ عبر إحدى وسائل الدفع، ثم أرسل الطلب. يراجعه ${esc(p.displayName)} ويفعّل اشتراكك.</p>
      ${active ? '<div class="notice ok">لديك اشتراك فعّال. يمكنك تمديده بكود برومو.</div>' : `<form id="manual-form" class="form">
        <div class="method-list">
          ${methods.map((m, i) => `<label class="method-card"><input type="radio" name="method" value="${esc(m.id)}" ${i === 0 ? 'checked' : ''}><span class="method-body"><b>${esc(m.name)}</b>${m.details ? `<span class="method-details">${esc(m.details).replace(/\n/g, '<br>')}</span>` : ''}</span></label>`).join('')}
        </div>
        <label>مرجع العملية<input id="pay-ref" required minlength="2" maxlength="120" placeholder="رقم العملية أو الاسم الظاهر في التحويل"></label>
        <label>ملاحظة (اختياري)<textarea id="pay-note" maxlength="300" rows="2" placeholder="أي معلومة إضافية للمتوقع"></textarea></label>
        <button class="btn btn-gold btn-block" type="submit">إرسال طلب الاشتراك</button>
      </form>`}
      ` : '<p class="muted">لم يضف هذا المتوقع وسائل دفع بعد. استعمل كود البرومو أو تواصل معه.</p>'}
    </section>`}
  </div>`;
  const promoForm = qs('#promo-form');
  if (promoForm) promoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = qs('button', promoForm);
    btn.disabled = true;
    try {
      const d = await api(`/tipsters/${p.id}/subscribe/promo`, { method: 'POST', body: { code: qs('#promo-code').value.trim() } });
      toast(`تم تفعيل الاشتراك حتى ${fdate(d.subscription.endAt)}.`);
      route({ scroll: false });
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
    }
  });
  const manualForm = qs('#manual-form');
  if (manualForm) manualForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const picked = qs('input[name="method"]:checked', manualForm);
    if (!picked) return toast('اختر وسيلة الدفع.', 'err');
    const btn = qs('button[type="submit"]', manualForm);
    btn.disabled = true;
    try {
      const d = await api(`/tipsters/${p.id}/subscribe/manual`, { method: 'POST', body: { methodId: picked.value, reference: qs('#pay-ref').value.trim(), note: qs('#pay-note').value.trim() } });
      toast(d.message || 'أُرسل الطلب.');
      route({ scroll: false });
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
    }
  });
}

/* ---------- slip page ---------- */
function pickRowHtml(p, i, canManage) {
  return `<li class="pick-item">
    <div class="pick-idx">${i + 1}</div>
    <div class="pick-body">
      <div class="pick-match">${esc(p.match)}</div>
      <div class="pick-sel-line">${p.market ? `<span class="mkt">${esc(p.market)}</span>` : ''}<span class="sel">${esc(p.selection)}</span></div>
    </div>
    <div class="pick-right">
      <span class="pick-odds">${fmtOdds(p.odds)}</span>
      ${canManage
        ? `<select class="res-select" data-result-index="${i}" title="نتيجة التوقع">${['pending', 'won', 'lost', 'void'].map((r) => `<option value="${r}" ${p.result === r ? 'selected' : ''}>${RES_LABELS[r]}</option>`).join('')}</select>`
        : resBadge(p.result)}
    </div>
  </li>`;
}

async function pageSlip(app, id) {
  const data = await api('/slips/' + encodeURIComponent(id));
  const s = data.slip;
  const a = s.author;
  const isOwner = s.canManage;
  const isSelfAuthor = state.me && state.me.id === a.id;
  app.innerHTML = `
  <a class="back-link" href="#/">${icon('arrow')} العودة</a>
  <div class="slip-page">
    <section class="panel slip-main">
      <div class="slip-head">
        ${visBadge(s.visibility)} ${s.status === 'draft' ? '<span class="badge draft">مسودة</span>' : ''}
        <span class="slip-date">${esc(fdatetime(s.createdAt))}</span>
      </div>
      <h1 class="slip-h1">${esc(s.title)}</h1>
      <div class="slip-meta big">
        <span><b>${esc(s.pickCount)}</b> توقع</span>
        <span>المعامل الكلي <b>${fmtOdds(s.totalOdds)}</b></span>
        ${s.result ? `<span>رابح <b class="ok">${esc(s.result.won)}</b> · خاسر <b class="bad">${esc(s.result.lost)}</b>${s.result.pending ? ` · منتظر <b>${esc(s.result.pending)}</b>` : ''}</span>` : ''}
      </div>
      ${s.canView ? `
        ${s.picks && s.picks.length ? `<ol class="pick-list">${s.picks.map((p, i) => pickRowHtml(p, i, isOwner)).join('')}</ol>` : ''}
        ${s.note ? `<div class="analysis"><h3>التحليل</h3><p>${esc(s.note).replace(/\n/g, '<br>')}</p></div>` : ''}
      ` : `
        <div class="lock-panel">
          <div class="lock-icon">${icon('lock', 'icon-xl')}</div>
          <h2>هذه الورقة مميزة</h2>
          <p>اشترك عند <b>${esc(a.displayName)}</b> لفتح هذه الورقة وكل أوراقه المميزة. الاشتراك يخص هذا المتوقع فقط.</p>
          <div class="lock-meta"><span>${esc(s.pickCount)} توقع</span><span>المعامل الكلي ${fmtOdds(s.totalOdds)}</span></div>
          <a class="btn btn-gold" href="#/subscribe/${esc(a.id)}">${icon('lock')} اشترك لفتحها</a>
        </div>
      `}
      <div class="slip-actions">
        <button class="btn btn-ghost like-btn ${s.liked ? 'liked' : ''}" data-like-id="${esc(s.id)}" data-liked="${s.liked ? '1' : '0'}" type="button">${icon('heart')} <span class="like-count">${esc(s.likeCount)}</span></button>
        ${s.canView ? `<button class="btn btn-ghost" id="btn-copy-slip" type="button">${icon('copy')} نسخ التوقعات</button>` : ''}
        ${isOwner ? `<a class="btn btn-ghost" href="#/edit/${esc(s.id)}">${icon('edit')} تعديل</a><button class="btn btn-danger" id="btn-del-slip" type="button">${icon('trash')} حذف</button>` : ''}
      </div>
    </section>
    <aside class="slip-side">
      <div class="panel author-card">
        <a class="author-mini" href="#/tipster/${esc(a.id)}">${avatarHtml(a, 'lg')}<span><b>${esc(a.displayName)}</b><small>@${esc(a.username)}</small></span></a>
        <p class="muted small">${a.stats.winRate != null ? `نسبة نجاح ${esc(a.stats.winRate)}% · ${esc(a.stats.slips)} ورقة · ${esc(a.stats.followers)} متابع` : `متوقع · ${esc(a.stats.followers)} متابع`}</p>
        ${a.bio ? `<p class="bio small">${esc(a.bio)}</p>` : ''}
        ${!isSelfAuthor && isTipsterRole(a.role) ? `<a class="btn btn-gold btn-block" href="#/subscribe/${esc(a.id)}">${icon('lock')} اشترك عند ${esc(a.displayName)}</a>` : ''}
        <a class="btn btn-ghost btn-block" href="#/tipster/${esc(a.id)}">عرض الملف الشخصي</a>
      </div>
    </aside>
  </div>`;
  qsa('.res-select', app).forEach((sel) => sel.addEventListener('change', async () => {
    sel.disabled = true;
    try {
      await api(`/slips/${s.id}/picks/${sel.dataset.resultIndex}`, { method: 'PATCH', body: { result: sel.value } });
      toast('تم تحديث نتيجة التوقع.');
      route({ scroll: false });
    } catch (e) {
      toast(e.message, 'err');
      sel.disabled = false;
    }
  }));
  const copyBtn = qs('#btn-copy-slip', app);
  if (copyBtn) copyBtn.addEventListener('click', async () => {
    const lines = (s.picks || []).map((p, i) => `${i + 1}) ${p.match} — ${p.selection}${p.market ? ` (${p.market})` : ''} @ ${fmtOdds(p.odds)}`);
    const txt = `${s.title}\n\n${lines.join('\n')}\n\nالمعامل الكلي: ${fmtOdds(s.totalOdds)}`;
    const done = await copyText(txt);
    toast(done ? 'نُسخت التوقعات.' : 'تعذّر النسخ.', done ? 'ok' : 'err');
  });
  const delBtn = qs('#btn-del-slip', app);
  if (delBtn) delBtn.addEventListener('click', async () => {
    if (!confirm('حذف هذه الورقة نهائياً؟')) return;
    delBtn.disabled = true;
    try {
      await api('/slips/' + encodeURIComponent(s.id), { method: 'DELETE' });
      toast('تم حذف الورقة.');
      location.hash = '#/dashboard?tab=slips';
    } catch (e) {
      toast(e.message, 'err');
      delBtn.disabled = false;
    }
  });
}

/* ---------- create / edit slip ---------- */
async function pageCreate(app, editId) {
  if (!state.me) return requireLogin();
  if (!isTipsterRole(state.me.role)) {
    app.innerHTML = activatePanelHtml();
    bindBecome(app);
    return;
  }
  let slip = null;
  if (editId) {
    const data = await api('/slips/' + encodeURIComponent(editId));
    slip = data.slip;
    if (!slip.canManage) {
      app.innerHTML = '<div class="panel error-panel"><h2>لا يمكنك تعديل هذه الورقة.</h2></div>';
      return;
    }
  }
  let picks = slip && slip.picks && slip.picks.length
    ? slip.picks.map((p) => ({ id: p.id, match: p.match, market: p.market, selection: p.selection, odds: p.odds, result: p.result }))
    : [{ match: '', market: '', selection: '', odds: '', result: 'pending' }];
  const vis = slip ? slip.visibility : 'free';
  const isPublishedEdit = editId && slip.status === 'published';
  app.innerHTML = `
  <a class="back-link" href="${editId ? '#/slip/' + esc(editId) : '#/dashboard'}">${icon('arrow')} رجوع</a>
  <div class="create-layout">
    <section class="panel create-form">
      <h1>${editId ? 'تعديل الورقة' : 'إنشاء ورقة جديدة'}</h1>
      <p class="muted">أضف توقعاتك، رتّب المعاملات، ثم انشرها مجاناً أو مميزة للمشتركين.</p>
      <form id="slip-form" class="form" novalidate>
        <label>عنوان الورقة<input id="f-title" maxlength="100" required placeholder="مثال: تركيبة اليوم — دوري الأبطال" value="${esc(slip ? slip.title : '')}"></label>
        <div class="field">
          <span class="field-label">نوع الورقة</span>
          <div class="seg">
            <label class="seg-opt"><input type="radio" name="vis" value="free" ${vis === 'free' ? 'checked' : ''}><span>${icon('globe')} مجانية</span></label>
            <label class="seg-opt"><input type="radio" name="vis" value="premium" ${vis === 'premium' ? 'checked' : ''}><span>${icon('lock')} مميزة</span></label>
          </div>
          <p class="hint" id="vis-hint"></p>
        </div>
        <div class="field">
          <div class="field-head"><span class="field-label">التوقعات</span><button type="button" class="btn btn-sm btn-ghost" id="btn-add-pick">+ إضافة توقع</button></div>
          <div id="picks-list" class="picks-list"></div>
          <datalist id="markets">
            <option value="نتيجة المباراة (1X2)"></option>
            <option value="فرصة مزدوجة"></option>
            <option value="أكثر / أقل أهداف"></option>
            <option value="كلا الفريقين يسجل"></option>
            <option value="هانديكاب"></option>
            <option value="نتيجة صحيحة"></option>
            <option value="أهداف الشوط الأول"></option>
            <option value="تسجيل في الشوطين"></option>
            <option value="أخرى"></option>
          </datalist>
        </div>
        <label>التحليل / الملاحظات<textarea id="f-note" rows="4" maxlength="2000" placeholder="اشرح سبب اختياراتك بإيجاز (اختياري)">${esc(slip ? slip.note : '')}</textarea></label>
        <div class="form-actions">
          <button type="button" class="btn btn-primary" id="btn-publish">${isPublishedEdit ? `${icon('save')} حفظ التعديلات` : `${icon('send')} نشر الورقة`}</button>
          ${isPublishedEdit ? '' : `<button type="button" class="btn btn-ghost" id="btn-draft">${icon('save')} ${editId ? 'حفظ كمسودة' : 'حفظ كمسودة (خاص)'}</button>`}
          <button type="button" class="btn btn-ghost" id="btn-reset-picks">مسح التوقعات</button>
        </div>
      </form>
      <div class="tools">
        <h3>${icon('calc')} أدوات مساعدة</h3>
        <div class="calc-grid">
          <div><b id="calc-count">0</b><span>توقع</span></div>
          <div><b id="calc-odds">—</b><span>المعامل الكلي</span></div>
          <div><b id="calc-prob">—</b><span>الاحتمال الضمني</span></div>
        </div>
        <p class="hint">المعامل الكلي = ضرب معاملات التوقعات. الاحتمال الضمني = (1 ÷ المعامل الكلي) × 100.</p>
      </div>
    </section>
    <aside class="create-preview">
      <h3 class="section-title">معاينة مباشرة</h3>
      <div id="preview-box"></div>
      <div class="tips-box panel">
        <h4>نصائح لنشر ورقة احترافية</h4>
        <ul>
          <li>اكتب اسماً واضحاً للمباراة والاختيار.</li>
          <li>أضف توقعاً واحداً على الأقل بمعامل صحيح.</li>
          <li>اجعل الورقة مميزة لتحصل على اشتراكات.</li>
          <li>حدّث نتيجة كل توقع (رابح/خاسر) لرفع نسبة نجاحك.</li>
        </ul>
      </div>
    </aside>
  </div>`;

  function collectPicks() {
    return qsa('#picks-list .pick-row').map((row) => ({
      id: row.dataset.id || undefined,
      result: row.dataset.result || 'pending',
      match: qs('.pk-match', row).value.trim(),
      market: qs('.pk-market', row).value.trim(),
      selection: qs('.pk-sel', row).value.trim(),
      odds: qs('.pk-odds', row).value,
    }));
  }
  function pickRowForm(p, idx) {
    return `<div class="pick-row" data-id="${esc(p.id || '')}" data-result="${esc(p.result || 'pending')}">
      <div class="pk-head"><span class="pk-num">التوقع ${idx + 1}</span>${p.result && p.result !== 'pending' ? resBadge(p.result) : ''}<button type="button" class="pk-remove" title="حذف التوقع">${icon('x')}</button></div>
      <div class="pk-grid">
        <label>المباراة / الحدث<input class="pk-match" required maxlength="120" placeholder="ريال مدريد × برشلونة" value="${esc(p.match || '')}"></label>
        <label>السوق<input class="pk-market" list="markets" maxlength="60" placeholder="نتيجة المباراة (1X2)" value="${esc(p.market || '')}"></label>
        <label>الاختيار<input class="pk-sel" required maxlength="80" placeholder="1 / ريال مدريد" value="${esc(p.selection || '')}"></label>
        <label>المعامل<input class="pk-odds" type="number" step="0.01" min="1.01" inputmode="decimal" placeholder="1.85" value="${esc(p.odds ?? '')}"></label>
      </div>
    </div>`;
  }
  function refreshPreview() {
    const rows = collectPicks();
    const nums = rows.map((r) => Number(r.odds));
    const allValid = rows.length > 0 && nums.every((n) => Number.isFinite(n) && n >= 1.01);
    const total = allValid ? nums.reduce((a, b) => a * b, 1) : null;
    qs('#calc-count').textContent = rows.length;
    qs('#calc-odds').textContent = total ? fmtOdds(total) : '—';
    qs('#calc-prob').textContent = total ? Math.round((1 / total) * 1000) / 10 + '%' : '—';
    const visEl = qs('input[name="vis"]:checked');
    const v = visEl ? visEl.value : 'free';
    qs('#vis-hint').textContent = v === 'premium'
      ? 'الورقة المميزة تظهر فقط للمشتركين عندك (أو لمن يستعمل كود برومو من أكوادك).'
      : 'الورقة المجانية يراها الجميع.';
    const title = qs('#f-title').value.trim() || 'عنوان الورقة';
    const note = qs('#f-note').value.trim();
    const filled = rows.filter((r) => r.match || r.selection);
    qs('#preview-box').innerHTML = `<article class="slip-card preview-card ${v === 'premium' ? 'is-locked' : ''}">
      <div class="slip-head">${visBadge(v)}<span class="slip-date">الآن</span></div>
      <h3 class="slip-title">${esc(title)}</h3>
      <div class="slip-meta"><span><b>${filled.length || rows.length}</b> توقع</span><span>المعامل <b>${total ? fmtOdds(total) : '—'}</b></span></div>
      ${filled.length ? `<ul class="pick-preview">${filled.slice(0, 4).map((p) => `<li><span class="p-match">${esc(p.match || '—')}</span><span class="p-sel">${esc(p.selection || '—')}</span><span class="p-odds">${Number(p.odds) >= 1.01 ? fmtOdds(Number(p.odds)) : '—'}</span></li>`).join('')}${filled.length > 4 ? `<li class="more">+${filled.length - 4} أخرى</li>` : ''}</ul>` : ''}
      ${note ? `<p class="preview-note">${esc(note).slice(0, 140)}${note.length > 140 ? '…' : ''}</p>` : ''}
      <footer class="slip-foot"><span class="author-mini">${avatarHtml(state.me, 'sm')}<span><b>${esc(state.me.displayName)}</b><small>${state.me.role === 'admin' ? 'مشرف' : 'متوقع'}</small></span></span></footer>
    </article>`;
  }
  function renderPicks() {
    qs('#picks-list').innerHTML = picks.map(pickRowForm).join('');
    qsa('#picks-list .pk-remove').forEach((btn, i) => btn.addEventListener('click', () => {
      picks = collectPicks();
      picks.splice(i, 1);
      if (!picks.length) picks.push({ match: '', market: '', selection: '', odds: '', result: 'pending' });
      renderPicks();
    }));
    qsa('#picks-list input').forEach((inp) => inp.addEventListener('input', refreshPreview));
    refreshPreview();
  }
  renderPicks();
  qs('#btn-add-pick').addEventListener('click', () => {
    picks = collectPicks();
    picks.push({ match: '', market: '', selection: '', odds: '', result: 'pending' });
    renderPicks();
    const rows = qsa('#picks-list .pick-row');
    const last = rows[rows.length - 1];
    if (last) qs('.pk-match', last).focus();
  });
  qs('#btn-reset-picks').addEventListener('click', () => {
    picks = [{ match: '', market: '', selection: '', odds: '', result: 'pending' }];
    renderPicks();
  });
  ['#f-title', '#f-note'].forEach((sel) => qs(sel).addEventListener('input', refreshPreview));
  qsa('input[name="vis"]').forEach((el) => el.addEventListener('change', refreshPreview));

  async function saveSlip(status) {
    const title = qs('#f-title').value.trim();
    const note = qs('#f-note').value.trim();
    const vis2 = qs('input[name="vis"]:checked').value;
    const rows = collectPicks();
    if (title.length < 3) return toast('اكتب عنواناً للورقة (3 أحرف على الأقل).', 'err');
    if (!rows.length) return toast('أضف توقعاً واحداً على الأقل.', 'err');
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const o = Number(r.odds);
      if (!r.match) return toast(`التوقع ${i + 1}: اكتب اسم المباراة أو الحدث.`, 'err');
      if (!r.selection) return toast(`التوقع ${i + 1}: اكتب الاختيار.`, 'err');
      if (!Number.isFinite(o) || o < 1.01) return toast(`التوقع ${i + 1}: المعامل يجب أن يكون 1.01 أو أكثر.`, 'err');
    }
    const payload = {
      title,
      note,
      visibility: vis2,
      status,
      picks: rows.map((r) => ({ id: r.id, match: r.match, market: r.market, selection: r.selection, odds: Number(r.odds), result: r.result })),
    };
    try {
      const d = editId
        ? await api('/slips/' + encodeURIComponent(editId), { method: 'PUT', body: payload })
        : await api('/slips', { method: 'POST', body: payload });
      toast(status === 'draft' ? 'تم حفظ الورقة كمسودة.' : 'تم نشر الورقة.');
      const target = '#/slip/' + d.slip.id;
      if (location.hash === target) route(); else location.hash = target;
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  qs('#btn-publish').addEventListener('click', () => saveSlip('published'));
  const draftBtn = qs('#btn-draft');
  if (draftBtn) draftBtn.addEventListener('click', () => saveSlip('draft'));
}

/* ---------- dashboard (tipster) ---------- */
async function pageDashboard(app, query) {
  if (!state.me) return requireLogin();
  if (!isTipsterRole(state.me.role)) {
    app.innerHTML = activatePanelHtml();
    bindBecome(app);
    return;
  }
  const tab = ['slips', 'requests', 'subs', 'promos', 'settings'].includes(query.get('tab')) ? query.get('tab') : 'slips';
  const d = await api('/dashboard');
  const st = d.stats;
  const p = d.profile;
  const pending = d.requests.length;
  app.innerHTML = `
  <div class="dash-head">
    <div><h1>لوحة المتوقع</h1><p class="muted">${esc(p.displayName)} · <a href="#/tipster/${esc(p.id)}">عرض الملف العام</a></p></div>
    <a class="btn btn-primary" href="#/create">+ ورقة جديدة</a>
  </div>
  <div class="stats-row">
    <div class="stat-card"><b>${esc(st.followers)}</b><span>متابع</span></div>
    <div class="stat-card"><b>${esc(st.subscribers)}</b><span>مشترك نشط</span></div>
    <div class="stat-card highlight"><b>${esc(pending)}</b><span>طلب اشتراك جديد</span></div>
    <div class="stat-card"><b>${st.winRate != null ? esc(st.winRate) + '%' : '—'}</b><span>نسبة النجاح</span></div>
    <div class="stat-card"><b>${esc(st.slips)}</b><span>ورقة منشورة</span></div>
    <div class="stat-card"><b>${esc(st.likes)}</b><span>إعجاب</span></div>
  </div>
  <nav class="tabs">
    <a class="tab ${tab === 'slips' ? 'active' : ''}" href="#/dashboard?tab=slips">أوراقي <span class="tab-count">${d.slips.length}</span></a>
    <a class="tab ${tab === 'requests' ? 'active' : ''}" href="#/dashboard?tab=requests">طلبات الاشتراك ${pending ? `<span class="tab-count gold">${pending}</span>` : ''}</a>
    <a class="tab ${tab === 'subs' ? 'active' : ''}" href="#/dashboard?tab=subs">المشتركون ${st.subscribers ? `<span class="tab-count">${st.subscribers}</span>` : ''}</a>
    <a class="tab ${tab === 'promos' ? 'active' : ''}" href="#/dashboard?tab=promos">أكواد البرومو <span class="tab-count">${d.promos.length}</span></a>
    <a class="tab ${tab === 'settings' ? 'active' : ''}" href="#/dashboard?tab=settings">إعدادات الاشتراك</a>
  </nav>
  <div id="dash-content"></div>`;
  const box = qs('#dash-content', app);

  if (tab === 'slips') {
    box.innerHTML = `<div class="panel dash-panel">
      ${d.slips.length ? d.slips.map((s) => `<div class="row-card">
        <div class="row-main">
          <div class="row-badges">${visBadge(s.visibility)}${s.status === 'draft' ? '<span class="badge draft">مسودة</span>' : ''}</div>
          <a class="row-title" href="#/slip/${esc(s.id)}">${esc(s.title)}</a>
          <div class="row-sub">${esc(fdate(s.createdAt))} · ${esc(s.pickCount)} توقع · المعامل ${fmtOdds(s.totalOdds)} · ${icon('heart')} ${esc(s.likeCount)}</div>
        </div>
        <div class="row-actions">
          <a class="btn btn-sm btn-ghost" href="#/edit/${esc(s.id)}">تعديل</a>
          <button class="btn btn-sm btn-danger" data-del-slip="${esc(s.id)}" type="button">حذف</button>
        </div>
      </div>`).join('') : `<div class="empty"><div class="empty-icon">${icon('doc', 'icon-xl')}</div><h3>لم تنشر أوراقاً بعد</h3><p>ابدأ بإنشاء أول ورقة.</p><a class="btn btn-primary" href="#/create">+ ورقة جديدة</a></div>`}
    </div>`;
    qsa('[data-del-slip]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('حذف هذه الورقة نهائياً؟')) return;
      b.disabled = true;
      try {
        await api('/slips/' + encodeURIComponent(b.dataset.delSlip), { method: 'DELETE' });
        toast('تم حذف الورقة.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
  }

  if (tab === 'requests') {
    if (!d.requests.length) {
      box.innerHTML = `<div class="panel empty"><div class="empty-icon">${icon('inbox', 'icon-xl')}</div><h3>لا توجد طلبات اشتراك جديدة</h3><p>عندما يرسل مستخدم طلب دفع يدوي سيظهر هنا لتراجعه وتقبله أو ترفضه.</p></div>`;
    } else {
      box.innerHTML = `<div class="panel dash-panel">
        <h2>من يريد الاشتراك عندك (${d.requests.length})</h2>
        ${d.requests.map((r) => `<div class="row-card req-card">
          <div class="row-main">
            <div class="author-mini">${avatarHtml({ displayName: r.subscriberName, avatarColor: '#3b82f6', avatarEmoji: '👤' }, 'md')}<span><b>${esc(r.subscriberName)}</b><small>@${esc(r.subscriberUsername)}</small></span></div>
            <div class="req-details">
              <div><span class="lbl">وسيلة الدفع</span> ${esc(r.methodName || '—')}</div>
              <div><span class="lbl">مرجع العملية</span> ${esc(r.reference || '—')}</div>
              ${r.note ? `<div><span class="lbl">ملاحظة</span> ${esc(r.note)}</div>` : ''}
              <div><span class="lbl">التاريخ</span> ${esc(fdatetime(r.createdAt))}</div>
            </div>
          </div>
          <div class="req-actions">
            <label class="days-field">مدة الاشتراك (أيام)<input type="number" class="req-days" min="1" max="3650" value="${esc(r.days || p.durationDays || 30)}"></label>
            <button class="btn btn-primary btn-sm" data-req-action="approve" data-req-id="${esc(r.id)}" type="button">${icon('check')} قبول</button>
            <button class="btn btn-danger btn-sm" data-req-action="reject" data-req-id="${esc(r.id)}" type="button">${icon('x')} رفض</button>
          </div>
        </div>`).join('')}
      </div>`;
      qsa('[data-req-action]', box).forEach((b) => b.addEventListener('click', async () => {
        const card = b.closest('.req-card');
        const days = Number(qs('.req-days', card).value) || 30;
        b.disabled = true;
        try {
          await api('/dashboard/requests/' + encodeURIComponent(b.dataset.reqId), { method: 'PATCH', body: { action: b.dataset.reqAction, days } });
          toast(b.dataset.reqAction === 'approve' ? `تم قبول الطلب وتفعيل الاشتراك لمدة ${days} يوم.` : 'تم رفض الطلب.');
          route({ scroll: false });
        } catch (e) {
          toast(e.message, 'err');
          b.disabled = false;
        }
      }));
    }
  }

  if (tab === 'subs') {
    const list = d.subscribers;
    box.innerHTML = `<div class="panel dash-panel">
      <h2>المشتركون والطلبات المعالجة</h2>
      ${list.length ? list.map((r) => `<div class="row-card">
        <div class="row-main">
          <div class="row-badges"><span class="res ${r.active ? 'res-won' : r.status === 'rejected' ? 'res-lost' : 'res-void'}">${r.active ? 'نشط' : r.status === 'rejected' ? 'مرفوض' : r.status === 'expired' ? 'منتهٍ' : r.status}</span><span class="badge ${r.via === 'promo' ? 'free' : 'draft'}">${r.via === 'promo' ? 'كود برومو' : 'دفع يدوي'}</span></div>
          <div class="row-title plain">${esc(r.subscriberName)} <small class="muted">@${esc(r.subscriberUsername)}</small></div>
          <div class="row-sub">${r.via === 'promo' ? `الكود: ${esc(r.promoCode || '—')}` : `${esc(r.methodName || '—')} · مرجع: ${esc(r.reference || '—')}`} · ${esc(r.startAt ? fdate(r.startAt) + ' حتى ' + fdate(r.endAt) : fdatetime(r.createdAt))}${r.active ? ` · متبقٍ ${daysLeft(r.endAt)} يوم` : ''}</div>
        </div>
      </div>`).join('') : '<div class="empty"><h3>لا يوجد مشتركون بعد</h3><p>أنشئ كود برومو أو أضف وسيلة دفع ليبدأ المستخدمون الاشتراك عندك.</p></div>'}
    </div>`;
  }

  if (tab === 'promos') {
    box.innerHTML = `
    <div class="panel promo-form-panel">
      <h2>إنشاء كود برومو</h2>
      <p class="muted small">الكود يفتح اشتراكاً فورياً عند حسابك فقط، لمدة تحددها أنت.</p>
      <form id="promo-create" class="form inline-form wrap-form">
        <label>المدة (أيام)<input id="pr-days" type="number" min="1" max="3650" value="30" required></label>
        <label>الحد الأقصى للاستخدام<input id="pr-max" type="number" min="0" max="100000" value="0" required><small class="hint">0 = بلا حد</small></label>
        <label>كود مخصص (اختياري)<input id="pr-code" maxlength="24" placeholder="مثال: RAMADAN30" style="text-transform:uppercase"></label>
        <button class="btn btn-primary" type="submit">+ إنشاء الكود</button>
      </form>
    </div>
    <div class="panel dash-panel">
      <h2>أكوادي (${d.promos.length})</h2>
      ${d.promos.length ? d.promos.map((pr) => `<div class="row-card promo-row">
        <div class="row-main">
          <div class="promo-code">${esc(pr.code)}</div>
          <div class="row-sub">${esc(pr.days)} يوم · استُعمل ${esc(pr.usedCount)}${pr.maxUses ? ` / ${esc(pr.maxUses)}` : ' (بلا حد)'} · ${pr.active ? '<span class="res res-won">فعّال</span>' : '<span class="res res-lost">موقوف</span>'}</div>
        </div>
        <div class="row-actions">
          <button class="btn btn-sm btn-ghost" data-copy-code="${esc(pr.code)}" type="button">${icon('copy')} نسخ</button>
          <button class="btn btn-sm btn-ghost" data-toggle-promo="${esc(pr.id)}" data-active="${pr.active ? '1' : '0'}" type="button">${pr.active ? 'إيقاف' : 'تفعيل'}</button>
          <button class="btn btn-sm btn-danger" data-del-promo="${esc(pr.id)}" type="button">حذف</button>
        </div>
      </div>`).join('') : '<div class="empty"><p>لم تنشئ أي كود بعد.</p></div>'}
    </div>`;
    const form = qs('#promo-create', box);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', form);
      btn.disabled = true;
      try {
        const res = await api('/dashboard/promos', { method: 'POST', body: { days: Number(qs('#pr-days', form).value), maxUses: Number(qs('#pr-max', form).value), code: qs('#pr-code', form).value.trim() } });
        toast('تم إنشاء الكود: ' + res.promo.code);
        route({ scroll: false });
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    });
    qsa('[data-copy-code]', box).forEach((b) => b.addEventListener('click', async () => {
      const done = await copyText(b.dataset.copyCode);
      toast(done ? 'نُسخ الكود.' : 'تعذّر النسخ.', done ? 'ok' : 'err');
    }));
    qsa('[data-toggle-promo]', box).forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await api('/dashboard/promos/' + encodeURIComponent(b.dataset.togglePromo), { method: 'PATCH', body: { active: b.dataset.active !== '1' } });
        toast(b.dataset.active === '1' ? 'تم إيقاف الكود.' : 'تم تفعيل الكود.');
        route({ scroll: false });
      } catch (err) {
        toast(err.message, 'err');
        b.disabled = false;
      }
    }));
    qsa('[data-del-promo]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('حذف هذا الكود؟')) return;
      b.disabled = true;
      try {
        await api('/dashboard/promos/' + encodeURIComponent(b.dataset.delPromo), { method: 'DELETE' });
        toast('تم حذف الكود.');
        route({ scroll: false });
      } catch (err) {
        toast(err.message, 'err');
        b.disabled = false;
      }
    }));
  }

  if (tab === 'settings') {
    let methods = (p.methods || []).map((m) => ({ id: m.id, name: m.name, details: m.details || '' }));
    let avatarImage = p.avatarImage || '';
    box.innerHTML = `<form id="settings-form" class="panel form">
      <h2>الملف الشخصي</h2>
      <div class="field">
        <span class="field-label">الصورة الشخصية</span>
        <div class="avatar-edit">
          <div class="avatar-edit-preview" id="av-preview"></div>
          <div class="avatar-edit-actions">
            <label class="btn btn-sm btn-ghost avatar-upload">${icon('upload')} رفع صورة<input id="st-photo" type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
            <button type="button" class="btn btn-sm btn-danger" id="btn-remove-photo" hidden>${icon('trash')} إزالة الصورة</button>
            <p class="hint">تظهر في غلاف البروفايل وصورتك في الموقع. بدون صورة يظهر اللون والرمز.</p>
          </div>
        </div>
      </div>
      <div class="two-col">
        <label>الاسم الظاهر<input id="st-name" maxlength="40" required value="${esc(p.displayName)}"></label>
        <label>الرمز / الإيموجي<input id="st-emoji" maxlength="4" value="${esc(p.avatarEmoji || '⚽')}"></label>
      </div>
      <div class="two-col">
        <label>لون الصورة<input id="st-color" type="color" value="${esc(/^#[0-9a-fA-F]{6}$/.test(p.avatarColor || '') ? p.avatarColor : '#22c55e')}"></label>
        <label>نبذة عنك<textarea id="st-bio" maxlength="300" rows="2" placeholder="خبرتك في التوقع...">${esc(p.bio || '')}</textarea></label>
      </div>
      <h2>إعدادات الاشتراك عندك</h2>
      <div class="two-col three-col">
        <label>سعر الاشتراك<input id="st-price" type="number" min="0" max="10000000" step="1" value="${esc(p.price ?? 500)}"></label>
        <label>العملة<input id="st-currency" maxlength="10" value="${esc(p.currency || 'دج')}"></label>
        <label>مدة الاشتراك الافتراضية (أيام)<input id="st-days" type="number" min="1" max="3650" value="${esc(p.durationDays || 30)}"></label>
      </div>
      <div class="field">
        <div class="field-head"><span class="field-label">وسائل الدفع المحلية</span><button type="button" class="btn btn-sm btn-ghost" id="btn-add-method">+ إضافة وسيلة</button></div>
        <p class="hint">أضف وسيلة الدفع التي تستقبل بها المال (مثل BaridiMob أو CCP أو تحويل بنكي). تظهر للمشتركين في صفحة الاشتراك، وتراجع الدفع يدوياً ثم تقبل الطلب.</p>
        <div id="methods-list" class="methods-edit"></div>
      </div>
      <button class="btn btn-primary" type="submit">${icon('save')} حفظ الإعدادات</button>
    </form>`;
    const listEl = qs('#methods-list', box);
    function collectMethods() {
      return qsa('.method-edit-row', listEl).map((row, i) => ({
        id: methods[i] && methods[i].id,
        name: qs('.m-name', row).value.trim(),
        details: qs('.m-details', row).value.trim(),
      }));
    }
    function renderMethods() {
      listEl.innerHTML = methods.length ? methods.map((m, i) => `<div class="method-edit-row" data-mi="${i}">
        <label>اسم الوسيلة<input class="m-name" maxlength="40" placeholder="BaridiMob" value="${esc(m.name)}"></label>
        <label>التفاصيل / رقم الحساب<input class="m-details" maxlength="300" placeholder="رقم الحساب أو رقم الهاتف..." value="${esc(m.details)}"></label>
        <button type="button" class="btn btn-sm btn-danger m-del" title="حذف">${icon('x')}</button>
      </div>`).join('') : '<p class="muted small">لم تضف وسيلة دفع بعد.</p>';
      qsa('.m-del', listEl).forEach((b, i) => b.addEventListener('click', () => {
        methods = collectMethods().filter((m) => m.name || m.details);
        methods.splice(i, 1);
        renderMethods();
      }));
    }
    renderMethods();
    qs('#btn-add-method', box).addEventListener('click', () => {
      methods = collectMethods().filter((m) => m.name || m.details);
      methods.push({ name: '', details: '' });
      renderMethods();
    });
    function renderAvatarPreview() {
      const prev = qs('#av-preview', box);
      if (avatarImage) {
        prev.innerHTML = `<img src="${esc(avatarImage)}" alt="معاينة الصورة">`;
      } else {
        const c = qs('#st-color', box).value;
        const em = qs('#st-emoji', box).value.trim() || '⚽';
        prev.innerHTML = `<span style="background:${esc(/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#22c55e')}">${esc(em)}</span>`;
      }
      qs('#btn-remove-photo', box).hidden = !avatarImage;
    }
    renderAvatarPreview();
    qs('#st-photo', box).addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        avatarImage = await readAvatarFile(file);
        renderAvatarPreview();
        toast('تمت إضافة الصورة. اضغط «حفظ الإعدادات» لتثبيتها.');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
    qs('#btn-remove-photo', box).addEventListener('click', () => {
      avatarImage = '';
      renderAvatarPreview();
    });
    ['#st-color', '#st-emoji'].forEach((sel) => qs(sel, box).addEventListener('input', () => { if (!avatarImage) renderAvatarPreview(); }));
    qs('#settings-form', box).addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = qs('button[type="submit"]', e.target);
      btn.disabled = true;
      try {
        const cleaned = collectMethods().filter((m) => m.name || m.details);
        const missing = cleaned.find((m) => !m.name);
        if (missing) {
          btn.disabled = false;
          return toast('اكتب اسماً لكل وسيلة دفع.', 'err');
        }
        const res = await api('/me', {
          method: 'PATCH',
          body: {
            displayName: qs('#st-name', box).value.trim(),
            avatarEmoji: qs('#st-emoji', box).value.trim(),
            avatarColor: qs('#st-color', box).value,
            avatarImage,
            bio: qs('#st-bio', box).value.trim(),
            price: Number(qs('#st-price', box).value),
            currency: qs('#st-currency', box).value.trim(),
            durationDays: Number(qs('#st-days', box).value),
            methods: cleaned,
          },
        });
        state.me = res.user;
        toast('تم حفظ الإعدادات.');
        route({ scroll: false });
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
      }
    });
  }
}

/* ---------- admin (super admin sees everything) ---------- */
async function pageAdmin(app, query) {
  if (!state.me) return requireLogin();
  if (state.me.role !== 'admin') {
    app.innerHTML = '<div class="panel error-panel"><h2>هذه الصفحة للمشرف العام فقط.</h2><a class="btn btn-primary" href="#/">العودة للرئيسية</a></div>';
    return;
  }
  const tab = ['users', 'slips', 'subs', 'promos'].includes(query.get('tab')) ? query.get('tab') : 'users';
  const d = await api('/admin/overview');
  const t = d.totals;
  app.innerHTML = `
  <div class="dash-head"><div><h1>لوحة المشرف العام</h1><p class="muted">كل شيء على المنصة في مكان واحد: المستخدمون، الأوراق، الاشتراكات، والكودات.</p></div></div>
  <div class="stats-row">
    <div class="stat-card"><b>${esc(t.users)}</b><span>مستخدم</span></div>
    <div class="stat-card"><b>${esc(t.tipsters)}</b><span>متوقع</span></div>
    <div class="stat-card"><b>${esc(t.slips)}</b><span>ورقة (${esc(t.published)} منشورة)</span></div>
    <div class="stat-card"><b>${esc(t.activeSubs)}</b><span>اشتراك نشط</span></div>
    <div class="stat-card highlight"><b>${esc(t.pendingRequests)}</b><span>طلب معلق</span></div>
    <div class="stat-card"><b>${esc(t.likes)}</b><span>إعجاب</span></div>
  </div>
  <nav class="tabs">
    <a class="tab ${tab === 'users' ? 'active' : ''}" href="#/admin?tab=users">المستخدمون <span class="tab-count">${d.users.length}</span></a>
    <a class="tab ${tab === 'slips' ? 'active' : ''}" href="#/admin?tab=slips">الأوراق <span class="tab-count">${d.slips.length}</span></a>
    <a class="tab ${tab === 'subs' ? 'active' : ''}" href="#/admin?tab=subs">الاشتراكات <span class="tab-count">${d.subscriptions.length}</span></a>
    <a class="tab ${tab === 'promos' ? 'active' : ''}" href="#/admin?tab=promos">البرومو <span class="tab-count">${d.promos.length}</span></a>
  </nav>
  <div class="panel table-panel" id="admin-content"></div>`;
  const box = qs('#admin-content', app);

  if (tab === 'users') {
    box.innerHTML = `<div class="table-wrap"><table class="table">
      <thead><tr><th>المستخدم</th><th>الدور</th><th>الحالة</th><th>متابعون</th><th>أوراق</th><th>مشتركون</th><th>التسجيل</th><th></th></tr></thead>
      <tbody>${d.users.map((u) => `<tr>
        <td><div class="t-user">${avatarHtml(u, 'sm')}<div><b>${esc(u.displayName)}</b><small>@${esc(u.username)}</small></div></div></td>
        <td><select class="t-role" data-user-role="${esc(u.id)}" ${u.id === state.me.id ? 'disabled' : ''}>
          <option value="user" ${u.role === 'user' ? 'selected' : ''}>مستخدم عادي</option>
          <option value="tipster" ${u.role === 'tipster' ? 'selected' : ''}>متوقع</option>
          <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>مشرف</option>
        </select></td>
        <td>${u.banned ? '<span class="res res-lost">محظور</span>' : '<span class="res res-won">نشط</span>'}</td>
        <td>${esc(u.stats.followers)}</td><td>${esc(u.stats.slips)}</td><td>${esc(u.stats.subscribers)}</td>
        <td>${esc(fdate(u.createdAt))}</td>
        <td class="t-actions">${u.id === state.me.id ? '<span class="muted small">حسابك</span>' : `<button class="btn btn-sm btn-ghost" data-ban-user="${esc(u.id)}" data-banned="${u.banned ? '1' : '0'}" type="button">${u.banned ? 'رفع الحظر' : 'حظر'}</button><button class="btn btn-sm btn-danger" data-del-user="${esc(u.id)}" type="button">حذف</button>`}</td>
      </tr>`).join('')}</tbody>
    </table></div>`;
    qsa('[data-user-role]', box).forEach((sel) => sel.addEventListener('change', async () => {
      sel.disabled = true;
      try {
        await api('/admin/users/' + encodeURIComponent(sel.dataset.userRole), { method: 'PATCH', body: { role: sel.value } });
        toast('تم تغيير الدور.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        route({ scroll: false });
      }
    }));
    qsa('[data-ban-user]', box).forEach((b) => b.addEventListener('click', async () => {
      const banned = b.dataset.banned === '1';
      b.disabled = true;
      try {
        await api('/admin/users/' + encodeURIComponent(b.dataset.banUser), { method: 'PATCH', body: { banned: !banned } });
        toast(banned ? 'تم رفع الحظر.' : 'تم حظر المستخدم.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
    qsa('[data-del-user]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('حذف هذا المستخدم مع كل أوراقه واشتراكاته؟')) return;
      b.disabled = true;
      try {
        await api('/admin/users/' + encodeURIComponent(b.dataset.delUser), { method: 'DELETE' });
        toast('تم حذف المستخدم.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
  }

  if (tab === 'slips') {
    box.innerHTML = d.slips.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>العنوان</th><th>المتوقع</th><th>النوع</th><th>الحالة</th><th>التوقعات</th><th>إعجابات</th><th>التاريخ</th><th></th></tr></thead>
      <tbody>${d.slips.map((s) => `<tr>
        <td><a class="strong-link" href="#/slip/${esc(s.id)}">${esc(s.title)}</a></td>
        <td><a href="#/tipster/${esc(s.authorId)}">${esc(s.authorName)}</a></td>
        <td>${visBadge(s.visibility)}</td>
        <td>${s.status === 'draft' ? '<span class="badge draft">مسودة</span>' : '<span class="res res-won">منشورة</span>'}</td>
        <td>${esc(s.pickCount)}</td><td>${esc(s.likeCount)}</td><td>${esc(fdate(s.createdAt))}</td>
        <td class="t-actions"><button class="btn btn-sm btn-danger" data-del-slip="${esc(s.id)}" type="button">حذف</button></td>
      </tr>`).join('')}</tbody>
    </table></div>` : '<div class="empty"><p>لا توجد أوراق على المنصة.</p></div>';
    qsa('[data-del-slip]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('حذف هذه الورقة من المنصة؟')) return;
      b.disabled = true;
      try {
        await api('/admin/slips/' + encodeURIComponent(b.dataset.delSlip), { method: 'DELETE' });
        toast('تم حذف الورقة.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
  }

  if (tab === 'subs') {
    box.innerHTML = d.subscriptions.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>المتوقع</th><th>المشترك</th><th>الطريقة</th><th>الحالة</th><th>المرجع / الكود</th><th>من</th><th>إلى</th><th>تحكم</th></tr></thead>
      <tbody>${d.subscriptions.map((s) => `<tr>
        <td><a href="#/tipster/${esc(s.tipsterId)}">${esc(s.tipsterName)}</a></td>
        <td>${esc(s.subscriberName)} <small class="muted">@${esc(s.subscriberUsername)}</small></td>
        <td>${s.via === 'promo' ? 'كود برومو' : 'دفع يدوي'}</td>
        <td><span class="res ${s.active ? 'res-won' : s.status === 'pending' ? 'res-pending' : s.status === 'rejected' ? 'res-lost' : 'res-void'}">${s.active ? 'نشط' : s.status === 'pending' ? 'معلق' : s.status === 'rejected' ? 'مرفوض' : s.status === 'expired' ? 'منتهٍ' : s.status}</span></td>
        <td>${esc(s.via === 'promo' ? s.promoCode || '—' : s.reference || '—')}</td>
        <td>${esc(s.startAt ? fdate(s.startAt) : '—')}</td>
        <td>${esc(s.endAt ? fdate(s.endAt) : '—')}</td>
        <td class="t-actions t-controls">${s.rawStatus === 'pending'
          ? `<input class="t-days" type="number" min="1" value="${esc(s.days || 30)}" title="أيام"><button class="btn btn-sm btn-primary" data-admin-sub="approve" data-sub-id="${esc(s.id)}" type="button">قبول</button><button class="btn btn-sm btn-danger" data-admin-sub="reject" data-sub-id="${esc(s.id)}" type="button">رفض</button>`
          : s.active
            ? `<input class="t-days" type="number" min="1" value="30" title="أيام"><button class="btn btn-sm btn-ghost" data-admin-sub="extend" data-sub-id="${esc(s.id)}" type="button">+ أيام</button><button class="btn btn-sm btn-danger" data-admin-sub="cancel" data-sub-id="${esc(s.id)}" type="button">إيقاف</button>`
            : `<button class="btn btn-sm btn-ghost" data-admin-sub="activate" data-sub-id="${esc(s.id)}" type="button">تفعيل</button>`}</td>
      </tr>`).join('')}</tbody>
    </table></div>` : '<div class="empty"><p>لا توجد اشتراكات بعد.</p></div>';
    qsa('[data-admin-sub]', box).forEach((b) => b.addEventListener('click', async () => {
      const row = b.closest('tr');
      const daysEl = qs('.t-days', row);
      const action = b.dataset.adminSub;
      const body = {};
      if (action === 'approve' || action === 'extend') body.days = Number(daysEl && daysEl.value) || 30;
      if (action === 'approve' || action === 'activate') body.status = 'active';
      if (action === 'reject') body.status = 'rejected';
      if (action === 'cancel') body.status = 'expired';
      b.disabled = true;
      try {
        await api('/admin/subscriptions/' + encodeURIComponent(b.dataset.subId), { method: 'PATCH', body });
        toast('تم تحديث الاشتراك.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
  }

  if (tab === 'promos') {
    box.innerHTML = d.promos.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>الكود</th><th>المتوقع</th><th>الأيام</th><th>الاستعمال</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead>
      <tbody>${d.promos.map((p) => `<tr>
        <td><span class="promo-code">${esc(p.code)}</span></td>
        <td><a href="#/tipster/${esc(p.tipsterId)}">${esc(p.tipsterName)}</a></td>
        <td>${esc(p.days)}</td>
        <td>${esc(p.usedCount)}${p.maxUses ? ` / ${esc(p.maxUses)}` : ' (بلا حد)'}</td>
        <td>${p.active ? '<span class="res res-won">فعّال</span>' : '<span class="res res-lost">موقوف</span>'}</td>
        <td>${esc(fdate(p.createdAt))}</td>
        <td class="t-actions"><button class="btn btn-sm btn-danger" data-del-promo="${esc(p.id)}" type="button">حذف</button></td>
      </tr>`).join('')}</tbody>
    </table></div>` : '<div class="empty"><p>لا توجد أكواد برومو.</p></div>';
    qsa('[data-del-promo]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('حذف هذا الكود؟')) return;
      b.disabled = true;
      try {
        await api('/admin/promos/' + encodeURIComponent(b.dataset.delPromo), { method: 'DELETE' });
        toast('تم حذف الكود.');
        route({ scroll: false });
      } catch (e) {
        toast(e.message, 'err');
        b.disabled = false;
      }
    }));
  }
}

/* ---------- auth pages ---------- */
function authShell(inner) {
  return `<section class="auth-wrap"><div class="auth-card panel">${inner}</div></section>`;
}
function pageLogin(app, query) {
  const next = query.get('next') || '';
  const nextQ = next ? '?next=' + encodeURIComponent(next) : '';
  app.innerHTML = authShell(`
    <div class="big-emoji">${icon('user', 'icon-xl')}</div>
    <h1>تسجيل الدخول</h1>
    <p class="muted">ادخل لمتابعة المتوقعين وإدارة اشتراكاتك.</p>
    <form id="login-form" class="form">
      <label>اسم المستخدم<input id="lg-user" autocomplete="username" required minlength="3" maxlength="24" placeholder="username"></label>
      <label>كلمة المرور<input id="lg-pass" type="password" autocomplete="current-password" required minlength="6" placeholder="••••••"></label>
      <button class="btn btn-primary btn-block" type="submit">دخول</button>
    </form>
    <p class="muted center">ليس لديك حساب؟ <a href="#/signup${nextQ}">إنشاء حساب</a></p>`);
  qs('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', e.target);
    btn.disabled = true;
    try {
      const d = await api('/auth/login', { method: 'POST', body: { username: qs('#lg-user').value.trim(), password: qs('#lg-pass').value } });
      state.token = d.token;
      state.me = d.user;
      localStorage.setItem('tp_token', d.token);
      toast('مرحباً ' + d.user.displayName + '.');
      const target = next || '#/';
      if (location.hash === target) route(); else location.hash = target;
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
    }
  });
}
function pageSignup(app, query) {
  const next = query.get('next') || '';
  const nextQ = next ? '?next=' + encodeURIComponent(next) : '';
  const role = query.get('role') === 'tipster' ? 'tipster' : 'user';
  app.innerHTML = authShell(`
    <div class="big-emoji">${icon('users', 'icon-xl')}</div>
    <h1>إنشاء حساب</h1>
    <p class="muted">اختر نوع حسابك: مستخدم عادي يشترك ويتابع، أو متوقع ينشر أوراقه ويستقبل اشتراكات.</p>
    <form id="signup-form" class="form">
      <div class="field">
        <span class="field-label">نوع الحساب</span>
        <div class="role-pick">
          <label class="role-opt"><input type="radio" name="role" value="user" ${role === 'user' ? 'checked' : ''}><span><b>${icon('user')} مستخدم عادي</b><small>تابع المتوقعين واشترك عند من تثق به</small></span></label>
          <label class="role-opt"><input type="radio" name="role" value="tipster" ${role === 'tipster' ? 'checked' : ''}><span><b>${icon('target')} متوقع</b><small>انشر أوراقك المجانية والمميزة واكسب اشتراكات</small></span></label>
        </div>
      </div>
      <label>اسم المستخدم (بالإنجليزية)<input id="su-user" autocomplete="username" required minlength="3" maxlength="24" placeholder="example_user"></label>
      <label>الاسم الظاهر<input id="su-name" required minlength="2" maxlength="40" placeholder="اسمك الذي يراه الجمهور"></label>
      <label>كلمة المرور<input id="su-pass" type="password" autocomplete="new-password" required minlength="6" placeholder="6 أحرف على الأقل"></label>
      <label>تأكيد كلمة المرور<input id="su-pass2" type="password" autocomplete="new-password" required minlength="6"></label>
      <button class="btn btn-primary btn-block" type="submit">إنشاء الحساب</button>
    </form>
    <p class="muted center">لديك حساب؟ <a href="#/login${nextQ}">تسجيل الدخول</a></p>`);
  qs('#signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass = qs('#su-pass').value;
    if (pass !== qs('#su-pass2').value) return toast('كلمتا المرور غير متطابقتين.', 'err');
    const roleVal = qs('input[name="role"]:checked').value;
    const btn = qs('button[type="submit"]', e.target);
    btn.disabled = true;
    try {
      const d = await api('/auth/signup', { method: 'POST', body: { username: qs('#su-user').value.trim(), displayName: qs('#su-name').value.trim(), password: pass, role: roleVal } });
      state.token = d.token;
      state.me = d.user;
      localStorage.setItem('tp_token', d.token);
      toast('مرحباً ' + d.user.displayName + '.');
      const target = next || (d.user.role === 'tipster' ? '#/dashboard' : '#/');
      if (location.hash === target) route(); else location.hash = target;
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
    }
  });
}

/* ---------- boot ---------- */
async function boot() {
  if (state.token) {
    try {
      const d = await api('/me');
      state.me = d.user;
    } catch {
      state.token = '';
      state.me = null;
      localStorage.removeItem('tp_token');
    }
  }
  window.addEventListener('hashchange', () => route());
  route();
}
boot();


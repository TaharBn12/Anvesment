#!/usr/bin/env node
// TIPSTERS — standalone platform for tipsters and their subscribers.
// Zero dependencies. Run: node server.mjs
import http from 'node:http';
import { createReadStream, mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const PORT = Number(process.env.PORT || 3000);

// Optional Supabase persistence (table kora_data, key tipsters:store).
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const SB_ROW_KEY = 'tipsters:store';

const DAY = 86400000;
const iso = (t = Date.now()) => new Date(t).toISOString();
const nid = (p) => `${p}_${crypto.randomBytes(6).toString('hex')}`;
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

/* ---------- Supabase REST (optional) ---------- */
async function sbFetch(pathAndQuery, method, body) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body != null ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  return r.json().catch(() => null);
}

/* ---------- data store ---------- */
let db = null;
let remoteTimer = null;

function emptyDb() {
  return {
    version: 1,
    meta: { secret: crypto.randomBytes(32).toString('hex'), createdAt: iso() },
    users: [],
    follows: [],
    slips: [],
    likes: [],
    promos: [],
    subscriptions: [],
  };
}

function normalizeDb(raw) {
  const base = emptyDb();
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base, ...raw };
  out.meta = { ...base.meta, ...(raw.meta || {}) };
  if (!out.meta.secret) out.meta.secret = base.meta.secret;
  for (const key of ['users', 'follows', 'slips', 'likes', 'promos', 'subscriptions']) {
    if (!Array.isArray(out[key])) out[key] = [];
  }
  return out;
}

function saveLocal() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const tmp = STORE_FILE + '.tmp';
    writeFileSync(tmp, JSON.stringify(db));
    renameSync(tmp, STORE_FILE);
  } catch (e) {
    console.error('[store] local save failed:', e.message);
  }
}

async function saveRemote() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  try {
    const existing = await sbFetch(`kora_data?key=eq.${encodeURIComponent(SB_ROW_KEY)}&select=key`, 'GET');
    const payload = { key: SB_ROW_KEY, value: db, updated_at: iso() };
    if (Array.isArray(existing) && existing.length > 0) {
      await sbFetch(`kora_data?key=eq.${encodeURIComponent(SB_ROW_KEY)}`, 'PATCH', payload);
    } else {
      await sbFetch('kora_data', 'POST', payload);
    }
  } catch (e) {
    console.error('[store] remote save failed:', e.message);
  }
}

function commit() {
  saveLocal();
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  if (remoteTimer) return;
  remoteTimer = setTimeout(() => {
    remoteTimer = null;
    saveRemote();
  }, 1200);
  remoteTimer.unref?.();
}

async function loadStore() {
  let loaded = null;
  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const rows = await sbFetch(`kora_data?key=eq.${encodeURIComponent(SB_ROW_KEY)}&select=value`, 'GET');
      if (Array.isArray(rows) && rows[0] && rows[0].value) loaded = rows[0].value;
    } catch (e) {
      console.error('[store] remote load failed:', e.message);
    }
  }
  if (!loaded && existsSync(STORE_FILE)) {
    try {
      loaded = JSON.parse(await readFile(STORE_FILE, 'utf8'));
    } catch (e) {
      console.error('[store] local load failed:', e.message);
    }
  }
  const hadAdmin = loaded && Array.isArray(loaded.users) && loaded.users.some((u) => u && u.role === 'admin');
  db = normalizeDb(loaded);
  const changed = ensureAdmin();
  if (!loaded || changed || !hadAdmin) commit();
  else saveLocal();
}

/* ---------- passwords & tokens ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return { salt, hash };
}

function checkPassword(user, pw) {
  try {
    const h = crypto.scryptSync(String(pw), user.salt, 64);
    const b = Buffer.from(user.hash, 'hex');
    return h.length === b.length && crypto.timingSafeEqual(h, b);
  } catch {
    return false;
  }
}

function safeCompare(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function signToken(uid) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 30 * DAY })).toString('base64url');
  const sig = crypto.createHmac('sha256', db.meta.secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(tok) {
  if (!tok || typeof tok !== 'string') return null;
  const i = tok.indexOf('.');
  if (i <= 0) return null;
  const payload = tok.slice(0, i);
  const sig = tok.slice(i + 1);
  const expect = crypto.createHmac('sha256', db.meta.secret).update(payload).digest('base64url');
  if (!safeCompare(sig, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!p.uid || !p.exp || p.exp < Date.now()) return null;
    return p.uid;
  } catch {
    return null;
  }
}

function ensureAdmin() {
  let changed = false;
  let admin = db.users.find((u) => u.role === 'admin');
  const envUser = clean(process.env.TIPSTERS_ADMIN_USER, 24).toLowerCase();
  const envPass = process.env.TIPSTERS_ADMIN_PASSWORD || '';
  if (!admin) {
    const username = envUser || 'admin';
    const pw = envPass || 'admin123';
    const { salt, hash } = hashPassword(pw);
    admin = {
      id: nid('u'),
      username,
      displayName: 'الإدارة العليا',
      role: 'admin',
      salt,
      hash,
      bio: 'المشرف العام على المنصة',
      avatarColor: '#f59e0b',
      avatarEmoji: '🛡️',
      price: 500,
      currency: 'دج',
      durationDays: 30,
      methods: [],
      banned: false,
      createdAt: iso(),
    };
    db.users.push(admin);
    console.log(`[admin] created super admin account: ${username}`);
    changed = true;
  } else {
    if (envPass && !checkPassword(admin, envPass)) {
      const h = hashPassword(envPass);
      admin.salt = h.salt;
      admin.hash = h.hash;
      changed = true;
    }
    if (envUser && admin.username !== envUser && !db.users.some((u) => u.username === envUser && u.id !== admin.id)) {
      admin.username = envUser;
      changed = true;
    }
  }
  return changed;
}

/* ---------- helpers ---------- */
function toInt(v, min, max, dflt) {
  if (v === null || v === undefined || v === '') return dflt;
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const ipHits = new Map();
function rateOk(req, max = 25) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const arr = (ipHits.get(ip) || []).filter((t) => now - t < 60000);
  if (arr.length >= max) return false;
  arr.push(now);
  ipHits.set(ip, arr);
  if (ipHits.size > 5000) {
    for (const [k, v] of ipHits) if (!v.some((t) => now - t < 60000)) ipHits.delete(k);
  }
  return true;
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'الطلب كبير جداً.', 'too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      } catch {
        reject(new HttpError(400, 'صيغة البيانات غير صحيحة.', 'json'));
      }
    });
    req.on('error', (e) => reject(e));
  });
}

/* ---------- model helpers ---------- */
function initTipster(u) {
  if (u.price == null) u.price = 500;
  if (!u.currency) u.currency = 'دج';
  if (!u.durationDays) u.durationDays = 30;
  if (!Array.isArray(u.methods)) u.methods = [];
}

function userCard(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    bio: u.bio || '',
    avatarColor: u.avatarColor || '#22c55e',
    avatarEmoji: u.avatarEmoji || '⚽',
    avatarImage: u.avatarImage || '',
    role: u.role,
    createdAt: u.createdAt,
  };
}

function meView(u) {
  return {
    ...userCard(u),
    banned: !!u.banned,
    price: u.price ?? 500,
    currency: u.currency || 'دج',
    durationDays: u.durationDays || 30,
    methods: (u.methods || []).map((m) => ({ id: m.id, name: m.name, details: m.details || '' })),
  };
}

function subActive(s) {
  return s.status === 'active' && !!s.endAt && new Date(s.endAt).getTime() > Date.now();
}

function findActiveSub(subscriberId, tipsterId) {
  return db.subscriptions.find((s) => s.subscriberId === subscriberId && s.tipsterId === tipsterId && subActive(s)) || null;
}

function expireSubs() {
  let changed = false;
  const now = Date.now();
  for (const s of db.subscriptions) {
    if (s.status === 'active' && s.endAt && new Date(s.endAt).getTime() <= now) {
      s.status = 'expired';
      changed = true;
    }
  }
  if (changed) commit();
  return changed;
}

function tipsterStats(uid) {
  const slips = db.slips.filter((s) => s.authorId === uid && s.status === 'published');
  let won = 0;
  let lost = 0;
  let voidN = 0;
  let pending = 0;
  let picks = 0;
  const ids = new Set();
  for (const s of slips) {
    ids.add(s.id);
    for (const p of s.picks || []) {
      picks++;
      if (p.result === 'won') won++;
      else if (p.result === 'lost') lost++;
      else if (p.result === 'void') voidN++;
      else pending++;
    }
  }
  let likes = 0;
  for (const l of db.likes) if (ids.has(l.slipId)) likes++;
  const settled = won + lost;
  const winRate = settled ? Math.round((won / settled) * 1000) / 10 : null;
  const followers = db.follows.filter((f) => f.tipsterId === uid).length;
  const subscribers = db.subscriptions.filter((s) => s.tipsterId === uid && subActive(s)).length;
  return { followers, subscribers, slips: slips.length, picks, won, lost, void: voidN, pending, settled, winRate, likes };
}

function pickSummary(s) {
  const out = { won: 0, lost: 0, void: 0, pending: 0 };
  for (const p of s.picks || []) {
    if (p.result === 'won') out.won++;
    else if (p.result === 'lost') out.lost++;
    else if (p.result === 'void') out.void++;
    else out.pending++;
  }
  return out;
}

function canViewSlip(s, viewer) {
  if (viewer && (viewer.role === 'admin' || viewer.id === s.authorId)) return true;
  if (s.status !== 'published') return false;
  if (s.visibility !== 'premium') return true;
  return !!(viewer && findActiveSub(viewer.id, s.authorId));
}

function buildCache(viewer) {
  const likeCounts = new Map();
  const likedSet = new Set();
  for (const l of db.likes) {
    likeCounts.set(l.slipId, (likeCounts.get(l.slipId) || 0) + 1);
    if (viewer && l.userId === viewer.id) likedSet.add(l.slipId);
  }
  return { stats: new Map(), likeCounts, likedSet };
}

function cachedStats(cache, uid) {
  if (!cache) return tipsterStats(uid);
  if (!cache.stats.has(uid)) cache.stats.set(uid, tipsterStats(uid));
  return cache.stats.get(uid);
}

function slipView(s, viewer, cache) {
  const author = db.users.find((u) => u.id === s.authorId) || {
    id: s.authorId,
    username: 'deleted',
    displayName: 'متوقع محذوف',
    avatarColor: '#64748b',
    avatarEmoji: '?',
    role: 'tipster',
    createdAt: iso(0),
  };
  const stats = cachedStats(cache, author.id);
  const likeCount = cache ? cache.likeCounts.get(s.id) || 0 : db.likes.filter((l) => l.slipId === s.id).length;
  const liked = viewer ? (cache ? cache.likedSet.has(s.id) : db.likes.some((l) => l.slipId === s.id && l.userId === viewer.id)) : false;
  const allowed = canViewSlip(s, viewer);
  const canManage = !!viewer && (viewer.role === 'admin' || viewer.id === s.authorId);
  const out = {
    id: s.id,
    title: s.title,
    visibility: s.visibility,
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt || s.createdAt,
    publishedAt: s.publishedAt || null,
    author: { ...userCard(author), stats },
    pickCount: (s.picks || []).length,
    totalOdds: s.totalOdds,
    likeCount,
    liked,
    locked: s.status === 'published' && !allowed,
    canView: allowed,
    canManage,
  };
  if (allowed) {
    out.note = s.note || '';
    out.picks = s.picks || [];
    out.result = pickSummary(s);
  }
  return out;
}

function subView(s) {
  const tipster = db.users.find((u) => u.id === s.tipsterId);
  const subscriber = db.users.find((u) => u.id === s.subscriberId);
  return {
    id: s.id,
    tipsterId: s.tipsterId,
    tipsterName: tipster ? tipster.displayName : '—',
    subscriberId: s.subscriberId,
    subscriberName: subscriber ? subscriber.displayName : '—',
    subscriberUsername: subscriber ? subscriber.username : '',
    via: s.via,
    status: subActive(s) ? 'active' : s.status === 'active' ? 'expired' : s.status,
    rawStatus: s.status,
    active: subActive(s),
    methodName: s.methodName || '',
    reference: s.reference || '',
    note: s.note || '',
    promoCode: s.promoCode || '',
    days: s.days || 30,
    startAt: s.startAt || null,
    endAt: s.endAt || null,
    createdAt: s.createdAt,
  };
}

function promoView(p) {
  return {
    id: p.id,
    tipsterId: p.tipsterId,
    code: p.code,
    days: p.days,
    maxUses: p.maxUses || 0,
    usedCount: p.usedCount || 0,
    active: !!p.active,
    createdAt: p.createdAt,
  };
}

/* ---------- pick validation ---------- */
function normalizePicks(rawPicks, oldPicks) {
  if (!Array.isArray(rawPicks) || rawPicks.length === 0) throw new HttpError(400, 'أضف توقعاً واحداً على الأقل.', 'picks');
  if (rawPicks.length > 20) throw new HttpError(400, 'الحد الأقصى 20 توقعاً في الورقة.', 'picks');
  const oldById = new Map((oldPicks || []).map((p) => [p.id, p]));
  const oldByIndex = oldPicks || [];
  const allowedRes = ['pending', 'won', 'lost', 'void'];
  return rawPicks.map((raw, i) => {
    const p = raw && typeof raw === 'object' ? raw : {};
    const match = clean(p.match, 120);
    const market = clean(p.market, 60);
    const selection = clean(p.selection, 80);
    const odds = Number(p.odds);
    if (!match) throw new HttpError(400, `التوقع رقم ${i + 1}: اكتب اسم المباراة أو الحدث.`, 'pick');
    if (!selection) throw new HttpError(400, `التوقع رقم ${i + 1}: اكتب الاختيار.`, 'pick');
    if (!Number.isFinite(odds) || odds < 1.01 || odds > 10000) throw new HttpError(400, `التوقع رقم ${i + 1}: المعامل يجب أن يكون 1.01 أو أكثر.`, 'pick');
    const prev = (p.id && oldById.get(p.id)) || oldByIndex[i];
    let result = allowedRes.includes(p.result) ? p.result : prev && allowedRes.includes(prev.result) ? prev.result : 'pending';
    return {
      id: p.id && /^p_[a-f0-9]+$/.test(p.id) ? p.id : nid('p'),
      match,
      market,
      selection,
      odds: Math.round(odds * 100) / 100,
      result,
    };
  });
}

function totalOddsOf(picks) {
  return Math.round(picks.reduce((a, p) => a * p.odds, 1) * 100) / 100;
}

function byNew(a, b) {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

/* ---------- router ---------- */
const routes = [];
function on(method, pattern, handler) {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:[a-zA-Z]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, regex, keys, handler });
}

function currentUser(req) {
  const h = String(req.headers.authorization || '');
  const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  const uid = verifyToken(tok);
  if (!uid) return null;
  const user = db.users.find((u) => u.id === uid);
  if (!user || user.banned) return null;
  return user;
}

function requireUser(ctx, roles) {
  if (!ctx.user) throw new HttpError(401, 'يجب تسجيل الدخول أولاً.', 'auth');
  if (roles && !roles.includes(ctx.user.role)) throw new HttpError(403, 'ليست لديك صلاحية لهذا الإجراء.', 'forbidden');
  return ctx.user;
}

function findTipster(id) {
  const t = db.users.find((u) => u.id === id && !u.banned);
  if (!t) throw new HttpError(404, 'المتوقع غير موجود.', 'not_found');
  return t;
}

/* ---------- auth ---------- */
on('POST', '/api/auth/signup', async (ctx) => {
  if (!rateOk(ctx.req, 15)) throw new HttpError(429, 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.', 'rate');
  const b = ctx.body;
  const username = clean(b.username, 24).toLowerCase();
  const displayName = clean(b.displayName, 40);
  const password = String(b.password == null ? '' : b.password);
  const role = b.role === 'tipster' ? 'tipster' : 'user';
  if (!/^[a-z0-9_]{3,24}$/.test(username)) throw new HttpError(400, 'اسم المستخدم: 3-24 حرفاً إنجليزياً أو أرقاماً أو _ فقط.', 'username');
  if (displayName.length < 2) throw new HttpError(400, 'اكتب اسماً ظاهراً (حرفان على الأقل).', 'name');
  if (password.length < 6) throw new HttpError(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'password');
  if (password.length > 100) throw new HttpError(400, 'كلمة المرور طويلة جداً.', 'password');
  if (db.users.some((u) => u.username === username)) throw new HttpError(409, 'اسم المستخدم محجوز. اختر غيره.', 'username_taken');
  const { salt, hash } = hashPassword(password);
  const defaults = role === 'tipster' ? ['#22c55e', '🎯'] : ['#3b82f6', '👤'];
  const user = {
    id: nid('u'),
    username,
    displayName,
    role,
    salt,
    hash,
    bio: '',
    avatarColor: defaults[0],
    avatarEmoji: defaults[1],
    price: 500,
    currency: 'دج',
    durationDays: 30,
    methods: [],
    banned: false,
    createdAt: iso(),
  };
  db.users.push(user);
  commit();
  return send(ctx.res, 201, { ok: true, token: signToken(user.id), user: meView(user) });
});

on('POST', '/api/auth/login', async (ctx) => {
  if (!rateOk(ctx.req, 20)) throw new HttpError(429, 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.', 'rate');
  const b = ctx.body;
  const username = clean(b.username, 24).toLowerCase();
  const password = String(b.password == null ? '' : b.password);
  if (!username || !password) throw new HttpError(400, 'اكتب اسم المستخدم وكلمة المرور.', 'fields');
  const user = db.users.find((u) => u.username.toLowerCase() === username);
  if (!user || !checkPassword(user, password)) throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة.', 'bad_login');
  if (user.banned) throw new HttpError(403, 'هذا الحساب محظور.', 'banned');
  return send(ctx.res, 200, { ok: true, token: signToken(user.id), user: meView(user) });
});

on('GET', '/api/me', async (ctx) => {
  const u = requireUser(ctx);
  expireSubs();
  return send(ctx.res, 200, { ok: true, user: meView(u), stats: tipsterStats(u.id) });
});

on('PATCH', '/api/me', async (ctx) => {
  const u = requireUser(ctx);
  const b = ctx.body;
  if (b.displayName !== undefined) {
    const dn = clean(b.displayName, 40);
    if (dn.length < 2) throw new HttpError(400, 'الاسم الظاهر يجب أن يكون حرفين على الأقل.', 'name');
    u.displayName = dn;
  }
  if (b.bio !== undefined) u.bio = clean(b.bio, 300);
  if (b.avatarColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(String(b.avatarColor))) u.avatarColor = String(b.avatarColor);
  if (b.avatarEmoji !== undefined) {
    const em = clean(b.avatarEmoji, 8);
    if (em) u.avatarEmoji = em;
  }
  if (b.avatarImage !== undefined) {
    const img = b.avatarImage == null ? '' : String(b.avatarImage);
    if (img === '') {
      delete u.avatarImage;
    } else {
      if (img.length > 200000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) {
        throw new HttpError(400, 'الصورة غير صالحة. اختر صورة PNG أو JPG أو WebP أصغر من 2 ميغابايت.', 'avatar');
      }
      u.avatarImage = img;
    }
  }
  if (u.role === 'tipster' || u.role === 'admin') {
    if (b.price !== undefined) {
      const p = Number(b.price);
      if (!Number.isFinite(p) || p < 0 || p > 10000000) throw new HttpError(400, 'سعر الاشتراك غير صحيح.', 'price');
      u.price = Math.round(p);
    }
    if (b.currency !== undefined) {
      const c = clean(b.currency, 10);
      if (c) u.currency = c;
    }
    if (b.durationDays !== undefined) u.durationDays = toInt(b.durationDays, 1, 3650, 30);
    if (b.methods !== undefined) {
      if (!Array.isArray(b.methods) || b.methods.length > 8) throw new HttpError(400, 'وسائل الدفع كثيرة (الحد 8).', 'methods');
      u.methods = b.methods.map((m) => {
        const name = clean(m && m.name, 40);
        const details = clean(m && m.details, 300);
        if (!name) throw new HttpError(400, 'اكتب اسم وسيلة الدفع.', 'methods');
        const id = m && typeof m.id === 'string' && /^m_[a-f0-9]+$/.test(m.id) ? m.id : nid('m');
        return { id, name, details };
      });
    }
  }
  commit();
  return send(ctx.res, 200, { ok: true, user: meView(u) });
});

on('POST', '/api/me/become-tipster', async (ctx) => {
  const u = requireUser(ctx);
  if (u.role === 'user') {
    u.role = 'tipster';
    initTipster(u);
    commit();
  }
  return send(ctx.res, 200, { ok: true, user: meView(u) });
});

/* ---------- public: feed, tipsters, slips ---------- */
on('GET', '/api/feed', async (ctx) => {
  const qp = ctx.u.searchParams;
  const filter = ['all', 'free', 'premium'].includes(qp.get('filter')) ? qp.get('filter') : 'all';
  const sort = ['new', 'popular'].includes(qp.get('sort')) ? qp.get('sort') : 'new';
  const q = clean(qp.get('q'), 60).toLowerCase();
  const limit = toInt(qp.get('limit'), 1, 60, 60);
  const cache = buildCache(ctx.user);
  let list = db.slips.filter((s) => s.status === 'published');
  if (filter !== 'all') list = list.filter((s) => s.visibility === filter);
  if (q) {
    list = list.filter((s) => {
      const a = db.users.find((u) => u.id === s.authorId);
      return (
        String(s.title || '').toLowerCase().includes(q) ||
        (a && (String(a.displayName || '').toLowerCase().includes(q) || String(a.username || '').toLowerCase().includes(q)))
      );
    });
  }
  if (sort === 'popular') {
    list = list.slice().sort((a, b) => (cache.likeCounts.get(b.id) || 0) - (cache.likeCounts.get(a.id) || 0) || byNew(a, b));
  } else {
    list = list.slice().sort(byNew);
  }
  const published = db.slips.filter((s) => s.status === 'published');
  const pubIds = new Set(published.map((s) => s.id));
  let picks = 0;
  for (const s of published) picks += (s.picks || []).length;
  const totals = {
    slips: published.length,
    tipsters: db.users.filter((u) => !u.banned && u.role === 'tipster').length,
    picks,
    likes: db.likes.filter((l) => pubIds.has(l.slipId)).length,
  };
  return send(ctx.res, 200, { ok: true, slips: list.slice(0, limit).map((s) => slipView(s, ctx.user, cache)), total: list.length, totals });
});

on('GET', '/api/tipsters', async (ctx) => {
  const qp = ctx.u.searchParams;
  const sort = ['followers', 'winrate', 'likes', 'slips', 'new'].includes(qp.get('sort')) ? qp.get('sort') : 'followers';
  const q = clean(qp.get('q'), 60).toLowerCase();
  const limit = toInt(qp.get('limit'), 1, 60, 60);
  let list = db.users.filter((u) => !u.banned && u.role === 'tipster');
  if (q) list = list.filter((u) => u.username.includes(q) || String(u.displayName || '').toLowerCase().includes(q));
  const mapped = list.map((u) => ({
    ...userCard(u),
    stats: tipsterStats(u.id),
    isFollowing: !!(ctx.user && db.follows.some((f) => f.followerId === ctx.user.id && f.tipsterId === u.id)),
  }));
  const cmp = {
    followers: (a, b) => b.stats.followers - a.stats.followers || b.stats.likes - a.stats.likes,
    winrate: (a, b) => (b.stats.winRate ?? -1) - (a.stats.winRate ?? -1) || b.stats.settled - a.stats.settled,
    likes: (a, b) => b.stats.likes - a.stats.likes,
    slips: (a, b) => b.stats.slips - a.stats.slips,
    new: (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  }[sort];
  mapped.sort(cmp);
  return send(ctx.res, 200, { ok: true, tipsters: mapped.slice(0, limit), total: mapped.length });
});

on('GET', '/api/tipsters/:id', async (ctx) => {
  const t = findTipster(ctx.params.id);
  expireSubs();
  const viewer = ctx.user;
  const isTipster = t.role === 'tipster' || t.role === 'admin';
  const cache = buildCache(viewer);
  const slips = db.slips
    .filter((s) => s.authorId === t.id && (s.status === 'published' || (viewer && (viewer.id === t.id || viewer.role === 'admin'))))
    .sort(byNew)
    .map((s) => slipView(s, viewer, cache));
  const mySub = viewer
    ? db.subscriptions.filter((s) => s.tipsterId === t.id && s.subscriberId === viewer.id).sort(byNew)[0] || null
    : null;
  return send(ctx.res, 200, {
    ok: true,
    profile: {
      ...userCard(t),
      stats: tipsterStats(t.id),
      price: isTipster ? t.price ?? 500 : 0,
      currency: t.currency || 'دج',
      durationDays: t.durationDays || 30,
      methods: isTipster ? (t.methods || []).map((m) => ({ id: m.id, name: m.name, details: m.details || '' })) : [],
    },
    isFollowing: !!(viewer && db.follows.some((f) => f.followerId === viewer.id && f.tipsterId === t.id)),
    subscription: mySub ? subView(mySub) : null,
    slips,
  });
});

on('POST', '/api/tipsters/:id/follow', async (ctx) => {
  const u = requireUser(ctx);
  const t = findTipster(ctx.params.id);
  if (t.role !== 'tipster' && t.role !== 'admin') throw new HttpError(400, 'لا يمكن متابعة هذا الحساب.', 'follow');
  if (t.id === u.id) throw new HttpError(400, 'لا يمكنك متابعة نفسك.', 'follow');
  if (!db.follows.some((f) => f.followerId === u.id && f.tipsterId === t.id)) {
    db.follows.push({ id: nid('f'), followerId: u.id, tipsterId: t.id, createdAt: iso() });
    commit();
  }
  return send(ctx.res, 200, { ok: true, following: true, followers: db.follows.filter((f) => f.tipsterId === t.id).length });
});

on('DELETE', '/api/tipsters/:id/follow', async (ctx) => {
  const u = requireUser(ctx);
  const t = findTipster(ctx.params.id);
  db.follows = db.follows.filter((f) => !(f.followerId === u.id && f.tipsterId === t.id));
  commit();
  return send(ctx.res, 200, { ok: true, following: false, followers: db.follows.filter((f) => f.tipsterId === t.id).length });
});

on('GET', '/api/slips/:id', async (ctx) => {
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  const allowed = canViewSlip(s, ctx.user);
  if (s.status !== 'published' && !allowed) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  return send(ctx.res, 200, { ok: true, slip: slipView(s, ctx.user, buildCache(ctx.user)) });
});

on('POST', '/api/slips/:id/like', async (ctx) => {
  const u = requireUser(ctx);
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s || s.status !== 'published') throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  const existing = db.likes.find((l) => l.slipId === s.id && l.userId === u.id);
  let liked;
  if (existing) {
    db.likes = db.likes.filter((l) => l !== existing);
    liked = false;
  } else {
    db.likes.push({ id: nid('l'), slipId: s.id, userId: u.id, createdAt: iso() });
    liked = true;
  }
  commit();
  return send(ctx.res, 200, { ok: true, liked, likeCount: db.likes.filter((l) => l.slipId === s.id).length });
});

/* ---------- slips (create / edit / results / delete) ---------- */
on('POST', '/api/slips', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const b = ctx.body;
  const title = clean(b.title, 100);
  if (title.length < 3) throw new HttpError(400, 'اكتب عنواناً للورقة (3 أحرف على الأقل).', 'title');
  const note = clean(b.note, 2000);
  const visibility = b.visibility === 'premium' ? 'premium' : 'free';
  const status = b.status === 'draft' ? 'draft' : 'published';
  const picks = normalizePicks(b.picks, null);
  const now = iso();
  const slip = {
    id: nid('s'),
    authorId: u.id,
    title,
    note,
    visibility,
    status,
    picks,
    totalOdds: totalOddsOf(picks),
    createdAt: now,
    updatedAt: now,
    publishedAt: status === 'published' ? now : null,
  };
  db.slips.push(slip);
  commit();
  return send(ctx.res, 201, { ok: true, slip: slipView(slip, u) });
});

on('PUT', '/api/slips/:id', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  if (s.authorId !== u.id && u.role !== 'admin') throw new HttpError(403, 'لا يمكنك تعديل هذه الورقة.', 'forbidden');
  const b = ctx.body;
  const title = clean(b.title, 100);
  if (title.length < 3) throw new HttpError(400, 'اكتب عنواناً للورقة (3 أحرف على الأقل).', 'title');
  const picks = normalizePicks(b.picks, s.picks);
  s.title = title;
  s.note = clean(b.note, 2000);
  s.visibility = b.visibility === 'premium' ? 'premium' : 'free';
  if (b.status === 'draft' || b.status === 'published') {
    if (b.status === 'published' && s.status !== 'published') s.publishedAt = iso();
    s.status = b.status;
  }
  s.picks = picks;
  s.totalOdds = totalOddsOf(picks);
  s.updatedAt = iso();
  commit();
  return send(ctx.res, 200, { ok: true, slip: slipView(s, u) });
});

on('DELETE', '/api/slips/:id', async (ctx) => {
  const u = requireUser(ctx);
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  if (s.authorId !== u.id && u.role !== 'admin') throw new HttpError(403, 'لا يمكنك حذف هذه الورقة.', 'forbidden');
  db.likes = db.likes.filter((l) => l.slipId !== s.id);
  db.slips = db.slips.filter((x) => x.id !== s.id);
  commit();
  return send(ctx.res, 200, { ok: true });
});

on('PATCH', '/api/slips/:id/picks/:index', async (ctx) => {
  const u = requireUser(ctx);
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  if (s.authorId !== u.id && u.role !== 'admin') throw new HttpError(403, 'لا يمكنك تعديل نتائج هذه الورقة.', 'forbidden');
  const idx = Number(ctx.params.index);
  if (!Number.isInteger(idx) || idx < 0 || idx >= s.picks.length) throw new HttpError(400, 'التوقع غير موجود.', 'pick');
  const result = ctx.body.result;
  if (!['pending', 'won', 'lost', 'void'].includes(result)) throw new HttpError(400, 'نتيجة غير صحيحة.', 'result');
  s.picks[idx].result = result;
  s.updatedAt = iso();
  commit();
  return send(ctx.res, 200, { ok: true, slip: slipView(s, u) });
});

/* ---------- dashboard (tipster) ---------- */
on('GET', '/api/dashboard', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  expireSubs();
  const cache = buildCache(u);
  const slips = db.slips.filter((s) => s.authorId === u.id).sort(byNew).map((s) => slipView(s, u, cache));
  const subs = db.subscriptions.filter((s) => s.tipsterId === u.id).sort(byNew).map(subView);
  return send(ctx.res, 200, {
    ok: true,
    profile: meView(u),
    stats: tipsterStats(u.id),
    slips,
    requests: subs.filter((s) => s.rawStatus === 'pending'),
    subscribers: subs.filter((s) => s.rawStatus !== 'pending'),
    promos: db.promos.filter((p) => p.tipsterId === u.id).sort(byNew).map(promoView),
  });
});

on('PATCH', '/api/dashboard/requests/:id', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const s = db.subscriptions.find((x) => x.id === ctx.params.id);
  if (!s || s.tipsterId !== u.id) throw new HttpError(404, 'الطلب غير موجود.', 'not_found');
  if (s.status !== 'pending') throw new HttpError(400, 'تمت معالجة هذا الطلب من قبل.', 'done');
  const action = ctx.body.action;
  const now = Date.now();
  if (action === 'approve') {
    const days = toInt(ctx.body.days ?? s.days ?? u.durationDays ?? 30, 1, 3650, 30);
    s.status = 'active';
    s.days = days;
    s.startAt = iso(now);
    s.endAt = iso(now + days * DAY);
    s.approvedAt = iso(now);
  } else if (action === 'reject') {
    s.status = 'rejected';
    s.rejectedAt = iso(now);
  } else {
    throw new HttpError(400, 'إجراء غير صحيح.', 'action');
  }
  commit();
  return send(ctx.res, 200, { ok: true, subscription: subView(s) });
});

on('POST', '/api/dashboard/promos', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const b = ctx.body;
  const days = toInt(b.days, 1, 3650, 30);
  const maxUses = toInt(b.maxUses, 0, 100000, 0);
  let code = clean(b.code, 24).toUpperCase();
  if (code) {
    if (!/^[A-Z0-9_-]{4,24}$/.test(code)) throw new HttpError(400, 'الكود المخصص: 4-24 حرفاً إنجليزياً أو أرقاماً أو _ أو - فقط.', 'code');
    if (db.promos.some((p) => p.code === code)) throw new HttpError(409, 'هذا الكود مستعمل. اختر كوداً آخر.', 'code_taken');
  } else {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
      code = '';
      for (let i = 0; i < 8; i++) code += alphabet[crypto.randomInt(0, alphabet.length)];
    } while (db.promos.some((p) => p.code === code));
  }
  const promo = { id: nid('pr'), tipsterId: u.id, code, days, maxUses, usedCount: 0, usedBy: [], active: true, createdAt: iso() };
  db.promos.push(promo);
  commit();
  return send(ctx.res, 201, { ok: true, promo: promoView(promo) });
});

on('PATCH', '/api/dashboard/promos/:id', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const p = db.promos.find((x) => x.id === ctx.params.id);
  if (!p || p.tipsterId !== u.id) throw new HttpError(404, 'الكود غير موجود.', 'not_found');
  if (ctx.body.active !== undefined) p.active = !!ctx.body.active;
  commit();
  return send(ctx.res, 200, { ok: true, promo: promoView(p) });
});

on('DELETE', '/api/dashboard/promos/:id', async (ctx) => {
  const u = requireUser(ctx, ['tipster', 'admin']);
  const p = db.promos.find((x) => x.id === ctx.params.id);
  if (!p || p.tipsterId !== u.id) throw new HttpError(404, 'الكود غير موجود.', 'not_found');
  db.promos = db.promos.filter((x) => x.id !== p.id);
  commit();
  return send(ctx.res, 200, { ok: true });
});

/* ---------- subscribe (per-tipster only) ---------- */
on('POST', '/api/tipsters/:id/subscribe/promo', async (ctx) => {
  const u = requireUser(ctx);
  const t = findTipster(ctx.params.id);
  if (t.role !== 'tipster' && t.role !== 'admin') throw new HttpError(400, 'هذا الحساب لا يقبل الاشتراكات.', 'sub');
  if (t.id === u.id) throw new HttpError(400, 'لا يمكنك الاشتراك في حسابك.', 'sub');
  const code = clean(ctx.body.code, 24).toUpperCase();
  if (!code) throw new HttpError(400, 'اكتب كود البرومو.', 'code');
  const promo = db.promos.find((p) => p.code === code && p.tipsterId === t.id);
  if (!promo) throw new HttpError(400, 'كود البرومو غير صحيح أو لا يخص هذا المتوقع.', 'code');
  if (!promo.active) throw new HttpError(400, 'هذا الكود موقوف حالياً.', 'code');
  if (promo.maxUses > 0 && (promo.usedCount || 0) >= promo.maxUses) throw new HttpError(400, 'انتهت مرات استعمال هذا الكود.', 'code');
  if ((promo.usedBy || []).includes(u.id)) throw new HttpError(400, 'استعملت هذا الكود من قبل.', 'code');
  expireSubs();
  const now = Date.now();
  let sub = findActiveSub(u.id, t.id);
  if (sub) {
    const base = Math.max(new Date(sub.endAt).getTime(), now);
    sub.endAt = iso(base + promo.days * DAY);
    sub.days = (sub.days || 0) + promo.days;
    sub.updatedAt = iso(now);
  } else {
    sub = {
      id: nid('sub'),
      tipsterId: t.id,
      subscriberId: u.id,
      via: 'promo',
      status: 'active',
      promoCode: code,
      days: promo.days,
      startAt: iso(now),
      endAt: iso(now + promo.days * DAY),
      createdAt: iso(now),
    };
    db.subscriptions.push(sub);
  }
  promo.usedCount = (promo.usedCount || 0) + 1;
  promo.usedBy = [...(promo.usedBy || []), u.id];
  commit();
  return send(ctx.res, 200, { ok: true, subscription: subView(sub) });
});

on('POST', '/api/tipsters/:id/subscribe/manual', async (ctx) => {
  const u = requireUser(ctx);
  const t = findTipster(ctx.params.id);
  if (t.role !== 'tipster' && t.role !== 'admin') throw new HttpError(400, 'هذا الحساب لا يقبل الاشتراكات.', 'sub');
  if (t.id === u.id) throw new HttpError(400, 'لا يمكنك الاشتراك في حسابك.', 'sub');
  expireSubs();
  if (findActiveSub(u.id, t.id)) throw new HttpError(400, 'لديك اشتراك فعّال عند هذا المتوقع.', 'sub');
  const methods = t.methods || [];
  if (!methods.length) throw new HttpError(400, 'لم يضف المتوقع وسائل دفع بعد. استعمل كود البرومو أو تواصل معه.', 'methods');
  const method = methods.find((m) => m.id === ctx.body.methodId);
  if (!method) throw new HttpError(400, 'اختر وسيلة الدفع.', 'method');
  const reference = clean(ctx.body.reference, 120);
  if (reference.length < 2) throw new HttpError(400, 'اكتب مرجع العملية (رقم العملية أو الاسم).', 'reference');
  const note = clean(ctx.body.note, 300);
  if (db.subscriptions.some((s) => s.subscriberId === u.id && s.tipsterId === t.id && s.status === 'pending')) {
    throw new HttpError(400, 'لديك طلب قيد المراجعة عند هذا المتوقع.', 'pending');
  }
  const now = iso();
  const sub = {
    id: nid('sub'),
    tipsterId: t.id,
    subscriberId: u.id,
    via: 'manual',
    status: 'pending',
    methodId: method.id,
    methodName: method.name,
    reference,
    note,
    days: t.durationDays || 30,
    createdAt: now,
  };
  db.subscriptions.push(sub);
  commit();
  return send(ctx.res, 201, { ok: true, message: 'أُرسل طلبك إلى المتوقع. سيُفتح الاشتراك بعد موافقته.', subscription: subView(sub) });
});

/* ---------- admin (sees everything) ---------- */
on('GET', '/api/admin/overview', async (ctx) => {
  requireUser(ctx, ['admin']);
  expireSubs();
  const cache = buildCache();
  const users = db.users.map((u) => ({ ...userCard(u), role: u.role, banned: !!u.banned, stats: tipsterStats(u.id) }));
  const slips = db.slips.slice().sort(byNew).map((s) => {
    const a = db.users.find((x) => x.id === s.authorId);
    return {
      id: s.id,
      title: s.title,
      visibility: s.visibility,
      status: s.status,
      pickCount: (s.picks || []).length,
      totalOdds: s.totalOdds,
      likeCount: cache.likeCounts.get(s.id) || 0,
      authorId: s.authorId,
      authorName: a ? a.displayName : '—',
      createdAt: s.createdAt,
    };
  });
  const subscriptions = db.subscriptions
    .slice()
    .sort(byNew)
    .map((s) => ({ ...subView(s), tipsterName: (db.users.find((u) => u.id === s.tipsterId) || {}).displayName || '—' }));
  const promos = db.promos
    .slice()
    .sort(byNew)
    .map((p) => ({ ...promoView(p), tipsterName: (db.users.find((u) => u.id === p.tipsterId) || {}).displayName || '—' }));
  const totals = {
    users: db.users.length,
    tipsters: db.users.filter((u) => u.role === 'tipster').length,
    slips: db.slips.length,
    published: db.slips.filter((s) => s.status === 'published').length,
    premium: db.slips.filter((s) => s.visibility === 'premium').length,
    likes: db.likes.length,
    follows: db.follows.length,
    activeSubs: db.subscriptions.filter(subActive).length,
    pendingRequests: db.subscriptions.filter((s) => s.status === 'pending').length,
    promos: db.promos.length,
  };
  return send(ctx.res, 200, { ok: true, users, slips, subscriptions, promos, totals });
});

on('PATCH', '/api/admin/users/:id', async (ctx) => {
  const admin = requireUser(ctx, ['admin']);
  const u = db.users.find((x) => x.id === ctx.params.id);
  if (!u) throw new HttpError(404, 'المستخدم غير موجود.', 'not_found');
  const b = ctx.body;
  if (b.role !== undefined) {
    if (!['user', 'tipster', 'admin'].includes(b.role)) throw new HttpError(400, 'دور غير صحيح.', 'role');
    if (u.id === admin.id && b.role !== 'admin') throw new HttpError(400, 'لا يمكنك تغيير دور حسابك.', 'self');
    if (u.role === 'admin' && b.role !== 'admin' && db.users.filter((x) => x.role === 'admin').length <= 1) {
      throw new HttpError(400, 'يجب أن يبقى مشرف واحد على الأقل.', 'last_admin');
    }
    u.role = b.role;
    if (b.role === 'tipster') initTipster(u);
  }
  if (b.banned !== undefined) {
    if (u.id === admin.id) throw new HttpError(400, 'لا يمكنك حظر حسابك.', 'self');
    u.banned = !!b.banned;
  }
  commit();
  return send(ctx.res, 200, { ok: true, user: { ...userCard(u), role: u.role, banned: !!u.banned, stats: tipsterStats(u.id) } });
});

on('DELETE', '/api/admin/users/:id', async (ctx) => {
  const admin = requireUser(ctx, ['admin']);
  const target = db.users.find((x) => x.id === ctx.params.id);
  if (!target) throw new HttpError(404, 'المستخدم غير موجود.', 'not_found');
  if (target.id === admin.id) throw new HttpError(400, 'لا يمكنك حذف حسابك.', 'self');
  if (target.role === 'admin' && db.users.filter((x) => x.role === 'admin').length <= 1) {
    throw new HttpError(400, 'لا يمكن حذف المشرف الأخير.', 'last_admin');
  }
  const slipIds = new Set(db.slips.filter((s) => s.authorId === target.id).map((s) => s.id));
  db.likes = db.likes.filter((l) => l.userId !== target.id && !slipIds.has(l.slipId));
  db.follows = db.follows.filter((f) => f.followerId !== target.id && f.tipsterId !== target.id);
  db.subscriptions = db.subscriptions.filter((s) => s.subscriberId !== target.id && s.tipsterId !== target.id);
  db.promos = db.promos.filter((p) => p.tipsterId !== target.id);
  db.slips = db.slips.filter((s) => s.authorId !== target.id);
  db.users = db.users.filter((x) => x.id !== target.id);
  commit();
  return send(ctx.res, 200, { ok: true });
});

on('DELETE', '/api/admin/slips/:id', async (ctx) => {
  requireUser(ctx, ['admin']);
  const s = db.slips.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الورقة غير موجودة.', 'not_found');
  db.likes = db.likes.filter((l) => l.slipId !== s.id);
  db.slips = db.slips.filter((x) => x.id !== s.id);
  commit();
  return send(ctx.res, 200, { ok: true });
});

on('PATCH', '/api/admin/subscriptions/:id', async (ctx) => {
  requireUser(ctx, ['admin']);
  const s = db.subscriptions.find((x) => x.id === ctx.params.id);
  if (!s) throw new HttpError(404, 'الاشتراك غير موجود.', 'not_found');
  const b = ctx.body;
  const now = Date.now();
  if (b.status !== undefined) {
    const allowed = ['pending', 'active', 'rejected', 'expired', 'cancelled'];
    if (!allowed.includes(b.status)) throw new HttpError(400, 'حالة غير صحيحة.', 'status');
    s.status = b.status;
    if (s.status === 'active') {
      s.startAt = s.startAt || iso(now);
      if (!s.endAt || new Date(s.endAt).getTime() <= now) {
        const days = b.days != null ? toInt(b.days, 1, 3650, s.days || 30) : s.days || 30;
        s.endAt = iso(now + days * DAY);
      }
    }
  } else if (b.days != null) {
    const days = toInt(b.days, 1, 3650, 30);
    const base = s.status === 'active' && s.endAt && new Date(s.endAt).getTime() > now ? new Date(s.endAt).getTime() : now;
    s.status = 'active';
    s.startAt = s.startAt || iso(now);
    s.endAt = iso(base + days * DAY);
    s.days = days;
  }
  s.updatedAt = iso(now);
  commit();
  return send(ctx.res, 200, { ok: true, subscription: subView(s) });
});

on('DELETE', '/api/admin/promos/:id', async (ctx) => {
  requireUser(ctx, ['admin']);
  const p = db.promos.find((x) => x.id === ctx.params.id);
  if (!p) throw new HttpError(404, 'الكود غير موجود.', 'not_found');
  db.promos = db.promos.filter((x) => x.id !== p.id);
  commit();
  return send(ctx.res, 200, { ok: true });
});

/* ---------- health ---------- */
on('GET', '/api/health', async (ctx) => {
  return send(ctx.res, 200, {
    ok: true,
    supabase: !!(SUPABASE_URL && SUPABASE_KEY),
    users: db.users.length,
    time: iso(),
  });
});

/* ---------- static files ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

async function serveStatic(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Method Not Allowed');
  }
  let p;
  try {
    p = decodeURIComponent(u.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  const rel = path.relative(PUBLIC_DIR, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some((seg) => seg.startsWith('.'))) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  let s = null;
  try {
    s = await stat(file);
  } catch {
    s = null;
  }
  if (!s || s.isDirectory()) {
    const idx = path.join(PUBLIC_DIR, 'index.html');
    let si;
    try {
      si = await stat(idx);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404');
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': si.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(idx).pipe(res);
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': s.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

/* ---------- HTTP server ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname.startsWith('/api/')) {
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.regex.exec(u.pathname);
        if (!m) continue;
        const params = {};
        r.keys.forEach((k, i) => {
          try {
            params[k] = decodeURIComponent(m[i + 1]);
          } catch {
            params[k] = m[i + 1];
          }
        });
        let body = {};
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) body = await readBody(req);
        const ctx = { req, res, u, params, body, user: currentUser(req) };
        return await r.handler(ctx);
      }
      return send(res, 404, { ok: false, error: 'المسار غير موجود.', code: 'not_found' });
    }
    return await serveStatic(req, res, u);
  } catch (e) {
    if (res.headersSent) {
      try {
        res.end();
      } catch {}
      return;
    }
    if (e instanceof HttpError) {
      return send(res, e.status, { ok: false, error: e.message, code: e.code });
    }
    console.error('[error]', e);
    return send(res, 500, { ok: false, error: 'حدث خطأ في الخادم. حاول مرة أخرى.', code: 'server' });
  }
});

async function main() {
  await loadStore();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[tipsters] listening on http://0.0.0.0:${PORT}`);
  });
}

async function shutdown() {
  try {
    saveLocal();
    if (remoteTimer) clearTimeout(remoteTimer);
    if (SUPABASE_URL && SUPABASE_KEY) await saveRemote();
  } catch {}
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((e) => {
  console.error('[fatal]', e);
  process.exit(1);
});


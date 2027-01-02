// KORA TIPS — static site server + AI bet generator proxy.
// Run: node server.mjs   (PORT default 3000)
// AI key is read from env AI_API_KEY or the file /tmp/ai-key (never stored in site files).
// Optional: AI_BASE_URL (any OpenAI-compatible endpoint), AI_MODEL.
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Optional: load a .env file placed next to this script (never committed). Existing env vars take precedence.
try {
  const envRaw = readFileSync(path.join(ROOT, '.env'), 'utf8');
  for (const line of envRaw.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    const key = m[1], rawVal = m[2].trim();
    if (process.env[key] !== undefined) continue;
    process.env[key] = rawVal.replace(/^['"]|['"]$/g, '');
  }
} catch {}
const PORT = Number(process.env.PORT) || 3000;

const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const AI_MODEL = process.env.AI_MODEL || 'openai/gpt-oss-120b';
// Supabase (admin overrides backend). Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in env.
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '';
const ADMIN_PASS_DEFAULT = 'admin123';
// Daily limit of real AI analyses per visitor, per calendar day in Riyadh time (UTC+3).
const AI_DAILY_LIMIT = (() => { const n = Math.floor(Number(process.env.AI_DAILY_LIMIT)); return Number.isFinite(n) && n > 0 ? n : 5; })();
const RIYADH_MS = 3 * 3600 * 1000;
const riyadhDay = (now) => new Date(now + RIYADH_MS).toISOString().slice(0, 10);
const nextReset = (now) => { const d = new Date(now + RIYADH_MS); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - RIYADH_MS; };

// One or more keys: env AI_API_KEYS / AI_API_KEY (comma or space separated) and/or the file /tmp/ai-key (one key per line).
function aiKeys() {
  const out = [];
  const add = (s) => String(s || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean).forEach((k) => { if (!out.includes(k)) out.push(k); });
  add(process.env.AI_API_KEYS);
  add(process.env.AI_API_KEY);
  try { add(readFileSync('/tmp/ai-key', 'utf8')); } catch {}
  return out;
}

/* ---------- data ---------- */
const readJson = (rel, fallback) => { try { return JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8')); } catch { return fallback; } };
function loadKT() {
  try {
    const s = readFileSync(path.join(ROOT, 'assets/data.js'), 'utf8');
    return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
  } catch { return { matches: [] }; }
}

const pad2 = (n) => String(n).padStart(2, '0');
const riyadh = (iso) => {
  const t = Date.parse(iso); if (!isFinite(t)) return '';
  const d = new Date(t + 3 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
};
const pc = (x) => (x == null || !isFinite(Number(x)) ? '—' : (Math.round(Number(x) * 1000) / 10) + '%');
const v = (x) => (x === null || x === undefined || x === '' ? '—' : String(x));
const clean = (s, max) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

const TIP_AR = (m) => ({
  H: 'فوز ' + m.h.name, D: 'تعادل', A: 'فوز ' + m.a.name,
  '1X': m.h.name + ' أو تعادل', X2: m.a.name + ' أو تعادل', '12': 'لا تعادل',
  O25: 'أكثر من 2.5 هدف', U25: 'أقل من 2.5 هدف', BTTS: 'الفريقان يسجلان: نعم', BTTSN: 'الفريقان يسجلان: لا',
}[(m.tip && m.tip.code) || ''] || '');

function teamBlock(title, t) {
  const l = (t && t.league) || {}, l5 = (t && t.last_5) || {};
  const fx = l.fixtures || {}, gl = l.goals || {};
  const out = [`#### ${title}`];
  if (!l.form && !fx.played) { out.push('- لا تتوفر إحصائيات دوري لهذا الفريق.'); return out; }
  out.push(`- سجل الدوري: ${v(fx.played && fx.played.total)} مباراة — ${v(fx.wins && fx.wins.total)} فوز، ${v(fx.draws && fx.draws.total)} تعادل، ${v(fx.loses && fx.loses.total)} خسارة`);
  out.push(`- على أرضه: ${v(fx.played && fx.played.home)} مباراة (${v(fx.wins && fx.wins.home)}-${v(fx.draws && fx.draws.home)}-${v(fx.loses && fx.loses.home)}) | خارج أرضه: ${v(fx.played && fx.played.away)} مباراة (${v(fx.wins && fx.wins.away)}-${v(fx.draws && fx.draws.away)}-${v(fx.loses && fx.loses.away)})`);
  out.push(`- أهداف سجلها: ${v(gl.for && gl.for.total && gl.for.total.total)} (${v(gl.for && gl.for.average && gl.for.average.total)}/مباراة) — على أرضه ${v(gl.for && gl.for.total && gl.for.total.home)} (${v(gl.for && gl.for.average && gl.for.average.home)}/مباراة)، خارج أرضه ${v(gl.for && gl.for.total && gl.for.total.away)} (${v(gl.for && gl.for.average && gl.for.average.away)}/مباراة)`);
  out.push(`- أهداف استقبلها: ${v(gl.against && gl.against.total && gl.against.total.total)} (${v(gl.against && gl.against.average && gl.against.average.total)}/مباراة) — على أرضه ${v(gl.against && gl.against.total && gl.against.total.home)} (${v(gl.against && gl.against.average && gl.against.average.home)}/مباراة)، خارج أرضه ${v(gl.against && gl.against.total && gl.against.total.away)} (${v(gl.against && gl.against.average && gl.against.average.away)}/مباراة)`);
  out.push(`- شباك نظيفة: ${v(l.clean_sheet && l.clean_sheet.total)} | فشل في التسجيل: ${v(l.failed_to_score && l.failed_to_score.total)}`);
  const fo = gl.for && gl.for.under_over && gl.for.under_over['2.5'];
  const ao = gl.against && gl.against.under_over && gl.against.under_over['2.5'];
  if (fo) out.push(`- سجّل أكثر من 2.5 هدف في ${v(fo.over)} من ${fo.over + fo.under} مباراة | استقبل هدفين فأكثر في ${v(ao && ao.over)} من ${ao ? ao.over + ao.under : '—'} مباراة`);
  if (l5.played) out.push(`- آخر 5 مباريات: تقييم الحالة ${v(l5.form)}، الهجوم ${v(l5.att)}، الدفاع ${v(l5.def)} | معدل الأهداف له ${v(l5.goals && l5.goals.for && l5.goals.for.average)} وعليه ${v(l5.goals && l5.goals.against && l5.goals.against.average)}`);
  const form = String(l.form || '').slice(-12);
  if (form) out.push(`- سلسلة النتائج الأخيرة (الأقدم ← الأحدث؛ W فوز، D تعادل، L خسارة): ${form}`);
  return out;
}

const formPoints = (form) => { const s = String(form || '').replace(/[^WDL]/g, '').slice(-6); let pts = 0, n = 0; for (const ch of s) { n++; if (ch === 'W') pts += 3; else if (ch === 'D') pts += 1; } return n ? { pts, n, of: n * 3 } : null; };

// Builds the pre-match dossier only. Final score / result fields are never included.
function buildDossier(id) {
  const fixtures = readJson('data/fixtures.json', []);
  const preds = readJson('data/predictions.json', {});
  const injs = readJson('data/injuries.json', {});
  const kt = loadKT();
  const m = (kt.matches || []).find((x) => String(x.id) === String(id));
  const f = fixtures.find((x) => String(x.fixture && x.fixture.id) === String(id));
  if (!m || !f) return null;
  const p = preds[String(id)] || null;
  const h = m.h.name, a = m.a.name, lg = f.league || {};
  const L = [];
  L.push('### المباراة');
  L.push(`- ${h} (المضيف) ضد ${a} (الضيف)`);
  L.push(`- البطولة: ${lg.name || m.lg.name}${lg.country ? ' — ' + lg.country : ''}${lg.round ? ' — ' + String(lg.round).replace('Regular Season', 'الدوري') : ''}`);
  L.push(`- الموعد (بتوقيت السعودية): ${riyadh(f.fixture.date)}`);
  if (f.fixture.venue && f.fixture.venue.name) L.push(`- الملعب: ${f.fixture.venue.name}${f.fixture.venue.city ? '، ' + f.fixture.venue.city : ''}`);
  L.push('');

  const pr = m.p || {};
  L.push('### تقديرات النموذج الإحصائي (KORA) — محسوبة من بيانات ما قبل المباراة');
  L.push(`- نتيجة المباراة: فوز ${h} ${pc(pr.h)} | تعادل ${pc(pr.d)} | فوز ${a} ${pc(pr.a)}`);
  L.push(`- فرصة مزدوجة: ${h} أو تعادل ${pc(pr.dc1x)} | ${a} أو تعادل ${pc(pr.dcx2)} | لا تعادل ${pc(pr.dc12)}`);
  L.push(`- الأهداف: أكثر من 2.5 ${pc(pr.o25)} | أقل من 2.5 ${pc(pr.u25)}`);
  L.push(`- الفريقان يسجلان: نعم ${pc(pr.btts)} | لا ${pc(pr.bttsNo)}`);
  if (m.score) L.push(`- النتيجة الأكثر احتمالاً عند النموذج: ${String(m.score).replace('-', ' - ')}`);
  if (TIP_AR(m)) L.push(`- أفضل اختيار للنموذج: ${TIP_AR(m)} (ثقة ${v(m.tip && m.tip.conf)} من 10)`);
  L.push('');

  if (p) {
    L.push('### أرقام الفريقين');
    L.push(...teamBlock(h + ' (المضيف)', p.teams && p.teams.home));
    L.push(...teamBlock(a + ' (الضيف)', p.teams && p.teams.away));
    L.push('');
    const cmp = p.comparison || {};
    const c = (k) => (cmp[k] ? `${cmp[k].home || '—'} : ${cmp[k].away || '—'}` : null);
    const rows = [['الحالة', c('form')], ['الهجوم', c('att')], ['الدفاع', c('def')], ['الأهداف', c('goals')], ['المواجهات', c('h2h')]].filter((x) => x[1]);
    if (rows.length) {
      L.push('### مقارنة مزوّد البيانات (نسبة ' + h + ' : ' + a + ')');
      L.push('- ' + rows.map((x) => `${x[0]} ${x[1]}`).join(' | '));
      L.push('');
    }
  }

  const cutoff = Date.parse(f.fixture.date);
  const h2h = ((p && p.h2h) || []).filter((x) => x && x.fixture && x.fixture.date && Date.parse(x.fixture.date) < cutoff).slice(0, 6);
  L.push('### مواجهات مباشرة سابقة (قبل هذه المباراة)');
  if (h2h.length) {
    for (const x of h2h) {
      const hn = (x.teams && x.teams.home && x.teams.home.name) || '؟';
      const an = (x.teams && x.teams.away && x.teams.away.name) || '؟';
      L.push(`- ${String(x.fixture.date).slice(0, 10)}: ${hn} ${v(x.goals && x.goals.home)} - ${v(x.goals && x.goals.away)} ${an}${x.league && x.league.name ? ' (' + x.league.name + ')' : ''}`);
    }
  } else L.push('- لا توجد مواجهات سابقة محفوظة.');
  L.push('');

  const inj = injs[String(id)] || [];
  const iH = inj.filter((x) => x && x.team && x.team.id === m.h.id).slice(0, 14);
  const iA = inj.filter((x) => x && x.team && x.team.id === m.a.id).slice(0, 14);
  const fmtInj = (arr) => (arr.length ? arr.map((x) => `${(x.player && x.player.name) || 'لاعب'}${x.player && x.player.reason ? ' (' + x.player.reason + ')' : ''}`).join('، ') : 'لا توجد إصابات أو غيابات معلنة');
  L.push('### الغيابات والإصابات المعلنة');
  L.push(`- ${h}: ${fmtInj(iH)}`);
  L.push(`- ${a}: ${fmtInj(iA)}`);
  L.push('');

  // Computed research indicators (derived from the same pre-match data, no new sources).
  L.push('### مؤشرات محسوبة إضافية للبحث المعمق');
  if (p) {
    const sideLine = (title, t, home) => {
      const l = (t && t.league) || {}, fx = l.fixtures || {}, gl = l.goals || {};
      const played = Number(fx.played && fx.played.total) || 0;
      if (!played) return null;
      const wins = Number(fx.wins && fx.wins.total) || 0, draws = Number(fx.draws && fx.draws.total) || 0;
      const gf = Number(gl.for && gl.for.total && gl.for.total.total) || 0, ga = Number(gl.against && gl.against.total && gl.against.total.total) || 0;
      const ppg = ((wins * 3 + draws) / played).toFixed(2);
      const key = home ? 'home' : 'away';
      const pk = Number(fx.played && fx.played[key]) || 0, wk = Number(fx.wins && fx.wins[key]) || 0;
      const wrate = pk ? Math.round((wk / pk) * 100) + '%' : '—';
      const fp = formPoints(l.form);
      return `- ${title}: ${ppg} نقطة/مباراة | نسبة الفوز ${home ? 'على أرضه' : 'خارج أرضه'} ${wrate} | فارق الأهداف ${gf - ga >= 0 ? '+' : ''}${gf - ga} | ${fp ? `آخر ${fp.n} مباريات: ${fp.pts} من ${fp.of} نقطة` : 'لا يوجد سجل حالة'}`;
    };
    const s1 = sideLine(h + ' (المضيف)', p.teams && p.teams.home, true);
    const s2 = sideLine(a + ' (الضيف)', p.teams && p.teams.away, false);
    if (s1) L.push(s1);
    if (s2) L.push(s2);
  }
  if (h2h.length) {
    let hw = 0, dr = 0, aw = 0, glt = 0, bttsN = 0, o25N = 0, n = 0;
    for (const x of h2h) {
      const gh = Number(x.goals && x.goals.home), ga = Number(x.goals && x.goals.away);
      if (!isFinite(gh) || !isFinite(ga)) continue;
      n++;
      const curHomeIsHome = String((x.teams && x.teams.home && x.teams.home.name) || '') === h;
      const fh = curHomeIsHome ? gh : ga, fa = curHomeIsHome ? ga : gh;
      if (fh > fa) hw++; else if (fh === fa) dr++; else aw++;
      glt += gh + ga; if (gh > 0 && ga > 0) bttsN++; if (gh + ga > 2.5) o25N++;
    }
    if (n) L.push(`- المواجهات المباشرة المحفوظة (${n} مباراة): ${h} فاز ${hw}، تعادل ${dr}، ${a} فاز ${aw} | متوسط الأهداف ${(glt / n).toFixed(2)} | الفريقان يسجلان ${Math.round((bttsN / n) * 100)}% | أكثر من 2.5 هدف ${Math.round((o25N / n) * 100)}%`);
  }
  L.push(`- إجمالي الغيابات المعلنة: ${h} ${iH.length} لاعب | ${a} ${iA.length} لاعب${iH.length + iA.length === 0 ? ' (لا تتوفر قائمة غيابات موثوقة لهذه المباراة بعد، خفّض الثقة قليلاً)' : ''}`);
  L.push('');
  L.push('حلل هذه المباراة ببحث معمق الآن وأعد الرهانات بالصيغة المطلوبة.');
  return L.join('\n');
}

const SYSTEM_PROMPT = `أنت محلل رهانات كرة قدم محترف. تحلل مباراة واحدة اعتماداً على بيانات ما قبل المباراة فقط، ثم تقترح رهانات مدروسة بعمق.
قواعد إلزامية:
1. استخدم البيانات المعطاة فقط. لا تخترع أرقاماً أو إحصائيات أو أسماء لاعبين أو أخباراً غير موجودة. إذا كانت بيانات فريق ناقصة فخذ ذلك في الحسبان وخفّض الثقة.
2. كل البيانات قبل المباراة. لا تعرف النتيجة النهائية ولا تحاول استنتاجها من أي شيء آخر.
3. اتبع بحثاً معمقاً قبل أي اختيار: (أ) قارن أرقام الفريقين الهجومية والدفاعية ومعدلات الأهداف على أرضه وخارج أرضه، (ب) افحص الحالة الأخيرة ونقاط آخر المباريات، (ج) راجع المواجهات المباشرة السابقة وأرقامها المجمّعة، (د) وازن الغيابات والإصابات المعلنة، (هـ) قارن كل ذلك بتقديرات النموذج الإحصائي وابحث عن التناقضات بينها؛ عند تناقض الإشارات خفّض درجة الثقة واذكر سبب الخفض في الملخص أو في العوامل الرئيسية. ابحث عن الرهانات الأكثر منطقية: احتمال جيد مع سعر عادل معقول، وتجنّب الرهانات شديدة الخطورة بلا مبرر. اذكر في الأسباب أرقاماً محددة من البيانات.
4. الأسواق المسموحة فقط: نتيجة المباراة (فوز فريق أو تعادل)، الفرصة المزدوجة (فوز فريق أو تعادل / لا تعادل)، مجموع الأهداف (أكثر أو أقل من 1.5 أو 2.5 أو 3.5)، الفريقان يسجلان (نعم/لا)، أهداف فريق معيّن (يسجل / لا يسجل / هدفين فأكثر)، الشوط الأول (أكثر أو أقل من 0.5 أو 1.5 هدف).
5. أعطِ من 4 إلى 6 رهانات مرتبة من الأقوى إلى الأضعف. نوّع درجات الثقة (من 4 إلى 9) ولا تجعلها كلها عالية.
6. odds هو السعر العادل التقريبي للرهان (1 ÷ الاحتمال الذي تقدره أنت) بين 1.05 و 12.
7. stake هو حجم الرهان بوحدات من 1 إلى 3 بحسب الثقة.
8. reason سبب محدد بالعربية (جملة إلى جملتين) يذكر أرقاماً من البيانات المعطاة (مثال: معدل الأهداف، سجل الأرض، غيابات، نتيجة المواجهات السابقة)، ويجب أن يؤيد الاختيار (pick) ولا يناقضه أبداً:
   - إذا كان الاختيار «لا» أو «أقل من» أو «عدم تسجيل» أو فوز فريق معيّن: اذكر الأسباب التي تدعم هذا الاختيار (ضعف الهجوم، قلة الأهداف، قوة الدفاع، أرقام لا تدعم التسجيل). لا تكتب «احتمال عدم التسجيل منخفض» ولا «فرص التسجيل عالية» ولا «الفريق يسجل بانتظام».
   - إذا كان الاختيار «نعم» أو «أكثر من»: اذكر الأسباب التي تدعم التسجيل وارتفاع الأهداف.
   - لا تكتب أبداً أن احتمال الاختيار نفسه منخفض أو أن احتمال عكسه مرتفع. اجعل كل جملة في السبب في صف الاختيار.
   - مثال صحيح: market «الفريقان يسجلان»، pick «لا»، reason «الجبلين سجل 0.6 هدف فقط في المتوسط واستقبل 0.9 هدف/مباراة، مما يقلل فرص تسجيل الفريقين معاً».
   - مثال خاطئ ممنوع: pick «لا» مع reason «احتمال عدم تسجيل كلا الفريقين منخفض» أو «الفريق يسجل في معظم المباريات».
9. اكتب كل النصوص بالعربية الفصحى المبسطة فقط، بما فيها اسم السوق والاختيار. استخدم أسماء الأسواق بالعربية كما في القائمة (مثال: نتيجة المباراة، الفرصة المزدوجة، مجموع الأهداف، الفريقان يسجلان)، واكتب اسم الفريق كما ورد في البيانات (المضيف أو الضيف). ممنوع أي كلمة إنجليزية في market أو pick.
10. راجع كل رهان قبل إرسال الرد: هل جملة السبب تؤيد الاختيار (pick) بالكامل؟ إذا وجدت أي جملة تناقض الاختيار أو تشير إلى عكس المطلوب فأعد كتابة السبب. عدد كلمات reason بين 8 و 40 كلمة.
أعد JSON فقط دون أي نص إضافي بهذا الشكل:
{"summary":"ملخص من 2-3 جمل عن المباراة","predicted_score":"2-1","risk_level":"منخفض أو متوسط أو مرتفع","key_factors":["عامل 1","عامل 2","عامل 3"],"bets":[{"market":"نتيجة المباراة","pick":"فوز المضيف","odds":1.75,"confidence":7.5,"stake":2,"reason":"سبب الاختيار"}]}`;

/* ---------- AI call ---------- */
function parseAIJson(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i === -1 || j === -1) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; }
}

const RISK = ['منخفض', 'متوسط', 'مرتفع'];
function normalizeAI(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.bets) ? raw.data : raw;
  const bets = (Array.isArray(data.bets) ? data.bets : []).map((b) => {
    if (!b || typeof b !== 'object') return null;
    const pick = clean(b.pick, 90);
    if (!pick) return null;
    const odds = Number(b.odds), conf = Number(b.confidence), stake = Number(b.stake);
    return {
      market: clean(b.market, 70) || 'سوق',
      pick,
      odds: isFinite(odds) && odds > 0 ? Math.min(50, Math.max(1.01, Math.round(odds * 100) / 100)) : 0,
      confidence: isFinite(conf) ? Math.min(10, Math.max(1, Math.round(conf * 10) / 10)) : 5,
      stake: isFinite(stake) ? Math.min(3, Math.max(1, Math.round(stake))) : 1,
      reason: clean(b.reason, 420),
    };
  }).filter(Boolean).slice(0, 8);
  if (!bets.length) return null;
  let score = clean(data.predicted_score ?? data.score, 12).replace(/\s+/g, '').replace(':', '-');
  if (!/^\d+-\d+$/.test(score)) score = '';
  const riskIn = clean(data.risk_level ?? data.risk, 20);
  const keyFactors = (Array.isArray(data.key_factors) ? data.key_factors : []).map((x) => clean(x, 200)).filter(Boolean).slice(0, 5);
  return {
    summary: clean(data.summary, 900),
    predicted_score: score,
    risk_level: RISK.find((r) => riskIn.includes(r)) || 'متوسط',
    key_factors: keyFactors,
    bets,
  };
}

// Rotation state across keys: last key that worked + per-key cooldown after a limit/auth error.
let keyCursor = 0;
const keyCooldown = new Map(); // key -> timestamp (ms) until which the key should be skipped
function retryWaitMs(text, def = 60000) {
  const m = /try again in ([\d.]+)\s*(ms|s)?/i.exec(text || '');
  if (!m) return def;
  const n = Number(m[1]);
  if (!isFinite(n)) return def;
  const ms = (m[2] || 's').toLowerCase() === 'ms' ? n : n * 1000;
  return Math.min(120000, Math.max(1000, Math.ceil(ms) + 500));
}

async function callAI(dossier, opts = {}) {
  const keys = aiKeys();
  if (!keys.length) { const e = new Error('no key'); e.status = 503; throw e; }
  const url = AI_BASE_URL + '/chat/completions';
  const base = {
    model: AI_MODEL,
    messages: [{ role: 'system', content: opts.system || SYSTEM_PROMPT }, { role: 'user', content: dossier }],
    temperature: opts.temperature == null ? 0.4 : opts.temperature,
    max_tokens: opts.maxTokens || 1400,
  };
  // Reasoning models (e.g. gpt-oss on Groq) spend reasoning tokens out of max_tokens; each task picks its effort.
  const reasoning = opts.reasoning !== undefined ? opts.reasoning : (process.env.AI_REASONING_EFFORT === undefined ? 'low' : String(process.env.AI_REASONING_EFFORT).trim());
  if (reasoning) base.reasoning_effort = String(reasoning).trim();

  const callWithKey = async (key) => {
    const doCall = async (body) => {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      const text = await r.text();
      let j = null; try { j = JSON.parse(text); } catch {}
      return { r, j, text };
    };
    const jsonBody = { ...base, response_format: { type: 'json_object' } };
    let used = jsonBody;
    let out = await doCall(used);
    if (!out.r.ok && out.r.status === 400 && /response_format|json_object|response format|failed to generate json|json/i.test(out.text)) {
      used = { ...base };
      out = await doCall(used);
    }
    if (!out.r.ok && out.r.status === 400 && /reasoning_effort|reasoning/i.test(out.text)) {
      used = { ...used }; delete used.reasoning_effort;
      out = await doCall(used);
    }
    // Single key only: the free tier has a tokens-per-minute limit, so wait briefly and retry when asked.
    if (keys.length === 1) {
      for (let attempt = 0; !out.r.ok && out.r.status === 429 && attempt < 2; attempt++) {
        await new Promise((r) => setTimeout(r, Math.min(15000, retryWaitMs(out.text, 5000))));
        out = await doCall(used);
      }
    }
    return out;
  };

  let last = null;
  for (let round = 0; round < 3; round++) {
    for (let step = 0; step < keys.length; step++) {
      const idx = (keyCursor + step) % keys.length;
      const key = keys[idx];
    const cool = keyCooldown.get(key) || 0;
    if (cool > Date.now() && step < keys.length - 1) continue; // another key is available now: skip the cooling one
    let out;
    try { out = await callWithKey(key); }
    catch (err) { last = err; keyCooldown.set(key, Date.now() + 20000); continue; } // network/timeout: try the next key
    if (out.r.ok) {
      const content = out.j && out.j.choices && out.j.choices[0] && out.j.choices[0].message && out.j.choices[0].message.content;
      const parsed = parseAIJson(content);
      const normalize = opts.normalize || normalizeAI;
      const data = normalize(parsed);
      if (data) { keyCursor = idx; keyCooldown.delete(key); return data; }
      console.error('ai-bets unusable content:', String(content || '').slice(0, 600));
      last = Object.assign(new Error('AI returned an unusable answer'), { status: 502 });
      keyCooldown.set(key, Date.now() + 20000);
      continue;
    }
    const st = out.r.status;
    const msg = (out.j && out.j.error && (out.j.error.message || out.j.error.code)) || out.text.slice(0, 200);
    last = Object.assign(new Error(msg), { status: st });
    if (st === 429) { keyCooldown.set(key, Date.now() + retryWaitMs(out.text, 60000)); continue; } // limit reached: cool down and switch to the next key
    if (st === 401 || st === 403) { keyCooldown.set(key, Date.now() + 15 * 60 * 1000); continue; } // bad key: switch to the next key
    if (st >= 500) { keyCooldown.set(key, Date.now() + 15000); continue; }
    throw last; // other 400-class request error: another key would fail the same way
    }
    if (!(last && last.status === 429)) break;
    // Every key hit the tokens-per-minute limit: wait for the shortest cooldown, then try once more.
    let wait = Infinity;
    for (const k of keys) { const c = keyCooldown.get(k) || 0; if (c > Date.now()) wait = Math.min(wait, c - Date.now()); }
    if (!isFinite(wait)) wait = 8000;
    await new Promise((r) => setTimeout(r, Math.min(20000, Math.max(2000, wait + 500))));
  }
  throw last || Object.assign(new Error('AI unavailable'), { status: 502 });
}

/* ---------- api handlers ---------- */
const cache = new Map(); // match id -> { data, generated_at }
const usage = new Map(); // ip -> [timestamps]

/* ---------- saved AI analyses (data/ai-analyses.json) ---------- */
const AI_FILE = path.join(ROOT, 'data/ai-analyses.json');
const AI_MAX_SAVED = 300;
function readAnalyses() {
  try { const j = JSON.parse(readFileSync(AI_FILE, 'utf8')); return Array.isArray(j) ? j.filter((x) => x && x.id) : []; } catch { return []; }
}
function writeAnalyses(list) {
  try { writeFileSync(AI_FILE, JSON.stringify(list, null, 2)); } catch (e) { console.error('save ai analyses failed:', e && e.message); }
}
// Permanent per-day counter of generated analyses (Riyadh day). Deleting a saved analysis does not lower it.
const AI_DAILY_FILE = path.join(ROOT, 'data/ai-daily.json');
function readDailyCounts() {
  try { const j = JSON.parse(readFileSync(AI_DAILY_FILE, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; }
}
function bumpDailyCount(now = Date.now()) {
  const d = readDailyCounts(), day = riyadhDay(now);
  d[day] = (Number(d[day]) || 0) + 1;
  const cutoff = riyadhDay(now - 60 * 24 * 3600 * 1000);
  for (const k of Object.keys(d)) if (k < cutoff) delete d[k];
  try { writeFileSync(AI_DAILY_FILE, JSON.stringify(d, null, 2)); } catch (e) { console.error('save ai daily failed:', e && e.message); }
  return d[day];
}
function saveAnalysis(rec) {
  const list = readAnalyses();
  list.unshift(rec);
  if (list.length > AI_MAX_SAVED) list.length = AI_MAX_SAVED;
  writeAnalyses(list);
  bumpDailyCount();
}
const daily = new Map(); // visitor -> { day: 'YYYY-MM-DD' (Riyadh), count: number }

function visitorKey(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}
function quotaFor(visitor, now = Date.now()) {
  const day = riyadhDay(now);
  const rec = daily.get(visitor);
  const used = rec && rec.day === day ? Math.min(rec.count, AI_DAILY_LIMIT) : 0;
  return { limit: AI_DAILY_LIMIT, used, remaining: Math.max(0, AI_DAILY_LIMIT - used), reset_at: new Date(nextReset(now)).toISOString() };
}
function takeDaily(visitor, now = Date.now()) {
  const day = riyadhDay(now);
  const rec = daily.get(visitor);
  daily.set(visitor, { day, count: (rec && rec.day === day ? rec.count : 0) + 1 });
  if (daily.size > 20000) for (const [k, r] of daily) if (r.day !== day) daily.delete(k);
}
const DAILY_MSG = `انتهى حدك اليومي: ${AI_DAILY_LIMIT} تحليلات بالذكاء الاصطناعي لكل زائر في اليوم. يتجدّد الحد بعد منتصف الليل بتوقيت السعودية، ويمكنك مشاهدة التحليلات المحفوظة للمباريات في أي وقت.`;

async function readBody(req, max = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > max) { const e = new Error('request body too large'); e.status = 413; throw e; }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch { const e = new Error('invalid JSON'); e.status = 400; throw e; }
}

const sendJson = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token',
  });
  res.end(body);
};

// Timing-safe string comparison (avoids leaking the admin password via timing).
function safeEqual(a, b) {
  const ba = Buffer.from(String(a == null ? '' : a));
  const bb = Buffer.from(String(b == null ? '' : b));
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch { return false; }
}

// Simple per-IP rate limiter for the admin endpoints.
const adminUsage = new Map();
function adminRateOk(ip) {
  const now = Date.now();
  const rec = adminUsage.get(ip) || { t: [] };
  const recent = rec.t.filter((x) => now - x < 60000);
  if (recent.length >= 30) return false;
  recent.push(now);
  adminUsage.set(ip, { t: recent });
  if (adminUsage.size > 5000) for (const [k, r] of adminUsage) if (r.t.every((x) => now - x > 60000)) adminUsage.delete(k);
  return true;
}

// Short-lived admin session tokens (issued by /api/admin-login). Avoids storing the password in the browser.
const adminSessions = new Map();
function createAdminToken() {
  const t = crypto.randomBytes(32).toString('hex');
  adminSessions.set(t, Date.now() + 8 * 3600 * 1000);
  return t;
}
function verifyAdminToken(tok) {
  if (!tok) return false;
  const exp = adminSessions.get(String(tok));
  if (!exp) return false;
  if (Date.now() > exp) { adminSessions.delete(String(tok)); return false; }
  return true;
}

/* ---------- Supabase helpers ---------- */
// Wrapper for Supabase REST API (fetch). Uses service role key for writes, anon/key for reads.
function sbUrl(table) {
  if (!SUPABASE_URL) return null;
  return `${SUPABASE_URL}/rest/v1/${table}`;
}
function sbHeaders(overrideKey) {
  const key = overrideKey || SUPABASE_KEY;
  return {
    'apikey': key || '',
    'Authorization': key ? `Bearer ${key}` : '',
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
}
async function sbFetch(table, method, body, key) {
  const url = sbUrl(table);
  if (!url) return null;
  const init = {
    method,
    headers: sbHeaders(key),
    body: body != null ? JSON.stringify(body) : undefined
  };
  const r = await fetch(url, init);
  try { return await r.json(); } catch { return null; }
}

/* ---------- admin overrides storage (Supabase) ---------- */
async function loadOverridesFromSupabase(key) {
  const s = await sbFetch('kora_settings', 'GET', null, key);
  const matches = await sbFetch('kora_match_overrides', 'GET', null, key);
  const posts = await sbFetch('kora_posts', 'GET', null, key);
  let settingsRow = null;
  if (Array.isArray(s) && s.length > 0) settingsRow = s[0];
  return {
    settings: settingsRow,
    matches: Array.isArray(matches) ? matches : [],
    posts: Array.isArray(posts) ? posts : []
  };
}

async function saveOverridesToSupabase(settings, matches, posts, key) {
  // Save settings (upsert id=1). settings is an object.
  if (settings && typeof settings === 'object') {
    const payload = { id: 1, updated_at: new Date().toISOString() };
    if (settings.brand != null) payload.brand = String(settings.brand);
    if (settings.freeCount != null) payload.free_count = Number(settings.freeCount);
    if (settings.adminPass != null) payload.admin_pass = String(settings.adminPass);
    if (settings.revealAll != null) payload.reveal_all = !!settings.revealAll;
    const existing = await sbFetch('kora_settings?id=eq.1', 'GET', null, key);
    if (Array.isArray(existing) && existing.length > 0) {
      await sbFetch('kora_settings?id=eq.1', 'PATCH', payload, key);
    } else {
      await sbFetch('kora_settings', 'POST', payload, key);
    }
  }
  // Save matches (upsert by match_id)
  if (Array.isArray(matches)) {
    for (const m of matches) {
      if (!m || !m.match_id) continue;
      const mid = String(m.match_id).trim();
      if (!/^\d{1,12}$/.test(mid)) continue; // validate match id
      const payload = { match_id: mid, updated_at: new Date().toISOString() };
      if (m.tip != null) payload.tip = String(m.tip).slice(0, 16);
      if (m.conf != null && m.conf !== '') {
        const c = Number(m.conf);
        if (isFinite(c)) payload.conf = Math.min(10, Math.max(0, Math.round(c * 10) / 10));
      }
      if (m.free != null) payload.free = !!m.free;
      if (m.banker != null) payload.banker = !!m.banker;
      if (m.locked != null) payload.locked = !!m.locked;
      if (m.result != null) payload.result = String(m.result);
      const existing = await sbFetch(`kora_match_overrides?match_id=eq.${encodeURIComponent(m.match_id)}`, 'GET', null, key);
      if (Array.isArray(existing) && existing.length > 0) {
        await sbFetch(`kora_match_overrides?match_id=eq.${encodeURIComponent(m.match_id)}`, 'PATCH', payload, key);
      } else {
        await sbFetch('kora_match_overrides', 'POST', payload, key);
      }
    }
  }
  // Save posts (upsert by id)
  if (Array.isArray(posts)) {
    for (const p of posts) {
      if (!p || !p.id) continue;
      const pid = String(p.id).trim();
      if (!pid) continue;
      const payload = { id: pid };
      if (p.tag != null) payload.tag = String(p.tag).slice(0, 60);
      if (p.title != null) payload.title = String(p.title).slice(0, 200);
      if (p.excerpt != null) payload.excerpt = String(p.excerpt).slice(0, 500);
      if (p.body != null) payload.body = String(p.body).slice(0, 20000);
      if (p.date != null) payload.date = String(p.date).slice(0, 20);
      const existing = await sbFetch(`kora_posts?id=eq.${encodeURIComponent(pid)}`, 'GET', null, key);
      if (Array.isArray(existing) && existing.length > 0) {
        await sbFetch(`kora_posts?id=eq.${encodeURIComponent(pid)}`, 'PATCH', payload, key);
      } else {
        await sbFetch('kora_posts', 'POST', payload, key);
      }
    }
  }
}

async function getAdminPass(key) {
  try {
    const ov = await loadOverridesFromSupabase(key);
    const s = (ov && ov.settings) || {};
    return s.admin_pass || ADMIN_PASS_DEFAULT;
  } catch {
    return ADMIN_PASS_DEFAULT;
  }
}

async function handleAdminOverridesGet(key) {
  const ov = await loadOverridesFromSupabase(key);
  const matchesMap = {};
  (ov.matches || []).forEach((m) => {
    matchesMap[String(m.match_id)] = {
      tip: m.tip,
      conf: m.conf,
      free: m.free,
      banker: m.banker,
      locked: m.locked,
      result: m.result
    };
  });
  const s = ov.settings || {};
  const settingsObj = {
    brand: s.brand || 'KORA TIPS',
    freeCount: s.free_count != null ? s.free_count : 7,
    revealAll: !!s.reveal_all
  };
  return {
    ok: true,
    settings: settingsObj,
    matches: matchesMap,
    posts: ov.posts || []
  };
}

async function handleAdminOverridesPost(body, key) {
  try {
    const { settings, matches, posts } = body || {};
    await saveOverridesToSupabase(settings, matches, posts, key);
    return { ok: true, message: 'Saved to Supabase' };
  } catch (e) {
    console.error('save overrides error:', e);
    return { ok: false, error: (e && e.message) || 'Save failed' };
  }
}

async function handleAIBets(req, res) {
  let body;
  try { body = await readBody(req); } catch (e) { return sendJson(res, e.status || 400, { ok: false, code: 'bad_request', error: 'طلب غير صالح.' }); }
  const id = String(body.id || '').trim();
  if (!/^\d{1,12}$/.test(id)) return sendJson(res, 400, { ok: false, code: 'bad_request', error: 'معرّف المباراة غير صالح.' });
  const regenerate = body.regenerate === true;
  if (!aiKeys().length) return sendJson(res, 503, { ok: false, code: 'no_key', error: 'خدمة الذكاء الاصطناعي غير مفعّلة بعد.' });

  const ip = visitorKey(req);
  const now = Date.now();

  // A saved analysis for this match is free: it does not call the AI and does not use the daily limit.
  if (!regenerate && cache.has(id)) {
    const c = cache.get(id);
    return sendJson(res, 200, { ok: true, data: c.data, model: AI_MODEL, cached: true, generated_at: c.generated_at, quota: quotaFor(ip, now) });
  }

  const quota = quotaFor(ip, now);
  if (quota.remaining <= 0) return sendJson(res, 429, { ok: false, code: 'daily_limit', error: DAILY_MSG, quota });

  const hist = (usage.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hist.length >= 15) return sendJson(res, 429, { ok: false, code: 'rate', error: 'أجريت تحليلات كثيرة خلال وقت قصير. انتظر بضع دقائق ثم جرّب مرة أخرى.', quota });

  const dossier = buildDossier(id);
  if (!dossier) return sendJson(res, 404, { ok: false, code: 'no_match', error: 'لم نجد بيانات كافية لهذه المباراة.', quota });

  hist.push(now); usage.set(ip, hist);
  try {
    const data = await callAI(dossier, {
      maxTokens: 1900,
      reasoning: process.env.AI_REASONING_EFFORT_MATCH ?? process.env.AI_REASONING_EFFORT ?? 'low',
    });
    takeDaily(ip, now);
    const rec = { data, generated_at: new Date().toISOString() };
    cache.set(id, rec);
    // Keep every generated analysis for the admin panel.
    const kt = loadKT();
    const km = (kt.matches || []).find((x) => String(x.id) === String(id)) || {};
    saveAnalysis({
      id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      match_id: id,
      home: (km.h && km.h.name) || '',
      away: (km.a && km.a.name) || '',
      league: (km.lg && km.lg.name) || '',
      date: km.date || '',
      time: km.time || '',
      generated_at: rec.generated_at,
      model: AI_MODEL,
      data,
    });
    return sendJson(res, 200, { ok: true, data, model: AI_MODEL, cached: false, generated_at: rec.generated_at, quota: quotaFor(ip, now) });
  } catch (e) {
    const st = e && e.status;
    console.error('ai-bets error:', e && e.message);
    if (st === 429) return sendJson(res, 429, { ok: false, code: 'busy', error: 'خدمة الذكاء الاصطناعي مشغولة الآن. جرّب بعد قليل.' });
    if (st === 401 || st === 403) return sendJson(res, 502, { ok: false, code: 'ai_auth', error: 'مفتاح خدمة الذكاء الاصطناعي غير صالح. تحقق من المفتاح على الخادم.' });
    return sendJson(res, 502, { ok: false, code: 'ai_error', error: 'تعذّر توليد التوقع من خدمة الذكاء الاصطناعي. جرّب مرة أخرى.' });
  }
}

/* ---------- AI coupon generator (/api/ai-coupon) ---------- */
const COUPON_MKTS = {
  H: 'نتيجة المباراة', D: 'نتيجة المباراة', A: 'نتيجة المباراة',
  '1X': 'الفرصة المزدوجة', X2: 'الفرصة المزدوجة', '12': 'الفرصة المزدوجة',
  O25: 'مجموع الأهداف', U25: 'مجموع الأهداف', BTTS: 'الفريقان يسجلان', BTTSN: 'الفريقان يسجلان',
};
const codeProbOf = (code, p) => ({ H: p.h, D: p.d, A: p.a, '1X': p.dc1x, X2: p.dcx2, '12': p.dc12, O25: p.o25, U25: p.u25, BTTS: p.btts, BTTSN: p.bttsNo }[code] || 0);
const pickLabel = (code, m) => ({
  H: 'فوز ' + m.h.name, D: 'تعادل', A: 'فوز ' + m.a.name,
  '1X': m.h.name + ' أو تعادل', X2: m.a.name + ' أو تعادل', '12': 'لا تعادل',
  O25: 'أكثر من 2.5 هدف', U25: 'أقل من 2.5 هدف', BTTS: 'الفريقان يسجلان: نعم', BTTSN: 'الفريقان يسجلان: لا',
}[code] || code);

const COUPON_SYSTEM_PROMPT = `أنت محلل رهانات كرة قدم محترف. مهمتك تركيب قسيمة (كومبو) من المباريات المتاحة حسب شروط المستخدم، ببحث معمق في البيانات المعطاة.
قواعد إلزامية:
1. استخدم البيانات المعطاة فقط. لا تخترع أرقاماً أو إحصائيات أو لاعبين.
2. التزم بشروط المستخدم: عدد الاختيارات المطلوب، الأسواق المسموحة، أقل سعر لكل اختيار، أقل ثقة، والسعر الإجمالي المستهدف (حاصل ضرب الأسعار العادلة). إن تعذّر الوصول إلى السعر المستهدف بالعدد المحدد فاختر الأفضل ووضّح ذلك باختصار في الملخص.
3. اختيار واحد لكل مباراة، ولا تكرر أي مباراة. استخدم معرّف المباراة كما ورد في البيانات حرفياً.
4. اختر المباريات التي تتوافق فيها أرقام الفريقين (الهجوم، الدفاع، الأرض والضيافة، الحالة الأخيرة، الغيابات) مع الاختيار، والأفضل أن تكون النسبة العالية في الاختيار مدعومة بأكثر من مؤشر. تجنّب المباريات شديدة الغموض.
5. confidence رقم من 4 إلى 9.5 بحسب قوة الأدلة (نوّع الدرجات ولا تجعلها كلها عالية).
6. reason سبب محدد بالعربية (جملة إلى جملتين) يذكر أرقاماً من البيانات ويؤيد الاختيار ولا يناقضه أبداً؛ إذا كان الاختيار «لا» أو «أقل من» فاذكر ما يدعمه (قلة الأهداف، قوة الدفاع، ضعف الهجوم) ولا تكتب أن احتما له منخفض.
7. كل النصوص بالعربية فقط (عدا رموز الاختيارات مثل H أو O25 المطلوبة في حقل code).
8. إن كتب المستخدم معطيات إضافية فطبّقها ما دامت لا تخالف البيانات المعطاة.
أعد JSON فقط دون أي نص إضافي بهذا الشكل:
{"summary":"ملخص من جملتين عن منطق القسيمة","risk_level":"منخفض أو متوسط أو مرتفع","picks":[{"id":"123456","code":"H","confidence":7.5,"reason":"سبب الاختيار"}]}`;

function normalizeCoupon(raw, byId, codes, maxPicks, limits = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.picks) ? raw.data : raw;
  const seen = new Set();
  const picks = [];
  for (const x of (Array.isArray(data.picks) ? data.picks : [])) {
    if (!x || typeof x !== 'object') continue;
    const id = String(x.id ?? x.match_id ?? '').replace(/[^\d]/g, '');
    const code = String(x.code ?? x.market_code ?? '').trim().toUpperCase();
    const c = byId.get(id);
    if (!c || !codes.includes(code) || seen.has(id)) continue;
    let opt = c.opts.find((o) => o.code === code);
    if (!opt) {
      const pr = codeProbOf(code, c.m.p);
      if (!(pr > 0)) continue;
      const odd = Math.round((1 / pr) * 100) / 100;
      const mconf = Math.min(9.9, Math.max(4, Math.round((0.45 + pr * 10.2) * 10) / 10));
      if (odd < (limits.minOdd ?? 1.01) || mconf < (limits.minConf ?? 0)) continue;
      opt = { code, p: pr, odd };
    }
    seen.add(id);
    const conf = Number(x.confidence);
    picks.push({
      id, code,
      market: COUPON_MKTS[code],
      pick: pickLabel(code, c.m),
      home: c.m.h.name, away: c.m.a.name,
      league: (c.m.lg && c.m.lg.name) || '',
      date: c.m.date, time: c.m.time || '',
      prob: Math.round(opt.p * 1000) / 10,
      odds: opt.odd,
      confidence: isFinite(conf) ? Math.min(10, Math.max(1, Math.round(conf * 10) / 10)) : 5,
      reason: clean(x.reason, 360),
    });
    if (picks.length >= maxPicks) break;
  }
  if (!picks.length) return null;
  const total = picks.reduce((a, x) => a * x.odds, 1);
  const riskIn = clean(data.risk_level ?? data.risk, 20);
  return { summary: clean(data.summary, 900), risk_level: RISK.find((r) => riskIn.includes(r)) || 'متوسط', picks, total_odds: Math.round(total * 100) / 100 };
}

async function handleAICoupon(req, res) {
  let body;
  try { body = await readBody(req, 8192); } catch (e) { return sendJson(res, e.status || 400, { ok: false, code: 'bad_request', error: 'طلب غير صالح.' }); }
  if (!aiKeys().length) return sendJson(res, 503, { ok: false, code: 'no_key', error: 'خدمة الذكاء الاصطناعي غير مفعّلة بعد.' });
  const ip = visitorKey(req);
  const now = Date.now();
  const quota = quotaFor(ip, now);
  if (quota.remaining <= 0) return sendJson(res, 429, { ok: false, code: 'daily_limit', error: DAILY_MSG, quota });
  const hist = (usage.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hist.length >= 15) return sendJson(res, 429, { ok: false, code: 'rate', error: 'أجريت تحليلات كثيرة خلال وقت قصير. انتظر بضع دقائق ثم جرّب مرة أخرى.', quota });

  const kt = loadKT();
  const today = kt.today;
  const date = [kt.today, kt.tomorrow].includes(String(body.date || '')) ? String(body.date) : today;
  const clamp = (x, def, lo, hi) => { const n = Number(x); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
  const target = Math.round(clamp(body.target, 3, 1.05, 100) * 100) / 100;
  const count = Math.round(clamp(body.count, 4, 1, 10));
  const minOdd = Math.round(clamp(body.minOdd, 1.1, 1.01, 20) * 100) / 100;
  const minConf = Math.round(clamp(body.minConf, 0, 0, 10) * 10) / 10;
  const pickedCodes = (Array.isArray(body.markets) ? body.markets : []).map((c) => String(c).toUpperCase()).filter((c) => c in COUPON_MKTS);
  const codes = pickedCodes.length ? [...new Set(pickedCodes)] : ['1X'];
  const note = clean(body.note, 400);

  const injs = readJson('data/injuries.json', {});
  const dayMatches = (kt.matches || []).filter((m) => m.date === date && m.p && m.h && m.a);
  const byId = new Map();
  for (const m of dayMatches) {
    const opts = codes.map((code) => {
      const p = codeProbOf(code, m.p) || 0;
      if (!(p > 0)) return null;
      const odd = Math.round((1 / p) * 100) / 100;
      const conf = Math.min(9.9, Math.max(4, Math.round((0.45 + p * 10.2) * 10) / 10));
      return { code, p, odd, conf };
    }).filter(Boolean).filter((o) => o.odd >= minOdd && o.conf >= minConf).sort((a, b) => b.p - a.p);
    if (!opts.length) continue;
    byId.set(String(m.id), { m, opts, allOpts: codes.map((code) => ({ code, p: codeProbOf(code, m.p) || 0 })).filter((o) => o.p > 0).map((o) => ({ code: o.code, p: o.p, odd: Math.round((1 / o.p) * 100) / 100 })) });
  }
  const cands = [...byId.values()].sort((a, b) => b.opts[0].p - a.opts[0].p).slice(0, 16);
  if (!cands.length) return sendJson(res, 400, { ok: false, code: 'no_candidates', error: 'لا توجد اختيارات تطابق شروطك في هذا اليوم. غيّر السعر المستهدف أو أقل ثقة أو الأسواق.' });

  const fmtInj = (arr) => {
    if (!arr.length) return 'لا يوجد';
    return arr.slice(0, 3).map((x) => `${(x.player && x.player.name) || 'لاعب'}${x.player && x.player.reason ? ' (' + x.player.reason + ')' : ''}`).join('، ') + (arr.length > 3 ? ` و${arr.length - 3} آخرين` : '');
  };
  const L = [];
  L.push('### شروط القسيمة المطلوبة من المستخدم');
  L.push(`- اليوم: ${date === today ? 'اليوم' : 'الغد'} (${date})`);
  L.push(`- عدد المباريات المطلوب: ${count}`);
  L.push(`- أقل سعر لكل اختيار: ${minOdd}`);
  L.push(`- أقل ثقة مقبولة: ${minConf} من 10`);
  L.push(`- السعر الإجمالي المستهدف: ${target} (حاصل ضرب الأسعار العادلة)`);
  L.push(`- الأسواق المسموحة: ${codes.map((c) => `${c} = ${COUPON_MKTS[c]}`).join(' | ')}`);
  if (note) L.push(`- معطيات إضافية من المستخدم: ${note}`);
  L.push('');
  L.push('### المباريات المتاحة (أعلى الاحتمالات المطابقة للشروط)');
  for (const c of cands) {
    const m = c.m;
    const inj = injs[String(m.id)] || [];
    const iH = inj.filter((x) => x && x.team && x.team.id === m.h.id);
    const iA = inj.filter((x) => x && x.team && x.team.id === m.a.id);
    const optTxt = c.opts.slice(0, 3).map((o) => `${o.code}: ${Math.round(o.p * 1000) / 10}% سعر ${o.odd} ثقة نموذج ${o.conf}`).join(' ; ');
    L.push(`- id=${m.id} | ${m.h.name} × ${m.a.name} | ${(m.lg && m.lg.name) || ''} | ${m.time || ''} | غيابات: ${m.h.name}: ${fmtInj(iH)} / ${m.a.name}: ${fmtInj(iA)}`);
    L.push(`  الخيارات المتاحة: ${optTxt}`);
  }
  L.push('');
  L.push('ركّب القسيمة الآن وفق الشروط وأعد JSON بالصيغة المطلوبة.');

  hist.push(now); usage.set(ip, hist);
  try {
    const data = await callAI(L.join('\n'), {
      system: COUPON_SYSTEM_PROMPT,
      maxTokens: 1900,
      temperature: 0.35,
      reasoning: process.env.AI_REASONING_EFFORT_COUPON ?? process.env.AI_REASONING_EFFORT ?? 'low',
      normalize: (raw) => normalizeCoupon(raw, byId, codes, count, { minOdd, minConf }),
    });
    takeDaily(ip, now);
    return sendJson(res, 200, { ok: true, data, model: AI_MODEL, generated_at: new Date().toISOString(), inputs: { date, target, count, minOdd, minConf, markets: codes }, quota: quotaFor(ip, now) });
  } catch (e) {
    const st = e && e.status;
    console.error('ai-coupon error:', e && e.message);
    if (st === 429) return sendJson(res, 429, { ok: false, code: 'busy', error: 'خدمة الذكاء الاصطناعي مشغولة الآن. جرّب بعد قليل.' });
    if (st === 401 || st === 403) return sendJson(res, 502, { ok: false, code: 'ai_auth', error: 'مفتاح خدمة الذكاء الاصطناعي غير صالح. تحقق من المفتاح على الخادم.' });
    return sendJson(res, 502, { ok: false, code: 'ai_error', error: 'تعذّر توليد القسيمة من خدمة الذكاء الاصطناعي. جرّب مرة أخرى.' });
  }
}

/* ---------- static files ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};
const BLOCK = new Set(['/build.mjs', '/fetch.mjs', '/server.mjs']);

/* ---------- daily data fetch (self-updating site on Render) ---------- */
const FOOTBALL_KEYS = [...new Set(
  [process.env.FOOTBALL_API_KEYS, process.env.FOOTBALL_API_KEY]
    .flatMap((s) => String(s || '').split(/[\s,]+/))
    .filter(Boolean),
)];
let fetchRunning = false;
let lastFetch = { started_at: null, finished_at: null, ok: null, message: '' };
const fetchStatus = () => ({ running: fetchRunning, keys: FOOTBALL_KEYS.length, last: lastFetch, results_running: resultsRunning, results_last: lastResultsRefresh });
const FETCH_STATE_FILE = 'fetch-state.json';
const DAILY_FETCH_HOUR_UTC = 23;
let dailyFetchState = { last_slot: null, last_ok_at: null };
let lastFetchAttempt = 0;
function loadFetchState() {
  try {
    const s = JSON.parse(readFileSync(path.join(ROOT, 'data', FETCH_STATE_FILE), 'utf8'));
    if (s && typeof s === 'object') dailyFetchState = { last_slot: s.last_slot || null, last_ok_at: s.last_ok_at || null };
  } catch {}
}
// Latest 23:00 UTC slot that has already passed. The daily fetch must complete one per slot.
function scheduledSlot(now = Date.now()) {
  const d = new Date(now);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), DAILY_FETCH_HOUR_UTC, 0, 0, 0));
  if (t.getTime() > now) t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString();
}
// Run the daily fetch when its slot was missed (server was asleep, restarted, etc.).
function maybeCatchUpFetch(reason) {
  if (fetchRunning || !FOOTBALL_KEYS.length) return false;
  const slot = scheduledSlot();
  if (dailyFetchState.last_slot === slot) return false;
  if (Date.now() - lastFetchAttempt < 10 * 60 * 1000) return false;
  lastFetchAttempt = Date.now();
  console.log(`[fetch] catch-up (${reason || 'cron'}) for slot ${slot}`);
  runDailyFetch(reason || 'cron');
  return true;
}

function runNode(script, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = (d) => { const s = d.toString(); out += s; process.stdout.write(`[fetch] ${s}`); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => resolve({ ok: false, message: e.message, out }));
    child.on('close', (code) => resolve({ ok: code === 0, message: `exit ${code}`, out }));
  });
}

async function runDailyFetch(reason) {
  if (fetchRunning) { console.log('[fetch] already running, skip'); return; }
  if (!FOOTBALL_KEYS.length) { console.log('[fetch] skipped: set FOOTBALL_API_KEY (or FOOTBALL_API_KEYS) in env'); return; }
  fetchRunning = true;
  lastFetch = { started_at: new Date().toISOString(), finished_at: null, ok: null, message: reason || '' };
  try {
    console.log(`[fetch] start (${reason || 'scheduled'})`);
    let f = await runNode('fetch.mjs', ['day']);
    if (!f.ok) {
      // Day fetch can fail when the API-Football daily quota is used up. Results (LiveScore) do not need that quota.
      console.log('[fetch] day fetch failed (' + f.message + '), trying results-only refresh');
      f = await runNode('fetch.mjs', ['results']);
    }
    if (!f.ok) {
      lastFetch = { ...lastFetch, finished_at: new Date().toISOString(), ok: false, message: 'fetch failed: ' + f.message };
      console.error('[fetch] fetch.mjs failed:', f.message);
      return;
    }
    await pushDataToSupabase();
    const b = await runNode('build.mjs');
    lastFetch = { ...lastFetch, finished_at: new Date().toISOString(), ok: b.ok, message: b.ok ? 'ok' : 'build failed: ' + b.message };
    if (b.ok) {
      dailyFetchState = { last_slot: scheduledSlot(), last_ok_at: new Date().toISOString() };
      try { writeFileSync(path.join(ROOT, 'data', FETCH_STATE_FILE), JSON.stringify(dailyFetchState)); } catch (e) { console.error('[fetch] state write failed:', e.message); }
      await pushOneToSupabase(FETCH_STATE_FILE);
    }
    console.log(`[fetch] done (${lastFetch.ok ? 'ok' : lastFetch.message})`);
  } catch (e) {
    lastFetch = { ...lastFetch, finished_at: new Date().toISOString(), ok: false, message: e.message };
    console.error('[fetch] error:', e.message);
  } finally {
    fetchRunning = false;
  }
}

/* ---------- auto results refresh every 2 minutes (LiveScore, no API quota) ---------- */
const RESULTS_REFRESH_MS = 2 * 60 * 1000;
let resultsRunning = false;
let lastResultsRefresh = { started_at: null, finished_at: null, ok: null, message: '' };

async function runResultsRefresh(reason) {
  if (fetchRunning || resultsRunning) return false;
  resultsRunning = true;
  lastResultsRefresh = { started_at: new Date().toISOString(), finished_at: null, ok: null, message: reason || '' };
  try {
    const f = await runNode('fetch.mjs', ['results']);
    if (!f.ok) {
      lastResultsRefresh = { ...lastResultsRefresh, finished_at: new Date().toISOString(), ok: false, message: 'results failed: ' + f.message };
      console.error('[results] fetch failed:', f.message);
      return false;
    }
    await pushOneToSupabase('results.json');
    const b = await runNode('build.mjs');
    lastResultsRefresh = { ...lastResultsRefresh, finished_at: new Date().toISOString(), ok: b.ok, message: b.ok ? 'ok' : 'build failed: ' + b.message };
    console.log(`[results] refresh done (${b.ok ? 'ok' : b.message})`);
    return b.ok;
  } catch (e) {
    lastResultsRefresh = { ...lastResultsRefresh, finished_at: new Date().toISOString(), ok: false, message: e.message };
    console.error('[results] error:', e.message);
    return false;
  } finally {
    resultsRunning = false;
  }
}

function scheduleResultsRefresh() {
  console.log(`[results] auto refresh every ${RESULTS_REFRESH_MS / 60000} min`);
  setInterval(() => { runResultsRefresh('timer'); }, RESULTS_REFRESH_MS).unref?.();
}

/* ---------- HadafBet featured coupon: build bet slip codes from the featured picks ---------- */
const HADAFBET_API = String(process.env.HADAFBET_API_URL || 'https://hadafbet-api.onrender.com').replace(/\/+$/, '');
const HADAFBET_SITE = String(process.env.HADAFBET_SITE_URL || 'https://taharbn12.github.io/food_app/daily.html');
const COUPON_TTL_MS = 60 * 1000;   // normal cache
const COUPON_MIN_MS = 15 * 1000;   // shortest gap between two HadafBet lookups (even with ?fresh=1)
const COUPON_HISTORY_FILE = 'coupon-history.json';
const COUPON_HISTORY_DAYS = 14;
const COUPON_MAX_PICKS = 8;
let couponCache = { at: 0, data: null };
let couponRunning = null;
const TIP_MAP = {
  H: ['h2h', 'home'], D: ['h2h', 'draw'], A: ['h2h', 'away'],
  '1X': ['double_chance', '1X'], '12': ['double_chance', '12'], X2: ['double_chance', 'X2'],
  O25: ['totals', 'over', '2.5'], U25: ['totals', 'under', '2.5'],
  BTTS: ['btts', 'yes'], BTTSN: ['btts', 'no'],
};
const CLUB_STOP = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'sk', 'fk', 'bk', 'club', 'cd', 'ud', 'sd', 'sv', 'ssc', 'as', 'ss', 'us', 'rc', 'ogc', 'if', 'ik', 'ff', 'ca', 'cs', 'es']);
function normTeam(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim().split(/\s+/)
    .filter((w) => w && !CLUB_STOP.has(w)).join(' ');
}
function nameScore(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return 2;
  const A = new Set(a.split(' ')), B = new Set(b.split(' '));
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  const union = new Set([...A, ...B]).size;
  return common && common / union >= 0.5 ? 1 : 0;
}
function gradeCouponTip(code, hs, as) {
  const r = hs > as ? 'H' : hs === as ? 'D' : 'A'; const tot = hs + as, btts = hs > 0 && as > 0;
  return { H: r === 'H', D: r === 'D', A: r === 'A', '1X': r !== 'A', X2: r !== 'H', '12': r !== 'D', O25: tot > 2.5, U25: tot < 2.5, BTTS: btts, BTTSN: !btts }[code];
}
function couponPickFor(pick, match) {
  const map = TIP_MAP[pick.tip]; if (!map) return null;
  const [market, selection, needLine] = map;
  const group = match.markets && match.markets[market]; if (!group) return null;
  if (needLine && Number(group.line) !== Number(needLine)) return null;
  const odds = group[selection]; if (!(odds > 1)) return null;
  return { matchId: match.id, market, selection, odds };
}
function couponStats(picks) {
  const count = picks.length;
  const avgConf = count ? picks.reduce((s, p) => s + Number(p.conf || 0), 0) / count : 0;
  const totalOdds = picks.reduce((t, p) => t * Number(p.odds || 1), count ? 1 : 0);
  return { count, avg_conf: Math.round(avgConf * 10) / 10,
    total_odds: Math.round(totalOdds * 100) / 100, chance: count ? Math.round((1 / totalOdds) * 1000) / 10 : 0 };
}
function matchCouponPicks(picks, matches, nowSec) {
  const out = [];
  for (const p of picks) {
    if (!(Number(p.ts) > nowSec)) continue; // drop picks whose match already started
    const hn = normTeam(p.home), an = normTeam(p.away);
    let best = null, bestScore = 0, bestDiff = Infinity;
    for (const m of matches) {
      const hs = nameScore(hn, normTeam(m.home)), as = nameScore(an, normTeam(m.away));
      if (!hs || !as) continue;
      const diff = Math.abs(Number(m.startsAt) - Number(p.ts) * 1000);
      if (Number.isFinite(diff) && diff > 36 * 3600 * 1000) continue;
      const score = hs + as;
      if (score > bestScore || (score === bestScore && diff < bestDiff)) { best = m; bestScore = score; bestDiff = diff; }
    }
    if (!best || out.some((x) => x.matchId === best.id)) continue;
    const sel = couponPickFor(p, best); if (!sel) continue;
    out.push({
      code: `${best.id}.${sel.market}.${sel.selection}`, matchId: best.id, market: sel.market, selection: sel.selection, odds: sel.odds,
      home: p.homeAr || p.home, away: p.awayAr || p.away, label: p.label || '', tip: p.tip || '', conf: Number(p.conf) || 0, ts: Number(p.ts) || 0,
    });
    if (out.length >= COUPON_MAX_PICKS) break;
  }
  return out;
}
function couponPayload(out, extra = {}) {
  const base = { ok: false, code: '', count: 0, picks: [], url: HADAFBET_SITE, ...extra };
  if (!out.length) return base;
  return { ...base, ok: true, code: out.map((x) => x.code).join('~'), count: out.length,
    picks: out.map(({ code, ...rest }) => rest), stats: couponStats(out) };
}
function readCouponHistory() {
  try { const j = readJson('data/' + COUPON_HISTORY_FILE, []); return Array.isArray(j) ? j : []; } catch { return []; }
}
function updateCouponHistory(today, rawPicks) {
  if (!today || !Array.isArray(rawPicks) || !rawPicks.length) return;
  const hist = readCouponHistory();
  const picks = rawPicks.map((p) => ({ id: String(p.id), home: p.home, away: p.away, homeAr: p.homeAr || p.home, awayAr: p.awayAr || p.away,
    label: p.label || '', tip: p.tip, conf: Number(p.conf) || 0, ts: Number(p.ts) || 0 }));
  const sig = (list) => list.map((p) => `${p.id}.${p.tip}`).join('~');
  const cur = hist.find((h) => h && h.date === today);
  if (cur && sig(cur.picks || []) === sig(picks)) return;
  const entry = { date: today, picks, updated_at: new Date().toISOString() };
  const next = [entry, ...hist.filter((h) => h && h.date !== today)]
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, COUPON_HISTORY_DAYS);
  try {
    writeFileSync(path.join(ROOT, 'data', COUPON_HISTORY_FILE), JSON.stringify(next, null, 1));
    pushOneToSupabase(COUPON_HISTORY_FILE).catch(() => {});
  } catch (e) { console.error('[coupon] history save failed:', e && e.message); }
}
function couponHistoryView(today) {
  const results = readJson('data/results.json', {});
  return readCouponHistory()
    .filter((h) => h && h.date && h.date < today)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((h) => {
      const picks = (h.picks || []).map((p) => {
        const r = results[String(p.id)];
        const outcome = r && r.h != null && r.a != null ? gradeCouponTip(p.tip, r.h, r.a) : null;
        return { home: p.homeAr || p.home, away: p.awayAr || p.away, label: p.label || '', tip: p.tip, outcome };
      });
      const won = picks.filter((p) => p.outcome === true).length;
      const lost = picks.filter((p) => p.outcome === false).length;
      return { date: h.date, total: picks.length, won, lost, pending: picks.length - won - lost, picks };
    });
}
async function buildFeaturedCoupon() {
  const base = { ok: false, code: '', count: 0, picks: [], url: HADAFBET_SITE };
  const file = readJson('data/coupon.json', {});
  const dailyRaw = Array.isArray(file.picks) ? file.picks : [];
  const weeklyRaw = Array.isArray(file.weekly) ? file.weekly : [];
  if (!dailyRaw.length && !weeklyRaw.length) return { ...base, error: 'لا توجد توقعات مميزة اليوم.' };
  let state;
  try {
    const r = await fetch(`${HADAFBET_API}/api/state`, { signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    state = await r.json();
  } catch { return { ...base, error: 'تعذّر الاتصال بموقع هدف بت.' }; }
  const matches = (state.matches || []).filter((m) => m && m.open && m.sport === 'football' && m.markets);
  const nowSec = Date.now() / 1000;
  const today = file.today || riyadhDay(Date.now());
  const daily = couponPayload(matchCouponPicks(dailyRaw, matches, nowSec), { tab: 'daily' });
  const weekly = couponPayload(matchCouponPicks(weeklyRaw, matches, nowSec), { tab: 'weekly' });
  updateCouponHistory(today, dailyRaw);
  const history = couponHistoryView(today);
  const updated_at = new Date().toISOString();
  if (!daily.ok) daily.error = 'لم تتوفر توقعات اليوم في هدف بت.';
  if (!weekly.ok) weekly.error = 'لم تتوفر توقعات الأسبوع في هدف بت.';
  if (!daily.ok && !weekly.ok) return { ...base, daily, weekly, history, updated_at, error: daily.error };
  const top = daily.ok ? daily : weekly;
  return { ...top, ok: true, daily, weekly, history, updated_at };
}
function featuredCoupon(fresh) {
  const age = Date.now() - couponCache.at;
  const limit = fresh ? COUPON_MIN_MS : COUPON_TTL_MS;
  if (couponCache.data && age < limit) return Promise.resolve(couponCache.data);
  if (!couponRunning) {
    couponRunning = buildFeaturedCoupon()
      .then((d) => { couponCache = { at: Date.now(), data: d }; return d; })
      .catch((e) => {
        console.error('coupon error:', e && e.message);
        return couponCache.data || { ok: false, code: '', count: 0, picks: [], url: HADAFBET_SITE, error: 'تعذّر تحديث القسيمة.' };
      })
      .finally(() => { couponRunning = null; });
  }
  return couponRunning;
}

/* ---------- persist fetched data in Supabase (survives Render restarts) ---------- */
const PERSIST_FILES = ['fixtures.json', 'predictions.json', 'injuries.json', 'results.json', FETCH_STATE_FILE, COUPON_HISTORY_FILE];

async function pushOneToSupabase(name) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  let val;
  try { val = JSON.parse(readFileSync(path.join(ROOT, 'data', name), 'utf8')); } catch { return; }
  try {
    const existing = await sbFetch(`kora_data?key=eq.${encodeURIComponent(name)}`, 'GET', null, SUPABASE_KEY);
    const payload = { key: name, value: val, updated_at: new Date().toISOString() };
    if (Array.isArray(existing) && existing.length > 0) {
      await sbFetch(`kora_data?key=eq.${encodeURIComponent(name)}`, 'PATCH', payload, SUPABASE_KEY);
    } else {
      await sbFetch('kora_data', 'POST', payload, SUPABASE_KEY);
    }
    console.log(`[persist] saved ${name} to Supabase`);
  } catch (e) { console.error(`[persist] ${name} failed:`, e.message); }
}

async function pushDataToSupabase() {
  for (const name of PERSIST_FILES) await pushOneToSupabase(name);
}

async function restoreDataFromSupabase() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return false;
  const rows = await sbFetch('kora_data?select=key,value', 'GET', null, SUPABASE_KEY);
  if (!Array.isArray(rows) || !rows.length) return false;
  let restored = false;
  for (const row of rows) {
    if (!row || !PERSIST_FILES.includes(row.key) || row.value == null) continue;
    try {
      writeFileSync(path.join(ROOT, 'data', row.key), JSON.stringify(row.value));
      restored = true;
    } catch (e) { console.error(`[persist] restore ${row.key} failed:`, e.message); }
  }
  if (restored) {
    const b = await runNode('build.mjs');
    console.log(`[persist] restored data from Supabase and rebuilt (${b.ok ? 'ok' : b.message})`);
  }
  return restored;
}

function scheduleDailyFetch() {
  if (!FOOTBALL_KEYS.length) { console.log('[fetch] no FOOTBALL_API_KEY set; daily fetch disabled'); return; }
  // Daily at 23:00 UTC (00:00 Algeria time).
  const nextRun = () => {
    const now = new Date();
    const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 0, 0, 0));
    if (t <= now) t.setUTCDate(t.getUTCDate() + 1);
    return t;
  };
  const arm = () => {
    const t = nextRun();
    const ms = t - Date.now();
    console.log(`[fetch] next run at ${t.toISOString()} (in ${Math.round(ms / 60000)} min)`);
    setTimeout(async () => { await runDailyFetch('scheduled'); arm(); }, ms).unref?.();
  };
  arm();
  // Backup timer: catches a missed daily fetch while the server stays awake (timer drift, late deploy, etc.).
  setInterval(() => maybeCatchUpFetch('timer'), 10 * 60 * 1000).unref?.();
  if (process.env.FETCH_ON_START === '1' || process.env.FETCH_ON_START === 'true') runDailyFetch('startup');
}

async function serveStatic(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Method Not Allowed'); }
  let p;
  try { p = decodeURIComponent(u.pathname); } catch { res.writeHead(400); return res.end('Bad Request'); }
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403); return res.end('Forbidden'); }
  if (rel.split(path.sep).some((seg) => seg.startsWith('.'))) { res.writeHead(404); return res.end('Not found'); }
  if (BLOCK.has('/' + rel.split(path.sep).join('/'))) { res.writeHead(404); return res.end('Not found'); }
  let s;
  try { s = await stat(file); } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
  if (s.isDirectory()) {
    const index = path.join(file, 'index.html');
    try { s = await stat(index); } catch { res.writeHead(404); return res.end('404'); }
    res.writeHead(302, { Location: p.replace(/\/?$/, '/') }); return res.end();
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname === '/api/ai-status' && req.method === 'GET') {
      let host = ''; try { host = new URL(AI_BASE_URL).host; } catch {}
      const ks = aiKeys();
      return sendJson(res, 200, { ok: true, configured: ks.length > 0, keys: ks.length, model: AI_MODEL, provider: host, quota: quotaFor(visitorKey(req)) });
    }
    if (u.pathname === '/api/coupon' && req.method === 'GET') {
      return sendJson(res, 200, await featuredCoupon(u.searchParams.get('fresh') === '1'));
    }
    if (u.pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, supabase: !!(SUPABASE_URL && SUPABASE_KEY), ai: aiKeys().length > 0, football: FOOTBALL_KEYS.length > 0, fetch: fetchStatus(), time: new Date().toISOString() });
    }
    if ((u.pathname === '/api/cron' || u.pathname === '/api/ping') && (req.method === 'GET' || req.method === 'POST')) {
      const need = String(process.env.CRON_TOKEN || '');
      if (need && String(u.searchParams.get('token') || '') !== need) return sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'غير مصرّح.' });
      const started = maybeCatchUpFetch('cron');
      return sendJson(res, 200, { ok: true, started, slot: scheduledSlot(), state: dailyFetchState, fetch: fetchStatus(), time: new Date().toISOString() });
    }
    if (u.pathname === '/api/admin-fetch' && req.method === 'POST') {
      if (!adminRateOk(visitorKey(req))) return sendJson(res, 429, { ok: false, code: 'rate', error: 'طلبات كثيرة. انتظر قليلاً.' });
      const token = String(req.headers['x-admin-token'] || '');
      if (!verifyAdminToken(token)) return sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'غير مصرّح.' });
      runDailyFetch('manual');
      return sendJson(res, 202, { ok: true, started: true, fetch: fetchStatus() });
    }
    if (u.pathname === '/api/admin-login' && req.method === 'POST') {
      if (!adminRateOk(visitorKey(req))) return sendJson(res, 429, { ok: false, code: 'rate', error: 'طلبات كثيرة. انتظر قليلاً.' });
      let body;
      try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, e.status || 400, { ok: false, code: 'bad_request', error: 'طلب غير صالح.' }); }
      let expectedPass = ADMIN_PASS_DEFAULT;
      if (SUPABASE_URL && SUPABASE_KEY) {
        expectedPass = await getAdminPass(SUPABASE_KEY);
      }
      if (!safeEqual(body && body.password, expectedPass)) return sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'كلمة المرور غير صحيحة.' });
      return sendJson(res, 200, { ok: true, token: createAdminToken() });
    }
    if (u.pathname === '/api/ai-bets' && req.method === 'POST') return await handleAIBets(req, res);
    if (u.pathname === '/api/ai-coupon' && req.method === 'POST') return await handleAICoupon(req, res);
    if (u.pathname === '/api/admin-overrides' && req.method === 'GET') {
      if (!adminRateOk(visitorKey(req))) return sendJson(res, 429, { ok: false, code: 'rate', error: 'طلبات كثيرة. انتظر قليلاً.' });
      if (!SUPABASE_URL || !SUPABASE_KEY) return sendJson(res, 503, { ok: false, code: 'no_supabase', error: 'Supabase not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.' });
      const out = await handleAdminOverridesGet(SUPABASE_KEY);
      return sendJson(res, out.ok ? 200 : 500, out);
    }
    if (u.pathname === '/api/admin-overrides' && req.method === 'POST') {
      if (!adminRateOk(visitorKey(req))) return sendJson(res, 429, { ok: false, code: 'rate', error: 'طلبات كثيرة. انتظر قليلاً.' });
      if (!SUPABASE_URL || !SUPABASE_KEY) return sendJson(res, 503, { ok: false, code: 'no_supabase', error: 'Supabase not configured.' });
      let body;
      try { body = await readBody(req, 1024 * 1024); } catch (e) { return sendJson(res, e.status || 400, { ok: false, code: 'bad_request', error: 'طلب غير صالح.' }); }
      // auth: accept a valid session token (preferred) or the admin password (backward compat)
      const token = (req.headers['x-admin-token'] || (body && body.token) || '').toString();
      let authorized = verifyAdminToken(token);
      if (!authorized) {
        const expectedPass = SUPABASE_URL && SUPABASE_KEY ? await getAdminPass(SUPABASE_KEY) : ADMIN_PASS_DEFAULT;
        if (safeEqual(body && body.password, expectedPass)) authorized = true;
      }
      if (!authorized) return sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'كلمة المرور غير صحيحة.' });
      const out = await handleAdminOverridesPost(body, SUPABASE_KEY);
      return sendJson(res, out.ok ? 200 : 500, out);
    }
    if (u.pathname === '/api/admin-overrides' && req.method === 'DELETE') {
      if (!adminRateOk(visitorKey(req))) return sendJson(res, 429, { ok: false, code: 'rate', error: 'طلبات كثيرة. انتظر قليلاً.' });
      const token = String(req.headers['x-admin-token'] || '');
      if (!verifyAdminToken(token)) return sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'غير مصرّح.' });
      // delete a single match override or post
      if (!SUPABASE_URL || !SUPABASE_KEY) return sendJson(res, 503, { ok: false, code: 'no_supabase', error: 'Supabase not configured.' });
      const type = String(u.searchParams.get('type') || '').trim();
      const id = String(u.searchParams.get('id') || '').trim();
      if (!id) return sendJson(res, 400, { ok: false, code: 'bad_request', error: 'معرّف غير صالح.' });
      if (type === 'match') {
        await sbFetch(`kora_match_overrides?match_id=eq.${encodeURIComponent(id)}`, 'DELETE', null, SUPABASE_KEY);
      } else if (type === 'post') {
        await sbFetch(`kora_posts?id=eq.${encodeURIComponent(id)}`, 'DELETE', null, SUPABASE_KEY);
      } else {
        return sendJson(res, 400, { ok: false, code: 'bad_request', error: 'نوع غير صالح.' });
      }
      return sendJson(res, 200, { ok: true, deleted: id });
    }
    if (u.pathname === '/api/admin-overrides' && req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token' });
      return res.end();
    }
    if (u.pathname === '/api/admin-overrides' && (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE')) {
      return sendJson(res, 405, { ok: false, code: 'method_not_allowed', error: 'Method not allowed' });
    }
    if (u.pathname === '/api/ai-analyses' && req.method === 'GET') {
      const items = readAnalyses();
      const now = Date.now(), day = riyadhDay(now);
      // Today = permanent daily counter (deleted analyses still count as generated).
      const fromItems = items.filter((x) => { const t = Date.parse(x.generated_at); return isFinite(t) && riyadhDay(t) === day; }).length;
      const today = Math.max(Number(readDailyCounts()[day]) || 0, fromItems);
      return sendJson(res, 200, { ok: true, items, stats: { total: items.length, today, day, reset_at: new Date(nextReset(now)).toISOString() } });
    }
    if (u.pathname === '/api/ai-analyses' && req.method === 'DELETE') {
      const rid = String(u.searchParams.get('id') || '').trim();
      if (!rid) return sendJson(res, 400, { ok: false, code: 'bad_request', error: 'معرّف التحليل غير صالح.' });
      const list = readAnalyses();
      const next = list.filter((x) => x.id !== rid);
      if (next.length === list.length) return sendJson(res, 404, { ok: false, code: 'not_found', error: 'التحليل غير موجود.' });
      writeAnalyses(next);
      return sendJson(res, 200, { ok: true, deleted: rid, count: next.length });
    }
    if (u.pathname.startsWith('/api/')) return sendJson(res, 404, { ok: false, code: 'not_found', error: 'Not found' });
    return await serveStatic(req, res, u);
  } catch (e) {
    console.error('server error:', e && e.message);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server error');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ks = aiKeys();
  console.log(`KORA TIPS server on http://0.0.0.0:${PORT} — AI: ${ks.length ? `on (${AI_MODEL} @ ${AI_BASE_URL}, ${ks.length} key${ks.length > 1 ? 's' : ''})` : 'off (set AI_API_KEY or /tmp/ai-key)'} — football fetch: ${FOOTBALL_KEYS.length ? 'on' : 'off (set FOOTBALL_API_KEY)'} — daily limit: ${AI_DAILY_LIMIT}/visitor`);
  loadFetchState();
  scheduleDailyFetch();
  restoreDataFromSupabase()
    .catch((e) => console.error('[persist] restore error:', e.message))
    .finally(() => { loadFetchState(); maybeCatchUpFetch('startup'); scheduleResultsRefresh(); });
});

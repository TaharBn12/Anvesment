// Fetches API-Football predictions (which include team stats) for upcoming fixtures into data/predictions.json.
// Key is read from /tmp/football-api-key or env FOOTBALL_API_KEY (never written into the site).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

/* ---------- results mode: real final scores from LiveScore public API (no key) ---------- */
async function fetchResults() {
  const fixtures = JSON.parse(readFileSync('data/fixtures.json', 'utf8'));
  const preds = JSON.parse(readFileSync('data/predictions.json', 'utf8'));
  const byId = new Map(fixtures.map((x) => [String(x.fixture.id), x]));
  const fx = Object.keys(preds).map((id) => byId.get(id)).filter(Boolean);
  const dates = [...new Set(fx.map((x) => x.fixture.date.slice(0, 10)))];
  const pad = (d) => new Date(Date.parse(d + 'T00:00:00Z')).toISOString().slice(0, 10);
  const list = [...new Set(dates.flatMap((d) => [pad(d), new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10)]))];
  const evs = [];
  const riyadhDay = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v));
  const riyadhToday = riyadhDay(Date.now());
  const lsTime = (v) => { const s = String(v || ''); const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };
  // SportMonks results (optional): set SPORTMONKS_API_KEY (or SPORTMONKS_API_KEYS) in env.
  const smTokens = [process.env.SPORTMONKS_API_KEYS, process.env.SPORTMONKS_API_KEY]
    .flatMap((s) => String(s || '').split(/[\s,]+/)).filter(Boolean);
  if (smTokens.length) {
    const smToken = smTokens[0];
    for (const d of list) {
      try {
        const r = await fetch(`https://api.sportmonks.com/v3/football/fixtures/date/${d}?include=participants;scores`, { headers: { Authorization: smToken, Accept: 'application/json' } });
        if (!r.ok) throw new Error(`status ${r.status}`);
        const j = await r.json();
        for (const f of j.data || []) {
          const parts = f.participants || [];
          const home = parts.find((p) => p.meta?.location === 'home')?.name || String(f.name || '').split(' vs ')[0];
          const away = parts.find((p) => p.meta?.location === 'away')?.name || String(f.name || '').split(' vs ')[1];
          const cur = (f.scores || []).filter((s) => s.description === 'CURRENT');
          let h = null, a = null;
          for (const s of cur) {
            const loc = s.score?.participant;
            if (loc === 'home') h = s.score?.goals;
            if (loc === 'away') a = s.score?.goals;
          }
          const ft = Number(f.state_id) === 5 && h != null && a != null;
          evs.push({ cn: '', sn: 'sportmonks', t: Date.parse(f.starting_at || ''), e: { T1: [{ Nm: home }], T2: [{ Nm: away }], Eps: ft ? 'FT' : 'NS', Tr1: h, Tr2: a } });
        }
        console.log(`sportmonks ${d}: ${(j.data || []).length} fixtures`);
      } catch (e) { console.log(`sportmonks ${d}: ${e.message}`); }
    }
  }
  for (const d of list) {
    const r = await fetch(`https://prod-public-api.livescore.com/v1/api/app/date/soccer/${d.replace(/-/g, '')}/0?MD=1`, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36' } });
    if (!r.ok) throw new Error(`livescore ${d}: ${r.status}`);
    const j = await r.json();
    for (const s of j.Stages || []) for (const e of s.Events || []) evs.push({ cn: s.Cnm, sn: s.Snm, t: lsTime(e.Esd), e });
  }
  // Team-name aliases where the two providers spell the same club differently.
  const ALIAS = {
    '1556745': ['Hearts', 'Hibernian'], '1557104': ['Hamilton Academical', 'Airdrieonians'],
    '1558722': ['Oud-Heverlee Leuven', 'Westerlo'], '1601673': ['S.S. Arezzo', 'L.R. Vicenza'],
    '1657503': ['Union Touarga Sport', 'Renaissance Club Zemamra'], '1657505': ['COD Meknes', 'MAS Fes'],
  };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const STOP = new Set(['fc', 'afc', 'cf', 'sc', 'ac', 'club', 'calcio', 'united', 'utd', 'city', 'the', 'de', 'cd', 'ca', 'fk', 'sk', 'sv', 'kv', 'kvc', 'cs', 'sport', 'sporting', 'athletic', 'atletico', 'real', 'olympique', 'olympic']);
  const toks = (s) => norm(s).split(' ').filter((w) => w && !STOP.has(w));
  const sim = (a, b) => { const A = new Set(toks(a)), B = new Set(toks(b)); if (!A.size || !B.size) return 0; let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i); };
  const simStr = (a, b) => { if (norm(a) === norm(b)) return 1; const x = norm(a), y = norm(b); if (x && y && (x.includes(y) || y.includes(x))) return 0.9; return sim(a, b); };
  const outPath = 'data/results.json';
  const out = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};
  let added = 0, pending = 0, missing = [];
  for (const x of fx) {
    const id = String(x.fixture.id);
    const hName = x.teams.home.name, aName = x.teams.away.name;
    let hit = null;
    if (ALIAS[id]) {
      const [ah, aa] = ALIAS[id].map(norm);
      hit = evs.find((v) => norm(v.e.T1?.[0]?.Nm) === ah && norm(v.e.T2?.[0]?.Nm) === aa);
    } else {
      const cn = String(x.league.country).toLowerCase().replace(/[^a-z]/g, '');
      const cand = [];
      for (const v of evs) {
        const ecn = String(v.cn || '').toLowerCase().replace(/[^a-z]/g, '');
        if (cn && ecn && !cn.includes(ecn) && !ecn.includes(cn)) continue;
        const sh = simStr(hName, v.e.T1?.[0]?.Nm), sa = simStr(aName, v.e.T2?.[0]?.Nm);
        const sc = sh + sa;
        if (sh >= 0.5 && sa >= 0.5 && sc >= 1.2) cand.push({ sc, v });
      }
      cand.sort((p, q) => q.sc - p.sc);
      if (cand.length && (!cand[1] || cand[1].sc < cand[0].sc)) hit = cand[0].v;
    }
    if (!hit) { if (riyadhDay(x.fixture.date) >= riyadhToday) delete out[id]; missing.push(id); continue; }
    const e = hit.e;
    if (e.Eps === 'FT' && Number.isFinite(Number(e.Tr1)) && Number.isFinite(Number(e.Tr2)) && e.Tr1 !== undefined && e.Tr2 !== undefined && e.Tr1 !== null && e.Tr2 !== null) {
      const rec = { h: Number(e.Tr1), a: Number(e.Tr2), status: 'FT' };
      // If the real kickoff (from the results source) falls on a different Riyadh day than the API fixture date, keep the real date.
      const evDay = Number.isFinite(hit.t) ? riyadhDay(hit.t) : '';
      if (evDay && evDay !== riyadhDay(x.fixture.date)) rec.date = evDay;
      if (!out[id] || out[id].h !== rec.h || out[id].a !== rec.a || out[id].date !== rec.date) added++;
      out[id] = rec;
    } else { if (riyadhDay(x.fixture.date) >= riyadhToday) delete out[id]; pending++; }
  }
  writeFileSync(outPath, JSON.stringify(out, null, 1));
  console.log(`results: ${Object.keys(out).length} finished saved (${added} new), ${pending} not finished, ${missing.length} without a source match.`);
}
if (process.argv[2] === 'results') { await fetchResults(); process.exit(0); }

function loadKeys() {
  const out = [];
  for (const src of [process.env.FOOTBALL_API_KEYS, process.env.FOOTBALL_API_KEY]) {
    if (src) out.push(...src.split(/[\s,]+/).filter(Boolean));
  }
  // One key per line in /tmp/football-api-key (lines starting with # are comments).
  if (existsSync('/tmp/football-api-key')) {
    out.push(...readFileSync('/tmp/football-api-key', 'utf8').split(/[\s,]+/).filter((x) => x && !x.startsWith('#')));
  }
  return [...new Set(out)];
}
const keys = loadKeys().map((key) => ({ key, label: key.slice(0, 6) + '…', remaining: null, dead: false }));
if (!keys.length) { console.error('No API key.'); process.exit(1); }
const BASE = 'https://v3.football.api-sports.io';
let keyCursor = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PACE = 6300; // ~9.5 calls per minute per key (limit 10/min)
const keyUsable = (k) => !k.dead && (k.remaining === null || k.remaining > 0);
const hasQuota = () => keys.some(keyUsable);
const remText = () => keys.map((k) => `${k.label}:${k.dead ? 'out' : k.remaining ?? '?'}`).join(' ');
function nextKey() {
  for (let i = 0; i < keys.length; i++) {
    const idx = (keyCursor + i) % keys.length;
    if (keyUsable(keys[idx])) { keyCursor = (idx + 1) % keys.length; return keys[idx]; }
  }
  return null;
}

async function api(path) {
  const maxTries = Math.max(8, keys.length * 2 + 2);
  for (let attempt = 0; attempt < maxTries; attempt++) {
    const k = nextKey();
    if (!k) throw new Error(`${path}: all API keys are out of quota`);
    const res = await fetch(`${BASE}${path}`, { headers: { 'x-apisports-key': k.key } });
    const rem = res.headers.get('x-ratelimit-requests-remaining');
    if (rem !== null && rem !== '' && Number.isFinite(Number(rem))) k.remaining = Number(rem);
    let json = null;
    try { json = await res.json(); } catch {}
    if (res.status === 429) { console.log(`key ${k.label}: per-minute limit (${path}), wait`); await sleep(20000); continue; }
    if (!json) { console.log(`key ${k.label}: bad response (status ${res.status}), switch key`); k.remaining = 0; k.dead = true; continue; }
    if (json.errors && Object.keys(json.errors).length) {
      const e = JSON.stringify(json.errors);
      if (/free plans|quota|request limit|reached/i.test(e)) { console.log(`key ${k.label}: quota done, switch key`); k.remaining = 0; k.dead = true; continue; }
      if (/rate/i.test(e)) { console.log(`key ${k.label}: rate limit (${path}), wait`); await sleep(20000); continue; }
      if (/invalid|forbidden|unauthorized|suspended|not subscribed/i.test(e)) { console.log(`key ${k.label}: key rejected (${e}), switch key`); k.dead = true; continue; }
      throw new Error(`${path}: ${e}`);
    }
    return json;
  }
  throw new Error(`${path}: failed after retries`);
}

const INJURIES_ONLY = process.argv[2] === 'injuries';
const DAY_MODE = process.argv[2] === 'day';
const riyadhDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const TODAY_R = riyadhDate(Date.now()), TOMORROW_R = riyadhDate(Date.now() + 864e5), YESTERDAY_R = riyadhDate(Date.now() - 864e5);
if (DAY_MODE) {
  // Daily refresh: add/update fixtures for today and tomorrow (Riyadh time). Old fixtures are never removed.
  const fixPath = 'data/fixtures.json';
  const all = JSON.parse(readFileSync(fixPath, 'utf8'));
  const idx = new Map(all.map((f) => [String(f.fixture.id), f]));
  let addedF = 0;
  for (const d of [TODAY_R, TOMORROW_R]) {
    const j = await api(`/fixtures?date=${d}`);
    const rows = j.response || [];
    for (const f of rows) { const id = String(f.fixture.id); if (idx.has(id)) Object.assign(idx.get(id), f); else { all.push(f); idx.set(id, f); addedF++; } }
    console.log(`fixtures ${d}: ${rows.length} rows (${addedF} new in total), quota ${remText()}`);
  }
  writeFileSync(fixPath, JSON.stringify(all));
  console.log(`fixtures.json: ${all.length} fixtures total (old ones kept)`);
  // Yesterday's final scores from API-Football (keeps old fixture rows untouched, fills data/results.json).
  try {
    const resPath = 'data/results.json';
    const res = existsSync(resPath) ? JSON.parse(readFileSync(resPath, 'utf8')) : {};
    const j = await api(`/fixtures?date=${YESTERDAY_R}`);
    const rows = j.response || [];
    let addedR = 0;
    for (const f of rows) {
      const sh = f.fixture?.status?.short;
      const gh = f.goals?.home, ga = f.goals?.away;
      if (!['FT', 'AET', 'PEN'].includes(sh) || !Number.isFinite(gh) || !Number.isFinite(ga)) continue;
      const id = String(f.fixture.id);
      if (!res[id] || res[id].h !== gh || res[id].a !== ga) addedR++;
      res[id] = { h: gh, a: ga, status: 'FT' };
    }
    writeFileSync(resPath, JSON.stringify(res, null, 1));
    console.log(`results ${YESTERDAY_R}: ${rows.length} rows, ${addedR} new finished saved, quota ${remText()}`);
  } catch (e) { console.log('yesterday results failed:', e.message); }
}
const fixtures = JSON.parse(readFileSync('data/fixtures.json', 'utf8'));

// League priority (league id → rank) for choosing which predictions to fetch within the daily quota.
const PRIORITY = [
  39, 40, 41, 42,                    // England: PL, Championship, League One, League Two
  136,                               // Italy: Serie B
  94, 96,                            // Portugal: Primeira, Taça de Portugal
  144,                               // Belgium: Jupiler Pro League
  179, 180, 183, 184,                // Scotland
  307, 308, 309,                     // Saudi Arabia: Pro League, Division 1, Division 2
  233, 714,                          // Egypt: Premier League, Cup
  200, 201,                          // Morocco
  202,                               // Tunisia
  186, 187,                          // Algeria
  188, 190,                          // Australia
  296, 297,                          // Thailand
  274,                               // Indonesia
  303,                               // UAE
  17,                                // AFC Champions League Elite
  102, 380, 398, 824, 382,           // Japan, Hong Kong, Bangladesh, Qatar, Israel
  408, 110, 407,                     // Northern Ireland, Wales
  542, 425, 387, 406, 584, 567, 405, 762, 322, 162, 887, 496, 667, 10, // other leagues in the current window
  43, 50, 51, 588, 363, 1196,        // England National League + others
];
const rankOf = (f) => { const i = PRIORITY.indexOf(f.league.id); return i === -1 ? 999 : i; };
const dayRank = (f) => (DAY_MODE ? [TODAY_R, TOMORROW_R].indexOf(riyadhDate(f.fixture.date)) : 0);

const ns = fixtures.filter((f) => ['NS', 'TBD'].includes(f.fixture.status.short))
  .filter((f) => !DAY_MODE || [TODAY_R, TOMORROW_R].includes(riyadhDate(f.fixture.date)))
  .sort((a, b) => dayRank(a) - dayRank(b) || rankOf(a) - rankOf(b) || a.fixture.timestamp - b.fixture.timestamp);

const predPath = 'data/predictions.json';
const preds = existsSync(predPath) ? JSON.parse(readFileSync(predPath, 'utf8')) : {};
let todo = ns.filter((f) => !preds[String(f.fixture.id)]);

if (!INJURIES_ONLY) {
  // Read the current quota of every key first.
  for (const k of keys) {
    try {
      const res = await fetch(`${BASE}/status`, { headers: { 'x-apisports-key': k.key } });
      const j = await res.json().catch(() => null);
      if (j && j.errors && Object.keys(j.errors).length) { k.dead = true; k.remaining = 0; }
      else if (j?.response?.requests) k.remaining = j.response.requests.limit_day - j.response.requests.current;
      console.log(`key ${k.label}: remaining ${k.dead ? 0 : (k.remaining ?? '?')}${k.dead ? ' (out today)' : ''}`);
    } catch (e) { console.log(`key ${k.label}: status failed (${e.message})`); }
  }
  console.log(`Quota total: ${remText()}`);

  // Also make sure the previously fetched EPL prediction is kept (fetched manually earlier).
  if (!preds['1557527'] && existsSync('/tmp/pred.json')) {
    try { preds['1557527'] = JSON.parse(readFileSync('/tmp/pred.json', 'utf8')).response[0]; } catch {}
  }

  let n = 0;
  for (const f of todo) {
    if (!hasQuota()) { console.log('Quota reached, stop.'); break; }
    const id = String(f.fixture.id);
    try {
      const j = await api(`/predictions?fixture=${id}`);
      if (j.response?.[0]) { preds[id] = j.response[0]; n++; }
      else console.log(`no prediction for ${id}`);
    } catch (e) {
      console.log(`pred ${id}: ${e.message}`);
      if (!hasQuota()) break;
    }
    if (n % 5 === 0) { writeFileSync(predPath, JSON.stringify(preds)); console.log(`${Object.keys(preds).length} saved, quota ${remText()}`); }
    await sleep(PACE);
  }
  writeFileSync(predPath, JSON.stringify(preds));
}

// Fetch injuries for predicted fixtures with any remaining quota (data/injuries.json, optional for the build).
const injPath = 'data/injuries.json';
const injs = existsSync(injPath) ? JSON.parse(readFileSync(injPath, 'utf8')) : {};
let ni = 0;
let done = 0;
if (INJURIES_ONLY) console.log(`injuries mode with keys: ${keys.length}`);
const fixById = new Map(fixtures.map((f) => [String(f.fixture.id), f]));
const injIds = Object.keys(preds).filter((id) => {
  if (!DAY_MODE) return true;
  const f = fixById.get(id);
  return f && [TODAY_R, TOMORROW_R].includes(riyadhDate(f.fixture.date));
});
for (const id of injIds) {
  if (injs[id]) continue;
  if (!hasQuota()) break;
  try {
    const j = await api(`/injuries?fixture=${id}`);
    injs[id] = (j.response || []).map((x) => ({ player: { id: x.player?.id, name: x.player?.name, reason: x.player?.reason }, team: { id: x.team?.id, name: x.team?.name } }));
    ni++; done++;
    console.log(`inj ${id}: ${injs[id].length} entries, quota ${remText()}`);
    if (ni % 5 === 0) writeFileSync(injPath, JSON.stringify(injs));
  } catch (e) {
    console.log(`inj ${id}: ${e.message}`);
    if (!hasQuota()) break;
  }
  await sleep(PACE);
}
if (ni) writeFileSync(injPath, JSON.stringify(injs));
console.log(`DONE. predictions=${Object.keys(preds).length} injuryFixtures=${Object.keys(injs).length} quota ${remText()}`);
if (DAY_MODE) {
  // Pull real final scores (LiveScore, no API-Football quota) so finished matches enter the results log.
  try { await fetchResults(); } catch (e) { console.log('results failed:', e.message); }
}

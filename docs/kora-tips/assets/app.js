/* KORA TIPS — shared client logic: admin overrides, picks tables, filters, bet builder, hit&win, progress */
(function () {
  const D = window.KT_DATA || { matches: [], leagues: [], posts: [], today: '', freeCount: 7, brand: 'KORA TIPS', model: 'KORA' };
  const OV_KEY = 'kt_overrides', USER_KEY = 'kt_user', SUBS_KEY = 'kt_subs';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = (x) => (isFinite(x) ? (Math.round(x * 100) / 100).toFixed(2) : '—');
  const pctTxt = (x) => Math.round(x * 100) + '%';

  // Published admin data (data/admin.json, exported from the admin panel) + local browser overrides on top.
  const SCRIPT_BASE = (() => { try { return (document.currentScript && document.currentScript.src || location.href).replace(/assets\/[^\/?#]+.*$/, ''); } catch { return ''; } })();
  const API_BASE = (() => { try { const cfg = (window.KORA_API_BASE || localStorage.getItem('kt_api_base') || '').trim(); if (cfg) return cfg.replace(/\/+$/, '') + '/'; } catch {} return SCRIPT_BASE; })();
  let BASE_OV = null;
  async function loadBase() {
    // Try the live backend first (Supabase-backed overrides), then the published admin.json file.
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
  function saveOV(o) { try { localStorage.setItem(OV_KEY, JSON.stringify(o)); } catch {} }

  const CODES = ['H', 'D', 'A', '1X', 'X2', '12', 'O25', 'U25', 'BTTS', 'BTTSN'];
  function codeProb(code, m) {
    const p = m.p || {};
    switch (code) {
      case 'H': return p.h; case 'D': return p.d; case 'A': return p.a;
      case '1X': return p.dc1x; case 'X2': return p.dcx2; case '12': return p.dc12;
      case 'O25': return p.o25; case 'U25': return p.u25;
      case 'BTTS': return p.btts; case 'BTTSN': return p.bttsNo;
    }
    return 0;
  }
  function codeLabel(code, m) {
    switch (code) {
      case 'H': return 'فوز ' + m.h.name;
      case 'D': return 'تعادل';
      case 'A': return 'فوز ' + m.a.name;
      case '1X': return 'فوز ' + m.h.name + ' أو تعادل';
      case 'X2': return 'فوز ' + m.a.name + ' أو تعادل';
      case '12': return 'لا تعادل';
      case 'O25': return 'أكثر من 2.5 هدف';
      case 'U25': return 'أقل من 2.5 هدف';
      case 'BTTS': return 'الفريقان يسجلان: نعم';
      case 'BTTSN': return 'الفريقان يسجلان: لا';
    }
    return code;
  }
  const codeShort = { H: '1', D: 'X', A: '2', '1X': '1X', X2: 'X2', '12': '12', O25: 'O2.5', U25: 'U2.5', BTTS: 'Yes', BTTSN: 'No' };

  function confClass(c) { return c >= 8 ? 'hi' : c >= 6.5 ? 'mid' : 'lo'; }

  // Effective match = built data + admin override
  function eff(m, ov) {
    ov = ov || readOV();
    const o = (ov.matches && ov.matches[m.id]) || {};
    const code = CODES.includes(o.tip) ? o.tip : m.tip.code;
    const prob = codeProb(code, m);
    const conf = o.conf != null && o.conf !== '' && isFinite(o.conf) ? Number(o.conf) : Math.min(9.9, Math.max(4, Math.round((0.45 + prob * 10.2) * 10) / 10));
    const result = o.result || m.res || '';
    let grade = null;
    if (result) grade = gradeTip(code, result);
    const free = o.free != null ? !!o.free : m.free;
    return Object.assign({}, m, {
      tip: { code, label: codeLabel(code, m), short: codeShort[code], odd: prob > 0 ? 1 / prob : 0, prob, conf },
      free,
      banker: o.banker != null ? !!o.banker : (m.banker || conf >= 8.0),
      locked: o.locked != null ? !!o.locked : !free,
      result, grade,
    });
  }

  function gradeKey(key, res) {
    const mm = String(res || '').match(/(\d+)\s*[-:]\s*(\d+)/);
    if (!mm) return null;
    const hs = +mm[1], as = +mm[2];
    const r = hs > as ? 'H' : hs === as ? 'D' : 'A';
    const tot = hs + as, btts = hs > 0 && as > 0;
    switch (key) {
      case 'H': return r === 'H'; case 'D': return r === 'D'; case 'A': return r === 'A';
      case '1X': return r === 'H' || r === 'D'; case 'X2': return r === 'A' || r === 'D'; case '12': return r !== 'D';
      case 'O25': return tot > 2.5; case 'U25': return tot < 2.5;
      case 'BTTS': return btts; case 'BTTSN': return !btts;
      case 'O15': return tot > 1.5; case 'O35': return tot > 3.5; case 'O45': return tot > 4.5;
      case 'MG_H1': return hs - as === 1; case 'MG_H2': return hs - as >= 2; case 'MG_D': return hs === as;
      case 'MG_A1': return as - hs === 1; case 'MG_A2': return as - hs >= 2;
      case 'TH05': return hs > 0; case 'TH15': return hs >= 2; case 'TA05': return as > 0; case 'TA15': return as >= 2;
      case 'EVEN': return tot % 2 === 0; case 'ODD': return tot % 2 === 1;
    }
    const cs = String(key).match(/^CS_(\d+)_(\d+)$/);
    if (cs) return +cs[1] === hs && +cs[2] === as;
    return null;
  }
  function gradeTip(code, res) { return gradeKey(code, res); }

  function logo(t) { return t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ''; }

  function matchHref(m) { return `${SCRIPT_BASE}matches/${m.id}.html`; }
  function teamHref(id) { return `${SCRIPT_BASE}teams/${id}.html`; }

  // One row of a picks table
  function rowHTML(m, opts) {
    opts = opts || {};
    const tip = m.tip;
    const isFree = opts.freeList ? true : m.free;
    const hide = !isFree && m.locked && !opts.reveal;
    const gradeHtml = hide ? '' : (m.grade === true ? '<span class="grade w">فاز ✓</span>' : m.grade === false ? '<span class="grade l">خسر ✗</span>' : '');
    const resHtml = hide || !m.result ? '' : `<span class="score-res ltr">${esc(m.result)}</span>`;
    const pickGrade = (code) => {
      if (hide || !m.result) return '';
      const g = gradeKey(code, m.result);
      return g === true ? `<span class="grade w sm" data-g="${code}">فاز ✓</span>` : g === false ? `<span class="grade l sm" data-g="${code}">خسر ✗</span>` : '';
    };
    const pick1 = m.pick1 || 'H', pick2 = m.pick2 || 'O25', pick3 = m.pick3 || 'BTTS';
    const c = tip.conf;
    return `<tr data-id="${m.id}" data-href="${matchHref(m)}">
      <td class="t-hour ltr">${esc(m.time.slice(0, 2))}<small>${esc(m.time.slice(3, 5))}</small></td>
      <td><div class="t-teams">
        <span class="t-team">${logo(m.h)}<a class="team-link" href="${teamHref(m.h.id)}">${esc(m.h.name)}</a></span>
        <span class="t-team">${logo(m.a)}<a class="team-link" href="${teamHref(m.a.id)}">${esc(m.a.name)}</a></span>
        <span class="t-league">${esc(m.lg.c)} · ${esc(m.lg.name)}</span>
      </div></td>
      <td class="ltr" style="white-space:nowrap"><span class="odd ${pick1 === 'H' ? 'on' : ''}">${num(1 / m.p.h)}</span> <span class="odd ${pick1 === 'D' ? 'on' : ''}">${num(1 / m.p.d)}</span> <span class="odd ${pick1 === 'A' ? 'on' : ''}">${num(1 / m.p.a)}</span></td>
      <td><div class="mk"><span class="code">${codeShort[pick1]}</span><span class="odd ${pick1 === 'H' || pick1 === 'D' || pick1 === 'A' ? 'on' : ''}">${num(1 / Math.max(codeProb(pick1, m), 0.01))}</span>${pickGrade(pick1)}</div></td>
      <td><div class="mk"><span class="code">${codeShort[pick2]}</span><span class="odd">${num(1 / Math.max(codeProb(pick2, m), 0.01))}</span>${pickGrade(pick2)}</div></td>
      <td><div class="mk"><span class="code">${codeShort[pick3]}</span><span class="odd">${num(1 / Math.max(codeProb(pick3, m), 0.01))}</span>${pickGrade(pick3)}</div></td>
      <td class="${hide ? 'locked' : ''}">${hide
        ? `<span class="best"><b>🔒 مقفل</b><small>اشترك للاطلاع</small></span>`
        : `<span class="best"><b>${esc(tip.label)}</b><small>${codeShort[tip.code]} · ${num(tip.odd)} · ${pctTxt(tip.prob)}</small></span>`}${gradeHtml}${resHtml}</td>
      <td class="${hide ? 'locked' : ''}"><span class="conf ${confClass(c)}">${c.toFixed(1)}</span></td>
    </tr>`;
  }

  function tableHTML(rows, opts) {
    return `<div class="picks-wrap"><table class="picks"><thead><tr>
      <th style="text-align:center">الوقت</th><th>المباراة</th><th class="ltr">1 · X · 2</th><th class="ltr">1X2</th><th class="ltr">O/U</th><th class="ltr">BTTS</th><th>أفضل توقع</th><th>الثقة</th>
    </tr></thead><tbody>${rows.map((m) => rowHTML(m, opts)).join('') || `<tr><td colspan="8" class="empt" style="padding:26px;text-align:center">لا توجد مباريات في هذا اليوم.</td></tr>`}</tbody></table></div>`;
  }

  function bindRows(root) {
    $$('tr[data-href]', root).forEach((tr) => tr.addEventListener('click', (e) => {
      if (e.target.closest('button,a,input')) return;
      location.href = tr.dataset.href;
    }));
  }

  function allEff() {
    const ov = readOV();
    const list = D.matches.map((m) => eff(m, ov));
    const n = Number(ov.settings?.freeCount);
    if (n > 0) {
      const byDate = {};
      list.forEach((m) => { (byDate[m.date] = byDate[m.date] || []).push(m); });
      Object.values(byDate).forEach((arr) => {
        arr.sort((a, b) => b.tip.conf - a.tip.conf).forEach((m, i) => {
          const o = (ov.matches && ov.matches[m.id]) || {};
          if (o.free == null) m.free = i < n;
          if (o.locked == null) m.locked = !m.free;
        });
      });
    }
    return list;
  }

  /* ---------- home / tables ---------- */
  function initTables() {
    const ov = readOV();
    const all = allEff();
    $$('[data-day-tab]').forEach((b) => b.addEventListener('click', () => {
      $$('[data-day-tab]').forEach((x) => x.classList.toggle('active', x === b));
      $$('[data-day-panel]').forEach((p) => { p.hidden = p.dataset.dayPanel !== b.dataset.dayTab; });
    }));
    // home: free picks for yesterday / today / tomorrow
    $$('[data-table]').forEach((el) => {
      const date = el.dataset.table, mode = el.dataset.mode || 'free';
      const day = all.filter((m) => m.date === date);
      if (mode === 'free') {
        const rows = day.filter((m) => m.free).sort((a, b) => b.tip.conf - a.tip.conf);
        el.innerHTML = tableHTML(rows, { freeList: true });
      } else {
        const rows = day.slice().sort((a, b) => (b.free - a.free) || (b.tip.conf - a.tip.conf) || a.ts - b.ts);
        el.innerHTML = tableHTML(rows, { showAll: true, reveal: !!ov.settings?.revealAll });
      }
      bindRows(el);
      const cnt = $('[data-count="' + el.dataset.table + '"]');
      if (cnt) cnt.textContent = day.filter((m) => mode === 'free' ? m.free : true).length;
    });
    // league page tables
    $$('[data-league-table]').forEach((el) => {
      const id = String(el.dataset.leagueTable);
      const rows = all.filter((m) => String(m.lg.id) === id).sort((a, b) => a.ts - b.ts);
      el.innerHTML = tableHTML(rows, { showAll: true, reveal: true });
      bindRows(el);
    });
    // bet of the day
    $$('[data-bod]').forEach((el) => {
      const rows = all.filter((m) => m.date === el.dataset.bod && m.banker).sort((a, b) => b.tip.conf - a.tip.conf);
      el.innerHTML = tableHTML(rows, { showAll: true, reveal: true });
      bindRows(el);
    });
  }

  /* ---------- all matches page ---------- */
  function initAllMatches() {
    const root = $('#am-root'); if (!root) return;
    const all = allEff();
    const tabs = $$('[data-am-date]');
    let date = root.dataset.date || D.today, country = 'all';
    const list = $('#am-list'), side = $('#am-countries');
    function countries() {
      const map = new Map();
      all.filter((m) => m.date === date).forEach((m) => map.set(m.lg.c, (map.get(m.lg.c) || 0) + 1));
      return [...map.entries()].sort((a, b) => b[1] - a[1]);
    }
    function drawSide() {
      if (!side) return;
      const cs = countries();
      const total = all.filter((m) => m.date === date).length;
      side.innerHTML = `<div class="side-title">الدول</div><div class="c-list">
        <button class="c-item ${country === 'all' ? 'active' : ''}" data-c="all"><span>🌍 كل الدول</span><span class="n">${total}</span></button>
        ${cs.map(([c, n]) => `<button class="c-item ${country === c ? 'active' : ''}" data-c="${esc(c)}"><span>${esc(c)}</span><span class="n">${n}</span></button>`).join('')}
      </div>`;
      $$('.c-item', side).forEach((b) => b.addEventListener('click', () => { country = b.dataset.c; draw(); }));
    }
    function draw() {
      const day = all.filter((m) => m.date === date);
      const shown = country === 'all' ? day : day.filter((m) => m.lg.c === country);
      const free = day.filter((m) => m.free).sort((a, b) => b.tip.conf - a.tip.conf);
      const rest = shown.filter((m) => !m.free).sort((a, b) => b.tip.conf - a.tip.conf || a.ts - b.ts);
      const ov = readOV();
      $('#am-count').textContent = free.length;
      $('#am-free').innerHTML = tableHTML(free.filter((m) => country === 'all' || m.lg.c === country), { freeList: true });
      $('#am-rest').innerHTML = tableHTML(rest, { showAll: true, reveal: !!ov.settings?.revealAll });
      bindRows($('#am-free')); bindRows($('#am-rest'));
      $('#am-rest-count').textContent = rest.length;
      $('#am-leagues-n').textContent = new Set(day.map((m) => m.lg.id)).size;
      $('#am-total').textContent = day.length;
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.amDate === date));
      drawSide();
    }
    tabs.forEach((t) => t.addEventListener('click', () => { date = t.dataset.amDate; country = 'all'; draw(); }));
    const inp = $('#am-search');
    if (inp) inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { draw(); return; }
      const hits = all.filter((m) => (m.h.name + ' ' + m.a.name + ' ' + m.lg.name + ' ' + m.lg.c).toLowerCase().includes(q));
      $('#am-free').innerHTML = tableHTML(hits, { showAll: true, reveal: true });
      $('#am-rest').innerHTML = '';
      bindRows($('#am-free'));
    });
    draw();
  }

  /* ---------- bet builder ---------- */
  function initBuilder() {
    const root = $('#bb-root'); if (!root) return;
    const all = allEff();
    const MKTS = { H: 'فوز المضيف (1)', D: 'تعادل (X)', A: 'فوز الضيف (2)', '1X': 'مضيف أو تعادل (1X)', X2: 'ضيف أو تعادل (X2)', '12': 'لا تعادل (12)', O25: 'أكثر من 2.5 هدف', U25: 'أقل من 2.5 هدف', BTTS: 'الفريقان يسجلان: نعم', BTTSN: 'الفريقان يسجلان: لا' };
    const SAVE_KEY = 'kt_bb_inputs';
    const mkBox = $('#bb-markets');
    mkBox.innerHTML = Object.entries(MKTS).map(([k, v]) => `<label class="chip" style="cursor:pointer"><input type="checkbox" value="${k}" ${['H', 'A', '1X', 'O25', 'BTTS'].includes(k) ? 'checked' : ''} style="margin-inline-end:6px">${v}</label>`).join('');

    // Restore the last settings used in this browser.
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch {}
    const setVal = (sel, val) => { const el = $(sel); if (el && val != null && val !== '') el.value = val; };
    if (saved.day) setVal('#bb-day', saved.day);
    if (isFinite(saved.target)) setVal('#bb-target', saved.target);
    if (saved.want != null) setVal('#bb-count', String(saved.want));
    if (isFinite(saved.minOdd)) setVal('#bb-min', saved.minOdd);
    if (isFinite(saved.minConf)) setVal('#bb-conf', saved.minConf);
    if (Array.isArray(saved.markets)) $$('#bb-markets input').forEach((i) => { i.checked = saved.markets.includes(i.value); });
    if (typeof saved.note === 'string') setVal('#bb-note', saved.note);

    function inputs() {
      const checked = $$('#bb-markets input:checked').map((i) => i.value);
      return {
        day: ($('#bb-day') && $('#bb-day').value) || D.today,
        target: Math.max(1.05, Number($('#bb-target').value) || 2),
        want: Math.max(1, Number($('#bb-count').value) || 4),
        minOdd: Math.max(1.01, Number($('#bb-min').value) || 1.01),
        minConf: Math.min(10, Math.max(0, Number($('#bb-conf').value) || 0)),
        markets: checked,
        codes: checked.length ? checked : ['1X'],
        note: (($('#bb-note') && $('#bb-note').value) || '').trim().slice(0, 400),
      };
    }
    function saveInputs(raw) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({
          day: raw.day, target: raw.target, want: raw.want, minOdd: raw.minOdd, minConf: raw.minConf,
          markets: raw.markets, note: raw.note,
        }));
      } catch {}
    }

    let view = { ai: false, rows: [], odds: 1, n: 0 };

    function buildLocal() {
      const inp = inputs();
      const pool = [];
      all.filter((m) => m.date === inp.day).forEach((m) => {
        inp.codes.forEach((c) => {
          const p = codeProb(c, m); if (!p) return;
          const odd = 1 / p;
          const conf = Math.min(9.9, Math.max(4, Math.round((0.45 + p * 10.2) * 10) / 10));
          if (odd >= inp.minOdd - 1e-9 && conf >= inp.minConf - 1e-9) pool.push({ m, code: c, p, odd, conf });
        });
      });
      pool.sort((a, b) => b.p - a.p);
      const used = new Set(); const slip = []; let odds = 1;
      for (const x of pool) {
        if (used.has(x.m.id)) continue;
        used.add(x.m.id); slip.push(x); odds *= x.odd;
        if (slip.length >= inp.want || odds >= inp.target) break;
      }
      view = { ai: false, rows: slip, odds, n: slip.length };
      render();
    }

    function render() {
      $('#bb-odds').textContent = Number(view.odds || 1).toFixed(2);
      $('#bb-n').textContent = view.n;
      if (!view.rows.length) {
        $('#bb-list').innerHTML = '<p class="empt" style="padding:16px 10px">لا توجد اختيارات تطابق الشروط. خفّض أقل سعر أو الثقة أو غيّر الأسواق أو اليوم.</p>';
        return;
      }
      if (view.ai) {
        $('#bb-list').innerHTML = `<div class="picks-wrap"><table class="picks" style="min-width:720px"><thead><tr><th>المباراة</th><th>الوقت</th><th>السوق</th><th>الاختيار</th><th class="ltr">السعر العادل</th><th>الثقة</th><th>السبب</th></tr></thead><tbody>
          ${view.rows.map((x) => `<tr data-href="matches/${esc(x.id)}.html"><td><div class="t-teams"><span class="t-team">${esc(x.home)}</span><span class="t-team">${esc(x.away)}</span><small class="t-league">${esc(x.league || '')}</small></div></td><td class="ltr">${esc(String(x.time || '').slice(0, 5))}</td><td>${esc(x.market || '')}</td><td><b>${esc(x.pick)}</b></td><td class="ltr"><span class="odd on">${(Number(x.odds) || 0).toFixed(2)}</span></td><td><span class="conf ${confClass(Number(x.confidence) || 0)}">${(Number(x.confidence) || 0).toFixed(1)}</span></td><td class="ai-reason-cell">${esc(x.reason || '')}</td></tr>`).join('')}
        </tbody></table></div>`;
      } else {
        $('#bb-list').innerHTML = `<div class="picks-wrap"><table class="picks" style="min-width:640px"><thead><tr><th>المباراة</th><th>السوق</th><th>الاختيار</th><th class="ltr">السعر العادل</th><th>الاحتمال</th><th>الثقة</th></tr></thead><tbody>
          ${view.rows.map((x) => `<tr data-href="${matchHref(x.m)}"><td><div class="t-teams"><span class="t-team">${logo(x.m.h)}${esc(x.m.h.name)}</span><span class="t-team">${logo(x.m.a)}${esc(x.m.a.name)}</span></div></td><td>${esc(MKTS[x.code])}</td><td><b>${esc(codeLabel(x.code, x.m))}</b></td><td class="ltr"><span class="odd on">${x.odd.toFixed(2)}</span></td><td class="ltr">${pctTxt(x.p)}</td><td><span class="conf ${confClass(x.conf)}">${x.conf.toFixed(1)}</span></td></tr>`).join('')}
        </tbody></table></div>`;
      }
      bindRows($('#bb-list'));
    }

    // Daily AI quota box for the coupon generator.
    const quotaEl = $('#bb-quota');
    let quotaFull = false;
    const aiBtn = $('#bb-ai');
    function renderQuota(q) {
      if (!quotaEl || !q || typeof q.limit !== 'number') return;
      quotaFull = q.remaining <= 0;
      quotaEl.hidden = false;
      quotaEl.className = 'ai-quota' + (quotaFull ? ' full' : '');
      quotaEl.innerHTML = quotaFull
        ? `انتهى حدك اليومي: <b>${esc(q.limit)}</b> توليداً بالذكاء الاصطناعي. يتجدّد الحد بعد منتصف الليل بتوقيت السعودية، ويمكنك استخدام التوليد التلقائي في أي وقت.`
        : `حدك اليومي: <b>${esc(q.remaining)}</b> من <b>${esc(q.limit)}</b> توليدات بالذكاء الاصطناعي متبقية لك اليوم (مشتركة مع تحليلات المباريات). يتجدّد الحد بعد منتصف الليل بتوقيت السعودية.`;
      if (aiBtn) { aiBtn.disabled = quotaFull; if (quotaFull) aiBtn.title = 'انتهى حدك اليومي'; }
    }

    let aiBusy = false;
    async function runAI() {
      if (aiBusy) return;
      const inp = inputs();
      saveInputs(inp);
      aiBusy = true; if (aiBtn) aiBtn.disabled = true;
      const out = $('#bb-ai-out'); out.hidden = false;
      out.innerHTML = '<div class="ai-loading"><span class="ai-spin" aria-hidden="true"></span><span>الذكاء الاصطناعي يدرس المباريات ويبني القسيمة حسب مدخلاتك...</span></div>';
      try {
        let r = null, j = null;
        try {
          r = await fetch(`${SCRIPT_BASE}api/ai-coupon`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ date: inp.day, target: inp.target, count: inp.want, minOdd: inp.minOdd, minConf: inp.minConf, markets: inp.codes, note: inp.note }),
          });
          try { j = await r.json(); } catch {}
        } catch { r = null; }
        if (!r) { out.innerHTML = '<div class="msg warn">تعذّر الاتصال بخدمة الذكاء الاصطناعي. تحقق من اتصالك ثم جرّب مرة أخرى.</div>'; return; }
        if (!r.ok || !j || !j.ok) {
          if (j && j.quota) renderQuota(j.quota);
          const msg = j ? (j.error || 'تعذّر توليد القسيمة الآن. جرّب مرة أخرى.') : 'خدمة التوليد بالذكاء الاصطناعي غير مشغّلة على هذا الخادم.';
          out.innerHTML = `<div class="msg warn">${esc(msg)}</div>`;
          return;
        }
        const d = j.data || {};
        const picks = d.picks || [];
        if (!picks.length) { out.innerHTML = '<div class="msg warn">لم يصل اقتراح صالح. جرّب مرة أخرى.</div>'; return; }
        view = { ai: true, rows: picks, odds: Number(d.total_odds) || picks.reduce((a, x) => a * (Number(x.odds) || 1), 1), n: picks.length };
        render();
        const when = j.generated_at ? new Date(j.generated_at) : null;
        const whenTxt = when && !isNaN(when) ? when.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '';
        out.innerHTML = [
          '<div class="ai-top">',
          '<span class="pill p">قسيمة مولّدة بالذكاء الاصطناعي</span>',
          d.risk_level ? `<span class="chip">مستوى المخاطرة: <b>${esc(d.risk_level)}</b></span>` : '',
          `<span class="chip">السعر الإجمالي: <b class="ltr">${(Number(d.total_odds) || 0).toFixed(2)}</b></span>`,
          `<span class="note">${esc(j.model || 'AI')}${whenTxt ? ' · ' + esc(whenTxt) : ''} · حسب مدخلاتك الحالية</span>`,
          '</div>',
          d.summary ? `<p class="ai-summary">${esc(d.summary)}</p>` : '',
          '<p class="note">الاختيارات وسبب كل اختيار في جدول «قسيمتك» أعلاه. السعر المعروض عادل = 1 ÷ الاحتمال. التوقع تقدير وليس ضماناً.</p>',
        ].join('');
        if (j.quota) renderQuota(j.quota);
      } finally {
        aiBusy = false;
        if (aiBtn) aiBtn.disabled = quotaFull;
      }
    }

    const onChange = () => {
      const inp = inputs(); saveInputs(inp);
      const out = $('#bb-ai-out'); if (out) { out.hidden = true; out.innerHTML = ''; }
      buildLocal();
    };
    ['#bb-target', '#bb-count', '#bb-min', '#bb-conf', '#bb-note', '#bb-day'].forEach((s) => {
      const el = $(s); if (!el) return;
      el.addEventListener('input', onChange); el.addEventListener('change', onChange);
    });
    $$('#bb-markets input').forEach((i) => i.addEventListener('change', onChange));
    if (aiBtn) aiBtn.addEventListener('click', runAI);
    $('#bb-copy').addEventListener('click', () => {
      const txt = view.ai
        ? view.rows.map((x) => `${x.home} × ${x.away} — ${x.market}: ${x.pick} @ ${(Number(x.odds) || 0).toFixed(2)}`).join('\n')
        : $$('#bb-list tbody tr').map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()).join('\n');
      navigator.clipboard?.writeText(txt || '').then(() => toast('تم نسخ القسيمة'), () => toast('تعذّر النسخ'));
    });
    buildLocal();
    fetch(`${SCRIPT_BASE}api/ai-status`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((s) => { if (s && s.ok && s.quota) renderQuota(s.quota); }).catch(() => {});
  }

  /* ---------- progress page ---------- */
  function initProgress() {
    const root = $('#pg-root'); if (!root) return;
    const all = allEff();
    const settled = all.filter((m) => m.result && m.grade !== null);
    const won = settled.filter((m) => m.grade === true).length;
    const rate = settled.length ? (won / settled.length * 100).toFixed(1) + '%' : '—';
    $('#pg-all-won').textContent = won;
    $('#pg-all-n').textContent = settled.length;
    $('#pg-all-rate').textContent = rate;
    const bank = all.filter((m) => m.banker);
    const bankSettled = bank.filter((m) => m.result && m.grade !== null);
    const bw = bankSettled.filter((m) => m.grade === true).length;
    $('#pg-bank-n').textContent = bank.length;
    $('#pg-bank-rate').textContent = bankSettled.length ? (bw / bankSettled.length * 100).toFixed(1) + '%' : '—';
    const byMarket = {};
    all.forEach((m) => { const k = codeShort[m.tip.code]; (byMarket[k] = byMarket[k] || { n: 0, sum: 0, w: 0, s: 0 }).n++; byMarket[k].sum += m.tip.prob * 100; if (m.grade === true) byMarket[k].w++; if (m.grade !== null) byMarket[k].s++; });
    $('#pg-markets').innerHTML = Object.entries(byMarket).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<tr><td><span class="tag ltr">${esc(k)}</span></td><td class="ltr">${v.n}</td><td class="ltr">${(v.sum / v.n).toFixed(1)}%</td><td class="ltr">${v.s ? (v.w / v.s * 100).toFixed(1) + '%' : '—'}</td></tr>`).join('');
    const rows = settled.sort((a, b) => b.ts - a.ts);
    $('#pg-rows').innerHTML = rows.length ? rows.map((m) => `<tr data-href="${matchHref(m)}">
      <td class="ltr">${esc(m.date)} <small style="color:var(--muted)">${esc(m.time)}</small></td>
      <td><div class="t-teams" style="min-width:170px"><span class="t-team">${esc(m.h.name)}</span><span class="t-team">${esc(m.a.name)}</span></div></td>
      <td>${esc(m.tip.label)}</td>
      <td class="ltr"><span class="conf ${confClass(m.tip.conf)}">${m.tip.conf.toFixed(1)}</span></td>
      <td class="ltr"><span class="score-res">${esc(m.result)}</span></td>
      <td>${m.grade ? '<span class="grade w">فاز ✓</span>' : '<span class="grade l">خسر ✗</span>'}</td>
    </tr>`).join('') : '<tr><td colspan="6" class="empt" style="padding:24px;text-align:center">لم تُسجَّل نتائج بعد. تظهر النتائج هنا تلقائياً بعد انتهاء المباريات، ويمكن للوحة الإدارة إضافتها أو تصحيحها.</td></tr>';
    bindRows($('#pg-rows'));
  }

  /* ---------- hit & win ---------- */
  function initHitWin() {
    const root = $('#hw-root'); if (!root) return;
    const all = allEff().filter((m) => m.date === D.today).slice(0, 10);
    const key = 'kt_hw_' + D.today;
    let picks = {}; try { picks = JSON.parse(localStorage.getItem(key) || '{}'); } catch {}
    $('#hw-list').innerHTML = all.map((m, i) => `<div class="hw-row">
      <span class="idx ltr">${i + 1}</span>
      <div><div class="t-team" style="font-size:14px"><span>${esc(m.h.name)}</span> <span style="color:var(--muted)">×</span> <span>${esc(m.a.name)}</span></div><small style="color:var(--muted)">${esc(m.lg.name)} · ${esc(m.time)}</small></div>
      <div class="hw-pick ltr" data-id="${m.id}">
        ${['H', 'D', 'A'].map((c) => `<button data-c="${c}" class="${picks[m.id] === c ? 'on' : ''}">${c === 'H' ? '1' : c === 'D' ? 'X' : '2'}</button>`).join('')}
      </div>
    </div>`).join('');
    $$('.hw-pick button', $('#hw-list')).forEach((b) => b.addEventListener('click', () => {
      const id = b.parentElement.dataset.id;
      picks[id] = b.dataset.c; localStorage.setItem(key, JSON.stringify(picks));
      $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b));
    }));
    const drawSlips = () => {
      let slips = []; try { slips = JSON.parse(localStorage.getItem('kt_hw_slips') || '[]'); } catch {}
      $('#hw-slips').innerHTML = slips.length ? slips.slice().reverse().map((s) => `<div class="hw-row"><span class="idx">${s.date}</span><div>${s.count} اختيارات — ${esc(s.picks.map((p) => p).join(' · '))}</div><span class="pill p">${s.id}</span></div>`).join('') : '<p class="empt">لا توجد قسائم بعد.</p>';
    };
    $('#hw-submit').addEventListener('click', () => {
      const ids = all.map((m) => m.id);
      const missing = ids.filter((id) => !picks[id]);
      if (missing.length) { toast(`باقي ${missing.length} مباريات بلا اختيار`); return; }
      const user = getUser();
      if (!user) { toast('سجّل الدخول أولاً'); setTimeout(() => location.href = 'login.html?next=hitandwin.html', 700); return; }
      const slip = { id: 'HW-' + Math.random().toString(36).slice(2, 7).toUpperCase(), date: D.today, user: user.name || user.email, picks: ids.map((id) => codeShort[picks[id]]), count: ids.length };
      let slips = []; try { slips = JSON.parse(localStorage.getItem('kt_hw_slips') || '[]'); } catch {}
      slips.push(slip); localStorage.setItem('kt_hw_slips', JSON.stringify(slips));
      toast('تم إرسال القسيمة'); drawSlips();
    });
    drawSlips();
  }

  /* ---------- match page: apply admin overrides ---------- */
  function patchMatch() {
    const el = $('#mtip'); if (!el) return;
    const id = el.dataset.id; const m = D.matches.find((x) => String(x.id) === String(id)); if (!m) return;
    const e = eff(m);
    const t = $('#mtip');
    t.querySelector('[data-tl]').textContent = e.tip.label;
    t.querySelector('[data-to]').textContent = e.tip.odd.toFixed(2);
    t.querySelector('[data-tc]').textContent = e.tip.conf.toFixed(1);
    const cc = t.querySelector('[data-tc]'); cc.className = 'conf ' + confClass(e.tip.conf);
    if (e.result) {
      const res = $('#mres');
      if (res) { const rm = String(e.result).match(/(\d+)\s*[-:]\s*(\d+)/); res.innerHTML = rm ? `${rm[2]}<i>:</i>${rm[1]}` : e.result; res.classList.remove('pending'); }
      const pill = $('#mstatus');
      if (pill) { pill.textContent = 'انتهت'; pill.className = 'status-pill ft'; }
      const g = $('#mgrade');
      if (g) g.innerHTML = e.grade === true ? '<span class="grade w">فاز ✓</span>' : e.grade === false ? '<span class="grade l">خسر ✗</span>' : '';
      $$('[data-g]').forEach((el) => {
        const v = gradeKey(el.dataset.g, e.result);
        el.innerHTML = v === true ? '<span class="grade w">فاز ✓</span>' : v === false ? '<span class="grade l">خسر ✗</span>' : '';
      });
    }
  }

  /* ---------- match page: AI bet generator ---------- */
  function initAIPredict() {
    const btn = $('#ai-predict-btn'), out = $('#ai-predict-out');
    if (!btn || !out) return;
    const id = btn.dataset.id || ($('#mtip') && $('#mtip').dataset.id);
    if (!id) return;
    const SKEY = 'kt_ai_' + id;
    const KEY_HINT = 'يحتاج الخادم إلى مفتاح خدمة ذكاء اصطناعي. ضعه في متغير AI_API_KEY أو في الملف /tmp/ai-key ثم أعد المحاولة.';
    let busy = false, hasResult = false;

    // Daily-limit box (clearly shows how many AI analyses the visitor has left today).
    const quotaEl = document.createElement('div');
    quotaEl.className = 'ai-quota'; quotaEl.id = 'ai-quota'; quotaEl.hidden = true;
    (btn.closest('.ai-panel') || btn.parentElement).insertBefore(quotaEl, out);
    function renderQuota(q) {
      if (!q || typeof q.limit !== 'number') return;
      const full = q.remaining <= 0;
      quotaEl.hidden = false;
      quotaEl.className = 'ai-quota' + (full ? ' full' : '');
      quotaEl.innerHTML = full
        ? `انتهى حدك اليومي: <b>${esc(q.limit)}</b> تحليلات بالذكاء الاصطناعي. يتجدّد الحد بعد منتصف الليل بتوقيت السعودية، ويمكنك مشاهدة التحليلات المحفوظة للمباريات في أي وقت.`
        : `حدك اليومي: <b>${esc(q.remaining)}</b> من <b>${esc(q.limit)}</b> تحليلات بالذكاء الاصطناعي متبقية لك اليوم. يتجدّد الحد بعد منتصف الليل بتوقيت السعودية.`;
      const rg = $('#ai-regen-btn');
      if (rg) { rg.disabled = full; if (full) rg.title = 'انتهى حدك اليومي'; }
    }

    const spinnerHtml = (txt) => `<div class="ai-loading"><span class="ai-spin" aria-hidden="true"></span><span>${esc(txt)}</span></div>`;
    function showMsg(txt, hint) {
      out.hidden = false;
      out.innerHTML = `<div class="msg warn">${esc(txt)}${hint ? `<div class="note" style="margin-top:6px">${esc(hint)}</div>` : ''}</div>`;
    }

    function renderResult(p) {
      const d = p.data || {}, bets = d.bets || [];
      if (!bets.length) return showMsg('لم يصل تحليل صالح. جرّب إعادة التوليد.');
      hasResult = true;
      btn.textContent = '✦ توقّع من جديد';
      out.hidden = false;
      const when = p.generated_at ? new Date(p.generated_at) : null;
      const whenTxt = when && !isNaN(when) ? when.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '';
      out.innerHTML = [
        '<div class="ai-top">',
        `<span class="pill p">${p.cached ? 'تحليل محفوظ' : 'توليد جديد بالذكاء الاصطناعي'}</span>`,
        d.predicted_score ? `<span class="chip">النتيجة الأرجح: <b class="ltr">${esc(d.predicted_score.replace('-', ' - '))}</b></span>` : '',
        d.risk_level ? `<span class="chip">مستوى المخاطرة: <b>${esc(d.risk_level)}</b></span>` : '',
        `<span class="note">${esc(p.model || 'AI')}${whenTxt ? ' · ' + esc(whenTxt) : ''}${p.cached ? ' · اضغط «إعادة التوليد» لتحديثه' : ''}</span>`,
        '</div>',
        d.summary ? `<p class="ai-summary">${esc(d.summary)}</p>` : '',
        d.key_factors && d.key_factors.length ? `<ul class="ai-factors">${d.key_factors.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '',
        `<div class="ai-bets">${bets.map((b) => {
          const conf = Math.min(10, Math.max(0, Number(b.confidence) || 0));
          const odds = Number(b.odds);
          return `<div class="ai-bet">`
            + `<div class="ai-bet-top"><span>${esc(b.market || 'سوق')}</span><span>الثقة ${conf.toFixed(1)}/10 · حجم الرهان ${Number(b.stake) || 1}/3</span></div>`
            + `<div class="ai-pick">${esc(b.pick)}</div>`
            + `<div class="ai-bet-meta"><span>السعر العادل ${odds > 1 ? `<b class="ltr">${odds.toFixed(2)}</b>` : '—'}</span><div class="ai-bar"><i style="width:${Math.max(2, conf * 10)}%"></i></div></div>`
            + (b.reason ? `<p class="ai-reason">${esc(b.reason)}</p>` : '')
            + '</div>';
        }).join('')}</div>`,
        '<div class="ai-foot"><button class="btn sm" id="ai-regen-btn" type="button">إعادة التوليد</button><span class="note">رهانات مولّدة الآن بالذكاء الاصطناعي من بيانات ما قبل المباراة. الأسعار عادلة = 1 ÷ الاحتمال المقدَّر. التوقع تقدير وليس ضماناً.</span></div>',
      ].join('');
      const rg = $('#ai-regen-btn');
      if (rg) rg.addEventListener('click', () => run(true));
      if (p.quota) renderQuota(p.quota);
    }

    async function run(regenerate) {
      if (busy) return;
      busy = true; btn.disabled = true; out.hidden = false;
      out.innerHTML = spinnerHtml(regenerate ? 'الذكاء الاصطناعي يعيد دراسة المباراة ببحث معمق ويولّد رهانات جديدة...' : 'الذكاء الاصطناعي يُجري بحثاً معمقاً في المباراة. قد يستغرق التحليل نصف دقيقة.');
      try {
        let r = null, j = null;
        try {
          r = await fetch(`${SCRIPT_BASE}api/ai-bets`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, regenerate: !!regenerate }) });
          try { j = await r.json(); } catch {}
        } catch { r = null; }
        if (!r) return showMsg('تعذّر الاتصال بخدمة الذكاء الاصطناعي. تحقق من اتصالك ثم جرّب مرة أخرى.');
        if (!r.ok || !j || !j.ok) {
          if (!j) return showMsg('خدمة التوقّع بالذكاء الاصطناعي غير مشغّلة على هذا الخادم.', 'شغّل الموقع بالأمر: node server.mjs');
          if (j.code === 'no_key') return showMsg('خدمة الذكاء الاصطناعي غير مفعّلة بعد.', KEY_HINT);
          if (j.code === 'daily_limit') { if (j.quota) renderQuota(j.quota); return showMsg(j.error || 'انتهى حدك اليومي من تحليلات الذكاء الاصطناعي.'); }
          if (j.quota) renderQuota(j.quota);
          return showMsg(j.error || 'تعذّر توليد التوقع الآن. جرّب مرة أخرى.');
        }
        try { sessionStorage.setItem(SKEY, JSON.stringify(j)); } catch {}
        renderResult(j);
      } finally {
        busy = false; btn.disabled = false;
        btn.textContent = hasResult ? '✦ توقّع من جديد' : '✦ توقّع الآن';
      }
    }

    btn.addEventListener('click', () => run(hasResult));

    // Restore the last analysis for this match in this browser tab.
    try {
      const saved = sessionStorage.getItem(SKEY);
      if (saved) { renderResult(JSON.parse(saved)); return; }
    } catch {}
    // Tell the visitor early when the AI service is not switched on yet.
    fetch(`${SCRIPT_BASE}api/ai-status`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((s) => {
      if (!s || !s.ok) return;
      if (s.quota) renderQuota(s.quota);
      if (s.configured === false) showMsg('خدمة الذكاء الاصطناعي غير مفعّلة بعد.', KEY_HINT);
    }).catch(() => {});
  }

  /* ---------- header / user ---------- */
  function getUser() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } }
  function toast(t) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }
  function initHeader() {
    const brand = readOV().settings?.brand; if (brand) $$('.brand b').forEach((el) => el.textContent = brand);
    const btn = $('.menu-btn'), nav = $('.site-nav');
    if (btn && nav) btn.addEventListener('click', () => nav.classList.toggle('open'));
    const u = getUser();
    const slot = $('.header-actions .auth-slot');
    if (slot && u) {
      slot.innerHTML = `<a class="btn sm primary" href="admin.html">${esc(u.name || u.email.split('@')[0])}</a><button class="btn sm ghost" id="logout-btn">خروج</button>`;
      $('#logout-btn').addEventListener('click', () => { localStorage.removeItem(USER_KEY); location.reload(); });
    }
  }

  /* ---------- public forms: signup / login / subscribe ---------- */
  function nextPage(form) {
    const n = new URLSearchParams(location.search).get('next');
    return n && /^[a-z0-9._\/-]+\.html$/i.test(n) ? n : (form.dataset.next || 'index.html');
  }
  function initForms() {
    const su = $('#signup-form');
    if (su) su.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(su); const name = (f.get('name') || '').trim(), email = (f.get('email') || '').trim().toLowerCase(), pass = f.get('pass') || '';
      if (!email || !pass) return toast('أكمل الحقول');
      let subs = []; try { subs = JSON.parse(localStorage.getItem(SUBS_KEY) || '[]'); } catch {}
      if (!subs.some((s) => s.email === email)) subs.push({ email, name, date: new Date().toISOString().slice(0, 10) });
      localStorage.setItem(SUBS_KEY, JSON.stringify(subs));
      localStorage.setItem(USER_KEY, JSON.stringify({ name, email }));
      location.href = nextPage(su);
    });
    const lg = $('#login-form');
    if (lg) lg.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(lg); const email = (f.get('email') || '').trim().toLowerCase();
      let subs = []; try { subs = JSON.parse(localStorage.getItem(SUBS_KEY) || '[]'); } catch {}
      const found = subs.find((s) => s.email === email);
      localStorage.setItem(USER_KEY, JSON.stringify({ name: found?.name || email.split('@')[0], email }));
      location.href = nextPage(lg);
    });
    const sub = $('#subscribe-form');
    if (sub) sub.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = (new FormData(sub).get('email') || '').trim().toLowerCase(); if (!email) return;
      let subs = []; try { subs = JSON.parse(localStorage.getItem(SUBS_KEY) || '[]'); } catch {}
      if (!subs.some((s) => s.email === email)) subs.push({ email, name: '', date: new Date().toISOString().slice(0, 10) });
      localStorage.setItem(SUBS_KEY, JSON.stringify(subs));
      sub.innerHTML = '<div class="msg">تم التسجيل. سنعلمك عند إطلاق الاشتراكات المدفوعة.</div>';
    });
    const plan = $$('[data-plan]');
    plan.forEach((b) => b.addEventListener('click', () => {
      const email = prompt('اكتب بريدك للانضمام لقائمة الانتظار:');
      if (!email) return;
      let subs = []; try { subs = JSON.parse(localStorage.getItem(SUBS_KEY) || '[]'); } catch {}
      if (!subs.some((s) => s.email === email.toLowerCase())) subs.push({ email: email.toLowerCase(), name: b.dataset.plan, date: new Date().toISOString().slice(0, 10) });
      localStorage.setItem(SUBS_KEY, JSON.stringify(subs));
      toast('سجّلنا بريدك لخطة ' + b.dataset.plan);
    }));
  }

  /* ---------- HadafBet featured coupon (code for bet slip) ---------- */
  function initCoupon() {
    const sec = $('#kt-coupon'); if (!sec) return;
    const codeEl = $('#kt-coupon-code'), picksEl = $('#kt-coupon-picks'), statsEl = $('#kt-coupon-stats');
    const copyBtn = $('#kt-coupon-copy'), link = $('#kt-coupon-link'), waBtn = $('#kt-coupon-wa'), shareBtn = $('#kt-coupon-share');
    const qrBtn = $('#kt-coupon-qr-btn'), qrBox = $('#kt-coupon-qr'), qrImg = $('#kt-coupon-qr-img');
    const refreshBtn = $('#kt-coupon-refresh'), newBadge = $('#kt-coupon-new'), updEl = $('#kt-coupon-updated');
    const histEl = $('#kt-coupon-history'), descEl = $('#kt-coupon-desc');
    const tabs = $$('[data-coupon-tab]', sec);
    if (!codeEl || !picksEl) return;
    const SEEN_KEY = 'kt_coupon_seen';
    const BRAND_TXT = 'قسيمة ' + (D.brand || 'KORA TIPS') + ' المميزة';
    const SITE = 'https://taharbn12.github.io/food_app/daily.html';
    const DESC = {
      daily: 'كود قسيمة جاهز من التوقعات المميزة القادمة. انسخه أو افتحه في هدف بت مباشة.',
      weekly: 'أقوى التوقعات المميزة للسبعة أيام القادمة في كود واحد.',
    };
    let data = null, tab = 'daily', busy = false, lastLoad = 0;

    const cur = () => {
      if (!data) return null;
      if (data.daily || data.weekly) return (tab === 'daily' ? data.daily : data.weekly) || data.daily || data.weekly || null;
      return data;
    };
    const fmtOdd = (x) => (isFinite(x) && x > 0 ? Number(x).toFixed(2) : '—');
    const whenTxt = (ts) => {
      const ms = Number(ts) * 1000 - Date.now();
      if (!isFinite(ms) || !ts) return '';
      if (ms <= 0) return 'بدأت';
      const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
      if (d >= 1) return 'بعد ' + d + ' يوم' + (h % 24 ? ' ' + (h % 24) + ' س' : '');
      if (h >= 1) return 'بعد ' + h + ' س' + (m % 60 ? ' ' + (m % 60) + ' د' : '');
      return 'بعد ' + Math.max(1, m) + ' د';
    };
    const slipUrl = () => {
      const c = cur(); if (!c || !c.code) return '';
      const base = c.url || (data && data.url) || SITE;
      return base + (base.includes('?') ? '&' : '?') + 'code=' + encodeURIComponent(c.code);
    };
    const shareText = () => {
      const c = cur(); if (!c || !c.code) return '';
      const lines = (c.picks || []).map((p) => `• ${p.home} × ${p.away} — ${p.label} (${fmtOdd(p.odds)})`);
      return [BRAND_TXT, ...lines, 'كود هدف بت: ' + c.code, slipUrl()].join('\n');
    };
    async function copyText(txt, msg) {
      try { await navigator.clipboard.writeText(txt); toast(msg); }
      catch { try { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast(msg); } catch {} }
    }

    function render() {
      if (!data) return;
      const c = cur();
      tabs.forEach((b) => b.classList.toggle('on', b.dataset.couponTab === tab));
      if (descEl) descEl.textContent = DESC[tab] || DESC.daily;
      codeEl.textContent = c && c.code ? c.code : '—';
      const list = c && Array.isArray(c.picks) ? c.picks : [];
      picksEl.innerHTML = list.length
        ? list.map((p) => `<li><b>${esc(p.home)} × ${esc(p.away)}</b> — ${esc(p.label)} <span class="odd on ltr">${fmtOdd(p.odds)}</span><span class="coupon-when" data-ts="${Number(p.ts) || 0}">${esc(whenTxt(p.ts))}</span></li>`).join('')
        : `<li class="coupon-none">${esc((c && c.error) || 'لا توجد اختيارات حالياً.')}</li>`;
      if (statsEl) {
        const s = c && c.stats;
        statsEl.innerHTML = s && s.count
          ? `<span>عدد الاختيارات <b class="ltr">${s.count}</b></span><span>متوسط الثقة <b class="ltr">${Number(s.avg_conf).toFixed(1)}</b></span><span>المضاعف <b class="ltr">×${fmtOdd(s.total_odds)}</b></span><span>الاحتمال المركّب <b class="ltr">${Number(s.chance).toFixed(1)}%</b></span>`
          : '';
      }
      const u = slipUrl();
      if (link) { if (u) link.href = u; else link.removeAttribute('href'); }
      if (qrImg) qrImg.src = u ? 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(u) : '';
      if (updEl && data.updated_at) {
        try { const d = new Date(data.updated_at); updEl.textContent = 'آخر تحديث ' + d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }); } catch {}
      }
      if (histEl) {
        const hist = tab === 'daily' && Array.isArray(data.history) ? data.history : [];
        histEl.hidden = !hist.length;
        histEl.innerHTML = hist.length
          ? '<span class="coupon-hist-title">قسائم سابقة</span>' + hist.slice(0, 5).map((h) => `<span class="coupon-hist-day"><b class="ltr">${esc(h.date)}</b> فاز <b>${h.won}</b> · خسر <b>${h.lost}</b>${h.pending ? ' · قيد الانتظار <b>' + h.pending + '</b>' : ''}</span>`).join('')
          : '';
      }
    }

    async function load(fresh) {
      if (busy) return;
      busy = true; lastLoad = Date.now();
      if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.classList.add('spin'); }
      try {
        const r = await fetch(API_BASE + 'api/coupon' + (fresh ? '?fresh=1' : ''), { cache: 'no-store' });
        const j = r.ok ? await r.json() : null;
        const anyOk = j && (j.ok || (j.daily && j.daily.ok) || (j.weekly && j.weekly.ok));
        if (anyOk) {
          const had = data;
          data = j;
          if ((!j.daily || !j.daily.ok) && j.weekly && j.weekly.ok) tab = 'weekly';
          const sig = (j.daily && j.daily.code || '') + '|' + (j.weekly && j.weekly.code || '');
          let seen = ''; try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch {}
          const changed = !!seen && seen !== sig;
          if (seen !== sig) { try { localStorage.setItem(SEEN_KEY, sig); } catch {} }
          if (changed) {
            if (newBadge) newBadge.hidden = false;
            if (had) toast('تحدّثت القسيمة المميزة');
          }
          sec.hidden = false;
          render();
        }
      } catch {}
      finally { busy = false; if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.classList.remove('spin'); } }
    }

    // Countdown per pick; when any pick starts, fetch a fresh coupon.
    setInterval(() => {
      if (!data) return;
      let started = false;
      $$('.coupon-when', picksEl).forEach((el) => {
        const ts = Number(el.dataset.ts) || 0;
        if (ts && ts * 1000 <= Date.now()) started = true;
        el.textContent = whenTxt(ts);
      });
      if (started && Date.now() - lastLoad > 25000) load(true);
    }, 30000);

    tabs.forEach((b) => b.addEventListener('click', () => { tab = b.dataset.couponTab === 'weekly' ? 'weekly' : 'daily'; render(); }));
    if (copyBtn) copyBtn.addEventListener('click', () => { const c = cur(); if (c && c.code) copyText(c.code, 'نُسخ كود القسيمة'); });
    if (waBtn) waBtn.addEventListener('click', () => { const t = shareText(); if (t) window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener'); });
    if (shareBtn) shareBtn.addEventListener('click', async () => {
      const t = shareText(); if (!t) return;
      if (navigator.share) { try { await navigator.share({ title: BRAND_TXT, text: t, url: slipUrl() }); return; } catch {} }
      copyText(t, 'نُسخ نص القسيمة');
    });
    if (qrBtn && qrBox) qrBtn.addEventListener('click', () => { qrBox.hidden = !qrBox.hidden; });
    if (refreshBtn) refreshBtn.addEventListener('click', () => load(true));

    load(true);
  }

  /* ---------- blog extras from admin ---------- */
  function initBlog() {
    const grid = $('#blog-extra'); if (!grid) return;
    const ov = readOV(); const extra = ov.posts || [];
    if (!extra.length) return;
    const cards = extra.slice().reverse().map((p) => `<a class="card post" href="blog.html#post-${esc(p.id)}" id="post-${esc(p.id)}">
      <div class="pmeta"><span class="tag">${esc(p.tag || 'مقال')}</span><span>${esc(p.date || '')}</span></div>
      <h3>${esc(p.title)}</h3><p>${esc(p.excerpt || '')}</p></a>`).join('');
    $('#blog-extra').innerHTML = `<div class="section-head" style="margin-top:34px"><h2>مقالات مضافة من لوحة الإدارة</h2></div><div class="posts">${cards}</div><div class="prose" style="margin-top:18px">${extra.map((p) => `<div id="post-${esc(p.id)}"><h2>${esc(p.title)}</h2><p>${esc(p.body || '')}</p></div>`).join('')}</div>`;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await loadBase();
    initHeader(); initForms(); initTables(); initAllMatches(); initBuilder(); initProgress(); initHitWin(); patchMatch(); initAIPredict(); initBlog(); initCoupon();
  });

  window.KT = { eff, allEff, gradeTip, gradeKey, codeLabel, codeProb, readOV, saveOV, toast, CODES, codeShort };
})();

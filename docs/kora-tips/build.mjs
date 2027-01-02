// KORA TIPS — static site generator (NerdyTips-style layout, Arabic RTL).
// Inputs: data/fixtures.json, data/predictions.json, data/injuries.json
// Outputs: index.html, all-matches.html, bet-of-the-day.html, bet-builder.html, leagues.html, progress.html,
//          hitandwin.html, how-it-works.html, blog.html, blog/*.html, about.html, subscribe.html, login.html,
//          signup.html, admin.html, leagues/*.html, matches/*.html, assets/data.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const allFixtures = JSON.parse(readFileSync('data/fixtures.json', 'utf8'));
const preds = JSON.parse(readFileSync('data/predictions.json', 'utf8'));
const injuries = existsSync('data/injuries.json') ? JSON.parse(readFileSync('data/injuries.json', 'utf8')) : {};
const results = existsSync('data/results.json') ? JSON.parse(readFileSync('data/results.json', 'utf8')) : {};
const fixtures = allFixtures.filter((f) => ['NS', 'TBD'].includes(f.fixture.status.short)).sort((a, b) => a.fixture.timestamp - b.fixture.timestamp);

/* ---------- helpers ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const localDate = (iso) => dateFmt.format(new Date(iso));
const localTime = (iso) => timeFmt.format(new Date(iso));
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const dayLabel = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); return `${DAYS[dt.getUTCDay()]} ${d} ${MONTHS[m - 1]}`; };
const longDate = (ymd) => { const [, m, d] = ymd.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
// Use the real date when the data has matches on it; otherwise use the latest match day in the data so the site never shows empty days.
const REAL_TODAY = localDate(new Date().toISOString());
const PRED_DATES = allFixtures.filter((f) => preds[String(f.fixture.id)]).map((f) => localDate(f.fixture.date)).sort();
const TODAY = process.env.KT_TODAY || (PRED_DATES.includes(REAL_TODAY) ? REAL_TODAY : (PRED_DATES[PRED_DATES.length - 1] || REAL_TODAY));
const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d + n)); return dt.toISOString().slice(0, 10); };
const YESTERDAY = addDays(TODAY, -1), TOMORROW = addDays(TODAY, 1);

const COUNTRY_AR = {
  England: 'إنجلترا', Scotland: 'اسكتلندا', Wales: 'ويلز', 'Northern-Ireland': 'أيرلندا الشمالية', Ireland: 'أيرلندا', Italy: 'إيطاليا', Spain: 'إسبانيا', Germany: 'ألمانيا', France: 'فرنسا', Portugal: 'البرتغال', Belgium: 'بلجيكا', Netherlands: 'هولندا', Turkey: 'تركيا', 'Saudi-Arabia': 'السعودية', Egypt: 'مصر', Morocco: 'المغرب', Tunisia: 'تونس', Algeria: 'الجزائر', Libya: 'ليبيا', Sudan: 'السودان', 'United-Arab-Emirates': 'الإمارات', Qatar: 'قطر', Bahrain: 'البحرين', Kuwait: 'الكويت', Oman: 'عُمان', Jordan: 'الأردن', Syria: 'سوريا', Iraq: 'العراق', Australia: 'أستراليا', Thailand: 'تايلاند', Indonesia: 'إندونيسيا', Malaysia: 'ماليزيا', Vietnam: 'فيتنام', Cambodia: 'كمبوديا', Japan: 'اليابان', 'Hong-Kong': 'هونغ كونغ', Israel: 'إسرائيل', Ghana: 'غانا', Nigeria: 'نيجيريا', Senegal: 'السنغال', 'Ivory-Coast': 'ساحل العاج', Mali: 'مالي', Cameroon: 'الكاميرون', Gabon: 'الغابون', 'Congo-DR': 'الكونغو الديمقراطية', Congo: 'الكونغو', Rwanda: 'رواندا', Ethiopia: 'إثيوبيا', Zambia: 'زامبيا', Mauritania: 'موريتانيا', Benin: 'بنين', 'Trinidad-And-Tobago': 'ترينيداد وتوباغو', 'Costa-Rica': 'كوستاريكا', 'Antigua-And-Barbuda': 'أنتيغوا وبربودا', Azerbaijan: 'أذربيجان', Albania: 'ألبانيا', World: 'عالمي',
};
const LEAGUE_AR = {
  'England|Premier League': 'الدوري الإنجليزي الممتاز', 'England|Championship': 'دوري البطولة الإنجليزية', 'England|League One': 'الدرجة الأولى الإنجليزية', 'England|League Two': 'الدرجة الثانية الإنجليزية', 'England|National League': 'الدوري الوطني الإنجليزي', 'England|National League - North': 'الدوري الوطني الإنجليزي — الشمال', 'England|National League - South': 'الدوري الوطني الإنجليزي — الجنوب', 'Italy|Serie B': 'الدرجة الثانية الإيطالية', 'Belgium|Jupiler Pro League': 'الدوري البلجيكي الممتاز', 'Portugal|Primeira Liga': 'الدوري البرتغالي الممتاز', 'Portugal|Segunda Liga': 'الدرجة الثانية البرتغالية', 'Scotland|Premiership': 'الدوري الاسكتلندي الممتاز', 'Scotland|Championship': 'دوري البطولة الاسكتلندي', 'Scotland|League One': 'الدرجة الأولى الاسكتلندية', 'Scotland|League Two': 'الدرجة الثانية الاسكتلندية', 'Saudi-Arabia|Division 2': 'دوري الدرجة الثانية السعودي', 'Egypt|Premier League': 'الدوري المصري الممتاز', 'Morocco|Botola Pro': 'البطولة المغربية', 'Morocco|Botola 2': 'دوري الدرجة الثانية المغربي', 'Tunisia|Ligue 1': 'الرابطة التونسية المحترفة الأولى', 'Tunisia|Ligue 2': 'الرابطة التونسية الثانية', 'Algeria|Ligue 1': 'الرابطة الجزائرية المحترفة الأولى', 'Algeria|Ligue 2': 'الرابطة الجزائرية الثانية', 'Australia|A-League': 'الدوري الأسترالي', 'Australia|A-League Women': 'الدوري الأسترالي للسيدات', 'Thailand|Thai League 1': 'الدوري التايلاندي الممتاز', 'Thailand|Thai League 2': 'الدرجة الثانية التايلاندية', 'Indonesia|Liga 1': 'الدوري الإندونيسي', 'United-Arab-Emirates|Division 1': 'دوري الدرجة الأولى الإماراتي', 'World|AFC Champions League Elite': 'دوري أبطال آسيا للنخبة', 'Northern-Ireland|Premiership': 'الدوري الأيرلندي الشمالي الممتاز', 'Northern-Ireland|Championship': 'دوري البطولة الأيرلندي الشمالي', 'Wales|Premier League': 'الدوري الويلزي الممتاز', 'Wales|FAW Championship': 'دوري الدرجة الثانية الويلزي', 'Jordan|League': 'الدوري الأردني', 'Iraq|Iraqi League': 'الدوري العراقي الممتاز', 'Qatar|QSL Cup': 'كأس نجوم قطر', 'Oman|Sultan Cup': 'كأس السلطان', 'Bahrain|Premier League': 'الدوري البحريني الممتاز', 'Libya|Premier League': 'الدوري الليبي الممتاز', 'Malaysia|Super League': 'الدوري الماليزي الممتاز', 'Vietnam|V.League 1': 'الدوري الفيتنامي', 'Syria|Premier League': 'الدوري السوري الممتاز', 'Zambia|Super League': 'الدوري الزامبي الممتاز', 'Ethiopia|Premier League': 'الدوري الإثيوبي الممتاز', 'Ghana|Premier League': 'الدوري الغاني الممتاز', 'Ghana|Division One League': 'دوري الدرجة الأولى الغاني', 'Japan|Emperor Cup': 'كأس إمبراطور اليابان', 'Israel|State Cup': 'كأس إسرائيل',
};
const leagueName = (lg) => LEAGUE_AR[`${lg.country}|${lg.name}`] || lg.name;
const countryName = (c) => COUNTRY_AR[c] || c;
const TEAM_AR = {
  'Aston Villa': 'أستون فيلا', 'Leeds': 'ليدز يونايتد', 'Everton': 'إيفرتون', 'Sunderland': 'سندرلاند', 'Fulham': 'فولهام', 'Brighton': 'برايتون', 'Ipswich': 'إيبسويتش تاون', 'Brentford': 'برينتفورد', 'Tottenham': 'توتنهام', 'Bournemouth': 'بورنموث', 'Hull City': 'هال سيتي', 'Liverpool': 'ليفربول', 'Newcastle': 'نيوكاسل يونايتد', 'Manchester City': 'مانشستر سيتي', 'Coventry': 'كوفنتري سيتي', 'Chelsea': 'تشيلسي', 'Manchester United': 'مانشستر يونايتد', 'Nottingham Forest': 'نوتنغهام فورست', 'Crystal Palace': 'كريستال بالاس', 'Arsenal': 'أرسنال', 'Bolton': 'بولتون', 'Burnley': 'بيرنلي', 'Sheffield Utd': 'شيفيلد يونايتد', 'Middlesbrough': 'ميدلزبره', 'Blackburn': 'بلاكبيرن روفرز', 'Birmingham': 'بيرمنغهام سيتي', 'Cardiff': 'كارديف سيتي', 'Millwall': 'ميلوول', 'Charlton': 'تشارلتون أثلتيك', 'Southampton': 'ساوثهامبتون', 'Lincoln': 'لينكولن سيتي', 'West Brom': 'وست بروميتش ألبيون', 'Portsmouth': 'بورتسموث', 'Watford': 'واتفورد', 'Preston': 'بريستون', 'Derby': 'ديربي كاونتي', 'QPR': 'كوينز بارك رينجرز', 'Bristol City': 'بريستول سيتي', 'Stoke City': 'ستوك سيتي', 'Wrexham': 'ريكسهام', 'West Ham': 'وست هام يونايتد', 'Norwich': 'نوريتش سيتي', 'Wolves': 'وولفرهامبتون', 'Swansea': 'سوانزي سيتي', 'Bradford': 'برادفورد سيتي', 'Stockport County': 'ستوكبورت كونتي', 'Burton Albion': 'بيرتون ألبيون', 'Sheffield Wednesday': 'شيفيلد وينزداي', 'Doncaster': 'دونكاستر روفرز', 'Wigan': 'ويغان أثلتيك', 'Huddersfield': 'هدرسفيلد تاون', 'Blackpool': 'بلاكبول', 'Leicester': 'ليستر سيتي', 'AFC Wimbledon': 'إيه إف سي ويمبلدون', 'Luton': 'لوتون تاون', 'Bromley': 'بروملي', 'Mansfield Town': 'مانسفيلد تاون', 'Barnsley': 'بارنسلي', 'Milton Keynes Dons': 'ميلتون كينز دونز', 'Leyton Orient': 'ليتون أورينت', 'Notts County': 'نوتس كاونتي', 'Cambridge United': 'كامبريدج يونايتد', 'Oxford United': 'أوكسفورد يونايتد', 'Plymouth': 'بليموث أرجايل', 'Peterborough': 'بيتربورو يونايتد', 'Wycombe': 'ويكومب واندررز', 'Stevenage': 'ستيفيناج', 'Reading': 'ريدينغ', 'Barnet': 'بارنيت', 'Colchester': 'كولتشستر يونايتد', 'Bristol Rovers': 'بريستول روفرز', 'Walsall': 'والسول', 'Cheltenham': 'شلتنهام تاون', 'Port Vale': 'بورت فال', 'Chesterfield': 'تشيسترفيلد', 'Northampton': 'نورثهامبتون تاون', 'Crawley Town': 'كرولي تاون', 'Gillingham': 'غيلينغهام', 'Exeter City': 'إكستر سيتي', 'Newport County': 'نيوبورت كونتي', 'Fleetwood Town': 'فليتوود تاون', 'Crewe': 'كرو ألكسندرا', 'Oldham': 'أولدهام', 'York': 'يورك سيتي', 'Rotherham': 'روثرهام يونايتد', 'Rochdale': 'روتشديل', 'Salford City': 'سالفورد سيتي', 'Grimsby': 'غريمسبي تاون', 'Shrewsbury': 'شروزبري تاون', 'Swindon Town': 'سويندون تاون', 'Tranmere': 'ترانمير روفرز', 'Accrington ST': 'أكرينغتون ستانلي', 'Avellino': 'أفيلينو', 'Juve Stabia': 'يوفي ستابيا', 'Modena': 'مودينا', 'Palermo': 'باليرمو', 'Arezzo': 'أريتزو', 'Vicenza Virtus': 'فيتشنزا', 'Catanzaro': 'كاتانزارو', 'Empoli': 'إمبولي', 'Al Jubail': 'الجبيل', 'Al Shoalah': 'الشعلة', 'Al-Washm': 'الوشم', 'Al-Kawkab': 'الكوكب', 'Al Arabi SC': 'العربي', 'Al Rawdhah': 'الروضة', 'Al Loa': 'اللواء', 'Jubbah': 'جبة', 'Jerash': 'جرش', 'Al Sharq': 'الشرق', 'Al Entesar': 'الانتصار', 'Qilwah': 'قلوة', 'Al Hada': 'الهدى', 'Al Najoom': 'النجوم', 'Al Qous': 'القوس', 'Najran': 'نجران', 'Club Brugge KV': 'كلوب بروج', 'Charleroi': 'شارلروا', 'Kortrijk': 'كورتريك', 'Cercle Brugge': 'سيركل بروج', 'OH Leuven': 'أوه لوفين', 'KVC Westerlo': 'فيسترلو', 'RAAL La Louvière': 'لا لوفيير', 'SK Beveren': 'بيفيرين', 'Standard Liege': 'ستاندر لياج', 'Union St. Gilloise': 'يونيون سان جيلواز', 'Anderlecht': 'أندرلخت', 'St. Truiden': 'سينت ترويدن', 'Genk': 'خينك', 'Lommel United': 'لوميل', 'Gent': 'خينت', 'Antwerp': 'أنتويرب', 'KV Mechelen': 'ميشيلين', 'Zulte Waregem': 'زولتي فاريخيم', 'Celtic': 'سلتيك', 'Motherwell': 'مذرويل', 'Dundee': 'دندي', 'ST Mirren': 'سانت ميرين', 'Falkirk': 'فالكيرك', 'Dundee Utd': 'دندي يونايتد', 'ST Johnstone': 'سانت جونستون', 'Aberdeen': 'أبردين', 'Dunfermline': 'دنفرملاين', 'Raith Rovers': 'رايث روفرز', 'Livingston': 'ليفينغستون', 'Stenhousemuir': 'ستينهاوسموير', 'Partick': 'بارتيك ثيسل', "Queen's Park": 'كوينز بارك', 'Cove Rangers': 'كوف رينجرز', 'Peterhead': 'بيترهيد', 'East Kilbride': 'إيست كيلبرايد', 'Queen of the South': 'كوين أوف ساوث', 'Hamilton Academical': 'هاميلتون أكاديميكال', 'Airdrie United': 'أيردراي يونايتد', 'Dumbarton': 'دمبارتون', 'Clyde': 'كلايد', 'Kelty Hearts': 'كيلتي هارتس', 'Stirling Albion': 'ستيرلينغ ألبيون', 'Spartans': 'سبارتانز', 'Edinburgh City': 'إدنبرة سيتي', 'Kilmarnock': 'كيلمارنوك', 'Rangers': 'رينجرز', 'Heart Of Midlothian': 'هارتس', 'Hibernian': 'هيبرنيان', 'Chaves': 'شافيس', 'Torreense': 'تورينسي', 'AVS': 'أفيس', 'FC Porto B': 'بورتو ب', 'Santa Clara': 'سانتا كلارا', 'Estrela': 'إستريلا أمادورا', 'Felgueiras 1932': 'فيلغويراس', 'Academica': 'أكاديميكا', 'Farense': 'فارينسي', 'Portimonense': 'بورتيمونينسي', 'Enppi': 'إنبي', 'National Bank of Egypt': 'البنك الأهلي', 'Pyramids FC': 'بيراميدز', 'Zamalek SC': 'الزمالك', 'UTS Rabat': 'اتحاد تواركة', 'CR Khemis Zemamra': 'شباب خميس زمامرة', 'Moghreb Tetouan': 'المغرب التطواني', 'FAR Rabat': 'الجيش الملكي', 'CODM Meknès': 'النادي المكناسي', 'Maghreb Fès': 'المغرب الفاسي', 'Amal Tiznit': 'أمل تيزنيت', 'Raja Casablanca': 'الرجاء الرياضي', 'Widad Témara': 'الوداد تمارة', 'Ittihad Tanger': 'اتحاد طنجة', 'Wydad AC': 'الوداد الرياضي', 'Hassania Agadir': 'حسنية أكادير', 'Difaa EL Jadida': 'الدفاع الجديدي', 'Renaissance Berkane': 'نهضة بركان',
};
const teamName = (t) => TEAM_AR[t.name] || t.name;

/* ---------- prediction model (Poisson) ---------- */
const MAXG = 9;
const fact = [1]; for (let i = 1; i <= 100; i++) fact[i] = fact[i - 1] * i;
const pois = (k, l) => Math.exp(-l) * Math.pow(l, k) / fact[k];
function scoreMatrix(lh, la) { const m = []; for (let i = 0; i <= MAXG; i++) { m[i] = []; for (let j = 0; j <= MAXG; j++) m[i][j] = pois(i, lh) * pois(j, la); } return m; }
function outcome(m) { let h = 0, d = 0, a = 0; for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) { if (i > j) h += m[i][j]; else if (i === j) d += m[i][j]; else a += m[i][j]; } const s = h + d + a; return { h: h / s, d: d / s, a: a / s }; }
function totals(m) { const t = new Array(2 * MAXG + 1).fill(0); for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) t[i + j] += m[i][j]; return t; }
const overProb = (t, line) => { let s = 0; for (let k = 0; k < t.length; k++) if (k > line) s += t[k]; return s; };

function estimateLambdas(hs, as) {
  const played = (s, k) => s?.fixtures?.played?.[k] || 0;
  const gf = (s, k) => s?.goals?.for?.total?.[k] ?? null;
  const ga = (s, k) => s?.goals?.against?.total?.[k] ?? null;
  const rate = (v, n) => (v != null && n > 0 ? v / n : null);
  const mix = (a, wa, b, wb) => (a != null && b != null ? a * wa + b * wb : a != null ? a : b);
  const hAtt = mix(rate(gf(hs, 'home'), played(hs, 'home')), 0.65, rate(gf(hs, 'total'), played(hs, 'total')), 0.35);
  const hDef = mix(rate(ga(hs, 'home'), played(hs, 'home')), 0.65, rate(ga(hs, 'total'), played(hs, 'total')), 0.35);
  const aAtt = mix(rate(gf(as, 'away'), played(as, 'away')), 0.65, rate(gf(as, 'total'), played(as, 'total')), 0.35);
  const aDef = mix(rate(ga(as, 'away'), played(as, 'away')), 0.65, rate(ga(as, 'total'), played(as, 'total')), 0.35);
  let lh = hAtt != null && aDef != null ? (hAtt + aDef) / 2 : 1.5;
  let la = aAtt != null && hDef != null ? (aAtt + hDef) / 2 : 1.15;
  lh = lh * 0.82 + 1.5 * 0.18; la = la * 0.82 + 1.15 * 0.18;
  lh = Math.min(3.2, Math.max(0.35, lh)); la = Math.min(3.2, Math.max(0.35, la));
  const tot = lh + la;
  if (tot > 4.2) { lh *= 4.2 / tot; la *= 4.2 / tot; } else if (tot < 1.2) { lh *= 1.2 / tot; la *= 1.2 / tot; }
  return { lh, la };
}
function buildProps(lh, la, T) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const dist = (mu, n = 80) => { const d = []; for (let k = 0; k <= n; k++) d[k] = pois(k, mu); return d; };
  const overUnder = (mu, line) => { let o = 0, u = 0; for (let k = 0; k <= 80; k++) { const q = pois(k, mu); if (k > line) o += q; else u += q; } return { over: o, under: u }; };
  const most = (m1, m2) => { const d1 = dist(m1), d2 = dist(m2); let h = 0, d = 0, a = 0; for (let i = 0; i < d1.length; i++) for (let j = 0; j < d2.length; j++) { const q = d1[i] * d2[j]; if (i > j) h += q; else if (i === j) d += q; else a += q; } const s = h + d + a; return { h: h / s, d: d / s, a: a / s }; };
  const adj = T - 2.4;
  const cMu = clamp(10.6 + 0.55 * adj, 8.6, 13.4); const cShare = clamp(0.53 + 0.06 * (lh - la), 0.43, 0.63); const cH = cMu * cShare, cA = cMu - cH;
  const yMu = clamp(3.9 + 0.2 * adj, 3.0, 5.6); const yShareH = clamp(0.5 - 0.06 * (lh - la), 0.4, 0.6); const yH = yMu * yShareH, yA = yMu - yH;
  const redMu = clamp(0.09 + 0.02 * adj, 0.06, 0.16);
  const sMu = clamp(23.5 + 2.0 * adj, 18, 31); const sShare = clamp(0.53 + 0.07 * (lh - la), 0.4, 0.66); const sH = sMu * sShare, sA = sMu - sH;
  const stMu = clamp(0.36 * sMu, 6, 12);
  const iMu = clamp(41.5 + 1.5 * adj, 37, 48); const iShare = clamp(0.5 + 0.02 * (lh - la), 0.46, 0.54); const iH = iMu * iShare, iA = iMu - iH;
  const fMu = clamp(22.5 + 0.6 * adj, 18.5, 28); const fShareH = clamp(0.5 - 0.06 * (lh - la), 0.4, 0.6); const fH = fMu * fShareH, fA = fMu - fH;
  const pVar = clamp(0.42 + 0.04 * adj, 0.3, 0.62); const pPen = clamp(0.30 + 0.05 * adj, 0.2, 0.46); const penShareH = clamp(0.54 + 0.06 * (lh - la), 0.4, 0.66); const pDisallow = clamp(0.16 + 0.03 * adj, 0.1, 0.27); const redSide = 1 - Math.exp(-redMu * 0.55);
  const lineSet = (mu, ls) => Object.fromEntries(ls.map((ln) => [ln, overUnder(mu, ln)]));
  return {
    corners: { mu: cMu, h: cH, a: cA, total: lineSet(cMu, [8.5, 9.5, 10.5]), team: { h: overUnder(cH, 4.5), a: overUnder(cA, 4.5) }, most: most(cH, cA) },
    cards: { mu: yMu, h: yH, a: yA, total: lineSet(yMu, [3.5, 4.5, 5.5]), red: 1 - Math.exp(-redMu), redH: redSide, redA: redSide, most: most(yH, yA) },
    shots: { mu: sMu, st: stMu, h: sH, a: sA, total: lineSet(sMu, [21.5, 24.5, 27.5]), onTarget: lineSet(stMu, [7.5, 9.5]), most: most(sH, sA) },
    throws: { mu: iMu, h: iH, a: iA, total: lineSet(iMu, [38.5, 41.5, 44.5]), most: most(iH, iA) },
    fouls: { mu: fMu, h: fH, a: fA, total: lineSet(fMu, [21.5, 23.5, 25.5]), most: most(fH, fA) },
    var: { review: pVar, pen: pPen, penH: pPen * penShareH, penA: pPen * (1 - penShareH), disallow: pDisallow },
  };
}
function buildMarkets(p) {
  const ph = p.predictions?.percent || {};
  const num = (v) => parseFloat(String(v || '0')) / 100;
  let pH = num(ph.home), pD = num(ph.draw), pA = num(ph.away);
  let sum = pH + pD + pA;
  const hs = p.teams?.home?.league || {}, as = p.teams?.away?.league || {};
  const est = estimateLambdas(hs, as); const lh = est.lh, la = est.la, T = lh + la;
  const m = scoreMatrix(lh, la); const o = outcome(m); const t = totals(m);
  const scores = []; for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) scores.push({ i, j, p: m[i][j] });
  scores.sort((a, b) => b.p - a.p);
  const lh1 = lh * 0.45, la1 = la * 0.45, lh2 = lh * 0.55, la2 = la * 0.55;
  const m1 = scoreMatrix(lh1, la1), m2 = scoreMatrix(lh2, la2); const o1 = outcome(m1), o2 = outcome(m2); const t1 = totals(m1), t2 = totals(m2);
  let hFirst = 0, hSecond = 0, hEqual = 0;
  for (let a = 0; a < t1.length; a++) for (let b = 0; b < t2.length; b++) { if (a > b) hFirst += t1[a] * t2[b]; else if (b > a) hSecond += t1[a] * t2[b]; else hEqual += t1[a] * t2[b]; }
  const mg = { h1: 0, h2: 0, d: 0, a1: 0, a2: 0 };
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) { if (i - j === 1) mg.h1 += m[i][j]; else if (i - j >= 2) mg.h2 += m[i][j]; else if (i === j) mg.d += m[i][j]; else if (j - i === 1) mg.a1 += m[i][j]; else if (j - i >= 2) mg.a2 += m[i][j]; }
  const htft = {}; const resOf = (x, y) => (x > y ? 'H' : x === y ? 'D' : 'A');
  for (let i1 = 0; i1 <= 5; i1++) for (let j1 = 0; j1 <= 5; j1++) { const p1 = m1[i1][j1]; if (p1 < 1e-6) continue; for (let i2 = 0; i2 <= 5; i2++) for (let j2 = 0; j2 <= 5; j2++) { const p2 = m2[i2][j2]; if (p2 < 1e-6) continue; const key = `${resOf(i1, j1)}${resOf(i1 + i2, j1 + j2)}`; htft[key] = (htft[key] || 0) + p1 * p2; } }
  const htftList = Object.entries(htft).sort((a, b) => b[1] - a[1]);
  const odd = t.filter((_, k) => k % 2 === 1).reduce((x, y) => x + y, 0);
  const btts = (1 - Math.exp(-lh)) * (1 - Math.exp(-la));
  const teamOver = (lam, k) => { let s = 0; for (let i = k + 1; i <= MAXG; i++) s += pois(i, lam); return s; };
  return {
    lh, la, T, pH: o.h, pD: o.d, pA: o.a, dc1x: o.h + o.d, dc12: o.h + o.a, dcx2: o.d + o.a, scores: scores.slice(0, 8), t,
    over: { 1.5: overProb(t, 1.5), 2.5: overProb(t, 2.5), 3.5: overProb(t, 3.5), 4.5: overProb(t, 4.5) },
    ht: o1, htOver: { 0.5: overProb(t1, 0.5), 1.5: overProb(t1, 1.5), 2.5: overProb(t1, 2.5) },
    sh: o2, shOver: { 0.5: overProb(t2, 0.5), 1.5: overProb(t2, 1.5), 2.5: overProb(t2, 2.5) },
    highest: { first: hFirst, second: hSecond, equal: hEqual }, mg, csHome: Math.exp(-la), csAway: Math.exp(-lh), odd, even: 1 - odd,
    btts, bttsNo: 1 - btts, teamHome05: teamOver(lh, 0), teamAway05: teamOver(la, 0), teamHome15: 1 - Math.exp(-lh) * (1 + lh), teamAway15: 1 - Math.exp(-la) * (1 + la), teamHome25: teamOver(lh, 2), teamAway25: teamOver(la, 2),
    props: buildProps(lh, la, T), homeBothHalves: (1 - Math.exp(-lh1)) * (1 - Math.exp(-lh2)), awayBothHalves: (1 - Math.exp(-la1)) * (1 - Math.exp(-la2)),
    homeWinHalf: 1 - (1 - o1.h) * (1 - o2.h), awayWinHalf: 1 - (1 - o1.a) * (1 - o2.a), htft: htftList.slice(0, 4),
  };
}

const BRAND = 'KORA TIPS', BRAND_AR = 'كورة تيبس', MODEL = 'KORA';
const FREE_COUNT = 7, BANKER_MIN = 8.0;
const pct = (x) => { if (!isFinite(x)) return '—'; const n = Math.round(x * 100); return n === 0 && x > 0.001 ? '<1%' : `${n}%`; };
const oddTxt = (p) => (p > 0 ? (1 / p).toFixed(2) : '—');
const confOf = (p) => Math.min(9.9, Math.max(4, Math.round((0.45 + p * 10.2) * 10) / 10));
const confClass = (c) => (c >= 8 ? 'hi' : c >= 6.5 ? 'mid' : 'lo');
const SHORT = { H: '1', D: 'X', A: '2', '1X': '1X', X2: 'X2', '12': '12', O25: 'O2.5', U25: 'U2.5', BTTS: 'Yes', BTTSN: 'No' };

function chooseTip(mk, arH, arA) {
  const list = [
    ['H', mk.pH], ['D', mk.pD], ['A', mk.pA], ['1X', mk.dc1x], ['X2', mk.dcx2],
    ['O25', mk.over[2.5]], ['U25', 1 - mk.over[2.5]], ['BTTS', mk.btts], ['BTTSN', mk.bttsNo],
  ];
  let best = list[0];
  for (const x of list) if (x[1] > best[1]) best = x;
  return { code: best[0], p: best[1] };
}
const LABEL = (code, h, a) => ({
  H: `فوز ${h}`, D: 'تعادل', A: `فوز ${a}`, '1X': `فوز ${h} أو تعادل`, X2: `فوز ${a} أو تعادل`, '12': 'لا تعادل',
  O25: 'أكثر من 2.5 هدف', U25: 'أقل من 2.5 هدف', BTTS: 'الفريقان يسجلان: نعم', BTTSN: 'الفريقان يسجلان: لا',
}[code] || code);
function probOf(code, mk) {
  return { H: mk.pH, D: mk.pD, A: mk.pA, '1X': mk.dc1x, X2: mk.dcx2, '12': mk.dc12, O25: mk.over[2.5], U25: 1 - mk.over[2.5], BTTS: mk.btts, BTTSN: mk.bttsNo }[code];
}
function gradeTip(code, hs, as) {
  const r = hs > as ? 'H' : hs === as ? 'D' : 'A'; const tot = hs + as, btts = hs > 0 && as > 0;
  return { H: r === 'H', D: r === 'D', A: r === 'A', '1X': r !== 'A', X2: r !== 'H', '12': r !== 'D', O25: tot > 2.5, U25: tot < 2.5, BTTS: btts, BTTSN: !btts }[code];
}
// Grade any market shown on the match page from the final score (null = not gradeable).
function gradeKey(key, hs, as) {
  const cs = String(key).match(/^CS_(\d+)_(\d+)$/);
  if (cs) return +cs[1] === hs && +cs[2] === as;
  const r = hs > as ? 'H' : hs === as ? 'D' : 'A'; const tot = hs + as, btts = hs > 0 && as > 0;
  switch (key) {
    case 'H': case 'D': case 'A': case '1X': case 'X2': case '12': case 'O25': case 'U25': case 'BTTS': case 'BTTSN': return gradeTip(key, hs, as);
    case 'O15': return tot > 1.5; case 'O35': return tot > 3.5; case 'O45': return tot >4.5;
    case 'MG_H1': return hs - as === 1; case 'MG_H2': return hs - as >= 2; case 'MG_D': return hs === as;
    case 'MG_A1': return as - hs === 1; case 'MG_A2': return as - hs >= 2;
    case 'TH05': return hs > 0; case 'TH15': return hs >= 2; case 'TA05': return as > 0; case 'TA15': return as >= 2;
    case 'EVEN': return tot % 2 === 0; case 'ODD': return tot % 2 === 1;
  }
  return null;
}

/* ---------- build models ---------- */
const models = new Map();
for (const f of fixtures) {
  const raw = preds[String(f.fixture.id)]; if (!raw) continue;
  const entry = raw.prediction ? raw : { prediction: raw, comparison: raw.comparison || {}, h2h: raw.h2h || [], teams: raw.teams || {} };
  const mk = buildMarkets(entry.prediction);
  const hName = teamName(f.teams.home), aName = teamName(f.teams.away);
  const tip = chooseTip(mk, hName, aName);
  const conf = confOf(tip.p);
  const resRaw = results[String(f.fixture.id)];
  // Use the real match date from results when the API fixture date is off by a day.
  const date = resRaw && resRaw.date ? resRaw.date : localDate(f.fixture.date), time = localTime(f.fixture.date);
  const pick1 = mk.pH >= mk.pD && mk.pH >= mk.pA ? 'H' : mk.pD >= mk.pA ? 'D' : 'A';
  const top = mk.scores[0];
  models.set(f.fixture.id, {
    id: String(f.fixture.id), f, entry, mk, date, time, ts: f.fixture.timestamp, hName, aName,
    lg: { id: f.league.id, name: leagueName(f.league), c: countryName(f.league.country), raw: f.league.name, country: f.league.country, logo: f.league.logo, flag: f.league.flag },
    h: { id: f.teams.home.id, name: hName, en: f.teams.home.name, logo: f.teams.home.logo },
    a: { id: f.teams.away.id, name: aName, en: f.teams.away.name, logo: f.teams.away.logo },
    tip: { code: tip.code, p: tip.p, conf, label: LABEL(tip.code, hName, aName), short: SHORT[tip.code] },
    pick1, pick2: mk.over[2.5] >= 0.5 ? 'O25' : 'U25', pick3: mk.btts >= 0.5 ? 'BTTS' : 'BTTSN',
    score: `${top.i}-${top.j}`, banker: conf >= BANKER_MIN, free: false,
    res: resRaw ? { h: resRaw.h, a: resRaw.a } : null,
    inj: injuries[String(f.fixture.id)] || [],
  });
}
// free picks: top FREE_COUNT per date by confidence
for (const d of [...new Set([...models.values()].map((m) => m.date))]) {
  [...models.values()].filter((m) => m.date === d).sort((a, b) => b.tip.conf - a.tip.conf).slice(0, FREE_COUNT).forEach((m) => { m.free = true; });
}

/* ---------- featured coupon picks (HadafBet bet slip code) ---------- */
// The featured coupon: today's and tomorrow's banker picks (conf >= BANKER_MIN) that did not start yet.
const couponItem = (m) => ({
  id: m.id, home: m.f.teams.home.name, away: m.f.teams.away.name,
  homeAr: m.hName, awayAr: m.aName, league: m.lg.raw, tip: m.tip.code, label: m.tip.label, conf: m.tip.conf, ts: m.ts,
});
const couponPicks = (() => {
  const now = Date.now() / 1000;
  return [...models.values()]
    .filter((m) => (m.date === TODAY || m.date === TOMORROW) && m.banker && !m.res && m.ts > now)
    .sort((a, b) => b.tip.conf - a.tip.conf || a.ts - b.ts)
    .slice(0, 12)
    .map(couponItem);
})();
// Weekly coupon: the banker picks of the next 7 days (upcoming only).
const WEEK_END = addDays(TODAY, 7);
const weeklyPicks = (() => {
  const now = Date.now() / 1000;
  return [...models.values()]
    .filter((m) => m.date >= TODAY && m.date <= WEEK_END && m.banker && !m.res && m.ts > now)
    .sort((a, b) => b.tip.conf - a.tip.conf || a.ts - b.ts)
    .slice(0, 16)
    .map(couponItem);
})();

/* ---------- shared layout ---------- */
const favicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7c6cff"/><stop offset="1" stop-color="#e0479e"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#g)"/><text x="32" y="42" font-size="27" font-weight="900" text-anchor="middle" font-family="Arial" fill="#fff">KT</text></svg>')}`;
const ico = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const icoSearch = ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>');
const icoMenu = ico('<path d="M3 6h18M3 12h18M3 18h18"/>');
const icoArrow = ico('<path d="M5 12h14M13 5l7 7-7 7"/>', 16);
const NAV = [
  ['bet-of-the-day.html', 'أفضل رهان اليوم', 'bod'],
  ['all-matches.html', 'كل المباريات', 'all'],
  ['bet-builder.html', 'منشئ الرهان', 'bb'],
  ['leagues.html', 'الدوريات', 'leagues'],
  ['progress.html', 'السجل', 'progress'],
  ['hitandwin.html', 'اربح كل يوم', 'hw'],
  ['how-it-works.html', 'كيف يعمل', 'how'],
  ['blog.html', 'المدونة', 'blog'],
];
function layout({ title, desc, body, active = '', depth = 0, scripts = [] }) {
  const up = depth ? '../'.repeat(depth) : '';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="icon" href="${favicon}">
<link rel="stylesheet" href="${up}assets/site.css">
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="${up}index.html"><span class="mark">KT</span><span><b>${BRAND_AR}</b><small>توقعات كرة القدم بالذكاء الاصطناعي</small></span></a>
    <nav class="site-nav" aria-label="التنقل الرئيسي">
      ${NAV.map(([href, label, key]) => `<a href="${up}${href}" class="${active === key ? 'active' : ''}">${label}</a>`).join('')}
    </nav>
    <div class="header-actions">
      <a class="icon-btn" href="${up}all-matches.html" title="بحث">${icoSearch}</a>
      <button class="icon-btn menu-btn" aria-label="القائمة">${icoMenu}</button>
      <span class="auth-slot"><a class="btn sm primary" href="${up}login.html">دخول</a></span>
    </div>
  </div>
</header>
${body}
<footer class="site-footer">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <a class="brand" href="${up}index.html" style="margin-bottom:10px"><span class="mark">KT</span><span><b>${BRAND_AR}</b></span></a>
        <p>توقعات كرة قدم إحصائية لكل الدوريات: نتيجة، أهداف، ركنيات، بطاقات، تسديدات، والفار — مع سجل علني لكل توقع.</p>
        <p>تحديث البيانات: ${dayLabel(TODAY)}</p>
      </div>
      <div>
        <h4>الموقع</h4>
        <a href="${up}all-matches.html">كل المباريات</a>
        <a href="${up}bet-of-the-day.html">أفضل رهان اليوم</a>
        <a href="${up}bet-builder.html">منشئ الرهان</a>
        <a href="${up}leagues.html">الدوريات</a>
      </div>
      <div>
        <h4>المزيد</h4>
        <a href="${up}progress.html">السجل والأداء</a>
        <a href="${up}hitandwin.html">اربح كل يوم</a>
        <a href="${up}how-it-works.html">كيف يعمل النموذج</a>
        <a href="${up}blog.html">المدونة</a>
      </div>
      <div>
        <h4>الحساب</h4>
        <a href="${up}subscribe.html">الخطط والأسعار</a>
        <a href="${up}login.html">تسجيل الدخول</a>
        <a href="${up}signup.html">حساب جديد</a>
        <a href="${up}admin.html">لوحة الإدارة</a>
        <a href="${up}about.html">من نحن</a>
      </div>
    </div>
    <p class="disclaimer">تنبيه: الموقع لا يقبل الرهانات ولا يقدّم نصائح مالية. كل الأرقام تقديرات إحصائية من نموذج ${MODEL} وقد تكون خاطئة؛ النتائج النهائية غير مضمونة. اللعب والمراهنة قد يسببان أضراراً مالية، والخدمة لمن هم فوق 18 عاماً. الأسعار المعروضة «عادلة» = 1 ÷ الاحتمال، من دون هامش بوكر.</p>
    <div class="foot-bottom"><span>© ${new Date().getFullYear()} ${BRAND_AR} — جميع الحقوق محفوظة</span><span>مصدر البيانات: API-Football</span></div>
  </div>
</footer>
<script src="${up}assets/data.js"></script>
<script src="${up}assets/app.js"></script>
${scripts.map((s) => `<script src="${s}"></script>`).join('\n')}
</body>
</html>`;
}

/* ---------- snippets ---------- */
const thumbs = (t) => (t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy">` : '');
const feat = (i, title, txt) => `<div class="card feat"><div class="ico">${i}</div><h3>${title}</h3><p>${txt}</p></div>`;
const faq = (q, a) => `<details class="faq"><summary>${q}</summary><div class="ans">${a}</div></details>`;

const allModels = [...models.values()].sort((a, b) => a.ts - b.ts);
const todayM = allModels.filter((m) => m.date === TODAY);
const yestM = allModels.filter((m) => m.date === YESTERDAY);
const byId = new Map(allModels.map((m) => [m.id, m]));

/* ---------- prediction record (graded from final scores) ---------- */
function recordStats(list) {
  const done = list.filter((m) => m.res);
  const won = done.filter((m) => gradeTip(m.tip.code, m.res.h, m.res.a) === true).length;
  return { total: list.length, n: done.length, w: won, l: done.length - won, rate: done.length ? won / done.length : null };
}
const rateTxt = (r) => (r == null ? '—' : (r * 100).toFixed(1) + '%');
const allRecord = recordStats(allModels);
const leagueRecords = new Map();
for (const m of allModels) { if (!leagueRecords.has(m.lg.id)) leagueRecords.set(m.lg.id, []); leagueRecords.get(m.lg.id).push(m); }
for (const [k, v] of leagueRecords) leagueRecords.set(k, recordStats(v));
const teamMap = new Map();
for (const m of allModels) {
  for (const side of ['h', 'a']) {
    const t = m[side];
    if (!teamMap.has(t.id)) teamMap.set(t.id, { id: t.id, name: t.name, logo: t.logo, leagues: new Map() });
    const T = teamMap.get(t.id);
    if (!T.leagues.has(m.lg.id)) T.leagues.set(m.lg.id, m.lg);
  }
}
const teamMatches = (tid) => allModels.filter((m) => m.h.id === tid || m.a.id === tid).sort((a, b) => b.ts - a.ts);

/* ---------- index ---------- */

/* ---------- index ---------- */
function indexPage() {
  const leagueCount = new Set(allModels.map((m) => m.lg.id)).size;
  const hot = todayM.slice().sort((a, b) => b.tip.conf - a.tip.conf)[0] || allModels[allModels.length - 1];
  const bankToday = todayM.filter((m) => m.banker).sort((a, b) => b.tip.conf - a.tip.conf);
  const mk = hot.mk;
  const stLine = (label, h, a, unit = '') => {
    const tot = h + a || 1;
    return `<div class="stlbl">${label}</div><div class="stline"><span>${h.toFixed(1)}${unit}</span><div class="track"><i style="width:${(h / tot * 100).toFixed(0)}%"></i><i style="width:${(a / tot * 100).toFixed(0)}%"></i></div><span>${a.toFixed(1)}${unit}</span></div>`;
  };
  const tick = allModels.slice().sort((a, b) => b.tip.conf - a.tip.conf).slice(0, 12).map((m) =>
    `<span class="tick"><b>${esc(m.h.name)} × ${esc(m.a.name)}</b> · ${esc(m.tip.label)} <span class="p">${m.tip.conf.toFixed(1)}</span></span>`).join('');

  const body = `
<main>
  <section class="coupon-strip" id="kt-coupon" hidden>
    <div class="wrap coupon-inner">
      <div class="coupon-txt">
        <div class="coupon-top">
          <span class="eyebrow">قسيمة اليوم المميزة · هدف بت</span>
          <span class="coupon-badge" id="kt-coupon-new" hidden>جديد</span>
          <span class="coupon-upd" id="kt-coupon-updated"></span>
          <button class="coupon-refresh" id="kt-coupon-refresh" type="button" title="حدّث القسيمة" aria-label="حدّث القسيمة">↻</button>
        </div>
        <div class="coupon-tabs" role="tablist">
          <button type="button" class="on" data-coupon-tab="daily">قسيمة اليوم</button>
          <button type="button" data-coupon-tab="weekly">قسيمة الأسبوع</button>
        </div>
        <p id="kt-coupon-desc">كود قسيمة جاهز من التوقعات المميزة القادمة. انسخه ثم ضعه في هدف بت داخل «تحميل قسيمة برمزها».</p>
        <ul class="coupon-picks" id="kt-coupon-picks"></ul>
        <div class="coupon-stats" id="kt-coupon-stats"></div>
        <div class="coupon-history" id="kt-coupon-history" hidden></div>
      </div>
      <div class="coupon-act">
        <code class="coupon-code ltr" id="kt-coupon-code"></code>
        <div class="coupon-btns">
          <button class="btn primary sm" id="kt-coupon-copy" type="button">نسخ الكود</button>
          <a class="btn sm" id="kt-coupon-link" href="https://taharbn12.github.io/food_app/daily.html" target="_blank" rel="noopener">فتح في هدف بت</a>
          <button class="btn sm" id="kt-coupon-wa" type="button">واتساب</button>
          <button class="btn sm" id="kt-coupon-share" type="button">مشاركة</button>
          <button class="btn sm" id="kt-coupon-qr-btn" type="button">رمز QR</button>
        </div>
        <div class="coupon-qr" id="kt-coupon-qr" hidden><img id="kt-coupon-qr-img" alt="رمز QR للقسيمة" width="180" height="180"></div>
      </div>
    </div>
  </section>
  <section class="hero">
    <div class="wrap">
      <div class="stat-cards home-record">
        <div class="stat-c on"><span>عدد توقعات الموقع</span><b class="ltr">${allRecord.total}</b></div>
        <div class="stat-c"><span>توقعات محسوبة</span><b class="ltr">${allRecord.n}</b></div>
        <div class="stat-c"><span>توقعات صحيحة</span><b class="ltr">${allRecord.w}</b></div>
        <div class="stat-c"><span>نسبة النجاح</span><b class="ltr">${rateTxt(allRecord.rate)}</b></div>
      </div>
      <span class="eyebrow"><span class="pulse"></span> نموذج ${MODEL} · تحليل إحصائي لكل الدوريات</span>
      <h1>توقعات كرة القدم <em>بالذكاء الاصطناعي</em></h1>
      <p class="lead">${BRAND_AR} يحلل المباريات بنموذج ${MODEL} الخاص بنا: ${allModels.length} مباراة مغطاة اليوم وأمس في ${leagueCount} دورياً. كل يوم نفتح <b>${FREE_COUNT}</b> توقعات مجاناً بلا حساب، وكل توقع يُقيَّم أمام نتيجته النهائية.</p>
      <div class="cta">
        <a class="btn primary" href="#predictions">شاهد التوقعات المجانية</a>
        <a class="linkmore" href="all-matches.html">كل المباريات ${icoArrow}</a>
      </div>
      <div class="hero-stats">
        <div><b class="ltr">${allModels.length}</b><span>مباراة بتوقع تفصيلي</span></div>
        <div><b class="ltr">${leagueCount}</b><span>دورياً وبطولة</span></div>
        <div><b class="ltr">${bankToday.length}</b><span>توقع مميز اليوم</span></div>
        <div><b class="ltr">${FREE_COUNT}</b><span>توقعات مجانية يومياً</span></div>
      </div>
    </div>
  </section>

  <div class="ticker"><div class="ticker-track">${tick}${tick}</div></div>

  <section class="section" id="predictions">
    <div class="wrap">
      <div class="section-head">
        <h2>توقعات مجانية بالذكاء الاصطناعي</h2>
        <p>اختر اليوم: أمس، اليوم، أو غداً. التوقعات المميزة مفتوحة للجميع، والباقي في صفحة <a href="all-matches.html" style="color:var(--purple2)">كل المباريات</a>.</p>
      </div>
      <div class="tabs" style="margin-bottom:16px">
        <button class="tab" data-day-tab="${YESTERDAY}">أمس · ${longDate(YESTERDAY)}</button>
        <button class="tab active" data-day-tab="${TODAY}">اليوم · ${longDate(TODAY)}</button>
        <button class="tab" data-day-tab="${TOMORROW}">غداً · ${longDate(TOMORROW)}</button>
      </div>
      ${[YESTERDAY, TODAY, TOMORROW].map((d) => `<div class="card" data-day-panel="${d}" ${d === TODAY ? '' : 'hidden'} style="padding:0;overflow:hidden">
        <div class="picks-head"><h3>التوقعات المجانية — ${d === TODAY ? 'اليوم' : d === YESTERDAY ? 'أمس' : 'غداً'} <span class="cnt" data-count="${d}"></span></h3><span class="note">الأسعار عادلة = 1 ÷ الاحتمال</span></div>
        <div data-table="${d}" data-mode="free"></div>
      </div>`).join('')}
      <div style="text-align:center;margin-top:18px"><a class="btn" href="all-matches.html">كل المباريات ${icoArrow}</a></div>
    </div>
  </section>

  <section class="section alt">
    <div class="wrap">
      <div class="section-head"><span class="eyebrow">مباراة اليوم</span><h2>${esc(hot.h.name)} × ${esc(hot.a.name)}</h2><p>${esc(hot.lg.c)} · ${esc(hot.lg.name)} · ${dayLabel(hot.date)} ${hot.time} بتوقيت السعودية</p></div>
      <div class="motd">
        <div class="left">
          <div class="teams">
            <div>${thumbs(hot.h)}<b>${esc(hot.h.name)}</b></div>
            <div><span class="vs">النتيجة الأقرب</span><div class="sc ltr">${hot.score.replace('-', ' : ')}</div><span class="status-pill ns">لم تبدأ</span></div>
            <div>${thumbs(hot.a)}<b>${esc(hot.a.name)}</b></div>
          </div>
          <div class="chips">
            <span class="chip">1: <b class="ltr">${oddTxt(mk.pH)}</b></span>
            <span class="chip">X: <b class="ltr">${oddTxt(mk.pD)}</b></span>
            <span class="chip">2: <b class="ltr">${oddTxt(mk.pA)}</b></span>
            <span class="chip">أفضل توقع: <b>${esc(hot.tip.label)}</b></span>
            <span class="chip">الثقة: <b class="ltr">${hot.tip.conf.toFixed(1)}/10</b></span>
          </div>
          <p class="note" style="margin-top:14px">أهداف متوقعة: ${esc(hot.h.name)} ${mk.lh.toFixed(2)} — ${esc(hot.a.name)} ${mk.la.toFixed(2)} (المجموع ${mk.T.toFixed(2)}). النتيجة الأكثر احتمالاً <b class="ltr">${hot.score.replace('-', ' - ')}</b>.</p>
          <div class="toolbar" style="margin-top:14px"><a class="btn primary sm" href="matches/${hot.id}.html">كل توقعات المباراة ${icoArrow}</a></div>
        </div>
        <div class="right">
          <h3 style="font-size:16px;font-weight:800;margin-bottom:6px">إحصائيات متوقعة</h3>
          ${stLine('الأهداف المتوقعة (xG)', mk.lh, mk.la)}
          ${stLine('الاستحواذ %', 50 + (mk.lh - mk.la) * 12, 50 - (mk.lh - mk.la) * 12, '%')}
          ${stLine('الركنيات', mk.props.corners.h, mk.props.corners.a)}
          ${stLine('البطاقات الصفراء', mk.props.cards.h, mk.props.cards.a)}
          ${stLine('التسديدات', mk.props.shots.h, mk.props.shots.a)}
          ${stLine('الأخطاء', mk.props.fouls.h, mk.props.fouls.a)}
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="section-head"><span class="eyebrow">قيمنا</span><h2>توقعات كرة القدم ببساطة</h2><p>لا نبيع نتائج ولا نعد بها. نعرض نموذجاً إحصائياً وسجله العلني، والنتيجة النهائية تبقى للعب.</p></div>
      <div class="grid3">
        ${feat('1', 'توقعات لكل الدوريات', `نقيّم كل مباراة بنفس المنهج: من الدوري الإنجليزي الممتاز إلى الدرجات المحلية. ${allModels.length} مباراة مغطاة حالياً في ${leagueCount} دورياً.`)}
        ${feat('2', 'كل الأسواق في مكان واحد', 'فوز، فرصة مزدوجة، أهداف، الفريقان يسجلان، الشوط الأول والنتيجة الصحيحة، مع الركنيات والبطاقات والتسديدات والتماس والأخطاء والفار.')}
        ${feat('3', 'درجة ثقة من 10', 'كل توقع يحمل درجة ثقة من 10. التوقع الذي يبلغ 8.5 فأكثر يصبح «مميزاً» ويظهر في صفحة أفضل رهان اليوم.')}
        ${feat('4', 'النتيجة تُسجَّل أمام التوقع', 'ندخل النتيجة النهائية لكل مباراة ليُحسب التوقع فائزاً أو خاسراً، بلا حذف أي توقع خاسر.')}
        ${feat('5', 'توقعات الإحصائيات', 'أهداف متوقعة (xG)، استحواذ، تسديدات، ركنيات، بطاقات وأخطاء — لكل فريق على حدة.')}
        ${feat('6', 'قوائم الغيابات', 'قائمة الإصابات والغيابات المعلنة من مزوّد البيانات لكل فريق قبل المباراة.')}
      </div>
    </div>
  </section>

  <section class="section alt">
    <div class="wrap">
      <div class="section-head"><span class="eyebrow">كيف يعمل</span><h2>من الأرقام إلى توقع واحد</h2></div>
      <div class="grid3">
        ${feat('١', 'جمع البيانات', 'المباريات، ترتيب الفرق، نتائج آخر المباريات، الاستحواذ والأهداف لكل فريق من مزوّد بيانات رياضي محترف.')}
        ${feat('٢', 'تقدير القوة', `نحسب لكل فريق معدل تسجيل واستقبال على أرضه وخارجها، ثم نقدّر الأهداف المتوقعة لكل فريق (${MODEL} Lambda) من دون تحيز للنتائج القديمة.`) }
        ${feat('٣', 'توزيع بواسون', 'من الأهداف المتوقعة نحسب احتمال كل نتيجة ممكنة (0-0 إلى 9-9)، ومنه كل الأسواق: الفوز، الأهداف، الأشواط، الركنيات وغيرها.')}
      </div>
      <div style="text-align:center;margin-top:18px"><a class="btn" href="how-it-works.html">اقرأ الطريقة كاملة ${icoArrow}</a></div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="section-head"><span class="eyebrow">الخطط</span><h2>أسعارنا</h2><p>كل الخطط تفتح كل التوقعات والإحصائيات والأدوات. في هذه النسخة لا يوجد دفع إلكتروني مفعّل؛ السعر للعرض فقط.</p></div>
      <div class="plans">
        <div class="plan"><span class="note">شهر واحد</span><div class="pr">20.99$ <small>/ شهر</small></div><ul><li>كل توقعات اليوم</li><li>إحصائيات المباريات</li><li>قوائم الغيابات</li></ul><button class="btn sm" data-plan="شهر واحد">اختر الخطة</button></div>
        <div class="plan hot"><span class="note">3 أشهر · الأكثر طلباً</span><div class="pr">15.69$ <small>/ شهر</small></div><ul><li>كل المزايا</li><li>منشئ الرهان كاملاً</li><li>توقعات مميزة 9+</li></ul><button class="btn primary sm" data-plan="3 أشهر">اختر الخطة</button></div>
        <div class="plan"><span class="note">6 أشهر</span><div class="pr">12.49$ <small>/ شهر</small></div><ul><li>كل المزايا</li><li>أفضل قيمة</li></ul><button class="btn sm" data-plan="6 أشهر">اختر الخطة</button></div>
        <div class="plan"><span class="note">مدى الحياة</span><div class="pr">249.99$ <small>مرة واحدة</small></div><ul><li>كل المزايا للأبد</li><li>دعم مباشر</li></ul><button class="btn sm" data-plan="مدى الحياة">اختر الخطة</button></div>
      </div>
    </div>
  </section>

  <section class="section alt">
    <div class="wrap">
      <div class="section-head"><span class="eyebrow">أسئلة شائعة</span><h2>نجيب عن أسئلتك</h2></div>
      ${faq('هل أحتاج حساباً لرؤية التوقعات المجانية؟', 'لا. التوقعات المميزة اليومية مفتوحة للجميع بلا تسجيل. بقية المباريات تظهر في صفحة «كل المباريات».')}
      ${faq('ما معنى درجة الثقة؟', `درجة من 4 إلى 10 تعبّر عن قوة ميل النموذج لهذا الاختيار. ${BANKER_MIN} فأكثر = «مميز»، ويظهر في صفحة أفضل رهان اليوم.`) }
      ${faq('هل الأسعار المعروضة حقيقية؟', 'لا. الأسعار هنا «عادلة» ومحسوبة من احتمال النموذج (1 ÷ الاحتمال) بلا هامش بوكر، وهي للمقارنة فقط. لا نجلب أسعار بوكرات.') }
      ${faq('هل تضمنون النتيجة؟', 'لا. نموذج إحصائي يقيس ما تقوله الأرقام، ولا يعرف النتيجة مسبقاً. بطاقة حمراء أو هدف متأخر قد يغيّر كل شيء.')}
      ${faq('كيف أرى التوقعات الخاسرة؟', 'بعد انتهاء المباراة تظهر نتيجتها الفعلية والتوقع فائزاً أو خاسراً في صفحة السجل أمام الجميع. يمكن أيضاً إدخال النتيجة أو تصحيحها من لوحة الإدارة.')}
    </div>
  </section>
</main>`;
  return layout({ title: `${BRAND_AR} — توقعات كرة القدم بالذكاء الاصطناعي`, desc: `توقعات كرة قدم إحصائية لكل الدوريات: نتيجة، أهداف، ركنيات، بطاقات وتشكيل. ${FREE_COUNT} توقعات مجانية يومياً.`, body, active: '', depth: 0 });
}

/* ---------- all matches ---------- */
function allMatchesPage() {
  const leagueCount = new Set(todayM.map((m) => m.lg.id)).size;
  // A tab for every match day in the data: today, tomorrow, and the archive of past days (never deleted).
  const allDates = [...new Set(allModels.map((m) => m.date))].sort();
  const dateLabel = (d) => d === TODAY ? 'اليوم' : d === TOMORROW ? 'غداً' : d === YESTERDAY ? 'أمس' : d < TODAY ? 'السجل' : 'قادم';
  const dayTabs = allDates.map((d) => `<button class="tab ${d === TODAY ? 'active' : ''}" data-am-date="${d}">${dateLabel(d)} · ${longDate(d)}${d !== TODAY && d !== TOMORROW && d !== YESTERDAY ? ' ' + d.slice(0, 4) : ''}</button>`).join('');
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="page-head">
    <div>
      <div class="crumb"><a href="index.html">الرئيسية</a> / كل المباريات</div>
      <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">توقعات مباريات اليوم</h1>
      <p class="note" style="margin-top:6px">${todayM.length} مباراة في ${leagueCount} دورياً، كل واحدة بوقتها وسعرها العادل واختيار النموذج. ${FREE_COUNT} توقعات مجانية في الأعلى.</p>
    </div>
    <input class="inp" id="am-search" placeholder="ابحث عن فريق أو دوري…" style="min-width:240px">
  </div>
  <div class="tabs" style="margin:14px 0 4px;flex-wrap:wrap">
    ${dayTabs}
  </div>
  <div id="am-root" data-date="${TODAY}" class="layout-side" style="margin-top:14px">
    <div>
      <div class="stat-cards">
        <div class="stat-c on"><span>مُقيَّمة</span><b class="ltr" id="am-total">${todayM.length}</b></div>
        <div class="stat-c"><span>الدوريات</span><b class="ltr" id="am-leagues-n">${leagueCount}</b></div>
        <div class="stat-c"><span>توقعات مجانية</span><b class="ltr" id="am-count">${todayM.filter((m) => m.free).length}</b></div>
        <div class="stat-c"><span>مقفلة</span><b class="ltr" id="am-rest-count">${todayM.filter((m) => !m.free).length}</b></div>
      </div>
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
        <div class="picks-head"><h3>توقعات اليوم المجانية</h3><span class="note">مفتوحة للجميع</span></div>
        <div id="am-free"></div>
      </div>
      <div class="card" style="padding:0;overflow:hidden">
        <div class="picks-head"><h3>بقية المباريات المقيَّمة</h3><span class="note">اضغط على أي مباراة لقراءة تفاصيلها</span></div>
        <div id="am-rest"></div>
      </div>
    </div>
    <aside class="side-box card" id="am-countries" style="padding:14px"></aside>
  </div>
  <div class="panel prose" style="margin-top:24px">
    <h2 style="font-size:20px">عن صفحة كل المباريات</h2>
    <p>هنا نعرض كل مباراة قيّمها نموذج ${MODEL}: التوقيت بتوقيت السعودية، السعر العادل لكل نتيجة (1 · X · 2)، أفضل توقع في سوق النتيجة أو الأهداف أو الفريقين، ودرجة الثقة من 10. اضغط على أي صف لتفتح صفحة المباراة وكل أسواقها.</p>
    <p><b>1 · X · 2</b>: فوز المضيف، تعادل، فوز الضيف. <b>1X2</b>: أفضل اختيار في سوق النتيجة. <b>O/U</b>: أكثر أو أقل من 2.5 هدف. <b>BTTS</b>: هل يسجل الفريقان معاً.</p>
  </div>
</main>`;
  return layout({ title: `توقعات مباريات اليوم ${dayLabel(TODAY)} | ${BRAND_AR}`, desc: `كل مباريات اليوم ${dayLabel(TODAY)} مع التوقعات والأسعار العادلة ودرجة الثقة.`, body, active: 'all', depth: 0 });
}

/* ---------- bet of the day ---------- */
function bodPage() {
  const bankT = todayM.filter((m) => m.banker).sort((a, b) => b.tip.conf - a.tip.conf);
  const bankY = yestM.filter((m) => m.banker).sort((a, b) => b.tip.conf - a.tip.conf);
  const combo = bankT.slice(0, 3).reduce((acc, m) => acc * (1 / m.tip.p), 1);
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / أفضل رهان اليوم</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">أفضل رهان اليوم · قسيمة اليوم</h1>
  <p class="note" style="margin:6px 0 18px">التوقعات المميزة: درجة ثقة ${BANKER_MIN} فأكثر من 10. هذه أعلى درجات النموذج، وليست ضماناً للنتيجة.</p>
  ${bankT.length ? `<div class="card" style="border-color:rgba(124,108,255,.5);margin-bottom:18px;background:linear-gradient(135deg,rgba(124,108,255,.2),rgba(224,71,158,.08))">
    <span class="eyebrow">قسيمة اليوم المقترحة</span>
    <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:8px">
      <div>${bankT.slice(0, 3).map((m) => `<div style="margin-bottom:6px"><b>${esc(m.h.name)} × ${esc(m.a.name)}</b> — ${esc(m.tip.label)} <span class="odd on ltr">${oddTxt(m.tip.p)}</span></div>`).join('')}</div>
      <div style="text-align:center"><span class="note">السعر العادل للقسيمة</span><div style="font:900 34px var(--num)" class="ltr">${combo.toFixed(2)}</div><span class="note">${bankT.slice(0, 3).length} اختيارات</span></div>
    </div>
  </div>` : '<div class="msg warn">لا توجد توقعات مميزة اليوم بهذا الحد. تابع صفحة كل المباريات.</div>'}
  <div class="card" style="padding:0;overflow:hidden;margin-bottom:18px">
    <div class="picks-head"><h3>توقعات اليوم المميزة</h3><span class="cnt ltr">${bankT.length}</span></div>
    <div data-bod="${TODAY}"></div>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <div class="picks-head"><h3>توقعات أمس المميزة</h3><span class="cnt ltr">${bankY.length}</span></div>
    <div data-bod="${YESTERDAY}"></div>
  </div>
  <div class="panel prose" style="margin-top:22px">
    <h2 style="font-size:20px">ما معنى «توقع مميز»؟</h2>
    <p>نموذج ${MODEL} يعطي كل اختيار درجة ثقة من 10. الاختيار الذي يبلغ ${BANKER_MIN} فأكثر نسميه «مميزاً»، ونعرض اليوم الأفضل منه في هذه الصفحة مع قسيمة مقترحة من أقوى ثلاثة اختيارات. السعر المعروض عادل (1 ÷ الاحتمال) وقد يختلف عن أسعار البوكرات.</p>
  </div>
</main>`;
  return layout({ title: `أفضل رهان اليوم ${dayLabel(TODAY)} | ${BRAND_AR}`, desc: `أفضل توقعات النموذج اليوم بدرجة ثقة ${BANKER_MIN} فأكثر مع قسيمة اليوم.`, body, active: 'bod', depth: 0 });
}

/* ---------- bet builder ---------- */
function builderPage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / منشئ الرهان</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">منشئ الرهان الآلي</h1>
  <p class="note" style="margin:6px 0 18px">حدّد اليوم والسعر المستهدف والأسواق وأقل ثقة، وستتحدث القسيمة فوراً حسب مدخلاتك. أو اطلب من الذكاء الاصطناعي توليد قسيمة ببحث معمق في بيانات المباريات حسب نفس المدخلات.</p>
  <div id="bb-root" class="layout-side">
    <div>
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
        <div class="picks-head"><h3>قسيمتك</h3><span class="note"><b class="ltr" id="bb-n">0</b> اختيارات · السعر <b class="ltr" id="bb-odds">1.00</b></span></div>
        <div id="bb-list" style="padding:4px 8px 10px"></div>
        <div class="toolbar" style="padding:0 18px 14px"><button class="btn sm" id="bb-copy">نسخ القسيمة</button><button class="btn primary sm" id="bb-ai" type="button">✦ توليد القسيمة بالذكاء الاصطناعي</button></div>
        <div id="bb-quota" class="ai-quota" style="margin:0 18px 14px" hidden></div>
        <div id="bb-ai-out" class="ai-out" style="padding:0 18px 16px" hidden></div>
      </div>
      <div class="panel prose"><h2 style="font-size:19px">كيف تعمل القسيمة؟</h2><p><b>التوليد التلقائي:</b> نأخذ اختيارات اليوم المطابقة لمدخلاتك (اليوم، أقل سعر، أقل ثقة، الأسواق)، نرتّبها من الأعلى احتمالاً، ثم نختار اختياراً واحداً لكل مباراة حتى نصل إلى العدد أو السعر المستهدف. تتحدث القسيمة تلقائياً عند تغيير أي إدخال.</p><p><b>توليد الذكاء الاصطناعي:</b> يقرأ الذكاء الاصطناعي المباريات المتاحة (الاحتمالات والغيابات) وشروطك ومعطياتك الإضافية، ثم يختار القسيمة مع سبب لكل اختيار. يحتسب من حدك اليومي للذكاء الاصطناعي، والنتيجة تقدير لا ضمان.</p><p>السعر المعروض حاصل ضرب الأسعار العادلة (بلا هامش بوكر)، وليس وعداً بالفوز.</p></div>
    </div>
    <aside class="card">
      <h3 style="font-weight:800;margin-bottom:10px">إعدادات القسيمة</h3>
      <label class="note">اليوم</label><select class="inp" id="bb-day" style="width:100%;margin:6px 0 12px"><option value="${TODAY}">اليوم (${dayLabel(TODAY)})</option><option value="${TOMORROW}">الغد (${dayLabel(TOMORROW)})</option></select>
      <label class="note">السعر المستهدف</label><input class="inp ltr" id="bb-target" type="number" step="0.1" value="3.00" style="width:100%;margin:6px 0 12px">
      <label class="note">عدد المباريات</label><select class="inp" id="bb-count" style="width:100%;margin:6px 0 12px"><option value="2">2</option><option value="3">3</option><option value="4" selected>4</option><option value="6">6</option><option value="8">8</option><option value="10">10</option></select>
      <label class="note">أقل سعر للاختيار</label><input class="inp ltr" id="bb-min" type="number" step="0.05" value="1.10" style="width:100%;margin:6px 0 12px">
      <label class="note">أقل ثقة (0–10)</label><input class="inp ltr" id="bb-conf" type="number" step="0.1" value="0" min="0" max="10" style="width:100%;margin:6px 0 12px">
      <label class="note">الأسواق المتاحة</label><div class="chips" id="bb-markets" style="margin-top:8px"></div>
      <label class="note" style="display:block;margin-top:12px">معطيات إضافية للذكاء الاصطناعي (اختياري)</label><textarea class="inp" id="bb-note" maxlength="400" placeholder="مثال: تجنّب الأسواق الخطرة، أو فضّل الفرق المرشحة، أو معطيات وصلتك عن الفرق" style="margin-top:6px"></textarea>
      <p class="note" style="margin-top:12px">تنبيه: الأسعار عادلة ومحسوبة من الاحتمال، والقسيمة لا تضمن أي ربح.</p>
    </aside>
  </div>
</main>`;
  return layout({ title: `منشئ الرهان الآلي | ${BRAND_AR}`, desc: 'ركّب قسيمة من أعلى توقعات اليوم ثقة بالسعر الذي تريده، بتوليد تلقائي أو بالذكاء الاصطناعي.', body, active: 'bb', depth: 0 });
}

/* ---------- leagues ---------- */
function leaguesDirectory() {
  const lmap = new Map();
  for (const m of allModels) {
    if (!lmap.has(m.lg.id)) lmap.set(m.lg.id, { id: m.lg.id, name: m.lg.name, c: m.lg.c, logo: m.lg.logo, flag: m.lg.flag, n: 0, today: 0 });
    const L = lmap.get(m.lg.id); L.n++; if (m.date === TODAY) L.today++;
  }
  const leagues = [...lmap.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const byC = new Map();
  for (const L of leagues) { if (!byC.has(L.c)) byC.set(L.c, []); byC.get(L.c).push(L); }
  const card = (L) => `<a class="card feat" href="leagues/${L.id}.html" style="flex-direction:row;align-items:center;gap:12px;padding:14px">
    ${L.logo ? `<img src="${esc(L.logo)}" alt="" style="width:34px;height:34px;object-fit:contain">` : ''}
    <div><h3 style="font-size:15px">${esc(L.name)}</h3><p style="font-size:12px">${L.n} مباراة${L.today ? ` · ${L.today} اليوم` : ''}</p></div>
    <span class="note" style="margin-inline-start:auto">${L.flag ? `<img src="${esc(L.flag)}" alt="" style="width:22px;height:15px;object-fit:cover;border-radius:3px">` : ''}</span>
  </a>`;
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / الدوريات</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">الدوريات والبطولات</h1>
  <p class="note" style="margin:6px 0 22px">${leagues.length} دورياً مغطى حالياً. اختر دورياً لعرض مبارياته وتوقعاتها.</p>
  ${[...byC.entries()].map(([c, ls]) => `<div class="section-head" style="margin-top:22px;margin-bottom:12px"><h2 style="font-size:20px">${esc(c)} <span class="note" style="font-weight:600">(${ls.length})</span></h2></div><div class="grid3">${ls.map(card).join('')}</div>`).join('')}
</main>`;
  return layout({ title: `كل الدوريات | ${BRAND_AR}`, desc: 'قائمة الدوريات المغطاة وتوقعات كل دوري.', body, active: 'leagues', depth: 0 });
}

function leaguePage(L) {
  const m = L.matches.filter((x) => models.has(x.fixture.id));
  const lid = L.league.id;
  const arName = leagueName(L.league), cName = countryName(L.league.country);
  const lgModels = allModels.filter((x) => x.lg.id === lid);
  const lgTeams = new Map();
  for (const x of lgModels) for (const t of [x.h, x.a]) if (!lgTeams.has(t.id)) lgTeams.set(t.id, t);
  const teamRows = [...lgTeams.values()]
    .map((t) => ({ t, rec: recordStats(lgModels.filter((x) => x.h.id === t.id || x.a.id === t.id)) }))
    .sort((a, b) => (b.rec.rate ?? -1) - (a.rec.rate ?? -1) || b.rec.n - a.rec.n || b.rec.total - a.rec.total);
  const teamTable = lgModels.length === 0 ? '' : `
  <div class="card" style="padding:0;overflow:hidden;margin-top:16px">
    <div class="picks-head"><h3>إحصائيات فرق ${esc(arName)}</h3><span class="note">عدد توقعات الموقع لكل فريق ونسبة نجاحها</span></div>
    <div class="picks-wrap"><table class="picks" style="min-width:560px"><thead><tr><th>#</th><th>الفريق</th><th>نسبة النجاح</th><th>عدد التوقعات</th><th>محسوبة</th><th>صحيحة</th></tr></thead><tbody>${teamRows.map(({ t, rec }, i) => `<tr>
      <td class="ltr">${i + 1}</td>
      <td><div class="t-teams" style="min-width:170px"><a class="t-team team-link" href="../teams/${t.id}.html">${thumbs(t)}<span>${esc(t.name)}</span></a></div></td>
      <td class="ltr"><b>${rateTxt(rec.rate)}</b></td>
      <td class="ltr">${rec.total}</td>
      <td class="ltr">${rec.n}</td>
      <td class="ltr">${rec.w}</td>
    </tr>`).join('')}</tbody></table></div>
  </div>`;
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="../index.html">الرئيسية</a> / <a href="../leagues.html">الدوريات</a> / ${esc(arName)}</div>
  <div class="page-head">
    <div style="display:flex;align-items:center;gap:12px">
      ${L.league.logo ? `<img src="${esc(L.league.logo)}" alt="" style="width:46px;height:46px;object-fit:contain">` : ''}
      <div><h1 style="font-size:clamp(24px,3vw,34px);font-weight:900">${esc(arName)}</h1><p class="note">${esc(cName)} · ${esc(L.league.name)} · ${L.matches.length} مباراة قادمة${m.length ? ` · ${m.length} بتوقع تفصيلي` : ''}</p></div>
    </div>
  </div>
  <div class="card" style="padding:0;overflow:hidden;margin-top:16px">
    <div class="picks-head"><h3>مباريات ${esc(arName)} وتوقعاتها</h3><span class="note">اضغط على أي مباراة للتفاصيل</span></div>
    <div data-league-table="${lid}"></div>
  </div>
  ${teamTable}
  ${m.length === 0 ? '<div class="msg warn" style="margin-top:14px">لا توجد توقعات تفصيلية لهذا الدوري حالياً (حصتنا المجانية من مزوّد البيانات محدودة يومياً). المباريات متاحة عند تجدد الحصة.</div>' : ''}
  <div class="panel prose" style="margin-top:18px">
    <h2 style="font-size:19px">عن ${esc(arName)}</h2>
    <p>هذه الصفحة تجمع مباريات ${esc(arName)} (${esc(cName)}) القادمة مع توقعات نموذج ${MODEL}: أفضل اختيار، الأسعار العادلة، ودرجة الثقة. اضغط على أي مباراة لتفتح صفحتها الكاملة بكل الأسواق والإحصائيات والغيابات.</p>
  </div>
  <div class="pager"><a class="btn" href="../leagues.html">كل الدوريات</a><a class="btn primary" href="../all-matches.html">كل المباريات</a></div>
</main>`;
  return layout({ title: `توقعات ${arName} | ${BRAND_AR}`, desc: `توقعات مباريات ${arName} (${cName}): النتائج المتوقعة والأسعار العادلة.`, body, active: 'leagues', depth: 1 });
}

/* ---------- progress ---------- */
function progressPage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / السجل والأداء</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">سجل النتائج والأداء</h1>
  <p class="note" style="margin:6px 0 18px">كل توقع يُقيَّم أمام النتيجة النهائية، ربح أو خسر، بلا حذف. تُحسب النتائج تلقائياً من النتيجة الفعلية للمباراة، ويمكن تصحيح أي نتيجة من لوحة الإدارة.</p>
  <div id="pg-root">
    <div class="stat-cards">
      <div class="stat-c on"><span>توقعات محسوبة</span><b class="ltr" id="pg-all-n">0</b></div>
      <div class="stat-c"><span>صحيحة</span><b class="ltr" id="pg-all-won">0</b></div>
      <div class="stat-c"><span>نسبة النجاح</span><b class="ltr" id="pg-all-rate">—</b></div>
      <div class="stat-c"><span>توقعات مميزة</span><b class="ltr" id="pg-bank-n">0</b> <small class="note">نسبة <span id="pg-bank-rate">—</span></small></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="card" style="padding:0;overflow:hidden">
        <div class="picks-head"><h3>آخر النتائج المحسوبة</h3></div>
        <div class="picks-wrap"><table class="picks" style="min-width:640px"><thead><tr><th>التاريخ</th><th>المباراة</th><th>التوقع</th><th>الثقة</th><th>النتيجة</th><th>الحالة</th></tr></thead><tbody id="pg-rows"></tbody></table></div>
      </div>
      <div class="card" style="padding:0;overflow:hidden">
        <div class="picks-head"><h3>حسب السوق</h3></div>
        <div class="picks-wrap"><table class="picks" style="min-width:0"><thead><tr><th>السوق</th><th>عدد التوقعات</th><th>متوسط الاحتمال</th><th>النجاح المحسوب</th></tr></thead><tbody id="pg-markets"></tbody></table></div>
      </div>
    </div>
  </div>
  <div class="panel prose" style="margin-top:20px">
    <h2 style="font-size:19px">كيف نحسب النتائج؟</h2>
    <p>عند انتهاء المباراة نأخذ نتيجتها النهائية (مثلاً 2-1) ونقارنها بأفضل توقع: «فوز المضيف» يفوز إذا سجّل المضيف أكثر، «أكثر من 2.5» يفوز إذا كان المجموع 3 أهداف أو أكثر، وهكذا. ويمكن إدخال النتيجة أو تصحيحها من لوحة الإدارة. كل الأسعار المعروضة عادلة (1 ÷ الاحتمال) وليست عوائد فعلية من بوكر.</p>
  </div>
  <div class="pager"><a class="btn" href="index.html">الرئيسية</a><a class="btn primary" href="all-matches.html">كل المباريات</a></div>
</main>`;
  return layout({ title: `سجل النتائج والأداء | ${BRAND_AR}`, desc: 'سجل علني: نسبة التوقعات الصحيحة حسب السوق.', body, active: 'progress', depth: 0 });
}

/* ---------- hit and win ---------- */
function hitWinPage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / اربح كل يوم</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">اربح كل يوم · 10 من 10</h1>
  <p class="note" style="margin:6px 0 18px">اختر 1 أو X أو 2 لعشر مباريات من اليوم. إن أصبت العشر كلها، تفوز باشتراك مدى الحياة. في هذه النسخة الجائزة رمزية والقائمة محفوظة في متصفحك.</p>
  <div class="layout-side" id="hw-root">
    <div>
      <div class="card" style="padding:0;overflow:hidden">
        <div class="picks-head"><h3>مباريات اليوم</h3><span class="note">${dayLabel(TODAY)}</span></div>
        <div id="hw-list" style="padding:4px 18px 10px"></div>
        <div class="toolbar" style="padding:0 18px 16px"><button class="btn primary" id="hw-submit">إرسال القسيمة</button><span class="note">قسيمة واحدة في اليوم.</span></div>
      </div>
    </div>
    <aside>
      <div class="card" style="margin-bottom:14px">
        <h3 style="font-weight:800;margin-bottom:8px">القواعد</h3>
        <ol style="padding-inline-start:18px;margin:0;color:var(--muted);font-size:13px;line-height:2">
          <li>سجّل الدخول أولاً.</li><li>اختر النتيجة لكل مباراة من العشر.</li><li>أرسل القسيمة قبل بدء المباريات.</li><li>10 من 10 = جائزة.</li>
        </ol>
      </div>
      <div class="card"><h3 style="font-weight:800;margin-bottom:8px">قسائمي</h3><div id="hw-slips"></div></div>
    </aside>
  </div>
</main>`;
  return layout({ title: `اربح كل يوم | ${BRAND_AR}`, desc: 'اختر نتائج عشر مباريات واربح إن أصبتها كلها.', body, active: 'hw', depth: 0 });
}

/* ---------- static info pages ---------- */
const plansHTML = () => `
  <div class="plans">
    <div class="plan"><span class="note">شهر واحد</span><div class="pr">20.99$ <small>/ شهر</small></div><ul><li>كل توقعات اليوم</li><li>إحصائيات المباريات</li><li>قوائم الغيابات</li><li>منشئ الرهان</li></ul><button class="btn sm" data-plan="شهر واحد">اختر الخطة</button></div>
    <div class="plan hot"><span class="note">3 أشهر · الأكثر طلباً</span><div class="pr">15.69$ <small>/ شهر</small></div><ul><li>كل المزايا</li><li>منشئ الرهان كامل</li><li>توقعات مميزة 9+</li></ul><button class="btn primary sm" data-plan="3 أشهر">اختر الخطة</button></div>
    <div class="plan"><span class="note">6 أشهر · أفضل قيمة</span><div class="pr">12.49$ <small>/ شهر</small></div><ul><li>كل المزايا</li><li>أفضل سعر شهري</li></ul><button class="btn sm" data-plan="6 أشهر">اختر الخطة</button></div>
    <div class="plan"><span class="note">مدى الحياة</span><div class="pr">249.99$ <small>مرة واحدة</small></div><ul><li>كل المزايا للأبد</li><li>دعم مباشر</li></ul><button class="btn sm" data-plan="مدى الحياة">اختر الخطة</button></div>
  </div>`;

function howPage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / كيف يعمل</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">كيف يعمل نموذج ${MODEL}؟</h1>
  <div class="grid3" style="margin-top:18px">
    ${feat('١', 'قبل المباراة', 'نحمّل المباريات مسبقاً مع أرقام الفريقين: ترتيبهما، أهدافهما على أرضهما وخارجها، آخر النتائج، والمواجهات السابقة.')}
    ${feat('٢', 'أهداف متوقعة', 'لكل فريق نقدر معدل التسجيل والاستقبال، ثم ندمجهما مع معدل الخصم وقوة الدوري لنحصل على أهداف متوقعة (λ) للمضيف والضيف.')}
    ${feat('٣', 'توزيع بواسون', 'نوزّع احتمال كل نتيجة من 0-0 إلى 9-9. من هذا التوزيع نستخرج كل سوق: الفوز، الفرصة المزدوجة، الأهداف، الأشواط، الفريقان يسجلان.')}
    ${feat('٤', 'أسواق إضافية', 'الركنيات والبطاقات والتسديدات والتماس والأخطاء والفار تُقدَّر من متوسطات المباريات بعد تعديلها بحسب إجمالي الأهداف المتوقعة وقوة الفريقين.')}
    ${feat('٥', 'درجة الثقة', `نحوّل احتمال الاختيار إلى درجة من 10. ${BANKER_MIN} فأكثر = «مميز». التوقعات المجانية اليومية محدودة بسبعة اختيارات.`) }
    ${feat('٦', 'تقييم علني', 'عند انتهاء المباراة تُسجَّل نتيجتها الفعلية ويُوضع التوقع في السجل فائزاً أو خاسراً، ونعرض النسبة حسب السوق. نخسر أحياناً ونعرض ذلك.')}
  </div>
  <div class="panel prose" style="margin-top:22px">
    <h2>ما الذي لا يفعله النموذج؟</h2>
    <p>لا يعرف التشكيلة الأخيرة ولا الحالة النفسية ولا الطقس ولا قرارات الحكم. لا يضمن نتيجة ولا ينصح بالمراهنة. إنه مقياس إحصائي لما تقوله الأرقام قبل صافرة البداية.</p>
    <h2>لماذا الأسعار «عادلة»؟</h2>
    <p>الخطة المجانية من مزوّد البيانات لا تشمل أسعار البوكرات. لذلك نعرض سعراً عادلاً = 1 ÷ احتمال النموذج (بلا هامش)، لتقارنه بأسعار البوكرات عندك وتعرف إن كانت تستحق.</p>
  </div>
  <div class="pager"><a class="btn" href="index.html">الرئيسية</a><a class="btn primary" href="all-matches.html">كل المباريات</a></div>
</main>`;
  return layout({ title: `كيف يعمل النموذج | ${BRAND_AR}`, desc: 'شرح طريقة حساب التوقعات: أهداف متوقعة، بواسون، أسواق، درجة ثقة.', body, active: 'how', depth: 0 });
}
function aboutPage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / من نحن</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">من نحن</h1>
  <div class="panel prose" style="margin-top:18px">
    <p>${BRAND_AR} موقع عربي لتوقعات كرة القدم مبني على نموذج إحصائي خاص اسمه ${MODEL}. لا نبيع نتائج ولا نتلقى رهانات، ولا نعد بأي ربح. هدفنا أن نعرض التحليل بوضوح: الأرقام، الاحتمال، ودرجة الثقة، ثم النتيجة الحقيقية أمامها.</p>
    <h2>شفافية</h2>
    <p>كل توقع يُنشر قبل المباراة ولا يتغيّر. عند انتهاء المباراة تظهر نتيجتها الفعلية والتوقع فائزاً أو خاسراً في صفحة السجل. لا نحذف التوقعات الخاسرة.</p>
    <h2>مصدر البيانات</h2>
    <p>المباريات وأرقام الفرق والإصابات تأتي من API-Football (api-sports.io). الحساب الإحصائي والتوقعات من نموذجنا داخل هذا الموقع.</p>
    <h2>مسؤولية</h2>
    <p>الموقع لمن هم فوق 18 عاماً. المراهنة قد تسبب خسائر مالية وإدماناً. إن لم تكن مرتاحاً للخسارة المحتملة فلا تراهن.</p>
  </div>
</main>`;
  return layout({ title: `من نحن | ${BRAND_AR}`, desc: 'عن موقع KORA TIPS وشفافية التوقعات.', body, depth: 0 });
}
function subscribePage() {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / الاشتراك</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">اختر خطتك</h1>
  <p class="note" style="margin:6px 0 18px">كل الخطط تفتح كل التوقعات والإحصائيات والأدوات. <b>ملاحظة:</b> الدفع غير مفعّل في هذه النسخة؛ اختيار الخطة يسجّل بريدك في قائمة الانتظار فقط.</p>
  ${plansHTML()}
  <div class="card" style="margin-top:20px;max-width:520px">
    <h3 style="font-weight:800;margin-bottom:8px">أو اترك بريدك فقط</h3>
    <form id="subscribe-form" style="display:flex;gap:8px;flex-wrap:wrap"><input class="inp" name="email" type="email" required placeholder="بريدك الإلكتروني" style="flex:1;min-width:200px"><button class="btn primary" type="submit">تسجيل</button></form>
  </div>
</main>`;
  return layout({ title: `الخطط والأسعار | ${BRAND_AR}`, desc: 'خطط اشتراك KORA TIPS.', body, depth: 0 });
}
function loginPage(signup) {
  const next = 'index.html';
  const body = `
<main class="wrap" style="padding:40px 0 60px">
  <div class="login-box card" style="text-align:start">
    <div class="mark" style="text-align:center">KT</div>
    <h1 style="font-size:24px;font-weight:900;text-align:center">${signup ? 'حساب جديد' : 'تسجيل الدخول'}</h1>
    <p class="note" style="text-align:center;margin:6px 0 16px">${signup ? 'أنشئ حساباً لحفظ اختياراتك في «اربح كل يوم».' : 'ادخل لحفظ اختياراتك ومتابعة قسائمك.'} الحساب محلي في هذا المتصفح.</p>
    <form id="${signup ? 'signup-form' : 'login-form'}" data-next="${next}" style="display:flex;flex-direction:column;gap:8px">
      ${signup ? '<input class="inp" name="name" placeholder="الاسم" required>' : ''}
      <input class="inp ltr" name="email" type="email" placeholder="البريد الإلكتروني" required>
      <input class="inp ltr" name="pass" type="password" placeholder="كلمة المرور" required>
      <button class="btn primary" type="submit">${signup ? 'إنشاء الحساب' : 'دخول'}</button>
    </form>
    <p class="note" style="margin-top:12px;text-align:center">${signup ? 'لديك حساب؟ <a href="login.html" style="color:var(--purple2)">سجّل الدخول</a>' : 'جديد؟ <a href="signup.html" style="color:var(--purple2)">أنشئ حساباً</a>'}</p>
    <p class="note" style="margin-top:8px;text-align:center">مدير الموقع؟ <a href="admin.html" style="color:var(--purple2)">لوحة الإدارة</a></p>
  </div>
</main>`;
  return layout({ title: `${signup ? 'حساب جديد' : 'تسجيل الدخول'} | ${BRAND_AR}`, desc: 'دخول أو إنشاء حساب.', body, depth: 0 });
}

/* ---------- blog ---------- */
function blogPage() {
  const picks = todayM.slice().sort((a, b) => b.tip.conf - a.tip.conf).slice(0, 6);
  const cards = picks.map((m) => `<a class="card post" href="blog/${m.id}.html">
    <div class="pmeta"><span class="tag">معاينة مباراة</span><span>${dayLabel(m.date)} · ${m.time}</span></div>
    <h3>${esc(m.h.name)} × ${esc(m.a.name)}: ${esc(m.tip.label)}</h3>
    <p>${esc(m.lg.name)} — أهداف متوقعة ${m.mk.T.toFixed(2)}، أفضل اختيار بثقة ${m.tip.conf.toFixed(1)}/10. اقرأ المعاينة الكاملة.</p>
  </a>`).join('');
  const guides = [
    ['قراءة الاحتمالات والسعر العادل', 'السعر العادل = 1 ÷ الاحتمال. إذا أعطى النموذج احتمالاً 50%، فالسعر العادل 2.00. قارنه بسعر البوكر لتعرف إن كانت هناك قيمة.', 'guide-odds.html'],
    ['ما معنى 1X وX2 و12؟', '1X: فوز المضيف أو التعادل. X2: فوز الضيف أو التعادل. 12: لا تعادل. هذه أسواق الفرصة المزدوجة وأقل خطورة من سوق الفوز المباشر.', 'guide-dc.html'],
    ['أكثر من 2.5 هدف: كيف يُحسب؟', 'إذا كان مجموع أهداف المباراة 3 فأكثر فالرهان يفوز. نعرض أيضاً 1.5 و3.5 و4.5 في صفحة كل مباراة.', 'guide-ou.html'],
  ];
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="index.html">الرئيسية</a> / المدونة</div>
  <h1 style="font-size:clamp(26px,3.4vw,38px);font-weight:900">معاينات المباريات وأدلة الرهان</h1>
  <p class="note" style="margin:6px 0 20px">تحليل بالأرقام من نموذج ${MODEL}، وأدلة مبسطة لأسواق الرهان.</p>
  <div class="section-head" style="margin-bottom:12px"><h2 style="font-size:22px">أحدث المعاينات</h2></div>
  <div class="posts">${cards || '<p class="empt">لا مباريات اليوم.</p>'}</div>
  <div class="section-head" style="margin:34px 0 12px"><h2 style="font-size:22px">أدلة الرهان</h2></div>
  <div class="posts">${guides.map(([t, d, h]) => `<a class="card post" href="blog/${h}"><div class="pmeta"><span class="tag">دليل</span></div><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
  <div id="blog-extra"></div>
</main>`;
  return layout({ title: `المدونة | ${BRAND_AR}`, desc: 'معاينات المباريات وأدلة أسواق الرهان.', body, active: 'blog', depth: 0 });
}

function postPage(title, tag, date, htmlContent, desc) {
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px;max-width:860px">
  <div class="crumb"><a href="../index.html">الرئيسية</a> / <a href="../blog.html">المدونة</a> / ${esc(tag)}</div>
  <div class="pmeta" style="display:flex;gap:8px;margin:8px 0"><span class="tag">${esc(tag)}</span><span class="note">${esc(date)}</span></div>
  <h1 style="font-size:clamp(24px,3.2vw,36px);font-weight:900;margin-bottom:14px">${esc(title)}</h1>
  <div class="panel prose">${htmlContent}</div>
  <div class="pager"><a class="btn" href="../blog.html">كل المقالات</a><a class="btn primary" href="../all-matches.html">كل المباريات</a></div>
</main>`;
  return layout({ title: `${title} | ${BRAND_AR}`, desc, body, active: 'blog', depth: 1 });
}

function matchPost(m) {
  const mk = m.mk;
  const content = `
<p><b>${esc(m.h.name)} يستقبل ${esc(m.a.name)}</b> في ${esc(m.lg.name)} (${esc(m.lg.c)})، ${dayLabel(m.date)} الساعة ${m.time} بتوقيت السعودية. نموذج ${MODEL} يرشّح <b>${esc(m.tip.label)}</b> بدرجة ثقة ${m.tip.conf.toFixed(1)}/10 واحتمال ${pct(m.tip.p)}.</p>
<h2>الأرقام المتوقعة</h2>
<p>أهداف متوقعة: ${esc(m.h.name)} ${mk.lh.toFixed(2)} مقابل ${esc(m.a.name)} ${mk.la.toFixed(2)}، بمجموع ${mk.T.toFixed(2)}. النتيجة الأكثر احتمالاً <b class="ltr">${m.score.replace('-', ' - ')}</b> (${pct(mk.scores[0].p)}).</p>
<p>احتمالات النتيجة: فوز ${esc(m.h.name)} ${pct(mk.pH)} · تعادل ${pct(mk.pD)} · فوز ${esc(m.a.name)} ${pct(mk.pA)}. أكثر من 2.5 هدف: ${pct(mk.over[2.5])}. الفريقان يسجلان: ${pct(mk.btts)}.</p>
<h2>أسواق أخرى</h2>
<p>الركنيات المتوقعة ${mk.props.corners.mu.toFixed(1)} (${esc(m.h.name)} ${mk.props.corners.h.toFixed(1)} · ${esc(m.a.name)} ${mk.props.corners.a.toFixed(1)})، البطاقات الصفراء ${mk.props.cards.mu.toFixed(1)}، التسديدات ${mk.props.shots.mu.toFixed(1)}. الغيابات المعلنة: ${m.inj.length} لاعباً.</p>
<p class="note">هذه قراءة إحصائية وليست نصيحة مراهنة. راجع <a href="../matches/${m.id}.html" style="color:var(--purple2)">صفحة المباراة</a> لكل الأسواق.</p>`;
  return postPage(`${m.h.name} × ${m.a.name}: ${m.tip.label}`, 'معاينة مباراة', dayLabel(m.date), content, `معاينة ${m.h.name} ضد ${m.a.name}: ${m.tip.label}.`);
}

function guidePage(slug) {
  const G = {
    'guide-odds': ['قراءة الاحتمالات والسعر العادل', 'دليل السعر العادل', `<p>عندما يقول نموذج إحصائي إن احتمال فوز فريق 50%، فالسعر العادل لهذا الاختيار هو 1 ÷ 0.50 = 2.00. إذا أعطاك البوكر 2.20 فهناك «قيمة» نظرية، وإذا أعطاك 1.80 فالسعر أقل من العادل.</p><h2>لماذا نعرض السعر العادل؟</h2><p>لأننا لا نجلب أسعار البوكرات. السعر العادل يتيح لك المقارنة بنفسك مع أي بوكر تستخدمه.</p><h2>تنبيه</h2><p>الاحتمال تقدير إحصائي وليس ضماناً. حتى احتمال 70% يخسر ثلاث مرات من كل عشر.</p>`],
    'guide-dc': ['ما معنى 1X وX2 و12؟', 'دليل الفرصة المزدوجة', `<p><b>1X</b>: فوز المضيف أو التعادل — أي أن الضيف لا يفوز. <b>X2</b>: فوز الضيف أو التعادل — أي أن المضيف لا يفوز. <b>12</b>: أحد الفريقين يفوز، أي لا تعادل.</p><h2>متى تُستخدم؟</h2><p>حين يكون فريق قوياً لكن احتمال التعادل مرتفع، أو حين تريد تقليل المخاطرة. الفرصة المزدوجة تعطي احتمالاً أعلى وسعراً أقل.</p>`],
    'guide-ou': ['أكثر من 2.5 هدف: كيف يُحسب؟', 'دليل الأهداف', `<p>رهان «أكثر من 2.5» يفوز إذا كان مجموع أهداف المباراة 2.5 فأكثر، أي 3 أهداف أو أكثر (2-1، 3-0، 2-2…). و«أقل من 2.5» يفوز عند 0-0 أو 1-0 أو 2-0 أو 1-1.</p><h2>كيف نقدّره؟</h2><p>من الأهداف المتوقعة للفريقين نحسب احتمال كل نتيجة ممكنة، ثم نجمع النتائج التي مجموعها 3 فأكثر.</p>`],
  }[slug];
  return postPage(G[0], G[1], dayLabel(TODAY), G[2], G[1]);
}

/* ---------- match page ---------- */
const REASON_AR = {
  'Missing Fixture': 'غياب عن المباراة', 'Suspended': 'إيقاف', 'Knock': 'كدمة', 'Illness': 'مرض', 'Covid-19': 'كوفيد-19', 'Concussion': 'ارتجاج', 'Hamstring Injury': 'إصابة العضلة الخلفية', 'Knee Injury': 'إصابة الركبة', 'Ankle Injury': 'إصابة الكاحل', 'Muscle Injury': 'إصابة عضلية', 'Groin Injury': 'إصابة منطقة الحوض', 'Calf Injury': 'إصابة عضلة الساق', 'Thigh Injury': 'إصابة الفخذ', 'Back Injury': 'إصابة الظهر', 'Foot Injury': 'إصابة القدم', 'Shoulder Injury': 'إصابة الكتف', 'Hip Injury': 'إصابة الورك', 'Hand Injury': 'إصابة اليد', 'Head Injury': 'إصابة الرأس', 'Leg Injury': 'إصابة الساق', 'Achilles Tendon Injury': 'إصابة وتر العرقوب', 'Ligament Injury': 'إصابة الأربطة', 'Toe Injury': 'إصابة إصبع القدم', 'Wrist Injury': 'إصابة المعصم', 'Fitness': 'جاهزية بدنية', "Coach's decision": 'قرار المدرب', 'Red Card': 'بطاقة حمراء', 'Yellow Card': 'بطاقة صفراء', 'Inactive': 'خارج قائمة الفريق', 'Wound': 'جرح', 'Jumpers Knee': 'إصابة وتر الرضفة', 'Knee Injury - ACL': 'إصابة الرباط الصليبي', 'Yellow Cards': 'تراكم بطاقات صفراء', 'Injury': 'إصابة', 'Muscle Bruise': 'كدمة عضلية', 'Achilles Tendon Problems': 'مشاكل وتر العرقوب', 'Rest': 'راحة', 'Personal Reasons': 'أسباب شخصية', 'Heel Injury': 'إصابة الكعب', 'Thigh Problems': 'مشاكل الفخذ', 'Sprained Ankle': 'التواء الكاحل', 'Cheekbone Fracture': 'كسر عظم الوجنة', 'Broken Leg': 'كسر في الساق', 'Rib Injury': 'إصابة الضلوع',
};
const formChips = (s, n = 5) => {
  const str = (s || '').slice(-n).replace(/[^WDL]/g, '');
  const map = { W: ['ف', 'W'], D: ['ت', 'D'], L: ['خ', 'L'] };
  return `<span class="forms">${[...str].map((c) => `<i class="fchip ${map[c][1]}">${map[c][0]}</i>`).join('') || '<span class="empt">—</span>'}</span>`;
};
function probRows(title, rows, gradeFn) {
  return `<div class="panel"><h3>${title}</h3>${rows.map(([lbl, p, pick, gk]) => `<div class="prob-row ${pick ? 'pick' : ''}"><span class="lbl">${lbl}</span><span class="bar"><i style="width:${Math.max(2, Math.round(p * 100))}%"></i></span><b class="ltr">${pct(p)}</b>${gradeFn && gk ? gradeFn(gk) : ''}</div>`).join('')}</div>`;
}
const mkRow = (label, p, pick) => `<div class="prob-row ${pick ? 'pick' : ''}"><span class="lbl">${label}</span><span class="bar"><i style="width:${Math.max(2, Math.round(p * 100))}%"></i></span><b class="ltr">${pct(p)}</b></div>`;
const scoreRows = (m, arr, labels) => `<div class="prob-row"><span class="lbl">${esc(labels(m))}</span></div>` + arr;

function matchPage(md) {
  const { f, mk, entry, hName, aName, id } = md;
  const rg = md.res ? gradeTip(md.tip.code, md.res.h, md.res.a) : null;
  const resTxt = md.res ? `${md.res.h}-${md.res.a}` : '';
  const gradeBadge = md.res ? `<span class="grade ${rg ? 'w' : 'l'}">${rg ? 'فاز ✓' : 'خسر ✗'}</span>` : '';
  const hasRes = !!md.res;
  const lrec = leagueRecords.get(md.lg.id) || recordStats([]);
  const gSlot = (key) => {
    if (!key) return '';
    const badge = !hasRes ? '' : (gradeKey(key, md.res.h, md.res.a) ? '<span class="grade w">فاز ✓</span>' : '<span class="grade l">خسر ✗</span>');
    return `<span data-g="${key}">${badge}</span>`;
  };
  const p = entry.prediction || {};
  const comp = entry.comparison || {};
  const cmp = (k) => ({ h: parseFloat(comp[k]?.home || 0), a: parseFloat(comp[k]?.away || 0) });
  const hs = entry.teams?.home?.league || {}, as = entry.teams?.away?.league || {};
  const sideStats = (s) => {
    const pl = s?.fixtures?.played || {}, w = s?.fixtures?.wins || {}, d = s?.fixtures?.draws || {}, l = s?.fixtures?.loses || {};
    const gf = s?.goals?.for?.total || {}, ga = s?.goals?.against?.total || {};
    const l5 = s?.last_5 || {};
    return `<div class="form-stats">
      <div class="fs"><span>مباريات</span><b class="ltr">${pl.total || 0}</b></div>
      <div class="fs"><span>ف / ت / خ</span><b class="ltr">${w.total || 0}-${d.total || 0}-${l.total || 0}</b></div>
      <div class="fs"><span>أهداف سجلها</span><b class="ltr">${gf.total ?? '—'}</b></div>
      <div class="fs"><span>أهداف استقبلها</span><b class="ltr">${ga.total ?? '—'}</b></div>
      <div class="fs"><span>على أرضه / خارجها (ف-ت-خ)</span><b class="ltr">${w.home || 0}-${d.home || 0}-${l.home || 0} / ${w.away || 0}-${d.away || 0}-${l.away || 0}</b></div>
      <div class="fs"><span>آخر 5: معدل له / عليه</span><b class="ltr">${l5.goals?.for?.average ?? '—'} / ${l5.goals?.against?.average ?? '—'}</b></div>
    </div>`;
  };
  const h2h = (entry.h2h || []).slice(0, 6).map((x) => {
    const dt = x.fixture?.date ? localDate(x.fixture.date) : '';
    return `<div class="h2h-row"><span>${esc(teamName(x.teams?.home || {}))}</span><span><span class="r ltr">${x.goals?.away ?? '—'} - ${x.goals?.home ?? '—'}</span> <small class="note">${esc(dt)}</small></span><span style="text-align:end">${esc(teamName(x.teams?.away || {}))}</span></div>`;
  }).join('') || '<p class="empt">لا مواجهات سابقة متاحة.</p>';

  const injCol = (title, teamId) => {
    const list = md.inj.filter((x) => x.team?.id === teamId);
    return `<div class="inj-col"><h4>${esc(title)}</h4>${list.length
      ? `<ul class="inj-list">${list.map((x) => `<li><b>${esc(x.player?.name || '—')}</b><span>${esc(REASON_AR[x.player?.reason] || x.player?.reason || '—')}</span></li>`).join('')}</ul>`
      : '<p class="empt">لا توجد إصابات أو غيابات معلنة لهذا الفريق.</p>'}</div>`;
  };

  const pr = mk.props;
  const stbars = (label, h, a, unit = '') => { const tot = h + a || 1; return `<div class="stlbl">${label}</div><div class="stline"><span>${esc(hName)} ${h.toFixed(1)}${unit}</span><div class="track"><i style="width:${(h / tot * 100).toFixed(0)}%"></i><i style="width:${(a / tot * 100).toFixed(0)}%"></i></div><span>${a.toFixed(1)}${unit} ${esc(aName)}</span></div>`; };
  const possH = Math.min(80, Math.max(20, 50 + (mk.lh - mk.la) * 12));

  const tipCard = `
    <div class="panel" style="border-color:rgba(124,108,255,.5);background:linear-gradient(135deg,rgba(124,108,255,.18),rgba(224,71,158,.06))">
      <h3>أفضل توقع للنموذج</h3>
      <div id="mtip" data-id="${id}" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between">
        <div><div style="font-size:20px;font-weight:900" data-tl>${esc(md.tip.label)}</div>
          <div class="note">السعر العادل <b class="ltr" data-to>${oddTxt(md.tip.p)}</b> · الاحتمال ${pct(md.tip.p)} · الثقة <b class="conf ${confClass(md.tip.conf)} ltr" data-tc>${md.tip.conf.toFixed(1)}</b><span class="note">/10</span> <span id="mgrade">${gradeBadge}</span></div></div>
        <div class="chips"><span class="chip">${md.res ? 'النتيجة الفعلية' : 'النتيجة الأقرب'}: <b class="ltr">${md.res ? resTxt.replace('-', ' - ') : md.score.replace('-', ' - ')}</b></span><span class="chip">أهداف متوقعة: <b class="ltr">${mk.T.toFixed(2)}</b></span></div>
      </div>
    </div>`;

  const body = `
<main class="wrap" style="padding-top:22px;padding-bottom:40px">
  <div class="crumb"><a href="../index.html">الرئيسية</a> / <a href="../leagues/${md.lg.id}.html">${esc(md.lg.name)}</a> / ${esc(hName)} × ${esc(aName)}</div>
  <div class="layout-side" style="margin-top:12px">
    <div>
      <div class="mhero ${md.res || md.score ? '' : 'pending'}">
        <span class="lg">${md.lg.flag ? `<img class="flag" src="${esc(md.lg.flag)}" alt="">` : ''}${esc(md.lg.name)} · ${esc(md.lg.c)}</span>
        <div class="mt">
          <div class="side">${md.h.logo ? `<img class="crest" src="${esc(md.h.logo)}" alt="${esc(hName)}">` : ''}<h2><a class="team-link" href="../teams/${md.h.id}.html">${esc(hName)}</a></h2></div>
          <div>
            <div class="when">${dayLabel(md.date)} · ${md.time} بتوقيت السعودية</div>
            <div class="score ltr" id="mres">${md.res ? `${md.res.a}<i>:</i>${md.res.h}` : md.score.split('-').reverse().join('<i>:</i>')}</div>
            <span class="status-pill ${md.res ? 'ft' : 'ns'}" id="mstatus">${md.res ? 'انتهت' : 'النتيجة الأقرب'}</span>
          </div>
          <div class="side">${md.a.logo ? `<img class="crest" src="${esc(md.a.logo)}" alt="${esc(aName)}">` : ''}<h2><a class="team-link" href="../teams/${md.a.id}.html">${esc(aName)}</a></h2></div>
        </div>
        <div class="oids">
          <span class="oid"><b>1</b><span class="ltr">${oddTxt(mk.pH)}</span> · ${pct(mk.pH)}</span>
          <span class="oid"><b>X</b><span class="ltr">${oddTxt(mk.pD)}</span> · ${pct(mk.pD)}</span>
          <span class="oid"><b>2</b><span class="ltr">${oddTxt(mk.pA)}</span> · ${pct(mk.pA)}</span>
        </div>
        <div class="chips" style="justify-content:center;margin-top:12px">
          <span class="chip">${esc(md.lg.raw)}${f.fixture.venue?.name ? ' · ' + esc(f.fixture.venue.name) : ''}</span>
          <span class="chip">المرحلة: ${esc((f.league.round || '').replace('Regular Season', 'الدوري'))}</span>
        </div>
      </div>

      <div class="card" style="margin-top:12px;padding:0;overflow:hidden">
        <div class="picks-head"><h3>سجل توقعات ${esc(md.lg.name)}</h3><a class="note" href="../leagues/${md.lg.id}.html" style="color:var(--purple2)">كل مباريات الدوري ${icoArrow}</a></div>
        <div class="stat-cards" style="margin:0;padding:14px">
          <div class="stat-c on"><span>توقعات الدوري</span><b class="ltr">${lrec.total}</b></div>
          <div class="stat-c"><span>محسوبة</span><b class="ltr">${lrec.n}</b></div>
          <div class="stat-c"><span>صحيحة</span><b class="ltr">${lrec.w}</b></div>
          <div class="stat-c"><span>نسبة النجاح</span><b class="ltr">${rateTxt(lrec.rate)}</b></div>
        </div>
      </div>

      <nav class="mtabs">
        <a href="#ai">توقّع بالذكاء الاصطناعي</a>
        <a href="#tips" class="active">توقعات المباراة</a>
        <a href="#stats">الإحصائيات المتوقعة</a>
        <a href="#extra">أسواق إضافية</a>
        <a href="#absences">الغيابات والإصابات</a>
        <a href="#form">الأرقام والمواجهات</a>
      </nav>

      <section id="ai" class="panel ai-panel">
        <div class="ai-head">
          <div>
            <h3>توقّع بالذكاء الاصطناعي</h3>
            <p class="note">اضغط الزر ليُجري الذكاء الاصطناعي بحثاً معمقاً في بيانات المباراة قبل انطلاقها (الأرقام الهجومية والدفاعية، الأرض والضيافة، الحالة الأخيرة، المواجهات المباشرة، الغيابات، ومؤشرات محسوبة) ثم يولّد رهانات جديدة مع سبب لكل رهان. التحليل لا يستخدم النتيجة النهائية.</p>
          </div>
          <button class="btn primary" id="ai-predict-btn" type="button" data-id="${id}">✦ توقّع الآن</button>
        </div>
        <div id="ai-predict-out" class="ai-out" hidden></div>
      </section>

      <section id="tips" class="markets" style="grid-template-columns:1fr">
        ${tipCard}
        <div class="markets">
          ${probRows('نتيجة المباراة (1X2)', [[esc(hName) + ' يفوز', mk.pH, md.pick1 === 'H', 'H'], ['تعادل', mk.pD, md.pick1 === 'D', 'D'], [esc(aName) + ' يفوز', mk.pA, md.pick1 === 'A', 'A']], gSlot)}
          ${probRows('فرصة مزدوجة', [[esc(hName) + ' أو تعادل (1X)', mk.dc1x, false, '1X'], ['لا تعادل (12)', mk.dc12, false, '12'], [esc(aName) + ' أو تعادل (X2)', mk.dcx2, false, 'X2']], gSlot)}
          ${probRows('الأهداف (أكثر / أقل)', [[`أكثر من 1.5 هدف`, mk.over[1.5], false, 'O15'], [`أكثر من 2.5 هدف`, mk.over[2.5], md.pick2 === 'O25', 'O25'], [`أقل من 2.5 هدف`, 1 - mk.over[2.5], md.pick2 === 'U25', 'U25'], [`أكثر من 3.5 هدف`, mk.over[3.5], false, 'O35'], [`أكثر من 4.5 هدف`, mk.over[4.5], false, 'O45']], gSlot)}
          ${probRows('الفريقان يسجلان', [['نعم', mk.btts, md.pick3 === 'BTTS', 'BTTS'], ['لا', mk.bttsNo, md.pick3 === 'BTTSN', 'BTTSN']], gSlot)}
          ${probRows('الشوط الأول', [[`${esc(hName)} متقدم`, mk.ht.h, false], ['تعادل', mk.ht.d, false], [`${esc(aName)} متقدم`, mk.ht.a, false], ['أكثر من 0.5 هدف', mk.htOver[0.5], false], ['أكثر من 1.5 هدف', mk.htOver[1.5], false]])}
          ${probRows('الشوط الثاني', [[`${esc(hName)} متقدم`, mk.sh.h, false], ['تعادل', mk.sh.d, false], [`${esc(aName)} متقدم`, mk.sh.a, false], ['أكثر من 0.5 هدف', mk.shOver[0.5], false], ['أكثر من 1.5 هدف', mk.shOver[1.5], false]])}
          ${probRows('فارق الأهداف', [[`${esc(hName)} بفارق هدف`, mk.mg.h1, false, 'MG_H1'], [`${esc(hName)} بفارق هدفين أو أكثر`, mk.mg.h2, false, 'MG_H2'], ['تعادل', mk.mg.d, false, 'MG_D'], [`${esc(aName)} بفارق هدف`, mk.mg.a1, false, 'MG_A1'], [`${esc(aName)} بفارق هدفين أو أكثر`, mk.mg.a2, false, 'MG_A2']], gSlot)}
          ${probRows('أهداف الفريقين (فردي)', [[`${esc(hName)} يسجل`, mk.teamHome05, false, 'TH05'], [`${esc(hName)} يسجل هدفين أو أكثر`, mk.teamHome15, false, 'TH15'], [`${esc(aName)} يسجل`, mk.teamAway05, false, 'TA05'], [`${esc(aName)} يسجل هدفين أو أكثر`, mk.teamAway15, false, 'TA15']], gSlot)}
        </div>
        <div class="grid2">
          <div class="panel"><h3>النتيجة الصحيحة (الأكثر احتمالاً)</h3>${mk.scores.map((s, i) => `<div class="prob-row ${i === 0 ? 'pick' : ''}"><span class="lbl ltr">${s.i} - ${s.j}</span><span class="bar"><i style="width:${Math.max(2, Math.round(s.p / mk.scores[0].p * 100))}%"></i></span><b class="ltr">${pct(s.p)}</b>${gSlot('CS_' + s.i + '_' + s.j)}</div>`).join('')}</div>
          <div class="panel"><h3>الشوط الأول / النهائي</h3>${mk.htft.map(([k, v], i) => `<div class="prob-row ${i === 0 ? 'pick' : ''}"><span class="lbl">${(k[0] === 'H' ? esc(hName) : k[0] === 'A' ? esc(aName) : 'تعادل')} / ${(k[1] === 'H' ? esc(hName) : k[1] === 'A' ? esc(aName) : 'تعادل')}</span><span class="bar"><i style="width:${Math.max(2, Math.round(v * 100))}%"></i></span><b class="ltr">${pct(v)}</b></div>`).join('')}
            <p class="note" style="margin-top:10px">عدد الأهداف الزوجي: ${pct(mk.even)}${gSlot('EVEN')} · الفردي: ${pct(mk.odd)}${gSlot('ODD')} · أحد الفريقين يسجل في الشوطين: ${esc(hName)} ${pct(mk.homeBothHalves)} · ${esc(aName)} ${pct(mk.awayBothHalves)}</p>
          </div>
        </div>
      </section>

      <section id="extra" class="section" style="padding:10px 0 0">
        <div class="section-head"><h2 style="font-size:24px">أسواق إضافية</h2><p>تقديرات إحصائية من متوسطات المباريات، معدّلة بأهداف الفريقين المتوقعة. ليست بيانات رسمية من مزوّد.</p></div>
        <div class="markets">
          ${probRows('الركنيات', [[`أكثر من 8.5 ركنية`, pr.corners.total[8.5].over, false], [`أكثر من 9.5 ركنية`, pr.corners.total[9.5].over, false], [`أكثر من 10.5 ركنية`, pr.corners.total[10.5].over, false], [`${esc(hName)} أكثر ركنيات`, pr.corners.most.h, false], [`${esc(aName)} أكثر ركنيات`, pr.corners.most.a, false]])}
          ${probRows('البطاقات', [[`أكثر من 3.5 بطاقة`, pr.cards.total[3.5].over, false], [`أكثر من 4.5 بطاقة`, pr.cards.total[4.5].over, false], [`أكثر من 5.5 بطاقة`, pr.cards.total[5.5].over, false], ['بطاقة حمراء في المباراة', pr.cards.red, false], [`${esc(hName)} بطاقة حمراء`, pr.cards.redH, false], [`${esc(aName)} بطاقة حمراء`, pr.cards.redA, false]])}
          ${probRows('التسديدات', [[`أكثر من 21.5 تسديدة`, pr.shots.total[21.5].over, false], [`أكثر من 24.5 تسديدة`, pr.shots.total[24.5].over, false], [`أكثر من 7.5 على المرمى`, pr.shots.onTarget[7.5].over, false], [`أكثر من 9.5 على المرمى`, pr.shots.onTarget[9.5].over, false], [`${esc(hName)} أكثر تسديدات`, pr.shots.most.h, false], [`${esc(aName)} أكثر تسديدات`, pr.shots.most.a, false]])}
          ${probRows('رميات التماس', [[`أكثر من 38.5 رميات`, pr.throws.total[38.5].over, false], [`أكثر من 41.5 رميات`, pr.throws.total[41.5].over, false], [`أكثر من 44.5 رميات`, pr.throws.total[44.5].over, false], [`${esc(hName)} أكثر رميات`, pr.throws.most.h, false], [`${esc(aName)} أكثر رميات`, pr.throws.most.a, false]])}
          ${probRows('الأخطاء', [[`أكثر من 21.5 خطأ`, pr.fouls.total[21.5].over, false], [`أكثر من 23.5 خطأ`, pr.fouls.total[23.5].over, false], [`أكثر من 25.5 خطأ`, pr.fouls.total[25.5].over, false], [`${esc(hName)} أخطاء أكثر`, pr.fouls.most.h, false], [`${esc(aName)} أخطاء أكثر`, pr.fouls.most.a, false]])}
          ${probRows('الفار وركلات الجزاء', [['مراجعة الفار في المباراة', pr.var.review, false], ['ركلة جزاء في المباراة', pr.var.pen, false], [`ركلة جزاء ل${esc(hName)}`, pr.var.penH, false], [`ركلة جزاء ل${esc(aName)}`, pr.var.penA, false], ['هدف يُلغى بالفار', pr.var.disallow, false]])}
        </div>
      </section>

      <section id="stats" class="section" style="padding:26px 0 0">
        <div class="section-head"><h2 style="font-size:24px">الإحصائيات المتوقعة</h2><p>أرقام قبل صافرة البداية من نموذج ${MODEL}.</p></div>
        <div class="panel">
          ${stbars('الأهداف المتوقعة (xG)', mk.lh, mk.la)}
          ${stbars('الاستحواذ', possH, 100 - possH, '%')}
          ${stbars('التسديدات', pr.shots.h, pr.shots.a)}
          ${stbars('على المرمى', pr.shots.st * pr.shots.h / pr.shots.mu, pr.shots.st * pr.shots.a / pr.shots.mu)}
          ${stbars('الركنيات', pr.corners.h, pr.corners.a)}
          ${stbars('البطاقات الصفراء', pr.cards.h, pr.cards.a)}
          ${stbars('الأخطاء', pr.fouls.h, pr.fouls.a)}
          ${stbars('رميات التماس', pr.throws.h, pr.throws.a)}
          <div class="grid3" style="margin-top:14px">
            <div class="fs"><span>الشوط الأول</span><b class="ltr">${mk.ht.h > mk.ht.a ? mk.lh * 0.45 > mk.la * 0.45 ? '1 - 0' : '0 - 0' : '0 - 0'}</b></div>
            <div class="fs"><span>النتيجة النهائية المتوقعة</span><b class="ltr">${md.score.replace('-', ' - ')}</b></div>
            <div class="fs"><span>إجمالي الأهداف المتوقع</span><b class="ltr">${mk.T.toFixed(2)}</b></div>
          </div>
        </div>
      </section>

      <section id="absences" class="panel" style="margin-top:22px">
        <h3>الفريق الطبي والإصابات</h3>
        <p class="note" style="margin-bottom:12px">قائمة الغيابات والإصابات المعلنة من مزوّد البيانات${md.inj.length ? ` · ${esc(hName)}: ${md.inj.filter((x) => x.team?.id === md.h.id).length} · ${esc(aName)}: ${md.inj.filter((x) => x.team?.id === md.a.id).length}` : ''}.</p>
        <div class="absences">${injCol(hName, md.h.id)}${injCol(aName, md.a.id)}</div>
      </section>

      <section id="form" class="section" style="padding:26px 0 0">
        <div class="section-head"><h2 style="font-size:24px">الأرقام والمواجهات</h2><p>بيانات الفريقين قبل المباراة من مزوّد البيانات.</p></div>
        <div class="grid2">
          <div class="panel"><h3>${esc(hName)}</h3>${sideStats(hs)}</div>
          <div class="panel"><h3>${esc(aName)}</h3>${sideStats(as)}</div>
        </div>
        <div class="grid2" style="margin-top:16px">
          <div class="panel"><h3>مقارنة المزوّد</h3>
            ${[['الحالة', 'form'], ['الهجوم', 'att'], ['الدفاع', 'def'], ['المواجهات', 'h2h'], ['الأهداف', 'goals']].map(([lbl, k]) => { const c = cmp(k); const t = c.h + c.a || 1; return `<div class="stlbl">${lbl}</div><div class="stline"><span>${pct(c.h / 100)}</span><div class="track"><i style="width:${(c.h / t * 100).toFixed(0)}%"></i><i style="width:${(c.a / t * 100).toFixed(0)}%"></i></div><span>${pct(c.a / 100)}</span></div>`; }).join('')}
            <p class="note" style="margin-top:10px">توصية المزوّد: ${esc(p.advice || '—')} · توقع المزوّد للفوز: ${p.predictions?.winner?.name ? esc(teamName(p.predictions.winner)) : '—'}</p>
          </div>
          <div class="panel"><h3>المواجهات المباشرة</h3>${h2h}</div>
        </div>
      </section>

      <div class="pager"><a class="btn" href="../leagues/${md.lg.id}.html">مباريات ${esc(md.lg.name)}</a><a class="btn primary" href="../all-matches.html">كل المباريات</a></div>
    </div>

    <aside class="side-box" style="display:flex;flex-direction:column;gap:14px">
      <div class="card">
        <div class="side-title">الحالة (آخر 5)</div>
        <div class="form-row"><span>${esc(hName)}</span>${formChips(entry.teams?.home?.league?.form)}</div>
        <div class="form-row"><span>${esc(aName)}</span>${formChips(entry.teams?.away?.league?.form)}</div>
      </div>
      <div class="card">
        <div class="side-title">المواجهات المباشرة</div>
        <div class="form-row"><span>${esc(hName)}</span><span class="form-lbl">فوز</span><span style="text-align:end">${esc(aName)}</span></div>
        <div class="form-row"><b class="ltr">${pct(cmp('h2h').h / 100)}</b><span class="form-lbl">نسبة</span><b class="ltr" style="text-align:end">${pct(cmp('h2h').a / 100)}</b></div>
      </div>
      <div class="card">
        <div class="side-title">قراءة سريعة</div>
        <p class="note">الأقرب للفوز: <b>${esc(md.tip.label)}</b> (${pct(md.tip.p)}). النتيجة الأكثر احتمالاً <b class="ltr">${md.score.replace('-', ' - ')}</b>. ${mk.over[2.5] >= 0.5 ? 'الأرجح أكثر من هدفين ونصف' : 'الأرجح أقل من هدفين ونصف'} (${pct(mk.over[2.5])}).</p>
      </div>
    </aside>
  </div>
</main>`;
  return layout({
    title: `${hName} × ${aName} — التوقع والنتيجة ${md.score} | ${md.lg.name} — ${BRAND_AR}`,
    desc: `توقعات ${hName} ضد ${aName}: ${md.tip.label}، احتمالات ${pct(mk.pH)}/${pct(mk.pD)}/${pct(mk.pA)}، إحصائيات متوقعة وغيابات.`,
    body, active: '', depth: 1,
  });
}

/* ---------- team page ---------- */
function teamPage(T) {
  const list = teamMatches(T.id);
  const rec = recordStats(list);
  const lgLinks = [...T.leagues.values()].map((L) => `<a href="../leagues/${L.id}.html" style="color:var(--purple2)">${esc(L.name)}</a>`).join(' · ');
  const rows = list.map((m) => {
    const isHome = m.h.id === T.id;
    const opp = isHome ? m.a : m.h;
    const g = m.res ? gradeTip(m.tip.code, m.res.h, m.res.a) : null;
    const badge = !m.res ? '<span class="grade p">لم تبدأ</span>' : g === true ? '<span class="grade w">فاز ✓</span>' : g === false ? '<span class="grade l">خسر ✗</span>' : '';
    return `<tr>
      <td class="ltr">${esc(m.date)} <small style="color:var(--muted)">${esc(m.time)}</small></td>
      <td><div class="t-teams" style="min-width:190px">
        <a class="t-team team-link" href="../matches/${m.id}.html">${thumbs(opp)}<span>${esc(opp.name)}</span></a>
        <span class="t-league">${isHome ? 'على أرضه' : 'خارج أرضه'} · ${esc(m.lg.name)}</span>
      </div></td>
      <td><span class="best"><b>${esc(m.tip.label)}</b><small>${esc(m.tip.short)} · ${pct(m.tip.p)}</small></span>${badge}</td>
      <td class="ltr"><span class="conf ${confClass(m.tip.conf)}">${m.tip.conf.toFixed(1)}</span></td>
      <td class="ltr">${m.res ? `<span class="score-res">${m.res.h} - ${m.res.a}</span>` : '<span class="note">—</span>'}</td>
      <td><a class="note" href="../matches/${m.id}.html" style="color:var(--purple2)">التفاصيل</a></td>
    </tr>`;
  }).join('');
  const body = `
<main class="wrap" style="padding-top:26px;padding-bottom:40px">
  <div class="crumb"><a href="../index.html">الرئيسية</a> / <a href="../all-matches.html">كل المباريات</a> / ${esc(T.name)}</div>
  <div class="page-head">
    <div style="display:flex;align-items:center;gap:12px">
      ${T.logo ? `<img src="${esc(T.logo)}" alt="" style="width:54px;height:54px;object-fit:contain">` : ''}
      <div><h1 style="font-size:clamp(24px,3vw,34px);font-weight:900">${esc(T.name)}</h1><p class="note">${lgLinks} · ${list.length} مباراة بتوقع الموقع</p></div>
    </div>
  </div>
  <div class="stat-cards">
    <div class="stat-c on"><span>عدد التوقعات</span><b class="ltr">${rec.total}</b></div>
    <div class="stat-c"><span>محسوبة</span><b class="ltr">${rec.n}</b></div>
    <div class="stat-c"><span>توقعات صحيحة</span><b class="ltr">${rec.w}</b></div>
    <div class="stat-c"><span>نسبة نجاح التوقع للفريق</span><b class="ltr">${rateTxt(rec.rate)}</b></div>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <div class="picks-head"><h3>سجل مباريات ${esc(T.name)} حسب توقع الموقع</h3><span class="note">فاز ✓ / خسر ✗ أمام النتيجة الفعلية</span></div>
    <div class="picks-wrap"><table class="picks" style="min-width:720px"><thead><tr><th>التاريخ</th><th>المباراة</th><th>توقع الموقع</th><th>الثقة</th><th>النتيجة</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>
  <div class="panel prose" style="margin-top:18px">
    <h2 style="font-size:19px">عن سجل ${esc(T.name)}</h2>
    <p>هذه الصفحة تجمع كل المباريات التي أدخلها الموقع ضمن توقعاته لهذا الفريق: ${rec.total} توقعاً، منها ${rec.n} مباراة انتهت وحُسب توقعها أمام النتيجة الفعلية، وأصاب الموقع ${rec.w} منها بنسبة نجاح ${rateTxt(rec.rate)}. التوقع تقدير إحصائي وليس ضماناً.</p>
  </div>
  <div class="pager"><a class="btn" href="../all-matches.html">كل المباريات</a><a class="btn primary" href="../index.html">الرئيسية</a></div>
</main>`;
  return layout({ title: `${T.name} — توقعات وسجل المباريات | ${BRAND_AR}`, desc: `كل توقعات الموقع لمباريات ${T.name}: ${rec.total} توقعاً ونسبة نجاح ${rateTxt(rec.rate)}.`, body, active: '', depth: 1 });
}

/* ---------- admin ---------- */
function adminPage() {
  const body = `
<div id="login-view">
  <div class="login-box card" style="text-align:start">
    <div class="mark" style="text-align:center">KT</div>
    <h1 style="font-size:24px;font-weight:900;text-align:center">لوحة الإدارة</h1>
    <p class="note" style="text-align:center;margin:6px 0 14px">ادخل بكلمة المرور لإدارة المباريات والتوقعات والمقالات. النتائج الفعلية للمباريات المنتهية محمّلة مسبقاً، ويمكنك تصحيحها من هنا.</p>
    <form id="admin-form" style="display:flex;flex-direction:column;gap:8px">
      <input class="inp ltr" id="admin-pass" type="password" placeholder="كلمة المرور" required>
      <button class="btn primary" type="submit">دخول</button>
    </form>
    <p class="note" id="login-err" style="color:var(--red);margin-top:10px"></p>
    <p class="note" style="margin-top:10px">كلمة المرور الافتراضية: <b class="ltr">admin123</b> — غيّرها من الإعدادات.</p>
  </div>
</div>
<div id="app-view" class="admin-shell" hidden>
  <aside class="admin-side">
    <button data-tab="overview" class="active">نظرة عامة</button>
    <button data-tab="matches">المباريات والتوقعات</button>
    <button data-tab="posts">المقالات</button>
    <button data-tab="subs">المشتركون</button>
    <button data-tab="settings">الإعدادات</button>
    <div class="side-title" style="margin-top:16px">الموقع</div>
    <a class="btn sm ghost" href="index.html" style="margin:4px 10px">فتح الموقع</a>
    <button id="admin-logout" style="color:#ff9a9d">خروج</button>
  </aside>
  <main class="admin-main" id="admin-main"></main>
</div>`;
  return layout({ title: `لوحة الإدارة | ${BRAND_AR}`, desc: 'لوحة إدارة التوقعات والمقالات.', body, scripts: ['assets/admin.js'] });
}

/* ---------- data.js ---------- */
function dataJs() {
  const matches = allModels.map((m) => ({
    id: m.id, date: m.date, time: m.time, ts: m.ts,
    lg: { id: m.lg.id, name: m.lg.name, c: m.lg.c, logo: m.lg.logo, flag: m.lg.flag },
    h: { id: m.h.id, name: m.h.name, logo: m.h.logo }, a: { id: m.a.id, name: m.a.name, logo: m.a.logo },
    p: { h: m.mk.pH, d: m.mk.pD, a: m.mk.pA, dc1x: m.mk.dc1x, dcx2: m.mk.dcx2, dc12: m.mk.dc12, o25: m.mk.over[2.5], u25: 1 - m.mk.over[2.5], btts: m.mk.btts, bttsNo: 1 - m.mk.btts },
    tip: { code: m.tip.code, conf: m.tip.conf }, free: m.free, banker: m.banker, pick1: m.pick1, pick2: m.pick2, pick3: m.pick3,
    res: m.res ? `${m.res.h}-${m.res.a}` : '',
  }));
  return `window.KT_DATA=${JSON.stringify({ today: TODAY, yesterday: YESTERDAY, tomorrow: TOMORROW, freeCount: FREE_COUNT, brand: BRAND, matches })};`;
}

/* ---------- coupon.json (input for /api/coupon on the server) ---------- */
function writeCoupon() {
  const data = { today: TODAY, picks: couponPicks, weekly: weeklyPicks };
  writeFileSync('data/coupon.json', JSON.stringify(data, null, 1));
}

/* ---------- write ---------- */
rmSync('matches', { recursive: true, force: true });
rmSync('leagues', { recursive: true, force: true });
rmSync('teams', { recursive: true, force: true });
rmSync('blog', { recursive: true, force: true });
mkdirSync('matches', { recursive: true }); mkdirSync('leagues', { recursive: true }); mkdirSync('teams', { recursive: true }); mkdirSync('blog', { recursive: true }); mkdirSync('assets', { recursive: true });

writeFileSync('index.html', indexPage());
writeFileSync('all-matches.html', allMatchesPage());
writeFileSync('bet-of-the-day.html', bodPage());
writeFileSync('bet-builder.html', builderPage());
writeFileSync('leagues.html', leaguesDirectory());
writeFileSync('progress.html', progressPage());
writeFileSync('hitandwin.html', hitWinPage());
writeFileSync('how-it-works.html', howPage());
writeFileSync('about.html', aboutPage());
writeFileSync('subscribe.html', subscribePage());
writeFileSync('login.html', loginPage(false));
writeFileSync('signup.html', loginPage(true));
writeFileSync('blog.html', blogPage());
writeFileSync('admin.html', adminPage());
writeFileSync('assets/data.js', dataJs());
writeCoupon();

const leagueMap = new Map();
for (const f of fixtures) {
  const k = f.league.id;
  if (!leagueMap.has(k)) leagueMap.set(k, { league: f.league, matches: [] });
  leagueMap.get(k).matches.push(f);
}
for (const L of leagueMap.values()) writeFileSync(`leagues/${L.league.id}.html`, leaguePage(L));
for (const md of allModels) writeFileSync(`matches/${md.id}.html`, matchPage(md));
for (const T of teamMap.values()) writeFileSync(`teams/${T.id}.html`, teamPage(T));
for (const m of todayM.slice().sort((a, b) => b.tip.conf - a.tip.conf).slice(0, 6)) writeFileSync(`blog/${m.id}.html`, matchPost(m));
for (const slug of ['guide-odds', 'guide-dc', 'guide-ou']) writeFileSync(`blog/${slug}.html`, guidePage(slug));

console.log(`Built: index, 12 pages, admin, ${leagueMap.size} league pages, ${teamMap.size} team pages, ${allModels.length} match pages, blog (${6 + 3}). Record=${allRecord.w}/${allRecord.n} (${rateTxt(allRecord.rate)}). Today=${TODAY} (${todayM.length} matches), yesterday=${YESTERDAY} (${yestM.length}). Bankers today: ${todayM.filter((m) => m.banker).length}.`);

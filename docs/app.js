'use strict';
/* SENET IPTV Downloader - interface logic. Talks only to the local engine (/x/...). */

const $ = id => document.getElementById(id);
const PAGE = 120;
const KINDS = {
  movies: { title: 'الأفلام', id: 'stream_id', img: 'stream_icon', time: 'added', loading: 'جاري جلب الأفلام' },
  series: { title: 'المسلسلات', id: 'series_id', img: 'cover', time: 'last_modified', loading: 'جاري جلب المسلسلات' },
  live: { title: 'البث المباشر', id: 'stream_id', img: 'stream_icon', time: '', loading: 'جاري جلب القنوات' },
};

const S = {
  settings: null, account: null, view: null,
  libs: {},                    // kind -> { items, cats, newIds:Set, fetchedAt }
  list: { kind: null, shown: PAGE },
  listState: {},               // kind -> { q, cat, sort }
  series: null, backTo: null,
  later: [], watched: new Set(), recent: [], progress: {}, history: [], prefs: {}, sorted: {},
  cards: [], jobs: [],
};

/* ---------------- helpers ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200); }
function banner(msg, kind) { const b = document.querySelector('.banner'); if (!b) return; b.textContent = msg || ''; b.className = 'banner' + (msg ? ' show' : '') + (kind ? ' ' + kind : ''); }
function fmtSize(b) { if (!b) return ''; return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB'; }
function fmtDate(ts) { return ts ? new Date(ts * 1000).toLocaleDateString('ar', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
function ago(ms) {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'الآن';
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  return `قبل ${Math.round(h / 24)} يوم`;
}
const imgUrl = u => u ? (/^http:/i.test(u) ? '/img?url=' + encodeURIComponent(u) : u) : '';
const ICON = {
  film: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
  tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/></svg>',
  starOn: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>',
  starOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  bellOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  pip: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="8" height="6" rx="1" fill="currentColor"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5C19 15.6 12 20 12 20z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
};
function yearOf(it) {
  const y = String(it.year || it.releaseDate || it.release_date || '').match(/(19|20)\d\d/);
  if (y) return y[0];
  const m = String(it.name || '').match(/[\(\[ ]((19|20)\d\d)[\)\] ]?\s*$/);
  return m ? m[1] : '';
}
function posterHtml(img) { return `<div class="ph">${ICON.film}</div>` + (img ? `<img src="${esc(imgUrl(img))}" alt="" loading="lazy" onerror="this.remove()">` : ''); }

/* smart search: ignores hamza forms, taa marbuta, alef maqsura, diacritics, Turkish letters and punctuation */
function normalize(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/[âà]/g, 'a').replace(/[éè]/g, 'e')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/* ---------------- engine calls ---------------- */
async function x(path, data) {
  const opt = data === undefined ? {} : { method: 'POST', headers: { 'X-IPTV': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  let res;
  if (window.ENGINE) return window.ENGINE(path, data);
  try { res = await fetch('/x/' + path, opt); }
  catch (e) { throw new Error('محرك التطبيق متوقف. أغلق التطبيق وافتحه من جديد.'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.error || 'خطأ ' + res.status); e.blocked = j.blocked; throw e; }
  return j;
}
const sub = () => S.settings && (S.settings.subs.find(s => s.id === S.settings.activeSub) || S.settings.subs[0]);

function fileUrl(kind, id, ext) {
  const s = sub();
  const base = s.dlserver || s.server;
  return `${base}/${kind}/${encodeURIComponent(s.username)}/${encodeURIComponent(s.password)}/${id}.${ext || 'mp4'}`;
}
function liveUrl(it) {
  const f = ((S.account && S.account.formats) || []).map(String);
  return fileUrl('live', it.stream_id, f.length && !f.includes('ts') && f.includes('m3u8') ? 'm3u8' : 'ts');
}

async function getLib(kind, refresh) {
  if (S.libs[kind] && !refresh) return S.libs[kind];
  const lib = await x('lib?kind=' + kind + (refresh ? '&refresh=1' : ''));
  const k = KINDS[kind];
  lib.items.forEach(it => { it._n = normalize(it.name); });
  lib.newIds = new Set((lib.newIds || []).map(String));
  lib.idKey = k.id;
  S.libs[kind] = lib;
  S.sorted[kind] = {};
  return lib;
}
const isNew = (kind, it) => { const l = S.libs[kind]; return !!(l && l.newIds.has(String(it[KINDS[kind].id]))); };
const addedAt = it => Number(it.added || it.last_modified || 0);
function ratingOf(it) { const r = parseFloat(it.rating); if (r > 0) return r > 10 ? r / 10 : r; const r5 = parseFloat(it.rating_5based); return r5 > 0 ? r5 * 2 : 0; }

/* ---------------- personal lists (stored by the engine) ---------------- */
async function loadStore() {
  const [later, watched, recent, progress, history, prefs] = await Promise.all(['later', 'watched', 'recent', 'progress', 'history', 'prefs'].map(k => x('store/' + k)));
  S.prefs = prefs || {};
  S.favs = new Set(await x('store/favs').catch(() => null) || []);
  applyTheme();
  S.later = later || []; S.watched = new Set(watched || []); S.recent = recent || []; S.progress = progress || {}; S.history = history || [];
  updateCounts();
}
/* theme: dark (default), light, or follow Windows */
function applyTheme() {
  const t = S.prefs.theme || 'dark';
  const light = t === 'light' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  try { localStorage.setItem('theme', document.documentElement.dataset.theme); } catch (e) {}
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (S.prefs && S.prefs.theme === 'auto') applyTheme(); });
const saveStore = (k, v) => x('store/' + k, { value: v }).catch(() => {});
const laterKey = (kind, it) => kind + ':' + it[KINDS[kind].id] + ':' + ((sub() && sub().id) || '');
const isLater = (kind, it) => S.later.some(l => l.key === laterKey(kind, it));
function toggleLater(kind, it, cats) {
  const key = laterKey(kind, it);
  const had = S.later.some(l => l.key === key);
  if (had) S.later = S.later.filter(l => l.key !== key);
  else {
    const keep = {}; for (const f of ['name', 'stream_id', 'series_id', 'container_extension', 'stream_icon', 'cover', 'category_id', 'rating', 'rating_5based']) if (it[f] !== undefined) keep[f] = it[f];
    S.later.unshift({ key, kind, sub: sub().id, catName: (cats && cats[it.category_id]) || '', item: keep, at: Date.now() });
  }
  saveStore('later', S.later); updateCounts();
  return !had;
}
const watchedPct = () => (Number(S.prefs.watchedPct) || 97) / 100;
function markWatched(key, on) {
  if (on) S.watched.add(key); else S.watched.delete(key);
  saveStore('watched', [...S.watched]);
}
function addRecent(entry) {
  S.recent = [entry].concat(S.recent.filter(r => r.key !== entry.key)).slice(0, 40);
  saveStore('recent', S.recent);
}
function addHistory(entry) {
  S.history = [Object.assign({ at: Date.now(), sub: sub().id }, entry)].concat(S.history.filter(h => h.key !== entry.key)).slice(0, 80);
  saveStore('history', S.history);
}
let progTimer = null;
function saveProgress(key, t, d) {
  if (!key) return;
  if (d && t >= d * watchedPct()) delete S.progress[key]; else S.progress[key] = { t: Math.round(t), d: Math.round(d || 0), at: Date.now() };
  clearTimeout(progTimer); progTimer = setTimeout(() => saveStore('progress', S.progress), 800);
}
const fmtTime = sec => { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s2).padStart(2, '0'); };
const progKey = (kind, id) => (kind === 'movies' ? 'm:' : 'e:') + sub().id + ':' + id;
function progressBar(key) {
  const pr = S.progress[key];
  return pr && pr.d ? `<div class="progress"><i style="width:${Math.min(100, pr.t / pr.d * 100).toFixed(1)}%"></i></div>` : '';
}

function updateCounts() {
  const mine = S.later.filter(l => !sub() || l.sub === sub().id).length;
  $('cLater').textContent = mine || '';
  let nn = 0; for (const k of ['movies', 'series']) if (S.libs[k]) nn += S.libs[k].newIds.size;
  $('cNew').textContent = nn || '';
  for (const [k, id] of [['movies', 'cMov'], ['series', 'cSer'], ['live', 'cLive']]) if ($(id)) $(id).textContent = S.libs[k] ? S.libs[k].items.length.toLocaleString('en') : '';
}

/* ---------------- sidebar ---------------- */
function setNav(v) { document.querySelectorAll('[data-nav]').forEach(b => b.setAttribute('aria-current', b.dataset.nav === v)); }
function renderAccount(err) {
  const el = $('account');
  const s = sub();
  $('subName').textContent = s ? s.name : 'لا يوجد اشتراك';
  if (!s) { el.innerHTML = ''; return; }
  if (err) { el.innerHTML = `<h2><i class="dot off"></i>${esc(s.name)}</h2><p class="hint">${esc(err)}</p>`; return; }
  const a = S.account;
  if (!a) { el.innerHTML = `<h2><i class="dot"></i>${esc(s.name)}</h2><p class="hint">جاري الاتصال...</p>`; return; }
  const rows = [['الحالة', a.status === 'Active' ? 'نشط' : (a.status || '—')]];
  if (a.exp) rows.push(['ينتهي في', new Date(a.exp * 1000).toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' })]);
  let meter = '';
  if (a.max) { rows.push(['الاتصالات المفتوحة', `${a.active} من ${a.max}`]); meter = `<div class="meter${a.active >= a.max ? ' full' : ''}"><i style="width:${Math.min(100, a.active / a.max * 100)}%"></i></div>`; }
  el.innerHTML = `<h2><i class="dot on"></i>${esc(s.name)}</h2><dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${meter}`;
}
async function connect() {
  S.account = null; renderAccount();
  if (!sub()) return false;
  try { S.account = await x('account'); renderAccount(); return true; }
  catch (e) { renderAccount(e.message); return false; }
}

async function pollStatus() {
  try {
    const st = await x('status');
    const libs = Object.values(st.libs || {}).filter(Boolean);
    const last = libs.length ? Math.min(...libs.map(l => l.fetchedAt)) : 0;
    $('refreshInfo').textContent = st.refreshing ? 'جاري تحديث المكتبة...' : last ? 'آخر تحديث للمكتبة ' + ago(last) : 'المكتبة غير محمّلة';
    $('btnRefresh').disabled = st.refreshing;
    $('cDl').textContent = st.downloads.active || '';
    // when a background refresh finished, reload what changed
    for (const [k, l] of Object.entries(st.libs || {})) {
      if (l && S.libs[k] && l.fetchedAt > S.libs[k].fetchedAt) {
        const keep = S.libs[k]; delete S.libs[k];
        await getLib(k).catch(() => { S.libs[k] = keep; });
        updateCounts();
        if (S.view === k && !document.activeElement?.matches('input')) renderGrid();
      }
    }
  } catch (e) { $('refreshInfo').textContent = 'محرك التطبيق متوقف'; }
}

/* ---------------- views ---------------- */
function viewMessage(title, text, spinner, action) {
  $('view').innerHTML = `<div class="wrap"><div class="banner"></div><div class="empty">
    ${spinner ? '<div class="spinner"></div>' : ICON.down.replace('<svg', '<svg')}
    <h2>${esc(title)}</h2><p>${esc(text)}</p>${action || ''}</div></div>`;
}
function needSub() {
  if (sub()) return false;
  setNav('settings'); S.view = 'settings';
  viewMessage('أضف اشتراكك للبدء', 'اكتب بيانات اشتراك IPTV في الإعدادات، وسيحفظها التطبيق على جهازك.', false,
    '<button class="btn primary" data-go="settings">فتح الإعدادات</button>');
  return true;
}

function go(v, opts) {
  S.view = v; setNav(v); S.backTo = null; clearTimeout(dlTimer);
  if (v === 'settings') return renderSettings();
  if (v === 'downloads') return renderDownloads();
  if (needSub()) return;
  if (v === 'new') return renderNew();
  if (v === 'later') return renderLater();
  if (v === 'recent') return renderRecent();
  if (v === 'history') return renderHistory();
  if (v === 'follows') return renderFollows();
  return openList(v, opts);
}

/* ----- cards ----- */
function addJob(folder, files) { S.jobs.push({ folder, files }); return S.jobs.length - 1; }
const ICON_EYE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function openedBefore(kind, it) {
  const key = (kind === 'movies' ? 'm:' + it.stream_id : 's:' + it.series_id) + ':' + ((sub() && sub().id) || '');
  return S.history.some(h => h.key === key) || S.recent.some(r => r.key === key);
}
// progress of a movie, or of the last episode played in a series
function cardProgressKey(kind, it) {
  if (kind === 'movies') return progKey('movies', it.stream_id);
  const r = S.recent.find(x2 => x2.kind === 'series' && String(x2.seriesId) === String(it.series_id) && x2.sub === (sub() && sub().id));
  return r ? progKey('series', r.epId) : null;
}

function cardHtml(it, kind, cats, opts = {}) {
  if (itemLocked(kind, it)) return '';
  const cat = (cats && cats[it.category_id]) || opts.catName || '';
  const r = ratingOf(it);
  S.cards.push({ kind, it, cats });
  const ci = S.cards.length - 1;
  const on = isLater(kind, it);
  const badges = [];
  if (isNew(kind, it)) badges.push('<span class="badge new">جديد</span>');
  if (r > 0) badges.push(`<span class="badge"><b>★</b>${r.toFixed(1)}</span>`);
  if (kind === 'movies' && S.watched.has('m:' + it.stream_id)) badges.push(`<span class="badge seen">${ICON_EYE}شاهدته</span>`);
  else if (openedBefore(kind, it)) badges.push(`<span class="badge eye" title="فتحته من قبل">${ICON_EYE}</span>`);
  const pk = cardProgressKey(kind, it);
  const bar = pk ? progressBar(pk) : '';
  const star = `<button class="star" data-star="${ci}" aria-pressed="${on}" title="${on ? 'إزالة من قائمتي' : 'أضف إلى قائمتي'}">${on ? ICON.starOn : ICON.starOff}</button>`;
  const sub2 = opts.showDate && addedAt(it) ? 'أضيف ' + fmtDate(addedAt(it)) : cat;
  if (kind === 'movies') {
    const ext = it.container_extension || 'mp4';
    const url = fileUrl('movie', it.stream_id, ext);
    const job = addJob('أفلام', [{ url, name: it.name + '.' + ext }]);
    return `<article class="card" data-item>
      <div class="poster"><div class="badges">${badges.join('')}</div>${star}
        <button class="open" data-movie="${ci}" aria-label="تفاصيل ${esc(it.name)}"></button>
        <div class="hov">
          <div class="qa">
            <button class="qplay" data-play="${ci}" title="مشاهدة الآن" aria-label="مشاهدة ${esc(it.name)}">${ICON.play}<span>مشاهدة</span></button>
            <button class="qbtn" data-mdl="${ci}" title="تحميل" aria-label="تحميل ${esc(it.name)}">${ICON.down}</button>
            <button class="qbtn" data-mcopy="${ci}" title="نسخ الرابط" aria-label="نسخ رابط ${esc(it.name)}">${ICON.link}</button>
          </div></div>${posterHtml(it.stream_icon)}${bar}</div>
      <h3 title="${esc(it.name)}">${esc(it.name)}</h3>
      <div class="sub" title="${esc(cat)}">${esc(metaLine(it, sub2))}</div></article>`;
  }
  return `<article class="card">
    <div class="poster"><div class="badges">${badges.join('')}</div>${star}
      <button class="open" data-series="${esc(it.series_id)}" aria-label="فتح ${esc(it.name)}"></button>
      <div class="hov"><div class="qa">
        <button class="qbtn" data-sdl="${esc(it.series_id)}" title="تحميل: اختر الحلقات" aria-label="تحميل ${esc(it.name)}">${ICON.down}</button>
        <button class="qbtn" data-scopy="${esc(it.series_id)}" title="نسخ الروابط: اختر الحلقات" aria-label="نسخ روابط ${esc(it.name)}">${ICON.link}</button>
      </div></div>${posterHtml(it.cover)}${bar}</div>
    <h3 title="${esc(it.name)}">${esc(it.name)}</h3>
    <div class="sub" title="${esc(cat)}">${esc(metaLine(it, sub2))}</div></article>`;
}
function metaLine(it, rest) { const y = yearOf(it); if (window.SENET_PHONE) return (y && !String(it.name || '').trim().endsWith(String(y))) ? String(y) : ''; return y && rest && !rest.startsWith('أضيف') ? y + '، ' + rest : y && !rest ? y : rest; }

function catCounts(lib) {
  if (!lib._cc) { lib._cc = {}; for (const it of lib.items) lib._cc[it.category_id] = (lib._cc[it.category_id] || 0) + 1; }
  return lib._cc;
}
const favKey = it => sub().id + ':' + it.stream_id;
function catChips(lib, kind) {
  const cc = catCounts(lib), st = S.listState[kind] || {};
  const cats = Object.entries(lib.cats).filter(([id]) => cc[id] && !catLocked(kind, id));
  const favN = kind === 'live' ? lib.items.filter(it => S.favs.has(favKey(it))).length : 0;
  return (kind === 'live' ? `<button class="chip fav" data-cat="__fav" aria-pressed="${st.cat === '__fav'}">★ المفضلة<span>${favN}</span></button>` : '') +
    `<button class="chip" data-cat="" aria-pressed="${!st.cat}">الكل<span>${lib.items.length}</span></button>` +
    cats.map(([id, n]) => `<button class="chip" data-cat="${esc(id)}" aria-pressed="${st.cat === String(id)}" title="${esc(n)}">${esc(n)}<span>${cc[id]}</span></button>`).join('');
}

/* ----- list (movies / series / live) ----- */
async function openList(kind, opts = {}) {
  if (!S.libs[kind]) viewMessage(KINDS[kind].loading, 'أول مرة قد تأخذ دقيقة. بعدها تُحفظ المكتبة على جهازك وتفتح فوراً.', true);
  try { await getLib(kind); }
  catch (e) { return viewMessage('تعذر جلب القائمة', e.message, false, `<button class="btn" data-go="${kind}">حاول مرة ثانية</button>`); }
  updateCounts();
  S.list = { kind, shown: PAGE };
  const st = S.listState[kind] = opts.restore ? (S.listState[kind] || {}) : { sort: opts.sort || (S.listState[kind] || {}).sort || 'new' };
  const lib = S.libs[kind];
  const live = kind === 'live';
  if (st.cat && st.cat !== '__fav' && lib.cats[st.cat] === undefined) st.cat = '';
  if (st.sort === 'fresh' && !lib.newIds.size) st.sort = 'new';
  const sorts = [['new', 'الأحدث'], ['rating', 'الأعلى تقييماً'], ['name', 'أ - ي'], ...(lib.newIds.size ? [['fresh', `الجديد (${lib.newIds.size})`]] : [])];
  $('view').innerHTML = `<div class="wrap ${live ? 'wrap-live' : ''}">
    <div class="banner"></div>
    <div class="head"><div><h1>${KINDS[kind].title}</h1><p id="count"></p></div>
      <div class="tools">
        <label class="search">${ICON.search}<input id="search" type="search" placeholder="${live ? 'ابحث عن قناة' : 'ابحث بالاسم'}" aria-label="بحث"></label>
        ${live ? '' : `<div class="seg" role="group" aria-label="الترتيب">${sorts.map(([v, t]) => `<button data-sort="${v}" aria-pressed="${(st.sort || 'new') === v}">${t}</button>`).join('')}</div>`}
        ${kind === 'movies' ? `<button class="btn ghost icon" id="btnCopyAll" title="نسخ روابط كل الأفلام المعروضة">${ICON.link}نسخ الروابط</button>` : ''}
      </div></div>
    <div class="live-layout"><nav class="catlist" id="chips" aria-label="الأقسام">${catChips(lib, kind)}</nav>
      <div><div class="${live ? 'channels' : 'grid'}" id="grid"></div><div class="more" id="more"></div></div></div></div>`;
  $('search').value = st.q || '';
  let deb;
  $('search').oninput = () => { st.q = $('search').value; S.list.shown = PAGE; clearTimeout(deb); deb = setTimeout(renderGrid, lib.items.length > 3000 ? 180 : 60); };
  $('chips').onclick = e => {
    const c = e.target.closest('[data-cat]'); if (!c) return;
    st.cat = c.dataset.cat; S.list.shown = PAGE;
    for (const b of $('chips').querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', b === c);
    renderGrid(); $('main').scrollTo({ top: 0 });
  };
  if (!live) {
    document.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => {
      st.sort = b.dataset.sort; S.list.shown = PAGE;
      document.querySelectorAll('[data-sort]').forEach(z => z.setAttribute('aria-pressed', z === b));
      renderGrid();
    });
  }
  { const on = $('chips').querySelector('[aria-pressed="true"]'); if (on && st.cat) on.scrollIntoView({ block: 'center' }); }
  if ($('btnCopyAll')) $('btnCopyAll').onclick = () => {
    const links = filtered().slice(0, S.list.shown).map(it => fileUrl('movie', it.stream_id, it.container_extension));
    copyText(links.join('\n'), `تم نسخ ${links.length} رابط. الصقها في برنامج التحميل.`);
  };
  S.backTo = () => { S.view = kind; setNav(kind); openList(kind, { restore: true }); };
  renderGrid();
  if (!opts.restore && !window.SENET_ANDROID) $('search').focus({ preventScroll: true });
}

function sortedItems(kind, sort) {
  const lib = S.libs[kind], key = sort === 'rating' || sort === 'name' ? sort : 'new';
  const cache = S.sorted[kind] || (S.sorted[kind] = {});
  if (!cache[key]) {                       // sorted once per order, reused for every search keystroke
    const arr = lib.items.slice();
    if (key === 'rating') arr.sort((a, b) => ratingOf(b) - ratingOf(a));
    else if (key === 'name') { const col = new Intl.Collator('ar'); arr.sort((a, b) => col.compare(String(a.name || ''), String(b.name || ''))); }
    else arr.sort((a, b) => addedAt(b) - addedAt(a));
    cache[key] = arr;
  }
  return cache[key];
}
function filtered() {
  const kind = S.list.kind, lib = S.libs[kind], st = S.listState[kind] || {};
  const words = normalize(st.q || '').split(' ').filter(Boolean);
  const base = kind === 'live' ? lib.items : sortedItems(kind, st.sort);
  const cat = st.cat, fresh = st.sort === 'fresh';
  const fav = cat === '__fav';
  return base.filter(it => (fav ? S.favs.has(favKey(it)) : !cat || String(it.category_id) === cat) && !itemLocked(kind, it) && (!fresh || isNew(kind, it)) && words.every(w => it._n.includes(w)));
}

function renderGrid() {
  const kind = S.list.kind;
  if (!$('grid') || !S.libs[kind]) return;
  const lib = S.libs[kind], list = filtered(), shown = list.slice(0, S.list.shown);
  const unit = kind === 'live' ? 'قناة' : 'عنوان';
  $('count').textContent = list.length === lib.items.length ? `${lib.items.length} ${unit}` : `${list.length} من ${lib.items.length} ${unit}`;
  S.cards = []; S.jobs = [];
  const st = S.listState[kind] || {};
  $('grid').innerHTML = kind === 'live' ? shown.map(channelHtml).join('')
    : shown.map(it => cardHtml(it, kind, lib.cats, { showDate: (st.sort || 'new') === 'new' || st.sort === 'fresh' })).join('');
  $('more').innerHTML = !shown.length ? '<p class="empty" style="padding:40px 0">لا توجد نتائج. جرّب كلمة أخرى أو قسماً آخر.</p>'
    : list.length > S.list.shown ? `<button class="btn" id="btnMore">عرض المزيد (${list.length - S.list.shown} متبقي)</button>` : '';
  if ($('btnMore')) $('btnMore').onclick = () => { S.list.shown += PAGE; renderGrid(); };
  if (kind === 'live') watchEpg();
}

/* ----- TV guide on channel tiles (now / next) ----- */
S.epg = {};
const epgQ = []; let epgRunning = 0;
const b64 = s2 => { try { return decodeURIComponent(escape(atob(s2 || ''))); } catch (er) { return s2 || ''; } };
function epgNow(id) {
  const e = S.epg[id]; if (!e || !e.list) return null;
  const now = Date.now(), i = e.list.findIndex(z => z.start <= now && now < z.end);
  return i < 0 ? null : { cur: e.list[i], next: e.list[i + 1] };
}
function epgLine(id) {
  const n = epgNow(id); if (!n) return '';
  const p = Math.min(100, (Date.now() - n.cur.start) / (n.cur.end - n.cur.start) * 100);
  return `<span class="epg-now" title="${esc(n.cur.title)}">${esc(n.cur.title)}</span><i class="epg-bar"><b style="width:${p.toFixed(0)}%"></b></i>${n.next ? `<span class="epg-next">التالي: ${esc(n.next.title)}</span>` : ''}`;
}
function drawEpg(id) {
  const el = document.querySelector(`.ch[data-epg="${CSS.escape(String(id))}"] .epgline`);
  const html = epgLine(id); if (el && html) { el.innerHTML = html; el.classList.add('has'); }
}
async function epgPump() {
  while (epgQ.length && epgRunning < 4) {
    const id = epgQ.shift(); epgRunning++;
    x('api?action=get_short_epg&limit=3&stream_id=' + encodeURIComponent(id)).then(r => {
      S.epg[id] = { at: Date.now(), list: (r.epg_listings || []).map(e => ({ title: b64(e.title), start: Number(e.start_timestamp) * 1000, end: Number(e.stop_timestamp) * 1000 })).filter(e => e.title) };
      drawEpg(id);
    }).catch(() => { S.epg[id] = { at: Date.now(), list: [] }; }).finally(() => { epgRunning--; epgPump(); });
  }
}
let epgObs = null;
function watchEpg() {
  if (epgObs) epgObs.disconnect();
  epgObs = new IntersectionObserver(ents => ents.forEach(en => {
    if (!en.isIntersecting) return;
    const id = en.target.dataset.epg; epgObs.unobserve(en.target);
    const c = S.epg[id];
    if (c && Date.now() - c.at < 10 * 60e3) { const n = epgNow(id); if (n || !c.list.length) return; }
    if (!epgQ.includes(id)) { epgQ.push(id); epgPump(); }
  }), { root: $('main'), rootMargin: '200px' });
  document.querySelectorAll('.ch[data-epg]').forEach(el => epgObs.observe(el));
}
setInterval(() => { if (S.view === 'live') document.querySelectorAll('.ch[data-epg]').forEach(el => drawEpg(el.dataset.epg)); }, 60000);

function channelHtml(it) {
  if (itemLocked('live', it)) return '';
  S.cards.push({ kind: 'live', it });
  const ci = S.cards.length - 1;
  const num = it.num ? `<span class="num">${esc(it.num)}</span>` : '';
  const cat = (S.libs.live && S.libs.live.cats[it.category_id]) || '';
  const fav = S.favs.has(favKey(it));
  return `<article class="ch" data-epg="${esc(it.stream_id)}">
    <button class="ch-fav" data-fav="${ci}" aria-pressed="${fav}" title="${fav ? 'إزالة من المفضلة' : 'أضف إلى المفضلة'}">${fav ? ICON.starOn : ICON.starOff}</button>
    <button class="ch-open" data-live="${ci}" aria-label="مشاهدة ${esc(it.name)}">
      <div class="logo">${num}<span class="livedot">مباشر</span>${it.stream_icon ? `<img src="${esc(imgUrl(it.stream_icon))}" alt="" loading="lazy" onerror="this.remove()">` : ''}<i class="ph-tv">${ICON.tv}</i>
        <span class="ch-play">${ICON.play}</span></div>
      <h3 title="${esc(it.name)}">${esc(it.name)}</h3><div class="sub epgline">${epgLine(it.stream_id) || esc(cat)}</div></button>
    <button class="qbtn ch-copy" data-copy="${esc(liveUrl(it))}" title="نسخ الرابط" aria-label="نسخ رابط ${esc(it.name)}">${ICON.link}</button></article>`;
}

/* ----- home: hero + rows ----- */
async function renderNew() {
  viewMessage('جاري تحضير الصفحة الرئيسية', 'أول مرة قد تأخذ دقيقة. بعدها تفتح فوراً من المكتبة المحفوظة.', true);
  let m, s2;
  try { m = await getLib('movies'); s2 = await getLib('series'); }
  catch (e) { return viewMessage('تعذر جلب المكتبة', e.message, false, '<button class="btn" data-go="new">حاول مرة ثانية</button>'); }
  if (S.view !== 'new') return;
  S.cards = []; S.jobs = [];
  const byNew = lib => sortedItems(lib === m ? 'movies' : 'series', 'new');
  const freshS = byNew(s2).filter(it => isNew('series', it)), freshM = byNew(m).filter(it => isNew('movies', it));
  const topRated = (kind, lib) => sortedItems(kind, 'rating').slice(0, 20);
  // hero: the newest new title, otherwise the newest series
  const okS = it => !itemLocked('series', it), okM = it => !itemLocked('movies', it);
  const heroIt = freshS.find(okS) || byNew(s2).find(okS) || byNew(m).find(okM);
  const heroKind = heroIt && heroIt.series_id !== undefined ? 'series' : 'movies';
  const mine = S.later.filter(l => l.sub === sub().id);
  const recent = S.recent.filter(r => r.sub === sub().id).slice(0, 15);
  const cards = (arr, kind, lib, showDate) => arr.map(it => cardHtml(it, kind, lib.cats, { showDate })).join('');
  const hero = heroIt ? `<div class="home-hero"><div class="bg">${heroIt.cover || heroIt.stream_icon ? `<img src="${esc(imgUrl(heroIt.cover || heroIt.stream_icon))}" alt="" onerror="this.remove()">` : ''}</div>
    <div class="in"><div class="poster">${posterHtml(heroIt.cover || heroIt.stream_icon)}</div>
      <div><span class="tag">${isNew(heroKind, heroIt) ? 'جديد على اشتراكك' : 'آخر إضافة'}</span>
        <h1>${esc(heroIt.name)}</h1>
        <p class="meta">${esc([heroKind === 'series' ? 'مسلسل' : 'فيلم', addedAt(heroIt) ? 'أضيف ' + fmtDate(addedAt(heroIt)) : '', ratingOf(heroIt) ? '★ ' + ratingOf(heroIt).toFixed(1) : ''].filter(Boolean).join('، '))}</p>
        <p class="plot" id="heroPlot"></p>
        <div class="row">${heroKind === 'series'
          ? `<button class="btn primary" data-series="${esc(heroIt.series_id)}">فتح المسلسل</button>`
          : `<button class="btn primary" data-heromovie="1">تفاصيل الفيلم</button>`}</div></div></div></div>` : '';
  const newest = Math.max(addedAt(byNew(m)[0] || {}), addedAt(byNew(s2)[0] || {}));
  $('view').innerHTML = `${hero}<div class="banner" style="margin:0 36px 20px"></div>
    ${rowHtml(`جديد منذ آخر تحديث (${freshS.length + freshM.length})`, cards(freshS.slice(0, 20), 'series', s2, true) + cards(freshM.slice(0, 20), 'movies', m, true))}
    ${rowHtml('أكمل المشاهدة', recent.map(recentCard).join(''), '<button class="btn sm ghost" data-go="recent">عرض الكل</button>')}
    ${rowHtml('قائمتي', mine.slice(0, 20).map(l => cardHtml(l.item, l.kind, null, { catName: l.catName })).join(''), '<button class="btn sm ghost" data-go="later">عرض الكل</button>')}
    ${rowHtml('آخر المسلسلات', cards(byNew(s2).slice(0, 20), 'series', s2, true), '<button class="btn sm ghost" data-all="series">عرض الكل</button>')}
    ${rowHtml('آخر الأفلام', cards(byNew(m).slice(0, 20), 'movies', m, true), '<button class="btn sm ghost" data-all="movies">عرض الكل</button>')}
    ${rowHtml('الأعلى تقييماً في المسلسلات', cards(topRated('series', s2), 'series', s2, false))}
    ${rowHtml('الأعلى تقييماً في الأفلام', cards(topRated('movies', m), 'movies', m, false))}
    <p class="hint" style="padding:0 36px 40px">${newest ? 'آخر إضافة على اشتراكك: ' + esc(fmtDate(newest)) : ''}</p>`;
  S.heroItem = heroIt;
  S.backTo = () => go('new');
  // fill the hero story in the background
  try {
    const info = heroKind === 'series' ? (await x('api?action=get_series_info&series_id=' + encodeURIComponent(heroIt.series_id))).info
      : (await x('api?action=get_vod_info&vod_id=' + encodeURIComponent(heroIt.stream_id))).info;
    if ($('heroPlot') && info && (info.plot || info.description)) $('heroPlot').textContent = info.plot || info.description;
  } catch (e) {}
}

/* ----- parental lock: chosen categories are hidden until the PIN is entered ----- */
S.unlocked = false;
const lockCfg = () => S.prefs.lock || null;
function catLocked(kind, id) { const l = lockCfg(); return !!(l && !S.unlocked && l.cats && (l.cats[kind] || []).includes(String(id))); }
function itemLocked(kind, it) { return !!it && it.category_id != null && catLocked(kind, it.category_id); }
async function pinHash(pin) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('senet-lock:' + pin));
  return [...new Uint8Array(b)].map(x2 => x2.toString(16).padStart(2, '0')).join('');
}
function askPin(title, note) {
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.className = 'picker';
    box.innerHTML = `<form class="pk-box pin-box"><div class="pin-ic">${ICON.lock}</div><h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}
      <input type="password" inputmode="numeric" autocomplete="off" maxlength="12" class="pin-in" aria-label="الرقم السري" required>
      <p class="pin-err" hidden>الرقم السري غير صحيح.</p>
      <div class="row"><button class="btn primary" type="submit">تأكيد</button><button class="btn ghost" type="button" data-x>إلغاء</button></div></form>`;
    document.body.appendChild(box);
    const inp = box.querySelector('input'); inp.focus();
    const done = v => { box.remove(); resolve(v); };
    box.querySelector('[data-x]').onclick = () => done(null);
    box.onclick = e => { if (e.target === box) done(null); };
    box.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    box.querySelector('form').onsubmit = e => { e.preventDefault(); done({ pin: inp.value, err: () => {} }); };
  });
}
async function unlock() {
  const l = lockCfg(); if (!l) return true;
  if (S.unlocked) return true;
  const r = await askPin('الأقسام المقفلة', 'اكتب الرقم السري لإظهار الأقسام المقفلة حتى تغلق التطبيق أو تقفلها من جديد.');
  if (!r) return false;
  if (await pinHash(r.pin) !== l.pin) { toast('الرقم السري غير صحيح.'); return false; }
  S.unlocked = true; drawLock(); refreshView(); toast('تم فتح الأقسام المقفلة.');
  return true;
}
function relock() { S.unlocked = false; drawLock(); refreshView(); toast('تم قفل الأقسام.'); }
function drawLock() {
  const b = $('btnLock'); if (!b) return;
  b.hidden = !lockCfg();
  b.innerHTML = ICON.lock + (S.unlocked ? 'الأقسام المقفلة ظاهرة — اقفلها' : 'أقسام مقفلة — افتحها');
  b.classList.toggle('open', S.unlocked);
}
function refreshView() {
  S.sorted = {};
  if (['movies', 'series', 'live'].includes(S.view)) openList(S.view, { restore: true });
  else if (['new', 'later', 'recent', 'history', 'follows'].includes(S.view)) go(S.view);
  else if (S.view === 'settings') renderSettings();
}

/* ----- followed series ----- */
S.follows = { follows: [], news: [] };
const isFollowed = id => S.follows.follows.some(f => String(f.id) === String(id));
async function loadFollows() {
  try { S.follows = await x('follows'); } catch (e) { return; }
  loadNotes();
  const n = S.follows.news.filter(z => !z.seen).length;
  if ($('cFol')) $('cFol').textContent = n || '';
  if (S.view === 'follows' && !S.followsDrawing) renderFollows(true);
}
setInterval(loadFollows, 60000);
async function followSeries(on) {
  const sr = S.series;
  if (on) await x('follow', { op: 'add', id: sr.id, name: sr.name, cover: sr.cover, known: seriesOrder(sr.eps).map(o => o.ep.id) });
  else await x('follow', { op: 'remove', id: sr.id });
  await loadFollows();
  toast(on ? `تتابع «${sr.name}». سنخبرك عند نزول حلقة جديدة.` : 'ألغيت متابعة المسلسل.');
}
async function renderFollows(quiet) {
  if (!quiet) { S.followsDrawing = true; await loadFollows(); S.followsDrawing = false; }
  if (S.view !== 'follows') return;
  S.cards = []; S.jobs = [];
  const { follows, news } = S.follows;
  const epTxt = n => {
    if (n.eps.length === 1) return `الموسم ${n.eps[0].season}، الحلقة ${n.eps[0].num}`;
    const bySeason = {}; n.eps.forEach(e => (bySeason[e.season] = bySeason[e.season] || []).push(e.num));
    return `${cnt(n.eps.length, 'حلقة')}: ` + Object.entries(bySeason).map(([se, nums]) => `الموسم ${se} (${nums.slice(0, 8).join('، ')}${nums.length > 8 ? '...' : ''})`).join('، ');
  };
  $('view').innerHTML = `<div class="wrap"><div class="banner"></div>
    <div class="head"><div><h1>متابعاتي</h1><p>${follows.length ? `تتابع ${follows.length} مسلسل. يفحص التطبيق الحلقات الجديدة مع كل تحديث للمكتبة.` : ''}</p></div>
      ${follows.length ? '<button class="btn" id="btnFolCheck">افحص الآن</button>' : ''}</div>
    ${news.length ? `<section class="section"><div class="section-head"><h2>حلقات جديدة</h2></div>
      <div class="news">${news.slice(0, 30).map(n => `<article class="newsrow${n.seen ? '' : ' unseen'}">
        <div class="thumb">${posterHtml(n.cover)}</div>
        <div class="txt"><b>${esc(n.name)}</b><span>${esc(epTxt(n))}</span><small>${esc(ago(n.at))}${n.auto ? '، أضيفت إلى التحميلات تلقائياً' : ''}</small></div>
        <div class="row">
          <button class="btn sm primary" data-series="${esc(n.id)}" data-season="${esc(n.eps[0].season)}">فتح المسلسل</button>
          ${n.auto ? '' : `<button class="btn sm" data-newsdl="${n.at}">${ICON.down}تحميل الجديد</button>`}
          <button class="qbtn" data-newsdismiss="${n.at}" title="إخفاء" aria-label="إخفاء">✕</button></div></article>`).join('')}</div></section>` : ''}
    <section class="section"><div class="section-head"><h2>المسلسلات التي تتابعها</h2></div>
    ${follows.length ? `<div class="folgrid">${follows.map(f => `<article class="folcard">
        <button class="poster" data-series="${esc(f.id)}" aria-label="فتح ${esc(f.name)}">${posterHtml(f.cover)}</button>
        <div><h3>${esc(f.name)}</h3>
          <label class="switch"><input type="checkbox" data-folauto="${esc(f.id)}" ${f.auto ? 'checked' : ''}><i></i><span>تحميل الحلقات الجديدة تلقائياً</span></label>
          <button class="linkbtn" data-folremove="${esc(f.id)}">إلغاء المتابعة</button></div></article>`).join('')}</div>`
      : `<div class="empty">${ICON.bell.replace('<svg', '<svg width="52" height="52"')}<h2>لا تتابع أي مسلسل بعد</h2>
        <p>افتح أي مسلسل واضغط «تابِع». عند نزول حلقة جديدة يظهر لك إشعار، ويمكنك اختيار تحميلها تلقائياً.</p></div>`}</section></div>`;
  S.backTo = () => go('follows');
  if ($('btnFolCheck')) $('btnFolCheck').onclick = async e => {
    e.currentTarget.disabled = true; e.currentTarget.textContent = 'جاري الفحص...';
    try { const r = await x('follow', { op: 'check' }); toast(r.found ? `وجدنا ${cnt(r.found, 'حلقة')} جديدة.` : 'لا توجد حلقات جديدة الآن.'); } catch (er) { banner(er.message); }
    renderFollows();
  };
  document.querySelectorAll('[data-folauto]').forEach(c => c.onchange = async () => {
    await x('follow', { op: 'auto', id: c.dataset.folauto, on: c.checked });
    toast(c.checked ? 'ستُحمَّل الحلقات الجديدة تلقائياً' + (S.settings.dlSchedule && S.settings.dlSchedule.on ? ' في موعد التحميل المحدد.' : '.') : 'لن تُحمَّل الحلقات تلقائياً. ستصلك الإشعارات فقط.');
    loadFollows();
  });
  if (news.some(n => !n.seen)) { x('follow', { op: 'seen' }).then(() => { if ($('cFol')) $('cFol').textContent = ''; }).catch(() => {}); }
}

/* ----- my list ----- */
function renderLater() {
  S.cards = []; S.jobs = [];
  const mine = S.later.filter(l => l.sub === sub().id);
  const series = mine.filter(l => l.kind === 'series'), movies = mine.filter(l => l.kind === 'movies');
  const sec = (t, arr, kind) => arr.length ? `<section class="section"><div class="section-head"><h2>${t}</h2></div>
    <div class="grid">${arr.map(l => cardHtml(l.item, kind, null, { catName: l.catName })).join('')}</div></section>` : '';
  $('view').innerHTML = `<div class="wrap"><div class="banner"></div>
    <div class="head"><div><h1>قائمتي</h1><p>${mine.length ? mine.length + ' للمشاهدة لاحقاً' : ''}</p></div></div>
    ${mine.length ? sec('المسلسلات', series, 'series') + sec('الأفلام', movies, 'movies') : `<div class="empty">${ICON.starOff.replace('<svg', '<svg width="52" height="52"')}
      <h2>قائمتك فارغة</h2><p>اضغط النجمة على أي فيلم أو مسلسل لتحفظه هنا وتشاهده لاحقاً.</p></div>`}</div>`;
  S.backTo = () => go('later');
}

/* ----- continue watching ----- */
function renderRecent() {
  S.cards = []; S.jobs = [];
  const mine = S.recent.filter(r => r.sub === sub().id);
  $('view').innerHTML = `<div class="wrap"><div class="banner"></div>
    <div class="head"><div><h1>أكمل المشاهدة</h1><p>${mine.length ? 'تكمل من نفس النقطة التي توقفت عندها' : ''}</p></div>
      ${mine.length ? '<button class="btn sm ghost" id="btnClearRecent">مسح السجل</button>' : ''}</div>
    ${mine.length ? `<div class="grid">${mine.map(r => recentCard(r)).join('')}</div>` : `<div class="empty">${ICON.play.replace('<svg', '<svg width="52" height="52" style="color:#5c5850"')}
      <h2>لم تشاهد شيئاً بعد</h2><p>كل فيلم أو حلقة تشغّلها يظهر هنا، لتكمل من حيث توقفت.</p></div>`}</div>`;
  if ($('btnClearRecent')) $('btnClearRecent').onclick = () => {
    S.recent = S.recent.filter(r => r.sub !== sub().id); saveStore('recent', S.recent); renderRecent();
  };
  S.backTo = () => go('recent');
}
function recentCard(r) {
  if (r.kind === 'series') {
    const pk = progKey('series', r.epId), pr = S.progress[pk];
    return `<article class="card">
      <div class="poster"><div class="badges"><span class="badge">الموسم ${esc(r.season)}، الحلقة ${esc(r.episode)}</span></div>
        <button class="open" data-series="${esc(r.seriesId)}" data-season="${esc(r.season)}" aria-label="فتح ${esc(r.name)}"></button>${posterHtml(r.img)}${progressBar(pk)}</div>
      <h3>${esc(r.name)}</h3><div class="sub">${pr ? 'توقفت عند ' + fmtTime(pr.t) + ' في ' : 'آخر حلقة: '}${esc(r.epTitle || 'الحلقة ' + r.episode)}</div>
      <div class="acts">${pr ? `<button class="btn sm primary" data-resume="${esc(r.key)}">استكمال</button><button class="btn sm" data-next="${esc(r.key)}">الحلقة التالية</button>`
        : `<button class="btn sm primary" data-next="${esc(r.key)}">الحلقة التالية</button>`}</div></article>`;
  }
  return cardHtml(r.item, 'movies', null, { catName: '' });
}

/* ----- movie page ----- */
async function openMovie(it) {
  const back = S.backTo, scroll = $('main').scrollTop;
  viewMessage('جاري فتح الفيلم', 'نجلب التفاصيل.', true);
  let info = {};
  try { info = (await x('api?action=get_vod_info&vod_id=' + encodeURIComponent(it.stream_id))).info || {}; } catch (e) { /* show what we have */ }
  addHistory({ key: 'm:' + it.stream_id + ':' + sub().id, kind: 'movies', item: it });
  S.movie = { it, info, back, scroll };
  renderMovie();
}
function renderMovie() {
  const { it, info } = S.movie;
  S.cards = []; S.jobs = []; S.view = 'moviePage';
  const ext = it.container_extension || 'mp4';
  const url = fileUrl('movie', it.stream_id, ext);
  const job = addJob('أفلام', [{ url, name: it.name + '.' + ext }]);
  const cover = info.movie_image || it.stream_icon;
  const bd = Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path;
  const year = String(info.releasedate || info.release_date || '').slice(0, 4);
  const r = ratingOf(Object.assign({}, it, { rating: info.rating || it.rating }));
  const durTxt = (() => { const m = /^(\d+):(\d+)/.exec(info.duration || ''); if (!m) return info.duration || ''; const h = +m[1], mi = +m[2];
    const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : h ? h + ' ساعات' : ''; return [hs, mi ? mi + ' دقيقة' : ''].filter(Boolean).join(' و'); })();
  const facts = [year, durTxt, info.genre || '', r > 0 ? '★ ' + r.toFixed(1) : ''].filter(Boolean);
  const pk = progKey('movies', it.stream_id), pr = S.progress[pk];
  const saved = isLater('movies', it);
  S.cards.push({ kind: 'movies', it, cats: (S.libs.movies || {}).cats });
  const trailer = info.youtube_trailer ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(info.youtube_trailer) : '';
  const seen = S.watched.has('m:' + it.stream_id);
  const parts = movieParts(it).filter(m => m !== it);
  const ic = (svg, n = 18) => svg.replace('<svg', `<svg width="${n}" height="${n}"`);
  $('view').innerHTML = `<div class="detail">
    <section class="dhero">
      <div class="dh-bg${bd ? ' wide' : ''}">${bd || cover ? `<img src="${esc(imgUrl(bd || cover))}" alt="" onerror="this.remove()">` : ''}</div>
      <div class="dh-in">
        <button class="dh-back" id="btnBack">${ICON.back}رجوع</button>
        <div class="dh-grid">
          <div class="dh-poster">${posterHtml(cover)}${progressBar(pk)}</div>
          <div class="dh-info">
            <div class="dh-chips"><span class="kind">فيلم</span>${facts.map(f => `<span>${esc(f)}</span>`).join('')}${seen ? '<span class="ok">✓ شاهدته</span>' : ''}</div>
            <h1>${esc(info.name || it.name)}</h1>
            ${info.plot || info.description ? `<p class="dh-plot">${esc(info.plot || info.description)}</p>` : ''}
            ${info.director || info.cast || info.actors ? `<dl class="dh-credits">${info.director ? `<div><dt>إخراج</dt><dd>${esc(info.director)}</dd></div>` : ''}${info.cast || info.actors ? `<div><dt>بطولة</dt><dd>${esc(info.cast || info.actors)}</dd></div>` : ''}</dl>` : ''}
            <div class="dh-actions" data-item>
              <button class="btn primary lg" data-play="0">${ic(ICON.play)}${pr ? 'استكمال من ' + fmtTime(pr.t) : 'مشاهدة'}</button>
              <button class="btn glass lg" data-mdl="0">${ic(ICON.down)}تحميل${parts.length ? '...' : ''}</button>
              <span class="dh-icons">
                <button class="roundbtn" data-mcopy="0" title="نسخ الرابط" aria-label="نسخ الرابط">${ICON.link}</button>
                <button class="roundbtn" data-star="0" aria-pressed="${saved}" title="${saved ? 'في قائمتي' : 'أضف إلى قائمتي'}" aria-label="قائمتي">${saved ? ICON.starOn : ICON.starOff}</button>
                <button class="roundbtn" id="btnSeenMovie" aria-pressed="${seen}" title="${seen ? 'إزالة علامة «شاهدته»' : 'علّمه: شاهدته'}" aria-label="شاهدته">${ICON.eye}</button>
                ${trailer ? `<button class="roundbtn" id="btnTrailer" title="الإعلان" aria-label="الإعلان"><svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg></button>` : ''}
                <button class="roundbtn" data-check="${esc(url)}" title="فحص الرابط" aria-label="فحص الرابط">${ICON.check}</button>
              </span>
              <span class="chk"></span>
            </div>
          </div>
        </div>
      </div>
    </section>
    ${parts.length ? `<section class="dbody"><div class="section-head"><h2>أجزاء أخرى</h2></div>
      <div class="hrow parts">${parts.map(m => cardHtml(m, 'movies', (S.libs.movies || {}).cats)).join('')}</div></section>` : ''}
  </div>`;
  $('btnBack').onclick = async () => { const { back, scroll } = S.movie; if (back) { await back(); $('main').scrollTop = scroll; } else go('movies'); };
  $('btnSeenMovie').onclick = () => {
    const k = 'm:' + it.stream_id, on = !S.watched.has(k);
    markWatched(k, on);
    if (on) { delete S.progress[progKey('movies', it.stream_id)]; saveStore('progress', S.progress); }
    toast(on ? 'تم وضع علامة «شاهدته».' : 'تمت إزالة علامة «شاهدته».');
    renderMovie();
  };
  if ($('btnTrailer')) $('btnTrailer').onclick = () => window.open(trailer, '_blank');
  $('main').scrollTop = 0;
}

/* ----- home rows ----- */
function rowHtml(title, cardsHtml, link) {
  if (!cardsHtml) return '';
  return `<section class="rowsec"><div class="section-head"><h2>${title}</h2>${link || ''}</div>
    <div class="rowwrap"><button class="rowbtn prev" aria-label="السابق" data-scroll="1"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
    <div class="hrow">${cardsHtml}</div>
    <button class="rowbtn next" aria-label="التالي" data-scroll="-1"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button></div></section>`;
}

/* ----- history (everything opened) ----- */
function renderHistory() {
  S.cards = []; S.jobs = [];
  const mine = S.history.filter(h => h.sub === sub().id);
  $('view').innerHTML = `<div class="wrap"><div class="banner"></div>
    <div class="head"><div><h1>آخر المشاهدات</h1><p>${mine.length ? 'كل مسلسل فتحته أو فيلم شغّلته، الأحدث أولاً' : ''}</p></div>
      ${mine.length ? '<button class="btn sm ghost" data-clearhist="1">مسح السجل</button>' : ''}</div>
    ${mine.length ? `<div class="grid">${mine.map(h => {
      if (h.kind === 'movies') return cardHtml(h.item, 'movies', null, { catName: 'شغّلته ' + ago(h.at) });
      return cardHtml(Object.assign({ series_id: h.seriesId, name: h.name, cover: h.img }, h.item || {}), 'series', null, { catName: 'فتحته ' + ago(h.at) });
    }).join('')}</div>` : `<div class="empty">${ICON.film.replace('<svg', '<svg width="52" height="52" style="fill:none;stroke:#5c5850;stroke-width:1.4"')}
      <h2>السجل فارغ</h2><p>كل مسلسل تفتحه أو فيلم تشغّله يظهر هنا، لترجع إليه بسرعة.</p></div>`}</div>`;
  S.backTo = () => go('history');
}
function starBtn(item) {
  S.cards.push({ kind: 'series', it: item, cats: (S.libs.series || {}).cats });
  const ci = S.cards.length - 1, on = isLater('series', item);
  return `<button class="star" data-star="${ci}" aria-pressed="${on}" title="${on ? 'إزالة من قائمتي' : 'أضف إلى قائمتي'}">${on ? ICON.starOn : ICON.starOff}</button>`;
}

/* ----- series page ----- */
async function openSeries(seriesId, season, focusEp) {
  const back = S.backTo, scroll = $('main').scrollTop;
  viewMessage('جاري فتح المسلسل', 'نجلب المواسم والحلقات.', true);
  try {
    const info = await x('api?action=get_series_info&series_id=' + encodeURIComponent(seriesId));
    const meta = info.info || {};
    const fromLib = ((S.libs.series && S.libs.series.items) || []).find(s => String(s.series_id) === String(seriesId)) || {};
    const name = meta.name || fromLib.name || '';
    let eps = info.episodes || {};
    if (Array.isArray(eps)) { const o = {}; eps.forEach((se, i) => { o[(se[0] && se[0].season) || i + 1] = se; }); eps = o; }
    const seasons = Object.keys(eps).filter(s => (eps[s] || []).length).sort((a, b) => a - b);
    if (!seasons.length) throw new Error('لا توجد حلقات لهذا المسلسل على السيرفر.');
    S.series = { id: seriesId, name, eps, seasons, meta, cover: meta.cover || fromLib.cover || '', back, scroll,
      item: Object.assign({ series_id: seriesId, name, cover: meta.cover }, fromLib) };
    addHistory({ key: 's:' + seriesId + ':' + sub().id, kind: 'series', seriesId, name, img: S.series.cover, item: S.series.item });
    renderSeries(season && eps[season] ? String(season) : seasons[0], focusEp);
  } catch (e) {
    if (back) { await back(); $('main').scrollTop = scroll; }
    banner(e.message);
  }
}
function epTitle(ep, name) {
  let t = String(ep.title || '').replace(name, '').replace(/^[\s\-–|:]+/, '').trim();
  if (!t || /^S\d+\s*E\d+$/i.test(t)) t = 'الحلقة ' + ep.episode_num;
  return t;
}
function episodeFiles(season) {
  const { name, eps } = S.series;
  return eps[season].map(ep => ({ ep, url: fileUrl('series', ep.id, ep.container_extension),
    name: `${name} - S${String(season).padStart(2, '0')}E${String(ep.episode_num).padStart(2, '0')}.${ep.container_extension || 'mp4'}` }));
}
function seriesNextTarget() {
  const sr = S.series, order = seriesOrder(sr.eps);
  const r = S.recent.find(z => z.kind === 'series' && String(z.seriesId) === String(sr.id) && z.sub === sub().id);
  if (r) {
    const idx = order.findIndex(o => String(o.ep.id) === String(r.epId));
    if (idx >= 0) {
      const pr = S.progress[progKey('series', r.epId)];
      if (pr) return { t: order[idx], label: `أكمل الموسم ${order[idx].s}، الحلقة ${order[idx].ep.episode_num}` };
      if (order[idx + 1]) return { t: order[idx + 1], label: `الحلقة التالية: الموسم ${order[idx + 1].s}، الحلقة ${order[idx + 1].ep.episode_num}` };
    }
  }
  return order[0] ? { t: order[0], label: 'مشاهدة الحلقة الأولى' } : null;
}
function renderSeries(season, focusEp) {
  const { name, seasons, meta, cover } = S.series;
  S.cards = []; S.jobs = []; S.view = 'seriesPage';
  const files = episodeFiles(season);
  const saved = isLater('series', S.series.item);
  const followed = isFollowed(S.series.id), fo = S.follows.follows.find(f => String(f.id) === String(S.series.id));
  const year = String(meta.releaseDate || meta.release_date || '').slice(0, 4);
  const r = ratingOf(Object.assign({}, S.series.item, { rating: meta.rating || S.series.item.rating }));
  const chips = [year, ...(String(meta.genre || '').split(/[,،/]/).map(g => g.trim()).filter(Boolean).slice(0, 3)), seasons.length > 1 ? `${seasons.length} مواسم` : 'موسم واحد', r > 0 ? '★ ' + r.toFixed(1) : ''].filter(Boolean);
  const seen = files.filter(f => S.watched.has('e:' + f.ep.id)).length;
  const nxt = seriesNextTarget();
  const bd = Array.isArray(meta.backdrop_path) ? meta.backdrop_path[0] : meta.backdrop_path;
  const ic = (svg, n = 18) => svg.replace('<svg', `<svg width="${n}" height="${n}"`);
  const durOf = ep => { const d = ep.info && (ep.info.duration || ep.info.duration_secs); if (!d) return ''; if (/^\d+$/.test(String(d))) return Math.round(Number(d) / 60) + ' د'; const m = /^(\d+):(\d+)/.exec(d); return m ? (Number(m[1]) * 60 + Number(m[2])) + ' د' : ''; };
  $('view').innerHTML = `<div class="detail">
    <section class="dhero">
      <div class="dh-bg${bd ? ' wide' : ''}">${bd || cover ? `<img src="${esc(imgUrl(bd || cover))}" alt="" onerror="this.remove()">` : ''}</div>
      <div class="dh-in">
        <button class="dh-back" id="btnBack">${ICON.back}رجوع</button>
        <div class="dh-grid">
          <div class="dh-poster">${posterHtml(cover)}${followed ? `<span class="dh-flag">${ICON.bellOn}تتابعه</span>` : ''}</div>
          <div class="dh-info">
            <div class="dh-chips"><span class="kind">مسلسل</span>${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div>
            <h1>${esc(name)}</h1>
            ${meta.plot ? `<p class="dh-plot">${esc(meta.plot)}</p>` : ''}
            ${meta.director || meta.cast ? `<dl class="dh-credits">${meta.director ? `<div><dt>إخراج</dt><dd>${esc(meta.director)}</dd></div>` : ''}${meta.cast ? `<div><dt>بطولة</dt><dd>${esc(meta.cast)}</dd></div>` : ''}</dl>` : ''}
            <div class="dh-actions">
              ${nxt ? `<button class="btn primary lg" id="btnSeriesPlay">${ic(ICON.play)}${esc(nxt.label)}</button>` : ''}
              <button class="btn glass lg" data-pick="dl">${ic(ICON.down)}تحميل الحلقات...</button>
              <span class="dh-icons">
                <button class="roundbtn" data-pick="copy" title="نسخ الروابط" aria-label="نسخ الروابط">${ICON.link}</button>
                <button class="roundbtn" id="btnStarSeries" aria-pressed="${saved}" title="${saved ? 'في قائمتي' : 'أضف إلى قائمتي'}" aria-label="قائمتي">${saved ? ICON.starOn : ICON.starOff}</button>
                <button class="roundbtn follow" id="btnFollow" aria-pressed="${followed}" title="${followed ? 'إلغاء المتابعة' : 'تابِع: إشعار عند نزول حلقة جديدة'}" aria-label="متابعة">${followed ? ICON.bellOn : ICON.bell}</button>
              </span>
            </div>
            ${followed ? `<label class="switch dh-auto"><input type="checkbox" id="folAuto" ${fo && fo.auto ? 'checked' : ''}><i></i><span>تحميل الحلقات الجديدة تلقائياً${S.settings.dlSchedule && S.settings.dlSchedule.on ? ' في موعد التحميل' : ''}</span></label>` : ''}
          </div>
        </div>
      </div>
    </section>
    <section class="dbody">
      <div class="eps-head">
        ${seasons.length > 1 ? `<div class="seasons" role="tablist">${seasons.map(s2 => `<button role="tab" data-tab="${esc(s2)}" aria-selected="${s2 === season}">الموسم ${esc(s2)}</button>`).join('')}</div>` : `<h2>الحلقات</h2>`}
        <div class="eps-meta"><span>${seen ? `شاهدت ${seen} من ${cnt(files.length, 'حلقة')}` : cnt(files.length, 'حلقة')}</span>
          <i class="eps-bar"><b style="width:${files.length ? (seen / files.length * 100).toFixed(0) : 0}%"></b></i>
          <button class="btn sm ghost" id="btnCheckSeason">${ic(ICON.check, 15)}فحص الموسم</button></div>
      </div>
      <div class="eplist">${files.map((f, i) => {
        const w = S.watched.has('e:' + f.ep.id);
        const pr = S.progress[progKey('series', f.ep.id)];
        const img = (f.ep.info && f.ep.info.movie_image) || '';
        const plot = f.ep.info && f.ep.info.plot;
        const dur = durOf(f.ep);
        const t = epTitle(f.ep, name), generic = /^الحلقة \d+$/.test(t) || /^S\d+\.?E\d+/i.test(t);
        return `<article class="eprow${w ? ' seen' : ''}" data-item id="ep-${esc(f.ep.id)}">
          <button class="ep-thumb${img ? '' : ' noimg'}" data-epplay="${i}" aria-label="مشاهدة الحلقة ${esc(f.ep.episode_num)}">
            ${img ? `<img src="${esc(imgUrl(img))}" alt="" loading="lazy" onerror="this.parentElement.classList.add('noimg');this.remove()">` : ''}
            ${cover ? `<img class="ep-fallback" src="${esc(imgUrl(cover))}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            <span class="ep-num">${esc(f.ep.episode_num)}</span>
            <span class="ep-play">${ICON.play}</span>${dur ? `<span class="ep-dur">${esc(dur)}</span>` : ''}${progressBar(progKey('series', f.ep.id))}</button>
          <div class="ep-txt">
            <div class="ep-no">الحلقة ${esc(f.ep.episode_num)}${w ? '<span class="ok">✓ شوهدت</span>' : ''}${pr ? `<span class="at">توقفت عند ${fmtTime(pr.t)}</span>` : ''}</div>
            ${generic ? '' : `<h3>${esc(t)}</h3>`}
            ${plot ? `<p>${esc(plot)}</p>` : ''}
            <span class="chk"></span>
          </div>
          <div class="ep-acts">
            <button class="roundbtn sm" data-job="${addJob(name, [{ url: f.url, name: f.name, key: progKey('series', f.ep.id) }])}" title="تحميل" aria-label="تحميل">${ICON.down}</button>
            <button class="roundbtn sm" data-copy="${esc(f.url)}" title="نسخ الرابط" aria-label="نسخ الرابط">${ICON.link}</button>
            <button class="roundbtn sm" data-check="${esc(f.url)}" title="فحص" aria-label="فحص">${ICON.check}</button>
            <button class="roundbtn sm" data-seen="${i}" aria-pressed="${w}" title="${w ? 'إلغاء علامة المشاهدة' : 'علّمها كمُشاهدة'}" aria-label="شوهدت">${ICON.eye}</button>
          </div></article>`;
      }).join('')}</div>
    </section></div>`;
  if ($('btnSeriesPlay')) $('btnSeriesPlay').onclick = () => { const n = seriesNextTarget(); if (n) playEpisodeObj(n.t.s, n.t.ep); };
  $('btnFollow').onclick = async () => { await followSeries(!isFollowed(S.series.id)); renderSeries(season); };
  if ($('folAuto')) $('folAuto').onchange = async () => {
    await x('follow', { op: 'auto', id: S.series.id, on: $('folAuto').checked }); await loadFollows();
    toast($('folAuto').checked ? 'ستُحمَّل الحلقات الجديدة تلقائياً.' : 'ستصلك الإشعارات فقط، بدون تحميل تلقائي.');
  };
  S.series.season = season;
  $('btnBack').onclick = async () => {
    const { back, scroll } = S.series;
    if (back) { await back(); $('main').scrollTop = scroll; } else go('series');
  };
  $('btnCheckSeason').onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    const btns = [...document.querySelectorAll('.eplist [data-check]')];
    // check 3 at a time
    for (let i = 0; i < btns.length; i += 3) await Promise.all(btns.slice(i, i + 3).map(runCheck));
    b.disabled = false;
  };
  $('btnStarSeries').onclick = () => {
    const on = toggleLater('series', S.series.item, (S.libs.series || {}).cats);
    toast(on ? 'أضيف إلى قائمتي.' : 'أزيل من قائمتي.'); renderSeries(season);
  };
  document.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => renderSeries(t.dataset.tab));
  $('main').scrollTop = 0;
  if (focusEp) { const el = $('ep-' + focusEp); if (el) el.scrollIntoView({ block: 'center' }); }
}

/* ---------------- actions ---------------- */
async function download(job) {
  try {
    const r = await x('dl/add', job);
    if (!r.added) return toast('موجود في التحميلات من قبل.');
    toast((r.added > 1 ? `أضيف ${r.added} ملف إلى التحميلات` : 'أضيف إلى التحميلات') + (r.waiting ? '، وسيبدأ في موعد التحميل المحدد.' : '.'));
    pollStatus();
  } catch (e) { banner(e.message); }
}

function describeCheck(r) {
  if (r.ok) return ['✓ يعمل' + (r.size ? '، الحجم ' + fmtSize(r.size) : ''), 'good'];
  if (r.blocked) return ['✕ محجوب. شغّل 1.1.1.1 على Traffic and DNS ثم افحص مرة ثانية', 'bad'];
  if (r.code === 401 || r.code === 403) return [`✕ السيرفر رفض (${r.code}). غالباً الاشتراك مفتوح على جهاز آخر`, 'bad'];
  if (r.code === 404) return ['✕ غير موجود على السيرفر', 'bad'];
  return ['⚠ ' + (r.error || 'خطأ ' + (r.code || '')), 'warn'];
}
async function runCheck(btn) {
  const out = btn.closest('[data-item]').querySelector('.chk');
  out.className = 'chk wait'; out.textContent = 'جاري الفحص...'; btn.disabled = true;
  try { const [t, k] = describeCheck(await x('check?url=' + encodeURIComponent(btn.dataset.check))); out.textContent = t; out.className = 'chk ' + k; }
  catch (e) { out.textContent = '⚠ ' + e.message; out.className = 'chk warn'; }
  finally { btn.disabled = false; }
}

async function playExternal(url, title) {
  try {
    const r = await x('play', { url, title });
    toast(r.player === 'vlc' ? `يفتح «${title}» في VLC.` : `يفتح «${title}» في مشغّل الفيديو. إذا لم يعمل، ثبّت برنامج VLC.`);
  } catch (e) { banner('تعذر التشغيل: ' + e.message); }
}

function playMovie(it) {
  const url = fileUrl('movie', it.stream_id, it.container_extension);
  const key = progKey('movies', it.stream_id);
  const entry = { key: 'm:' + it.stream_id + ':' + sub().id, kind: 'movies', sub: sub().id, item: it, at: Date.now() };
  addRecent(entry); addHistory({ key: entry.key, kind: 'movies', item: it });
  openPlayer({ title: it.name, url, key, onDone: () => markWatched('m:' + it.stream_id, true),
    onClose: () => { if (S.view === 'moviePage' && S.movie && S.movie.it === it) renderMovie(); } });
}

function seriesOrder(eps) { return Object.keys(eps).sort((a, b) => a - b).flatMap(s2 => (eps[s2] || []).map(ep => ({ s: s2, ep }))); }
function playEpisodeObj(season, ep) {
  const { name, id, cover, eps } = S.series;
  const t = epTitle(ep, name);
  addRecent({ key: 's:' + id + ':' + sub().id, kind: 'series', sub: sub().id, seriesId: id, name, img: cover, season, episode: ep.episode_num, epId: ep.id, epTitle: t, at: Date.now() });
  const order = seriesOrder(eps);
  const idx = order.findIndex(o => String(o.ep.id) === String(ep.id));
  const next = order[idx + 1];
  openPlayer({
    title: name, sub: `الموسم ${season}، ${t}`, url: fileUrl('series', ep.id, ep.container_extension), key: progKey('series', ep.id),
    onDone: () => markWatched('e:' + ep.id, true),
    next: next ? { label: 'الحلقة التالية', run: () => playEpisodeObj(next.s, next.ep) } : null,
    onClose: () => { if (S.view === 'seriesPage' && S.series && S.series.id === id) renderSeries(S.series.season, ep.id); },
  });
}
function playEpisode(i) { const f = episodeFiles(S.series.season)[i]; playEpisodeObj(S.series.season, f.ep); }

/* quick actions on a series card */
async function seriesPlay(id) {
  const back = S.backTo;
  await openSeries(id);
  if (!S.series) return;
  S.series.back = back;
  const order = seriesOrder(S.series.eps);
  const r = S.recent.find(z => z.kind === 'series' && String(z.seriesId) === String(id) && z.sub === sub().id);
  let target = order[0];
  if (r) {
    const idx = order.findIndex(o => String(o.ep.id) === String(r.epId));
    if (idx >= 0) target = S.progress[progKey('series', r.epId)] ? order[idx] : (order[idx + 1] || order[idx]);
  }
  if (target) playEpisodeObj(target.s, target.ep);
}
function seriesGroups(name, eps, onlySeason) {
  return Object.keys(eps).filter(k => (eps[k] || []).length).sort((a, b) => a - b).map(season => ({
    title: 'الموسم ' + season,
    items: eps[season].map(ep => ({
      label: 'الحلقة ' + ep.episode_num, title: epTitle(ep, name),
      url: fileUrl('series', ep.id, ep.container_extension), key: progKey('series', ep.id),
      name: `${name} - S${String(season).padStart(2, '0')}E${String(ep.episode_num).padStart(2, '0')}.${ep.container_extension || 'mp4'}`,
      sel: onlySeason === undefined || String(season) === String(onlySeason),
      seen: S.watched.has('e:' + ep.id),
    })),
  }));
}
async function seriesQuick(id, act) {
  toast('جاري جلب الحلقات...');
  try {
    const info = await x('api?action=get_series_info&series_id=' + encodeURIComponent(id));
    let eps = info.episodes || {};
    if (Array.isArray(eps)) { const o = {}; eps.forEach((se, i) => { o[(se[0] && se[0].season) || i + 1] = se; }); eps = o; }
    const fromLib = ((S.libs.series && S.libs.series.items) || []).find(z => String(z.series_id) === String(id)) || {};
    const name = (info.info && info.info.name) || fromLib.name || 'مسلسل';
    const groups = seriesGroups(name, eps);
    if (!groups.length) return toast('لا توجد حلقات لهذا المسلسل على السيرفر.');
    openPicker(groups, { name, act, unit: 'حلقة' });
  } catch (e) { banner(e.message); }
}

/* movies split into parts: same poster, or the same name apart from the part number */
function movieBase(name) {
  return normalize(String(name || '')
    .replace(/[\(\[]\s*(19|20)\d\d\s*[\)\]]/g, ' ')
    .replace(/\b(19|20)\d\d\b/g, ' ')
    .replace(/(part|partie|parte|chapter|vol(ume)?\.?|bölüm|kisim|kısım|الجزء|جزء|الفصل)\s*[\w\u0600-\u06FF]+/gi, ' ')
    .replace(/\b(i{1,3}|iv|v|vi{0,3}|ix|x)\s*$/i, ' ')
    .replace(/[\d٠-٩]+\s*$/, ' ')
    .replace(/[:\-–|].*$/, ' ')).trim();
}
function movieParts(it) {
  const lib = S.libs.movies; if (!lib) return [it];
  const base = movieBase(it.name), icon = it.stream_icon || '';
  if (!base && !icon) return [it];
  if (!lib._ic) { lib._ic = {}; for (const m of lib.items) if (m.stream_icon) lib._ic[m.stream_icon] = (lib._ic[m.stream_icon] || 0) + 1; }
  // a shared poster counts only if few movies use it (not a server placeholder) and the names start alike
  const word = s2 => normalize(s2).split(' ')[0] || '';
  const w0 = word(it.name), iconOk = icon && lib._ic[icon] <= 8;
  const parts = lib.items.filter(m => m === it || (base.length > 2 && movieBase(m.name) === base) || (iconOk && m.stream_icon === icon && word(m.name) === w0));
  const col = new Intl.Collator('ar', { numeric: true });
  return parts.sort((a, b) => col.compare(String(a.name), String(b.name)));
}
function movieFile(m) { const ext = m.container_extension || 'mp4'; return { url: fileUrl('movie', m.stream_id, ext), name: m.name + '.' + ext, key: progKey('movies', m.stream_id) }; }
function movieAction(it, act) {
  const parts = movieParts(it);
  if (parts.length < 2) {
    const f = movieFile(it);
    return act === 'dl' ? download({ folder: 'أفلام', files: [f] }) : copyText(f.url, 'تم نسخ الرابط.');
  }
  openPicker([{ title: 'الأجزاء', items: parts.map(m => ({ label: m.name, ...movieFile(m), sel: m === it, seen: S.watched.has('m:' + m.stream_id), wide: true })) }],
    { name: it.name, act, unit: 'جزء', note: `وجدنا ${parts.length} أجزاء لهذا الفيلم. اختر ما تريد.` });
}

/* Arabic counting: 1 حلقة، 2 حلقتان، 3-10 حلقات، 11+ حلقة */
function countAr(n, one, two, few) { return n === 1 ? one + ' واحد' + (one.endsWith('ة') ? 'ة' : '') : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + one; }
const UNITS = { 'حلقة': ['حلقة', 'حلقتين', 'حلقات'], 'جزء': ['جزء', 'جزأين', 'أجزاء'], 'رابط': ['رابط', 'رابطين', 'روابط'] };
const cnt = (n, u) => countAr(n, ...UNITS[u]);

/* episode / part picker */
function openPicker(groups, o) {
  const all = groups.flatMap(g => g.items);
  const box = document.createElement('div');
  box.className = 'picker'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = `<div class="pk-box">
    <div class="pk-head"><div><h2>${o.act === 'dl' ? 'تحميل' : 'نسخ الروابط'}: ${esc(o.name)}</h2><p>${esc(o.note || 'اختر المسلسل كاملاً، أو مواسم أو حلقات محددة.')}</p></div>
      <button class="qbtn pk-x" data-pkclose aria-label="إغلاق">✕</button></div>
    <div class="pk-tools"><label class="pk-all"><input type="checkbox" data-pkall> تحديد الكل</label>
      ${o.unit === 'حلقة' ? '<button class="linkbtn" data-pknotseen>غير المشاهدة فقط</button>' : ''}
      <span class="pk-count"></span></div>
    <div class="pk-body">${groups.map((g, gi) => `<section class="pk-group" data-g="${gi}">
      ${groups.length > 1 || o.unit === 'حلقة' ? `<div class="pk-ghead"><label><input type="checkbox" data-pkg="${gi}"> ${esc(g.title)}</label><span>${g.items.length} ${o.unit}</span>
        <button class="linkbtn" data-pkfold="${gi}">${groups.length > 3 ? 'عرض' : 'إخفاء'}</button></div>` : ''}
      <div class="pk-items ${g.items[0] && g.items[0].wide ? 'wide' : ''}" ${groups.length > 3 ? 'hidden' : ''}>${g.items.map((itm, ii) => `<label class="pk-item${itm.seen ? ' seen' : ''}" title="${esc(itm.title || itm.label)}">
        <input type="checkbox" data-pki="${gi}:${ii}" ${itm.sel ? 'checked' : ''}><span>${esc(itm.label)}</span>${itm.seen ? '<i>✓</i>' : ''}</label>`).join('')}</div></section>`).join('')}</div>
    <div class="pk-foot">
      <button class="btn ${o.act === 'dl' ? 'primary' : ''}" data-pkgo="dl">${ICON.down}<span></span></button>
      <button class="btn ${o.act === 'copy' ? 'primary' : ''}" data-pkgo="copy">${ICON.link}<span></span></button>
      <button class="btn ghost" data-pkclose>إلغاء</button></div></div>`;
  document.body.appendChild(box);
  const boxes = () => [...box.querySelectorAll('[data-pki]')];
  const item = cb => { const [gi, ii] = cb.dataset.pki.split(':').map(Number); return groups[gi].items[ii]; };
  let last = null;
  const sync = () => {
    const cbs = boxes(), n = cbs.filter(c => c.checked).length;
    box.querySelector('.pk-count').textContent = `محدد ${n} من ${all.length}`;
    const a = box.querySelector('[data-pkall]'); a.checked = n === all.length; a.indeterminate = n > 0 && n < all.length;
    groups.forEach((g, gi) => {
      const gc = box.querySelector(`[data-pkg="${gi}"]`); if (!gc) return;
      const k = cbs.filter(c => c.dataset.pki.startsWith(gi + ':') && c.checked).length;
      gc.checked = k === g.items.length; gc.indeterminate = k > 0 && k < g.items.length;
    });
    box.querySelector('[data-pkgo="dl"] span').textContent = n ? `تحميل ${cnt(n, o.unit)}` : 'تحميل';
    box.querySelector('[data-pkgo="copy"] span').textContent = n ? `نسخ ${cnt(n, 'رابط')}` : 'نسخ الروابط';
    box.querySelectorAll('[data-pkgo]').forEach(b => b.disabled = !n);
  };
  const close = () => { box.remove(); document.removeEventListener('keydown', esc1, true); };
  const esc1 = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc1, true);
  box.addEventListener('click', e => {
    if (e.target === box) return close();
    const b = e.target.closest('button, input'); if (!b) return;
    const d = b.dataset;
    if (d.pkclose !== undefined) close();
    else if (d.pkall !== undefined) { boxes().forEach(c => c.checked = b.checked); sync(); }
    else if (d.pkg !== undefined) { boxes().filter(c => c.dataset.pki.startsWith(d.pkg + ':')).forEach(c => c.checked = b.checked); sync(); }
    else if (d.pkfold !== undefined) { const l = box.querySelector(`[data-g="${d.pkfold}"] .pk-items`); l.hidden = !l.hidden; b.textContent = l.hidden ? 'عرض' : 'إخفاء'; }
    else if (d.pknotseen !== undefined) { boxes().forEach(c => c.checked = !item(c).seen); sync(); }
    else if (d.pki !== undefined) {
      // Shift + click selects a range of episodes
      const cbs = boxes(), i2 = cbs.indexOf(b);
      if (e.shiftKey && last !== null) { const [a1, b1] = [Math.min(last, i2), Math.max(last, i2)]; for (let k = a1; k <= b1; k++) cbs[k].checked = b.checked; }
      last = i2; sync();
    }
    else if (d.pkgo) {
      const files = boxes().filter(c => c.checked).map(item).map(({ url, name, key }) => ({ url, name, key }));
      if (!files.length) return;
      close();
      if (d.pkgo === 'copy') copyText(files.map(f => f.url).join('\n'), files.length > 1 ? `تم نسخ ${cnt(files.length, 'رابط')}.` : 'تم نسخ الرابط.');
      else download({ folder: o.unit === 'حلقة' ? o.name : 'أفلام', files });
    }
  });
  sync();
  const first = box.querySelector('[data-pkgo].primary'); if (first) first.focus();
}

async function playNext(key, resume) {
  const r = S.recent.find(x2 => x2.key === key);
  if (!r) return;
  try {
    S.backTo = () => go('recent');
    await openSeries(r.seriesId, r.season, r.epId);
    if (!S.series) return;
    const order = seriesOrder(S.series.eps);
    const idx = order.findIndex(o => String(o.ep.id) === String(r.epId));
    const pr = S.progress[progKey('series', r.epId)];
    const target = resume && pr ? order[idx] : order[idx + 1];
    if (!target) return toast('هذه آخر حلقة متوفرة حالياً.');
    playEpisodeObj(target.s, target.ep);
  } catch (e) { banner(e.message); }
}

/* ----- in-app player (any format, through the video engine) ----- */
const P = { opts: null, base: 0, duration: 0, starting: false, saveTimer: null, epgTimer: null, sid: null, cues: [], cueFrom: 0, subTimer: null, sel: {}, retries: 0, lastT: -1, stuckSince: 0, okSince: 0 };
const LANGS = { ara: 'العربية', tur: 'التركية', eng: 'الإنجليزية', fre: 'الفرنسية', fra: 'الفرنسية', ger: 'الألمانية', deu: 'الألمانية', spa: 'الإسبانية', ita: 'الإيطالية', por: 'البرتغالية', rus: 'الروسية', per: 'الفارسية', fas: 'الفارسية', urd: 'الأردية', hin: 'الهندية', kur: 'الكردية', kor: 'الكورية', jpn: 'اليابانية', chi: 'الصينية', zho: 'الصينية', heb: 'العبرية', dut: 'الهولندية', nld: 'الهولندية' };
const trackLabel = (t, n) => { const l = LANGS[t.lang] || (t.lang ? t.lang.toUpperCase() : ''); const parts = [t.title && t.title !== l ? t.title : '', l].filter(Boolean); return (parts.join(' - ') || 'المسار ' + (n + 1)) + (t.channels ? ' ' + t.channels : ''); };
const V = () => $('plVideo');
const pos = () => P.base + (V().currentTime || 0);
const PI = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="m17 9 5 6m0-6-5 6"/></svg>',
};
function over(html) { $('plOver').innerHTML = html ? `<div class="box">${html}</div>` : ''; }
function updateControls() {
  const v = V(), live = P.opts && P.opts.live;
  $('plPlay').innerHTML = v.paused ? PI.play : PI.pause; $('plPlay').classList.add('solid');
  $('plMute').innerHTML = v.muted || v.volume === 0 ? PI.mute : PI.vol;
  $('plSeekWrap').hidden = live; $('plLive').hidden = !live; $('plBack10').hidden = live; $('plFwd10').hidden = live;
  $('plChPrev').hidden = $('plChNext').hidden = !(live && P.zap && P.zap.list.length > 1);
  const shown = P.pendingSeek != null ? P.pendingSeek : pos();
  $('plTime').textContent = live ? fmtTime(v.currentTime) : `${fmtTime(shown)} / ${P.duration ? fmtTime(P.duration) : '--:--'}`;
  if (!live && P.duration && document.activeElement !== $('plSeek')) $('plSeek').value = Math.round(shown / P.duration * 1000);
  $('plSeek').style.setProperty('--p', ($('plSeek').value / 10) + '%');
}

function openPlayer(opts) {
  if (window.nativeOpenPlayer) return window.nativeOpenPlayer(opts);
  closePlayer(true);
  P.opts = opts; P.duration = 0; P.sel = {}; P.retries = 0; P.pendingSeek = null; clearTimeout(P.seekTimer);
  clearInterval(P.cacheTimer); $('plCache').innerHTML = '';
  if (!opts.live) P.cacheTimer = setInterval(drawCache, 2000);
  $('plAudioWrap').hidden = true; $('plSubWrap').hidden = true; $('plSubs').innerHTML = ''; $('plCenter').classList.remove('show');
  $('plTitle').textContent = opts.title; $('plSub').textContent = opts.sub || '';
  $('plTopTitle').textContent = opts.title; $('plTopSub').textContent = opts.sub || '';
  $('plMsg').textContent = ''; $('plEpg').innerHTML = ''; $('plNext').hidden = true;
  $('player').hidden = false; $('plPic').hidden = true;
  if (window.applyPic) applyPic();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  $('plBox').setAttribute('tabindex', '-1'); $('plBox').focus({ preventScroll: true });
  $('plVlc').onclick = () => { const t = opts.title; closePlayer(); playExternal(opts.url, t); };
  updateControls();
  const pr = opts.key && S.progress[opts.key];
  if (pr && pr.t > 20) {
    P.duration = pr.d || 0;
    over(`<b>شاهدت جزءاً من هذا من قبل</b><p>توقفت عند ${fmtTime(pr.t)}${pr.d ? ' من ' + fmtTime(pr.d) : ''}</p>
      <div class="row"><button class="btn primary" id="plResume">استكمال من ${fmtTime(pr.t)}</button><button class="btn" id="plRestart">من البداية</button></div>`);
    $('plResume').onclick = () => startPlayback(pr.t);
    $('plRestart').onclick = () => startPlayback(0);
    $('plResume').focus();
  } else startPlayback(0);
  if (opts.live && opts.streamId) loadEpg(opts.streamId);
}

async function startPlayback(t, quiet) {
  const v = V();
  P.starting = true; $('plMsg').textContent = '';
  clearInterval(P.subTimer); P.cues = []; P.cueFrom = 0; $('plSubs').innerHTML = '';
  over(`<div class="spinner"></div><p>${quiet ? 'جاري إعادة الاتصال...' : P.opts.live ? 'جاري فتح القناة...' : t > 0 ? 'جاري الانتقال إلى ' + fmtTime(t) + '...' : 'جاري تحضير الفيديو...'}</p>`);
  try { v.pause(); } catch (e) {}
  v.removeAttribute('src'); v.load();
  const opts = P.opts;
  try {
    const r = await x('watch', { url: opts.url, dl: opts.dl, t, live: !!opts.live, audio: P.sel.audio, sub: P.sel.sub,
      audioLang: S.prefs.audioLang || '', subLang: S.prefs.subOff ? '' : (S.prefs.subLang || '') });
    if (P.opts !== opts) return;                       // closed or replaced meanwhile
    P.sid = r.id;
    if (r.held) toast(r.held > 1 ? `أوقفنا ${r.held} تحميلات مؤقتاً لأن اشتراكك يسمح باتصال واحد. تكمل تلقائياً بعد إغلاق المشغّل.` : 'أوقفنا التحميل مؤقتاً لأن اشتراكك يسمح باتصال واحد. يكمل تلقائياً بعد إغلاق المشغّل.');
    P.base = opts.live ? 0 : t;
    if (r.duration && !opts.live) P.duration = r.duration;
    P.sel = { audio: r.audioIndex, sub: r.subIndex };
    fillTracks(r);
    v.src = '/x/watch/' + r.id;
    P.lastT = -1; P.stuckSince = Date.now(); P.okSince = Date.now();
    await v.play().catch(() => {});
    over('');
    if (r.subMode === 'text') { pullSubs(); P.subTimer = setInterval(pullSubs, 1500); }
    $('plMsg').textContent = r.local ? 'يعمل من الملف المحمّل على جهازك، بدون إنترنت.' : r.converted ? (r.gpu ? 'يحوّل التطبيق صيغة هذا الفيديو أثناء التشغيل باستخدام كرت الشاشة.' : 'يحوّل التطبيق صيغة هذا الفيديو أثناء التشغيل، لذلك قد يستهلك المعالج أكثر قليلاً.') : '';
  } catch (e) {
    if (P.opts !== opts) return;
    if (opts.live && quiet && P.retries < 6) { P.retries++; setTimeout(() => { if (P.opts === opts) startPlayback(0, true); }, 2500); return; }
    over(`<b>تعذر التشغيل</b><p>${esc(e.message)}</p><div class="row"><button class="btn primary" id="plRetry">حاول مرة ثانية</button><button class="btn" id="plVlc2">فتح في VLC</button></div>`);
    $('plRetry').onclick = () => { P.retries = 0; startPlayback(t); };
    $('plVlc2').onclick = () => $('plVlc').click();
  } finally { P.starting = false; updateControls(); }
}

async function drawCache() {
  if (!P.opts || P.opts.live) return;
  try {
    const c = await x('cache-status');
    if (!c || !c.size) return;
    $('plCache').innerHTML = c.ranges.map(([a, b]) => `<i style="left:${(a / c.size * 100).toFixed(2)}%;width:${((b - a) / c.size * 100).toFixed(2)}%"></i>`).join('');
  } catch (e) {}
}

function fillTracks(r) {
  const a = r.audio || [], sb = r.subs || [];
  $('plAudio').innerHTML = a.map((t, i) => `<option value="${i}">${esc(trackLabel(t, i))}</option>`).join('');
  $('plAudio').value = String(r.audioIndex || 0);
  $('plAudioWrap').hidden = !a.length;
  $('plAudio').disabled = a.length < 2;
  $('plAudio').title = a.length < 2 ? 'هذا الملف فيه مسار صوت واحد فقط' : 'اختر لغة الصوت';
  $('plSub2').innerHTML = '<option value="-1">بدون ترجمة</option>' + sb.map((t, i) => `<option value="${i}">${esc(trackLabel(t, i))}${t.image ? ' (صورة)' : ''}</option>`).join('');
  $('plSub2').value = String(r.subIndex != null ? r.subIndex : -1);
  if (!sb.length) $('plSub2').innerHTML = '<option>لا توجد ترجمة منفصلة في هذا الملف</option>';
  $('plSub2').disabled = !sb.length;
  $('plSub2').title = sb.length ? 'اختر الترجمة' : 'إن ظهرت ترجمة على الشاشة فهي مدمجة في الصورة نفسها ولا يمكن إخفاؤها';
  $('plSubWrap').hidden = !!(P.opts && P.opts.live);
  P.tracks = { audio: a, subs: sb };
}

async function pullSubs() {
  const sid = P.sid;
  try {
    const r = await x(`watch/${sid}/subs?from=${P.cueFrom}`);
    if (sid !== P.sid) return;
    P.cues.push(...r.cues); P.cueFrom = r.next;
    if (r.gone) clearInterval(P.subTimer);
  } catch (e) {}
}
function drawSub() {
  const t = V().currentTime;
  const c = P.cues.find(q => t >= q.start && t <= q.end);
  const html = c ? `<span>${esc(c.text)}</span>` : '';
  if ($('plSubs').innerHTML !== html) $('plSubs').innerHTML = html;
}

function seekTo(target) {
  if (!P.opts || P.opts.live) return;
  target = Math.max(0, P.duration ? Math.min(target, P.duration - 3) : target);
  const v = V(), local = target - P.base;
  // this stream can only jump directly backward inside what the player already holds (or inside a range the browser marks seekable)
  const inRanges = (rs) => { for (let i = 0; i < rs.length; i++) if (local >= rs.start(i) && local <= rs.end(i)) return true; return false; };
  if (local >= 0 && ((local <= v.currentTime && inRanges(v.buffered)) || inRanges(v.seekable))) {
    P.pendingSeek = null; clearTimeout(P.seekTimer);
    v.currentTime = local; updateControls();
    // safety net: if the jump did not land, reopen from the target point
    clearTimeout(P.landTimer);
    P.landTimer = setTimeout(() => { if (P.opts && (v.seeking || Math.abs(v.currentTime - local) > 1.5)) startPlayback(target); }, 1500);
    return;
  }
  // outside what the player holds: wait until the user stops pressing, then jump once
  P.pendingSeek = target; updateControls();
  clearTimeout(P.seekTimer);
  P.seekTimer = setTimeout(() => { const t = P.pendingSeek; P.pendingSeek = null; if (t != null && P.opts) startPlayback(t); }, 650);
}
const seekBase = () => P.pendingSeek != null ? P.pendingSeek : pos();

function closePlayer(silent) {
  if (P.opts && !P.opts.live && P.opts.key && V().getAttribute('src') && pos() > 5) saveProgress(P.opts.key, pos(), P.duration);
  const onClose = P.opts && P.opts.onClose;
  clearTimeout(P.landTimer);
  P.opts = null; clearInterval(P.epgTimer); clearInterval(P.subTimer); clearInterval(P.cacheTimer); clearTimeout(P.seekTimer); P.pendingSeek = null; P.sid = null; $('plSubs').innerHTML = '';
  const v = V();
  if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
  $('player').classList.remove('pip');
  try { v.pause(); } catch (e) {} v.removeAttribute('src'); v.load();
  over(''); $('player').hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  x('watch-stop', {}).catch(() => {});
  if (!silent && onClose) onClose();
}

async function loadEpg(streamId) {
  const draw = async () => {
    try {
      const epg = await x('api?action=get_short_epg&limit=4&stream_id=' + encodeURIComponent(streamId));
      const dec = s2 => { try { return decodeURIComponent(escape(atob(s2 || ''))); } catch (er) { return s2 || ''; } };
      const list = (epg.epg_listings || []).map(e => ({ title: dec(e.title), start: Number(e.start_timestamp) * 1000, end: Number(e.stop_timestamp) * 1000 })).filter(e => e.title);
      const tf = ms => new Date(ms).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });
      const now = Date.now();
      $('plEpg').innerHTML = list.map(e => { const on = e.start <= now && now < e.end; return `<div class="${on ? 'now' : ''}"><span>${on ? 'الآن' : esc(tf(e.start))}</span>${esc(e.title)}</div>`; }).join('');
    } catch (e) { /* this channel has no guide */ }
  };
  draw(); P.epgTimer = setInterval(draw, 120000);
}

function liveOpts(it) {
  const cat = (S.libs.live && S.libs.live.cats[it.category_id]) || '';
  return { title: it.name, sub: [it.num ? 'القناة ' + it.num : '', cat || 'بث مباشر'].filter(Boolean).join('، '), url: liveUrl(it), live: true, streamId: it.stream_id };
}
function openLive(it, list) {
  P.zap = list && list.length ? { list: list.slice(), idx: Math.max(0, list.indexOf(it)) } : null;
  openPlayer(liveOpts(it));
}
// change channel without closing the player (keeps full screen)
function zap(step) {
  const z = P.zap; if (!z || !P.opts || !P.opts.live) return;
  z.idx = (z.idx + step + z.list.length) % z.list.length;
  const it = z.list[z.idx], o = liveOpts(it);
  clearInterval(P.epgTimer); $('plEpg').innerHTML = '';
  P.opts = o; P.retries = 0; P.sel = {};
  $('plTitle').textContent = o.title; $('plSub').textContent = o.sub; $('plTopTitle').textContent = o.title; $('plTopSub').textContent = o.sub;
  $('plVlc').onclick = () => { closePlayer(); playExternal(o.url, o.title); };
  const n = epgNow(it.stream_id);
  osd(`<b>${it.num ? `<span>${esc(it.num)}</span>` : ''}${esc(it.name)}</b>${n ? `<small>الآن: ${esc(n.cur.title)}</small>` : ''}`);
  clearTimeout(P.zapT);
  P.zapT = setTimeout(() => { if (P.opts === o) { startPlayback(0); loadEpg(it.stream_id); } }, 350);   // fast presses skip channels without opening each one
}
function osd(html) {
  const el = $('plOsd'); el.innerHTML = html; el.classList.add('show');
  clearTimeout(P.osdT); P.osdT = setTimeout(() => el.classList.remove('show'), 2600);
}

// player controls
(function wirePlayer() {
  const v = V();
  $('plPlay').onclick = () => { if (P.starting) return; if (v.paused) { v.play(); if (P.opts && !P.opts.live) centerSign(false); } else { v.pause(); if (P.opts && !P.opts.live) centerSign(true); } };
  $('plBack10').onclick = () => seekTo(seekBase() - 10);
  $('plFwd10').onclick = () => seekTo(seekBase() + 10);
  $('plSeek').onchange = () => { if (P.duration) seekTo($('plSeek').value / 1000 * P.duration); };
  $('plSeek').oninput = () => { $('plSeek').style.setProperty('--p', ($('plSeek').value / 10) + '%'); if (P.duration) $('plTime').textContent = `${fmtTime($('plSeek').value / 1000 * P.duration)} / ${fmtTime(P.duration)}`; };
  $('plMute').onclick = () => { v.muted = !v.muted; updateControls(); };
  $('plVol').oninput = () => { v.volume = $('plVol').value / 100; v.muted = v.volume === 0; updateControls(); };
  $('plFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('plBox').requestFullscreen().catch(() => {});
  $('plExitFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); };
  $('plCloseTop').onclick = () => closePlayer();
  // picture: brightness / contrast / colour, applied instantly on the picture and remembered
  const pic = () => S.prefs.pic || { b: 100, c: 100, s: 100 };
  const applyPic = () => {
    const p2 = pic();
    v.style.filter = p2.b === 100 && p2.c === 100 && p2.s === 100 ? '' : `brightness(${p2.b / 100}) contrast(${p2.c / 100}) saturate(${p2.s / 100})`;
    $('ppBright').value = p2.b; $('ppContrast').value = p2.c; $('ppSat').value = p2.s;
    $('ppBrightV').textContent = p2.b + '%'; $('ppContrastV').textContent = p2.c + '%'; $('ppSatV').textContent = p2.s + '%';
    $('plPicBtn').classList.toggle('on', !!v.style.filter);
  };
  let picSave;
  const setPic = (patch, quiet) => { S.prefs.pic = Object.assign({}, pic(), patch); applyPic(); clearTimeout(picSave); picSave = setTimeout(() => saveStore('prefs', S.prefs), 600); };
  window.applyPic = applyPic; window.setPic = setPic; window.picPrefs = pic;
  $('plPicBtn').onclick = e => { e.stopPropagation(); const open = $('plPic').hidden; $('plPic').hidden = !open; $('plPicBtn').setAttribute('aria-expanded', open); };
  $('ppBright').oninput = () => setPic({ b: Number($('ppBright').value) });
  $('ppContrast').oninput = () => setPic({ c: Number($('ppContrast').value) });
  $('ppSat').oninput = () => setPic({ s: Number($('ppSat').value) });
  $('ppReset').onclick = () => setPic({ b: 100, c: 100, s: 100 });
  $('plPic').addEventListener('click', e => { const b = e.target.closest('[data-pp]'); if (!b) return; const [b1, c1, s1] = b.dataset.pp.split(',').map(Number); setPic({ b: b1, c: c1, s: s1 }); });
  document.addEventListener('mousedown', e => { if (!$('plPic').hidden && !$('plPic').contains(e.target) && !e.target.closest('#plPicBtn')) { $('plPic').hidden = true; $('plPicBtn').setAttribute('aria-expanded', false); } });
  $('plChPrev').onclick = () => zap(-1);
  $('plChNext').onclick = () => zap(1);
  // floating mini player: the video keeps playing in a small window above everything while the app is browsed
  $('plPip').onclick = async () => {
    try {
      if (document.pictureInPictureElement) return document.exitPictureInPicture();
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      await v.requestPictureInPicture();
      $('player').classList.add('pip');
    } catch (e) { toast('المشغّل العائم غير متاح لهذا الفيديو الآن.'); }
  };
  v.addEventListener('leavepictureinpicture', () => {
    $('player').classList.remove('pip');
    if (!P.opts) return;
    if (v.paused) closePlayer();            // the mini window was closed
    else $('plBox').focus({ preventScroll: true });   // «back to tab»: the full player returns
  });
  // hide the bars when the mouse rests (full screen only), show them again on any movement
  let idleT;
  const wake = () => { $('plBox').classList.remove('idle'); clearTimeout(idleT);
    idleT = setTimeout(() => { if (document.fullscreenElement && !v.paused && !$('plOver').innerHTML && !$('plBox').matches(':focus-within select') && $('plPic').hidden) $('plBox').classList.add('idle'); }, 3000); };
  ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach(ev => $('plBox').addEventListener(ev, wake));
  document.addEventListener('fullscreenchange', () => { P.fsChangedAt = Date.now(); $('plFull').setAttribute('aria-label', document.fullscreenElement ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'); wake(); });
  v.addEventListener('pause', wake);
  $('plStage').ondblclick = () => $('plFull').click();
  // click on the picture: films/episodes pause and resume with a big centre sign; live channels keep playing
  let centerT;
  const centerSign = (paused) => {
    const c = $('plCenter'); clearTimeout(centerT);
    c.innerHTML = paused ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
    c.classList.add('show');
    if (!paused) centerT = setTimeout(() => c.classList.remove('show'), 700);   // the pause sign stays while paused
  };
  $('plStage').onclick = e => {
    if (e.target !== v || P.starting || !P.opts) return;
    if (P.opts.live) return;                       // live: a click only shows the controls (handled by the wake-up listener)
    if (v.paused) { v.play(); centerSign(false); } else { v.pause(); centerSign(true); }
  };
  v.addEventListener('play', () => { const c = $('plCenter'); if (c.innerHTML.includes('M7 5h4')) c.classList.remove('show'); });   // resumed some other way: drop the pause sign
  $('plNext').onclick = () => { const n = P.opts && P.opts.next; if (n) { closePlayer(true); n.run(); } };
  ['play', 'pause', 'timeupdate', 'volumechange'].forEach(ev => v.addEventListener(ev, updateControls));
  v.addEventListener('timeupdate', drawSub);
  $('plAudio').onchange = () => {
    const i = Number($('plAudio').value), t = P.tracks.audio[i];
    S.prefs.audioLang = (t && t.lang) || ''; saveStore('prefs', S.prefs);
    P.sel.audio = i; startPlayback(P.opts.live ? 0 : pos());
  };
  $('plSub2').onchange = () => {
    const i = Number($('plSub2').value), t = P.tracks.subs[i];
    if (i < 0) { S.prefs.subOff = true; } else { S.prefs.subOff = false; S.prefs.subLang = (t && t.lang) || ''; }
    saveStore('prefs', S.prefs);
    P.sel.sub = i; startPlayback(P.opts.live ? 0 : pos());
  };
  // watchdog: a frozen or dropped stream reconnects by itself
  setInterval(() => {
    const o = P.opts;
    if (!o || P.starting || $('player').hidden || v.paused || !v.getAttribute('src') || $('plOver').innerHTML) return;
    if (v.currentTime !== P.lastT) { P.lastT = v.currentTime; P.stuckSince = Date.now(); if (Date.now() - P.okSince > 30000) P.retries = 0; return; }
    if (Date.now() - P.stuckSince > (o.live ? 10000 : 20000)) {
      P.okSince = Date.now();
      if (P.retries >= 6) return;
      P.retries++;
      startPlayback(o.live ? 0 : pos(), true);
    }
  }, 2000);
  v.addEventListener('timeupdate', () => {
    const o = P.opts; if (!o || o.live) return;
    if (P.duration && pos() >= P.duration * watchedPct() && o.onDone && !o._done) { o._done = true; o.onDone(); }
    if (P.duration && pos() > P.duration * 0.92 && o.next) $('plNext').hidden = false;      // the next-episode button shows during the end credits
    if (!P.saveTimer) P.saveTimer = setTimeout(() => { P.saveTimer = null; if (P.opts === o && pos() > 5) saveProgress(o.key, pos(), P.duration); }, 5000);
  });
  v.addEventListener('ended', () => {
    const o = P.opts; if (!o) return;
    if (o.live) { if (P.retries < 6) { P.retries++; startPlayback(0, true); } return; }
    if (P.duration && pos() < P.duration - 20 && P.retries < 6) { P.retries++; startPlayback(pos(), true); return; }   // connection dropped mid-film
    saveProgress(o.key, P.duration || pos(), P.duration || pos());
    if (o.onDone && !o._done) { o._done = true; o.onDone(); }
    if (o.next) { $('plNext').hidden = false; over(`<b>انتهت الحلقة</b><div class="row"><button class="btn primary" id="plNext2">${o.next.label}</button></div>`); $('plNext2').onclick = () => $('plNext').click(); }
  });
  v.addEventListener('error', () => {
    if (P.opts && !P.starting && v.getAttribute('src') && P.retries < 6) { P.retries++; startPlayback(P.opts.live ? 0 : pos(), true); return; }
    if (P.opts && !P.starting && v.getAttribute('src')) over(`<b>توقف التشغيل</b><p>انقطع الاتصال بالسيرفر.</p><div class="row"><button class="btn primary" id="plRetry">حاول مرة ثانية</button></div>`), $('plRetry') && ($('plRetry').onclick = () => startPlayback(P.opts.live ? 0 : pos())); });
  document.addEventListener('keydown', e => {
    if ($('player').hidden || $('player').classList.contains('pip')) return;
    if (e.target.matches('select') && $('plBox').contains(e.target)) return;      // choosing a track with the keyboard
    if (e.target.matches('input[type=range]')) e.preventDefault();               // the bar itself must not move by 1 step
    if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const nb = Math.max(50, Math.min(200, picPrefs().b + (e.key === 'ArrowUp' ? 10 : -10)));
      setPic({ b: nb }); osd(`<b>السطوع ${nb}%</b>`); return;
    }
    if (e.key === 'Escape' && !$('plPic').hidden) { $('plPic').hidden = true; return; }
    if (e.key === ' ') { e.preventDefault(); $('plPlay').click(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(seekBase() + 5); }  // controls run left to right: right = forward
    else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(seekBase() - 5); }
    else if (P.opts && P.opts.live && P.zap && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) { e.preventDefault(); zap(e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 1); }
    else if (e.key === '+' || e.key === '=') { v.volume = Math.min(1, v.volume + 0.1); v.muted = false; $('plVol').value = Math.round(v.volume * 100); }
    else if (e.key === '-') { v.volume = Math.max(0, v.volume - 0.1); $('plVol').value = Math.round(v.volume * 100); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); v.muted = false; $('plVol').value = Math.round(v.volume * 100); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); $('plVol').value = Math.round(v.volume * 100); }
    else if (e.key === 'f' || e.key === 'F') $('plFull').click();
    else if (e.key === 'Escape' && !document.fullscreenElement && Date.now() - (P.fsChangedAt || 0) > 400) closePlayer();   // Esc in full screen only leaves full screen
  });
})();

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast(msg);
}

/* ---------------- downloads page ---------------- */
let dlTimer = null;
async function renderDownloads() {
  clearTimeout(dlTimer);
  if (S.view !== 'downloads') return;
  if (!$('dls')) {
    $('view').innerHTML = `<div class="wrap"><div class="banner"></div>
      <div class="head"><div><h1>التحميلات</h1><p id="dlDir"></p></div>
        <div class="row"><button class="btn" id="btnDlPick">تغيير المجلد...</button><button class="btn" id="btnDlFolder">فتح مجلد التحميلات</button><button class="btn ghost" id="btnDlClear">${window.SENET_ANDROID ? 'مسح الفاشلة من القائمة' : 'مسح المكتمل من القائمة'}</button></div></div>
      <p class="dlnote" id="dlNote" hidden></p>
      <div class="dls" id="dls"></div></div>`;
    $('btnDlFolder').onclick = () => x('dl/folder', {}).catch(e => banner(e.message));
    $('btnDlPick').onclick = async () => { try { const r = await x('dl/pick', {}); if (!r.canceled) { S.settings = r.settings; toast('سيُحفظ التحميل الجديد في: ' + r.dir); renderDownloads(); } } catch (e) { banner(e.message); } };
    $('btnDlClear').onclick = () => x('dl/clear', {}).then(renderDownloads);
  }
  let data;
  try { data = await x('dl'); } catch (e) { return banner(e.message); }
  if (S.view !== 'downloads' || !$('dls')) return;
  $('dlDir').textContent = 'تُحفظ في: ' + data.dir;
  S.dlItems = data.items;
  const win = await x('dl/window').catch(() => ({ open: true }));
  const sch = win.schedule || {}, hh = h => String(h).padStart(2, '0') + ':00';
  const note = [sch.on ? (win.open ? `موعد التحميل مفتوح الآن (من ${hh(sch.from)} إلى ${hh(sch.to)}).` : `التحميل مجدول من ${hh(sch.from)} إلى ${hh(sch.to)}. ما ينتظر سيبدأ في موعده، أو اضغط «ابدأ الآن».`) : '',
    Number(win.limit) ? `السرعة محددة بـ ${win.limit >= 1024 ? win.limit / 1024 + ' ميغابايت' : win.limit + ' كيلوبايت'}/ث.` : ''].filter(Boolean).join(' ');
  if ($('dlNote')) { $('dlNote').textContent = note; $('dlNote').hidden = !note; }
  const label = { queued: 'في الانتظار', downloading: 'جاري التحميل', paused: 'متوقف مؤقتاً', done: 'اكتمل', retrying: 'انقطع، يحاول من جديد', error: 'فشل' };
  const rank = { downloading: 0, retrying: 1, queued: 2, paused: 3, error: 4, done: 5 };
  const items = data.items.slice().sort((a, b) => (rank[a.status] - rank[b.status]) ||
    (a.status === 'done' ? (b.finishedAt || 0) - (a.finishedAt || 0) : a.addedAt - b.addedAt));
  $('dls').innerHTML = items.length ? items.map(d => {
    const pct = d.size ? Math.min(100, d.done / d.size * 100) : (d.status === 'done' ? 100 : 0);
    const left = d.speed && d.size ? Math.round((d.size - d.done) / d.speed / 60) : 0;
    return `<div class="dl ${d.status}">
      <div><div class="name" title="${esc(d.name)}">${esc(d.name)}</div><div class="folder">${esc(d.folder)}</div></div>
      <div class="acts">
        ${d.status === 'done' ? `<button class="btn sm primary" data-dlplay="${d.id}">${ICON.play.replace('<svg', '<svg width="14" height="14"')}تشغيل</button>` : ''}
        ${d.status === 'queued' && !win.open && !d.now ? `<button class="btn sm primary" data-dl="${d.id}" data-act="now">ابدأ الآن</button>` : ''}
        ${['downloading', 'queued', 'retrying'].includes(d.status) ? `<button class="btn sm" data-dl="${d.id}" data-act="pause">إيقاف مؤقت</button>` : ''}
        ${['paused', 'error'].includes(d.status) ? `<button class="btn sm primary" data-dl="${d.id}" data-act="resume">استكمال</button>` : ''}
        ${d.status === 'done' ? `<button class="btn sm" data-dl="${d.id}" data-act="open">إظهار الملف</button>` : ''}
        <button class="btn sm ghost danger" data-dl="${d.id}" data-act="remove">${d.status === 'done' ? (window.SENET_ANDROID ? 'حذف' : 'إزالة من القائمة') : 'إلغاء'}</button>
      </div>
      <div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="stat"><span>${d.held ? 'متوقف مؤقتاً أثناء المشاهدة' : d.status === 'queued' && !win.open && !d.now ? 'ينتظر موعد التحميل' : label[d.status] || d.status}${d.error && d.status !== 'done' ? ` <span class="err">${esc(d.error)}</span>` : ''}</span>
        <span>${d.size ? `${fmtSize(d.done)} من ${fmtSize(d.size)} (${pct.toFixed(0)}%)` : fmtSize(d.done)}${d.speed ? ` — ${fmtSize(d.speed)}/ث` : ''}${left ? ` — باقي ${left < 1 ? 'أقل من دقيقة' : left + ' دقيقة'}` : ''}</span></div>
    </div>`;
  }).join('') : `<div class="empty">${ICON.down.replace('<svg', '<svg width="52" height="52" style="fill:none;stroke:#5c5850;stroke-width:1.4"')}
    <h2>لا توجد تحميلات</h2><p>اضغط «تحميل» على أي فيلم أو حلقة، أو «تحميل الموسم كاملاً»، وستظهر هنا مع التقدم والسرعة.</p></div>`;
  clearTimeout(dlTimer);
  if (S.view === 'downloads') dlTimer = setTimeout(renderDownloads, 1000);
}

/* ---------------- settings page ---------------- */
async function drawLockSettings(open) {
  const el = $('lockBody'); if (!el) return;
  const l = lockCfg();
  if (l && !S.unlocked) {
    el.innerHTML = `<div class="row"><span class="hint">القفل مفعّل. افتحه بالرقم السري لتغيير الأقسام.</span><button class="btn" id="lkOpen">${ICON.lock}فتح بالرقم السري</button></div>`;
    $('lkOpen').onclick = async () => { if (await unlock()) drawLockSettings(true); };
    return;
  }
  if (!l && !open) {
    el.innerHTML = `<button class="btn" id="lkStart">${ICON.lock}تفعيل القفل</button>`;
    $('lkStart').onclick = () => drawLockSettings(true);
    return;
  }
  for (const k of ['movies', 'series', 'live']) await getLib(k).catch(() => {});
  const sel = (l && l.cats) || { movies: [], series: [], live: [] };
  const sec = (kind, title) => { const lib = S.libs[kind]; if (!lib) return '';
    const n = (sel[kind] || []).length;
    return `<details class="lk-sec"><summary>${title}<span>${n ? `${n} مقفل` : 'لا شيء مقفل'}</span></summary>
      <input type="search" class="lk-find" placeholder="ابحث عن قسم" data-kind="${kind}">
      <div class="lk-list">${Object.entries(lib.cats).map(([id, nm]) => `<label><input type="checkbox" data-lk="${kind}" value="${esc(id)}" ${(sel[kind] || []).includes(String(id)) ? 'checked' : ''}><span>${esc(nm)}</span></label>`).join('')}</div></details>`; };
  el.innerHTML = `<div class="form">
      <label class="field">${l ? 'رقم سري جديد (اتركه فارغاً لعدم التغيير)' : 'الرقم السري'}<input type="password" inputmode="numeric" id="lkPin" maxlength="12" autocomplete="off" placeholder="4 أرقام أو أكثر"></label>
      <label class="field">تأكيد الرقم السري<input type="password" inputmode="numeric" id="lkPin2" maxlength="12" autocomplete="off"></label></div>
    <p class="hint" style="margin:14px 0 8px">الأقسام المقفلة:</p>
    ${sec('movies', 'أقسام الأفلام')}${sec('series', 'أقسام المسلسلات')}${sec('live', 'أقسام القنوات')}
    <div class="row" style="margin-top:14px"><button class="btn primary" id="lkSave">${l ? 'حفظ التغييرات' : 'تفعيل القفل'}</button>
      ${l ? '<button class="btn ghost danger" id="lkOff">إلغاء القفل نهائياً</button>' : ''}</div>`;
  el.querySelectorAll('.lk-find').forEach(f => f.oninput = () => { const w = normalize(f.value);
    f.nextElementSibling.querySelectorAll('label').forEach(lb => lb.hidden = w && !normalize(lb.textContent).includes(w)); });
  $('lkSave').onclick = async () => {
    const p1 = $('lkPin').value.trim(), p2 = $('lkPin2').value.trim();
    if ((p1 || !l) && (p1.length < 4 || !/^\d+$/.test(p1))) return toast('اكتب رقماً سرياً من 4 أرقام أو أكثر.');
    if (p1 !== p2) return toast('الرقمان غير متطابقين.');
    const cats = { movies: [], series: [], live: [] };
    el.querySelectorAll('[data-lk]:checked').forEach(c => cats[c.dataset.lk].push(String(c.value)));
    if (!cats.movies.length && !cats.series.length && !cats.live.length) return toast('اختر قسماً واحداً على الأقل لقفله.');
    S.prefs.lock = { pin: p1 ? await pinHash(p1) : l.pin, cats };
    saveStore('prefs', S.prefs); S.unlocked = false; drawLock();
    toast('تم حفظ القفل. الأقسام المختارة مخفية الآن.'); renderSettings();
  };
  if ($('lkOff')) $('lkOff').onclick = () => { if (!confirm('إلغاء قفل الأقسام نهائياً؟')) return; delete S.prefs.lock; saveStore('prefs', S.prefs); S.unlocked = false; drawLock(); toast('تم إلغاء القفل.'); renderSettings(); };
}

/* ----- notifications inside the app ----- */
S.notes = { items: [], unread: 0 };
async function loadNotes() {
  try { S.notes = await x('notes'); } catch (e) { return; }
  const c = $('cNotes'); c.textContent = S.notes.unread ? (S.notes.unread > 99 ? '99+' : S.notes.unread) : '';
  if ($('notesPanel')) drawNotes();
}
setInterval(loadNotes, 20000);
const NOTE_IC = { episode: ICON.bell, download: ICON.down, error: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>', library: ICON.film };
function dayLabel(t) {
  const d = new Date(t), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'اليوم';
  if (d.toDateString() === y.toDateString()) return 'أمس';
  return d.toLocaleDateString('ar', { day: 'numeric', month: 'long' });
}
function drawNotes() {
  const el = $('notesList'); if (!el) return;
  const items = S.notes.items;
  if (!items.length) { el.innerHTML = `<div class="nt-empty">${ICON.bell}<b>لا توجد إشعارات</b><span>هنا تجد الحلقات الجديدة، والتحميلات المكتملة، وكل جديد في مكتبتك.</span></div>`; return; }
  let last = '';
  el.innerHTML = items.map(n => {
    const day = dayLabel(n.at), head = day !== last ? `<h4>${day}</h4>` : ''; last = day;
    return `${head}<button class="nt ${n.kind}${n.seen ? '' : ' unread'}" data-note="${esc(n.id)}">
      <span class="nt-ic">${NOTE_IC[n.kind] || ICON.bell}</span>
      <span class="nt-t"><b>${esc(n.title)}</b><span>${esc(n.body || '')}</span><small>${esc(ago(n.at))}</small></span>
      <span class="nt-x" data-noterm="${esc(n.id)}" title="حذف" role="button" aria-label="حذف">✕</span></button>`;
  }).join('');
}
function toggleNotes(force) {
  const open = $('notesPanel');
  if (open && force !== true) { open.remove(); return; }
  if (open) return;
  const p = document.createElement('div');
  p.id = 'notesPanel'; p.className = 'notes-panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'الإشعارات');
  p.innerHTML = `<div class="nt-head"><h3>الإشعارات</h3><div class="row"><button class="linkbtn" id="ntRead">تعليم الكل كمقروء</button><button class="linkbtn" id="ntClear">مسح الكل</button></div></div><div class="nt-list" id="notesList"></div>`;
  document.body.appendChild(p);
  drawNotes();
  $('ntRead').onclick = async () => { await x('notes', { op: 'read' }); loadNotes(); };
  $('ntClear').onclick = async () => { await x('notes', { op: 'clear' }); loadNotes(); };
  p.onclick = async e => {
    const rm = e.target.closest('[data-noterm]');
    if (rm) { e.stopPropagation(); await x('notes', { op: 'remove', id: rm.dataset.noterm }); return loadNotes(); }
    const b = e.target.closest('[data-note]'); if (!b) return;
    const n = S.notes.items.find(z => z.id === b.dataset.note); if (!n) return;
    x('notes', { op: 'readone', id: n.id }).then(loadNotes);
    p.remove();
    if (n.seriesId) { S.backTo = () => go('follows'); openSeries(n.seriesId, n.season); }
    else if (n.page) go(n.page);
  };
}
document.addEventListener('mousedown', e => { const p = $('notesPanel'); if (p && !p.contains(e.target) && !e.target.closest('#btnNotes')) p.remove(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('notesPanel')) $('notesPanel').remove(); });

/* ----- search everything: Ctrl+K ----- */
async function openSearch() {
  if ($('gsearch')) return $('gsIn').focus();
  const box = document.createElement('div');
  box.className = 'picker gsearch'; box.id = 'gsearch';
  box.innerHTML = `<div class="gs-box" role="dialog" aria-label="بحث شامل">
    <label class="gs-in">${ICON.search}<input id="gsIn" type="search" placeholder="ابحث في الأفلام والمسلسلات والقنوات" autocomplete="off"><kbd>Esc</kbd></label>
    <div class="gs-res" id="gsRes"><p class="gs-hint">اكتب اسم فيلم أو مسلسل أو قناة. تنقّل بالأسهم واضغط Enter للفتح.</p></div></div>`;
  document.body.appendChild(box);
  const close = () => { box.remove(); };
  box.onclick = e => { if (e.target === box) close(); };
  const inp = $('gsIn'); inp.focus();
  for (const k of ['movies', 'series', 'live']) getLib(k).catch(() => {});
  let sel = 0, results = [];
  const draw = () => {
    const words = normalize(inp.value).split(' ').filter(Boolean);
    if (!words.length) { results = []; $('gsRes').innerHTML = '<p class="gs-hint">اكتب اسم فيلم أو مسلسل أو قناة. تنقّل بالأسهم واضغط Enter للفتح.</p>'; return; }
    const groups = [['series', 'مسلسلات'], ['movies', 'أفلام'], ['live', 'قنوات']].map(([k, t]) => {
      const lib = S.libs[k]; if (!lib) return null;
      const hits = []; for (const it of lib.items) { if (words.every(w => it._n.includes(w)) && !itemLocked(k, it)) { hits.push(it); if (hits.length >= 6) break; } }
      return hits.length ? { k, t, hits } : null;
    }).filter(Boolean);
    results = groups.flatMap(g => g.hits.map(it => ({ k: g.k, it })));
    sel = Math.min(sel, Math.max(0, results.length - 1));
    let i = -1;
    $('gsRes').innerHTML = results.length ? groups.map(g => `<div class="gs-group"><h4>${g.t}</h4>${g.hits.map(it => { i++;
      const img = it.cover || it.stream_icon, cat = (S.libs[g.k].cats || {})[it.category_id] || '';
      return `<button class="gs-item${i === sel ? ' on' : ''}" data-gi="${i}"><span class="gs-img ${g.k}">${img ? `<img src="${esc(imgUrl(img))}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
        <span class="gs-t"><b>${esc(it.name)}</b><small>${esc([cat, yearOf(it)].filter(Boolean).join('، '))}</small></span><span class="gs-k">${g.k === 'live' ? 'مشاهدة' : 'فتح'}</span></button>`; }).join('')}</div>`).join('')
      : '<p class="gs-hint">لا توجد نتائج.</p>';
    const on = $('gsRes').querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const pick = i => {
    const r = results[i]; if (!r) return;
    close();
    S.backTo = S.backTo || (() => go(S.view || 'new'));
    if (r.k === 'series') openSeries(r.it.series_id);
    else if (r.k === 'movies') openMovie(r.it);
    else openLive(r.it, S.libs.live.items.filter(z => String(z.category_id) === String(r.it.category_id)));
  };
  let deb;
  inp.oninput = () => { clearTimeout(deb); sel = 0; deb = setTimeout(draw, 90); };
  box.onkeydown = e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
  };
  $('gsRes').onclick = e => { const b = e.target.closest('[data-gi]'); if (b) pick(Number(b.dataset.gi)); };
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
    if (!$('player').hidden && !$('player').classList.contains('pip')) return;
    e.preventDefault(); openSearch();
  }
});

const hourOpts = sel => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(sel) === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
function renderSettings(editId) {
  const st = S.settings;
  const edit = editId === 'new' ? {} : st.subs.find(s => s.id === editId);
  $('view').innerHTML = `<div class="wrap settings"><div class="banner"></div>
    <div class="head"><div><h1>الإعدادات</h1></div></div>

    <section class="panel">
      <h2>الاشتراكات</h2><p>يمكنك حفظ أكثر من اشتراك والتبديل بينها. البيانات تُحفظ على جهازك فقط.</p>
      <div class="subs">${st.subs.map(s => `<div class="subrow">
        <div><b>${esc(s.name)}${s.id === st.activeSub ? '<span class="tag">المستخدم الآن</span>' : ''}</b><small>${esc(s.server)}${s.dlserver ? ' ← ' + esc(s.dlserver) : ''}</small></div>
        <div class="row">${s.id !== st.activeSub ? `<button class="btn sm primary" data-subuse="${s.id}">استخدام</button>` : ''}
          <button class="btn sm" data-subedit="${s.id}">تعديل</button><button class="btn sm ghost danger" data-subdel="${s.id}">حذف</button></div>
      </div>`).join('')}</div>
      ${edit ? `<form class="form" id="subForm">
        <label class="field full">اسم الاشتراك<input name="name" value="${esc(edit.name || '')}" placeholder="مثل: الاشتراك الرئيسي"></label>
        <label class="field full">السيرفر<input name="server" dir="ltr" value="${esc(edit.server || '')}" placeholder="http://example.com:8080" required></label>
        <label class="field">اسم المستخدم<input name="username" dir="ltr" value="${esc(edit.username || '')}" required autocomplete="off"></label>
        <label class="field">كلمة المرور<input name="password" dir="ltr" type="password" value="${esc(edit.password || '')}" required autocomplete="off"></label>
        <label class="field full">عنوان التحميل (اختياري)<input name="dlserver" dir="ltr" value="${esc(edit.dlserver || '')}" placeholder="http://example.xyz:8080"><small>مثل اشتراكك الذي يجلب القوائم من عنوان ويحمّل من عنوان آخر.</small></label>
        <div class="row full"><button class="btn primary" type="submit">${edit.id ? 'حفظ التعديل' : 'إضافة الاشتراك'}</button>
          ${st.subs.length ? '<button class="btn ghost" type="button" id="subCancel">إلغاء</button>' : ''}<span class="hint" id="subMsg"></span></div>
      </form>` : '<button class="btn" data-subedit="new">إضافة اشتراك</button>'}
    </section>

    <section class="panel">
      <h2>تحديث المكتبة</h2><p>المكتبة تُحفظ على جهازك فتفتح فوراً، ويتم تحديثها في الخلفية حسب اختيارك. الجديد يظهر بعلامة «جديد».</p>
      <div class="choice">
        ${[['30m', 'كل نصف ساعة', 'مناسب لمعرفة الجديد أولاً بأول'], ['daily', 'مرة يومياً', 'أخف على الإنترنت'], ['off', 'يدوياً فقط', 'تحدّث المكتبة بنفسك من زر «تحديث الآن»']]
          .map(([v, t, d]) => `<label><input type="radio" name="refresh" value="${v}" ${st.refresh === v ? 'checked' : ''}><div><b>${t}</b><span>${d}</span></div></label>`).join('')}
      </div>
    </section>

    <section class="panel">
      <h2>التحميل</h2><p>كل تحميل يستخدم اتصالاً من اشتراكك، فإذا كان اشتراكك يسمح باتصال واحد اترك العدد على 1.</p>
      <div class="form">
        <div class="field full">مجلد التحميلات
          <div class="dirpick"><input id="setDir" dir="ltr" value="${esc(st.downloadDir)}" aria-label="مجلد التحميلات">
            <button class="btn" type="button" id="btnPickDir"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>اختيار مجلد...</button>
            <button class="btn ghost" type="button" id="btnOpenDir">فتح</button></div>
          <small>الملفات الجديدة تُحفظ هنا. ما تحمّل من قبل يبقى في مكانه.</small></div>
        <label class="field">عدد التحميلات في نفس الوقت<select id="setPar">${[1, 2, 3].map(n => `<option ${Number(st.maxParallel) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="field full">حد السرعة
          <div class="limit">
            <label class="switch"><input type="checkbox" id="limOn" ${Number(st.dlLimit) ? 'checked' : ''}><i></i><span>تحديد سرعة التحميل</span></label>
            <span class="limbox" id="limBox" ${Number(st.dlLimit) ? '' : 'hidden'}>
              <input type="number" id="limVal" min="0.1" step="any" inputmode="decimal" value="${Number(st.dlLimit) ? (Number(st.dlLimit) >= 1024 ? +(st.dlLimit / 1024).toFixed(2) : st.dlLimit) : 5}" aria-label="قيمة الحد">
              <select id="limUnit" aria-label="الوحدة"><option value="mb" ${!Number(st.dlLimit) || Number(st.dlLimit) >= 1024 ? 'selected' : ''}>ميغابايت/ث</option><option value="kb" ${Number(st.dlLimit) && Number(st.dlLimit) < 1024 ? 'selected' : ''}>كيلوبايت/ث</option></select>
            </span>
          </div>
          <div class="limchips" id="limChips" ${Number(st.dlLimit) ? '' : 'hidden'}>${[1, 2, 5, 10, 20, 30, 50, 100].map(n => `<button type="button" class="chip" data-lim="${n}">${n} ميغا</button>`).join('')}</div>
          <small>اكتب أي رقم تريده، أو اختر من الأرقام الجاهزة. حتى لا يأخذ التحميل كل الإنترنت من باقي البيت. (1 ميغابايت/ث تساوي تقريباً 8 ميغابت في سرعة الإنترنت)</small></div>
      </div>
      <div class="sched">
        <label class="switch"><input type="checkbox" id="setSchOn" ${(st.dlSchedule || {}).on ? 'checked' : ''}><i></i><span>التحميل في ساعات محددة فقط</span></label>
        <div class="row" id="schHours" ${(st.dlSchedule || {}).on ? '' : 'hidden'}>من <select id="setSchFrom">${hourOpts((st.dlSchedule || {}).from ?? 1)}</select>
          إلى <select id="setSchTo">${hourOpts((st.dlSchedule || {}).to ?? 8)}</select>
          <span class="hint">مثل ساعات الليل. يتوقف ما بدأ عند انتهاء الموعد ويكمل في الموعد التالي.</span></div>
      </div>
    </section>

    <section class="panel" id="lockPanel">
      <h2>قفل الأقسام</h2><p>اختر أقساماً تُخفى من التطبيق كله (القوائم والرئيسية والبحث) حتى يُكتب الرقم السري. مفيد إذا كان في البيت أطفال.</p>
      <div id="lockBody"></div>
    </section>

    <section class="panel">
      <h2>المظهر</h2><p>اختر لون التطبيق. «حسب ويندوز» يتبع إعداد الوضع الفاتح أو الداكن في جهازك.</p>
      <div class="seg" role="group" aria-label="المظهر" id="setTheme">${[['dark', 'داكن'], ['light', 'فاتح'], ['auto', 'حسب ويندوز']].map(([v, t]) => `<button data-theme="${v}" aria-pressed="${(S.prefs.theme || 'dark') === v}">${t}</button>`).join('')}</div>
    </section>

    <section class="panel">
      <h2>علامة «شاهدته»</h2><p>توضع تلقائياً على الفيلم أو الحلقة عندما تصل في المشاهدة إلى هذه النسبة من المدة. ويمكنك دائماً وضعها أو إزالتها يدوياً.</p>
      <div class="form"><label class="field">النسبة<select id="setPct">${[80, 85, 90, 95, 97, 100].map(n => `<option value="${n}" ${(Number(S.prefs.watchedPct) || 97) === n ? 'selected' : ''}>${n}%${n === 97 ? ' (الافتراضي)' : n === 100 ? ' (حتى آخر ثانية)' : ''}</option>`).join('')}</select></label></div>
    </section>

    <section class="panel" id="updPanel">
      <h2>التحديثات</h2><p id="updVer">الإصدار الحالي: ...</p>
      <div class="form">
        <label class="field full">عنوان التحديثات<input id="setUpd" dir="ltr" value="${esc(st.updateUrl || '')}" placeholder="https://example.com/iptv-updates">
          <small>المكان الذي تُنشر فيه النسخ الجديدة. يفحصه التطبيق تلقائياً كل 6 ساعات.</small></label>
      </div>
      <div class="row" style="margin-top:14px"><button class="btn" id="btnUpdCheck">البحث عن تحديث</button><span class="hint" id="updMsg"></span></div>
      <div id="updBox"></div>
    </section>

    <section class="panel">
      <h2>الاتصال والتشغيل</h2><p>خيارات تعمل في الخلفية.</p>
      <div class="choice">
        <label class="toggle"><input type="checkbox" id="setDoh" ${st.doh ? 'checked' : ''}><div><b>تجاوز حجب الأسماء تلقائياً (DNS 1.1.1.1 المشفّر)</b>
          <span>يحل مشكلة الروابط المحجوبة بالاسم داخل التطبيق بدون تطبيق 1.1.1.1. الحجب الكامل ما زال يحتاج تشغيل 1.1.1.1 على Traffic and DNS.</span></div></label>
        <label class="toggle"><input type="checkbox" id="setHw" ${st.hwaccel !== false ? 'checked' : ''}><div><b>استخدام كرت الشاشة في تحويل الفيديو</b>
          <span id="hwInfo">يخفف الضغط على المعالج عند تشغيل صيغ مثل HEVC.</span></div></label>
        <label class="toggle"><input type="checkbox" id="setHold" ${st.pauseOnPlay !== false ? 'checked' : ''}><div><b>إيقاف التحميل مؤقتاً أثناء المشاهدة</b>
          <span>إذا كان اشتراكك يسمح باتصال واحد، فالتحميل والمشاهدة معاً يفشلان. هذا الخيار يوقف التحميل وقت المشاهدة ويكمله تلقائياً بعدها.</span></div></label>
        <label class="toggle"><input type="checkbox" id="setAuto" ${st.autostart ? 'checked' : ''}><div><b>التشغيل مع Windows</b>
          <span>يعمل التطبيق بصمت بجانب الساعة، ليحدّث المكتبة ويكمل التحميلات.</span></div></label>
      </div>
    </section>
  </div>`;

  const saveSet = async patch => { try { S.settings = await x('settings', patch); toast('تم الحفظ.'); } catch (e) { banner(e.message); } };
  document.querySelectorAll('input[name=refresh]').forEach(r => r.onchange = () => saveSet({ refresh: r.value }));
  $('setDir').onchange = () => saveSet({ downloadDir: $('setDir').value.trim() });
  $('btnPickDir').onclick = async () => {
    try {
      const r = await x('dl/pick', {});
      if (r.canceled) return;
      S.settings = r.settings; $('setDir').value = r.dir; toast('سيُحفظ التحميل الجديد في: ' + r.dir);
    } catch (e) { banner(e.message); }
  };
  $('btnOpenDir').onclick = () => x('dl/folder', {}).catch(e => banner(e.message));
  $('setPar').onchange = () => saveSet({ maxParallel: Number($('setPar').value) });
  const limKb = () => { const v = parseFloat(String($('limVal').value).replace(',', '.')); return v > 0 ? Math.round($('limUnit').value === 'mb' ? v * 1024 : v) : 0; };
  const saveLim = () => {
    const on = $('limOn').checked; $('limBox').hidden = !on; $('limChips').hidden = !on;
    const kb = on ? limKb() : 0;
    if (on && !kb) return toast('اكتب رقماً أكبر من صفر.');
    if (on && kb < 50) return toast('أقل حد ممكن 50 كيلوبايت/ث.');
    saveSet({ dlLimit: kb });
  };
  $('limOn').onchange = saveLim; $('limVal').onchange = saveLim; $('limUnit').onchange = saveLim;
  document.querySelectorAll('[data-lim]').forEach(b => b.onclick = () => { $('limVal').value = b.dataset.lim; $('limUnit').value = 'mb'; saveLim(); });
  const saveSch = () => { $('schHours').hidden = !$('setSchOn').checked; saveSet({ dlSchedule: { on: $('setSchOn').checked, from: Number($('setSchFrom').value), to: Number($('setSchTo').value) } }); };
  $('setSchOn').onchange = saveSch; $('setSchFrom').onchange = saveSch; $('setSchTo').onchange = saveSch;
  $('setDoh').onchange = () => saveSet({ doh: $('setDoh').checked });
  $('setAuto').onchange = () => saveSet({ autostart: $('setAuto').checked });
  $('setHold').onchange = () => saveSet({ pauseOnPlay: $('setHold').checked });
  $('setHw').onchange = () => saveSet({ hwaccel: $('setHw').checked });
  $('setUpd').onchange = () => saveSet({ updateUrl: $('setUpd').value.trim() });
  $('setTheme').onclick = e => {
    const b = e.target.closest('[data-theme]'); if (!b) return;
    S.prefs.theme = b.dataset.theme; saveStore('prefs', S.prefs); applyTheme();
    $('setTheme').querySelectorAll('button').forEach(z => z.setAttribute('aria-pressed', z === b));
  };
  $('setPct').onchange = () => { S.prefs.watchedPct = Number($('setPct').value); saveStore('prefs', S.prefs); toast('تم الحفظ.'); };
  $('btnUpdCheck').onclick = () => checkForUpdate(true);
  drawLockSettings();
  x('engine').then(e => { $('updVer').textContent = 'الإصدار الحالي: ' + e.version; }).catch(() => {});
  drawUpdate();
  x('engine').then(e => { if ($('hwInfo')) $('hwInfo').textContent = !e.checked ? 'جاري فحص كرت الشاشة...' : e.gpu
    ? `تم العثور على ${{ h264_nvenc: 'كرت NVIDIA', h264_qsv: 'معالج رسوميات Intel', h264_amf: 'كرت AMD' }[e.gpu] || e.gpu}، وسيُستخدم تلقائياً.`
    : 'لم يُعثر على كرت شاشة مدعوم، فيستخدم التطبيق المعالج.'; }).catch(() => {});
  if ($('subCancel')) $('subCancel').onclick = () => renderSettings();
  if ($('subForm')) $('subForm').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (edit.id) f.id = edit.id;
    $('subMsg').textContent = 'جاري التأكد من الاشتراك...';
    try {
      const r = await x('subs/save', f);
      S.settings = r.settings; S.account = r.status;
      if (!edit.id || edit.id === S.settings.activeSub) { S.libs = {}; }
      renderAccount(); updateCounts();
      toast(edit.id ? 'تم حفظ التعديل.' : 'تمت إضافة الاشتراك.');
      if (!edit.id && S.settings.subs.length === 1) return go('new');
      renderSettings();
    } catch (er) { $('subMsg').textContent = ''; banner(er.message); }
  };
}
async function useSub(id) {
  S.settings = await x('settings', { activeSub: id });
  S.libs = {}; S.listState = {};
  updateCounts(); connect(); loadFollows(); toast('تم التبديل إلى ' + sub().name + '.');
  renderSettings();
}

/* ---------------- updates ---------------- */
let updTimer = null;
async function checkForUpdate(manual) {
  if (manual && $('updMsg')) $('updMsg').textContent = 'جاري البحث...';
  try {
    const r = await x('update/check');
    if ($('updMsg')) $('updMsg').textContent = r.noUrl ? 'اكتب عنوان التحديثات أولاً.' : r.error ? r.error : r.available ? '' : 'لديك أحدث إصدار (' + r.current + ').';
    drawUpdate();
  } catch (e) { if ($('updMsg')) $('updMsg').textContent = e.message; }
}
async function drawUpdate() {
  let u; try { u = await x('update/state'); } catch (e) { return; }
  const has = ['available', 'downloading', 'installing'].includes(u.state);
  $('updAlert').hidden = !has;
  if ($('updBox')) {
    const pct = u.size ? Math.min(100, u.got / u.size * 100) : 0;
    $('updBox').innerHTML = !has ? '' : `<div class="dl ${u.state === 'downloading' ? 'downloading' : ''}" style="margin-top:14px">
      <div><div class="name">الإصدار ${esc(u.version)} متوفر</div>${u.notes ? `<div class="folder">${esc(u.notes)}</div>` : ''}</div>
      <div class="acts">${u.state === 'available' ? '<button class="btn sm primary" id="btnUpdInstall">تحميل وتثبيت</button>' : ''}</div>
      ${u.state !== 'available' ? `<div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}
      <div class="stat"><span>${u.state === 'downloading' ? 'جاري تحميل التحديث...' : u.state === 'installing' ? 'جاري التثبيت، سيُغلق التطبيق ويفتح من جديد.' : u.error ? `<span class="err">${esc(u.error)}</span>` : 'التحميلات الجارية تُستكمل بعد التحديث.'}</span>
        <span>${u.state === 'downloading' ? `${fmtSize(u.got)} من ${fmtSize(u.size)}` : u.size ? fmtSize(u.size) : ''}</span></div></div>`;
    if ($('btnUpdInstall')) $('btnUpdInstall').onclick = async () => { await x('update/install', {}); drawUpdate(); };
  }
  clearTimeout(updTimer);
  if (u.state === 'downloading' || u.state === 'installing') updTimer = setTimeout(drawUpdate, 800);
}

/* ---------------- events ---------------- */
document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => go(b.dataset.nav));
$('updAlert').onclick = () => go('settings');
$('btnRefresh').onclick = async () => {
  if (!sub()) return go('settings');
  try { await x('refresh', {}); toast('بدأ تحديث المكتبة في الخلفية.'); pollStatus(); } catch (e) { banner(e.message); }
};
$('plClose').onclick = () => closePlayer();
$('player').onclick = e => { if (e.target === $('player')) closePlayer(); };

$('view').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.star !== undefined) {
    const c = S.cards[Number(d.star)];
    const on = toggleLater(c.kind, c.it, c.cats);
    b.setAttribute('aria-pressed', on); b.innerHTML = on ? ICON.starOn : ICON.starOff; b.title = on ? 'إزالة من قائمتي' : 'أضف إلى قائمتي';
    toast(on ? `أضيف «${c.it.name}» إلى قائمتي.` : `أزيل «${c.it.name}» من قائمتي.`);
    if (S.view === 'later' && !on) renderLater();
    if (S.view === 'moviePage') renderMovie();
  }
  else if (d.go) go(d.go);
  else if (d.job !== undefined) download(S.jobs[Number(d.job)]);
  else if (d.check) runCheck(b);
  else if (d.copy) copyText(d.copy, 'تم نسخ الرابط.');
  else if (d.copylist) copyText(d.copylist, 'تم نسخ روابط الموسم. الصقها في برنامج التحميل.');
  else if (d.series) { const back = S.backTo; await openSeries(d.series, d.season); if (S.series) S.series.back = back; }
  else if (d.play !== undefined) playMovie(S.cards[Number(d.play)].it);
  else if (d.movie !== undefined) openMovie(S.cards[Number(d.movie)].it);
  else if (d.heromovie) openMovie(S.heroItem);
  else if (d.scroll) { const row = b.parentElement.querySelector('.hrow'); row.scrollBy({ left: Number(d.scroll) * row.clientWidth * 0.85, behavior: 'smooth' }); /* RTL: right arrow goes back, left arrow shows more */ }
  else if (d.epplay !== undefined) playEpisode(Number(d.epplay));
  else if (d.splay) seriesPlay(d.splay);
  else if (d.folremove) { await x('follow', { op: 'remove', id: d.folremove }); renderFollows(); }
  else if (d.newsdismiss) { await x('follow', { op: 'dismiss', at: Number(d.newsdismiss) }); renderFollows(); }
  else if (d.newsdl) {
    const n = S.follows.news.find(z => String(z.at) === d.newsdl);
    if (n) download({ folder: n.name, files: n.eps.map(e => ({ url: fileUrl('series', e.id, e.ext), key: progKey('series', e.id),
      name: `${n.name} - S${String(e.season).padStart(2, '0')}E${String(e.num).padStart(2, '0')}.${e.ext}` })) });
  }
  else if (d.dlplay) { const it = S.dlItems && S.dlItems.find(z => z.id === d.dlplay); if (it) openPlayer({ title: it.name.replace(/\.[a-z0-9]+$/i, ''), sub: 'من جهازك', url: it.url, dl: it.id, key: it.key || '' }); }
  else if (d.sdl || d.scopy) seriesQuick(d.sdl || d.scopy, d.sdl ? 'dl' : 'copy');
  else if (d.pick) openPicker(seriesGroups(S.series.name, S.series.eps, S.series.season), { name: S.series.name, act: d.pick, unit: 'حلقة' });
  else if (d.mdl !== undefined || d.mcopy !== undefined) movieAction(S.cards[Number(d.mdl ?? d.mcopy)].it, d.mdl !== undefined ? 'dl' : 'copy');
  else if (d.seen !== undefined) {
    const f = episodeFiles(S.series.season)[Number(d.seen)], k = 'e:' + f.ep.id, on = !S.watched.has(k);
    markWatched(k, on);
    if (on) { delete S.progress[progKey('series', f.ep.id)]; saveStore('progress', S.progress); }
    renderSeries(S.series.season, f.ep.id);
  }
  else if (d.live !== undefined) { const it = S.cards[Number(d.live)].it; openLive(it, S.list.kind === 'live' ? filtered() : null); }
  else if (d.fav !== undefined) {
    const it = S.cards[Number(d.fav)].it, k = favKey(it), on = !S.favs.has(k);
    on ? S.favs.add(k) : S.favs.delete(k); saveStore('favs', [...S.favs]);
    b.setAttribute('aria-pressed', on); b.innerHTML = on ? ICON.starOn : ICON.starOff; b.title = on ? 'إزالة من المفضلة' : 'أضف إلى المفضلة';
    const fc = document.querySelector('.chip.fav span'); if (fc) fc.textContent = Number(fc.textContent) + (on ? 1 : -1);
    toast(on ? `أضيفت «${it.name}» إلى المفضلة.` : 'أزيلت من المفضلة.');
    if ((S.listState.live || {}).cat === '__fav' && !on) renderGrid();
  }
  else if (d.next) playNext(d.next);
  else if (d.resume) playNext(d.resume, true);
  else if (d.clearhist) { S.history = S.history.filter(h => h.sub !== sub().id); saveStore('history', S.history); renderHistory(); }
  else if (d.all) { S.view = d.all; setNav(d.all); openList(d.all, { sort: 'new' }); }
  else if (d.allfresh) { S.view = d.allfresh; setNav(d.allfresh); openList(d.allfresh, { sort: 'fresh' }); }
  else if (d.dl) { await x(`dl/${d.dl}/${d.act}`, {}).catch(er => banner(er.message)); renderDownloads(); }
  else if (d.subedit) renderSettings(d.subedit);
  else if (d.subuse) useSub(d.subuse);
  else if (d.subdel) {
    const s = S.settings.subs.find(z => z.id === d.subdel);
    if (!confirm(`حذف الاشتراك «${s.name}» من التطبيق؟`)) return;
    S.settings = await x('subs/delete', { id: d.subdel });
    S.libs = {}; S.listState = {}; connect(); updateCounts(); renderSettings();
  }
});

/* ---------------- start ---------------- */
(async function init() {
  try { S.settings = await x('settings'); }
  catch (e) { return viewMessage('محرك التطبيق متوقف', e.message); }
  await loadStore().catch(() => {});
  loadFollows();
  drawLock();
  $('btnLock').onclick = () => S.unlocked ? relock() : unlock();
  $('btnSearch').onclick = openSearch;
  $('btnNotes').onclick = () => { toggleNotes(); if ($('notesPanel')) loadNotes(); };
  loadNotes();
  renderAccount();
  if (!sub()) { go('settings'); renderSettings('new'); }
  else {
    connect();
    // load cached libraries in the background so counts and «new» badges are ready
    getLib('movies').then(() => getLib('series')).then(updateCounts).catch(() => {});
    go('new');
  }
  pollStatus(); setInterval(pollStatus, 5000);
  drawUpdate(); setInterval(drawUpdate, 60000);
})();

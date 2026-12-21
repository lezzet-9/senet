/* SENET for Android: a small engine inside the app.
   It answers the same requests the Windows engine answers (/x/...), so the shared interface works unchanged.
   Calls to the IPTV server go through Capacitor's native HTTP (no browser CORS limits). */
(function () {
  'use strict';
  const Cap = window.Capacitor;
  const NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const Http = NATIVE ? Cap.Plugins.CapacitorHttp : null;
  const Senet = NATIVE ? Cap.Plugins.Senet : null;
  window.SENET_ANDROID = true;
  window.SENET_NATIVE = NATIVE;

  /* ---------- storage: small things in localStorage, libraries in IndexedDB ---------- */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('senet:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('senet:' + k, JSON.stringify(v)); } catch (e) { console.warn('storage full', k); } },
  };
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('senet', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function idbGet(k) { const d = await db(); return new Promise(res => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }); }
  async function idbSet(k, v) { const d = await db(); return new Promise(res => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }
  async function idbDel(k) { const d = await db(); return new Promise(res => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }

  const DEFAULTS = { subs: [], activeSub: null, refresh: '30m', maxParallel: 1, pauseOnPlay: true };
  let settings = Object.assign({}, DEFAULTS, LS.get('settings', {}));
  // subscriptions (with their passwords) live encrypted in the Android Keystore; page storage keeps everything else
  const saveSettings = () => {
    const plain = Object.assign({}, settings); delete plain.subs;
    LS.set('settings', plain);
    if (Senet) Senet.secureSet({ key: 'subs', value: JSON.stringify(settings.subs || []) }).catch(() => {});
    else LS.set('settings', settings);
  };
  const ready = (async () => {
    if (!Senet) return;
    try {
      const r = await Senet.secureGet({ key: 'subs' });
      if (r && r.value) settings.subs = JSON.parse(r.value);
      else if (settings.subs && settings.subs.length) saveSettings();     // move logins saved by an older version
      else settings.subs = [];
      const plain = Object.assign({}, settings); delete plain.subs; LS.set('settings', plain);
    } catch (e) { /* keep what we have */ }
  })();
  const store = LS.get('store', {});
  store.follows = store.follows || []; store.followNews = store.followNews || []; store.notes = store.notes || [];
  let storeT = null;
  const saveStore = () => { clearTimeout(storeT); storeT = setTimeout(() => LS.set('store', store), 300); };
  const activeSub = () => settings.subs.find(s => s.id === settings.activeSub) || settings.subs[0] || null;
  const rid = () => Math.random().toString(16).slice(2, 12);

  /* ---------- http ---------- */
  const UA = 'VLC/3.0.20 LibVLC/3.0.20';
  async function getText(url, timeout = 60000) {
    if (window.SENET_WEB) {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeout);
      try {
        const r = await fetch('/api?url=' + encodeURIComponent(url), { signal: ctl.signal, cache: 'no-store' });
        if (r.status === 403) { const er = new Error('عنوان السيرفر غير مضاف في خادم SENET على Cloudflare (قائمة HOSTS).'); er.status = 403; throw er; }
        if (r.status === 502) { const er = new Error('خادم SENET لم يستطع الوصول لسيرفر الاشتراك.'); er.blocked = true; throw er; }
        if (!r.ok) { const er = new Error('السيرفر رد بخطأ ' + r.status); er.status = r.status; throw er; }
        return await r.text();
      } catch (e) { if (e.status || e.blocked) throw e; const er = new Error('لا يوجد اتصال بالإنترنت أو خادم SENET لا يرد.'); er.blocked = true; throw er; }
      finally { clearTimeout(tm); }
    }
    if (Senet && Senet.fetch) {
      let r;
      try { r = await Senet.fetch({ url, timeout }); }
      catch (e) { const er = new Error('السيرفر لا يرد. تأكد من الإنترنت ومن عنوان السيرفر.'); er.blocked = true; throw er; }
      try {
        if (r.status >= 400) { const er = new Error('السيرفر رد بخطأ ' + r.status); er.status = r.status; throw er; }
        const res = await fetch(Cap.convertFileSrc('file://' + r.path));
        return await res.text();
      } finally { Senet.dropFile({ path: r.path }).catch(() => {}); }
    }
    if (Http) {
      let r;
      try { r = await Http.get({ url, headers: { 'User-Agent': UA }, responseType: 'text', connectTimeout: 20000, readTimeout: timeout }); }
      catch (e) { const er = new Error('السيرفر لا يرد. تأكد من الإنترنت، وإذا كان السيرفر محجوباً فعّل DNS الخاص (1dot1dot1dot1.cloudflare-dns.com) من إعدادات الجهاز.'); er.blocked = true; throw er; }
      if (r.status >= 400) { const er = new Error('السيرفر رد بخطأ ' + r.status); er.status = r.status; throw er; }
      return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    }
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) { const er = new Error('السيرفر رد بخطأ ' + r.status); er.status = r.status; throw er; }
      return await r.text();
    } catch (e) { if (e.status) throw e; const er = new Error('السيرفر لا يرد.'); er.blocked = true; throw er; }
    finally { clearTimeout(tm); }
  }
  const norm = s => { s = String(s || '').trim().replace(/\/+$/, ''); return s && !/^https?:\/\//i.test(s) ? 'http://' + s : s; };
  function apiUrl(sub, action, extra = {}) {
    const p = new URLSearchParams({ username: sub.username, password: sub.password });
    if (action) p.set('action', action);
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') p.set(k, v);
    return norm(sub.server) + '/player_api.php?' + p.toString();
  }
  async function callApi(sub, action, extra) {
    if (!sub) throw new Error('أضف اشتراكاً من الإعدادات أولاً.');
    const text = await getText(apiUrl(sub, action, extra), 120000);
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('رد غير مفهوم من السيرفر. تأكد من عنوان السيرفر.'); }
    if (data && data.user_info && Number(data.user_info.auth) === 0) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة، أو الاشتراك منتهي.');
    return data;
  }
  async function subStatus(sub) {
    const data = await callApi(sub, '');
    const u = data.user_info || {}, si = data.server_info || {};
    return { status: u.status, exp: Number(u.exp_date) || 0, max: Number(u.max_connections) || 0, active: Number(u.active_cons) || 0,
      formats: u.allowed_output_formats || [], serverUrl: si.url ? `${si.server_protocol || 'http'}://${si.url}${si.port ? ':' + si.port : ''}` : '' };
  }

  /* ---------- library ---------- */
  const KINDS = {
    movies: { cats: 'get_vod_categories', list: 'get_vod_streams', id: 'stream_id', keep: ['name', 'stream_id', 'container_extension', 'stream_icon', 'category_id', 'rating', 'rating_5based', 'added'] },
    series: { cats: 'get_series_categories', list: 'get_series', id: 'series_id', keep: ['name', 'series_id', 'cover', 'category_id', 'rating', 'rating_5based', 'last_modified', 'genre', 'releaseDate'] },
    live: { cats: 'get_live_categories', list: 'get_live_streams', id: 'stream_id', keep: ['name', 'stream_id', 'stream_icon', 'category_id', 'epg_channel_id', 'num'] },
  };
  const libMem = new Map(); const refreshing = new Set(); let lastRefreshError = null;
  const libKey = (subId, kind) => 'lib:' + subId + ':' + kind;
  // the interface turns newIds into a Set on the object it receives, so it always gets its own copy,
  // and anything already saved in another shape is put back to a plain list
  const asList = v => Array.isArray(v) ? v : v ? [...v] : [];
  async function getLib(subId, kind) {
    const k = libKey(subId, kind);
    if (!libMem.has(k)) { const v = await idbGet(k); if (v) libMem.set(k, v); }
    const lib = libMem.get(k) || null;
    if (lib) lib.newIds = asList(lib.newIds);
    return lib;
  }
  const libCopy = lib => lib && Object.assign({}, lib, { newIds: asList(lib.newIds).slice(), cats: Object.assign({}, lib.cats) });
  function note(kind, title, body, extra = {}) {
    const sub = activeSub(), last = store.notes[0];
    if (kind === 'download' && last && last.kind === 'download' && !last.seen && Date.now() - last.at < 10 * 60e3) {
      last.n = (last.n || 1) + 1; last.at = Date.now(); last.title = `اكتمل تحميل ${last.n} ملفات`; last.body = body;
    } else {
      store.notes.unshift(Object.assign({ id: rid(), at: Date.now(), kind, title, body, seen: false, sub: sub ? sub.id : '' }, extra));
      store.notes = store.notes.slice(0, 150);
    }
    saveStore();
  }
  async function refreshLib(sub, kind) {
    const key = sub.id + ':' + kind;
    if (refreshing.has(key)) { while (refreshing.has(key)) await new Promise(r => setTimeout(r, 300)); return getLib(sub.id, kind); }
    refreshing.add(key);
    try {
      const k = KINDS[kind];
      const [cats, list] = await Promise.all([callApi(sub, k.cats), callApi(sub, k.list)]);
      if (!Array.isArray(list)) throw new Error('السيرفر لم يرجع قائمة. قد لا يشمل اشتراكك هذا القسم.');
      const catMap = {};
      (Array.isArray(cats) ? cats : []).forEach(c => { catMap[c.category_id] = c.category_name; });
      const items = list.map(it => { const o = {}; for (const f of k.keep) if (it[f] !== undefined && it[f] !== null && it[f] !== '') o[f] = it[f]; return o; });
      const prev = await getLib(sub.id, kind);
      let newIds = prev ? asList(prev.newIds) : [];
      if (prev) {
        const old = new Set(prev.items.map(x => String(x[k.id])));
        const fresh = items.filter(x => !old.has(String(x[k.id]))).map(x => String(x[k.id]));
        if (fresh.length) newIds = fresh;
        if (fresh.length && kind !== 'live') {
          const fs = new Set(fresh), names = items.filter(x => fs.has(String(x[k.id]))).slice(0, 3).map(x => x.name).join('، ');
          note('library', kind === 'movies' ? `أُضيف ${fresh.length} فيلم جديد` : `أُضيف ${fresh.length} مسلسل جديد`, names + (fresh.length > 3 ? ' وغيرها' : ''), { page: 'new' });
        }
      }
      const lib = { fetchedAt: Date.now(), items, cats: catMap, newIds: kind === 'live' ? [] : newIds };
      libMem.set(libKey(sub.id, kind), lib);
      await idbSet(libKey(sub.id, kind), lib);
      lastRefreshError = null;
      return lib;
    } finally { refreshing.delete(key); }
  }
  async function refreshAll(sub) {
    for (const kind of Object.keys(KINDS)) { try { await refreshLib(sub, kind); } catch (e) { lastRefreshError = e.message; } }
    settings.lastAutoRefresh = Object.assign({}, settings.lastAutoRefresh, { [sub.id]: Date.now() }); saveSettings();
    checkFollows(sub).catch(() => {});
  }
  const REFRESH_MS = { '30m': 30 * 60e3, '1h': 3600e3, '6h': 6 * 3600e3, daily: 24 * 3600e3, manual: 0 };
  function autoRefresh() {
    const sub = activeSub(); if (!sub) return;
    const every = REFRESH_MS[settings.refresh] ?? 30 * 60e3; if (!every) return;
    const last = (settings.lastAutoRefresh || {})[sub.id] || 0;
    if (Date.now() - last > every && !refreshing.size) refreshAll(sub);
  }
  setInterval(autoRefresh, 60e3); setTimeout(autoRefresh, 8000);

  /* ---------- followed series ---------- */
  let followBusy = false;
  function flatEps(info) {
    let eps = info.episodes || {};
    if (Array.isArray(eps)) { const o = {}; eps.forEach((se, i) => { o[(se[0] && se[0].season) || i + 1] = se; }); eps = o; }
    const out = [];
    for (const season of Object.keys(eps).sort((a, b) => a - b)) for (const ep of eps[season] || []) out.push({ season, ep });
    return out;
  }
  async function checkFollows(sub, force) {
    if (followBusy || !sub) return { checked: 0, found: 0 };
    followBusy = true; let checked = 0, found = 0;
    try {
      const lib = await getLib(sub.id, 'series');
      const byId = new Map(((lib && lib.items) || []).map(x => [String(x.series_id), x]));
      for (const f of store.follows.filter(z => z.sub === sub.id)) {
        const li = byId.get(String(f.id)), lm = li ? String(li.last_modified || '') : '';
        const stale = Date.now() - (f.checkedAt || 0) > 6 * 3600e3;
        if (!force && !stale && lm && lm === f.lm) continue;
        let info; try { info = await callApi(sub, 'get_series_info', { series_id: f.id }); } catch (e) { continue; }
        checked++;
        const all = flatEps(info), known = new Set((f.known || []).map(String));
        const fresh = all.filter(x => !known.has(String(x.ep.id)));
        f.known = all.map(x => String(x.ep.id)); f.lm = lm; f.checkedAt = Date.now();
        if (!fresh.length) continue;
        found += fresh.length;
        const eps = fresh.map(x => ({ id: String(x.ep.id), season: x.season, num: x.ep.episode_num, ext: x.ep.container_extension || 'mp4' }));
        store.followNews.unshift({ sub: sub.id, id: f.id, name: f.name, cover: f.cover, eps, at: Date.now(), seen: false, auto: false });
        store.followNews = store.followNews.slice(0, 100);
        const n = fresh.length;
        note('episode', `حلقة جديدة: ${f.name}`, n === 1 ? `نزلت الحلقة ${fresh[0].ep.episode_num} من الموسم ${fresh[0].season}.` : `نزلت ${n} حلقات جديدة.`,
          { page: 'follows', seriesId: f.id, season: fresh[0].season, cover: f.cover });
      }
    } finally { saveStore(); followBusy = false; }
    return { checked, found };
  }
  setInterval(() => { const s = activeSub(); if (s) checkFollows(s).catch(() => {}); }, 3 * 3600e3);

  /* ---------- downloads (phone only, inside the app; the queue itself runs natively) ---------- */
  let downloads = [], freeBytes = 0, dlPrev = {};
  async function syncDownloads() {
    if (!Senet) return;
    let r; try { r = await Senet.downloadList(); } catch (e) { return; }
    downloads = r.items || []; freeBytes = r.free || 0;
    for (const d of downloads) {
      const before = dlPrev[d.id];
      if (before && before !== 'done' && d.status === 'done') note('download', 'اكتمل التحميل', d.name, { page: 'downloads' });
      if (before && before !== 'error' && d.status === 'error') note('error', 'فشل التحميل', d.name + (d.error ? '، ' + d.error : ''), { page: 'downloads' });
      dlPrev[d.id] = d.status;
    }
  }
  let dlTimer = null;
  function pollDownloads() {
    clearTimeout(dlTimer);
    const busy = downloads.some(d => ['queued', 'downloading', 'retrying'].includes(d.status));
    syncDownloads().finally(() => { dlTimer = setTimeout(pollDownloads, document.hidden ? 15000 : busy ? 1500 : 5000); });
  }
  if (NATIVE) { pollDownloads(); document.addEventListener('visibilitychange', () => { if (!document.hidden) pollDownloads(); }); }
  localStorage.removeItem('senet:downloads');      // the old list from version 1.0
  async function addDownloads(files, folder) {
    if (window.SENET_WEB) {
      const list = (files || []).filter(f => /^https?:\/\//.test(f.url || ''));
      if (list.length !== 1) throw new Error('على الآيفون والآيباد يحمّل VLC ملفاً واحداً في كل مرة. اضغط زر التحميل بجانب الحلقة.');
      if (window.SenetVLC) window.SenetVLC('download', list[0].url, list[0].name);
      return 1;
    }
    if (!Senet) throw new Error('التحميل يعمل في تطبيق الجوال فقط.');
    let added = 0;
    const before = new Set(downloads.map(d => d.id));
    for (const f of files || []) {
      if (!/^https?:\/\//.test(f.url || '')) continue;
      const r = await Senet.download({ url: f.url, name: f.name, folder: folder || 'SENET', key: f.key || '' });
      if (!before.has(r.id)) { added++; before.add(r.id); }
    }
    await syncDownloads();
    return added;
  }
  const gb = b => (b / 1073741824).toFixed(1) + ' GB';

  /* ---------- request router: the same paths the Windows engine serves ---------- */
  const ok = v => JSON.parse(JSON.stringify(v));
  function fail(msg, extra) { const e = new Error(msg); Object.assign(e, extra || {}); throw e; }
  const pub = () => ok(settings);

  async function ENGINE(path, data) {
    const [p0, qs] = path.split('?'); const p = '/' + p0.replace(/^\/+/, '');
    const q = Object.fromEntries(new URLSearchParams(qs || ''));
    const b = data || {};
    await ready;
    const sub = activeSub();

    if (p === '/settings') {
      if (data !== undefined) { for (const k of ['refresh', 'activeSub', 'maxParallel', 'pauseOnPlay']) if (b[k] !== undefined) settings[k] = b[k]; saveSettings(); }
      return pub();
    }
    if (p === '/subs/save') {
      const s = { id: b.id || rid(), name: String(b.name || '').trim() || 'اشتراكي', server: norm(b.server), username: String(b.username || '').trim(), password: String(b.password || '').trim(), dlserver: norm(b.dlserver) };
      if (!s.server || !s.username || !s.password) fail('اكتب السيرفر واسم المستخدم وكلمة المرور.');
      const st = await subStatus(s);
      const i = settings.subs.findIndex(x => x.id === s.id);
      if (i >= 0) settings.subs[i] = s; else settings.subs.push(s);
      if (!settings.activeSub || i < 0) settings.activeSub = s.id;
      saveSettings();
      return { settings: pub(), status: st };
    }
    if (p === '/subs/delete') {
      settings.subs = settings.subs.filter(x => x.id !== b.id);
      if (settings.activeSub === b.id) settings.activeSub = settings.subs[0] ? settings.subs[0].id : null;
      for (const k of Object.keys(KINDS)) { libMem.delete(libKey(b.id, k)); await idbDel(libKey(b.id, k)); }
      saveSettings(); return pub();
    }
    if (p === '/account') { if (!sub) fail('أضف اشتراكاً من الإعدادات أولاً.'); return subStatus(sub); }
    if (p === '/lib') {
      if (!sub) fail('أضف اشتراكاً من الإعدادات أولاً.');
      if (!KINDS[q.kind]) fail('bad kind');
      let lib = await getLib(sub.id, q.kind);
      if (!lib || q.refresh === '1') { try { lib = await refreshLib(sub, q.kind); } catch (e) { if (!lib) throw e; } }
      return libCopy(lib);
    }
    if (p === '/refresh') { if (!sub) fail('أضف اشتراكاً من الإعدادات أولاً.'); refreshAll(sub); return { ok: true }; }
    if (p === '/status') {
      const libs = {};
      if (sub) for (const k of Object.keys(KINDS)) { const l = await getLib(sub.id, k); libs[k] = l ? { fetchedAt: l.fetchedAt, count: l.items.length, newCount: asList(l.newIds).length } : null; }
      return { refreshing: refreshing.size > 0, lastRefreshError, libs, downloads: { active: downloads.filter(d => ['downloading', 'queued'].includes(d.status)).length } };
    }
    if (p === '/api') {
      if (!['get_series_info', 'get_vod_info', 'get_short_epg'].includes(q.action)) fail('bad action');
      const extra = {}; for (const k of ['series_id', 'vod_id', 'stream_id', 'limit']) if (q[k]) extra[k] = q[k];
      return callApi(sub, q.action, extra);
    }
    if (p === '/engine') return { gpu: null, version: window.SENET_VERSION || 'android' };
    if (p.startsWith('/update/')) return { available: false, state: 'idle' };
    if (p === '/watch-stop' || p === '/play') return { ok: true };

    if (p === '/dl') { await syncDownloads(); return { dir: 'داخل التطبيق' + (freeBytes ? '، المساحة المتاحة ' + gb(freeBytes) : ''), items: downloads }; }
    if (p === '/dl/add') { const added = await addDownloads(b.files, b.folder); return { ok: true, added, waiting: false }; }
    if (p === '/dl/window') return { open: true, schedule: { on: false }, limit: 0, hold: false };
    if (p === '/dl/clear') { if (Senet) await Senet.downloadAction({ act: 'clear' }); await syncDownloads(); return { ok: true }; }
    const dm = /^\/dl\/([a-z0-9]+)\/(pause|resume|remove|open|now)$/.exec(p);
    if (dm) {
      const d = downloads.find(x => x.id === dm[1]); if (!d) fail('not found');
      if (dm[2] === 'open') return { ok: true };
      if (dm[2] === 'remove' && d.status === 'done' && !confirm(`حذف «${d.name}» من الجهاز؟`)) return { ok: true };
      if (Senet) await Senet.downloadAction({ id: d.id, act: dm[2] });
      await syncDownloads(); return { ok: true };
    }
    if (p === '/dl/pick' || p === '/dl/folder') return { canceled: true };

    if (p === '/notes') {
      if (data === undefined) { const items = store.notes.filter(n => !n.sub || !sub || n.sub === sub.id); return { items, unread: items.filter(n => !n.seen).length }; }
      if (b.op === 'read') store.notes.forEach(n => { n.seen = true; });
      if (b.op === 'readone') { const n = store.notes.find(z => z.id === b.id); if (n) n.seen = true; }
      if (b.op === 'remove') store.notes = store.notes.filter(z => z.id !== b.id);
      if (b.op === 'clear') store.notes = [];
      saveStore(); return { ok: true };
    }
    if (p === '/follows') return { follows: store.follows.filter(f => sub && f.sub === sub.id), news: store.followNews.filter(n => sub && n.sub === sub.id) };
    if (p === '/follow') {
      if (!sub) fail('أضف اشتراكاً أولاً.');
      const f = store.follows.find(z => z.sub === sub.id && String(z.id) === String(b.id));
      if (b.op === 'add' && !f) {
        const l = await getLib(sub.id, 'series'), li = ((l || {}).items || []).find(x => String(x.series_id) === String(b.id));
        store.follows.unshift({ sub: sub.id, id: String(b.id), name: b.name, cover: b.cover || '', auto: false, known: (b.known || []).map(String), lm: li ? String(li.last_modified || '') : '', checkedAt: Date.now(), at: Date.now() });
      }
      if (b.op === 'remove') store.follows = store.follows.filter(z => z !== f);
      if (b.op === 'seen') store.followNews.forEach(n => { if (n.sub === sub.id) n.seen = true; });
      if (b.op === 'dismiss') store.followNews = store.followNews.filter(n => !(n.sub === sub.id && n.at === b.at));
      saveStore();
      if (b.op === 'check') return checkFollows(sub, true);
      return { ok: true };
    }
    const sm = /^\/store\/([a-z]+)$/.exec(p);
    if (sm) { if (data === undefined) return store[sm[1]] ?? null; store[sm[1]] = b.value; saveStore(); return { ok: true }; }
    fail('not found');
  }
  window.ENGINE = ENGINE;
  window.SenetEngine = { downloads: () => downloads, activeSub, note, settings: () => settings };
})();

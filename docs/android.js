/* SENET for Android: native player bridge, phone layout, TV remote navigation, Android back button. */
(function () {
  'use strict';
  const Cap = window.Capacitor;
  const NATIVE = window.SENET_NATIVE;
  const Senet = NATIVE ? Cap.Plugins.Senet : null;
  const AppP = NATIVE ? Cap.Plugins.App : null;
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  let TV = qs.get('tv') === '1';

  function setMode(tv, version) {
    TV = tv;
    document.documentElement.classList.add('android', tv ? 'tv' : 'phone');
    document.body.classList.add('android', tv ? 'tv' : 'phone');
    window.SENET_TV = tv; window.SENET_PHONE = !tv; window.SENET_VERSION = version || window.SENET_VERSION;
  }
  setMode(TV);
  if (Senet) Senet.deviceInfo().then(r => { document.documentElement.classList.remove('tv', 'phone'); document.body.classList.remove('tv', 'phone'); setMode(!!r.tv, r.version); }).catch(() => {});

  /* ---------- the native player ---------- */
  function resumeAsk(pr) {
    return new Promise(resolve => {
      const box = document.createElement('div');
      box.className = 'picker';
      box.innerHTML = `<div class="pk-box pin-box"><h2>شاهدت جزءاً من هذا من قبل</h2><p>توقفت عند ${fmtTime(pr.t)}${pr.d ? ' من ' + fmtTime(pr.d) : ''}</p>
        <div class="row"><button class="btn primary" data-r="1">استكمال من ${fmtTime(pr.t)}</button><button class="btn" data-r="0">من البداية</button></div></div>`;
      document.body.appendChild(box);
      const done = v => { box.remove(); resolve(v); };
      box.onclick = e => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1' ? pr.t : 0); else if (e.target === box) done(null); };
      box.__back = () => done(null);
      setTimeout(() => box.querySelector('[data-r="1"]').focus(), 30);
    });
  }
  window.nativeOpenPlayer = async function (opts) {
    if (!Senet) { toast('المشغّل يعمل داخل تطبيق أندرويد.'); return; }
    let url = opts.url;
    // a downloaded copy plays from the phone, without internet
    const local = (window.SenetEngine.downloads() || []).find(d => d.status === 'done' && d.uri && (opts.dl ? d.id === opts.dl : opts.key && d.key === opts.key));
    if (local) url = local.uri;
    let start = 0;
    const pr = !opts.live && opts.key && S.progress[opts.key];
    if (pr && pr.t > 20) { const r = await resumeAsk(pr); if (r === null) return; start = r; }
    const args = { url, title: opts.title || '', subtitle: opts.sub || (local ? 'من جهازك' : ''), startMs: Math.round(start * 1000), live: !!opts.live,
      hasNext: !!opts.next, nextLabel: (opts.next && opts.next.label) || 'الحلقة التالية', holdDownloads: window.SenetEngine.settings().pauseOnPlay !== false };
    if (opts.live && P.zap && P.zap.list && P.zap.list.length > 1) {
      args.channels = P.zap.list.slice(0, 400).map(it => { const o = liveOpts(it); return { url: o.url, title: o.title, subtitle: o.sub }; });
      args.channelIndex = Math.min(P.zap.idx || 0, 399);
    }
    // the season's episodes, so the player can jump to another one
    let epCtx = null;
    if (!opts.live && opts.key && S.series && S.series.eps) {
      for (const season of Object.keys(S.series.eps)) {
        const list = S.series.eps[season] || [];
        const i = list.findIndex(ep => progKey('series', ep.id) === opts.key);
        if (i >= 0) { epCtx = { season, list, i }; break; }
      }
    }
    if (epCtx) {
      args.episodes = epCtx.list.map(ep => { const t = epTitle(ep, S.series.name); return { title: /^الحلقة/.test(t) ? t : `${ep.episode_num}. ${t}` }; });
      args.episodeIndex = epCtx.i;
    }
    let r = {};
    try { r = await Senet.play(args); } catch (e) { toast('تعذر فتح المشغّل.'); return; }
    if (r.error) banner(r.error);
    if (!opts.live && opts.key) {
      const t = (r.positionMs || 0) / 1000, d = (r.durationMs || 0) / 1000;
      if (t > 5) saveProgress(opts.key, t, d);
      if ((d && t >= d * watchedPct()) || r.ended) { if (opts.onDone) opts.onDone(); }
    }
    if (epCtx && r.episode >= 0 && epCtx.list[r.episode]) { playEpisodeObj(epCtx.season, epCtx.list[r.episode]); return; }
    if (r.next && opts.next) { opts.next.run(); return; }
    if (opts.onClose) opts.onClose();
    if (S.view === 'recent' || S.view === 'new') go(S.view);
  };

  /* ---------- settings: only what applies on Android ---------- */
  function cleanSettings() {
    const v = $('view'); if (!v || S.view !== 'settings') return;
    v.querySelectorAll('section.panel').forEach(p => {
      const h = (p.querySelector('h2') || {}).textContent || '';
      if (h === 'التحميل' || h === 'التحديثات' || h === 'الاتصال والتشغيل') p.remove();
    });
    if (!$('andAbout')) {
      const sec = document.createElement('section');
      sec.className = 'panel'; sec.id = 'andAbout';
      sec.innerHTML = `<h2>عن التطبيق</h2><p>SENET لأندرويد، الإصدار ${esc(window.SENET_VERSION || '1.0')}، يعمل الآن على ${TV ? 'شاشة تلفاز' : 'جوال'}.</p>
        <p class="hint">${TV ? 'الشاشة للمشاهدة فقط. التحميل متاح في تطبيق الجوال.' : 'التحميلات تُحفظ داخل التطبيق، وتجدها في قسم «التحميلات» وتشغّلها بدون إنترنت.'}</p>
        <p class="hint">إذا كان السيرفر محجوباً في بلدك: من إعدادات الجهاز ← الشبكة ← DNS الخاص، اكتب 1dot1dot1dot1.cloudflare-dns.com</p>`;
      v.querySelector('.wrap').appendChild(sec);
    }
  }
  new MutationObserver(() => cleanSettings()).observe(document.getElementById('view') || document.body, { childList: true });

  /* ---------- phone: a top bar and a side drawer ---------- */
  const SHORT = { new: 'الرئيسية', later: 'قائمتي', follows: 'متابعاتي', movies: 'الأفلام', series: 'المسلسلات', live: 'البث', downloads: 'التحميلات', settings: 'الإعدادات' };
  function phoneChrome() {
    if (TV || $('andBar')) return;
    document.querySelectorAll('.side [data-nav]').forEach(b => { if (SHORT[b.dataset.nav]) b.dataset.short = SHORT[b.dataset.nav]; });
    if ($('btnSearch')) $('btnSearch').dataset.short = 'بحث';
    if ($('btnNotes')) $('btnNotes').dataset.short = 'الإشعارات';
    const bar = document.createElement('header');
    bar.id = 'andBar'; bar.className = 'and-bar';
    bar.innerHTML = `<button class="and-ic" id="andMenu" aria-label="القائمة"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      <div class="and-title"><img src="logo-gold.png" alt=""><b id="andTitle">SENET</b></div>
      <button class="and-ic" id="andSearch" aria-label="بحث"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
      <button class="and-ic" id="andNotes" aria-label="الإشعارات"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg><i id="andNotesN"></i></button>`;
    document.body.prepend(bar);
    const scrim = document.createElement('div'); scrim.className = 'and-scrim'; scrim.id = 'andScrim'; document.body.appendChild(scrim);
    const open = on => document.body.classList.toggle('drawer-open', on);
    $('andMenu').onclick = () => open(!document.body.classList.contains('drawer-open'));
    scrim.onclick = () => open(false);
    document.querySelector('.side').addEventListener('click', e => { if (e.target.closest('[data-nav], #btnSearch, #btnNotes')) open(false); });
    $('andSearch').onclick = () => {
      if (isList() && matchMedia('(orientation: portrait)').matches) {
        const on = !document.body.classList.contains('list-search');
        document.body.classList.toggle('list-search', on);
        if (on) setTimeout(() => $('search').focus(), 30);
        else if ($('search').value) { $('search').value = ''; $('search').dispatchEvent(new Event('input')); }
      } else openSearch();
    };
    $('andNotes').onclick = () => { toggleNotes(); loadNotes(); };
    setInterval(() => { const n = ($('cNotes') || {}).textContent || ''; $('andNotesN').textContent = n; }, 1500);
    const titles = { new: 'أُضيف حديثاً', recent: 'أكمل المشاهدة', history: 'آخر المشاهدات', later: 'قائمتي', follows: 'متابعاتي', movies: 'الأفلام', series: 'المسلسلات', live: 'البث المباشر', downloads: 'التحميلات', settings: 'الإعدادات' };
    setInterval(() => { $('andTitle').textContent = titles[S.view] || 'SENET'; }, 500);
  }

  /* ---------- phone: categories panel (slides from the left upright, a column when sideways) ---------- */
  const CAT_TITLE = { movies: 'تصنيفات الأفلام', series: 'تصنيفات المسلسلات', live: 'أقسام القنوات' };
  const ICON_CAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h6"/><path d="m16 15 3 3 3-3"/></svg>';
  const recentKey = k => 'senet:recentCats:' + k;
  const openCats = on => document.body.classList.toggle('cats-open', !!on);
  function currentCatName() {
    const on = $('chips') && $('chips').querySelector('.chip[aria-pressed="true"]');
    if (!on) return 'كل التصنيفات';
    const n = on.cloneNode(true); n.querySelectorAll('span').forEach(x => x.remove());
    const t = n.textContent.trim();
    return t === 'الكل' ? 'كل التصنيفات' : t;
  }
  function enhanceList() {
    const chips = $('chips');
    if (TV || !chips || chips.dataset.and) return;
    chips.dataset.and = '1';
    const kind = S.list && S.list.kind;
    // the header, a search box and the last categories you opened
    const tools = document.createElement('div');
    tools.className = 'cat-tools';
    tools.innerHTML = `<h3>${CAT_TITLE[kind] || 'التصنيفات'}<button class="cat-x" aria-label="إغلاق">×</button></h3><input type="search" placeholder="ابحث عن تصنيف" aria-label="ابحث عن تصنيف">`;
    chips.prepend(tools);
    const allBtn = chips.querySelector('.chip[data-cat=""]');
    let recent = []; try { recent = JSON.parse(localStorage.getItem(recentKey(kind)) || '[]'); } catch (e) { }
    const recentBtns = recent.map(id => chips.querySelector(`.chip[data-cat="${CSS.escape(id)}"]`)).filter(Boolean).slice(0, 4);
    if (recentBtns.length && allBtn) {
      const g = document.createElement('div'); g.className = 'cat-group'; g.textContent = 'فتحتها مؤخراً';
      allBtn.before(g);
      recentBtns.forEach(b => { const c = b.cloneNode(true); c.classList.add('cat-recent'); allBtn.before(c); });
      const g2 = document.createElement('div'); g2.className = 'cat-group'; g2.textContent = 'كل التصنيفات';
      allBtn.before(g2);
    }
    tools.querySelector('.cat-x').onclick = () => openCats(false);
    const inp = tools.querySelector('input');
    inp.oninput = () => {
      const q = inp.value.trim().toLowerCase();
      chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('cat-miss', !!q && (c.classList.contains('cat-recent') || !c.textContent.toLowerCase().includes(q))));
      chips.querySelectorAll('.cat-group').forEach(g => { g.hidden = !!q; });
    };
    // the button that opens the panel, next to the search box
    const btn = document.createElement('button');
    btn.className = 'cat-btn'; btn.id = 'andCatBtn';
    btn.innerHTML = ICON_CAT + '<b></b>';
    btn.querySelector('b').textContent = currentCatName();
    btn.onclick = () => { openCats(true); setTimeout(() => { const on = chips.querySelector('.chip[aria-pressed="true"]:not(.cat-recent)'); if (on) on.scrollIntoView({ block: 'center' }); }, 260); };
    const tl = document.querySelector('.head .tools'); if (tl) tl.prepend(btn);
    // sort: one small button that opens the choices, instead of a whole row
    const seg = document.querySelector('.head .seg');
    if (seg && tl) {
      const sb = document.createElement('button');
      sb.className = 'sort-btn'; sb.id = 'andSortBtn';
      const label = () => { const on = seg.querySelector('[aria-pressed="true"]'); sb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg><span></span>'; sb.querySelector('span').textContent = on ? on.textContent : 'الترتيب'; };
      label();
      sb.onclick = e => { e.stopPropagation(); document.body.classList.toggle('sort-open'); };
      seg.addEventListener('click', () => setTimeout(() => { label(); document.body.classList.remove('sort-open'); }, 0));
      tl.insertBefore(sb, seg);
    }
    chips.addEventListener('click', e => {
      const c = e.target.closest('.chip[data-cat]'); if (!c) return;
      setTimeout(() => {
        btn.querySelector('b').textContent = currentCatName();
        openCats(false);
        const id = c.dataset.cat;
        if (id && id !== '__fav') { const r = [id, ...recent.filter(x => x !== id)].slice(0, 6); recent = r; try { localStorage.setItem(recentKey(kind), JSON.stringify(r)); } catch (e2) { } }
      }, 0);
    });
  }
  document.addEventListener('click', e => { if (!e.target.closest('.seg, #andSortBtn')) document.body.classList.remove('sort-open'); });
  const isList = () => !!$('chips') && !!$('search');

  /* ---------- phone: long-press a poster for quick actions ---------- */
  const LP_ICON = {
    later: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    seen: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
  };
  function longPressMenu(card) {
    const open = card.querySelector('.open'), star = card.querySelector('.star');
    const mdl = card.querySelector('[data-mdl]'), sdl = card.querySelector('[data-sdl]');
    const ci = open && open.dataset.movie;
    const c = ci !== undefined && S.cards ? S.cards[+ci] : null;
    const name = (card.querySelector('h3') || {}).textContent || '';
    const img = card.querySelector('.poster img');
    const items = [];
    if (star) items.push(['later', star.getAttribute('aria-pressed') === 'true' ? 'إزالة من قائمتي' : 'أضف إلى قائمتي', () => star.click()]);
    if (c && c.kind === 'movies') {
      const k = 'm:' + c.it.stream_id, seen = S.watched.has(k);
      items.push(['seen', seen ? 'إلغاء «شاهدته»' : 'علّم «شاهدته»', () => { markWatched(k, !seen); if (S.list) renderGrid(); }]);
    }
    if (mdl) items.push(['dl', 'تحميل', () => mdl.click()]);
    if (sdl) items.push(['dl', 'تحميل حلقات…', () => sdl.click()]);
    if (open) items.push(['open', 'فتح الصفحة', () => open.click()]);
    if (!items.length) return;
    const box = document.createElement('div');
    box.className = 'lp-sheet picker';
    box.innerHTML = `<div class="lp-box" role="dialog"><div class="lp-head">${img ? `<img src="${esc(img.getAttribute('src') || '')}" alt="">` : ''}<b></b></div></div>`;
    box.querySelector('b').textContent = name;
    items.forEach(([ic, label, fn]) => {
      const b = document.createElement('button');
      b.innerHTML = LP_ICON[ic]; b.append(label);
      b.onclick = () => { box.remove(); fn(); };
      box.querySelector('.lp-box').appendChild(b);
    });
    box.onclick = e => { if (e.target === box) box.remove(); };
    box.__back = () => box.remove();
    document.body.appendChild(box);
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) { }
  }
  if (!TV) {
    let lpT = null, lpX = 0, lpY = 0, lpFired = false;
    document.addEventListener('touchstart', e => {
      const card = e.target.closest && e.target.closest('.card');
      clearTimeout(lpT); lpFired = false;
      if (!card || TV) return;
      lpX = e.touches[0].clientX; lpY = e.touches[0].clientY;
      lpT = setTimeout(() => { lpFired = true; longPressMenu(card); }, 480);
    }, { passive: true });
    document.addEventListener('touchmove', e => { if (lpT && (Math.abs(e.touches[0].clientX - lpX) > 10 || Math.abs(e.touches[0].clientY - lpY) > 10)) clearTimeout(lpT); }, { passive: true });
    document.addEventListener('touchend', () => clearTimeout(lpT), { passive: true });
    document.addEventListener('click', e => { if (lpFired && e.isTrusted && e.target.closest('.card')) { e.preventDefault(); e.stopPropagation(); lpFired = false; } }, true);
    document.addEventListener('contextmenu', e => { if (e.target.closest('.card')) e.preventDefault(); });
  }

  if (!TV) {
    const cscrim = document.createElement('div'); cscrim.className = 'and-cscrim';
    cscrim.onclick = () => openCats(false);
    document.addEventListener('DOMContentLoaded', () => document.body.appendChild(cscrim));
    if (document.readyState !== 'loading' && document.body) document.body.appendChild(cscrim);
    new MutationObserver(() => {
      enhanceList();
      if (!$('chips')) openCats(false);
      document.body.classList.toggle('is-list', isList());
      if (!isList()) document.body.classList.remove('list-search', 'sort-open');
      else if ($('search').value) document.body.classList.add('list-search');
    }).observe(document.getElementById('view') || document.body, { childList: true });
    // swipe in from the left edge to open the categories
    let sx = null, sy = 0;
    document.addEventListener('touchstart', e => { const t = e.touches[0]; sx = $('chips') && t.clientX < 28 && matchMedia('(orientation: portrait)').matches ? t.clientX : null; sy = t.clientY; }, { passive: true });
    document.addEventListener('touchmove', e => { if (sx === null) return; const t = e.touches[0]; if (t.clientX - sx > 50 && Math.abs(t.clientY - sy) < 40) { openCats(true); sx = null; } }, { passive: true });
  }

  /* ---------- home: the banner turns through the newest series ---------- */
  const plotCache = new Map();
  let heroTimer = null;
  function heroCarousel() {
    const hero = document.querySelector('.home-hero');
    clearInterval(heroTimer);
    if (!hero || hero.dataset.car || !S.libs.series) return;
    hero.dataset.car = '1';
    const list = sortedItems('series', 'new').filter(it => !itemLocked('series', it) && it.cover).slice(0, 5);
    if (list.length < 2) return;
    const first = hero.querySelector('[data-series]');
    let idx = Math.max(0, list.findIndex(it => first && String(it.series_id) === first.dataset.series));
    const dots = document.createElement('div');
    dots.className = 'hero-dots';
    dots.innerHTML = list.map((_, i) => `<button aria-label="العمل ${i + 1}" data-hd="${i}"></button>`).join('');
    hero.appendChild(dots);
    const mark = () => dots.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === idx));
    mark();
    const show = i => {
      idx = (i + list.length) % list.length;
      const it = list[idx], src = imgUrl(it.cover);
      const bg = hero.querySelector('.bg');
      const img = new Image(); img.alt = ''; img.className = 'fresh'; img.src = src;
      img.onload = () => { bg.appendChild(img); requestAnimationFrame(() => img.classList.add('in')); setTimeout(() => [...bg.querySelectorAll('img')].slice(0, -1).forEach(x => x.remove()), 1300); };
      const inner = hero.querySelector('.in');
      inner.classList.add('swap');
      setTimeout(() => {
        const ph = hero.querySelector('.in .poster'); if (ph) ph.innerHTML = posterHtml(it.cover);
        hero.querySelector('h1').textContent = it.name;
        const meta = hero.querySelector('.meta');
        if (meta) meta.textContent = ['مسلسل', addedAt(it) ? 'أضيف ' + fmtDate(addedAt(it)) : '', ratingOf(it) ? '★ ' + ratingOf(it).toFixed(1) : ''].filter(Boolean).join('، ');
        const tag = hero.querySelector('.tag'); if (tag) tag.textContent = isNew('series', it) ? 'جديد على اشتراكك' : 'أحدث المسلسلات';
        const btn = hero.querySelector('[data-series]'); if (btn) btn.dataset.series = it.series_id;
        const plot = $('heroPlot');
        if (plot) {
          plot.textContent = plotCache.get(it.series_id) || '';
          if (!plotCache.has(it.series_id)) x('api?action=get_series_info&series_id=' + encodeURIComponent(it.series_id)).then(r => {
            const t = (r && r.info && (r.info.plot || r.info.description)) || ''; plotCache.set(it.series_id, t);
            if (list[idx] === it && $('heroPlot')) $('heroPlot').textContent = t;
          }).catch(() => plotCache.set(it.series_id, ''));
        }
        inner.classList.remove('swap');
        mark();
      }, 260);
    };
    dots.onclick = e => { const b = e.target.closest('[data-hd]'); if (!b) return; show(+b.dataset.hd); restart(); };
    const restart = () => { clearInterval(heroTimer); heroTimer = setInterval(() => { if (!document.hidden && document.contains(hero)) show(idx + 1); else if (!document.contains(hero)) clearInterval(heroTimer); }, 8000); };
    restart();
    // swipe the banner sideways to change it
    let hx = null;
    hero.addEventListener('touchstart', e => { hx = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', e => { if (hx === null) return; const dx = e.changedTouches[0].clientX - hx; hx = null; if (Math.abs(dx) > 50) { show(idx + (dx < 0 ? -1 : 1)); restart(); } }, { passive: true });
  }

  /* loading: grey posters with a soft shine instead of an empty screen */
  function skeleton() {
    const v = $('view'); if (!v) return;
    const empty = v.querySelector('.empty');
    if (!empty || !empty.querySelector('.spinner') || v.querySelector('.skel')) return;
    const sk = document.createElement('div');
    sk.className = 'skel';
    sk.innerHTML = '<div class="skel-hero"></div>' + '<div class="skel-row">' + '<i></i>'.repeat(8) + '</div>';
    empty.after(sk);
    empty.classList.add('with-skel');
  }
  new MutationObserver(() => { heroCarousel(); skeleton(); }).observe(document.getElementById('view') || document.body, { childList: true });

  /* the gold SENET mark as the app opens */
  (function intro() {
    if (sessionStorage.getItem('senet:intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    sessionStorage.setItem('senet:intro', '1');
    const o = document.createElement('div');
    o.className = 'and-intro';
    o.innerHTML = '<img src="logo-gold.png" alt=""><b>SENET</b><i></i>';
    const add = () => { document.body.appendChild(o); setTimeout(() => o.classList.add('out'), 1250); setTimeout(() => o.remove(), 1800); };
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
  })();

  /* a light tap of the vibration motor for meaningful actions */
  const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } };
  document.addEventListener('click', e => {
    if (TV) return;
    if (e.target.closest('[data-star], .chip[data-cat], .lp-box button')) buzz(10);
  }, true);

  /* ---------- TV: move focus with the remote's arrows ---------- */
  const FOCUSABLE = 'button:not([disabled]):not([hidden]), a[href], input:not([type=hidden]), select, [tabindex]:not([tabindex="-1"]), .card .open, .ch-open';
  function visible(el) { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && el.offsetParent !== null; }
  function scope() { const m = [...document.querySelectorAll('.picker, #notesPanel, #gsearch')].pop(); return m || document; }
  function move(dir) {
    const cur = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const all = [...scope().querySelectorAll(FOCUSABLE)].filter(visible);
    if (!cur || !all.includes(cur)) { const f = all.find(el => el.closest('#view')) || all[0]; if (f) focusEl(f); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestS = Infinity;
    for (const el of all) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main, side;
      if (dir === 'left') { if (b.right > a.left + 2) continue; main = a.left - b.right; side = Math.abs(dy); }
      else if (dir === 'right') { if (b.left < a.right - 2) continue; main = b.left - a.right; side = Math.abs(dy); }
      else if (dir === 'up') { if (b.bottom > a.top + 2) continue; main = a.top - b.bottom; side = Math.abs(dx); }
      else { if (b.top < a.bottom - 2) continue; main = b.top - a.bottom; side = Math.abs(dx); }
      const s = Math.max(0, main) + side * (dir === 'up' || dir === 'down' ? 0.6 : 2.2);
      if (s < bestS) { bestS = s; best = el; }
    }
    if (best) focusEl(best);
  }
  function focusEl(el) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    const card = el.closest('.card, .ch, .eprow'); if (card) card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
  document.addEventListener('keydown', e => {
    if (!TV) return;
    const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    const t = e.target;
    if (map[e.key]) {
      if (t && (t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) || (t && t.tagName === 'SELECT')) return;
      e.preventDefault(); e.stopPropagation(); move(map[e.key]);
    }
  }, true);
  document.addEventListener('focusin', e => { if (TV && e.target.closest && e.target.closest('.card')) e.target.closest('.card').classList.add('tvfocus'); }, true);
  document.addEventListener('focusout', e => { const c = e.target.closest && e.target.closest('.card'); if (c) c.classList.remove('tvfocus'); }, true);

  /* ---------- Android back button ---------- */
  function back() {
    const top = [...document.querySelectorAll('.picker')].pop();
    if (top) { if (top.__back) top.__back(); else top.remove(); return; }
    if ($('notesPanel')) { $('notesPanel').remove(); return; }
    if ($('gsearch')) { $('gsearch').remove(); return; }
    if (document.body.classList.contains('cats-open')) { openCats(false); return; }
    if (document.body.classList.contains('drawer-open')) { document.body.classList.remove('drawer-open'); return; }
    if ((S.view === 'moviePage' || S.view === 'seriesPage') && $('btnBack')) { $('btnBack').click(); return; }
    if (S.view !== 'new') { go('new'); return; }
    if (AppP) AppP.minimizeApp ? AppP.minimizeApp() : AppP.exitApp();
  }
  if (AppP) AppP.addListener('backButton', back);
  window.addEventListener('keydown', e => { if (!NATIVE && e.key === 'Escape' && TV) back(); });

  document.addEventListener('DOMContentLoaded', () => { phoneChrome(); });
  if (document.readyState !== 'loading') phoneChrome();
  window.SenetAndroid = { back, move };
})();

/* SENET on iPhone / iPad: VLC plays and downloads, the rest is the same app. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  document.documentElement.classList.add('web');
  document.body.classList.add('web');
  const VLC_STORE = 'https://apps.apple.com/app/vlc-media-player/id650377962';

  // ask VLC to play or download; if VLC does not open, it is probably not installed
  function vlc(action, url, name) {
    const q = 'url=' + encodeURIComponent(url) + (name ? '&filename=' + encodeURIComponent(name) : '');
    let left = false;
    const onHide = () => { left = true; };
    document.addEventListener('visibilitychange', onHide, { once: true });
    window.location.href = 'vlc-x-callback://x-callback-url/' + action + '?' + q;
    setTimeout(() => { if (!left && !document.hidden) noVlc(); }, 2200);
  }
  window.SenetVLC = vlc;

  function noVlc() {
    if ($('vlcHint')) return;
    const box = document.createElement('div');
    box.className = 'picker'; box.id = 'vlcHint';
    box.innerHTML = `<div class="pk-box pin-box"><h2>نحتاج تطبيق VLC</h2>
      <p>SENET على الآيفون والآيباد يشغّل الأفلام ويحمّلها عبر تطبيق VLC المجاني، لأنه يشغّل كل الصيغ.</p>
      <div class="row"><a class="btn primary" href="${VLC_STORE}" target="_blank" rel="noopener">تثبيت VLC من App Store</a><button class="btn" data-x>إغلاق</button></div></div>`;
    document.body.appendChild(box);
    box.onclick = e => { if (e.target === box || e.target.closest('[data-x]')) box.remove(); };
    box.__back = () => box.remove();
  }

  window.nativeOpenPlayer = function (opts) {
    if (!opts || !opts.url) return;
    vlc('stream', opts.url);
    // VLC remembers the exact spot; SENET keeps the title in "continue watching"
    if (!opts.live && opts.key) {
      const pr = S.progress[opts.key];
      try { saveProgress(opts.key, pr && pr.t > 1 ? pr.t : 1, pr ? pr.d : 0); } catch (e) { }
    }
  };

  /* settings: what applies on iPhone / iPad */
  function webSettings() {
    const v = $('view'); if (!v || S.view !== 'settings') return;
    const about = $('andAbout');
    if (about && !about.dataset.web) {
      about.dataset.web = '1';
      about.innerHTML = `<h2>عن التطبيق</h2><p>SENET على ${/iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && !/iPhone/.test(navigator.userAgent) ? 'الآيباد' : 'الآيفون'}.</p>
        <p class="hint">التشغيل والتحميل عبر تطبيق VLC، وVLC يتذكر أين توقفت في كل فيديو. الأفلام المحمّلة تجدها داخل VLC وتعمل بدون إنترنت.</p>
        <p class="hint">${window.SENET_STANDALONE ? 'التطبيق مضاف إلى الشاشة الرئيسية.' : 'للحصول على أفضل تجربة: اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية».'}</p>
        <p><a class="btn" href="${VLC_STORE}" target="_blank" rel="noopener">تطبيق VLC في App Store</a></p>`;
    }
  }
  new MutationObserver(webSettings).observe(document.getElementById('view') || document.body, { childList: true });

  /* the first time in Safari: show how to put SENET on the Home Screen */
  if (window.SENET_IOS && !window.SENET_STANDALONE && !localStorage.getItem('senet:a2hs')) {
    window.addEventListener('load', () => setTimeout(() => {
      const t = document.createElement('div');
      t.className = 'a2hs';
      t.innerHTML = `<b>أضف SENET إلى الشاشة الرئيسية</b><span>اضغط زر المشاركة <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7"/></svg> في الأسفل، ثم «إضافة إلى الشاشة الرئيسية».</span><button aria-label="إغلاق">×</button>`;
      t.querySelector('button').onclick = () => { localStorage.setItem('senet:a2hs', '1'); t.remove(); };
      document.body.appendChild(t);
    }, 1500));
  }
})();

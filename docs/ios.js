/* SENET on iPhone / iPad (web app on the Home Screen): set before the engine loads. */
window.SENET_WEB = true;
window.SENET_VERSION = window.SENET_VERSION || 'ويب';
(function () {
  const ua = navigator.userAgent;
  window.SENET_IOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  window.SENET_STANDALONE = !!(window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
})();

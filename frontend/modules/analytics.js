/* BankNews: admin paneldagi "nechta odam foydalanmoqda" statistikasi uchun anonim ping (docs/web-contract.md §1).
   Telegram ichida ochilsa — platforma "tg_miniapp", boshqa joyda (telefon brauzeri / PWA) — "mobile".
   IP yoki shaxsiy maʼlumot yuborilmaydi: tasodifiy qurilma ID, boʻlim, til, qurilma turi.
   Kirgan foydalanuvchini server Bearer tokendan oʻzi aniqlaydi. Xato boʻlsa jim — ilova ishiga taʼsir qilmaydi. */
(function () {
  'use strict';

  var HEARTBEAT_MS = 60000;
  var MIN_GAP_MS = 30000; // bir boʻlim uchun 30 s ichida qayta yubormaymiz (server ham dedupe qiladi)
  var lastPath = '';
  var lastSent = 0;

  function apiBase() {
    var api = window.BankNewsAPI;
    return (api && api.API_BASE) || 'https://banknews-bot.onrender.com';
  }

  function inTelegram() {
    var tg = window.Telegram && window.Telegram.WebApp;
    return !!(tg && tg.initData);
  }

  function visitorId() {
    try {
      var id = localStorage.getItem('bn_vid');
      if (!id) {
        id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
        localStorage.setItem('bn_vid', id);
      }
      return id;
    } catch (_) {
      // localStorage yopiq — sessiya davomida bitta ID
      window.__bnVid = window.__bnVid || String(Date.now()) + Math.random().toString(16).slice(2);
      return window.__bnVid;
    }
  }

  function currentPath() {
    var section = document.querySelector('.sec.on');
    return '/' + (section && section.id ? section.id : 'home');
  }

  function deviceType() {
    return window.matchMedia && window.matchMedia('(max-width: 768px), (pointer: coarse)').matches ? 'mobile' : 'desktop';
  }

  async function authHeader() {
    try {
      var token = window.getAuthToken ? await window.getAuthToken() : null;
      return token ? { Authorization: 'Bearer ' + token } : {};
    } catch (_) {
      return {};
    }
  }

  async function track(force) {
    if (document.visibilityState === 'hidden') return;
    var path = currentPath();
    var now = Date.now();
    if (!force && path === lastPath && now - lastSent < MIN_GAP_MS) return;
    lastPath = path;
    lastSent = now;
    var state = window.__BN_STATE || {};
    var body = {
      visitor_id: visitorId(),
      platform: inTelegram() ? 'tg_miniapp' : 'mobile',
      path: path,
      lang: state.LANG || 'uz',
      device: deviceType()
    };
    try {
      var headers = Object.assign({ 'Content-Type': 'application/json' }, await authHeader());
      await fetch(apiBase() + '/api/track', { method: 'POST', headers: headers, body: JSON.stringify(body), keepalive: true });
    } catch (_) {
      // statistika ishlamasa ham foydalanuvchiga hech narsa koʻrsatilmaydi
    }
  }

  function start() {
    // Telegram SDK va ilova holati yuklanishiga ulgursin
    setTimeout(function () { track(true); }, 1500);
    setInterval(function () { track(true); }, HEARTBEAT_MS);
    // Boʻlim almashganda (pastki menyu) — yangi yoʻl bilan
    document.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('[data-nav]')) setTimeout(function () { track(false); }, 400);
    }, true);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') track(false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.BankNewsAnalytics = Object.freeze({ track: track });
})();

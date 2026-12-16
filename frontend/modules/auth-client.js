/* BankNews authentication core.
 * Telegram and Firebase session mechanics live here; app.js owns auth UI.
 */
(function () {
  'use strict';

  var tgClient = window.Telegram && window.Telegram.WebApp;
  var inTelegram = !!(tgClient && tgClient.initData);
  var currentUser = null;
  var firebaseUser = null;
  var firebaseApp = null;
  var firebaseAuth = null;
  var telegramRequest = null;
  var firebaseLoading = null;
  var firebaseConfig = {
    apiKey: 'AIzaSyBPJqOEn-pYj0sWBF5izo-BY00X6eJlNNo',
    authDomain: 'banknews-c4bca.firebaseapp.com',
    projectId: 'banknews-c4bca',
    storageBucket: 'banknews-c4bca.firebasestorage.app',
    messagingSenderId: '705101581122',
    appId: '1:705101581122:web:e2b9405fbfc4182e5756db',
    measurementId: 'G-0N2LYBBBCN',
  };
  var firebaseSdk = [
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  ];

  function state() { return window.__BN_STATE || {}; }
  function updateUi() { if (typeof window._syncAuthUI === 'function') window._syncAuthUI(); }
  function error(message, opts) { return new window.NetError(message, opts); }

  function setAuthUser(user) {
    currentUser = user || null;
    updateUi();
  }

  function telegramUser() {
    var user = tgClient && tgClient.initDataUnsafe && tgClient.initDataUnsafe.user;
    if (!user) return null;
    return {
      uid: 'tg:' + user.id,
      telegram_id: user.id,
      name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Telegram foydalanuvchi',
      username: user.username || '',
      photo_url: user.photo_url || '',
      is_admin: false,
      provider: 'telegram',
      verified: false,
    };
  }

  async function telegramLogin() {
    if (!inTelegram) return false;
    if (telegramRequest) return telegramRequest;
    telegramRequest = (async function () {
      var unsafe = telegramUser();
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem('bn_tg_user') || 'null'); } catch (_) {}
      var sameUser = cached && unsafe && String(cached.telegram_id) === String(unsafe.telegram_id);
      if (sameUser && localStorage.getItem('bn_tg_token')) {
        setAuthUser(Object.assign({}, cached, { provider: 'telegram', verified: true }));
      } else {
        try { localStorage.removeItem('bn_tg_token'); localStorage.removeItem('bn_tg_user'); } catch (_) {}
        setAuthUser(unsafe);
      }
      try {
        var data = await window.apiFetch('/api/auth/telegram', {
          method: 'POST',
          body: { initData: tgClient.initData },
          timeout: 30000,
          slowHint: false,
        });
        if (typeof data.token !== 'string' || !data.token.startsWith('tg.')) {
          throw error('Server javobi noto\'g\'ri');
        }
        var user = Object.assign({}, unsafe || {}, data.user || {}, {
          provider: 'telegram',
          verified: true,
          is_admin: !!(data.user && data.user.is_admin),
        });
        try {
          localStorage.setItem('bn_tg_token', data.token);
          localStorage.setItem('bn_tg_user', JSON.stringify(user));
        } catch (_) {}
        state().AUTH_ERR = '';
        setAuthUser(user);
        return true;
      } catch (caught) {
        state().AUTH_ERR = caught.message;
        state().TG_LOGIN_FAIL_AT = Date.now();
        updateUi();
        return false;
      }
    })().finally(function () { telegramRequest = null; });
    return telegramRequest;
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = resolve;
      script.onerror = function () { reject(error('Kirish moduli yuklanmadi. Internetni tekshiring')); };
      document.head.appendChild(script);
    });
  }

  async function onFirebaseAuth(user) {
    firebaseUser = user || null;
    if (!user) {
      try { localStorage.removeItem('bn_fb_signed'); } catch (_) {}
      setAuthUser(null);
      return;
    }
    try { localStorage.setItem('bn_fb_signed', '1'); } catch (_) {}
    var base = {
      uid: user.uid,
      name: user.displayName || user.email || 'Foydalanuvchi',
      email: user.email || '',
      photo_url: user.photoURL || '',
      is_admin: false,
      provider: user.providerData && user.providerData[0] ? user.providerData[0].providerId : 'google.com',
      // Pochta + parol foydalanuvchisi pochtasini tasdiqlaganmi (email-auth.js eslatma ko'rsatadi)
      email_verified: !!user.emailVerified,
      verified: false,
    };
    setAuthUser(base);
    window.apiFetch('/api/auth/verify', {
      method: 'POST',
      body: { token: await user.getIdToken() },
      timeout: 30000,
      slowHint: false,
    }).then(async function (data) {
      if (firebaseUser !== user) return;
      state().AUTH_ERR = '';
      setAuthUser(Object.assign({}, base, data.user || {}, {
        provider: base.provider,
        // Server ismni bo'sh qaytarsa (token ichida "name" yo'q) — Firebase'dagi ism saqlanadi
        name: (data.user && data.user.name) || base.name,
        email_verified: base.email_verified,
        verified: true,
        is_admin: !!(data.user && data.user.is_admin),
      }));
    }).catch(function (caught) {
      state().AUTH_ERR = caught.message;
      updateUi();
    });
  }

  function loadFirebase() {
    if (firebaseAuth) return Promise.resolve(true);
    if (firebaseLoading) return firebaseLoading;
    firebaseLoading = (async function () {
      if (typeof window.firebase === 'undefined') {
        for (var i = 0; i < firebaseSdk.length; i += 1) await loadScript(firebaseSdk[i]);
      }
      firebaseApp = window.firebase.apps && window.firebase.apps.length
        ? window.firebase.app()
        : window.firebase.initializeApp(firebaseConfig);
      firebaseAuth = window.firebase.auth();
      firebaseAuth.onAuthStateChanged(onFirebaseAuth);
      return true;
    })().catch(function (caught) {
      firebaseLoading = null;
      throw caught;
    });
    return firebaseLoading;
  }

  // Pochta tasdiqlangandan yoki ism o'zgargandan keyin: Firebase foydalanuvchisi va ID token
  // yangilanadi, so'ng serverdagi profil (is_admin ham) qayta olinadi
  async function refreshFirebaseUser() {
    if (!firebaseAuth || !firebaseAuth.currentUser) return null;
    var user = firebaseAuth.currentUser;
    await user.reload();
    await user.getIdToken(true);
    await onFirebaseAuth(firebaseAuth.currentUser);
    return firebaseAuth.currentUser;
  }

  async function getAuthToken() {
    if (inTelegram) {
      try { return localStorage.getItem('bn_tg_token') || null; } catch (_) { return null; }
    }
    if (firebaseUser) {
      try { return await firebaseUser.getIdToken(); } catch (_) { return null; }
    }
    return null;
  }

  function initAuth() {
    if (inTelegram) { telegramLogin(); return; }
    var signed = false;
    try { signed = localStorage.getItem('bn_fb_signed') === '1'; } catch (_) {}
    if (!signed) return;
    var restore = function () { loadFirebase().catch(function () {}); };
    if ('requestIdleCallback' in window) window.requestIdleCallback(restore, { timeout: 3000 });
    else setTimeout(restore, 1500);
  }

  Object.defineProperties(window, {
    IN_TG: { configurable: true, get: function () { return inTelegram; } },
    authUser: { configurable: true, get: function () { return currentUser; } },
    fbUser: {
      configurable: true,
      get: function () { return firebaseUser; },
      set: function (value) { firebaseUser = value; },
    },
    _fbAuth: { configurable: true, get: function () { return firebaseAuth; } },
    _setAuthUser: { configurable: true, value: setAuthUser },
    tgLogin: { configurable: true, value: telegramLogin },
    loadFirebase: { configurable: true, value: loadFirebase },
    refreshFirebaseUser: { configurable: true, value: refreshFirebaseUser },
    getAuthToken: { configurable: true, value: getAuthToken },
    _initAuth: { configurable: true, value: initAuth },
  });
  window.__BN_AUTH_CONTEXT = function () { return { inTelegram: inTelegram }; };
  window.BankNewsAuth = Object.freeze({
    getAuthToken: getAuthToken,
    loadFirebase: loadFirebase,
    refreshUser: refreshFirebaseUser,
    loginTelegram: telegramLogin,
    init: initAuth,
  });
})();
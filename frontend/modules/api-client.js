/* BankNews transport layer. Auth callbacks are resolved at request time. */
(function () {
  'use strict';

  var API_BASE = (function () {
    try {
      var value = (localStorage.getItem('bn_api_base') || '').trim().replace(/\/+$/, '');
      if (/^https?:\/\//i.test(value)) return value;
    } catch (_) {}
    return 'https://banknews-bot.onrender.com';
  })();

  function NetError(message, opts) {
    opts = opts || {};
    Error.call(this, message);
    this.name = 'NetError';
    this.message = message;
    this.status = opts.status || 0;
    this.code = opts.code || '';
    this.data = opts.data || null;
  }
  NetError.prototype = Object.create(Error.prototype);
  NetError.prototype.constructor = NetError;

  function linkSignal(controller, signal) {
    if (!signal) return;
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', function () { controller.abort(); }, { once: true });
  }

  async function fetchJSON(url, opts) {
    opts = opts || {};
    var timeout = opts.timeout === undefined ? 8000 : opts.timeout;
    var signal = opts.signal;
    var init = Object.assign({}, opts);
    delete init.timeout; delete init.signal;
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeout);
    linkSignal(controller, signal);
    try {
      var response = await fetch(url, Object.assign({}, init, { signal: controller.signal }));
      var data = null;
      try { data = await response.json(); } catch (_) { if (controller.signal.aborted) throw _; }
      if (!response.ok) throw new NetError('Server xatosi (' + response.status + ')', {
        status: response.status, code: 'HTTP', data: data
      });
      return data;
    } catch (error) {
      if (error instanceof NetError) throw error;
      if (signal && signal.aborted) throw new NetError('Bekor qilindi', { code: 'ABORTED' });
      if (controller.signal.aborted) throw new NetError('Javob kutish vaqti tugadi', { code: 'TIMEOUT' });
      throw new NetError('Tarmoqqa ulanib bo\'lmadi', { code: 'NETWORK' });
    } finally {
      clearTimeout(timer);
    }
  }

  var slowCount = 0;
  function slowHint(delta) {
    slowCount = Math.max(0, slowCount + delta);
    if (typeof window.showToast !== 'function') return;
    if (slowCount > 0) window.showToast('Server uyg\'onmoqda... biroz kuting', { id: 'slow', ms: 0 });
    else if (typeof window.hideToast === 'function') window.hideToast('slow');
  }

  function apiErrorMessage(error) {
    var server = error.data && typeof error.data.error === 'string' ? error.data.error : '';
    if (error.code === 'NO_AUTH') return error.message;
    if (error.code === 'TIMEOUT') return 'Server javob bermadi. Birozdan so\'ng qayta urinib ko\'ring';
    if (error.code === 'NETWORK') return 'Server bilan ulanib bo\'lmadi';
    if (error.status === 401 || error.status === 403) return server || 'Ruxsat yo\'q. Hisobingizga qayta kiring';
    if (error.status === 404 || error.status === 405) return 'Bu xizmat serverda hali ishga tushmagan';
    if (error.status === 429) return 'Juda ko\'p so\'rov. Birozdan so\'ng urinib ko\'ring';
    if (error.status >= 500) return server || 'Serverda xatolik. Keyinroq urinib ko\'ring';
    return server || error.message || 'Noma\'lum xato';
  }

  async function apiFetch(path, opts) {
    opts = opts || {};
    var method = opts.method || 'GET';
    var body = opts.body;
    var auth = opts.auth || false;
    var timeout = opts.timeout === undefined ? 15000 : opts.timeout;
    var signal = opts.signal;
    var showSlow = opts.slowHint !== false;
    var retried = opts._retried || false;
    var headers = {};
    var payload;
    if (body !== undefined) {
      if (typeof FormData !== 'undefined' && body instanceof FormData) payload = body;
      else { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    }
    var hinted = false;
    var hintTimer = showSlow ? setTimeout(function () { hinted = true; slowHint(1); }, 3500) : null;
    try {
      if (auth) {
        var token = await (window.getAuthToken && window.getAuthToken());
        if (!token) throw new NetError('Avval hisobingizga kiring', { code: 'NO_AUTH', status: 401 });
        headers.Authorization = 'Bearer ' + token;
      }
      var data = await fetchJSON(API_BASE + path, { method: method, headers: headers, body: payload, timeout: timeout, signal: signal });
      if (!data || data.ok === false) throw new NetError('', { code: 'API', status: 200, data: data });
      return data;
    } catch (error) {
      var err = error instanceof NetError ? error : new NetError('', { code: 'NETWORK' });
      var state = window.__BN_STATE || {};
      var context = window.__BN_AUTH_CONTEXT ? window.__BN_AUTH_CONTEXT() : {};
      var recent = Date.now() - (state.TG_LOGIN_FAIL_AT || 0) < 60000;
      if (auth && err.status === 401 && context.inTelegram && !retried && !recent
        && typeof window.tgLogin === 'function' && await window.tgLogin()) {
        return apiFetch(path, Object.assign({}, opts, { _retried: true }));
      }
      if (err.code !== 'ABORTED' && err.code !== 'NO_AUTH') err.message = apiErrorMessage(err);
      if (err.code === 'NO_AUTH' && context.inTelegram) err.message = state.AUTH_ERR || 'Telegram orqali kirish amalga oshmadi';
      throw err;
    } finally {
      if (hintTimer) clearTimeout(hintTimer);
      if (hinted) slowHint(-1);
    }
  }

  window.NetError = NetError;
  window.fetchJSON = fetchJSON;
  window.apiFetch = apiFetch;
  window.BankNewsAPI = Object.freeze({ API_BASE: API_BASE, NetError: NetError, fetchJSON: fetchJSON, apiFetch: apiFetch });
})();
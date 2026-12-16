/* BankNews market data client
 * Fetches bank/CBU data and updates the shared application state.
 * Rendering remains in app.js and is invoked through runtime callbacks.
 */
(function () {
  'use strict';

  var BANKS_URL = 'https://raw.githubusercontent.com/sherzodbekhome/bankNews-app/main/backend/banks_data.json';
  var BANKS_LOCAL = '../backend/banks_data.json';
  var CBU_URL = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/';
  var CBU_CURRENCIES = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'KZT', 'TRY', 'JPY', 'CHF'];
  var METALS = ['XAU', 'XAG', 'XPT', 'XPD'];
  var request = null;
  var requestedAt = 0;
  var cachedData = null;

  function state() { return window.__BN_STATE || {}; }
  function localHost() { return /^(localhost|127\.0\.0.1)$/.test(location.hostname); }
  function sources() { return localHost() ? [BANKS_LOCAL, BANKS_URL] : [BANKS_URL, BANKS_LOCAL]; }
  function call(name) {
    if (typeof window[name] === 'function') return window[name].apply(window, Array.prototype.slice.call(arguments, 1));
  }

  function applyMetals(value, updated) {
    var current = {};
    if (value && typeof value === 'object') {
      METALS.forEach(function (symbol) {
        var usd = Number(value[symbol] && value[symbol].usd);
        if (usd > 0) current[symbol] = { usd: usd, change: Number(value[symbol].change) || 0 };
      });
    }
    if (Object.keys(current).length) {
      state().METALS = current;
      state().METALS_UPDATED = updated || null;
    }
    state().METALS_CHECKED = true;
  }

  function applyBanksData(payload) {
    var appState = state();
    appState.BANK_RATES = payload.data;
    if (typeof window.__BN_SET_HISTORY === 'function') window.__BN_SET_HISTORY(Array.isArray(payload.history) ? payload.history : []);
    applyMetals(payload.metals, payload.metals_updated);
    if (payload.updated) {
      appState.DATA_UPDATED = payload.updated;
      var stamp = document.getElementById('bankListUpdated');
      if (stamp && typeof window._fmtStamp === 'function') stamp.textContent = window._fmtStamp(payload.updated) + ' yangilandi';
    }
    call('renderChartFromHistory');
  }

  function fetchBanksData(options) {
    options = options || {};
    var force = options.force || false;
    if (request) return request;
    if (!force && cachedData && Date.now() - requestedAt < 60000) return Promise.resolve(cachedData);
    request = (async function () {
      var list = sources();
      for (var i = 0; i < list.length; i += 1) {
        try {
          var data = await window.fetchJSON(list[i], { timeout: 8000, cache: 'no-cache' });
          if (data && data.ok && data.data && Object.keys(data.data).length) {
            cachedData = data;
            requestedAt = Date.now();
            return data;
          }
        } catch (_) {}
      }
      throw new window.NetError('Bank kurslari yuklanmadi', { code: 'NETWORK' });
    })().finally(function () { request = null; });
    return request;
  }

  async function loadBankRates(options) {
    try {
      applyBanksData(await fetchBanksData(options));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function fetchCBUOfficial() {
    var data = await window.fetchJSON(CBU_URL, { timeout: 6000 });
    if (!Array.isArray(data)) throw new window.NetError('CBU javobi noto\'g\'ri');
    var rates = {};
    CBU_CURRENCIES.forEach(function (currency) {
      var entry = data.find(function (item) { return item.Ccy === currency; });
      var rate = Number(entry && entry.Rate);
      if (rate > 0) {
        var diff = Number(entry.Diff) || 0;
        rates[currency] = { rate: rate, diff: diff, diff_pct: Math.round(diff / rate * 10000) / 100 };
      }
    });
    if (!rates.USD) throw new window.NetError('CBU kursi topilmadi');
    return rates;
  }

  function cbuFromBanksData(data) {
    var result = {};
    Object.keys((data && data.cbu) || {}).forEach(function (currency) {
      var rate = Number(data.cbu[currency]);
      if (!(rate > 0)) return;
      var history = (data.history || []).filter(function (item) { return item[currency] != null; });
      var previous = history.length >= 2 ? Number(history[history.length - 2][currency]) : 0;
      var diff = previous > 0 ? Math.round((rate - previous) * 100) / 100 : 0;
      result[currency] = {
        rate: rate,
        diff: diff,
        diff_pct: previous > 0 ? Math.round(diff / rate * 10000) / 100 : 0,
      };
    });
    return result;
  }

  async function loadCBU(options) {
    options = options || {};
    var result = await Promise.allSettled([fetchCBUOfficial(), fetchBanksData(options)]);
    var cbuResult = result[0];
    var banksResult = result[1];
    var banksOk = banksResult.status === 'fulfilled';
    if (banksOk) applyBanksData(banksResult.value);

    var rates = cbuResult.status === 'fulfilled' ? cbuResult.value : null;
    if (!rates && banksOk) {
      var fallback = cbuFromBanksData(banksResult.value);
      if (fallback.USD) rates = fallback;
    }
    if (rates) {
      state().CBU = rates;
      state().USD_UZS = rates.USD.rate;
    }

    if (Object.keys(state().CBU).length) {
      call('renderCBU');
    } else {
      var loading = document.getElementById('v-load');
      var body = document.getElementById('v-body');
      if (loading) loading.style.display = 'none';
      if (body) body.style.display = 'block';
      var list = document.getElementById('cbuList');
      if (list) list.innerHTML = '<div class="ltxt" style="padding:12px 15px">⚠️ Markaziy bank ma\'lumotlari yuklanmadi</div>';
      call('renderBankTable');
    }

    var ok = !!rates || banksOk;
    if (ok) {
      state().FETCHED_AT = Date.now();
      call('saveCache');
    }
    call('_setStaleBadge', !ok);
    call('_rerenderRateDependents');
    return ok;
  }

  window.fetchBanksData = fetchBanksData;
  window.loadBankRates = loadBankRates;
  window.loadCBU = loadCBU;
  window.BankNewsMarketData = Object.freeze({
    fetchBanksData: fetchBanksData,
    loadBankRates: loadBankRates,
    loadCBU: loadCBU,
  });
})();
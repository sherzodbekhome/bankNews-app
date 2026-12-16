/* BankNews calculator reference data.
 * Rates are intentionally isolated from calculator UI and formulas.
 */
(function () {
  'use strict';

  var RATES_AS_OF = '2026 holatiga';
  var DEP_BANKS = [
    { name: 'Anorbank', dep: 25.5, minAmt: 500000 },
    { name: 'TBC Bank', dep: 25, minAmt: 1000000 },
    { name: 'Kapitalbank', dep: 24, minAmt: 1000000 },
    { name: 'Davr bank', dep: 24, minAmt: 500000 },
    { name: 'Hamkorbank', dep: 23.5, minAmt: 1000000 },
    { name: 'Ipak Yuli Bank', dep: 23, minAmt: 1000000 },
    { name: 'Trastbank', dep: 23, minAmt: 500000 },
    { name: 'Agrobank', dep: 22, minAmt: 500000 },
    { name: 'Asakabank', dep: 22, minAmt: 1000000 },
    { name: 'Xalq Banki', dep: 21, minAmt: 500000 },
    { name: 'Ziraat Bank', dep: 20, minAmt: 1000000 },
    { name: 'O\u2018zsanoatqurilishbank', dep: 20, minAmt: 500000 },
  ];
  var KRED_BANKS = [
    { name: 'Xalq Banki', kred: 22, max: 500000000 },
    { name: 'Agrobank', kred: 23, max: 200000000 },
    { name: 'Asakabank', kred: 24, max: 300000000 },
    { name: 'O\u2018zsanoatqurilishbank', kred: 24, max: 200000000 },
    { name: 'TBC Bank', kred: 25, max: 150000000 },
    { name: 'Ipak Yuli Bank', kred: 25, max: 200000000 },
    { name: 'Kapitalbank', kred: 26, max: 250000000 },
    { name: 'Hamkorbank', kred: 26, max: 200000000 },
    { name: 'Davr bank', kred: 27, max: 100000000 },
    { name: 'Trastbank', kred: 27, max: 100000000 },
    { name: 'Anorbank', kred: 28, max: 150000000 },
  ];

  var CPICK_ITEMS = [
    { code: 'USD', name: 'AQSH dollari', type: 'fiat' }, { code: 'EUR', name: 'Evro', type: 'fiat' },
    { code: 'RUB', name: 'Rossiya rubli', type: 'fiat' }, { code: 'GBP', name: 'Britaniya funti', type: 'fiat' },
    { code: 'CNY', name: 'Xitoy yuani', type: 'fiat' }, { code: 'KZT', name: 'Qozogiston tengesi', type: 'fiat' },
    { code: 'UZS', name: "O'zbek so'mi", type: 'fiat' }, { code: 'BTC', name: 'Bitcoin', type: 'crypto' },
    { code: 'ETH', name: 'Ethereum', type: 'crypto' }, { code: 'USDT', name: 'Tether (USDT)', type: 'crypto' },
    { code: 'TON', name: 'TON', type: 'crypto' }, { code: 'SOL', name: 'Solana', type: 'crypto' },
    { code: 'XAU', name: 'Oltin (Gold)', type: 'metal' },
  ];
  var CPICK_GROUPS = [
    { label: '\u{1F4B1} Valyutalar', type: 'fiat' },
    { label: '\u20BF Kriptovalyuta', type: 'crypto' },
    { label: '\u{1F3C5} Qimmatli metallar', type: 'metal' },
  ];
  var ALL_CALC_MODES = ['valyuta', 'kredit', 'depozit', 'maosh', 'bankcomp', 'maqsad', 'foyda', 'stavkadep', 'stavkakred'];
  var CALC_MODE_LABELS = {
    valyuta: 'Valyuta konvertatsiyasi', kredit: 'Kredit kalkulyatori', depozit: 'Depozit kalkulyatori',
    maosh: 'Mehnat haqi kalkulyatori', bankcomp: 'Bank kurslari taqqoslamasi', maqsad: 'Moliyaviy maqsad rejalashtiruvchi',
    foyda: 'Investitsiya P&L tahlili', stavkadep: 'Depozit stavkalari taqqoslamasi', stavkakred: 'Kredit stavkalari taqqoslamasi',
  };
  function freezeItems(items) {
    return Object.freeze(items.map(function (item) { return Object.freeze(item); }));
  }
  window.RATES_AS_OF = RATES_AS_OF;
  window.DEP_BANKS = freezeItems(DEP_BANKS);
  window.KRED_BANKS = freezeItems(KRED_BANKS);
  window.CPICK_ITEMS = freezeItems(CPICK_ITEMS);
  window.CPICK_GROUPS = freezeItems(CPICK_GROUPS);
  window.ALL_CALC_MODES = Object.freeze(ALL_CALC_MODES);
  window.CALC_MODE_LABELS = Object.freeze(CALC_MODE_LABELS);
  window.BankNewsCalculatorData = Object.freeze({
    RATES_AS_OF: RATES_AS_OF,
    DEP_BANKS: window.DEP_BANKS,
    KRED_BANKS: window.KRED_BANKS,
    CPICK_ITEMS: window.CPICK_ITEMS,
    CPICK_GROUPS: window.CPICK_GROUPS,
    ALL_CALC_MODES: window.ALL_CALC_MODES,
    CALC_MODE_LABELS: window.CALC_MODE_LABELS,
  });
})();
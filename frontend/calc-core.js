// ═══════════════════════════════════════════════════════════════
// CALC CORE — kalkulyatorlarning sof (DOM'siz) matematikasi.
// Brauzerda `window.CalcCore`, Node'da `require('./calc-core.js')` orqali ishlaydi,
// shuning uchun formulalarni `node --test frontend/tests` bilan tekshirish mumkin.
// ═══════════════════════════════════════════════════════════════
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CalcCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Soliq stavkalari bitta joyda va sanasi bilan — qonun o'zgarsa faqat shu yer yangilanadi.
  const TAX_CONFIG = Object.freeze({
    asOf: '2026',
    // Jismoniy shaxslar daromad solig'i (Soliq kodeksi, 2019 yildan beri 12%).
    ndfl: 0.12,
    // INPS (shaxsiy jamg'arib boriladigan pensiya hisobvarag'i) — 0,1%.
    // U 12% soliqning ICHIDAN ajratiladi, ustiga qo'shilmaydi: qo'lga tegadigan = 88%.
    inps: 0.001,
    // Mehnatga haq to'lashning eng kam miqdori. Manba: gov.uz yangiligi
    // (2026-06-23, "1-sentyabrdan ... 1 mln 360 ming so'm"). Yangi farmon chiqsa yangilang.
    minWage: 1360000,
    minWageAsOf: '2026-09-01',
    // O'rtacha ish kunlari soni (kunlik maosh uchun taxminiy bo'luvchi).
    workDaysPerMonth: 21,
  });

  const isPos = v => typeof v === 'number' && isFinite(v) && v > 0;
  const isNonNeg = v => typeof v === 'number' && isFinite(v) && v >= 0;

  // Muddat faqat butun oy bo'lishi kerak — 12.5 oylik kredit grafigi ma'nosiz.
  function validTerm(months, max = 600) {
    return Number.isInteger(months) && months > 0 && months <= max;
  }

  // ── KREDIT ──
  // Annuitet: har oy bir xil to'lov. Stavka 0% bo'lsa (muddatli to'lov) — oddiy bo'lish.
  function loanAnnuity({ principal, months, annualRate }) {
    if (!isPos(principal) || !validTerm(months) || !isNonNeg(annualRate) || annualRate > 300) return null;
    const r = annualRate / 100 / 12;
    const monthly = r === 0 ? principal / months : principal * r / (1 - Math.pow(1 + r, -months));
    if (!isFinite(monthly)) return null;
    const schedule = [];
    let balance = principal;
    for (let i = 1; i <= months; i++) {
      const interest = balance * r;
      // Oxirgi oyda yaxlitlash qoldig'i qolmasligi uchun asosiy qarz to'liq yopiladi
      const principalPart = i === months ? balance : monthly - interest;
      balance = Math.max(0, balance - principalPart);
      schedule.push({ month: i, payment: principalPart + interest, principal: principalPart, interest, balance });
    }
    const total = schedule.reduce((s, x) => s + x.payment, 0);
    return { type: 'annuity', monthly, first: monthly, last: monthly, total, interest: total - principal, schedule };
  }

  // Differensial: asosiy qarz teng bo'linadi, foiz qoldiqqa hisoblanadi — to'lov kamayib boradi.
  function loanDifferential({ principal, months, annualRate }) {
    if (!isPos(principal) || !validTerm(months) || !isNonNeg(annualRate) || annualRate > 300) return null;
    const r = annualRate / 100 / 12;
    const base = principal / months;
    const schedule = [];
    let balance = principal;
    for (let i = 1; i <= months; i++) {
      const interest = balance * r;
      const principalPart = i === months ? balance : base;
      balance = Math.max(0, balance - principalPart);
      schedule.push({ month: i, payment: principalPart + interest, principal: principalPart, interest, balance });
    }
    const total = schedule.reduce((s, x) => s + x.payment, 0);
    return {
      type: 'differential', monthly: schedule[0].payment,
      first: schedule[0].payment, last: schedule[months - 1].payment,
      total, interest: total - principal, schedule,
    };
  }

  // ── DEPOZIT ──
  // capitalize=true: foiz har oy asosiy summaga qo'shiladi (murakkab foiz).
  // capitalize=false: foiz faqat boshlang'ich summaga (oddiy foiz).
  // effectiveAnnual — haqiqiy yillik daromadlilik: (A/P)^(12/n) − 1.
  function deposit({ principal, months, annualRate, capitalize = true }) {
    if (!isPos(principal) || !validTerm(months) || !isNonNeg(annualRate) || annualRate > 300) return null;
    const r = annualRate / 100 / 12;
    const total = capitalize ? principal * Math.pow(1 + r, months) : principal * (1 + r * months);
    if (!isFinite(total)) return null;
    const effectiveAnnual = Math.pow(total / principal, 12 / months) - 1;
    return { total, profit: total - principal, effectiveAnnual, capitalize: !!capitalize };
  }

  // ── MAOSH ──
  // Brutto → netto. INPS 12% soliq ichidan ajratiladi, shuning uchun alohida ayirilmaydi.
  function salaryNet(gross, cfg = TAX_CONFIG) {
    if (!isPos(gross)) return null;
    const incomeTax = gross * cfg.ndfl;
    const inpsPart = gross * cfg.inps;
    return {
      gross,
      incomeTax,               // jami ushlanadigan soliq (12%)
      inpsPart,                // shundan INPS hisobvarag'iga (0,1%)
      budgetPart: incomeTax - inpsPart, // shundan byudjetga (11,9%)
      net: gross - incomeTax,  // qo'lga tegadigan (88%)
      belowMinWage: gross < cfg.minWage,
      perDay: (gross - incomeTax) / cfg.workDaysPerMonth,
      yearly: (gross - incomeTax) * 12,
    };
  }

  // ── STAVKA SOLISHTIRISH ──
  // Depozit taqqoslash xuddi depozit kalkulyatori formulasini ishlatadi — natijalar bir xil chiqadi.
  function compareDeposits(amount, months, banks, { capitalize = true } = {}) {
    if (!isPos(amount) || !validTerm(months)) return [];
    return banks.map(b => {
      const res = deposit({ principal: amount, months, annualRate: b.dep, capitalize });
      return res ? { ...b, profit: res.profit, total: res.total, effectiveAnnual: res.effectiveAnnual, minOk: amount >= (b.minAmt || 0) } : null;
    }).filter(Boolean).sort((a, b) => b.profit - a.profit);
  }

  function compareLoans(amount, months, banks) {
    if (!isPos(amount) || !validTerm(months)) return [];
    return banks.filter(b => !b.max || amount <= b.max).map(b => {
      const res = loanAnnuity({ principal: amount, months, annualRate: b.kred });
      return res ? { ...b, monthly: res.monthly, total: res.total, overpay: res.interest } : null;
    }).filter(Boolean).sort((a, b) => a.monthly - b.monthly);
  }

  // ── VALYUTA KONVERTATSIYASI ──
  // rateOf(code) → 1 birlik necha so'm (yoki null). UZS har doim 1.
  function toUZS(amount, code, rateOf) {
    if (!isFinite(amount)) return null;
    if (code === 'UZS') return amount;
    const r = rateOf(code);
    return isPos(r) ? amount * r : null;
  }
  function fromUZS(amountUZS, code, rateOf) {
    if (!isFinite(amountUZS)) return null;
    if (code === 'UZS') return amountUZS;
    const r = rateOf(code);
    return isPos(r) ? amountUZS / r : null;
  }
  function convert(amount, from, to, rateOf) {
    if (from === to) return isFinite(amount) ? amount : null;
    const uzs = toUZS(amount, from, rateOf);
    return uzs === null ? null : fromUZS(uzs, to, rateOf);
  }

  // Troy unsiya → gramm (metallar uchun)
  const TROY_OUNCE_G = 31.1035;
  const ozToGram = usdPerOz => usdPerOz / TROY_OUNCE_G;

  // ── RAQAM FORMATI (butun ilova uchun yagona) ──
  // Minglar bo'linmas bo'shliq (oddiy kenglikda — katta shriftda ham aniq ko'rinadi) (U+00A0), kasr ajratuvchi doim nuqta: "12 023.61".
  // toLocaleString('uz-UZ') ishlatilmaydi — Chrome "12,023.61", boshqalar "12 023,61" berardi.
  const NUM_GROUP = ' ';
  function formatNumber(v, d = 0) {
    if (v === null || v === undefined || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    const s = Math.abs(n).toFixed(d);
    const [int, frac] = s.split('.');
    // "−0.00" kabi manfiy nol chiqmasin
    const neg = n < 0 && /[1-9]/.test(s);
    return (neg ? '−' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, NUM_GROUP) + (frac ? '.' + frac : '');
  }

  return {
    TAX_CONFIG, TROY_OUNCE_G, NUM_GROUP, validTerm,
    loanAnnuity, loanDifferential, deposit, salaryNet,
    compareDeposits, compareLoans, toUZS, fromUZS, convert, ozToGram, formatNumber,
  };
});

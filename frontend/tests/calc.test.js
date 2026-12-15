// Kalkulyator formulalari testlari. Ishga tushirish: node --test frontend/tests
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../calc-core.js');

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b} (±${eps})`);

test('kredit annuitet: ma\'lum misol (50 mln, 36 oy, 24%)', () => {
  const r = C.loanAnnuity({ principal: 50e6, months: 36, annualRate: 24 });
  // P*r/(1-(1+r)^-n), r=0.02 → 1 961 642.66
  near(r.monthly, 1961642.66, 0.5);
  near(r.total, r.monthly * 36, 1);
  near(r.interest, r.total - 50e6, 1e-6);
  assert.equal(r.schedule.length, 36);
  near(r.schedule.at(-1).balance, 0, 1e-6);
});

test('kredit: 0% muddatli to\'lov ruxsat etiladi', () => {
  const r = C.loanAnnuity({ principal: 12e6, months: 12, annualRate: 0 });
  assert.ok(r);
  assert.equal(r.monthly, 1e6);
  assert.equal(r.interest, 0);
  const d = C.loanDifferential({ principal: 12e6, months: 12, annualRate: 0 });
  assert.equal(d.first, 1e6);
  assert.equal(d.interest, 0);
});

test('kredit: kasr yoki noto\'g\'ri oy rad etiladi', () => {
  assert.equal(C.loanAnnuity({ principal: 1e6, months: 12.5, annualRate: 20 }), null);
  assert.equal(C.loanAnnuity({ principal: 1e6, months: 0, annualRate: 20 }), null);
  assert.equal(C.loanAnnuity({ principal: 0, months: 12, annualRate: 20 }), null);
  assert.equal(C.loanAnnuity({ principal: 1e6, months: 12, annualRate: -1 }), null);
  assert.equal(C.loanDifferential({ principal: 1e6, months: 6.2, annualRate: 20 }), null);
});

test('kredit differensial: to\'lov kamayadi, foiz annuitetdan kam', () => {
  const d = C.loanDifferential({ principal: 12e6, months: 12, annualRate: 24 });
  const a = C.loanAnnuity({ principal: 12e6, months: 12, annualRate: 24 });
  near(d.first, 1e6 + 12e6 * 0.02, 1e-6);   // 1 240 000
  near(d.last, 1e6 + 1e6 * 0.02, 1e-6);     // 1 020 000
  assert.ok(d.first > d.last);
  // Differensial jami foiz = P*r*(n+1)/2
  near(d.interest, 12e6 * 0.02 * 13 / 2, 1e-6);
  assert.ok(d.interest < a.interest);
  near(d.schedule.at(-1).balance, 0, 1e-6);
});

test('depozit: oylik kapitalizatsiya va samarali yillik foiz', () => {
  const r = C.deposit({ principal: 10e6, months: 12, annualRate: 22, capitalize: true });
  near(r.total, 10e6 * Math.pow(1 + 0.22 / 12, 12), 1e-6);
  // 12 oy uchun samarali stavka = (1+r/12)^12 − 1 ≈ 24.36%
  near(r.effectiveAnnual * 100, 24.36, 0.01);
});

test('depozit: 24 oy @22% — samarali YILLIK foiz ~24.36%, jami o\'sish emas', () => {
  const r = C.deposit({ principal: 10e6, months: 24, annualRate: 22, capitalize: true });
  // Eski xato: (A/P−1) = 54.7% "yillik" deb ko'rsatilardi
  near((r.total / 10e6 - 1) * 100, 54.7, 0.1);
  near(r.effectiveAnnual * 100, 24.36, 0.01);
});

test('depozit: kapitalizatsiyasiz oddiy foiz', () => {
  const r = C.deposit({ principal: 10e6, months: 6, annualRate: 24, capitalize: false });
  near(r.total, 10e6 * (1 + 0.24 * 6 / 12), 1e-6); // 11.2 mln
  near(r.profit, 1.2e6, 1e-6);
  // Oddiy foizda 12 oy uchun samarali stavka nominalga teng
  const y = C.deposit({ principal: 10e6, months: 12, annualRate: 24, capitalize: false });
  near(y.effectiveAnnual * 100, 24, 1e-9);
});

test('stavka-dep depozit kalkulyatori bilan bir xil natija beradi', () => {
  const banks = [{ name: 'A', dep: 22, minAmt: 0 }, { name: 'B', dep: 25, minAmt: 0 }];
  for (const capitalize of [true, false]) {
    const list = C.compareDeposits(10e6, 18, banks, { capitalize });
    assert.equal(list[0].name, 'B');
    for (const b of list) {
      const d = C.deposit({ principal: 10e6, months: 18, annualRate: b.dep, capitalize });
      near(b.profit, d.profit, 1e-9);
      near(b.total, d.total, 1e-9);
    }
  }
});

test('stavka-kred: limitdan oshgan bank chiqariladi, oylik bo\'yicha saralanadi', () => {
  const banks = [{ name: 'X', kred: 28, max: 1e8 }, { name: 'Y', kred: 22, max: 1e7 }, { name: 'Z', kred: 24, max: 1e9 }];
  const list = C.compareLoans(5e7, 36, banks);
  assert.deepEqual(list.map(b => b.name), ['Z', 'X']);
  near(list[0].monthly, C.loanAnnuity({ principal: 5e7, months: 36, annualRate: 24 }).monthly, 1e-9);
});

test('maosh: 12% soliq, INPS 0,1% soliq ichida, netto = 88%', () => {
  const r = C.salaryNet(5e6);
  near(r.incomeTax, 600000, 1e-6);
  near(r.inpsPart, 5000, 1e-6);
  near(r.budgetPart, 595000, 1e-6);
  near(r.net, 4.4e6, 1e-6);
  near(r.net / r.gross, 0.88, 1e-12);
  assert.equal(r.belowMinWage, false);
  assert.equal(C.salaryNet(1e6).belowMinWage, true);
  assert.equal(C.salaryNet(0), null);
});

test('TAX_CONFIG sanalangan va o\'zgarmas', () => {
  assert.ok(C.TAX_CONFIG.asOf);
  assert.ok(C.TAX_CONFIG.minWageAsOf);
  assert.equal(C.TAX_CONFIG.ndfl, 0.12);
  assert.equal(C.TAX_CONFIG.inps, 0.001);
  assert.ok(Object.isFrozen(C.TAX_CONFIG));
});

test('valyuta konvertatsiyasi', () => {
  const rates = { USD: 12000, EUR: 13000, BTC: 12000 * 90000 };
  const rateOf = c => rates[c] ?? null;
  assert.equal(C.convert(100, 'USD', 'UZS', rateOf), 1.2e6);
  near(C.convert(1.3e6, 'UZS', 'EUR', rateOf), 100, 1e-9);
  near(C.convert(130, 'EUR', 'USD', rateOf), 140.8333, 1e-4);
  near(C.convert(1, 'BTC', 'USD', rateOf), 90000, 1e-6);
  assert.equal(C.convert(5, 'USD', 'USD', rateOf), 5);
  assert.equal(C.convert(5, 'XXX', 'UZS', rateOf), null);
  assert.equal(C.convert(5, 'USD', 'XXX', rateOf), null);
});

test('troy unsiya → gramm', () => {
  near(C.ozToGram(3110.35), 100, 1e-9);
});

test('raqam formati: minglar U+00A0, kasr nuqta, son bo\'lmasa "—"', () => {
  const S = ' ';
  assert.equal(C.formatNumber(12023.61, 2), `12${S}023.61`);
  assert.equal(C.formatNumber(12023.605, 0), `12${S}024`);
  assert.equal(C.formatNumber(1e9), `1${S}000${S}000${S}000`);
  assert.equal(C.formatNumber(999), '999');
  assert.equal(C.formatNumber(145.5, 2), '145.50');
  assert.equal(C.formatNumber(-1234.5, 1), `−1${S}234.5`);
  assert.equal(C.formatNumber(-0.001, 2), '0.00');   // manfiy nol yo'q
  assert.equal(C.formatNumber('12000'), `12${S}000`);
  for (const bad of [null, undefined, '', NaN, Infinity, 'abc']) assert.equal(C.formatNumber(bad), '—');
  // Hech qachon vergul (en-US) yoki oddiy bo'shliq chiqmaydi — qator o'rtasida bo'linmasin
  assert.ok(!/[, ]/.test(C.formatNumber(123456789.12, 2)));
});

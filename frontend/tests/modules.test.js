const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function loadBrowserModule(name) {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', 'modules', name), 'utf8'),
    context,
    { filename: name },
  );
  return context.window;
}

test('calculator reference data exports stable catalogues', () => {
  const data = loadBrowserModule('calculator-data.js');
  assert.equal(data.RATES_AS_OF, '2026 holatiga');
  assert.equal(data.DEP_BANKS.length, 12);
  assert.equal(data.KRED_BANKS.length, 11);
  assert.equal(data.CPICK_ITEMS.length, 13);
  assert.equal(data.CPICK_GROUPS.length, 3);
  assert.equal(data.ALL_CALC_MODES.length, 9);
  assert.equal(data.DEP_BANKS[0].name, 'Anorbank');
  assert.equal(data.KRED_BANKS.at(-1).name, 'Anorbank');
  assert.equal(data.CPICK_ITEMS.find((item) => item.code === 'BTC').type, 'crypto');
});

test('shared market references expose required display mappings', () => {
  const data = loadBrowserModule('reference-data.js');
  assert.equal(data.FL.USD, 'us');
  assert.equal(data.FL.UZS, 'uz');
  assert.ok(data.CLOGO.BTC.includes('bitcoin'));
  assert.equal(data.MDATA.XAU.cls, 'g');
  assert.equal(data.MNAME.en.XAU, 'Gold');
});

test('locale data covers supported language and navigation keys', () => {
  const data = loadBrowserModule('locale-data.js');
  assert.deepEqual(Array.from(data.LANG_CODES), ['uz', 'uz_cyr', 'qqp', 'en', 'ru']);
  for (const lang of data.LANG_CODES) {
    assert.ok(data.I18N[lang]);
  }
  assert.equal(data.NAV_LABELS.uz.home, 'Kurslar');
  assert.equal(data.NAV_LABELS.en.settings, 'Settings');
  assert.equal(data.LANG_LABELS.ru, 'Русский');
});
test('accessible calculator tablist mapping', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const modes = ['valyuta', 'kredit', 'depozit', 'stavkadep', 'stavkakred', 'maosh', 'bankcomp', 'maqsad', 'foyda'];
  assert.ok(html.includes('class="ctabs" role="tablist"'));
  for (const mode of modes) {
    assert.ok(html.includes(`id="calc-tab-${mode}"`));
    assert.ok(html.includes(`aria-controls="calc-${mode}"`));
    assert.ok(html.includes(`id="calc-${mode}" role="tabpanel"`));
  }
});
test('shared UI configuration exports theme and tab maps', () => {
  const data = loadBrowserModule('ui-config.js');
  assert.equal(data.TAB_SECTIONS.calc, 's2');
  assert.equal(data.TAB_BY_INDEX.length, 9);
  assert.equal(data.TAB_PARENT.crypto, 'home');
  assert.equal(data.THEME_BG.dark, '#0a1628');
  assert.equal(data.THEME_LABELS.light, 'Yorqin');
});
test('calculator form controllers remain callable after extraction', () => {
  const context = {
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {},
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', 'modules', 'calculator-forms.js'), 'utf8'),
    context,
    { filename: 'calculator-forms.js' },
  );
  assert.equal(typeof context.doKredit, 'function');
  assert.equal(typeof context.doDepozit, 'function');
  assert.equal(typeof context.doMaosh, 'function');
  assert.equal(typeof context.setKreditType, 'function');
  assert.equal(typeof context.setDepCapitalize, 'function');
  assert.equal(vm.runInContext('typeof _num + ":" + typeof doKredit', context), 'function:function');
});

test('local development prefers the local bank data source', async () => {
  const calls = [];
  const context = {
    window: {
      __BN_STATE: {},
      NetError: class extends Error {},
      fetchJSON: async (url) => {
        calls.push(url);
        return { ok: true, data: { USD: [] }, history: [] };
      },
    },
    location: { hostname: '127.0.0.1' },
    document: { getElementById: () => null },
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', 'modules', 'market-data.js'), 'utf8'),
    context,
    { filename: 'market-data.js' },
  );
  await context.window.fetchBanksData({ force: true });
  assert.equal(calls[0], '../backend/banks_data.json');
});

test('HTML and Service Worker share the same shell asset version', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const htmlVersions = [...html.matchAll(/(?:style\.css|calc-core\.js|app\.js)\?v=(\d+)/g)].map((match) => match[1]);
  const swVersion = sw.match(/const ASSET_V = '([^']+)'/)[1];
  assert.ok(htmlVersions.length >= 3);
  assert.ok(htmlVersions.every((version) => version === swVersion));
});

/* BankNews UI configuration: themes and navigation map. */
(function () {
  'use strict';

const THEME_LABELS={system:'Tizimli',light:'Yorqin',dark:'Qorong\'i'};
const THEME_ICONS_SVG={
  system:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/><path d="M12 7a5 5 0 0 1 0 10V7z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5"/></svg>`,
  light:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  dark:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
};
// Fon ranglari style.css dagi --bg bilan bir xil (theme-color meta va Telegram sarlavhasi uchun)
const THEME_BG={light:'#f4f6f9',dark:'#0a1628'};
const TAB_SECTIONS={home:'s0',crypto:'s1',calc:'s2',portfolio:'s4',metals:'s3',profile:'s5',ai:'s-ai',settings:'s-soz',premium:'s-prem'};
const TAB_BY_INDEX=['home','crypto','calc','portfolio','metals','profile','ai','settings','premium'];
// Mobil pastki menyuda o'z tugmasi yo'q bo'limlar: qaysi tugma yoritiladi va "orqaga" qayerga qaytaradi
const TAB_PARENT={crypto:'home',portfolio:'home',metals:'home',premium:'settings'};

  window.THEME_LABELS = THEME_LABELS;
  window.THEME_ICONS_SVG = THEME_ICONS_SVG;
  window.THEME_BG = THEME_BG;
  window.TAB_SECTIONS = TAB_SECTIONS;
  window.TAB_BY_INDEX = TAB_BY_INDEX;
  window.TAB_PARENT = TAB_PARENT;
  window.BankNewsUIConfig = Object.freeze({ THEME_LABELS: THEME_LABELS, THEME_ICONS_SVG: THEME_ICONS_SVG, THEME_BG: THEME_BG, TAB_SECTIONS: TAB_SECTIONS, TAB_BY_INDEX: TAB_BY_INDEX, TAB_PARENT: TAB_PARENT });
})();

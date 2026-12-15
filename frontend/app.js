// ── TELEGRAM ──
const tg=window.Telegram?.WebApp;
// Telegram metodi shu versiyada bormi (brauzerda skript yuklansa ham initData bo'sh, versiya 6.0 bo'ladi)
const tgSupports=ver=>!!(tg?.initData&&tg.isVersionAtLeast?.(ver));
if(tg){
  try{tg.ready();}catch(e){}
  // Mini App to'liq balandlikda ochilsin (aks holda yarim ekran bo'lib qoladi)
  try{tg.expand?.();}catch(e){}
  // Yopishni tasdiqlash faqat formada saqlanmagan kiritish bo'lganda yoqiladi (pastda: setFormDirty)
  if(tgSupports('6.2')) try{tg.disableClosingConfirmation();}catch(e){}
}


// ── PWA SERVICE WORKER ──
// Yangi sw.js o'rnatilsa u "kutish" holatida qoladi; foydalanuvchi toast'dagi
// "Yangilash" tugmasini bosgandagina faollashadi va sahifa qayta yuklanadi
// (aks holda ishlab turgan sahifa o'rtasida fayllar almashib ketardi).
if('serviceWorker' in navigator){
  let _swReloading=false;
  const _swShowUpdate=reg=>{
    if(!reg.waiting||!navigator.serviceWorker.controller) return; // birinchi o'rnatishda toast kerak emas
    let t=document.getElementById('swToast');
    if(!t){
      t=document.createElement('div');
      t.id='swToast';t.className='sw-toast';t.setAttribute('role','status');
      t.innerHTML='<span>Yangi versiya mavjud</span><button type="button">Yangilash</button>';
      document.body.appendChild(t);
    }
    t.querySelector('button').onclick=()=>{
      _swReloading=true;
      reg.waiting?.postMessage({type:'SKIP_WAITING'});
    };
    requestAnimationFrame(()=>t.classList.add('on'));
  };
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(_swReloading) location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(reg=>{
    _swShowUpdate(reg);
    reg.addEventListener('updatefound',()=>{
      const nw=reg.installing;
      nw?.addEventListener('statechange',()=>{if(nw.state==='installed')_swShowUpdate(reg);});
    });
    // Mini App uzoq ochiq turadi — ilovaga qaytilganda yangi versiyani tekshiramiz
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='visible') reg.update().catch(()=>{});
    });
  }).catch(()=>{});
}

// ═══════════════════════════════════════════════════════════════
// APPLICATION STATE — Barcha dinamik ma'lumot bir joyda
// ═══════════════════════════════════════════════════════════════
const STATE = {
  // API ma'lumotlari
  CBU:        {},     // CBU rasmiy kurslar { USD:{rate,diff}, EUR:..., ... }
  CRYPTO:     {},     // Kripto { BTC:{rank,name,image,cgId,usd,change,mcap,volume,supply,ath}, ... } — UZS render paytida
  METALS:     {},     // Metallar (banks_data.json) { XAU:{usd,change}, XAG, XPT, XPD } — USD/unsiya
  BANK_RATES: {},     // bank.uz tijorat kurslar

  // Hisob-kitob
  USD_UZS: 12500,

  // Foydalanuvchi sozlamalari (localStorage dan yuklangan)
  METAL_UNIT: localStorage.getItem('bn_unit')  || 'oz',
  LANG:       localStorage.getItem('bn_lang')  || 'uz',
  THEME:      localStorage.getItem('bn_theme') || 'light',
  BANK_CUR:   localStorage.getItem('bn_cur')   || 'USD',

  // UI holati
  bankSort:    '',
  cbuExpanded: false,

  // Telegram tugma handlerlari
  _mbHandler: null,
  _bbHandler: null,
};
window.__BN_STATE=STATE;
// ═══════════════════════════════════════════════════════════════

// ── XSS HIMOYA ──
// Tashqi manbadan (bank nomi, P2P nik, AI matni, xato xabari) kelgan har qanday
// matn innerHTML ga qo'yilishidan oldin shu orqali o'tishi shart.
const _ESC_MAP={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','`':'&#96;'};
function esc(s){
  if(s===null||s===undefined) return '';
  return String(s).replace(/[&<>"'`]/g,ch=>_ESC_MAP[ch]);
}
// HTML atribut qiymati uchun (data-*, title, alt). esc bilan bir xil, lekin
// yangi qatorlarni ham kodlaydi — atribut ichida matn buzilmasin.
function attr(s){
  return esc(s).replace(/\r?\n/g,'&#10;');
}
// URL faqat http(s) bo'lsa qabul qilinadi — "javascript:" kabi sxemalarni to'sish uchun.
function safeUrl(u){
  const s=String(u||'').trim();
  return /^https?:\/\//i.test(s)?s:'';
}

// ── TOAST — qisqa xabarlar (status, xato, "server uyg'onmoqda") ──
function showToast(msg,{id='main',ms=2600,kind=''}={}){
  let box=document.getElementById('bnToasts');
  if(!box){
    box=document.createElement('div');
    box.id='bnToasts';box.className='bn-toasts';
    box.setAttribute('role','status');box.setAttribute('aria-live','polite');
    document.body.appendChild(box);
  }
  let el=box.querySelector(`[data-toast="${id}"]`);
  if(!el){el=document.createElement('div');el.dataset.toast=id;box.appendChild(el);}
  el.className='bn-toast'+(kind?' '+kind:'');
  el.textContent=msg;
  clearTimeout(el._t);
  if(ms>0) el._t=setTimeout(()=>el.remove(),ms);
}
function hideToast(id='main'){
  document.querySelector(`#bnToasts [data-toast="${id}"]`)?.remove();
}

// Tashqi havolani ochish: Telegram ichida tg.openLink (WebView ichida ochilmasin)
function openExternal(url){
  const u=safeUrl(url);
  if(!u) return;
  haptic('impact','light');
  if(tg?.openLink){try{tg.openLink(u);return;}catch(_){}}
  window.open(u,'_blank','noopener');
}
// data-ext-url atributli har qanday element bosilganda havola ochiladi (inline onclick o'rniga)
document.addEventListener('click',e=>{
  const el=e.target.closest?.('[data-ext-url]');
  if(!el) return;
  e.preventDefault();
  openExternal(el.dataset.extUrl);
});


// ── HAPTIC ──
function haptic(type='impact',style='light'){
  if(!tg?.HapticFeedback||!tgSupports('6.1')) return;
  try{
    if(type==='impact') tg.HapticFeedback.impactOccurred(style);
    else if(type==='notify') tg.HapticFeedback.notificationOccurred(style);
    else if(type==='select') tg.HapticFeedback.selectionChanged();
  }catch(e){}
}

// ── MAIN / BACK BUTTON ──

// tab — bo'lim nomi ('calc', 'portfolio', ...). Raqam berilsa (eski chaqiruvlar,
// masalan togglePortForm dagi updateMainButton(4)) joriy ochiq bo'lim olinadi:
// eski raqamlar DOM indeksiga mos emas edi va Portfelda tugma yo'qolardi.
function updateMainButton(tab){
  if(!tg?.MainButton) return;
  const name=typeof tab==='string'?tab:activeTab();
  try{
    const mb=tg.MainButton;
    if(STATE._mbHandler){mb.offClick(STATE._mbHandler);STATE._mbHandler=null;}
    if(name==='calc'){
      mb.setParams({text:'📋 Natijani nusxalash',color:'#d4a843',text_color:'#000000'});
      mb.show();
      STATE._mbHandler=()=>{haptic('notify','success');copyResult();};
      mb.onClick(STATE._mbHandler);
    }else if(name==='portfolio'){
      mb.setParams({text:'＋ Aktiv qo\'shish',color:'#d4a843',text_color:'#000000'});
      mb.show();
      STATE._mbHandler=()=>{haptic('impact','medium');togglePortForm();};
      mb.onClick(STATE._mbHandler);
    }else{
      mb.hide();
    }
  }catch(e){}
}

// ── ORQAGA QAYTISH STEKI (F12) ──
// Har bir ochilgan sheet/panel o'z yopish funksiyasini stekka qo'shadi.
// Telegram BackButton va sarlavhadagi "‹" doim ENG YUQORIDAGINI yopadi; ichki sheet
// yopilganda ota panel uchun tugma ko'rinib qoladi (oldin butunlay yashirinib qolardi).
//   pushBack(closeFn, 'kalit')  — ochilganda
//   popBack('kalit')            — yopilganda (kalitsiz: eng yuqorisi)
//   clearBack()                 — tab almashganda
const _backStack=[];
let _tgBackBound=false;
function _renderBackUI(){
  const show=_backStack.length>0;
  const b=document.getElementById('uiBackBtn');
  if(b) b.style.display=show?'flex':'none';
  if(!tg?.BackButton||!tgSupports('6.1')) return;
  try{
    // Bitta dispatcher bir marta bog'lanadi — handlerlarni offClick/onClick bilan almashtirish shart emas
    if(!_tgBackBound){tg.BackButton.onClick(_uiBack);_tgBackBound=true;}
    if(show) tg.BackButton.show(); else tg.BackButton.hide();
  }catch(_){}
}
function pushBack(handler,key=handler){
  if(typeof handler!=='function') return;
  const i=_backStack.findIndex(x=>x.key===key);
  if(i>=0) _backStack.splice(i,1);
  _backStack.push({key,fn:handler});
  _renderBackUI();
}
function popBack(key){
  if(key===undefined) _backStack.pop();
  else{
    const i=_backStack.findIndex(x=>x.key===key);
    if(i>=0) _backStack.splice(i,1);
  }
  _renderBackUI();
}
function clearBack(){
  _backStack.length=0;
  _renderBackUI();
}
function _uiBack(){
  const top=_backStack[_backStack.length-1];
  if(!top) return;
  try{top.fn();}catch(e){console.error(e);}
  // Yopish funksiyasi o'zini stekdan olmagan bo'lsa ham, stek osilib qolmasin
  if(_backStack[_backStack.length-1]===top){_backStack.pop();_renderBackUI();}
}
// Tab almashganda ochiq panel/sheetlar yopiladi (aks holda masalan "Kalkulyatorga yuborish"dan keyin
// Banklar paneli ochiq qolib, stekda yozuvi bo'lmagani uchun BackButton yo'qolardi)
function closeAllLayers(){
  // Yuqoridan pastga; yopish funksiyasi boshqa yozuvni ham olib tashlagan bo'lsa — o'tkazib yuboriladi
  for(const it of _backStack.slice().reverse()){
    if(it.key==='tab'||!_backStack.includes(it)) continue;
    try{it.fn();}catch(e){console.error(e);}
  }
  clearBack();
}

// ── YOPISHNI TASDIQLASH — faqat saqlanmagan kiritish bo'lsa (F12) ──
// Oldin har doim yoqilgan edi va ilovani har yopishda so'rab bezovta qilardi.
// Kuzatiladigan formalar: id bo'yicha yoki data-dirty="kalit" atributli konteyner
const _DIRTY_SEL='#portForm,#alertForm,#bcText,#bcMedia,[data-dirty]';
const _dirtyForms=new Set();
function setFormDirty(key,on){
  if(on) _dirtyForms.add(key); else _dirtyForms.delete(key);
  if(!tgSupports('6.2')) return;
  try{
    if(_dirtyForms.size) tg.enableClosingConfirmation();
    else tg.disableClosingConfirmation();
  }catch(_){}
}
function _hostHasInput(host){
  const els=host.matches('input,textarea')?[host]:[...host.querySelectorAll('input,textarea')];
  return els.some(el=>String(el.value||'').trim()!=='');
}
document.addEventListener('input',e=>{
  const host=e.target.closest?.(_DIRTY_SEL);
  if(host) setFormDirty(host.dataset.dirty||host.id,_hostHasInput(host));
},true);

// ── STATE ──

// ── I18N ──
const I18N={
  uz:{
    sub:"Moliyaviy Bozor Ma'lumotlari",t0:"Valyuta Kurslari",t1:"Kriptovalyuta",t2:"Moliyaviy Kalkulyator",t3:"Qimmatbaho Metallar",
    nav_ai:"AI Bozor Tahlili",nav_settings:"Sozlamalar",nav_premium:"Premium",
    loading:"Ma'lumotlar yuklanmoqda...",cbu_rates:"Markaziy Bank Rasmiy Kurslari",bank_rates:"Tijorat Banklari Kurslari",
    crypto_usd:"Kriptovalyuta — USD",crypto_uzs:"So'mdagi Ekvivalent",metals_title:"Qimmatbaho Metallar Bozori",
    metals_uzs:"So'mdagi Ekvivalent",amount:"Summa",select_cur:"Valyutani tanlang",
    calc_btn:"Hisoblash",result:"Hisoblash Natijasi",err:"Internet aloqasini tekshiring va qayta urinib ko'ring",
    buy:"Sotib olish kursi",sell:"Sotish kursi",bank:"Bank",per_gram:"1 gramm",
    chart_title:"30 Kunlik Valyuta Kursi Dinamikasi",chart_empty:"Kurs tarixi ma'lumotlari shakllantirilmoqda...",
    sub_desc:"Har kuni 09:45 va 18:00 da Markaziy Bank va tijorat banklari kurslari yuboriladi.",
    soz_title:"Sozlamalar",soz_sub:"Interfeys tili, mavzu va bildirishnomalar",
    soz_premium:"Premium Tarifga O'tish",soz_premium_sub:"Cheksiz funksiyalar va sun'iy intellekt tahlili",
    soz_account:"Foydalanuvchi Hisobi",soz_lang_lbl:"Interfeys tili",soz_theme_sec:"Interfeys ko'rinishi",
    soz_theme:"Rang sxemasi",soz_notif:"Bildirishnomalar",
    soz_daily:"Kunlik kurs bildirishi",soz_alerts:"Narx chegarasi ogohlantirishlari",
    soz_about:"Ilova haqida ma'lumot",soz_channel:"Rasmiy axborot kanali",soz_version:"Versiya",
  },
  uz_cyr:{
    sub:"Молиявий Бозор Маълумотлари",t0:"Валюта Курслари",t1:"Криптовалюта",t2:"Молиявий Калкулятор",t3:"Қимматбаҳо Металлар",
    nav_ai:"AI Бозор Таҳлили",nav_settings:"Созламалар",nav_premium:"Премиум",
    loading:"Маълумотлар юкланмоқда...",cbu_rates:"Марказий Банк Расмий Курслари",bank_rates:"Тижорат Банклари Курслари",
    crypto_usd:"Криптовалюта — USD",crypto_uzs:"Сўмдаги Эквивалент",metals_title:"Қимматбаҳо Металлар Бозори",
    metals_uzs:"Сўмдаги Эквивалент",amount:"Сумма",select_cur:"Валютани танланг",
    calc_btn:"Ҳисоблаш",result:"Ҳисоблаш Натижаси",err:"Интернет алоқасини текшириб, қайта уриниб кўринг",
    buy:"Сотиб олиш курси",sell:"Сотиш курси",bank:"Банк",per_gram:"1 грамм",
    chart_title:"30 Кунлик Валюта Курси Динамикаси",chart_empty:"Курс тарихи маълумотлари шаклланмоқда...",
    sub_desc:"Ҳар куни 09:45 ва 18:00 да Марказий банк ва тижорат банклари курслари юборилади.",
    soz_title:"Созламалар",soz_sub:"Интерфейс тили, мавзу ва билдиришномалар",
    soz_premium:"Премиум Тарифга Ўтиш",soz_premium_sub:"Чексиз функциялар ва сунъий интеллект таҳлили",
    soz_account:"Фойдаланувчи Ҳисоби",soz_lang_lbl:"Интерфейс тили",soz_theme_sec:"Интерфейс кўриниши",
    soz_theme:"Ранг схемаси",soz_notif:"Билдиришномалар",
    soz_daily:"Кунлик курс билдириши",soz_alerts:"Нарх чегараси огоҳлантиришлари",
    soz_about:"Илова ҳақида маълумот",soz_channel:"Расмий ахборот канали",soz_version:"Версия",
  },
  qqp:{
    sub:"Maliyelik Bazar Maǵlıwmatları",t0:"Valyuta Kursleri",t1:"Kriptovalyuta",t2:"Maliyelik Kalkulyator",t3:"Qımbat Metallar",
    nav_ai:"AI Bazar Analizi",nav_settings:"Sazlamalar",nav_premium:"Premium",
    loading:"Maǵlıwmatlar júkleniwde...",cbu_rates:"Oraylıq Bank Resmiy Kursleri",bank_rates:"Tiykarlı Banklar Kursleri",
    crypto_usd:"Kriptovalyuta — USD",crypto_uzs:"Sómdegi Ekvivalent",metals_title:"Qımbat Metallar Bazarı",
    metals_uzs:"Sómdegi Ekvivalent",amount:"Summa",select_cur:"Valyutanı tańlań",
    calc_btn:"Esaplań",result:"Esaplaw Nátiyjesi",err:"Internet baylanısın tekserip, qayta urınıp kóriń",
    buy:"Satıp alıw kursi",sell:"Satıw kursi",bank:"Bank",per_gram:"1 gramm",
    chart_title:"30 Kúnlik Valyuta Kursi Dinamikası",chart_empty:"Kurs tariyxı maǵlıwmatları jiynalıwda...",
    sub_desc:"Hár kúni 09:45 hám 18:00 de Oraylıq bank hám tiykarlı banklar kursleri jiberiledi.",
    soz_title:"Sazlamalar",soz_sub:"Interfeys tili, tema hám xabarlamalar",
    soz_premium:"Premium Tarifke Ótiw",soz_premium_sub:"Sheksiz funkciyalar hám sun'iy intellekt analizi",
    soz_account:"Paydalanıwshı Esabı",soz_lang_lbl:"Interfeys tili",soz_theme_sec:"Interfeys kórinisi",
    soz_theme:"Reń sxemasi",soz_notif:"Xabarlamalar",
    soz_daily:"Kúnlik kurs xabarı",soz_alerts:"Baǵa shegara eskertpeleri",
    soz_about:"Ilova haqqında maǵlıwmat",soz_channel:"Resmiy axborat kanali",soz_version:"Versiya",
  },
  ru:{
    sub:"Финансовые Рыночные Данные",t0:"Валютные Курсы",t1:"Криптовалюта",t2:"Финансовый Калькулятор",t3:"Драгоценные Металлы",
    nav_ai:"AI Анализ Рынка",nav_settings:"Настройки",nav_premium:"Премиум",
    loading:"Загрузка данных...",cbu_rates:"Официальные Курсы ЦБ",bank_rates:"Курсы Коммерческих Банков",
    crypto_usd:"Криптовалюта — USD",crypto_uzs:"Эквивалент в Сумах",metals_title:"Рынок Драгоценных Металлов",
    metals_uzs:"Эквивалент в Сумах",amount:"Сумма",select_cur:"Выберите валюту",
    calc_btn:"Рассчитать",result:"Результат расчёта",err:"Проверьте интернет-соединение и повторите попытку",
    buy:"Курс покупки",sell:"Курс продажи",bank:"Банк",per_gram:"1 грамм",
    chart_title:"Динамика курса за 30 дней",chart_empty:"Исторические данные накапливаются...",
    sub_desc:"Ежедневно в 09:45 и 18:00 публикуются курсы ЦБ и коммерческих банков.",
    soz_title:"Настройки",soz_sub:"Язык интерфейса, тема и уведомления",
    soz_premium:"Перейти на Premium тариф",soz_premium_sub:"Безлимитный доступ и анализ ИИ",
    soz_account:"Учётная запись",soz_lang_lbl:"Язык интерфейса",soz_theme_sec:"Оформление интерфейса",
    soz_theme:"Цветовая схема",soz_notif:"Уведомления",
    soz_daily:"Ежедневная рассылка курсов",soz_alerts:"Уведомления о ценовых порогах",
    soz_about:"О приложении",soz_channel:"Официальный информационный канал",soz_version:"Версия",
  },
  en:{
    sub:"Financial Market Intelligence",t0:"Exchange Rates",t1:"Cryptocurrency",t2:"Financial Calculator",t3:"Precious Metals",
    nav_ai:"AI Market Analysis",nav_settings:"Settings",nav_premium:"Premium",
    loading:"Loading data...",cbu_rates:"Central Bank Official Rates",bank_rates:"Commercial Bank Rates",
    crypto_usd:"Cryptocurrency — USD",crypto_uzs:"UZS Equivalent",metals_title:"Precious Metals Market",
    metals_uzs:"UZS Equivalent",amount:"Amount",select_cur:"Select currency",
    calc_btn:"Calculate",result:"Calculation Result",err:"Check your internet connection and try again",
    buy:"Buy rate",sell:"Sell rate",bank:"Bank",per_gram:"1 gram",
    chart_title:"30-Day Exchange Rate Dynamics",chart_empty:"Historical rate data is being accumulated...",
    sub_desc:"Central Bank and commercial bank rates are published daily at 09:45 and 18:00.",
    soz_title:"Settings",soz_sub:"Interface language, theme and notifications",
    soz_premium:"Upgrade to Premium",soz_premium_sub:"Unlimited access & AI analysis",
    soz_account:"User Account",soz_lang_lbl:"Interface Language",soz_theme_sec:"Interface Theme",
    soz_theme:"Color Scheme",soz_notif:"Notifications",
    soz_daily:"Daily rate newsletter",soz_alerts:"Price threshold alerts",
    soz_about:"About the app",soz_channel:"Official information channel",soz_version:"Version",
  },
};
const tx=k=>(I18N[STATE.LANG]||I18N.uz)[k]||k;
const LANG_LABELS={uz:"O'zbekcha",uz_cyr:'Ўзбекча',qqp:'Qaraqalpaqsha',en:'English',ru:'Русский'};
const LANG_CODES=['uz','uz_cyr','qqp','en','ru'];
function applyLang(){
  document.querySelectorAll('[data-i]').forEach(e=>{e.textContent=tx(e.dataset.i)});
  document.documentElement.lang=STATE.LANG;
  const lv=LANG_LABELS[STATE.LANG]||LANG_LABELS.uz;
  const lbl=document.getElementById('sozLangLbl');if(lbl)lbl.textContent=lv;
  const val=document.getElementById('sozLangVal');if(val)val.textContent=lv;
  applyNavLabels();
}

// ── MAVZU (THEME) ──
// STATE.THEME: 'light' | 'dark' | 'system'. Samarali mavzu qoidasi:
//  - 'system' → Telegram ichida tg.colorScheme, brauzerda prefers-color-scheme;
//  - foydalanuvchi o'zi tanlamagan (bn_theme_manual yo'q) va ilova Telegram ichida →
//    Telegram mavzusiga ergashamiz (Mini App chatdagi rang bilan bir xil ochilsin);
//  - aks holda saqlangan tanlov (standart: yorug').
const THEME_LABELS={system:'Tizimli',light:'Yorqin',dark:'Qorong\'i'};
const THEME_ICONS_SVG={
  system:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/><path d="M12 7a5 5 0 0 1 0 10V7z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5"/></svg>`,
  light:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  dark:`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
};
// Fon ranglari style.css dagi --bg bilan bir xil (theme-color meta va Telegram sarlavhasi uchun)
const THEME_BG={light:'#f4f6f9',dark:'#0a1628'};
const _darkMQ=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
// telegram-web-app.js oddiy brauzerda ham yuklanadi (colorScheme doim 'light') —
// shuning uchun haqiqatan Telegram ichidamizmi, alohida tekshiramiz.
function _inTelegram(){return !!(tg&&(tg.initData||(tg.platform&&tg.platform!=='unknown')));}
function _systemTheme(){
  if(_inTelegram()&&(tg.colorScheme==='dark'||tg.colorScheme==='light')) return tg.colorScheme;
  return _darkMQ&&_darkMQ.matches?'dark':'light';
}
// Foydalanuvchi ko'radigan rejim (sozlamalardagi radio va yorliq uchun)
function _themeMode(){
  if(STATE.THEME==='system') return 'system';
  if(!localStorage.getItem('bn_theme_manual')&&_inTelegram()) return 'system';
  return STATE.THEME==='dark'?'dark':'light';
}
function getEffectiveTheme(){
  const mode=_themeMode();
  return mode==='system'?_systemTheme():mode;
}
// CSS o'zgaruvchisining HAQIQIY qiymati — canvas 'var(--x)' ni tushunmaydi
function cssVar(name,fallback=''){
  try{return getComputedStyle(document.documentElement).getPropertyValue(name).trim()||fallback;}
  catch(_){return fallback;}
}
// Chart.js uchun ranglar — joriy (samarali) mavzudan olinadi
function chartColors(){
  const dark=getEffectiveTheme()==='dark';
  return {
    dark,
    grid:dark?'rgba(255,255,255,0.06)':'rgba(16,32,64,0.07)',
    tick:cssVar('--text3',dark?'#8798ae':'#5b687c'),
    text:cssVar('--text',dark?'#eef2f8':'#14223a'),
    text2:cssVar('--text2',dark?'#aab6c9':'#4a5a72'),
    tooltipBg:cssVar('--card2',dark?'#16294a':'#f3f5f9'),
    border:dark?'rgba(255,255,255,0.14)':'#c3cdda',
    up:cssVar('--green',dark?'#3fae6b':'#157347'),
    down:cssVar('--red',dark?'#ee7680':'#b3261e'),
    accent:dark?'#d4a843':'#0a4a8a',
    accentFill:dark?'rgba(212,168,67,0.12)':'rgba(10,74,138,0.10)',
  };
}
// Chart.js faqat grafik kerak bo'lganda yuklanadi — boshlang'ich sahifa tezroq ochiladi.
let _chartLoad=null;
function ensureChartJs(){
  if(typeof Chart!=='undefined') return Promise.resolve(window.Chart);
  if(_chartLoad) return _chartLoad;
  _chartLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
    script.async=true;
    script.onload=()=>resolve(window.Chart);
    script.onerror=()=>{_chartLoad=null;reject(new Error('Chart.js yuklanmadi'));};
    document.head.appendChild(script);
  });
  return _chartLoad;
}
// Hex rangni shaffoflik bilan rgba ga (grafik to'ldirish uchun)
function withAlpha(hex,a){
  const m=/^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if(!m) return hex;
  const n=parseInt(m[1],16);
  return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;
}
let _themeReady=false;
function applyTheme(){
  const eff=getEffectiveTheme();
  document.documentElement.dataset.theme=eff;
  const svg=document.getElementById('themeSvg');
  if(svg) svg.innerHTML=eff==='dark'
    ?'<path d="M17 12.5A7 7 0 0 1 7.5 3a7 7 0 1 0 9.5 9.5z"/>'
    :'<circle cx="10" cy="10" r="4"/><line x1="10" y1="1" x2="10" y2="3"/><line x1="10" y1="17" x2="10" y2="19"/><line x1="1" y1="10" x2="3" y2="10"/><line x1="17" y1="10" x2="19" y2="10"/><line x1="3.5" y1="3.5" x2="5" y2="5"/><line x1="15" y1="15" x2="16.5" y2="16.5"/><line x1="16.5" y1="3.5" x2="15" y2="5"/><line x1="5" y1="15" x2="3.5" y2="16.5"/>';
  document.getElementById('themeBtn')?.setAttribute('aria-label',eff==='dark'?'Yorug\' mavzuga o\'tish':'Qorong\'i mavzuga o\'tish');
  // Brauzer/OS paneli rangi ham samarali mavzuga mos
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',THEME_BG[eff]);
  // Telegram sarlavha/fon ranglari (eski klientlarda qo'llab-quvvatlanmaydi — ogohlantirish chiqmasin)
  if(_inTelegram()&&tg.isVersionAtLeast?.('6.1')){
    try{tg.setHeaderColor(THEME_BG[eff]);}catch(e){}
    try{tg.setBackgroundColor(THEME_BG[eff]);}catch(e){}
  }
  const mode=_themeMode();
  const lv=THEME_LABELS[mode]||THEME_LABELS.light;
  const lbl=document.getElementById('sozThemeLbl');if(lbl)lbl.textContent=lv;
  const val=document.getElementById('sozThemeVal');if(val)val.textContent=lv;
  const ico=document.getElementById('sozThemeIco');if(ico)ico.innerHTML=THEME_ICONS_SVG[mode]||THEME_ICONS_SVG.light;
  // Canvas grafiklarda ranglar chizilganda "qotib" qoladi — mavzu almashganda qayta chizamiz
  if(_themeReady) _redrawChartsForTheme();
}
function _redrawChartsForTheme(){
  try{
    if(typeof chartInst!=='undefined'&&chartInst&&typeof renderChart==='function') renderChart();
    if(typeof _cdChartInst!=='undefined'&&_cdChartInst&&document.getElementById('curDetailPanel')?.classList.contains('open')) renderCdChart();
    if(typeof _portChartInst!=='undefined'&&_portChartInst&&typeof renderPortfolio==='function') renderPortfolio();
  }catch(e){console.error(e);}
}
function toggleTheme(){
  haptic('impact','medium');
  // Sarlavhadagi tugma ko'rinib turgan mavzuning teskarisiga o'tkazadi
  STATE.THEME=getEffectiveTheme()==='dark'?'light':'dark';
  localStorage.setItem('bn_theme',STATE.THEME);
  localStorage.setItem('bn_theme_manual','1');
  applyTheme();
}
// ── THEME SHEET ──
function openThemeSheet(){
  haptic('impact','light');
  document.getElementById('themeSheetOverlay').classList.add('open');
  document.getElementById('themeSheet').classList.add('open');
  updateThemeRadios();
  pushBack(closeThemeSheet,'themeSheet');
}
function closeThemeSheet(){
  document.getElementById('themeSheetOverlay').classList.remove('open');
  document.getElementById('themeSheet').classList.remove('open');
  popBack('themeSheet');
}
function updateThemeRadios(){
  const mode=_themeMode();
  ['system','light','dark'].forEach(t=>{
    const el=document.getElementById('trad-'+t);
    if(el)el.classList.toggle('on',mode===t);
    el?.closest('.theme-opt')?.setAttribute('aria-checked',String(mode===t));
  });
}
function setThemeOption(t){
  haptic('impact','light');
  STATE.THEME=t;
  localStorage.setItem('bn_theme',t);
  if(t==='system'){localStorage.removeItem('bn_theme_manual');}
  else{localStorage.setItem('bn_theme_manual','1');}
  updateThemeRadios();
  applyTheme();
  setTimeout(closeThemeSheet,260);
}
applyTheme();
_themeReady=true;
// Tizim yoki Telegram mavzusi o'zgarsa — faqat "Tizimli" rejimda ergashamiz
if(_darkMQ){
  const onSys=()=>{if(_themeMode()==='system')applyTheme();};
  if(_darkMQ.addEventListener) _darkMQ.addEventListener('change',onSys); else _darkMQ.addListener?.(onSys);
}
if(tg){try{tg.onEvent('themeChanged',()=>{if(_themeMode()==='system')applyTheme();});}catch(e){}}

// ── CLOCK ──
const clkEl=document.getElementById('clk');
if(clkEl){
  const tickClk=()=>{try{clkEl.textContent=new Date().toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});}catch{const d=new Date();clkEl.textContent=d.getHours().toString().padStart(2,'0')+':'+d.getMinutes().toString().padStart(2,'0');}};
  tickClk();setInterval(tickClk,1000);
}

// ── TABS (bo'limlar) ──
// Bo'limlar NOMI bo'yicha yo'naltiriladi: goTab('portfolio'). Oldin DOM indeksi ishlatilardi va
// goTab(3) Portfelni, goTab(4) bo'sh sahifani ochardi — chalkashlik shundan edi.
// Eski raqamli chaqiruvlar ham ishlaydi (TAB_BY_INDEX — .sec elementlarining DOM tartibi).
const TAB_SECTIONS={home:'s0',crypto:'s1',calc:'s2',portfolio:'s4',metals:'s3',profile:'s5',ai:'s-ai',settings:'s-soz',premium:'s-prem'};
const TAB_BY_INDEX=['home','crypto','calc','portfolio','metals','profile','ai','settings','premium'];
// Mobil pastki menyuda o'z tugmasi yo'q bo'limlar: qaysi tugma yoritiladi va "orqaga" qayerga qaytaradi
const TAB_PARENT={crypto:'home',portfolio:'home',metals:'home',premium:'settings'};
let _activeTab='home';
function activeTab(){return _activeTab;}
function _tabName(t){
  if(typeof t==='number') return TAB_BY_INDEX[t]||'home';
  return TAB_SECTIONS[t]?t:'home';
}
function goTab(t){
  const name=_tabName(t);
  haptic('select');
  // Metallar va Kripto alohida to'liq ekranli panelda (bosh sahifa plitkalari ham shularni ochadi) —
  // #s3/#s1 bo'limlariga o'tmaymiz, joriy bo'lim ustida panel ochiladi
  if(name==='metals'){openMetalsPanel();return;}
  if(name==='crypto'){openCryptoPanel();return;}
  // Ochiq panel/sheetlar yopiladi — yangi bo'lim ustida osilib qolmasin
  closeAllLayers();
  const secId=TAB_SECTIONS[name];
  document.querySelectorAll('.sec').forEach(s=>s.classList.toggle('on',s.id===secId));
  // Yoritish: shu bo'limning ko'rinib turgan tugmasi bo'lsa — o'zi, aks holda ota bo'lim tugmasi
  const navBtns=[...document.querySelectorAll('.nb,.nb-center')];
  const hasOwn=navBtns.some(b=>b.dataset.nav===name&&b.offsetParent!==null);
  const target=hasOwn?name:(TAB_PARENT[name]||name);
  navBtns.forEach(b=>{
    const on=b.dataset.nav===target;
    b.classList.toggle('on',on);
    if(on) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });
  _activeTab=name;
  window.scrollTo({top:0,behavior:'auto'});

  // Orqaga-stek yuqorida tozalandi; menyuda tugmasi yo'q bo'limdan ota bo'limga qaytiladi
  if(target!==name) pushBack(()=>goTab(target),'tab');
  updateMainButton(name);
  if(name==='calc') doCalc();
  if(name==='portfolio') renderPortfolio();
  if(name==='profile') renderProfileTab();
  if(name==='ai'){
    // Data tayyor bo'lsa tahlil, yo'qsa avval yuklanadi (renderAITahlil ichida)
    setTimeout(()=>renderAITahlil(),100);
  }
  if(name==='settings') renderSozlamalar();
}

// Pastki menyu yorliqlari — QISQA matn (applyLang uzun sarlavhalarni qo'ymasin, 360px ga sig'sin)
const NAV_LABELS={
  uz:    {home:'Kurslar',crypto:'Kripto',metals:'Metallar',ai:'AI Tahlil',calc:'Hisob',calc_long:'Kalkulyator',portfolio:'Portfel',settings:'Sozlamalar',profile:'Profil'},
  uz_cyr:{home:'Курслар',crypto:'Крипто',metals:'Металлар',ai:'AI Таҳлил',calc:'Ҳисоб',calc_long:'Калкулятор',portfolio:'Портфел',settings:'Созламалар',profile:'Профил'},
  qqp:   {home:'Kursler',crypto:'Kripto',metals:'Metallar',ai:'AI Analiz',calc:'Esap',calc_long:'Kalkulyator',portfolio:'Portfel',settings:'Sazlamalar',profile:'Profil'},
  ru:    {home:'Курсы',crypto:'Крипто',metals:'Металлы',ai:'AI Анализ',calc:'Расчёт',calc_long:'Калькулятор',portfolio:'Портфель',settings:'Настройки',profile:'Профиль'},
  en:    {home:'Rates',crypto:'Crypto',metals:'Metals',ai:'AI',calc:'Calc',calc_long:'Calculator',portfolio:'Portfolio',settings:'Settings',profile:'Profile'},
};
function applyNavLabels(){
  const L=NAV_LABELS[STATE.LANG]||NAV_LABELS.uz;
  document.querySelectorAll('[data-nav-i]').forEach(e=>{const k=e.dataset.navI;if(L[k])e.textContent=L[k];});
}

// ── KLAVIATURA VA EKRAN O'QIGICH ──
// onclick'li div/span'lar (statik va keyin innerHTML bilan qo'shilganlari) tugmadek ishlasin:
// role="button" + tabindex="0", Enter/Space bosilganda click. Overlay fonlar bundan mustasno.
const _NATIVE_CTRL='button,a,input,select,textarea,label,summary';
function _markClickable(el){
  if(el.matches(_NATIVE_CTRL)||/overlay/i.test(el.className||'')) return;
  if(!el.hasAttribute('role')) el.setAttribute('role','button');
  if(!el.hasAttribute('tabindex')) el.tabIndex=0;
}
function enhanceClickables(root){
  if(!root||root.nodeType!==1) return;
  if(root.hasAttribute('onclick')) _markClickable(root);
  root.querySelectorAll('[onclick]').forEach(_markClickable);
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ') return;
  const el=e.target;
  // role="link" (P2P/xarita qatorlari) ham — ular data-ext-url click orqali ochiladi
  if(!(el instanceof HTMLElement)||!/^(button|radio|tab|link)$/.test(el.getAttribute('role')||'')||el.matches(_NATIVE_CTRL)) return;
  e.preventDefault();
  el.click();
});
enhanceClickables(document.body);
new MutationObserver(muts=>{
  for(const m of muts) m.addedNodes.forEach(enhanceClickables);
}).observe(document.body,{childList:true,subtree:true});

// ── DATA REFS ──
const FL={USD:'us',EUR:'eu',RUB:'ru',GBP:'gb',CNY:'cn',KZT:'kz',TRY:'tr',JPY:'jp',CHF:'ch',UZS:'uz'};
const NM={
  uz:{USD:'AQSH dollari',EUR:'Evro',RUB:'Rossiya rubli',GBP:'Britaniya funti',CNY:'Xitoy yuani',KZT:'Qozog\'iston tengesi',TRY:'Turk lirasi',JPY:'Yaponiya iyenasi',CHF:'Shveytsariya franki'},
  ru:{USD:'Доллар США',EUR:'Евро',RUB:'Рубль',GBP:'Фунт стерлингов',CNY:'Китайский юань',KZT:'Тенге',TRY:'Турецкая лира',JPY:'Йена',CHF:'Швейцарский франк'},
  en:{USD:'US Dollar',EUR:'Euro',RUB:'Russian Ruble',GBP:'British Pound',CNY:'Chinese Yuan',KZT:'Kazakhstani Tenge',TRY:'Turkish Lira',JPY:'Japanese Yen',CHF:'Swiss Franc'},
};
// CoinGecko rasmiy logo URL lari
const CLOGO={
  BTC:'https://assets.coingecko.com/coins/images/1/small/bitcoin.png',
  ETH:'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  TON:'https://assets.coingecko.com/coins/images/17980/small/ton_symbol.png',
  BNB:'https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png',
  SOL:'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDT:'https://assets.coingecko.com/coins/images/325/small/Tether.png',
};
// Metal SVG logolar (inline, hech qanday tashqi URL kerak emas)
const MLOGO={
  XAU:`<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="au" cx="35%" cy="30%"><stop stop-color="#FFE566"/><stop offset="1" stop-color="#A87010"/></radialGradient></defs><circle cx="20" cy="20" r="20" fill="url(#au)"/><text x="20" y="25" text-anchor="middle" font-size="14" font-weight="bold" fill="#5a3200" font-family="serif">Au</text></svg>`,
  XAG:`<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="ag" cx="35%" cy="30%"><stop stop-color="#eef2f8"/><stop offset="1" stop-color="#7a8a9a"/></radialGradient></defs><circle cx="20" cy="20" r="20" fill="url(#ag)"/><text x="20" y="25" text-anchor="middle" font-size="14" font-weight="bold" fill="#2a3a4a" font-family="serif">Ag</text></svg>`,
  XPT:`<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="pt" cx="35%" cy="30%"><stop stop-color="#d8eaf8"/><stop offset="1" stop-color="#506070"/></radialGradient></defs><circle cx="20" cy="20" r="20" fill="url(#pt)"/><text x="20" y="25" text-anchor="middle" font-size="14" font-weight="bold" fill="#102030" font-family="serif">Pt</text></svg>`,
  XPD:`<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="pd" cx="35%" cy="30%"><stop stop-color="#ead8ea"/><stop offset="1" stop-color="#705870"/></radialGradient></defs><circle cx="20" cy="20" r="20" fill="url(#pd)"/><text x="20" y="25" text-anchor="middle" font-size="14" font-weight="bold" fill="#301030" font-family="serif">Pd</text></svg>`,
};
// Binance zaxira manbasi uchun: belgi → CoinGecko id va nom (detal grafigi CoinGecko id talab qiladi)
const CG_IDS={BTC:['bitcoin','Bitcoin'],ETH:['ethereum','Ethereum'],BNB:['binancecoin','BNB'],SOL:['solana','Solana'],
  TON:['the-open-network','Toncoin'],XRP:['ripple','XRP'],ADA:['cardano','Cardano'],DOGE:['dogecoin','Dogecoin'],USDT:['tether','Tether']};
const MDATA={XAU:{cls:'g'},XAG:{cls:'s'},XPT:{cls:'p'},XPD:{cls:'pd'}};
const MNAME={
  uz:{XAU:'Oltin',XAG:'Kumush',XPT:'Platina',XPD:'Palladiy'},
  ru:{XAU:'Золото',XAG:'Серебро',XPT:'Платина',XPD:'Палладий'},
  en:{XAU:'Gold',XAG:'Silver',XPT:'Platinum',XPD:'Palladium'},
};


// ── RAQAM FORMATI — butun ilova uchun YAGONA oila (fmtFull / fmt / fmtBig) ──
// Asosi CalcCore.formatNumber (frontend/tests da testlangan): minglar tor bo'shliq U+202F,
// kasr doim nuqta — "12 023.61". toLocaleString('uz-UZ') ishlatilmaydi: Chrome uni "12,023.61",
// boshqa brauzerlar "12 023,61" qilib chiqarardi. Kasr nuqtasi toFixed() foizlari bilan ham bir xil.
function fmtFull(v,d=0){return CalcCore.formatNumber(v,d);}
// Qisqartirilgan: 1.25M / 3.40B (katta summalar uchun)
function fmt(v,d=0){
  if(v===null||v===undefined||v==='') return '—';
  const n=Number(v);
  if(n>=1e9) return (n/1e9).toFixed(2)+'B';
  if(n>=1e6) return (n/1e6).toFixed(2)+'M';
  return fmtFull(n,d);
}
function fmtBig(v){
  if(!v&&v!==0) return '—';
  const n=Number(v);
  if(n>=1e12) return '$'+(n/1e12).toFixed(2)+'T';
  if(n>=1e9) return '$'+(n/1e9).toFixed(2)+'B';
  if(n>=1e6) return '$'+(n/1e6).toFixed(2)+'M';
  return '$'+fmtFull(n,0);
}
const cl=v=>v>0?'up':v<0?'dn':'nt';
const ar=v=>v>0?'▲':v<0?'▼':'—';
const cname=c=>(NM[STATE.LANG]||NM.uz)[c]||c;
const mname=s=>(MNAME[STATE.LANG]||MNAME.uz)[s]||s;

// Joriy USD kursi — UZS qiymatlar har doim render paytida shu orqali hisoblanadi
// (oldin kripto/metall yuklangan paytdagi 12500 zaxira kursi "muzlab" qolardi).
const usdRate=()=>STATE.CBU.USD?.rate||STATE.USD_UZS;

// Sana/vaqtni qisqa ko'rsatish: bugun bo'lsa "14:30", aks holda "16.11, 14:30"
function _fmtStamp(ts){
  const d=new Date(ts);
  if(isNaN(d)) return '';
  const hm=d.toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
  if(d.toDateString()===new Date().toDateString()) return hm;
  return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}, ${hm}`;
}

// Metallar banks_data.json dagi `metals` dan (CONTRACT §1): {XAU:{usd,change},...}.
// USD kursi yangilanganda UZS ga bog'liq ochiq ko'rinishlarni qayta chizish
function _rerenderRateDependents(){
  if(document.getElementById('cryptoPanel')?.classList.contains('open')&&Object.keys(STATE.CRYPTO).length) renderCrypto();
  if(document.getElementById('metalsPanel')?.classList.contains('open')) renderMetals();
  if(document.getElementById('cryptoPanel')?.classList.contains('open')&&(P2P.buy?.length||P2P.sell?.length)) renderP2P();
}

// Oflayn/eskirgan ma'lumot belgisi (F17): kesh ko'rsatilayotganini va qachongi ekanini aytadi
function _setStaleBadge(stale){
  if(!stale){hideToast('stale');return;}
  const ts=STATE.FETCHED_AT||STATE.CACHE_TS;
  if(!ts&&!Object.keys(STATE.CBU).length) return;
  showToast(`Oflayn rejim · oxirgi yangilanish: ${ts?_fmtStamp(ts):'noma\'lum'}`,{id:'stale',ms:0,kind:'warn'});
}


// Mini grafik (sparkline) — oxirgi 7 kun.
// opts.onDark: to'q navy hero kartada ochroq yashil/qizil (yorug' mavzudagi --green navy ustida ko'rinmaydi)
// opts.width: piksel kenglik. Gradient id lari noyob — bir valyuta ikki joyda chizilsa ham to'qnashmaydi.
let _spkSeq=0;
function _sparklineSVG(cur,fullWidth=false,opts={}){
  const VW=100,VH=fullWidth?28:26,pad=2;
  const pts=chartHistory.filter(h=>h[cur]!=null).map(h=>h[cur]).slice(-7);
  if(pts.length<3) return '';
  const mn=Math.min(...pts),mx=Math.max(...pts);
  const range=mx-mn||1;
  const coords=pts.map((v,i)=>{
    const x=pad+(i/(pts.length-1))*(VW-pad*2);
    const y=VH-pad-((v-mn)/range)*(VH-pad*2);
    return`${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  // Rang konventsiyasi butun ilovada bir xil: kurs o'sdi — yashil, tushdi — qizil
  const isUp=pts[pts.length-1]>=pts[0];
  const col=opts.onDark?(isUp?'var(--hero-up)':'var(--hero-dn)'):(isUp?'var(--green)':'var(--red)');
  const last=coords.split(' ').pop().split(',');
  const lx=parseFloat(last[0]),ly=parseFloat(last[1]);
  const gid=`spk${++_spkSeq}`;
  const w=fullWidth?'100%':(opts.width||60);
  return`<svg width="${w}" height="${VH}" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none" style="display:block;overflow:visible" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" style="stop-color:${col};stop-opacity:.28"/>
      <stop offset="100%" style="stop-color:${col};stop-opacity:0"/>
    </linearGradient></defs>
    <polygon points="${coords} ${(VW-pad).toFixed(1)},${VH} ${pad},${VH}" fill="url(#${gid})"/>
    <polyline points="${coords}" fill="none" style="stroke:${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    ${fullWidth?'':`<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.2" style="fill:${col}"/>`}
  </svg>`;
}

// Kurs o'zgarishi: ▲/▼ strelka + rang (faqat rangga tayanmaslik uchun strelka ham bor)
function _cbuChange(i){
  const d=+i.diff||0;
  const cls=d>0?'up':d<0?'dn':'nt';
  const pct=i.diff_pct!=null?+i.diff_pct:(i.rate?d/i.rate*100:0);
  const arrow=d>0?'▲':d<0?'▼':'';
  const txt=d?`${arrow} ${fmtFull(Math.abs(d),2)}`:'o\'zgarishsiz';
  const pctTxt=d?` (${d>0?'+':'−'}${Math.abs(pct).toFixed(2)}%)`:'';
  const sr=d>0?'oshdi':d<0?'pasaydi':'o\'zgarmadi';
  return {cls,txt,pctTxt,sr};
}
// Kurs kasr qismi: CBU 2 xonali beradi; 10 dan kichik kurslar uchun 4 xona
const _rateDec=r=>r<10?4:2;

// "Yangilangan HH:MM" — banks_data.json `updated` vaqti (yo'q bo'lsa oxirgi muvaffaqiyatli yuklash)
function _renderDataStamp(){
  const el=document.getElementById('cbuUpdated');
  if(!el) return;
  const ts=STATE.DATA_UPDATED||STATE.FETCHED_AT||STATE.CACHE_TS;
  if(!ts){el.textContent='';return;}
  const d=new Date(ts);
  if(isNaN(d)){el.textContent='';return;}
  const label=typeof _fmtStamp==='function'?_fmtStamp(ts)
    :d.toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
  el.textContent=`Yangilangan ${label}`;
  // 12 soatdan eski bo'lsa nuqta oltin rangda — ma'lumot eskirganini bildiradi
  el.classList.toggle('stale',Date.now()-d.getTime()>12*3600e3);
  el.title=d.toLocaleString('uz-UZ');
}

// Banklar soni — "24 ta bank" qotib qolmasin, ma'lumotdan hisoblanadi
function _bankCount(){
  const names=new Set();
  Object.values(STATE.BANK_RATES||{}).forEach(arr=>Array.isArray(arr)&&arr.forEach(b=>b?.name&&names.add(b.name)));
  return names.size;
}

function renderCBU(){
  document.getElementById('v-load').style.display='none';
  document.getElementById('v-body').style.display='block';

  // Faqat 3 harfli kodlar (tashqi manbadan kelgan kalitlar HTML/onclick ga tushmasin)
  const all=Object.entries(STATE.CBU).filter(([c,i])=>/^[A-Z]{3}$/.test(c)&&i&&+i.rate>0);
  const HERO=['USD','EUR','RUB'];

  // ── Asosiy kartalar: USD katta, EUR/RUB ixcham ──
  const heroCards=HERO.map((c,idx)=>{
    const i=STATE.CBU[c]; if(!i||!(+i.rate>0)) return '';
    const ch=_cbuChange(i);
    const val=fmtFull(+i.rate,_rateDec(+i.rate));
    const spk=idx===0?_sparklineSVG(c,false,{onDark:true,width:96}):'';
    return`<div class="hc" role="button" tabindex="0" onclick="openCurDetail('${c}')"
        aria-label="${attr(`${cname(c)}: ${val} so'm, kecha bilan solishtirganda ${ch.sr}`)}">
      <div class="hc-top">
        <span class="hc-flag">${_flagImg(c,22,22)}</span>
        <span class="hc-name">${esc(cname(c))}</span>
        <span class="hc-code">${c}</span>
      </div>
      <div class="hc-val">${val}<span class="hc-unit">so'm</span></div>
      <div class="hc-foot">
        <span class="hc-chg ${ch.cls}">${ch.txt}${idx===0?ch.pctTxt:''}</span>
        ${spk?`<span class="hc-spk">${spk}</span>`:''}
      </div>
    </div>`;
  }).join('');

  // ── Boshqa valyutalar ro'yxati ──
  const rowsData=all.filter(([c])=>!HERO.includes(c));
  const rows=rowsData.map(([c,i])=>{
    const ch=_cbuChange(i);
    const val=fmtFull(+i.rate,_rateDec(+i.rate));
    const spk=_sparklineSVG(c,false);
    return`<div class="cbu-item" role="button" tabindex="0" onclick="openCurDetail('${c}')"
        aria-label="${attr(`${cname(c)} (${c}): ${val} so'm, ${ch.sr}`)}">
      <div class="cbu-flag">${_flagImg(c,36,36)}</div>
      <div class="cbu-name">
        <div class="cbu-name-code">${c}</div>
        <div class="cbu-name-full">${esc(cname(c))}</div>
      </div>
      ${spk?`<div class="cbu-spk">${spk}</div>`:''}
      <div class="cbu-right">
        <div class="cbu-rate">${val}</div>
        <div class="cbu-diff ${ch.cls}">${ch.txt}</div>
      </div>
    </div>`;
  }).join('');

  document.getElementById('cbuHero').innerHTML=heroCards;
  document.getElementById('cbuList').innerHTML=rows?
    `<div class="cbu-list-section"><h2 class="cbu-list-title">Boshqa valyutalar · CBU</h2>`+
    `<div class="cbu-list">${rows}</div></div>`:'';

  _renderDataStamp();
  const n=_bankCount();
  const bc=document.getElementById('bankCount');
  if(bc) bc.textContent=n?String(n):'';

  renderBankTable();
  saveCache();
}
function setBankCur(cur,btn){
  haptic('select');
  STATE.BANK_CUR=cur;
  localStorage.setItem('bn_cur',cur);
  document.querySelectorAll('.stab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  STATE.bankSort='';
  document.getElementById('bsort-buy')?.classList.remove('on');
  document.getElementById('bsort-sell')?.classList.remove('on');
  renderBankTable();
}

function setBankSort(dir){
  haptic('impact','light');
  STATE.bankSort = STATE.bankSort===dir ? '' : dir;
  const buyBtn=document.getElementById('bsort-buy');
  const sellBtn=document.getElementById('bsort-sell');
  buyBtn?.classList.toggle('on', STATE.bankSort==='buy');
  sellBtn?.classList.toggle('on', STATE.bankSort==='sell');
  renderBankTable();
}

function renderHeroCard(){
  // 0 qiymatli (kurs e'lon qilmagan) banklar "eng arzon sotish" bo'lib qolmasin
  const usdRows=(STATE.BANK_RATES['USD']||[]).filter(b=>b&&(+b.buy>0||+b.sell>0));
  const bv=document.getElementById('heroBuyVal');
  const bk=document.getElementById('heroBuyBank');
  const sv=document.getElementById('heroSellVal');
  const sk=document.getElementById('heroSellBank');
  const df=document.getElementById('heroDiff');
  const cnt=document.getElementById('heroBankCount');
  if(cnt){const n=_bankCount();cnt.textContent=n?`${n} ta bank`:'';}
  if(!usdRows.length) return;
  const buys=usdRows.filter(b=>+b.buy>0), sells=usdRows.filter(b=>+b.sell>0);
  const topBuy=buys.reduce((a,b)=>+b.buy>+a.buy?b:a,buys[0]);
  const topSell=sells.reduce((a,b)=>+b.sell<+a.sell?b:a,sells[0]);
  if(topBuy){
    if(bv) bv.textContent=fmtFull(+topBuy.buy,0);
    if(bk) bk.textContent=topBuy.name;
  }
  if(topSell){
    if(sv) sv.textContent=fmtFull(+topSell.sell,0);
    if(sk) sk.textContent=topSell.name;
  }
  if(df&&STATE.CBU.USD&&topBuy){
    const diff=+topBuy.buy-STATE.CBU.USD.rate;
    const cls=diff>0?'up':diff<0?'dn':'';
    df.innerHTML=`CBU: <b>${fmtFull(STATE.CBU.USD.rate,0)}</b> · farq: <span class="${cls}">${diff>0?'+':diff<0?'−':''}${fmtFull(Math.abs(diff),0)}</span>`;
  }
}

function renderBankTable(){
  renderHeroCard();
  const allRows=STATE.BANK_RATES[STATE.BANK_CUR]||[];
  const q=(document.getElementById('bankSearch')?.value||'').toLowerCase().trim();
  let rows=q?allRows.filter(b=>b.name.toLowerCase().includes(q)):[...allRows];
  if(STATE.bankSort==='buy') rows.sort((a,b)=>b.buy-a.buy);
  // Sotish bo'yicha: e'lon qilinmagan (0) kurslar oxirida
  else if(STATE.bankSort==='sell') rows.sort((a,b)=>(+a.sell>0?+a.sell:Infinity)-(+b.sell>0?+b.sell:Infinity));
  else rows.sort((a,b)=>b.buy-a.buy);
  if(!rows.length){
    document.getElementById('bankTable').innerHTML=`<div class="ltxt" style="padding:16px">⚠️ ${q?'Bank topilmadi':'Kurslar yo\'q'}</div>`;
    return;
  }
  // 0 = bank shu yo'nalishda kurs e'lon qilmagan (masalan RUB sotib olish) — "eng yaxshi" hisobiga kirmaydi
  const buys=allRows.map(b=>+b.buy).filter(v=>v>0), sells=allRows.map(b=>+b.sell).filter(v=>v>0);
  const topBuy=buys.length?Math.max(...buys):NaN, topSell=sells.length?Math.min(...sells):NaN;
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  const rateTxt=v=>+v>0?fmtFull(v,dec):'—';
  // Bosilganda bank ma'lumoti indeks orqali olinadi — nom inline JS ga qo'yilmaydi (XSS/qo'shtirnoq xatosi)
  _bankRowsView=rows;
  const cards=rows.map((b,idx)=>{
    const isBestBuy=+b.buy===topBuy;
    const isBestSell=+b.sell===topSell;
    const badge=isBestBuy?`<span class="brc-best">★ BUY</span>`:isBestSell?`<span class="brc-best sell">★ SELL</span>`:'';
    return`<div class="brc" data-bank-idx="${idx}" role="button" tabindex="0">
      <div class="brc-body">
        <div class="brc-top">
          <span class="brc-n">${idx+1}</span>
          <span class="brc-name">${esc(b.name)}</span>
          ${badge}
        </div>
        <div class="brc-rates">
          <div class="brc-rate-item buy"><span>Sotib olish</span><b>${rateTxt(b.buy)}</b></div>
          <div class="brc-rate-div"></div>
          <div class="brc-rate-item sell"><span>Sotish</span><b>${rateTxt(b.sell)}</b></div>
        </div>
      </div>
      <span class="brc-chev">›</span>
    </div>`;
  }).join('');
  document.getElementById('bankTable').innerHTML=`<div class="brc-list">${cards}</div>`;
}
let _bankRowsView=[];
// Bank kartasi bosilganda (delegatsiya) — sichqoncha va klaviatura (Enter/Space)
function _onBankCardActivate(e){
  const card=e.target.closest?.('#bankTable [data-bank-idx]');
  if(!card) return;
  if(e.type==='keydown'&&e.key!=='Enter'&&e.key!==' ') return;
  e.preventDefault();
  const b=_bankRowsView[+card.dataset.bankIdx];
  if(b) openBankCalc(b.name,b.buy,b.sell);
}
// Enter/Space ni yuqoridagi umumiy role="button" handleri click ga aylantiradi — alohida keydown
// tinglovchi qo'shilsa sheet ikki marta ochilardi
document.addEventListener('click',_onBankCardActivate);

// ══════════════════════════════════════════
// ── P2P BOZOR KURSI ──
// ══════════════════════════════════════════
let P2P={};
let _p2pTab='buy'; // 'buy'=user oladi (USDT sotib olish takliflari) | 'sell'=user sotadi

// P2P endi faqat o'z backendimiz orqali (CONTRACT §3): corsproxy.io/allorigins o'lik, Binance esa
// brauzerdan CORS bermaydi. Javob: {offers:[{price,min,max,nick,orders,rate}]}.
function _normP2POffer(o){
  const rate=Math.min(100,Math.max(0,Number(o?.rate)||0));
  return {
    price:Number(o?.price)||0,
    minAmt:Number(o?.min)||0,
    maxAmt:Number(o?.max)||0,
    nick:String(o?.nick??'—').slice(0,64),
    orders:Number(o?.orders)||0,
    // Backend bajarilish foizini 0..100 da beradi (Binance monthFinishRate × 100)
    ratePct:rate,
  };
}
async function _fetchP2PSide(type){
  const d=await apiFetch(`/api/p2p?type=${type}`,{timeout:20000,slowHint:false});
  return (Array.isArray(d.offers)?d.offers:[]).map(_normP2POffer).filter(o=>o.price>0);
}

function _p2pMessage(html){
  const bodyEl=document.getElementById('p2pBody');
  const lv=document.getElementById('p2pLive');
  if(lv) lv.style.display='none';
  if(bodyEl) bodyEl.innerHTML=`<div class="bn-empty">${html}</div>`;
}

let _p2pLoading=null;
async function loadP2P(manual=false){
  if(_p2pLoading) return _p2pLoading;
  // Keshdagi P2P ko'rsatilib turgan bo'lsa spinner bilan almashtirmaymiz
  if(manual||!(P2P.buy?.length||P2P.sell?.length))
    _p2pMessage(`<div class="spinner" style="margin:0 auto 8px"></div>Yuklanmoqda...`);
  _p2pLoading=(async()=>{
    const [b,s]=await Promise.allSettled([_fetchP2PSide('BUY'),_fetchP2PSide('SELL')]);
    const buy=b.status==='fulfilled'?b.value:[];
    const sell=s.status==='fulfilled'?s.value:[];
    if(!buy.length&&!sell.length){
      // Oldingi (kesh) ma'lumot bo'lsa uni qoldiramiz, faqat ogohlantiramiz
      if(P2P.buy?.length||P2P.sell?.length){
        if(manual) showToast('P2P yangilanmadi — oldingi ma\'lumot ko\'rsatilmoqda',{kind:'warn'});
        return;
      }
      _p2pMessage(`⚠️ P2P ma'lumot vaqtincha mavjud emas
        <button class="bn-retry" data-p2p-retry>↻ Qayta urinish</button>`);
      return;
    }
    P2P={buy,sell,updated:Date.now()};
    renderP2P();
    saveCache();
  })().finally(()=>{_p2pLoading=null;});
  return _p2pLoading;
}
document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-p2p-retry]')){haptic('impact','light');loadP2P(true);}
});

function setP2PTab(tab){
  haptic('select');
  _p2pTab=tab;
  document.getElementById('p2ptab-buy')?.classList.toggle('on',tab==='buy');
  document.getElementById('p2ptab-sell')?.classList.toggle('on',tab==='sell');
  _renderP2POffers();
}

function renderP2P(){
  const el=document.getElementById('p2pBody');
  const liveEl=document.getElementById('p2pLive');
  if(!el) return;
  if(liveEl) liveEl.style.display='flex';

  if(!P2P.buy?.length&&!P2P.sell?.length){
    el.innerHTML=`<div style="padding:16px;text-align:center;color:var(--text3);font-size:11px">Takliflar yo'q</div>`;
    return;
  }

  P2P.buy=P2P.buy||[];P2P.sell=P2P.sell||[];
  const bestBuy=P2P.buy[0]?.price||0;   // eng arzon USDT seller (user USDT oladi)
  const bestSell=P2P.sell[0]?.price||0; // eng qimmat USDT buyer (user USDT sotadi)
  const cbuRate=usdRate();
  const bankBestBuy=(STATE.BANK_RATES.USD||[]).reduce((a,b)=>b.buy>a?b.buy:a,0);
  const spread=bestBuy>0&&bestSell>0?bestBuy-bestSell:0;

  const diffCBU=cbuRate>0?((bestBuy-cbuRate)/cbuRate*100):0;
  const diffBank=bankBestBuy>0?((bestBuy-bankBestBuy)/bankBestBuy*100):0;

  const fmtDiff=(pct)=>{
    const up=pct>=0;
    return`<span style="color:${up?'var(--green)':'var(--red)'}">
      ${up?'▲':'▼'} ${Math.abs(pct).toFixed(2)}%</span>`;
  };

  el.innerHTML=`
    <div class="p2p-grid">
      <div class="p2p-side buy">
        <div class="p2p-side-lbl">💚 Siz olasiz</div>
        <div class="p2p-price">${bestBuy>0?fmtFull(bestBuy,0):'—'}</div>
        <div class="p2p-sub">so'm / USDT</div>
        <div style="font-size:9px;color:var(--text3);margin-top:3px">eng arzon taklif</div>
      </div>
      <div class="p2p-side sell">
        <div class="p2p-side-lbl">🔴 Siz sotasiz</div>
        <div class="p2p-price">${bestSell>0?fmtFull(bestSell,0):'—'}</div>
        <div class="p2p-sub">so'm / USDT</div>
        <div style="font-size:9px;color:var(--text3);margin-top:3px">eng yuqori taklif</div>
      </div>
    </div>
    <div class="p2p-diff-bar">
      <div class="p2p-diff-item">
        <span class="p2p-diff-lbl">Spread</span>
        <span class="p2p-diff-val" style="color:var(--text2)">${spread>0?fmtFull(spread,0)+' so\'m':'—'}</span>
      </div>
      <div class="p2p-diff-item">
        <span class="p2p-diff-lbl">CBU farqi</span>
        <span class="p2p-diff-val">${cbuRate>0?fmtDiff(diffCBU):'—'}</span>
      </div>
      <div class="p2p-diff-item">
        <span class="p2p-diff-lbl">Bank farqi</span>
        <span class="p2p-diff-val">${bankBestBuy>0?fmtDiff(diffBank):'—'}</span>
      </div>
    </div>
    <div class="p2p-tab-row">
      <button id="p2ptab-buy" class="p2p-tab buy on" onclick="setP2PTab('buy')">
        💚 Siz olasiz · ${P2P.buy.length} taklif
      </button>
      <button id="p2ptab-sell" class="p2p-tab sell" onclick="setP2PTab('sell')">
        🔴 Siz sotasiz · ${P2P.sell.length} taklif
      </button>
    </div>
    <div class="p2p-offers" id="p2pOffers"></div>
    ${P2P.updated?`<div class="bn-stamp">Yangilangan: ${esc(_fmtStamp(P2P.updated))}</div>`:''}`;

  // Tanlangan tab qayta chizishda ham saqlanadi
  document.getElementById('p2ptab-buy')?.classList.toggle('on',_p2pTab==='buy');
  document.getElementById('p2ptab-sell')?.classList.toggle('on',_p2pTab==='sell');
  _renderP2POffers();
}

function _renderP2POffers(){
  const el=document.getElementById('p2pOffers');
  if(!el) return;
  const offers=_p2pTab==='buy'?P2P.buy:P2P.sell;
  if(!offers?.length){el.innerHTML='';return;}
  const isBuy=_p2pTab==='buy';

  // Binance savdo sahifasi — URL faqat bizning shablondan, tashqi ma'lumot qo'shilmaydi
  const url=`https://p2p.binance.com/trade/${isBuy?'buy':'sell'}/USDT?fiat=UZS`;
  const kfmt=v=>v>=1000000?(v/1000000).toFixed(1)+'M':(v/1000).toFixed(0)+'K';
  el.innerHTML=`<div class="p2p-offers-lbl">${isBuy?'Eng arzon USDT sotuvchilar (siz sotib olasiz)':'Eng yuqori USDT xaridorlar (siz sotasiz)'}</div>`
    +offers.map((o,i)=>{
      const minK=kfmt(o.minAmt||0), maxK=kfmt(o.maxAmt||0);
      const ratePct=o.ratePct??((o.rate||0)*100);
      return`<div class="p2p-row" data-ext-url="${attr(url)}" role="link" tabindex="0">
        <div style="font-size:18px;width:30px;text-align:center;flex-shrink:0">${i===0?'⭐':'👤'}</div>
        <div class="p2p-trader">
          <div class="p2p-trader-name">${esc(o.nick)}</div>
          <div class="p2p-trader-stat">${fmtFull(Number(o.orders)||0)} ta savdo · ${(Number(ratePct)||0).toFixed(1)}% bajarilgan</div>
        </div>
        <div>
          <div class="p2p-row-price" style="color:${isBuy?'var(--green)':'var(--red)'}">${fmtFull(o.price,0)}</div>
          <div class="p2p-row-limit">${minK} – ${maxK} UZS</div>
        </div>
        <div class="p2p-row-arr">↗</div>
      </div>`;
    }).join('');
}

// ── KRIPTO ──
// Manbalar ketma-ket (F11): 1) CoinGecko /coins/markets — id, nom, rasm, market cap, supply, ATH bor;
// 2) o'z backendimiz /api/crypto/top; 3) Binance (oz sonli koin, oxirgi chora).
// Oldin Promise.any eng tez javobni olardi — Binance'ning 9 ta nomsiz koini ro'yxatni qisqartirib qo'yardi.
const CRYPTO_TOP_N=100;

async function _cryptoFromCoinGecko(signal){
  const arr=await fetchJSON(
    `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${CRYPTO_TOP_N}&page=1&sparkline=false&price_change_percentage=24h`,
    {timeout:9000,signal});
  if(!Array.isArray(arr)||arr.length<5) throw new NetError('CoinGecko bo\'sh javob');
  const m={};
  arr.forEach(c=>{
    const s=String(c.symbol||'').toUpperCase();
    // Bir xil belgili koinlar bo'lsa — kattaroq (yuqori reytingli) qoladi
    if(s&&!m[s]) m[s]={rank:c.market_cap_rank||9999,name:c.name||s,image:c.image||'',cgId:c.id||'',
      usd:Number(c.current_price)||0,change:Number(c.price_change_percentage_24h)||0,
      mcap:Number(c.market_cap)||0,volume:Number(c.total_volume)||0,
      supply:Number(c.circulating_supply)||0,ath:Number(c.ath)||0};
  });
  return m;
}

async function _cryptoFromBackend(signal){
  const j=await apiFetch(`/api/crypto/top`,{timeout:20000,signal,slowHint:false});
  if(!Array.isArray(j.data)||j.data.length<5) throw new NetError('Backend bo\'sh javob');
  const m={};
  j.data.slice(0,CRYPTO_TOP_N).forEach(c=>{
    const s=String(c.symbol||'').toUpperCase();
    if(s&&!m[s]) m[s]={rank:c.rank||9999,name:c.name||s,image:c.image||'',cgId:c.id||CG_IDS[s]?.[0]||'',
      usd:Number(c.price)||0,change:Number(c.change_24h??c.change)||0,
      mcap:Number(c.market_cap??c.mcap)||0,volume:Number(c.volume)||0,
      supply:Number(c.circulating_supply)||0,ath:Number(c.ath)||0};
  });
  return m;
}

async function _cryptoFromBinance(signal){
  const syms=Object.keys(CG_IDS).filter(s=>s!=='USDT');
  const pairs=syms.map(s=>s+'USDT');
  const arr=await fetchJSON(
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(pairs))}`,
    {timeout:7000,signal});
  if(!Array.isArray(arr)) throw new NetError('Binance bo\'sh javob');
  const m={};
  arr.forEach(t=>{
    const sym=String(t.symbol||'').replace(/USDT$/,'');
    const usd=Number(t.lastPrice)||0;
    if(CG_IDS[sym]&&usd>0) m[sym]={rank:9999,name:CG_IDS[sym][1],image:CLOGO[sym]||'',cgId:CG_IDS[sym][0],
      usd,change:Number(t.priceChangePercent)||0,mcap:0,volume:Number(t.quoteVolume)||0,supply:0,ath:0};
  });
  m.USDT={rank:9999,name:'Tether',image:CLOGO.USDT||'',cgId:'tether',usd:1,change:0,mcap:0,volume:0,supply:0,ath:0};
  return m;
}

// Bir vaqtda faqat bitta yuklash; yangisi boshlansa eskisi bekor qilinadi (F20)
let _cryptoReq=null,_cryptoAC=null;
function loadCrypto(){
  if(_cryptoReq) return _cryptoReq;
  _cryptoAC=new AbortController();
  const signal=_cryptoAC.signal;
  _cryptoReq=(async()=>{
    for(const src of [_cryptoFromCoinGecko,_cryptoFromBackend,_cryptoFromBinance]){
      try{
        const m=await src(signal);
        if(Object.keys(m).length>=3){
          STATE.CRYPTO=m;
          STATE.CRYPTO_AT=Date.now();
          renderCrypto();
          return true;
        }
      }catch(e){if(e.code==='ABORTED') return false;}
    }
    if(!Object.keys(STATE.CRYPTO).length){
      const ld=document.getElementById('c-load');
      if(ld){
        ld.style.display='';
        ld.innerHTML=`<div class="bn-empty">⚠️ Kripto narxlari yuklanmadi<button class="bn-retry" data-crypto-retry>↻ Qayta urinish</button></div>`;
      }
    }
    return false;
  })().finally(()=>{_cryptoReq=null;});
  return _cryptoReq;
}
document.addEventListener('click',e=>{
  if(!e.target.closest?.('[data-crypto-retry]')) return;
  haptic('impact','light');
  const ld=document.getElementById('c-load');
  if(ld) ld.innerHTML=`<div class="spinner"></div><div class="ltxt">Yuklanmoqda...</div>`;
  loadCrypto();
});

// Kalkulyator/portfel kripto kursini talab qilsa — panel ochilmagan bo'lsa ham bir marta yuklash
function ensureCrypto(){
  if(Object.keys(STATE.CRYPTO).length) return Promise.resolve(true);
  return loadCrypto();
}

const _fmtCoinUsd=usd=>usd>=1000?'$'+fmt(usd,0):usd>=1?'$'+fmt(usd,2):usd>=0.01?'$'+usd.toFixed(4):'$'+usd.toFixed(6);

function renderCrypto(){
  const ld=document.getElementById('c-load'), body=document.getElementById('c-body');
  if(ld) ld.style.display='none';
  if(body) body.style.display='block';
  const grid=document.getElementById('cgrid');
  if(!grid) return;
  const n=Object.keys(STATE.CRYPTO).length;
  const lbl=document.getElementById('cryptoTopLbl');
  if(lbl) lbl.textContent=n>=CRYPTO_TOP_N?`Top ${CRYPTO_TOP_N} kripto`:`Kripto narxlari (${n})`;
  const q=(document.getElementById('csearchInput')?.value||'').toLowerCase().trim();
  const entries=Object.entries(STATE.CRYPTO)
    .filter(([sym,d])=>!q||sym.toLowerCase().includes(q)||String(d.name||'').toLowerCase().includes(q))
    .sort((a,b)=>(a[1].rank||9999)-(b[1].rank||9999));
  const rate=usdRate();
  grid.innerHTML=entries.map(([sym,d])=>{
    const usd=d.usd||0;
    const chg=d.change||0;
    const img=safeUrl(d.image);
    const logo=img?`<img src="${attr(img)}" alt="" loading="lazy" onerror="this.style.display='none'">`:esc(sym.slice(0,3));
    return`<div class="citem" data-sym="${attr(sym)}" role="button" tabindex="0" style="cursor:pointer">
      <span class="crank">${d.rank<1000?d.rank:''}</span>
      <div class="cico-s">${logo}</div>
      <div class="cname-b">
        <div class="cname-full">${esc(d.name||sym)}</div>
        <div class="csym-lbl">${esc(sym)} · ${fmtFull(Math.round(usd*rate))} so'm</div>
      </div>
      <div class="cprice-b">
        <div class="cprice-val">${_fmtCoinUsd(usd)}</div>
        <div class="cpct ${cl(chg)}">${ar(chg)} ${Math.abs(chg).toFixed(2)}%</div>
      </div>
    </div>`;
  }).join('')||`<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px">Topilmadi</div>`;
}
// Koin bosilganda — belgi data-sym dan (inline onclick ga tashqi matn qo'yilmaydi)
function _onCoinActivate(e){
  const it=e.target.closest?.('#cgrid [data-sym]');
  if(!it) return;
  if(e.type==='keydown'&&e.key!=='Enter'&&e.key!==' ') return;
  e.preventDefault();
  openCryptoDetail(it.dataset.sym);
}
document.addEventListener('click',_onCoinActivate);

// ── KRIPTO DETAL ──
let _cdCoin=null;
let _cdChartSeq=0,_cdChartAC=null; // eski grafik javobi yangi koinga chizilmasin (F20)
let _cdAISeq=0;

function openCryptoDetail(sym){
  const d=STATE.CRYPTO[sym];
  if(!d) return;
  haptic('select');
  _cdCoin=sym;
  _cdAISeq++;

  // Sarlavha — rasm URL faqat http(s), matnlar textContent orqali
  const img=safeUrl(d.image);
  document.getElementById('cdLogo').innerHTML=img
    ?`<img src="${attr(img)}" alt="" style="width:100%;height:100%;display:block;object-fit:cover;border-radius:50%">`
    :esc(sym.slice(0,3));
  document.getElementById('cdName').textContent=d.name||sym;
  document.getElementById('cdSym').textContent=d.rank&&d.rank<9999?`${sym} · #${d.rank}`:sym;

  // Narx (USD) va so'mdagi ekvivalent — joriy CBU kursi bilan
  const usd=d.usd||0;
  document.getElementById('cdPrice').textContent=_fmtCoinUsd(usd);
  const chg=d.change||0;
  document.getElementById('cdChange').innerHTML=
    `<span style="color:${chg>=0?'var(--green)':'var(--red)'};font-weight:700">${ar(chg)} ${Math.abs(chg).toFixed(2)}%</span>`+
    `<span style="color:var(--text3);margin-left:6px">24 soat · ≈ ${fmtFull(Math.round(usd*usdRate()))} so'm</span>`;

  // Bozor ma'lumotlari — manbada yo'q maydon "—"
  document.getElementById('cdMarket').innerHTML=[
    ['Bozor qiymati', d.mcap?fmtBig(d.mcap):'—'],
    ['24s hajmi',     d.volume?fmtBig(d.volume):'—'],
    ['Muomalada',     d.supply?`${fmtBig(d.supply).replace('$','')} ${esc(sym)}`:'—'],
    ['ATH',           d.ath?_fmtCoinUsd(d.ath):'—'],
  ].map(([lbl,val])=>`<div class="cd-mitem"><div class="cd-mitem-lbl">${lbl}</div><div class="cd-mitem-val">${val}</div></div>`).join('');

  _aiResetBtn('crypto');

  // Grafik tugmalari reset
  document.querySelectorAll('.cd-rbtn').forEach((b,i)=>b.classList.toggle('on',i===0));

  document.getElementById('cdOverlay').classList.add('open');
  document.getElementById('cdPanel').classList.add('open');
  pushBack(closeCryptoDetail,'cryptoDetail');

  loadCryptoChart(7);
}

function closeCryptoDetail(){
  haptic('select');
  document.getElementById('cdOverlay').classList.remove('open');
  document.getElementById('cdPanel').classList.remove('open');
  // Kutilayotgan grafik/AI javoblari endi kerak emas
  _cdChartSeq++;_cdAISeq++;
  _cdChartAC?.abort();
  popBack('cryptoDetail');
}

function _cdChartMsg(box,msg){
  box.innerHTML=`<div style="text-align:center;color:var(--text3);font-size:11px;padding:20px 0">${esc(msg)}</div>`;
}

async function loadCryptoChart(days,btn){
  if(btn){
    document.querySelectorAll('.cd-rbtn').forEach(b=>b.classList.remove('on'));
    btn.classList.add('on');
  }
  days=Number(days)||7;
  const sym=_cdCoin;
  const d=STATE.CRYPTO[sym];
  const box=document.getElementById('cdCoinChart');
  if(!d||!box) return;
  const seq=++_cdChartSeq;
  _cdChartAC?.abort();
  _cdChartAC=new AbortController();
  box.innerHTML=`<div class="spinner" style="width:22px;height:22px;border-width:2px"></div>`;
  // OHLC uchun CoinGecko id kerak (belgi emas: "btc" emas, "bitcoin")
  const cgId=d.cgId||CG_IDS[sym]?.[0];
  if(!cgId){_cdChartMsg(box,'Grafik mavjud emas');return;}
  try{
    const arr=await fetchJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/ohlc?vs_currency=usd&days=${days}`,
      {timeout:9000,signal:_cdChartAC.signal});
    if(seq!==_cdChartSeq) return;
    if(!Array.isArray(arr)||arr.length<2){_cdChartMsg(box,'Grafik mavjud emas');return;}

    // Ko'p bo'lsa kamaytirish (max ~55 sham)
    const step=Math.max(1,Math.floor(arr.length/55));
    const ohlc=arr.filter((_,i)=>i%step===0).map(r=>r.map(Number));

    const allP=ohlc.flatMap(([,o,h,l,c])=>[o,h,l,c]);
    const mn=Math.min(...allP),mx=Math.max(...allP);
    const range=mx-mn||1;

    const W=300,H=120,padL=2,padR=2,padT=6,padB=6;
    const n=ohlc.length;
    const slotW=(W-padL-padR)/n;
    const cw=Math.max(1.5,slotW*0.62);
    const py=v=>padT+(1-(v-mn)/range)*(H-padT-padB);

    const candles=ohlc.map(([,o,h,l,c],i)=>{
      const cx=padL+(i+0.5)*slotW;
      const col=c>=o?'#00d68f':'#ff4757';
      const bodyTop=py(Math.max(o,c)).toFixed(2);
      const bodyH=Math.max(1,Math.abs(py(o)-py(c))).toFixed(2);
      return`<line x1="${cx.toFixed(2)}" y1="${py(h).toFixed(2)}" x2="${cx.toFixed(2)}" y2="${py(l).toFixed(2)}" stroke="${col}" stroke-width="0.8" opacity="0.7"/>
<rect x="${(cx-cw/2).toFixed(2)}" y="${bodyTop}" width="${cw.toFixed(2)}" height="${bodyH}" fill="${col}" rx="0.5"/>`;
    }).join('');

    const pFirst=Number(arr[0][1]),pLast=Number(arr[arr.length-1][4]);
    const pDiff=((pLast-pFirst)/pFirst*100).toFixed(2);
    const isUp=pLast>=pFirst;

    box.innerHTML=`
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px;display:block" role="img" aria-label="${attr(sym)} narx grafigi">${candles}</svg>
      <div style="display:flex;justify-content:space-between;font-size:9.5px;color:var(--text3);margin-top:5px;padding:0 2px">
        <span>${days===7?'7 kun':days===30?'1 oy':'3 oy'} oldin: ${_fmtCoinUsd(pFirst)}</span>
        <span style="color:${isUp?'var(--green)':'var(--red)'};font-weight:700">${isUp?'+':''}${pDiff}%</span>
      </div>`;
  }catch(e){
    if(seq!==_cdChartSeq||e.code==='ABORTED') return;
    _cdChartMsg(box,e.status===429?'CoinGecko limiti — birozdan so\'ng urinib ko\'ring':'Grafik yuklanmadi');
  }
}

// Koin bo'yicha AI: shaxsiy Gemini kaliti bo'lsa — aynan shu koin bo'yicha; bo'lmasa server tahlili
function loadCryptoAI(force=false){
  const sym=_cdCoin;
  const d=STATE.CRYPTO[sym];
  const el=document.getElementById('cdAI');
  if(!d||!el) return;
  haptic('select');
  const seq=++_cdAISeq;
  const usd=d.usd||0;
  const prompt=`${d.name||sym} (${sym}) kriptovalyutasi haqida qisqa tahlil yoz (3-4 gap, o'zbek tilida, oddiy matn, HTML ishlatma):
Joriy narx: ${_fmtCoinUsd(usd)}
24 soatlik o'zgarish: ${(d.change||0).toFixed(2)}%
${d.mcap?`Bozor qiymati: ${fmtBig(d.mcap)}\n`:''}
Narx tendensiyasi va qisqa muddatli xavflar haqida yoz.`;
  return runItemAI({el,ctx:'crypto',prompt,cacheKey:'coin_'+sym,force,isCurrent:()=>seq===_cdAISeq&&_cdCoin===sym});
}

// ── METALLAR (F3) ──
// Narxlar faqat banks_data.json `metals` dan (backend skripti yozadi). Yahoo (CORS yo'q) va
// CoinGecko (noto'g'ri "silver" token, platina/palladiy yo'q) olib tashlandi.
async function loadMetals(){
  // JSON hali kelmagan bo'lsa — bitta umumiy so'rov (bank kurslari bilan bo'lishiladi)
  if(!STATE.METALS_CHECKED) await loadBankRates();
  renderMetals();
}

// ── Unit toggle ──
function setUnit(unit){
  haptic('select');
  STATE.METAL_UNIT = unit;
  localStorage.setItem('bn_unit', unit);
  document.getElementById('utab-oz').classList.toggle('on', unit==='oz');
  document.getElementById('utab-g').classList.toggle('on', unit==='g');
  renderMetalsGrid();
}

// UZS narxi har safar joriy USD kursi bilan hisoblanadi (1 unsiya uchun)
function metalUZS(sym,amountOz=1){
  const m=STATE.METALS[sym];
  return m?.usd>0?m.usd*amountOz*usdRate():null;
}

function renderMetalsGrid(){
  const grid=document.getElementById('mgrid');
  if(!grid) return;
  const rate=usdRate();
  const isGram=STATE.METAL_UNIT==='g';
  const tiles=Object.keys(MDATA).filter(sym=>STATE.METALS[sym]?.usd>0).map(sym=>{
    const d=STATE.METALS[sym];
    const chg=Number(d.change)||0;
    const gramUsd=CalcCore.ozToGram(d.usd);
    const mainUsd=isGram?gramUsd:d.usd;
    const mainUzs=Math.round(mainUsd*rate);
    const unitLbl=isGram?'g':'oz';
    const otherLbl=isGram?'oz':'g';
    const otherUsd=isGram?d.usd:gramUsd;
    return`<div class="mtile ${MDATA[sym].cls}">
      <span class="mico">${MLOGO[sym]||sym}</span>
      <div class="msym">${sym} · ${esc(mname(sym))}</div>
      <div class="mp">$${fmtFull(mainUsd,2)} <span class="ulbl">/${unitLbl}</span></div>
      <div class="muzs">${fmtFull(mainUzs)} <span style="opacity:.6">so'm/${unitLbl}</span></div>
      <div style="margin:4px 0"><span class="mch ${cl(chg)}">${ar(chg)} ${Math.abs(chg).toFixed(2)}%</span></div>
      <div class="mgram">1${otherLbl} = $${fmtFull(otherUsd,2)}</div>
    </div>`;
  });
  const stamp=STATE.METALS_UPDATED
    ?`<div class="bn-stamp" style="grid-column:1/-1">Jahon narxi (USD/unsiya) · yangilangan: ${esc(_fmtStamp(STATE.METALS_UPDATED))}</div>`:'';
  grid.innerHTML=tiles.join('')+stamp;
}

function renderMetals(){
  const ld=document.getElementById('m-load'), body=document.getElementById('m-body');
  if(!ld||!body) return;
  const has=Object.keys(STATE.METALS).some(s=>STATE.METALS[s]?.usd>0);
  if(!has){
    // Backend skripti hali `metals` yozmagan bo'lsa — noto'g'ri raqam o'rniga ochiq xabar
    body.style.display='none';
    ld.style.display='';
    ld.innerHTML=STATE.METALS_CHECKED
      ?`<div class="bn-empty">🥇 Metall narxlari tez orada<br><span style="font-size:11px">Ma'lumot manbasi ulanmoqda</span></div>`
      :`<div class="spinner"></div><div class="ltxt">Yuklanmoqda...</div>`;
    return;
  }
  ld.style.display='none';
  body.style.display='block';
  renderMetalsGrid();
}

// ── BANK STAVKALARI ──
// Taxminiy yillik stavkalar (so'mdagi omonat/iste'mol krediti). Nomlar banks_data.json dagi
// bank.uz yozilishiga mos (TBC Bank va Trastbank u ro'yxatda yo'q). UI'da sanasi ko'rsatiladi.
// TODO: stavkalar bank saytlaridan tekshirilmagan — har chorakda yangilab, RATES_AS_OF ni o'zgartiring.
const RATES_AS_OF='2026 holatiga';
const DEP_BANKS=[
  {name:'Anorbank',             dep:25.5, minAmt:500000},
  {name:'TBC Bank',             dep:25,   minAmt:1000000},
  {name:'Kapitalbank',          dep:24,   minAmt:1000000},
  {name:'Davr bank',            dep:24,   minAmt:500000},
  {name:'Hamkorbank',           dep:23.5, minAmt:1000000},
  {name:'Ipak Yuli Bank',       dep:23,   minAmt:1000000},
  {name:'Trastbank',            dep:23,   minAmt:500000},
  {name:'Agrobank',             dep:22,   minAmt:500000},
  {name:'Asakabank',            dep:22,   minAmt:1000000},
  {name:'Xalq Banki',           dep:21,   minAmt:500000},
  {name:'Ziraat Bank',          dep:20,   minAmt:1000000},
  {name:'O‘zsanoatqurilishbank',dep:20,   minAmt:500000},
];
const KRED_BANKS=[
  {name:'Xalq Banki',           kred:22, max:500000000},
  {name:'Agrobank',             kred:23, max:200000000},
  {name:'Asakabank',            kred:24, max:300000000},
  {name:'O‘zsanoatqurilishbank',kred:24, max:200000000},
  {name:'TBC Bank',             kred:25, max:150000000},
  {name:'Ipak Yuli Bank',       kred:25, max:200000000},
  {name:'Kapitalbank',          kred:26, max:250000000},
  {name:'Hamkorbank',           kred:26, max:200000000},
  {name:'Davr bank',            kred:27, max:100000000},
  {name:'Trastbank',            kred:27, max:100000000},
  {name:'Anorbank',             kred:28, max:150000000},
];

// ── CURRENCY PICKER ──
const CPICK_ITEMS=[
  {code:'USD',name:'AQSH dollari',    type:'fiat'},
  {code:'EUR',name:'Evro',            type:'fiat'},
  {code:'RUB',name:'Rossiya rubli',   type:'fiat'},
  {code:'GBP',name:'Britaniya funti', type:'fiat'},
  {code:'CNY',name:'Xitoy yuani',     type:'fiat'},
  {code:'KZT',name:'Qozogiston tengesi',type:'fiat'},
  {code:'UZS',name:"O'zbek so'mi",   type:'fiat'},
  {code:'BTC',name:'Bitcoin',         type:'crypto'},
  {code:'ETH',name:'Ethereum',        type:'crypto'},
  {code:'USDT',name:'Tether (USDT)',  type:'crypto'},
  {code:'TON',name:'TON',             type:'crypto'},
  {code:'SOL',name:'Solana',          type:'crypto'},
  {code:'XAU',name:'Oltin (Gold)',    type:'metal'},
];
const CPICK_GROUPS=[
  {label:'💱 Valyutalar', type:'fiat'},
  {label:'₿ Kriptovalyuta', type:'crypto'},
  {label:'🏅 Qimmatli metallar', type:'metal'},
];
let _cpickTarget=null;

// Bayroqlar o'z serverimizda (frontend/flags/*.svg): flagcdn noto'g'ri o'lchamlarda 404 qaytarib,
// Chrome ularni ORB bilan bloklardi. Fayl topilmasa yoki kod noma'lum bo'lsa — valyuta kodi
// yozilgan neytral belgi (bo'sh joy yoki singan rasm qolmaydi).
function _flagFallback(code){
  return `<span class="flag-fb" aria-hidden="true">${esc(String(code||'').slice(0,4))}</span>`;
}
// onerror: rasm o'rniga kod yozilgan belgi (textContent — HTML sifatida talqin qilinmaydi)
const _FLAG_ONERROR=`var s=document.createElement('span');s.className='flag-fb';s.textContent=this.dataset.code||'';this.replaceWith(s)`;
function _flagImg(code,w=28,h=19){
  const iso=FL[code];
  if(!iso) return _flagFallback(code);
  return `<img src="flags/${iso}.svg" width="${w}" height="${h}" alt="" data-code="${attr(code)}" style="border-radius:3px;object-fit:cover;display:inline-block;vertical-align:middle" onerror="${_FLAG_ONERROR}">`;
}
function _cpickIcoHTML(code,size=24){
  if(FL[code]){
    return `<img src="flags/${FL[code]}.svg" width="${size}" height="${size}" alt="" data-code="${attr(code)}" style="border-radius:50%;object-fit:cover;display:block" onerror="${_FLAG_ONERROR}">`;
  }
  if(CLOGO[code]) return `<img src="${CLOGO[code]}" alt="" data-code="${attr(code)}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover" onerror="${_FLAG_ONERROR}">`;
  if(MLOGO[code]) return `<span class="msvg" style="width:${size}px;height:${size}px;display:inline-flex">${MLOGO[code]}</span>`;
  return _flagFallback(code);
}

function _cpickSetDisplay(which, code){
  document.getElementById(which+'Ico').innerHTML=_cpickIcoHTML(code,22);
  document.getElementById(which+'Val').textContent=code;
}

function openCpick(which){
  haptic('select');
  _cpickTarget=which;
  const cur=document.getElementById(which)?.value||'';
  const list=document.getElementById('cpickList');
  list.innerHTML=CPICK_GROUPS.map(g=>{
    const items=CPICK_ITEMS.filter(i=>i.type===g.type);
    return `<div class="cpick-group-lbl">${g.label}</div>`+
      items.map(item=>`
        <div class="cpick-item${item.code===cur?' on':''}" onclick="selectCpick('${item.code}')">
          <div class="cpick-item-ico">${_cpickIcoHTML(item.code,28)}</div>
          <div class="cpick-item-info">
            <div class="cpick-item-code">${item.code}</div>
            <div class="cpick-item-name">${item.name}</div>
          </div>
          ${item.code===cur?'<div class="cpick-item-chk">✓</div>':''}
        </div>`).join('');
  }).join('');
  document.getElementById('cpickOverlay').classList.add('on');
  document.getElementById('cpickPanel').classList.add('on');
  pushBack(closeCpick,'cpick');
}

function selectCpick(code){
  if(!_cpickTarget) return;
  haptic('impact','light');
  const sel=document.getElementById(_cpickTarget);
  if(sel) sel.value=code;
  _cpickSetDisplay(_cpickTarget, code);
  closeCpick();
  doCalc();
}

function closeCpick(){
  document.getElementById('cpickOverlay').classList.remove('on');
  document.getElementById('cpickPanel').classList.remove('on');
  _cpickTarget=null;
  popBack('cpick');
}

// ── CALCULATOR ──
function qa(v){document.getElementById('amt').value=v;doCalc()}

function doSwap(){
  const fc=document.getElementById('fc');
  const tc=document.getElementById('tc');
  const tmp=fc.value; fc.value=tc.value; tc.value=tmp;
  _cpickSetDisplay('fc',fc.value);
  _cpickSetDisplay('tc',tc.value);
  haptic('impact','medium');
  doCalc();
}
// 1 birlik necha so'm — barcha kurslar joriy holatdan, render paytida (F11: kripto/metall UZS "muzlamaydi")
function rateUZS(c){
  if(c==='UZS') return 1;
  if(STATE.CBU[c]?.rate>0) return STATE.CBU[c].rate;
  if(STATE.CRYPTO[c]?.usd>0) return STATE.CRYPTO[c].usd*usdRate();
  if(STATE.METALS[c]?.usd>0) return metalUZS(c);
  return null;
}
function toUZS(a,c){return CalcCore.toUZS(a,c,rateUZS);}
function frUZS(a,c){return CalcCore.fromUZS(a,c,rateUZS);}
const _CRYPTO_CODES=new Set(['BTC','ETH','USDT','TON','SOL','BNB']);
function doCalc(){
  const a   = parseFloat(document.getElementById('amt').value)||0;
  const f   = document.getElementById('fc').value;
  const t   = document.getElementById('tc').value;
  const fromEl = document.getElementById('resfrom');
  const toEl   = document.getElementById('resto');
  const rateEl = document.getElementById('resrate');

  if(a<=0){
    if(fromEl) fromEl.textContent='—';
    if(toEl)   toEl.textContent='—';
    if(rateEl) rateEl.textContent='';
    return;
  }
  if(f===t){
    if(fromEl) fromEl.textContent=`${fmtFull(a,2)} ${f}`;
    if(toEl)   toEl.textContent=`${fmtFull(a,2)} ${t}`;
    if(rateEl) rateEl.textContent=`1 ${f} = 1 ${t}`;
    return;
  }
  const cv=CalcCore.convert(a,f,t,rateUZS);
  if(cv===null){
    // Kripto kursi hali olinmagan — kripto paneli ochilmagan bo'lsa ham bir marta yuklaymiz
    const needCrypto=[f,t].some(c=>_CRYPTO_CODES.has(c))&&!Object.keys(STATE.CRYPTO).length;
    if(needCrypto) ensureCrypto().then(ok=>{if(ok) doCalc();});
    const noMetal=[f,t].some(c=>c in MDATA)&&!Object.keys(STATE.METALS).length&&STATE.METALS_CHECKED;
    if(toEl) toEl.textContent=noMetal?'Metall narxi hozircha yo\'q':'Ma\'lumot kutilmoqda...';
    if(rateEl) rateEl.textContent=noMetal?'':'Kurs yuklanmoqda';
    return;
  }
  const dp = cv<0.0001?8:cv<1?4:t==='UZS'?0:2;
  const r1 = CalcCore.convert(1,f,t,rateUZS);
  if(fromEl) fromEl.textContent=`${fmtFull(a,2)} ${f} =`;
  if(toEl)   toEl.textContent=`${fmtFull(cv,dp)} ${t}`;
  if(rateEl) rateEl.textContent=r1!=null?`1 ${f} = ${r1<0.0001?r1.toFixed(8):fmtFull(r1,t==='UZS'?0:4)} ${t}`:'';
}

// ── KREDIT TO'LOV JADVALI ──
function toggleSchedule(){
  const el=document.getElementById('kSchedule');
  const btn=document.getElementById('schedBtn');
  const opening=el.style.display==='none';
  el.style.display=opening?'block':'none';
  const txt=document.getElementById('schedBtnTxt')||btn;
  txt.textContent=`To'lov jadvali ${opening?'▲':'▼'}`;
  if(opening) renderSchedule();
}
function renderSchedule(){
  const res=_kreditCalc();
  const box=document.getElementById('kSchedule');
  if(!res||!box){if(box) box.innerHTML='';return;}
  const n=res.schedule.length;
  const rows=res.schedule.slice(0,24).map(x=>`<tr>
      <td style="color:var(--text3)">${x.month}</td>
      <td>${fmtFull(Math.round(x.payment))}</td>
      <td style="color:var(--text2)">${fmtFull(Math.round(x.principal))}</td>
      <td style="color:var(--red)">${fmtFull(Math.round(x.interest))}</td>
      <td style="color:var(--text3)">${fmtFull(Math.round(x.balance))}</td>
    </tr>`).join('');
  const note=n>24?`<div style="text-align:center;color:var(--text3);font-size:10px;padding:6px">... va yana ${n-24} oy</div>`:'';
  box.innerHTML=`
    <table class="bank-table" style="font-size:10px">
      <thead><tr>
        <th>Oy</th><th>To'lov</th><th>Asosiy</th><th style="color:var(--red)">Foiz</th><th>Qoldiq</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>${note}`;
}

// ── CALC MODE ──
const ALL_CALC_MODES=['valyuta','kredit','depozit','maosh','bankcomp','maqsad','foyda','stavkadep','stavkakred'];
let calcMode='valyuta';
const CALC_MODE_LABELS={valyuta:'Valyuta konvertatsiyasi',kredit:'Kredit kalkulyatori',depozit:'Depozit kalkulyatori',maosh:'Mehnat haqi kalkulyatori',bankcomp:'Bank kurslari taqqoslamasi',maqsad:'Moliyaviy maqsad rejalashtiruvchi',foyda:'Investitsiya P&L tahlili',stavkadep:'Depozit stavkalari taqqoslamasi',stavkakred:'Kredit stavkalari taqqoslamasi'};
function setCalcMode(mode){
  haptic('select');
  calcMode=mode;
  ALL_CALC_MODES.forEach(m=>{
    const el=document.getElementById('calc-'+m);
    if(el) el.style.display=m===mode?'block':'none';
  });
  // Tugma data-mode atributi bo'yicha yoritiladi — ALL_CALC_MODES tartibi tugmalar
  // tartibidan farq qilgani uchun oldin 9 rejimdan 6 tasida noto'g'ri tab yonardi
  document.querySelectorAll('.ctab[data-mode]').forEach(b=>{
    const on=b.dataset.mode===mode;
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',String(on));
    if(on) b.scrollIntoView?.({block:'nearest',inline:'nearest'});
  });
  const badge=document.getElementById('calcModeBadge');
  if(badge) badge.textContent=CALC_MODE_LABELS[mode]||mode;
  if(mode==='valyuta') doCalc();
  else if(mode==='kredit') doKredit();
  else if(mode==='depozit') doDepozit();
  else if(mode==='maosh') doMaosh();
  else if(mode==='bankcomp') doBankComp();
  else if(mode==='maqsad') doGoal();
  else if(mode==='foyda'){plFillCurrent();doProfit();}
  else if(mode==='stavkadep') doStavkaDep();
  else if(mode==='stavkakred') doStavkaKred();
}
function kqa(id,v){
  document.getElementById(id).value=v;
  // Oldin 'sdAmt'/'skMonth' tezkor tugmalari doMaosh ni chaqirardi — prefiks bo'yicha aniq yo'naltiramiz
  if(id.startsWith('sd')) doStavkaDep();
  else if(id.startsWith('sk')) doStavkaKred();
  else if(id.startsWith('k')) doKredit();
  else if(id.startsWith('d')) doDepozit();
  else if(id.startsWith('g')) doGoal();
  else doMaosh();
}

// Input qiymati: bo'sh/noto'g'ri bo'lsa NaN (0 bilan adashtirmaslik uchun)
const _num=id=>{const v=document.getElementById(id)?.value;return v===''||v==null?NaN:Number(v);};
function _setText(id,txt){const el=document.getElementById(id);if(el) el.textContent=txt;}
function _calcErr(id,msg){
  const el=document.getElementById(id);
  if(!el) return;
  el.textContent=msg||'';
  el.style.display=msg?'block':'none';
}

// ── KREDIT KALKULYATORI ──
let kreditType=localStorage.getItem('bn_kred_type')==='differential'?'differential':'annuity';
function setKreditType(type){
  haptic('select');
  kreditType=type==='differential'?'differential':'annuity';
  try{localStorage.setItem('bn_kred_type',kreditType);}catch(_){}
  doKredit();
}
// Formadagi qiymatlardan natija (yoki null). Butun oy va 0% stavka (muddatli to'lov) qo'llab-quvvatlanadi.
function _kreditCalc(){
  const args={principal:_num('kAmt'),months:_num('kMonth'),annualRate:_num('kRate')};
  if(!(args.annualRate>=0)) args.annualRate=NaN;
  return kreditType==='differential'?CalcCore.loanDifferential(args):CalcCore.loanAnnuity(args);
}
function doKredit(){
  const res=document.getElementById('kRes');
  document.getElementById('kType-ann')?.classList.toggle('on',kreditType==='annuity');
  document.getElementById('kType-diff')?.classList.toggle('on',kreditType==='differential');
  const n=_num('kMonth');
  const r=_kreditCalc();
  if(!r){
    res.classList.remove('on');
    _calcErr('kErr',
      Number.isFinite(n)&&n>0&&!Number.isInteger(n)?'Muddat butun oylarda bo\'lishi kerak (masalan 12, 24, 36)':
      n>600?'Muddat 600 oydan oshmasin':
      _num('kRate')>300?'Foiz stavkasi juda katta':'');
    return;
  }
  _calcErr('kErr','');
  const isDiff=r.type==='differential';
  _setText('kMonthlyLbl',isDiff?'Birinchi oy → oxirgi oy to\'lovi':(r.interest===0?'Oylik to\'lov (0% muddatli to\'lov)':'Oylik annuitet to\'lovi'));
  _setText('kMonthly',isDiff
    ?`${fmtFull(Math.round(r.first))} → ${fmtFull(Math.round(r.last))} so'm`
    :fmtFull(Math.round(r.monthly))+' so\'m');
  _setText('kTotal',fmtFull(Math.round(r.total))+' so\'m');
  _setText('kInterest',fmtFull(Math.round(r.interest))+' so\'m');
  _setText('kPct',(r.interest/_num('kAmt')*100).toFixed(1)+'%');
  res.classList.add('on');
  if(document.getElementById('kSchedule').style.display!=='none') renderSchedule();
}

// ── DEPOZIT KALKULYATORI ──
// Kapitalizatsiya sozlamasi depozit va depozit-taqqoslash uchun umumiy — ikkala tab bir xil natija bersin
let depCapitalize=localStorage.getItem('bn_dep_cap')!=='0';
function setDepCapitalize(on){
  haptic('select');
  depCapitalize=!!on;
  try{localStorage.setItem('bn_dep_cap',depCapitalize?'1':'0');}catch(_){}
  doDepozit();
  doStavkaDep();
}
function _syncCapToggles(){
  document.querySelectorAll('[data-cap]').forEach(b=>b.classList.toggle('on',(b.dataset.cap==='1')===depCapitalize));
}
function doDepozit(){
  _syncCapToggles();
  const res=document.getElementById('dRes');
  const n=_num('dMonth');
  const r=CalcCore.deposit({principal:_num('dAmt'),months:n,annualRate:_num('dRate'),capitalize:depCapitalize});
  if(!r){
    res.classList.remove('on');
    _calcErr('dErr',Number.isFinite(n)&&n>0&&!Number.isInteger(n)?'Muddat butun oylarda bo\'lishi kerak':'');
    return;
  }
  _calcErr('dErr','');
  _setText('dProfit','+'+fmtFull(Math.round(r.profit))+' so\'m');
  _setText('dTotal',fmtFull(Math.round(r.total))+' so\'m');
  // Haqiqiy yillik daromadlilik: (A/P)^(12/n) − 1 (oldin butun muddatdagi o'sish ko'rsatilardi)
  _setText('dEff',(r.effectiveAnnual*100).toFixed(2)+'%');
  _setText('dGrowth',((r.total/_num('dAmt')-1)*100).toFixed(2)+'%');
  res.classList.add('on');
}

// ── MAOSH KALKULYATORI ──
// Soliq: 12% JShDS; INPS 0,1% shu 12% ning ICHIDAN ajratiladi (ustiga qo'shilmaydi) → qo'lga 88%.
// Stavkalar va eng kam ish haqi calc-core.js dagi TAX_CONFIG da (sanasi bilan).
function doMaosh(){
  const a=_num('mAmt');
  const cur=document.getElementById('mCur').value;
  const res=document.getElementById('mRes');
  const cfg=CalcCore.TAX_CONFIG;
  const uzs=a>0?toUZS(a,cur):null;
  const s=uzs?CalcCore.salaryNet(uzs,cfg):null;
  if(!s){res.classList.remove('on');document.getElementById('mWarn').style.display='none';return}

  const r0=v=>fmtFull(Math.round(v));
  const currRows=[];
  const usd=rateUZS('USD'), eur=rateUZS('EUR');
  if(cur!=='USD'&&usd) currRows.push(['🇺🇸 Dollar',fmtFull(s.net/usd,2)+' $']);
  if(cur!=='EUR'&&eur) currRows.push(['🇪🇺 Euro',fmtFull(s.net/eur,2)+' €']);

  _setText('mNetto',r0(s.net)+' so\'m');
  _setText('mTax','−'+r0(s.incomeTax)+' so\'m');
  _setText('mInps',r0(s.inpsPart)+' so\'m');
  _setText('mBrutto',r0(s.gross)+' so\'m');
  document.getElementById('mCurrRows').innerHTML=currRows.map(([k,v])=>`<div class="krow2"><span class="kk">${k}</span><span class="kv">${v}</span></div>`).join('');
  _setText('mYearly',r0(s.yearly)+' so\'m');
  _setText('mDaily',r0(s.perDay)+' so\'m');
  _setText('mTaxNote',`Stavkalar ${cfg.asOf} holatiga: daromad solig'i ${cfg.ndfl*100}%, shundan INPS ${(cfg.inps*100).toFixed(1)}% (shaxsiy pensiya hisobvarag'iga). Ish beruvchi to'laydigan ijtimoiy soliq maoshdan ushlanmaydi.`);
  const warnEl=document.getElementById('mWarn');
  if(warnEl){
    warnEl.style.display=s.belowMinWage?'flex':'none';
    _setText('mWarnTxt',`Eng kam ish haqidan past (${fmtFull(cfg.minWage)} so'm, ${cfg.minWageAsOf.split('-').reverse().join('.')} dan)`);
  }
  res.classList.add('on');
}

// ══════════════════════════════════════════
// ── TREND SIGNAL ──
// ══════════════════════════════════════════
function calcTrendSignal(cur){
  const hist=chartHistory.filter(h=>h[cur]!=null);
  if(hist.length<5) return null;
  const last7=hist.slice(-Math.min(7,hist.length));
  const first=last7[0][cur], last=last7[last7.length-1][cur];
  const change7=((last-first)/first)*100;

  // 3 kunlik momentum
  const last3=hist.slice(-3);
  const change3=last3.length>1?((last3[last3.length-1][cur]-last3[0][cur])/last3[0][cur]*100):0;

  // Kunlik o'zgarishlar volatility
  const dailyChanges=[];
  for(let i=1;i<last7.length;i++)
    dailyChanges.push(Math.abs((last7[i][cur]-last7[i-1][cur])/last7[i-1][cur]*100));
  const avgVolatility=dailyChanges.reduce((a,b)=>a+b,0)/(dailyChanges.length||1);

  return{change7,change3,avgVolatility,days:last7.length};
}

function renderTrendSignal(){
  const wrap=document.getElementById('trendSignalWrap');
  const badgeEl=document.getElementById('trendBadge');
  const barsEl=document.getElementById('trendBars');
  const recEl=document.getElementById('trendRec');
  if(!wrap||chartHistory.length<5){if(wrap)wrap.style.display='none';return;}

  const CURS=['USD','EUR','RUB'];
  const sigs=CURS.map(c=>({c,sig:calcTrendSignal(c)})).filter(x=>x.sig);
  if(!sigs.length){wrap.style.display='none';return;}
  wrap.style.display='block';

  // Trend barlar
  const maxAbs=Math.max(...sigs.map(x=>Math.abs(x.sig.change7)),0.5);
  barsEl.innerHTML=sigs.map(({c,sig})=>{
    const pct=sig.change7;
    const isUp=pct>=0;
    const barW=Math.min(Math.abs(pct)/maxAbs*100,100);
    // Butun ilovada bir xil konventsiya: kurs o'sdi — yashil, tushdi — qizil (+/- belgisi ham bor)
    const color=isUp?'var(--green)':'var(--red)';
    return`<div class="trend-row">
      <span class="trend-cur">${c}</span>
      <div class="trend-bar-bg">
        <div class="trend-bar-fill" style="width:${barW}%;background:${color}"></div>
      </div>
      <span style="font-size:10px;font-weight:600;color:${color};font-family:'JetBrains Mono',monospace;width:52px;text-align:right">${isUp?'+':''}${pct.toFixed(2)}%</span>
    </div>`;
  }).join('');

  // Asosiy signal (USD bo'yicha)
  const usdSig=sigs.find(x=>x.c==='USD')?.sig;
  if(!usdSig){badgeEl.innerHTML='';recEl.innerHTML='';return;}

  let badge,recClass,recText;
  const isHighVol=usdSig.avgVolatility>0.5;

  if(isHighVol){
    badge='<span class="trend-signal-badge volatile">⚡ Yuqori o\'zgaruvchanlik</span>';
    recClass='wait';
    recText='<b>⏳ Kutish tavsiya:</b> Kurs keskin o\'zgarmoqda. Turg\'un holatni kuting.';
  } else if(usdSig.change7>2&&usdSig.change3>0.3){
    badge='<span class="trend-signal-badge up">📈 O\'sish tendensiyasi</span>';
    recClass='sell';
    recText='<b>💡 Sotish qulay:</b> USD narxi 7 kunda oshdi. Dollarda tejamingiz bo\'lsa, hozir sotish foydali.';
  } else if(usdSig.change7<-1.5&&usdSig.change3<0){
    badge='<span class="trend-signal-badge down">📉 Tushish tendensiyasi</span>';
    recClass='buy';
    recText='<b>✅ Sotib olish qulay:</b> USD narxi pastlashmoqda. Arzonroq kursda dollar sotib olish imkoni bor.';
  } else if(usdSig.change7>0.5&&usdSig.change3>0){
    badge='<span class="trend-signal-badge up">↗ Sekin o\'sish</span>';
    recClass='wait';
    recText='<b>📊 Kuzatish:</b> Kurs asta ko\'tarilmoqda. Keskin harakat qilish shart emas.';
  } else {
    badge='<span class="trend-signal-badge stable">📊 Barqaror kurs</span>';
    recClass='wait';
    recText='<b>📊 Barqaror:</b> Kurs '+usdSig.days+' kun davomida deyarli o\'zgarmadi.';
  }

  badgeEl.innerHTML=badge;
  recEl.innerHTML=`<div class="trend-rec ${recClass}" style="font-size:11px;color:var(--text)">${recText}</div>`;
}

// ══════════════════════════════════════════
// ── SHARE CARD ──
// ══════════════════════════════════════════
function shareRates(){
  haptic('impact','medium');
  _buildShareCard();
  document.getElementById('shareOverlay').classList.add('open');
  pushBack(()=>closeShareModal(),'shareModal');
}

function closeShareModal(e){
  if(e&&e.target!==document.getElementById('shareOverlay')) return;
  document.getElementById('shareOverlay').classList.remove('open');
  // Kalit bilan: kalitsiz popBack() ustidagi BOSHQA sheetni stekdan olib tashlardi
  popBack('shareModal');
}

function _buildShareCard(){
  const now=new Date();
  const dateStr=now.toLocaleDateString('uz-UZ',{day:'2-digit',month:'long',year:'numeric'});
  const timeStr=now.toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
  document.getElementById('scDate').innerHTML=`${dateStr}<br>${timeStr}`;

  // STATE.CBU qatorlar
  const cbuCurs=[['USD','🇺🇸'],['EUR','🇪🇺'],['RUB','🇷🇺'],['GBP','🇬🇧'],['CNY','🇨🇳']];
  document.getElementById('scCbuRows').innerHTML=cbuCurs
    .filter(([c])=>STATE.CBU[c])
    .map(([c,flag])=>{
      const d=STATE.CBU[c];
      const chg=d.diff_pct!=null?`<span class="sc-change" style="color:${d.diff_pct>=0?'#2ecc71':'#e74c3c'}">${d.diff_pct>=0?'▲':'▼'}${Math.abs(d.diff_pct).toFixed(2)}%</span>`:'';
      return`<div class="sc-row">
        <span class="sc-lbl">${flag} ${c}</span>
        <span class="sc-val">${fmtFull(d.rate,d.rate<1000?2:0)} <span style="opacity:.5;font-size:10px">so'm</span>${chg}</span>
      </div>`;
    }).join('');

  // P2P
  const p2pEl=document.getElementById('scP2PSection');
  const p2pRows=document.getElementById('scP2PRows');
  if(P2P.buy?.length||P2P.sell?.length){
    p2pEl.style.display='block';
    const buy=P2P.buy?.[0]?.price,sell=P2P.sell?.[0]?.price;
    p2pRows.innerHTML=`
      <div class="sc-row">
        <span class="sc-lbl">💚 Olish (eng arzon)</span>
        <span class="sc-val" style="color:#2ecc71">${buy?fmtFull(buy,0):'—'}</span>
      </div>
      <div class="sc-row">
        <span class="sc-lbl">🔴 Sotish (eng yuqori)</span>
        <span class="sc-val" style="color:#e74c3c">${sell?fmtFull(sell,0):'—'}</span>
      </div>`;
  }else p2pEl.style.display='none';

  // Oltin
  const goldEl=document.getElementById('scGoldSection');
  const goldRows=document.getElementById('scGoldRows');
  if(STATE.METALS.XAU){
    goldEl.style.display='block';
    const g=STATE.METALS.XAU;
    goldRows.innerHTML=`
      <div class="sc-row">
        <span class="sc-lbl">🥇 Oltin (1 oz)</span>
        <span class="sc-val">$${fmt(g.usd,0)}</span>
      </div>
      <div class="sc-row">
        <span class="sc-lbl">🥇 1 gramm</span>
        <span class="sc-val">${fmtFull(Math.round(CalcCore.ozToGram(g.usd)*usdRate()))} <span style="opacity:.5;font-size:10px">so'm</span></span>
      </div>`;
  }else goldEl.style.display='none';

  // Eng yaxshi bank
  const bankEl=document.getElementById('scBestBank');
  const bankVal=document.getElementById('scBestBankVal');
  const usdRows=STATE.BANK_RATES.USD||[];
  if(usdRows.length){
    bankEl.style.display='block';
    const best=usdRows.reduce((a,b)=>b.buy>a.buy?b:a,usdRows[0]);
    bankVal.textContent=`${best.name} — Sotib olish: ${fmtFull(best.buy,0)} so'm`;
  }else bankEl.style.display='none';
}

function _buildShareText(){
  const now=new Date();
  const d=now.toLocaleDateString('uz-UZ',{day:'2-digit',month:'long',year:'numeric'});
  const t=now.toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
  let txt=`🏦 BANK NEWS · Valyuta Kurslari\n📅 ${d} · ${t}\n`;
  txt+=`${'─'.repeat(30)}\n`;
  txt+=`🏛 Markaziy Bank (CBU)\n`;
  if(STATE.CBU.USD) txt+=`🇺🇸 USD  ${fmtFull(STATE.CBU.USD.rate)} so'm\n`;
  if(STATE.CBU.EUR) txt+=`🇪🇺 EUR  ${fmtFull(STATE.CBU.EUR.rate)} so'm\n`;
  if(STATE.CBU.RUB) txt+=`🇷🇺 RUB  ${fmtFull(STATE.CBU.RUB.rate,2)} so'm\n`;
  if(P2P.buy?.[0]||P2P.sell?.[0]){
    txt+=`${'─'.repeat(30)}\n💱 P2P Bozor (USDT/UZS)\n`;
    if(P2P.buy?.[0]) txt+=`💚 Olish: ${fmtFull(P2P.buy[0].price,0)} so'm\n`;
    if(P2P.sell?.[0]) txt+=`🔴 Sotish: ${fmtFull(P2P.sell[0].price,0)} so'm\n`;
  }
  if(STATE.METALS.XAU){
    txt+=`${'─'.repeat(30)}\n🥇 Oltin: $${fmt(STATE.METALS.XAU.usd,0)}/oz\n`;
  }
  const usdRows=STATE.BANK_RATES.USD||[];
  if(usdRows.length){
    const best=usdRows.reduce((a,b)=>b.buy>a.buy?b:a,usdRows[0]);
    txt+=`${'─'.repeat(30)}\n⭐ Eng yaxshi: ${best.name}\n   BUY: ${fmtFull(best.buy)} so'm\n`;
  }
  txt+=`${'─'.repeat(30)}\n📱 Bank News · Real vaqt ma'lumotlari`;
  return txt;
}

// Matnni nusxalash + qisqa toast. alert()/tg.showPopup ishlatilmaydi: Telegram ichida modal oyna
// bezovta qiladi, brauzerda esa telegram-web-app.js yuklangani uchun showPopup jim xato berardi.
async function copyText(text,okMsg='✅ Nusxalandi'){
  try{
    await navigator.clipboard.writeText(text);
    haptic('notify','success');
    showToast(okMsg);
    return true;
  }catch(_){
    haptic('notify','error');
    showToast('Nusxalab bo\'lmadi',{kind:'warn'});
    return false;
  }
}

function doShareCopy(){
  return copyText(_buildShareText(),'✅ Nusxalandi — Telegram yoki boshqa joyga joylashtiring');
}

function doShareTelegram(){
  haptic('impact','medium');
  const text=_buildShareText();
  const url='https://t.me/share/url?url=https%3A%2F%2Ft.me&text='+encodeURIComponent(text);
  if(tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url,'_blank');
}

// ── COPY RESULT ──
function copyResult(){
  const from=document.getElementById('resfrom').textContent;
  const to=document.getElementById('resto').textContent;
  const rate=document.getElementById('resrate').textContent;
  return copyText(`${from} → ${to}\n${rate}`);
}

// ── BANK CALCULATOR BOTTOM SHEET ──
let _bsBank={name:'',buy:0,sell:0};
let _bsDir='buy';   // 'buy' = foydalanuvchi sotadi | 'sell' = foydalanuvchi oladi
let _bsSwapped=false; // false = valyuta→UZS, true = UZS→valyuta

// Panellar: har biri o'z yopish funksiyasini orqaga-stekka qo'shadi (ichma-ich ochilganda ham to'g'ri qaytadi)
function openMetalsPanel(){
  haptic('impact','light');
  document.getElementById('metalsPanel').classList.add('open');
  loadMetals(); // ma'lumot banks_data.json da — kerak bo'lsa bir marta olinadi
  pushBack(closeMetalsPanel,'metalsPanel');
}
function closeMetalsPanel(){
  document.getElementById('metalsPanel').classList.remove('open');
  popBack('metalsPanel');
}
// Kripto va P2P faqat panel ochilganda yuklanadi (F14); 2 daqiqadan eski bo'lsa yangilanadi
function openCryptoPanel(){
  haptic('impact','light');
  document.getElementById('cryptoPanel').classList.add('open');
  const fresh=t=>t&&Date.now()-t<2*60*1000;
  if(Object.keys(STATE.CRYPTO).length) renderCrypto();
  if(!fresh(STATE.CRYPTO_AT)) loadCrypto();
  if(P2P.buy?.length||P2P.sell?.length) renderP2P();
  if(!fresh(P2P.updated)) loadP2P();
  pushBack(closeCryptoPanel,'cryptoPanel');
}
function closeCryptoPanel(){
  document.getElementById('cryptoPanel').classList.remove('open');
  if(document.getElementById('cdPanel')?.classList.contains('open')) closeCryptoDetail();
  popBack('cryptoPanel');
}
function openBankListPanel(){
  haptic('impact','light');
  document.getElementById('bankListPanel').classList.add('open');
  renderBankTable();
  pushBack(closeBankListPanel,'bankListPanel');
}
function closeBankListPanel(){
  document.getElementById('bankListPanel').classList.remove('open');
  popBack('bankListPanel');
}
function openBankCalc(name,buy,sell){
  haptic('impact','medium');
  _bsBank={name,buy,sell};
  _bsDir='buy';
  _bsSwapped=false;
  document.getElementById('bsName').textContent=name;
  document.getElementById('bsCur').textContent=STATE.BANK_CUR+' konverteri';
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  document.getElementById('bsBuyNum').textContent=fmtFull(buy,dec);
  document.getElementById('bsSellNum').textContent=fmtFull(sell,dec);
  document.getElementById('bsSwapCur').textContent=STATE.BANK_CUR;
  document.getElementById('bsAmt').value='100';
  _bsApplyDir();
  doBankCalc();
  document.getElementById('bsOverlay').classList.add('open');
  document.getElementById('bsPanel').classList.add('open');
  document.getElementById('bsAmt').focus();
  pushBack(closeBankCalc,'bankCalc');
}

function closeBankCalc(){
  haptic('impact','soft');
  document.getElementById('bsOverlay').classList.remove('open');
  document.getElementById('bsPanel').classList.remove('open');
  popBack('bankCalc');
}

function setBsDir(dir){
  haptic('select');
  _bsDir=dir;
  _bsSwapped=false;
  _bsApplyDir();
  doBankCalc();
}

function swapBsDir(){
  haptic('impact','light');
  _bsSwapped=!_bsSwapped;
  _bsApplyDir();
  doBankCalc();
}

function _bsApplyDir(){
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  const cur=STATE.BANK_CUR;
  const isBuy=_bsDir==='buy';

  // Dir tugmalar
  document.getElementById('bsDirBuy').classList.toggle('on',isBuy);
  document.getElementById('bsDirSell').classList.toggle('on',!isBuy);

  // Kurs badge
  const rate=isBuy?_bsBank.buy:_bsBank.sell;
  const spread=_bsBank.sell-_bsBank.buy;
  document.getElementById('bsRateLbl').textContent=isBuy?'Sotib olish kursi (siz sotasiz)':'Sotish kursi (siz olasiz)';
  document.getElementById('bsRateVal').textContent=fmtFull(rate,dec);
  document.getElementById('bsRateVal').style.color=isBuy?'var(--green)':'var(--red)';
  document.getElementById('bsSpreadVal').textContent=fmtFull(spread,dec);

  // Input label
  if(_bsSwapped){
    document.getElementById('bsAmtCur').textContent='UZS';
    document.getElementById('bsResLbl').textContent=`Siz olasiz (${cur})`;
    document.getElementById('bsResCur').textContent=cur;
  }else{
    document.getElementById('bsAmtCur').textContent=cur;
    document.getElementById('bsResLbl').textContent='Siz olasiz (so\'m)';
    document.getElementById('bsResCur').textContent='so\'m';
  }
}

function doBankCalc(){
  const amt=parseFloat(document.getElementById('bsAmt').value)||0;
  if(!amt){document.getElementById('bsResVal').textContent='—';return;}
  const isBuy=_bsDir==='buy';
  const rate=isBuy?_bsBank.buy:_bsBank.sell;
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  let result, color;
  if(_bsSwapped){
    // UZS → valyuta
    result=amt/rate;
    color=isBuy?'var(--green)':'var(--red)';
    document.getElementById('bsResVal').textContent=fmtFull(result,dec>0?4:2);
  }else{
    // valyuta → UZS
    result=amt*rate;
    color=isBuy?'var(--green)':'var(--red)';
    document.getElementById('bsResVal').textContent=fmtFull(Math.round(result));
  }
  document.getElementById('bsResVal').style.color=color;
}

async function copyBsResult(){
  const bankName=_bsBank.name;
  const isBuy=_bsDir==='buy';
  const rate=isBuy?_bsBank.buy:_bsBank.sell;
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  const amt=parseFloat(document.getElementById('bsAmt').value)||0;
  const cur=STATE.BANK_CUR;
  const dirLbl=isBuy?'Sotib olish':'Sotish';
  let resText='';
  if(_bsSwapped){
    const res=amt/rate;
    resText=`${fmtFull(amt)} UZS → ${fmtFull(res,2)} ${cur}`;
  }else{
    const res=amt*rate;
    resText=`${fmtFull(amt,dec)} ${cur} → ${fmtFull(Math.round(res))} so'm`;
  }
  return copyText(`${bankName} | ${dirLbl} kursi: ${fmtFull(rate,dec)} so'm\n${resText}`);
}

function sendToCalc(){
  // Summa va yo'nalish valyuta kalkulyatoriga o'tadi (u CBU kursi bilan hisoblaydi).
  // Teskari rejimda (UZS → valyuta) summa so'mda — oldin u valyuta summasi deb olinardi.
  const amt=parseFloat(document.getElementById('bsAmt').value)||1;
  const [from,to]=_bsSwapped?['UZS',STATE.BANK_CUR]:[STATE.BANK_CUR,'UZS'];
  closeBankCalc();
  goTab('calc');
  setCalcMode('valyuta');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const amtEl=document.getElementById('amt');
    const fcEl=document.getElementById('fc');
    const tcEl=document.getElementById('tc');
    if(amtEl) amtEl.value=amt;
    if(fcEl){fcEl.value=from;_cpickSetDisplay('fc',from);}
    if(tcEl){tcEl.value=to;_cpickSetDisplay('tc',to);}
    doCalc();
  }));
}

// ══════════════════════════════════════════
// ── PORTFOLIO DONUT CHART ──
// ══════════════════════════════════════════
const PORT_COLORS={
  USD:'#3498db',EUR:'#9b59b6',RUB:'#e74c3c',GBP:'#2ecc71',
  CNY:'#e67e22',KZT:'#1abc9c',BTC:'#f39c12',ETH:'#627eea',
  USDT:'#26a17b',TON:'#0088cc',SOL:'#9945ff',XAU:'#d4a843'
};
let _portChartInst=null;

function renderPortChart(items){
  const wrap=document.getElementById('portChartWrap');
  if(!wrap) return;
  if(typeof Chart==='undefined'){
    ensureChartJs().then(()=>renderPortChart(items)).catch(()=>{});
    return;
  }

  const data=items.filter(it=>it.val>0);
  if(data.length<2){wrap.style.display='none';return;}

  wrap.style.display='block';
  const labels=data.map(it=>it.p.sym);
  const values=data.map(it=>it.val);
  const total=values.reduce((a,b)=>a+b,0);
  const colors=labels.map(s=>PORT_COLORS[s]||'#aaa');

  // Eng katta ulush
  const maxIdx=values.indexOf(Math.max(...values));
  const maxPct=((values[maxIdx]/total)*100).toFixed(1);
  document.getElementById('portChartPct').textContent=maxPct+'%';
  document.getElementById('portChartPct').style.color=colors[maxIdx];
  document.getElementById('portChartLbl').textContent=labels[maxIdx];

  // Legend
  document.getElementById('portLegend').innerHTML=data.map((it,i)=>{
    const pct=((it.val/total)*100).toFixed(1);
    return`<div class="port-legend-row">
      <div class="port-legend-dot" style="background:${colors[i]}"></div>
      <span class="port-legend-sym">${it.p.sym}</span>
      <span style="font-size:10px;color:var(--text2);flex:1">${fmtFull(Math.round(it.val))}</span>
      <span class="port-legend-pct">${pct}%</span>
    </div>`;
  }).join('');

  // Chart.js donut
  if(_portChartInst){_portChartInst.destroy();_portChartInst=null;}
  const ctx=document.getElementById('portChart')?.getContext('2d');
  if(!ctx) return;
  _portChartInst=new Chart(ctx,{
    type:'doughnut',
    data:{labels,datasets:[{data:values,backgroundColor:colors,borderColor:'transparent',borderWidth:0,hoverOffset:6}]},
    options:{
      cutout:'70%',
      plugins:{legend:{display:false},tooltip:{
        callbacks:{label:c=>`${c.label}: ${((c.raw/total)*100).toFixed(1)}%`},
        // Canvas 'var(--x)' ni tushunmaydi — haqiqiy rang qiymatlari (chartColors)
        backgroundColor:chartColors().tooltipBg,titleColor:chartColors().text,bodyColor:chartColors().text2,
        borderColor:chartColors().border,borderWidth:1
      }},
      animation:{duration:500},
    }
  });
}

// ══════════════════════════════════════════
// ── GEOLOCATION ──
// ══════════════════════════════════════════
let _geoPos=null;

// Joylashuv (F16): Telegram LocationManager bo'lsa — init → getLocation; bo'lmasa brauzer geolokatsiyasi.
// Har qanday holatda 12 s ichida natija yoki xato holati ko'rsatiladi (oldin cheksiz aylanardi).
let _geoSeq=0;
function openGeoSheet(){
  haptic('impact','medium');
  document.getElementById('geoOverlay').classList.add('open');
  document.getElementById('geoSheet').classList.add('open');
  pushBack(closeGeoSheet,'geoSheet');

  if(_geoPos){
    _renderGeoList(_geoPos.lat,_geoPos.lng);
    return;
  }
  document.getElementById('geoStatus').textContent='Joylashuv aniqlanmoqda...';
  document.getElementById('geoList').innerHTML=`<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">
    <div style="font-size:28px;margin-bottom:8px">📡</div>Joylashuvingiz aniqlanmoqda...
  </div>`;

  const seq=++_geoSeq;
  let timer=null;
  // Faqat shu so'rovning birinchi javobi qabul qilinadi; sheet yopilsa yoki vaqt tugasa — e'tiborsiz
  const once=fn=>(...a)=>{if(seq!==_geoSeq) return;_geoSeq++;clearTimeout(timer);fn(...a);};
  const onPos=once((lat,lng)=>{_geoPos={lat,lng};_renderGeoList(lat,lng);});
  const onFail=once((msg,canSettings)=>_geoNoLocation(msg,canSettings));
  timer=setTimeout(()=>onFail('Joylashuvni aniqlash uzoq davom etdi'),12000);
  _geoViaTelegram(onPos,()=>_geoViaBrowser(onPos,onFail),onFail);
}

function _geoViaTelegram(onPos,fallback,onFail){
  const lm=tg?.LocationManager;
  if(!lm||typeof lm.init!=='function'||typeof lm.getLocation!=='function'){fallback();return;}
  const ask=()=>{
    if(!lm.isLocationAvailable){fallback();return;}
    try{
      lm.getLocation(loc=>{
        if(loc&&typeof loc.latitude==='number') onPos(loc.latitude,loc.longitude);
        else if(lm.isAccessRequested&&!lm.isAccessGranted) onFail('Telegram\'da joylashuvga ruxsat berilmagan',true);
        else fallback();
      });
    }catch(_){fallback();}
  };
  try{
    if(lm.isInited) ask(); else lm.init(ask);
  }catch(_){fallback();}
}

function _geoViaBrowser(onPos,onFail){
  if(!navigator.geolocation){onFail('Qurilma joylashuvni aniqlay olmaydi');return;}
  navigator.geolocation.getCurrentPosition(
    pos=>onPos(pos.coords.latitude,pos.coords.longitude),
    err=>onFail(err?.code===1?'Joylashuvga ruxsat berilmadi':'Joylashuv aniqlanmadi'),
    {timeout:9000,maximumAge:60000}
  );
}

function _geoNoLocation(msg='Joylashuv aniqlanmadi',canOpenSettings){
  const lm=tg?.LocationManager;
  const settingsBtn=(canOpenSettings||(lm?.isAccessRequested&&!lm?.isAccessGranted))&&typeof lm?.openSettings==='function'
    ?`<button class="bn-retry" data-geo-settings>⚙️ Ruxsat sozlamalari</button>`:'';
  document.getElementById('geoStatus').textContent=msg;
  document.getElementById('geoList').innerHTML=`<div class="bn-empty">
    <div style="font-size:28px;margin-bottom:8px">📵</div>
    ${esc(msg)}.<br>Quyidagi eng yaxshi kursli banklarni xaritada ochishingiz mumkin.
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
      <button class="bn-retry" data-geo-retry>↻ Qayta urinish</button>${settingsBtn}
    </div>
  </div>
  ${_geoTopBanksHtml(null,null)}`;
}
document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-geo-retry]')){_geoPos=null;closeGeoSheet();openGeoSheet();}
  if(e.target.closest?.('[data-geo-settings]')){try{tg.LocationManager.openSettings();}catch(_){}}
});

function _renderGeoList(lat,lng){
  document.getElementById('geoStatus').textContent=`📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  document.getElementById('geoList').innerHTML=_geoTopBanksHtml(lat,lng);
}

function _geoTopBanksHtml(lat,lng){
  const rows=(STATE.BANK_RATES[STATE.BANK_CUR]||[]).filter(b=>b.buy>0&&b.sell>0);
  if(!rows.length) return`<div style="padding:20px;text-align:center;color:var(--text3);font-size:12px">Bank ma'lumotlari yo'q</div>`;

  const sorted=[...rows].sort((a,b)=>b.buy-a.buy);
  const topBuy=sorted[0];
  const topSell=[...rows].sort((a,b)=>a.sell-b.sell)[0];
  const dec=STATE.BANK_CUR==='RUB'?2:0;

  // Shahar qattiq yozilmaydi: koordinata bo'lsa — shu atrofda, bo'lmasa butun O'zbekiston bo'yicha
  const mapsUrl=(name,la,lo)=>la!=null
    ?`https://www.google.com/maps/search/${encodeURIComponent(name+' bank')}/@${la.toFixed(5)},${lo.toFixed(5)},14z`
    :`https://www.google.com/maps/search/${encodeURIComponent(name+" bank O'zbekiston")}`;

  const makeRow=(bank,tag,tagColor)=>`
    <div class="geo-map-btn" data-ext-url="${attr(mapsUrl(bank.name,lat,lng))}" role="link" tabindex="0">
      <div class="geo-map-ico">🏦</div>
      <div style="flex:1">
        <div class="geo-map-name">${esc(bank.name)}</div>
        <div class="geo-map-sub">
          ${tag?`<span style="color:${tagColor};font-weight:700">${tag}</span> &nbsp;·&nbsp;`:''}
          Sotib olish: <b>${fmtFull(bank.buy,dec)}</b> &nbsp;·&nbsp;
          Sotish: <b>${fmtFull(bank.sell,dec)}</b>
        </div>
      </div>
      <div class="geo-map-arr">↗</div>
    </div>`;

  let html=`<div style="padding:10px 18px 4px;font-size:10px;color:var(--text3);text-transform:uppercase;letter-spacing:1px">${esc(STATE.BANK_CUR)} — Eng yaxshi kurslar</div>`;
  html+=makeRow(topBuy,'💚 Eng yuqori sotib olish','var(--green)');
  if(topSell.name!==topBuy.name)
    html+=makeRow(topSell,'💛 Eng arzon sotish','var(--gold)');

  // Qolgan top 5 bank
  const others=sorted.slice(1,6).filter(b=>b.name!==topSell.name);
  if(others.length){
    html+=`<div style="padding:10px 18px 4px;font-size:10px;color:var(--text3);text-transform:uppercase;letter-spacing:1px">Boshqa yaxshi banklar</div>`;
    others.forEach(b=>{ html+=makeRow(b,'','var(--text2)'); });
  }
  return html;
}

function closeGeoSheet(){
  haptic('impact','soft');
  _geoSeq++; // kutilayotgan joylashuv javobi endi chizilmaydi
  document.getElementById('geoOverlay').classList.remove('open');
  document.getElementById('geoSheet').classList.remove('open');
  popBack('geoSheet');
}


// ── BANK COPY ──
async function copyBankRate(name,buy,sell){
  const dec=STATE.BANK_CUR==='RUB'?2:0;
  const buyLbl=STATE.LANG==='ru'?'Покупка':STATE.LANG==='en'?'Buy':'Sotib olish';
  const sellLbl=STATE.LANG==='ru'?'Продажа':STATE.LANG==='en'?'Sell':'Sotish';
  return copyText(`${name} (${STATE.BANK_CUR})\n${buyLbl}: ${fmtFull(buy,dec)} so'm\n${sellLbl}: ${fmtFull(sell,dec)} so'm`,`📋 ${name} nusxalandi`);
}

// ── CHART ──
let chartInst=null,chartCur='USD',chartHistory=[];
window.__BN_SET_HISTORY=history=>{chartHistory=Array.isArray(history)?history:[];};

function updateChartSummary(){
  const el=document.getElementById('chartSummary');
  const el2=document.getElementById('chartChange');
  if(!el||!el2) return;
  if(chartHistory.length<2){el.textContent='';el2.textContent='';return;}
  const first=chartHistory[0][chartCur],last=chartHistory[chartHistory.length-1][chartCur];
  if(!first||!last){el.textContent='';el2.textContent='';return;}
  const diff=last-first,pct=((diff/first)*100).toFixed(2);
  const up=diff>=0;
  const col=up?'var(--green)':'var(--red)';
  el2.innerHTML=`<span style="color:${col}">${up?'▲':'▼'} ${Math.abs(pct)}%</span>`;
  el.innerHTML=`<span style="color:${col}">${up?'▲':'▼'} ${fmtFull(Math.abs(diff),0)} so'm</span> &nbsp;·&nbsp; ${fmtFull(Math.round(first))} → ${fmtFull(Math.round(last))} &nbsp;<span style="opacity:.5">(${chartHistory.length} kun)</span>`;
}

function renderChartFromHistory(){
  const wrap=document.getElementById('chartWrap');
  if(!wrap) return;
  if(chartHistory.length<2){
    if(chartInst){chartInst.destroy();chartInst=null;}
    wrap.innerHTML=`<div class="chart-empty">${tx('chart_empty')}</div>`;
    renderTrendSignal();
    return;
  }
  wrap.innerHTML='<canvas id="rateChart"></canvas>';
  renderChart();
  renderTrendSignal();
}

function renderChart(){
  if(!chartHistory.length) return;
  if(typeof Chart==='undefined'){
    ensureChartJs().then(renderChart).catch(()=>{});
    return;
  }
  const labels=chartHistory.map(h=>h.date.slice(5).replace('-','.'));
  const data=chartHistory.map(h=>h[chartCur]||null);
  const ctx=document.getElementById('rateChart')?.getContext('2d');
  if(!ctx) return;
  if(chartInst){chartInst.destroy();chartInst=null;}
  // Ranglar SAMARALI mavzudan (STATE.THEME==='system' + qorong'i bo'lsa ham to'g'ri) — chartColors()
  const C=chartColors();
  chartInst=new Chart(ctx,{
    type:'line',
    data:{labels,datasets:[{data,borderColor:C.accent,
      backgroundColor:C.accentFill,borderWidth:2,
      pointRadius:data.length<=15?3:1,pointBackgroundColor:C.accent,
      fill:true,tension:0.35,spanGaps:true}]},
    options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{
        callbacks:{label:c=>fmtFull(c.raw,2)+' so\'m'},
        backgroundColor:C.tooltipBg,
        titleColor:C.text,
        bodyColor:C.text2,
        borderColor:C.border,borderWidth:1
      }},
      scales:{
        x:{ticks:{color:C.tick,font:{size:11},maxTicksLimit:8},grid:{color:C.grid}},
        y:{ticks:{color:C.tick,font:{size:11},callback:v=>fmtFull(v)},grid:{color:C.grid}},
      }
    }
  });
  updateChartSummary();
  saveCache();
}

function setChartCur(cur,btn){
  chartCur=cur;
  document.querySelectorAll('.ccbtn').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  updateChartSummary();
  if(!chartHistory.length){
    const wrap=document.getElementById('chartWrap');
    if(wrap) wrap.innerHTML=`<div class="chart-empty" data-i="chart_empty">${tx('chart_empty')}</div>`;
    return;
  }
  const wrap=document.getElementById('chartWrap');
  if(chartHistory.length<2){
    wrap.innerHTML=`<div class="chart-empty">${tx('chart_empty')}</div>`;
    return;
  }
  wrap.innerHTML='<canvas id="rateChart"></canvas>';
  renderChart();
}

// ── LOAD ALL ──
function _forceShowUI(){
  const vl=document.getElementById('v-load');
  const vb=document.getElementById('v-body');
  if(vl&&vl.style.display!=='none'){
    vl.style.display='none';
    if(vb) vb.style.display='block';
    if(!Object.keys(STATE.CBU).length){
      const cl=document.getElementById('cbuList');
      if(cl) cl.innerHTML=`<div class="ltxt" style="padding:14px 16px;font-size:12px;color:var(--text3)">⚠️ Ma'lumotlar yuklanmadi. Internet aloqasini tekshiring va yangilash tugmasini bosing.</div>`;
    }
  }
}
// Startda faqat asosiy ma'lumot (CBU + banks_data.json, metallar ham shu JSON da).
// Kripto va P2P faqat ularning paneli ochilganda yuklanadi (F14).
// Bir vaqtda faqat bitta yangilash — tugmani ketma-ket bosish so'rovlarni ko'paytirmaydi (F20).
let _loadAllReq=null,_lastRefresh=0;
function loadAll({silent=false}={}){
  if(_loadAllReq) return _loadAllReq;
  if(!silent) haptic('impact','medium');
  const btn=document.getElementById('refBtn');
  btn?.classList.add('spin');
  if(!Object.keys(STATE.CBU).length){
    document.getElementById('v-load').style.display='flex';
    document.getElementById('v-body').style.display='none';
    // Tarmoq juda sekin bo'lsa ham 8 s dan keyin UI ko'rsatiladi
    setTimeout(_forceShowUI,8000);
  }
  _loadAllReq=(async()=>{
    const ok=await loadCBU({force:true});
    if(!ok&&!silent) showToast('Yangilab bo\'lmadi — internetni tekshiring',{kind:'warn'});
    const cryptoOpen=document.getElementById('cryptoPanel')?.classList.contains('open');
    if(cryptoOpen){loadCrypto();loadP2P();}
    if(document.getElementById('metalsPanel')?.classList.contains('open')) renderMetals();
    doCalc();
  })().finally(()=>{
    btn?.classList.remove('spin');
    _lastRefresh=Date.now();
    _loadAllReq=null;
  });
  return _loadAllReq;
}

// Bir nechta tasdiqlash oynasi uchun: Telegram ichida tg.showConfirm, aks holda confirm()
function confirmDialog(message){
  return new Promise(resolve=>{
    if(tgSupports('6.2')&&tg.showConfirm){
      try{tg.showConfirm(message,ok=>resolve(!!ok));return;}catch(_){}
    }
    resolve(window.confirm(message));
  });
}

// ══════════════════════════════════════════
// ── PORTFEL KUZATUVI ──
// ══════════════════════════════════════════
// Server/eski versiyadan kelgan noto'g'ri yozuvlar UI ni buzmasin
function _sanitizePortfolio(arr){
  if(!Array.isArray(arr)) return [];
  return arr.map((p,i)=>({
    id:Number.isFinite(Number(p?.id))?Number(p.id):Date.now()+i,
    sym:String(p?.sym||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10),
    amt:Number(p?.amt)||0,
    buyPrice:Number(p?.buyPrice)||0,
  })).filter(p=>p.sym&&p.amt>0);
}
let PORTFOLIO=(()=>{try{return _sanitizePortfolio(JSON.parse(localStorage.getItem('bn_portfolio')||'[]'));}catch(_){return [];}})();

function savePort(){try{localStorage.setItem('bn_portfolio',JSON.stringify(PORTFOLIO));}catch(_){}}

// 1 birlik narxi joriy kurslardan (kripto/metall uchun ham render paytida)
function portSymUZS(sym,amt){
  const r=rateUZS(sym);
  return r?amt*r:null;
}
const PORT_FLAGS={USD:'🇺🇸',EUR:'🇪🇺',RUB:'🇷🇺',GBP:'🇬🇧',CNY:'🇨🇳',KZT:'🇰🇿',BTC:'₿',ETH:'⟠',USDT:'💵',TON:'💎',SOL:'◎',XAU:'🥇'};

function renderPortfolio(){
  const totalEl=document.getElementById('portTotalWrap');
  const listEl=document.getElementById('portList');
  if(!totalEl||!listEl) return;

  if(!PORTFOLIO.length){
    totalEl.innerHTML='';
    const cw=document.getElementById('portChartWrap');
    if(cw) cw.style.display='none';
    if(_portChartInst){_portChartInst.destroy();_portChartInst=null;}
    listEl.innerHTML=`<div class="port-empty"><div class="port-empty-ico">💼</div>Hozircha aktiv yo'q.<br>Yuqoridagi tugmani bosing va birinchi aktivingizni qo'shing.</div>`;
    return;
  }
  // Portfelda kripto bo'lsa, kurs uchun bir marta yuklab qayta chizamiz
  if(PORTFOLIO.some(p=>_CRYPTO_CODES.has(p.sym))&&!Object.keys(STATE.CRYPTO).length)
    ensureCrypto().then(ok=>{if(ok) renderPortfolio();});

  let totalUZS=0;
  const items=PORTFOLIO.map(p=>{
    const val=portSymUZS(p.sym,p.amt);
    if(val!==null) totalUZS+=val;
    let pnlHtml='';
    if(p.buyPrice>0&&val!==null){
      const boughtUZS=p.amt*p.buyPrice;
      const diff=val-boughtUZS;
      const pct=((diff/boughtUZS)*100).toFixed(2);
      pnlHtml=`<div class="port-pnl ${diff>=0?'up':'dn'}">${diff>=0?'▲':'▼'} ${Math.abs(pct)}% (${diff>=0?'+':''}${fmtFull(Math.round(diff))} so'm)</div>`;
    }
    return {p,val,pnlHtml};
  });

  const usdVal=usdRate();
  totalEl.innerHTML=`<div class="port-total">
    <div class="port-total-lbl">Jami portfel qiymati</div>
    <div class="port-total-val">${fmtFull(Math.round(totalUZS))} <span style="font-size:14px;opacity:.7">so'm</span></div>
    ${usdVal?`<div class="port-total-usd">≈ $${fmtFull(Math.round(totalUZS/usdVal))} USD</div>`:''}
  </div>`;

  listEl.innerHTML=items.map(({p,val,pnlHtml})=>`
    <div class="port-item">
      <div class="port-il">
        <div style="font-size:22px;width:36px;text-align:center">${PORT_FLAGS[p.sym]||'💱'}</div>
        <div>
          <div class="port-sym">${esc(p.sym)}</div>
          <div class="port-amt">${fmtFull(p.amt,p.amt<1?6:2)} ${esc(p.sym)}</div>
        </div>
      </div>
      <div class="port-ir">
        <div class="port-val">${val!==null?fmtFull(Math.round(val))+' so\'m':'—'}</div>
        ${pnlHtml}
      </div>
      <button class="port-del" data-port-del="${p.id}" aria-label="${attr(p.sym)} ni o'chirish">×</button>
    </div>`).join('');

  renderPortChart(items);
}
document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-port-del]');
  if(b) deletePortAsset(Number(b.dataset.portDel));
});

function togglePortForm(){
  haptic('impact','medium');
  const f=document.getElementById('portForm');
  const opening=f.style.display==='none'||f.style.display==='';
  f.style.display=opening?'block':'none';
  if(opening){
    document.getElementById('pAmt').value='';
    document.getElementById('pBuy').value='';
    document.getElementById('pPreview').textContent='';
    // Orqaga tugmasi formani yopadi (stekda — ota bo'lim tugmasi yo'qolmaydi)
    pushBack(togglePortForm,'portForm');
    // MainButton: Saqlash
    if(tg?.MainButton){
      if(STATE._mbHandler){tg.MainButton.offClick(STATE._mbHandler);STATE._mbHandler=null;}
      tg.MainButton.setParams({text:'✅ Saqlash',color:'#2ecc71',text_color:'#000000'});
      tg.MainButton.show();
      STATE._mbHandler=()=>{haptic('notify','success');savePortAsset();};
      tg.MainButton.onClick(STATE._mbHandler);
    }
  }else{
    popBack('portForm');
    setFormDirty('portForm',false);
    updateMainButton('portfolio');
  }
}

function previewPortAsset(){
  const sym=document.getElementById('pSym').value;
  const amt=parseFloat(document.getElementById('pAmt').value)||0;
  const prev=document.getElementById('pPreview');
  if(!amt||!sym){prev.textContent='';return;}
  const val=portSymUZS(sym,amt);
  prev.textContent=val!==null?`≈ ${fmtFull(Math.round(val))} so'm`:'Kurs yuklanmagan';
}

function savePortAsset(){
  const sym=document.getElementById('pSym').value;
  const amt=parseFloat(document.getElementById('pAmt').value)||0;
  const buyPrice=parseFloat(document.getElementById('pBuy').value)||0;
  if(!(amt>0)){
    haptic('notify','error');
    showToast('Miqdorni kiriting',{kind:'warn'});
    return;
  }
  haptic('notify','success');
  PORTFOLIO.push({id:Date.now(),sym,amt,buyPrice:buyPrice>0?buyPrice:0});
  savePort();
  setFormDirty('portForm',false);
  togglePortForm();
  renderPortfolio();
}

async function deletePortAsset(id){
  const p=PORTFOLIO.find(x=>x.id===id);
  if(!p) return;
  haptic('notify','warning');
  if(!await confirmDialog(`${p.sym} (${fmtFull(p.amt,p.amt<1?6:2)}) portfeldan o'chirilsinmi?`)) return;
  PORTFOLIO=PORTFOLIO.filter(x=>x.id!==id);
  savePort();
  renderPortfolio();
}

// ══════════════════════════════════════════
// ── BANK TAQQOSLASH ──
// ══════════════════════════════════════════
let bcDir='sell';
function setBcDir(dir,btn){
  bcDir=dir;
  document.getElementById('bc-sell-btn').classList.toggle('on',dir==='sell');
  document.getElementById('bc-buy-btn').classList.toggle('on',dir==='buy');
  doBankComp();
}
function bcqa(v){document.getElementById('bcAmt').value=v;doBankComp();}

let _bcRowsView=[];
function doBankComp(){
  const amt=parseFloat(document.getElementById('bcAmt').value)||0;
  const cur=document.getElementById('bcCur').value;
  const res=document.getElementById('bcResult');
  document.getElementById('bc-sell-btn').textContent=`📤 ${cur} Sotaman`;
  document.getElementById('bc-buy-btn').textContent=`📥 ${cur} Sotib olaman`;
  if(!(amt>0)){res.innerHTML='';return;}
  const rows=(STATE.BANK_RATES[cur]||[]).filter(b=>(bcDir==='sell'?b.buy:b.sell)>0);
  if(!rows.length){res.innerHTML=`<div class="ltxt" style="padding:12px">⚠️ Bank kurslari yuklanmagan</div>`;return;}

  const selling=bcDir==='sell'; // Men sotaman = bank sotib oladi
  const computed=rows.map(b=>({bank:b,total:Math.round(amt*(selling?b.buy:b.sell))}))
    .sort((a,b)=>selling?b.total-a.total:a.total-b.total);
  _bcRowsView=computed.slice(0,10);
  const worst=computed[computed.length-1].total;
  res.innerHTML=`
    <div style="font-size:9px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:1px;padding:4px 0 8px">
      ${selling?'Eng ko\'p beradigan':'Eng kam oladigan'} bankdan boshlangan
    </div>
    <div class="bc-list card" style="margin:0">
      ${_bcRowsView.map((x,i)=>{
        const diff=selling?x.total-worst:worst-x.total;
        return`<div class="bc-row" data-bc-idx="${i}" role="button" tabindex="0">
          <div class="bc-rank">${i===0?'⭐':`${i+1}`}</div>
          <div class="bc-name">${esc(x.bank.name)}</div>
          <div style="text-align:right">
            <div class="bc-val" style="${i===0?'color:var(--green)':''}">${fmtFull(x.total)}</div>
            ${diff>0?`<div class="bc-diff">${selling?'+':'−'}${fmtFull(diff)}</div>`:''}
          </div>
        </div>`;
      }).join('')}
    </div>
    <div style="font-size:10px;color:var(--text3);padding:8px 4px 0">💡 Bosib nusxalash mumkin</div>`;
}
document.addEventListener('click',e=>{
  const r=e.target.closest?.('#bcResult [data-bc-idx]');
  const x=r&&_bcRowsView[+r.dataset.bcIdx];
  if(x) copyBankRate(x.bank.name,x.bank.buy,x.bank.sell);
});

// ══════════════════════════════════════════
// ── MAQSAD REJALOVCHI ──
// ══════════════════════════════════════════
function doGoal(){
  const goal=parseFloat(document.getElementById('gGoal').value)||0;
  const now=parseFloat(document.getElementById('gNow').value)||0;
  const monthUZS=parseFloat(document.getElementById('gMonth').value)||0;
  const cur=document.getElementById('gCur').value;
  const res=document.getElementById('gRes');
  const rate=rateUZS(cur);
  if(!(goal>0)||!(monthUZS>0)||!rate){res.classList.remove('on');return;}

  const remain=Math.max(0,goal-now);
  const remainUZS=remain*rate;
  const monthsNeeded=Math.ceil(remainUZS/monthUZS);

  const fin=new Date();
  fin.setMonth(fin.getMonth()+monthsNeeded);
  const months=['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr'];

  _setText('gMonths',`${monthsNeeded} oy`);
  _setText('gDate',`${months[fin.getMonth()]} ${fin.getFullYear()}`);
  _setText('gMonthCur',`${fmtFull(monthUZS/rate,2)} ${cur}`);
  _setText('gRemain',`${fmtFull(remain,2)} ${cur} (${fmtFull(Math.round(remainUZS))} so'm)`);
  res.classList.add('on');
}

// ══════════════════════════════════════════
// ── FOYDA / ZARAR ──
// ══════════════════════════════════════════
function plCurChange(){plFillCurrent();doProfit();}
function plFillCurrent(){
  const cur=document.getElementById('plCur').value;
  const val=portSymUZS(cur,1);
  if(val&&val>0) document.getElementById('plNowRate').value=Math.round(val);
  else if(_CRYPTO_CODES.has(cur)) ensureCrypto().then(ok=>{if(ok&&document.getElementById('plCur').value===cur){plFillCurrent();doProfit();}});
}
function doProfit(){
  const amt=parseFloat(document.getElementById('plAmt').value)||0;
  const buyRate=parseFloat(document.getElementById('plBuyRate').value)||0;
  const nowRate=parseFloat(document.getElementById('plNowRate').value)||0;
  const res=document.getElementById('plRes');
  if(!(amt>0)||!(buyRate>0)||!(nowRate>0)){res.classList.remove('on');return;}
  const startUZS=amt*buyRate;
  const nowUZS=amt*nowRate;
  const diff=nowUZS-startUZS;
  const pct=((diff/startUZS)*100).toFixed(2);
  const up=diff>=0;
  const cur=document.getElementById('plCur').value;
  _setText('plStart',fmtFull(Math.round(startUZS))+' so\'m');
  _setText('plNow',fmtFull(Math.round(nowUZS))+' so\'m');
  _setText('plPnlLbl',up?'Sof foyda':'Sof zarar');
  document.getElementById('plPnl').style.color=up?'var(--green)':'var(--red)';
  _setText('plPnl',(up?'+':'')+fmtFull(Math.round(diff))+' so\'m');
  _setText('plPct',(up?'+':'')+pct+'%');
  document.getElementById('plPct').style.color=up?'var(--green)':'var(--red)';
  _setText('plPer',fmtFull(Math.round(nowRate-buyRate))+' so\'m / '+cur);
  res.classList.add('on');
}

// ══════════════════════════════════════════
// ── OFFLINE KESH (F17) ──
// ══════════════════════════════════════════
// Kesh muddati tugamaydi: tarmoq bo'lmasa eski ma'lumot "oxirgi yangilanish: …" belgisi bilan ko'rsatiladi.
// Vaqt belgisi — ma'lumot TARMOQDAN olingan payt (keshdan qayta saqlash uni "yangi" qilib qo'ymaydi).
function saveCache(){
  try{
    const t=STATE.FETCHED_AT;
    const put=(k,d,extra={})=>localStorage.setItem(k,JSON.stringify({d,t,...extra}));
    if(t){
      if(Object.keys(STATE.CBU).length) put('bn_cbu_c',STATE.CBU);
      if(Object.keys(STATE.BANK_RATES).length) put('bn_bank_c',STATE.BANK_RATES,{u:STATE.DATA_UPDATED||null});
      if(Object.keys(STATE.METALS).length) put('bn_metals_c2',STATE.METALS,{u:STATE.METALS_UPDATED||null});
      if(chartHistory.length) put('bn_hist_c',chartHistory);
    }
    if(P2P.buy?.length||P2P.sell?.length) localStorage.setItem('bn_p2p_c',JSON.stringify({d:P2P,t:P2P.updated||Date.now()}));
  }catch(_){}
}
function loadCache(){
  const read=k=>{try{const p=JSON.parse(localStorage.getItem(k)||'null');return p&&p.d?p:null;}catch(_){return null;}};
  try{
    // Eski metall keshi Yahoo/CoinGecko'ning noto'g'ri narxlarini saqlagan bo'lishi mumkin — tashlaymiz
    localStorage.removeItem('bn_metals_c');
    const h=read('bn_hist_c');
    if(h&&Array.isArray(h.d)) chartHistory=h.d;
    const c=read('bn_cbu_c');
    if(c){STATE.CBU=c.d;if(STATE.CBU.USD?.rate)STATE.USD_UZS=STATE.CBU.USD.rate;STATE.CACHE_TS=c.t;}
    const b=read('bn_bank_c');
    if(b){STATE.BANK_RATES=b.d;STATE.DATA_UPDATED=b.u||null;STATE.CACHE_TS=STATE.CACHE_TS||b.t;}
    const m=read('bn_metals_c2');
    if(m){STATE.METALS=m.d;STATE.METALS_UPDATED=m.u||null;}
    const p2=read('bn_p2p_c');
    if(p2&&(p2.d.buy?.length||p2.d.sell?.length)) P2P={...p2.d,updated:p2.d.updated||p2.t};
    if(h) renderChartFromHistory();
    if(Object.keys(STATE.CBU).length) renderCBU();
    else if(Object.keys(STATE.BANK_RATES).length) renderBankTable();
  }catch(_){}
}


// ── INIT ──
applyLang();
// Telegram/tizim mavzusi kuzatuvi — "MAVZU (THEME)" bo'limida (applyTheme yonida)
loadCache();
// Saqlangan STATE.BANK_CUR tab ni aktiv qilish
(()=>{
  const tabs=document.querySelectorAll('#bankCurTabs .stab');
  // trim: tugma ichida bayroq rasmi va bo'sh joylar bor — aks holda hech biri yoritilmasdi
  tabs.forEach(b=>b.classList.toggle('on',b.textContent.trim()===STATE.BANK_CUR));
  // Saqlangan STATE.METAL_UNIT ni qo'llash
  document.getElementById('utab-oz')?.classList.toggle('on',STATE.METAL_UNIT==='oz');
  document.getElementById('utab-g')?.classList.toggle('on',STATE.METAL_UNIT==='g');
})();
loadAll({silent:true});

// Yashirin yangilash (F14): har 5 daqiqada, lekin faqat ilova ko'rinib turganda.
// Fon rejimida so'rov yuborilmaydi; qaytganda muddat o'tgan bo'lsa darhol yangilanadi.
const REFRESH_MS=5*60*1000;
function _refreshIfDue(){
  if(document.hidden||_loadAllReq) return;
  if(Date.now()-_lastRefresh>=REFRESH_MS) loadAll({silent:true});
}
setInterval(_refreshIfDue,60*1000);
document.addEventListener('visibilitychange',_refreshIfDue);
window.addEventListener('online',()=>{_lastRefresh=0;_refreshIfDue();});
window.addEventListener('offline',()=>_setStaleBadge(true));

// Avatar HTML: rasm faqat http(s) bo'lsa, aks holda bosh harf
// Rasm yuklanmasa (Telegram userpic 404 bo'lishi mumkin) — bo'sh doira o'rniga bosh harf ko'rsatiladi
const _AVATAR_ONERROR=`var d=document.createElement('div');d.className=this.dataset.ph||'';d.textContent=this.dataset.initial||'U';this.replaceWith(d)`;
function _avatarHTML(u,cls,phCls){
  const ph=safeUrl(u?.photo_url);
  const initial=String(u?.name||'U').trim()[0]?.toUpperCase()||'U';
  return ph?`<img class="${cls}" src="${attr(ph)}" alt="" referrerpolicy="no-referrer" data-ph="${attr(phCls)}" data-initial="${attr(initial)}" onerror="${_AVATAR_ONERROR}">`
    :`<div class="${phCls}">${esc(initial)}</div>`;
}

function _syncAuthUI(){
  const btn=document.getElementById('authBtn');
  if(btn){
    if(authUser){
      btn.classList.add('logged');
      btn.innerHTML=_avatarHTML(authUser,'','auth-hdr-ph');
    }else{
      btn.classList.remove('logged');
      btn.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
    }
  }
  // Ochiq bo'limlarni yangilash
  if(document.getElementById('authModal')?.classList.contains('open')) _renderAuthContent();
  const s5=document.getElementById('s5');
  if(s5&&s5.classList.contains('on')) renderProfileTab();
  _syncSozProfile();
}

function openAuthModal(){
  haptic('impact','medium');
  // Brauzerda tugma bosilishi bilan SDK yuklana boshlaydi — "Google bilan kirish" tezroq ochiladi
  if(!IN_TG&&!authUser) loadFirebase().catch(()=>{});
  _renderAuthContent();
  document.getElementById('authOverlay').classList.add('open');
  document.getElementById('authModal').classList.add('open');
  pushBack(closeAuthModal,'authModal');
}

function closeAuthModal(){
  document.getElementById('authModal')?.classList.remove('open');
  document.getElementById('authOverlay')?.classList.remove('open');
  popBack('authModal');
}

function _renderAuthContent(){
  const el=document.getElementById('authContent');
  if(!el) return;
  if(authUser) el.innerHTML=_tplProfile();
  else if(IN_TG) el.innerHTML=_tplTgRetry();
  else el.innerHTML=_tplLogin();
}

// Telegram ichida kirish amalga oshmagan holat (initDataUnsafe.user yo'q)
function _tplTgRetry(){
  return`<div class="auth-hdr">
    <div class="auth-logo">✈️</div>
    <div class="auth-title">Telegram orqali kirish</div>
    <div class="auth-sub">${esc(STATE.AUTH_ERR||'Telegram ma\'lumotlari olinmadi')}</div>
  </div>
  <div class="auth-btns"><button class="auth-google" data-tg-relogin>↻ Qayta urinish</button></div>`;
}

function _tplLogin(){
  const T={
    uz:['BankNews ga kiring','Sozlamalar va ogohlantirishlar saqlanadi'],
    ru:['Войти в BankNews','Настройки и оповещения будут сохранены'],
    en:['Sign in to BankNews','Settings and alerts will be saved across devices']
  };
  const [ttl,sub]=(T[STATE.LANG]||T.uz);
  return`
  <div class="auth-hdr">
    <div class="auth-logo">🏦</div>
    <div class="auth-title">${ttl}</div>
    <div class="auth-sub">${sub}</div>
  </div>
  <div class="auth-btns">
    <button class="auth-google" onclick="signInGoogle()">
      <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
        <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"/>
        <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
        <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z"/>
        <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
      </svg>
      Google bilan kiring
    </button>
    <div class="auth-or">yoki</div>
    <button class="auth-apple" onclick="signInApple()">
      <svg width="15" height="18" viewBox="0 0 814 1000" xmlns="http://www.w3.org/2000/svg">
        <path fill="currentColor" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.1 0-103.7 40.8-165.9 40.8s-105-57.8-155.5-127.4C46 790.7 0 663 0 541.8c0-207.5 135.4-317.1 269-317.1 70.6 0 129.5 46.4 173.1 46.4 42.8 0 109.6-49 192.1-49 20.7 0 102.3 9.4 159.2 71.9zm-234.8-181c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/>
      </svg>
      Apple bilan kiring
    </button>
  </div>
  <div class="auth-note">Telegram ichida ochsangiz, hisobingiz avtomatik ulanadi.<br>Kirish orqali siz <span style="color:var(--gold2)">Maxfiylik siyosati</span>mizga rozilik bildirasiz</div>`;
}

function _providerLabel(u){
  return u.provider==='telegram'?'✈️ Telegram':u.provider==='apple.com'?'🍎 Apple':'🔵 Google';
}

function _tplProfile(){
  const u=authUser;
  const T={
    uz:['Ogohlantirishlar','Sozlamalar','Chiqish'],
    ru:['Оповещения','Настройки','Выйти'],
    en:['Alerts','Settings','Sign out']
  };
  const [alertTx,settTx,outTx]=(T[STATE.LANG]||T.uz);
  const sub=u.email||(u.username?'@'+u.username:_providerLabel(u));
  return`
  <div class="auth-profile">
    ${_avatarHTML(u,'auth-avatar','auth-avatar-ph')}
    <div class="auth-pname">${esc(u.name||'Foydalanuvchi')}</div>
    <div class="auth-pemail">${esc(sub)}</div>
    ${!u.verified&&STATE.AUTH_ERR?`<div class="bn-ai-note">Server bilan sinxronlash: ${esc(STATE.AUTH_ERR)}</div>`:''}
  </div>
  <div class="auth-stats">
    <div class="auth-stat">
      <div class="auth-stat-v">${PORTFOLIO.length}</div>
      <div class="auth-stat-l">Portfel</div>
    </div>
    <div class="auth-stat">
      <div class="auth-stat-v" id="alertCount">${_userAlerts.length}</div>
      <div class="auth-stat-l">${alertTx}</div>
    </div>
  </div>
  <div class="auth-menu">
    <div class="auth-menu-item" onclick="openAlerts()" role="button" tabindex="0">
      <div class="auth-menu-left">
        <div class="auth-menu-ico" style="background:rgba(0,214,143,.12)">🔔</div>
        ${alertTx}
      </div>
      <span class="auth-menu-arr">›</span>
    </div>
    <div class="auth-menu-item" onclick="closeAuthModal()" role="button" tabindex="0">
      <div class="auth-menu-left">
        <div class="auth-menu-ico" style="background:rgba(212,168,67,.12)">⚙️</div>
        ${settTx}
      </div>
      <span class="auth-menu-arr">›</span>
    </div>
  </div>
  ${u.provider==='telegram'?'':`<button class="auth-signout" onclick="doSignOut()">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
    ${outTx}
  </button>`}`;
}

// Firebase popup; brauzer popupni bloklasa — redirect
async function _fbSignIn(makeProvider){
  if(IN_TG) return; // Telegram ichida Google OAuth ishlamaydi — u yerda avtomatik kirish bor
  try{
    showToast('Kirish oynasi ochilmoqda...',{id:'auth',ms:4000});
    await loadFirebase();
    const pr=makeProvider();
    try{await _fbAuth.signInWithPopup(pr);}
    catch(e){
      if(e.code==='auth/popup-blocked'||e.code==='auth/operation-not-supported-in-this-environment'){await _fbAuth.signInWithRedirect(pr);return;}
      throw e;
    }
    hideToast('auth');
    closeAuthModal();
    haptic('notify','success');
    showToast(STATE.LANG==='ru'?'✅ Вы успешно вошли!':STATE.LANG==='en'?'✅ Signed in!':'✅ Muvaffaqiyatli kirdingiz!');
  }catch(e){
    hideToast('auth');
    if(e.code==='auth/popup-closed-by-user'||e.code==='auth/cancelled-popup-request') return;
    // Firebase xato matni foydalanuvchiga ko'rsatilmaydi — qisqa o'zbekcha xabar
    showToast(e instanceof NetError?e.message:'Kirish amalga oshmadi. Qayta urinib ko\'ring',{kind:'warn',ms:4000});
  }
}
function signInGoogle(){
  return _fbSignIn(()=>{const pr=new firebase.auth.GoogleAuthProvider();pr.setCustomParameters({prompt:'select_account'});return pr;});
}
function signInApple(){
  return _fbSignIn(()=>{const pr=new firebase.auth.OAuthProvider('apple.com');pr.addScope('email');pr.addScope('name');return pr;});
}

async function doSignOut(){
  if(authUser?.provider==='telegram') return;
  if(!await confirmDialog('Hisobdan chiqilsinmi?')) return;
  try{await _fbAuth?.signOut();}catch(_){}
  fbUser=null;
  _userAlerts=[];
  _setAuthUser(null);
  closeAuthModal();
}

function openAlerts(){
  closeAuthModal();
  goTab('profile');
}

document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-tg-relogin]')){haptic('impact','light');tgLogin();}
});

// ══════════════════════════════════════════
// PROFILE & ADMIN TAB
// ══════════════════════════════════════════

let FAVORITES=(()=>{try{const a=JSON.parse(localStorage.getItem('bn_favorites')||'["USD","EUR","RUB"]');return Array.isArray(a)?a.map(String):[];}catch(_){return ['USD','EUR','RUB'];}})();
let _userAlerts=[];
const ALERT_CURS=['USD','EUR','RUB','GBP','CNY','KZT','TRY','JPY','CHF']; // CONTRACT §3 bilan bir xil

// UI uchun; haqiqiy tekshiruv serverda (har bir admin so'rovi tokendan tekshiriladi)
function isAdmin(){return !!(authUser?.verified&&authUser?.is_admin);}

function saveFavorites(){try{localStorage.setItem('bn_favorites',JSON.stringify(FAVORITES));}catch(_){}}

function toggleFavorite(cur){
  haptic('impact','light');
  const idx=FAVORITES.indexOf(cur);
  if(idx>=0) FAVORITES.splice(idx,1); else FAVORITES.push(cur);
  saveFavorites();
  document.querySelectorAll('.fav-pill').forEach(el=>el.classList.toggle('on',FAVORITES.includes(el.dataset.cur)));
}

function renderProfileTab(){
  const root=document.getElementById('profileRoot');
  if(!root) return;
  if(!authUser){root.innerHTML=IN_TG?`<div class="pgst">${_tplTgRetry()}</div>`:_tplGuestProfile();return;}
  _renderUserProfile(root);
  loadAdminStats();
}

function _tplGuestProfile(){
  return`<div class="pgst">
    <div class="pgst-ico">🔐</div>
    <div class="pgst-title">Hisobingizga kiring</div>
    <div class="pgst-sub">Valyuta ogohlantirish, sevimli valyutalar va portfel sinxronizatsiyasi uchun kirish talab etiladi.</div>
    <div class="pgst-btns">
      <button class="auth-btn google" onclick="openAuthModal()" style="width:100%;padding:13px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid var(--glass-border);color:var(--text);font-size:14px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:9px;font-family:'Inter',sans-serif">
        <svg width="17" height="17" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
        Google yoki Apple orqali kirish
      </button>
    </div>
  </div>`;
}

function _renderUserProfile(root){
  const u=authUser;
  const favCurs=['USD','EUR','RUB','GBP','CNY','KZT','TRY','BTC','ETH','USDT','XAU','JPY'];
  const sub=u.email||(u.username?'@'+u.username:'');
  root.innerHTML=`<div style="padding:0 0 80px">
    <div class="pcard">
      ${_avatarHTML(u,'pcard-av','pcard-av-ph')}
      <div style="flex:1;min-width:0">
        <div class="pcard-name">${esc(u.name||'Foydalanuvchi')}</div>
        <div class="pcard-email">${esc(sub)}</div>
        <div class="pcard-badge">${_providerLabel(u)} orqali ulangan</div>
      </div>
      ${isAdmin()?'<div class="admin-badge">🛡 Admin</div>':''}
    </div>
    ${!u.verified&&STATE.AUTH_ERR?`<div class="bn-notice">⚠️ Server bilan sinxronlash hozircha ishlamayapti: ${esc(STATE.AUTH_ERR)}. Ogohlantirish va portfel sinxronizatsiyasi keyinroq ishlaydi.</div>`:''}

    <div class="psec">
      <div class="psec-h">
        <div class="psec-title">⭐ Sevimli Valyutalar</div>
      </div>
      <div class="fav-grid">
        ${favCurs.map(c=>`<button class="fav-pill${FAVORITES.includes(c)?' on':''}" data-cur="${c}" onclick="toggleFavorite('${c}')" style="display:inline-flex;align-items:center;gap:5px">${FL[c]?_flagImg(c,20,13):''} ${c}</button>`).join('')}
      </div>
    </div>

    <div class="psec">
      <div class="psec-h">
        <div class="psec-title">🔔 Valyuta Ogohlantirishlari</div>
        <button class="psec-btn" onclick="showAlertForm()">＋ Qo'shish</button>
      </div>
      <div class="bn-notice" id="alertHint" style="display:${u.provider==='telegram'?'none':'block'}">📲 Bildirishnoma olish uchun ilovani Telegram ichida oching — ogohlantirishlar bot orqali yuboriladi.</div>
      <div class="alert-list" id="alertList"><div style="padding:12px 14px;font-size:12px;color:var(--text3)">Yuklanmoqda...</div></div>
      <div class="alert-form" id="alertForm" style="display:none">
        <div class="alert-form-row">
          <select class="asel" id="alertCur" aria-label="Valyuta">
            ${ALERT_CURS.map(c=>`<option value="${c}">${c}</option>`).join('')}
          </select>
          <select class="asel" id="alertDir" aria-label="Yo'nalish">
            <option value="above">⬆ Yuqori</option>
            <option value="below">⬇ Quyi</option>
          </select>
        </div>
        <div class="alert-form-row">
          <input class="ainput" type="number" id="alertThr" min="0" step="any" inputmode="decimal" placeholder="Narx chegarasi (so'm)" style="flex:1" aria-label="Narx chegarasi">
        </div>
        <button class="alert-save" id="alertSaveBtn" onclick="submitAlert()">💾 Saqlash</button>
      </div>
    </div>

    <div class="psec">
      <div class="psec-h"><div class="psec-title">☁ Portfel Sinxronizatsiyasi</div></div>
      <div class="sync-row">
        <button class="sync-btn up" onclick="syncPortfolioUp()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          Serverga yuklash ↑
        </button>
        <button class="sync-btn dn" onclick="syncPortfolioDown()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Qurilmaga tiklash ↓
        </button>
      </div>
      <div id="syncStatus" style="padding:0 14px 12px;font-size:11px;color:var(--text3)"></div>
    </div>

    ${u.provider==='telegram'?'':`<button class="p-signout" onclick="doSignOut()">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      Hisobdan chiqish
    </button>`}

    ${isAdmin()?_tplAdminSection():''}
  </div>`;
  _fetchAlerts();
}

function showAlertForm(){
  const f=document.getElementById('alertForm');
  if(!f) return;
  const opening=f.style.display==='none';
  f.style.display=opening?'block':'none';
  if(opening){
    // Joriy CBU kursini maslahat sifatida qo'yamiz
    const cur=document.getElementById('alertCur')?.value||'USD';
    const thr=document.getElementById('alertThr');
    if(thr&&!thr.value&&STATE.CBU[cur]) thr.placeholder=`Hozir: ${fmtFull(STATE.CBU[cur].rate,0)} so'm`;
  }else setFormDirty('alertForm',false);
}

function _setAlertCount(){
  const el=document.getElementById('alertCount');
  if(el) el.textContent=String(_userAlerts.length);
}

async function _fetchAlerts(){
  const el=document.getElementById('alertList');
  if(!el||!authUser) return;
  try{
    const d=await apiFetch('/api/user/alerts',{auth:true});
    _userAlerts=Array.isArray(d.alerts)?d.alerts:[];
    // Telegram bilan bog'langan bo'lsa, "Telegram ichida oching" eslatmasi kerak emas (CONTRACT §4)
    const hint=document.getElementById('alertHint');
    if(hint) hint.style.display=(authUser?.provider==='telegram'||d.telegram_linked)?'none':'block';
    _renderAlertList();
  }catch(e){
    const box=document.getElementById('alertList');
    if(box) box.innerHTML=`<div class="bn-empty sm">${esc(e.message)}<button class="bn-retry" data-alerts-retry>↻ Qayta urinish</button></div>`;
  }
}
document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-alerts-retry]')){
    haptic('impact','light');
    // Telegram ichida sessiya bo'lmasa — avval qayta kirish (muvaffaqiyatda profil o'zi yangilanadi)
    if(IN_TG&&!authUser?.verified) tgLogin(); else _fetchAlerts();
  }
  const del=e.target.closest?.('[data-alert-del]');
  if(del) deleteAlert(del.dataset.alertDel);
});

function _renderAlertList(){
  _setAlertCount();
  const el=document.getElementById('alertList');
  if(!el) return;
  if(!_userAlerts.length){
    el.innerHTML='<div style="padding:12px 14px;font-size:12px;color:var(--text3)">Hali ogohlantirish yo\'q. ＋ Qo\'shish tugmasini bosing.</div>';
    return;
  }
  el.innerHTML=_userAlerts.map(a=>{
    const up=a.direction==='above';
    return`<div class="alert-item">
      <div class="alert-ico">${up?'📈':'📉'}</div>
      <div class="alert-info">
        <span style="font-weight:700;color:var(--text)">${esc(a.currency)}</span>
        <span style="color:var(--text2)"> ${up?'≥':'≤'} </span>
        <span style="color:var(--gold2)">${fmtFull(Number(a.threshold)||0,0)} so'm</span>
      </div>
      <button class="alert-del" data-alert-del="${attr(a.id)}" aria-label="Ogohlantirishni o'chirish">✕</button>
    </div>`;
  }).join('');
}

async function submitAlert(){
  if(!authUser) return openAuthModal();
  const cur=document.getElementById('alertCur')?.value||'USD';
  const dir=document.getElementById('alertDir')?.value==='below'?'below':'above';
  const thr=parseFloat(document.getElementById('alertThr')?.value||'0');
  if(!ALERT_CURS.includes(cur)) return;
  if(!(thr>0)){showToast('Narx chegarasini kiriting',{kind:'warn'});return;}
  if(_userAlerts.length>=20){showToast('Ko\'pi bilan 20 ta ogohlantirish',{kind:'warn'});return;}
  const btn=document.getElementById('alertSaveBtn');
  if(btn) btn.disabled=true;
  try{
    await apiFetch('/api/user/alerts',{method:'POST',auth:true,body:{currency:cur,direction:dir,threshold:thr}});
    haptic('notify','success');
    const inp=document.getElementById('alertThr');
    if(inp) inp.value='';
    const form=document.getElementById('alertForm');
    if(form) form.style.display='none';
    setFormDirty('alertForm',false);
    showToast('✅ Ogohlantirish saqlandi');
    await _fetchAlerts();
  }catch(e){
    haptic('notify','error');
    showToast(e.message,{kind:'warn',ms:4000});
  }finally{if(btn) btn.disabled=false;}
}

async function deleteAlert(id){
  if(!authUser||id==null) return;
  try{
    await apiFetch(`/api/user/alerts/${encodeURIComponent(id)}`,{method:'DELETE',auth:true});
    haptic('impact','medium');
    _userAlerts=_userAlerts.filter(a=>String(a.id)!==String(id));
    _renderAlertList();
  }catch(e){showToast(e.message,{kind:'warn',ms:4000});}
}

function _syncStatus(msg){
  const ss=document.getElementById('syncStatus');
  if(ss) ss.textContent=msg;
}

async function syncPortfolioUp(){
  if(!authUser){openAuthModal();return;}
  if(!PORTFOLIO.length&&!await confirmDialog('Qurilmadagi portfel bo\'sh. Serverdagi nusxa ham bo\'shatilsinmi?')) return;
  _syncStatus('Yuklanmoqda...');
  try{
    await apiFetch('/api/user/portfolio',{method:'POST',auth:true,body:{portfolio:PORTFOLIO}});
    haptic('notify','success');
    _syncStatus('✅ Serverga yuklandi — '+_fmtStamp(Date.now()));
  }catch(e){_syncStatus('❌ '+e.message);}
}

// Serverdan tiklash: bo'sh server portfeli qurilmadagini o'chirmaydi, almashtirishdan oldin so'raladi (F6)
async function syncPortfolioDown(){
  if(!authUser){openAuthModal();return;}
  _syncStatus('Yuklanmoqda...');
  try{
    const d=await apiFetch('/api/user/portfolio',{auth:true});
    const items=_sanitizePortfolio(d.portfolio);
    if(!items.length){_syncStatus('Serverdagi portfel bo\'sh — qurilmadagi portfel o\'zgartirilmadi');return;}
    const msg=PORTFOLIO.length
      ?`Qurilmadagi ${PORTFOLIO.length} ta aktiv serverdagi ${items.length} ta aktiv bilan almashtiriladi. Davom etilsinmi?`
      :`Serverdan ${items.length} ta aktiv tiklansinmi?`;
    if(!await confirmDialog(msg)){_syncStatus('Bekor qilindi');return;}
    PORTFOLIO=items;
    savePort();
    renderPortfolio();
    haptic('notify','success');
    _syncStatus('✅ Qurilmaga tiklandi — '+_fmtStamp(Date.now()));
  }catch(e){_syncStatus('❌ '+e.message);}
}

function _tplAdminSection(){
  return`<div style="margin-top:4px">
    <div style="padding:18px 0 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:2px;color:var(--red)">⚡ Admin Panel</div>
    <div class="psec">
      <div class="psec-h">
        <div class="psec-title">📊 Statistika</div>
        <button class="psec-btn" onclick="loadAdminStats()">↻ Yangilash</button>
      </div>
      <div class="admin-stats-grid">
        <div class="adstat"><div class="adstat-v" id="statUsers">—</div><div class="adstat-l">Web foydalanuvchi</div></div>
        <div class="adstat"><div class="adstat-v" id="statAlerts">—</div><div class="adstat-l">Ogohlantirishlar</div></div>
        <div class="adstat"><div class="adstat-v" id="statTgUsers">—</div><div class="adstat-l">Bot obunachilar</div></div>
      </div>
    </div>
    <div class="psec">
      <div class="psec-h"><div class="psec-title">📢 Broadcast Xabar</div></div>
      <div style="padding:10px 12px 14px">
        <textarea class="admin-ta" id="bcText" placeholder="Matn (ixtiyoriy — rasm/video bilan birga yoki yolg'iz)"></textarea>
        <input type="file" id="bcMedia" accept="image/*,video/*" style="display:none" onchange="bcPreview()">
        <div id="bcPreviewBox" style="display:none;margin:8px 0;position:relative;border-radius:10px;overflow:hidden;background:var(--surface);max-height:180px">
          <img id="bcPreviewImg" alt="" style="display:none;width:100%;max-height:180px;object-fit:cover">
          <video id="bcPreviewVid" style="display:none;width:100%;max-height:180px;object-fit:cover" muted playsinline></video>
          <button onclick="bcClear()" aria-label="Faylni olib tashlash" style="position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);border:none;color:#fff;border-radius:50%;width:24px;height:24px;cursor:pointer;font-size:14px;line-height:1">×</button>
        </div>
        <button onclick="document.getElementById('bcMedia').click()" style="width:100%;padding:9px;margin-bottom:8px;background:var(--surface);border:1.5px dashed var(--glass-border);border-radius:10px;color:var(--text2);font-size:12px;cursor:pointer">
          📎 Rasm yoki video biriktirish
        </button>
        <div style="display:flex;gap:8px;align-items:stretch">
          <select class="asel" id="bcLang" style="flex:1;min-width:0" aria-label="Til">
            <option value="all">Barcha tillar</option>
            <option value="uz">Faqat O'zbekcha</option>
            <option value="ru">Только Русский</option>
          </select>
          <button class="bc-send-btn" id="bcSendBtn" onclick="sendBroadcast()" style="flex:1;width:auto;margin-top:0">📤 Yuborish</button>
        </div>
        <div id="bcStatus" style="font-size:11px;color:var(--text3);margin-top:8px"></div>
      </div>
    </div>
    <div class="psec">
      <div class="psec-h"><div class="psec-title">💱 Kurs Boshqaruvi</div></div>
      <div style="padding:10px 12px 12px">
        <div class="rate-form-row">
          <select class="asel rate-cur" id="rateCur" aria-label="Valyuta">
            <option value="USD">USD</option><option value="EUR">EUR</option><option value="RUB">RUB</option>
          </select>
          <input class="rate-in" type="number" id="rateBuy" placeholder="Sotib olish" aria-label="Sotib olish kursi">
          <input class="rate-in" type="number" id="rateSell" placeholder="Sotish" aria-label="Sotish kursi">
          <button class="rate-sv" onclick="saveAdminRate()" aria-label="Saqlash">✓</button>
        </div>
        <div id="rateStatus" style="font-size:11px;color:var(--text3);margin-top:8px"></div>
      </div>
    </div>
  </div>`;
}

async function loadAdminStats(){
  if(!isAdmin()) return;
  try{
    const d=await apiFetch('/api/admin/stats',{auth:true});
    const vals={statUsers:d.web_users,statAlerts:d.alerts,statTgUsers:d.tg_users};
    for(const [id,v] of Object.entries(vals)){
      const el=document.getElementById(id);
      if(el) el.textContent=v??'—';
    }
  }catch(e){showToast('Statistika: '+e.message,{kind:'warn'});}
}

let _bcObjUrl=null;
function bcPreview(){
  const inp=document.getElementById('bcMedia');
  const file=inp?.files?.[0];
  if(!file) return;
  const box=document.getElementById('bcPreviewBox');
  const img=document.getElementById('bcPreviewImg');
  const vid=document.getElementById('bcPreviewVid');
  // Oldingi preview URL xotiradan bo'shatiladi
  if(_bcObjUrl) URL.revokeObjectURL(_bcObjUrl);
  _bcObjUrl=URL.createObjectURL(file);
  const isVid=file.type.startsWith('video/');
  img.style.display=isVid?'none':'block';
  vid.style.display=isVid?'block':'none';
  if(isVid) vid.src=_bcObjUrl; else img.src=_bcObjUrl;
  if(box) box.style.display='block';
  setFormDirty('bcMedia',true);
}

function bcClear(){
  const inp=document.getElementById('bcMedia');
  if(inp) inp.value='';
  const img=document.getElementById('bcPreviewImg');
  const vid=document.getElementById('bcPreviewVid');
  if(img){img.removeAttribute('src');img.style.display='none';}
  if(vid){vid.removeAttribute('src');vid.style.display='none';}
  if(_bcObjUrl){URL.revokeObjectURL(_bcObjUrl);_bcObjUrl=null;}
  const box=document.getElementById('bcPreviewBox');
  if(box) box.style.display='none';
  setFormDirty('bcMedia',false);
}

async function sendBroadcast(){
  if(!isAdmin()) return;
  const txt=document.getElementById('bcText')?.value?.trim()||'';
  const mediaFile=document.getElementById('bcMedia')?.files?.[0];
  if(!txt&&!mediaFile){showToast('Matn yoki media fayl kiriting',{kind:'warn'});return;}
  const lang=document.getElementById('bcLang')?.value||'all';
  if(!await confirmDialog('Xabar barcha obunachilarga yuborilsinmi?')) return;
  const st=document.getElementById('bcStatus');
  const btn=document.getElementById('bcSendBtn');
  if(btn) btn.disabled=true; // ikki marta bosilib, ikki marta yuborilmasin
  if(st) st.textContent='Yuborilmoqda...';
  try{
    let body;
    if(mediaFile){
      body=new FormData();
      if(txt) body.append('text',txt);
      body.append('lang',lang);
      body.append('media',mediaFile,mediaFile.name);
    }else body={text:txt,lang};
    const d=await apiFetch('/api/admin/broadcast',{method:'POST',auth:true,body,timeout:120000});
    haptic('notify','success');
    document.getElementById('bcText').value='';
    setFormDirty('bcText',false);
    bcClear();
    if(d.job_id){
      // Yangi backend: 202 — yuborish fonda boradi; "0 ta yuborildi" emas, boshlangani ko'rsatiladi
      if(st) st.textContent='✅ '+(typeof d.message==='string'&&d.message?d.message:`Yuborish boshlandi: ${Number(d.total)||0} ta foydalanuvchi`);
      _pollBroadcast(d.job_id);
    }else if(st){
      st.textContent=`✅ ${Number(d.sent)||0} ta yuborildi`+(Number(d.failed)>0?` (${Number(d.failed)} xato)`:'');
    }
  }catch(e){if(st) st.textContent='❌ '+e.message;}
  finally{if(btn) btn.disabled=false;}
}

// Broadcast jarayonini kuzatish: har 3 s da holat, tugaganda yuborilgan/xato soni (ko'pi bilan ~15 daqiqa)
let _bcPollSeq=0;
async function _pollBroadcast(jobId){
  const seq=++_bcPollSeq;
  const DONE=/^(done|completed|finished|success)$/i, FAIL=/^(failed|error|cancelled)$/i;
  for(let i=0;i<300&&seq===_bcPollSeq;i++){
    await new Promise(r=>setTimeout(r,3000));
    if(seq!==_bcPollSeq) return;
    const st=document.getElementById('bcStatus');
    if(!st) return; // profil yopilgan — kuzatishni to'xtatamiz
    try{
      const j=await apiFetch(`/api/admin/broadcast/${encodeURIComponent(jobId)}`,{auth:true,slowHint:false});
      const sent=Number(j.sent)||0, failed=Number(j.failed)||0, total=Number(j.total)||0;
      const counts=`${sent}${total?'/'+total:''} ta yuborildi`+(failed?`, ${failed} xato`:'');
      if(DONE.test(j.status||'')){st.textContent='✅ Tugadi: '+counts;return;}
      if(FAIL.test(j.status||'')){st.textContent='❌ To\'xtadi: '+counts+(typeof j.error==='string'?` — ${j.error}`:'');return;}
      st.textContent='⏳ Yuborilmoqda: '+counts;
    }catch(e){
      // Vaqtinchalik xato — keyingi urinishda davom etamiz; 404 bo'lsa kuzatib bo'lmaydi
      if(e.status===404){st.textContent+=' (holatni kuzatib bo\'lmadi)';return;}
    }
  }
}

async function saveAdminRate(){
  if(!isAdmin()) return;
  const cur=document.getElementById('rateCur')?.value||'USD';
  const buy=parseFloat(document.getElementById('rateBuy')?.value||'0');
  const sell=parseFloat(document.getElementById('rateSell')?.value||'0');
  if(!(buy>0)||!(sell>0)){showToast('Kurslarni kiriting',{kind:'warn'});return;}
  const st=document.getElementById('rateStatus');
  try{
    await apiFetch('/api/admin/rate',{method:'POST',auth:true,body:{currency:cur,buy,sell}});
    if(st) st.textContent='✅ Saqlandi';
  }catch(e){if(st) st.textContent='❌ '+e.message;}
}


// ── PREMIUM TARIF ──
function selectPlan(el){
  haptic('select');
  document.querySelectorAll('.prem-plan').forEach(p=>p.classList.remove('on'));
  el.classList.add('on');
}

// ── SOZLAMALAR ──
function renderSozlamalar(){
  applyLang();
  applyTheme();
  _syncSozProfile();
}
// Sozlamalardagi profil qatori (Telegram yoki Firebase foydalanuvchisi)
function _syncSozProfile(){
  const pname=document.getElementById('sozProfileName');
  const psub=document.getElementById('sozProfileSub');
  if(authUser){
    if(pname) pname.textContent=authUser.name||authUser.email||'Foydalanuvchi';
    if(psub) psub.textContent='Profil va ogohlantirishlarni boshqarish';
  } else {
    if(pname) pname.textContent='Tizimga kiring';
    if(psub) psub.textContent='Profilingizni ko\'rish va boshqarish';
  }
}

function openLangSheet(){
  haptic('impact','light');
  document.getElementById('langSheetOverlay').classList.add('open');
  document.getElementById('langSheet').classList.add('open');
  updateLangRadios();
  pushBack(closeLangSheet,'langSheet');
}
function closeLangSheet(){
  document.getElementById('langSheetOverlay').classList.remove('open');
  document.getElementById('langSheet').classList.remove('open');
  popBack('langSheet');
}
function updateLangRadios(){
  LANG_CODES.forEach(c=>{
    const el=document.getElementById('lrad-'+c);
    if(el)el.classList.toggle('on',STATE.LANG===c);
  });
}
function setLangOption(lang){
  haptic('select');
  STATE.LANG=lang;
  localStorage.setItem('bn_lang',lang);
  updateLangRadios();
  applyLang();
  setTimeout(closeLangSheet,260);
  if(Object.keys(STATE.CBU).length) renderCBU();
  if(Object.keys(STATE.CRYPTO).length) renderCrypto();
  if(Object.keys(STATE.METALS).length) renderMetals();
  if(Object.keys(STATE.BANK_RATES).length) renderBankTable();
  // Grafik bo'sh xabari ham tanlangan tilda (ishlatilmagan setLang dan ko'chirildi)
  const cw=document.getElementById('chartWrap');
  if(cw&&chartHistory.length<2) cw.innerHTML=`<div class="chart-empty">${tx('chart_empty')}</div>`;
  updateChartSummary();
}

// ── VALYUTA DETAIL ──
let _cdCur='USD', _cdPeriod=7, _cdChartInst=null, _cdReturnFocus=null;

function openCurDetail(cur){
  if(!/^[A-Z]{3}$/.test(String(cur))) return;
  haptic('impact','medium');
  _cdCur=cur;
  _cdPeriod=7;
  // Yopilganda fokus ochgan elementga qaytadi (klaviatura bilan yurganda joy yo'qolmasin)
  _cdReturnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const panel=document.getElementById('curDetailPanel');
  panel.classList.add('open');
  panel.setAttribute('aria-hidden','false');
  document.getElementById('cdCurCode').textContent=cur;
  document.getElementById('cdCurFullName').textContent=cname(cur);
  const rate=STATE.CBU[cur]?.rate;
  document.getElementById('cdLiveRate').textContent=rate?'CBU':'';
  // period tab reset
  document.querySelectorAll('.cd-ptab').forEach((b,i)=>{b.classList.toggle('on',i===0);b.setAttribute('aria-pressed',String(i===0));});
  // AI reset
  document.getElementById('cdAIContent').innerHTML=`
    <button class="cd-ai-btn" onclick="loadCdAI()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
      AI Tahlil qilish
    </button>`;
  renderCdChart();
  pushBack(closeCurDetail,'curDetail');
  // Klaviatura foydalanuvchisi uchun fokus panel ichiga o'tadi
  setTimeout(()=>panel.querySelector('.bs-back-btn')?.focus({preventScroll:true}),50);
}
function closeCurDetail(){
  const panel=document.getElementById('curDetailPanel');
  // aria-hidden qo'yishdan oldin fokus panel ichidan chiqariladi (aks holda brauzer ogohlantiradi)
  if(panel.contains(document.activeElement)){
    if(_cdReturnFocus&&document.contains(_cdReturnFocus)) _cdReturnFocus.focus({preventScroll:true});
    else document.activeElement.blur();
  }
  _cdReturnFocus=null;
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden','true');
  if(_cdChartInst){_cdChartInst.destroy();_cdChartInst=null;}
  popBack('curDetail');
}
function setCdPeriod(days,btn){
  _cdPeriod=days;
  document.querySelectorAll('.cd-ptab').forEach(b=>{b.classList.remove('on');b.setAttribute('aria-pressed','false');});
  btn.classList.add('on');
  btn.setAttribute('aria-pressed','true');
  renderCdChart();
}
// Grafik o'rnida bo'sh holat: canvas DOMda qoladi, ustidan qoplama ko'rsatiladi.
// (Oldin .cd-chart-wrap innerHTML almashtirilib canvas o'chib ketardi va keyingi
// valyutada getContext TypeError berardi — grafiklar sahifa yangilanmaguncha ishlamasdi.)
function _cdEmpty(show,msg){
  const ov=document.getElementById('cdChartEmpty');
  if(!ov) return;
  ov.hidden=!show;
  if(show&&msg){const b=ov.querySelector('b');if(b)b.textContent=msg;}
  // Tarix umuman yo'q bo'lsa davr tugmalari ma'nosiz — yashiramiz
  const tabs=document.querySelector('.cd-period-tabs');
  if(tabs) tabs.hidden=!!show&&chartHistory.filter(h=>h[_cdCur]!=null).length<2;
}
function renderCdChart(){
  if(_cdChartInst){_cdChartInst.destroy();_cdChartInst=null;}
  const all=chartHistory.filter(h=>h[_cdCur]!=null);
  const sliced=all.length>_cdPeriod?all.slice(-_cdPeriod):all;
  const rate=STATE.CBU[_cdCur]?.rate;
  const rateTxt=rate?`${fmtFull(rate,_rateDec(rate))} so'm`:'Ma\'lumot yo\'q';

  // Tarix yo'q (GBP, CNY, ... uchun banks_data.json da tarix saqlanmaydi) — joriy kurs + qoplama
  if(sliced.length<2){
    document.getElementById('cdRateVal').textContent=rateTxt;
    const ch=STATE.CBU[_cdCur]?_cbuChange(STATE.CBU[_cdCur]):null;
    document.getElementById('cdRateChange').innerHTML=ch&&ch.cls!=='nt'
      ?`<span class="cd-chg ${ch.cls}">${ch.txt} so'm${ch.pctTxt}</span> <span class="cd-chg-note">kechagiga nisbatan</span>`:'';
    document.getElementById('cdStatsRow').innerHTML='';
    _cdEmpty(true,'Grafik uchun tarix hali yo\'q');
    return;
  }
  if(typeof Chart==='undefined'){
    _cdEmpty(true,'Grafik yuklanmoqda...');
    ensureChartJs().then(()=>{
      if(document.getElementById('curDetailPanel')?.classList.contains('open')) renderCdChart();
    }).catch(()=>_cdEmpty(true,'Grafik yuklanmadi'));
    return;
  }
  const canvas=document.getElementById('cdChart');
  const ctx=canvas?.getContext('2d');
  if(!ctx||typeof Chart==='undefined'){
    document.getElementById('cdRateVal').textContent=rateTxt;
    _cdEmpty(true,'Grafik yuklanmadi');
    return;
  }
  _cdEmpty(false);

  // Shamsimon (candle) data: har kun uchun open=oldingi kun close, close=bugungi
  const opens=sliced.map((h,i)=>i===0?(sliced[1]?.[_cdCur]||h[_cdCur]):sliced[i-1][_cdCur]);
  const closes=sliced.map(h=>h[_cdCur]);
  const labels=sliced.map(h=>String(h.date||'').slice(5).replace('-','.'));
  // Ranglar haqiqiy qiymat (canvas CSS o'zgaruvchisini tushunmaydi) va joriy mavzudan
  const C=chartColors();
  const colors=closes.map((c,i)=>withAlpha(c>=opens[i]?C.up:C.down,0.8));
  const borders=closes.map((c,i)=>c>=opens[i]?C.up:C.down);

  // Min/max/avg
  const mn=Math.min(...closes),mx=Math.max(...closes);
  const avg=closes.reduce((a,b)=>a+b,0)/closes.length;
  const first=closes[0],last=closes[closes.length-1];
  const diff=last-first,pct=((diff/first)*100).toFixed(2);
  const cls=diff>0?'up':diff<0?'dn':'nt';
  document.getElementById('cdRateVal').textContent=rate?rateTxt:`${fmtFull(last,2)} so'm`;
  document.getElementById('cdRateChange').innerHTML=
    `<span class="cd-chg ${cls}">${diff>0?'▲':diff<0?'▼':''} ${fmtFull(Math.abs(diff),2)} so'm (${diff>0?'+':diff<0?'−':''}${Math.abs(pct)}%)</span> <span class="cd-chg-note">${sliced.length} kunda</span>`;
  document.getElementById('cdStatsRow').innerHTML=`
    <div class="cd-stat"><div class="cd-stat-lbl">Min</div><div class="cd-stat-val">${fmtFull(mn,2)}</div></div>
    <div class="cd-stat"><div class="cd-stat-lbl">O'rtacha</div><div class="cd-stat-val">${fmtFull(avg,2)}</div></div>
    <div class="cd-stat"><div class="cd-stat-lbl">Max</div><div class="cd-stat-val">${fmtFull(mx,2)}</div></div>`;
  canvas.setAttribute('aria-label',`${_cdCur} kursi grafigi, ${sliced.length} kun: ${fmtFull(first,2)} dan ${fmtFull(last,2)} gacha`);

  const padding=Math.max((mx-mn)*0.3,mx*0.0005);
  _cdChartInst=new Chart(ctx,{
    type:'bar',
    data:{
      labels,
      datasets:[{
        data:closes.map((c,i)=>[Math.min(opens[i],c),Math.max(opens[i],c)]),
        backgroundColor:colors,
        borderColor:borders,
        borderWidth:1,
        borderRadius:2,
        barPercentage:0.65,
        minBarLength:2,
      }]
    },
    options:{
      responsive:true,maintainAspectRatio:false,
      animation:{duration:400},
      plugins:{legend:{display:false},tooltip:{
        backgroundColor:C.tooltipBg,titleColor:C.text,bodyColor:C.text2,borderColor:C.border,borderWidth:1,
        callbacks:{
          title:ctx=>[ctx[0].label],
          label:ctx=>{
            const [lo,hi]=ctx.raw;
            return `${fmtFull(lo,2)} → ${fmtFull(hi,2)} so'm`;
          }
        }}},
      scales:{
        x:{ticks:{color:C.tick,font:{size:11},maxRotation:0,maxTicksLimit:8},grid:{display:false},border:{color:C.grid}},
        y:{min:mn-padding,max:mx+padding,
           ticks:{color:C.tick,font:{size:11},callback:v=>fmtFull(v,mx<1000?2:0)},
           grid:{color:C.grid},border:{display:false}}
      }
    }
  });
}
// Valyuta detali AI: so'rov tokeni bilan — boshqa valyuta ochilsa eski javob chizilmaydi (F20)
let _cdAIReqSeq=0;
function loadCdAI(force=false){
  const el=document.getElementById('cdAIContent');
  if(!el) return;
  const cur=_cdCur;
  const seq=++_cdAIReqSeq;
  const hist30=chartHistory.filter(h=>h[cur]!=null).slice(-30);
  const rate=STATE.CBU[cur]?.rate;
  const sig=calcTrendSignal(cur);
  const pct=v=>v!=null?(v>0?'+':'')+v.toFixed(2)+'%':'-';
  const prompt=`O'zbekiston Markaziy Banki ${cur} (${cname(cur)}) kursi tahlili. Oddiy matnda yoz, HTML ishlatma.

Hozirgi kurs: ${rate?fmtFull(rate,0):'-'} so'm
30 kunlik dinamika: ${hist30[0]?.[cur]?fmtFull(hist30[0][cur],0):'-'} → ${hist30.at(-1)?.[cur]?fmtFull(hist30.at(-1)[cur],0):'-'} so'm
7 kunlik o'zgarish: ${pct(sig?.change7)}
3 kunlik o'zgarish: ${pct(sig?.change3)}

O'zbek tilida qisqa yoz: 1) kurs tendensiyasi, 2) amaliy maslahat (sotib olish/sotish/kutish), 3) 1-2 haftalik qisqa prognoz. Har band 1-2 gap.`;
  return runItemAI({el,ctx:'cur',prompt,cacheKey:'cur_'+cur,force,
    isCurrent:()=>seq===_cdAIReqSeq&&_cdCur===cur&&document.getElementById('curDetailPanel')?.classList.contains('open')});
}

// ── STAVKA SOLISHTIRISH ──
// Depozit taqqoslash depozit kalkulyatori bilan AYNAN bir formulani (CalcCore.deposit) va
// bir xil kapitalizatsiya sozlamasini ishlatadi — oldin oddiy foiz bilan hisoblab, boshqa natija berardi.
function _stavkaHead(extra){
  return `<div class="bn-stamp" style="padding:4px 2px 8px">Stavkalar taxminiy · ${esc(RATES_AS_OF)}${extra?` · ${esc(extra)}`:''}</div>`;
}
function doStavkaDep(){
  _syncCapToggles();
  const amt=_num('sdAmt');
  const months=_num('sdMonth');
  const el=document.getElementById('sdResult');
  if(!el) return;
  if(!(amt>0)||!(months>0)){el.innerHTML='';return;}
  if(!CalcCore.validTerm(months)){el.innerHTML=`<div class="stavka-empty">Muddat butun oylarda bo'lishi kerak</div>`;return;}
  const results=CalcCore.compareDeposits(amt,months,DEP_BANKS,{capitalize:depCapitalize});
  el.innerHTML=_stavkaHead(depCapitalize?'oylik kapitalizatsiya bilan':'kapitalizatsiyasiz')+`<div class="stavka-list">${results.map((b,i)=>{
    const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':'';
    return`<div class="stavka-card${i===0?' best':''}">
      <div class="stavka-rank">${medal||i+1}</div>
      <div class="stavka-info">
        <div class="stavka-name">${esc(b.name)}</div>
        <div class="stavka-rate">${b.dep}% yillik · samarali ${(b.effectiveAnnual*100).toFixed(1)}%${!b.minOk?` · min ${fmtFull(b.minAmt)} so'm`:''}</div>
      </div>
      <div class="stavka-nums">
        <div class="stavka-profit">+${fmtFull(Math.round(b.profit))} so'm</div>
        <div class="stavka-total">${fmtFull(Math.round(b.total))} so'm</div>
      </div>
    </div>`;
  }).join('')}</div>`;
}
function doStavkaKred(){
  const amt=_num('skAmt');
  const months=_num('skMonth');
  const el=document.getElementById('skResult');
  if(!el) return;
  if(!(amt>0)||!(months>0)){el.innerHTML='';return;}
  if(!CalcCore.validTerm(months)){el.innerHTML=`<div class="stavka-empty">Muddat butun oylarda bo'lishi kerak</div>`;return;}
  const results=CalcCore.compareLoans(amt,months,KRED_BANKS);
  if(!results.length){
    el.innerHTML=`<div class="stavka-empty">Bu summa uchun mos bank topilmadi</div>`;
    return;
  }
  el.innerHTML=_stavkaHead('annuitet')+`<div class="stavka-list">${results.map((b,i)=>{
    const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':'';
    return`<div class="stavka-card${i===0?' best':''}">
      <div class="stavka-rank">${medal||i+1}</div>
      <div class="stavka-info">
        <div class="stavka-name">${esc(b.name)}</div>
        <div class="stavka-rate">${b.kred}% · ustama ${fmtFull(Math.round(b.overpay))} so'm</div>
      </div>
      <div class="stavka-nums">
        <div class="stavka-profit">${fmtFull(Math.round(b.monthly))} so'm</div>
        <div class="stavka-total">oylik to'lov</div>
      </div>
    </div>`;
  }).join('')}</div>`;
}

// ── AI TAHLIL (F6) ──
// Tartib: 1) BankNews serveri /api/ai/analyze (hamma uchun, kalitsiz, signallar bilan);
// 2) faqat server ishlamasa va foydalanuvchi o'z Gemini kalitini saqlagan bo'lsa — Gemini to'g'ridan.
// Kalit URL da emas, `x-goog-api-key` sarlavhasida yuboriladi (URL loglarda qolmasin).
let _aiCache=null;
let _aiCacheTs=0;
const _AI_TTL=30*60*1000; // server ham ≥30 daqiqa keshlaydi
const AI_MODELS=['gemini-2.5-flash','gemini-2.5-flash-lite']; // eski 1.5/2.0 modellari o'chirilgan
const AI_KEY_LS='bn_gemini_key';

function getGeminiKey(){try{return (localStorage.getItem(AI_KEY_LS)||'').trim();}catch(_){return '';}}
function setGeminiKey(k){
  try{if(k) localStorage.setItem(AI_KEY_LS,k); else localStorage.removeItem(AI_KEY_LS);}catch(_){}
}

// Gemini javobidagi xatoni turiga ajratish: noto'g'ri kalit / limit / boshqa
function _geminiError(e){
  const info=JSON.stringify(e.data?.error||'');
  if(e.status===401||e.status===403||(e.status===400&&/API_KEY|API key/i.test(info)))
    return new NetError('Gemini kaliti noto\'g\'ri yoki faol emas',{code:'BAD_KEY'});
  if(e.status===429) return new NetError('Gemini kunlik limiti tugadi. Keyinroq urinib ko\'ring',{code:'LIMIT'});
  if(e.code==='TIMEOUT') return new NetError('AI javob kutish vaqti tugadi',{code:'TIMEOUT'});
  return new NetError('AI xizmatiga ulanib bo\'lmadi',{code:'AI',status:e.status});
}

async function _callGeminiDirect(prompt,{signal}={}){
  const key=getGeminiKey();
  if(!key) throw new NetError('Gemini kaliti kiritilmagan',{code:'NO_KEY'});
  let lastErr=null;
  for(const model of AI_MODELS){
    try{
      const d=await fetchJSON(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
        method:'POST',timeout:25000,signal,
        headers:{'Content-Type':'application/json','x-goog-api-key':key},
        body:JSON.stringify({
          contents:[{parts:[{text:prompt}]}],
          // "thinking" o'chiriladi — aks holda qisqa token limitida bo'sh javob qaytishi mumkin
          generationConfig:{maxOutputTokens:800,temperature:0.6,thinkingConfig:{thinkingBudget:0}},
        }),
      });
      const txt=(d?.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
      if(txt) return txt;
      lastErr=new NetError('AI bo\'sh javob qaytardi',{code:'EMPTY'});
    }catch(e){
      if(e.code==='ABORTED') throw e;
      const err=_geminiError(e);
      if(err.code==='BAD_KEY') throw err;   // boshqa model bilan ham ishlamaydi
      lastErr=err;                           // limit/404/tarmoq — keyingi model
    }
  }
  throw lastErr||new NetError('AI javob bermadi');
}

// Server tahlili (umumiy bozor): 30 daqiqa xotirada, parallel chaqiruvlar bitta so'rovni bo'lishadi
let _srvAI=null,_srvAIAt=0,_srvAIReq=null;
function fetchServerAnalysis({force=false}={}){
  if(!force&&_srvAI&&Date.now()-_srvAIAt<_AI_TTL) return Promise.resolve(_srvAI);
  if(_srvAIReq) return _srvAIReq;
  _srvAIReq=apiFetch('/api/ai/analyze',{timeout:30000}).then(d=>{
    if(typeof d.analysis!=='string'||!d.analysis.trim()) throw new NetError('Tahlil bo\'sh');
    _srvAI={analysis:d.analysis,signals:d.signals||null,ts:Number(d.ts)||Math.floor(Date.now()/1000),source:'server'};
    _srvAIAt=Date.now();
    return _srvAI;
  }).finally(()=>{_srvAIReq=null;});
  return _srvAIReq;
}

// AI matni → xavfsiz HTML: avval to'liq escape, keyin faqat oddiy <b>/<i> va **qalin** tiklanadi
function aiTextToHtml(text){
  return String(text||'').split(/\n+/).map(l=>l.trim()).filter(Boolean).map(l=>{
    const h=esc(l.replace(/^#{1,6}\s*/,''))
      .replace(/&lt;(\/?)(b|i|strong|em)&gt;/gi,'<$1$2>')
      .replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
    return `<p>${h}</p>`;
  }).join('');
}

// AI natijasini localStorage da 1 soat saqlash (koin/valyuta bo'yicha)
function _aiCacheGet(key){
  try{
    const d=JSON.parse(localStorage.getItem('bn_ai_'+key)||'null');
    if(d&&typeof d.text==='string'&&Date.now()-d.ts<3600000) return d;
  }catch(_){}
  return null;
}
function _aiCacheSet(key,text,note=''){
  try{localStorage.setItem('bn_ai_'+key,JSON.stringify({text,note,ts:Date.now()}));}catch(_){}
}
function _aiCacheClear(){
  try{Object.keys(localStorage).filter(k=>k.startsWith('bn_ai_')).forEach(k=>localStorage.removeItem(k));}catch(_){}
  _aiCache=null;_aiCacheTs=0;
}

// Kalit kiritish/almashtirish/o'chirish formasi (barcha AI joylari uchun umumiy)
function _aiKeyFormHTML(ctx,msg){
  const has=!!getGeminiKey();
  return `<div class="bn-ai-key" data-dirty="aiKey">
    ${msg?`<div class="bn-ai-msg">${esc(msg)}</div>`:''}
    <div class="bn-ai-hint"><a href="#" data-ext-url="https://aistudio.google.com/app/apikey">aistudio.google.com</a> dan bepul Gemini API kalitini oling. Kalit faqat shu qurilmada saqlanadi.</div>
    <input class="bn-input" type="password" autocomplete="off" spellcheck="false" placeholder="${has?'Yangi kalit (AIza...)':'AIza...'}" aria-label="Gemini API kaliti">
    <div class="bn-ai-actions">
      <button class="bn-btn" data-ai-key-save="${ctx}">Saqlash va tahlil qilish</button>
      ${has?`<button class="bn-link danger" data-ai-key-del="${ctx}">Kalitni o'chirish</button>`:''}
      <button class="bn-link" data-ai-cancel="${ctx}">Bekor qilish</button>
    </div>
  </div>`;
}
function _aiLoaderHTML(txt='AI tahlil tayyorlanmoqda...'){
  return `<div style="display:flex;align-items:center;gap:10px;padding:12px;color:var(--text2);font-size:12px">
    <div class="spinner" style="width:18px;height:18px;border-width:2px;flex-shrink:0"></div>${esc(txt)}</div>`;
}
function _aiItemResultHTML(ctx,text,note){
  return `<div class="bn-ai-text">${aiTextToHtml(text)}</div>
    ${note?`<div class="bn-ai-note">${esc(note)}</div>`:''}
    <div class="bn-ai-actions">
      <button class="bn-link" data-ai-run="${ctx}" data-force="1">↻ Yangilash</button>
      <button class="bn-link" data-ai-key="${ctx}">🔑 Gemini kaliti</button>
    </div>
    <div class="bn-ai-note">Bu moliyaviy maslahat emas</div>`;
}
// Detal oynalaridagi boshlang'ich "AI tahlil" tugmasi
function _aiResetBtn(ctx){
  const el=document.getElementById(ctx==='crypto'?'cdAI':'cdAIContent');
  if(!el) return;
  el.innerHTML=`<button class="${ctx==='crypto'?'bn-btn':'cd-ai-btn'}" data-ai-run="${ctx}" style="width:100%">🤖 AI tahlil qilish</button>`;
}

// Valyuta/koin bo'yicha AI. Server faqat umumiy bozor tahlilini beradi, shuning uchun:
// shaxsiy kalit bo'lsa — aynan shu aktiv bo'yicha Gemini; bo'lmasa (yoki xato) — server tahlili.
async function runItemAI({el,ctx,prompt,cacheKey,force,isCurrent}){
  if(!force){
    const c=_aiCacheGet(cacheKey);
    if(c){el.innerHTML=_aiItemResultHTML(ctx,c.text,c.note);return;}
  }
  el.innerHTML=_aiLoaderHTML();
  let keyErr=null;
  if(getGeminiKey()){
    try{
      const t=await _callGeminiDirect(prompt);
      if(!isCurrent()) return;
      const note='Gemini · shaxsiy kalit';
      _aiCacheSet(cacheKey,t,note);
      el.innerHTML=_aiItemResultHTML(ctx,t,note);
      return;
    }catch(e){
      if(!isCurrent()) return;
      if(e.code==='BAD_KEY'){el.innerHTML=_aiKeyFormHTML(ctx,e.message+'. Kalitni qayta kiriting:');return;}
      keyErr=e;
    }
  }
  try{
    const s=await fetchServerAnalysis({force});
    if(!isCurrent()) return;
    el.innerHTML=_aiItemResultHTML(ctx,s.analysis,'Umumiy bozor tahlili (BankNews serveri)');
  }catch(e){
    if(!isCurrent()) return;
    if(keyErr) el.innerHTML=`<div class="bn-ai-msg">${esc(keyErr.message)}</div>
      <div class="bn-ai-actions"><button class="bn-link" data-ai-run="${ctx}" data-force="1">↻ Qayta urinish</button><button class="bn-link" data-ai-key="${ctx}">🔑 Gemini kaliti</button></div>`;
    else el.innerHTML=_aiKeyFormHTML(ctx,'Server tahlili hozircha mavjud emas. O\'z bepul Gemini kalitingiz bilan tahlil qilishingiz mumkin:');
  }
}

// AI tugmalari uchun delegatsiya (inline onclick ichida kod yozilmaydi)
const _AI_RUN={market:f=>renderAITahlil(f),cur:f=>loadCdAI(f),crypto:f=>loadCryptoAI(f)};
function _aiOpenKeyForm(ctx,msg=''){
  if(ctx==='market'){_aiShowKeyPrompt(document.getElementById('aiRoot'),msg);return;}
  const el=document.getElementById(ctx==='crypto'?'cdAI':'cdAIContent');
  if(el) el.innerHTML=_aiKeyFormHTML(ctx,msg);
}
document.addEventListener('click',e=>{
  const t=e.target.closest?.('[data-ai-run],[data-ai-key],[data-ai-key-save],[data-ai-key-del],[data-ai-cancel]');
  if(!t) return;
  const ds=t.dataset;
  if(ds.aiRun){_AI_RUN[ds.aiRun]?.(ds.force==='1');return;}
  if(ds.aiKey){_aiOpenKeyForm(ds.aiKey);return;}
  if(ds.aiKeySave){
    const k=t.closest('.bn-ai-key')?.querySelector('input')?.value.trim()||'';
    if(!/^[\w-]{20,}$/.test(k)){showToast('Kalit noto\'g\'ri ko\'rinishda (AIza... bilan boshlanadi)',{kind:'warn'});return;}
    setGeminiKey(k);setFormDirty('aiKey',false);_aiCacheClear();
    haptic('notify','success');
    _AI_RUN[ds.aiKeySave]?.(true);
    return;
  }
  if(ds.aiKeyDel){
    setGeminiKey('');setFormDirty('aiKey',false);_aiCacheClear();
    showToast('Gemini kaliti o\'chirildi');
    if(ds.aiKeyDel==='market') renderAITahlil(false); else _aiResetBtn(ds.aiKeyDel);
    return;
  }
  if(ds.aiCancel){
    setFormDirty('aiKey',false);
    if(ds.aiCancel==='market'){
      if(_aiCache) _aiShowResult(document.getElementById('aiRoot'),_aiCache);
      else _aiShowError(document.getElementById('aiRoot'),'Tahlil hozircha mavjud emas');
    }else _aiResetBtn(ds.aiCancel);
  }
});

function _buildMarketPrompt(){
  const rates=[];
  ['USD','EUR','RUB','GBP','CNY'].forEach(c=>{if(STATE.CBU[c]) rates.push(`${c}: ${fmtFull(STATE.CBU[c].rate,c==='RUB'?2:0)} so'm`);});
  const best=(STATE.BANK_RATES.USD||[]).reduce((a,b)=>b.buy>(a?.buy||0)?b:a,null);
  const cryptos=[];
  ['BTC','ETH','USDT'].forEach(s=>{
    if(STATE.CRYPTO[s]) cryptos.push(`${s}: ${_fmtCoinUsd(STATE.CRYPTO[s].usd)} (${(STATE.CRYPTO[s].change||0).toFixed(2)}%)`);
  });
  const sig=calcTrendSignal('USD');
  return`O'zbekiston valyuta bozori haqida qisqa tahlil yoz (4-5 gap, o'zbek tilida, oddiy matn, HTML ishlatma):

Markaziy bank kurslari: ${rates.join(', ')||'ma\'lumot yo\'q'}
${best?`USD ni eng qimmat sotib oluvchi bank: ${best.name} — ${fmtFull(best.buy)} so'm\n`:''}${sig?`USD 7 kunlik o'zgarish: ${sig.change7.toFixed(2)}%\n`:''}${cryptos.length?`Kripto: ${cryptos.join(', ')}\n`:''}
Bozor holati, USD/UZS tendensiyasi va oddiy foydalanuvchi uchun qisqa maslahat ber.`;
}

// Gemini zaxirasi uchun signallar — trend hisobidan (oldin doim "—" edi)
function _localSignals(){
  const s=calcTrendSignal('USD');
  if(!s) return null;
  if(s.avgVolatility>0.5) return {buy:'🟡 Ehtiyot',hold:'🟢 Tavsiya',sell:'🟡 Ehtiyot'};
  if(s.change7>2&&s.change3>0.3) return {buy:'🔴 Qimmat',hold:'🟡 Kuzatish',sell:'🟢 Qulay'};
  if(s.change7<-1.5&&s.change3<0) return {buy:'🟢 Qulay',hold:'🟡 Kuzatish',sell:'🔴 Noqulay'};
  return {buy:'🟡 Neytral',hold:'🟢 Barqaror',sell:'🟡 Neytral'};
}

function _aiHeroHTML(badge){
  return `<div class="ai-hero" style="padding:20px 16px 16px">
      <div class="ai-badge"><svg width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill="currentColor"/></svg>${esc(badge)}</div>
      <div class="ai-title">Bozor Tahlili</div>
      <div class="ai-sub">Bank va CBU ma'lumotlariga asoslangan AI xulosasi</div>
    </div>`;
}

function _aiShowKeyPrompt(root,msg=''){
  if(!root) return;
  root.innerHTML=`${_aiHeroHTML('Gemini AI')}
    <div style="padding:12px 16px 80px">
      <div class="ai-card" style="padding:16px">
        <div style="font-size:24px;text-align:center;margin-bottom:8px">🔑</div>
        <div style="font-size:14px;font-weight:700;color:var(--text);text-align:center;margin-bottom:10px">Shaxsiy Gemini kaliti</div>
        ${_aiKeyFormHTML('market',msg)}
      </div>
    </div>`;
}

let _aiSeq=0;
async function renderAITahlil(force=false){
  const root=document.getElementById('aiRoot');
  if(!root) return;
  const seq=++_aiSeq;
  if(!force&&_aiCache&&(Date.now()-_aiCacheTs)<_AI_TTL){
    _aiShowResult(root,_aiCache);
    return;
  }
  root.innerHTML=`${_aiHeroHTML('AI tahlil')}
    <div style="padding:12px 14px 80px">
      <div class="ai-loading">
        <div class="ai-spinner"></div>
        <div style="font-size:13px;color:var(--text2)">AI tahlil tayyorlanmoqda...</div>
        <div style="font-size:11px;color:var(--text3)">Server uxlab qolgan bo'lsa, 30–50 soniya olishi mumkin</div>
      </div>
    </div>`;
  const done=d=>{if(seq!==_aiSeq) return;_aiCache=d;_aiCacheTs=Date.now();_aiShowResult(root,d);};

  // 1) Server
  let srvErr=null;
  try{done(await fetchServerAnalysis({force}));return;}
  catch(e){srvErr=e;}
  if(seq!==_aiSeq) return;

  // 2) Shaxsiy kalit (faqat server ishlamasa)
  if(getGeminiKey()){
    try{
      if(!STATE.CBU.USD) await loadCBU();
      const analysis=await _callGeminiDirect(_buildMarketPrompt());
      done({analysis,signals:_localSignals(),ts:Math.floor(Date.now()/1000),source:'gemini'});
    }catch(e){
      if(seq!==_aiSeq) return;
      if(e.code==='BAD_KEY') _aiShowKeyPrompt(root,e.message+'. Kalitni qayta kiriting:');
      else _aiShowError(root,e.message);
    }
    return;
  }

  // 3) Hech qaysi yo'q — kalit taklifi
  _aiShowKeyPrompt(root,`Server tahlili hozircha mavjud emas (${srvErr?.message||'xato'}). O'z bepul Gemini kalitingiz bilan tahlil qilishingiz mumkin:`);
}

function _aiShowResult(root,data){
  if(!root) return;
  const sig=data.signals&&typeof data.signals==='object'?data.signals:null;
  const ts=data.ts?_fmtStamp(data.ts*1000):'';
  const badge=(data.source==='gemini'?'Gemini · shaxsiy kalit':'BankNews AI')+(ts?` · ${ts}`:'');
  const sigCard=sig?`<div class="ai-card">
        <div class="ai-card-hdr">
          <div class="ai-card-title">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="5" stroke="var(--green)" stroke-width="1.5"/><path d="M4 6l1.5 1.5L8 4" stroke="var(--green)" stroke-width="1.5" stroke-linecap="round"/></svg>
            Bozor signallari (USD)
          </div>
        </div>
        <div class="ai-signal">
          <div class="ai-sig-item"><div class="ai-sig-val">${esc(sig.buy??'—')}</div><div class="ai-sig-lbl">Sotib olish</div></div>
          <div class="ai-sig-item"><div class="ai-sig-val">${esc(sig.hold??'—')}</div><div class="ai-sig-lbl">Kutish</div></div>
          <div class="ai-sig-item"><div class="ai-sig-val">${esc(sig.sell??'—')}</div><div class="ai-sig-lbl">Sotish</div></div>
        </div>
      </div>`:'';
  root.innerHTML=`${_aiHeroHTML(badge)}
    <div style="padding:12px 14px 80px">
      ${sigCard}
      <div class="ai-card">
        <div class="ai-card-hdr">
          <div class="ai-card-title">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><rect x="1.5" y="2" width="9" height="8" rx="1.5" stroke="var(--purple)" stroke-width="1.5"/><path d="M3.5 5h5M3.5 7.5h3" stroke="var(--purple)" stroke-width="1.2" stroke-linecap="round"/></svg>
            AI xulosasi
          </div>
        </div>
        <div class="ai-body">${aiTextToHtml(data.analysis)||'Tahlil mavjud emas'}</div>
      </div>
      <button class="ai-refresh-btn" data-ai-run="market" data-force="1">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M12 7a5 5 0 1 1-1.5-3.54" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><polyline points="12,2 12,5.5 8.5,5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        Yangilash
      </button>
      <div class="bn-ai-actions" style="justify-content:center"><button class="bn-link" data-ai-key="market">🔑 ${getGeminiKey()?'Gemini kalitini almashtirish / o\'chirish':'Shaxsiy Gemini kaliti'}</button></div>
      <div style="font-size:10px;color:var(--text3);text-align:center;margin-top:10px">Tahlil taxminan har 30 daqiqada yangilanadi. Bu moliyaviy maslahat emas.</div>
    </div>`;
}

function _aiShowError(root,msg){
  if(!root) return;
  root.innerHTML=`${_aiHeroHTML('AI tahlil')}
    <div style="padding:24px 14px 80px;text-align:center">
      <div style="font-size:32px;margin-bottom:12px">⚠️</div>
      <div style="font-size:14px;color:var(--text);margin-bottom:6px;font-weight:600">Tahlil yuklanmadi</div>
      <div style="font-size:12px;color:var(--text2);margin-bottom:20px">${esc(msg)}</div>
      <button class="ai-refresh-btn" data-ai-run="market" data-force="1">Qayta urinish</button>
      <div class="bn-ai-actions" style="justify-content:center"><button class="bn-link" data-ai-key="market">🔑 Gemini kaliti</button></div>
    </div>`;
}


// Kirish: Telegram ichida jim login, brauzerda faqat avval kirgan bo'lsa Firebase sessiyasini tiklash
_initAuth();


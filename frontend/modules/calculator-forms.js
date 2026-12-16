/* BankNews calculator form controllers.
 * Depends on the shared classic-script runtime (CalcCore, app state and formatters).
 */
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

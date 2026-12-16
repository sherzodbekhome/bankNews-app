/* BankNews shared currency, metal and market reference mappings. */
(function () {
  'use strict';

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

  window.FL = FL;
  window.NM = NM;
  window.CLOGO = CLOGO;
  window.MLOGO = MLOGO;
  window.CG_IDS = CG_IDS;
  window.MDATA = MDATA;
  window.MNAME = MNAME;
  window.BankNewsReferenceData = Object.freeze({ FL: FL, NM: NM, CLOGO: CLOGO, MLOGO: MLOGO, CG_IDS: CG_IDS, MDATA: MDATA, MNAME: MNAME });
})();

import type { MarketResponse, Quote } from "@/app/api/market/route";
import { TOM } from "@/lib/moex/quote-priority";
import { calendarChange } from "@/lib/moex/calendar";

// Условные цены для проверки вёрстки. Никогда не записываются в снимки рынка.
const generatedAt = "2026-12-14T10:18:00+03:00";
function quote(secid:string,name:string,last:number,close:number,day=13,unit="₽"): Quote {
  const time = Date.parse(`2026-12-${day}T18:00:00+03:00`);
  return {secid,name,last,unit,open:null,high:null,low:null,observedAt:generatedAt,
    ...calendarChange(last,{time,close})};
}
function future(name:string,last:number,close:number) {
  return {...quote(name,name,last,close,11),shortName:name};
}
export const demoReport: MarketResponse = {
  calendarDay:"2026-12-14", generatedAt, cbrDate:"2026-12-12", moexTime:null, alorUsed:false,
  indices:[
    {...quote("IMOEX","Индекс МосБиржи",2221.51,2217.69),future:future("MIX-12.26 Индекс МосБиржи",2224.5,2222)},
    {...quote("RTSI","Индекс РТС",845.26,843.81,11),future:future("RTS-12.26 Индекс РТС",842.7,842)}
  ],
  stocks:[
    quote("SBER","Сбербанк",276.31,276.23),quote("GAZP","Газпром",93.98,93.79),
    quote("LKOH","Лукойл",5314.5,5325),quote("ROSN","Роснефть",317.85,319.1),
    quote("NVTK","Новатэк",955.4,950),quote("GMKN","Норникель",104.96,104.96),
    quote("YDEX","Яндекс",3339,3277),quote("T","Т-Технологии",282.16,282.22),
    quote("VTBR","ВТБ",54.24,54.3),quote("PLZL","Полюс",874.2,885),
    quote("TATN","Татнефть",528.4,526),quote("MOEX","МосБиржа",171.4,172),
    quote("CHMF","Северсталь",985,992),quote("PHOR","ФосАгро",6110,6050),
    quote("X5","X5",2480,2478),quote("MTSS","МТС",214.9,215.2)
  ],
  commodities:[
    {...quote("BRF7","Brent",95.62,95.61,11,"$/барр."),contract:"BR-1.27 Нефть Brent"},
    {...quote("GDZ6","Золото",3718.9,3738,11,"$/унц."),contract:"GOLD-12.26 Золото"},
    {...quote("NGZ6","Природный газ",3.32,3.32,11,"$/MMBtu"),contract:"NG-12.26 Природный газ"}
  ],
  currencies:[
    {...quote(TOM.USD,"USD",83.7525,83.59,11),moexDelayed:true,observedAt:"2026-12-14T09:50:00+03:00",cbr:{value:82.7937,changePct:null},future:future("Si-12.26 Курс Доллар – Рубль",83.31,83.23)},
    {...quote("EUR_CBR","EUR",89.8726,89.8726,11),noTomTrades:true,future:future("Eu-12.26 Курс Евро – Рубль",89.78,89.77)},
    {...quote(TOM.CNY,"CNY",12.39,12.38,11),cbr:{value:12.36,changePct:null},future:future("CNY-12.26 Курс Юань – Рубль",12.4,12.39)}
  ],
  sparkDays:{imoex:"2026-12-14",rtsi:"2026-12-14"},
  sparklines:{imoex:[2218,2220,2219,2223,2220,2216,2221.51],rtsi:[844,845,844,843,845,844,845.26]},sectorStocks:[],topStocksByVolume:[],topFuturesByVolume:[]
};

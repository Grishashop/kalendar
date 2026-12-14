import assert from "node:assert/strict";
import test from "node:test";
import { mergeQuoteRows } from "../lib/moex/quote-priority.ts";

test("uses the first valid price per instrument and preserves ISS turnover", () => {
  const iss = [
    { SECID: "SBER", LAST: 100, VALTODAY: 50, LASTTOPREVPRICE: -2 },
    { SECID: "GAZP", LAST: 120 },
  ];
  const tbank = new Map([["SBER", { last: 101 }], ["GAZP", { last: 0 }]]);
  const alor = new Map([["SBER", { last: 102 }], ["GAZP", { last: 121 }]]);
  const rows = mergeQuoteRows(iss, ["SBER", "GAZP", "LKOH"], "LAST", tbank, alor);
  assert.equal(rows[0].LAST, 101);
  assert.equal(rows[0].VALTODAY, 50);
  assert.equal(rows[0].LASTTOPREVPRICE, null);
  assert.equal(rows[1].LAST, 121);
  assert.equal(rows.length, 2);
  assert.deepEqual(mergeQuoteRows(iss, ["SBER"], "LAST", new Map(), new Map()), iss);
  assert.equal(mergeQuoteRows([], ["SBER"], "LAST", tbank, alor)[0].LAST, 101);
});

test("Alor fallback keeps the timestamp of the trade rather than the time of the request", async () => {
  const {alorTradeTime} = await import("../lib/moex/quote-priority.ts");
  const stamp = Date.parse("2025-03-16T18:55:00+03:00");
  const time = alorTradeTime(stamp/1000);
  assert.equal(time, new Date(stamp).toISOString());
  assert.equal(alorTradeTime(stamp), time);
  assert.equal(alorTradeTime(null), undefined);
  const rows = mergeQuoteRows([], ["SBER"], "LAST", new Map(),
    new Map([["SBER",{last:123,time}]]));
  assert.equal(rows[0].UPDATETIME,"18:55:00");
  assert.equal(rows[0].LAST,123);
});

test("TOM uses a newer dated backup only when the primary is stale", async () => {
  const {TOM, preferAlorTom} = await import("../lib/moex/quote-priority.ts");
  assert.deepEqual(Object.values(TOM), ["USD000UTSTOM","EUR_RUB__TOM","CNYRUB_TOM"]);
  const now = Date.parse("2026-12-14T10:27:00Z");
  const old = {last:82.79,time:"2026-12-11T15:30:00Z"};
  const fresh = {last:83,time:"2026-12-14T10:26:00Z"};
  assert.equal(preferAlorTom(old,fresh,now),true);
  assert.equal(preferAlorTom(old,{last:83},now),false);
  assert.equal(preferAlorTom(old,old,now),false);
  assert.equal(preferAlorTom(fresh,{last:84,time:new Date(now).toISOString()},now),false);
});

test("report excludes undated, future, cached and old TOM prices", async () => {
  const {currentTomPrice} = await import("../lib/moex/quote-priority.ts");
  const now = Date.parse("2026-12-14T10:27:00Z");
  const q = {last:83,observedAt:"2026-12-14T10:26:00Z"};
  assert.equal(currentTomPrice(q,now),83);
  assert.equal(currentTomPrice({...q,cached:true},now),null);
  assert.equal(currentTomPrice({last:83},now),null);
  assert.equal(currentTomPrice({...q,observedAt:"2026-12-11T15:30:00Z"},now),null);
  assert.equal(currentTomPrice(q,now-120000),null);
});

test("MOEX TOM uses same-day LAST and TIME, never substitutes MARKETPRICE or publication time", async () => {
  const {readMoexTom, currentTomPrice} = await import("../lib/moex/quote-priority.ts");
  const day = "2026-12-14";
  const now = Date.parse(day+"T14:08:00+03:00");
  const row = {SECID:"USD000UTSTOM",BOARDID:"CETS",LAST:83.93,NUMTRADES:49,TIME:"13:25:05",
    UPDATETIME:"13:52:36",SYSTIME:"2026-12-14 14:07:36",MARKETPRICE:82.7937};
  const trade = readMoexTom(row,day,now);
  assert.deepEqual(trade,{last:83.93,time:"2026-12-14T10:25:05.000Z",noTrades:false});
  const quote = {last:83.93,observedAt:trade.time,moexDelayed:true};
  assert.equal(currentTomPrice(quote,now),83.93);
  assert.equal(currentTomPrice(quote,now+86400000),null);
  assert.equal(readMoexTom({...row,BOARDID:"CNGD"},day,now),undefined);
  assert.equal(readMoexTom(row,"2026-12-15",now+86400000),undefined);
  assert.deepEqual(readMoexTom({...row,SECID:"EUR_RUB__TOM",NUMTRADES:0,LAST:null,MARKETPRICE:89.8726},day,now),{noTrades:true});
});

test("TOM retains the latest same-day observation through gaps between trades", async () => {
  const {chooseTom,currentTomPrice} = await import("../lib/moex/quote-priority.ts");
  const day = "2026-12-14";
  const now = Date.parse(day+"T15:19:00+03:00");
  const old = {source:"broker",time:"2026-12-11T15:30:00Z",last:82.79};
  const bar = {source:"candle",time:day+"T14:50:00+03:00",last:83.9};
  const trade = {source:"ISS",time:day+"T14:56:17+03:00",last:83.9,delayed:true};
  assert.equal(chooseTom([old,bar,trade],day,now),trade);
  assert.equal(chooseTom([old,bar],day,now),bar);
  assert.equal(chooseTom([old],day,now),undefined);
  assert.equal(currentTomPrice({last:bar.last,observedAt:bar.time},now),83.9);
  assert.equal(currentTomPrice({last:bar.last,observedAt:bar.time},now+86400000),null);
});

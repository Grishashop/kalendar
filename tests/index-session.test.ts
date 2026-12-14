import test from "node:test";
import assert from "node:assert/strict";
import type { MarketResponse } from "../app/api/market/route";
import { preferIndexCandle } from "../lib/moex/calendar.ts";
import { restoreMissing } from "../lib/moex/snapshot.ts";

function snapshot(day: string, imoex: number[], rtsi: number[]): MarketResponse {
  return { calendarDay: day, indices: [], stocks: [], commodities: [], currencies: [],
    sectorStocks: [], topStocksByVolume: [], topFuturesByVolume: [], sparklines: {imoex,rtsi},
    cbrDate: null, moexTime: null, alorUsed: false };
}

test("after midnight each index switches sessions only when its new line is ready", () => {
  const yesterday = snapshot("2026-11-25", [100,102], [50,51]);
  const today = snapshot("2026-11-26", [103], [51,52]);
  restoreMissing(today, yesterday);
  assert.deepEqual(today.sparklines, {imoex:[100,102],rtsi:[51,52]});
  assert.equal(today.sparkDays?.imoex, "2026-11-25");
});

test("an index summary without a quote timestamp cannot replace the current session candle", () => {
  const candle = "2026-11-27T06:50:00.000Z";
  assert.equal(preferIndexCandle(candle), true);
  assert.equal(preferIndexCandle(candle, "2026-11-26T20:49:59.000Z"), true);
  assert.equal(preferIndexCandle(candle, "2026-11-27T06:58:00.000Z"), false);
  assert.equal(preferIndexCandle(candle, candle), false);
  assert.equal(preferIndexCandle(undefined), false);
});

test("Monday never inherits Sunday's percentage or expired commodity from the snapshot", () => {
  const old = snapshot("2026-12-13",[],[]);
  const fresh = snapshot("2026-12-14",[],[]);
  const quote = {secid:"SBER",name:"Сбербанк",last:100,changePct:3,closeDay:"2026-12-12",
    open:null,high:null,low:null,unit:"₽",receivedAt:new Date().toISOString(),observedAt:"2026-12-13T15:00:00Z"};
  old.stocks.push(quote);
  old.commodities.push({...quote,secid:"NG",expiry:"2026-11-30"});
  fresh.stocks.push({...quote,changePct:null,closeDay:undefined});
  restoreMissing(fresh,old);
  assert.equal(fresh.stocks[0].changePct,null);
  assert.equal(fresh.commodities.length,0);
});

test("CBR fallback preserves a dated TOM without losing the updated future or crossing midnight", () => {
  const day = "2026-12-14";
  const prev = snapshot(day,[],[]);
  prev.currencies = [{secid:"USD000UTSTOM",name:"USD",last:83.9,observedAt:day+"T14:56:17+03:00",
    changePct:null,open:null,high:null,low:null,unit:"₽"}];
  for (const date of [day,"2026-12-15"]) {
    const next = snapshot(date,[],[]);
    next.generatedAt = date+"T15:19:00+03:00";
    next.currencies = [{secid:"USD_CBR",name:"USD",last:82.79,changePct:0,open:null,high:null,low:null,unit:"₽",
      future:{secid:"SiZ6",shortName:"Si-12.26",last:84,changePct:0}}];
    restoreMissing(next,prev);
    const q = next.currencies[0];
    assert.equal(q.future?.last,84);
    if (date === day) {
      assert.equal(q.savedTom,true);
      assert.equal(q.cbr?.value,82.79);
      assert.equal(q.last,83.9);
    } else assert.equal(q.secid,"USD_CBR");
  }
});

test("older or missing TOM cannot displace today's more recent trade", () => {
  const day = "2026-12-14";
  const prev = snapshot(day,[],[]);
  const quote = {secid:"USD000UTSTOM",name:"USD",last:83.9,observedAt:day+"T14:56:17+03:00",
    changePct:null,open:null,high:null,low:null,unit:"₽"};
  prev.currencies = [quote];
  for (const missing of [true,false]) {
    const next = snapshot(day,[],[]);
    next.generatedAt = day+"T15:19:00+03:00";
    if (!missing) next.currencies = [{...quote,last:83.8,observedAt:day+"T14:40:00+03:00"}];
    restoreMissing(next,prev);
    assert.equal(next.currencies[0].last,83.9);
    assert.equal(next.currencies[0].savedTom,true);
  }
});

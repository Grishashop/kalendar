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

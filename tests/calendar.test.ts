import test from "node:test";
import assert from "node:assert/strict";
import { previousMoscowDay, lastCandleBefore } from "../lib/moex/calendar.ts";

test("midnight Moscow uses exactly the preceding calendar day", () => {
  const { start, end, day } = previousMoscowDay("2026-01-01");
  assert.equal(day, "2025-12-31");
  assert.equal(new Date(end).toISOString(), "2025-12-31T21:00:00.000Z");
  assert.equal(lastCandleBefore([{time:end,close:130}, {time:end-1,close:110},
    {time:start,close:100}, {time:start-1,close:90}], end)?.close, 110);
  assert.equal(lastCandleBefore([{time:end,close:90}], end), null);
});

test("a weekend without trades uses the last Friday candle", () => {
  const monday = previousMoscowDay("2026-11-23");
  const friday = {time:Date.parse("2026-11-20T23:50:00+03:00"), close:99};
  assert.equal(lastCandleBefore([friday], monday.end)?.close, 99);
});


test("uses a weekend session when it is more recent than Friday", () => {
  const { end } = previousMoscowDay("2026-11-23");
  assert.equal(lastCandleBefore([
    {time: end - 3 * 86400000, close: 90},
    {time: end - 12 * 3600000, close: 100},
    {time: end + 3600000, close: 120},
  ], end)?.close, 100);
});

test("overnight a stock retains its last session until the first new trade", async () => {
  const {quoteSessionDay} = await import("../lib/moex/calendar.ts");
  const session = quoteSessionDay(Date.parse("2026-11-25T23:49:59+03:00"))!;
  const candles = [
    {time: Date.parse("2026-11-24T23:00:00+03:00"), close:100},
    {time: Date.parse("2026-11-25T23:00:00+03:00"), close:104},
  ];
  assert.equal(lastCandleBefore(candles,previousMoscowDay(session).end)?.close,100);
  const next = quoteSessionDay(Date.parse("2026-11-26T07:00:01+03:00"))!;
  assert.equal(lastCandleBefore(candles,previousMoscowDay(next).end)?.close,104);
});

import { calendarChange, activeContract } from "../lib/moex/calendar.ts";

test("Monday report uses Sunday, Saturday or Friday independently for each symbol", () => {
  const {end} = previousMoscowDay("2026-12-14");
  const candles = [11,12,13,14].map(day => ({
    time: Date.parse(`2026-12-${day}T18:00:00+03:00`), close: 87+day,
  }));
  for (const day of [13,12,11]) {
    const base = lastCandleBefore(candles.filter(c => c.time >= end || c.close <= 87+day), end)!;
    assert.deepEqual(calendarChange(102,base), {closeDay: '2026-12-'+day, changePct: (102-base.close)/base.close*100});
  }
  const sunday = candles[2];
  assert.equal(calendarChange(100,sunday,"2026-12-13T18:30:00+03:00").changePct,0);
  assert.equal(calendarChange(99,sunday,"2026-12-12T18:30:00+03:00").changePct,null);
  assert.equal(calendarChange(102).changePct,null);
});

test("front contract must have a known unexpired last trade date", () => {
  assert.equal(activeContract("2026-12-14","2026-12-14"),true);
  assert.equal(activeContract("2026-11-30","2026-12-14"),false);
  assert.equal(activeContract(undefined,"2026-12-14"),false);
});

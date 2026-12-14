import type { MarketResponse, Quote } from "../../app/api/market/route";

export function restoreMissing(fresh: MarketResponse, previous?: MarketResponse | null) {
  if (!previous) return fresh;
  for (const index of ["imoex", "rtsi"] as const) {
    const priorDay = previous.sparkDays?.[index] ?? previous.calendarDay;
    const freshDay = fresh.sparkDays?.[index] ?? fresh.calendarDay;
    if (priorDay && previous.sparklines[index].length >= 2 &&
      (fresh.sparklines[index].length < 2 || (freshDay && priorDay > freshDay))) {
      fresh.sparklines[index] = previous.sparklines[index];
      (fresh.sparkDays ??= {})[index] = priorDay;
    }
  }
  function combine<T extends Quote>(current: T[], old: T[], key = (q: T) => q.secid) {
    const result = current.filter(q => q.last !== null);
    // Повтор той же сделки при временно недоступной истории свечей.
    for (const q of result) {
      if (q.changePct !== null || !q.observedAt) continue;
      const prior = old.find(row => row.secid === q.secid && row.observedAt === q.observedAt && row.last === q.last);
      if (prior && previous?.calendarDay === fresh.calendarDay) {
        q.changePct = prior.changePct;
        q.closeDay = prior.closeDay;
      }
    }
    const keys = new Set(result.map(key));
    for (const q of old) {
      if (keys.has(key(q)) || q.last === null || !q.receivedAt ||
          Date.now() - Date.parse(q.receivedAt) > 7 * 86400000) continue;
      if (q.expiry && fresh.calendarDay && q.expiry < fresh.calendarDay) continue;
      const cached = {...q, cached: true};
      if (previous?.calendarDay !== fresh.calendarDay) {
        cached.changePct = null;
        cached.closeDay = undefined;
        cached.future = null;
        cached.cbr = null;
      }
      result.push(cached);
    }
    return result;
  }
  fresh.indices = combine(fresh.indices, previous.indices);
  fresh.stocks = combine(fresh.stocks, previous.stocks);
  // Строка ЦБ не заменяет биржевую сделку. При сбое сохраняем TOM
  // только за текущий день, отдельно обновляя курс ЦБ и фьючерс.
  if (fresh.calendarDay && fresh.calendarDay === previous.calendarDay) {
    for (const prior of previous.currencies) {
      if (!prior.secid.endsWith("TOM") || prior.cached || prior.last == null ||
          fresh.currencies.some(q=>q.secid.slice(0,3) === prior.secid.slice(0,3))) continue;
      const time = Date.parse(prior.observedAt ?? "");
      if (time <= Date.parse(fresh.generatedAt ?? "") &&
          new Date(time + 10800000).toISOString().slice(0,10) === fresh.calendarDay) {
        fresh.currencies.push({...prior, savedTom:true, cbr:null, future:null});
      }
    }
    fresh.currencies = fresh.currencies.map(q => {
      if (q.noTomTrades) return q;
      const old = previous.currencies.find(row => row.secid.endsWith("TOM") &&
        row.secid.slice(0,3) === q.secid.slice(0,3) && row.last != null && !row.cached);
      const time = Date.parse(old?.observedAt ?? "");
      const end = Date.parse(fresh.generatedAt ?? "");
      if (!old || !Number.isFinite(time) || !Number.isFinite(end) || time > end ||
          new Date(time + 10800000).toISOString().slice(0,10) !== fresh.calendarDay) return q;
      const official = q.secid.endsWith("_CBR");
      if (!official && !(time > Date.parse(q.observedAt ?? ""))) return q;
      const cbr = official && q.last != null ? {value:q.last,changePct:q.changePct} : q.cbr;
      return {...old,savedTom:true,cbr,future:q.future};
    });
  }
  fresh.currencies = combine(fresh.currencies, previous.currencies, q => q.secid.slice(0, 3));
  fresh.commodities = combine(fresh.commodities, previous.commodities, q => q.name);
  for (const group of previous.sectorStocks) {
    const current = fresh.sectorStocks.find(g => g.sector === group.sector);
    const quotes = combine(current?.quotes ?? [], group.quotes);
    if (current) current.quotes = quotes;
    else if (quotes.length) fresh.sectorStocks.push({sector: group.sector, quotes});
  }
  return fresh;
}

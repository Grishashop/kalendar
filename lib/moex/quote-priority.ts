export interface ProviderQuote {
  last: number;
  changePct?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  time?: string;
}

export function validPrice(quote: ProviderQuote | undefined): quote is ProviderQuote {
  return quote !== undefined && Number.isFinite(quote.last) && quote.last !== 0;
}

export function mergeQuoteRows(
  iss: Record<string, unknown>[],
  symbols: string[],
  priceField: "LAST" | "CURRENTVALUE",
  tbank: ReadonlyMap<string, ProviderQuote>,
  alor: ReadonlyMap<string, ProviderQuote>,
): Record<string, unknown>[] {
  const index = priceField === "CURRENTVALUE";
  const rows = new Map<string, Record<string, unknown>>();
  for (const row of iss) {
    const symbol = row.SECID;
    if (typeof symbol !== "string") continue;
    if (!rows.get(symbol)?.[priceField]) rows.set(symbol, row);
  }
  for (const symbol of symbols) {
    const primary = tbank.get(symbol);
    const quote = validPrice(primary) ? primary : alor.get(symbol);
    if (!validPrice(quote)) continue;
    const time = quote.time ? new Date(Date.parse(quote.time) + 10800000) : null;
    const msk = time && Number.isFinite(time.getTime()) ? time.toISOString() : null;
    rows.set(symbol, {
      ...rows.get(symbol),
      SECID: symbol,
      [priceField]: quote.last,
      [index ? "LASTCHANGEPRC" : "LASTTOPREVPRICE"]: quote.changePct ?? null,
      [index ? "OPENVALUE" : "OPEN"]: quote.open ?? null,
      HIGH: quote.high ?? null,
      LOW: quote.low ?? null,
      SETTLETOPREVSETTLEPRC: null,
      SYSTIME: msk?.slice(0, 19).replace("T", " ") ?? null,
      UPDATETIME: msk?.slice(11, 19) ?? null,
    });
  }
  return [...rows.values()];
}

export function alorTradeTime(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return;
  const ms = value < 1e12 ? value * 1000 : value;
  if (ms <= Date.now() + 60000) return new Date(ms).toISOString();
}

export const TOM = {USD: "USD000UTSTOM", EUR: "EUR_RUB__TOM", CNY: "CNYRUB_TOM"} as const;

export function staleTom(quote: ProviderQuote | undefined, now: number) {
  const time = Date.parse(quote?.time ?? "");
  return !Number.isFinite(time) || now - time > 15 * 60_000;
}

// Сохраняем приоритет Т-Инвестиций, если у Алора нет подтверждённой более свежей цены.
export function preferAlorTom(primary: ProviderQuote, backup: ProviderQuote | undefined, now: number) {
  if (!staleTom(primary, now) || !validPrice(backup)) return false;
  const time = Date.parse(backup.time ?? "");
  const previous = Date.parse(primary.time ?? "");
  return Number.isFinite(time) && time <= now && (!Number.isFinite(previous) || time > previous);
}

// Не выдаём архивную цену за актуальный курс в отчёте.
export function currentTomPrice(
  quote: {last: number | null; observedAt?: string; cached?: boolean; moexDelayed?: boolean} | undefined,
  now: number,
): number | null {
  if (!quote?.last || quote.cached || !Number.isFinite(now)) return null;
  const time = Date.parse(quote.observedAt ?? "");
  if (!Number.isFinite(time) || time > now) return null;
  const moscowDay = (ms: number) => new Date(ms + 10800000).toISOString().slice(0,10);
  if (moscowDay(time) !== moscowDay(now)) return null;
  return quote.last;
}

// SYSTIME датирует публикацию, TIME — последнюю сделку. На CETS берём
// календарную дату из московского времени публикации, а не TRADEDATE.
export function readMoexTom(row: Record<string, unknown> | undefined, day: string, now: number) {
  if (!row || row.BOARDID !== "CETS" || !Object.values(TOM).some(id=>id===row.SECID)) return;
  const published = String(row.SYSTIME);
  if (!published.startsWith(day+" ") || !/^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d$/.test(published)) return;
  const publication = Date.parse(published.replace(" ","T")+"+03:00");
  if (!Number.isFinite(publication) || publication > now) return;
  if (row.NUMTRADES === 0 && row.LAST == null) return {noTrades:true} as const;
  if (typeof row.NUMTRADES !== "number" || row.NUMTRADES < 1 ||
      typeof row.LAST !== "number" || !Number.isFinite(row.LAST) || row.LAST <= 0 ||
      !/^\d\d:\d\d:\d\d$/.test(String(row.TIME))) return;
  const trade = Date.parse(day+"T"+row.TIME+"+03:00");
  if (!Number.isFinite(trade) || trade > publication) return;
  return {noTrades:false, last:row.LAST, time:new Date(trade).toISOString()} as const;
}

export type TomPrice = {last:number; time:string; source:string; delayed?:boolean};

// 15 минут — порог поиска резервного источника, а не срок действия
// последней сделки. После него сравниваем время всех доступных цен за день.
export function chooseTom(candidates: (TomPrice | undefined)[], day: string, now: number) {
  let latest: TomPrice | undefined;
  for (const q of candidates) {
    if (!q || !Number.isFinite(q.last) || q.last <= 0) continue;
    const time = Date.parse(q.time);
    if (!Number.isFinite(time) || time > now ||
        new Date(time + 10800000).toISOString().slice(0,10) !== day) continue;
    if (!q.delayed && !staleTom(q,now)) return q;
    if (!latest || time > Date.parse(latest.time)) latest = q;
  }
  return latest;
}

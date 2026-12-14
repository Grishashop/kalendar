"use client";

import { useEffect, useRef, useState } from "react";
import { TOM, currentTomPrice } from "@/lib/moex/quote-priority";
import { contractLabel } from "@/lib/moex/contract-label";
import { STOCK_TICKERS } from "@/lib/moex/blue-chips";
import { drawFlag, drawCommodity, drawMarketIllustration } from "./market-report-icons";
import type { MarketResponse, Quote, FutureInfo } from "@/app/api/market/route";

const ink = "#f4f7fd", muted = "#afc1d9", green = "#49e2b1", red = "#ff8988", amber = "#ffca76";
const number = (v?: number | null) => v == null ? "—" : v.toLocaleString("ru-RU", {minimumFractionDigits:2, maximumFractionDigits:4});
const date = (day?: string | null) => day ? day.slice(8,10)+"."+day.slice(5,7) : "—";
const msk = (time?: string) => {
  const ms = Date.parse(time ?? "");
  return Number.isFinite(ms) ? new Date(ms + 10800000).toISOString() : "";
};
const pct = (v?: number | null) => v == null ? "—" :
  (v > 0 ? "+" : v < 0 ? "−" : "") + (Math.abs(v) < 0.01 && v !== 0 ? "<0,01" :
    Math.abs(v).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}))+"%";
const color = (v?: number | null) => !v ? muted : v > 0 ? green : red;

function marketComment(data: MarketResponse) {
  const valid = <T extends Quote>(q: T): q is T & {changePct: number} =>
    !q.cached && q.last != null && q.changePct != null && !!q.closeDay;
  const indices = data.indices.filter(valid);
  const parts: string[] = [];
  if (indices.length) {
    parts.push(indices.map(q => (q.secid === "RTSI" ? "РТС" : q.name) +
      (q.changePct === 0 ? " без изменений" :
        (q.changePct > 0 ? " вырос на " : " снизился на ") + pct(Math.abs(q.changePct)).slice(1))
    ).join(", ") + ".");
  }
  const stocks = data.stocks.filter(valid).sort((a,b) => b.changePct - a.changePct);
  const first = stocks[0], last = stocks.at(-1);
  if (first && last) {
    const leaders = [
      first.changePct > 0 && "лидер роста — " + first.name + " (" + pct(first.changePct) + ")",
      last.changePct < 0 && "лидер снижения — " + last.name + " (" + pct(last.changePct) + ")",
    ].filter(Boolean);
    parts.push(leaders.length ? "Среди голубых фишек " + leaders.join(", ") + "." :
      "Цены голубых фишек с доступными данными не изменились.");
  }
  const commodities = data.commodities.filter(valid)
    .filter(q => q.name === "Brent" || q.name === "Золото")
    .map(q => q.name + " (" + pct(q.changePct) + ")");
  if (commodities.length) parts.push("Фьючерсы — " + commodities.join(", ") + ".");
  return parts.join(" ") || "Недостаточно данных для оценки динамики рынка. Проверьте котировки перед отправкой.";
}

function draw(canvas: HTMLCanvasElement, data: MarketResponse, logos: Map<string,HTMLImageElement>, note: string, demo:boolean, tablesOnly = false) {
  const now = data.generatedAt ?? data.stocks[0]?.receivedAt;
  const day = data.calendarDay;
  const stocks = data.stocks.filter(q=>STOCK_TICKERS.includes(q.secid)).sort((a,b)=>(b.changePct ?? -Infinity)-(a.changePct ?? -Infinity));
  const usable = stocks.filter(q=>!q.cached && q.changePct != null);
  const up = usable.filter(q=>q.changePct! > 0).length;
  const down = usable.filter(q=>q.changePct! < 0).length;
  const flat = usable.length-up-down;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "20px Arial";
  const lines: string[] = [];
  for (const word of note.trim().split(/\s+/).filter(Boolean)) {
    const next = [lines.at(-1), word].filter(Boolean).join(" ");
    if (!lines.length || ctx.measureText(next).width > 808) lines.push(word);
    else lines[lines.length-1] = next;
  }
  const marketsTop = 239;
  const marketRow = (i: number) => marketsTop + 112 + i * 55;
  const stocksTop = marketRow(2) + 24;
  const rows = Math.ceil(stocks.length / 2);
  const commentTop = stocksTop + 130 + rows * 45;
  const commentHeight = lines.length ? 60 + lines.length * 28 : 0;
  const footerTop = commentTop + commentHeight;
  const compared = [...stocks,...data.indices,...data.commodities,
    ...[...data.indices,...data.currencies].flatMap(q=>q.future ? [q.future] : [])];
  const dates = [...new Set(compared.filter(q=>q.changePct!=null && q.closeDay).map(q=>q.closeDay!))];
  const basis = dates.length === 1 ? "К закрытию "+date(dates[0]) :
    dates.length === 2 ? "К закрытию "+date(dates[0])+"   ·   * к закрытию "+date(dates[1]) :
    "К последнему закрытию до 00:00 МСК";
  const delayed = data.currencies.some(q=>q.moexDelayed || q.noTomTrades);
  const showWarning = delayed || [...compared,...data.currencies.filter(q=>!q.secid.endsWith("_CBR"))].some(isStale);
  const height = tablesOnly ? commentTop : footerTop + 72 + (showWarning ? 23 : 0);
  canvas.width = 1800;
  canvas.height = height * 2;
  ctx.scale(2,2);
  function box(x:number,y:number,w:number,h:number,fill:string,r=0) {
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }
  function text(value:string,x:number,y:number,size=18,fill=ink,bold=false,right=false,width=840) {
    ctx.font=(bold?"bold ":"")+size+"px Arial";
    ctx.fillStyle=fill;
    ctx.textAlign=right?"right":"left";
    ctx.fillText(value,x,y,width);
  }
  function contract(name:string | undefined,x:number,y:number,width:number,size:number,right=false) {
    ctx.font = size+"px Arial";
    const label = name ? contractLabel(name) : "—";
    // Не сжимаем буквы через fillText(maxWidth) даже для незнакомого кода.
    const short = ctx.measureText(label).width <= width ? label : "Фьючерс";
    text(short,x,y,size,muted,false,right);
  }
  const rule = (y:number)=>box(30,y,840,1,"#283a50");
  function delta(q:Quote | FutureInfo | undefined,x:number,y:number,size=21,width=122) {
    const marker = !tablesOnly && dates.length===2 && q?.changePct != null && q.closeDay===dates[1] ? "*" : "";
    text(pct(q?.changePct)+marker,x,y,size,color(q?.changePct),true,true,width);
  }
  function isStale(q?:Quote | FutureInfo) {
    return !q || !msk(q.observedAt).startsWith(day ?? "") ||
      ("cached" in q && q.cached) || Date.parse(now ?? "")-Date.parse(q.observedAt ?? "") > 900000;
  }
  function priceColor(q?:Quote | FutureInfo) {
    return q?.last != null && isStale(q) ? amber : ink;
  }
  box(0,0,900,height,"#0b1422");
  text(demo?"Российский рынок  ·  ДЕМО":"Российский рынок",30,51,demo?29:34,ink,true);
  text(date(day)+"."+day?.slice(0,4)+"   ·   Сформировано "+(msk(now).slice(11,16)||"—")+" МСК",870,47,18,muted,false,true);
  ["IMOEX","RTSI"].forEach((id,i)=>{
    const x = 30+i*428;
    const q = data.indices.find(row=>row.secid===id);
    const f = q?.future ?? undefined;
    box(x,75,412,147,"#122137",14);
    text(i?"Индекс РТС":"Индекс МосБиржи",x+17,105,20,ink,true);
    const key = i ? "rtsi" : "imoex";
    const series = data.sparklines[key];
    if (series.length > 1 && data.sparkDays?.[key] === day) {
      const low = Math.min(...series);
      const range = Math.max(...series)-low;
      ctx.beginPath();
      series.forEach((v,j)=>ctx.lineTo(x+221+171*j/(series.length-1),range ? 108-(v-low)*23/range : 97));
      ctx.strokeStyle="#86bffc";
      ctx.lineWidth=2;
      ctx.stroke();
    }
    text(number(q?.last),x+17,146,34,priceColor(q),true,false,205);
    delta(q,x+392,145,25);
    box(x+17,178,375,1,"#304159");
    if (f?.last && q?.last && !isStale(f) && !isStale(q)) text("Базис "+pct((f.last/q.last-1)*100),x+392,171,16,muted,false,true);
    contract(f?.shortName,x+17,204,108,18);
    text(number(f?.last),x+246,204,19,priceColor(f),false,true,120);
    delta(f,x+392,204,18);
  });
  // Две половины общей таблицы с одинаковой высотой строк.
  box(30,marketsTop-1,840,1.5,"#40546e");
  drawMarketIllustration(ctx,"fx",30,marketsTop+10);
  drawMarketIllustration(ctx,"commodities",466,marketsTop+10);
  text("Валюты, ₽",84,marketsTop+37,23,ink,true);
  text("Сырьё",520,marketsTop+37,23,ink,true);
  const heading = marketsTop+68;
  text("Валюта",30,heading,16,muted);
  text("ЦБ "+date(data.cbrDate),196,heading,16,muted,false,true);
  text("TOM",271,heading,16,muted,false,true);
  text("Фьючерс",352,heading,16,muted,false,true);
  text("Изм., %",434,heading,16,muted,false,true);
  text("Фьючерс",466,heading,16,muted);
  text("Цена",751,heading,16,muted,false,true);
  text("Изменение",870,heading,16,muted,false,true);
  box(450,marketsTop,1,stocksTop-marketsTop,"#304159");
  rule(heading+11);
  for (const i of [0,1]) {
    const y = marketRow(i)+23;
    box(30,y,404,1,"#213349");
    box(466,y,404,1,"#213349");
  }
  (Object.keys(TOM) as (keyof typeof TOM)[]).forEach((code,i)=>{
    const tom = data.currencies.find(row=>row.secid===TOM[code]);
    const q = tom ?? data.currencies.find(row=>row.secid===code+"_CBR");
    const f = q?.future ?? undefined;
    const official = q?.secid.endsWith("_CBR");
    const y = marketRow(i);
    drawFlag(ctx,code,30,y-16);
    text(code,68,y,18,ink,true);
    text(number(!data.cbrDate || q?.cached ? null : official ? q?.last : q?.cbr?.value),196,y,17,muted,false,true,73);
    const rate = currentTomPrice(tom, Date.parse(now ?? ""));
    if (rate == null) {
      text(q?.noTomTrades ? "нет сделок" : "нет цены",271,y,14,amber,false,true,68);
    } else if (tom && (tom.moexDelayed || tom.savedTom || isStale(tom))) {
      text(number(rate),271,y-8,17,amber,false,true,68);
      text((tom.savedTom ? "кэш " : "") + msk(tom.observedAt).slice(11,16),271,y+11,14,amber,false,true,68);
    } else {
      text(number(rate),271,y,17,ink,false,true,68);
    }
    text(number(f?.last),352,y-8,18,priceColor(f),false,true,73);
    contract(f?.shortName,352,y+11,76,15,true);
    delta(f,434,y,18,75);
  });
  ["Brent","Золото","Природный газ"].forEach((name,i)=>{
    const q = data.commodities.find(row=>row.name===name);
    const y = marketRow(i);
    drawCommodity(ctx,name,466,y-20);
    text(name,505,y-8,18,ink,true,false,146);
    contract(q?.contract,505,y+11,146,16);
    text(number(q?.last),751,y-8,19,priceColor(q),false,true,94);
    text(q?.unit??"",751,y+11,15,muted,false,true);
    delta(q,870,y,19,108);
  });
  const total = STOCK_TICKERS.length;
  drawMarketIllustration(ctx,"chips",30,stocksTop+12);
  text("Голубые фишки",84,stocksTop+40,23,ink,true);
  text(usable.length ? "Рост "+up+"   ·   Без изменений "+flat+"   ·   Снижение "+down+"   ·   Учтено "+usable.length+"/"+total : "Нет подтверждённых изменений",870,stocksTop+39,18,muted,false,true);
  let left = 30;
  for (const [count,fill] of [[up,green],[flat,muted],[down,red],[total-usable.length,"#394a62"]] as const) {
    const width = 840 * count / total;
    if (count>0) box(left,stocksTop+56,width,7,fill,3);
    left+=width;
  }

  // Сортировка сверху вниз, затем продолжение в правой колонке.
  for (let col = 0; col < 2; col++) {
    const x = 30 + col * 436;
    text("Компания",x,stocksTop+96,16,muted);
    text("Цена, ₽",x+285,stocksTop+96,16,muted,false,true);
    text("Изменение",x+404,stocksTop+96,16,muted,false,true);
    box(x,stocksTop+108,404,1,"#283a50");
    stocks.slice(col*rows,(col+1)*rows).forEach((q,i)=>{
      const y = stocksTop+138+45*i;
      const logo = logos.get(q.secid);
      if (logo) {
        ctx.save();
        box(x,y-20,26,26,"white",7);
        ctx.clip();
        ctx.drawImage(logo,x,y-20,26,26);
        ctx.restore();
      }
      text(q.name,x+36,y,19,ink,true,false,142);
      text(number(q.last),x+285,y,19,priceColor(q),false,true,99);
      delta(q,x+404,y,19,108);
      box(x,y+15,404,1,"#283a50");
    });
  }
  if (tablesOnly) return;
  if (commentHeight) {
    box(30,commentTop,840,commentHeight,"#152a42",10);
    box(30,commentTop,5,commentHeight,"#83bdff",2);
    text("Комментарий к рынку",50,commentTop+34,21,"#a6d2ff",true);
    lines.forEach((v,i)=>text(v,50,commentTop+66+i*28,20,ink,false,false,800));
  } else {
    rule(footerTop);
  }
  text(basis+"   ·   Учитываются торги в выходные. Базис — к индексу.",30,footerTop+26,16,muted);
  const sources = [...new Set([...data.indices,...stocks,...data.currencies,...data.commodities]
    .map(q=>q.source?.split(" · ")[0]).filter(Boolean))];
  if (data.cbrDate && !sources.includes("ЦБ")) sources.push("ЦБ");
  text(demo ? "ДЕМО  ·  Условные цены и даты закрытия для проверки макета" :
    "Источники  ·  "+sources.join(", "),30,height-20,16,muted);
  if (showWarning) text(delayed ? "TOM · MOEX с задержкой 15 мин. Под ценой указано время сделки или свечи, МСК." : "Жёлтым отмечены цены старше 15 минут, кэш или неизвестное время. Прочерк — нет данных.",30,footerTop+49,16,amber);
}

export function MarketReport({data,disabled,demo=false}:{data:MarketResponse;disabled:boolean;demo?:boolean}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [edited,setEdited] = useState<string | null>(null);
  const [editing,setEditing] = useState(false);
  const note = edited ?? marketComment(data);
  const [status,setStatus] = useState("");
  const [logos,setLogos] = useState(new Map<string, HTMLImageElement>());
  useEffect(()=>{
    let active=true;
    const images = new Map<string,HTMLImageElement>();
    Promise.all(data.stocks.map(async q=>{
      const image = new Image();
      image.src = "/logos/"+encodeURIComponent(q.secid)+".png";
      try { await image.decode(); images.set(q.secid,image); } catch { /* тикер остаётся */ }
    })).then(()=>{if(active)setLogos(images);});
    return ()=>{active=false;};
  },[data]);
  useEffect(()=>{
    draw(canvas.current!,data,logos,note,demo);
    setStatus("");
  },[data,logos,note,demo]);
  async function save(copy:boolean) {
    try {
      const output = copy ? document.createElement("canvas") : canvas.current!;
      if (copy) draw(output,data,logos,"",demo,true);
      const png = new Promise<Blob>((resolve,reject)=>output.toBlob(blob=>blob?resolve(blob):reject(),"image/png"));
      if (copy) {
        await navigator.clipboard.write([new ClipboardItem({"image/png":png})]);
        setStatus("Скопировано без комментария и сносок.");
      } else {
        const a = document.createElement("a");
        a.href=URL.createObjectURL(await png);
        a.download=(demo?"ДЕМО-":"Рынок-")+data.calendarDay+"-"+msk(data.generatedAt).slice(11,16).replace(":","")+".png";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      }
    } catch {setStatus(copy?"Буфер обмена недоступен. Скачайте PNG.":"Не удалось создать PNG.");}
  }
  return <section className="mx-auto max-w-[900px]">
    {!demo && !data.stocks.some(q => q.changePct != null && !q.cached) &&
      <p className="mb-3 text-amber-300">Нет подтверждённых изменений акций. Проверьте время цен перед отправкой.</p>}
    {demo && <p className="mb-3 text-amber-300">Демо с условными данными. Нажмите «Обновить» для запроса котировок.</p>}
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm print:hidden">
      <button className="mr-auto rounded-lg border border-slate-600 px-4 py-2" aria-expanded={editing}
        onClick={()=>setEditing(!editing)}>{editing ? "Готово" : "Изменить комментарий"}</button>
      <button title="Без комментария и сносок" disabled={disabled} onClick={()=>save(true)} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold disabled:opacity-50">Копировать отчёт</button>
      <button title="Полный отчёт с комментарием и сносками" disabled={disabled} onClick={()=>save(false)} className="rounded-lg bg-slate-700 px-4 py-2 disabled:opacity-50">Скачать PNG</button>
      <span role="status">{status}</span>
    </div>
    {editing && <div className="mb-3 print:hidden">
      <textarea className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3" rows={4}
        aria-label="Комментарий к рынку" maxLength={700} value={note} onChange={e=>setEdited(e.target.value)}/>
      <button className="text-sm text-sky-300" onClick={()=>setEdited(null)}>Вернуть автоматический комментарий</button>
    </div>}
    <canvas ref={canvas} aria-label="Обзор российского рынка" className="w-full rounded-xl border border-slate-700"/>
  </section>;
}

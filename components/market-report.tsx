"use client";

import { useEffect, useRef, useState } from "react";
import { drawFlag, drawCommodity } from "./market-report-icons";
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

function draw(canvas: HTMLCanvasElement, data: MarketResponse, logos: Map<string,HTMLImageElement>, note: string, demo:boolean) {
  const now = data.generatedAt ?? data.stocks[0]?.receivedAt;
  const day = data.calendarDay;
  const stocks = [...data.stocks].sort((a,b)=>(b.changePct ?? -Infinity)-(a.changePct ?? -Infinity));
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
  const currenciesTop = 222;
  const stocksTop = currenciesTop + 200;
  const commoditiesTop = stocksTop + 117 + stocks.length * 46;
  const commentTop = commoditiesTop + 205;
  const commentHeight = lines.length ? 60 + lines.length * 28 : 0;
  const footerTop = commentTop + commentHeight;
  const compared = [...stocks,...data.indices,...data.commodities,
    ...[...data.indices,...data.currencies].flatMap(q=>q.future ? [q.future] : [])];
  const dates = [...new Set(compared.filter(q=>q.changePct!=null && q.closeDay).map(q=>q.closeDay!))];
  const basis = dates.length === 1 ? "К закрытию "+date(dates[0]) :
    dates.length === 2 ? "К закрытию "+date(dates[0])+"   ·   * к закрытию "+date(dates[1]) :
    "К последнему закрытию до 00:00 МСК";
  const showWarning = [...compared,...data.currencies.filter(q=>!q.secid.endsWith("_CBR"))].some(isStale);
  const height = footerTop + 72 + (showWarning ? 23 : 0);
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
  const rule = (y:number)=>box(30,y,840,1,"#283a50");
  function delta(q:Quote | FutureInfo | undefined,x:number,y:number,size=21) {
    const marker = dates.length===2 && q?.changePct != null && q.closeDay===dates[1] ? "*" : "";
    text(pct(q?.changePct)+marker,x,y,size,color(q?.changePct),true,true,122);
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
  function headers(y:number, labels:string[], positions:number[]) {
    labels.forEach((label,i)=>text(label,positions[i],y,16,muted,false,i!==0));
    rule(y+12);
  }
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
    text(f?.shortName || "Фьючерс",x+17,204,17,muted,false,false,108);
    text(number(f?.last),x+246,204,19,priceColor(f),false,true,120);
    delta(f,x+392,204,18);
  });
  text("Валюты",30,currenciesTop+34,23,ink,true);
  headers(currenciesTop+66,["Рубли","ЦБ "+date(data.cbrDate),"Котировка","Контракт","Фьючерс","Изм. фьючерса"],[30,205,365,520,675,870]);
  ["USD","EUR","CNY"].forEach((code,i)=>{
    const q = data.currencies.find(row=>row.secid.startsWith(code));
    const f = q?.future ?? undefined;
    const official = q?.secid.endsWith("_CBR");
    const y=currenciesTop+108+i*40;
    drawFlag(ctx,code,30,y-17);
    text(code,71,y,19,ink,true);
    text(number(!data.cbrDate || q?.cached ? null : official ? q?.last : q?.cbr?.value),205,y,19,muted,false,true);
    text(official||q?.cached?"—":number(q?.last),365,y,19,official||q?.cached?muted:priceColor(q),false,true);
    text(f?.shortName||"—",520,y,17,muted,false,true,114);
    text(number(f?.last),675,y,19,priceColor(f),false,true);
    delta(f,870,y,19);
  });
  text("Голубые фишки",30,stocksTop+40,24,ink,true);
  text(usable.length ? up+" растут   ·   "+flat+" без изменений   ·   "+down+" падают   ·   учтено "+usable.length+"/10" : "Нет подтверждённых изменений",870,stocksTop+39,18,muted,false,true);
  let left = 30;
  for (const [count,fill] of [[up,green],[flat,muted],[down,red],[10-usable.length,"#394a62"]] as const) {
    if (count>0) box(left,stocksTop+56,count*84,7,fill,3);
    left+=count*84;
  }
  headers(stocksTop+96,["Компания","Цена, ₽","Изменение"],[30,607,870]);
  stocks.forEach((q,i)=>{
    const y = stocksTop+144+46*i;
    const logo = logos.get(q.secid);
    if (logo) {
      ctx.save();
      box(30,y-22,28,28,"white",7);
      ctx.clip();
      ctx.drawImage(logo,30,y-22,28,28);
      ctx.restore();
    }
    text(q.name,71,y,21,ink,true,false,225);
    text(q.secid,325,y,17,muted);
    text(number(q.last),607,y,21,priceColor(q),false,true,176);
    delta(q,870,y);
    rule(y+14);
  });
  text("Сырьё",30,commoditiesTop+35,23,ink,true);
  headers(commoditiesTop+66,["Фьючерс","Цена","Изменение"],[30,607,870]);
  ["Brent","Золото","Природный газ"].forEach((name,i)=>{
    const q = data.commodities.find(row=>row.name===name);
    const y=commoditiesTop+107+i*37;
    drawCommodity(ctx,name,30,y-21);
    text(name,71,y,19,ink,true);
    text(q?.contract||"—",290,y,17,muted,false,false,116);
    text(number(q?.last)+" "+(q?.unit??""),607,y,19,priceColor(q),false,true,185);
    delta(q,870,y,19);
  });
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
  if (showWarning) text("Жёлтым отмечены цены старше 15 минут, кэш или неизвестное время. Прочерк — нет данных.",30,footerTop+49,16,amber);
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
      const png = new Promise<Blob>((resolve,reject)=>canvas.current!.toBlob(blob=>blob?resolve(blob):reject(),"image/png"));
      if (copy) {
        await navigator.clipboard.write([new ClipboardItem({"image/png":png})]);
        setStatus("Скопировано. Вставьте в сообщение.");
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
      <button disabled={disabled} onClick={()=>save(true)} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold disabled:opacity-50">Копировать отчёт</button>
      <button disabled={disabled} onClick={()=>save(false)} className="rounded-lg bg-slate-700 px-4 py-2 disabled:opacity-50">Скачать PNG</button>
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

// Векторные значки рисуются сразу на холсте отчёта, включая экспорт в PNG.
export function drawFlag(ctx: CanvasRenderingContext2D, code: string, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(0, 0, 30, 20, 4);
  ctx.fillStyle = code === "USD" ? "#fff" : code === "EUR" ? "#1549b9" : "#ed3435";
  ctx.fill();
  ctx.clip();

  function star(cx: number, cy: number, radius: number, angle = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? radius * 0.4 : radius;
      const a = angle + i * Math.PI / 5;
      ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    ctx.fill();
  }

  if (code === "USD") {
    const stripe = 20 / 13;
    ctx.fillStyle = "#cf344a";
    for (let i = 0; i < 13; i += 2) ctx.fillRect(0, i * stripe, 30, stripe);
    ctx.fillStyle = "#243e83";
    ctx.fillRect(0, 0, 14, stripe * 7);
    ctx.fillStyle = "#fff";
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 6 - row % 2; col++) {
        star((col + 1 + row % 2 / 2) * 2, (row + 1) * stripe * 0.7, 0.64);
      }
    }
  } else if (code === "EUR") {
    ctx.fillStyle = "#ffda37";
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      star(15 + 6.6 * Math.cos(a), 10 + 6.6 * Math.sin(a), 1.24);
    }
  } else {
    ctx.fillStyle = "#ffe252";
    star(5.5, 5.5, 3.4);
    for (const [cx, cy] of [[11, 2], [13, 4.5], [13, 7.5], [11, 10]]) {
      star(cx, cy, 1.24, Math.atan2(5.5 - cy, 5.5 - cx));
    }
  }
  ctx.restore();
}

export function drawCommodity(ctx: CanvasRenderingContext2D, name: string, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  const gold = name === "Золото";
  const oil = name === "Brent";
  ctx.beginPath();
  ctx.roundRect(0, 0, 28, 28, 7);
  ctx.fillStyle = oil ? "#36283e" : gold ? "#392f1d" : "#123454";
  ctx.fill();

  function shape(path: string, fill: string | CanvasGradient) {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(path));
  }
  if (gold) {
    for (const [left, top] of [[9, 6], [3.5, 14.5], [14.5, 14.5]]) {
      ctx.save();
      ctx.translate(left, top);
      shape("M2 0H8L10 7H0Z", "#f7b429");
      shape("M2 0H8L7 2H1.5Z", "#fff2a1");
      shape("M8 0L10 7H8L7 2Z", "#d38514");
      ctx.restore();
    }
  } else {
    const gradient = ctx.createLinearGradient(10, 4, 17, 24);
    gradient.addColorStop(0, oil ? "#ffcc83" : "#87eaff");
    gradient.addColorStop(1, oil ? "#ff794c" : "#2782ff");
    if (oil) {
      shape("M14 3C12 7 6.5 12 6.5 16.5A7.5 7.5 0 0 0 21.5 16.5C21.5 12 16 7 14 3Z", gradient);
      shape("M10 14Q9 19 14 21Q8 21 10 14Z", "#fff3cf");
    } else {
      shape("M13 3C20 7 17 12 20 12L21 9C27 20 19 24 14 24C7 24 3 17 8 11L9 14C13 11 14 7 13 3Z", gradient);
      shape("M15 13C14 17 9 18 12 22Q14 24 17 22C20 19 16 16 15 13Z", "#d7faff");
    }
  }
  ctx.restore();
}

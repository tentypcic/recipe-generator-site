function screen(p) {
  return [v.x + p.x * v.s, v.y - p.y * v.s];
}
function draw() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const w = c.clientWidth,
    h = c.clientHeight,
    d = window.devicePixelRatio || 1;
  c.width = w * d;
  c.height = h * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  axisHits = [];
  if (!pins.length) {
    ctx.fillStyle = dark ? '#c8ddf2' : '#243e56';
    ctx.font = '600 16px system-ui';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Wczytaj piny', w / 2, h / 2 - 12);
    ctx.font = '13px system-ui';
    ctx.fillText('Wybierz pełną pulę DXF lub plik CSV.', w / 2, h / 2 + 14);
    ctx.restore();
    return;
  }
  if ($('grid').checked) drawGrid(w, h);
  for (const p of pins) {
    const [x, y] = screen(p);
    if (x < -25 || x > w + 25 || y < -25 || y > h + 25) continue;
    if (highlight && p[highlight.key] === highlight.n) {
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#ffda65';
      ctx.fill();
      ctx.strokeStyle = '#bf7500';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = p.on ? '#167454' : '#b2bdc8';
    ctx.fill();
    ctx.strokeStyle = p.on ? '#085339' : '#697d91';
    ctx.stroke();
    if (p.id === baseId) {
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.strokeStyle = '#1976d2';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    if (p.on) {
      ctx.fillStyle = 'white';
      ctx.font = '10px system-ui';
      ctx.fillText('✓', x - 4, y + 3);
    }
    if ($('labels').checked) {
      ctx.fillStyle = dark ? '#d5e7fb' : '#17324d';
      ctx.font = '12px system-ui';
      ctx.fillText(p.id, x + 8, y - 6);
    }
  }
}
function gridAxes() {
  const cols = new Map(),
    rows = new Map();
  for (const p of pins) {
    if (!cols.has(p.col)) cols.set(p.col, new Set());
    cols.get(p.col).add(p.x);
    if (!rows.has(p.row)) rows.set(p.row, new Set());
    rows.get(p.row).add(p.y);
  }
  return {
    cols,
    rows
  };
}
function drawGrid(w, h) {
  const {
    cols,
    rows
  } = gridAxes();
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = document.documentElement.dataset.theme === 'dark' ? '#3d5267' : '#dce5ed';
  ctx.setLineDash([3, 4]);
  for (const xs of cols.values()) for (const x of xs) {
    const px = v.x + x * v.s;
    if (px < 0 || px > w) continue;
    ctx.beginPath();
    ctx.moveTo(px, 28);
    ctx.lineTo(px, h);
    ctx.stroke();
  }
  for (const ys of rows.values()) for (const y of ys) {
    const py = v.y - y * v.s;
    if (py < 0 || py > h) continue;
    ctx.beginPath();
    ctx.moveTo(48, py);
    ctx.lineTo(w, py);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const dark = document.documentElement.dataset.theme === 'dark';
  ctx.fillStyle = dark ? '#203247' : 'rgba(239,245,250,.96)';
  ctx.fillRect(0, 0, w, 28);
  ctx.fillRect(0, 0, 48, h);
  ctx.fillStyle = dark ? '#c8ddf2' : '#34516b';
  ctx.font = '11px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Omit overlapping labels only; all grid lines remain visible. Zoom reveals labels.
  let end = -Infinity;
  const cx = [];
  for (const [n, xs] of cols) for (const x of xs) cx.push({
    n,
    pos: v.x + x * v.s
  });
  for (const a of cx.sort((a, b) => a.pos - b.pos)) {
    if (a.pos < 65 || a.pos > w - 12) continue;
    const label = 'K' + a.n,
      width = ctx.measureText(label).width;
    if (a.pos - width / 2 < end + 5) continue;
    if (highlight?.key === 'col' && highlight.n === a.n) {
      ctx.fillStyle = dark ? '#745115' : '#ffda65';
      ctx.fillRect(a.pos - width / 2 - 3, 2, width + 6, 24);
    }
    ctx.fillStyle = dark ? '#c8ddf2' : '#34516b';
    ctx.fillText(label, a.pos, 14);
    axisHits.push({
      key: 'col',
      n: a.n,
      x: a.pos - width / 2 - 4,
      y: 0,
      w: width + 8,
      h: 28
    });
    end = a.pos + width / 2;
  }
  end = -Infinity;
  const ry = [];
  for (const [n, ys] of rows) for (const y of ys) ry.push({
    n,
    pos: v.y - y * v.s
  });
  for (const a of ry.sort((a, b) => a.pos - b.pos)) {
    if (a.pos < 42 || a.pos > h - 10 || a.pos < end + 16) continue;
    if (highlight?.key === 'row' && highlight.n === a.n) {
      ctx.fillStyle = dark ? '#745115' : '#ffda65';
      ctx.fillRect(0, a.pos - 8, 48, 16);
    }
    ctx.fillStyle = dark ? '#c8ddf2' : '#34516b';
    ctx.fillText('W' + a.n, 24, a.pos);
    axisHits.push({
      key: 'row',
      n: a.n,
      x: 0,
      y: a.pos - 8,
      w: 48,
      h: 16
    });
    end = a.pos;
  }
  ctx.restore();
}
// Ukryta zakładka nie ma jeszcze wymiarów do dopasowania.
let fitPending = false, fittedPins = null;
function fit() {
  fitPending = c.clientWidth <= 70 || c.clientHeight <= 70;
  if (fitPending) return;
  if (!pins.length) return draw();
  let xmin = Infinity,
    xmax = -Infinity,
    ymin = Infinity,
    ymax = -Infinity;
  for (const p of pins) {
    xmin = Math.min(xmin, p.x);
    xmax = Math.max(xmax, p.x);
    ymin = Math.min(ymin, p.y);
    ymax = Math.max(ymax, p.y);
  }
  v.s = Math.min((c.clientWidth - 70) / (xmax - xmin || 1), (c.clientHeight - 70) / (ymax - ymin || 1));
  v.x = c.clientWidth / 2 - (xmin + xmax) / 2 * v.s;
  v.y = c.clientHeight / 2 + (ymin + ymax) / 2 * v.s;
  fittedPins = {...v};
  draw();
}
function axisHit(x, y) {
  return axisHits.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h);
}
function setHighlight(a) {
  highlight = a ? {
    key: a.key,
    n: a.n
  } : null;
  $('clearHighlight').disabled = !highlight;
  $('highlightInfo').textContent = highlight ? 'Podświetlenie: ' + (highlight.key === 'col' ? 'kolumna ' : 'wiersz ') + highlight.n + ' • ' + pins.filter(p => p[highlight.key] === highlight.n).length + ' pinów' : '';
  draw();
}
function hit(x, y) {
  let best = null,
    dist = 12;
  for (const p of pins) {
    const [px, py] = screen(p),
      d = Math.hypot(px - x, py - y);
    if (d < dist) {
      best = p;
      dist = d;
    }
  }
  return best;
}
function zoomPins(k, x = c.clientWidth / 2, y = c.clientHeight / 2) {
  if (!pins.length) return;
  v.x = x + (v.x - x) * k;
  v.y = y + (v.y - y) * k;
  v.s *= k;
  draw();
}

window.addEventListener('wj-theme-change', draw);

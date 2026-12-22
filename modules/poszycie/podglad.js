function drawMagnets() {
  if (!showMagnets || sheetMode !== 'points' || !markers.length) return;
  let c;
  try {
    c = cfg();
  } catch {
    return;
  }
  const size = Math.max(5, Math.min(20, 50 * cam.z / c.s));
  ctx.save();
  for (const m of markers) {
    const [x, y] = screen([base[0] + (m.x - c.x) / c.s, base[1] + (m.y - c.y) / c.s]);
    if (x < -size || y < -size || x > w + size || y > h + size) continue;
    ctx.fillStyle = m.blocked ? '#787781' : m.mask & 1 << active ? '#cb554c' : '#27884d';
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    ctx.strokeStyle = '#38464c';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - size / 2, y - size / 2, size, size);
  }
  ctx.restore();
}
function drawLabel(text, x, y, color, below = false) {
  if (x < 0 || x > w || y < 0 || y > h) return;
  ctx.save();
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  const width = ctx.measureText(text).width;
  const left = x + 10 + width <= w - 4 ? x + 10 : Math.max(4, x - 10 - width);
  const baseline = Math.max(19, Math.min(h - 6, below || y < 28 ? y + 22 : y - 10));
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#fff';
  ctx.strokeText(text, left, baseline);
  ctx.fillStyle = color;
  ctx.fillText(text, left, baseline);
  ctx.restore();
}
function drawCenters() {
  ctx.strokeStyle = ctx.fillStyle = '#155dc0';
  ctx.lineWidth = 2;
  for (const {slot} of summaries) {
    if (!correctedSlots.has(slot)) continue;
    const pair = correctionPair(layouts[active], slot);
    if (!pair) continue;
    const [x,y] = screen(pair.a.p.map((n,i) => (n + pair.b.p[i]) / 2));
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x, y + 6);
    ctx.stroke();
    drawLabel('X korekcji E' + slot, x, y, '#124c99', true);
  }
}
function drawCorrectionLines() {
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#9032b4';
  ctx.setLineDash([8, 4]);
  for (const seam of displayedCorrections) {
    if (!seam.line.length) continue;
    ctx.beginPath();
    ctx.moveTo(...screen(seam.line[0]));
    ctx.lineTo(...screen(seam.line[1]));
    ctx.stroke();
  }
  ctx.restore();
}
function screen(p) {
  return [(p[0] - cam.x) * cam.z + w / 2, (cam.y - p[1]) * cam.z + h / 2];
}
function world(x, y) {
  return [(x - w / 2) / cam.z + cam.x, cam.y - (y - h / 2) / cam.z];
}
function dot(p, color, r = 5) {
  const q = screen(p);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(...q, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
// Cache world-space geometry so zooming and panning never change the weld.
const weldPaths = new WeakMap();
function weldPreviewGeometry(entries, scale) {
  const source = entries.map(entry => entry.point);
  const key = source.map(point => point.p.join(',')).join(';');
  const cached = weldPaths.get(source[0]);
  if (cached?.key === key && cached.scale === scale && cached.features === D.features) return cached;

  const path = new Path2D();
  path.moveTo(...source[0].p);
  let segments;
  try {
    segments = tackPath(source, scale, D.features || []).segments;
  } catch {
    // Duplicate points can temporarily prevent arc detection while editing.
    segments = source.slice(1).map(point => ({b: point.p}));
  }
  for (const {a, b, arc} of segments) {
    if (!arc) {
      path.lineTo(...b);
      continue;
    }
    const angle = p => Math.atan2(p[1] - arc.y, p[0] - arc.x);
    path.arc(arc.x, arc.y, Math.hypot(a[0] - arc.x, a[1] - arc.y), angle(a), angle(b), arc.direction < 0);
  }
  const geometry = {key, scale, features: D.features, path, segments};
  weldPaths.set(source[0], geometry);
  return geometry;
}

function drawWeldPaths(groups) {
  const scale = num($('scale').value);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.z, -cam.z);
  ctx.translate(-cam.x, -cam.y);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const {entries, color, selected} of groups) {
    if (entries.length < 2) continue;
    ctx.strokeStyle = color;
    ctx.globalAlpha = selected ? .84 : .48;
    ctx.lineWidth = (selected ? 3.5 : 2) / cam.z;
    ctx.stroke(weldPreviewGeometry(entries, scale > 0 ? scale : 1).path);
  }
  ctx.restore();
}

function drawSheetPoints() {
  const welds = sheetMode === 'welds',
    robot = robotModes[sheetMode];
  const showCoords = $('labels').checked;
  function paint(point, index, color, labelColor, radius, ring = false) {
    dot(point.p, color, radius);
    const [x, y] = screen(point.p);
    if (ring) {
      ctx.beginPath();
      ctx.arc(x, y, radius + 2, 0, 2 * Math.PI);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    let label = 'P' + (index + 1);
    if (showCoords) {
      if (welds) label += ' [E' + (point.element || 1) + '/S' + (point.seam || 1) + ']';
      else if (!robot) label += ' [E' + correctionId(point) + ']';
      else label += ' [E' + (point.element ?? 1) + ']';
      try {
        const [cx, cy] = coords(point.p);
        label += '  ' + fmt(cx) + ' / ' + fmt(cy);
      } catch {}
    }
    drawLabel(label, x, y, labelColor);
  }
  if (!welds) {
    points.forEach((p, i) => {
      const corrected = !robot && correctedSlots.has(correctionId(p));
      paint(p, i, robot?.color || (corrected ? '#9032b4' : '#db3e54'), robot?.color || (corrected ? '#73258f' : '#951d36'), corrected ? 6 : 5);
    });
    return;
  }
  const element = Number($('wElement').value),
    seam = Number($('wSeam').value);
  const scope = $('seamOnly').checked ? 'seam' : hideOtherElements ? 'element' : 'all';
  const groups = [];
  let activeGroup;
  for (const [id, seams] of groupedWelds(points)) {
    if (id !== element && scope !== 'all') continue;
    for (const [number, entries] of seams) {
      if (id === element && number === seam) {
        activeGroup = {entries, color: '#a84500', label: '#883900', radius: 6, selected: true};
      } else if (scope !== 'seam') {
        groups.push(id === element
          ? {entries, color: '#195e9e', label: '#104c85', radius: 5}
          : {entries, color: '#89749e', label: '#756282', radius: 4});
      }
    }
  }
  if (activeGroup) groups.push(activeGroup);
  if ($('showWeldPaths').checked) drawWeldPaths(groups);
  for (const {entries, color, label, radius, selected} of groups) {
    for (const {point, index} of entries) paint(point, index - 1, color, label, radius, selected);
  }
}
// The imported geometry stays unchanged during pan and zoom.
let sheetPath;
function paintOutline(paths) {
  if (sheetPath?.source !== paths) {
    const shape = new Path2D();
    for (const line of paths) {
      shape.moveTo(...line[0]);
      for (let i = 1; i < line.length; i++) shape.lineTo(...line[i]);
    }
    sheetPath = {source: paths, shape};
  }
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.z, -cam.z);
  ctx.translate(-cam.x, -cam.y);
  ctx.strokeStyle = '#71818c';
  ctx.lineWidth = 1.5 / cam.z;
  ctx.stroke(sheetPath.shape);
  ctx.restore();
}
function draw() {
  ctx.clearRect(0, 0, w, h);
  if (!D.paths.length) {
    ctx.fillStyle = '#5c7183';
    ctx.font = '18px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('Wczytaj rysunek poszycia DXF', w / 2, h / 2 - 10);
    ctx.font = '13px system-ui';
    ctx.fillText(sheetMode === 'points' ? 'Wybierz element i dodaj punkty.' : 'Następnie dodaj punkty na rysunku.', w / 2, h / 2 + 18);
    ctx.textAlign = 'left';
    return;
  }
  paintOutline(D.paths);
  ctx.lineWidth = 1;
  ctx.font = '12px system-ui';
  if ($('featureShow').checked) {
    ctx.fillStyle = '#268b59';
    for (const f of characteristic) {
      const a = screen(f.p);
      if (a[0] < 0 || a[1] < 0 || a[0] > w || a[1] > h) continue;
      ctx.beginPath();
      if (f.type === 'center') {
        ctx.moveTo(a[0] - 3, a[1]);
        ctx.lineTo(a[0] + 3, a[1]);
        ctx.moveTo(a[0], a[1] - 3);
        ctx.lineTo(a[0], a[1] + 3);
        ctx.strokeStyle = '#268b59';
        ctx.stroke();
      } else {
        ctx.arc(...a, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  drawMagnets();
  drawCorrectionLines();
  dot(base, '#ef931b', 7);
  let q = screen(base);
  drawLabel('BAZA', q[0], q[1], '#814600', true);
  drawSheetPoints();
  if (segmentPick?.first) dot(segmentPick.first.p, '#175b9e', 8);
  drawCenters();
  const id = Number($('wElement').value);
  const marks = layouts[active].points.filter(p => (p.element ?? p.slot) === id);
  if (marks.length) {
    const xs = marks.map(pt => pt.p[0]), ys = marks.map(pt => pt.p[1]);
    const [cx,cy] = screen([(Math.min(...xs)+Math.max(...xs))/2, (Math.min(...ys)+Math.max(...ys))/2]);
    ctx.strokeStyle = '#195e9e';
    ctx.strokeRect(cx-5,cy-5,10,10);
    drawLabel('E' + id,cx,cy-19,'#195e9e');
  }
  if (hover) {
    dot(hover.p, hover.kind === 'brak' ? '#81919e' : '#097c85', 4);
    let a = screen(hover.p);
    ctx.strokeStyle = '#097c85';
    ctx.beginPath();
    ctx.moveTo(a[0] - 12, a[1]);
    ctx.lineTo(a[0] + 12, a[1]);
    ctx.moveTo(a[0], a[1] - 12);
    ctx.lineTo(a[0], a[1] + 12);
    ctx.stroke();
  }
}
// Ukryta zakładka nie ma jeszcze wymiarów do dopasowania.
// Only omit the two verified 100 mm reference lines when fitting the camera.
function sheetBounds(paths, bounds, origin) {
  if (!origin || paths.length < 3) return bounds;
  const [cx, cy] = origin;
  let horizontal = false, vertical = false;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const path of paths) {
    if (path.length === 2) {
      const [[a,b],[x,y]] = path;
      if (Math.abs((a+x)/2-cx) < .01 && Math.abs((b+y)/2-cy) < .01) {
        if (Math.abs(Math.abs(a-x)-100) < .01 && Math.abs(b-y) < .01) { horizontal = true; continue; }
        if (Math.abs(Math.abs(b-y)-100) < .01 && Math.abs(a-x) < .01) { vertical = true; continue; }
      }
    }
    for (const [x,y] of path) {
      box[0] = Math.min(box[0],x);
      box[1] = Math.min(box[1],y);
      box[2] = Math.max(box[2],x);
      box[3] = Math.max(box[3],y);
    }
  }
  return horizontal && vertical && Number.isFinite(box[0]) ? box : bounds;
}
let fitPending = false, fullDrawing = false, fittedCamera = null;
function fit(all = false) {
  fullDrawing = all;
  fitPending = w <= 90 || h <= 70;
  if (fitPending) return;
  if (!D.paths.length) {
    cam = {
      x: 0,
      y: 0,
      z: 1
    };
    draw();
    return;
  }
  const bounds = all ? D.bounds : sheetBounds(D.paths, D.bounds, D.defaultBase?.point || base);
  cam = {
    x: (bounds[0] + bounds[2]) / 2,
    y: (bounds[1] + bounds[3]) / 2,
    z: Math.min((w - 90) / Math.max(1, bounds[2] - bounds[0]), (h - 70) / Math.max(1, bounds[3] - bounds[1]))
  };
  fittedCamera = {...cam};
  draw();
}
function resize() {
  const r = canvas.getBoundingClientRect();
  w = r.width;
  h = r.height;
  canvas.width = w * devicePixelRatio;
  canvas.height = h * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  if (fitPending || (fittedCamera && cam.x === fittedCamera.x && cam.y === fittedCamera.y && cam.z === fittedCamera.z)) fit(fullDrawing);
  else draw();
}
function pos(e) {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

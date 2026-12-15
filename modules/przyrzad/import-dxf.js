function dxfNumber(value) {
  const n = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function parseDXFEntities(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/),
    entities = [];
  let section = '',
    current = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim()),
      value = lines[i + 1].trim();
    if (!Number.isFinite(code)) continue;
    if (code === 0) {
      if (value.toUpperCase() === 'SECTION') {
        current = {
          sectionMarker: true
        };
        continue;
      }
      if (current && current.sectionMarker && code !== 2) {
        current = null;
      }
      if (value.toUpperCase() === 'ENDSEC') {
        if (current && !current.sectionMarker && section === 'ENTITIES') entities.push(current);
        current = null;
        section = '';
        continue;
      }
      if (value.toUpperCase() === 'EOF') break;
      if (section === 'ENTITIES') {
        if (current && !current.sectionMarker) entities.push(current);
        current = {
          type: value.toUpperCase(),
          pairs: []
        };
      }
      continue;
    }
    if (current && current.sectionMarker && code === 2) {
      section = value.toUpperCase();
      current = null;
      continue;
    }
    if (section === 'ENTITIES' && current && !current.sectionMarker) current.pairs.push([code, value]);
  }
  if (current && section === 'ENTITIES' && !current.sectionMarker) entities.push(current);
  return entities;
}
function dxfPairs(entity, code) {
  return entity.pairs.filter(p => p[0] === code).map(p => dxfNumber(p[1])).filter(v => v !== null);
}
function dxfSquarePoints(entities, tolerance) {
  const q = v => Math.round(v / tolerance),
    edgeKey = (x1, y1, x2, y2) => {
      if (Math.abs(y2 - y1) <= tolerance) {
        const a = Math.min(x1, x2),
          b = Math.max(x1, x2);
        return `H:${q(a)}:${q(y1)}:${q(b)}:${q(y1)}`;
      }
      const a = Math.min(y1, y2),
        b = Math.max(y1, y2);
      return `V:${q(x1)}:${q(a)}:${q(x1)}:${q(b)}`;
    },
    edges = new Set(),
    horizontal = [];
  for (const entity of entities) {
    if (entity.type !== 'LINE') continue;
    const x = dxfPairs(entity, 10)[0],
      y = dxfPairs(entity, 20)[0],
      x2 = dxfPairs(entity, 11)[0],
      y2 = dxfPairs(entity, 21)[0];
    if ([x, y, x2, y2].some(v => v === undefined)) continue;
    const dx = x2 - x,
      dy = y2 - y;
    if (Math.abs(dy) <= tolerance && Math.abs(dx) > tolerance) {
      const left = Math.min(x, x2),
        right = Math.max(x, x2);
      edges.add(edgeKey(left, y, right, y));
      horizontal.push([left, right, y]);
    } else if (Math.abs(dx) <= tolerance && Math.abs(dy) > tolerance) edges.add(edgeKey(x, y, x2, y2));
  }
  const found = new Map();
  for (const [left, right, y] of horizontal) {
    const side = right - left;
    for (const otherY of [y + side, y - side]) {
      if (!edges.has(edgeKey(left, otherY, right, otherY)) || !edges.has(edgeKey(left, y, left, otherY)) || !edges.has(edgeKey(right, y, right, otherY))) continue;
      const cx = Number(((left + right) / 2).toFixed(6)),
        cy = Number(((y + otherY) / 2).toFixed(6)),
        key = `${q(cx)}:${q(cy)}:${q(side)}`;
      if (!found.has(key)) found.set(key, {
        x: cx,
        y: cy,
        source: 'SQUARE'
      });
    }
  }
  return [...found.values()];
}
function uniqueDxfPoints(points, tolerance) {
  const map = new Map();
  for (const p of points) {
    const key = `${Math.round(p.x / tolerance)}:${Math.round(p.y / tolerance)}`;
    if (!map.has(key)) map.set(key, {
      x: Number(p.x.toFixed(6)),
      y: Number(p.y.toFixed(6)),
      source: p.source
    });
  }
  return [...map.values()].sort((a, b) => b.x - a.x || a.y - b.y);
}
function extractDXF(text, tolerance) {
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('Tolerancja musi być większa od 0.');
  if (text.length > 15000000) throw new Error('Maksymalny rozmiar pliku DXF: 15 MB.');
  const entities = parseDXFEntities(text),
    points = uniqueDxfPoints(dxfSquarePoints(entities, tolerance), tolerance);
  if (!points.length) throw new Error('Nie znaleziono zamkniętych kwadratów w DXF.');
  return {
    points,
    entities: entities.length
  };
}
function dxfGridFromGeometry(result, tolerance, cross = null) {
  const points = result.points.filter(p => p.source === 'SQUARE');
  if (!points.length) throw new Error('DXF nie zawiera wykrytych zamkniętych kwadratów.');
  const rawX = [...new Set(points.map(p => p.x))].sort((a, b) => b - a),
    rawY = [...new Set(points.map(p => p.y))].sort((a, b) => b - a);
  if (rawX.length < 1 || rawX.length > 100 || rawY.length < 1 || rawY.length > 30) throw new Error(`DXF tworzy siatkę ${rawX.length} × ${rawY.length}; dozwolone jest maksymalnie 100 × 30.`);
  if (cross) {
    $('dxfStartX').value = (bazaDXF.x + rawX[0] - cross.x).toFixed(6);
    $('dxfStartY').value = (bazaDXF.y + rawY[0] - cross.y).toFixed(6);
  }
  const startX = parseNumber($('dxfStartX').value),
    startY = parseNumber($('dxfStartY').value),
    gapsX = rawX.slice(1).map((v, i) => Number(Math.abs(rawX[i] - v).toFixed(6))),
    gapsY = rawY.slice(1).map((v, i) => Number(Math.abs(rawY[i] - v).toFixed(6))),
    qx = v => Math.round(v / tolerance),
    xMap = new Map(rawX.map((v, i) => [qx(v), i])),
    yMap = new Map(rawY.map((v, i) => [qx(v), i])),
    active = new Set();
  for (const p of points) {
    const c = xMap.get(qx(p.x)),
      r = yMap.get(qx(p.y));
    if (c !== undefined && r !== undefined) active.add(`${c}:${r}`);
  }
  if (active.size !== points.length) throw new Error('Nie udało się jednoznacznie przypisać kwadratów do siatki. Zwiększ tolerancję DXF.');
  $('columns').value = rawX.length;
  $('rows').value = rawY.length;
  $('startX').value = String(startX);
  $('startY').value = String(startY);
  $('stepX').value = String(gapsX[0] ?? 10);
  $('stepY').value = String(gapsY[0] ?? 10);
  gapValues.X = gapsX.map(String);
  gapValues.Y = gapsY.map(String);
  $('modeX').value = 'custom';
  $('modeY').value = 'custom';
  renderGaps('X');
  renderGaps('Y');
  exclusionHistory.clear();
  excluded.clear();
  for (let c = 0; c < rawX.length; c++) for (let r = 0; r < rawY.length; r++) if (!active.has(`${c}:${r}`)) excluded.add(`${c}:${r}`);
  dxfState.grid = {
    rawX,
    rawY,
    active
  };
  update();
  $('dxfStatus').dataset.error = 'false';
  $('dxfStatus').textContent = `${dxfState.fileName}: utworzono siatkę ${rawX.length} × ${rawY.length}. Aktywne kwadraty: ${active.size}/${rawX.length * rawY.length}. Wykluczone: ${excluded.size}. Punkt [1,1] = X ${format(startX)}, Y ${format(startY)}. Możesz pobrać CSV.`;
}

function svgNode(tag, attrs) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
function comparisonMode(enabled) {
  comparing = enabled;
  document.querySelector('.matrix-panel').classList.toggle('comparing', enabled);
  $('comparison').hidden = !enabled;
  $('tabCompare').className = enabled ? 'primary' : '';
  $('tabCompare').setAttribute('aria-pressed', String(enabled));
}
function requestActivePins() {
  if (pinPort) pinPort.close();
  const {
    port1,
    port2
  } = new MessageChannel();
  pinPort = port1;
  port1.onmessage = event => {
    port1.close();
    if (pinPort !== port1) return;
    pinPort = null;
    const next = event.data;
    if (JSON.stringify(next) !== JSON.stringify(pinOverlay)) view = null;
    pinOverlay = next;
    renderComparison();
  };
  window.dispatchEvent(new CustomEvent('wj-request-pins', {
    detail: port2
  }));
}
function requestOutline() {
  if (comparing || editorMode === 'clamps') requestActivePins();
  $('export').disabled = true;
  outlinePending = true;
  const revision = ++drawingRevision;
  const channel = new MessageChannel();
  channel.port1.onmessage = event => {
    channel.port1.close();
    if (revision !== drawingRevision) return;
    const next = event.data;
    if (next.signature !== outline.signature) view = null;
    outline = next;
    outlinePending = false;
    if (next.correctionSlots) {
      recipes.forEach((lay, u) => {
        for (const side of ['A', 'B']) for (const [n, p] of Object.entries(lay.slotPoints[side])) {
          const slot = next.correctionSlots[u].find(s => s.number === Number(n));
          if (slot) p.x = slot.x;
        }
      });
    }
    render();
  };
  window.dispatchEvent(new CustomEvent('wj-request-outline', {
    detail: channel.port2
  }));
}
function sheetRegions(paths, colors) {
  const groups = new Map(),
    straightEdges = new Set();
  const endpoint = p => p.map(n => Math.round(n * 1e5)).join(',');
  paths.forEach((path, i) => {
    if (path.length === 2) {
      const edge = path.map(endpoint).sort().join('/');
      if (straightEdges.has(edge)) return;
      straightEdges.add(edge);
    }
    const color = /^#[0-9a-f]{6}$/i.test(colors[i]) ? colors[i] : '#3899d1';
    if (!groups.has(color)) groups.set(color, []);
    groups.get(color).push(path);
  });
  const regions = [];
  for (const [color, parts] of groups) {
    const ends = new Map(),
      used = new Set(),
      loops = [];
    // Odszukaj rzeczywiste cztery boki blachy również przy odgałęzieniach w narożnikach.
    const spans = new Map(),
      vertical = new Map();
    parts.forEach((path, i) => {
      if (path.length !== 2) return;
      const [a, b] = path,
        [x, y] = a.map(n => Math.round(n * 1e5)),
        [u, v] = b.map(n => Math.round(n * 1e5));
      if (x === u) vertical.set([x, Math.min(y, v), Math.max(y, v)].join(','), i);else if (y === v) {
        const span = [Math.min(x, u), Math.max(x, u)].join(',');
        if (!spans.has(span)) spans.set(span, []);
        spans.get(span).push({
          y,
          i
        });
      }
    });
    let perimeter = null;
    for (const [span, rows] of spans) {
      const [left, right] = span.split(',').map(Number);
      for (let j = 0; j < rows.length; j++) for (let h = j + 1; h < rows.length; h++) {
        const low = Math.min(rows[j].y, rows[h].y),
          high = Math.max(rows[j].y, rows[h].y);
        const l = vertical.get([left, low, high].join(',')),
          r = vertical.get([right, low, high].join(','));
        const area = (right - left) * (high - low);
        if (l === undefined || r === undefined || area <= (perimeter?.area ?? 0)) continue;
        perimeter = {
          area,
          edges: [rows[j].i, rows[h].i, l, r],
          loop: [[left, low], [right, low], [right, high], [left, high], [left, low]].map(p => p.map(v => v / 1e5))
        };
      }
    }
    if (perimeter) {
      loops.push(perimeter.loop);
      perimeter.edges.forEach(i => used.add(i));
    }
    parts.forEach((path, i) => {
      if (used.has(i)) return;
      for (const p of [path[0], path[path.length - 1]]) {
        const k = endpoint(p);
        if (!ends.has(k)) ends.set(k, []);
        ends.get(k).push(i);
      }
    });
    const open = [];
    const ordered = parts.map((_, i) => i).sort((a, b) => Number(isEnd(b)) - Number(isEnd(a)));
    function isEnd(i) {
      return [parts[i][0], parts[i].at(-1)].some(p => ends.get(endpoint(p))?.length === 1);
    }
    ordered.forEach(i => {
      let path = parts[i];
      if (ends.get(endpoint(path.at(-1)))?.length === 1) path = path.slice().reverse();
      if (used.has(i)) return;
      used.add(i);
      const start = endpoint(path[0]);
      let end = endpoint(path.at(-1));
      const chain = path.slice();
      while (end !== start) {
        const edges = ends.get(end);
        if (edges?.length !== 2) break;
        const next = edges.find(j => !used.has(j));
        if (next === undefined) break;
        used.add(next);
        const part = parts[next],
          forward = endpoint(part[0]) === end;
        for (let n = 1; n < part.length; n++) chain.push(part[forward ? n : part.length - 1 - n]);
        end = endpoint(chain.at(-1));
      }
      if (end === start && chain.length >= 4) loops.push(chain);else if (chain.length >= 3) open.push(chain);
    });
    // Wypust może kończyć się na prostej krawędzi zamkniętego arkusza.
    const boundaries = loops.slice();
    for (const chain of open) {
      const first = chain[0],
        last = chain.at(-1);
      const joins = boundaries.some(loop => loop.slice(1).some((b, i) => {
        const a = loop[i],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          length = Math.hypot(dx, dy);
        if (!length) return false;
        const onEdge = p => Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) <= 0.001 * length && (p[0] - a[0]) * (p[0] - b[0]) + (p[1] - a[1]) * (p[1] - b[1]) <= 0.001;
        return onEdge(first) && onEdge(last);
      }));
      if (joins) loops.push([...chain, first]);
    }
    if (loops.length) regions.push({
      color,
      loops
    });
  }
  // Paint large sheet regions first so smaller details stay visible.
  function largestLoop(region) {
    return region.loops.reduce((largest, loop) => {
      let twiceArea = 0;
      for (let i = 1; i < loop.length; i++) twiceArea += loop[i - 1][0] * loop[i][1] - loop[i][0] * loop[i - 1][1];
      return Math.max(largest, Math.abs(twiceArea));
    }, 0);
  }
  return regions.map(region => ({
    ...region,
    area: largestLoop(region)
  })).sort((a, b) => b.area - a.area);
}
function gridPitch(values) {
  const axis = [...new Set(values)].sort((a, b) => a - b);
  return axis.slice(1).reduce((m, v, i) => Math.min(m, v - axis[i]), Infinity);
}
function renderComparison() {
  if (!comparing && editorMode !== 'clamps') return;
  $('tabMagnets').className = '';
  $('tabMagnets').setAttribute('aria-pressed', 'false');
  $('outlineStatus').textContent = [outline.error || outline.name || 'Otwórz poszycie DXF w zakładce „Poszycie”.', points.size ? gridLabel : 'Ustaw siatkę w zakładce Przyrząd.', pinOverlay.error || (pinOverlay.pins.length ? 'Aktywne piny: ' + pinOverlay.pins.length : '')].filter(Boolean).join(' · ');
  if (previousGrid !== points) {
    view = null;
    previousGrid = points;
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  function bound([x, y]) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, -y);
    maxY = Math.max(maxY, -y);
  }
  const paths = [];
  for (const path of outline.paths) {
    paths.push(path.map((p, i) => {
      bound(p);
      return (i ? 'L' : 'M') + p[0] + ' ' + -p[1];
    }).join(' '));
  }
  for (const p of points.values()) bound(p);
  for (const pin of pinOverlay.pins) bound([pin.x, pin.y]);
  svg.replaceChildren();
  if (!Number.isFinite(minX)) {
    view = null;
    return;
  }
  const width = Math.max(1, maxX - minX),
    height = Math.max(1, maxY - minY);
  const regionPaths = sheetRegions(outline.paths, outline.colors || []);
  for (const {
    loops
  } of regionPaths) {
    const d = loops.map(loop => loop.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + -y).join(' ') + 'Z').join(' ');
    svg.append(svgNode('path', {
      d,
      fill: '#ae987c',
      'fill-rule': 'evenodd',
      'fill-opacity': 0.25
    }));
  }
  const columns = new Map(),
    rows = new Map();
  for (const [k, [x, y]] of points) {
    const [c, r] = k.split(',');
    columns.set(c, x);
    rows.set(r, -y);
  }
  let pitch = Math.min(gridPitch(columns.values()), gridPitch(rows.values()));
  if (!Number.isFinite(pitch)) pitch = Math.max(width, height) / 12;
  const size = pitch * 0.40;
  // All dimensions below are in drawing units so labels follow the same SVG transform as the sheet.
  const columnDigits = String(columns.size).length;
  const labelSize = Math.min(pitch * 0.85, gridPitch(columns.values()) / (0.72 * columnDigits + 0.30));
  const labelGap = size / 2 + 2.1 * labelSize;
  const labelTop = minY - labelGap,
    labelRight = maxX + labelGap;
  if (!view) {
    const margin = Math.max(size, labelSize) * 1.3;
    view = [minX - margin, labelTop - margin, width + labelGap + 2 * margin, height + labelGap + 2 * margin];
  }
  svg.setAttribute('viewBox', view.join(' '));
  const axisLabels = svgNode('g', {
    class: 'axis-labels',
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': labelSize
  });
  function drawAxes(axis, positions) {
    const group = svgNode('g', {
      'data-axis': axis
    });
    for (const [number, pos] of [...positions].sort((a, b) => a[1] - b[1])) {
      const d = axis === 'x' ? 'M' + pos + ' ' + (labelTop + labelSize * 0.8) + 'V' + maxY : 'M' + minX + ' ' + pos + 'H' + (labelRight - labelSize * 0.9);
      svg.append(svgNode('path', {
        d,
        fill: 'none',
        stroke: '#34475b',
        'stroke-opacity': 0.43,
        'stroke-width': 0.85,
        'vector-effect': 'non-scaling-stroke'
      }));
      const label = svgNode('text', axis === 'x' ? {
        x: pos,
        y: labelTop
      } : {
        x: labelRight,
        y: pos
      });
      label.textContent = number;
      group.append(label);
    }
    axisLabels.append(group);
  }
  drawAxes('x', columns);
  drawAxes('y', rows);
  svg.append(svgNode('path', {
    d: paths.join(' '),
    fill: 'none',
    stroke: '#36352f',
    'stroke-width': 2.1,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'vector-effect': 'non-scaling-stroke'
  }));
  const seams = outline.seams?.[+$('layout').value] ?? [];
  const overlay = svgNode('g', {
    'pointer-events': 'none',
    stroke: '#9032b4'
  });
  for (const seam of seams) {
    if (seam.line.length) {
      const [a, b] = seam.line;
      overlay.append(svgNode('line', {
        x1: a[0],
        y1: -a[1],
        x2: b[0],
        y2: -b[1],
        'stroke-width': 3,
        'stroke-dasharray': '8 4',
        'vector-effect': 'non-scaling-stroke'
      }));
    }
    for (const [x, y] of seam.marks) {
      overlay.append(svgNode('circle', {
        cx: x,
        cy: -y,
        r: size * 0.15,
        fill: '#9032b4',
        stroke: 'white',
        'stroke-width': 1,
        'vector-effect': 'non-scaling-stroke'
      }));
    }
  }
  svg.append(overlay);
  const layout = recipes[+$('layout').value];
  const owners = new Map();
  for (const side of ['A', 'B']) layout[side].forEach((beam, i) => beam.m.forEach((r, m) => {
    if (r) owners.set(key(beam.c, r), side + ' · B' + (i + 1) + ' M' + (m + 1));
  }));
  for (const [k, [x, y]] of points) {
    const owner = owners.get(k),
      blocked = excluded.has(k);
    const dot = svgNode('rect', {
      x: x - size / 2,
      y: -y - size / 2,
      width: size,
      height: size,
      fill: blocked ? '#787781' : owner ? '#cb554c' : '#27884d',
      'fill-opacity': 0.9,
      stroke: blocked ? '#54535b' : owner ? '#663d3c' : '#124925',
      'stroke-width': owner ? 1.6 : 0.8,
      'vector-effect': 'non-scaling-stroke',
      'data-cell': k
    });
    const title = svgNode('title', {});
    title.textContent = (owner ? owner + ' · ' : '') + '[' + k + '] · X ' + x + ' / Y ' + y + ' mm' + (blocked ? ' · wykluczenie' : '');
    dot.append(title);
    svg.append(dot);
  }
  const pinsLayer = svgNode('g', {
    'aria-label': 'Aktywne piny',
    'pointer-events': 'none'
  });
  for (const {
    id,
    x,
    y
  } of pinOverlay.pins) {
    const pin = svgNode('circle', {
      cx: x,
      cy: -y,
      r: size * 0.30,
      fill: '#1467b2',
      stroke: 'white',
      'stroke-width': 1.4,
      'vector-effect': 'non-scaling-stroke',
      'data-pin': id,
      'aria-label': 'Pin ' + id + ' · X ' + x + ' / Y ' + y + ' mm'
    });
    pinsLayer.append(pin);
  }
  svg.append(pinsLayer, axisLabels);
  if (editorMode === 'clamps' || comparing) drawCylinders(minY, maxY, pitch);
}
function localPoint(event) {
  const p = svg.createSVGPoint();
  p.x = event.clientX;
  p.y = event.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}
function zoomComparison(factor, anchor) {
  if (!view || view[2] * factor < 0.1 || view[2] * factor > 1e9) return;
  const p = anchor ?? {
    x: view[0] + view[2] / 2,
    y: view[1] + view[3] / 2
  };
  view = [p.x + (view[0] - p.x) * factor, p.y + (view[1] - p.y) * factor, view[2] * factor, view[3] * factor];
  svg.setAttribute('viewBox', view.join(' '));
}

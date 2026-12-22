function svgNode(tag, attrs) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (attrs['vector-effect'] === 'non-scaling-stroke' && attrs['stroke-width']) {
    el.style.strokeWidth = 'calc(' + attrs['stroke-width'] + 'px * var(--detail-scale, 1))';
  }
  return el;
}
// Separate overlays from the DXF without changing their dimensions or hit targets.
function appendOutlinedShape(parent, tag, geometry, style, outlineColor = 'white', outlineOpacity = .88) {
  const shape = {...geometry, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'};
  parent.append(
    svgNode(tag, {...shape, fill: 'none', stroke: outlineColor, 'stroke-opacity': outlineOpacity,
      'stroke-width': style['stroke-width'] + 2.5, 'aria-hidden': 'true'}),
    svgNode(tag, {...shape, ...style})
  );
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
          if (slot && p.x !== slot.x) {
            recordMagnets.reset();
            p.x = slot.x;
          }
        }
      });
    }
    render();
  };
  window.dispatchEvent(new CustomEvent('wj-request-outline', {
    detail: channel.port2
  }));
}
function gridPitch(values) {
  const axis = [...new Set(values)].sort((a, b) => a - b);
  return axis.slice(1).reduce((m, v, i) => Math.min(m, v - axis[i]), Infinity);
}
// Both previews share these browser preferences across projects.
const compareLayers = document.getElementById('compareLayers');
const layerKey = id => 'wj-layers:' + new URL('.', location.href).pathname + ':' + id;
for (const input of compareLayers.querySelectorAll('input[type="checkbox"]')) {
  try {
    const saved = localStorage.getItem(layerKey(input.id));
    if (saved === 'true' || saved === 'false') input.checked = saved === 'true';
  } catch {
    // When storage is blocked, retain the HTML defaults.
  }
}
compareLayers.addEventListener('change', event => {
  try {
    localStorage.setItem(layerKey(event.target.id), String(event.target.checked));
  } catch {
    // Layer controls still work for this session.
  }
  if (event.target.id === 'layerClamps' && editorMode === 'clamps') {
    picking = null;
    renderTool(Number($('layout').value));
  }
  renderComparison();
});
// Reuse the SVG outline when only the overlays change.
let cachedOutline;
function comparisonOutline(paths) {
  if (cachedOutline?.source === paths) return cachedOutline.node;
  const d = paths.map(line => line.map(([x, y], i) =>
    (i ? 'L' : 'M') + x + ' ' + -y).join(' ')).join(' ');
  const node = svgNode('path', {
    d,
    fill: 'none',
    stroke: '#36352f',
    'stroke-width': 2.1,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'vector-effect': 'non-scaling-stroke'
  });
  cachedOutline = {source: paths, node};
  return node;
}
function drawCorrectionPoints(u, layout) {
  const group = svgNode('g', {'pointer-events':'none', 'aria-label':'Punkty pomiaru korekcji'});
  for (const side of ['A','B']) {
    for (const [n,p] of correctionEntries(layout,u,side)) {
      const x = recipeSlotX(u,side,n,layout);
      const y = points.get(key(1,p.r))?.[1];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !inZone(side,p.r)) continue;
      const marker = svgNode('g', {
        transform:'translate('+x+' '+(-y)+')',
        'data-correction':side+':'+n,
        'aria-label':'S'+n+' · '+side+p.r+' · '+csvReal(p.v)+' mm'
      });
      appendOutlinedShape(marker,'path',{
        d:'M-6 -6 L6 6 M-6 6 L6 -6',fill:'none','stroke-linecap':'round'
      }, {stroke:'#8621bf','stroke-width':3.5},'white',1);
      group.append(marker);
    }
  }
  svg.append(group);
}
// Reduce detail below 24 screen pixels per grid interval. Cap thickness on zoom-in.
function scalePreviewDetails() {
  const scale = svg.getScreenCTM()?.a;
  const pitch = Number(svg.dataset.pitch);
  if (!scale || !pitch) return;
  const detail = Math.min(1, pitch * scale / 24);
  svg.style.setProperty('--detail-scale', String(detail));
  for (const marker of svg.querySelectorAll('[data-correction]')) {
    for (const path of marker.children) path.setAttribute('transform','scale('+(detail/scale)+')');
  }
}
function renderComparison() {
  if (!comparing && editorMode !== 'clamps') return;
  for (const item of document.querySelectorAll('#comparison .wj-swatches [data-layer]')) {
    item.hidden = !$(item.dataset.layer).checked;
  }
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
  if (!points.size) for (const line of outline.paths) for (const p of line) bound(p);
  for (const p of points.values()) bound(p);
  if (!points.size) for (const pin of pinOverlay.pins) bound([pin.x, pin.y]);
  svg.replaceChildren();
  if (!Number.isFinite(minX)) {
    view = null;
    return;
  }
  const width = Math.max(1, maxX - minX),
    height = Math.max(1, maxY - minY);
  const columns = new Map(),
    rows = new Map();
  for (const [k, [x, y]] of points) {
    const [c, r] = k.split(',');
    columns.set(c, x);
    rows.set(r, -y);
  }
  let pitch = Math.min(gridPitch(columns.values()), gridPitch(rows.values()));
  if (!Number.isFinite(pitch)) pitch = Math.max(width, height) / 12;
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  // Include nearby sheet edges for labels, but keep remote DXF references out of the fit.
  if (points.size) {
    const limitX = width/2 + 3*pitch, limitY = height/2 + 3*pitch;
    for (const path of outline.paths) for (const p of path) {
      if (Math.abs(p[0]-centerX) <= limitX && Math.abs(-p[1]-centerY) <= limitY) bound(p);
    }
  }
  svg.dataset.pitch = pitch;
  const size = pitch * 0.40;
  // All dimensions below are in drawing units so labels follow the same SVG transform as the sheet.
  const columnDigits = String(columns.size).length;
  const labelSize = Math.min(pitch * 0.85, gridPitch(columns.values()) / (0.72 * columnDigits + 0.30));
  const labelGap = size / 2 + 2.1 * labelSize;
  const labelTop = minY - labelGap,
    labelRight = maxX + labelGap;
  if (!view) {
    const margin = Math.max(size, labelSize) * 1.3;
    const halfWidth = Math.max(centerX-minX, labelRight-centerX) + margin;
    const halfHeight = Math.max(centerY-labelTop + margin, maxY-centerY + 3.85*pitch);
    view = [centerX-halfWidth, centerY-halfHeight, 2*halfWidth, 2*halfHeight];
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
  svg.append(comparisonOutline(outline.paths));
  const layoutIndex = Number($('layout').value);
  const weldPath = outline.weldPaths?.[layoutIndex];
  if ($('layerWelds').checked && weldPath) {
    appendOutlinedShape(svg, 'path', {
      d: weldPath, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    }, {
      'data-welds': '', fill: 'none', stroke: '#FFD000', 'stroke-width': 4.5
    }, '#594500', 1);
  }
  const layout = recipes[layoutIndex];
  const owners = new Map();
  for (const side of ['A', 'B']) layout[side].forEach((beam, i) => beam.m.forEach((r, m) => {
    if (r) owners.set(key(beam.c, r), side + ' · B' + (i + 1) + ' M' + (m + 1));
  }));
  if ($('layerMagnets').checked) for (const [k, [x, y]] of points) {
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
  if ($('layerPins').checked) svg.append(pinsLayer);
  svg.append(axisLabels);
  if ($('layerClamps').checked) drawCylinders(minY, maxY, pitch, minX, maxX);
  if ($('layerCorrections').checked) drawCorrectionPoints(layoutIndex,layout);
  scalePreviewDetails();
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
  scalePreviewDetails();
  positionSlider();
}

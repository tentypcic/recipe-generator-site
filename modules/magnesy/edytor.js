'use strict';

const $ = id => document.getElementById(id),
  key = (c, r) => c + ',' + r;
const empty = () => Array.from({
  length: 10
}, () => ({
  clamps: emptyClamps(),
  correctionOff: [],
  plateOff: [],
  slotPoints: {
    A: {},
    B: {}
  },
  A: Array.from({
    length: 10
  }, () => ({
    c: 0,
    m: [0, 0, 0, 0]
  })),
  B: Array.from({
    length: 10
  }, () => ({
    c: 0,
    m: [0, 0, 0, 0]
  }))
}));
let recipes = empty(),
  points = new Map(),
  gridText = '',
  gridLabel = '',
  maxC = 100,
  maxR = 30,
  excluded = new Set();
const halfSplit = rows => Math.max(1, Math.floor(rows / 2));
let zones = {
  split: halfSplit(maxR)
};
function getSplit(z = zones) {
  if (Number.isInteger(z?.split)) return z.split;
  if (Number.isInteger(z?.A?.[1])) return z.A[1];
  return halfSplit(maxR);
}
const inZone = (side, r) => {
  const split = getSplit();
  return Number.isInteger(r) && (side === 'A' && r >= 1 && r <= split || side === 'B' && r > split && r <= maxR);
};
function zoneErrors(z, limit = maxR) {
  const split = getSplit(z),
    e = [];
  if (!Number.isInteger(split) || split < 1 || split >= limit) e.push('Podział strefy musi być między 1 a ' + (limit - 1) + '.');
  return e;
}
function syncZones() {
  $('zoneSplit').value = zones.split;
  $('zoneSplit').max = Math.max(1, maxR - 1);
  $('zoneInfo').textContent = 'A: 1–' + zones.split + ' · B: ' + (zones.split + 1) + '–' + maxR;
}
function zoneChangeErrors(split) {
  const issues = [];
  const belongs = (side, r) => side === 'A' ? r >= 1 && r <= split : r > split && r <= maxR;
  recipes.forEach((lay, u) => ['A', 'B'].forEach(side => {
    lay[side].forEach((b, i) => {
      const rows = b.m.filter(Boolean);
      if (!rows.length) return;
      const outside = rows.filter(r => !belongs(side, r));
      const prefix = 'Ułożenie ' + (u + 1) + ', ' + side + ', belka ' + (i + 1) + ': ';
      if (outside.length) issues.push(prefix + 'wiersze ' + outside.join(', ') + ' znalazłyby się poza stroną ' + side + '.');else if (points.size && !allocatedMagnets(b.m, side, b.c, split)) issues.push(prefix + 'nowa strefa nie pomieści czterech magnesów z wymaganym odstępem.');
    });
    for (const [n, p] of Object.entries(lay.slotPoints[side])) {
      if (!belongs(side, p.r)) issues.push('Ułożenie ' + (u + 1) + ', ' + side + ', szczelina S' + n + ': wiersz ' + p.r + ' znalazłby się poza stroną ' + side + '.');
    }
  }));
  return issues;
}
function applyZones(split) {
  const issues = zoneErrors({
    split
  });
  if (!issues.length) issues.push(...zoneChangeErrors(split));
  const feedback = $('zoneFeedback');
  feedback.hidden = false;
  if (issues.length) {
    syncZones();
    feedback.className = 'status bad';
    feedback.textContent = 'Nie zmieniono podziału. ' + issues.slice(0, 6).join('\n') + (issues.length > 6 ? '\n… Pozostałe konflikty: ' + (issues.length - 6) + '.' : '') + '\nUsuń lub zmień kolidujące przypisania w odpowiednich ułożeniach i spróbuj ponownie.';
    return false;
  }
  zones = {
    split
  };
  syncZones();
  render();
  feedback.className = 'status';
  feedback.textContent = 'Podział zastosowany: A 1–' + split + ', B ' + (split + 1) + '–' + maxR + '. Numeracja magnesów przeliczona.';
  return true;
}
const current = () => recipes[+$('layout').value][$('side').value][+$('beam').value];
function opts(el, arr) {
  el.replaceChildren(...arr.map(([v, t]) => new Option(t, v)));
}
function lines(text) {
  return text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(x => x.trim()).map(x => x.split(';').map(v => v.trim()));
}
function integer(s, min, max) {
  if (!/^\d+$/.test(String(s)) || +s < min || +s > max) throw Error('Nieprawidłowy indeks: ' + s);
  return +s;
}
function parseNumber(value) {
  const text = String(value).trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) throw new Error('Wpisz poprawną liczbę.');
  const n = Number(text);
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw new Error('Wartość musi mieścić się w zakresie od −1 000 000 000 do 1 000 000 000.');
  return n;
}
function axisCheck(values, label) {
  let sign = 0;
  for (let i = 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (!delta || sign && Math.sign(delta) !== sign) throw new Error(`Odstępy ${label} muszą być niezerowe i mieć jednakowy znak.`);
    sign = Math.sign(delta);
  }
}
function applyFixture(data) {
  if (data) {
    const label = 'Z zakładki Przyrząd · ' + data.name;
    if (gridText !== data.text || gridLabel !== label) setGrid(data.text, label);
  } else if (gridText || points.size) {
    points = new Map();
    excluded = new Set();
    gridText = gridLabel = '';
    maxC = 100;
    maxR = 30;
    zones = {split: halfSplit(maxR)};
    syncZones();
    render();
  }
}
function setGrid(text, label) {
  const p = parseGrid(text);
  const same = sameGridGeometry(p);
  const split = same ? zones.split : halfSplit(p.mr);
  points = p.map;
  excluded = p.excluded;
  maxC = p.mc;
  maxR = p.mr;
  zones = {
    split
  };
  gridText = text;
  gridLabel = label;
  syncZones();
  render();
}
// Read entity records only from model geometry, skipping tables and block definitions.

// Edges are indexed in thousandths of a millimetre so shared CAD vertices have stable keys.
const DXF_SCALE = 1000;
const DXF_TOL = 10; // 0.01 mm for matching centres to axes and for joins in range outlines.

const MIN_BEAM_DISTANCE = 227.5,
  MIN_MAGNET_DISTANCE = 161.5;
// Match the six-decimal precision of CSV coordinates when comparing distances.

// Four physical magnets cannot pass each other. Reserve room for unused magnets
// inside the current side, using Y coordinates and the minimum physical spacing.

const beamCompare = (a, b) => (a.c === 0 ? Infinity : a.c) - (b.c === 0 ? Infinity : b.c);
let comparing = false;
let outline = {
  paths: []
};
let outlinePending = false;
function slotsForLayout(u, lay = recipes[u]) {
  const live = outline.correctionSlots?.[u];
  const byNumber = new Map((live ?? []).map(s => [s.number, s.x]));
  if (!live) for (const side of ['A', 'B']) for (const [n, p] of Object.entries(lay.slotPoints[side])) {
    if (Number.isFinite(p.x)) byNumber.set(Number(n), p.x);
  }
  const slots = [];
  for (const [number, x] of byNumber) {
    let after = -1;
    for (let c = 1; c < maxC; c++) {
      const a = points.get(key(c, 1))?.[0],
        b = points.get(key(c + 1, 1))?.[0];
      if (x === a || x > Math.min(a, b) && x < Math.max(a, b)) {
        after = c;
        break;
      }
    }
    slots.push({
      number,
      x,
      after
    });
  }
  return slots;
}
function recipeSlotX(u, side, n, lay) {
  const live = outline.correctionSlots?.[u];
  if (live) return live.find(s => s.number === Number(n))?.x;
  return lay.slotPoints[side][n]?.x;
}
let drawingRevision = 0;
let previousGrid = null;
let view = null;
let drag = null;
const svg = $('comparePlot');
const ns = 'http://www.w3.org/2000/svg';
let pinOverlay = {
    pins: []
  },
  pinPort = null;
$('tabCompare').onclick = () => {
  comparisonMode(true);
  editorMode = 'magnets';
  render();
  requestOutline();
};
// Only close chains with two matching ends at every joint.

$('compareZoomIn').onclick = () => zoomComparison(0.8);
$('compareZoomOut').onclick = () => zoomComparison(1.25);
svg.addEventListener('wheel', event => {
  if (!view) return;
  event.preventDefault();
  zoomComparison(event.deltaY < 0 ? 0.8 : 1.25, viewLocked ? null : localPoint(event));
}, {
  passive: false
});
let viewLocked = false;
$('compareLock').onclick = () => {
  viewLocked = !viewLocked;
  $('compareLock').setAttribute('aria-pressed',String(viewLocked));
  $('compareLock').textContent = viewLocked ? 'Odblokuj widok' : 'Zablokuj widok';
  $('compareLock').classList.toggle('primary',viewLocked);
};
svg.onpointerdown = e => {
  if (!view || e.button !== 0) return;
  drag = {
    id: e.pointerId,
    start: localPoint(e),
    x: e.clientX,
    y: e.clientY,
    cell: e.target.getAttribute('data-cell'),
    moved: false
  };
  svg.setPointerCapture(e.pointerId);
};
svg.onpointermove = e => {
  if (!drag || drag.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) drag.moved = true;
  if (!drag.moved || viewLocked) return;
  const p = localPoint(e);
  view[0] += drag.start.x - p.x;
  view[1] += drag.start.y - p.y;
  svg.setAttribute('viewBox', view.join(' '));
  positionSlider();
};
svg.onpointerup = e => {
  if (!drag || drag.id !== e.pointerId) return;
  const {
    cell,
    moved
  } = drag;
  drag = null;
  if (editorMode === 'clamps') {
    if (!moved) pickCylinderPoint(localPoint(e));
    return;
  }
  if (cell && !moved) assign(...cell.split(',').map(Number));
};
svg.onpointercancel = () => {
  drag = null;
};
$('compareFit').onclick = () => {
  view = null;
  renderComparison();
};
// A live sheet is authoritative. Standalone CSV recipes retain their saved slots.
function correctionEntries(lay, u, side) {
  const live = outline.correctionSlots?.[u];
  return Object.entries(lay.slotPoints[side]).filter(([n]) =>
    !live || live.some(slot => slot.number === Number(n)));
}
function visibleLayout(lay, u) {
  if (editorMode === 'plates') return hasMagnetBeams(lay);
  if (editorMode === 'clamps') return !u || hasMagnetBeams(lay);
  if (editorMode === 'corrections') return slotsForLayout(u, lay).length > 0;
  return true;
}
function renderBase() {
  normalizeRecipeMagnets(recipes);
  syncZones();
  slotSummary();
  $('editTitle').textContent = 'Ułożenie ' + (+$('layout').value + 1);
  $('layoutButtons').replaceChildren();
  recipes.forEach((lay, i) => {
    if (!visibleLayout(lay,i)) return;
    const bt = document.createElement('button'),
      count = ['A', 'B'].reduce((sum, side) => sum + lay[side].reduce((n, b) => n + b.m.filter(Boolean).length, 0), 0);
    bt.textContent = String(i + 1);
    bt.type = 'button';
    bt.className = i === +$('layout').value ? 'primary' : hasClamps(lay) || count || Object.keys(lay.slotPoints.A).length || Object.keys(lay.slotPoints.B).length ? 'has-data' : '';
    bt.setAttribute('aria-pressed', String(i === +$('layout').value));
    bt.title = 'Ułożenie ' + (i + 1) + ' · ' + count + ' punktów · dociski: ' + (hasMagnetBeams(lay) ? lay.clamps.filter(c => c.enabled).length : 0);
    bt.onclick = () => {
      $('layout').value = i;
      render();
      $('clickStatus').textContent = 'Ułożenie ' + (i + 1);
      $('clickStatus').className = 'status';
    };
    $('layoutButtons').append(bt);
  });
  const err = errors();
  $('export').disabled = err.length > 0;
  $('gridName').textContent = gridLabel ? `${gridLabel} (${maxC} × ${maxR})` : 'Brak siatki';
  $('status').textContent = err.length ? err.slice(0, 12).join('\n') + (err.length > 12 ? `\n… ${err.length} problemów` : '') : 'Bieżąca recepta bez błędów';
  $('status').className = 'status' + (err.length ? ' bad' : '');
  let total = 0,
    excludedCount = 0;
  recipes.forEach(l => ['A', 'B'].forEach(side => l[side].forEach(b => {
    total += b.m.filter(Boolean).length;
    b.m.forEach(r => {
      if (r && excludedPoint(b.c, r)) excludedCount++;
    });
  })));
  $('summary').textContent = `Przypisania magnesów: ${total}` + (excludedCount ? ` · Na wykluczonych: ${excludedCount}` : '');
  draw();
}
function draw() {
  if (editorMode === 'clamps') return renderComparison();
  if (comparing) {
    renderComparison();
    return;
  }
  renderLegend();
  const table = $('grid');
  table.replaceChildren();
  if (!points.size) {
    $('gridStage').style.width = '100%';
    $('gridStage').style.height = '0';
    return;
  }
  table.createCaption().textContent = 'Kolumny';
  const shown = slotsForLayout(+$('layout').value);
  const head = document.createElement('tr');
  for (let c = maxC; c >= 1; c--) {
    const th = document.createElement('th');
    th.textContent = c;
    head.append(th);
    for (const slot of shown.filter(s => s.after === c - 1)) {
      const cell = document.createElement('th');
      cell.className = 'slot-cell slot-head';
      cell.textContent = 'S' + slot.number;
      cell.title = 'Szczelina ' + slot.number + ' · X=' + slot.x + ' mm';
      head.append(cell);
    }
  }
  const th = document.createElement('th');
  th.textContent = 'Wiersz';
  head.append(th);
  table.append(head);
  const others = new Map();
  if ($('showOthers').checked) recipes.forEach((l, u) => {
    if (u === +$('layout').value) return;
    for (const side of ['A', 'B']) l[side].forEach(b => b.m.forEach(r => {
      if (b.c && r) {
        const k = key(b.c, r),
          us = others.get(k) || new Set();
        us.add(u + 1);
        others.set(k, us);
      }
    }));
  });
  const otherSlots = new Map();
  if ($('showOthers').checked) recipes.forEach((l, u) => {
    if (u === +$('layout').value) return;
    for (const side of ['A', 'B']) for (const [n, punkt] of correctionEntries(l,u,side)) {
      const k = side + ':' + n + ':' + punkt.r,
        us = otherSlots.get(k) || [];
      us.push(u + 1);
      otherSlots.set(k, us);
    }
  });
  const used = new Map();
  const lay = recipes[+$('layout').value];
  for (const s of ['A', 'B']) lay[s].forEach((b, i) => b.m.forEach((r, m) => {
    if (r) {
      const k = key(b.c, r),
        owners = used.get(k) || [];
      owners.push({
        s,
        i,
        m
      });
      used.set(k, owners);
    }
  }));
  for (let r = 1; r <= maxR; r++) {
    const tr = document.createElement('tr');
    if (r === zones.split + 1) tr.className = 'split';
    for (let c = maxC; c >= 1; c--) {
      const td = document.createElement('td'),
        bt = document.createElement('button'),
        p = points.get(key(c, r)),
        b = current();
      bt.disabled = !validPoint(c, r) || !inZone('A', r) && !inZone('B', r);
      const owners = used.get(key(c, r)) || [];
      bt.className = owners.length ? 'used' : '';
      if (owners.length) bt.textContent = owners.map(o => o.s + (o.i + 1)).join('/');
      if (editorMode === 'magnets' && beamSelection?.u === +$('layout').value && beamSelection.beam === b && b.c === c && b.m.includes(r)) {
        bt.className = 'chosen';
        bt.textContent = 'M' + (b.m.indexOf(r) + 1);
      }
      if (p) bt.dataset.xy = `X: ${p[0]}   Y: ${p[1]} mm`;
      bt.title = `[${c},${r}]` + (p ? ` X=${p[0]} Y=${p[1]}` : ' brak punktu');
      if (owners.length) bt.title += ' · ' + owners.map(o => 'strona ' + o.s + ', belka ' + (o.i + 1) + ', magnes ' + (o.m + 1)).join('; ');
      const otherLayouts = [...(others.get(key(c, r)) || [])];
      if (otherLayouts.length) {
        const label = 'U' + otherLayouts.join(',');
        if (!owners.length) {
          bt.className = 'other';
          bt.textContent = label;
        } else {
          bt.className += ' shared';
          const tag = document.createElement('small');
          tag.textContent = label;
          bt.append(tag);
        }
        bt.title += ' · inne ułożenia: ' + otherLayouts.join(', ');
      }
      if (excludedPoint(c, r)) {
        bt.className += ' excluded';
        const mark = document.createElement('small');
        mark.className = 'excluded-mark';
        mark.textContent = '!';
        bt.append(mark);
        bt.title += ' · punkt oznaczony rekordem WYKLUCZENIE, przypisanie dozwolone';
      }
      bt.setAttribute('aria-label', bt.title);
      if (editorMode === 'corrections') {
        const eligible = owners.length > 0;
        bt.disabled = !eligible;
        if (eligible) {
          const locked = excludedPoint(c, r),
            off = effectiveCorrectionOff(lay).has(key(c, r));
          bt.disabled = locked;
          if (locked) {
            bt.className += ' correction-locked';
            bt.title += ' · punkt wykluczony: udział w korekcjach zablokowany';
          }
          bt.className += ' ' + (off ? 'correction-off' : 'correction-on');
          bt.title += ' · ' + (off ? 'wyłączony ze wszystkich korekcji ułożenia' : 'uczestniczy w korekcjach ułożenia');
          bt.setAttribute('aria-pressed', String(!off));
        }
      }
      if (editorMode === 'plates') {
        const eligible = owners.length > 0,
          locked = excludedPoint(c, r),
          absent = effectivePlateOff(lay).has(key(c, r));
        bt.disabled = !eligible || locked;
        if (eligible) {
          if (locked) {
            bt.className += ' plate-locked';
            bt.title += ' · punkt wykluczony: włączenie blaszki zablokowane';
          }
          bt.className += ' ' + (absent ? 'plate-off' : 'plate-on');
          bt.title += ' · ' + (absent ? 'brak blaszki' : 'blaszka jest');
          bt.setAttribute('aria-pressed', String(!absent));
        }
      }
      bt.setAttribute('aria-label', bt.title);
      bt.setAttribute('data-magnet-point', '');
      bt.onclick = () => editorMode === 'plates' ? togglePlate(c, r) : editorMode === 'corrections' ? toggleCorrectionMagnet(c, r) : assign(c, r);
      td.append(bt);
      tr.append(td);
      for (const slot of shown.filter(s => s.after === c - 1)) {
        const cell = document.createElement('td');
        cell.className = 'slot-cell';
        if (editorMode !== 'corrections') {
          if (editorMode === 'magnets' && $('showSlotValues').checked) drawSlotPreview(cell, slot, r, lay, otherSlots);else cell.className += ' slot-line-only';
        } else {
          const side = inZone('A', r) ? 'A' : 'B',
            chosen = lay.slotPoints[side],
            active = chosen[slot.number]?.r === r,
            button = document.createElement('button');
          button.type = 'button';
          button.className = 'slot-point' + (active ? ' selected' : '');
          button.textContent = active ? side : '·';
          button.title = 'Szczelina S' + slot.number + ', pozycja ' + r + ' · X=' + slot.x + ', Y=' + points.get(key(1, r))[1] + ' mm · strona ' + side + (active ? ' · wartość ' + chosen[slot.number].v + ' mm' : '');
          const slotLayouts = otherSlots.get(side + ':' + slot.number + ':' + r) || [];
          if (slotLayouts.length) {
            const label = 'U' + slotLayouts.join(',');
            button.title += ' · inne ułożenia: ' + slotLayouts.join(', ');
            if (active) {
              button.className += ' shared-slot';
              const tag = document.createElement('small');
              tag.className = 'slot-other-label';
              tag.textContent = label;
              button.append(tag);
            } else {
              button.className += ' other-slot';
              button.textContent = label;
            }
          }
          button.setAttribute('aria-label', button.title);
          button.setAttribute('aria-pressed', String(active));
          button.disabled = editorMode !== 'corrections';
          if (editorMode === 'corrections' && correctionSelection?.u === +$('layout').value && correctionSelection.side === side && correctionSelection.n === slot.number && active) button.className += ' active-correction';
          button.onclick = () => chooseSlotCorrection(slot.number, r);
          cell.append(button);
          if (active) {
            const valueLabel = document.createElement('span');
            valueLabel.className = 'slot-value-label';
            valueLabel.textContent = String(chosen[slot.number].v).replace('.', ',') + ' mm';
            cell.append(valueLabel);
          }
          for (const u of slotLayouts) {
            const p = recipes[u - 1].slotPoints[side][slot.number],
              label = document.createElement('span');
            label.className = 'slot-value-label other-value';
            label.textContent = 'U' + u + ': ' + String(p.v).replace('.', ',') + ' mm';
            cell.append(label);
          }
        }
        tr.append(cell);
      }
    }
    const lab = document.createElement('th');
    lab.textContent = (inZone('A', r) ? 'A ' : inZone('B', r) ? 'B ' : '- ') + r;
    tr.append(lab);
    table.append(tr);
  }
  fitGrid();
}
function fitGrid() {
  if (!points.size) return;
  const table = $('grid'),
    view = $('gridViewport'),
    stage = $('gridStage');
  const w = table.offsetWidth || 1,
    h = table.offsetHeight || 1;
  const scale = $('gridScale').value === 'fit' ? Math.min(1, (view.clientWidth || w) / w, (view.clientHeight || h) / h) : Number($('gridScale').value) || 1;
  table.style.transform = `scale(${scale})`;
  stage.style.width = w * scale + 'px';
  stage.style.height = h * scale + 'px';
  if (editorMode !== 'corrections') return;
  const shown = slotsForLayout(+$('layout').value);
  const correction = activeCorrection(),
    roles = correctionBeamColumns(recipes[+$('layout').value], correction);
  if (!roles.size) return;
  const roleName = role => role === 'fixed' ? 'nieruchoma' : role === 'moving' ? 'przesuwna' : 'nieruchoma i przesuwna',
    roleCode = role => role === 'fixed' ? 'N' : role === 'moving' ? 'P' : 'N/P',
    head = table.querySelector('tr');
  if (!head) return;
  let index = 0;
  for (let c = maxC; c >= 1; c--) {
    const role = roles.get(c),
      th = head.children[index++];
    if (role && th) {
      th.classList.add('correction-beam-' + role);
      th.textContent = `${c} ${roleCode(role)}`;
      th.title = 'Belka ' + roleName(role) + ' korekcji ' + correction.side + ' · numer ' + (role === 'fixed' ? correction.point.fixed : role === 'moving' ? correction.point.moving : correction.point.fixed + '/' + correction.point.moving);
    }
    index += shown.filter(s => s.after === c - 1).length;
  }
  for (const row of table.querySelectorAll('tr')) {
    if (row === head) continue;
    index = 0;
    for (let c = maxC; c >= 1; c--) {
      const role = roles.get(c),
        cell = row.children[index++];
      if (role && cell) {
        cell.classList.add('correction-beam-' + role + '-cell');
        const point = cell.firstElementChild;
        if (point) point.classList.add('correction-beam-' + role + '-point');
      }
      index += shown.filter(s => s.after === c - 1).length;
    }
  }
}
$('gridScale').onchange = fitGrid;
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitGrid).observe($('gridViewport'));
let slotEdit = null;
function assign(c, r) {
  const tell = (text, bad = false) => {
    $('clickStatus').textContent = text;
    $('clickStatus').className = 'status' + (bad ? ' bad' : '');
  };
  const ze = zoneErrors(zones);
  if (ze.length) return tell(ze.join(' '), true);
  if (!validPoint(c, r)) return tell('Ten punkt nie istnieje w pliku współrzędnych.', true);
  const side = inZone('A', r) ? 'A' : inZone('B', r) ? 'B' : null;
  if (!side) return tell('Punkt nie należy do żadnej strefy.', true);
  const beams = recipes[+$('layout').value][side];
  const matches = beams.map((b, i) => b.c === c ? i : -1).filter(i => i >= 0);
  if (matches.length > 1) return tell('Kilka belek tej strony ma tę kolumnę. Popraw przypisania w panelu ręcznym.', true);
  let index = matches.length ? matches[0] : beams.findIndex(b => b.c === 0 && b.m.every(v => v === 0));
  if (index < 0) return tell('W strefie ' + side + ' wykorzystano wszystkie 10 belek. Usuń przypisanie lub wybierz inne ułożenie.', true);
  const beam = beams[index],
    existing = beam.m.indexOf(r);
  if (existing >= 0) {
    beam.m[existing] = 0;
    normalizeMagnets(beam, side);
    if (beam.m.every(v => v === 0)) beam.c = 0;
    $('side').value = side;
    normalizeBeams(beams);
    $('beam').value = beams.indexOf(beam);
    render();
    return tell('Usunięto: ' + side + ', belka ' + (index + 1) + ', magnes ' + (existing + 1) + '. Pozostałe punkty zachowane; belki i magnesy ponumerowane według położenia.');
  }
  const slot = beam.m.indexOf(0);
  if (slot < 0) return tell('Belka ' + side + (index + 1) + ' ma już 4 magnesy. Najpierw odznacz jeden z jej punktów.', true);
  const collision = placementCollision(beams, index, c, r);
  if (collision) return tell('Nie można przypisać punktu [' + c + ',' + r + '] na stronie ' + side + '. ' + collision, true);
  const candidate = beam.m.slice();
  candidate[slot] = r;
  const assigned = allocatedMagnets(candidate, side, c);
  if (!assigned) return tell('Nie można przypisać punktu [' + c + ',' + r + '] na stronie ' + side + ': brak miejsca na pozostałe magnesy przy odstępie ' + String(MIN_MAGNET_DISTANCE).replace('.', ',') + ' mm. Sprawdź rozmiar siatki i podział A/B.', true);
  beam.c = c;
  beam.m = assigned;
  $('side').value = side;
  normalizeBeams(beams);
  index = beams.indexOf(beam);
  $('beam').value = index;
  beamSelection = {
    u: +$('layout').value,
    side,
    beam
  };
  render();
  tell('Dodano: ' + side + ', belka ' + (index + 1) + ', magnes ' + (beam.m.indexOf(r) + 1) + ' → punkt [' + c + ',' + r + '].');
}
const recipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;PozycjaMagnes1;PozycjaMagnes2;PozycjaMagnes3;PozycjaMagnes4;AktywnyMagnes1;AktywnyMagnes2;AktywnyMagnes3;AktywnyMagnes4';
const legacyRecipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4';
const csvReal = n => String(Number(Number(n).toFixed(6))).replace('.', ',');
const exportRecipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4;Blaszka1;Blaszka2;Blaszka3;Blaszka4;Aktywny1;Aktywny2;Aktywny3;Aktywny4;NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej';
const magnetsCsvHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4;Blaszka1;Blaszka2;Blaszka3;Blaszka4;AktwynyKorekcja1;AktwynyKorekcja2;AktwynyKorekcja3;AktwynyKorekcja4;NrSzczeliny;WartoscSzczeliny;PozycjaPunktuSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej;PozycjaSzczeliny';
function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], {
      type
    })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function filename() {
  return generatorNaming.stem();
}
let fileRevision = 0;
async function openFile(el, fn) {
  const file = el.files[0];
  if (!file) return;
  const revision = ++fileRevision;
  try {
    if (el.id === 'magnetDXF' && file.size > 15000000) throw Error('Maksymalny rozmiar DXF to 15 MB.');
    const text = await file.text();
    if (revision !== fileRevision) return;
    if (fn(text, file.name) === false) return;
    const label = $(el.getAttribute('aria-describedby'));
    label.textContent = file.name;
    el.title = file.name;
  } catch (e) {
    if (el.id === 'magnetDXF') {
      $('clickStatus').className = 'status bad';
      $('clickStatus').textContent = e.message;
    }
    alert(e.message);
  } finally {
    if (el.files[0] === file) el.value = '';
  }
}
let editorMode = 'magnets',
  correctionSelection = null,
  beamSelection = null;
function assignedKeys(lay, side) {
  return new Set(lay[side].flatMap(b => b.c ? b.m.filter(Boolean).map(r => key(b.c, r)) : []));
}
function clearBeamSelectionOutside(event) {
  if (!beamSelection || event.target?.closest?.('#grid button[data-magnet-point]:not(:disabled)')) return;
  beamSelection = null;
  draw();
}
window.addEventListener('pointerdown', clearBeamSelectionOutside, true);
window.addEventListener('click', clearBeamSelectionOutside, true);
function clearCorrectionOutside(event) {
  if (editorMode !== 'corrections' || !correctionSelection) return;
  const target = event.target;
  if (target.closest('#grid .slot-point, #editCorrection, #correctionSelect, label[for="correctionSelect"], #slotDialog')) return;
  // Disabled grid buttons may receive pointerdown without a click.
  if (event.type === 'pointerdown' && !target.closest('#grid button:disabled')) return;
  correctionSelection = null;
  // Let the clicked control finish its own action before rebuilding the grid.
  setTimeout(render, 0);
}
window.addEventListener('pointerdown', clearCorrectionOutside, true);
window.addEventListener('click', clearCorrectionOutside, true);
function setEditorMode(mode) {
  comparisonMode(false);
  beamSelection = null;
  editorMode = mode;
  render();
  if (mode === 'corrections' || mode === 'clamps') requestOutline();
}
function allAssigned(lay) {
  return new Set([...assignedKeys(lay, 'A'), ...assignedKeys(lay, 'B')]);
}
function effectiveCorrectionOff(lay) {
  const assigned = allAssigned(lay),
    off = new Set((lay.correctionOff || []).filter(k => assigned.has(k)));
  for (const k of assigned) if (excluded.has(k)) off.add(k);
  return off;
}
function effectivePlateOff(lay) {
  const assigned = allAssigned(lay),
    off = new Set((lay.plateOff || []).filter(k => assigned.has(k)));
  for (const k of assigned) if (excluded.has(k)) off.add(k);
  return off;
}
function renderLegend() {
  const legend = $('editLegend');
  legend.replaceChildren();
  legend.setAttribute('data-mode', editorMode);
  $('spacingHelp').hidden = editorMode !== 'magnets';
  const add = (label, color, kind = '') => {
    const item = document.createElement('span');
    item.textContent = label;
    item.className = kind;
    item.style.cssText = '--c:' + color;
    legend.append(item);
  };
  if (editorMode === 'magnets') {
    add('Dostępny', '#e4edf5');
    add('Przypisany magnes', '#a9d3cb');
    add('Wybrana belka: M1–M4', '#1464ae');
    add('Brak punktu', '#f4f4f4');
    add('! Można przypisać mimo wykluczenia', '#ffe5e5', 'key-excluded');
    if ($('showSlotValues').checked) add('Wybrany punkt szczeliny i wartość [mm]', '#d87500', 'key-slot');
    $('modeHint').textContent = 'Kliknij punkt, aby przypisać lub usunąć magnes. Kliknięcie poza punktami usuwa podświetlenie belki. Numeracja: A od góry do dołu, B od dołu do góry. Numery M1–M4 uwzględniają rozmiar strefy i odstęp 161,5 mm również dla nieużywanych magnesów; 0 w CSV oznacza magnes nieużywany. Podgląd punktów szczelin włączysz po lewej.';
  } else if (editorMode === 'corrections') {
    add('Uczestniczy w korekcjach', '#c8e7d7');
    add('Wyłączony z korekcji', '#ffe2e2', 'key-off');
    add('Nieprzypisany (niedostępny)', '#f4f4f4');
    add('N · belka nieruchoma', '#dcecff');
    add('P · belka przesuwna', '#ffe8c7');
    add('N/P · obie role', '#eadcff');
    add('Wybrany punkt szczeliny', '#d87500', 'key-slot');
    add('Aktualnie edytowana korekcja', '#d87500', 'key-active');
    add('! Wykluczenie blokuje korekcje', '#ffe2e2', 'key-excluded');
    $('modeHint').textContent = 'Wybierz punkt szczeliny i podaj wartość w mm. Klikaj magnesy, aby zmienić udział we wszystkich korekcjach ułożenia. Magnesy na wykluczeniach są zawsze wyłączone.';
  } else {
    add('Blaszka jest', '#d8ecff', 'key-plate-on');
    add('Brak blaszki', '#eceff2', 'key-plate-off');
    add('Nieprzypisany (niedostępny)', '#f4f4f4');
    add('! Wykluczenie blokuje blaszkę', '#eceff2', 'key-excluded');
    $('modeHint').textContent = 'Kliknij przypisany magnes, aby włączyć lub wyłączyć blaszkę w tym ułożeniu. Na wykluczonych punktach blaszka jest zawsze wyłączona.';
  }
  if ($('showOthers').checked) add('Inne ułożenia: U1, U2… / fioletowe oznaczenie', '#e8ddff');
  add('S1, S2… · szczeliny', '#db871f', 'key-line');
}
function togglePlate(c, r) {
  const lay = recipes[+$('layout').value],
    k = key(c, r);
  if (!allAssigned(lay).has(k)) return;
  if (excludedPoint(c, r)) {
    $('clickStatus').textContent = 'Magnes w punkcie [' + c + ',' + r + '] jest wykluczony. Blaszka musi być wyłączona.';
    $('clickStatus').className = 'status bad';
    return;
  }
  const off = new Set(lay.plateOff || []);
  if (off.has(k)) off.delete(k);else off.add(k);
  lay.plateOff = [...off];
  render();
}
$('openGrid').onclick = () => parent.postMessage({type: 'wj-open-fixture'}, '*');
function updateGridSource() {
  $('gridStart').hidden = points.size > 0;
  $('status').hidden = !points.size;
  const dxf = $('magnetDXF');
  dxf.disabled = points.size === 0;
  dxf.closest('.picker').title = dxf.disabled ? 'Najpierw wczytaj siatkę przyrządu.' : '';
}
function render() {
  updateGridSource();
  syncClamps(recipes);
  const selectedLayout = Number($('layout').value);
  if (editorMode === 'clamps' && selectedLayout && !hasMagnetBeams(recipes[selectedLayout])) {
    $('layout').value = previousClampLayout(recipes, selectedLayout);
  }
  const first = recipes.findIndex(visibleLayout);
  if (first >= 0 && !visibleLayout(recipes[+$('layout').value], +$('layout').value)) $('layout').value = first;
  const emptyMode = first < 0;
  $('layoutEmpty').hidden = !emptyMode;
  $('layoutEmpty').textContent = editorMode === 'plates' ? 'Najpierw przypisz magnesy w zakładce „Magnesy”.' :
    outline.error || 'Brak elementów z włączoną korekcją w Poszyciu. Nie musisz uzupełniać korekcji magnesów.';
  $('editTitle').hidden = emptyMode;
  if (beamSelection && (editorMode !== 'magnets' || beamSelection.u !== +$('layout').value || !recipes[beamSelection.u][beamSelection.side].includes(beamSelection.beam) || !beamSelection.beam.c)) beamSelection = null;
  recipes.forEach(l => {
    const assigned = allAssigned(l);
    l.correctionOff = [...(l.correctionOff || [])].filter(k => assigned.has(k));
    l.plateOff = [...(l.plateOff || [])].filter(k => assigned.has(k));
    for (const k of assigned) if (excluded.has(k)) {
      if (!l.correctionOff.includes(k)) l.correctionOff.push(k);
      if (!l.plateOff.includes(k)) l.plateOff.push(k);
    }
  });
  const u = +$('layout').value,
    choices = ['A', 'B'].flatMap(side => correctionEntries(recipes[u],u,side).map(([n, p]) => ({
      side,
      n: Number(n),
      p
    })));
  if (!activeCorrection()) correctionSelection = null;
  for (const [tab, mode] of [['tabMagnets','magnets'], ['tabCorrections','corrections'],
    ['tabPlates','plates'], ['tabClamps','clamps']]) {
    const selected = !comparing && editorMode === mode;
    $(tab).classList.toggle('primary', selected);
    $(tab).setAttribute('aria-pressed', String(selected));
  }
  $('magnetWorkspace').hidden = $('magnetHint').hidden = emptyMode || editorMode === 'clamps';
  $('clampPanel').hidden = editorMode !== 'clamps';
  const inClamps = editorMode === 'clamps';
  const plot = $('comparison');
  if (inClamps && plot.parentNode !== $('clampPlot')) $('clampPlot').append(plot);
  if (!inClamps && plot.parentNode === $('clampPlot')) document.querySelector('.matrix-panel').prepend(plot);
  plot.hidden = !inClamps && !comparing;
  plot.querySelector('h2').textContent = inClamps ? 'Belki na poszyciu' : 'Magnesy i piny na poszyciu';
  if (inClamps) renderClamps(u);
  const sourceSlots = slotsForLayout(u);
  $('correctionSource').textContent = (outline.correctionSlots ? 'Poszycie · Korekcja = Tak' : 'Szczeliny z recepty') + ' · Ułożenie ' + (u + 1) + ' · ' + (sourceSlots.map(s => 'S' + s.number + ' (X ' + csvReal(s.x) + ' mm' + (s.after < 1 ? ', poza siatką' : '') + ')').join(', ') || 'brak szczelin');
  $('correctionTools').hidden = editorMode !== 'corrections';
  $('plateTools').hidden = editorMode !== 'plates';
  $('slotPreviewToggle').hidden = editorMode !== 'magnets';
  $('slotSummary').hidden = editorMode !== 'corrections';
  $('sortMagnets').disabled = editorMode !== 'magnets';
  const select = $('correctionSelect');
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = choices.length ? 'Wybierz korekcję' : 'Kliknij punkt szczeliny';
  select.append(placeholder);
  choices.forEach(({
    side,
    n,
    p
  }) => {
    const o = document.createElement('option');
    o.value = side + ':' + n;
    o.textContent = side + ' · S' + n + ' · pozycja ' + p.r + ' · ' + String(p.v).replace('.', ',') + ' mm · belki N/P ' + (p.fixed || '-') + '/' + (p.moving || '-');
    select.append(o);
  });
  const ac = activeCorrection();
  if (ac) select.value = ac.side + ':' + ac.n;
  $('editCorrection').disabled = !ac;
  const total = allAssigned(recipes[u]).size,
    off = effectiveCorrectionOff(recipes[u]).size;
  $('correctionInfo').textContent = 'Ułożenie ' + (u + 1) + ' · we wszystkich korekcjach uczestniczy ' + (total - off) + ' z ' + total + ' magnesów. Wyłączono: ' + off + '.' + (ac ? ' Wybrana korekcja: ' + ac.side + ' / S' + ac.n + ' · belki N/P ' + (ac.point.fixed || '-') + '/' + (ac.point.moving || '-') + '.' : '');
  const plateMissing = effectivePlateOff(recipes[u]).size,
    plateCount = allAssigned(recipes[u]).size - plateMissing;
  $('plateInfo').textContent = 'Ułożenie ' + (u + 1) + ' · blaszka jest przy ' + plateCount + ' z ' + allAssigned(recipes[u]).size + ' przypisanych magnesów. Brak blaszki: ' + plateMissing + '.';
  renderBase();
}
$('showOthers').onchange = draw;
$('sortMagnets').onclick = () => {
  const selected = current();
  recipes.forEach(l => ['A', 'B'].forEach(s => {
    l[s].forEach(b => normalizeMagnets(b, s));
    normalizeBeams(l[s]);
  }));
  $('beam').value = recipes[+$('layout').value][$('side').value].indexOf(selected);
  render();
  $('clickStatus').textContent = 'Uporządkowano belki i magnesy we wszystkich ułożeniach. Wybrane punkty zachowane.';
  $('clickStatus').className = 'status';
};
$('clearLayout').onclick = () => {
  if (confirm('Wyzerować obie strony i dociski wybranego ułożenia? Zmiana docisków obejmie też kolejne ułożenia dziedziczące te wartości.')) {
    const u = Number($('layout').value);
    recipes[u] = empty()[0];

    syncClamps(recipes);
    render();
  }
};
$('magnetDXF').onchange = () => openFile($('magnetDXF'), importMagnetDXF);
$('recipeFile').onchange = () => openFile($('recipeFile'), (t, n) => {
  const data = parseRecipe(t);
  if (!confirm('Zastąpić wszystkie ułożenia wraz z dociskami receptą z pliku?')) return false;
  recipes = data;
  generatorNaming.imported(n.replace(/\.csv$/i, ''));
  render();
});
$('export').onclick = () => {
  const e = errors();
  if (e.length) return alert('Popraw receptę przed eksportem:\n' + e.slice(0, 8).join('\n'));
  download(exportText(), filename() + '.csv', 'text/csv;charset=utf-8');
};
$('applyZones').onclick = () => applyZones(Number($('zoneSplit').value));
$('halfZones').onclick = () => {
  if (maxR < 2) return alert('Za mało wierszy.');
  applyZones(halfSplit(maxR));
};
window.addEventListener('beforeunload', e => {
  if (recipes.some(hasClamps) || recipes.some(l => ['A', 'B'].some(s => l[s].some(b => b.c) || Object.keys(l.slotPoints[s]).length))) {
    e.preventDefault();
    e.returnValue = '';
  }
});
syncZones();
render();

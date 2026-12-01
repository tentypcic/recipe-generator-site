'use strict';

let D = {
  "paths": [],
  "slots": [],
  "name": "",
  "bounds": [0, 0, 1, 1]
};
const $ = id => document.getElementById(id),
  canvas = $('view'),
  ctx = canvas.getContext('2d');
let base = [D.bounds[2], D.bounds[3]],
  pickBase = false,
  hover = null,
  cam = {
    x: 0,
    y: 0,
    z: 1
  },
  down = null,
  moved = false,
  w = 1,
  h = 1;
const num = s => Number(String(s).trim().replace(',', '.')),
  fmt = n => (Math.abs(n) < .0005 ? 0 : n).toFixed(3);
let vertices = D.paths.flatMap(p => [p[0], p[p.length - 1]]),
  segments = D.paths.flatMap(p => p.slice(1).map((b, i) => [p[i], b]));
function blankLayouts() {
  return Array.from({
    length: 10
  }, () => ({
    points: [],
    welds: [],
    tacks: [],
    corrected: new Set(),
    slot: 1
  }));
}
let layouts = blankLayouts();
let active = 0,
  sheetMode = 'points';
let showMagnets = false,
  markers = [],
  magnetRequest = 0;
function refreshMagnets() {
  if (!showMagnets) return;
  const request = ++magnetRequest,
    channel = new MessageChannel();
  channel.port1.onmessage = e => {
    channel.port1.close();
    if (request !== magnetRequest || !showMagnets) return;
    markers = e.data;
    $('magnetInfo').textContent = markers.length ? 'Czerwony — użyty magnes · Zielony — dostępny · Szary — wykluczenie' : 'Brak siatki magnesów. Wczytaj ją w zakładce Magnesy.';
    draw();
  };
  parent.postMessage({
    type: 'wj-ask-magnets'
  }, '*', [channel.port2]);
}
$('showMagnets').onclick = () => {
  showMagnets = !showMagnets;
  $('showMagnets').setAttribute('aria-pressed', String(showMagnets));
  $('showMagnets').classList.toggle('primary', showMagnets);
  $('showMagnets').textContent = showMagnets ? 'Ukryj magnesy' : 'Pokaż magnesy';
  $('magnetInfo').hidden = !showMagnets;
  $('magnetInfo').textContent = '';
  markers = [];
  refreshMagnets();
  draw();
};
window.addEventListener('message', e => {
  if (e.source === parent && e.data?.type === 'wj-resume') refreshMagnets();
});
const robotModes = {
  welds: {
    name: 'Punkty spoin robota',
    color: '#1264a3'
  },
  tacks: {
    name: 'Punkty szczepów robota',
    color: '#aa5619'
  }
};
function changeSheetMode(mode) {
  sheetMode = mode;
  $('robotExport').hidden = mode === 'points';
  $('fineHeading').hidden = mode !== 'welds';
  const robot = robotModes[mode];
  document.querySelector('.wj-weld').classList.toggle('weld-editor', mode === 'welds');
  $('weldGroups').hidden = mode !== 'welds';
  $('pointOrderTile').hidden = !robot;
  $('tackPicker').hidden = mode !== 'tacks';
  document.querySelector('.wj-weld').classList.toggle('robot-sheet', Boolean(robot));
  for (const button of document.querySelectorAll('[data-sheet]')) {
    const selected = button.dataset.sheet === mode;
    button.classList.toggle('primary', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  $('pointTitle').textContent = robot?.name || 'Punkty spoin';
  $('robotKey').hidden = mode !== 'tacks';
  if (robot) {
    $('robotKey').textContent = robot.name;
    $('robotKey').style.setProperty('--c', robot.color);
  }
  activate(active);
  update();
  status('');
}
document.querySelectorAll('[data-sheet]').forEach(b => b.onclick = () => changeSheetMode(b.dataset.sheet));
let points = layouts[0].points,
  correctedSlots = layouts[0].corrected;
function activate(index) {
  active = index;
  segmentPick = null;
  {
    const l = layouts[index];
    $('wElement').value = l.selectedElement || elementNumbers(l)[0];
    $('wSeam').value = l.selectedSeam || 1;
  }
  points = layouts[index][sheetMode];
  correctedSlots = layouts[index].corrected;
  $('slotId').value = layouts[index].slot;
  hover = null;
  down = null;
}
function afterPointRemoval() {
  const layout = layouts[active];
  layout.pendingElement = undefined;
  reconcileElements(layout);
  const slots = new Set(layout.points.map(p => p.slot));
  for (const id of layout.corrected) if (!slots.has(id)) layout.corrected.delete(id);
  layout.correctionSegments = [...slots].flatMap(slot => chosenSegments(layout, slot).map(pair => pair.entry));
  activate(active);
  update();
}
function renderLayouts() {
  $('layoutTitle').textContent = 'Ułożenie ' + (active + 1);
  layouts.forEach((layout, i) => {
    const button = $('layoutButtons').children[i];
    button.className = i === active ? 'primary' : layout[sheetMode].length ? 'filled' : '';
    button.setAttribute('aria-pressed', String(i === active));
    button.title = 'Ułożenie ' + (i + 1) + ' · punkty: ' + layout[sheetMode].length;
  });
}
layouts.forEach((layout, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = i + 1;
  button.onclick = () => {
    activate(i);
    update();
    status('Ułożenie ' + (i + 1) + '. Kliknij rysunek, aby dodać punkt.');
  };
  $('layoutButtons').append(button);
});
let summaries = [];
let segmentPick = null;
$('pickSegment').onclick = () => {
  segmentPick = segmentPick ? null : {};
  syncCorrection();
};
function renderSegments(slot) {
  const layout = layouts[active];
  const visible = sheetMode === 'points' && correctedSlots.has(slot);
  $('segmentTools').hidden = !visible;
  if (!visible) segmentPick = null;
  $('pickSegment').disabled = layout.points.filter(p => p.slot === slot).length < 2;
  $('pickSegment').textContent = segmentPick ? 'Anuluj wskazywanie' : 'Wskaż odcinek korekcji';
  const list = $('segmentList');
  list.replaceChildren();
  if (!visible) return;
  chosenSegments(layout,slot).forEach(({entry,a,b}, i) => {
    const row = document.createElement('div');
    row.append('P' + (layout.points.indexOf(a)+1) + '–P' + (layout.points.indexOf(b)+1) + (i ? ' ' : ' · X dla Magnesów '));
    if (i > 0) {
      const use = document.createElement('button');
      use.textContent = 'Użyj X dla Magnesów';
      use.onclick = () => {
        layout.correctionSegments = [entry, ...layout.correctionSegments.filter(s => s !== entry)];
        update();
      };
      row.append(use);
    }
    const remove = document.createElement('button');
    remove.textContent = 'Usuń odcinek';
    remove.onclick = () => {
      layout.correctionSegments = layout.correctionSegments.filter(s => s !== entry);
      update();
    };
    row.append(remove);
    list.append(row);
  });
  if (segmentPick) $('drawingAction').textContent = 'Wskaż ' + (segmentPick.first ? 'koniec' : 'początek') + ' odcinka S' + slot + '.';
}
function pickEndpoint(x,y) {
  const layout = layouts[active], slot = Number($('slotId').value);
  let nearest, distance = 15;
  for (const point of layout.points.filter(p => p.slot === slot && (p.element ?? p.slot) === Number($('wElement').value))) {
    const [px,py] = screen(point.p), d = Math.hypot(x-px,y-py);
    if (d < distance) { nearest = point; distance = d; }
  }
  if (!nearest) return status('Kliknij istniejący punkt wybranej szczeliny i elementu.');
  if (!segmentPick.first) {
    segmentPick.first = nearest;
    syncCorrection();
    return;
  }
  const first = segmentPick.first;
  if (first.p.every((n,i) => n === nearest.p[i])) return status('Wybierz dwa różne punkty.');
  if (!chosenSegments(layout,slot).some(({a,b}) => (a === first && b === nearest) || (b === first && a === nearest))) {
    first.uid ??= crypto.randomUUID();
    nearest.uid ??= crypto.randomUUID();
    (layout.correctionSegments ??= []).push({slot, from:first.uid, to:nearest.uid});
  }
  segmentPick = null;
  update();
}
function syncCorrection() {
  showDrawingAction();
  const slot = Number($('slotId').value);
  $('correction').disabled = !Number.isInteger(slot) || slot < 1;
  $('correction').value = correctedSlots.has(slot) ? 'yes' : 'no';
  renderSegments(slot);
}
function setCorrection(slot, enabled) {
  if (enabled) correctedSlots.add(slot);else correctedSlots.delete(slot);
  update();
}
$('slotId').oninput = () => {
  segmentPick = null;
  showDrawingAction();
  const n = Number($('slotId').value);
  if (Number.isSafeInteger(n) && n > 0) layouts[active].slot = n;
  syncCorrection();
};
$('correction').onchange = () => setCorrection(Number($('slotId').value), $('correction').value === 'yes');
function renderSlots() {
  summaries = sheetMode === 'points' ? summarizeSlots() : [];
  displayedCorrections = sheetMode === 'points' ? correctionGeometry(layouts[active]) : [];
  syncCorrection();
  const body = $('slots');
  body.replaceChildren();
  for (const {
    slot,
    count,
    centerX
  } of summaries) {
    const row = body.insertRow();
    row.insertCell().textContent = 'S' + slot;
    row.insertCell().textContent = count;
    const select = $('correction').cloneNode(true);
    select.removeAttribute('id');
    select.disabled = false;
    select.setAttribute('aria-label', 'Korekcja S' + slot);
    select.value = correctedSlots.has(slot) ? 'yes' : 'no';
    select.onchange = () => setCorrection(slot, select.value === 'yes');
    row.insertCell().append(select);
    row.insertCell().textContent = formatCenterX(correctedSlots.has(slot) ? correctionX(layouts[active],slot,centerX) : centerX, '—');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Usuń szczelinę';
    remove.setAttribute('aria-label', 'Usuń szczelinę S' + slot + ' wraz z punktami');
    remove.onclick = () => {
      const layout = layouts[active];
      for (let i = layout.points.length - 1; i >= 0; i--) {
        if (layout.points[i].slot === slot) layout.points.splice(i, 1);
      }
      layout.corrected.delete(slot);
      afterPointRemoval();
      status('Usunięto szczelinę S' + slot + ' z ułożenia ' + (active + 1) + '. Liczba usuniętych punktów: ' + count + '.');
    };
    row.insertCell().append(remove);
  }
  renderLayouts();
  $('robotExport').disabled = points.length === 0;
  $('csv').disabled = !layouts.some(layout => layout.points.length);
}
function cfg() {
  const x = num($('bx').value),
    y = num($('by').value),
    s = num($('scale').value);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(s) || s <= 0) throw Error('Wpisz poprawne X, Y i dodatnią skalę.');
  return {
    x,
    y,
    s
  };
}
let displayedCorrections = [];
let outlineGeometry = null,
  outlineVersion = 0;
function weldOutline() {
  if (!D.paths.length) return {
    paths: []
  };
  try {
    const {
      x,
      y,
      s
    } = cfg();
    if (outlineGeometry !== D.paths) {
      outlineGeometry = D.paths;
      outlineVersion++;
    }
    const correctionSlots = layouts.map(layout => summarizeSlots(layout.points).filter(slot => layout.corrected.has(slot.slot) && Number.isFinite(slot.centerX)).map(slot => ({
      number: slot.slot,
      x: Number((x + (correctionX(layout,slot.slot,slot.centerX) - base[0]) * s).toFixed(6))
    })));
    const toMM = ([px, py]) => [x + (px - base[0]) * s, y + (py - base[1]) * s];
    const seams = layouts.map(l => correctionGeometry(l).map(g => ({
      slot: g.slot,
      line: g.line.map(toMM),
      marks: g.marks.map(toMM)
    })));
    return {
      seams,
      correctionSlots,
      name: D.name,
      colors: D.pathColors || [],
      signature: [outlineVersion, ...base, x, y, s].join('/'),
      paths: D.paths.map(path => path.map(([px, py]) => [x + (px - base[0]) * s, y + (py - base[1]) * s]))
    };
  } catch (err) {
    return {
      paths: [],
      error: err.message
    };
  }
}
const featureNames = {
  start: 'początek',
  end: 'koniec',
  mid: 'połowa długości',
  center: 'środek geometryczny',
  quadrant: 'punkt ćwiartkowy',
  vertex: 'narożnik'
};
let characteristic = [];
function status(s) {
  $('status').textContent = s;
}
$('generateTacks').onclick = () => {
  try {
    const element = Number($('wElement').value);
    const seams = groupedWelds(layouts[active].welds).get(element);
    if (!seams) throw Error('Brak spoin dla wybranego elementu.');
    const step = num($('tackSpacing').value);
    const endOffset = $('tackEndOffset').valueAsNumber;
    if (!Number.isFinite(endOffset) || endOffset < 0) throw Error('Podaj odległość od końców równą co najmniej 0 mm.');
    if (!Number.isFinite(step) || step <= 0) throw Error('Podaj odstęp większy od zera.');
    const scale = cfg().s, features = D.features || [];
    const issue = weldArcOrderIssue(seams, features, scale);
    if (issue) throw Error(issue);
    const keep = points.filter(pt => !(pt.element === element && pt.fromWeld));
    const key = p => p.map(v => Math.round(v*scale*1000000)).join(':');
    const used = new Set(keep.filter(pt => (pt.element ?? 1) === element).map(pt => key(pt.p)));
    const generated = [];
    for (const [seam, entries] of seams) {
      const samples = sampleTackSeam(entries.map(e => e.point), step, scale, features, 10000-generated.length, endOffset);
      for (const p of samples) {
        if (used.has(key(p))) continue;
        used.add(key(p));
        generated.push({p, element, seam, fromWeld:true});
      }
    }
    points = layouts[active].tacks = keep.concat(generated);
    update();
    status('Szczepy ze spoin dla E' + element + ': ' + generated.length + '.');
  } catch (error) { status(error.message); }
};
$('downloadTacks').onclick = () => $('robotExport').click();
function update() {
  showDrawingAction();
  try {
    cfg();
    $('baseInfo').textContent = D.paths.length ? 'Baza DXF: ' + fmt(base[0]) + ' / ' + fmt(base[1]) : 'Najpierw wczytaj DXF.';
    $('rows').replaceChildren();
    points.forEach((p, i) => {
      const c = coords(p.p),
        tr = document.createElement('tr');
      [i + 1, p.slot, fmt(c[0]), fmt(c[1])].forEach((t, col) => {
        let td = document.createElement('td');
        if (col === 1) {
          if (sheetMode !== 'points') return;
          const input = document.createElement('input');
          input.type = 'number';
          input.min = '1';
          input.value = p.slot;
          input.style.width = '85px';
          input.setAttribute('aria-label', 'Szczelina punktu ' + (i + 1));
          input.onchange = () => {
            const v = Number(input.value);
            if (!Number.isInteger(v) || v < 1) {
              input.value = p.slot;
              status('Podaj dodatni całkowity numer szczeliny.');
              return;
            }
            p.slot = v;
            status('Punkt P' + (i + 1) + ' przypisano do szczeliny ' + v + '.');
            update();
          };
          td.append(input);
        } else td.textContent = t;
        tr.append(td);
      });
      let td = document.createElement('td'),
        b = document.createElement('button');
      b.textContent = 'Usuń';
      b.onclick = () => {
        points.splice(i, 1);
        afterPointRemoval();
      };
      if (sheetMode === 'welds') {
        const cell = document.createElement('td'),
          fine = document.createElement('input');
        fine.type = 'checkbox';
        fine.checked = !!p.fine;
        fine.onchange = () => {
          p.fine = fine.checked;
        };
        fine.style.width = 'auto';
        fine.setAttribute('aria-label', 'Dokładny dojazd FINE dla P' + (i + 1));
        fine.title = 'Dokładny dojazd do punktu (FINE)';
        cell.append(fine);
        tr.append(cell);
      }
      td.append(b);
      tr.append(td);
      $('rows').append(tr);
    });
    if (sheetMode === 'tacks') {
      const element = Number($('wElement').value);
      const ids = points.flatMap((pt, i) => (pt.element ?? 1) === element ? [i + 1] : []);
      const count = ids.length;
      renderPointOrder(ids, 'Dodaj pierwszy szczep do elementu.');
      $('generateTacks').disabled = !layouts[active].welds.some(pt => (pt.element ?? 1) === element);
      $('tackElement').textContent = element;
      $('tackCount').textContent = count;
      $('tackLayoutCount').textContent = 'W ułożeniu ' + (active + 1) + ': ' + points.length;
      $('tackLS').disabled = !count;
      $('downloadTacks').disabled = !points.length;
      $('downloadTacks').textContent = 'Pobierz punkty ułożenia';
    }
    $('count').textContent = 'Punkty: ' + points.length;
    renderSlots();
    const layout = layouts[active];
    if (occupiedElements(layout).has(layout.pendingElement)) layout.pendingElement = undefined;
    const element = Number($('wElement').value);
    const marks = layout.points.filter(p => (p.element ?? p.slot) === element);
    const xs = marks.map(p => coords(p.p)[0]);
    $('elementCenter').textContent = xs.length ? 'Środek X E' + element + ': ' + fmt((Math.min(...xs)+Math.max(...xs))/2) + ' mm' : '';
    if (sheetMode === 'welds') renderWeldGroups();
    else weldChoices($('elementButtons'), elementNumbers(layout), element, 'E', id => selectWeldElement(id));
    draw();
  } catch (e) {
    status(e.message);
  }
}
canvas.onpointerdown = e => {
  if (!D.paths.length) {
    status('Najpierw wczytaj własny plik DXF.');
    return;
  }
  if (e.button !== 0 && e.button !== 1) return;
  canvas.setPointerCapture(e.pointerId);
  down = {
    xy: pos(e),
    cam: {
      ...cam
    },
    button: e.button
  };
  moved = false;
};
canvas.onpointermove = e => {
  const a = pos(e);
  if (down) {
    const dx = a[0] - down.xy[0],
      dy = a[1] - down.xy[1];
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (moved) {
      cam.x = down.cam.x - dx / cam.z;
      cam.y = down.cam.y + dy / cam.z;
      hover = null;
      draw();
      return;
    }
  }
  hover = snap(world(...a));
  try {
    const c = coords(hover.p);
    $('readout').textContent = 'X: ' + fmt(c[0]) + '   Y: ' + fmt(c[1]) + ' mm  | ' + (hover.kind === 'brak' ? 'brak przyciągania' : hover.kind);
  } catch (e) {
    status(e.message);
  }
  draw();
};
canvas.onpointerup = e => {
  if (!down) return;
  let click = !moved && down.button === 0;
  down = null;
  if (!click) return;
  hover = snap(world(...pos(e)));
  if (segmentPick && !pickBase) return pickEndpoint(...pos(e));
  if (pickBase) {
    base = [...hover.p];
    pickBase = false;
    $('basePick').textContent = 'Wskaż bazę na rysunku';
    status('Ustawiono bazę. Wszystkie współrzędne przeliczono.');
    update();
    return;
  }
  try {
    cfg();
    if ($('mode').value !== 'free' && hover.kind === 'brak') throw Error('Przybliż rysunek i kliknij bliżej wybranej geometrii lub wybierz „Dowolny punkt”.');
    if (sheetMode !== 'points') {
      points.push({
        p: [...hover.p],
        ...(sheetMode === 'welds' ? weldChoice() : {element: Number($('wElement').value)})
      });
      status('Dodano punkt P' + points.length + '.');
      update();
      return;
    }
    const slot = Number($('slotId').value);
    if (!Number.isInteger(slot) || slot < 1) throw Error('Numer szczeliny musi być dodatnią liczbą całkowitą.');
    $('slotId').value = slot;
    points.push({
      p: [...hover.p],
      slot, element: Number($('wElement').value)
    });
    status('Dodano punkt P' + points.length + ' na szczelinie ' + slot + '.');
    update();
  } catch (e) {
    status(e.message);
  }
};
canvas.onpointercancel = () => {
  down = null;
};
canvas.onpointerleave = () => {
  if (!down) {
    hover = null;
    draw();
  }
};
canvas.onwheel = e => {
  e.preventDefault();
  const a = pos(e),
    before = world(...a);
  cam.z = Math.max(.015, Math.min(100, cam.z * Math.exp(-e.deltaY * .001)));
  const after = world(...a);
  cam.x += before[0] - after[0];
  cam.y += before[1] - after[1];
  draw();
};
$('fit').onclick = fit;
$('zoomIn').onclick = () => {
  cam.z = Math.min(100, cam.z * 1.4);
  draw();
};
$('zoomOut').onclick = () => {
  cam.z = Math.max(.015, cam.z / 1.4);
  draw();
};
$('basePick').onclick = () => {
  if (!D.paths.length) {
    status('Najpierw wczytaj DXF.');
    return;
  }
  pickBase = !pickBase;
  showDrawingAction();
  $('basePick').textContent = pickBase ? 'Anuluj wybór bazy' : 'Wskaż bazę na rysunku';
  status(pickBase ? 'Kliknij punkt bazowy. Przyciąganie do punktów charakterystycznych jest aktywne.' : 'Anulowano wybór bazy.');
};
function restoreDefaultBase() {
  const source = D.defaultBase;
  if (!source) return;
  base = [...source.point];
  $('bx').value = source.x;
  $('by').value = source.y;
  $('scale').value = source.scale;
  hover = null;
  pickBase = false;
  $('basePick').textContent = 'Wskaż bazę na rysunku';
  update();
}
$('defaultBase').onclick = () => {
  restoreDefaultBase();
  status('Przywrócono domyślną bazę rysunku.');
};
['bx', 'by', 'scale'].forEach(id => $(id).oninput = update);
['labels', 'mode', 'featureShow', 'featureSnap'].forEach(id => $(id).onchange = () => {
  hover = null;
  draw();
});
$('undo').onclick = () => {
  points.pop();
  afterPointRemoval();
};
$('clear').onclick = () => {
  if (points.length && confirm('Usunąć punkty ułożenia ' + (active + 1) + '?')) {
    points.length = 0;
    afterPointRemoval();
  }
};
function outputName(extension) {
  return generatorNaming.stem() + '.' + extension;
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], {
      type
    })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const pointCsvHeader = 'NrUlozenia;NrPunktu;NrSzczeliny;X;Y;Korekcja;SrodekSzczeliny;PozycjaCeli';
$('importCsv').onchange = async e => {
  const field = e.target;
  try {
    const file = field.files[0];
    if (!file) return;
    if (!D.paths.length) throw Error('Najpierw wczytaj DXF i ustaw bazę oraz skalę zgodnie z eksportem CSV.');
    const imported = readPointCsv(await file.text());
    if (layouts.some(l => l.points.length || l.corrected.size) && !confirm('Zastąpić dane wszystkich ułożeń danymi z CSV?')) return;
    imported.forEach((layout, i) => {
      layout.elementOrder = layouts[i].elementOrder;
      layout.seamOrders = layouts[i].seamOrders;
      layout.elements = layouts[i].elements;
      layout.selectedElement = layouts[i].selectedElement;
      layout.selectedSeam = layouts[i].selectedSeam;
      layout.referenceSlots = layouts[i].referenceSlots;
      layout.welds = layouts[i].welds;
      layout.tacks = layouts[i].tacks;
    });
    layouts = imported;
    activate(layouts[active].points.length ? active : layouts.findIndex(l => l.points.length));
    update();
    status('Wczytano ' + file.name + '. Wybrane ułożenie: ' + (active + 1) + '.');
  } catch (error) {
    status(error.message);
  } finally {
    field.value = '';
  }
};
// Tangents are expressed in the robot's X/Z plane.

function elementLS(element, seams, reference) {
  return buildFanucProgram({
    element,
    seams,
    ...elementCell(element, seams, reference),
    originX: cfg().x,
    base,
    scale: cfg().s,
    features: D.features || [],
    trainType: $('trainType').value,
    skinType: $('skinType').value,
    ufY: $('lsY').value,
    externalAxis: $('lsE1').value
  });
}
$('newElement').onclick = () => selectWeldElement(Math.max(...elementNumbers(layouts[active])) + 1, 1);
let hideOtherElements = false;
$('seamOnly').onchange = syncWeldVisibility;
$('hideOtherElements').onchange = event => {
  hideOtherElements = event.target.checked;
  syncWeldVisibility();
};
function showDrawingAction() {
  $('cancelBase').hidden = !pickBase;
  $('drawingAction').textContent = !D.paths.length ? 'Wczytaj rysunek DXF.' : pickBase ? 'Wskaż punkt bazowy na rysunku.' : sheetMode === 'welds' ? 'Dodajesz punkty do E' + $('wElement').value + ' / S' + $('wSeam').value + '.' : sheetMode === 'tacks' ? 'Wskaż kolejny punkt szczepu.' : 'Dodajesz punkt do szczeliny S' + $('slotId').value + '.';
}
$('cancelBase').onclick = () => $('basePick').click();
$('wElement').onchange = () => selectWeldElement(Number($('wElement').value));
$('wSeam').onchange = () => {
  const n = Number($('wSeam').value);
  if (Number.isSafeInteger(n) && n > 0) selectWeldElement(Number($('wElement').value), n);
};
$('nextSeam').onclick = () => {
  try {
    const {
        element
      } = weldChoice(),
      seams = groupedWelds(points).get(element);
    selectWeldElement(element, seams ? Math.max(...seams.keys()) + 1 : 1);
  } catch (e) {
    status(e.message);
  }
};
$('copyGaps').onclick = () => {
  if (sheetMode !== 'welds' || points.length) return;
  try {
    const group = weldChoice();
    for (const {
      p
    } of layouts[active].points.filter(pt => (pt.element ?? pt.slot) === group.element)) points.push({
      p: [...p],
      ...group
    });
    update();
  } catch (e) {
    status(e.message);
  }
};
$('assignRange').onclick = () => {
  try {
    const from = weldNumber('wFrom'),
      to = weldNumber('wTo'),
      group = weldChoice();
    if (from > to || to > points.length) throw Error('Zakres musi obejmować istniejące punkty tego ułożenia.');
    points.slice(from - 1, to).forEach(point => {
      if ((point.element ?? 1) !== group.element || (point.seam ?? 1) !== group.seam) delete point.weldOrder;
      Object.assign(point, group);
    });
    update();
  } catch (e) {
    status(e.message);
  }
};
function robotRows(pointsToExport = points, arcs) {
  return generateRobotRows(pointsToExport, arcs, base, cfg().s, D.features || []);
}
$('robotExport').onclick = () => {
  try {
    if (!points.length) throw Error('Najpierw zaznacz punkty w tym ułożeniu.');
    const rows = sheetMode === 'welds' ? [...groupedWelds(points).values()].flatMap(seams => [...seams.values()].flatMap(list => robotRows(list.map(entry => entry.point)))) : robotRows();
    const mode = {
      points: 'Korekcje',
      welds: 'Spoiny',
      tacks: 'Szczepy'
    }[sheetMode];
    const stem = outputName('csv').replace(/\.csv$/i, '');
    download(stem + '_' + mode + '_U' + (active + 1) + '_PointData.CSV', rows.join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
    status('Wyeksportowano punkty robota: ' + rows.length + ' · ułożenie ' + (active + 1) + '.');
  } catch (error) {
    status(error.message);
  }
};
$('csv').onclick = () => {
  try {
    const config = cfg();
    const rows = [pointCsvHeader];
    layouts.forEach((layout, index) => {
      const slots = new Map(summarizeSlots(layout.points).map(group => [group.slot, group]));
      const elementXs = new Map();
      for (const point of layout.points) {
        const id = point.element ?? point.slot;
        if (!elementXs.has(id)) elementXs.set(id, []);
        elementXs.get(id).push(coords(point.p)[0]);
      }
      const cells = new Map();
      for (const [id, xs] of elementXs) cells.set(id, fmt(cellPosition(xs, config.x).cell));
      layout.points.forEach(({
        element,
        slot,
        p
      }, i) => {
        const rawCenter = layout.corrected.has(slot) ? correctionX(layout, slot, slots.get(slot).centerX) : slots.get(slot).centerX;
        const center = rawCenter === undefined ? undefined : coords([rawCenter, 0])[0];
        const cell = cells.get(element ?? slot);
        rows.push([index + 1, i + 1, slot, ...coords(p).map(fmt), layout.corrected.has(slot) ? 'Tak' : 'Nie', center === undefined ? '' : fmt(center), cell].join(';'));
      });
    });
    if (rows.length === 1) throw Error('Najpierw dodaj punkt.');
    download(outputName('csv'), '\ufeff' + rows.join('\r\n'), 'text/csv;charset=utf-8');
    status('Zapisano CSV wszystkich ułożeń. Liczba punktów: ' + (rows.length - 1) + '.');
  } catch (error) {
    status(error.message);
  }
};
function setDrawing(d) {
  layouts = blankLayouts();
  activate(0);
  summaries = [];
  D = {
    ...d,
    slots: []
  };
  $('defaultBase').disabled = !D.defaultBase;
  $('defaultBase').title = D.defaultBase ? '' : 'Wczytaj oryginalny DXF, aby odtworzyć domyślną bazę.';
  vertices = D.paths.flatMap(p => [p[0], p[p.length - 1]]);
  segments = D.paths.flatMap(p => p.slice(1).map((b, i) => [p[i], b]));
  buildCharacteristics();
  base = [D.bounds[2], D.bounds[3]];
  hover = null;
  pickBase = false;
  $('basePick').textContent = 'Wskaż bazę na rysunku';
  $('drawingName').textContent = D.name + ' • współrzędne w mm';
  $('mode').value = 'edge';
  fit();
  update();
}
$('dxf').onchange = async e => {
  try {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text(),
      data = parseDXF(text, file.name),
      cross = bazaDXF.find(text);
    if (layouts.some(l => l.points.length || l.corrected.size || l.welds.length || l.tacks.length) && !confirm('Wczytanie nowego DXF usunie punkty i korekcje wszystkich ułożeń. Kontynuować?')) return;
    data.defaultBase = cross
      ? {point:[cross.x,cross.y], x:bazaDXF.x, y:bazaDXF.y, scale:1}
      : {point:data.bounds.slice(2), x:0, y:0, scale:1};
    setDrawing(data);
    restoreDefaultBase();
    status('Wczytano ' + D.name + ': ' + D.paths.length + ' elementów. Kliknij dowolną linię lub łuk.' + (D.warnings?.length ? ' ' + D.warnings.join('; ') + '.' : ''));
  } catch (err) {
    status(err.message);
  } finally {
    e.target.value = '';
  }
};
buildCharacteristics();
new ResizeObserver(resize).observe(canvas.parentElement);
resize();
fit();
update();
status('Wczytaj własny DXF. Ustaw bazę, wybierz numer szczeliny i klikaj punkty.');
document.querySelectorAll('.picker input[type=file]').forEach(input => {
  const name = document.getElementById(input.getAttribute('aria-describedby'));
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (file) {
      name.textContent = file.name;
      input.title = file.name;
    }
  }, {
    capture: true
  });
});

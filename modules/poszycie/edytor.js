'use strict';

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
  $('pointTitle').textContent = robot?.name || 'Punkty elementów';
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
  startCorrectionPick();
  hover = null;
  down = null;
}
function afterPointRemoval() {
  const layout = layouts[active];
  layout.pendingElement = undefined;
  reconcileElements(layout);
  const slots = new Set(layout.points.map(correctionId));
  for (const id of layout.corrected) if (!slots.has(id)) layout.corrected.delete(id);
  for (const id of layout.mixed || []) if (!slots.has(id)) layout.mixed.delete(id);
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
function status(s, bad = false) {
  $('status').classList.toggle('bad', bad);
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
  } catch (error) { status(error.message, true); }
};
$('downloadTacks').onclick = () => $('robotExport').click();
['bx', 'by', 'scale'].forEach(id => $(id).oninput = update);
const recordSheet = layoutHistory((index, layout) => {
  layouts[index] = layout;
  activate(index);
  update();
  status('Przywrócono ułożenie ' + (index + 1) + '.');
});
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
          td.textContent = 'E' + correctionId(p);
        } else if (col === 0 && segmentPick && correctionId(p) === segmentPick.id) {
          const pick = document.createElement('button');
          pick.textContent = 'P' + (i + 1);
          pick.onclick = () => selectEndpoint(p);
          td.append(pick);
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
      $('planOpen').disabled = count < 2;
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
    recordSheet(layouts, active, D);
    draw();
  } catch (e) {
    status(e.message, true);
  }
}
$('undo').onclick = () => {
  points.pop();
  afterPointRemoval();
};
$('clear').onclick = async () => {
  if (points.length && await askEditor('Usuń punkty z U' + (active + 1), 'Usuniesz wszystkie punkty z zakładki „' + (sheetMode === 'points' ? 'Korekcje' : sheetMode === 'welds' ? 'Spoiny robota' : 'Szczepy robota') + '” w tym ułożeniu. Liczba punktów: ' + points.length + '.', 'Usuń punkty', {destructive:true})) {
    points.length = 0;
    afterPointRemoval();
    window.dispatchEvent(new Event('wj-project-change'));
  }
};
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
$('showWeldPaths').onchange = draw;
$('seamOnly').onchange = syncWeldVisibility;
$('hideOtherElements').onchange = event => {
  hideOtherElements = event.target.checked;
  syncWeldVisibility();
};
function showDrawingAction() {
  $('cancelBase').hidden = !pickBase;
  $('drawingAction').textContent = !D.paths.length ? 'Wczytaj rysunek DXF.' : pickBase ? 'Wskaż punkt bazowy na rysunku.' : sheetMode === 'welds' ? 'Dodajesz punkty do E' + $('wElement').value + ' / S' + $('wSeam').value + '.' : sheetMode === 'tacks' ? 'Wskaż kolejny punkt szczepu.' : 'Dodajesz punkt do E' + activeElementId() + '.';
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
    status(e.message, true);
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
    status(e.message, true);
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
    status(e.message, true);
  }
};
buildCharacteristics();
new ResizeObserver(resize).observe(canvas.parentElement);
resize();
fit();
update();
status('Wczytaj własny DXF. Ustaw bazę, wybierz element i klikaj punkty.');

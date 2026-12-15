'use strict';

let summaries = [];
let segmentPick = null;
function activeElementId() {
  return Number($('wElement').value);
}
function elementMarks(id) {
  return layouts[active].points.filter(p => correctionId(p) === id);
}
function startCorrectionPick() {
  const id = activeElementId();
  segmentPick = sheetMode === 'points' && correctedSlots.has(id) && elementMarks(id).length > 2 &&
    !correctionPair(layouts[active], id) ? {id} : null;
}
function beginSegment(id) {
  pickBase = false;
  $('basePick').textContent = 'Wskaż bazę na rysunku';
  segmentPick = {id};
  syncCorrection();
  draw();
}
$('pickSegment').onclick = () => {
  if (!segmentPick) beginSegment(activeElementId());
  else segmentPick = null;
  update();
};
function syncCorrection() {
  showDrawingAction();
  const id = activeElementId(), layout = layouts[active];
  const enabled = correctedSlots.has(id);
  const mixed = layout.mixed?.has(id);
  $('correctionTitle').textContent = 'Korekcja E' + id;
  for (const [name, value] of [['correctionYes',true], ['correctionNo',false]]) {
    const button = $(name);
    const pressed = !mixed && enabled === value;
    button.classList.toggle('primary', pressed);
    button.setAttribute('aria-pressed', String(pressed));
    button.disabled = !D.paths.length;
  }
  $('segmentTools').hidden = !enabled && !mixed;
  if (!enabled || sheetMode !== 'points' || segmentPick?.id !== id) segmentPick = null;
  const marks = elementMarks(id), pair = correctionPair(layout,id);
  const label = point => 'P' + (layout.points.indexOf(point) + 1);
  $('pickSegment').hidden = !enabled || marks.length <= 2;
  $('pickSegment').textContent = segmentPick ? 'Anuluj wybór' : pair ? 'Zmień odcinek' : 'Wybierz odcinek';
  const info = $('segmentList');
  if (mixed) info.textContent = 'Różne ustawienia w pliku. Wybierz Tak lub Nie.';
  else if (segmentPick) {
    info.textContent = segmentPick.first ? label(segmentPick.first) + ' → wybierz drugi punkt' : 'Wybierz pierwszy punkt';
    $('drawingAction').textContent = 'E' + id + ' · ' + info.textContent + ' na rysunku lub w tabeli.';
  } else if (pair) {
    info.textContent = label(pair.a) + '–' + label(pair.b) + ' · X dla Magnesów ' + formatCenterX(correctionX(layout,id)) + ' mm';
  } else info.textContent = marks.length <= 2 ? 'Potrzebne dwa różne punkty' : 'Brak odcinka';
}
function setCorrection(id, enabled) {
  const layout = layouts[active];
  layout.mixed?.delete(id);
  if (enabled) correctedSlots.add(id);
  else correctedSlots.delete(id);
  segmentPick = null;
  if (enabled && elementMarks(id).length > 2) beginSegment(id);
  status('');
  update();
}
$('correctionYes').onclick = () => setCorrection(activeElementId(), true);
$('correctionNo').onclick = () => setCorrection(activeElementId(), false);
function selectEndpoint(point) {
  const layout = layouts[active], id = activeElementId();
  if (!segmentPick || segmentPick.id !== id || !point || correctionId(point) !== id) {
    return status('Wskaż istniejący punkt elementu E' + id + '.');
  }
  const first = segmentPick.first;
  if (!first) {
    segmentPick.first = point;
    syncCorrection();
    draw();
    return;
  }
  if (first.p.every((n,i) => n === point.p[i])) return status('Wybierz dwa różne punkty.');
  first.uid ??= crypto.randomUUID();
  point.uid ??= crypto.randomUUID();
  layout.correctionSegments = (layout.correctionSegments || []).filter(s => s.slot !== id);
  layout.correctionSegments.push({slot:id, from:first.uid, to:point.uid});
  segmentPick = null;
  status('Ustawiono odcinek korekcji E' + id + '.');
  update();
}
function pickEndpoint(x,y) {
  let nearest, distance = 15;
  for (const point of elementMarks(activeElementId())) {
    const [px,py] = screen(point.p), d = Math.hypot(x-px,y-py);
    if (d < distance) { nearest = point; distance = d; }
  }
  selectEndpoint(nearest);
}
function renderSlots() {
  summaries = sheetMode === 'points' ? summarizeSlots() : [];
  displayedCorrections = sheetMode === 'points' ? correctionGeometry(layouts[active]) : [];
  syncCorrection();
  const body = $('slots');
  body.replaceChildren();
  for (const {
    slot,
    count
  } of summaries) {
    const row = body.insertRow();
    const choose = document.createElement('button');
    choose.textContent = 'E' + slot;
    choose.onclick = () => selectWeldElement(slot);
    row.insertCell().append(choose);
    row.insertCell().textContent = count;
    const mixed = layouts[active].mixed?.has(slot);
    row.insertCell().textContent = mixed ? 'Wybierz Tak lub Nie' : correctedSlots.has(slot) ? 'Tak' : 'Nie';
    row.insertCell().textContent = correctedSlots.has(slot) ? formatCenterX(correctionX(layouts[active],slot), 'Brak odcinka') : '-';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Usuń punkty E' + slot;
    remove.setAttribute('aria-label', 'Usuń punkty elementu E' + slot);
    remove.onclick = async () => {
      const layout = layouts[active];
      if (!await askEditor('Usuń punkty korekcji E' + slot, 'Usuniesz punkty tego elementu z ułożenia U' + (active + 1) + '. Liczba punktów: ' + count + '.', 'Usuń punkty', {destructive:true})) return;
      for (let i = layout.points.length - 1; i >= 0; i--) {
        if (correctionId(layout.points[i]) === slot) layout.points.splice(i, 1);
      }
      layout.corrected.delete(slot);
      afterPointRemoval();
      window.dispatchEvent(new Event('wj-project-change'));
      status('Usunięto punkty E' + slot + ' z ułożenia ' + (active + 1) + '. Liczba usuniętych punktów: ' + count + '.');
    };
    row.insertCell().append(remove);
  }
  renderLayouts();
  $('robotExport').disabled = points.length === 0;
  $('csv').disabled = !layouts.some(layout => layout.points.length);
}

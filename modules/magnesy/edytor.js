'use strict';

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

function visibleLayout(lay, u) {
  if (editorMode === 'plates') return hasMagnetBeams(lay);
  if (editorMode === 'clamps') return !u || hasMagnetBeams(lay);
  if (editorMode === 'corrections') return slotsForLayout(u, lay).length > 0;
  return true;
}
const recordMagnets = layoutHistory((index, layout) => {
  recipes[index] = layout;
  if (!visibleLayout(layout, index)) editorMode = 'magnets';
  picking = beamSelection = correctionSelection = null;
  $('clickStatus').textContent = '';
  render();
});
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
  recordMagnets(recipes, +$('layout').value, points);
  draw();
}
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
  if (target.closest('#grid .slot-point, #correctionTools, #editCorrection, #correctionSelect, label[for="correctionSelect"], #slotDialog')) return;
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
  $('layoutEmpty').textContent = editorMode === 'plates' ? 'Najpierw przypisz magnesy w zakładce „Rozmieszczenie”.' :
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
  $('comparisonTitle').textContent = inClamps ? 'Rozmieszczenie górnych belek dociskowych' : 'Podgląd zbiorczy poszycia';
  if (inClamps) renderClamps(u);
  const sourceSlots = slotsForLayout(u);
  $('correctionSource').textContent = (outline.correctionSlots ? 'Poszycie' : 'Recepta') + ' · U' + (u + 1) + ' · ' + (sourceSlots.map(s => 'S' + s.number + ' (X ' + csvReal(s.x) + ' mm' + (s.after < 1 ? ', poza siatką' : '') + ')').join(', ') || 'brak szczelin');
  $('correctionEditor').hidden = !choices.length;
  $('correctionPrompt').textContent = !sourceSlots.length ? 'Brak szczelin w tym ułożeniu.' : choices.length ? 'Wybierz korekcję z listy lub kliknij punkt szczeliny.' : 'Kliknij punkt szczeliny na matrycy, aby dodać korekcję.';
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
    o.textContent = side + ' · S' + n + ' · wiersz ' + p.r + ' · ' + String(p.v).replace('.', ',') + ' mm';
    select.append(o);
  });
  const ac = activeCorrection();
  if (ac) select.value = ac.side + ':' + ac.n;
  $('editCorrection').disabled = !ac;
  const total = allAssigned(recipes[u]).size,
    off = effectiveCorrectionOff(recipes[u]).size;
  $('correctionInfo').textContent = 'Magnesy w korekcjach · ' + (total - off) + ' z ' + total + (ac ? ' · Strona ' + ac.side + ', S' + ac.n + ' · N ' + (ac.point.fixed || 'brak') + ', P ' + (ac.point.moving || 'brak') : '');
  const plateMissing = effectivePlateOff(recipes[u]).size,
    plateCount = allAssigned(recipes[u]).size - plateMissing;
  $('plateInfo').textContent = 'Z blaszką · ' + plateCount + ' z ' + (plateCount + plateMissing) + ' · Bez blaszki · ' + plateMissing;
  renderBase();
}
$('showOthers').onchange = draw;
$('sortMagnets').onclick = () => {
  const selected = selectedBeam();
  recordMagnets.batch(() => {
    recipes.forEach(l => ['A', 'B'].forEach(s => {
      l[s].forEach(b => normalizeMagnets(b, s));
      normalizeBeams(l[s]);
    }));
  });
  $('beam').value = recipes[+$('layout').value][$('side').value].indexOf(selected);
  render();
  $('clickStatus').textContent = 'Uporządkowano belki i magnesy. Zmianę możesz cofnąć osobno w każdym ułożeniu.';
  $('clickStatus').className = 'status';
};
$('clearLayout').onclick = async () => {
  if (await askEditor('Wyzeruj ułożenie U' + (+$('layout').value + 1), 'Usuniesz przypisania obu stron i ustawienia docisków. Zmiana obejmie również kolejne ułożenia dziedziczące te ustawienia.', 'Wyzeruj ułożenie', {destructive:true})) {
    const u = Number($('layout').value);
    recipes[u] = emptyLayout();

    syncClamps(recipes);
    render();
    window.dispatchEvent(new Event('wj-project-change'));
  }
};
window.addEventListener('beforeunload', e => {
  if (savedBeforeExit()) return;
  if (recipes.some(hasClamps) || recipes.some(l => ['A', 'B'].some(s => l[s].some(b => b.c) || Object.keys(l.slotPoints[s]).length))) {
    e.preventDefault();
    e.returnValue = '';
  }
});
syncZones();
render();

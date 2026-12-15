$('settings').addEventListener('submit', e => {
  e.preventDefault();
  update();
  if (!valid) return;
  const name = generatorNaming.stem() + '.csv';
  downloadFile(name, exportCSV(), 'text/csv;charset=utf-8');
  $('feedback').textContent = `Przygotowano ${name} · ${records.length} rekordów.`;
});
let fixtureFile = '';
function fixtureLoaded(name) {
  fixtureFile = name;
  $('gridSettings').open = false;
  parent.postMessage({
    type: 'wj-fixture-loaded'
  }, '*');
}
let importSequence = 0;
$('importCSV').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  const seq = ++importSequence;
  try {
    if (file.size > 1000000) throw new Error('Maksymalny rozmiar pliku: 1 MB.');
    const text = await file.text();
    if (seq !== importSequence) return;
    loadCSV(text, file.name);
    dxfState = {
      points: [],
      defaultOrigin: [parseNumber($('startX').value), parseNumber($('startY').value)]
    };
    fixtureLoaded(file.name);
    acceptImport(e.target, file, 'importDXF');
    $('dxfOptions').hidden = true;
  } catch (err) {
    if (seq !== importSequence) return;
    $('importStatus').dataset.error = 'true';
    fileFailure($('importStatus'), file, err);
  } finally {
    if (seq === importSequence) e.target.value = '';
  }
};

let dxfState = {
  fileName: 'punkty.dxf',
  points: [],
  entities: 0,
  counts: {}
};
const dxfHelp = document.createElement('p');
dxfHelp.className = 'hint';
dxfHelp.textContent = 'DXF utworzy siatkę na podstawie wykrytych kwadratów. Podaj współrzędne punktu [1,1], a odstępy między kolumnami i wierszami zostaną odczytane z DXF. Brakujące kwadraty zostaną oznaczone jako wykluczone.';
$('dxfStatus').before(dxfHelp);
$('defaultBase').onclick = () => {
  let origin = dxfState.defaultOrigin;
  if (!origin && dxfState.raw) {
    const cross = bazaDXF.find(dxfState.raw);
    const points = dxfState.points.filter(p => p.source === 'SQUARE');
    origin = cross && points.length ? [bazaDXF.x + Math.max(...points.map(p=>p.x)) - cross.x,
      bazaDXF.y + Math.max(...points.map(p=>p.y)) - cross.y] : [0,0];
  }
  origin ??= [10,15];
  for (const [i,axis] of ['X','Y'].entries()) {
    $('start'+axis).value = origin[i];
    if (dxfState.raw) $('dxfStart'+axis).value = origin[i];
  }
  update();
};
const dxfStart = document.createElement('div');
dxfStart.className = 'dxf-start';
dxfStart.innerHTML = '<label>X punktu [1,1]<input id="dxfStartX" type="text" inputmode="decimal" value="0"></label><label>Y punktu [1,1]<input id="dxfStartY" type="text" inputmode="decimal" value="0"></label>';
$('dxfStatus').before(dxfStart);
$('importDXF').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  const seq = ++importSequence;
  $('dxfOptions').hidden = false;
  $('importStatus').textContent = '';
  try {
    const tolerance = Number($('dxfTolerance').value);
    if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('Tolerancja musi być większa od 0.');
    const text = await file.text();
    if (seq !== importSequence) return;
    const result = extractDXF(text, tolerance);
    dxfState = {
      ...result,
      fileName: file.name,
      raw: text
    };
    dxfGridFromGeometry(result, tolerance, bazaDXF.find(text));
    dxfState.defaultOrigin = [Number($('startX').value), Number($('startY').value)];
    fixtureLoaded(file.name);
    acceptImport(e.target, file, 'importCSV');
    generatorNaming.imported(file.name.replace(/\.dxf$/i, '.csv'));
  } catch (err) {
    if (seq !== importSequence) return;
    $('dxfStatus').dataset.error = 'true';
    fileFailure($('dxfStatus'), file, err);
  } finally {
    e.target.value = '';
  }
};
$('dxfStartX').oninput = () => {
  if (dxfState.points.length) try {
    dxfGridFromGeometry(dxfState, Number($('dxfTolerance').value));
  } catch (err) {
    $('dxfStatus').dataset.error = 'true';
    $('dxfStatus').textContent = err.message;
  }
};
$('dxfStartY').oninput = $('dxfStartX').oninput;
$('dxfTolerance').onchange = () => {
  if (!dxfState.raw) return;
  try {
    const tolerance = Number($('dxfTolerance').value);
    if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('Tolerancja musi być większa od 0.');
    const result = extractDXF(dxfState.raw, tolerance);
    dxfState = {
      ...dxfState,
      ...result
    };
    dxfGridFromGeometry(dxfState, tolerance);
  } catch (err) {
    $('dxfStatus').dataset.error = 'true';
    $('dxfStatus').textContent = err.message;
  }
};

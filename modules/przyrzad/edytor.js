function parseNumber(value) {
  const text = String(value).trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) throw new Error('Wpisz poprawną liczbę.');
  const n = Number(text);
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw new Error('Wartość musi mieścić się w zakresie od −1 000 000 000 do 1 000 000 000.');
  return n;
}
const $ = id => document.getElementById(id),
  keys = ['columns', 'rows', 'startX', 'startY', 'stepX', 'stepY', 'base'];
const gapValues = {
    X: [],
    Y: []
  },
  excluded = new Set();
let originalPoints = [],
  xs = [],
  ys = [],
  records = [],
  valid = false;
function renderGaps(axis) {
  const count = Number($(axis === 'X' ? 'columns' : 'rows').value),
    base = Number($('base').value),
    limit = axis === 'X' ? 100 : 30;
  $('custom' + axis).hidden = $('mode' + axis).value !== 'custom';
  const container = $('gaps' + axis);
  container.replaceChildren();
  if (!Number.isInteger(count) || count < 1 || count > limit) {
    $('count' + axis).textContent = 'Sprawdź rozmiar siatki';
    return;
  }
  $('count' + axis).textContent = `${count - 1} odstępów`;
  if (count === 1) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Jeden punkt na osi — nie potrzeba odstępów.';
    container.append(p);
  }
  for (let i = 0; i < count - 1; i++) {
    if (gapValues[axis][i] === undefined) gapValues[axis][i] = $('step' + axis).value;
    const label = document.createElement('label'),
      text = document.createElement('span'),
      input = document.createElement('input');
    text.textContent = `${axis === 'X' ? 'Kolumny' : 'Wiersze'} ${i + base} → ${i + base + 1}`;
    input.value = gapValues[axis][i];
    input.inputMode = 'decimal';
    input.setAttribute('aria-label', `Odstęp ${axis}: ${text.textContent}`);
    input.addEventListener('input', () => {
      gapValues[axis][i] = input.value;
      update();
    });
    label.append(text, input);
    container.append(label);
  }
}
for (const axis of ['X', 'Y']) {
  $('mode' + axis).addEventListener('change', () => {
    renderGaps(axis);
    update();
  });
  $('fill' + axis).addEventListener('click', () => {
    const count = Number($(axis === 'X' ? 'columns' : 'rows').value);
    for (let i = 0; i < count - 1; i++) gapValues[axis][i] = $('step' + axis).value;
    renderGaps(axis);
    update();
  });
}
function refresh() {
  valid = false;
  records = [];
  try {
    if (!xs.length || !ys.length) throw new Error('Sprawdź parametry siatki.');
    records = buildRecords();
    valid = true;
    $('error').hidden = true;
  } catch (e) {
    $('error').textContent = e.message;
    $('error').hidden = false;
  }
  $('download').disabled = !valid;
  $('feedback').textContent = '';
  syncExclusions();
  plot();
}
function emptyGrid() {
  return ['columns', 'rows'].every(id => $(id).value.trim() === '0');
}
window.addEventListener('message', event => {
  if (event.source === parent && event.data?.type === 'wj-resume') $('gridSettings').open = false;
});
$('editGrid').onclick = () => {
  $('gridSettings').open = true;
  $('columns').focus();
  $('columns').select();
};
function update() {
  $('gridStart').hidden = !emptyGrid();
  if (emptyGrid()) {
    originalPoints = []; xs = []; ys = []; records = [];
    valid = false;
    excluded.clear();
    $('download').disabled = $('restorePoints').disabled = true;
    $('error').hidden = true;
    $('dimensions').textContent = '0 × 0';
    $('total').textContent = '0';
    $('first').textContent = $('last').textContent = '—';
    syncExclusions();
    $('feedback').textContent = '';
    plot();
    return;
  }
  try {
    originalPoints = generate(raw());
    xs = [...new Map(originalPoints.map(p => [p[0], p[2]])).values()];
    ys = [...new Map(originalPoints.map(p => [p[1], p[3]])).values()];
    axisCheck(xs, 'X');
    axisCheck(ys, 'Y');
    const describe = p => `X ${format(p[2])} / Y ${format(p[3])}`;
    $('first').textContent = describe(originalPoints[0]);
    $('last').textContent = describe(originalPoints.at(-1));
    $('total').textContent = originalPoints.length;
    $('dimensions').textContent = `${xs.length} × ${ys.length}`;
    refresh();
  } catch (e) {
    xs = [];
    ys = [];
    records = [];
    valid = false;
    $('download').disabled = true;
    $('error').hidden = false;
    $('error').textContent = e.message;
    $('total').textContent = '—';
    $('dimensions').textContent = 'Sprawdź dane';
    $('first').textContent = '—';
    $('last').textContent = '—';
    syncExclusions();
    plot();
  }
}
function syncExclusions() {
  const count = records.filter(row => row[0] === 'WYKLUCZENIE').length;
  $('excludedCount').textContent = valid ? count + ' z ' + xs.length * ys.length : 'Brak siatki';
  $('restorePoints').disabled = !valid || !count;
  $('restorePoints').textContent = count ? 'Przywróć wszystkie (' + count + ')' : 'Przywróć wszystkie';
  updatePointControls();
}
function updatePointControls() {
  const column = $('excludeColumn'), row = $('excludeRow');
  const feedback = $('excludeFeedback'), button = $('togglePoint');
  column.max = xs.length;
  row.max = ys.length;
  column.disabled = row.disabled = !valid;
  const c = column.valueAsNumber, r = row.valueAsNumber;
  const inRange = valid && Number.isInteger(c) && Number.isInteger(r) &&
    c >= 1 && c <= xs.length && r >= 1 && r <= ys.length;
  const off = inRange && excluded.has((c - 1) + ':' + (r - 1));
  button.disabled = !inRange;
  button.textContent = off ? 'Przywróć punkt' : 'Wyklucz punkt';
  feedback.dataset.state = !inRange ? 'invalid' : off ? 'off' : 'active';
  feedback.textContent = !valid ? 'Najpierw ustaw siatkę.' :
    !inRange ? 'Kolumna 1–' + xs.length + ' · Wiersz 1–' + ys.length :
    'Punkt [' + c + ', ' + r + '] · ' + (off ? 'wykluczony' : 'aktywny');
}
$('restorePoints').onclick = () => {
  if (!confirm('Przywrócić wszystkie wykluczone punkty siatki?')) return;
  excluded.clear();
  refresh();
};
$('togglePoint').onclick = () => {
  updatePointControls();
  if (!$('togglePoint').disabled) flipPoint($('excludeColumn').valueAsNumber - 1, $('excludeRow').valueAsNumber - 1);
};
for (const input of [$('excludeColumn'), $('excludeRow')]) {
  input.oninput = updatePointControls;
  input.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) $('togglePoint').click();
  };
}
for (const k of keys) $(k).addEventListener('input', () => {
  if (['columns', 'rows', 'base'].includes(k)) {
    renderGaps('X');
    renderGaps('Y');
  }
  update();
});
// Remove selections outside a deliberately resized grid, so they do not reappear later.
for (const id of ['columns', 'rows']) $(id).addEventListener('change', () => {
  const c = Number($('columns').value),
    r = Number($('rows').value);
  if (Number.isInteger(c) && c >= 1 && c <= 100 && Number.isInteger(r) && r >= 1 && r <= 30) {
    for (const key of excluded) {
      const [a, b] = key.split(':').map(Number);
      if (a >= c || b >= r) excluded.delete(key);
    }
    update();
  }
});
$('decimal').onchange = () => {
  $('feedback').textContent = '';
};
$('settings').addEventListener('submit', e => {
  e.preventDefault();
  update();
  if (!valid) return;
  const name = generatorNaming.stem() + '.csv';
  const url = URL.createObjectURL(new Blob([exportCSV()], {
    type: 'text/csv;charset=utf-8'
  }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('feedback').textContent = `Przygotowano ${name} — ${records.length} rekordów.`;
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
    $('dxfOptions').hidden = true;
  } catch (err) {
    if (seq !== importSequence) return;
    $('importStatus').dataset.error = 'true';
    $('importStatus').textContent = err.message + ' Bieżący układ nie został zmieniony.';
  } finally {
    if (seq === importSequence) e.target.value = '';
  }
};
$('viewScale').onchange = () => plot();
let resizeFrame = 0;
if (typeof ResizeObserver !== 'undefined') {
  const observer = new ResizeObserver(resizePlot);
  observer.observe($('plot').parentElement);
} else if (typeof window !== 'undefined') {
  window.addEventListener('resize', resizePlot);
}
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
    generatorNaming.imported(file.name.replace(/\.dxf$/i, '.csv'));
  } catch (err) {
    if (seq !== importSequence) return;
    $('dxfStatus').dataset.error = 'true';
    $('dxfStatus').textContent = err.message;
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
renderGaps('X');
renderGaps('Y');
update();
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

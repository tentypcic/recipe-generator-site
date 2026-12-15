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
    p.textContent = 'Dla jednego punktu odstęp nie jest potrzebny.';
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
let historyGrid = '';
const exclusionHistory = selectionHistory(keys => {
  for (const key of keys) {
    if (excluded.has(key)) excluded.delete(key);
    else excluded.add(key);
  }
  refresh();
}, 'zmianę wykluczeń');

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
  const signature = JSON.stringify(raw());
  if (signature !== historyGrid) exclusionHistory.clear();
  historyGrid = signature;
  $('gridStart').hidden = !emptyGrid();
  if (emptyGrid()) {
    originalPoints = []; xs = []; ys = []; records = [];
    valid = false;
    excluded.clear();
    $('download').disabled = $('restorePoints').disabled = true;
    $('error').hidden = true;
    $('dimensions').textContent = '0 × 0';
    $('total').textContent = '0';
    $('first').textContent = $('last').textContent = '-';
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
    $('total').textContent = '-';
    $('dimensions').textContent = 'Sprawdź dane';
    $('first').textContent = '-';
    $('last').textContent = '-';
    syncExclusions();
    plot();
  }
}
function syncExclusions() {
  const points = records.filter(row => row[0] === 'WYKLUCZENIE');
  const count = points.length;
  $('excludeFeedback').textContent = points.map(([, , c, r]) => '[' + c + ',\u00a0' + r + ']').join('  ');
  $('excludedCount').textContent = valid ? count + ' z ' + xs.length * ys.length : 'Brak siatki';
  $('restorePoints').disabled = !valid || !count;
  $('restorePoints').textContent = count ? 'Przywróć wszystkie (' + count + ')' : 'Przywróć wszystkie';
  updatePointControls();
}
function updatePointControls() {
  const column = $('excludeColumn'), row = $('excludeRow');
  const feedback = $('pointRange'), button = $('togglePoint');
  column.max = xs.length;
  row.max = ys.length;
  column.disabled = row.disabled = !valid;
  const c = column.valueAsNumber, r = row.valueAsNumber;
  const inRange = valid && Number.isInteger(c) && Number.isInteger(r) &&
    c >= 1 && c <= xs.length && r >= 1 && r <= ys.length;
  const off = inRange && excluded.has((c - 1) + ':' + (r - 1));
  button.disabled = !inRange;
  button.textContent = off ? 'Przywróć punkt' : 'Wyklucz punkt';
  feedback.textContent = !valid ? 'Najpierw ustaw siatkę.' :
    !inRange ? 'Kolumna 1–' + xs.length + ' · Wiersz 1–' + ys.length : '';

}
$('restorePoints').onclick = async () => {
  if (!await askEditor('Przywróć punkty siatki', 'Wszystkie wykluczone punkty będą ponownie dostępne. Liczba punktów: ' + excluded.size + '.', 'Przywróć wszystkie')) return;
  exclusionHistory.change([...excluded]);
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
$('viewScale').onchange = () => plot();
let resizeFrame = 0;
if (typeof ResizeObserver !== 'undefined') {
  const observer = new ResizeObserver(resizePlot);
  observer.observe($('plot').parentElement);
} else if (typeof window !== 'undefined') {
  window.addEventListener('resize', resizePlot);
}
renderGaps('X');
renderGaps('Y');
update();

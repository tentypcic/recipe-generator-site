const $ = id => document.getElementById(id);
let highlight = null,
  axisHits = [];
let pins = [],
  v = {
    s: 1,
    x: 0,
    y: 0
  },
  drag = null,
  dirty = false;
const c = $('canvas'),
  ctx = c.getContext('2d');
let selectedDXFPoints = [],
  baseId = null,
  importedCross = null,
  crossBase = null,
  baseMode = false;
function readyDXF() {
  const ready = pins.length > 0 && selectedDXFPoints.length > 0;
  $('applyDXF').disabled = !ready;
  $('applyDXF').classList.toggle('primary', ready);
}
$('fullDXF').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const text = await f.text(),
      next = poolFromDXF(readCircles(text)),
      cross = bazaDXF.find(text);
    if (dirty && !confirm('Zastąpić niezapisaną receptę pełnym DXF?')) return;
    pins = next;
    dirty = false;
    setHighlight(null);
    baseId = null;
    importedCross = cross;
    crossBase = cross;
    baseMode = false;
    $('baseX').value = cross ? bazaDXF.x : 0;
    $('baseY').value = cross ? bazaDXF.y : 0;
    baseUI();
    ['save', 'all', 'none'].forEach(id => $(id).disabled = false);
    $('error').textContent = '';
    generatorNaming.imported(f.name.replace(/\.dxf$/i, '') + '_recepta');
    table();
    fit();
    readyDXF();
    $('matchStatus').textContent = 'Pełna pula: ' + pins.length + ' pinów.';
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    e.target.value = '';
  }
};
$('selectedDXF').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    selectedDXFPoints = readCircles(await f.text());
    $('error').textContent = '';
    $('matchStatus').textContent = 'Wybór DXF: ' + selectedDXFPoints.length + ' pinów. Kliknij „Zastosuj wybór z DXF”.';
    readyDXF();
  } catch (err) {
    selectedDXFPoints = [];
    readyDXF();
    $('error').textContent = err.message;
  }
  e.target.value = '';
};
$('applyDXF').onclick = () => {
  const dx = 0,
    dy = 0;
  const r = matchDXF(pins, selectedDXFPoints, dx, dy);
  $('matchStatus').textContent = 'Dopasowane: ' + r.found.size + ' / ' + selectedDXFPoints.length + ' • Brak: ' + r.missing + ' • Niejednoznaczne: ' + r.ambiguous;
  if (r.missing || r.ambiguous) {
    $('error').textContent = 'Nie zmieniono wyboru. Sprawdź zgodność rysunków i ich oryginalnych współrzędnych.';
    return;
  }
  pins.forEach(p => p.on = r.found.has(p.id));
  dirty = true;
  $('error').textContent = '';
  update();
};
$('pinCSV').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = parsePinCSV(await file.text());
    if (dirty && !confirm('Zastąpić niezapisaną receptę plikiem CSV?')) return;
    pins = next;
    selectedDXFPoints = [];
    importedCross = null;
    baseId = null;
    crossBase = null;
    baseMode = false;
    dirty = false;
    setHighlight(null);
    $('baseX').value = $('baseY').value = 0;
    generatorNaming.imported(file.name.replace(/\.csv$/i, ''));
    $('all').disabled = $('none').disabled = false;
    $('error').textContent = '';
    $('matchStatus').textContent = 'Wczytano współrzędne i wybór pinów z CSV.';
    baseUI();
    table();
    fit();
    readyDXF();
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    e.target.value = '';
  }
};
$('chooseBase').onclick = () => {
  baseMode = !baseMode;
  baseUI();
};
$('defaultBase').onclick = () => {
  baseId = null;
  crossBase = importedCross;
  baseMode = false;
  $('baseX').value = importedCross ? bazaDXF.x : 0;
  $('baseY').value = importedCross ? bazaDXF.y : 0;
  dirty = true;
  baseUI();
  table();
  draw();
};
$('resetBase').onclick = () => {
  crossBase = null;
  baseId = null;
  baseMode = false;
  dirty = true;
  baseUI();
  table();
};
for (const id of ['baseX', 'baseY']) $(id).oninput = () => {
  dirty = true;
  baseUI();
  if (validBase()) {
    $('error').textContent = '';
    table();
  } else $('error').textContent = 'Wpisz poprawne X i Y bazy przed eksportem.';
};
function update() {
  $('status').textContent = 'Aktywne: ' + pins.filter(p => p.on).length + ' / ' + pins.length;
  draw();
  document.querySelectorAll('#body input').forEach((el, i) => {
    el.checked = pins[i].on;
    el.closest('tr').classList.toggle('on', pins[i].on);
  });
}
function table() {
  $('body').innerHTML = outputPins().map((p, i) => '<tr><td><input type="checkbox" aria-label="Aktywny pin ' + p.id + '" data-i="' + i + '"></td><td>' + p.id + '</td><td>' + p.col + '</td><td>' + p.row + '</td><td>' + p.x + '</td><td>' + p.y + '</td></tr>').join('');
  update();
}
$('body').onchange = e => {
  if (e.target.dataset.i !== undefined) {
    pins[Number(e.target.dataset.i)].on = e.target.checked;
    dirty = true;
    update();
  }
};
$('all').onclick = () => {
  pins.forEach(p => p.on = true);
  dirty = true;
  update();
};
$('none').onclick = () => {
  pins.forEach(p => p.on = false);
  dirty = true;
  update();
};
$('fit').onclick = fit;
$('labels').onchange = draw;
$('grid').onchange = draw;
$('clearHighlight').onclick = () => setHighlight(null);
c.onpointerdown = e => {
  drag = {
    x: e.clientX,
    y: e.clientY,
    ox: v.x,
    oy: v.y,
    moved: false
  };
  c.setPointerCapture(e.pointerId);
};
c.onpointermove = e => {
  const r = c.getBoundingClientRect();
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved && $('panLock').getAttribute('aria-pressed') !== 'true') {
      v.x = drag.ox + dx;
      v.y = drag.oy + dy;
      draw();
    }
  } else {
    const axis = axisHit(e.clientX - r.left, e.clientY - r.top),
      p = hit(e.clientX - r.left, e.clientY - r.top);
    if (axis) {
      c.style.cursor = 'pointer';
      $('info').textContent = 'Kliknij, aby podświetlić ' + (axis.key === 'col' ? 'kolumnę ' : 'wiersz ') + axis.n;
      return;
    }
    c.style.cursor = p ? 'pointer' : $('panLock').getAttribute('aria-pressed') === 'true' ? 'default' : 'grab';
    $('info').textContent = p ? 'Pin ' + p.id + ' | Kolumna ' + p.col + ' | Wiersz ' + p.row + ' | X=' + outputPoint(p).x + ' | Y=' + outputPoint(p).y + ' | ' + (p.on ? 'Aktywny' : 'Nieaktywny') : '';
  }
};
c.onpointerup = e => {
  if (drag && !drag.moved) {
    const r = c.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top,
      axis = axisHit(x, y);
    if (axis) {
      setHighlight(highlight?.key === axis.key && highlight.n === axis.n ? null : axis);
      drag = null;
      return;
    }
    const p = hit(x, y);
    if (p) {
      if (baseMode) {
        crossBase = null;
        baseId = p.id;
        baseMode = false;
        dirty = true;
        baseUI();
        table();
      } else {
        p.on = !p.on;
        dirty = true;
        update();
      }
    }
  }
  drag = null;
};
c.onpointercancel = () => drag = null;
$('pinZoomIn').onclick = () => zoomPins(1.2);
$('pinZoomOut').onclick = () => zoomPins(1 / 1.2);
c.addEventListener('wheel', e => {
  e.preventDefault();
  const r = c.getBoundingClientRect();
  zoomPins(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
}, {
  passive: false
});
$('save').onclick = () => {
  if (!validBase()) return;
  const url = URL.createObjectURL(new Blob([csv(outputPins())], {
    type: 'text/csv;charset=utf-8'
  }));
  const a = document.createElement('a');
  a.href = url;
  a.download = generatorNaming.stem() + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dirty = false;
};
window.addEventListener('beforeunload', e => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
new ResizeObserver(() => {
  if (fitPending || (fittedPins && v.s === fittedPins.s && v.x === fittedPins.x && v.y === fittedPins.y)) fit();
  else draw();
}).observe(c);
draw();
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

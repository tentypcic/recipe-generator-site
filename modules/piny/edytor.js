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
const pinHistory = selectionHistory(changed => {
  for (const pin of changed) pin.on = !pin.on;
  dirty = true;
  update();
}, 'wybór pinów');

$('body').onchange = e => {
  const pin = pins[e.target.dataset.i];
  if (pin && pin.on !== e.target.checked) pinHistory.change([pin]);
};
$('all').onclick = () => pinHistory.change(pins.filter(pin => !pin.on));
$('none').onclick = () => pinHistory.change(pins.filter(pin => pin.on));
window.addEventListener('beforeunload', e => {
  if (savedBeforeExit()) return;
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

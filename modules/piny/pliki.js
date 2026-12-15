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
    if (dirty && !await askEditor('Wczytaj pulę pinów', 'Utracisz niezapisane zmiany w bieżącym wyborze pinów.', 'Wczytaj DXF', {file:f.name})) return;
    pinHistory.clear();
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
    acceptImport(e.target, f, 'pinCSV');
    $('matchStatus').textContent = 'Pełna pula: ' + pins.length + ' pinów.';
  } catch (err) {
    fileFailure($('error'), f, err);
  } finally {
    e.target.value = '';
  }
};
$('selectedDXF').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    selectedDXFPoints = readCircles(await f.text());
    acceptImport(e.target, f);
    $('error').textContent = '';
    $('matchStatus').textContent = 'Wybór DXF: ' + selectedDXFPoints.length + ' pinów. Kliknij „Zastosuj wybór z DXF”.';
    readyDXF();
  } catch (err) {
    fileFailure($('error'), f, err);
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
  $('error').textContent = '';
  pinHistory.change(pins.filter(pin => pin.on !== r.found.has(pin.id)));
};
$('pinCSV').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = parsePinCSV(await file.text());
    if (dirty && !await askEditor('Wczytaj piny z CSV', 'Utracisz niezapisane zmiany w bieżącym wyborze pinów.', 'Wczytaj CSV', {file:file.name})) return;
    pinHistory.clear();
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
    acceptImport(e.target, file, 'fullDXF', 'selectedDXF');
    $('matchStatus').textContent = 'Wczytano współrzędne i wybór pinów z CSV.';
    baseUI();
    table();
    fit();
    readyDXF();
  } catch (err) {
    fileFailure($('error'), file, err);
  } finally {
    e.target.value = '';
  }
};

$('save').onclick = () => {
  if (!validBase()) return;
  downloadFile(generatorNaming.stem() + '.csv', csv(outputPins()), 'text/csv;charset=utf-8');
  dirty = false;
};

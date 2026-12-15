function collect() {
  if (!validBase()) throw Error('Sprawdź bazę pinów.');
  return {
    csv: csv(pins),
    baseId,
    crossBase,
    importedCross,
    x: $('baseX').value,
    y: $('baseY').value,
    selected: selectedDXFPoints
  };
}
function restore(v) {
  const header = 'Pin;Nr Kolumny;Nr Wiersza;X;Y;Aktywny';
  pinHistory.clear();
  pins = v.csv.trim() === header ? [] : parsePinCSV(v.csv);
  if (v.baseId !== null && !pins.some(p => p.id === v.baseId)) throw Error('Błędny pin bazowy.');
  if (!Array.isArray(v.selected) || !v.selected.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw Error('Błędne punkty DXF.');
  crossBase = v.crossBase ?? null;
  if (crossBase && (!Number.isFinite(crossBase.x) || !Number.isFinite(crossBase.y) || v.baseId !== null)) throw Error('Błędna baza DXF.');
  importedCross = Object.hasOwn(v,'importedCross') ? v.importedCross : crossBase || undefined;
  if (importedCross && ![importedCross.x, importedCross.y].every(Number.isFinite)) throw Error('Błędna domyślna baza pinów.');
  baseId = v.baseId;
  selectedDXFPoints = v.selected;
  $('baseX').value = v.x;
  $('baseY').value = v.y;
  if (!validBase()) throw Error('Błędna baza.');
  baseUI();
  readyDXF();
  setHighlight(null);
  if (!pins.length) $('matchStatus').textContent = 'Zaznacz piny na rysunku lub wczytaj drugi DXF.';
  if (pins.length) $('matchStatus').textContent = 'Piny z projektu · ' + pins.length +
    (selectedDXFPoints.length ? ' · Wybór DXF dostępny' : '');
  $('all').disabled = $('none').disabled = !pins.length;
  table();
  fit();
}
connectProject({
  exportFile() {
    if (!pins.length) throw Error('Wczytaj pulę pinów z DXF lub CSV.');
    if (!validBase()) throw Error('Sprawdź współrzędne bazy.');
    return {text: csv(outputPins()), active: activePinsForPreview().pins, warning: pins.some(p => p.on) ? '' : 'Brak aktywnych pinów.'};
  },
  summary: () => pins.length ? 'Aktywne ' + pins.filter(p => p.on).length + ' z ' + pins.length : '',
  collect,
  restore,
  layers: {
    'wj-read-pins': activePinsForPreview
  }
});

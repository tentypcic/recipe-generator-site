function validBase() {
  return baseId === null && !crossBase || ['baseX', 'baseY'].every(id => $(id).value !== '' && Number.isFinite(Number($(id).value)));
}
function outputPoint(p) {
  const b = crossBase || pins.find(q => q.id === baseId);
  if (!b) return {
    ...p
  };
  const round = n => Number(n.toFixed(6));
  return {
    ...p,
    x: round(p.x - b.x + Number($('baseX').value)),
    y: round(p.y - b.y + Number($('baseY').value))
  };
}
function outputPins() {
  return pins.map(outputPoint);
}
function activePinsForPreview() {
  if (!validBase()) return {
    pins: [],
    error: 'Uzupełnij współrzędne bazy w zakładce „Piny”.'
  };
  const active = pins.filter(p => p.on).map(outputPoint).map(({
    id,
    x,
    y
  }) => ({
    id,
    x,
    y
  }));
  return {
    pins: active
  };
}
function baseUI() {
  $('pinAction').textContent = baseMode ? 'Wskaż pin bazowy na rysunku.' : 'Kliknij pin, aby zmienić jego aktywność.';
  const b = crossBase || pins.find(p => p.id === baseId);
  $('baseRawX').value = b ? b.x.toFixed(3) : '';
  $('baseRawY').value = b ? b.y.toFixed(3) : '';
  $('baseX').disabled = $('baseY').disabled = !b;
  $('defaultBase').disabled = !pins.length || importedCross === undefined;
  $('defaultBase').title = importedCross === undefined ? 'Wczytaj pełną pulę DXF, aby odtworzyć bazę.' : '';
  $('chooseBase').disabled = !pins.length;
  $('resetBase').disabled = !b && !baseMode;
  $('chooseBase').textContent = baseMode ? 'Anuluj wybór bazy' : 'Wybierz pin bazowy';
  $('baseInfo').textContent = baseMode ? 'Kliknij pin na podglądzie — nie zmieni to jego aktywności.' : crossBase ? 'Baza: krzyż DXF 100 × 100 mm' : b ? 'Baza: pin ' + b.id : 'Baza nieustawiona — współrzędne oryginalne DXF.';
  $('save').disabled = !pins.length || !validBase();
}

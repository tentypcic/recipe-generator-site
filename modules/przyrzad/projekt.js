function collect() {
  if (emptyGrid()) return {empty: true, settings: raw(), decimal: $('decimal').value};
  return {
    fixtureFile,
    defaultOrigin: dxfState.defaultOrigin,
    csv: exportCSV(),
    decimal: $('decimal').value,
    source: dxfState.raw ? {
      raw: dxfState.raw,
      fileName: dxfState.fileName,
      x: $('dxfStartX').value,
      y: $('dxfStartY').value,
      tolerance: $('dxfTolerance').value
    } : null
  };
}
function restore(v) {
  if (v.empty === true) {
    for (const key of keys) if (v.settings?.[key] !== undefined) $(key).value = v.settings[key];
    $('columns').value = $('rows').value = '0';
    fixtureFile = '';
    dxfState = {points: []};
    $('dxfOptions').hidden = true;
    $('decimal').value = v.decimal ?? ',';
    for (const axis of ['X','Y']) {
      gapValues[axis] = [];
      $('mode' + axis).value = Array.isArray(v.settings?.['gaps' + axis]) ? 'custom' : 'uniform';
      if (!$('mode' + axis).value) $('mode' + axis).selectedIndex = 0;
      renderGaps(axis);
    }
    update();
    return;
  }
  if (v.source) {
    const s = v.source,
      t = Number(s.tolerance);
    $('dxfTolerance').value = s.tolerance;
    $('dxfStartX').value = s.x;
    $('dxfStartY').value = s.y;
    dxfState = {
      ...extractDXF(s.raw, t),
      raw: s.raw,
      fileName: s.fileName
    };
    $('dxfOptions').hidden = false;
  }
  loadCSV(v.csv, '');
  dxfState.defaultOrigin = v.defaultOrigin ?? dxfState.defaultOrigin;
  fixtureFile = v.fixtureFile || v.source?.fileName || '';
  $('decimal').value = v.decimal;
}
connectProject({
  exportFile() {
    if (!valid) throw Error('Ustaw poprawną siatkę i sprawdź odstępy.');
    return {text: exportCSV(), bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]};
  },
  summary: () => valid ? 'Siatka ' + $('columns').value + ' × ' + $('rows').value :
    emptyGrid() ? '' : 'Sprawdź parametry',
  collect,
  restore,
  actions: {
    fixture: () => valid ? {
      name: fixtureFile || 'Siatka ręczna',
      text: exportCSV()
    } : null
  }
});

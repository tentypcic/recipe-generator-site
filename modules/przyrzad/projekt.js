function collect() {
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
  collect,
  restore,
  actions: {
    fixture: () => fixtureFile ? {
      name: fixtureFile,
      text: exportCSV()
    } : null
  }
});

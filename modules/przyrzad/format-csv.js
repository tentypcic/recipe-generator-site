function exportCSV() {
  if (!valid) throw new Error('Popraw dane przed eksportem.');
  const d = $('decimal').value;
  return 'Typ;Numer;X;Y\r\n' + records.map(row => row.map(v => typeof v === 'number' ? format(v, d) : v).join(';')).join('\r\n') + '\r\n';
}
function loadCSV(text, name) {
  const result = parseGridCSV(text);
  const p = configFromAxes(result.x, result.y);
  p.base = 1;
  p.includeAxes = false;
  const test = generate(p);
  axisCheck([...new Map(test.map(a => [a[0], a[2]])).values()], 'X');
  axisCheck([...new Map(test.map(a => [a[1], a[3]])).values()], 'Y');
  for (const k of keys) $(k).value = p[k];
  $('decimal').value = result.decimal;
  exclusionHistory.clear();
  excluded.clear();
  result.excluded.forEach(k => excluded.add(k));
  for (const axis of ['X', 'Y']) {
    const v = p['gaps' + axis];
    gapValues[axis] = v.map(String);
    $('mode' + axis).value = v.every(n => n === v[0]) ? 'uniform' : 'custom';
    renderGaps(axis);
  }
  if (name) generatorNaming.imported(name);
  update();
  $('importStatus').dataset.error = 'false';
  $('importStatus').textContent = `Wczytano ${result.count} rekordów. Wykluczenia: ${excluded.size}.`;
}

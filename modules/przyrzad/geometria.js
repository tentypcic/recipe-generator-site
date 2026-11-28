function generate(raw) {
  const p = {};
  for (const k of ['columns', 'rows', 'startX', 'startY', 'base']) p[k] = parseNumber(raw[k]);
  if (!Number.isInteger(p.columns) || p.columns < 1 || p.columns > 100) throw new Error('Liczba kolumn musi być całkowita, od 1 do 100.');
  if (!Number.isInteger(p.rows) || p.rows < 1 || p.rows > 30) throw new Error('Liczba wierszy musi być całkowita, od 1 do 30.');
  if (p.base !== 0 && p.base !== 1) throw new Error('Indeks początkowy musi wynosić 0 lub 1.');
  function axis(count, start, step, gaps, label) {
    if (gaps !== undefined && (!Array.isArray(gaps) || gaps.length !== count - 1)) throw new Error(`Wymagane odstępy ${label}: ${count - 1}.`);
    const out = [start];
    let sum = start;
    for (let i = 0; i < count - 1; i++) {
      let gap;
      try {
        gap = parseNumber(gaps === undefined ? step : gaps[i]);
      } catch {
        throw new Error(`Nieprawidłowy odstęp ${label} między ${i + p.base} a ${i + p.base + 1}.`);
      }
      sum -= gap;
      const rounded = Number(sum.toFixed(6));
      if (Math.abs(rounded) > 1e9) throw new Error('Współrzędne końcowe przekraczają zakres ±1 000 000 000.');
      out.push(rounded);
    }
    return out.map(v => Number(v.toFixed(6)));
  }
  const xs = axis(p.columns, p.startX, raw.stepX, raw.gapsX, 'X'),
    ys = axis(p.rows, p.startY, raw.stepY, raw.gapsY, 'Y');
  const result = [];
  for (let c = 0; c < p.columns; c++) for (let r = 0; r < p.rows; r++) result.push([c + p.base, r + p.base, xs[c], ys[r]]);
  if (raw.includeAxes) {
    if (p.base !== 1) throw new Error('Dodatkowe osie wymagają indeksowania od 1.');
    for (let c = 0; c < p.columns; c++) result.push([c + 1, 0, xs[c], 0]);
    for (let r = 0; r < p.rows; r++) result.push([0, r + 1, 0, ys[r]]);
    result.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return result;
}
function format(n, decimal = ',') {
  return String(Object.is(n, -0) ? 0 : n).replace('.', decimal);
}
function raw() {
  const out = Object.fromEntries(keys.map(k => [k, $(k).value]));
  out.base = 1;
  for (const a of ['X', 'Y']) if ($('mode' + a).value === 'custom') out['gaps' + a] = gapValues[a].slice(0, Math.max(0, Number($(a === 'X' ? 'columns' : 'rows').value) - 1));
  return out;
}
function axisCheck(values, label) {
  let sign = 0;
  for (let i = 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (!delta || sign && Math.sign(delta) !== sign) throw new Error(`Odstępy ${label} muszą być niezerowe i mieć jednakowy znak.`);
    sign = Math.sign(delta);
  }
}
function buildRecords() {
  const out = xs.map((x, i) => ['KOLUMNA', i + 1, x, '']);
  ys.forEach((y, i) => out.push(['WIERSZ', i + 1, '', y]));
  [...excluded].map(s => s.split(':').map(Number)).filter(([c, r]) => c < xs.length && r < ys.length).sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([c, r], i) => out.push(['WYKLUCZENIE', i + 1, c + 1, r + 1]));
  return out;
}
function flipPoint(c, r) {
  const key = `${c}:${r}`;
  if (excluded.has(key)) excluded.delete(key);else excluded.add(key);
  $('excludeFeedback').textContent = `Pole [${c + 1}, ${r + 1}]: ${excluded.has(key) ? 'wykluczone' : 'aktywne'}.`;
  refresh();
}
function configFromAxes(x, y) {
  const gaps = v => v.slice(1).map((n, i) => Number((v[i] - n).toFixed(6)));
  return {
    columns: x.length,
    rows: y.length,
    base: 1,
    startX: x[0],
    startY: y[0],
    stepX: gaps(x)[0] ?? 10,
    stepY: gaps(y)[0] ?? 10,
    gapsX: gaps(x),
    gapsY: gaps(y)
  };
}

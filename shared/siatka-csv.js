function parseNumber(value) {
  const text = String(value).trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) throw new Error('Wpisz poprawną liczbę.');
  const n = Number(text);
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw new Error('Wartość musi mieścić się w zakresie od −1 000 000 000 do 1 000 000 000.');
  return n;
}

function axisCheck(values, label) {
  let sign = 0;
  for (let i = 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    if (!delta || sign && Math.sign(delta) !== sign) throw new Error(`Odstępy ${label} muszą być niezerowe i mieć jednakowy znak.`);
    sign = Math.sign(delta);
  }
}

function parseGridCSV(text) {
  if (text.length > 1000000) throw new Error('Maksymalny rozmiar pliku: 1 MB.');
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r\n|\n|\r/);
  const header = lines.shift().trim().toLowerCase();
  if (header !== 'typ;numer;x;y') throw new Error('Wymagany nagłówek Typ;Numer;X;Y.');
  const groups = {
    KOLUMNA: new Map(),
    WIERSZ: new Map(),
    WYKLUCZENIE: new Map()
  };
  let decimal = '.',
    count = 0;
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const f = line.split(';').map(s => s.trim());
    if (f.length !== 4) throw new Error(`Linia ${i + 2}: wymagane 4 pola.`);
    const type = f[0].toUpperCase();
    if (!Object.hasOwn(groups, type)) throw new Error(`Linia ${i + 2}: nieznany typ.`);
    if (type === 'WIERSZ') {
      if (f[2] !== '') throw new Error(`Linia ${i + 2}: dla WIERSZ pole X powinno być puste.`);
      [f[2], f[3]] = [f[3], f[2]];
    }
    const n = parseNumber(f[1]),
      v = parseNumber(f[2]);
    if (!Number.isInteger(n) || n < 1 || groups[type].has(n)) throw new Error(`Linia ${i + 2}: błędny lub powtórzony numer.`);
    if (Math.abs(v - Number(v.toFixed(6))) > 1e-9) throw new Error('Maksymalna dokładność: 6 miejsc po przecinku.');
    let v2 = '';
    if (type === 'WYKLUCZENIE') v2 = parseNumber(f[3]);else if (f[3] !== '') throw new Error(`Linia ${i + 2}: Nieużywana współrzędna powinna być pusta.`);
    groups[type].set(n, [v, v2]);
    if (f[2].includes(',')) decimal = ',';
    count++;
  });
  for (const [type, map] of Object.entries(groups)) {
    const ids = [...map.keys()].sort((a, b) => a - b);
    if (ids.some((n, i) => n !== i + 1)) throw new Error(`${type}: numeracja musi być ciągła od 1.`);
  }
  const values = t => [...groups[t]].sort((a, b) => a[0] - b[0]).map(e => e[1][0]);
  const x = values('KOLUMNA'),
    y = values('WIERSZ');
  if (!x.length || x.length > 100 || !y.length || y.length > 30) throw new Error('Wymagane 1–100 kolumn i 1–30 wierszy.');
  axisCheck(x, 'X');
  axisCheck(y, 'Y');
  const exc = [],
    seen = new Set();
  for (const [c, r] of groups.WYKLUCZENIE.values()) {
    if (!Number.isInteger(c) || !Number.isInteger(r) || c < 1 || c > x.length || r < 1 || r > y.length) throw new Error('Wykluczenie poza siatką.');
    const k = `${c - 1}:${r - 1}`;
    if (seen.has(k)) throw new Error('Powtórzone wykluczenie.');
    seen.add(k);
    exc.push(k);
  }
  return {
    x, y,
    excluded: exc,
    decimal,
    count
  };
}

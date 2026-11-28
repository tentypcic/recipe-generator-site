function parsePinCSV(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (header !== 'Pin;Nr Kolumny;Nr Wiersza;X;Y;Aktywny' || !lines.length) throw Error('Wybierz plik „Piny CSV” zapisany w zakładce „Piny”.');
  const ids = new Set();
  return lines.map((line, index) => {
    const fields = line.split(';').map(value => value.trim());
    const [id, col, row, x, y, active] = fields.map(value => Number(value.replace(',', '.')));
    if (fields.length !== 6 || fields.some(value => !value) || ![id, col, row].every(n => Number.isSafeInteger(n) && n > 0) || ![x, y].every(Number.isFinite) || ![0, 1].includes(active) || ids.has(id)) throw Error('Niepoprawny pin w linii ' + (index + 2) + '.');
    ids.add(id);
    return {
      id,
      col,
      row,
      x,
      y,
      on: active === 1
    };
  });
}
function csv(rows) {
  return '\uFEFFPin;Nr Kolumny;Nr Wiersza;X;Y;Aktywny\r\n' + rows.map(p => [p.id, p.col, p.row, p.x, p.y, p.on ? 1 : 0].join(';')).join('\r\n') + '\r\n';
}

function summarizeSlots(source = points) {
  const groups = new Map();
  function getSlot(slot) {
    if (!groups.has(slot)) groups.set(slot, {
      slot,
      count: 0,
      xmin: Infinity,
      xmax: -Infinity,
      ymin: Infinity,
      ymax: -Infinity
    });
    return groups.get(slot);
  }
  for (const {
    slot,
    p: [x, y]
  } of source) {
    const group = getSlot(slot);
    group.count++;
    group.xmin = Math.min(group.xmin, x);
    group.xmax = Math.max(group.xmax, x);
    group.ymin = Math.min(group.ymin, y);
    group.ymax = Math.max(group.ymax, y);
  }
  for (const group of groups.values()) {
    if (group.xmin < group.xmax || group.ymin < group.ymax) {
      group.centerX = (group.xmin + group.xmax) / 2;
    }
  }
  return [...groups.values()].sort((a, b) => a.slot - b.slot);
}
function formatCenterX(x, empty) {
  if (x === undefined) return empty;
  const c = cfg();
  return fmt(c.x + (x - base[0]) * c.s);
}
function readPointCsv(text) {
  const lines = text.trim().split(/\r\n|\n|\r/);
  const cells = line => line.split(';').map(cell => cell.trim().replace(/^"(.*)"$/, '$1').trim());
  const columns = cells(lines[0]).map(name => name.toLowerCase());
  const header = columns.join(';');
  const legacyHeader = 'nrulozenia;nrpunktu;nrszczeliny;x;y;korekcja;srodekx';
  if (header !== pointCsvHeader.toLowerCase() && header !== legacyHeader) throw Error('Wymagany aktualny CSV spoin: ' + pointCsvHeader + '.');
  const transform = cfg();
  const imported = blankLayouts();
  const groups = new Map();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const fields = cells(lines[i]);
    const get = name => fields[columns.indexOf(name)];
    const fail = message => {
      throw Error('Wiersz CSV ' + (i + 1) + ': ' + message);
    };
    if (fields.length !== columns.length) fail('Nieprawidłowa liczba pól.');
    function positiveInteger(name) {
      const value = get(name);
      const n = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < 1) fail('Niepoprawny numer w kolumnie ' + name + '.');
      return n;
    }
    const layout = positiveInteger('nrulozenia');
    if (layout > 10) fail('NrUlozenia musi być w zakresie 1–10.');
    if (!groups.has(layout)) groups.set(layout, {
      byNumber: new Map(),
      corrections: new Map()
    });
    const {
      byNumber,
      corrections
    } = groups.get(layout);
    const number = positiveInteger('nrpunktu');
    const slot = positiveInteger('nrszczeliny');
    if (byNumber.has(number)) fail('Powtórzony numer punktu P' + number + '.');
    function coordinate(name, origin, anchor) {
      const value = get(name).replace(',', '.');
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) fail('Niepoprawna współrzędna ' + name.toUpperCase() + '.');
      const result = anchor + (Number(value) - origin) / transform.s;
      if (!Number.isFinite(result)) fail('Współrzędna poza zakresem.');
      return result;
    }
    const flag = get('korekcja').toLowerCase();
    if (!['tak', 'nie'].includes(flag)) fail('Korekcja musi mieć wartość Tak lub Nie.');
    if (corrections.has(slot) && corrections.get(slot) !== flag) fail('Sprzeczne ustawienia korekcji dla S' + slot + '.');
    corrections.set(slot, flag);
    byNumber.set(number, {
      slot,
      p: [coordinate('x', transform.x, base[0]), coordinate('y', transform.y, base[1])]
    });
  }
  if (!groups.size) throw Error('CSV nie zawiera punktów.');
  for (const [n, {
    byNumber,
    corrections
  }] of groups) {
    const target = imported[n - 1];
    for (let i = 1; i <= byNumber.size; i++) {
      if (!byNumber.has(i)) throw Error('Ułożenie ' + n + ': brak punktu P' + i + '.');
      target.points.push(byNumber.get(i));
    }
    target.slot = target.points[0].slot;
    for (const [slot, flag] of corrections) if (flag === 'tak') target.corrected.add(slot);
  }
  return imported;
}

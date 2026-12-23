const recipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;PozycjaMagnes1;PozycjaMagnes2;PozycjaMagnes3;PozycjaMagnes4;AktywnyMagnes1;AktywnyMagnes2;AktywnyMagnes3;AktywnyMagnes4';
const legacyRecipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4';
const csvReal = n => String(Number(Number(n).toFixed(6))).replace('.', ',');
const exportRecipeHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4;Blaszka1;Blaszka2;Blaszka3;Blaszka4;Aktywny1;Aktywny2;Aktywny3;Aktywny4;NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej';
const magnetsCsvHeader = 'NrUlozenia;Strona;NrBelki;PozycjaBelki;Magnes1;Magnes2;Magnes3;Magnes4;Blaszka1;Blaszka2;Blaszka3;Blaszka4;AktwynyKorekcja1;AktwynyKorekcja2;AktwynyKorekcja3;AktwynyKorekcja4;NrSzczeliny;WartoscSzczeliny;PozycjaPunktuSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej;PozycjaSzczeliny';

function lines(text) {
  return text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(x => x.trim()).map(x => x.split(';').map(v => v.trim()));
}

// Keep the CSV rounding of each increment, including on non-uniform axes.
function magnetAxis(values) {
  const axis = [values[0]];
  for (let i = 1; i < values.length; i++) {
    const delta = Number((values[i] - values[i - 1]).toFixed(6));
    axis.push(Number((axis.at(-1) + delta).toFixed(6)));
  }
  return axis;
}

function parseGrid(text) {
  const p = parseGridCSV(text);
  const x = magnetAxis(p.x), y = magnetAxis(p.y);
  const map = new Map();
  for (let c = 0; c < x.length; c++) for (let r = 0; r < y.length; r++) map.set(key(c + 1, r + 1), [x[c], y[r]]);
  return {
    map,
    mc: x.length,
    mr: y.length,
    excluded: new Set(p.excluded.map(k => {
      const [c, r] = k.split(':').map(Number);
      return key(c + 1, r + 1);
    }))
  };
}
function exportBase(data = recipes) {
  const rows = [exportRecipeHeader];
  data.forEach((l, u) => ['A', 'B'].forEach(side => {
    const slots = correctionEntries(l,u,side).sort((a, b) => Number(a[0]) - Number(b[0]));
    const off = effectiveCorrectionOff(l),
      plateOff = effectivePlateOff(l);
    l[side].forEach((b, i) => {
      const e = slots[i],
        n = e ? e[0] : 0,
        p = e ? e[1] : {
          r: 0,
          v: 0,
          fixed: 0,
          moving: 0
        },
        active = b.m.map(r => r > 0 && !off.has(key(b.c, r)) ? 1 : 0),
        plates = b.m.map(r => r > 0 && !plateOff.has(key(b.c, r)) ? 1 : 0);
      rows.push([u + 1, side, i + 1, b.c, ...b.m, ...plates, ...active, n, csvReal(p.v), p.r, p.fixed || 0, p.moving || 0].join(';'));
    });
  }));
  return rows.join('\r\n') + '\r\n';
}
function parseRecipeBase(text) {
  const rows = lines(text),
    header = rows.shift()?.join(';'),
    current = header === recipeHeader + ';NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej;BlaszkaMagnes1;BlaszkaMagnes2;BlaszkaMagnes3;BlaszkaMagnes4',
    oldCurrent = header === recipeHeader + ';NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej',
    oldModern = header === legacyRecipeHeader + ';NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny',
    legacy = header === legacyRecipeHeader + ';NrSzczeliny;WierszSzczeliny',
    basic = header === recipeHeader || header === legacyRecipeHeader;
  if (!current && !oldCurrent && !oldModern && !legacy && !basic) throw Error('Nieprawidłowy nagłówek pliku „Magnesy CSV”.');
  if (!rows.length) throw Error('Pusta recepta.');
  const fields = current ? 21 : oldCurrent ? 17 : oldModern ? 11 : legacy ? 10 : 8,
    data = emptyRecipe(),
    seen = new Set();
  for (const row of rows) {
    if (row.length !== fields) throw Error('Recepta wymaga ' + fields + ' pól.');
    const u = integer(row[0], 1, 10) - 1,
      side = row[1],
      beam = integer(row[2], legacy ? 0 : 1, 10),
      c = integer(row[3], 0, 100),
      m = row.slice(4, 8).map(v => integer(v, 0, 30)),
      active = current || oldCurrent ? row.slice(8, 12).map(v => integer(v, 0, 1)) : m.map(r => r ? 1 : 0),
      n = current || oldCurrent ? integer(row[12], 0, 99) : basic ? 0 : integer(row[8], 0, 99),
      value = current || oldCurrent ? parseNumber(row[13]) : oldModern ? parseNumber(row[9]) : 0,
      r = current || oldCurrent ? integer(row[14], 0, 30) : oldModern ? integer(row[10], 0, 30) : legacy ? integer(row[9], 0, 30) : 0,
      fixed = current || oldCurrent ? integer(row[15], 0, 10) : 0,
      moving = current || oldCurrent ? integer(row[16], 0, 10) : 0,
      plates = current ? row.slice(17, 21).map(v => integer(v, 0, 1)) : m.map(pos => pos ? 1 : 0);
    if (Boolean(n) !== Boolean(r)) throw Error('Podaj numer i pozycję szczeliny razem albo oba 0.');
    if (!n && (value !== 0 || fixed !== 0 || moving !== 0)) throw Error('Dane szczeliny bez numeru szczeliny.');
    if (n && (fixed === 0 || moving === 0 || fixed === moving)) throw Error('Dla korekcji podaj dwa różne numery belek 1..10.');
    if (legacy && beam === 0) {
      if (c || m.some(Boolean) || !n) throw Error('Nieprawidłowy starszy rekord szczeliny.');
    } else {
      const k = [u, side, beam].join('/');
      if (seen.has(k)) throw Error('Powtórzona belka: ' + row.slice(0, 3).join('/'));
      seen.add(k);
      if (!c && m.some(Boolean)) throw Error('Nieaktywna belka ma przypisane magnesy.');
      data[u][side][beam - 1] = {
        c,
        m
      };
      if ((current || oldCurrent) && m.forEach) m.forEach((pos, j) => {
        if (pos && !active[j]) data[u].correctionOff.push(key(c, pos));
      });
      if (current) m.forEach((pos, j) => {
        if (pos && !plates[j]) data[u].plateOff.push(key(c, pos));
      });
    }
    if (n) {
      if (Object.hasOwn(data[u].slotPoints[side], n)) throw Error('Powtórzony punkt szczeliny S' + n + ' na stronie ' + side + ' ułożenia ' + (u + 1) + '.');
      data[u].slotPoints[side][n] = {
        r,
        v: value,
        fixed,
        moving
      };
    }
  }
  return data;
}
function validateOff(list, lay, side) {
  if (!Array.isArray(list)) throw Error('Nieprawidłowa lista wyłączonych magnesów.');
  const seen = new Set(),
    assigned = side ? assignedKeys(lay, side) : allAssigned(lay);
  return list.map(k => {
    if (typeof k !== 'string' || !/^\d+,\d+$/.test(k) || !assigned.has(k) || seen.has(k)) throw Error('Nieprawidłowy lub powtórzony magnes: ' + k);
    seen.add(k);
    return k;
  });
}
function readProjectRecipe(text) {
  const incoming = lines(text);
  if ([22,25,31,34,36].includes(incoming[0]?.length)) return parseRecipeInput(text);
  if (incoming[0]?.join(';') === exportRecipeHeader) {
    if (incoming.slice(1).some(row => row.length !== 21)) throw Error('Recepta wymaga 21 pól.');
    const previousHeader = recipeHeader + ';NrSzczeliny;WartoscSzczeliny;PozycjaSzczeliny;NrBelkiNieruchomej;NrBelkiPrzesuwnej;BlaszkaMagnes1;BlaszkaMagnes2;BlaszkaMagnes3;BlaszkaMagnes4';
    const converted = incoming.slice(1).map(row => [...row.slice(0, 8), ...row.slice(12, 16), ...row.slice(16, 21), ...row.slice(8, 12)].join(';'));
    return parseRecipeBase([previousHeader, ...converted].join('\n'));
  }
  const rows = lines(text),
    field = rows[0]?.at(-1),
    global = field === 'WylaczoneMagnesyUlozenia',
    legacy = field === 'WylaczoneMagnesyKorekcji';
  if (!global && !legacy) return parseRecipeBase(text);
  if (rows[0].length !== 12 || rows.slice(1).some(r => r.length !== 12)) throw Error('Recepta z wyłączeniami wymaga 12 pól.');
  const data = parseRecipeBase(rows.map(r => r.slice(0, 11).join(';')).join('\n'));
  rows.slice(1).forEach(row => {
    const u = Number(row[0]) - 1,
      side = row[1],
      raw = row[11];
    if (global && raw && (side !== 'A' || row[2] !== '1')) throw Error('Wyłączenia ułożenia zapisuj w rekordzie strony A, belki 1.');
    if (legacy && raw && !Number(row[8])) throw Error('Wyłączenia bez korekcji.');
    const off = validateOff(raw ? raw.split('|').map(k => k.replace(':', ',')) : [], data[u], legacy ? side : null);
    data[u].correctionOff = [...new Set([...(data[u].correctionOff || []), ...off])];
  });
  return data;
}
const sideClampHeader = magnetsCsvHeader + ';NrBelkiDociskowej;PozycjaBelkiDociskowej;DociskAktywny;Stempel;Silownik1;Silownik2;Silownik3;Silownik4;Silownik5';
// Keep the project row indices independent of the CSV column order.
const cylinderSlots = {A:[0,1,2,3,8], B:[4,5,6,7,9]};

function readSideClamp(layout, row, u, side, beam, pairs) {
  const nr = integer(row[22],0,5), x = parseNumber(row[23]);
  const enabled = !!integer(row[24],0,1), stamp = !!integer(row[25],0,1);
  const values = row.slice(26).map(v => integer(v,0,30));
  const id = 'U' + (u+1) + ' · belka ' + beam;
  const shared = [nr,x,enabled,stamp].join('/');
  if (pairs.has(id) && pairs.get(id) !== shared)
    throw Error(id + ' · Niezgodne dane docisku po stronach A i B.');
  pairs.set(id,shared);
  if (!nr) {
    if (x || enabled || stamp || values.some(Boolean)) throw Error(id + ' · Brak numeru belki dociskowej.');
    return;
  }
  if (!u || beam !== nr || clampIssue({enabled,x:row[23]})) throw Error(id + ' · Błędne dane docisku.');
  if (stamp && values.some(Boolean)) throw Error(id + ' · Stempel zastępuje siłowniki.');
  const c = layout.clamps[nr-1];
  c.x = csvReal(x);
  c.enabled = enabled;
  if (stamp || values.some(Boolean)) {
    const tool = c.tool ??= blankTool();
    tool.stamp = stamp;
    cylinderSlots[side].forEach((slot,i) => { tool.rows[slot] = values[i]; });
  }
}

// Legacy files stored both sides together in the A record.
const clampColumns = ';NrBelkiDociskowej;PozycjaXDocisku;DociskAktywny';
const toolColumns = ';Stempel;WierszA1;WierszA2;WierszA3;WierszA4;WierszB1;WierszB2;WierszB3;WierszB4';
const fifthColumns = ';WierszA5;WierszB5';
function parseRecipeInput(text) {
  const [header, ...rows] = lines(text);
  const bySide = header?.join(';') === sideClampHeader;
  const pairs = new Map();
  const fifth = header?.join(';') === magnetsCsvHeader + clampColumns + toolColumns + fifthColumns;
  const tools = fifth || header?.join(';') === magnetsCsvHeader + clampColumns + toolColumns;
  const extended = tools || header?.join(';') === magnetsCsvHeader + clampColumns;
  if (!bySide && !extended && ![magnetsCsvHeader, exportRecipeHeader + ';XSzczeliny'].includes(header?.join(';'))) throw Error('Magnesy CSV wymagają 22, 25, 31, 34 lub 36 kolumn.');
  if (rows.length !== 200) throw Error('Recepta musi zawierać 200 rekordów (10 ułożeń × 2 strony × 10 belek).');
  const data = emptyRecipe(),
    seen = new Set();
  for (const row of rows) {
    if (row.length !== header.length) throw Error('Liczba pól nie odpowiada nagłówkowi Magnesy CSV.');
    const u = integer(row[0], 1, 10) - 1,
      side = row[1],
      beam = integer(row[2], 1, 10),
      column = integer(row[3], 0, 100);
    if (!['A', 'B'].includes(side)) throw Error('Strona musi być A lub B.');
    const id = [u, side, beam].join('/');
    if (seen.has(id)) throw Error('Powtórzona belka w recepcie.');
    seen.add(id);
    if (bySide) readSideClamp(data[u],row,u,side,beam,pairs);
    else if (extended) {
      const nr = integer(row[22], 0, 5), x = parseNumber(row[23]), enabled = integer(row[24], 0, 1) === 1;
      const tool = tools ? restoreTool({stamp:!!integer(row[25],0,1), rows:row.slice(26).map(v => integer(v,0,30)), mask:0}) : null;
      if (!nr && tool && hasTool({tool})) throw Error('Brak numeru belki dla siłowników.');
      if (nr) {
        if (!u || side !== 'A' || beam !== nr || clampIssue({enabled, x: row[23]})) throw Error('Błędny docisk w rekordzie ' + id);
        const c = data[u].clamps[nr - 1] = {enabled, x: csvReal(x)};
        if (tool && hasTool({tool})) c.tool = tool;
      } else if (x || enabled) throw Error('Brak numeru belki dociskowej w rekordzie ' + id);
    }
    const magnets = row.slice(4, 8).map(v => integer(v, 0, 30));
    const plates = row.slice(8, 12).map(v => integer(v, 0, 1)),
      active = row.slice(12, 16).map(v => integer(v, 0, 1));
    if (!column && magnets.some(Boolean)) throw Error('Nieaktywna belka ma przypisane magnesy.');
    data[u][side][beam - 1] = {
      c: column,
      m: magnets
    };
    magnets.forEach((r, i) => {
      if (r && !plates[i]) data[u].plateOff.push(key(column, r));
      if (r && !active[i]) data[u].correctionOff.push(key(column, r));
    });
    const n = integer(row[16], 0, 99),
      v = parseNumber(row[17]),
      r = integer(row[18], 0, 30);
    const fixed = integer(row[19], 0, 10),
      moving = integer(row[20], 0, 10),
      x = parseNumber(row[21]);
    if (!n) {
      if (v || r || fixed || moving || x) throw Error('Dane korekcji bez numeru szczeliny.');
      continue;
    }
    if (!r || !fixed || moving <= fixed) throw Error('Sprawdź wiersz i numery belek korekcji S' + n + '.');
    if (Object.hasOwn(data[u].slotPoints[side], n)) throw Error('Powtórzona korekcja S' + n + ' na stronie ' + side + '.');
    data[u].slotPoints[side][n] = {
      r,
      v,
      fixed,
      moving,
      x
    };
  }
  if (bySide || extended) syncClamps(data, true);
  return data;
}
function parseRecipe(text) {
  return normalizeRecipeMagnets(parseRecipeInput(text));
}
function exportText(data = recipes) {
  const issues = clampErrors(data);
  if (issues.length) throw Error(issues[0]);
  const rows = lines(exportBase(data));
  rows[0] = sideClampHeader.split(';');
  for (const r of rows.slice(1)) {
    const u = Number(r[0]) - 1,
      n = Number(r[16]),
      x = n ? recipeSlotX(u, r[1], n, data[u]) : 0;
    if (!Number.isFinite(x)) throw Error('Brak X dla S' + n + ' w ułożeniu ' + (u + 1) + '.');
    r.push(csvReal(x));
    const beam = Number(r[2]);
    const clamp = u && hasMagnetBeams(data[u]) ? data[u].clamps[beam - 1] : null;
    if (clamp && clamp.x !== '') r.push(beam, csvReal(parseNumber(clamp.x)), Number(clamp.enabled));
    else r.push(0, 0, 0);
    const t = clamp?.tool || blankTool();
    r.push(Number(t.stamp), ...cylinderSlots[r[1]].map(slot => t.rows[slot]));
  }
  return rows.map(row => row.join(';')).join('\r\n') + '\r\n';
}

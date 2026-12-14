function validPoint(c, r) {
  return points.has(key(c, r));
}
function axisDistance(c1, r1, c2, r2, axis, geometry = points) {
  const a = geometry.get(key(c1, r1)),
    b = geometry.get(key(c2, r2));
  return a && b ? Math.round(Math.abs(a[axis] - b[axis]) * 1e6) / 1e6 : NaN;
}
function spacingMessage(kind, distance, minimum) {
  return 'Kolizja: ' + kind + ' — odległość ' + String(distance).replace('.', ',') + ' mm; minimum ' + String(minimum).replace('.', ',') + ' mm.';
}
function placementCollision(beams, index, c, r) {
  for (let i = 0; i < beams.length; i++) {
    const other = beams[i];
    if (i === index || !other.c) continue;
    const distance = axisDistance(c, 1, other.c, 1, 0);
    if (distance < MIN_BEAM_DISTANCE) return spacingMessage('belki w kolumnach ' + c + ' i ' + other.c, distance, MIN_BEAM_DISTANCE);
  }
  for (const row of beams[index].m) {
    if (!row || row === r) continue;
    const distance = axisDistance(c, r, c, row, 1);
    if (distance < MIN_MAGNET_DISTANCE) return spacingMessage('magnesy w kolumnie ' + c + ', wiersze ' + r + ' i ' + row, distance, MIN_MAGNET_DISTANCE);
  }
  return '';
}
function spacingErrors(beams, geometry = points) {
  const result = [];
  beams.forEach((beam, i) => {
    if (!beam.c) return;
    for (let j = 0; j < i; j++) {
      if (!beams[j].c) continue;
      const distance = axisDistance(beam.c, 1, beams[j].c, 1, 0, geometry);
      if (distance < MIN_BEAM_DISTANCE) result.push(spacingMessage('belki ' + (j + 1) + ' i ' + (i + 1) + ' (kolumny ' + beams[j].c + ' i ' + beam.c + ')', distance, MIN_BEAM_DISTANCE));
    }
    beam.m.forEach((row, m) => {
      if (!row) return;
      for (let n = 0; n < m; n++) {
        if (!beam.m[n]) continue;
        const distance = axisDistance(beam.c, row, beam.c, beam.m[n], 1, geometry);
        if (distance < MIN_MAGNET_DISTANCE) result.push(spacingMessage('belka ' + (i + 1) + ', magnesy ' + (n + 1) + ' i ' + (m + 1) + ' (wiersze ' + beam.m[n] + ' i ' + row + ')', distance, MIN_MAGNET_DISTANCE));
      }
    });
  });
  return result;
}
function excludedPoint(c, r) {
  return excluded.has(key(c, r));
}
function allocatedMagnets(m, side, c, split = getSplit(), geometry = points, rowCount = maxR) {
  const active = m.filter(Boolean).sort((a, b) => side === 'B' ? b - a : a - b);
  if (!active.length) return [0, 0, 0, 0];
  if (active.length > 4 || new Set(active).size !== active.length) return null;
  if (!geometry.size) return m.slice(); // Geometry will be checked after loading the grid.
  const first = side === 'A' ? 1 : rowCount,
    last = side === 'A' ? split : split + 1;
  const start = geometry.get(key(c, first)),
    end = geometry.get(key(c, last));
  if (!start || !end) return null;
  const span = Math.abs(end[1] - start[1]),
    eps = 0.000001;
  if (span + eps < 3 * MIN_MAGNET_DISTANCE) return null;
  const distances = active.map(r => {
    const point = geometry.get(key(c, r));
    const belongs = Number.isInteger(r) && (side === 'A' ? r >= 1 && r <= split : r > split && r <= rowCount);
    return belongs && point ? Math.abs(point[1] - start[1]) : NaN;
  });
  if (distances.some(d => !Number.isFinite(d))) return null;
  const result = [0, 0, 0, 0];
  function place(n, previousIndex, previousDistance, gapsLeft) {
    if (n === active.length) return true;
    const distance = distances[n];
    for (let i = previousIndex + 1; i <= 4 - (active.length - n); i++) {
      if (distance + eps < i * MIN_MAGNET_DISTANCE) continue;
      if (span - distance + eps < (3 - i) * MIN_MAGNET_DISTANCE) continue;
      if (previousIndex >= 0 && distance - previousDistance + eps < (i - previousIndex) * MIN_MAGNET_DISTANCE) continue;
      const skipped = previousIndex < 0 ? 0 : i - previousIndex - 1;
      if (skipped > gapsLeft) continue;
      result[i] = active[n];
      if (place(n + 1, i, distance, gapsLeft - skipped)) return true;
      result[i] = 0;
    }
    return false;
  }
  // Use consecutive magnet numbers wherever the end stops and spacing allow.
  for (let gaps = 0; gaps <= 4 - active.length; gaps++) if (place(0, -1, 0, gaps)) return result;
  return null;
}
function normalizeMagnets(b, side) {
  const assigned = allocatedMagnets(b.m, side, b.c);
  if (assigned) b.m = assigned;
  return Boolean(assigned);
}
function magnetsOrdered(m, side, c) {
  const assigned = allocatedMagnets(m, side, c);
  return Boolean(assigned) && m.every((v, i) => v === assigned[i]);
}
function normalizeRecipeMagnets(data) {
  data.forEach(l => ['A', 'B'].forEach(side => l[side].forEach(b => normalizeMagnets(b, side))));
  return data;
}
function normalizeBeams(beams) {
  beams.sort(beamCompare);
}
function normalizeSelected() {
  const b = current(),
    beams = recipes[+$('layout').value][$('side').value];
  normalizeBeams(beams);
  $('beam').value = beams.indexOf(b);
}
function beamsOrdered(beams) {
  const sorted = beams.slice().sort(beamCompare);
  return beams.every((b, i) => b === sorted[i]);
}
function correctionBeamColumns(lay, correction) {
  const columns = new Map();
  if (!correction) return columns;
  const beams = lay[correction.side] || [],
    fixed = Number(correction.point.fixed),
    moving = Number(correction.point.moving),
    fc = beams[fixed - 1]?.c,
    mc = beams[moving - 1]?.c;
  if (fc > 0) columns.set(fc, 'fixed');
  if (mc > 0) columns.set(mc, columns.has(mc) ? 'both' : 'moving');
  return columns;
}
function errors(data = recipes) {
  const e = zoneErrors(zones);
  e.push(...clampErrors(data));
  if (outlinePending) e.push('Trwa pobieranie szczelin z zakładki „Poszycie”.');
  if (outline.error) e.push(outline.error);
  if (!points.size) e.push('Ustaw siatkę w zakładce Przyrząd, aby sprawdzić przypisania i wyeksportować receptę.');
  data.forEach((lay, l) => {
    const seen = new Set();
    for (const side of ['A', 'B']) {
      e.push(...spacingErrors(lay[side]).map(message => 'Ułożenie ' + (l + 1) + ', ' + side + ': ' + message));
      if (Object.keys(lay.slotPoints[side]).length > 10) e.push('Ułożenie ' + (l + 1) + ', ' + side + ': maksymalnie 10 punktów szczelin w CSV. Usuń nadmiarowe wybory.');
      for (const [number, punkt] of Object.entries(lay.slotPoints[side])) {
        const sp = {
          s: Number(number),
          r: punkt.r,
          v: punkt.v
        };
        const layoutSlots = slotsForLayout(l, lay);
        if (!layoutSlots.some(x => x.number === sp.s && x.after >= 1)) e.push('Ułożenie ' + (l + 1) + ', ' + side + ': szczelina S' + number + ' nie ma X w zakresie kolumn lub nie jest oznaczona do korekcji.');
        if (!inZone(side, sp.r)) e.push('Ułożenie ' + (l + 1) + ', ' + side + ': punkt szczeliny poza strefą strony.');
        if (!Number.isFinite(sp.v)) e.push('Ułożenie ' + (l + 1) + ', ' + side + ': nieprawidłowa wartość szczeliny.');
        const fixed = Number(punkt.fixed),
          moving = Number(punkt.moving);
        if (!Number.isInteger(fixed) || !Number.isInteger(moving) || fixed < 1 || fixed > 10 || moving < 1 || moving > 10) e.push('Ułożenie ' + (l + 1) + ', ' + side + ', S' + number + ': podaj numery belek nieruchomej i przesuwnej od 1 do 10.');else if (fixed >= moving) e.push('Ułożenie ' + (l + 1) + ', ' + side + ', S' + number + ': belka nieruchoma musi mieć numer mniejszy od przesuwnej.');else if (!lay[side][fixed - 1]?.c || !lay[side][moving - 1]?.c) e.push('Ułożenie ' + (l + 1) + ', ' + side + ', S' + number + ': wybrane belki muszą być przypisane do ułożenia.');else {
          const slot = layoutSlots.find(x => x.number === sp.s),
            fixedColumn = lay[side][fixed - 1].c,
            movingColumn = lay[side][moving - 1].c;
          if (slot && (fixedColumn > slot.after || movingColumn <= slot.after)) e.push('Ułożenie ' + (l + 1) + ', ' + side + ', S' + number + ': belka nieruchoma musi być po prawej stronie szczeliny, a przesuwna po lewej.');
        }
      }
      const cols = new Set();
      if (!beamsOrdered(lay[side])) e.push('Ułożenie ' + (l + 1) + ', ' + side + ': belki muszą być kolejno według rosnących kolumn, nieaktywne na końcu. Użyj przycisku porządkowania.');
      lay[side].forEach((b, i) => {
        const pre = `Ułożenie ${l + 1}, ${side}, belka ${i + 1}: `;
        if (!magnetsOrdered(b.m, side, b.c)) e.push(pre + 'brak miejsca na cztery magnesy w tej strefie albo nieprawidłowa numeracja. Uwzględnij odstępy i aktualny podział A/B.');
        if (b.c > maxC) e.push(pre + 'kolumna poza siatką.');
        if (!b.c && b.m.some(Boolean)) e.push(pre + 'magnes przy nieaktywnej belce.');
        if (b.c) {
          if (cols.has(b.c)) e.push(pre + 'druga belka tej strony na tej samej kolumnie.');
          cols.add(b.c);
          if (!b.m.some(Boolean)) e.push(pre + 'aktywna belka nie ma przypisanego magnesu.');
        }
        b.m.forEach(r => {
          if (!r) return;
          if (!inZone(side, r)) e.push(pre + 'wiersz poza zakresem strony.');
          if (points.size && !validPoint(b.c, r)) e.push(pre + `punkt [${b.c},${r}] nie istnieje w pliku współrzędnych.`);
          const k = key(b.c, r);
          if (seen.has(k)) e.push(pre + 'powtórzony punkt ' + k + '.');
          seen.add(k);
        });
      });
    }
  });
  return e;
}

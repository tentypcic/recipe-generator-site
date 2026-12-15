// Edges are indexed in thousandths of a millimetre so shared CAD vertices have stable keys.
const DXF_SCALE = 1000;
const DXF_TOL = 10; // 0.01 mm for matching centres to axes and for joins in range outlines.

function parseDXFEntities(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const entities = [];
  let section = '',
    nextSection = false,
    entity = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim()),
      value = lines[i + 1].trim();
    if (code === 0) {
      if (value === 'SECTION') {
        nextSection = true;
        entity = null;
        continue;
      }
      if (value === 'ENDSEC' || value === 'EOF') {
        section = '';
        entity = null;
        continue;
      }
      if (section === 'ENTITIES') {
        entity = {
          type: value,
          pairs: []
        };
        entities.push(entity);
      }
    } else if (nextSection && code === 2) {
      section = value;
      nextSection = false;
    } else if (entity) entity.pairs.push([code, value]);
  }
  if (!entities.length) throw Error('Wybierz tekstowy plik DXF z geometrią w przestrzeni modelu.');
  return entities;
}
function dxfSegments(text) {
  if (text.length > 15000000) throw Error('Maksymalny rozmiar DXF to 15 MB.');
  const horizontal = [],
    vertical = [];
  function edge(a, b) {
    if (!a || !b || ![a.x, a.y, b.x, b.y].every(Number.isFinite)) return;
    const x = Math.round(a.x * DXF_SCALE),
      y = Math.round(a.y * DXF_SCALE);
    const x2 = Math.round(b.x * DXF_SCALE),
      y2 = Math.round(b.y * DXF_SCALE);
    if (y === y2 && x !== x2) horizontal.push({
      at: y,
      lo: Math.min(x, x2),
      hi: Math.max(x, x2)
    });
    if (x === x2 && y !== y2) vertical.push({
      at: x,
      lo: Math.min(y, y2),
      hi: Math.max(y, y2)
    });
  }
  function polyline(vertices, closed) {
    for (let i = 0; i < vertices.length; i++) {
      if (!vertices[i].bulge && (i + 1 < vertices.length || closed)) edge(vertices[i], vertices[(i + 1) % vertices.length]);
    }
  }
  const entities = parseDXFEntities(text);
  let legacy = null;
  for (const entity of entities) {
    const {
      type,
      pairs
    } = entity;
    const field = code => pairs.find(p => p[0] === code)?.[1];
    if (Number(field(67)) === 1) continue; // Paper space is independent of the model.
    const n = code => Number(field(code));
    if (type === 'LINE') edge({
      x: n(10),
      y: n(20)
    }, {
      x: n(11),
      y: n(21)
    });
    if (type === 'LWPOLYLINE') {
      const vertices = [];
      for (const [code, value] of pairs) {
        if (code === 10) vertices.push({
          x: Number(value)
        });
        if (code === 20 && vertices.length) vertices.at(-1).y = Number(value);
        if (code === 42 && vertices.length) vertices.at(-1).bulge = Number(value);
      }
      polyline(vertices, n(70) & 1);
    }
    if (type === 'POLYLINE') legacy = {
      vertices: [],
      closed: n(70) & 1
    };
    if (type === 'VERTEX' && legacy) legacy.vertices.push({
      x: n(10),
      y: n(20),
      bulge: n(42)
    });
    if (type === 'SEQEND' && legacy) {
      polyline(legacy.vertices, legacy.closed);
      legacy = null;
    }
  }
  return {
    horizontal,
    vertical
  };
}
function dxfSquareCentres(horizontal, vertical) {
  const edgeKey = (at, lo, hi) => [at, lo, hi].join('/');
  const edgeSet = edges => new Set(edges.map(e => edgeKey(e.at, e.lo, e.hi)));
  const tops = edgeSet(horizontal),
    sides = edgeSet(vertical),
    centres = new Map();
  for (const {
    at: bottom,
    lo: left,
    hi: right
  } of horizontal) {
    const top = bottom + right - left;
    if (!tops.has(edgeKey(top, left, right)) || !sides.has(edgeKey(left, bottom, top)) || !sides.has(edgeKey(right, bottom, top))) continue;
    const x = (left + right) / 2,
      y = (bottom + top) / 2;
    centres.set(key(x, y), {
      x,
      y
    });
  }
  if (!centres.size) throw Error('Nie znaleziono magnesów oznaczonych zamkniętymi kwadratami.');
  return [...centres.values()];
}
function dxfGridAxes(horizontal, vertical, centres) {
  // Parallel grid lines share their endpoints along the other axis. Check that
  // both families cross, including lines in columns or rows without magnets.
  function families(edges, coordinates) {
    const groups = new Map();
    for (const {
      at,
      lo,
      hi
    } of edges) {
      const id = key(lo, hi);
      if (!groups.has(id)) groups.set(id, {
        lo,
        hi,
        positions: new Set()
      });
      groups.get(id).positions.add(at);
    }
    const result = [];
    for (const {
      lo,
      hi,
      positions
    } of groups.values()) {
      const values = [...positions].sort((a, b) => b - a);
      const hits = values.filter(v => coordinates.some(n => Math.abs(n - v) <= DXF_TOL)).length;
      if (hits) result.push({
        lo,
        hi,
        values,
        hits
      });
    }
    return result;
  }
  const cols = families(vertical, [...new Set(centres.map(p => p.x))]);
  const rows = families(horizontal, [...new Set(centres.map(p => p.y))]);
  const spans = (family, values) => family.lo <= values.at(-1) + DXF_TOL && family.hi >= values[0] - DXF_TOL;
  let best = null;
  for (const x of cols) for (const y of rows) {
    if (y.values.length < 2 || !spans(x, y.values) || !spans(y, x.values)) continue;
    const hits = x.hits * y.hits,
      size = x.values.length * y.values.length;
    if (!best || hits > best.hits || hits === best.hits && size > best.size) best = {
      x,
      y,
      hits,
      size
    };
  }
  if (!best) throw Error('Brak pełnych osi przyrządu. Dołącz do DXF linie wszystkich kolumn i wierszy.');
  const xs = best.x.values,
    ys = best.y.values;
  if (xs.length > 100 || ys.length > 30) throw Error('Siatka DXF przekracza 100 kolumn lub 30 wierszy.');
  return {
    xs,
    ys,
    headerBase: best.x.hi
  };
}
function dxfRanges(horizontal, vertical, axes) {
  // Adjacent rectangles can share a single, longer horizontal line in a CAD export.
  const levels = new Map(),
    walls = new Map();
  for (const e of horizontal) {
    if (e.at < axes.headerBase - DXF_TOL) continue;
    if (!levels.has(e.at)) levels.set(e.at, []);
    levels.get(e.at).push(e);
  }
  for (const segments of levels.values()) segments.sort((a, b) => a.lo - b.lo);
  function covered(y, left, right) {
    let end = left;
    for (const e of levels.get(y) || []) {
      if (e.lo > end + DXF_TOL) break;
      end = Math.max(end, e.hi);
      if (end >= right - DXF_TOL) return true;
    }
    return false;
  }
  for (const {
    lo,
    hi,
    at
  } of vertical) {
    if (lo < axes.headerBase - DXF_TOL) continue;
    const id = key(lo, hi);
    if (!walls.has(id)) walls.set(id, {
      lo,
      hi,
      sides: new Set()
    });
    walls.get(id).sides.add(at);
  }
  const ranges = [];
  for (const {
    lo,
    hi,
    sides
  } of walls.values()) {
    const x = [...sides].sort((a, b) => a - b);
    for (let i = 1; i < x.length; i++) {
      const left = x[i - 1],
        right = x[i];
      if (!covered(lo, left, right) || !covered(hi, left, right)) continue;
      const columns = axes.xs.map((v, j) => v >= left - DXF_TOL && v <= right + DXF_TOL ? j + 1 : 0).filter(Boolean);
      if (!columns.length) throw Error('Prostokąt nad siatką nie obejmuje żadnej kolumny.');
      ranges.push({
        first: columns[0],
        last: columns.at(-1),
        right,
        lo
      });
    }
  }
  if (ranges.length > 10) throw Error('Rysunek zawiera więcej niż 10 ułożeń.');
  return ranges.sort((a, b) => b.right - a.right || a.lo - b.lo);
}
function readMagnetDrawing(text) {
  const {
    horizontal,
    vertical
  } = dxfSegments(text);
  const centres = dxfSquareCentres(horizontal, vertical);
  const axes = dxfGridAxes(horizontal, vertical, centres);
  const {
      xs,
      ys
    } = axes,
    cells = new Map();
  for (const {
    x,
    y
  } of centres) {
    // Skip closed shapes belonging to annotations outside the numbered grid.
    if (x > xs[0] + DXF_TOL || x < xs.at(-1) - DXF_TOL || y > ys[0] + DXF_TOL || y < ys.at(-1) - DXF_TOL) continue;
    const c = xs.findIndex(v => Math.abs(v - x) <= DXF_TOL) + 1,
      r = ys.findIndex(v => Math.abs(v - y) <= DXF_TOL) + 1;
    if (!c || !r) throw Error('Środek kwadratu wewnątrz siatki jest poza osiami (X ' + x / DXF_SCALE + ', Y ' + y / DXF_SCALE + ' mm).');
    cells.set(key(c, r), {
      c,
      r
    });
  }
  if (!cells.size) throw Error('Brak kwadratów na przecięciach osi przyrządu.');
  const ranges = dxfRanges(horizontal, vertical, axes);
  const cross = bazaDXF.find(text);
  const dx = cross ? bazaDXF.x - cross.x : -xs[0] / DXF_SCALE;
  const dy = cross ? bazaDXF.y - cross.y : -ys[0] / DXF_SCALE;
  const gridCSV = ['Typ;Numer;X;Y', ...xs.map((x, i) => ['KOLUMNA', i + 1, Number((x / DXF_SCALE + dx).toFixed(6)), ''].join(';')), ...ys.map((y, i) => ['WIERSZ', i + 1, '', Number((y / DXF_SCALE + dy).toFixed(6))].join(';'))].join('\r\n');
  return {
    cross,
    cells: [...cells.values()],
    ranges,
    gridCSV,
    grid: parseGrid(gridCSV)
  };
}
function sameGridGeometry(grid) {
  if (grid.mc !== maxC || grid.mr !== maxR || !points.size) return false;
  const base = points.get(key(1, 1)),
    other = grid.map.get(key(1, 1));
  function matches(c, r, axis) {
    const here = points.get(key(c, r)),
      there = grid.map.get(key(c, r));
    return Math.abs(Math.abs(here[axis] - base[axis]) - Math.abs(there[axis] - other[axis])) <= DXF_TOL / DXF_SCALE;
  }
  for (let c = 1; c <= maxC; c++) if (!matches(c, 1, 0)) return false;
  for (let r = 1; r <= maxR; r++) if (!matches(1, r, 1)) return false;
  return true;
}
function makeDxfRecipe(drawing, geometry, split) {
  const {
      cells,
      ranges,
      grid
    } = drawing,
    data = emptyRecipe(),
    assigned = new Set();
  const layouts = ranges.length ? ranges : [{
    first: 1,
    last: grid.mc
  }];
  const summary = [];
  for (const [u, {
    first,
    last
  }] of layouts.entries()) {
    const selected = cells.filter(p => p.c >= first && p.c <= last);
    if (!selected.length) throw Error('Ułożenie ' + (u + 1) + ' nie obejmuje żadnego zaznaczonego magnesu.');
    const sides = {
      A: new Map(),
      B: new Map()
    };
    for (const {
      c,
      r
    } of selected) {
      assigned.add(key(c, r));
      const columns = r <= split ? sides.A : sides.B;
      if (!columns.has(c)) columns.set(c, []);
      columns.get(c).push(r);
    }
    for (const [side, columns] of Object.entries(sides)) {
      const prefix = 'Ułożenie ' + (u + 1) + ', strona ' + side;
      if (columns.size > 10) throw Error(prefix + ' wymaga ' + columns.size + ' belek (maks. 10). Sprawdź prostokąty nad kolumnami.');
      for (const [i, [c, rows]] of [...columns.entries()].sort((a, b) => a[0] - b[0]).entries()) {
        if (rows.length > 4) throw Error(prefix + ', kolumna ' + c + ': zaznaczono ' + rows.length + ' magnesów (maks. 4). Sprawdź podział A/B.');
        const m = allocatedMagnets(rows, side, c, split, geometry, grid.mr);
        if (!m) throw Error(prefix + ', kolumna ' + c + ': magnesy nie mieszczą się w tej strefie z wymaganym odstępem 161,5 mm.');
        data[u][side][i] = {
          c,
          m
        };
      }
      const conflict = spacingErrors(data[u][side], geometry)[0];
      if (conflict) throw Error(prefix + '. ' + conflict);
    }
    const cols = selected.map(p => p.c);
    summary.push('U' + (u + 1) + ' · kolumny ' + (ranges.length ? first : Math.min(...cols)) + '–' + (ranges.length ? last : Math.max(...cols)));
  }
  if (assigned.size !== cells.length) {
    const p = cells.find(p => !assigned.has(key(p.c, p.r)));
    throw Error('Kolumna ' + p.c + ' ma zaznaczone magnesy poza wszystkimi prostokątami ułożeń.');
  }
  return {
    data,
    summary
  };
}
async function importMagnetDXF(text, name) {
  if (!points.size) throw Error('Najpierw wczytaj siatkę przyrządu.');
  const drawing = readMagnetDrawing(text),
    {
      grid,
      cells,
      ranges
    } = drawing;
  const keepGrid = sameGridGeometry(grid);
  const split = keepGrid ? zones.split : halfSplit(grid.mr);
  const fullFixture = !ranges.length && cells.length === grid.mc * grid.mr && (grid.mc > 10 || split > 4 || grid.mr - split > 4);
  const result = fullFixture ? null : makeDxfRecipe(drawing, keepGrid ? points : grid.map, split);
  const existing = recipes.some(hasClamps) || recipes.some(l => ['A', 'B'].some(s => l[s].some(b => b.c) || Object.keys(l.slotPoints[s]).length));
  const resetRecipe = Boolean(result) || !keepGrid;
  if (points.size && !keepGrid || existing && resetRecipe) {
    const changes = [];
    if (points.size && !keepGrid) changes.push('siatkę i podział A/B');
    if (existing && resetRecipe) changes.push('wszystkie ułożenia wraz z korekcjami, blaszkami i dociskami');
    if (!await askEditor('Wczytaj magnesy z DXF', 'Wczytanie pliku zastąpi ' + changes.join(' oraz ') + '.', 'Wczytaj DXF', {file:name})) return false;
  }
  if (keepGrid && drawing.cross && points.get(key(1, 1)).some((v, i) => Math.abs(v - grid.map.get(key(1, 1))[i]) > 0.001)) {
    points = grid.map;
    const exclusions = gridText.split(/\r?\n/).filter(line => line.startsWith('WYKLUCZENIE;'));
    gridText = [drawing.gridCSV, ...exclusions].join('\r\n');
    gridLabel = name;
    view = null;
  }
  if (!keepGrid) {
    points = grid.map;
    excluded = grid.excluded;
    maxC = grid.mc;
    maxR = grid.mr;
    gridText = drawing.gridCSV;
    gridLabel = name;
    zones = {
      split
    };
    view = null;
    $('zoneFeedback').hidden = true;
  }
  if (resetRecipe) recipes = result ? result.data : emptyRecipe();
  $('layout').value = 0;
  $('side').value = 'A';
  $('beam').value = 0;
  correctionSelection = null;
  beamSelection = null;
  editorMode = 'magnets';
  comparisonMode(false);
  render();
  $('clickStatus').className = 'status';
  $('clickStatus').textContent = fullFixture ? 'Wczytano pełną siatkę przyrządu ' + maxC + ' × ' + maxR + '. Wybierz DXF z zaznaczonymi magnesami lub plik Magnesy CSV.' : 'Wczytano ' + cells.length + ' punktów z DXF. ' + result.summary.join(' | ') + '.';
  return true;
}

function readCircles(text) {
  if (text.startsWith('AutoCAD Binary DXF')) throw Error('Wymagany tekstowy DXF (ASCII).');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let section = '',
    entity = null,
    out = [],
    blocks = false;
  function flush() {
    if (section !== 'ENTITIES' || !entity) return;
    if (entity.type === 'INSERT') {
      blocks = true;
      return;
    }
    if (entity.type !== 'CIRCLE' || entity.paper === 1) return;
    if (![entity.x, entity.y, entity.r].every(Number.isFinite)) throw Error('Nieprawidłowy okrąg w DXF.');
    if (Math.abs(entity.r - 9.5) > .01) return;
    if (entity.nx !== 0 || entity.ny !== 0 || entity.nz !== 1) throw Error('Wymagany płaski DXF w układzie XY.');
    out.push({
      x: entity.x,
      y: entity.y
    });
  }
  for (let i = 0; i + 1 < lines.length; i += 2) {
    let code = lines[i].trim(),
      value = lines[i + 1].trim();
    if (code === '0') {
      flush();
      entity = {
        type: value,
        nx: 0,
        ny: 0,
        nz: 1
      };
      if (value === 'ENDSEC') section = '';
    } else if (entity?.type === 'SECTION' && code === '2') section = value;else if (entity) {
      const field = {
        '10': 'x',
        '20': 'y',
        '40': 'r',
        '67': 'paper',
        '210': 'nx',
        '220': 'ny',
        '230': 'nz'
      }[code];
      if (field) entity[field] = Number(value);
    }
  }
  flush();
  if (blocks) throw Error('DXF zawiera bloki INSERT. Rozbij je w CAD przed importem.');
  const seen = new Set();
  out = out.filter(p => {
    const key = p.x.toFixed(6) + '|' + p.y.toFixed(6);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!out.length) throw Error('Brak okręgów R=9,5 w przestrzeni modelu.');
  return out.sort((a, b) => b.x - a.x || b.y - a.y);
}
function poolFromDXF(points) {
  const xs = [...new Set(points.map(p => p.x.toFixed(3)))].map(Number).sort((a, b) => b - a),
    ys = [...new Set(points.map(p => p.y.toFixed(3)))].map(Number).sort((a, b) => b - a);
  return points.map((p, i) => ({
    id: i + 1,
    col: xs.indexOf(Number(p.x.toFixed(3))) + 1,
    row: ys.indexOf(Number(p.y.toFixed(3))) + 1,
    x: p.x,
    y: p.y,
    on: false
  }));
}
function matchDXF(pool, points, dx, dy) {
  const found = new Set();
  let missing = 0,
    ambiguous = 0;
  for (const p of points) {
    const candidates = pool.filter(q => Math.hypot(q.x - p.x - dx, q.y - p.y - dy) <= .010000001);
    if (!candidates.length) missing++;else if (candidates.length !== 1 || found.has(candidates[0].id)) ambiguous++;else found.add(candidates[0].id);
  }
  return {
    found,
    missing,
    ambiguous
  };
}

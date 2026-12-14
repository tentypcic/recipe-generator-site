// Preserve the original slot numbers for old weld references. Corrections follow elements.
const correctionId = point => point.element ?? point.slot;
function loadElementCorrections(layout) {
  const flags = new Map();
  layout.mixed = new Set();
  for (const point of layout.points) {
    const id = correctionId(point), enabled = layout.corrected.has(point.slot);
    if (flags.has(id) && flags.get(id) !== enabled) layout.mixed.add(id);
    flags.set(id, enabled);
  }
  layout.corrected = new Set([...flags].filter(([id, enabled]) => enabled && !layout.mixed.has(id)).map(([id]) => id));
  for (const entry of layout.correctionSegments || []) {
    const point = layout.points.find(p => p.uid === entry.from);
    if (point) entry.slot = correctionId(point);
  }
}
function chosenSegments(layout, slot) {
  const marks = layout.points.filter(p => correctionId(p) === slot);
  const byId = new Map(marks.filter(p => p.uid).map(p => [p.uid,p]));
  return (layout.correctionSegments || []).filter(s => s.slot === slot)
    .map(entry => ({entry, a:byId.get(entry.from), b:byId.get(entry.to)}))
    .filter(({a,b}) => a && b && a.p.some((n,i) => n !== b.p[i]));
}
function correctionPair(layout, id) {
  const marks = layout.points.filter(p => correctionId(p) === id);
  if (marks.length === 2) {
    const [a,b] = marks;
    return a.p.some((n,i) => n !== b.p[i]) ? {a,b} : null;
  }
  return chosenSegments(layout, id)[0];
}
function correctionX(layout, id) {
  const pair = correctionPair(layout, id);
  return pair ? (pair.a.p[0] + pair.b.p[0]) / 2 : undefined;
}
function correctionGeometry(layout) {
  const lines = [];
  for (const slot of layout.corrected) {
    const pair = correctionPair(layout, slot);
    if (!pair) continue;
    const line = [pair.a.p, pair.b.p];
    lines.push({slot, marks: line, line});
  }
  return lines;
}
function checkCorrections() {
  layouts.forEach((layout, i) => {
    for (const id of layout.mixed || []) throw Error('U' + (i+1) + ' · E' + id + ' ma różne ustawienia korekcji. Wybierz Tak lub Nie.');
    for (const id of layout.corrected) {
      if (!correctionPair(layout, id)) throw Error('U' + (i+1) + ' · E' + id + ' · Wskaż dwa różne punkty korekcji lub wybierz Nie.');
    }
  });
}
function coords(p) {
  const c = cfg();
  return [c.x + (p[0] - base[0]) * c.s, c.y + (p[1] - base[1]) * c.s];
}
function project(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy,
    t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}
function snap(p) {
  const mode = pickBase ? 'feature' : $('mode').value;
  if (mode === 'free') return {
    p,
    kind: 'dowolny'
  };
  const featuresOnly = mode === 'vertex' || mode === 'feature';
  let best = null;
  if (featuresOnly || $('featureSnap').checked) {
    let radius = 11 / cam.z;
    for (const f of characteristic) {
      if (mode === 'vertex' && !['start', 'end', 'vertex'].includes(f.type)) continue;
      const distance = Math.hypot(f.p[0] - p[0], f.p[1] - p[1]);
      if (distance < radius) {
        radius = distance;
        best = {
          p: f.p,
          kind: featureNames[f.type] || 'punkt charakterystyczny'
        };
      }
    }
  }
  if (!best && !featuresOnly) {
    let radius = 14 / cam.z;
    for (const [a, b] of segments) {
      const q = project(p, a, b);
      const distance = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (distance <= radius) {
        radius = distance;
        best = {
          p: q,
          kind: mode
        };
      }
    }
  }
  return best || {
    p,
    kind: 'brak'
  };
}
function pathMid(path) {
  let length = 0;
  const lens = [];
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    lens.push(d);
    length += d;
  }
  let rest = length / 2;
  for (let i = 0; i < lens.length; i++) {
    if (rest <= lens[i]) {
      const t = lens[i] ? rest / lens[i] : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
    }
    rest -= lens[i];
  }
  return path[0];
}
function buildCharacteristics() {
  characteristic = Array.isArray(D.features) ? D.features : D.paths.flatMap((p, path) => [{
    p: p[0],
    type: 'start',
    path
  }, {
    p: p[p.length - 1],
    type: 'end',
    path
  }, {
    p: pathMid(p),
    type: 'mid',
    path
  }]);
}
function cellFromCenter(center, origin) {
  return (origin + 8975) - center;
}
function cellPosition(xs, origin) {
  const center = (Math.min(...xs) + Math.max(...xs)) / 2;
  return {
    center,
    cell: cellFromCenter(center, origin)
  };
}
function elementCell(element, seams, reference) {
  const characteristic = layouts[active].points.filter(p => p.element === element);
  const source = !reference && characteristic.length ? characteristic : reference ? layouts[active].points.filter(p => p.slot === reference) : [...seams.values()].flat().map(entry => entry.point);
  if (!source.length) throw Error('Brak punktów szczeliny S' + reference + ' w tym ułożeniu.');
  return cellPosition(source.map(point => coords(point.p)[0]), cfg().x);
}

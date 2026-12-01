function chosenSegments(layout, slot) {
  const byId = new Map(layout.points.filter(p => p.slot === slot && p.uid).map(p => [p.uid,p]));
  return (layout.correctionSegments || []).filter(s => s.slot === slot && byId.has(s.from) && byId.has(s.to))
    .map(s => ({entry:s, a:byId.get(s.from), b:byId.get(s.to)}));
}
function correctionX(layout, slot, fallback) {
  const first = chosenSegments(layout, slot)[0];
  return first ? (first.a.p[0] + first.b.p[0]) / 2 : fallback;
}
function correctionGeometry(layout) {
  const groups = new Map();
  for (const {
    slot,
    p
  } of layout.points) {
    if (!layout.corrected.has(slot)) continue;
    if (!groups.has(slot)) groups.set(slot, []);
    groups.get(slot).push(p);
  }
  return [...groups].flatMap(([slot, marks]) => {
    const chosen = chosenSegments(layout, slot);
    if (chosen.length) return chosen.map(({a, b}) => ({slot, marks: [a.p,b.p], line: [a.p,b.p]}));
    const sorted = marks.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let a = sorted[0],
      b = sorted.at(-1);
    // Use the dominant axis to find the endpoints, including near-vertical seams.
    let low = a,
      high = a;
    for (const p of marks) {
      if (p[1] < low[1]) low = p;
      if (p[1] > high[1]) high = p;
    }
    if (high[1] - low[1] > b[0] - a[0]) {
      a = low;
      b = high;
    }
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    const straight = length > 0 && marks.every(p => Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) <= length * Math.max(1e-7, length * 1e-9));
    return {
      slot,
      marks,
      line: straight ? [a, b] : []
    };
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

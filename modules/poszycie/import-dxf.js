function parseDXF(text, name) {
  if (text.startsWith('AutoCAD Binary DXF')) throw Error('To binarny DXF. Zapisz go jako tekstowy DXF (ASCII) i wczytaj ponownie.');
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/),
    pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = Number(lines[i].trim());
    if (!Number.isInteger(c)) throw Error('Nieprawidłowy tekstowy DXF.');
    pairs.push([c, lines[i + 1].trim()]);
  }
  let section = '',
    records = [],
    blocks = {},
    block = null,
    current = null;
  const layers = new Map(),
    pathColors = [];
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') {
      section = pairs[++i]?.[1];
      current = null;
      continue;
    }
    if (c === 0 && v === 'ENDSEC') {
      section = '';
      current = null;
      continue;
    }
    if (section === 'TABLES') {
      if (c === 0) current = v === 'LAYER' ? {
        name: '',
        aci: 7
      } : null;else if (current) {
        if (c === 2) {
          current.name = v;
          layers.set(v, current);
        }
        if (c === 62) current.aci = Math.abs(Number(v));
        if (c === 420) current.rgb = Number(v);
      }
      continue;
    }
    if (section !== 'ENTITIES' && section !== 'BLOCKS') continue;
    if (c === 0) {
      current = {
        type: v,
        data: []
      };
      if (section === 'ENTITIES') records.push(current);else if (v === 'BLOCK') {
        block = {
          header: current,
          entities: []
        };
      } else if (v === 'ENDBLK') {
        if (block) {
          blocks[get(block.header, 2, '')] = block;
          block = null;
        }
      } else if (block) block.entities.push(current);
    } else if (current) current.data.push([c, v]);
  }
  function get(e, c, def = 0) {
    const p = e.data.find(v => v[0] === c);
    return p ? p[1] : def;
  }
  function n(e, c, def = 0) {
    return Number(get(e, c, def));
  }
  function vals(e, c) {
    return e.data.filter(p => p[0] === c).map(p => Number(p[1]));
  }
  const paths = [],
    features = [],
    warnings = new Set();
  const point = (e, x = 10, y = 20) => [n(e, x), n(e, y)];
  function curve(center, rx, ry, a, b, rot = 0) {
    const len = Math.abs(b - a) * Math.max(rx, ry),
      steps = Math.max(12, Math.min(10000, Math.ceil(len / 2)));
    return Array.from({
      length: steps + 1
    }, (_, i) => {
      const t = a + (b - a) * i / steps,
        x = rx * Math.cos(t),
        y = ry * Math.sin(t);
      return [center[0] + x * Math.cos(rot) - y * Math.sin(rot), center[1] + x * Math.sin(rot) + y * Math.cos(rot)];
    });
  }
  function poly(v, closed) {
    if (!v.length) return [];
    const out = [v[0].slice(0, 2)];
    for (let i = 0; i < v.length - (closed ? 0 : 1); i++) {
      let a = v[i],
        b = v[(i + 1) % v.length],
        bulge = a[2] || 0;
      if (Math.abs(bulge) < 1e-10) {
        out.push(b.slice(0, 2));
        continue;
      }
      let dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy);
      if (!length) continue;
      let off = (1 - bulge * bulge) / (4 * bulge),
        center = [(a[0] + b[0]) / 2 - dy * off, (a[1] + b[1]) / 2 + dx * off],
        radius = length * (1 + bulge * bulge) / (4 * Math.abs(bulge)),
        start = Math.atan2(a[1] - center[1], a[0] - center[0]);
      out.push(...curve(center, radius, radius, start, start + 4 * Math.atan(bulge)).slice(1));
    }
    return out;
  }
  function polyFeatures(v, closed) {
    const fs = [];
    v.forEach(p => fs.push({
      p: p.slice(0, 2),
      type: 'vertex'
    }));
    for (let i = 0; i < v.length - (closed ? 0 : 1); i++) {
      const a = v[i],
        b = v[(i + 1) % v.length],
        bulge = a[2] || 0;
      if (Math.abs(bulge) < 1e-10) {
        fs.push({
          p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
          type: 'mid'
        });
        continue;
      }
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy);
      if (!length) continue;
      const off = (1 - bulge * bulge) / (4 * bulge),
        center = [(a[0] + b[0]) / 2 - dy * off, (a[1] + b[1]) / 2 + dx * off],
        r = length * (1 + bulge * bulge) / (4 * Math.abs(bulge)),
        angle = Math.atan2(a[1] - center[1], a[0] - center[0]) + 2 * Math.atan(bulge);
      fs.push({
        p: center,
        type: 'center'
      }, {
        p: [center[0] + r * Math.cos(angle), center[1] + r * Math.sin(angle)],
        type: 'mid'
      });
    }
    return fs;
  }
  function emit(path, transform, extra = null) {
    if (path.length <= 1 || !path.every(p => p.every(Number.isFinite))) return;
    const index = paths.length;
    paths.push(path.map(transform));
    const fs = extra || [{
      p: path[0],
      type: 'start'
    }, {
      p: path[path.length - 1],
      type: 'end'
    }, {
      p: pathMid(path),
      type: 'mid'
    }];
    for (const f of fs) {
      const p = transform(f.p);
      if (p.every(Number.isFinite)) features.push({
        p,
        type: f.type,
        path: index
      });
    }
  }
  function walk(list, transform, depth = 0, inheritedLayer = '0', inheritedColor = null) {
    if (depth > 12) {
      warnings.add('Zbyt głęboko zagnieżdżony blok');
      return;
    }
    for (let i = 0; i < list.length; i++) {
      const e = list[i],
        t = e.type;
      if (n(e, 60) === 1) continue;
      if (n(e, 210) !== 0 || n(e, 220) !== 0 || n(e, 230, 1) !== 1) {
        warnings.add('Pominięto geometrię z nietypową płaszczyzną OCS');
        continue;
      }
      const rawLayer = get(e, 8, '0'),
        layer = rawLayer === '0' ? inheritedLayer : rawLayer;
      const style = layers.get(layer),
        aci = n(e, 62, 256);
      const palette = {
        1: '#d9605e',
        2: '#f2c733',
        3: '#61ad70',
        4: '#58b6cb',
        5: '#3290c9',
        6: '#c47cab'
      };
      const rgb = get(e, 420, null) ?? (aci === 256 ? style?.rgb : null);
      const color = rgb != null ? '#' + Number(rgb).toString(16).padStart(6, '0') : (aci === 0 ? inheritedColor : palette[aci === 256 ? style?.aci : aci]) || '#3899d1';
      const firstPath = paths.length;
      if (t === 'LINE') emit([point(e), point(e, 11, 21)], transform);else if (t === 'ARC' || t === 'CIRCLE') {
        let a = t === 'ARC' ? n(e, 50) * Math.PI / 180 : 0,
          b = t === 'ARC' ? n(e, 51) * Math.PI / 180 : Math.PI * 2;
        if (b <= a) b += Math.PI * 2;
        const center = point(e),
          r = n(e, 40),
          at = t => [center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)],
          fs = t === 'ARC' ? [{
            p: at(a),
            type: 'start'
          }, {
            p: at(b),
            type: 'end'
          }, {
            p: at((a + b) / 2),
            type: 'mid'
          }, {
            p: center,
            type: 'center'
          }] : [{
            p: center,
            type: 'center'
          }, ...[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map(t => ({
            p: at(t),
            type: 'quadrant'
          }))];
        emit(curve(center, r, r, a, b), transform, fs);
      } else if (t === 'ELLIPSE') {
        const major = point(e, 11, 21),
          r = Math.hypot(...major);
        let a = n(e, 41),
          b = n(e, 42, Math.PI * 2);
        if (b <= a) b += Math.PI * 2;
        emit(curve(point(e), r, r * n(e, 40, 1), a, b, Math.atan2(major[1], major[0])), transform);
      } else if (t === 'LWPOLYLINE') {
        const v = [];
        for (const [c, s] of e.data) {
          if (c === 10) v.push([Number(s), 0, 0]);else if (c === 20 && v.length) v[v.length - 1][1] = Number(s);else if (c === 42 && v.length) v[v.length - 1][2] = Number(s);
        }
        emit(poly(v, !!(n(e, 70) & 1)), transform, polyFeatures(v, !!(n(e, 70) & 1)));
      } else if (t === 'POLYLINE') {
        const v = [];
        let flags = n(e, 70);
        while (list[i + 1]?.type === 'VERTEX') {
          const a = list[++i];
          v.push([...point(a), n(a, 42)]);
        }
        if (list[i + 1]?.type === 'SEQEND') i++;
        if (flags & 64 || flags & 16) warnings.add('Pominięto siatkę 3D');else emit(poly(v, !!(flags & 1)), transform, polyFeatures(v, !!(flags & 1)));
      } else if (t === 'SPLINE') {
        const xs = vals(e, 10),
          ys = vals(e, 20),
          weights = vals(e, 41),
          knots = vals(e, 40),
          degree = n(e, 71, 3),
          N = xs.length;
        if (N > degree && ys.length === N && knots.length === N + degree + 1) {
          let length = 0;
          for (let j = 1; j < N; j++) length += Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]);
          const steps = Math.max(128, Math.min(10000, Math.ceil(length / 2))),
            start = knots[degree],
            end = knots[N],
            p = [];
          for (let j = 0; j <= steps; j++) {
            const u = j === steps ? end : start + (end - start) * j / steps;
            let k = degree;
            while (k < N - 1 && u >= knots[k + 1]) k++;
            const q = [];
            for (let z = 0; z <= degree; z++) {
              const a = k - degree + z,
                w = weights[a] ?? 1;
              q.push([xs[a] * w, ys[a] * w, w]);
            }
            for (let r = 1; r <= degree; r++) for (let z = degree; z >= r; z--) {
              const a = k - degree + z,
                den = knots[a + degree - r + 1] - knots[a],
                alpha = den ? (u - knots[a]) / den : 0;
              for (let c = 0; c < 3; c++) q[z][c] = (1 - alpha) * q[z - 1][c] + alpha * q[z][c];
            }
            p.push([q[degree][0] / q[degree][2], q[degree][1] / q[degree][2]]);
          }
          emit(p, transform);
        } else warnings.add('Pominięto SPLINE bez poprawnych punktów kontrolnych / węzłów');
      } else if (t === 'INSERT') {
        const block = blocks[get(e, 2, '')];
        if (!block) {
          warnings.add('Brak definicji bloku ' + get(e, 2, ''));
          continue;
        }
        const origin = point(e),
          bp = point(block.header),
          sx = n(e, 41, 1),
          sy = n(e, 42, 1),
          angle = n(e, 50) * Math.PI / 180,
          rows = n(e, 71, 1),
          cols = n(e, 70, 1);
        if (rows * cols > 10000) throw Error('Zbyt duża tablica bloków.');
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) walk(block.entities, p => {
          let x = (p[0] - bp[0]) * sx + c * n(e, 44),
            y = (p[1] - bp[1]) * sy + r * n(e, 45);
          return transform([origin[0] + x * Math.cos(angle) - y * Math.sin(angle), origin[1] + x * Math.sin(angle) + y * Math.cos(angle)]);
        }, depth + 1, layer, color);
      } else if (['VERTEX', 'SEQEND', 'ATTRIB', 'ATTDEF', 'TEXT', 'MTEXT', 'POINT', 'VIEWPORT'].includes(t)) {} else warnings.add('Pominięto element typu ' + t);
      if (t !== 'INSERT') for (let j = firstPath; j < paths.length; j++) pathColors[j] = color;
    }
  }
  walk(records, p => p);
  if (!paths.length) throw Error('Brak obsługiwanej geometrii 2D w tym DXF.');
  let minx = Infinity,
    miny = Infinity,
    maxx = -Infinity,
    maxy = -Infinity;
  for (const path of paths) for (const p of path) {
    minx = Math.min(minx, p[0]);
    miny = Math.min(miny, p[1]);
    maxx = Math.max(maxx, p[0]);
    maxy = Math.max(maxy, p[1]);
  }
  return {
    paths,
    pathColors,
    features,
    slots: [],
    name,
    bounds: [minx, miny, maxx, maxy],
    warnings: [...warnings]
  };
}

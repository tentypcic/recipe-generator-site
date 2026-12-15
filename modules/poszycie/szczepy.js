function tackArcCenter(a, b, c) {
  const x = b[0] - a[0], y = b[1] - a[1];
  const u = c[0] - a[0], v = c[1] - a[1];
  const cross = x * v - y * u;
  const ab = x*x + y*y, ac = u*u + v*v;
  return {x: a[0] + (ab*v - ac*y)/(2*cross),
    y: a[1] + (ac*x - ab*u)/(2*cross), direction: Math.sign(cross)};
}

function tackPath(source, scale, features) {
  const mids = new Set();
  if (source.length > 1) generateRobotRows(source, mids, [0,0], scale, features);
  const segments = [];
  const arcs = [];
  let total = 0;
  let arc;
  for (let i = 1; i < source.length; i++) {
    const a = source[i-1].p, b = source[i].p;
    if (mids.has(i)) arc = tackArcCenter(a, b, source[i+1].p);
    else if (!mids.has(i-1)) arc = null;
    let length = Math.hypot(b[0]-a[0], b[1]-a[1]) * scale;
    let at = t => [a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])];
    if (arc) {
      const center = arc;
      const start = Math.atan2(a[1]-arc.y, a[0]-arc.x);
      const end = Math.atan2(b[1]-arc.y, b[0]-arc.x);
      const turn = 2*Math.PI;
      const sweep = arc.direction * (((end-start)*arc.direction + turn) % turn);
      const radius = Math.hypot(a[0]-arc.x, a[1]-arc.y);
      length = radius * Math.abs(sweep) * scale;
      at = t => [center.x + radius*Math.cos(start+t*sweep), center.y + radius*Math.sin(start+t*sweep)];
    }
    if (!Number.isFinite(length)) throw Error('Nieprawidłowa długość spoiny.');
    segments.push({start: total, length, at, a, b, arc});
    total += length;
    if (mids.has(i-1)) {
      const start = segments[segments.length-2].start;
      arcs.push({start, end: total, mid: (start + total) / 2});
    }
  }
  return {segments, arcs, total};
}

function sampleTackSeam(source, step, scale, features, limit, endOffset = step) {
  if (!source.length) return [];
  if (source.length === 1) return [[...source[0].p]];
  const {segments, arcs, total} = tackPath(source, scale, features);
  const distances = [];
  function add(distance) {
    if (distances.length >= limit) throw Error('Zbyt wiele punktów szczepów. Zwiększ odstęp.');
    distances.push(distance);
  }
  const first = endOffset, last = total - endOffset;
  const anchors = arcs.map(arc => arc.mid);
  const onArc = d => arcs.some(arc => d >= arc.start && d <= arc.end);
  if (last - first >= step - 1e-9) {
    for (const d of [first, last]) {
      if (!onArc(d) && arcs.every(arc => Math.abs(arc.mid - d) >= step - 1e-9)) anchors.push(d);
    }
  }
  if (!anchors.length) anchors.push(total / 2);
  anchors.sort((a, b) => a - b);
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    add(a);
    if (i + 1 === anchors.length) break;
    const span = anchors[i+1] - a;
    const intervals = Math.floor(span / step + 1e-10);
    if (intervals > limit) throw Error('Zbyt wiele punktów szczepów. Zwiększ odstęp.');
    for (let j = 1; j < intervals; j++) {
      const d = a + span * j / intervals;
      if (!onArc(d)) add(d);
    }
  }
  let index = 0;
  return distances.map(distance => {
    while (index + 1 < segments.length && segments[index+1].start <= distance) index++;
    const segment = segments[index];
    return segment.at((distance - segment.start) / segment.length);
  });
}

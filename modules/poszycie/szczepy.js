function tackArcCenter(a, b, c) {
  const x = b[0] - a[0], y = b[1] - a[1];
  const u = c[0] - a[0], v = c[1] - a[1];
  const cross = x * v - y * u;
  const ab = x*x + y*y, ac = u*u + v*v;
  return {x: a[0] + (ab*v - ac*y)/(2*cross),
    y: a[1] + (ac*x - ab*u)/(2*cross), direction: Math.sign(cross)};
}

function sampleTackSeam(source, step, scale, features, limit) {
  if (!source.length) return [];
  const mids = new Set();
  if (source.length > 1) generateRobotRows(source, mids, [0,0], scale, features);
  if (source.length === 1) return [[...source[0].p]];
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
    segments.push({start: total, length, at});
    total += length;
    if (mids.has(i-1)) {
      const start = segments[segments.length-2].start;
      arcs.push({start, end: total, mid: (start + total) / 2});
    }
  }
  const distances = [];
  function add(distance) {
    if (distances.length >= limit) throw Error('Zbyt wiele punktów szczepów. Zwiększ odstęp.');
    distances.push(distance);
  }
  // Keep the end margins exact; distribute any remainder between interior tacks.
  function fill(left, right, straightStart, straightEnd) {
    const width = right - left;
    const count = Math.floor(width / step + 1e-10) - 1;
    if (count < 1) return;
    if (count > limit) throw Error('Zbyt wiele punktów szczepów. Zwiększ odstęp.');
    for (let j = 0; j < count; j++) {
      const d = count === 1 ? left + width / 2
        : left + step + j * (width - 2 * step) / (count - 1);
      if (d > straightStart && d < straightEnd) add(d);
    }
  }
  let left = 0, straightStart = 0;
  for (const bend of arcs) {
    fill(left, bend.mid, straightStart, bend.start);
    add(bend.mid);
    left = bend.mid;
    straightStart = bend.end;
  }
  fill(left, total, straightStart, total);
  if (!distances.length) add(total / 2);
  let index = 0;
  return distances.map(distance => {
    while (index + 1 < segments.length && segments[index+1].start <= distance) index++;
    const segment = segments[index];
    return segment.at((distance - segment.start) / segment.length);
  });
}

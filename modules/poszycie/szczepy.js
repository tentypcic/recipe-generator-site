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
  }
  const intervals = Math.max(1, Math.floor(total / step));
  if (intervals + 1 > limit) throw Error('Zbyt wiele punktów szczepów. Zwiększ odstęp.');
  const result = [[...source[0].p]];
  const margin = (total - intervals * step) / 2;
  let segmentIndex = 0;
  for (let n = 1; n < intervals; n++) {
    const distance = n * step + margin;
    while (segmentIndex < segments.length - 1 &&
      segments[segmentIndex].start + segments[segmentIndex].length < distance) segmentIndex++;
    const segment = segments[segmentIndex];
    result.push(segment.at((distance - segment.start) / segment.length));
  }
  result.push([...source.at(-1).p]);
  return result;
}

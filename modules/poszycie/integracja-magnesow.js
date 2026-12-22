'use strict';

let showMagnets = false,
  markers = [],
  magnetRequest = 0;
function refreshMagnets() {
  if (!showMagnets) return;
  const request = ++magnetRequest,
    channel = new MessageChannel();
  channel.port1.onmessage = e => {
    channel.port1.close();
    if (request !== magnetRequest || !showMagnets) return;
    markers = e.data;
    $('magnetInfo').textContent = markers.length ? 'Użyte (czerwone) · Dostępne (zielone) · Wykluczone (szare)' : 'Brak siatki magnesów. Wczytaj ją w zakładce Magnesy.';
    draw();
  };
  parent.postMessage({
    type: 'wj-ask-magnets'
  }, '*', [channel.port2]);
}
$('showMagnets').onchange = event => {
  showMagnets = event.target.checked;
  $('magnetInfo').hidden = !showMagnets;
  $('magnetInfo').textContent = '';
  markers = [];
  refreshMagnets();
  draw();
};
window.addEventListener('message', e => {
  if (e.source === parent && e.data?.type === 'wj-resume') refreshMagnets();
});

let displayedCorrections = [];
let outlineGeometry = null,
  outlineVersion = 0;
// One SVG subpath per weld. Reflect Y just like the sheet in the comparison view.
function comparisonWelds(layout, toMM, scale) {
  const commands = [];
  function xy(point) {
    const [x, y] = toMM(point);
    return x + ' ' + -y;
  }
  for (const seams of groupedWelds(layout.welds, layout).values()) {
    for (const entries of seams.values()) {
      if (entries.length < 2) continue;
      const {segments} = weldPreviewGeometry(entries, scale);
      commands.push('M' + xy(entries[0].point.p));
      for (const {a, b, arc, length} of segments) {
        if (!arc) {
          commands.push('L' + xy(b));
          continue;
        }
        const radius = Math.hypot(a[0] - arc.x, a[1] - arc.y) * scale;
        const large = length > Math.PI * radius ? 1 : 0;
        const sweep = arc.direction < 0 ? 1 : 0;
        commands.push('A' + [radius, radius, 0, large, sweep, xy(b)].join(' '));
      }
    }
  }
  return commands.join(' ');
}

function weldOutline() {
  if (!D.paths.length) return {
    paths: []
  };
  try {
    const {
      x,
      y,
      s
    } = cfg();
    if (outlineGeometry !== D.paths) {
      outlineGeometry = D.paths;
      outlineVersion++;
    }
    checkCorrections();
    const correctionSlots = layouts.map(layout => summarizeSlots(layout.points).filter(slot => layout.corrected.has(slot.slot) && Number.isFinite(slot.centerX)).map(slot => ({
      number: slot.slot,
      x: Number((x + (correctionX(layout,slot.slot) - base[0]) * s).toFixed(6))
    })));
    const toMM = ([px, py]) => [x + (px - base[0]) * s, y + (py - base[1]) * s];
    const seams = layouts.map(l => correctionGeometry(l).map(g => ({
      slot: g.slot,
      line: g.line.map(toMM),
      marks: g.marks.map(toMM)
    })));
    return {
      seams,
      weldPaths: layouts.map(layout => comparisonWelds(layout, toMM, s)),
      correctionSlots,
      name: D.name,
      colors: D.pathColors || [],
      signature: [outlineVersion, ...base, x, y, s].join('/'),
      paths: D.paths.map(path => path.map(([px, py]) => [x + (px - base[0]) * s, y + (py - base[1]) * s]))
    };
  } catch (err) {
    return {
      paths: [],
      error: err.message
    };
  }
}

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

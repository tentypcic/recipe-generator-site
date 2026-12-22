'use strict';

let drawingRevision = 0;
let previousGrid = null;
let view = null;
let drag = null;
const svg = $('comparePlot');
new ResizeObserver(() => {
  if (!view || !svg.clientWidth) return;
  scalePreviewDetails();
  positionSlider();
}).observe(svg);
const ns = 'http://www.w3.org/2000/svg';
let pinOverlay = {
    pins: []
  },
  pinPort = null;
$('tabCompare').onclick = () => {
  comparisonMode(true);
  editorMode = 'magnets';
  render();
  requestOutline();
};

$('compareZoomIn').onclick = () => zoomComparison(0.8);
$('compareZoomOut').onclick = () => zoomComparison(1.25);
svg.addEventListener('wheel', event => {
  if (!view) return;
  event.preventDefault();
  zoomComparison(event.deltaY < 0 ? 0.8 : 1.25, viewLocked ? null : localPoint(event));
}, {
  passive: false
});
let viewLocked = false;
$('compareLock').onclick = () => {
  viewLocked = !viewLocked;
  $('compareLock').setAttribute('aria-pressed',String(viewLocked));
  $('compareLock').textContent = viewLocked ? 'Odblokuj widok' : 'Zablokuj widok';
  $('compareLock').classList.toggle('primary',viewLocked);
};
svg.onpointerdown = e => {
  if (!view || e.button !== 0) return;
  drag = {
    id: e.pointerId,
    start: localPoint(e),
    x: e.clientX,
    y: e.clientY,
    cell: e.target.getAttribute('data-cell'),
    moved: false
  };
  svg.setPointerCapture(e.pointerId);
};
svg.onpointermove = e => {
  if (!drag || drag.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) drag.moved = true;
  if (!drag.moved || viewLocked) return;
  const p = localPoint(e);
  view[0] += drag.start.x - p.x;
  view[1] += drag.start.y - p.y;
  svg.setAttribute('viewBox', view.join(' '));
  positionSlider();
};
svg.onpointerup = e => {
  if (!drag || drag.id !== e.pointerId) return;
  const {
    cell,
    moved
  } = drag;
  drag = null;
  if (editorMode === 'clamps') {
    if (!moved) pickCylinderPoint(localPoint(e));
    return;
  }
  if (cell && !moved) assign(...cell.split(',').map(Number));
};
svg.onpointercancel = () => {
  drag = null;
};
$('compareFit').onclick = () => {
  view = null;
  renderComparison();
};

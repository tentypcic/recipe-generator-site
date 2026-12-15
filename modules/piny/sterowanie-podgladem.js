$('fit').onclick = fit;
$('labels').onchange = draw;
$('grid').onchange = draw;
$('clearHighlight').onclick = () => setHighlight(null);
c.onpointerdown = e => {
  drag = {
    x: e.clientX,
    y: e.clientY,
    ox: v.x,
    oy: v.y,
    moved: false
  };
  c.setPointerCapture(e.pointerId);
};
c.onpointermove = e => {
  const r = c.getBoundingClientRect();
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved && $('panLock').getAttribute('aria-pressed') !== 'true') {
      v.x = drag.ox + dx;
      v.y = drag.oy + dy;
      draw();
    }
  } else {
    const axis = axisHit(e.clientX - r.left, e.clientY - r.top),
      p = hit(e.clientX - r.left, e.clientY - r.top);
    if (axis) {
      c.style.cursor = 'pointer';
      $('info').textContent = 'Kliknij, aby podświetlić ' + (axis.key === 'col' ? 'kolumnę ' : 'wiersz ') + axis.n;
      return;
    }
    c.style.cursor = p ? 'pointer' : $('panLock').getAttribute('aria-pressed') === 'true' ? 'default' : 'grab';
    $('info').textContent = p ? 'Pin ' + p.id + ' | Kolumna ' + p.col + ' | Wiersz ' + p.row + ' | X=' + outputPoint(p).x + ' | Y=' + outputPoint(p).y + ' | ' + (p.on ? 'Aktywny' : 'Nieaktywny') : '';
  }
};
c.onpointerup = e => {
  if (drag && !drag.moved) {
    const r = c.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top,
      axis = axisHit(x, y);
    if (axis) {
      setHighlight(highlight?.key === axis.key && highlight.n === axis.n ? null : axis);
      drag = null;
      return;
    }
    const p = hit(x, y);
    if (p) {
      if (baseMode) {
        crossBase = null;
        baseId = p.id;
        baseMode = false;
        dirty = true;
        baseUI();
        table();
      } else {
        p.on = !p.on;
        dirty = true;
        update();
      }
    }
  }
  drag = null;
};
c.onpointercancel = () => drag = null;
$('pinZoomIn').onclick = () => zoomPins(1.2);
$('pinZoomOut').onclick = () => zoomPins(1 / 1.2);
c.addEventListener('wheel', e => {
  e.preventDefault();
  const r = c.getBoundingClientRect();
  zoomPins(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
}, {
  passive: false
});

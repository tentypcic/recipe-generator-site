'use strict';

canvas.onpointerdown = e => {
  if (!D.paths.length) {
    status('Najpierw wczytaj własny plik DXF.');
    return;
  }
  if (e.button !== 0 && e.button !== 1) return;
  canvas.setPointerCapture(e.pointerId);
  down = {
    xy: pos(e),
    cam: {
      ...cam
    },
    button: e.button
  };
  moved = false;
};
canvas.onpointermove = e => {
  const a = pos(e);
  if (down) {
    const dx = a[0] - down.xy[0],
      dy = a[1] - down.xy[1];
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (moved) {
      if ($('panLock').getAttribute('aria-pressed') === 'true') return;
      cam.x = down.cam.x - dx / cam.z;
      cam.y = down.cam.y + dy / cam.z;
      hover = null;
      draw();
      return;
    }
  }
  hover = snap(world(...a));
  try {
    const c = coords(hover.p);
    $('readout').textContent = 'X: ' + fmt(c[0]) + '   Y: ' + fmt(c[1]) + ' mm  | ' + (hover.kind === 'brak' ? 'brak przyciągania' : hover.kind);
  } catch (e) {
    status(e.message);
  }
  draw();
};
canvas.onpointerup = e => {
  if (!down) return;
  let click = !moved && down.button === 0;
  down = null;
  if (!click) return;
  hover = snap(world(...pos(e)));
  if (segmentPick && !pickBase) return pickEndpoint(...pos(e));
  if (pickBase) {
    base = [...hover.p];
    pickBase = false;
    $('basePick').textContent = 'Wskaż bazę na rysunku';
    status('Ustawiono bazę. Wszystkie współrzędne przeliczono.');
    update();
    return;
  }
  try {
    cfg();
    if ($('mode').value !== 'free' && hover.kind === 'brak') throw Error('Przybliż rysunek i kliknij bliżej wybranej geometrii lub wybierz „Dowolny punkt”.');
    if (sheetMode !== 'points') {
      points.push({
        p: [...hover.p],
        ...(sheetMode === 'welds' ? weldChoice() : {element: Number($('wElement').value)})
      });
      status('Dodano punkt P' + points.length + '.');
      update();
      return;
    }
    const id = activeElementId();
    const [x,y] = pos(e);
    if (elementMarks(id).some(point => {
      const [px,py] = screen(point.p);
      return Math.hypot(x-px,y-py) <= 5 || point.p.every((n,i) => Math.abs(n - hover.p[i]) < 1e-8);
    })) {
      return status('Ten punkt już należy do E' + id + '.');
    }
    points.push({p: [...hover.p], slot:id, element:id});
    startCorrectionPick();
    status('Dodano punkt P' + points.length + ' do E' + id + '.');
    update();
  } catch (e) {
    status(e.message);
  }
};
canvas.onpointercancel = () => {
  down = null;
};
canvas.onpointerleave = () => {
  if (!down) {
    hover = null;
    draw();
  }
};
canvas.onwheel = e => {
  e.preventDefault();
  const a = pos(e),
    before = world(...a);
  cam.z = Math.max(.015, Math.min(100, cam.z * Math.exp(-e.deltaY * .001)));
  const after = world(...a);
  cam.x += before[0] - after[0];
  cam.y += before[1] - after[1];
  draw();
};
$('fit').onclick = () => fit();
$('fitAll').onclick = () => fit(true);
$('zoomIn').onclick = () => {
  cam.z = Math.min(100, cam.z * 1.4);
  draw();
};
$('zoomOut').onclick = () => {
  cam.z = Math.max(.015, cam.z / 1.4);
  draw();
};
$('basePick').onclick = () => {
  if (!D.paths.length) {
    status('Najpierw wczytaj DXF.');
    return;
  }
  segmentPick = null;
  pickBase = !pickBase;
  update();
  showDrawingAction();
  $('basePick').textContent = pickBase ? 'Anuluj wybór bazy' : 'Wskaż bazę na rysunku';
  status(pickBase ? 'Kliknij punkt bazowy. Przyciąganie do punktów charakterystycznych jest aktywne.' : 'Anulowano wybór bazy.');
};
function restoreDefaultBase() {
  const source = D.defaultBase;
  if (!source) return;
  base = [...source.point];
  $('bx').value = source.x;
  $('by').value = source.y;
  $('scale').value = source.scale;
  hover = null;
  pickBase = false;
  $('basePick').textContent = 'Wskaż bazę na rysunku';
  update();
}
$('defaultBase').onclick = () => {
  restoreDefaultBase();
  status('Przywrócono domyślną bazę rysunku.');
};
['labels', 'mode', 'featureShow', 'featureSnap'].forEach(id => $(id).onchange = () => {
  hover = null;
  draw();
});

(() => {
  let active = null;
  const lock = document.getElementById('panLock');
  lock?.addEventListener('click', () => {
    const locked = lock.getAttribute('aria-pressed') !== 'true';
    lock.setAttribute('aria-pressed', String(locked));
    lock.textContent = locked ? 'Odblokuj widok' : 'Zablokuj widok';
  });
  const picker = document.querySelector('.layout-picker');
  const anchor = document.createComment('Miejsce wyboru ułożenia');
  if (picker) picker.before(anchor);
  function expand(item) {
    if (active) {
      if (picker) anchor.after(picker);
      active.panel.classList.remove('wj-max-preview');
      active.button.textContent = 'Powiększ okno';
      active.button.setAttribute('aria-pressed', 'false');
      active.button.focus({
        preventScroll: true
      });
    }
    active = item;
    document.documentElement.classList.toggle('wj-preview-open', !!item);
    if (item) {
      item.panel.classList.add('wj-max-preview');
      if (picker) item.panel.prepend(picker);
      item.button.textContent = 'Przywróć okno';
      item.button.setAttribute('aria-pressed', 'true');
    }
    parent.postMessage({
      type: 'wj-max-preview',
      open: !!item
    }, '*');
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  function setupZoom(slot) {
    const select = slot.querySelector('[data-scale]');
    if (!select) return;
    const fixture = select.id === 'viewScale';
    function apply(value) {
      select.value = value;
      select.dispatchEvent(new Event('change'));
    }
    slot.querySelector('[data-fit]').onclick = () => apply('fit');
    for (const step of slot.querySelectorAll('[data-factor]')) {
      step.onclick = () => {
        const plot = document.getElementById('plot');
        const grid = document.querySelector('table#grid');
        const measured = fixture
          ? parseFloat(plot.style.width) / plot.viewBox.baseVal.width
          : grid.getBoundingClientRect().width / grid.offsetWidth;
        const current = Number(select.value) || measured || 1;
        const value = String(Math.min(8, Math.max(0.01, current * Number(step.dataset.factor))));
        apply(value);
      };
    }
  }

  const grid = document.querySelector('table#grid');
  if (grid) {
    const output = document.getElementById('gridCoordinates');
    const update = e => { output.textContent = e.target.closest('[data-xy]')?.dataset.xy || 'Wskaż punkt matrycy'; };
    grid.addEventListener('pointerover', update);
    grid.addEventListener('focusin', update);
    grid.addEventListener('pointerleave', () => { output.textContent = 'Wskaż punkt matrycy'; });
    const plot = document.getElementById('comparePlot');
    const readout = document.getElementById('compareCoordinates');
    plot.addEventListener('pointermove', e => {
      if (!plot.childElementCount || readout.hidden) return;
      const matrix = plot.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      readout.textContent = 'X: ' + point.x.toFixed(3) + '   Y: ' + (-point.y).toFixed(3) + ' mm';
    });
    plot.addEventListener('pointerleave', () => { readout.textContent = 'Wskaż miejsce na rysunku'; });
  }

  for (const slot of document.querySelectorAll('.preview-tools')) {
    const panel = slot.closest('.preview-head').parentElement;
    setupZoom(slot);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Powiększ okno';
    button.setAttribute('aria-pressed', 'false');
    slot.append(button);
    button.onclick = () => expand(active?.panel === panel ? null : {
      panel,
      button
    });
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && active && !document.querySelector('.preview-help:popover-open')) {
      e.preventDefault();
      expand(null);
    }
  });
  window.addEventListener('message', e => {
    if (e.source === parent && e.data?.type === 'wj-close-preview' && active) expand(null);
  });
})();

// Size previews from their document position, independent of page scrolling.
(() => {
  const surfaces = document.querySelectorAll('.plot-panel .plot, .wj-frame #canvas, .drawing .viewport, #gridViewport, #comparePlot');
  function layout() {
    for (const surface of surfaces) {
      if (!surface.getClientRects().length) continue;
      if (innerWidth < 980 || surface.closest('.wj-max-preview')) {
        surface.style.removeProperty('height');
        surface.style.removeProperty('min-height');
        continue;
      }
      const top = surface.getBoundingClientRect().top + scrollY;
      const footer = surface.parentElement.querySelector(':scope > .preview-footer');
      const reserve = footer?.offsetHeight ? footer.offsetHeight + 6 : 0;
      const available = Math.max(240, Math.floor(innerHeight - top - reserve - 12));
      const height = available + 'px';
      if (surface.style.height !== height) {
        surface.style.minHeight = '0';
        surface.style.height = height;
      }
    }
  }
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; layout(); });
  }
  const observer = new ResizeObserver(schedule);
  for (const item of document.querySelectorAll('main, main > *, .preview-footer, .preview-head, .drawing-options, .pin-display-options, .compare-details, .mode-strip, .layout-picker, .weld-target')) observer.observe(item);
  window.addEventListener('resize', schedule);
  document.addEventListener('click', schedule, true);
  schedule();
})();

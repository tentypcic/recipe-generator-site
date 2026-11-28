(() => {
  let active = null;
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
    const select = slot.querySelector('select');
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
        select.querySelector('[data-custom]')?.remove();
        if (![...select.options].some(option => option.value === value)) {
          const option = new Option(Math.round(Number(value) * 100) + '%', value);
          option.dataset.custom = '';
          select.add(option);
        }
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
    const toggle = slot.querySelector('[data-coordinates]');
    const labels = panel.querySelector('#view') && document.getElementById('labels');
    const readout = panel.querySelector(':scope > .preview-position, :scope > .coordinates, :scope > #info, #readout');
    function showCoordinates(show) {
      if (readout) readout.hidden = !show;
      toggle.textContent = show ? 'Ukryj współrzędne' : 'Pokaż współrzędne';
      toggle.setAttribute('aria-pressed', String(show));
    }
    showCoordinates(labels ? labels.checked : true);
    labels && labels.addEventListener('change', () => showCoordinates(labels.checked));
    toggle.onclick = () => {
      if (labels) labels.click();
      else showCoordinates(toggle.getAttribute('aria-pressed') !== 'true');
    };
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
    if (e.key === 'Escape' && active) {
      e.preventDefault();
      expand(null);
    }
  });
  window.addEventListener('message', e => {
    if (e.source === parent && e.data?.type === 'wj-close-preview' && active) expand(null);
  });
})();

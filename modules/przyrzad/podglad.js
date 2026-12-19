function plot() {
  const svg = $('plot'),
    ns = 'http://www.w3.org/2000/svg';
  svg.replaceChildren();
  if (!xs.length || !ys.length) return;
  const width = Math.max(760, xs.length * 38 + 120),
    height = Math.max(420, ys.length * 30 + 120),
    left = 45,
    right = width - 80,
    top = 78,
    bottom = height - 45;
  const box = svg.parentElement,
    availableWidth = box.clientWidth || 760,
    availableHeight = box.clientHeight || 420;
  const fit = $('viewScale').value === 'fit',
    scale = fit ? Math.min(availableWidth / width, availableHeight / height) : Number($('viewScale').value) || 1;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.style.width = width * scale + 'px';
  svg.style.height = height * scale + 'px';
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const xp = x => xmin === xmax ? right : left + (x - xmin) / (xmax - xmin) * (right - left),
    yp = y => ymin === ymax ? top : bottom - (y - ymin) / (ymax - ymin) * (bottom - top);
  function el(tag, attrs, text) {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    svg.append(n);
    return n;
  }
  function action(n, label, fn) {
    n.setAttribute('role', 'button');
    n.setAttribute('tabindex', '0');
    n.setAttribute('aria-label', label);
    const title = document.createElementNS(ns, 'title');
    title.textContent = label;
    n.append(title);
    n.onclick = fn;
    n.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fn();
      }
    };
  }
  xs.forEach((x, i) => {
    el('line', {
      x1: xp(x),
      x2: xp(x),
      y1: top - 8,
      y2: bottom + 8,
      stroke: 'var(--line, #dfe7ee)'
    });
    el('text', {
      x: xp(x),
      y: 38,
      fill: 'var(--text, #304b65)',
      'font-size': 14,
      'text-anchor': 'middle'
    }, i + 1);
  });
  ys.forEach((y, i) => {
    el('line', {
      x1: left - 10,
      x2: right + 10,
      y1: yp(y),
      y2: yp(y),
      stroke: 'var(--line, #dfe7ee)',
      'stroke-dasharray': '3 5'
    });
    el('text', {
      x: right + 24,
      y: yp(y) + 5,
      fill: 'var(--text, #304b65)',
      'font-size': 14
    }, i + 1);
  });
  el('text', {
    x: (left + right) / 2,
    y: 18,
    fill: 'var(--muted, #526b85)',
    'font-size': 13,
    'text-anchor': 'middle'
  }, 'Kolumny');
  for (let c = 0; c < xs.length; c++) for (let r = 0; r < ys.length; r++) {
    const off = excluded.has(`${c}:${r}`);
    el('circle', {
      cx: xp(xs[c]),
      cy: yp(ys[r]),
      r: 4,
      fill: off ? '#c34f36' : '#269377',
      'pointer-events': 'none'
    });
    const hit = el('circle', {
      cx: xp(xs[c]),
      cy: yp(ys[r]),
      r: 8,
      fill: 'transparent',
      'data-point': `${c + 1},${r + 1}`
    });
    action(hit, `Pole [${c + 1}, ${r + 1}], X=${xs[c]}, Y=${ys[r]}: ${off ? 'wykluczone' : 'aktywne'}. Kliknij, aby zmienić.`, () => flipPoint(c, r));
  }
  const layout = `${xs.length}:${ys.length}:${$('viewScale').value}`;
  if (svg.dataset.layoutKey !== layout) {
    svg.dataset.layoutKey = layout;
    svg.parentElement.scrollLeft = svg.parentElement.scrollWidth;
    svg.parentElement.scrollTop = 0;
  }
}
function resizePlot() {
  if (resizeFrame) cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    plot();
  });
}

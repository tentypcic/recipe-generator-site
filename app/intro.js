(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if ((location.hash && location.hash !== '#instrukcja') || reducedMotion.matches) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'intro-layer';
  dialog.setAttribute('aria-label', 'Animacja powitalna');
  dialog.append(document.querySelector('#introTemplate').content.cloneNode(true));
  document.body.append(dialog);
  const train = dialog.querySelector('img');
  // Paint once per viewport size. Only the layer positions change during the ride.
  function paintLandscape() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    dialog.querySelectorAll('canvas').forEach((canvas, layer) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx || !height) return;
      ctx.scale(ratio, ratio);
      if (layer === 0) {
        ctx.fillStyle = '#f1f6ff77';
        for (let i = 1; i < 100; i++) {
          ctx.beginPath();
          ctx.arc(width * (i * .618 % 1), height * (i * .713 % .53), .4 + i % 3 * .28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = ['#43576d', '#253d54', '#142739'][layer];
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width + 3; x += 3) {
        const z = x / Math.max(height * 1.5, width * .45);
        const ridge = .69 + .085 * layer + .054 * Math.sin(z * 8 + layer)
          + .036 * Math.sin(z * 14) + .012 * Math.cos(z * 54) + .005 * Math.sin(z * 113);
        ctx.lineTo(x, height * ridge);
      }
      ctx.lineTo(width, height);
      ctx.fill();
      if (layer !== 2) return;
      ctx.shadowColor = '#ffc17a';
      ctx.shadowBlur = 7;
      for (let i = 0; i < width / 13; i++) {
        ctx.fillStyle = i % 3 ? '#ffc886' : '#def9ff';
        ctx.fillRect(width * (i * .382 % 1), height * (.96 - .04 * Math.sin(i) ** 2), 2, 2);
      }
    });
  }
  let timeout = setTimeout(finish, 4000);
  function finish() {
    window.removeEventListener('resize', paintLandscape);
    clearTimeout(timeout);
    window.removeEventListener('hashchange', finish);
    reducedMotion.removeEventListener('change', finish);
    dialog.remove();
  }
  dialog.querySelector('button').onclick = finish;
  dialog.addEventListener('cancel', finish);
  dialog.addEventListener('animationend', event => {
    if (event.animationName === 'intro-out') finish();
  });
  window.addEventListener('hashchange', finish);
  reducedMotion.addEventListener('change', finish);
  dialog.showModal();
  train.decode().then(() => {
    if (!dialog.isConnected) return;
    clearTimeout(timeout);
    timeout = setTimeout(finish, 9500);
    paintLandscape();
    window.addEventListener('resize', paintLandscape);
    dialog.classList.add('playing');
  }, finish);
})();

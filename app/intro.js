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
    dialog.querySelectorAll('canvas').forEach((canvas, index) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx || !height) return;
      ctx.scale(ratio, ratio);
      if (canvas.classList.contains('intro-stars')) {
        // Stable positions during a resize. A few brighter stars catch the eye.
        let seed = 1342;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let i = 0; i < Math.max(100,width * height / 3200); i++) {
          const x = width * random(), y = height * random() * .76;
          const radius = .32 + random() ** 3 * 1.12;
          ctx.fillStyle = i % 5 ? '#e2efff' : '#ffe7b5';
          ctx.globalAlpha = (.45 + random() * .55) * (1 - y / height);
          ctx.shadowColor = '#91cdff';
          ctx.shadowBlur = radius > 1 ? 5 : 0;
          ctx.beginPath();
          ctx.arc(x,y,radius,0,Math.PI*2);
          ctx.fill();
        }
        return;
      }
      const layer = index - 1;
      const mountains = ctx.createLinearGradient(0,height*.55,0,height);
      mountains.addColorStop(0,['#747599','#3c567a','#142f4b'][layer]);
      mountains.addColorStop(1,['#f6b497','#b9989a','#385271'][layer]);
      ctx.fillStyle = mountains;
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

(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if ((location.hash && location.hash !== '#instrukcja') || reducedMotion.matches) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'intro-layer';
  dialog.setAttribute('aria-label', 'Animacja powitalna');
  dialog.append(document.querySelector('#introTemplate').content.cloneNode(true));
  document.body.append(dialog);
  const car = dialog.querySelector('img');
  let timeout = setTimeout(finish, 4000);
  function finish() {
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
  car.decode().then(() => {
    if (!dialog.isConnected) return;
    const width = car.getBoundingClientRect().width;
    const travel = innerWidth + 1.1 * width;
    const tireDiameter = width * 150 / 960;
    dialog.style.setProperty('--rotation', -(travel / (Math.PI * tireDiameter)) + 'turn');
    clearTimeout(timeout);
    timeout = setTimeout(finish, 8000);
    dialog.classList.add('playing');
  }, finish);
})();

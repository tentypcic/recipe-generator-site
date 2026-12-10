(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if ((location.hash && location.hash !== '#instrukcja') || reducedMotion.matches) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'intro-layer';
  dialog.setAttribute('aria-label', 'Animacja powitalna');
  dialog.append(document.querySelector('#introTemplate').content.cloneNode(true));
  document.body.append(dialog);
  const train = dialog.querySelector('img');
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
  train.decode().then(() => {
    if (!dialog.isConnected) return;
    clearTimeout(timeout);
    timeout = setTimeout(finish, 9500);
    dialog.classList.add('playing');
  }, finish);
})();

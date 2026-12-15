'use strict';

function fileFailure(target, file, error) {
  const reason = error.name === 'NotReadableError'
    ? 'Sprawdź, czy plik jest dostępny i czy masz uprawnienia do odczytu.'
    : error.message;
  target.textContent = 'Nie wczytano ' + (file ? 'pliku „' + file.name + '”. ' : 'pliku. ') + reason;
}
document.addEventListener('change', event => {
  const alert = document.getElementById('fileError');
  if (alert && event.target.matches('.files input[type=file]')) alert.textContent = '';
}, true);

window.addEventListener('message', event => {
  if (event.source !== parent || event.data?.type !== 'wj-focus-issue') return;
  const target = event.data.focus;
  if (target === 'corrections') document.getElementById('tabCorrections')?.click();
  if (!target && document.body.dataset.module === 'magnesy') {
    window.dispatchEvent(new Event('wj-locate-clamp'));
  }
  const selectors = {name: '[data-output-name]', pins: '#baseX:enabled, #chooseBase', corrections: '#tabCorrections'};
  requestAnimationFrame(() => {
    const visible = selector => [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
    const field = (Object.hasOwn(selectors, target) && visible(selectors[target])) ||
      visible('[aria-invalid=true]') || visible('.status.bad, #error:not(:empty), #fileError:not(:empty)') ||
      visible('.files');
    if (!field) return;
    field.scrollIntoView({block: 'center', inline: 'nearest'});
    field.focus({preventScroll: true});
    field.classList.add('issue-focus');
    setTimeout(() => field.classList.remove('issue-focus'), 3500);
  });
});

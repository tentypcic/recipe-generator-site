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

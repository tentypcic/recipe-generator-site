'use strict';

// Update the displayed source only after the importer commits its data.
function acceptImport(input, file, ...replaced) {
  function display(control, name) {
    document.getElementById(control.getAttribute('aria-describedby')).textContent = name || 'Nie wybrano pliku';
    control.title = name;
  }
  display(input, file.name);
  for (const id of replaced) display(document.getElementById(id), '');
}

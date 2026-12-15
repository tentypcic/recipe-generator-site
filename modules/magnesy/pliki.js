'use strict';

let fileRevision = 0;
async function openFile(el, fn) {
  const file = el.files[0];
  if (!file) return;
  const revision = ++fileRevision;
  try {
    if (el.id === 'magnetDXF' && file.size > 15000000) throw Error('Maksymalny rozmiar DXF to 15 MB.');
    const text = await file.text();
    if (revision !== fileRevision) return;
    if (fn(text, file.name) === false) return;
    const label = $(el.getAttribute('aria-describedby'));
    label.textContent = file.name;
    el.title = file.name;
  } catch (e) {
    if (el.id === 'magnetDXF') {
      $('clickStatus').className = 'status bad';
      $('clickStatus').textContent = e.message;
    }
    alert(e.message);
  } finally {
    if (el.files[0] === file) el.value = '';
  }
}

$('magnetDXF').onchange = () => openFile($('magnetDXF'), importMagnetDXF);
$('recipeFile').onchange = () => openFile($('recipeFile'), (t, n) => {
  const data = parseRecipe(t);
  if (!confirm('Zastąpić wszystkie ułożenia wraz z dociskami receptą z pliku?')) return false;
  recipes = data;
  generatorNaming.imported(n.replace(/\.csv$/i, ''));
  render();
});
$('export').onclick = () => {
  const e = errors();
  if (e.length) return alert('Popraw receptę przed eksportem:\n' + e.slice(0, 8).join('\n'));
  downloadFile(generatorNaming.stem() + '.csv', exportText(), 'text/csv;charset=utf-8');
};

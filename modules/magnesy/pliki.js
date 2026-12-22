'use strict';

(() => {
  let fileRevision = 0;
  async function openFile(el, fn) {
    const file = el.files[0];
    if (!file) return;
    const revision = ++fileRevision;
    try {
      if (el.id === 'magnetDXF' && file.size > 15000000) throw Error('Maksymalny rozmiar DXF to 15 MB.');
      const text = await file.text();
      if (revision !== fileRevision) return;
      if (await fn(text, file.name) === false) return;
      acceptImport(el, file, el.id === 'recipeFile' ? 'magnetDXF' : 'recipeFile');
    } catch (e) {
      if (revision === fileRevision) fileFailure($('fileError'), file, e);
    } finally {
      if (el.files[0] === file) el.value = '';
    }
  }

  $('magnetDXF').onchange = () => openFile($('magnetDXF'), importMagnetDXF);
  $('recipeFile').onchange = () => openFile($('recipeFile'), async (t, n) => {
    const data = parseRecipe(t);
    const issues = clampErrors(data);
    if (issues.length) throw Error(issues[0]);
    if (!await askEditor('Wczytaj magnesy z CSV', 'Zastąpisz wszystkie ułożenia magnesów wraz z dociskami.', 'Wczytaj CSV', {file:n})) return false;
    recipes = data;
    generatorNaming.imported(n.replace(/\.csv$/i, ''));
    render();
  });
  $('export').onclick = () => {
    const e = errors();
    if (e.length) {
      $('fileError').textContent = 'Eksport wstrzymany. ' + e.slice(0, 8).join('\n');
      return;
    }
    $('fileError').textContent = '';
    downloadFile(generatorNaming.stem() + '.csv', exportText(), 'text/csv;charset=utf-8');
  };
})();

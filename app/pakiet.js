(() => {
  const dialog = $('packageDialog'), download = $('downloadPackage');
  // Compare only CSV files from the last ZIP generated for this open project.
  let previous = null;
  window.addEventListener('wj-project-replaced', () => { previous = null; });
  const prompts = {
    przyrzad: 'Ustaw siatkę przyrządu.',
    piny: 'Wczytaj pulę pinów.',
    poszycie: 'Wczytaj DXF i dodaj punkty korekcji.',
    magnesy: 'Sprawdź siatkę i przypisania magnesów.'
  };
  $('closePackage').onclick = () => dialog.close();
  dialog.onclose = () => { download.onclick = null; };

  async function check(key) {
    if (!frames[key]) return {error: prompts[key]};
    try {
      const result = await exchange(frames[key], 'package');
      const {file, name, tab} = result;
      return {file, name, tab, warning: file.warning};
    } catch (e) {
      return {error: e.message.replace(pages[key] + ' · ', '')};
    }
  }

  function addError(item, message) {
    item.error = [item.error, message].filter(Boolean).join('\n');
  }

  function warn(item, message) {
    item.warning = [item.warning, message].filter(Boolean).join(' ');
  }

  // Inspect the exact snapshots that will be written to the archive.
  function validate(keys, results) {
    const {przyrzad, piny, poszycie, magnesy} = Object.fromEntries(keys.map((k, i) => [k, results[i]]));
    if (magnesy.file && przyrzad.file && magnesy.tab.content.gridText !== przyrzad.file.text) {
      addError(magnesy, 'Siatka różni się od Przyrządu. Sprawdź przypisania magnesów.');
    }
    if (poszycie.file && magnesy.file) {
      if (JSON.stringify(poszycie.file.slots) !== JSON.stringify(magnesy.file.slots)) {
        addError(magnesy, 'Zmieniono szczeliny. Sprawdź korekcje magnesów.');
      }
      if (poszycie.file.layout !== magnesy.file.layout) {
        magnesy.warning = [magnesy.warning, 'Różne widoki · Poszycie U' + poszycie.file.layout +
          ', Magnesy U' + magnesy.file.layout + '. Eksport obejmuje wszystkie ułożenia.'].filter(Boolean).join(' ');
      }
    }
    if (przyrzad.file && piny.file) {
      const [left, bottom, right, top] = przyrzad.file.bounds;
      const outside = piny.file.active.filter(({x, y}) => x < left || x > right || y < bottom || y > top);
      if (outside.length) {
        const ids = outside.slice(0, 6).map(pin => pin.id).join(', ');
        warn(piny, 'Piny poza zakresem osi Przyrządu (' + outside.length + '): ' + ids +
          (outside.length > 6 ? '…' : '') + '. Sprawdź bazę X/Y.');
        piny.focus = 'pins';
      }
    }
    if (magnesy.file && poszycie.file && !magnesy.error) {
      const missing = [];
      const assigned = magnesy.tab.content.slotPoints;
      poszycie.file.slots?.forEach((slots, u) => {
        for (const {number} of slots) {
          if (!assigned[u].A[number] && !assigned[u].B[number]) missing.push('U' + (u+1) + ' E' + number);
        }
      });
      if (missing.length) {
        warn(magnesy, 'Korekcje bez przypisania magnesów: ' + missing.slice(0, 6).join(', ') +
          (missing.length > 6 ? '…' : '') + '. Sprawdź zakładkę Korekcje.');
        magnesy.focus = 'corrections';
      }
    }
    const names = new Map();
    for (const item of results) {
      if (!item.name) continue;
      const name = item.name.normalize().toLowerCase();
      if (!names.has(name)) names.set(name, []);
      names.get(name).push(item);
    }
    for (const group of names.values()) {
      if (group.length > 1) for (const item of group) {
        item.focus = 'name';
        addError(item, 'Powtórzona nazwa CSV. Zmień nazwę jednego z plików.');
      }
    }
  }

  function showRow(key, item) {
    const row = document.createElement('a');
    row.href = '#' + key;
    row.onclick = () => {
      dialog.close();
      if (!item.error && !item.warning) return;
      requestAnimationFrame(() => frames[key]?.contentWindow.postMessage({
        type: 'wj-focus-issue', focus: item.focus
      }, '*'));
    };
    row.dataset.state = item.error ? 'error' : item.warning ? 'warning' : 'ok';
    const title = document.createElement('strong');
    title.textContent = pages[key];
    const detail = document.createElement('span');
    if (item.name) detail.textContent = item.name;
    if (previous && item.file && !item.error) {
      const last = previous.files[key];
      const changed = last.text !== item.file.text;
      const renamed = last.name !== item.name;
      const diff = document.createElement('small');
      diff.className = changed || renamed ? 'changed' : 'unchanged';
      diff.textContent = changed && renamed ? 'Zmieniono dane i nazwę' :
        changed ? 'Zmieniono dane' : renamed ? 'Zmieniono nazwę' : 'Bez zmian';
      detail.append(diff);
    }
    for (const [kind, message] of [['error', item.error], ['warning', item.warning]]) {
      if (!message) continue;
      const note = document.createElement('small');
      note.className = kind;
      note.textContent = message;
      detail.append(note);
    }
    const state = document.createElement('b');
    state.textContent = item.error ? 'Popraw →' : item.warning ? 'Sprawdź →' : 'Gotowe';
    row.append(title, detail, state);
    $('packageRows').append(row);
  }

  $('review').onclick = () => perform(async () => {
    const train = $('train').value, skin = $('skin').value;
    const archiveName = projectName(train, skin).slice(0, -5) + '.zip';
    $('packageName').textContent = archiveName;
    const keys = Object.keys(pages);
    const results = await Promise.all(keys.map(check));
    validate(keys, results);
    $('packageCompare').hidden = !previous;
    $('packageCompare').textContent = previous ? 'Porównanie CSV z ostatnim ZIP w tej sesji · ' + previous.name : '';
    $('packageRows').replaceChildren();
    results.forEach((item, i) => showRow(keys[i], item));
    const blocked = results.filter(r => r.error).length;
    const warnings = results.filter(r => r.warning).length;
    download.disabled = blocked > 0;
    const summary = $('packageResult');
    summary.dataset.state = blocked ? 'error' : warnings ? 'warning' : 'ok';
    const counts = [(keys.length - blocked) + ' z ' + keys.length + ' plików CSV gotowych'];
    if (blocked) counts.push(blocked + (blocked === 1 ? ' plik do poprawy' : ' pliki do poprawy'));
    if (warnings) counts.push(warnings + (warnings === 1 ? ' plik z uwagami' : ' pliki z uwagami'));
    summary.textContent = counts.join(' · ') + '. ' + (blocked
      ? 'Kliknij wiersz, aby poprawić dane.'
      : warnings ? 'Uwagi nie blokują pobrania.' : 'Możesz pobrać pakiet.');
    download.onclick = () => {
      try {
        const tabs = Object.fromEntries(keys.map((k, i) => [k, results[i].tab]));
        const json = projectFile(train, skin, tabs);
        const files = results.map(r => ({name: r.name, text: r.file.text}));
        downloadFile(archiveName, projectZip([json, ...files]));
        notify('Przygotowano ' + archiveName);
        previous = {name: archiveName, files: Object.fromEntries(keys.map((key, i) => [key, files[i]]))};
        dialog.close();
      } catch (e) {
        summary.dataset.state = 'error';
        summary.textContent = e.message;
      }
    };
    dialog.showModal();
  });
})();

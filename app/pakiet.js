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

  // ZIP only. Empty rows for all 10 layouts are always present in the magnet CSV.
  function validateLayouts(poszycie, magnesy) {
    const rows = file => file.text.trim().split(/\r?\n/).slice(1).filter(Boolean).map(line => line.split(';'));
    const number = value => Number(String(value).replace(',', '.'));
    const valid = n => Number.isInteger(n) && n >= 1 && n <= 10;
    const elements = new Map(), beams = new Map(), corrections = [];
    const sheetIssues = new Set(), magnetIssues = new Set();
    for (const [layout, element, flag, center, cell] of rows(poszycie.file)) {
      const u = +layout, e = +element;
      if (!valid(u) || !valid(e)) {
        sheetIssues.add('U' + layout + ' E' + element + ' poza zakresem 1–10');
        continue;
      }
      if (!elements.has(u)) elements.set(u, new Map());
      const group = elements.get(u);
      const label = 'U' + u + ' E' + e;
      const x = number(center), y = number(cell);
      if (!(Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0)) {
        sheetIssues.add(label + ' wymaga dodatniego środka i pozycji celi');
      }
      const correct = flag === 'Tak';
      const prev = group.get(e);
      if (prev && (prev.x !== x || prev.y !== y || prev.correct !== correct)) {
        sheetIssues.add(label + ' ma niespójne dane punktów');
      }
      group.set(e, {x, y, correct, assigned: false});
    }
    for (const r of rows(magnesy.file)) {
      const u = +r[0], side = r[1], b = +r[2], e = +r[16];
      const used = r.slice(4, 8).map(v => +v > 0);
      if (+r[3] > 0 && used.some(Boolean)) {
        if (!beams.has(u)) beams.set(u, new Map());
        beams.get(u).set(side + b, used.some((on, i) => on && +r[12 + i] === 1));
      }
      // A correction is stored in a spare row. Its beam numbers refer to other rows.
      if (e) corrections.push({u, side, e, fixed: +r[19], moving: +r[20]});
    }
    for (const {u, side, e, fixed, moving} of corrections) {
      const point = elements.get(u)?.get(e), layout = beams.get(u);
      const label = 'U' + u + ' E' + e + ' strona ' + side;
      if (!point?.correct) magnetIssues.add(label + ' bez korekcji w Poszyciu');
      else if (!(fixed < moving && layout?.get(side + fixed) && layout.get(side + moving))) {
        magnetIssues.add(label + ' wymaga dwóch belek z aktywnymi magnesami korekcji');
      } else point.assigned = true;
    }
    for (let u = 1; u <= 10; u++) {
      const group = elements.get(u);
      if (!group && beams.has(u)) sheetIssues.add('U' + u + ' ma magnesy bez elementów');
      if (group && !beams.has(u)) magnetIssues.add('U' + u + ' bez przypisanych magnesów');
      if (!group && [...elements.keys()].some(n => n > u)) sheetIssues.add('Brakuje U' + u);
      if (!group) continue;
      for (let e = 1; e <= Math.max(...group.keys()); e++) {
        const point = group.get(e);
        if (!point) sheetIssues.add('U' + u + ' brakuje E' + e);
        else if (point.correct && !point.assigned && beams.has(u)) {
          magnetIssues.add('U' + u + ' E' + e + ' bez poprawnego przypisania korekcji');
          magnesy.focus = 'corrections';
        }
      }
    }
    for (const [item, issues] of [[poszycie, sheetIssues], [magnesy, magnetIssues]]) {
      if (issues.size) addError(item, [...issues].slice(0, 5).join(' · ') +
        (issues.size > 5 ? ' · i jeszcze ' + (issues.size - 5) : ''));
    }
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
    if (poszycie.file && magnesy.file) validateLayouts(poszycie, magnesy);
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

(() => {
  const dialog = $('packageDialog'), download = $('downloadPackage');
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
      return {error: e.message.replace(pages[key][0] + ' — ', '')};
    }
  }

  function showRow(key, item) {
    const row = document.createElement('a');
    row.href = '#' + key;
    row.onclick = () => dialog.close();
    row.dataset.state = item.error ? 'error' : item.warning ? 'warning' : 'ok';
    const title = document.createElement('strong');
    title.textContent = pages[key][0];
    const detail = document.createElement('span');
    detail.textContent = item.error || [item.name, item.warning].filter(Boolean).join(' · ');
    const state = document.createElement('b');
    state.textContent = item.error ? 'Popraw →' : item.warning ? 'Sprawdź →' : 'Gotowe';
    row.append(title, detail, state);
    $('packageRows').append(row);
  }

  $('review').onclick = () => perform(async () => {
    const keys = Object.keys(pages);
    const results = await Promise.all(keys.map(check));
    const {przyrzad, poszycie, magnesy} = Object.fromEntries(keys.map((k, i) => [k, results[i]]));
    if (magnesy.file && przyrzad.file && magnesy.tab.content.gridText !== przyrzad.file.text) {
      magnesy.error = 'Siatka różni się od Przyrządu. Otwórz Magnesy i sprawdź przypisania.';
    }
    if (poszycie.file && magnesy.file) {
      if (JSON.stringify(poszycie.file.slots) !== JSON.stringify(magnesy.file.slots)) {
        magnesy.error = 'Zmieniono szczeliny. Otwórz Magnesy i sprawdź korekcje.';
      }
      if (poszycie.file.layout !== magnesy.file.layout) {
        magnesy.warning = [magnesy.warning, 'Różne widoki – Poszycie U' + poszycie.file.layout +
          ', Magnesy U' + magnesy.file.layout + '. Eksport obejmuje wszystkie ułożenia.'].filter(Boolean).join(' ');
      }
    }
    const names = new Set();
    for (const item of results) {
      if (!item.name) continue;
      const name = item.name.normalize().toLowerCase();
      if (names.has(name)) item.error = 'Powtórzona nazwa ' + item.name + '. Zmień nazwę CSV.';
      names.add(name);
    }
    $('packageRows').replaceChildren();
    results.forEach((item, i) => showRow(keys[i], item));
    const ready = results.filter(r => !r.error).length;
    download.disabled = ready !== keys.length;
    $('packageResult').textContent = 'Gotowe pliki CSV ' + ready + ' z 4. ' +
      (download.disabled ? 'Wybierz wiersz, aby przejść do generatora.' :
        results.some(r => r.warning) ? 'Przed pobraniem sprawdź uwagi.' : 'Możesz pobrać pakiet.');
    download.onclick = () => {
      try {
        const tabs = Object.fromEntries(keys.map((k, i) => [k, results[i].tab]));
        const json = projectFile($('train').value, $('skin').value, tabs);
        const files = results.map(r => ({name: r.name, text: r.file.text}));
        downloadFile(json.name.slice(0, -5) + '.zip', projectZip([json, ...files]));
        dialog.close();
      } catch (e) {
        $('packageResult').textContent = e.message;
      }
    };
    dialog.showModal();
  });
})();

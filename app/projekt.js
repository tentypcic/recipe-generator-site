async function exchange(f, action, data, train, skin) {
  await f.ready;
  return new Promise((resolve, reject) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => {
      ch.port1.close();
      reject(Error('Brak odpowiedzi: ' + f.title));
    }, 20000);
    ch.port1.onmessage = e => {
      clearTimeout(timer);
      ch.port1.close();
      e.data.ok ? resolve(e.data.value) : reject(Error(f.title + ' · ' + e.data.error));
    };
    f.contentWindow.postMessage({
      type: 'wj-project',
      action,
      data,
      train,
      skin
    }, '*', [ch.port2]);
  });
}
async function perform(fn) {
  if (busy) return;
  busy = true;
  const controls = [...document.querySelectorAll('.bar button,.names input')];
  controls.forEach(e => e.disabled = true);
  $('workspace').inert = true;
  try {
    await fn();
  } catch (e) {
    notify(e.message);
  } finally {
    busy = false;
    controls.forEach(e => e.disabled = false);
    $('workspace').inert = false;
  }
}
$('save').onclick = () => perform(async () => {
  const train = $('train').value,
    skin = $('skin').value,
    tabs = {};
  for (const k of Object.keys(pages)) {
    frames[k] ??= create(k);
    tabs[k] = await exchange(frames[k], 'save', null, train, skin);
  }
  const file = projectFile(train, skin, tabs);
  downloadFile(file.name, file.text, 'application/json');
  notify('Przygotowano ' + file.name);
});
function projectName(train, skin) {
  return [train, skin, 'projekt'].filter(Boolean).join('-').replace(/[<>:"/\\|?*]/g, '_') + '.json';
}
function projectFile(train, skin, tabs) {
  const project = {format: 'WJATECH', version: 1, train, skin, page: current(), tabs};
  const name = projectName(train, skin);
  return {name, text: JSON.stringify(project, null, 2)};
}
$('load').onclick = () => $('file').click();
$('file').onchange = () => perform(async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  let p;
  try {
    p = JSON.parse(await file.text());
  } catch {
    throw Error('Nie można odczytać „' + file.name + '”. Sprawdź format JSON.');
  }
  if (p?.format !== 'WJATECH' || p.version !== 1 || typeof p.train !== 'string' || typeof p.skin !== 'string' || !Object.keys(pages).every(k => p.tabs?.[k]?.naming && p.tabs[k].content)) throw Error('Wybierz główny projekt JSON zapisany z górnego paska.');

  const next = {};
  try {
    for (const k of Object.keys(pages)) {
      next[k] = create(k);
      await exchange(next[k], 'restore', p.tabs[k], p.train, p.skin);
    }
    const describe = async frame => (frame && await exchange(frame, 'summary')) || 'Brak danych';
    const rows = await Promise.all(Object.keys(pages).map(async k =>
      [pages[k], await describe(frames[k]), await describe(next[k])]));
    const label = (train, skin) => [train, skin].filter(Boolean).join(' / ') || 'Bez oznaczenia';
    rows.unshift(['Oznaczenie', label($('train').value, $('skin').value), label(p.train, p.skin)]);
    if (!await askUser({
      title: 'Wczytaj projekt', file: file.name, rows, action: 'Wczytaj projekt',
      message: 'Wczytanie projektu zastąpi bieżące dane i wyczyści historię cofania.'
    })) {
      Object.values(next).forEach(f => f.remove());
      return;
    }
  } catch (e) {
    Object.values(next).forEach(f => f.remove());
    throw e;
  }
  Object.values(frames).forEach(f => f.remove());
  frames = next;
  window.dispatchEvent(new Event('wj-project-replaced'));
  restoreIssues.clear();
  $('train').value = p.train;
  $('skin').value = p.skin;
  location.hash = Object.hasOwn(pages, p.page) ? p.page : 'instrukcja';
  show();
  notify('Wczytano projekt ' + file.name);
  for (const key of ['names', ...Object.keys(pages)]) changedTabs.add(key);
  flushDraft();
});


$('newProject').onclick = async () => {
  if (await askUser({
    title: 'Nowy projekt', action: 'Rozpocznij nowy projekt', destructive: true,
    message: 'Usuniesz dane wszystkich czterech zakładek i ich lokalną kopię. Aby je zachować, anuluj i zapisz projekt jako JSON.'
  })) perform(resetProject);
};
async function resetProject() {
  clearingDraft = true;
  try {
    if (draftDB) {
      await new Promise((resolve, reject) => {
        const tx = draftDB.transaction('project', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || Error('Nie udało się wyczyścić lokalnej kopii projektu.'));
        tx.objectStore('project').clear();
      });
    }
    changedTabs.clear();
    restoreIssues.clear();
    if (draftDB) draftStatus('Nowy projekt');
    const previous = frames;
    frames = {};
    window.dispatchEvent(new Event('wj-project-replaced'));
    for (const frame of Object.values(previous)) frame.remove();
    delete $('workspace').dataset.preview;
    $('train').value = '';
    $('skin').value = '';
    $('file').value = '';
    show();
    notify('Rozpoczęto nowy projekt.');
  } finally {
    clearingDraft = false;
  }
}
function saveShortcut() {
  if (!busy && !document.querySelector('dialog[open]')) $('save').click();
}
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!event.repeat) saveShortcut();
  }
});

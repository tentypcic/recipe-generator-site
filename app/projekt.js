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
      e.data.ok ? resolve(e.data.value) : reject(Error(f.title + ' — ' + e.data.error));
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
  const project = {
    format: 'WJATECH',
    version: 1,
    train,
    skin,
    page: current(),
    tabs
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json'
  }));
  const a = document.createElement('a');
  a.href = url;
  a.download = [train, skin, 'projekt'].filter(Boolean).join('-').replace(/[<>:"/\\|?*]/g, '_') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  notify('Przygotowano ' + a.download);
});
$('load').onclick = () => $('file').click();
$('file').onchange = () => perform(async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  const p = JSON.parse(await file.text());
  if (p?.format !== 'WJATECH' || p.version !== 1 || typeof p.train !== 'string' || typeof p.skin !== 'string' || !Object.keys(pages).every(k => p.tabs?.[k]?.naming && p.tabs[k].content)) throw Error('Wybierz główny projekt JSON zapisany z górnego paska.');
  if (!confirm('Zastąpić bieżący projekt danymi z ' + file.name + '?')) return;
  const next = {};
  try {
    for (const k of Object.keys(pages)) {
      next[k] = create(k);
      await exchange(next[k], 'restore', p.tabs[k], p.train, p.skin);
    }
  } catch (e) {
    Object.values(next).forEach(f => f.remove());
    throw e;
  }
  Object.values(frames).forEach(f => f.remove());
  frames = next;
  $('train').value = p.train;
  $('skin').value = p.skin;
  location.hash = p.page === 'analiza' || Object.hasOwn(pages, p.page) ? p.page : 'instrukcja';
  show();
  notify('Wczytano projekt ' + file.name);
  for (const key of ['names', ...Object.keys(pages)]) changedTabs.add(key);
  flushDraft();
});

let draftDB;
let clearingDraft = false;

const newProjectDialog = $('newProjectDialog');
$('newProject').onclick = () => {
  newProjectDialog.returnValue = '';
  newProjectDialog.showModal();
};
newProjectDialog.addEventListener('close', () => {
  if (newProjectDialog.returnValue === 'reset') perform(resetProject);
});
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
    const previous = frames;
    frames = {};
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
const changedTabs = new Set();
function draftError(error) {
  notify('Problem z lokalną kopią projektu. ' + error.message + ' Możesz zapisać projekt jako JSON.');
}
function markDraft(key) {
  if (!draftDB || clearingDraft) return;
  changedTabs.add(key);
  flushDraft();
}
function flushDraft() {
  if (!draftDB || clearingDraft || !changedTabs.size) return;
  const records = [];
  for (const key of changedTabs) {
    try {
      const value = key === 'names'
        ? {train: $('train').value, skin: $('skin').value}
        : frames[key].contentWindow.snapshotProjectTab();
      records.push([key, value]);
    } catch (error) { draftError(error); }
  }
  try {
    const tx = draftDB.transaction('project', 'readwrite');
    tx.onabort = () => {
      for (const [key] of records) changedTabs.add(key);
      draftError(tx.error || Error('Zapis przerwany.'));
    };
    for (const [key, value] of records) tx.objectStore('project').put(value, key);
    tx.commit?.();
    for (const [key] of records) changedTabs.delete(key);
  } catch (error) { draftError(error); }
}
function openDraft() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('wj-project:' + new URL('.', location.href).pathname, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('project');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      draftDB = req.result;
      const cursor = draftDB.transaction('project').objectStore('project').openCursor();
      const records = {};
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return resolve(records);
        records[item.key] = item.value;
        item.continue();
      };
    };
  });
}
for (const id of ['train','skin']) $(id).addEventListener('input', () => markDraft('names'));
window.addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushDraft(); });
perform(async () => {
  try {
    const records = await openDraft();
    if (records.names) {
      $('train').value = records.names.train;
      $('skin').value = records.names.skin;
    }
    for (const key of Object.keys(pages)) {
      if (!records[key]) continue;
      const frame = create(key);
      try {
        await exchange(frame, 'restore', records[key], $('train').value, $('skin').value);
        frames[key] = frame;
      } catch (error) {
        frame.remove();
        draftError(error);
      }
    }
  } catch (error) { draftError(error); }
  finally {
    window.addEventListener('hashchange', show);
    show();
  }
});

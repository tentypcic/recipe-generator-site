let draftDB;
let clearingDraft = false;

const changedTabs = new Set();
const restoreIssues = new Set();
let pendingWrites = 0;
function draftIsSaved() {
  return location.protocol !== 'file:' && Boolean(draftDB) && !pendingWrites &&
    !changedTabs.size && !restoreIssues.size && !clearingDraft;
}
function draftStatus(message, warning = false, hint = '') {
  if (location.protocol === 'file:' && !warning) {
    message = 'Plik lokalny · użyj JSON';
    warning = true;
    hint = 'Przeglądarka może ograniczać lokalny zapis zakładek. Zapisz cały projekt jako JSON.';
  }
  const status = $('draftStatus');
  status.textContent = message;
  status.dataset.warning = String(warning);
  status.title = hint;
}
function draftError(error) {
  draftStatus('Brak zapisu lokalnego · użyj JSON', true, error.message);
}
function reportDraft() {
  if (restoreIssues.size) {
    draftStatus('Nie odtworzono · ' + [...restoreIssues].join(', '), true);
  } else if (!pendingWrites && !changedTabs.size && draftDB) {
    draftStatus('Zapisano lokalnie', false, 'Kopia w tej przeglądarce. Pobierz JSON, aby przenieść projekt.');
  }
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
    } catch (error) {
      if (error.name === 'SecurityError') draftError(error);
      else draftStatus((pages[key] || 'Projekt') + ' · niezapisane zmiany', true, error.message);
    }
  }
  if (!records.length) return;
  let tx;
  try {
    tx = draftDB.transaction('project', 'readwrite');
    pendingWrites++;
    tx.oncomplete = () => {
      pendingWrites--;
      if (!clearingDraft) reportDraft();
    };
    tx.onabort = () => {
      pendingWrites--;
      for (const [key] of records) changedTabs.add(key);
      draftError(tx.error || Error('Zapis przerwany.'));
    };
    for (const [key, value] of records) tx.objectStore('project').put(value, key);
    tx.commit?.();
    for (const [key] of records) changedTabs.delete(key);
    if (!changedTabs.size && !restoreIssues.size) draftStatus('Zapisywanie…');
  } catch (error) {
    if (tx && error.name !== 'TransactionInactiveError') tx.abort();
    draftError(error);
  }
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
        restoreIssues.add(pages[key]);
        notify(pages[key] + ' · ' + error.message);
      }
    }
    if (Object.keys(records).length) reportDraft();
    else draftStatus('Nowy projekt');
  } catch (error) { draftError(error); }
  finally {
    window.addEventListener('hashchange', show);
    show();
  }
});

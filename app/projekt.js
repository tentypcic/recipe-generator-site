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
  location.hash = Object.hasOwn(pages, p.page) ? p.page : 'instrukcja';
  show();
  notify('Wczytano projekt ' + file.name);
});

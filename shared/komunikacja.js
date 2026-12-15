(() => {
  const moduleId = document.body.dataset.module;
  if (window === parent) {
    location.replace('./index.html#' + moduleId);
    return;
  }
  window.addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'wj-types-state') return;
    for (const field of ['trainType', 'skinType']) {
      if (typeof event.data[field] === 'string') {
        document.getElementById(field).value = event.data[field].slice(0, 60);
      }
    }
    generatorNaming.refresh();
    window.dispatchEvent(new Event('wj-types-updated'));
  });
  parent.postMessage({
    type: 'wj-types-ready'
  }, '*');
})();
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!event.repeat) parent.postMessage({type: 'wj-save-project'}, '*');
  }
});
function connectProject({
  exportFile,
  summary,
  collect,
  restore,
  actions = {},
  layers = {}
}) {
  window.snapshotProjectTab = () => ({
    content: collect(),
    naming: generatorNaming.snapshot()
  });
  function changed() {
    window.dispatchEvent(new Event('wj-project-change'));
  }
  for (const event of ['click', 'change', 'input']) {
    window.addEventListener(event, changed);
  }
  window.addEventListener('pointerup', event => {
    if (event.target.tagName === 'CANVAS') changed();
  });
  for (const input of document.querySelectorAll('input[type=file]')) {
    const handle = input.onchange;
    if (handle) input.onchange = async function(event) {
      try { return await handle.call(this, event); }
      finally { changed(); }
    };
  }
  window.addEventListener('message', event => {
    const port = event.ports[0];
    if (event.source !== parent || !port) return;
    const {
      type,
      action,
      data,
      train,
      skin
    } = event.data || {};
    if (Object.hasOwn(layers, type)) {
      try {
        port.postMessage(layers[type]());
      } finally {
        port.close();
      }
      return;
    }
    if (type !== 'wj-project') return;
    try {
      let value = null;
      if (action === 'summary') value = summary();
      else if (action === 'package') {
        const file = exportFile();
        value = {file, name: generatorNaming.stem() + '.csv', tab: window.snapshotProjectTab()};
      } else if (Object.hasOwn(actions, action)) {
        value = actions[action](data);
        if (action === 'applyFixture') changed();
      } else {
        document.getElementById('trainType').value = train;
        document.getElementById('skinType').value = skin;
        generatorNaming.refresh();
        if (action === 'restore') {
          restore(data.content);
          generatorNaming.restore(data.naming);
        } else if (action === 'save') {
          value = window.snapshotProjectTab();
        } else throw Error('Nieznana operacja projektu.');
      }
      port.postMessage({
        ok: true,
        value
      });
    } catch (error) {
      port.postMessage({
        ok: false,
        error: error.message
      });
    } finally {
      port.close();
    }
  });
}

function askEditor(title, message, action, {file, destructive = false} = {}) {
  const channel = new MessageChannel();
  return new Promise(resolve => {
    channel.port1.onmessage = event => {
      channel.port1.close();
      resolve(event.data === true);
    };
    parent.postMessage({
      type: 'wj-decision', options: {title, message, action, file, destructive}
    }, '*', [channel.port2]);
  });
}

// Browser navigation is the only case in which a custom modal cannot pause the action.
function savedBeforeExit() {
  try {
    return parent.draftIsSaved();
  } catch {
    return false;
  }
}

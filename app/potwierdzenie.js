'use strict';

// One modal in the top-level page also covers the project toolbar and the other tabs.
function askUser({title, message, action, file, rows, destructive = false}) {
  const dialog = $('decision');
  if (dialog.open) return Promise.resolve(false);
  $('decisionTitle').textContent = title;
  $('decisionFile').textContent = file || '';
  $('decisionMessage').textContent = message;
  $('decisionAccept').textContent = action;
  $('decisionTable').hidden = !rows;
  dialog.classList.toggle('comparison', Boolean(rows));
  dialog.classList.toggle('destructive', destructive);
  const body = $('decisionRows');
  body.replaceChildren();
  for (const [label, before, after] of rows || []) {
    const row = body.insertRow();
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = label;
    row.append(name);
    for (const value of [before, after]) {
      const cell = row.insertCell();
      cell.textContent = value;
      cell.classList.toggle('empty', value === 'Brak danych' || value === 'Bez oznaczenia');
    }
  }
  dialog.returnValue = '';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'accept'), {once:true});
    dialog.showModal();
  });
}

window.addEventListener('message', async event => {
  const port = event.ports[0];
  if (!port || event.data?.type !== 'wj-decision') return;
  const frame = frames[current()];
  const allowed = frame && frame.contentWindow === event.source && !busy && !document.querySelector('dialog[open]');
  const accepted = allowed && await askUser(event.data.options);
  port.postMessage(Boolean(accepted && frame === frames[current()]));
  port.close();
});
window.addEventListener('hashchange', () => {
  if ($('decision').open) $('decision').close('cancel');
});

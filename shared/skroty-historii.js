'use strict';

function historyKeys(undo, redo) {
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    if (event.target.isContentEditable || event.target.closest?.('textarea, select, input:not([type=checkbox])')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    const button = key === 'y' || event.shiftKey ? redo : undo;
    event.preventDefault();
    if (!event.repeat) button.click();
  });
}

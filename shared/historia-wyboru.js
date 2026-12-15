'use strict';

// Each edit toggles exactly the recorded keys. The same operation reverses it.
function selectionHistory(toggle, scope) {
  const undo = document.getElementById('undoSelection');
  const redo = document.getElementById('redoSelection');
  const edits = [];
  let cursor = 0;

  function sync() {
    undo.disabled = cursor === 0;
    redo.disabled = cursor === edits.length;
    undo.title = 'Cofnij ' + scope + ' (Ctrl+Z)';
    redo.title = 'Ponów ' + scope + ' (Ctrl+Y)';
  }

  function apply(keys) {
    toggle(keys);
    sync();
    window.dispatchEvent(new Event('wj-project-change'));
  }

  undo.onclick = () => {
    if (cursor > 0) apply(edits[--cursor]);
  };
  redo.onclick = () => {
    if (cursor < edits.length) apply(edits[cursor++]);
  };
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    if (event.target.isContentEditable || event.target.closest?.('textarea, select, input:not([type=checkbox])')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    const button = key === 'y' || event.shiftKey ? redo : undo;
    event.preventDefault();
    if (!event.repeat) button.click();
  });
  sync();
  return {
    change(keys) {
      if (!keys.length) return;
      edits.length = cursor;
      edits.push(keys);
      if (edits.length > 50) edits.shift();
      cursor = edits.length;
      apply(keys);
    },
    clear() {
      edits.length = cursor = 0;
      sync();
    }
  };
}

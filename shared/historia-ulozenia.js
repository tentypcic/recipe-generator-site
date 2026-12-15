'use strict';

// Scope snapshots to a single layout. Geometry and navigation aren't edits.
function layoutHistory(restore) {
  const undo = document.getElementById('undoLayout');
  const redo = document.getElementById('redoLayout');
  const stacks = new Map();
  let source, grid, index, current, previous, signature, editing, restoring = false;
  function refresh() {
    undo.disabled = !current.past.length;
    redo.disabled = !current.future.length;
    undo.title = 'Cofnij zmianę w U' + (index + 1) + ' (Ctrl+Z)';
    redo.title = 'Ponów zmianę w U' + (index + 1) + ' (Ctrl+Y)';
  }
  function move(from, to) {
    if (!current?.[from].length) return;
    editing = null;
    current[to].push(previous);
    restoring = true;
    try {
      restore(index, current[from].pop());
    } finally {
      restoring = false;
    }
    window.dispatchEvent(new Event('wj-project-change'));
  }
  undo.onclick = () => move('past', 'future');
  redo.onclick = () => move('future', 'past');
  historyKeys(undo, redo);
  document.addEventListener('focusout', () => { editing = null; });
  function serialize(key, value) {
    if (key === 'selectedElement' || key === 'selectedSeam' || key === 'slot' && this === source[index]) return;
    return value instanceof Set ? [...value] : value;
  }
  function record(data, u, geometry) {
    if (source !== data || grid !== geometry) {
      stacks.clear();
      source = data;
      grid = geometry;
      index = null;
    }
    const switched = index !== u;
    index = u;
    if (switched) {
      if (!stacks.has(u)) stacks.set(u, {past: [], future: []});
      current = stacks.get(u);
      editing = null;
    }
    const next = JSON.stringify(data[u], serialize);
    if (!switched && !restoring && signature === next) return;
    if (!switched && !restoring) {
      const field = document.activeElement;
      if (!editing || editing !== field) current.past.push(previous);
      editing = field.matches('input[id^=clampX]') ? field : null;
      if (current.past.length > 50) current.past.shift();
      current.future.length = 0;
    }
    signature = next;
    previous = structuredClone(data[u]);
    refresh();
  }
  // Sorting changes several layouts. Keep each independently reversible.
  record.batch = change => {
    const before = structuredClone(source);
    change();
    source.forEach((layout, u) => {
      if (u === index || JSON.stringify(layout, serialize) === JSON.stringify(before[u], serialize)) return;
      if (!stacks.has(u)) stacks.set(u, {past: [], future: []});
      const stack = stacks.get(u);
      stack.past.push(before[u]);
      if (stack.past.length > 50) stack.past.shift();
      stack.future.length = 0;
    });
  };
  record.reset = () => { source = null; };
  return record;
}

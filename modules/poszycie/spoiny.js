function weldNumber(id) {
  const n = Number($(id).value);
  if (!Number.isSafeInteger(n) || n < 1) throw Error('Podaj dodatnie, całkowite numery.');
  return n;
}
function weldChoice() {
  return {
    element: weldNumber('wElement'),
    seam: weldNumber('wSeam')
  };
}
function orderedIds(ids, saved) {
  const remaining = new Set(ids);
  const result = [];
  for (const id of Array.isArray(saved) ? saved : []) {
    if (remaining.delete(id)) result.push(id);
  }
  return [...result, ...remaining];
}
function groupedWelds(source, layout = layouts[active]) {
  const elements = new Map();
  source.forEach((point, i) => {
    const element = point.element ?? 1,
      seam = point.seam ?? 1;
    if (!elements.has(element)) elements.set(element, new Map());
    const seams = elements.get(element);
    if (!seams.has(seam)) seams.set(seam, []);
    seams.get(seam).push({
      point,
      index: i + 1
    });
  });
  const rank = entry => Number.isSafeInteger(entry.point.weldOrder) && entry.point.weldOrder >= 0
    ? entry.point.weldOrder : Number.MAX_SAFE_INTEGER;
  for (const seams of elements.values()) {
    for (const entries of seams.values()) entries.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  }
  return new Map(orderedIds(elements.keys(), layout.elementOrder).map(element => {
    const seams = elements.get(element);
    return [element, new Map(orderedIds(seams.keys(), layout.seamOrders?.[element])
      .map(seam => [seam, seams.get(seam)]))];
  }));
}
function occupiedElements(layout) {
  return new Set([
    ...layout.points.map(p => p.element ?? p.slot),
    ...layout.welds.map(p => p.element ?? 1),
    ...layout.tacks.map(p => p.element ?? 1)
  ]);
}
function elementNumbers(layout) {
  const ids = occupiedElements(layout);
  if (layout.pendingElement) ids.add(layout.pendingElement);
  return ids.size ? orderedIds([...ids].sort((a, b) => a - b), layout.elementOrder) : [1];
}
function reconcileElements(layout) {
  const ids = elementNumbers(layout);
  layout.elements = ids;
  if (!ids.includes(layout.selectedElement)) {
    layout.selectedElement = ids[0];
    layout.selectedSeam = layout.welds.find(p => (p.element ?? 1) === ids[0])?.seam ?? 1;
    layout.slot = layout.points.find(p => (p.element ?? p.slot) === ids[0])?.slot ?? ids[0];
  }
  for (const id of Object.keys(layout.referenceSlots || {})) {
    if (!occupiedElements(layout).has(Number(id))) delete layout.referenceSlots[id];
  }
}
function selectWeldElement(id, seam) {
  if (!Number.isSafeInteger(id) || id < 1) return;
  const layout = layouts[active];
  layout.pendingElement = occupiedElements(layout).has(id) ? undefined : id;
  layout.elements = elementNumbers(layout);
  layout.selectedElement = id;
  layout.selectedSeam = seam ?? layout.welds.find(p => (p.element || 1) === id)?.seam ?? 1;
  $('wElement').value = id;
  $('wSeam').value = layout.selectedSeam;
  segmentPick = null;
  layout.slot = layout.points.find(p => (p.element ?? p.slot) === id)?.slot ?? id;
  $('slotId').value = layout.slot;
  update();
}
function weldChoices(container, ids, current, prefix, onPick, onReorder) {
  let dragged;
  function move(id, target) {
    if (id === target || !ids.includes(id) || !ids.includes(target)) return;
    const order = ids.filter(n => n !== id);
    order.splice(ids.indexOf(target), 0, id);
    const layout = layouts[active];
    if (onReorder) onReorder(order);
    else if (prefix === 'E') layout.elementOrder = order;
    else (layout.seamOrders ??= {})[Number($('wElement').value)] = order;
    update();
    container.querySelector('[data-id="' + id + '"]')?.focus();
    container.dispatchEvent(new Event('change', {bubbles:true}));
  }
  container.replaceChildren(...ids.map((id, index) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = prefix + id;
    b.classList.toggle('primary', id === current);
    if (onPick) {
      b.setAttribute('aria-pressed', String(id === current));
      b.onclick = () => onPick(id);
    }
    b.dataset.id = id;
    if (ids.length > 1) {
      b.draggable = true;
      b.style.cursor = 'grab';
      b.title = 'Przeciągnij na inną pozycję lub użyj Alt + ← / →';
      b.onkeydown = event => {
        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        move(id, ids[index + (event.key === 'ArrowLeft' ? -1 : 1)]);
      };
      b.ondragstart = event => {
        dragged = id;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', prefix + id);
      };
      b.ondragover = event => {
        if (dragged === undefined || dragged === id) return;
        event.preventDefault();
        b.style.outline = '2px dashed currentColor';
      };
      b.ondragleave = () => { b.style.outline = ''; };
      b.ondragend = () => {
        dragged = undefined;
        for (const item of container.children) item.style.outline = '';
      };
      b.ondrop = event => {
        if (dragged === undefined) return;
        event.preventDefault();
        move(dragged, id);
      };
    }
    return b;
  }));
  revealWeldChoice(container);
}
function revealWeldChoice(container) {
  const b = container.querySelector('.primary');
  if (!b) return;
  const rect = b.getBoundingClientRect(),
    box = container.getBoundingClientRect();
  if (rect.right > box.right) container.scrollLeft += rect.right - box.right;else if (rect.left < box.left) container.scrollLeft -= box.left - rect.left;
}
function syncWeldVisibility() {
  const button = $('hideOtherElements');
  button.textContent = hideOtherElements ? 'Pokaż pozostałe elementy' : 'Ukryj pozostałe elementy';
  button.setAttribute('aria-pressed', String(hideOtherElements));
  button.disabled = $('seamOnly').checked;
  draw();
}
function applyWeldPointOrder(source, ids) {
  const ordered = ids.map(id => source[id - 1]);
  const slots = [...ids].sort((a, b) => a - b);
  slots.forEach((id, i) => {
    source[id - 1] = ordered[i];
    delete ordered[i].weldOrder;
  });
}
function renderWeldGroups() {
  if (points.some(point => point.weldOrder !== undefined)) {
    for (const seams of groupedWelds(points).values()) {
      for (const entries of seams.values()) {
        if (entries.some(entry => entry.point.weldOrder !== undefined))
          applyWeldPointOrder(points, entries.map(entry => entry.index));
      }
    }
  }
  showDrawingAction();
  $('copyGaps').disabled = points.length > 0 || !layouts[active].points.length;
  const summary = $('groupSummary');
  summary.replaceChildren();
  const groups = groupedWelds(points),
    element = Number($('wElement').value),
    seamNumber = Number($('wSeam').value);
  const seams = groups.get(element);
  weldChoices($('elementButtons'), elementNumbers(layouts[active]), element, 'E', id => selectWeldElement(id));
  const numbers = new Set(seams?.keys() || []);
  if (Number.isSafeInteger(seamNumber) && seamNumber > 0) numbers.add(seamNumber);
  weldChoices($('seamChoices'), orderedIds(numbers, layouts[active].seamOrders?.[element]), seamNumber, 'S', id => selectWeldElement(element, id));
  $('currentElement').textContent = element || '';
  $('wElementList').replaceChildren(...Array.from(groups.keys(), id => new Option(String(id), String(id))));
  const entries = seams?.get(seamNumber) || [];
  $('pointOrderHint').textContent = entries.length > 1 ? 'Przeciągnij, aby zmienić kolejność.' : entries.length ? 'Dodaj kolejny punkt.' : 'Dodaj pierwszy punkt do wybranej spoiny.';
  weldChoices($('pointOrder'), entries.map(entry => entry.index), null, 'P', null, order => {
    applyWeldPointOrder(points, order);
  });
  const count = entries.length;
  $('targetHint').textContent = 'Punkty w spoinie: ' + count;
  $('assignRange').disabled = !points.length;
  $('copyGaps').hidden = $('copyGaps').disabled;
  if (!seams) {
    summary.textContent = 'Kliknij na rysunku początek spoiny lub przypisz istniejące punkty.';
    return;
  }
  {
    const layout = layouts[active],
      slots = [...new Set(layout.points.map(pt => pt.slot))].sort((a, b) => a - b);
    const references = layout.referenceSlots ??= {};
    const reference = references[element] ?? (layout.points.some(p => p.element === element) ? 0 : slots.includes(element) ? element : 0);
    const selector = document.createElement('select');
    selector.setAttribute('aria-label', 'Szczelina odniesienia elementu ' + element);
    selector.add(new Option('Środek punktów elementu', '0'));
    for (const n of new Set([...slots, ...(reference ? [reference] : [])])) selector.add(new Option('Środek S' + n, n));
    selector.value = String(reference);
    selector.onchange = () => {
      references[element] = Number(selector.value);
      renderWeldGroups();
    };
    const valid = !reference || slots.includes(reference);
    const position = valid ? elementCell(element, seams, reference) : null;
    const metric = document.createElement('div');
    metric.className = 'weld-metric';
    const title = document.createElement('span');
    title.textContent = 'Pozycja celi';
    const value = document.createElement('strong');
    value.textContent = position ? fmt(position.cell) + ' mm' : 'Brak S' + reference;
    const center = document.createElement('small');
    center.textContent = position ? 'Środek X: ' + fmt(position.center) + ' mm' : 'Wybierz szczelinę odniesienia.';
    metric.append(title, value, center);
    const source = document.createElement('label');
    source.textContent = 'Szczelina odniesienia';
    source.append(selector);
    const button = document.createElement('button');
    button.textContent = 'Pobierz program LS';
    const issue = weldArcOrderIssue(seams, D.features || [], cfg().s);
    button.disabled = !valid || Boolean(issue);
    if (issue) {
      $('targetHint').textContent = issue;
      button.title = issue;
    }
    button.className = 'primary';
    const feedback = document.createElement('small');
    feedback.setAttribute('role', 'status');
    feedback.textContent = issue;
    button.type = 'button';
    button.onclick = () => {
      try {
        const program = elementLS(element, seams, reference);
        download(program.name + '.LS', program.text, 'text/plain');
        feedback.textContent = 'Przygotowano ' + program.name + '.LS';
      } catch (e) {
        feedback.textContent = e.message;
        status(e.message);
      }
    };
    const filename = document.createElement('small');
    try {
      filename.textContent = fanucName($('trainType').value, $('skinType').value, element).name + '.LS';
    } catch (error) {
      filename.textContent = error.message;
    }
    summary.append(metric, source, button, filename, feedback);
    const listBox = document.createElement('div');
    listBox.className = 'weld-list';
    for (const [seam, list] of seams) {
      const row = document.createElement('button');
      row.type = 'button';
      row.setAttribute('aria-pressed', String(seam === seamNumber));
      const caption = document.createElement('strong');
      caption.textContent = 'Spoina ' + seam;
      const range = document.createElement('span');
      range.textContent = pointRanges(list.map(entry => entry.index));
      row.append(caption, range);
      row.onclick = () => selectWeldElement(element, seam);
      listBox.append(row);
    }
    summary.append(listBox);
  }
}
function pointRanges(indices) {
  const parts = [];
  for (let i = 0; i < indices.length; i++) {
    const first = indices[i];
    while (i + 1 < indices.length && indices[i + 1] === indices[i] + 1) i++;
    parts.push(first === indices[i] ? 'P' + first : 'P' + first + '–P' + indices[i]);
  }
  return parts.join(', ');
}

'use strict';

function draw() {
  if (editorMode === 'clamps') return renderComparison();
  if (comparing) {
    renderComparison();
    return;
  }
  renderLegend();
  const table = $('grid');
  table.replaceChildren();
  if (!points.size) {
    $('gridStage').style.width = '100%';
    $('gridStage').style.height = '0';
    return;
  }
  table.createCaption().textContent = 'Kolumny';
  const shown = slotsForLayout(+$('layout').value);
  const slotsByColumn = new Map();
  for (const slot of shown) {
    if (!slotsByColumn.has(slot.after)) slotsByColumn.set(slot.after, []);
    slotsByColumn.get(slot.after).push(slot);
  }
  const head = document.createElement('tr');
  for (let c = maxC; c >= 1; c--) {
    const th = document.createElement('th');
    th.textContent = c;
    head.append(th);
    for (const slot of slotsByColumn.get(c - 1) || []) {
      const cell = document.createElement('th');
      cell.className = 'slot-cell slot-head';
      cell.textContent = 'S' + slot.number;
      cell.title = 'Szczelina ' + slot.number + ' · X=' + slot.x + ' mm';
      head.append(cell);
    }
  }
  const th = document.createElement('th');
  th.textContent = 'Wiersz';
  head.append(th);
  table.append(head);
  const others = new Map();
  if ($('showOthers').checked) recipes.forEach((l, u) => {
    if (u === +$('layout').value) return;
    for (const side of ['A', 'B']) l[side].forEach(b => b.m.forEach(r => {
      if (b.c && r) {
        const k = key(b.c, r),
          us = others.get(k) || new Set();
        us.add(u + 1);
        others.set(k, us);
      }
    }));
  });
  const otherSlots = new Map();
  if ($('showOthers').checked) recipes.forEach((l, u) => {
    if (u === +$('layout').value) return;
    for (const side of ['A', 'B']) for (const [n, punkt] of correctionEntries(l,u,side)) {
      const k = side + ':' + n + ':' + punkt.r,
        us = otherSlots.get(k) || [];
      us.push(u + 1);
      otherSlots.set(k, us);
    }
  });
  const used = new Map();
  const lay = recipes[+$('layout').value];
  const correctionOff = editorMode === 'corrections' && effectiveCorrectionOff(lay);
  const plateOff = editorMode === 'plates' && effectivePlateOff(lay);
  const b = selectedBeam();
  for (const s of ['A', 'B']) lay[s].forEach((b, i) => b.m.forEach((r, m) => {
    if (r) {
      const k = key(b.c, r),
        owners = used.get(k) || [];
      owners.push({
        s,
        i,
        m
      });
      used.set(k, owners);
    }
  }));
  for (let r = 1; r <= maxR; r++) {
    const tr = document.createElement('tr');
    if (r === zones.split + 1) tr.className = 'split';
    for (let c = maxC; c >= 1; c--) {
      const td = document.createElement('td'),
        bt = document.createElement('button'),
        p = points.get(key(c, r));
      bt.disabled = !validPoint(c, r) || !inZone('A', r) && !inZone('B', r);
      const owners = used.get(key(c, r)) || [];
      bt.className = owners.length ? 'used' : '';
      if (owners.length) bt.textContent = owners.map(o => o.s + (o.i + 1)).join('/');
      if (editorMode === 'magnets' && beamSelection?.u === +$('layout').value && beamSelection.beam === b && b.c === c && b.m.includes(r)) {
        bt.className = 'chosen';
        bt.textContent = 'M' + (b.m.indexOf(r) + 1);
      }
      if (p) bt.dataset.xy = `X: ${p[0]}   Y: ${p[1]} mm`;
      bt.title = `[${c},${r}]` + (p ? ` X=${p[0]} Y=${p[1]}` : ' brak punktu');
      if (owners.length) bt.title += ' · ' + owners.map(o => 'strona ' + o.s + ', belka ' + (o.i + 1) + ', magnes ' + (o.m + 1)).join('; ');
      const otherLayouts = [...(others.get(key(c, r)) || [])];
      if (otherLayouts.length) {
        const label = 'U' + otherLayouts.join(',');
        if (!owners.length) {
          bt.className = 'other';
          bt.textContent = label;
        } else {
          bt.className += ' shared';
          const tag = document.createElement('small');
          tag.textContent = label;
          bt.append(tag);
        }
        bt.title += ' · inne ułożenia: ' + otherLayouts.join(', ');
      }
      if (excludedPoint(c, r)) {
        bt.className += ' excluded';
        const mark = document.createElement('small');
        mark.className = 'excluded-mark';
        mark.textContent = '!';
        bt.append(mark);
        bt.title += ' · punkt oznaczony rekordem WYKLUCZENIE, przypisanie dozwolone';
      }
      bt.setAttribute('aria-label', bt.title);
      if (editorMode === 'corrections') {
        const eligible = owners.length > 0;
        bt.disabled = !eligible;
        if (eligible) {
          const locked = excludedPoint(c, r),
            off = correctionOff.has(key(c, r));
          bt.disabled = locked;
          if (locked) {
            bt.className += ' correction-locked';
            bt.title += ' · punkt wykluczony: udział w korekcjach zablokowany';
          }
          bt.className += ' ' + (off ? 'correction-off' : 'correction-on');
          bt.title += ' · ' + (off ? 'wyłączony ze wszystkich korekcji ułożenia' : 'uczestniczy w korekcjach ułożenia');
          bt.setAttribute('aria-pressed', String(!off));
        }
      }
      if (editorMode === 'plates') {
        const eligible = owners.length > 0,
          locked = excludedPoint(c, r),
          absent = plateOff.has(key(c, r));
        bt.disabled = !eligible || locked;
        if (eligible) {
          if (locked) {
            bt.className += ' plate-locked';
            bt.title += ' · punkt wykluczony: włączenie blaszki zablokowane';
          }
          bt.className += ' ' + (absent ? 'plate-off' : 'plate-on');
          bt.title += ' · ' + (absent ? 'brak blaszki' : 'blaszka jest');
          bt.setAttribute('aria-pressed', String(!absent));
        }
      }
      bt.setAttribute('aria-label', bt.title);
      bt.setAttribute('data-magnet-point', '');
      bt.onclick = () => editorMode === 'plates' ? togglePlate(c, r) : editorMode === 'corrections' ? toggleCorrectionMagnet(c, r) : assign(c, r);
      td.append(bt);
      tr.append(td);
      for (const slot of slotsByColumn.get(c - 1) || []) {
        const cell = document.createElement('td');
        cell.className = 'slot-cell';
        if (editorMode !== 'corrections') {
          if (editorMode === 'magnets' && $('showSlotValues').checked) drawSlotPreview(cell, slot, r, lay, otherSlots);else cell.className += ' slot-line-only';
        } else {
          const side = inZone('A', r) ? 'A' : 'B',
            chosen = lay.slotPoints[side],
            active = chosen[slot.number]?.r === r,
            button = document.createElement('button');
          button.type = 'button';
          button.className = 'slot-point' + (active ? ' selected' : '');
          button.textContent = active ? side : '·';
          button.title = 'Szczelina S' + slot.number + ', pozycja ' + r + ' · X=' + slot.x + ', Y=' + points.get(key(1, r))[1] + ' mm · strona ' + side + (active ? ' · wartość ' + chosen[slot.number].v + ' mm' : '');
          const slotLayouts = otherSlots.get(side + ':' + slot.number + ':' + r) || [];
          if (slotLayouts.length) {
            const label = 'U' + slotLayouts.join(',');
            button.title += ' · inne ułożenia: ' + slotLayouts.join(', ');
            if (active) {
              button.className += ' shared-slot';
              const tag = document.createElement('small');
              tag.className = 'slot-other-label';
              tag.textContent = label;
              button.append(tag);
            } else {
              button.className += ' other-slot';
              button.textContent = label;
            }
          }
          button.setAttribute('aria-label', button.title);
          button.setAttribute('aria-pressed', String(active));
          button.disabled = editorMode !== 'corrections';
          if (editorMode === 'corrections' && correctionSelection?.u === +$('layout').value && correctionSelection.side === side && correctionSelection.n === slot.number && active) button.className += ' active-correction';
          button.onclick = () => chooseSlotCorrection(slot.number, r);
          cell.append(button);
          if (active) {
            const valueLabel = document.createElement('span');
            valueLabel.className = 'slot-value-label';
            valueLabel.textContent = String(chosen[slot.number].v).replace('.', ',') + ' mm';
            cell.append(valueLabel);
          }
          for (const u of slotLayouts) {
            const p = recipes[u - 1].slotPoints[side][slot.number],
              label = document.createElement('span');
            label.className = 'slot-value-label other-value';
            label.textContent = 'U' + u + ': ' + String(p.v).replace('.', ',') + ' mm';
            cell.append(label);
          }
        }
        tr.append(cell);
      }
    }
    const lab = document.createElement('th');
    lab.textContent = (inZone('A', r) ? 'A ' : inZone('B', r) ? 'B ' : '- ') + r;
    tr.append(lab);
    table.append(tr);
  }
  fitGrid();
}
function fitGrid() {
  if (!points.size) return;
  const table = $('grid'),
    view = $('gridViewport'),
    stage = $('gridStage');
  const w = table.offsetWidth || 1,
    h = table.offsetHeight || 1;
  const scale = $('gridScale').value === 'fit' ? Math.min(1, (view.clientWidth || w) / w, (view.clientHeight || h) / h) : Number($('gridScale').value) || 1;
  table.style.transform = `scale(${scale})`;
  stage.style.width = w * scale + 'px';
  stage.style.height = h * scale + 'px';
  if (editorMode !== 'corrections') return;
  const shown = slotsForLayout(+$('layout').value);
  const correction = activeCorrection(),
    roles = correctionBeamColumns(recipes[+$('layout').value], correction);
  if (!roles.size) return;
  const roleName = role => role === 'fixed' ? 'nieruchoma' : role === 'moving' ? 'przesuwna' : 'nieruchoma i przesuwna',
    roleCode = role => role === 'fixed' ? 'N' : role === 'moving' ? 'P' : 'N/P',
    head = table.querySelector('tr');
  if (!head) return;
  let index = 0;
  for (let c = maxC; c >= 1; c--) {
    const role = roles.get(c),
      th = head.children[index++];
    if (role && th) {
      th.classList.add('correction-beam-' + role);
      th.textContent = `${c} ${roleCode(role)}`;
      th.title = 'Belka ' + roleName(role) + ' korekcji ' + correction.side + ' · numer ' + (role === 'fixed' ? correction.point.fixed : role === 'moving' ? correction.point.moving : correction.point.fixed + '/' + correction.point.moving);
    }
    index += shown.filter(s => s.after === c - 1).length;
  }
  for (const row of table.querySelectorAll('tr')) {
    if (row === head) continue;
    index = 0;
    for (let c = maxC; c >= 1; c--) {
      const role = roles.get(c),
        cell = row.children[index++];
      if (role && cell) {
        cell.classList.add('correction-beam-' + role + '-cell');
        const point = cell.firstElementChild;
        if (point) point.classList.add('correction-beam-' + role + '-point');
      }
      index += shown.filter(s => s.after === c - 1).length;
    }
  }
}
$('gridScale').onchange = fitGrid;
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitGrid).observe($('gridViewport'));

function renderLegend() {
  const legend = $('editLegend');
  legend.replaceChildren();
  legend.setAttribute('data-mode', editorMode);
  $('spacingHelp').hidden = editorMode !== 'magnets';
  const add = (label, color, kind = '') => {
    const item = document.createElement('span');
    item.textContent = label;
    item.className = kind;
    item.style.cssText = '--c:' + color;
    legend.append(item);
  };
  if (editorMode === 'magnets') {
    add('Dostępny', 'var(--available, #e4edf5)');
    add('Przypisany magnes', 'var(--assigned, #a9d3cb)');
    add('Wybrana belka: M1–M4', '#1464ae');
    add('Brak punktu', 'var(--page, #f4f4f4)');
    add('! Można przypisać mimo wykluczenia', 'var(--danger-bg, #ffe5e5)', 'key-excluded');
    if ($('showSlotValues').checked) add('Wybrany punkt szczeliny i wartość [mm]', '#d87500', 'key-slot');
    $('modeHint').textContent = 'Kliknij punkt, aby przypisać lub usunąć magnes. Kliknięcie poza punktami usuwa podświetlenie belki. Numeracja: A od góry do dołu, B od dołu do góry. Numery M1–M4 uwzględniają rozmiar strefy i odstęp 161,5 mm również dla nieużywanych magnesów; 0 w CSV oznacza magnes nieużywany. Podgląd punktów szczelin włączysz po lewej.';
  } else if (editorMode === 'corrections') {
    add('Uczestniczy w korekcjach', 'var(--success-bg, #c8e7d7)');
    add('Wyłączony z korekcji', 'var(--danger-bg, #ffe2e2)', 'key-off');
    add('Nieprzypisany', 'var(--page, #f4f4f4)');
    add('N · belka nieruchoma', 'var(--selection, #dcecff)');
    add('P · belka przesuwna', 'var(--warning-bg, #ffe8c7)');
    add('N/P · obie role', 'var(--other-bg, #eadcff)');
    add('Wybrany punkt szczeliny', '#d87500', 'key-slot');
    add('Wybrana korekcja', '#d87500', 'key-active');
    add('! Wykluczenie blokuje korekcje', 'var(--danger-bg, #ffe2e2)', 'key-excluded');
    $('modeHint').textContent = 'Wybierz punkt szczeliny i podaj wartość w mm. Klikaj magnesy, aby zmienić udział we wszystkich korekcjach ułożenia. Magnesy na wykluczeniach są zawsze wyłączone.';
  } else {
    add('Blaszka jest', 'var(--selection, #d8ecff)', 'key-plate-on');
    add('Brak blaszki', 'var(--raised, #eceff2)', 'key-plate-off');
    add('Nieprzypisany', 'var(--page, #f4f4f4)');
    add('! Wykluczenie blokuje blaszkę', 'var(--raised, #eceff2)', 'key-excluded');
    $('modeHint').textContent = 'Kliknij przypisany magnes, aby włączyć lub wyłączyć blaszkę w tym ułożeniu. Na wykluczonych punktach blaszka jest zawsze wyłączona.';
  }
  if ($('showOthers').checked) add('Inne ułożenia', 'var(--other-bg, #e8ddff)');
  add('S1, S2… · szczeliny', '#db871f', 'key-line');
}

let slotEdit = null;

function slotsForLayout(u, lay = recipes[u]) {
  const live = outline.correctionSlots?.[u];
  const byNumber = new Map((live ?? []).map(s => [s.number, s.x]));
  if (!live) for (const side of ['A', 'B']) for (const [n, p] of Object.entries(lay.slotPoints[side])) {
    if (Number.isFinite(p.x)) byNumber.set(Number(n), p.x);
  }
  const slots = [];
  for (const [number, x] of byNumber) {
    let after = -1;
    for (let c = 1; c < maxC; c++) {
      const a = points.get(key(c, 1))?.[0],
        b = points.get(key(c + 1, 1))?.[0];
      if (x === a || x > Math.min(a, b) && x < Math.max(a, b)) {
        after = c;
        break;
      }
    }
    slots.push({
      number,
      x,
      after
    });
  }
  return slots;
}
function recipeSlotX(u, side, n, lay) {
  const live = outline.correctionSlots?.[u];
  if (live) return live.find(s => s.number === Number(n))?.x;
  return lay.slotPoints[side][n]?.x;
}

// A live sheet is authoritative. Standalone CSV recipes retain their saved slots.
function correctionEntries(lay, u, side) {
  const live = outline.correctionSlots?.[u];
  return Object.entries(lay.slotPoints[side]).filter(([n]) =>
    !live || live.some(slot => slot.number === Number(n)));
}

function suggestSlotBeams(beams, after) {
  let fixed = '',
    moving = '';
  if (after > 0) {
    beams.forEach(({
      c
    }, index) => {
      if (c > 0 && c <= after && (!fixed || c > beams[fixed - 1].c)) fixed = index + 1;
      if (c > after && (!moving || c < beams[moving - 1].c)) moving = index + 1;
    });
  }
  return {
    fixed,
    moving
  };
}
function assignSlot(n, r) {
  if (outlinePending || zoneErrors(zones).length || !Number.isInteger(r) || r < 1 || r > maxR) return;
  const u = +$('layout').value,
    side = inZone('A', r) ? 'A' : 'B',
    selected = recipes[u].slotPoints[side];
  if (!Object.hasOwn(selected, n) && Object.keys(selected).length >= 10) {
    $('clickStatus').textContent = 'Maksymalnie 10 szczelin na stronę i ułożenie.';
    return;
  }
  const slot = slotsForLayout(u).find(s => s.number === n);
  if (!slot && !selected[n]) return;
  slotEdit = {
    u,
    side,
    n,
    r
  };
  const p = selected[n];
  $('slotDialogTitle').textContent = 'Ułożenie ' + (u + 1) + ' · ' + side + ' · S' + n + ' · pozycja ' + r + (slot ? ' · X=' + csvReal(slot.x) + ' mm' : ' · poza źródłem korekcji');
  const otherSide = side === 'A' ? 'B' : 'A';
  const suggestedValue = p?.v ?? recipes[u].slotPoints[otherSide][n]?.v;
  $('slotValueInput').value = suggestedValue == null ? '' : String(suggestedValue).replace('.', ',');
  const suggested = suggestSlotBeams(recipes[u][side], slot?.after);
  $('slotFixedBeamInput').value = p?.fixed || suggested.fixed;
  $('slotMovingBeamInput').value = p?.moving || suggested.moving;
  $('slotDelete').hidden = !p;
  $('slotDialogError').textContent = '';
  $('slotDialog').showModal();
  $('slotValueInput').focus();
}
function closeSlotEditor() {
  $('slotDialog').close();
  slotEdit = null;
}
function saveSlotValue(event) {
  event.preventDefault();
  if (!slotEdit) return;
  let v, f, m;
  const {
    u,
    side,
    n,
    r
  } = slotEdit;
  try {
    v = parseNumber($('slotValueInput').value);
    f = integer($('slotFixedBeamInput').value, 1, 10);
    m = integer($('slotMovingBeamInput').value, 1, 10);
    if (f >= m) throw Error('Belka nieruchoma musi mieć numer mniejszy od przesuwnej (kierunek prawa → lewa).');
    const fixedBeam = recipes[u][side][f - 1],
      movingBeam = recipes[u][side][m - 1];
    if (!fixedBeam?.c || !movingBeam?.c) throw Error('Wybierz numery dwóch przypisanych belek tego ułożenia.');
    const slot = slotsForLayout(u).find(x => x.number === n);
    if (!slot || slot.after < 1) throw Error('Brak szczeliny w zakresie siatki.');
    if (slot && (fixedBeam.c > slot.after || movingBeam.c <= slot.after)) throw Error('Belka nieruchoma musi być po prawej stronie szczeliny, a przesuwna po lewej.');
  } catch (e) {
    $('slotDialogError').textContent = e.message;
    return;
  }
  recipes[u].slotPoints[side][n] = {
    r,
    v,
    fixed: f,
    moving: m,
    x: slotsForLayout(u).find(s => s.number === n).x
  };
  correctionSelection = {
    u,
    side,
    n
  };
  closeSlotEditor();
  render();
}
function deleteSlotPoint() {
  if (!slotEdit) return;
  const {
    u,
    side,
    n
  } = slotEdit;
  delete recipes[u].slotPoints[side][n];
  closeSlotEditor();
  render();
}
function slotSummary() {
  const lay = recipes[+$('layout').value];
  $('slotSummary').textContent = ['A', 'B'].map(side => {
    const entries = correctionEntries(lay, +$('layout').value, side).sort((a, b) => Number(a[0]) - Number(b[0]));
    return side + ': ' + (entries.length ? entries.map(([n, p]) => {
      const slot = slotsForLayout(+$('layout').value).find(x => x.number === Number(n)),
        point = points.get(key(1, p.r));
      return 'S' + n + ' / pozycja ' + p.r + ' / wartość ' + p.v + ' mm · belki N/P ' + (p.fixed || '-') + '/' + (p.moving || '-') + (slot && point ? ' · X=' + slot.x + ', Y=' + point[1] + ' mm' : ' · poza siatką');
    }).join('\n   ') : 'brak punktów');
  }).join('\n');
}
function activeCorrection() {
  const s = correctionSelection;
  if (!s || s.u !== +$('layout').value) return null;
  const point = recipes[s.u]?.slotPoints[s.side]?.[s.n];
  return point ? {
    ...s,
    point
  } : null;
}
// S numbers are local to a layout. Compare physical points across layouts.
function correctionPointKey(side, x, row) {
  return side + ':' + x + ':' + row;
}
function otherCorrectionPoints(current, shown) {
  const result = new Map();
  const showPoints = editorMode === 'corrections' || (editorMode === 'magnets' && $('showSlotValues').checked);
  if (!showPoints || !$('showOthers').checked) return result;
  const byX = new Map(shown.map(slot => [slot.x,slot]));
  recipes.forEach((lay,u) => {
    if (u === current) return;
    const source = slotsForLayout(u,lay);
    for (const side of ['A','B']) {
      for (const [n,p] of correctionEntries(lay,u,side)) {
        const x = recipeSlotX(u,side,n,lay);
        const slot = source.find(s => s.number === Number(n) && s.x === x);
        if (!slot || slot.after < 1) continue;
        if (!byX.has(x)) {
          const reference = {...slot, sources:new Set()};
          byX.set(x,reference);
          shown.push(reference);
        }
        byX.get(x).sources?.add('U'+(u+1)+' · S'+n);
        const key = correctionPointKey(side,x,p.r);
        if (!result.has(key)) result.set(key,[]);
        result.get(key).push({layout:u+1, value:p.v});
      }
    }
  });
  return result;
}
function appendOtherValues(cell, entries) {
  for (const {layout,value} of entries) {
    const label = document.createElement('span');
    label.className = 'slot-value-label other-value';
    label.textContent = 'U' + layout + ': ' + csvReal(value) + ' mm';
    cell.append(label);
  }
}
function drawSlotPreview(cell, slot, r, lay, otherSlots) {
  const side = inZone('A', r) ? 'A' : 'B',
    p = slot.sources ? null : lay.slotPoints[side][slot.number],
    active = p?.r === r;
  const previous = otherSlots.get(correctionPointKey(side,slot.x,r)) || [];
  if (!active && !previous.length) {
    cell.className += ' slot-line-only';
    return;
  }
  const marker = document.createElement('span');
  marker.className = 'slot-preview-point' + (active ? '' : ' previous');
  marker.textContent = active ? side : 'U' + previous.map(p => p.layout).join(',');
  marker.title = 'Szczelina S' + slot.number + ' · strona ' + side + ' · pozycja ' + r + ' · X=' + slot.x + ', Y=' + points.get(key(1, r))[1] + ' mm';
  cell.append(marker);
  if (active) {
    const value = document.createElement('span');
    value.className = 'slot-value-label';
    value.textContent = csvReal(p.v) + ' mm';
    cell.append(value);
  }
  appendOtherValues(cell,previous);
}
function selectCorrection(value) {
  const [side, n] = value.split(':');
  correctionSelection = n ? {
    u: +$('layout').value,
    side,
    n: Number(n)
  } : null;
  render();
}
function chooseSlotCorrection(n, r) {
  if (editorMode !== 'corrections') return;
  const u = +$('layout').value,
    side = inZone('A', r) ? 'A' : 'B';
  if (recipes[u].slotPoints[side][n]?.r === r) {
    correctionSelection = {
      u,
      side,
      n
    };
    render();
  } else assignSlot(n, r);
}
function editActiveCorrection() {
  const ac = activeCorrection();
  if (ac) assignSlot(ac.n, ac.point.r);
}
function toggleCorrectionMagnet(c, r) {
  const lay = recipes[+$('layout').value],
    k = key(c, r);
  if (!allAssigned(lay).has(k)) return;
  if (excludedPoint(c, r)) {
    $('clickStatus').textContent = 'Magnes w punkcie [' + c + ',' + r + '] jest wykluczony. Nie może uczestniczyć w korekcjach.';
    $('clickStatus').className = 'status bad';
    return;
  }
  const off = new Set(lay.correctionOff || []);
  if (off.has(k)) off.delete(k);else off.add(k);
  lay.correctionOff = [...off];
  render();
}

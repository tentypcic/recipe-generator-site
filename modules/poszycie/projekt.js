function collect() {
  const c = cfg();
  return D.paths.length ? {
    version: 5,
    lsY: $('lsY').value,
    lsE1: $('lsE1').value,
    sheetMode,
    activeLayout: active + 1,
    layouts: layouts.map(l => ({
      points: l.points,
      welds: l.welds,
      tacks: l.tacks,
      elementOrder: l.elementOrder,
      seamOrders: l.seamOrders,
      elements: l.elements,
      selectedElement: l.selectedElement,
      pendingElement: l.pendingElement,
      selectedSeam: l.selectedSeam,
      referenceSlots: l.referenceSlots,
      correctionSegments: l.correctionSegments,
      correctedSlots: [...l.corrected],
      correctedElements: [...l.corrected],
      mixedElements: [...(l.mixed || [])],
      slot: l.slot
    })),
    drawing: D.name,
    geometry: D,
    base,
    origin: [c.x, c.y],
    scale: c.s
  } : {
    empty: true,
    elementChoices: layouts.map(l => ({elements:l.elements, selectedElement:l.selectedElement, pendingElement:l.pendingElement})),
    origin: [c.x, c.y],
    scale: c.s,
    activeLayout: active + 1,
    sheetMode
  };
}
function restoreSheet(o) {
  const pair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  if (![1, 2, 3, 4, 5].includes(o.version) || o.version === 1 && o.drawing !== D.name || !pair(o.base) || !pair(o.origin) || !Number.isFinite(o.scale) || o.scale <= 0) throw Error('Nieprawidłowy projekt lub inny rysunek DXF.');
  const restored = blankLayouts();
  const validSlot = n => Number.isSafeInteger(n) && n > 0;
  const entries = o.version >= 4 ? o.layouts : [{
    points: o.points,
    correctedSlots: o.version === 3 ? o.correctedSlots : [],
    slot: 1
  }];
  if (o.version >= 4 && (!Array.isArray(entries) || entries.length !== 10 || !validSlot(o.activeLayout) || o.activeLayout > 10)) throw Error('Nieprawidłowe ułożenia w projekcie.');
  entries.forEach((l, i) => {
    if (!l || !Array.isArray(l.points) || !l.points.every(p => p && pair(p.p) && validSlot(p.slot)) || !Array.isArray(l.correctedSlots) || !l.correctedSlots.every(validSlot) || !validSlot(l.slot)) throw Error('Nieprawidłowe dane ułożenia ' + (i + 1) + '.');
    if (l.points.some(p => !validSlot(correctionId(p)))) throw Error('Nieprawidłowy element.');
    for (const key of ['correctedElements', 'mixedElements']) {
      if (l[key] !== undefined && (!Array.isArray(l[key]) || !l[key].every(validSlot))) throw Error('Błędna korekcja elementu.');
    }
    for (const key of ['welds', 'tacks']) {
      if (key === 'welds' && l.welds?.some(pt => !validSlot(pt?.element ?? 1) || !validSlot(pt?.seam ?? 1))) throw Error('Nieprawidłowy numer elementu lub spoiny.');
      if (o.version === 5 && (!Array.isArray(l[key]) || !l[key].every(pt => pt && pair(pt.p)))) throw Error('Nieprawidłowe punkty robota w ułożeniu ' + (i + 1) + '.');
    }
    if (l.elements !== undefined && (!Array.isArray(l.elements) || !l.elements.every(validSlot))) throw Error('Nieprawidłowe numery elementów.');
    const validOrder = order => Array.isArray(order) && order.every(validSlot);
    restored[i] = {
      elementOrder: validOrder(l.elementOrder) ? l.elementOrder : undefined,
      seamOrders: Object.fromEntries(Object.entries(l.seamOrders || {}).filter(([id, order]) => validSlot(Number(id)) && validOrder(order))),
      elements: l.elements,
      pendingElement: validSlot(l.pendingElement) ? l.pendingElement : undefined,
      selectedElement: validSlot(l.selectedElement) ? l.selectedElement : undefined,
      selectedSeam: validSlot(l.selectedSeam) ? l.selectedSeam : undefined,
      referenceSlots: l.referenceSlots || {},
      correctionSegments: Array.isArray(l.correctionSegments) ? l.correctionSegments.filter(s => s && validSlot(s.slot) && typeof s.from === "string" && typeof s.to === "string") : [],
      welds: o.version === 5 ? l.welds : [],
      tacks: o.version === 5 ? l.tacks : [],
      points: l.points,
      corrected: new Set(l.correctedElements ?? l.correctedSlots),
      mixed: new Set(l.mixedElements || []),
      slot: l.slot
    };
    if (!l.correctedElements) loadElementCorrections(restored[i]);
  });
  if (o.version >= 2) {
    const g = o.geometry;
    if (!g || typeof g.name !== 'string' || !Array.isArray(g.paths) || !g.paths.length || !g.paths.every(p => Array.isArray(p) && p.length > 1 && p.every(pair)) || !Array.isArray(g.slots) || !g.slots.every(p => Array.isArray(p) && p.length === 2 && p.every(pair)) || !Array.isArray(g.bounds) || g.bounds.length !== 4 || !g.bounds.every(Number.isFinite)) throw Error('Nieprawidłowa geometria w projekcie.');
    if (g.features !== undefined && (!Array.isArray(g.features) || !g.features.every(f => pair(f.p) && typeof f.type === 'string' && Number.isInteger(f.path) && f.path >= 0 && f.path < g.paths.length))) throw Error('Nieprawidłowe punkty charakterystyczne.');
    if (g.defaultBase && (!pair(g.defaultBase.point) || ![g.defaultBase.x,g.defaultBase.y,g.defaultBase.scale].every(Number.isFinite) || g.defaultBase.scale <= 0)) throw Error('Błędna domyślna baza.');
    setDrawing(g);
  }
  restored.forEach(reconcileElements);
  layouts = restored;
  $('lsY').value = o.lsY ?? 1850;
  $('lsE1').value = o.lsE1 ?? -1960;
  activate(o.version >= 4 ? o.activeLayout - 1 : 0);
  base = o.base;
  fit();
  $('bx').value = o.origin[0];
  $('by').value = o.origin[1];
  $('scale').value = o.scale;
  changeSheetMode(o.version === 5 && Object.hasOwn(robotModes, o.sheetMode) ? o.sheetMode : 'points');
  status('Wczytano projekt: ' + points.length + ' punktów.');
}
function restore(o) {
  if (o.empty === true) {
    if (!Array.isArray(o.origin) || !o.origin.every(Number.isFinite) || !(o.scale > 0) || !layouts[o.activeLayout - 1]) throw Error('Błędne ustawienia poszycia.');
    $('bx').value = o.origin[0];
    $('by').value = o.origin[1];
    $('scale').value = o.scale;
    o.elementChoices?.forEach((choice,i) => {
      if (layouts[i] && Array.isArray(choice?.elements) && choice.elements.every(n => Number.isSafeInteger(n) && n > 0)) {
        layouts[i].pendingElement = choice.elements.includes(choice.pendingElement) ? choice.pendingElement : undefined;
        layouts[i].elements = choice.elements;
        layouts[i].selectedElement = choice.elements.includes(choice.selectedElement) ? choice.selectedElement : choice.elements[0];
      }
    });
    layouts.forEach(reconcileElements);
    activate(o.activeLayout - 1);
    changeSheetMode(o.sheetMode);
    return;
  }
  restoreSheet(o);
}
connectProject({
  exportFile() {
    if (!D.paths.length) throw Error('Wczytaj rysunek DXF.');
    if (!layouts.some(l => l.points.length)) throw Error('Dodaj punkty w trybie Korekcje.');
    const drawing = weldOutline();
    if (drawing.error) throw Error(drawing.error);
    return {text: sheetCSV().text, slots: drawing.correctionSlots, layout: active + 1};
  },
  summary: () => D.paths.length ? 'U' + (active + 1) + ' · Suma punktów ' +
    layouts.reduce((n, l) => n + l.points.length + l.welds.length + l.tacks.length, 0) : '',
  collect,
  restore,
  layers: {
    'wj-read-outline': weldOutline
  }
});
window.addEventListener('wj-types-updated', () => {
  if (sheetMode === 'welds') renderWeldGroups();
});

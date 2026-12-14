function projectDataBase() {
  return {
    version: 8,
    name: $('name').value,
    gridLabel,
    gridText,
    zoneSplit: zones.split,
    recipe: exportText(recipes.map(l => ({
      ...l,
      clamps: emptyClamps(),
      slotPoints: {
        A: {},
        B: {}
      }
    }))),
    slotPoints: recipes.map(l => l.slotPoints)
  };
}
function parseProjectBase(text) {
  const p = JSON.parse(text);
  if (![4, 5, 6, 7, 8].includes(p.version) || typeof p.name !== 'string' || typeof p.gridText !== 'string' || typeof p.recipe !== 'string') throw Error('Wymagany projekt wersji 4–8 z siatką Typ;Numer;X;Y.');
  const g = p.gridText ? parseGrid(p.gridText) : null,
    data = normalizeRecipeMagnets(readProjectRecipe(p.recipe));
  if (p.version >= 7) {
    if (!Array.isArray(p.slotPoints) || p.slotPoints.length !== 10) throw Error('Nieprawidłowe punkty szczelin projektu.');
    p.slotPoints.forEach((lay, u) => {
      for (const side of ['A', 'B']) {
        const entries = lay?.[side];
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw Error('Nieprawidłowe punkty szczelin strony.');
        for (const [n, punkt] of Object.entries(entries)) {
          const slot = integer(n, 1, 99),
            row = integer(String(typeof punkt === 'object' ? punkt.r : punkt), 1, 30),
            value = typeof punkt === 'object' ? parseNumber(punkt.v) : 0;
          if (Object.hasOwn(data[u].slotPoints[side], slot)) throw Error('Powtórzona szczelina projektu.');
          data[u].slotPoints[side][slot] = {
            r: row,
            v: value
          };
        }
      }
    });
  }
  const z = {
    split: Number.isInteger(p.zoneSplit) ? p.zoneSplit : Number.isInteger(p.zones?.split) ? p.zones.split : Number.isInteger(p.zones?.A?.[1]) ? p.zones.A[1] : Math.floor((g?.mr || maxR) / 2)
  };
  const e = zoneErrors(z, g?.mr || maxR);
  if (e.length) throw Error(e.join('\n'));
  return {
    p,
    g,
    data,
    z
  };
}
function projectData() {
  const project = projectDataBase();
  project.slotPoints = recipes.map((lay, u) => Object.fromEntries(['A', 'B'].map(side => [side, Object.fromEntries(Object.entries(lay.slotPoints[side]).map(([n, p]) => [n, {
    ...p,
    x: recipeSlotX(u, side, n, lay) ?? p.x
  }]))])));
  return {
    ...project,
    version: 13,
    correctionOff: recipes.map(l => l.correctionOff || []),
    upperClamps: recipes.map(l => l.clamps),
    plateOff: recipes.map(l => l.plateOff || [])
  };
}
function parseProject(text) {
  const p = JSON.parse(text);
  if (![9, 10, 11, 12, 13].includes(p.version)) return parseProjectBase(text);
  const result = parseProjectBase(JSON.stringify({
    ...p,
    version: 8
  }));
  if (!Array.isArray(p.slotPoints) || p.slotPoints.length !== 10) throw Error('Nieprawidłowe punkty szczelin projektu.');
  p.slotPoints.forEach((l, u) => ['A', 'B'].forEach(side => Object.entries(l[side] || {}).forEach(([n, point]) => {
    const target = result.data[u].slotPoints[side][n];
    if (!target) throw Error('Punkt szczeliny nie istnieje w projekcie.');
    if (typeof point === 'object') {
      if (point.x !== undefined) target.x = parseNumber(point.x);
      target.fixed = point.fixed || 0;
      target.moving = point.moving || 0;
      const off = validateOff(point.off || [], result.data[u], side);
      result.data[u].correctionOff = [...new Set([...(result.data[u].correctionOff || []), ...off])];
    }
  })));
  if (p.version >= 10) {
    if (!Array.isArray(p.correctionOff) || p.correctionOff.length !== 10) throw Error('Nieprawidłowe wyłączenia ułożeń.');
    p.correctionOff.forEach((off, u) => result.data[u].correctionOff = validateOff(off, result.data[u]));
  }
  if (p.version >= 12) {
    if (!Array.isArray(p.plateOff) || p.plateOff.length !== 10) throw Error('Nieprawidłowe wyłączenia blaszek ułożeń.');
    p.plateOff.forEach((off, u) => result.data[u].plateOff = validateOff(off, result.data[u]));
  }
  restoreClamps(result.data, p.upperClamps);
  return result;
}

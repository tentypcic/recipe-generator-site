function collect() {
  return {
    ...projectData(),
    layoutIndex: Number($('layout').value)
  };
}
function restore(v) {
  const {
    p,
    g,
    data,
    z
  } = parseProject(JSON.stringify(v));
  $('layout').value = Number.isInteger(v.layoutIndex) && v.layoutIndex >= 0 && v.layoutIndex < 10 ? v.layoutIndex : 0;
  recipes = data;
  points = g ? g.map : new Map();
  excluded = g ? g.excluded : new Set();
  maxC = g ? g.mc : 100;
  maxR = g ? g.mr : 30;
  gridText = p.gridText;
  gridLabel = String(p.gridLabel || '');
  zones = z;
  syncZones();
  generatorNaming.imported(p.name);
  render();
}
function magnetMarkers() {
  const assignments = recipes.map(allAssigned);
  return Array.from(points, ([key, [x, y]]) => {
    let mask = 0;
    assignments.forEach((used, index) => {
      if (used.has(key)) mask |= 1 << index;
    });
    return {
      x,
      y,
      mask,
      blocked: excluded.has(key)
    };
  });
}
for (const kind of ['pins', 'outline']) {
  window.addEventListener('wj-request-' + kind, event => parent.postMessage({
    type: 'wj-ask-' + kind
  }, '*', [event.detail]));
}
window.addEventListener('message', event => {
  if (event.source === parent && event.data?.type === 'wj-resume') requestOutline();
});
connectProject({
  exportFile() {
    const issues = errors();
    if (issues.length) throw Error(issues[0]);
    return {
      text: exportText(), slots: outline.correctionSlots, layout: Number($('layout').value) + 1,
      warning: recipes.some(l => allAssigned(l).size) ? '' : 'Brak przypisanych magnesów.'
    };
  },
  summary: () => {
    const total = recipes.reduce((n, l) => n + allAssigned(l).size, 0);
    return total ? 'U' + (+$('layout').value + 1) + ' · Suma przypisań ' + total : '';
  },
  collect,
  restore,
  actions: {
    applyFixture
  },
  layers: {
    'wj-read-magnets': magnetMarkers
  }
});
requestOutline();

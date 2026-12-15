'use strict';

function outputName(extension) {
  return generatorNaming.stem() + '.' + extension;
}

$('importCsv').onchange = async e => {
  const field = e.target;
  try {
    const file = field.files[0];
    if (!file) return;
    if (!D.paths.length) throw Error('Najpierw wczytaj DXF i ustaw bazę oraz skalę zgodnie z eksportem CSV.');
    const imported = readPointCsv(await file.text());
    if (layouts.some(l => l.points.length || l.corrected.size) && !await askEditor('Wczytaj korekcje z CSV', 'Zastąpisz punkty korekcji we wszystkich ułożeniach. Spoiny i szczepy zostaną zachowane.', 'Wczytaj CSV', {file:file.name})) return;
    imported.forEach((layout, i) => {
      layout.elementOrder = layouts[i].elementOrder;
      layout.seamOrders = layouts[i].seamOrders;
      layout.elements = layouts[i].elements;
      layout.selectedElement = layouts[i].selectedElement;
      layout.selectedSeam = layouts[i].selectedSeam;
      layout.referenceSlots = layouts[i].referenceSlots;
      layout.welds = layouts[i].welds;
      layout.tacks = layouts[i].tacks;
    });
    layouts = imported;
    layouts.forEach(reconcileElements);
    activate(layouts[active].points.length ? active : layouts.findIndex(l => l.points.length));
    update();
    acceptImport(field, file);
    status('Wczytano ' + file.name + '. Wybrane ułożenie: ' + (active + 1) + '.');
  } catch (error) {
    fileFailure($('fileError'), field.files[0], error);
  } finally {
    field.value = '';
  }
};

function robotRows(pointsToExport = points, arcs) {
  return generateRobotRows(pointsToExport, arcs, base, cfg().s, D.features || []);
}
$('robotExport').onclick = () => {
  try {
    if (!points.length) throw Error('Najpierw zaznacz punkty w tym ułożeniu.');
    const rows = sheetMode === 'welds' ? [...groupedWelds(points).values()].flatMap(seams => [...seams.values()].flatMap(list => robotRows(list.map(entry => entry.point)))) : robotRows();
    const mode = {
      points: 'Korekcje',
      welds: 'Spoiny',
      tacks: 'Szczepy'
    }[sheetMode];
    const stem = outputName('csv').replace(/\.csv$/i, '');
    downloadFile(stem + '_' + mode + '_U' + (active + 1) + '_PointData.CSV', rows.join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
    status('Wyeksportowano punkty robota: ' + rows.length + ' · ułożenie ' + (active + 1) + '.');
  } catch (error) {
    status(error.message, true);
  }
};

$('csv').onclick = () => {
  try {
    const {text, count} = sheetCSV();
    downloadFile(outputName('csv'), text, 'text/csv;charset=utf-8');
    status('Zapisano CSV wszystkich ułożeń. Liczba punktów: ' + count + '.');
  } catch (error) {
    status(error.message, true);
  }
};
function setDrawing(d) {
  layouts = blankLayouts();
  activate(0);
  summaries = [];
  D = {
    ...d,
    slots: []
  };
  $('defaultBase').disabled = !D.defaultBase;
  $('defaultBase').title = D.defaultBase ? '' : 'Wczytaj oryginalny DXF, aby odtworzyć domyślną bazę.';
  vertices = D.paths.flatMap(p => [p[0], p[p.length - 1]]);
  segments = D.paths.flatMap(p => p.slice(1).map((b, i) => [p[i], b]));
  buildCharacteristics();
  base = [D.bounds[2], D.bounds[3]];
  hover = null;
  pickBase = false;
  $('basePick').textContent = 'Wskaż bazę na rysunku';
  $('drawingName').textContent = D.name + ' • współrzędne w mm';
  $('mode').value = 'edge';
  fit();
  update();
}
$('dxf').onchange = async e => {
  try {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text(),
      data = parseDXF(text, file.name),
      cross = bazaDXF.find(text);
    if (layouts.some(l => l.points.length || l.corrected.size || l.welds.length || l.tacks.length) && !await askEditor('Wczytaj poszycie z DXF', 'Nowy rysunek zastąpi punkty, korekcje, spoiny i szczepy wszystkich ułożeń.', 'Wczytaj DXF', {file:file.name})) return;
    data.defaultBase = cross
      ? {point:[cross.x,cross.y], x:bazaDXF.x, y:bazaDXF.y, scale:1}
      : {point:data.bounds.slice(2), x:0, y:0, scale:1};
    setDrawing(data);
    restoreDefaultBase();
    acceptImport(e.target, file, 'importCsv');
    status('Wczytano ' + D.name + ': ' + D.paths.length + ' elementów. Kliknij dowolną linię lub łuk.' + (D.warnings?.length ? ' ' + D.warnings.join('; ') + '.' : ''));
  } catch (err) {
    fileFailure($('fileError'), e.target.files[0], err);
  } finally {
    e.target.value = '';
  }
};

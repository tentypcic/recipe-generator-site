'use strict';

let D = {
  "paths": [],
  "slots": [],
  "name": "",
  "bounds": [0, 0, 1, 1]
};
const $ = id => document.getElementById(id),
  canvas = $('view'),
  ctx = canvas.getContext('2d');
let base = [D.bounds[2], D.bounds[3]],
  pickBase = false,
  hover = null,
  cam = {
    x: 0,
    y: 0,
    z: 1
  },
  down = null,
  moved = false,
  w = 1,
  h = 1;
const num = s => Number(String(s).trim().replace(',', '.')),
  fmt = n => (Math.abs(n) < .0005 ? 0 : n).toFixed(3);
let vertices = D.paths.flatMap(p => [p[0], p[p.length - 1]]),
  segments = D.paths.flatMap(p => p.slice(1).map((b, i) => [p[i], b]));
function blankLayouts() {
  return Array.from({
    length: 10
  }, () => ({
    points: [],
    welds: [],
    tacks: [],
    corrected: new Set(),
    slot: 1
  }));
}
let layouts = blankLayouts();
let active = 0,
  sheetMode = 'points';

let points = layouts[0].points,
  correctedSlots = layouts[0].corrected;

function cfg() {
  const x = num($('bx').value),
    y = num($('by').value),
    s = num($('scale').value);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(s) || s <= 0) throw Error('Wpisz poprawne X, Y i dodatnią skalę.');
  return {
    x,
    y,
    s
  };
}

const featureNames = {
  start: 'początek',
  end: 'koniec',
  mid: 'połowa długości',
  center: 'środek geometryczny',
  quadrant: 'punkt ćwiartkowy',
  vertex: 'narożnik'
};
let characteristic = [];

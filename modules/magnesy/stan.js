'use strict';

const $ = id => document.getElementById(id),
  key = (c, r) => c + ',' + r;
function emptySide() {
  return Array.from({length: 10}, () => ({c: 0, m: [0, 0, 0, 0]}));
}

function emptyLayout() {
  return {
    clamps: emptyClamps(),
    correctionOff: [],
    plateOff: [],
    slotPoints: {A: {}, B: {}},
    A: emptySide(),
    B: emptySide()
  };
}

function emptyRecipe() {
  return Array.from({length: 10}, emptyLayout);
}

let recipes = emptyRecipe(),
  points = new Map(),
  gridText = '',
  gridLabel = '',
  maxC = 100,
  maxR = 30,
  excluded = new Set();

const selectedBeam = () => recipes[+$('layout').value][$('side').value][+$('beam').value];

function integer(s, min, max) {
  if (!/^\d+$/.test(String(s)) || +s < min || +s > max) throw Error('Nieprawidłowy indeks: ' + s);
  return +s;
}

let comparing = false;
let outline = {
  paths: []
};
let outlinePending = false;

let editorMode = 'magnets',
  correctionSelection = null,
  beamSelection = null;

function assignedKeys(lay, side) {
  return new Set(lay[side].flatMap(b => b.c ? b.m.filter(Boolean).map(r => key(b.c, r)) : []));
}

function allAssigned(lay) {
  return new Set([...assignedKeys(lay, 'A'), ...assignedKeys(lay, 'B')]);
}
function disabledAssignments(layout, disabled) {
  const assigned = allAssigned(layout);
  const off = new Set((disabled || []).filter(k => assigned.has(k)));
  for (const k of assigned) if (excluded.has(k)) off.add(k);
  return off;
}

function effectiveCorrectionOff(layout) {
  return disabledAssignments(layout, layout.correctionOff);
}

function effectivePlateOff(layout) {
  return disabledAssignments(layout, layout.plateOff);
}

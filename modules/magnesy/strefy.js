'use strict';

const halfSplit = rows => Math.max(1, Math.floor(rows / 2));
let zones = {
  split: halfSplit(maxR)
};
function getSplit(z = zones) {
  if (Number.isInteger(z?.split)) return z.split;
  if (Number.isInteger(z?.A?.[1])) return z.A[1];
  return halfSplit(maxR);
}
const inZone = (side, r) => {
  const split = getSplit();
  return Number.isInteger(r) && (side === 'A' && r >= 1 && r <= split || side === 'B' && r > split && r <= maxR);
};
function zoneErrors(z, limit = maxR) {
  const split = getSplit(z),
    e = [];
  if (!Number.isInteger(split) || split < 1 || split >= limit) e.push('Podział strefy musi być między 1 a ' + (limit - 1) + '.');
  return e;
}
function syncZones() {
  $('zoneSplit').value = zones.split;
  $('zoneSplit').max = Math.max(1, maxR - 1);
  $('zoneInfo').textContent = 'A: 1–' + zones.split + ' · B: ' + (zones.split + 1) + '–' + maxR;
}
function zoneChangeErrors(split) {
  const issues = [];
  const belongs = (side, r) => side === 'A' ? r >= 1 && r <= split : r > split && r <= maxR;
  recipes.forEach((lay, u) => ['A', 'B'].forEach(side => {
    if (hasMagnetBeams(lay)) lay.clamps.forEach((c,i) => c.tool?.rows.forEach((r,j) => {
      if (r && stampNames[j][0] === side && !belongs(side,r))
        issues.push('U'+(u+1)+' · Belka '+(i+1)+' · '+stampNames[j]+' poza strefą '+side+'.');
    }));
    lay[side].forEach((b, i) => {
      const rows = b.m.filter(Boolean);
      if (!rows.length) return;
      const outside = rows.filter(r => !belongs(side, r));
      const prefix = 'Ułożenie ' + (u + 1) + ', ' + side + ', belka ' + (i + 1) + ': ';
      if (outside.length) issues.push(prefix + 'wiersze ' + outside.join(', ') + ' znalazłyby się poza stroną ' + side + '.');else if (points.size && !allocatedMagnets(b.m, side, b.c, split)) issues.push(prefix + 'nowa strefa nie pomieści czterech magnesów z wymaganym odstępem.');
    });
    for (const [n, p] of Object.entries(lay.slotPoints[side])) {
      if (!belongs(side, p.r)) issues.push('Ułożenie ' + (u + 1) + ', ' + side + ', szczelina S' + n + ': wiersz ' + p.r + ' znalazłby się poza stroną ' + side + '.');
    }
  }));
  return issues;
}
function applyZones(split) {
  const issues = zoneErrors({
    split
  });
  if (!issues.length) issues.push(...zoneChangeErrors(split));
  const feedback = $('zoneFeedback');
  feedback.hidden = false;
  if (issues.length) {
    syncZones();
    feedback.className = 'status bad';
    feedback.textContent = 'Nie zmieniono podziału. ' + issues.slice(0, 6).join('\n') + (issues.length > 6 ? '\n… Pozostałe konflikty: ' + (issues.length - 6) + '.' : '') + '\nUsuń lub zmień kolidujące przypisania w odpowiednich ułożeniach i spróbuj ponownie.';
    return false;
  }
  if (split !== zones.split) recordMagnets.reset();
  zones = {
    split
  };
  syncZones();
  render();
  feedback.className = 'status';
  feedback.textContent = 'Podział zastosowany: A 1–' + split + ', B ' + (split + 1) + '–' + maxR + '. Numeracja magnesów przeliczona.';
  return true;
}

$('applyZones').onclick = () => applyZones(Number($('zoneSplit').value));
$('halfZones').onclick = () => {
  if (maxR < 2) {
    const feedback = $('zoneFeedback');
    feedback.hidden = false;
    feedback.className = 'status bad';
    feedback.textContent = 'Podział na strefy A i B wymaga co najmniej dwóch wierszy matrycy.';
    return;
  }
  applyZones(halfSplit(maxR));
};

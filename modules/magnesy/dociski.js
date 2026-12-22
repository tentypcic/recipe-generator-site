'use strict';

function emptyClamps() {
  return Array.from({length: 5}, () => ({enabled: false, x: ''}));
}
function hasMagnetBeams(layout) {
  return ['A','B'].some(side => layout[side].some(b => b.c > 0));
}
function previousClampLayout(data, u) {
  for (let i = u - 1; i > 0; i--) if (hasMagnetBeams(data[i])) return i;
  return 0;
}
function hasClamps(layout) {
  if (!hasMagnetBeams(layout)) return false;
  return layout.clamps.some(c => c.enabled || c.x !== '' || hasTool(c));
}
function clampIssue(clamp) {
  if (!clamp.x) return clamp.enabled ? 'Wpisz pozycję X.' : '';
  try {
    parseNumber(clamp.x);
    if (/[.,]\d{7,}$/.test(clamp.x)) return 'Maksymalnie 6 miejsc po przecinku.';
  } catch {
    return 'Sprawdź pozycję X.';
  }
  return '';
}
// Fixed beam order: X decreases from beam 1 to 5. Leave room for skipped beams.
function clampLimits(data, u, i, inherited = false) {
  let min = -Infinity, max = Infinity, lower, upper;
  for (let k = u; k < data.length; k++) {
    if (!hasMagnetBeams(data[k])) continue;
    if (k !== u && (!inherited || data[k].clamps[i].overrides & ownPosition)) break;
    data[k].clamps.forEach((other, j) => {
      if (j === i || !other.x || clampIssue(other)) return;
      const limit = Number((parseNumber(other.x) + (j-i)*clampBeamWidthMM).toFixed(6));
      const source = 'U' + (k+1) + ', belka ' + (j+1);
      if (j > i && limit > min) { min = limit; lower = source; }
      if (j < i && limit < max) { max = limit; upper = source; }
    });
    if (!inherited) break;
  }
  return {min, max, lower, upper};
}
function missingPredecessor(row,i) {
  return row.findIndex((c,j) => j < i && (!c.x || clampIssue(c)));
}
function sequenceIssue(data,u,i,adding) {
  for (let k=u;k<data.length;k++) {
    if (!hasMagnetBeams(data[k])) continue;
    const row = data[k].clamps;
    if (k > u && (row[i].overrides & ownPosition)) break;
    if (adding) {
      const missing = missingPredecessor(row,i);
      if (missing >= 0) return 'U'+(k+1)+' · Najpierw ustaw X belki '+(missing+1)+'.';
    } else {
      const last = row.findLastIndex(c => c.x || c.enabled || hasTool(c));
      if (last > i) return 'U'+(k+1)+' · Najpierw usuń belkę '+(last+1)+'.';
    }
  }
  return '';
}
function positionIssue(data, u, i, value, inherited = false) {
  if (inherited) {
    const issue = sequenceIssue(data,u,i,!!value);
    if (issue) return issue;
  } else if (value) {
    const missing = missingPredecessor(data[u].clamps,i);
    if (missing >= 0) return 'Najpierw ustaw X belki '+(missing+1)+'.';
  }
  if (!value) return '';
  const issue = clampIssue({x:value});
  if (issue) return issue;
  const x = parseNumber(value);
  const {min, max, lower, upper} = clampLimits(data, u, i, inherited);
  if (x < min) return lower + ' · X musi wynosić co najmniej ' + csvReal(min) + ' mm.';
  if (x > max) return upper + ' · X może wynosić najwyżej ' + csvReal(max) + ' mm.';
  return '';
}
function beamIssue(data, u, i) {
  const c = data[u].clamps[i];
  return clampIssue(c) || positionIssue(data,u,i,c.x) || toolIssue(c);
}
function showClampWarning(message) {
  $('clampWarning').textContent = message;
}
function clampErrors(data) {
  const issues = [];
  data.forEach((layout, u) => hasMagnetBeams(layout) && layout.clamps.forEach((clamp, i) => {
    const issue = beamIssue(data,u,i);
    if (issue) issues.push('U' + (u+1) + ' · Docisk ' + (i+1) + ' · ' + issue);
  }));
  return issues;
}
// Only overridden fields stop propagation. Keep concrete values for CSV and older readers.
const ownPosition = 1, ownPressure = 2;
function syncClamps(data, importing = false) {
  for (let u = 1; u < data.length; u++) {
    // Older projects could store cylinder positions together with a stamp.
    for (const c of data[u].clamps) if (c.tool?.stamp) c.tool.rows.fill(0);
    if (!hasMagnetBeams(data[u])) {
      // Keep manually edited fields in JSON, but drop stale inherited snapshots.
      if (u > 1) data[u].clamps.forEach(c => {
        if (!(c.overrides & ownPosition)) c.x = '';
        if (!(c.overrides & ownPressure)) c.enabled = false;
        if (!c.tool?.mask) delete c.tool;
        else inheritTool(c, {}, false);
      });
      continue;
    }
    if (u === 1) continue;
    const source = previousClampLayout(data, u);
    data[u].clamps.forEach((c, i) => {
      const prev = data[source].clamps[i];
      if (importing) {
        // CSV and older JSON contain snapshots. Never change their stored values.
        const differences = (c.x !== prev.x ? ownPosition : 0) |
          (c.enabled !== prev.enabled ? ownPressure : 0);
        if (differences) c.overrides = (c.overrides || 0) | differences;
      }
      inheritTool(c, prev, importing);
      if (!(c.overrides & ownPosition)) c.x = prev.x;
      if (!(c.overrides & ownPressure)) c.enabled = prev.enabled;
    });
  }
}
function restoreClamps(data, saved) {
  if (saved === undefined) return;
  if (!Array.isArray(saved) || saved.length !== 10) throw Error('Nieprawidłowa liczba ułożeń docisków.');
  saved.forEach((row, u) => {
    if (!Array.isArray(row) || row.length !== 5) throw Error('Wymagane 5 belek dociskowych.');
    data[u].clamps = row.map(c => {
      if (!c || typeof c.enabled !== 'boolean' || typeof c.x !== 'string' || c.x.length > 32 ||
          (!u && (c.enabled || c.x))) throw Error('Nieprawidłowe dane docisków w U' + (u+1) + '.');
      const copy = {enabled: c.enabled, x: c.x};
      if (c.overrides !== undefined) {
        if (u < 2 || ![1, 2, 3].includes(c.overrides)) throw Error('Błędne ustawienia dziedziczenia docisków.');
        copy.overrides = c.overrides;
      }
      if (c.tool !== undefined) {
        if (!u || !validTool(c.tool)) throw Error('Błędne dane siłowników.');
        copy.tool = {stamp:c.tool.stamp, rows:c.tool.rows.slice(), mask:c.tool.mask};
      }
      return copy;
    });
  });
  syncClamps(data, true);
}
function renderClamps(u) {
  showClampWarning('');
  const controls = $('clampControls');
  if (!controls.children.length) {
    for (let i = 0; i < 5; i++) {
      const card = document.createElement('div');
      card.className = 'clamp-card';
      card.innerHTML = `<button class="clamp-edit" type="button" id="editBeam${i+1}">${i+1}</button>
        <label><input id="clampX${i+1}" inputmode="decimal" maxlength="32"
          aria-label="Pozycja X belki ${i+1} w mm" aria-describedby="clampError${i+1}" placeholder="Brak"></label>
        <button type="button" class="clamp-toggle" id="clampToggle${i+1}" aria-label="Docisk belki ${i+1}"></button>
        <span class="clamp-source"></span>
        <button type="button" class="clamp-reset" id="clampReset${i+1}">Przejmij z poprzedniego</button>
        <small id="clampError${i+1}"></small>`;
      controls.append(card);
      const input = card.querySelector('input'), toggle = card.querySelector('#clampToggle'+(i+1));
      function selectBeam() {
        stampBeam = i;
        picking = null;
        renderClamps(Number($('layout').value));
        renderComparison();
      }
      card.querySelector('.clamp-edit').onclick = selectBeam;
      input.onfocus = selectBeam;
      const reset = card.querySelector('.clamp-reset');
      function change() {
        const index = Number($('layout').value);
        if (!index) return;
        stampBeam = i;
        picking = null;
        const clamp = recipes[index].clamps[i];
        if (this === input || this === reset) {
          const candidate = this === input ? input.value.trim() :
            recipes[previousClampLayout(recipes,index)].clamps[i].x;
          const error = positionIssue(recipes,index,i,candidate,true);
          if (error) {
            input.value = clamp.x;
            renderClamps(index);
            renderComparison();
            showClampWarning('Belka '+(i+1)+' · Nie zmieniono X. '+error);
            return;
          }
        }
        if (this === reset) delete clamp.overrides;
        else {
          if (this === input) clamp.x = input.value.trim();
          else clamp.enabled = !clamp.enabled;
          if (index >= 2) clamp.overrides = (clamp.overrides || 0) | (this === input ? ownPosition : ownPressure);
        }
        syncClamps(recipes);
        renderClamps(index);
        renderBase();
      }
      // Keep partial numbers out of the recipe and history until Enter or blur.
      input.oninput = () => {
        const error = positionIssue(recipes,stampLayout,i,input.value.trim(),true);
        input.setAttribute('aria-invalid', String(!!error));
        card.querySelector('small').textContent = error;
      };
      input.onkeydown = event => {
        if (event.key === 'Escape') {
          input.value = recipes[stampLayout].clamps[i].x;
          renderClamps(stampLayout);
        }
        if (event.key === 'Enter' || event.key === 'Escape') input.blur();
      };
      input.onchange = reset.onclick = toggle.onclick = change;
    }
  }
  const source = previousClampLayout(recipes,u);
  const row = recipes[u].clamps;
  const firstFree = row.findIndex(c => !c.x || clampIssue(c));
  if (firstFree >= 0 && stampBeam > firstFree && !row[stampBeam].x && !row[stampBeam].enabled && !hasTool(row[stampBeam])) {
    stampBeam = firstFree;
    picking = null;
  }
  $('clampSummary').textContent = 'U' + (u+1) + ' · ' + (u ? row.filter(c => c.enabled).length + ' z 5' : 'Bez docisku');
  $('clampHelp').textContent = u ? 'Ustawiaj X kolejno od belki 1. Usuwaj od ostatniej.' :
    'U1 nie korzysta z docisków. Aby dodać kolejne ułożenie, ustaw w nim belki w zakładce „Rozmieszczenie”.';
  row.forEach((clamp, i) => {
    const card = controls.children[i], input = card.querySelector('input'), toggle = $('clampToggle'+(i+1));
    const edit = card.querySelector('.clamp-edit');
    edit.setAttribute('aria-label','Wybierz belkę '+(i+1));
    const locked = firstFree >= 0 && i > firstFree && !clamp.x && !clamp.enabled && !hasTool(clamp);
    edit.disabled = !u || locked;
    card.title = locked ? 'Najpierw ustaw X belki '+(firstFree+1)+'.' : '';
    edit.setAttribute('aria-pressed',String(!!u && stampBeam === i));
    if (input.value.trim() !== clamp.x) input.value = clamp.x;
    input.disabled = toggle.disabled = edit.disabled;
    toggle.textContent = clamp.enabled ? 'Tak' : 'Nie';
    toggle.setAttribute('aria-pressed', String(clamp.enabled));
    const reset = card.querySelector('.clamp-reset');
    reset.hidden = !clamp.overrides || stampBeam !== i;
    reset.textContent = source ? 'Przejmij z U' + (source+1) : 'Wyczyść X i docisk';
    card.querySelector('.clamp-source').textContent = !source || stampBeam !== i ? '' :
      'X ' + (clamp.overrides & ownPosition ? 'własne' : 'z U' + (source+1)) +
      ' · Docisk ' + (clamp.overrides & ownPressure ? 'własny' : 'z U' + (source+1));
    for (const [control, flag] of [[input, ownPosition], [toggle, ownPressure]]) {
      const inherited = source && !(clamp.overrides & flag);
      control.dataset.inherited = String(Boolean(inherited));
      control.title = locked ? card.title : inherited ? 'Przejęto z U' + (source + 1) : 'Ustawienie tego ułożenia';
    }
    const issue = beamIssue(recipes,u,i);
    input.setAttribute('aria-invalid', String(Boolean(issue)));
    card.querySelector('small').textContent = issue;
  });
  renderTool(u);
  const errors = clampErrors(recipes);
  $('clampStorage').textContent = errors[0] || (recipes.some(l => hasMagnetBeams(l) && l.clamps.some(hasTool)) ?
    'Magnesy CSV · 34 kolumny ze stemplem i wierszami siłowników. Sprawdź zgodność z HMI.' : recipes.some(hasClamps) ?
    'Magnesy CSV · 25 kolumn. Dociski zajmują trzy ostatnie kolumny w wierszach A1–A5 ułożeń 2–10. Przed importem sprawdź zgodność z HMI.' :
    'Magnesy CSV · 22 kolumny. Po ustawieniu docisków eksport będzie zawierał 25 kolumn.');
}

window.addEventListener('wj-locate-clamp', () => {
  for (const [u, layout] of recipes.entries()) {
    if (!hasMagnetBeams(layout)) continue;
    const i = layout.clamps.findIndex((c,i) => beamIssue(recipes,u,i));
    if (i < 0) continue;
    $('layout').value = u;
    stampBeam = i;
    setEditorMode('clamps');
    return;
  }
});

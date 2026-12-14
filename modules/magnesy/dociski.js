'use strict';

function emptyClamps() {
  return Array.from({length: 5}, () => ({enabled: false, x: ''}));
}
function hasClamps(layout) {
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
function clampErrors(data) {
  const issues = [];
  data.forEach((layout, u) => layout.clamps.forEach((clamp, i) => {
    const issue = clampIssue(clamp) || toolIssue(clamp);
    if (issue) issues.push('U' + (u+1) + ' · Docisk ' + (i+1) + ' · ' + issue);
  }));
  return issues;
}
// Only overridden fields stop propagation. Keep concrete values for CSV and older readers.
const ownPosition = 1, ownPressure = 2;
function syncClamps(data, importing = false) {
  for (let u = 2; u < data.length; u++) {
    data[u].clamps.forEach((c, i) => {
      const prev = data[u-1].clamps[i];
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
  const controls = $('clampControls');
  if (!controls.children.length) {
    for (let i = 0; i < 5; i++) {
      const card = document.createElement('div');
      card.className = 'clamp-card';
      card.innerHTML = `<button class="clamp-edit" type="button" id="editBeam${i+1}">Belka ${i+1} · Siłowniki</button>
        <label>Pozycja X [mm]<input id="clampX${i+1}" inputmode="decimal" maxlength="32"
          aria-label="Pozycja X belki ${i+1} w mm" aria-describedby="clampError${i+1}" placeholder="—"></label>
        <button type="button" id="clampToggle${i+1}" aria-label="Docisk belki ${i+1}"></button>
        <span class="clamp-source"></span>
        <button type="button" class="clamp-reset" id="clampReset${i+1}">Przejmij z poprzedniego</button>
        <small id="clampError${i+1}"></small>`;
      controls.append(card);
      const input = card.querySelector('input'), toggle = card.querySelector('#clampToggle'+(i+1));
      function selectBeam() {
        stampBeam = i;
        picking = null;
        renderClamps(Number($('layout').value));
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
      input.oninput = reset.onclick = toggle.onclick = change;
    }
  }
  const row = recipes[u].clamps;
  $('clampSummary').textContent = 'U' + (u+1) + ' · ' + (u ? 'Wybrano ' + row.filter(c => c.enabled).length + ' z 5' : 'Bez docisku');
  $('clampHelp').textContent = u ? 'Kolejne ułożenia przejmują X i stan docisku. Zmiana każdego pola obowiązuje od tego ułożenia do następnej ręcznej zmiany tego pola.' :
    'Pierwsze ułożenie nie korzysta z docisków. Wybierz ułożenie od 2 do 10.';
  row.forEach((clamp, i) => {
    const card = controls.children[i], input = card.querySelector('input'), toggle = $('clampToggle'+(i+1));
    const edit = card.querySelector('.clamp-edit');
    edit.disabled = !u;
    edit.setAttribute('aria-pressed',String(!!u && stampBeam === i));
    if (input.value.trim() !== clamp.x) input.value = clamp.x;
    input.disabled = toggle.disabled = u === 0;
    toggle.textContent = clamp.enabled ? 'Docisk włączony' : 'Docisk wyłączony';
    toggle.setAttribute('aria-pressed', String(clamp.enabled));
    const reset = card.querySelector('.clamp-reset');
    reset.hidden = !clamp.overrides;
    reset.textContent = 'Przejmij oba z U' + u;
    card.querySelector('.clamp-source').textContent = u < 2 ? '' :
      'X ' + (clamp.overrides & ownPosition ? 'własne' : 'z U' + u) +
      ' · Docisk ' + (clamp.overrides & ownPressure ? 'własny' : 'z U' + u);
    const issue = clampIssue(clamp) || toolIssue(clamp);
    input.setAttribute('aria-invalid', String(Boolean(issue)));
    card.querySelector('small').textContent = issue;
  });
  renderTool(u);
  const errors = clampErrors(recipes);
  $('clampStorage').textContent = errors[0] || (recipes.some(l => l.clamps.some(hasTool)) ?
    'Magnesy CSV · 34 kolumny ze stemplem i wierszami siłowników. Sprawdź zgodność z HMI.' : recipes.some(hasClamps) ?
    'Magnesy CSV · 25 kolumn. Dociski zajmują trzy ostatnie kolumny w wierszach A1–A5 ułożeń 2–10. Przed importem sprawdź zgodność z HMI.' :
    'Magnesy CSV · 22 kolumny. Po ustawieniu docisków eksport będzie zawierał 25 kolumn.');
}

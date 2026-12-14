'use strict';

function emptyClamps() {
  return Array.from({length: 5}, () => ({enabled: false, x: ''}));
}
function hasClamps(layout) {
  return layout.clamps.some(c => c.enabled || c.x !== '');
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
    const issue = clampIssue(clamp);
    if (issue) issues.push('U' + (u+1) + ' · Docisk ' + (i+1) + ' · ' + issue);
  }));
  return issues;
}
function restoreClamps(data, saved) {
  if (saved === undefined) return;
  if (!Array.isArray(saved) || saved.length !== 10) throw Error('Nieprawidłowa liczba ułożeń docisków.');
  saved.forEach((row, u) => {
    if (!Array.isArray(row) || row.length !== 5) throw Error('Wymagane 5 belek dociskowych.');
    data[u].clamps = row.map(c => {
      if (!c || typeof c.enabled !== 'boolean' || typeof c.x !== 'string' || c.x.length > 32 ||
          (!u && (c.enabled || c.x))) throw Error('Nieprawidłowe dane docisków w U' + (u+1) + '.');
      return {enabled: c.enabled, x: c.x};
    });
  });
}
function renderClamps(u) {
  const controls = $('clampControls');
  if (!controls.children.length) {
    for (let i = 0; i < 5; i++) {
      const card = document.createElement('div');
      card.className = 'clamp-card';
      card.innerHTML = `<strong>Belka ${i+1}</strong>
        <label>Pozycja X [mm]<input id="clampX${i+1}" inputmode="decimal" maxlength="32"
          aria-label="Pozycja X belki ${i+1} w mm" aria-describedby="clampError${i+1}" placeholder="—"></label>
        <button type="button" id="clampToggle${i+1}" aria-label="Docisk belki ${i+1}"></button>
        <small id="clampError${i+1}"></small>`;
      controls.append(card);
      const input = card.querySelector('input'), toggle = card.querySelector('button');
      function change() {
        const index = Number($('layout').value);
        if (!index) return;
        const clamp = recipes[index].clamps[i];
        if (this === input) clamp.x = input.value.trim();
        else clamp.enabled = !clamp.enabled;
        renderClamps(index);
        renderBase();
      }
      input.oninput = toggle.onclick = change;
    }
  }
  const row = recipes[u].clamps;
  $('clampSummary').textContent = 'U' + (u+1) + ' · ' + (u ? 'Wybrano ' + row.filter(c => c.enabled).length + ' z 5' : 'Bez docisku');
  $('clampHelp').textContent = u ? 'Ustaw pozycje X i wybierz belki dociskające poszycie dla ułożenia ' + (u+1) + '. Wyłączenie docisku zachowuje wpisaną pozycję.' :
    'Pierwsze ułożenie nie korzysta z docisków. Wybierz ułożenie od 2 do 10.';
  row.forEach((clamp, i) => {
    const card = controls.children[i], input = card.querySelector('input'), toggle = card.querySelector('button');
    if (input.value.trim() !== clamp.x) input.value = clamp.x;
    input.disabled = toggle.disabled = u === 0;
    toggle.textContent = clamp.enabled ? 'Docisk włączony' : 'Docisk wyłączony';
    toggle.setAttribute('aria-pressed', String(clamp.enabled));
    const issue = clampIssue(clamp);
    input.setAttribute('aria-invalid', String(Boolean(issue)));
    card.querySelector('small').textContent = issue;
  });
  const errors = clampErrors(recipes);
  $('clampStorage').textContent = errors[0] || (recipes.some(hasClamps) ?
    'Magnesy CSV · 25 kolumn. Dociski zajmują trzy ostatnie kolumny w wierszach A1–A5 ułożeń 2–10. Przed importem sprawdź zgodność z HMI.' :
    'Magnesy CSV · 22 kolumny. Po ustawieniu docisków eksport będzie zawierał 25 kolumn.');
}

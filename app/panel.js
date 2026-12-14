'use strict';

const $ = id => document.getElementById(id);
// Refresh embedded pages with the version of the parent script.
const frameVersion = new URL(document.currentScript.src).search;
const pages = {
  przyrzad: ['Przyrząd', 'Geometria matrycy, współrzędne i wykluczenia'],
  piny: ['Piny', 'Rozmieszczenie pinów i konfiguracja punktu bazowego'],
  poszycie: ['Poszycie', 'Korekcje, spoiny i szczepy robotów'],
  magnesy: ['Magnesy', 'Ułożenia magnesów, korekcje, blaszki i dociski górne']
};
let frames = {},
  busy = false;
const current = () => Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'instrukcja';
function notify(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}
function types(frame) {
  frame.contentWindow.postMessage({
    type: 'wj-types-state',
    trainType: $('train').value,
    skinType: $('skin').value
  }, '*');
}
function create(key) {
  const f = document.createElement('iframe');
  f.name = 'wj-generator-' + key;
  f.title = pages[key][0];
  f.hidden = true;
  f.ready = new Promise((resolve, reject) => {
    f.onload = () => {
      try {
        f.contentWindow.addEventListener('wj-project-change', () => {
          if (frames[key] === f) {
            markDraft(key);
            if (!$('guide').hidden) updateSummary(key);
            if (key === 'przyrzad') shareFixture();
          }
        });
      } catch { /* Local files can have separate origins. */ }
      resolve();
    };
    f.onerror = () => reject(Error('Brakuje pliku ' + key + '.html.'));
  });
  f.src = key + '.html' + frameVersion;
  $('workspace').append(f);
  return f;
}
let fixtureRequest = 0;
async function shareFixture() {
  const fixture = frames.przyrzad,
    magnets = frames.magnesy,
    request = ++fixtureRequest;
  if (!fixture || !magnets) return;
  try {
    const data = await exchange(fixture, 'fixture');
    if (request === fixtureRequest && magnets === frames.magnesy && fixture === frames.przyrzad) await exchange(magnets, 'applyFixture', data);
  } catch (err) {
    if (current() === 'magnesy') notify(err.message);
  }
}
const prompts = Object.fromEntries(Object.keys(pages).map(key => [key, $('summary-' + key).textContent]));
async function updateSummary(key) {
  const frame = frames[key];
  const label = $('summary-' + key);
  let value = '';
  try {
    if (frame) value = await exchange(frame, 'summary');
  } catch {
    value = 'Błąd odczytu';
  }
  if (frame === frames[key]) label.textContent = value || prompts[key];
}
function show() {
  const k = current();
  const maximized = $('workspace').dataset.preview;
  if (maximized && maximized !== k) {
    delete $('workspace').dataset.preview;
    frames[maximized]?.contentWindow.postMessage({
      type: 'wj-close-preview'
    }, '*');
  }
  $('guide').hidden = k !== 'instrukcja';
  if (!$('guide').hidden) Object.keys(pages).forEach(updateSummary);
  for (const a of document.querySelectorAll('nav a')) if (a.hash === '#' + k) a.setAttribute('aria-current', 'page');else a.removeAttribute('aria-current');
  $('title').textContent = pages[k]?.[0] || 'Generator Receptur';
  $('subtitle').textContent = pages[k]?.[1] || 'Przygotowanie i zarządzanie recepturami produkcyjnymi';
  if (pages[k] && !frames[k]) frames[k] = create(k);
  for (const [key, f] of Object.entries(frames)) f.hidden = key !== k;
  if (frames.magnesy) {
    frames.przyrzad ??= create('przyrzad');
    shareFixture();
  }
  if (pages[k]) {
    const f = frames[k];
    f.ready.then(() => {
      types(f);
      if (['przyrzad', 'poszycie', 'magnesy'].includes(k)) f.contentWindow.postMessage({
        type: 'wj-resume'
      }, '*');
    });
  }
}

for (const id of ['train', 'skin']) $(id).oninput = () => Object.values(frames).forEach(types);
window.addEventListener('message', e => {
  const source = Object.keys(frames).find(k => frames[k].contentWindow === e.source);
  if (!source) return;
  if (source === 'magnesy' && current() === source && e.data?.type === 'wj-open-fixture') {
    location.hash = 'przyrzad';
    return;
  }
  if (e.data?.type === 'wj-save-project' && source === current()) saveShortcut();
  if (e.data?.type === 'wj-max-preview' && source === current()) {
    if (e.data.open) $('workspace').dataset.preview = source;else delete $('workspace').dataset.preview;
    return;
  }
  if (e.data?.type === 'wj-types-ready') types(frames[source]);
  if (source === 'przyrzad' && e.data?.type === 'wj-fixture-loaded') shareFixture();
  if (source === 'poszycie' && e.data?.type === 'wj-ask-magnets' && e.ports[0]) {
    const port = e.ports[0],
      f = frames.magnesy;
    if (f) f.ready.then(() => f.contentWindow.postMessage({
      type: 'wj-read-magnets'
    }, '*', [port]));else {
      port.postMessage([]);
      port.close();
    }
    return;
  }
  if (source !== 'magnesy' || !e.ports[0]) return;
  const pin = e.data?.type === 'wj-ask-pins';
  if (!pin && e.data?.type !== 'wj-ask-outline') return;
  const f = frames[pin ? 'piny' : 'poszycie'],
    port = e.ports[0];
  if (f) f.ready.then(() => f.contentWindow.postMessage({
    type: pin ? 'wj-read-pins' : 'wj-read-outline'
  }, '*', [port]));else {
    port.postMessage(pin ? {
      pins: []
    } : {
      paths: []
    });
    port.close();
  }
});

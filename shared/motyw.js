'use strict';

(() => {
  const key = 'wj.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const valid = value => value === 'dark' || value === 'light';
  let preference = 'system';

  function apply(theme) {
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    window.dispatchEvent(new Event('wj-theme-change'));
  }

  function send(frame) {
    frame.postMessage({type: 'wj-theme', theme: root.dataset.theme}, '*');
  }

  function refresh() {
    const select = document.getElementById('theme');
    if (select) select.value = preference;
    apply(preference === 'system' ? (system.matches ? 'dark' : 'light') : preference);
    document.querySelectorAll('iframe').forEach(frame => send(frame.contentWindow));
  }

  function readPreference() {
    try {
      const value = localStorage.getItem(key);
      preference = valid(value) ? value : 'system';
    } catch { /* Storage is optional in private windows and local files. */ }
    refresh();
  }

  if (parent !== window && window.name.startsWith('wj-generator-')) {
    // The parent owns the preference, including when local files have separate origins.
    try { apply(parent.document.documentElement.dataset.theme); }
    catch { readPreference(); }
    window.addEventListener('message', ({source, data}) => {
      if (source === parent && data?.type === 'wj-theme' && valid(data.theme)) apply(data.theme);
    });
    parent.postMessage({type: 'wj-theme-ready'}, '*');
    return;
  }

  readPreference();
  system.addEventListener('change', () => {
    if (preference === 'system') refresh();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) readPreference();
  });
  window.addEventListener('message', ({source, data}) => {
    if (data?.type === 'wj-theme-ready' &&
        Array.from(document.querySelectorAll('iframe')).some(frame => frame.contentWindow === source)) send(source);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('theme');
    if (!select) return;
    select.value = preference;
    select.addEventListener('change', () => {
      preference = select.value;
      try {
        if (preference === 'system') localStorage.removeItem(key);
        else localStorage.setItem(key, preference);
      } catch { /* Keep the choice for this session. */ }
      refresh();
    });
  });
})();

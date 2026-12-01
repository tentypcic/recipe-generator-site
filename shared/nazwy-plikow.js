const generatorNaming = (() => {
  const train = document.getElementById('trainType');
  const skin = document.getElementById('skinType');
  const output = document.querySelector('[data-output-name]');
  const suffix = document.body.dataset.module;
  let manual = false;
  function parts() {
    return (suffix === 'przyrzad' ? [train.value] : [train.value, skin.value]).map(value => value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')).filter(Boolean);
  }
  function refresh() {
    const suggestion = [...parts(), suffix].join('-');
    output.placeholder = suggestion;
    if (!manual) output.value = suggestion;
  }
  output.addEventListener('input', () => {
    manual = Boolean(output.value.trim());
  });
  output.addEventListener('blur', () => {
    if (!manual) refresh();
  });
  refresh();
  return {
    snapshot: () => ({
      ...(suffix === 'poszycie' ? {version: 2} : {}),
      manual,
      value: output.value
    }),
    restore(s) {
      const saved = String(s.value ?? '');
      const prefix = parts().join('-');
      const legacyPrefix = suffix === 'poszycie' && !s.version && prefix && saved.trim() === prefix;
      manual = !!s.manual && !legacyPrefix;
      refresh();
      if (manual || suffix !== 'poszycie') output.value = saved;
    },
    refresh,
    imported(name) {
      if (!manual && !parts().length) output.value = name;
    },
    stem() {
      return (output.value.trim() || output.placeholder).replace(/\.(csv|json)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || suffix;
    }
  };
})();

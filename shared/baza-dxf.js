// Punkt odniesienia z dwóch prostopadłych linii w przestrzeni modelu.
const bazaDXF = {
  x: 12855.5,
  y: 1787,
  find(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    const horizontal = [],
      vertical = [];
    let section = '',
      type = '',
      entity = {};
    function finish() {
      if (section !== 'ENTITIES' || type !== 'LINE' || entity[67] === 1) return;
      const {
        10: x,
        20: y,
        11: endX,
        21: endY
      } = entity;
      const dx = Math.abs(x - endX),
        dy = Math.abs(y - endY);
      const center = {
        x: (x + endX) / 2,
        y: (y + endY) / 2
      };
      if (Math.abs(dx - 100) <= 0.01 && dy <= 0.01) horizontal.push(center);
      if (Math.abs(dy - 100) <= 0.01 && dx <= 0.01) vertical.push(center);
    }
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = Number(lines[i]),
        value = lines[i + 1].trim();
      if (code === 0) {
        finish();
        type = value;
        if (type === 'ENDSEC') section = '';
        entity = {};
      } else if (type === 'SECTION' && code === 2) section = value;else if (type === 'LINE') entity[code] = Number(value);
    }
    let result = null;
    for (const h of horizontal) for (const v of vertical) {
      if (Math.abs(h.x - v.x) > 0.01 || Math.abs(h.y - v.y) > 0.01) continue;
      if (result && Math.hypot(result.x - v.x, result.y - h.y) > 0.01) return null;
      result = {
        x: v.x,
        y: h.y
      };
    }
    return result;
  }
};

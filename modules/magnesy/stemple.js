'use strict';

const stampNames = ['A1','A2','A3','A4','B1','B2','B3','B4'];
let stampBeam = 0, picking = null, stampLayout = -1;
function blankTool() {
  return {stamp:false, rows:Array(8).fill(0), mask:0};
}
function validTool(t) {
  return t && typeof t.stamp === 'boolean' && Array.isArray(t.rows) && t.rows.length === 8 &&
    t.rows.every(r => Number.isInteger(r) && r >= 0 && r <= 30) &&
    Number.isInteger(t.mask) && t.mask >= 0 && t.mask <= 511;
}
function hasTool(c) {
  return c.tool && (c.tool.stamp || c.tool.rows.some(Boolean));
}
function inheritTool(c, prev, importing) {
  if (!c.tool && !prev.tool) return;
  const t = c.tool ??= blankTool(), p = prev.tool || blankTool();
  if (importing && t.stamp !== p.stamp) t.mask |= 256;
  if (!(t.mask & 256)) t.stamp = p.stamp;
  if (t.stamp) {
    t.rows.fill(0);
    return;
  }
  p.rows.forEach((r,i) => {
    if (importing && t.rows[i] !== r) t.mask |= 1 << i;
    if (!(t.mask & (1 << i))) t.rows[i] = r;
  });
}
function toolIssue(c) {
  if (!hasTool(c)) return '';
  if (!c.x) return 'Podaj X belki.';
  const rows = c.tool.rows;
  for (let i=0;i<8;i++) {
    const r = rows[i];
    if (!r) continue;
    if (!inZone(stampNames[i][0],r) || !points.has(key(1,r))) return stampNames[i] + ' poza strefą matrycy.';
    if (rows.indexOf(r) !== i) return 'Powtórzony wiersz ' + r + '.';
  }
  return '';
}
function pickCylinderPoint(p) {
  if (picking === null || !Number($('layout').value)) return;
  const input = $('clampX'+(stampBeam+1));
  input.value = csvReal(Number(p.x.toFixed(2)));
  picking = null;
  input.dispatchEvent(new Event('input',{bubbles:true}));
}
function renderTool(u) {
  const box = $('stampEditor');
  $('stampWorkspace').hidden = !u;
  if (stampLayout !== u) picking = null;
  stampLayout = u;
  if (!u) return;
  const c = recipes[u].clamps[stampBeam], t = c.tool || blankTool();
  if (!box.children.length) {
    box.innerHTML = '<h3></h3><button id="pickX" type="button"></button><button type="button" id="stampUse"></button><strong>Siłowniki · wiersz matrycy</strong><div class="stampRows"></div><button id="toolReset" type="button">Przejmij stempel i wiersze z poprzedniego ułożenia</button><small>Kliknięcie ustawia przybliżone X. Sprawdź wartość w polu belki. „Brak” oznacza brak przypisania. Linia przerywana oznacza wyłączony docisk.</small>';
    $('pickX').onclick = () => {
      picking = picking === null ? stampBeam : null;
      renderTool(stampLayout);
    };
    function change(i, value) {
      const beam = recipes[stampLayout].clamps[stampBeam];
      const tool = beam.tool ??= blankTool();
      if (i === -1) tool.mask = 0;
      else {
        if (i === 8) {
          tool.stamp = !tool.stamp;
          if (tool.stamp) {
            tool.rows.fill(0);
            if (stampLayout > 1) tool.mask |= 255;
          }
        }
        else tool.rows[i] = value;
        if (stampLayout > 1) tool.mask |= 1 << i;
      }
      syncClamps(recipes);
      renderClamps(stampLayout);
      renderBase();
    }
    $('stampUse').onclick = () => change(8);
    $('toolReset').onclick = () => change(-1);
    for (const side of ['A','B']) {
      const group = document.createElement('div');
      group.innerHTML = '<b>Strona '+side+'</b>';
      stampNames.forEach((name,i) => {
        if (name[0] !== side) return;
        const label = document.createElement('label');
        label.textContent = name;
        const select = document.createElement('select');
        select.id = 'cylinder'+name;
        select.onchange = () => change(i,Number(select.value));
        label.append(select);
        group.append(label);
      });
      box.querySelector('.stampRows').append(group);
    }
  }
  box.querySelector('h3').textContent = 'Belka '+(stampBeam+1)+' · U'+(u+1)+(c.x ? ' · X '+c.x+' mm' : '');
  $('pickX').textContent = picking === null ? 'Wskaż X na rysunku' : 'Kliknij na rysunku · Anuluj';
  $('pickX').setAttribute('aria-pressed',String(picking !== null));
  $('stampUse').textContent = 'Stempel · '+(t.stamp?'Tak':'Nie');
  $('stampUse').setAttribute('aria-pressed',String(t.stamp));
  box.querySelector('strong').textContent = t.stamp ? 'Stempel zastępuje siłowniki' : 'Siłowniki · wiersz matrycy';
  box.querySelector('.stampRows').style.opacity = t.stamp ? '0.5' : '';
  const source = previousClampLayout(recipes,u);
  $("toolReset").textContent = source ? "Przejmij stempel i wiersze z U"+(source+1) : "Wyczyść stempel i wiersze";
  $('toolReset').hidden = !t.mask || u < 2;
  stampNames.forEach((name,i) => {
    const select = $('cylinder'+name);
    select.disabled = t.stamp;
    const opts = [new Option('Brak','0')];
    for (let r=1;r<=maxR;r++) {
      if (inZone(name[0],r) && points.has(key(1,r))) opts.push(new Option(String(r),String(r)));
    }
    if (!opts.some(o => +o.value === t.rows[i])) opts.push(new Option(t.rows[i]+' !',String(t.rows[i])));
    select.replaceChildren(...opts);
    select.value = String(t.rows[i]);
  });
}
function drawCylinders(top,bottom,pitch) {
  const u = Number($('layout').value);
  if (!u || !hasMagnetBeams(recipes[u])) return;
  const g = svgNode('g', {'pointer-events':'none','data-clamps':u+1});
  recipes[u].clamps.forEach((c,i) => {
    if (!c.x || clampIssue(c)) return;
    const x = parseNumber(c.x), color = c.enabled ? '#394bc1' : '#64748b';
    const line = svgNode('rect',{x:x-pitch*.32,y:top-pitch*.42,width:pitch*.64,
      height:bottom-top+pitch*.84,fill:color,'fill-opacity':.11,stroke:color,
      'stroke-width':2,'vector-effect':'non-scaling-stroke','stroke-dasharray':c.enabled?'none':'6 4','data-beam':i+1});
    g.append(line);
    function label(name,y,dx) {
      const t = svgNode('text',{x:x+dx,y,'font-size':pitch*.6,'font-weight':700,
        'text-anchor':'middle',fill:color,stroke:'white','stroke-width':pitch*.1,'paint-order':'stroke'});
      t.textContent = name;
      g.append(t);
    }
    label('Belka '+(i+1),bottom+pitch,0);
    if (c.tool?.stamp) {
      const mid = bottom + pitch*1.72;
      const badge = svgNode('g', {'data-stamp-beam':i+1, transform:'translate('+x+' '+mid+')'});
      badge.append(svgNode('rect',{x:-pitch*1.45,y:-pitch*.31,width:pitch*2.9,height:pitch*.62,rx:pitch*.16,fill:color}));
      const text = svgNode('text',{'text-anchor':'middle',y:pitch*.16,'font-size':pitch*.45,'font-weight':700,fill:'white'});
      text.textContent = 'STEMPEL';
      badge.append(text);
      g.append(badge);
      return;
    }
    c.tool?.rows.forEach((s,j) => {
      if (!s || !points.has(key(1,s))) return;
      const y = -points.get(key(1,s))[1];
      g.append(svgNode('circle',{cx:x,cy:y,r:pitch*.28,fill:'white',
        stroke:color,'stroke-width':pitch*.08,'data-stamp':stampNames[j]}));
    });
  });
  svg.append(g);
}

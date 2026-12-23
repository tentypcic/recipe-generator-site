'use strict';

const clampBeamWidthMM = 280;
const clampContactWidthMM = 110;
// Preserve the eight original row indices in saved projects and CSV.
const stampNames = ['A1','A2','A3','A4','B1','B2','B3','B4','A5','B5'];
const stampBit = 1 << stampNames.length;
const cylinderMask = stampBit - 1;
const toolMask = stampBit | cylinderMask;
let stampBeam = 0, picking = null, stampLayout = -1;
function blankTool() {
  return {stamp:false, rows:Array(stampNames.length).fill(0), mask:0};
}
function restoreTool(t) {
  // Legacy bit 8 represented the stamp. Move it before assigning A5 to bit 8.
  if (Array.isArray(t?.rows) && t.rows.length === 8 &&
      Number.isInteger(t.mask) && t.mask >= 0 && t.mask <= 511) {
    t = {...t, rows:[...t.rows,0,0], mask:(t.mask & 255) | (t.mask & 256 ? stampBit : 0)};
  }
  if (!validTool(t)) throw Error('Błędne dane siłowników.');
  return {stamp:t.stamp, rows:t.rows.slice(), mask:t.mask};
}
function validTool(t) {
  return t && typeof t.stamp === 'boolean' && Array.isArray(t.rows) && t.rows.length === stampNames.length &&
    t.rows.every(r => Number.isInteger(r) && r >= 0 && r <= 30) &&
    Number.isInteger(t.mask) && t.mask >= 0 && t.mask <= toolMask;
}
function hasTool(c) {
  return c.tool && (c.tool.stamp || c.tool.rows.some(Boolean));
}
function inheritTool(c, prev, importing) {
  if (!c.tool && !prev.tool) return;
  const t = c.tool ??= blankTool(), p = prev.tool || blankTool();
  if (importing && t.stamp !== p.stamp) t.mask |= stampBit;
  if (!(t.mask & stampBit)) t.stamp = p.stamp;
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
  for (let i=0;i<stampNames.length;i++) {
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
  input.dispatchEvent(new Event('change',{bubbles:true}));
}
function updateBeamBar(u) {
  $('maxBeamBar').hidden = !u;
  if (!u) return;
  const buttons = $('maxBeams');
  if (!buttons.children.length) {
    for (let i=1;i<=5;i++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = i;
      button.setAttribute('aria-label','Belka '+i);
      button.onclick = () => $('editBeam'+i).click();
      buttons.append(button);
    }
    $('maxPickX').onclick = () => $('pickX').click();
    $('comparePlot').addEventListener('pointermove', e => {
      if (!view || !$('maxCursor').offsetWidth) return;
      const p = localPoint(e);
      $('maxXY').textContent = 'X '+p.x.toFixed(3).replace('.',',')+' · Y '+(-p.y).toFixed(3).replace('.',',')+' mm';
    });
    $('comparePlot').addEventListener('pointerleave', () => $('maxXY').textContent = 'Wskaż punkt');
  }
  recipes[u].clamps.forEach((c,i) => {
    buttons.children[i].disabled = $('editBeam'+(i+1)).disabled;
    buttons.children[i].setAttribute('aria-pressed',String(i===stampBeam));
    buttons.children[i].title = c.x ? 'X '+c.x+' mm' : 'Brak pozycji';
  });
  const x = recipes[u].clamps[stampBeam].x;
  $('maxBeamX').textContent = x ? 'X '+x+' mm' : 'Brak pozycji X';
  $('maxPickX').textContent = picking === null ? 'Wskaż X' : 'Anuluj';
  $('maxPickX').setAttribute('aria-pressed',String(picking !== null));
}
function occupiedRows(u, beam, slot) {
  const taken = new Set();
  for (let k=u;k<recipes.length;k++) {
    if (!hasMagnetBeams(recipes[k])) continue;
    const t = recipes[k].clamps[beam].tool;
    if (k > u && (t?.stamp || (t?.mask & (1 << slot)))) break;
    t?.rows.forEach((r,j) => { if (r && j !== slot) taken.add(r); });
  }
  return taken;
}
function duplicateRows(beam) {
  return recipes.map(layout => {
    const rows = layout.clamps[beam].tool?.rows || [];
    return rows.filter((r,i) => r && rows.indexOf(r) !== i);
  });
}
function renderTool(u) {
  const box = $('stampEditor');
  box.hidden = !u;
  if (stampLayout !== u) picking = null;
  stampLayout = u;
  updateBeamBar(u);
  if (!u) return;
  const c = recipes[u].clamps[stampBeam], t = c.tool || blankTool();
  if (!box.children.length) {
    box.innerHTML = '<h3></h3><div class="tool-actions"><button id="pickX" type="button"></button><button type="button" id="stampUse"></button></div><strong>Siłowniki · wiersz matrycy</strong><div class="stampRows"></div><button id="toolReset" type="button">Przejmij stempel i wiersze z poprzedniego ułożenia</button><button type="button" id="removeClamp">Usuń belkę</button>';
    $('removeClamp').onclick = async () => {
      const u = stampLayout, i = stampBeam;
      const issue = sequenceIssue(recipes,u,i,false);
      if (issue) return showClampWarning(issue);
      if (!u || !await askEditor('Usuń belkę ' + (i+1) + ' z U' + (u+1), 'Wyczyścisz pozycję X, docisk, stempel i pozycje siłowników. Zmiana obejmie też kolejne ułożenia dziedziczące te ustawienia.', 'Usuń belkę', {destructive:true})) return;
      picking = null;
      const cleared = {x:'', enabled:false};
      // An explicit empty setting must not inherit the previous beam again.
      if (u > 1) {
        cleared.overrides = ownPosition | ownPressure;
        cleared.tool = {...blankTool(), mask:toolMask};
      }
      recipes[u].clamps[i] = cleared;
      syncClamps(recipes);
      renderClamps(u);
      renderBase();
      window.dispatchEvent(new Event('wj-project-change'));
    };
    $('pickX').onclick = () => {
      picking = picking === null ? stampBeam : null;
      renderTool(stampLayout);
    };
    function change(i, value) {
      const before = recipes.map(l => structuredClone(l.clamps[stampBeam]));
      const duplicates = duplicateRows(stampBeam);
      const beam = recipes[stampLayout].clamps[stampBeam];
      const tool = beam.tool ??= blankTool();
      if (i === -1) tool.mask = 0;
      else {
        if (i === stampNames.length) {
          tool.stamp = !tool.stamp;
          if (tool.stamp) {
            tool.rows.fill(0);
            if (stampLayout > 1) tool.mask |= cylinderMask;
          }
        }
        else tool.rows[i] = value;
        if (stampLayout > 1) tool.mask |= 1 << i;
      }
      syncClamps(recipes);
      const conflict = duplicateRows(stampBeam).findIndex((rows,k) =>
        rows.length > duplicates[k].length || rows.some(r => !duplicates[k].includes(r)));
      if (conflict >= 0) {
        recipes.forEach((l,k) => l.clamps[stampBeam] = before[k]);
        renderClamps(stampLayout);
        showClampWarning('U'+(conflict+1)+' · Ten wiersz zajmuje już inny siłownik tej belki.');
        return;
      }
      renderClamps(stampLayout);
      renderBase();
    }
    $('stampUse').onclick = () => change(stampNames.length);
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
  box.querySelector('h3').textContent = 'Belka '+(stampBeam+1)+(c.x ? ' · X '+c.x+' mm' : '');
  $('removeClamp').hidden = !(c.x || c.enabled || hasTool(c));
  $('removeClamp').textContent = 'Usuń belkę ' + (stampBeam+1) + ' z U' + (u+1);
  for (const btn of [$('pickX'), $('maxPickX')]) {
    btn.disabled = !$('layerClamps').checked;
    btn.title = btn.disabled ? 'Zaznacz „Belki dociskowe”, aby wskazać X.' : '';
  }
  $('pickX').textContent = picking === null ? 'Wskaż X na rysunku' : 'Anuluj wybór X';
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
    const taken = occupiedRows(u,stampBeam,i);
    const opts = [new Option('Brak','0')];
    for (let r=1;r<=maxR;r++) {
      if (!inZone(name[0],r) || !points.has(key(1,r))) continue;
      const option = new Option(String(r),String(r));
      option.disabled = taken.has(r) && r !== t.rows[i];
      if (option.disabled) option.textContent += ' (zajęty)';
      opts.push(option);
    }
    if (!opts.some(o => +o.value === t.rows[i])) opts.push(new Option(t.rows[i]+' !',String(t.rows[i])));
    select.replaceChildren(...opts);
    select.value = String(t.rows[i]);
  });
}
function beamSlider(group, x, y, pitch, left, right, i) {
  const bounds = clampLimits(recipes,Number($('layout').value),i,true);
  const min = Math.max(bounds.min,Math.min(left,x));
  const max = Math.min(bounds.max,Math.max(right,x));
  if (x < min || x > max) return;
  const unit = Math.max(pitch, 20 / (svg.getScreenCTM()?.a || 1));
  const track = svgNode('line',{x1:min,x2:max,y1:y,y2:y,stroke:'#9baec5',
    'stroke-width':3,'vector-effect':'non-scaling-stroke','stroke-linecap':'round'});
  track.id = 'beamTrack';
  group.before(track);
  const handle = svgNode('g',{id:'beamSlider','data-home-y':y,'data-x':x,role:'slider',tabindex:0,
    'aria-label':'Pozycja X belki '+(i+1)+' w mm','aria-valuemin':min,'aria-valuemax':max,
    'aria-valuenow':x,'pointer-events':'all',transform:'translate('+x+' '+y+') scale('+unit+')'});
  handle.style.cursor = 'ew-resize';
  handle.append(svgNode('rect',{x:-1.1,y:-.7,width:2.2,height:1.4,fill:'transparent'}),
    svgNode('rect',{x:-.95,y:-.43,width:1.9,height:.86,rx:.43,fill:'#165b9e',stroke:'white','stroke-width':.06}),
    svgNode('path',{d:'M-.38 -.18 L-.6 0 L-.38 .18 M.38 -.18 L.6 0 L.38 .18 M0 -.18 V.18',
      stroke:'white',fill:'none','stroke-width':.09,'stroke-linecap':'round'}));
  const input = $('clampX'+(i+1));
  const limit = value => Math.max(min, Math.min(max, value));
  function commit(value) {
    input.value = csvReal(limit(Number(value.toFixed(2))));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  handle.onkeydown = e => {
    const step = e.shiftKey ? 10 : 1;
    const values = {ArrowLeft:x-step,ArrowRight:x+step,Home:min,End:max};
    if (!Object.hasOwn(values,e.key)) return;
    e.preventDefault();
    commit(values[e.key]);
    $('beamSlider')?.focus({preventScroll:true});
  };
  handle.onpointerdown = e => {
    e.stopPropagation();
    if (e.button !== 0 || !e.isPrimary || drag) return;
    e.preventDefault();
    const start = localPoint(e).x, original = input.value;
    let value = x;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = move => {
      if (move.pointerId !== e.pointerId) return;
      value = limit(x+localPoint(move).x-start);
      group.setAttribute('transform','translate('+(value-x)+' 0)');
      handle.setAttribute('aria-valuenow',value);
      input.value = csvReal(Number(value.toFixed(2)));
      $('maxBeamX').textContent = 'X '+input.value+' mm';
      $('stampEditor').querySelector('h3').textContent = 'Belka '+(i+1)+' · X '+input.value+' mm';
    };
    function finish(event) {
      if (event.pointerId !== e.pointerId) return;
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = null;
      if (event.type === 'pointerup' && value !== x) commit(value);
      else {
        input.value = original;
        group.removeAttribute('transform');
        handle.setAttribute('aria-valuenow',x);
        renderTool(stampLayout);
      }
    }
    handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish;
  };
  group.append(handle);
}
function drawCylinders(top,bottom,pitch,left,right) {
  const u = Number($('layout').value);
  if (!u || !hasMagnetBeams(recipes[u])) return;
  const layer = svgNode('g', {'pointer-events':'none','data-clamps':u+1});
  recipes[u].clamps.forEach((c,i) => {
    if (!c.x || clampIssue(c)) return;
    const g = svgNode('g',{});
    layer.append(g);
    if (editorMode === 'clamps' && stampBeam === i) {
      beamSlider(g,parseNumber(c.x),bottom+clampContactWidthMM/2+pitch*2.58,pitch,left,right,i);
    }
    const x = parseNumber(c.x);
    const selected = editorMode === 'clamps' && stampBeam === i;
    const color = !c.enabled ? '#576980' : selected ? '#005bd1' : '#205480';
    const endGap = pitch*.32;
    const extension = clampContactWidthMM/2 + endGap;
    const contactStroke = selected ? 3.5 : 3;
    const beam = {
      y:top-extension, height:bottom-top+2*extension, stroke:color,
      'vector-effect':'non-scaling-stroke',
      'stroke-dasharray':c.enabled ? 'none' : '5 4'
    };
    g.append(svgNode('rect',{
      ...beam, x:x-clampBeamWidthMM/2, width:clampBeamWidthMM,
      fill:'#2284f4', 'fill-opacity':!c.enabled ? .06 : selected ? .21 : .13,
      'stroke-width':selected ? 2 : 1.2, 'data-beam':i+1
    }));
    // Keep labels within the beam footprint even at minimum spacing.
    const unit = Math.min(pitch,clampBeamWidthMM/1.8);
    const tag = svgNode('g',{transform:'translate('+x+' '+(bottom+extension+pitch*.61)+')'});
    tag.append(svgNode('rect',{x:-unit*.75,y:-unit*.44,width:unit*1.5,height:unit*.88,
      rx:unit*.22,fill:selected ? '#005bd1' : c.enabled ? '#d9eafb' : '#e5eaf0'}));
    const number = svgNode('text',{'text-anchor':'middle',y:unit*.21,'font-size':unit*.59,
      'font-weight':700,fill:selected ? 'white' : color});
    number.textContent = 'B'+(i+1);
    tag.append(number);
    g.append(tag);
    if (c.tool?.stamp) {
      g.append(svgNode('rect',{
        ...beam, y:beam.y+endGap, height:beam.height-2*endGap,
        x:x-clampContactWidthMM/2, width:clampContactWidthMM,
        fill:color,'fill-opacity':c.enabled ? .15 : .04,'stroke-width':contactStroke,'data-stamp-contact':i+1
      }));
      const text = svgNode('text',{x,y:bottom+extension+pitch*1.49,'text-anchor':'middle',
        'font-size':unit*.36,'font-weight':700,fill:color,'data-stamp-beam':i+1});
      text.textContent = 'STEMPEL';
      g.append(text);
      return;
    }
    c.tool?.rows.forEach((s,j) => {
      if (!s || !points.has(key(1,s))) return;
      const y = -points.get(key(1,s))[1];
      g.append(svgNode('circle',{cx:x,cy:y,r:clampContactWidthMM/2,
        fill:'none', stroke:color,'vector-effect':'non-scaling-stroke',
        'stroke-width':contactStroke, 'data-stamp':stampNames[j]
      }));
    });
  });
  svg.append(layer);
  positionSlider();
}

// Keep the grip usable when zooming crops the bottom of the fixture.
function positionSlider() {
  const grip = $('beamSlider'), track = $('beamTrack');
  if (!grip || !track || !view || !svg.clientHeight) return;
  const scale = svg.getScreenCTM()?.a;
  if (!scale) return;
  const bottom = view[1] + view[3]/2 + (svg.clientHeight/2 - 18)/scale;
  const y = Math.min(Number(grip.dataset.homeY),bottom);
  grip.setAttribute('transform','translate('+grip.dataset.x+' '+y+') scale('+(22/scale)+')');
  track.setAttribute('y1',y);
  track.setAttribute('y2',y);
}

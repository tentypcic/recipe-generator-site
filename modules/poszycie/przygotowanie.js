// Walk directed DXF edges around each bounded face. Endpoints share a vertex
// at floating-point precision; disconnected gaps are left open.
function sheetFaces(paths) {
  const vertices = new Map(), edges = new Set();
  function vertex(p) {
    const key = p.map(n => n.toFixed(7)).join(',');
    if (!vertices.has(key)) vertices.set(key, {p, key, links: []});
    return vertices.get(key);
  }
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = vertex(path[i-1]), b = vertex(path[i]);
      const key = [a.key,b.key].sort().join('/');
      if (a === b || edges.has(key)) continue;
      edges.add(key);
      a.links.push(b);
      b.links.push(a);
    }
  }
  const visited = new Set(), faces = [];
  for (const a of vertices.values()) {
    const angle = b => Math.atan2(b.p[1]-a.p[1], b.p[0]-a.p[0]);
    a.links.sort((b,c) => angle(b)-angle(c));
  }
  for (const start of vertices.values()) for (const next of start.links) {
    let a = start, b = next;
    const points = [];
    while (!visited.has(a.key+'/'+b.key)) {
      visited.add(a.key+'/'+b.key);
      points.push(a.p);
      const links = b.links;
      const c = links[(links.indexOf(a)+links.length-1)%links.length];
      a = b;
      b = c;
    }
    const area = points.reduce((sum,p,i) => {
      const q = points[(i+1)%points.length];
      return sum+p[0]*q[1]-p[1]*q[0];
    },0)/2;
    if (area > 1e-8) faces.push({points,area});
  }
  return faces;
}
// Split DXF strokes at crossings and T-junctions before tracing fill boundaries.
function splitPrepStrokes(paths) {
  const edges = [];
  for (const path of paths) for (let i=1;i<path.length;i++) {
    const [x,y] = path[i-1], [u,v] = path[i];
    if (x===u && y===v) continue;
    edges.push({x,y,dx:u-x,dy:v-y,minX:Math.min(x,u),maxX:Math.max(x,u),
      minY:Math.min(y,v),maxY:Math.max(y,v),cuts:new Set([0,1])});
  }
  function cut(edge,t) {
    if (t>0 && t<1) edge.cuts.add(t);
  }
  function project(edge,x,y) {
    return Math.abs(edge.dx)>Math.abs(edge.dy) ? (x-edge.x)/edge.dx : (y-edge.y)/edge.dy;
  }
  const sorted = edges.slice().sort((a,b)=>a.minX-b.minX);
  for (let i=0;i<sorted.length;i++) {
    const a=sorted[i];
    for (let j=i+1;j<sorted.length && sorted[j].minX<=a.maxX;j++) {
      const b=sorted[j];
      if (b.maxY<a.minY || b.minY>a.maxY) continue;
      const x=b.x-a.x, y=b.y-a.y, det=a.dx*b.dy-a.dy*b.dx;
      if (det===0) {
        if (x*a.dy-y*a.dx!==0) continue;
        cut(a,project(a,b.x,b.y)); cut(a,project(a,b.x+b.dx,b.y+b.dy));
        cut(b,project(b,a.x,a.y)); cut(b,project(b,a.x+a.dx,a.y+a.dy));
      } else {
        const t=(x*b.dy-y*b.dx)/det, u=(x*a.dy-y*a.dx)/det;
        if (t>=0 && t<=1 && u>=0 && u<=1) { cut(a,t); cut(b,u); }
      }
    }
  }
  return edges.map(e=>Array.from(e.cuts).sort((a,b)=>a-b).map(t=>[e.x+t*e.dx,e.y+t*e.dy]));
}
let prepFaces = [], prepIndex = -1;
const prepKeys = {Kind:'',Part:'',Material:'',Thickness:'',Z:'0',Color:'#4b92ba'};
function closePreparation() {
  $('prepPanel').hidden = true;
  document.querySelector('.wj-weld').classList.remove('preparing');
}
function prepRecord(i) { return D.preparation?.[i] || {}; }
let addingPart = false;
function selectPart(index) {
  addingPart = false;
  prepIndex = index;
  D.preparation ??= {};
  if (!D.preparation[index]?.Kind) {
    const hue = (index * 137.508) % 360;
    const channel = n => {
      const k = (n + hue/30) % 12;
      return Math.round(255*(0.62-0.26*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
    };
    D.preparation[index] = {...prepKeys,...D.preparation[index],Kind:'Blacha',Part:nextPartName(),Color:'#'+[0,8,4].map(channel).join('')};
  }
  showPrepSelection();
}
function showPrepSelection() {
  const record = prepRecord(prepIndex);
  for (const [key,initial] of Object.entries(prepKeys)) $('prep'+key).value = record[key] ?? initial;
  const elements = Object.entries(D.preparation || {}).filter(([i,r]) => prepFaces[i] && r?.Kind);
  $('prepRegion').replaceChildren(new Option('Wybierz element',''), ...elements.map(([i,r]) => new Option(r.Part || r.Kind,i)));
  $('prepRegion').value = prepIndex < 0 ? '' : prepIndex;
  $('prepRegion').disabled = !elements.length;
  $('prepAdd').disabled = !D.paths.length;
  $('prepAdd').setAttribute('aria-pressed',String(addingPart));
  $('prepAdd').textContent = addingPart ? 'Anuluj dodawanie' : 'Nowy element';
  $('prepMap').classList.toggle('picking',addingPart);
  $('prepRemove').disabled = $('prepFields').disabled = prepIndex < 0;
  $('prepArea').textContent = prepIndex < 0 ? '' : 'Pole wewnątrz konturu: '+(prepFaces[prepIndex].area*cfg().s**2).toLocaleString('pl-PL')+' mm²';
  for (const polygon of $('prepMap').querySelectorAll('polygon')) {
    const index = Number(polygon.dataset.index), r = prepRecord(index);
    polygon.setAttribute('fill', r.Kind === 'Blacha' ? r.Color || prepKeys.Color : r.Kind === 'Otwór' ? '#fff' : '#fafcfd');
    polygon.setAttribute('stroke',index === prepIndex ? '#e85915' : '#455766');
    polygon.setAttribute('stroke-width',index === prepIndex ? 3 : 1);
  }
  $('prepStatus').textContent = !D.paths.length ? 'Wczytaj DXF poszycia.' : addingPart ? 'Kliknij wewnątrz zamkniętego konturu, aby dodać element.' : 'Nowy element dodasz przyciskiem „Nowy element”. Przeciągnij rysunek, aby go przesunąć. Kółkiem zmienisz powiększenie.';
}
function nextPartName() {
  const names = new Set(Object.values(D.preparation || {}).map(r => r?.Part));
  let n = 1;
  while (names.has('B'+n)) n++;
  return 'B'+n;
}
function renderPreparation() {
  // Older saved annotations refer to the original unsplit face ordering.
  if (!Object.keys(D.preparation || {}).length) D.prepSplitContours = true;
  prepFaces = sheetFaces(D.prepSplitContours ? splitPrepStrokes(D.paths) : D.paths);
  prepIndex = -1;
  $('prepMap').replaceChildren();
  addingPart = false;
  $('prepFields').disabled = !prepFaces.length;
  if (D.paths.length) {
    const [x,y,X,Y] = D.bounds, margin = Math.max(X-x,Y-y)*0.025;
    fitBox = [x-margin,-Y-margin,X-x+2*margin || 1,Y-y+2*margin || 1];
    setPrepBox(fitBox);
    prepFaces.map((face,i) => ({...face,i})).sort((a,b)=>b.area-a.area).forEach(({points,i}) => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg','polygon');
      shape.setAttribute('points',points.map(([x,y])=>x+','+(-y)).join(' '));
      shape.setAttribute('vector-effect','non-scaling-stroke');
      shape.dataset.index = i;

      $('prepMap').append(shape);
    });
    const outline=document.createElementNS('http://www.w3.org/2000/svg','path');
    outline.setAttribute('d',D.paths.map(path=>path.map(([x,y],i)=>(i?'L':'M')+x+' '+(-y)).join(' ')).join(' '));
    outline.setAttribute('fill','none');
    outline.setAttribute('stroke','#536775');
    outline.setAttribute('stroke-width','0.8');
    outline.setAttribute('vector-effect','non-scaling-stroke');
    outline.setAttribute('pointer-events','none');
    $('prepMap').append(outline);
  }
  $('prepProcess').textContent = 'Dane procesu w projekcie: '+layouts.reduce((n,l)=>n+l.welds.length,0)+' punktów spoin, '+layouts.reduce((n,l)=>n+l.tacks.length,0)+' punktów szczepów. Opis regionów zapisuje się w globalnym JSON projektu.';
  showPrepSelection();
}
window.addEventListener('message', e => {
  if (e.source !== parent || e.data?.type !== 'wj-analysis-view') return;
  if (!e.data.open) { closePreparation(); return; }
  document.querySelector('.wj-weld').classList.add('preparing');
  $('prepPanel').hidden = false;
  renderPreparation();
});
$('prepRegion').onchange = e => {
  prepIndex = e.target.value === '' ? -1 : Number(e.target.value);
  addingPart = false;
  showPrepSelection();
};
$('prepAdd').onclick = () => {
  addingPart = !addingPart;
  if (addingPart) prepIndex = -1;
  showPrepSelection();
};
$('prepRemove').onclick = () => {
  delete D.preparation[prepIndex];
  prepIndex = -1;
  showPrepSelection();
};
const prepMap = $('prepMap');
let fitBox = [0,0,1,1], prepDrag;
function setPrepBox(box) { prepMap.setAttribute('viewBox',box.join(' ')); }
function prepPoint(e) {
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(prepMap.getScreenCTM().inverse());
}
function zoomPrep(factor, point) {
  const b = prepMap.viewBox.baseVal;
  if (!b.width) return;
  const x = point?.x ?? b.x+b.width/2, y = point?.y ?? b.y+b.height/2;
  const ratio = Math.min(fitBox[2]*8, Math.max(fitBox[2]/512,b.width*factor))/b.width;
  setPrepBox([x+(b.x-x)*ratio,y+(b.y-y)*ratio,b.width*ratio,b.height*ratio]);
}
$('prepFit').onclick = () => setPrepBox(fitBox);
$('prepZoomIn').onclick = () => zoomPrep(0.8);
$('prepZoomOut').onclick = () => zoomPrep(1.25);
prepMap.addEventListener('wheel', e => {
  e.preventDefault();
  zoomPrep(e.deltaY < 0 ? 0.8 : 1.25,prepPoint(e));
},{passive:false});
prepMap.onpointerdown = e => {
  if (prepDrag || (e.button !== 0 && e.button !== 1)) return;
  e.preventDefault();
  prepDrag = {id:e.pointerId,x:e.clientX,y:e.clientY,point:prepPoint(e),index:e.target.dataset.index,moved:false};
  prepMap.setPointerCapture(e.pointerId);
};
prepMap.onpointermove = e => {
  const point = prepPoint(e);
  $('prepCoordinates').textContent = 'X: '+point.x.toFixed(2)+'   Y: '+(-point.y).toFixed(2)+' (DXF)';
  if (prepDrag?.id !== e.pointerId) return;
  if (Math.hypot(e.clientX-prepDrag.x,e.clientY-prepDrag.y)>3) prepDrag.moved = true;
  if (!prepDrag.moved) return;
  prepMap.classList.add('dragging');
  const b = prepMap.viewBox.baseVal;
  setPrepBox([b.x+prepDrag.point.x-point.x,b.y+prepDrag.point.y-point.y,b.width,b.height]);
};
prepMap.onpointerup = e => {
  if (prepDrag?.id !== e.pointerId) return;
  const {moved,index} = prepDrag;
  if (!moved && e.button === 0) {
    if (index !== undefined && (addingPart || prepRecord(index).Kind)) {
      selectPart(Number(index));
      window.dispatchEvent(new Event('wj-project-change'));
    } else if (addingPart) $('prepStatus').textContent = 'Wskaż wnętrze zamkniętego konturu DXF.';
  }
};
prepMap.onlostpointercapture = e => {
  if (prepDrag?.id === e.pointerId) {
    prepDrag = null;
    prepMap.classList.remove('dragging');
  }
};
for (const key of Object.keys(prepKeys)) $('prep'+key).oninput = () => {
  D.preparation ??= {};
  D.preparation[prepIndex] = Object.fromEntries(Object.keys(prepKeys).map(k => [k,$('prep'+k).value]));
  showPrepSelection();
};

function insideSheet(point, loop) {
  let inside = false;
  for (let i=0,j=loop.length-1;i<loop.length;j=i++) {
    const [x,y]=loop[i], [u,v]=loop[j];
    if ((y>point[1]) !== (v>point[1]) && point[0] < x+(u-x)*(point[1]-y)/(v-y)) inside=!inside;
  }
  return inside;
}
function sheetMeshSource(faces, records, scale, size) {
  if (!(size>0 && Number.isFinite(size))) throw Error('Wpisz dodatni rozmiar elementu.');
  const plates=[], holes=[];
  faces.forEach((face,i) => {
    const r=records[i] || {};
    if (!r.Kind) return;
    const item={...face,i,r,holes:[]};
    if (r.Kind==='Blacha' && r.Part?.trim() && r.Material?.trim() && Number(r.Thickness)>0 && r.Z!=='' && Number.isFinite(Number(r.Z))) plates.push(item);
    else if (r.Kind==='Otwór') holes.push(item);
    else if (r.Kind!=='Pomocniczy') throw Error('Uzupełnij opis regionu R'+(i+1)+'.');
  });
  if (!plates.length) throw Error('Oznacz co najmniej jedną blachę.');
  for (const hole of holes) {
    const owners=plates.filter(p=>hole.points.every(pt=>insideSheet(pt,p.points)));
    if (owners.length!==1) throw Error('Otwór R'+(hole.i+1)+' wymaga jednej jednoznacznej blachy nadrzędnej.');
    owners[0].holes.push(hole);
  }
  let pointId=0,lineId=0,loopId=0;
  const lines=['// Jednostki: mm','Mesh.MshFileVersion = 2.2;'];
  function loop(face,z) {
    const pts=face.points.map(([x,y])=>{
      lines.push('Point('+ ++pointId +') = {'+[x*scale,y*scale,z,size].join(', ')+'};');
      return pointId;
    });
    const edges=pts.map((p,i)=>{
      lines.push('Line('+ ++lineId +') = {'+p+', '+pts[(i+1)%pts.length]+'};');
      return lineId;
    });
    lines.push('Curve Loop('+ ++loopId +') = {'+edges.join(', ')+'};');
    return loopId;
  }
  for (const plate of plates) {
    const loops=[plate,...plate.holes].map(f=>loop(f,Number(plate.r.Z)));
    const id=plate.i+1;
    lines.push('Plane Surface('+id+') = {'+loops.join(', ')+'};',
      'Physical Surface("R'+id+'", '+id+') = {'+id+'};');
  }
  lines.push('Mesh 2;');
  return lines.join('\n');
}
$('meshExport').onclick = () => {
  try {
    const source=sheetMeshSource(prepFaces,D.preparation || {},cfg().s,Number($('meshSize').value));
    const url=URL.createObjectURL(new Blob([source],{type:'text/plain'}));
    const a=document.createElement('a');
    a.href=url;
    a.download=D.name.replace(/\.dxf$/i,'')+'-poszycie.geo';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    $('meshMessage').textContent='Wyeksportowano powierzchnie blach i otwory. Otwórz plik w Gmsh, aby wygenerować siatkę.';
  } catch(e) { $('meshMessage').textContent=e.message; }
};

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
// Close short drafting gaps for picking only. The imported paths stay unchanged.
function prepBoundaries(paths, tolerance) {
  const edges = splitPrepStrokes(paths);
  const degree = new Map(), endpoints = new Map();
  for (const edge of edges) for (let i=1;i<edge.length;i++) {
    for (const point of [edge[i-1],edge[i]]) {
      const key = point.map(v=>v.toFixed(7)).join(',');
      degree.set(key,(degree.get(key)||0)+1);
      endpoints.set(key,point);
    }
  }
  const joins = [];
  for (const [key,count] of degree) {
    if (count !== 1) continue;
    const [x,y] = endpoints.get(key);
    let best = tolerance*tolerance, nearest;
    for (const edge of edges) {
      const [a,b] = [edge[0],edge[edge.length-1]];
      if (x<Math.min(a[0],b[0])-tolerance || x>Math.max(a[0],b[0])+tolerance ||
          y<Math.min(a[1],b[1])-tolerance || y>Math.max(a[1],b[1])+tolerance) continue;
      const dx=b[0]-a[0], dy=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
      const q=[a[0]+t*dx,a[1]+t*dy], dist=(q[0]-x)**2+(q[1]-y)**2;
      if (dist>1e-14 && dist<=best) { best=dist; nearest=q; }
    }
    if (nearest) joins.push([[x,y],nearest]);
  }
  return sheetFaces(joins.length ? splitPrepStrokes([...paths,...joins]) : edges).sort((a,b)=>a.area-b.area);
}
let boundaries, prepIndex = -1;
const prepKeys = {Kind:'Blacha',Part:'',Material:'',Thickness:'',Z:'0',Color:'#4b92ba'};
function closePreparation() {
  $('prepPanel').hidden = true;
  document.querySelector('.wj-weld').classList.remove('preparing');
}
function pathData(points) {
  return points.map(([x,y],i)=>(i?'L':'M')+x+' '+(-y)).join(' ');
}
function prepParts() { return D.prepParts || []; }
function migratePrepParts() {
  if (D.prepParts || !D.preparation) return;
  const oldFaces = sheetFaces(D.prepSplitContours ? splitPrepStrokes(D.paths) : D.paths);
  D.prepParts = Object.entries(D.preparation).filter(([i,r])=>oldFaces[i] && r?.Kind)
    .map(([i,r])=>({...r,fragments:[{...oldFaces[i],holes:[]}]}));
  delete D.preparation;
}
function showPrepSelection() {
  const parts=prepParts(), part=parts[prepIndex];
  for (const [key,initial] of Object.entries(prepKeys)) $('prep'+key).value = part?.[key] ?? initial;
  $('prepRegion').replaceChildren(new Option('Wybierz element',''), ...parts.map((r,i)=>new Option(r.Part || r.Kind,i)));
  $('prepRegion').value = part ? String(prepIndex) : '';
  $('prepRegion').disabled = !parts.length;
  $('prepAdd').disabled = !D.paths.length;
  $('prepFields').disabled = $('prepRemove').disabled = !part;
  $('prepMap').classList.toggle('picking',!!part);
  const area = part?.fragments.reduce((sum,f)=>sum+f.area-f.holes.reduce((n,h)=>n+h.area,0),0);
  $('prepArea').textContent = part ? 'Fragmenty: '+part.fragments.length+' · Pole: '+(area*cfg().s**2).toLocaleString('pl-PL')+' mm²' : '';
  const fills = $('prepFills');
  if (fills) {
    fills.replaceChildren();
    for (const [i,r] of parts.entries()) for (const fragment of r.fragments) {
      const shape=document.createElementNS(prepMap.namespaceURI,'path');
      shape.setAttribute('d',[fragment,...fragment.holes].map(f=>pathData(f.points)+'Z').join(' '));
      shape.setAttribute('fill-rule','evenodd');
      shape.setAttribute('fill',r.Color || prepKeys.Color);
      shape.setAttribute('fill-opacity',i===prepIndex?'0.8':'0.5');
      fills.append(shape);
    }
  }
  $('prepStatus').textContent = !D.paths.length ? 'Wczytaj DXF poszycia.' : part ?
    'Kliknij fragment, aby przypisać go do elementu. Kliknij ponownie, aby usunąć wypełnienie.' : 'Dodaj element lub wybierz go z listy.';
}
function paintPrepPoint(point) {
  const parts=prepParts();
  const contains = f => insideSheet(point,f.points) && !f.holes.some(h=>insideSheet(point,h.points));
  for (const [i,part] of parts.entries()) {
    const index=part.fragments.findIndex(contains);
    if (index<0) continue;
    if (prepIndex===i) part.fragments.splice(index,1);
    else prepIndex=i;
    showPrepSelection();
    return;
  }
  if (prepIndex<0) return;
  boundaries ??= prepBoundaries(D.paths,(D.prepGap ?? 0.1)/cfg().s);
  const face=boundaries.find(f=>insideSheet(point,f.points));
  if (!face) {
    $('prepStatus').textContent='W tym miejscu nie znaleziono zamkniętego konturu. Sprawdź przerwy między liniami DXF.';
    return;
  }
  const holes=[];
  // Only immediate enclosing loops cut an island out of this fill.
  for (let i=boundaries.indexOf(face)-1;i>=0;i--) {
    const f=boundaries[i];
    if (f.points.every(p=>insideSheet(p,face.points)) && !holes.some(h=>insideSheet(f.points[0],h.points))) holes.push(f);
  }
  parts[prepIndex].fragments.push({...face,holes});
  showPrepSelection();
}
function renderPreparation() {
  migratePrepParts();
  boundaries = null;
  $('prepGap').value=D.prepGap ?? 0.1;
  prepIndex = -1;
  prepMap.replaceChildren();
  if (D.paths.length) {
    const [x,y,X,Y] = D.bounds, margin = Math.max(X-x,Y-y)*0.025;
    fitBox = [x-margin,-Y-margin,X-x+2*margin || 1,Y-y+2*margin || 1];
    setPrepBox(fitBox);
    const fills=document.createElementNS(prepMap.namespaceURI,'g');
    fills.id='prepFills';
    const outline=document.createElementNS(prepMap.namespaceURI,'path');
    outline.setAttribute('d',D.paths.map(pathData).join(' '));
    outline.setAttribute('fill','none');
    outline.setAttribute('stroke','#536775');
    outline.setAttribute('stroke-width','0.8');
    outline.setAttribute('vector-effect','non-scaling-stroke');
    prepMap.append(fills,outline);
  }
  $('prepProcess').textContent = 'Dane procesu w projekcie: '+layouts.reduce((n,l)=>n+l.welds.length,0)+' punktów spoin, '+layouts.reduce((n,l)=>n+l.tacks.length,0)+' punktów szczepów.';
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
  showPrepSelection();
};
$('prepGap').onchange = e => {
  const value=e.target.valueAsNumber;
  if (Number.isFinite(value) && value>=0) D.prepGap=value;
  e.target.value=D.prepGap ?? 0.1;
  boundaries=null;
};
$('prepAdd').onclick = () => {
  D.prepParts ??= [];
  const names=new Set(D.prepParts.map(p=>p.Part));
  let n=1;
  while (names.has('B'+n)) n++;
  prepIndex=D.prepParts.length;
  const colors=['#4b92ba','#e3a34f','#6ca67e','#9669aa','#d87274'];
  D.prepParts.push({...prepKeys,Part:'B'+n,Color:colors[(n-1)%colors.length],fragments:[]});
  showPrepSelection();
};
$('prepRemove').onclick = () => {
  D.prepParts.splice(prepIndex,1);
  prepIndex=-1;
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
  prepDrag = {id:e.pointerId,x:e.clientX,y:e.clientY,point:prepPoint(e),moved:false};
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
  if (!prepDrag.moved && e.button === 0) {
    paintPrepPoint([prepDrag.point.x,-prepDrag.point.y]);
    window.dispatchEvent(new Event('wj-project-change'));
  }
};
prepMap.onlostpointercapture = e => {
  if (prepDrag?.id === e.pointerId) {
    prepDrag = null;
    prepMap.classList.remove('dragging');
  }
};
for (const key of Object.keys(prepKeys)) $('prep'+key).oninput = () => {
  prepParts()[prepIndex][key]=$('prep'+key).value;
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
    const item={...face,i,r,holes:[...(face.holes || [])]};
    if (r.Kind==='Blacha' && r.Part?.trim() && r.Material?.trim() && Number(r.Thickness)>0 && r.Z!=='' && Number.isFinite(Number(r.Z))) plates.push(item);
    else if (r.Kind==='Otwór') holes.push(item);
    else if (r.Kind!=='Pomocniczy') throw Error('Uzupełnij opis regionu R'+(i+1)+'.');
  });
  if (!plates.length) throw Error('Oznacz co najmniej jedną blachę.');
  for (const hole of holes) {
    const owners=plates.filter(p=>hole.points.every(pt=>insideSheet(pt,p.points)));
    if (owners.length!==1) throw Error('Otwór R'+(hole.i+1)+' wymaga jednej jednoznacznej blachy nadrzędnej.');
    if (!owners[0].holes.some(h=>JSON.stringify(h.points)===JSON.stringify(hole.points))) owners[0].holes.push(hole);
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
  const groups=new Map();
  for (const plate of plates) {
    const loops=[plate,...plate.holes].map(f=>loop(f,Number(plate.r.Z)));
    const id=plate.i+1;
    lines.push('Plane Surface('+id+') = {'+loops.join(', ')+'};');
    if (!groups.has(plate.r)) groups.set(plate.r,[]);
    groups.get(plate.r).push(id);
  }
  for (const ids of groups.values()) {
    lines.push('Physical Surface("R'+ids[0]+'", '+ids[0]+') = {'+ids.join(', ')+'};');
  }
  lines.push('Mesh 2;');
  return lines.join('\n');
}
$('meshExport').onclick = () => {
  try {
    const faces=[], records=[];
    for (const part of prepParts()) for (const fragment of part.fragments) {
      faces.push(fragment);
      records.push(part);
    }
    const source=sheetMeshSource(faces,records,cfg().s,Number($('meshSize').value));
    const url=URL.createObjectURL(new Blob([source],{type:'text/plain'}));
    const a=document.createElement('a');
    a.href=url;
    a.download=D.name.replace(/\.dxf$/i,'')+'-poszycie.geo';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    $('meshMessage').textContent='Wyeksportowano powierzchnie blach i otwory. Otwórz plik w Gmsh, aby wygenerować siatkę.';
  } catch(e) { $('meshMessage').textContent=e.message; }
};

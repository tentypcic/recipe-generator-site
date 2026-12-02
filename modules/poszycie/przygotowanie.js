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
let prepFaces = [], prepIndex = 0;
const prepKeys = {Kind:'',Part:'',Material:'',Thickness:'',Z:'0',Color:'#4b92ba'};
function closePreparation() {
  $('prepPanel').hidden = true;
  document.querySelector('.wj-weld').classList.remove('preparing');
}
function prepRecord(i) { return D.preparation?.[i] || {}; }
function selectPart(index) {
  prepIndex = index;
  D.preparation ??= {};
  if (!D.preparation[index]?.Kind) {
    const hue = (index * 137.508) % 360;
    const channel = n => {
      const k = (n + hue/30) % 12;
      return Math.round(255*(0.62-0.26*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
    };
    D.preparation[index] = {...prepKeys,...D.preparation[index],Kind:'Blacha',Part:'B'+(index+1),Color:'#'+[0,8,4].map(channel).join('')};
  }
  showPrepSelection();
}
function showPrepSelection() {
  const record = prepRecord(prepIndex);
  for (const [key,initial] of Object.entries(prepKeys)) $('prep'+key).value = record[key] ?? initial;
  $('prepRegion').value = prepIndex;
  $('prepArea').textContent = prepFaces.length ? 'Pole wewnątrz konturu: '+(prepFaces[prepIndex].area*cfg().s**2).toLocaleString('pl-PL')+' mm²' : '';
  for (const polygon of $('prepMap').querySelectorAll('polygon')) {
    const index = Number(polygon.dataset.index), r = prepRecord(index);
    polygon.setAttribute('fill', r.Kind === 'Blacha' ? r.Color || prepKeys.Color : r.Kind === 'Otwór' ? '#fff' : '#fafcfd');
    polygon.setAttribute('stroke',index === prepIndex ? '#e85915' : '#455766');
    polygon.setAttribute('stroke-width',index === prepIndex ? 3 : 1);
  }
  const complete = prepFaces.filter((_,i) => {
    const r = prepRecord(i);
    return ['Otwór','Pomocniczy'].includes(r.Kind) || r.Kind === 'Blacha' && r.Part?.trim() && r.Material?.trim() && Number(r.Thickness)>0 && r.Z !== '' && Number.isFinite(Number(r.Z));
  }).length;
  $('prepStatus').textContent = !D.paths.length ? 'Wczytaj DXF poszycia.' : 'Opisane regiony: '+complete+' / '+prepFaces.length+'. Wykrywanie wymaga połączonych końców krawędzi. Sprawdź kontury na rysunku.';
}
function renderPreparation() {
  prepFaces = sheetFaces(D.paths);
  prepIndex = 0;
  $('prepMap').replaceChildren();
  $('prepRegion').replaceChildren(...prepFaces.map((_,i) => new Option('R'+(i+1),i)));
  $('prepFields').disabled = !prepFaces.length;
  if (D.paths.length) {
    const [x,y,X,Y] = D.bounds, margin = Math.max(X-x,Y-y)*0.025;
    $('prepMap').setAttribute('viewBox',[x-margin,-Y-margin,X-x+2*margin,Y-y+2*margin].join(' '));
    prepFaces.map((face,i) => ({...face,i})).sort((a,b)=>b.area-a.area).forEach(({points,i}) => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg','polygon');
      shape.setAttribute('points',points.map(([x,y])=>x+','+(-y)).join(' '));
      shape.setAttribute('vector-effect','non-scaling-stroke');
      shape.dataset.index = i;
      shape.onclick = () => { selectPart(i); };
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
$('prepRegion').onchange = e => selectPart(Number(e.target.value));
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

function tackRotationGeometry(seams, scale, features) {
  const geometry = new Map();
  for (const [seam, entries] of seams) {
    const source = entries.map(e => e.point);
    const mids = new Set();
    if (source.length > 1) generateRobotRows(source, mids, [0,0], scale, features);
    const segments = [];
    for (let i = 1; i < source.length; i++) {
      const a = source[i-1].p, b = source[i].p;
      if (mids.has(i)) {
        const c = source[++i].p, center = tackArcCenter(a,b,c);
        segments.push({a,b:c,center});
      } else segments.push({a,b});
    }
    geometry.set(seam,segments);
  }
  return geometry;
}

function tackRotation(point, geometry, scale) {
  const tau = 2*Math.PI;
  const positive = v => ((v % tau) + tau) % tau;
  const [x,y] = point.p;
  let best = Infinity, angle;
  const groups = point.seam != null ? [geometry.get(point.seam) || []] : geometry.values();
  for (const segments of groups) for (const {a,b,center} of segments) {
    let distance, tangent;
    if (center) {
      const rad = p => Math.atan2(p[1]-center.y,p[0]-center.x);
      const start = rad(a), turn = center.direction;
      const theta = rad(point.p);
      if (positive(turn*(theta-start)) > positive(turn*(rad(b)-start)) + 1e-8 &&
          Math.hypot(x-a[0],y-a[1])*scale > 0.01) continue;
      distance = Math.abs(Math.hypot(x-center.x,y-center.y)-Math.hypot(a[0]-center.x,a[1]-center.y));
      tangent = theta + Math.PI/2;
    } else {
      const dx=b[0]-a[0], dy=b[1]-a[1], squared=dx*dx+dy*dy;
      if (!squared) continue;
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/squared));
      distance=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
      tangent=Math.atan2(dy,dx);
    }
    if (distance < best && distance*scale <= 0.02) {
      best=distance;
      angle=Number((((tangent*180/Math.PI % 180)+180)%180).toFixed(3)) % 180;
    }
  }
  return angle;
}

function tackStraightEdges(paths, features) {
  const vertices = new Map();
  for (const {path, type, p} of features) {
    if (type !== 'vertex') continue;
    if (!vertices.has(path)) vertices.set(path, new Set());
    vertices.get(path).add(p.join(','));
  }
  const edges = [];
  paths.forEach((path, index) => {
    const corners = vertices.get(index);
    for (let i = 1; i < path.length; i++) {
      const a = path[i-1], b = path[i];
      if (path.length !== 2 && !(corners?.has(a.join(',')) && corners.has(b.join(',')))) continue;
      const dx = b[0]-a[0], dy = b[1]-a[1], length = Math.hypot(dx,dy);
      if (length) edges.push({a, dx, dy, length});
    }
  });
  return edges;
}

function tackEdgeRotation(point, rotation, edges, scale) {
  if (rotation === undefined) return rotation;
  let best = Infinity, result = rotation;
  for (const {a, dx, dy, length} of edges) {
    const x = point.p[0]-a[0], y = point.p[1]-a[1];
    const along = (x*dx+y*dy)/length;
    if (along <= 0 || along >= length) continue;
    const distance = Math.abs(x*dy-y*dx)/length * scale;
    if (distance > 0.001 || distance >= best) continue;
    const angle = (Math.atan2(dy,dx)*180/Math.PI+180)%180;
    const delta = Math.abs(angle-rotation);
    if (Math.min(delta,180-delta) > 3) continue;
    result = Number(angle.toFixed(3)) % 180;
    best = distance;
  }
  return result;
}

function tackSequence(plan, writer) {
  const {cart, joint, move, line, blank, separator, axes, e1} = writer;
  const groups = plan.contacts.map(({x,y,z,r}) => [
    cart([x,y,z+200,r]), cart([x,y,z,r]), cart([x,y,z+200,r])
  ]);
  const via = joint(axes,e1);
  const taught = ([x,y,z,w,p,r]) => cart([x,y,z,r],e1,w,p);
  const exit = taught(plan.exit);
  const home = joint(axes,e1);
  const entry = taught(plan.entry);
  move(via, '400mm/sec FINE');
  blank(); line('  !OMIJANIE OSOBLIWOSCI'); move(entry,'250mm/sec FINE');
  groups.forEach(([above,contact,away], i) => {
    blank(); line('  !SCZEP ' + (i+1));
    move(above,'250mm/sec CNT100'); move(contact,'250mm/sec FINE');
    line('  WAIT    .20(sec)'); line('  !PROCEDURA SCZEPIANIA'); line('  CALL PROC_SCZEPIANIE');
    move(away,'250mm/sec CNT100');
  });
  blank(); separator(); line('  !      KONIEC SCZEPIANIA'); separator();
  move(exit,'250mm/sec CNT100'); blank();
  line('  !PRZEJAZD DO POZYCJI POSREDNIEJ'); move(home,'250mm/sec FINE');
}

function readTackReference(text, contacts, rail) {
  const blocks = new Map([...text.matchAll(/P\[(\d+)\]\s*\{([^}]+)\}/g)].map(m=>[Number(m[1]),m[2]]));
  function pose(id) {
    const block = blocks.get(Number(id)) || '';
    const read = axis => {
      const match = block.match(new RegExp('\\b'+axis+'\\s*=\\s*([-+.\\d]+)'));
      if (!match || !Number.isFinite(Number(match[1]))) throw Error('Nieprawidłowa pozycja we wzorcu LS.');
      return Number(match[1]);
    };
    if (!/UF\s*:\s*1\s*,\s*UT\s*:\s*1\s*,\s*CONFIG\s*:\s*'N U T, 0, 0, 0'/.test(block) || Math.abs(read('E1')-rail)>0.001)
      throw Error('Sprawdź UF, UT, konfigurację i E1 wzorca.');
    return ['X','Y','Z','W','P','R'].map(read);
  }
  const sequence = [...text.matchAll(/!SCZEP\s+\d+\s*;\s*\d+:L P\[\d+\][^;]+;\s*\d+:L P\[(\d+)\]/g)];
  if (sequence.length !== contacts.length) throw Error('Liczba szczepów we wzorcu różni się od liczby punktów elementu.');
  const used = new Set();
  const order = sequence.map(m=>{
    const [x,y,z,w,p,r] = pose(m[1]);
    const matches = contacts.filter(c=>!used.has(c) && Math.hypot(c.x-x,c.y-y,c.z-z)<0.01);
    if (matches.length!==1 || Math.abs(w)>0.001 || Math.abs(p)>0.001)
      throw Error('Nie można dopasować punktu wzorca. Sprawdź element, bazę i środek odniesienia.');
    used.add(matches[0]);
    return {contact:matches[0], r};
  });
  const entry = text.match(/!OMIJANIE OSOBLIWOSCI\s*;\s*\d+:L P\[(\d+)\]/);
  const exit = text.match(/!\s*KONIEC SCZEPIANIA\s*;\s*\d+:\s*![-]+\s*;\s*\d+:L P\[(\d+)\]/);
  if (!entry || !exit) throw Error('Brak pozycji przejazdowych szczepiania we wzorcu.');
  return {order, entry:pose(entry[1]),exit:pose(exit[1])};
}

$('tackLS').onclick = () => {
  try {
    const layout = layouts[active], element = Number($('wElement').value);
    const entries = layout.tacks.map((point,i)=>({point,index:i+1})).filter(e=>(e.point.element ?? 1) === element);
    if (!entries.length) throw Error('Brak szczepów dla wybranego elementu.');
    const seams = groupedWelds(layout.welds).get(element) || new Map([[1,entries]]);
    const slots = layout.points.map(p=>p.slot);
    const ref = layout.referenceSlots?.[element] ?? (layout.points.some(p=>p.element===element) ? 0 : slots.includes(element) ? element : 0);
    const placement = elementCell(element,seams,ref);
    const config = cfg(), yOffset = num($('lsY').value), rail = num($('lsE1').value);
    const settings = {element,...placement,originX:config.x,seams,features:[],scale:config.s,base,
      trainType:$('trainType').value,skinType:$('skinType').value,ufY:$('lsY').value,externalAxis:$('lsE1').value};
    const geometry = tackRotationGeometry(groupedWelds(layout.welds).get(element) || new Map(), config.s, D.features || []);
    const edges = tackStraightEdges(D.paths || [], D.features || []);
    const contacts = entries.map(({point,index})=>({index, rotation:tackEdgeRotation(point,tackRotation(point,geometry,config.s),edges,config.s),
      x:Math.round(placement.center-config.x)-Number(((point.p[0]-base[0])*config.s).toFixed(3)),
      y:yOffset+Number(((base[1]-point.p[1])*config.s).toFixed(3)),z:2.5}));
    const dialog=$('tackProgram'), body=$('tackPlanRows'), feedback=$('tackMessage');
    function render(order) {
      body.replaceChildren();
      for (const {contact,r} of order) {
        const row=body.insertRow();
        row.dataset.point=contact.index;
        row.insertCell().textContent='P'+contact.index;
        row.insertCell().textContent=fmt(contact.x)+' / '+fmt(contact.y);
        const angle=document.createElement('input');
        angle.type='number'; angle.step='any'; angle.required=true; angle.style.width='6rem';
        angle.setAttribute('aria-label','R punktu P'+contact.index); angle.value=r ?? '';
        row.insertCell().append(angle);
        const cell=row.insertCell();
        for (const [label,up] of [['↑',true],['↓',false]]) {
          const b=document.createElement('button'); b.type='button'; b.textContent=label;
          b.setAttribute('aria-label','Przesuń P'+contact.index+(up?' wcześniej':' później'));
          b.onclick=()=>{if(up && row.previousElementSibling) body.insertBefore(row,row.previousElementSibling);
            if(!up && row.nextElementSibling) body.insertBefore(row.nextElementSibling,row);};
          cell.append(b);
        }
      }
    }
    render(contacts.map(contact=>({contact,r:contact.rotation})));
    $('tackEntry').value=$('tackExit').value=$('tackRef').value=feedback.textContent='';
    if (contacts.some(c=>c.rotation === undefined)) feedback.textContent='Dla punktów poza rozpoznaną spoiną podaj R ręcznie lub wczytaj wzorzec.';
    $('tackRef').onchange=async event=>{
      const file=event.target.files[0]; if(!file) return;
      try {
        const reference=readTackReference(await file.text(),contacts,rail);
        render(reference.order);
        $('tackEntry').value=reference.entry.join(' '); $('tackExit').value=reference.exit.join(' ');
        feedback.textContent='Dopasowano '+contacts.length+' punktów wzorca.';
      } catch(error){feedback.textContent=error.message;}
    };
    $('saveTackLs').onclick=()=>{
      try {
        const pose=id=>{
          const text=$(id).value.trim();
          const a=text.split(/\s+/).map(num);
          if(!text || a.length!==6 || !a.every(Number.isFinite)) throw Error('Podaj X Y Z W P R obu pozycji przejazdowych.');
          return a;
        };
        const ordered=[...body.rows].map(row=>{
          const input=row.querySelector('input'), r=input.valueAsNumber;
          if(!Number.isFinite(r)) throw Error('Podaj obrót R dla P'+row.dataset.point+'.');
          return {...contacts.find(c=>c.index===Number(row.dataset.point)),r};
        });
        const program=buildFanucProgram({...settings,tackPlan:{contacts:ordered,entry:pose('tackEntry'),exit:pose('tackExit')}});
        download(program.name+'.LS',program.text,'text/plain'); dialog.close();
      } catch(error){feedback.textContent=error.message;}
    };
    dialog.showModal();
  } catch(error){status(error.message);}
};

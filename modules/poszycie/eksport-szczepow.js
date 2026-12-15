function tackArcMidpoints(seams, scale, features) {
  const result = new Map();
  for (const [seam, entries] of seams) {
    const source = entries.map(entry => entry.point);
    const mids = new Set();
    if (source.length > 1) generateRobotRows(source, mids, [0,0], scale, features);
    const arcs = [];
    for (const i of mids) {
      const a = source[i-1].p, b = source[i].p, c = source[i+1].p;
      const center = tackArcCenter(a,b,c);
      const start = Math.atan2(a[1]-center.y, a[0]-center.x);
      const end = Math.atan2(c[1]-center.y, c[0]-center.x);
      const turn = 2*Math.PI;
      const sweep = center.direction * (((end-start)*center.direction + turn) % turn);
      const angle = start + sweep/2;
      const radius = Math.hypot(a[0]-center.x, a[1]-center.y);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      // Tangent is (-dy, dx). Reversing the seam leaves its slope unchanged.
      arcs.push({x:center.x + radius*dx, y:center.y + radius*dy, r:-dy*dx < 0 ? 135 : 45});
    }
    result.set(seam, arcs);
  }
  return result;
}

function tackRotation(point, midpoints, scale) {
  const groups = point.seam == null ? midpoints.values() : [midpoints.get(point.seam) || []];
  let closest = 0.01, rotation = 90;
  for (const arcs of groups) for (const arc of arcs) {
    const distance = Math.hypot(point.p[0]-arc.x, point.p[1]-arc.y)*scale;
    if (distance < closest) {
      closest = distance;
      rotation = arc.r;
    }
  }
  return rotation;
}

function defaultTackTransit(contact, yOffset, yFromOrigin) {
  return [contact.x, yOffset + yFromOrigin, contact.z + 200, 0, 0, 90]
    .map(value => Number(value.toFixed(3))).join(' ');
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
    const midpoints = tackArcMidpoints(groupedWelds(layout.welds).get(element) || new Map(), config.s, D.features || []);
    const contacts = entries.map(({point,index})=>({index, rotation:tackRotation(point,midpoints,config.s),
      x:Math.round(placement.center-config.x)-Number(((point.p[0]-base[0])*config.s).toFixed(3)),
      y:yOffset+Number(((base[1]-point.p[1])*config.s).toFixed(3)),z:2.5}));
    const dialog=$('tackProgram'), body=$('tackPlanRows'), feedback=$('tackMessage');
    const fixedTransit = new Set();
    for (const id of ['tackEntry','tackExit']) $(id).oninput = () => fixedTransit.add(id);
    function refreshTransit() {
      const first = Number(body.rows[0].dataset.point);
      const last = Number(body.rows[body.rows.length-1].dataset.point);
      // Taught UF1 Y values 2280.5 and 2141.5 use the reference Y offset of 1850 mm.
      if (!fixedTransit.has('tackEntry'))
        $('tackEntry').value = defaultTackTransit(contacts.find(c => c.index === first), yOffset, 430.5);
      if (!fixedTransit.has('tackExit'))
        $('tackExit').value = defaultTackTransit(contacts.find(c => c.index === last), yOffset, 291.5);
    }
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
            if(!up && row.nextElementSibling) body.insertBefore(row.nextElementSibling,row);
            refreshTransit();};
          cell.append(b);
        }
      }
    }
    render(contacts.map(contact=>({contact,r:contact.rotation})));
    refreshTransit();
    $('tackRef').value=feedback.textContent='';
    $('tackRef').onchange=async event=>{
      const file=event.target.files[0]; if(!file) return;
      try {
        const reference=readTackReference(await file.text(),contacts,rail);
        render(reference.order);
        fixedTransit.add('tackEntry'); fixedTransit.add('tackExit');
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
        downloadFile(program.name+'.LS',program.text,'text/plain'); dialog.close();
      } catch(error){feedback.textContent=error.message;}
    };
    dialog.showModal();
  } catch(error){status(error.message);}
};

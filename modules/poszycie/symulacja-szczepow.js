'use strict';

(() => {
  const dialog = $('tackPlanner'), plot = $('planCanvas'), ctx = plot.getContext('2d');
  const seek = $('planSeek'), play = $('planPlay'), feedback = $('planFeedback');
  const mm = n => n.toLocaleString('pl-PL',{minimumFractionDigits:1,maximumFractionDigits:1})+' mm';
  const name = id => id ? 'S'+id : 'Ręczne (0)';
  let entries, groups, route, scale, element, shape, box, timer, drag;
  let zoom = 1, dx = 0, dy = 0;
  function pause() {
    clearInterval(timer);
    timer = null;
    play.textContent = 'Odtwórz';
  }
  function fit() {
    zoom=1;
    dx=dy=0;
    paint();
  }
  window.addEventListener('wj-theme-change', paint);
  function paint() {
    if (!dialog.open || !route?.length) return;
    const w=plot.clientWidth, h=plot.clientHeight, dpr=devicePixelRatio;
    if (!w || !h) return;
    if (plot.width!==Math.round(w*dpr) || plot.height!==Math.round(h*dpr)) {
      plot.width=Math.round(w*dpr);
      plot.height=Math.round(h*dpr);
    }
    const z=zoom*Math.max(0.001,Math.min((w-54)/box.w,(h-44)/box.h));
    const x=w/2+dx, y=h/2+dy;
    const screen = e => [x+(e.point.p[0]-box.x)*z,y-(e.point.p[1]-box.y)*z];
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(z,-z);
    ctx.translate(-box.x,-box.y);
    ctx.lineWidth=1.2/z;
    ctx.strokeStyle='#a5b1bd';
    ctx.stroke(shape);
    ctx.restore();
    const step=Number(seek.value)-1;
    if ($('planLines').checked) {
      ctx.setLineDash([5,4]);
      ctx.strokeStyle='#577da9';
      ctx.lineWidth=1.3;
      ctx.beginPath();
      route.forEach((e,i)=>i?ctx.lineTo(...screen(e)):ctx.moveTo(...screen(e)));
      ctx.stroke();
      ctx.setLineDash([]);
      if (step) {
        ctx.beginPath();
        ctx.moveTo(...screen(route[step-1]));
        ctx.lineTo(...screen(route[step]));
        ctx.strokeStyle=document.documentElement.dataset.theme === 'dark' ? '#8ecaff' : '#175b9e';
        ctx.lineWidth=2.5;
        ctx.stroke();
      }
    }
    const labels=$('planNumbers').checked;
    ctx.font='600 12px system-ui';
    function marker(e,i) {
      const [a,b]=screen(e);
      const current=i===step;
      ctx.beginPath();
      ctx.arc(a,b,current?8:4.5,0,2*Math.PI);
      ctx.fillStyle=current?'#175b9e':i<step?'#526984':'#ac5414';
      ctx.fill();
      ctx.strokeStyle='#fff';
      ctx.lineWidth=1.5;
      ctx.stroke();
      if (current || labels) {
        const label=String(i+1);
        ctx.strokeStyle='#fff';
        ctx.lineWidth=3;
        ctx.strokeText(label,a+9,b-7);
        ctx.fillText(label,a+9,b-7);
      }
    }
    route.forEach((e,i)=>{ if (i!==step) marker(e,i); });
    marker(route[step],step);
  }
  function stepTo(n) {
    seek.value=n;
    const e=route[n-1];
    $('planPosition').textContent='Krok '+n+' z '+route.length+' · P'+e.id+' · '+name(e.point.seam ?? 0);
    const strip=$('planSequence');
    strip.replaceChildren();
    const start=Math.max(0,Math.min(n-6,route.length-11));
    route.slice(start,start+11).forEach((item,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent='P'+item.id;
      b.title='Krok '+(start+i+1);
      if (start+i+1===n) b.setAttribute('aria-current','step');
      b.onclick=()=>{pause();stepTo(start+i+1);};
      strip.append(b);
    });
    const current=strip.querySelector('[aria-current]');
    strip.scrollLeft=current.offsetLeft-strip.firstChild.offsetLeft-(strip.clientWidth-current.offsetWidth)/2;
    paint();
  }
  function preview(reset=false) {
    pause();
    const scope=$('planScope').value, mode=$('planMode').value, strategy=$('planStrategy').value;
    $('planMode').disabled=scope!=='all' || groups.length<2;
    $('planManual').parentElement.hidden=$('planMode').disabled || mode!=='manual';
    $('planSize').parentElement.hidden=strategy!=='groups';
    $('planDirection').disabled=['forward','backward'].includes(strategy);
    feedback.classList.remove('bad');
    try {
      const options={
        scope, mode:$('planMode').disabled?'current':mode, strategy, manual:$('planManual').value,
        reverse:$('planDirection').value==='reverse',size:$('planSize').valueAsNumber
      };
      route=reset ? entries.slice().sort((a,b)=>a.rank-b.rank) : tackOrder.plan(entries,groups,options);
      for (const option of $('planStrategy').options) {
        option.dataset.label ??= option.textContent;
        const variant={...options,strategy:option.value};
        if (option.value==='groups' && (!Number.isInteger(variant.size)||variant.size<1||variant.size>100)) {
          option.textContent=option.dataset.label;
          continue;
        }
        const order=reset ? null : tackOrder.plan(entries,groups,variant);
        option.textContent=option.dataset.label+(order?' · '+mm(tackOrder.length(order,scale)):'');
      }
      const before=tackOrder.length(entries,scale), after=tackOrder.length(route,scale);
      $('planBefore').textContent=mm(before);
      $('planAfter').textContent=mm(after);
      $('planDelta').textContent=(after>before+0.05?'+':'')+mm(after-before);
      const same=route.every((e,i)=>e.id===entries[i].id);
      $('planApply').disabled=same;
      feedback.textContent=same?'Kolejność bez zmian.':reset?'Podgląd pierwotnej kolejności całego elementu.':
        'P oznacza bieżący numer punktu. Po zatwierdzeniu punkty otrzymają numery według kolejności.';
      play.disabled=seek.disabled=false;
      stepTo(1);
    } catch (error) {
      route=null;
      $('planApply').disabled=play.disabled=seek.disabled=true;
      $('planAfter').textContent=$('planDelta').textContent=$('planPosition').textContent='';
      $('planSequence').replaceChildren();
      ctx.clearRect(0,0,plot.width,plot.height);
      feedback.classList.add('bad');
      feedback.textContent=error.message;
    }
  }

  $('planOpen').onclick=()=>{
    try {
      element=Number($('wElement').value);
      scale=cfg().s;
      const seams=groupedWelds(layouts[active].welds).get(element) || new Map();
      entries=points.flatMap((point,i)=>(point.element ?? 1)===element ? [{point,id:i+1}] : []);
      if (entries.length<2) return;
      let rank=entries.reduce((n,e)=>Number.isSafeInteger(e.point.tackOriginal)?Math.max(n,e.point.tackOriginal):n,0);
      for (const e of entries) e.rank=Number.isSafeInteger(e.point.tackOriginal)?e.point.tackOriginal:++rank;
      groups=tackOrder.groups(entries,seams,scale,D.features || []);
      const scope=$('planScope');
      scope.replaceChildren(new Option('Cały element E'+element,'all'));
      groups.forEach(g=>scope.add(new Option(name(g.id)+' · '+g.items.length+' pkt',g.id)));
      if (!$('planSize').checkValidity() || !$('planSize').value) $('planSize').value='3';
      $('planManual').value=groups.map(g=>g.id).join(', ');
      $('planMode').value='current';
      const fallback=groups.filter(g=>g.fallback).map(g=>name(g.id));
      $('planNote').textContent=fallback.length?'Długość po odcinkach między punktami: '+fallback.join(', ')+'.':'';
      $('planTitle').textContent='Kolejność szczepów · E'+element+' · U'+(active+1);
      const xs=entries.map(e=>e.point.p[0]), ys=entries.map(e=>e.point.p[1]);
      const bounds=a=>a.reduce(([lo,hi],v)=>[Math.min(lo,v),Math.max(hi,v)],[Infinity,-Infinity]);
      const [x0,y0,x1,y1]=sheetBounds(D.paths,D.bounds,D.defaultBase?.point || base);
      const [l,r]=bounds(xs.concat(x0,x1)),[b,t]=bounds(ys.concat(y0,y1));
      box={x:(l+r)/2,y:(b+t)/2,w:Math.max(1,r-l),h:Math.max(1,t-b)};
      shape=new Path2D();
      for (const line of D.paths) {
        shape.moveTo(...line[0]);
        for (let i=1;i<line.length;i++) shape.lineTo(...line[i]);
      }
      seek.max=entries.length;
      dialog.showModal();
      preview();
      fit();
    } catch (error) {status(error.message,true);}
  };
  $('planApply').onclick=()=>{
    if (!route || route.length!==entries.length || entries.some(e=>points[e.id-1]!==e.point)) return;
    for (const e of route) {
      if (!Number.isSafeInteger(e.point.tackOriginal)) e.point.tackOriginal=e.rank;
    }
    entries.forEach((e,i)=>{points[e.id-1]=route[i].point;});
    dialog.close();
    update();
    status('Zmieniono kolejność szczepów E'+element+'. Sprawdź dojazd i odjazd w programie LS.');
  };
  for (const id of ['planMode','planScope','planStrategy','planManual','planSize','planDirection'])
    $(id).oninput=()=>preview();
  $('planReset').onclick=()=>preview(true);
  $('planClose').onclick=$('planCancel').onclick=()=>dialog.close();
  dialog.onclose=()=>{pause();route=shape=entries=groups=drag=null;};
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  $('planFit').onclick=fit;
  $('planNumbers').onchange=$('planLines').onchange=paint;
  seek.oninput=()=>{pause();stepTo(Number(seek.value));};
  function start() {
    pause();
    if (seek.value===seek.max) stepTo(1);
    play.textContent='Pauza';
    timer=setInterval(()=>{
      if (!dialog.open || seek.value===seek.max) return pause();
      stepTo(Number(seek.value)+1);
      if (seek.value===seek.max) pause();
    },Number($('planSpeed').value));
  }
  play.onclick=()=>timer?pause():start();
  $('planSpeed').onchange=()=>{if(timer) start();};
  plot.onwheel=e=>{
    e.preventDefault();
    const next=Math.min(40,Math.max(0.2,zoom*(e.deltaY<0?1.2:1/1.2)));
    dx+=(e.offsetX-plot.clientWidth/2-dx)*(1-next/zoom);
    dy+=(e.offsetY-plot.clientHeight/2-dy)*(1-next/zoom);
    zoom=next;
    paint();
  };
  plot.onpointerdown=e=>{
    plot.setPointerCapture(e.pointerId);
    drag=[e.clientX-dx,e.clientY-dy];
  };
  plot.onpointermove=e=>{
    if (!drag) return;
    dx=e.clientX-drag[0];
    dy=e.clientY-drag[1];
    paint();
  };
  plot.onlostpointercapture=()=>{drag=null;};
  new ResizeObserver(paint).observe(plot);
})();

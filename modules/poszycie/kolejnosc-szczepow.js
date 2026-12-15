'use strict';

const tackOrder = (() => {
  const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
  const length = (entries, scale) => entries.reduce((sum,e,i) =>
    i ? sum + distance(e.point.p, entries[i-1].point.p) * scale : 0, 0);

  // Recover the station on the original weld even after a previous sort.
  function station(p, path, scale) {
    let best = Infinity, at = 0;
    for (const {start, length, a, b, arc} of path.segments) {
      if (!length) continue;
      let q, offset;
      if (arc) {
        const angle = v => Math.atan2(v[1]-arc.y, v[0]-arc.x);
        const turn = 2*Math.PI;
        const radius = Math.hypot(a[0]-arc.x, a[1]-arc.y);
        offset = ((angle(p)-angle(a))*arc.direction + turn) % turn * radius * scale;
        if (offset > length) offset = distance(p,a) < distance(p,b) ? 0 : length;
        const theta = angle(a) + arc.direction * offset / (scale*radius);
        q = [arc.x+radius*Math.cos(theta), arc.y+radius*Math.sin(theta)];
      } else {
        q = project(p,a,b);
        offset = distance(q,a)*scale;
      }
      const error = distance(p,q);
      if (error < best) { best = error; at = start + offset; }
    }
    return {at, error: best*scale};
  }

  function groups(entries, seams, scale, features) {
    const byId = new Map();
    for (const e of entries) {
      const id = e.point.seam ?? 0;
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(e);
    }
    return [...byId].map(([id, list]) => {
      const original = list.slice().sort((a,b) => a.rank-b.rank);
      const source = seams.get(id)?.map(e=>e.point);
      const path = source?.length > 1 ? tackPath(source, scale, features) : null;
      const stations = path?.total ? original.map(e=>station(e.point.p,path,scale)) : [];
      const matched = stations.length && stations.every(s=>s.error < 0.01);
      let total = 0;
      const items = original.map((e,i) => {
        if (i) total += distance(e.point.p,original[i-1].point.p)*scale;
        return {...e, at: matched ? stations[i].at : total};
      }).sort((a,b)=>a.at-b.at || a.rank-b.rank);
      const mid = (matched ? path.total : total)/2;
      const segment = matched && path.segments.find(s=>s.length && s.start+s.length >= mid);
      const center = segment ? segment.at((mid-segment.start)/segment.length)
        : items.reduce((a,b)=>Math.abs(a.at-mid)<=Math.abs(b.at-mid)?a:b).point.p;
      return {id, items, mid, center, fallback: !matched};
    });
  }

  function interleave(a,b,size) {
    const out = [];
    for (let i=0; i<Math.max(a.length,b.length); i+=size) {
      out.push(...a.slice(i,i+size), ...b.slice(i,i+size));
    }
    return out;
  }

  function sequence(group, strategy, reverse, size) {
    const {items,mid} = group;
    const run = reverse ? items.slice().reverse() : items;
    if (strategy === 'forward') return items;
    if (strategy === 'backward') return items.slice().reverse();
    if (strategy === 'ends') {
      const cut = Math.ceil(run.length/2);
      return interleave(run.slice(0,cut),run.slice(cut).reverse(),1);
    }
    let i = 0;
    for (let j=1; j<run.length; j++) {
      if (Math.abs(run[j].at-mid) <= Math.abs(run[i].at-mid)+1e-8) i=j;
    }
    const a=run.slice(i), b=run.slice(0,i).reverse();
    if (strategy === 'split') return a.concat(b);
    if (strategy === 'groups') return interleave(a,b,size);
    if (strategy === 'skip') {
      // Visit the middle of successively smaller unvisited intervals on each side.
      const out = [a[0]], queue = [[a,1,a.length],[b,0,b.length]];
      for (let k=0; k<queue.length; k++) {
        const [side,lo,hi]=queue[k];
        if (lo>=hi) continue;
        const m=Math.floor((lo+hi-1)/2);
        out.push(side[m]);
        queue.push([side,m+1,hi],[side,lo,m]);
      }
      return out;
    }
    return [a[0],...interleave(a.slice(1),b,1)];
  }

  function orderGroups(groups, mode, manual) {
    if (mode === 'current') return groups;
    if (mode === 'manual') {
      const ids = manual.trim().split(/[ ,;]+/).map(x=>Number(x.replace(/^s/i,'')));
      const ordered = ids.map(id=>groups.find(g=>g.id===id));
      if (ordered.includes(undefined) || new Set(ids).size!==groups.length || ids.length!==groups.length)
        throw Error('Wpisz każdy numer spoiny raz. Dostępne: '+groups.map(g=>g.id).join(', ')+'.');
      return ordered;
    }
    const xy = groups.flatMap(g=>g.items.map(e=>e.point.p));
    const center = [0,1].map(k=>{
      let lo=Infinity,hi=-Infinity;
      for (const p of xy) {lo=Math.min(lo,p[k]);hi=Math.max(hi,p[k]);}
      return (lo+hi)/2;
    });
    const near=groups.slice().sort((a,b)=>distance(a.center,center)-distance(b.center,center));
    if (mode==='center') return near;
    const left=near.filter(g=>g.center[0]<center[0]),right=near.filter(g=>g.center[0]>=center[0]);
    return near[0]===left[0] ? interleave(left,right,1) : interleave(right,left,1);
  }

  function plan(entries, groups, options) {
    const {scope,mode,manual,strategy,reverse,size} = options;
    if (strategy==='groups' && (!Number.isInteger(size)||size<1||size>100))
      throw Error('Wpisz liczbę szczepów w grupie od 1 do 100.');
    const selected = id=>scope==='all' || id===Number(scope);
    const chosen = groups.filter(g=>selected(g.id));
    const sorted = orderGroups(chosen,scope==='all'?mode:'current',manual)
      .flatMap(g=>sequence(g,strategy,reverse,size));
    let i=0;
    return entries.map(e=>selected(e.point.seam ?? 0) ? sorted[i++] : e);
  }
  return {groups,plan,length};
})();

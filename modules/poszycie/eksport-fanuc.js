function weldArcOrderIssue(seams, features, scale) {
  const paths = new Map();
  for (const feature of features) {
    if (!paths.has(feature.path)) paths.set(feature.path, {});
    paths.get(feature.path)[feature.type] = feature.p;
  }
  const arcs = [...paths.values()].filter(a => a.center && a.start && a.mid && a.end);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < 0.01;
  for (const [seam, list] of seams) {
    for (let i = 2; i < list.length; i++) {
      const triple = list.slice(i - 2, i + 1);
      for (const arc of arcs) {
        const roles = triple.map(({point}) =>
          ['start', 'mid', 'end'].filter(role => near(point.p, arc[role])));
        if (roles.some(matches => matches.length !== 1)) continue;
        const order = roles.map(matches => matches[0]);
        if (new Set(order).size !== 3 || order[1] === 'mid') continue;
        const mid = triple[order.indexOf('mid')].index;
        const ends = triple.filter((_, j) => order[j] !== 'mid');
        return `S${seam} · Błędna kolejność łuku. P${mid} leży w połowie łuku i powinien być między P${ends[0].index} i P${ends[1].index}. Popraw kolejność punktów.`;
      }
    }
  }
  return '';
}
function robotDirections(path, isArcMid, arcs) {
  const delta = (a, b) => [b[0] - a[0], b[1] - a[1]];
  const unit = ([x, z]) => {
    const length = Math.hypot(x, z);
    return length ? [x / length, z / length] : null;
  };
  const directions = Array(path.length).fill(null);
  const segment = i => unit(delta(path[i], path[i + 1]));
  const aligned = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] >= Math.cos(Math.PI / 180);
  if (path.length < 2) throw Error('Do wyznaczenia kierunku potrzeba co najmniej dwóch punktów.');
  for (let i = 0; i + 1 < path.length; i++) {
    if (!segment(i)) throw Error('Powtórzone współrzędne P' + (i + 1) + ' i P' + (i + 2) + '.');
  }
  for (let i = 1; i + 1 < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      c = path[i + 1];
    const [x, z] = delta(a, b),
      [u, v] = delta(a, c);
    const cross = x * v - z * u;
    if (Math.abs(cross) < 1e-8 * Math.hypot(x, z) * Math.hypot(u, v)) continue;
    const ab = x * x + z * z,
      ac = u * u + v * v;
    const center = [a[0] + (ab * v - ac * z) / (2 * cross), a[1] + (x * ac - u * ab) / (2 * cross)];
    const tangents = [a, b, c].map(p => {
      const [dx, dz] = delta(center, p);
      return unit([-Math.sign(cross) * dz, Math.sign(cross) * dx]);
    });
    const before = i > 1 && aligned(segment(i - 2), tangents[0]);
    const after = i + 2 < path.length && aligned(segment(i + 1), tangents[2]);
    if (!(before && after) && !isArcMid(i)) continue;
    arcs?.add(i);
    directions.splice(i - 1, 3, ...tangents);
    if (before) directions[i - 2] = segment(i - 2);
    if (after) directions[i + 2] = segment(i + 1);
    i++;
  }
  // Separate straight welds are selected as start/end pairs.
  for (let i = 0; i < path.length; i++) {
    if (directions[i]) continue;
    const j = i + 1;
    if (j < path.length && !directions[j]) {
      directions[i] = directions[j] = segment(i);
      i++;
    } else {
      directions[i] = segment(j < path.length ? i : i - 1);
    }
  }
  return directions;
}
function fanucName(trainType, skinType, element) {
  const clean = value => value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const train = clean(trainType),
    skin = clean(skinType);
  if (!train || !skin) throw Error('Uzupełnij Typ pociągu i Typ poszycia w górnym pasku.');
  const prefix = train.startsWith('P') ? train : 'P' + train;
  const name = [prefix, skin, element].join('_');
  if (!/^[A-Z][A-Z0-9_]{0,35}$/.test(name)) throw Error('Nazwa programu musi zaczynać się literą i mieć do 36 znaków.');
  return {
    name,
    prefix,
    skin
  };
}
function buildFanucProgram({
  element,
  seams,
  center,
  cell,
  originX,
  scale,
  base,
  features,
  trainType,
  skinType,
  ufY,
  externalAxis,
  tackPlan,
  now = new Date()
}) {
  const issue = !tackPlan && weldArcOrderIssue(seams, features || [], scale);
  if (issue) throw Error(issue);
  const offset = Math.round(center - originX);
  function setting(value) {
    if (!String(value).trim() || !Number.isFinite(Number(value))) throw Error('Sprawdź ustawienia UF1 i E1.');
    return Number(value);
  }
  const yOffset = setting(ufY),
    e1 = setting(externalAxis);
  const {
    name: baseName,
    prefix,
    skin
  } = fanucName(trainType, skinType, element);
  const name = tackPlan ? baseName + '_SCZEP' : baseName;
  if (name.length > 36) throw Error('Nazwa programu przekracza 36 znaków.');
  const mn = [],
    pos = [];
  // Preserve the spacing of the operator comments from the LS template.
  const commentPadding = {
    "PRZEJAZD DO POZYCJI POSREDNIEJ": 1,
    "STOP SPAW 3": 1,
    "START SPAW 4": 1,
    "STOP SPAW 4": 1,
    "POZYCJA PRZED SPAWEM 5": 1,
    "STOP SPAW 5": 1,
    "PRZEJAZD DO POZYCJI BAZOWEJ": 1
  };
  const line = instruction => {
    const motion = /^[LC] |^  (CALL|WAIT) /.test(instruction);
    const padding = motion ? 4 : 1 + (commentPadding[instruction.slice(3)] || 0);
    mn.push(String(mn.length + 1).padStart(4) + ':' + instruction.replace('\n', '    \n') + ' '.repeat(padding) + ';');
  };
  const field = (label, value) => line('  !' + (label.padEnd(20) + value).padEnd(32));
  const banner = (title, left) => line('  !' + (' '.repeat(left) + title).padEnd(32));
  const position = body => {
    pos.push('P[' + (pos.length + 1) + ']{\n   GP1:\n' + body + '\n};');
    return pos.length;
  };
  const axis = (label, value, unit) => label + '=' + Number(value).toFixed(6).padStart(13) + ' ' + unit;
  const joint = (axes, rail) => {
    const joints = axes.map((v, i) => axis('J' + (i + 1), v, 'deg'));
    return position('\tUF : 1, UT : 1,\t\n\t' + joints.slice(0, 3).join(',\t') + ',\n\t' + joints.slice(3).join(',\t') + ',\n\t' + axis('E1', rail, ' mm'));
  };
  const cart = ([x, y, z, r], rail = e1, w = 0, p = 0) => position("\tUF : 1, UT : 1,\t\tCONFIG : 'N U T, 0, 0, 0',\n\t" + [axis('X ', x, ' mm'), axis('Y ', y, ' mm'), axis('Z ', z, ' mm')].join(',\t') + ',\n\t' + [axis('W ', w, 'deg'), axis('P ', p, 'deg'), axis('R ', r, 'deg')].join(',\t') + ',\n\t' + axis('E1', rail, ' mm'));
  const move = (p, speed) => line('L P[' + p + '] ' + speed);
  const axes = [0, -45, 20, 0, -20, 0];
  const separator = () => line('  !--------------------------------');
  const blank = () => line('  ');
  separator();
  if (tackPlan) { banner('SCZEPIANIE', 11); separator(); }
  field('TYP POCIAGU', prefix);
  field('TYP POSZYCIA', skin);
  field('PROGRAM DETALU', element);
  field('POZYCJA CELI', Number(cell.toFixed(3)));
  separator();
  blank();
  line('  !PROCEDURA ROZRUCHU NARZEDZI');
  line('  CALL PROC_PRZYGOTOWANIA');
  blank();
  line('  !SPRAWDZENIE CZY ROBOT W HOME');
  line('  WAIT DO[10]=ON');
  blank();
  line('  !ZMIANA FRAME/TOOL');
  line('  UFRAME_NUM=1');
  line('  UTOOL_NUM=1');
  blank();
  line('  !PRZEJAZD DO POZYCJI POSREDNIEJ');
  if (tackPlan) tackSequence(tackPlan, {cart,joint,move,line,blank,separator,axes,e1});
  else {
  move(joint(axes, e1), '400mm/sec FINE');
  let lastPostWeldPose;
  for (const [seam, list] of seams) {
    const arc = new Set();
    const rows = generateRobotRows(list.map(entry => entry.point), arc, base, scale, features);
    const poses = rows.map(row => {
      const [x, y, z, w, p] = row.split(',').map(Number);
      const r = w > 0 ? p < 0 ? -180 - p : 180 - p : p;
      return [offset - x, yOffset + z, y, r];
    });
    const raised = pose => [pose[0], pose[1], pose[2] + 200, pose[3]];
    blank();
    separator();
    banner('SPOINA ' + seam, 11);
    separator();
    blank();
    line('  !POZYCJA PRZED SPAWEM ' + seam);
    move(cart(raised(poses[0])), '250mm/sec CNT100');
    line('  !POZYCJA START SPAW ' + seam);
    move(cart(poses[0]), '250mm/sec FINE');
    line('  !START SPAW ' + seam);
    line('  CALL PROC_START_SPAW');
    for (let i = 1; i < poses.length; i++) {
      const mid = cart(poses[i]);
      const circular = arc.has(i);
      if (circular && list[i].point.fine) throw Error('P' + list[i].index + ' jest punktem pośrednim łuku. FINE można ustawić na końcu ruchu.');
      const end = circular ? cart(poses[++i]) : mid;
      const speed = 'R[7]cm/min ' + (i === poses.length - 1 || list[i].point.fine ? 'FINE' : 'CNT100');
      if (circular) line('C P[' + mid + ']\n    :  P[' + end + '] ' + speed);else move(end, speed);
    }
    line('  !STOP SPAW ' + seam);
    line('  CALL PROC_STOP_SPAW');
    line('  !SPRAWDZENIE PRZYKLEJENIA DRUTU');
    move(cart([0, 0, 2, 0], 0), '20mm/sec FINE INC');
    line('  CALL PROC_BADANIE_PRZYKLEJENIA');
    line('  !POZYCJA PO SPAWANIU ' + seam);
    lastPostWeldPose = raised(poses.at(-1));
    move(cart(lastPostWeldPose), '250mm/sec CNT100');
  }
  blank();
  separator();
  banner('KONIEC SPAWANIA', 8);
  separator();
  if (!lastPostWeldPose || !Number.isFinite(lastPostWeldPose[1])) throw Error('Brak końcowej pozycji spawania.');
  const returnPose = [...lastPostWeldPose];
  returnPose[1] = 1850 + (lastPostWeldPose[1] < 0 ? -300 : 300);
  move(cart(returnPose), '250mm/sec CNT100');
  blank();
  line('  !PRZEJAZD DO POZYCJI POSREDNIEJ');
  move(joint(axes, e1), '250mm/sec FINE');
  blank();
  line('  !PRZEJAZD DO POZYCJI BAZOWEJ');
  move(joint(axes, 0), '250mm/sec FINE');
  }
  const two = n => String(n).padStart(2, '0');
  const stamp = 'DATE ' + [now.getFullYear() % 100, now.getMonth() + 1, now.getDate()].map(two).join('-') + '  TIME ' + [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join(':');
  const header = `/PROG  ${name}
/ATTR
OWNER		= MNEDITOR;
COMMENT		= "";
PROG_SIZE	= 0;
CREATE		= ${stamp};
MODIFIED	= ${stamp};
FILE_NAME	= ;
VERSION		= 0;
LINE_COUNT	= ${mn.length};
MEMORY_SIZE	= 0;
PROTECT		= READ_WRITE;
TCD:  STACK_SIZE	= 0,
      TASK_PRIORITY	= 50,
      TIME_SLICE	= 0,
      BUSY_LAMP_OFF	= 0,
      ABORT_REQUEST	= 0,
      PAUSE_REQUEST	= 0;
DEFAULT_GROUP	= 1,*,*,*,*;
CONTROL_CODE	= 00000000 00000000;
LOCAL_REGISTERS	= 0,0,0;
/APPL

MPAS ;
MPAS_NUM_PASSES        : 0;
MPAS_LAST_PASS         : 0;
MPAS_CURRENT_PASS      : 0;
MPAS_STATUS_PASS       : 0;
`;
  const content = (tackPlan ? header.slice(0,header.indexOf('/APPL')) : header) + '/MN\n' + mn.join('\n') + '\n/POS\n' + pos.join('\n') + '\n/END\n';
  return {
    name,
    text: content.replace(/\n/g, '\r\n').replace('/APPL\r\n\r\nMPAS', '/APPL\r\n\nMPAS')
  };
}
function generateRobotRows(pointsToExport, arcs, base, scale, features) {
  const path = pointsToExport.map(({
    p
  }) => [(p[0] - base[0]) * scale, (base[1] - p[1]) * scale]);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < 0.01;
  const isArcMid = i => features.some(f => f.type === 'mid' && near(f.p, pointsToExport[i].p) && ['start', 'end'].every(type => features.some(end => end.path === f.path && end.type === type && (near(end.p, pointsToExport[i - 1].p) || near(end.p, pointsToExport[i + 1].p)))) && features.some(center => center.path === f.path && center.type === 'center'));
  const directions = robotDirections(path, isArcMid, arcs);
  return path.map(([x, z], i) => {
    const [dx, dz] = directions[i];
    const pitch = Math.atan2(dz, Math.abs(dx)) * 180 / Math.PI;
    const roundedPitch = Math.abs(pitch - Math.round(pitch)) < 0.01 ? Math.round(pitch) : pitch;
    const right = dx > 0 && Math.abs(roundedPitch) !== 90;
    return [x, 2.5, z, right ? 90 : -90, roundedPitch, right ? 180 : 0].map(n => n.toFixed(3)).join(',');
  });
}

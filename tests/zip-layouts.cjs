// Run from the repository root with node tests/zip-layouts.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app/pakiet.js', 'utf8');
const validate = vm.runInNewContext(source.replace('  function showRow', '  return validate; function showRow'), {
  $: () => ({}), window: {addEventListener() {}}
});
function check(sheet, layouts, opts = {}) {
  const csv = ['header'];
  for (let u = 1; u <= 10; u++) for (const side of ['A', 'B']) for (let b = 1; b <= 10; b++) {
    const row = Array(opts.width || 22).fill(0);
    row.splice(0, 3, u, side, b);
    if (layouts.includes(u) && b <= 2 && side === (opts.side || 'A')) {
      row[3] = b;
      row[4] = 2;
      row[12] = opts.off === b ? 0 : 1;
      if (opts.assign && b === 1) { row[16] = 1; row[19] = 1; row[20] = 2; }
    }
    csv.push(row.join(';'));
  }
  const poszycie = {name:'p',file:{text:'header\r\n'+sheet.map(s=>s+';1;0;0').join('\r\n'),layout:1,slots:[]}};
  const magnesy = {name:'m',file:{text:csv.join('\r\n'),layout:opts.view || 1,slots:[]}};
  validate(['przyrzad','piny','poszycie','magnesy'], [{},{},poszycie,magnesy]);
  return [poszycie.error,magnesy.error].filter(Boolean).join(' ');
}
const n = '1;1;Nie;12,5;20', y = '1;1;Tak;12;20', u2='2;1;Nie;12;20';
for (const width of [22,25,34]) {
  assert.equal(check([n,n,u2],[1,2],{width,view:2}), '');
  assert.equal(check([y],[1],{assign:true,side:'B',width}), '');
}
assert.match(check([n,u2],[1]),/U2 bez/);
assert.match(check([n],[1,2]),/U2 ma/);
assert.match(check([n,'3;1;Nie;1;2'],[1,2]),/Brakuje U2/);
assert.match(check([n,'1;3;Nie;1;2'],[1]),/brakuje E2/);
assert.match(check([n,'1;11;Nie;1;2'],[1]),/1–10/);
assert.match(check(['1;1;Nie;0;1'],[1]),/dodatniego/);
assert.match(check([y],[1]),/przypisania/);
assert.match(check([n],[1],{assign:true}),/bez korekcji/);
assert.match(check([y],[1],{assign:true,off:2}),/dwóch belek/);
assert.match(check([n,'1;1;Nie;12;20'],[1]),/niespójne/);
assert.match(check([n],[]),/bez przypisanych/);
console.log('17 ZIP checks OK');

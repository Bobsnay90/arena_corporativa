const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx=vm.createContext({console,localStorage:{getItem:()=>null,setItem:()=>{}},crypto:require('crypto').webcrypto});
for(const f of ['store','adjustment'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const plan=vm.runInContext('planAdjustedDraw',ctx);
function fixture(n,ratings){const teams=Array.from({length:n},(_,i)=>({id:'t'+i,name:'T'+i}));const players=ratings.map((rating,i)=>({id:'p'+i,name:'P'+i,rating}));const queue=players.map((p,i)=>({player:p.id,team:teams[i%n].id}));return {teams,players,queue};}
function run(f,rules){const old=JSON.stringify(f);const result=plan(f.players,f.teams,f.queue,rules);assert.equal(JSON.stringify(f),old);assert.equal(result.queue.length,f.players.length);assert.equal(new Set(result.queue.map(q=>q.player)).size,f.players.length);assert.deepEqual(Array.from(result.queue,q=>q.player),f.queue.map(q=>q.player));const counts=result.rows.map(r=>r.count);assert(Math.max(...counts)-Math.min(...counts)<=1);for(const pin of rules.fixed||[])assert(result.queue.find(q=>q.player===pin.player).team===pin.team);const caps=result.rows.map(r=>r.roster.filter(p=>(rules.captains||[]).includes(p.id)).length);assert(Math.max(...caps)<=1);if(rules.spreadOneStar){const s=result.rows.map(r=>r.roster.filter(p=>p.rating===1).length);assert(Math.max(...s)-Math.min(...s)<=1);}return result;}
const f=fixture(4,[1,1,1,1,5,5,5,5,4,4,4,4,2,2,2,2]);
const result=run(f,{fixed:[{player:'p4',team:'t2'},{player:'p1',team:'t3'}],captains:['p4','p5','p6','p7'],spreadOneStar:true});assert(result.spread<1e-8);assert.equal(result.rows.filter(r=>r.roster.some(p=>p.rating===1)).length,4);
run(f,{fixed:[{player:'p0',team:'t1'}],captains:['p0','p1','p4','p5'],spreadOneStar:true});
run(fixture(3,[1,1,1,1,1,5,5,4,4,3,2]),{captains:['p0','p1'],spreadOneStar:true});
run(fixture(6,[1,1,4,5,5,4,3,2,3,4,2,5,3]),{captains:['p2','p3','p4'],spreadOneStar:true});
run(fixture(2,[1,1,5,5]),{fixed:[{player:'p2',team:'t0'},{player:'p3',team:'t0'}]});
assert.throws(()=>plan(f.players,f.teams,f.queue,{fixed:[{player:'p4',team:'t0'},{player:'p5',team:'t0'}],captains:['p4','p5']}),/capitães/);
assert.throws(()=>plan(f.players,f.teams,f.queue,{fixed:[{player:'p0',team:'t0'},{player:'p1',team:'t0'}],spreadOneStar:true}),/1 estrela/);
assert.throws(()=>plan(f.players,f.teams,f.queue,{captains:['p0','p1','p2','p3','p4']}),/até 4/);
assert.throws(()=>plan(f.players,f.teams,f.queue,{}),/regra/);
// Each fixed player fits on their own, but capacity and captain/star overlap conflict globally.
const g=fixture(2,[1,1,5,5]);assert.throws(()=>plan(g.players,g.teams,g.queue,{fixed:[{player:'p0',team:'t0'},{player:'p2',team:'t1'}],captains:['p1','p2'],spreadOneStar:true}),/Não é possível/);
for(let n=2;n<=16;n++){const x=fixture(n,Array.from({length:n*4+1},(_,i)=>i%5+1));run(x,{captains:x.players.slice(0,n).map(p=>p.id),spreadOneStar:true});}
console.log('OK: regras opcionais, capitães separados, 1 estrela distribuída, fixos, conflitos, 2–16 equipes e equilíbrio técnico.');

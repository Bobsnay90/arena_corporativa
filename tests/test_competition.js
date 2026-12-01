const fs=require('fs'),vm=require('vm'),assert=require('assert');
const context=vm.createContext({
  console,
  localStorage:{getItem:()=>null,setItem:()=>{}},
  crypto:require('crypto').webcrypto
});
vm.runInContext(fs.readFileSync('js/store.js','utf8'),context);

const expected={2:0,3:1,4:1,5:2,8:2,9:3,12:3,13:4,16:4};
for(const [count,groups] of Object.entries(expected)){
  const plan=vm.runInContext(`competitionPlan(${count})`,context);
  assert.equal(plan.groupCount,groups,`team count ${count}`);
  assert.equal(plan.mode,groups===0?'direct-final':'groups');
}
for(const count of [3,4,5,8,9,12,13,16]){
  vm.runInContext(`
    state.teams=Array.from({length:${count}},(_,i)=>({id:'t'+i,name:'Time '+(i+1),crest:''}));
    state.players=Array.from({length:${count*2}},(_,i)=>({id:'p'+i,name:'Atleta '+(i+1),rating:(i%5)+1}));
    state.draw={
      index:state.players.length,
      queue:state.players.map((p,i)=>({player:p.id,team:state.teams[Math.floor(i/2)].id}))
    };
  `,context);
  const groups=vm.runInContext('generateGroups()',context);
  const ids=groups.flatMap(g=>g.teamIds);
  const teamIds=vm.runInContext('state.teams.map(t=>t.id)',context);
  assert.equal(groups.length,expected[count]);
  assert.equal(ids.length,count);
  assert.equal(new Set(ids).size,count);
  assert.deepEqual(ids.slice().sort(),teamIds.slice().sort());
  const sizes=groups.map(g=>g.teamIds.length);
  assert(Math.max(...sizes)-Math.min(...sizes)<=1);
}
vm.runInContext("state.teams=[{id:'a',name:'A'},{id:'b',name:'B'}]",context);
assert.equal(vm.runInContext('competitionPlan(2).mode',context),'direct-final');
assert.equal(vm.runInContext('generateGroups().length',context),0);
console.log('OK: formatos 2–16 equipes, distribuição sem duplicidade e grupos equilibrados.');

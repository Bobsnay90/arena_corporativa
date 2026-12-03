const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx=vm.createContext({console,localStorage:{getItem:()=>null,setItem:()=>{}},crypto:require('crypto').webcrypto});vm.runInContext(fs.readFileSync('js/store.js','utf8'),ctx);
for(const k of [2,3,4,5,8,12,16])for(const count of [k,k+1,2*k+1,100]){
 vm.runInContext(`state.teams=Array.from({length:${k}},(_,i)=>({id:'t'+i,name:'T'+i}));state.players=Array.from({length:${count}},(_,i)=>({id:'p'+i,name:'P'+i,rating:(i%5)+1}));state.draw=createDraw();state.draw.index=state.draw.queue.length;`,ctx);
 assert(vm.runInContext('officialDrawComplete()',ctx)); const stats=vm.runInContext('state.teams.map(t=>teamRoster(t.id).length)',ctx);assert(Math.max(...stats)-Math.min(...stats)<=1);assert(vm.runInContext('canStartCup()',ctx));
}
vm.runInContext("state.lifecycle.status='active';state.matches=[{homeScore:1,awayScore:0}];",ctx);assert(!vm.runInContext('canRestructure()',ctx));vm.runInContext('state.matches=[];resetCompetition()',ctx);assert(!vm.runInContext('canStartCup()',ctx));assert(vm.runInContext('state.draw===null&&state.groups.length===0&&state.lifecycle.status==="preparation"',ctx));vm.runInContext("state.lifecycle.status='ended'",ctx);assert(!vm.runInContext('canRestructure()',ctx));console.log('OK: 28 combinações de sorteio oficial, início, reset e bloqueio.');

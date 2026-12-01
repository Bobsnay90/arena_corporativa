const fs=require('fs'),vm=require('vm'),assert=require('assert');
const context=vm.createContext({console,localStorage:{getItem:()=>null},crypto:require('crypto').webcrypto});vm.runInContext(fs.readFileSync('js/store.js','utf8'),context);
for(const [n,k] of [[2,2],[10,3],[16,4],[17,16],[32,8],[48,5]]){
 const result=vm.runInContext(`balanceQuickTeams(Array.from({length:${n}},(_,i)=>({id:i,name:'P'+i,rating:1+i%5})),${k})`,context);
 const counts=result.map(t=>t.players.length);assert.equal(result.length,k);assert(Math.max(...counts)-Math.min(...counts)<=1);assert.equal(new Set(result.flatMap(t=>t.players.map(p=>p.id))).size,n);assert(result.every(t=>t.players.length&&Number.isFinite(t.average)));console.log(n,k,counts.join(','));
}

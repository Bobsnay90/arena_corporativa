const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const context=vm.createContext({
  console,
  localStorage:{getItem:()=>null,setItem:()=>{}},
  crypto:crypto.webcrypto
});
vm.runInContext(fs.readFileSync('js/store.js','utf8'),context);

function runCase(teamCount,ratings,maxSpread){
  const payload=JSON.stringify(ratings);
  const result=vm.runInContext(`(()=>{
    state.teams=Array.from({length:${teamCount}},(_,i)=>({id:'team-'+i,name:'Time '+(i+1)}));
    state.players=${payload}.map((rating,i)=>({id:'player-'+i,name:'Jogador '+(i+1),rating}));
    return createDraw();
  })()`,context);
  const teams=vm.runInContext('state.teams.map(t=>t.id)',context);
  const players=vm.runInContext('state.players.map(p=>p.id)',context);
  assert.equal(result.index,0);
  assert.equal(result.queue.length,players.length,'todos os atletas devem entrar na fila');
  assert.equal(new Set(result.queue.map(x=>x.player)).size,players.length,'nenhum atleta pode ser repetido');
  assert.deepEqual([...result.queue.map(x=>x.player)].sort(),[...players].sort(),'nenhum atleta pode faltar');
  assert(result.queue.every(x=>teams.includes(x.team)),'cada atleta deve ter uma equipe válida');
  const counts=teams.map(id=>result.queue.filter(x=>x.team===id).length);
  assert(Math.max(...counts)-Math.min(...counts)<=1,'diferença de quantidade deve ser no máximo um');
  const averages=teams.map(id=>{
    const assigned=result.queue.filter(x=>x.team===id).map(x=>x.player);
    const values=vm.runInContext(`state.players.filter(p=>${JSON.stringify(assigned)}.includes(p.id)).map(p=>p.rating)`,context);
    return values.reduce((a,b)=>a+b,0)/values.length;
  });
  const spread=Math.max(...averages)-Math.min(...averages);
  assert(spread<=maxSpread,`diferença técnica ${spread.toFixed(3)} excedeu ${maxSpread}`);
  return {teamCount,players:ratings.length,spread:+spread.toFixed(3),counts};
}

const cases=[
  runCase(2,[5,5,5,5,1,1,1,1],0.001),
  runCase(3,Array.from({length:30},(_,i)=>i%5+1),0.001),
  runCase(4,Array.from({length:64},(_,i)=>i%5+1),0.13),
  runCase(8,Array.from({length:160},(_,i)=>i%5+1),0.001),
  runCase(16,Array.from({length:320},(_,i)=>i%5+1),0.001),
  runCase(7,Array.from({length:101},(_,i)=>[5,5,4,3,2,1][i%6]),0.15)
];

const views=fs.readFileSync('js/views.js','utf8');
const app=fs.readFileSync('js/app.js','utf8');
assert(views.includes('Sortear automaticamente ↗'),'botão de sorteio automático ausente');
assert(views.includes('Sortear todos de uma vez'),'botão de sorteio instantâneo ausente');
assert(app.includes('waitAutoReveal(4000)'),'intervalo automático de 4 segundos ausente');
assert(app.includes("case 'start-all'")&&app.includes("case 'draw-all'"),'ações do sorteio instantâneo ausentes');
console.log('OK: equilíbrio técnico, distribuição integral, quantidade equilibrada e três modos de sorteio.');
console.log(JSON.stringify(cases,null,2));

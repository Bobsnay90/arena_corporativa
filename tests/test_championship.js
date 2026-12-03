const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const ctx=vm.createContext({console,localStorage:{getItem:()=>null,setItem:()=>{}},crypto:crypto.webcrypto});
vm.runInContext(fs.readFileSync('js/store.js','utf8'),ctx);
const result=vm.runInContext(`(()=>{
  state.teams=Array.from({length:4},(_,i)=>({id:'t'+i,name:'Time '+(i+1),crest:''}));
  state.players=Array.from({length:8},(_,i)=>({id:'p'+i,name:'Jogador '+(i+1),rating:(i%5)+1,photo:'foto-privada'}));
  state.draw={index:8,queue:state.players.map((p,i)=>({player:p.id,team:state.teams[Math.floor(i/2)].id}))};
  state.groups=[{id:'group-a',name:'Grupo A',teamIds:state.teams.map(t=>t.id)}];
  state.lifecycle={status:'active',startedAt:'2026-12-01T12:00:00.000Z',endedAt:null};
  state.matches=generateGroupMatches();
  const fixtures=state.matches;
  const first=fixtures[0],homePlayer=state.draw.queue.find(q=>q.team===first.homeTeamId).player,awayPlayer=state.draw.queue.find(q=>q.team===first.awayTeamId).player;
  first.homeScore=1;first.awayScore=0;first.status='live';
  first.goals=[{id:'g1',teamId:first.homeTeamId,playerId:homePlayer,minute:10}];
  let table=standingsForGroup('group-a');
  const home=table.find(x=>x.teamId===first.homeTeamId),away=table.find(x=>x.teamId===first.awayTeamId);
  const top1=topScorers();
  first.awayScore=1;first.goals.push({id:'g2',teamId:first.awayTeamId,playerId:awayPlayer,minute:20});
  table=standingsForGroup('group-a');
  const homeDraw=table.find(x=>x.teamId===first.homeTeamId),awayDraw=table.find(x=>x.teamId===first.awayTeamId);
  const top2=topScorers();
  const archive=archiveCurrentChampionship('2026-12-02T12:00:00.000Z');
  state.lifecycle={status:'ended',startedAt:state.lifecycle.startedAt,endedAt:'2026-12-02T12:00:00.000Z'};
  const archivedNoPrivateData=archive.players.every(p=>!('rating' in p)&&!('photo' in p))&&archive.teams.every(t=>!('crest' in t));
  resetCompetition();
  return {
    fixtureCount:fixtures.length,
    uniquePairs:new Set(fixtures.map(m=>[m.homeTeamId,m.awayTeamId].sort().join('|'))).size,
    homeWinPoints:home.points,awayWinPoints:away.points,
    drawPoints:[homeDraw.points,awayDraw.points],
    topAfterFirst:top1[0].goals,topAfterSecond:top2.length,
    archivedMatches:archive.matches.length,archivedGoals:archive.matches[0].goals.length,
    archivedNoPrivateData,historyAfterReset:state.history.length,
    resetMatches:state.matches.length,playersPreserved:state.players.length
  };
})()`,ctx);
assert.equal(result.fixtureCount,6);
assert.equal(result.uniquePairs,6);
assert.equal(result.homeWinPoints,3);
assert.equal(result.awayWinPoints,0);
assert.deepEqual(result.drawPoints,[1,1]);
assert.equal(result.topAfterFirst,1);
assert.equal(result.topAfterSecond,2);
assert.equal(result.archivedMatches,6);
assert.equal(result.archivedGoals,2);
assert(result.archivedNoPrivateData);
assert.equal(result.historyAfterReset,1);
assert.equal(result.resetMatches,0);
assert.equal(result.playersPreserved,8);
vm.runInContext(`state.teams=state.teams.slice(0,2);state.draw={index:8,queue:state.players.map((p,i)=>({player:p.id,team:state.teams[Math.floor(i/4)].id}))};state.matches=[];`,ctx);
assert.equal(vm.runInContext('generateGroupMatches().length',ctx),1);
console.log('OK: geração de confrontos, classificação por gol, artilharia, arquivo completo e novo campeonato preservando histórico.');
console.log(JSON.stringify(result,null,2));

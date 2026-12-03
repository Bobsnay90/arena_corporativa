'use strict';
const KEY='arena-v01-local';
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const competitionDefaults=()=>({
  settings:{
    format:'single_round_robin',
    points:{win:3,draw:1,loss:0},
    tiebreakers:['points','wins','goal_difference','goals_for','head_to_head','draw']
  },
  lifecycle:{status:'preparation',startedAt:null,endedAt:null},
  groups:[],
  matches:[],
  knockout:{rounds:[],championTeamId:null},
  history:[]
});
const defaults=()=>({
  name:'Copa dos Colaboradores 2026',
  players:[],
  teams:Array.from({length:2},(_,i)=>({id:uid(),name:['Leões Dourados','Leões Brancos'][i],crest:''})),
  draw:null,
  ...competitionDefaults(),
  quickDraft:Array.from({length:2},()=>({id:uid(),name:'',rating:0})),
  quickTeamCount:2,
  quickResult:null
});
let state=defaults();try{const raw=localStorage.getItem(KEY);if(raw){const x=JSON.parse(raw);if(Array.isArray(x.players)&&Array.isArray(x.teams))state=x}}catch(e){}
const competitionFallback=competitionDefaults();
state.settings=state.settings&&typeof state.settings==='object'?{
  ...competitionFallback.settings,
  ...state.settings,
  points:{...competitionFallback.settings.points,...(state.settings.points||{})},
  tiebreakers:Array.isArray(state.settings.tiebreakers)?state.settings.tiebreakers:competitionFallback.settings.tiebreakers
}:competitionFallback.settings;
state.lifecycle=normalizeLifecycle(state.lifecycle);
state.groups=Array.isArray(state.groups)?state.groups:[];
state.matches=Array.isArray(state.matches)?state.matches.map(m=>({...m,goals:Array.isArray(m.goals)?m.goals:[],status:m.status||((m.homeScore!=null&&m.awayScore!=null)?'finished':'scheduled')})):[];
state.history=Array.isArray(state.history)?state.history:[];
state.knockout=state.knockout&&typeof state.knockout==='object'
  ?{rounds:Array.isArray(state.knockout.rounds)?state.knockout.rounds:[],championTeamId:state.knockout.championTeamId??null}
  :competitionFallback.knockout;
if(!Array.isArray(state.quickDraft)||state.quickDraft.length<2)state.quickDraft=Array.from({length:2},()=>({id:uid(),name:'',rating:0}));
state.quickDraft=state.quickDraft.map(p=>({id:p.id||uid(),name:String(p.name||''),rating:Math.max(0,Math.min(5,Number(p.rating)||0))}));
state.quickTeamCount=Math.max(2,Math.min(16,Number(state.quickTeamCount)||2));
if(!Object.prototype.hasOwnProperty.call(state,'quickResult'))state.quickResult=null;
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));return true}catch(e){toast('Não foi possível salvar neste navegador. Exporte os dados antes de fechar.');return false}}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const imageOK=v=>typeof v==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(v);
const initial=n=>n.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
const normalized=n=>n.trim().normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
const avatar=p=>officialImage(p.photo)?`<button type="button" class="avatar-zoom" data-action="view-photo" data-id="${esc(p.id)}" aria-label="Ampliar foto de ${esc(p.name)}" title="Ampliar foto"><img class="avatar" src="${esc(officialImage(p.photo))}" alt=""></button>`:`<span class="avatar">${esc(initial(p.name))}</span>`;
const crest=(t,i=0)=>officialImage(t.crest)?`<img class="crest" src="${esc(officialImage(t.crest))}" alt="Escudo">`:`<span class="crest">${String.fromCharCode(65+i)}</span>`;
const rated=()=>typeof cloudEnabled!=='undefined'&&cloudEnabled&&role==='fan'?Number(state.evaluatedCount||0):state.players.filter(p=>p.rating>=1&&p.rating<=5).length;
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function competitionPlan(teamCount){
  const n=Number(teamCount)||0;
  if(n===2)return {mode:'direct-final',groupCount:0,groupNames:[],advance:'Final direta',detail:'Os dois times disputam diretamente o título.'};
  if(n>=3&&n<=4)return {mode:'groups',groupCount:1,groupNames:['Grupo A'],advance:'Os dois primeiros avançam à final.',detail:'Grupo único em turno único.'};
  if(n>=5&&n<=8)return {mode:'groups',groupCount:2,groupNames:['Grupo A','Grupo B'],advance:'Os dois primeiros de cada grupo avançam às semifinais.',detail:'Dois grupos em turno único.'};
  if(n>=9&&n<=12)return {mode:'groups',groupCount:3,groupNames:['Grupo A','Grupo B','Grupo C'],advance:'Os dois primeiros e os dois melhores terceiros avançam às quartas de final.',detail:'Três grupos em turno único.'};
  if(n>=13&&n<=16)return {mode:'groups',groupCount:4,groupNames:['Grupo A','Grupo B','Grupo C','Grupo D'],advance:'Os dois primeiros de cada grupo avançam às quartas de final.',detail:'Quatro grupos em turno único.'};
  return {mode:'invalid',groupCount:0,groupNames:[],advance:'',detail:'A competição precisa ter entre 2 e 16 times.'};
}
function officialDrawComplete(){
  const queue=state.draw?.queue;
  if(!Array.isArray(queue)||queue.length!==state.players.length||state.players.length===0)return false;
  if(Number(state.draw.index)!==queue.length||state.players.length<state.teams.length)return false;
  const counts=state.teams.map(t=>queue.filter(x=>x.team===t.id).length);
  if(counts.some(n=>n===0)||Math.max(...counts)-Math.min(...counts)>1)return false;
  const assigned=new Set(queue.map(x=>x.player));
  return assigned.size===state.players.length&&state.players.every(p=>assigned.has(p.id))&&queue.every(x=>state.teams.some(t=>t.id===x.team));
}
function teamRoster(teamId){
  if(!Array.isArray(state.draw?.queue))return [];
  return state.draw.queue.filter(x=>x.team===teamId).map(x=>state.players.find(p=>p.id===x.player)).filter(Boolean);
}
function teamStrength(teamId){
  const roster=teamRoster(teamId);
  return roster.length?roster.reduce((sum,p)=>sum+(Number(p.rating)||0),0)/roster.length:0;
}
function generateGroups(){
  const plan=competitionPlan(state.teams.length);
  if(plan.mode!=='groups')return [];
  if(!officialDrawComplete())throw new Error('Conclua o sorteio oficial antes de gerar os grupos.');
  const groups=plan.groupNames.map((name,i)=>({id:`group-${String.fromCharCode(97+i)}`,name,teamIds:[]}));
  const seeded=[...state.teams].sort((a,b)=>teamStrength(b.id)-teamStrength(a.id)||a.name.localeCompare(b.name,'pt-BR'));
  if(groups.length===1){groups[0].teamIds=seeded.map(t=>t.id);return groups;}
  seeded.forEach((team,i)=>{
    const round=Math.floor(i/groups.length);
    const position=i%groups.length;
    const groupIndex=round%2===0?position:groups.length-1-position;
    groups[groupIndex].teamIds.push(team.id);
  });
  return groups;
}
function balanceQuickTeams(entries,teamCount){
  const labels=Array.from({length:teamCount},(_,i)=>({id:i,name:`Time ${String.fromCharCode(65+i)}`,players:[]}));
  let best=null,bestScore=Infinity;
  const objective=(sums,counts)=>{const avgs=sums.map((s,i)=>counts[i]?s/counts[i]:0),mean=avgs.reduce((a,b)=>a+b,0)/avgs.length,variance=avgs.reduce((a,v)=>a+(v-mean)**2,0)/avgs.length,range=Math.max(...avgs)-Math.min(...avgs);return range+variance*.05};
  for(let attempt=0;attempt<28;attempt++){
    const teams=labels.map(t=>({...t,players:[]})),teamOrder=shuffle([...teams]),ordered=shuffle(entries).sort((a,b)=>b.rating-a.rating);
    ordered.forEach((p,i)=>{const round=Math.floor(i/teamCount),pos=i%teamCount,team=teamOrder[round%2===0?pos:teamCount-1-pos];team.players.push({...p});});
    const sums=teams.map(t=>t.players.reduce((a,p)=>a+p.rating,0)),counts=teams.map(t=>t.players.length);
    for(let pass=0;pass<10;pass++){
      let bestSwap=null,passScore=objective(sums,counts);
      for(let a=0;a<teams.length;a++)for(let b=a+1;b<teams.length;b++){
        for(let i=0;i<teams[a].players.length;i++)for(let j=0;j<teams[b].players.length;j++){
          const pa=teams[a].players[i],pb=teams[b].players[j],sa=sums[a]-pa.rating+pb.rating,sb=sums[b]-pb.rating+pa.rating;
          const trial=[...sums];trial[a]=sa;trial[b]=sb;const score=objective(trial,counts);
          if(score<passScore-1e-9){passScore=score;bestSwap={a,b,i,j,sa,sb};}
        }
      }
      if(!bestSwap)break;
      const pa=teams[bestSwap.a].players[bestSwap.i],pb=teams[bestSwap.b].players[bestSwap.j];
      teams[bestSwap.a].players[bestSwap.i]=pb;teams[bestSwap.b].players[bestSwap.j]=pa;sums[bestSwap.a]=bestSwap.sa;sums[bestSwap.b]=bestSwap.sb;
    }
    const score=objective(sums,counts);if(score<bestScore){bestScore=score;best=teams.map(t=>({...t,players:[...t.players].sort((a,b)=>b.rating-a.rating||a.name.localeCompare(b.name,'pt-BR')),average:t.players.reduce((a,p)=>a+p.rating,0)/t.players.length}));}
  }
  return best;
}
const revealed=()=>state.draw?state.draw.queue.slice(0,state.draw.index):[];
const members=t=>revealed().filter(x=>x.team===t.id).map(x=>state.players.find(p=>p.id===x.player)).filter(Boolean);
function download(name,content,type='text/plain;charset=utf-8'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function fileImage(file){return new Promise((resolve,reject)=>{if(!file||!/^image\/(jpeg|png|webp|gif)$/.test(file.type)||file.size>2e6)return reject(new Error('Use PNG, JPG, WEBP ou GIF de até 2 MB.'));const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));r.readAsDataURL(file)})}

function normalizeLifecycle(v){return {status:['preparation','active','ended'].includes(v?.status)?v.status:'preparation',startedAt:v?.startedAt||null,endedAt:v?.endedAt||null};}
const cupEnded=()=>state.lifecycle.status==='ended';
const cupActive=()=>state.lifecycle.status==='active';
const hasRecordedResults=()=>state.matches.some(m=>m.homeScore!=null||m.awayScore!=null||m.status==='finished'||m.status==='completed')||Boolean(state.knockout?.championTeamId);
const canRestructure=()=>!cupEnded()&&(!cupActive()||!hasRecordedResults());
const canStartCup=()=>!cupEnded()&&!cupActive()&&officialDrawComplete()&&rated()===state.players.length;
const HISTORY_LIMIT=20;
const hasMatchScore=m=>m&&m.homeScore!==null&&m.homeScore!==undefined&&m.awayScore!==null&&m.awayScore!==undefined&&Number.isFinite(Number(m.homeScore))&&Number.isFinite(Number(m.awayScore));
function generateGroupMatches(){
  if(state.matches.length)throw new Error('Os confrontos já foram gerados.');
  if(!officialDrawComplete())throw new Error('Conclua o sorteio oficial antes de gerar os confrontos.');
  const fixtures=[];
  const make=(stage,groupId,round,home,away)=>({
    id:uid(),stage,groupId:groupId||null,round,
    homeTeamId:home,awayTeamId:away,scheduledAt:null,
    status:'scheduled',homeScore:null,awayScore:null,goals:[]
  });
  if(state.teams.length===2){
    fixtures.push(make('final',null,1,state.teams[0].id,state.teams[1].id));
    return fixtures;
  }
  if(!state.groups.length)throw new Error('Gere os grupos antes de criar os confrontos.');
  state.groups.forEach(group=>{
    const ids=group.teamIds.filter(id=>state.teams.some(t=>t.id===id));
    if(ids.length<2)return;
    const rotation=[...ids];
    if(rotation.length%2)rotation.push(null);
    const rounds=rotation.length-1,half=rotation.length/2;
    for(let round=0;round<rounds;round++){
      for(let i=0;i<half;i++){
        const a=rotation[i],b=rotation[rotation.length-1-i];
        if(!a||!b)continue;
        const home=(round+i)%2===0?a:b,away=home===a?b:a;
        fixtures.push(make('group',group.id,round+1,home,away));
      }
      rotation.splice(1,0,rotation.pop());
    }
  });
  if(!fixtures.length)throw new Error('Não há equipes suficientes nos grupos para gerar partidas.');
  return fixtures;
}
function standingsForGroup(groupId,source=state){
  const group=(source.groups||[]).find(g=>g.id===groupId);
  if(!group)return [];
  const teams=(source.teams||[]).filter(t=>group.teamIds.includes(t.id));
  const pointsCfg=source.settings?.points||{win:3,draw:1,loss:0};
  const rows=teams.map(team=>({
    teamId:team.id,team,points:0,played:0,wins:0,draws:0,losses:0,
    goalsFor:0,goalsAgainst:0,goalDifference:0
  }));
  const byId=new Map(rows.map(row=>[row.teamId,row]));
  (source.matches||[]).filter(m=>m.stage==='group'&&m.groupId===groupId&&hasMatchScore(m)).forEach(match=>{
    const home=byId.get(match.homeTeamId),away=byId.get(match.awayTeamId);
    if(!home||!away)return;
    const hs=Number(match.homeScore),as=Number(match.awayScore);
    home.played++;away.played++;
    home.goalsFor+=hs;home.goalsAgainst+=as;
    away.goalsFor+=as;away.goalsAgainst+=hs;
    if(hs>as){home.wins++;away.losses++;home.points+=Number(pointsCfg.win??3);away.points+=Number(pointsCfg.loss??0);}
    else if(hs<as){away.wins++;home.losses++;away.points+=Number(pointsCfg.win??3);home.points+=Number(pointsCfg.loss??0);}
    else{home.draws++;away.draws++;home.points+=Number(pointsCfg.draw??1);away.points+=Number(pointsCfg.draw??1);}
  });
  rows.forEach(row=>row.goalDifference=row.goalsFor-row.goalsAgainst);
  rows.sort((a,b)=>b.points-a.points||b.wins-a.wins||b.goalDifference-a.goalDifference||b.goalsFor-a.goalsFor||a.team.name.localeCompare(b.team.name,'pt-BR'));
  return rows.map((row,index)=>({...row,position:index+1}));
}
function topScorers(source=state){
  const players=new Map((source.players||[]).map(p=>[p.id,p]));
  const teams=new Map((source.teams||[]).map(t=>[t.id,t]));
  const totals=new Map();
  (source.matches||[]).forEach(match=>(match.goals||[]).forEach(goal=>{
    if(!players.has(goal.playerId)||!teams.has(goal.teamId))return;
    const key=goal.playerId;
    if(!totals.has(key))totals.set(key,{playerId:key,player:players.get(key),teamId:goal.teamId,team:teams.get(goal.teamId),goals:0});
    const row=totals.get(key);row.goals++;row.teamId=goal.teamId;row.team=teams.get(goal.teamId);
  }));
  return [...totals.values()].sort((a,b)=>b.goals-a.goals||a.player.name.localeCompare(b.player.name,'pt-BR'));
}
function createHistoryArchive(endedAt=new Date().toISOString()){
  const finalMatch=[...state.matches].reverse().find(m=>m.stage==='final'&&m.status==='finished'&&hasMatchScore(m));
  const finalWinner=finalMatch?Number(finalMatch.homeScore)>Number(finalMatch.awayScore)?finalMatch.homeTeamId:Number(finalMatch.awayScore)>Number(finalMatch.homeScore)?finalMatch.awayTeamId:null:null;
  return {
    id:uid(),name:state.name,startedAt:state.lifecycle.startedAt,endedAt,
    teams:state.teams.map(t=>({id:t.id,name:t.name})),
    players:state.players.map(p=>({id:p.id,name:p.name})),
    draw:state.draw?{index:state.draw.index,queue:state.draw.queue.map(q=>({player:q.player,team:q.team}))}:null,
    settings:JSON.parse(JSON.stringify(state.settings)),
    groups:JSON.parse(JSON.stringify(state.groups)),
    matches:JSON.parse(JSON.stringify(state.matches.map(m=>({...m,goals:Array.isArray(m.goals)?m.goals:[]})))),
    knockout:JSON.parse(JSON.stringify(state.knockout)),
    championTeamId:state.knockout?.championTeamId||finalWinner
  };
}
function archiveCurrentChampionship(endedAt=new Date().toISOString()){
  const archive=createHistoryArchive(endedAt);
  state.history=[...(Array.isArray(state.history)?state.history:[]),archive].slice(-HISTORY_LIMIT);
  return archive;
}
function resetCompetition(){state.draw=null;state.groups=[];state.matches=[];state.knockout={rounds:[],championTeamId:null};state.lifecycle=normalizeLifecycle(null);}
// Equal headcounts first; minimize spread of technical averages with bounded swaps.
function createDraw(){
  const teamCount=state.teams.length;
  if(teamCount<2||teamCount>16)throw new Error('Configure entre 2 e 16 equipes.');
  if(state.players.length<teamCount)throw new Error('É necessário ter pelo menos um jogador por equipe.');
  const entries=state.players.map(p=>({...p,rating:Math.max(1,Math.min(5,Number(p.rating)||1))}));
  const totalPlayers=entries.length;
  const globalAverage=entries.reduce((sum,p)=>sum+p.rating,0)/totalPlayers;

  const metrics=(bins)=>{
    const averages=bins.map(b=>b.players.length?b.sum/b.players.length:0);
    const min=Math.min(...averages),max=Math.max(...averages);
    const deviations=averages.map(v=>Math.abs(v-globalAverage));
    return {
      range:max-min,
      worstDeviation:Math.max(...deviations),
      variance:averages.reduce((sum,v)=>sum+(v-globalAverage)**2,0)/averages.length
    };
  };
  const better=(a,b)=>{
    if(!b)return true;
    if(a.range<b.range-1e-9)return true;
    if(a.range>b.range+1e-9)return false;
    if(a.worstDeviation<b.worstDeviation-1e-9)return true;
    if(a.worstDeviation>b.worstDeviation+1e-9)return false;
    return a.variance<b.variance-1e-9;
  };

  let bestBins=null,bestMetrics=null;
  // Várias distribuições iniciais evitam depender de uma única ordem aleatória.
  // A busca local troca atletas de níveis diferentes entre equipes, preservando
  // a quantidade de jogadores por equipe e minimizando primeiro a diferença
  // entre as médias técnicas, depois o pior desvio e a variância geral.
  for(let attempt=0;attempt<36;attempt++){
    const teamOrder=shuffle(state.teams);
    const ordered=shuffle(entries).sort((a,b)=>b.rating-a.rating);
    const bins=teamOrder.map(team=>({id:team.id,players:[],sum:0}));
    ordered.forEach((player,index)=>{
      const round=Math.floor(index/teamCount);
      const position=index%teamCount;
      const binIndex=round%2===0?position:teamCount-1-position;
      const bin=bins[binIndex];
      bin.players.push(player);
      bin.sum+=player.rating;
    });

    for(let pass=0;pass<20;pass++){
      const current=metrics(bins);
      let chosen=null,chosenMetrics=current;
      const ratingIndexes=bins.map(bin=>{
        const indexes=new Map();
        bin.players.forEach((player,index)=>{
          if(!indexes.has(player.rating))indexes.set(player.rating,index);
        });
        return indexes;
      });
      for(let a=0;a<teamCount;a++){
        for(let b=a+1;b<teamCount;b++){
          for(const [ratingA,indexA] of ratingIndexes[a]){
            for(const [ratingB,indexB] of ratingIndexes[b]){
              if(ratingA===ratingB)continue;
              bins[a].sum+=ratingB-ratingA;
              bins[b].sum+=ratingA-ratingB;
              const candidate=metrics(bins);
              bins[a].sum-=ratingB-ratingA;
              bins[b].sum-=ratingA-ratingB;
              if(better(candidate,chosenMetrics)){
                chosenMetrics=candidate;
                chosen={a,b,indexA,indexB,ratingA,ratingB};
              }
            }
          }
        }
      }
      if(!chosen)break;
      const a=bins[chosen.a],b=bins[chosen.b];
      const playerA=a.players[chosen.indexA],playerB=b.players[chosen.indexB];
      a.players[chosen.indexA]=playerB;
      b.players[chosen.indexB]=playerA;
      a.sum+=chosen.ratingB-chosen.ratingA;
      b.sum+=chosen.ratingA-chosen.ratingB;
      if(chosenMetrics.range<=1e-9&&chosenMetrics.variance<=1e-9)break;
    }

    const finalMetrics=metrics(bins);
    if(better(finalMetrics,bestMetrics)){
      bestMetrics=finalMetrics;
      bestBins=bins.map(bin=>({...bin,players:[...bin.players]}));
    }
    if(bestMetrics.range<=1e-9&&bestMetrics.variance<=1e-9)break;
  }

  if(!bestBins)throw new Error('Não foi possível calcular a distribuição dos times.');
  return {
    index:0,
    queue:shuffle(bestBins.flatMap(bin=>shuffle(bin.players).map(player=>({player:player.id,team:bin.id}))))
  };
}

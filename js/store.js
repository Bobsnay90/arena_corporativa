'use strict';
const KEY='arena-v01-local';
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const competitionDefaults=()=>({
  settings:{
    format:'single_round_robin',
    points:{win:3,draw:1,loss:0},
    tiebreakers:['points','wins','goal_difference','goals_for','head_to_head','draw']
  },
  groups:[],
  matches:[],
  knockout:{rounds:[],championTeamId:null}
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
state.groups=Array.isArray(state.groups)?state.groups:[];
state.matches=Array.isArray(state.matches)?state.matches:[];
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
const avatar=p=>officialImage(p.photo)?`<img class="avatar" src="${esc(officialImage(p.photo))}" alt="">`:`<span class="avatar">${esc(initial(p.name))}</span>`;
const crest=(t,i=0)=>officialImage(t.crest)?`<img class="crest" src="${esc(officialImage(t.crest))}" alt="Escudo">`:`<span class="crest">${String.fromCharCode(65+i)}</span>`;
const rated=()=>typeof cloudEnabled!=='undefined'&&cloudEnabled&&role==='fan'?Number(state.evaluatedCount||0):state.players.filter(p=>p.rating>=1&&p.rating<=5).length;
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function createDraw(){const order=shuffle(state.teams),size=state.players.length,n=order.length,cap=Object.fromEntries(order.map((t,i)=>[t.id,Math.floor(size/n)+(i<size%n?1:0)])),bins=Object.fromEntries(order.map(t=>[t.id,{score:0,count:0}]));const result=[];for(const p of shuffle(state.players).sort((a,b)=>b.rating-a.rating)){const candidates=shuffle(order).filter(t=>bins[t.id].count<cap[t.id]);candidates.sort((a,b)=>(bins[a.id].score/cap[a.id])-(bins[b.id].score/cap[b.id]));const t=candidates[0];bins[t.id].score+=p.rating;bins[t.id].count++;result.push({player:p.id,team:t.id})}return {queue:shuffle(result),index:0}}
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
  if(Number(state.draw.index)<queue.length)return false;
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

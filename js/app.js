'use strict';
const $=id=>document.getElementById(id);let role='admin',current='home',tab=0,busy=false,toastTimer,focusBefore,selectedHistoryId=null;
let autoDrawRunning=false,autoDrawStopRequested=false,autoDrawWaitTimer=null,autoDrawWaitResolve=null;
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4500)}
function render(){const menu=menus.find(m=>m.id===current);$('breadcrumb').textContent=menu.name;$('nav').innerHTML=menus.filter(m=>role==='admin'||m.id!=='org').map(m=>`<button class="${m.id===current?'active':''}" data-go="${m.id}" ${m.id===current?'aria-current="page"':''}>${svg(m.icon)}${m.name}</button>`).join('');$('page').innerHTML=renderers[current]();if(current==='players')applyPlayerFilters();}
function applyPlayerFilters(){const list=$('playerList');if(!list)return;const query=($('playerSearch')?.value||'').trim().toLocaleLowerCase('pt-BR'),rating=$('playerRating')?.value||'all',status=$('playerStatus')?.value||'all',sort=$('playerSort')?.value||'name-asc';const rows=[...list.querySelectorAll('[data-player-row]')];let visible=0;rows.forEach(row=>{const name=(row.dataset.name||'').toLocaleLowerCase('pt-BR'),score=Number(row.dataset.rating||0);const matchesName=!query||name.includes(query),matchesRating=rating==='all'||score===Number(rating),matchesStatus=status==='all'||(status==='evaluated'?score>0:score===0);row.hidden=!(matchesName&&matchesRating&&matchesStatus);if(!row.hidden)visible++;});rows.sort((a,b)=>{const an=a.dataset.name||'',bn=b.dataset.name||'',ar=Number(a.dataset.rating||0),br=Number(b.dataset.rating||0);if(sort==='name-desc')return bn.localeCompare(an,'pt-BR');if(sort==='rating-desc')return br-ar||an.localeCompare(bn,'pt-BR');if(sort==='rating-asc')return ar-br||an.localeCompare(bn,'pt-BR');return an.localeCompare(bn,'pt-BR')}).forEach(row=>list.appendChild(row));const count=$('playerFilterCount');if(count)count.textContent=`${visible} ${visible===1?'atleta':'atletas'}`;const noResults=$('playerNoResults');if(noResults)noResults.hidden=visible>0||rows.length===0;}
function clearPlayerFilters(){['playerSearch','playerRating','playerStatus','playerSort'].forEach(id=>{const field=$(id);if(field)field.value=id==='playerSort'?'name-asc':'all'});if($('playerSearch'))$('playerSearch').value='';applyPlayerFilters();}
function navigate(id,t=0){if(busy||!menus.some(m=>m.id===id)||role==='fan'&&id==='org')return;const menu=menus.find(m=>m.id===id),availableTabs=tabsFor(menu);if(availableTabs.length&&!availableTabs.some(x=>x.i===t))t=availableTabs[0].i;else if(!availableTabs.length)t=0;const changed=current!==id;const apply=()=>{current=id;tab=t;render();$('page').classList.remove('page-in');void $('page').offsetWidth;$('page').classList.add('page-in');$('sidebar').classList.remove('open');$('mobile').setAttribute('aria-expanded','false');window.scrollTo(0,0);$('page').focus({preventScroll:true})};if(changed&&!matchMedia('(prefers-reduced-motion: reduce)').matches){busy=true;$('curtain').classList.add('play');setTimeout(apply,235);setTimeout(()=>{$('curtain').classList.remove('play');busy=false},550)}else apply()}
function enter(){ $('login').hidden=true;$('app').hidden=false;$('profile-name').textContent=role==='admin'?'Organização':'Torcedor';$('profile-icon').textContent=role==='admin'?'AD':'TO';current='home';tab=0;render();$('page').classList.add('page-in')}
function addPlayer(name,photo='',rating=0){name=name.trim();if(!name||name.length>100||state.players.some(p=>normalized(p.name)===normalized(name)))return false;state.players.push({id:uid(),name,photo,rating});return true}
async function next(){
  if(role!=='admin'||cupEnded()||!state.draw||state.draw.index>=state.draw.queue.length||!$('overlay').hidden)return;
  const x=state.draw.queue[state.draw.index],p=state.players.find(p=>p.id===x.player),t=state.teams.find(t=>t.id===x.team);
  if(!p||!t)return toast('Dados inconsistentes.');
  state.draw.index++;
  if(!await saveOfficial()){if(!cloudEnabled)state.draw.index--;return}
  render();
  focusBefore=document.activeElement;
  const autoControls=autoDrawRunning?`<p class="draw-auto-countdown">PRÓXIMA REVELAÇÃO EM ATÉ 4 SEGUNDOS</p><div class="actions"><button type="button" class="ghost danger" data-action="stop-auto-draw">Parar sorteio automático</button></div>`:`<div class="actions"><button class="primary" id="closeReveal">${state.draw.index===state.draw.queue.length?'Ver escalação final':'Voltar ao campo'} ↗</button></div>`;
  $('reveal').innerHTML=`<span class="kicker">CONVOCAÇÃO ${state.draw.index} / ${state.draw.queue.length}</span>${avatar(p)}<h2>${esc(p.name)}</h2><p>Você vai defender o time</p>${crest(t,state.teams.indexOf(t))}<h3>${esc(t.name)}</h3>${autoControls}`;
  $('overlay').hidden=false;$('app').inert=true;
  if(!autoDrawRunning)$('closeReveal').focus();
}
async function prepareOfficialDraw(){
  if(role!=='admin'||cupEnded())return false;
  if(state.draw)return true;
  if(state.players.length<state.teams.length||rated()!==state.players.length||state.teams.some(t=>!t.name.trim())||new Set(state.teams.map(t=>normalized(t.name))).size!==state.teams.length){
    toast('Confira o número de atletas, avaliações e nomes distintos das equipes.');return false;
  }
  const previous=state.draw;
  try{state.draw=plannedOfficialDraw()}catch(err){toast(err.message||'Não foi possível equilibrar as equipes.');return false}
  if(!await saveOfficial()){if(!cloudEnabled)state.draw=previous;return false}
  resetDrawRules();
  drawRulesScreenOpen=false;
  return true;
}
function waitAutoReveal(ms){
  return new Promise(resolve=>{
    autoDrawWaitResolve=resolve;
    autoDrawWaitTimer=setTimeout(()=>{autoDrawWaitTimer=null;autoDrawWaitResolve=null;resolve()},ms);
  });
}
function stopAutoDraw(){
  autoDrawStopRequested=true;
  if(autoDrawWaitTimer){clearTimeout(autoDrawWaitTimer);autoDrawWaitTimer=null;const resolve=autoDrawWaitResolve;autoDrawWaitResolve=null;resolve?.();}
}
async function runAutoDraw(){
  if(autoDrawRunning||role!=='admin'||cupEnded()||!state.draw||state.draw.index>=state.draw.queue.length)return;
  autoDrawRunning=true;autoDrawStopRequested=false;render();
  let completed=false,stopped=false;
  try{
    while(state.draw&&state.draw.index<state.draw.queue.length){
      const before=state.draw.index;
      await next();
      if(!state.draw||state.draw.index===before)break;
      await waitAutoReveal(4000);
      const finished=state.draw.index>=state.draw.queue.length;
      if(autoDrawStopRequested){stopped=!finished;if(!$('overlay').hidden)closeReveal();break;}
      if(finished){completed=true;autoDrawRunning=false;if(!$('overlay').hidden)closeReveal();break;}
      if(!$('overlay').hidden)closeReveal();
    }
  }finally{
    autoDrawRunning=false;
    if(autoDrawWaitTimer){clearTimeout(autoDrawWaitTimer);autoDrawWaitTimer=null;}
    autoDrawWaitResolve=null;
    autoDrawStopRequested=false;
    if(!$('overlay').hidden)closeReveal();
    render();
    if(completed||state.draw?.index===state.draw?.queue?.length)toast('Sorteio automático concluído.');
    else if(stopped)toast('Sorteio automático pausado. Você pode continuar manualmente.');
    else if(state.draw?.index<(state.draw?.queue?.length||0))toast('Sorteio automático interrompido. Você pode continuar de onde parou.');
  }
}
async function revealAllRemaining(){
  if(!await prepareOfficialDraw())return;
  if(state.draw.index>=state.draw.queue.length)return toast('Todos os jogadores já foram revelados.');
  const previous=state.draw.index;
  state.draw.index=state.draw.queue.length;
  if(!await saveOfficial()){if(!cloudEnabled)state.draw.index=previous;return}
  render();navigate('draw',2);toast('Sorteio concluído. Todos os elencos estão disponíveis.');
}
function closeReveal(){if($('overlay').hidden)return;$('overlay').hidden=true;$('app').inert=false;if(state.draw.index===state.draw.queue.length)navigate('draw',2);else document.querySelector('[data-action=next]')?.focus()}
async function action(a,el){
  if(cloudPending)return;
  if(a==='view-photo'){openPhoto(el);return}
  if(a==='close-photo'){ $('photoDialog').close();return}
  if(a==='close-player-dialog'){ $('playerDialog').close();return}
  if(a==='stop-auto-draw'){stopAutoDraw();return}
  if(a==='view-history'){selectedHistoryId=el.dataset.id||null;navigate('cup',6);return}
  if(a==='history-back'){selectedHistoryId=null;navigate('cup',6);return}
  if(a==='clearPlayerFilters'){clearPlayerFilters();return}
  if(a==='quick-add'){if(state.quickDraft.length>=200)return toast('Limite de 200 jogadores por sorteio rápido.');state.quickResult=null;state.quickDraft.push({id:uid(),name:'',rating:0});saveQuick();render();const fields=document.querySelectorAll('[data-quick-name]');fields[fields.length-1]?.focus();return}
  if(a==='quick-remove'){if(state.quickDraft.length<=2)return toast('O sorteio precisa ter pelo menos dois jogadores.');state.quickDraft=state.quickDraft.filter(p=>p.id!==el.dataset.id);state.quickResult=null;saveQuick();render();return}
  if(a==='quick-run'){
    const draft=state.quickDraft.map(p=>({...p,name:p.name.trim()}));
    if(draft.some(p=>!p.name))return toast('Preencha o nome de todos os jogadores ou remova as linhas vazias.');
    if(draft.some(p=>p.rating<1||p.rating>5))return toast('Selecione o nível técnico de todos os jogadores.');
    const seen=new Set();for(const p of draft){const key=normalized(p.name);if(seen.has(key))return toast(`O nome “${p.name}” está duplicado.`);seen.add(key)}
    const teamCount=Number(state.quickTeamCount);if(teamCount<2||teamCount>16)return toast('Selecione entre 2 e 16 times.');if(draft.length<teamCount)return toast(`Adicione pelo menos ${teamCount} jogadores para formar os times.`);
    const previous=state.quickResult;state.quickResult={createdAt:new Date().toISOString(),teamCount,playerCount:draft.length,teams:balanceQuickTeams(draft,teamCount)};
    if(!saveQuick()){state.quickResult=previous;return}render();toast('Sorteio rápido concluído. Equipes equilibradas!');setTimeout(()=>$('quickResult')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}),80);return;
  }
  if(a==='quick-csv'){if(!state.quickResult)return;const q=s=>'"'+String(s).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const rows=[['Time','Jogador','Nível técnico (estrelas)'].map(q).join(';'),...state.quickResult.teams.flatMap(t=>t.players.map(p=>[t.name,p.name,p.rating].map(q).join(';')))];download('sorteio-rapido.csv','\ufeff'+rows.join('\r\n'),'text/csv;charset=utf-8');return}
  if(a==='quick-edit'){document.querySelector('.quick-builder')?.scrollIntoView({behavior:'smooth',block:'start'});document.querySelector('[data-quick-name]')?.focus({preventScroll:true});return}
  if(role!=='admin')return;
  if(cupEnded()&&!['csv','backup','template','cup-new'].includes(a))return toast('Campeonato encerrado. Dados oficiais preservados.');
  if(a.startsWith('adjust-')){await handleAdjustmentAction(a);return}
  if(a==='edit-player'){openPlayerEditor(el);return}
  if(a==='cup-start'){if(!canStartCup())return toast('Conclua todas as avaliações e o sorteio oficial.');if(!confirm('Iniciar o campeonato agora?'))return;state.lifecycle={status:'active',startedAt:new Date().toISOString(),endedAt:null};if(await saveOfficial()){render();toast('Campeonato iniciado.')}return;}
  if(a==='cup-end'){
    if(!cupActive())return toast('Inicie o campeonato antes de encerrá-lo.');
    if(!confirm('Encerrar o campeonato definitivamente? O histórico completo, os placares e a artilharia serão arquivados.'))return;
    const previousHistory=JSON.parse(JSON.stringify(state.history||[])),previousLifecycle={...state.lifecycle},endedAt=new Date().toISOString();
    archiveCurrentChampionship(endedAt);
    state.lifecycle={...state.lifecycle,status:'ended',endedAt};
    if(await saveOfficial()){selectedHistoryId=state.history[state.history.length-1]?.id||null;render();toast('Campeonato encerrado e arquivado no histórico.')}
    else if(!cloudEnabled){state.history=previousHistory;state.lifecycle=previousLifecycle;}
    return;
  }
  if(a==='cup-new'){
    if(!cupEnded())return toast('Encerre o campeonato atual antes de iniciar outro.');
    if(!confirm('Preparar um novo campeonato? O histórico anterior será mantido. Jogadores e equipes serão preservados, mas sorteio, grupos e partidas serão reiniciados.'))return;
    const previous=officialSnapshot();resetCompetition();selectedHistoryId=null;
    if(!await saveOfficial()){if(!cloudEnabled)applyOfficial(previous);return}
    render();toast('Novo campeonato preparado. Confira os participantes e faça um novo sorteio.');return;
  }
  if(a==='generate-matches'){
    if(!cupActive())return toast('Inicie o campeonato antes de gerar os confrontos.');
    let fixtures;try{fixtures=generateGroupMatches()}catch(err){return toast(err.message)}
    const previous=state.matches;state.matches=fixtures;
    if(!await saveOfficial()){if(!cloudEnabled)state.matches=previous;return}
    render();toast(`${fixtures.length} confrontos gerados com sucesso.`);return;
  }
  if(a==='finish-match'||a==='reopen-match'){
    if(!cupActive())return toast('O campeonato precisa estar em andamento.');
    const match=state.matches.find(m=>m.id===el.dataset.id);if(!match)return;
    const previous=JSON.parse(JSON.stringify(match));
    if(a==='finish-match'){if(!hasMatchScore(match)){match.homeScore=0;match.awayScore=0;}match.status='finished';}
    else match.status='live';
    if(!await saveOfficial()){if(!cloudEnabled)Object.assign(match,previous);return}
    render();toast(a==='finish-match'?'Partida finalizada. Classificação atualizada.':'Partida reaberta para correções.');return;
  }
  if(a==='remove-goal'){
    if(!cupActive())return toast('O campeonato precisa estar em andamento.');
    const match=state.matches.find(m=>m.id===el.dataset.matchId);if(!match)return;
    const index=(match.goals||[]).findIndex(g=>g.id===el.dataset.goalId);if(index<0)return;
    const previous=JSON.parse(JSON.stringify(match)),[goal]=match.goals.splice(index,1);
    // Decrementa um gol do placar correspondente.
    if(goal.teamId===match.homeTeamId)match.homeScore=Math.max(0,(Number(previous.homeScore)||0)-1);
    if(goal.teamId===match.awayTeamId)match.awayScore=Math.max(0,(Number(previous.awayScore)||0)-1);
    if(match.status==='scheduled')match.status='live';
    if(!await saveOfficial()){if(!cloudEnabled)Object.assign(match,previous);return}
    render();toast('Gol removido e placar atualizado.');return;
  }
  switch(a){case 'demo':if(state.draw)return;for(let i=1;i<=16;i++)addPlayer('Atleta demonstrativo '+String(i).padStart(2,'0'),'',1+(i%5));if(!await saveOfficial())return;render();toast('Exemplo fictício adicionado.');break;case 'template':download('modelo-inscritos.txt','Nome do jogador 01\nNome do jogador 02\n');break;case 'remove':{if(!canRestructure())return toast('Não é possível alterar elencos com resultados registrados.');const p=state.players.find(p=>p.id===el.dataset.id);if(!p||!confirm('Excluir '+p.name+'?'+resetWarning()))return;state.players=state.players.filter(x=>x!==p);if(state.draw||cupActive()||state.groups.length||state.matches.length)resetCompetition();if(!await saveOfficial())return;render();toast('Atleta excluído.');break;}case 'start':if(!await prepareOfficialDraw())return;await next();break;case 'start-auto':case 'auto-draw':if(!await prepareOfficialDraw())return;await runAutoDraw();break;case 'start-all':case 'draw-all':await revealAllRemaining();break;case 'next':next();break;case 'reset':{if(!canRestructure())return toast('Não é possível refazer o sorteio com resultados registrados.');const hasStages=state.groups.length||state.matches.length||state.knockout?.rounds?.length;const message=(cupActive()?'O campeonato voltará à preparação. ':'')+(hasStages?'Descartar o sorteio? Atletas e equipes serão mantidos, mas grupos, partidas e mata-mata também serão reiniciados.':'Descartar o sorteio? Os atletas e as equipes serão mantidos.');if(confirm(message)){const previous={...officialSnapshot()};resetCompetition();if(!await saveOfficial()){if(!cloudEnabled)Object.assign(state,previous);return}render();toast('Sorteio reiniciado.')}break;}case 'csv':{const q=s=>'"'+String(s).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const rows=revealed().map(x=>[state.teams.find(t=>t.id===x.team).name,state.players.find(p=>p.id===x.player).name].map(q).join(';'));download('resultado-sorteio.csv','\ufeffTime;Jogador\r\n'+rows.join('\r\n'),'text/csv;charset=utf-8');break}case 'generate-groups':{
  const plan=competitionPlan(state.teams.length);
  if(plan.mode!=='groups')return toast('Com duas equipes, a competição segue para final direta.');
  if(!officialDrawComplete())return toast('Conclua o sorteio oficial antes de gerar os grupos.');
  if(state.matches.length)return toast('Os grupos não podem ser reorganizados depois da criação das partidas.');
  if(state.groups.length&&!confirm('Reorganizar os grupos automaticamente? A distribuição manual atual será substituída.'))return;
  const previous={groups:JSON.parse(JSON.stringify(state.groups)),matches:JSON.parse(JSON.stringify(state.matches)),knockout:JSON.parse(JSON.stringify(state.knockout))};
  try{state.groups=generateGroups();state.matches=[];state.knockout={rounds:[],championTeamId:null};}
  catch(err){return toast(err.message)}
  if(!await saveOfficial()){if(!cloudEnabled){state.groups=previous.groups;state.matches=previous.matches;state.knockout=previous.knockout;}return}
  render();toast('Grupos gerados e salvos com sucesso.');break;
}case 'backup':download('arena-backup.json',JSON.stringify(cloudEnabled?officialSnapshot():state,null,2),'application/json');break}}
document.addEventListener('input',e=>{if(e.target.id==='playerSearch')applyPlayerFilters();if(e.target.dataset.quickName){const p=state.quickDraft.find(p=>p.id===e.target.dataset.quickName);if(p){p.name=e.target.value;state.quickResult=null;$('quickResult')?.remove();const count=state.quickDraft.filter(x=>x.name.trim()).length;if($('quickPlayerCount'))$('quickPlayerCount').textContent=`${count} cadastrados`;saveQuick()}}});
document.addEventListener('click',async e=>{if(cloudPending)return;const r=e.target.closest('[data-role]');if(r){role=r.dataset.role;document.querySelectorAll('[data-role]').forEach(x=>x.classList.toggle('selected',x===r));updateLogin();return}const g=e.target.closest('[data-go]');if(g){navigate(g.dataset.go,Number(g.dataset.gotab||0));return}const t=e.target.closest('[data-tab]');if(t){navigate(current,Number(t.dataset.tab));return}const b=e.target.closest('[data-action]');if(b){action(b.dataset.action,b);return}const quickRate=e.target.closest('[data-quick-rate]');if(quickRate){const p=state.quickDraft.find(x=>x.id===quickRate.dataset.id);if(p){p.rating=Number(quickRate.dataset.quickRate);state.quickResult=null;$('quickResult')?.remove();const row=quickRate.closest('[data-quick-row]');row.querySelectorAll('[data-quick-rate]').forEach(x=>{const on=Number(x.dataset.quickRate)<=p.rating;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(Number(x.dataset.quickRate)===p.rating))});const label=row.querySelector('[data-quick-rating-label]');if(label)label.textContent=`${p.rating} de 5 estrelas`;saveQuick()}return}const rate=e.target.closest('[data-rate]');if(rate&&role==='admin'&&!state.draw&&!cupEnded()){const p=state.players.find(x=>x.id===rate.dataset.id);if(p){p.rating=Number(rate.dataset.rate);if(!await saveOfficial())return;render()}}if(e.target.id==='closeReveal')closeReveal()});
$('enter').onclick=()=>cloudEnabled?startCloud():enter();updateLogin();$('logout').onclick=async()=>{if(busy||cloudPending||autoDrawRunning)return;resetDrawRules();drawRulesScreenOpen=false;if(cloudEnabled){cloudPending=true;try{await stopCloud()}finally{cloudPending=false}};$('app').hidden=true;$('login').hidden=false};$('mobile').onclick=()=>{$('sidebar').classList.toggle('open');$('mobile').setAttribute('aria-expanded',String($('sidebar').classList.contains('open')))};$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch(e){toast('Tela cheia indisponível neste navegador.')}};
document.addEventListener('keydown',e=>{if($('photoDialog').open||$('playerDialog').open)return;if(!$('overlay').hidden){if(e.key==='Escape'){if(autoDrawRunning)stopAutoDraw();else closeReveal()}if(e.key==='Tab'){e.preventDefault();const close=$('closeReveal');if(close)close.focus()}}else if(e.key==='Escape'){$('sidebar').classList.remove('open');$('mobile').setAttribute('aria-expanded','false')}});
document.addEventListener('submit',async e=>{e.preventDefault();if(role!=='admin'||cloudPending||cupEnded())return;const f=e.target;
if(f.matches('[data-score-form]')){
  if(!cupActive())return toast('O campeonato precisa estar em andamento para lançar placares.');
  const match=state.matches.find(m=>m.id===f.dataset.matchId);if(!match)return;
  const homeScore=Number(f.elements.homeScore.value),awayScore=Number(f.elements.awayScore.value);
  if(!Number.isInteger(homeScore)||!Number.isInteger(awayScore)||homeScore<0||awayScore<0||homeScore>99||awayScore>99)return toast('Informe placares inteiros entre 0 e 99.');
  const previous=JSON.parse(JSON.stringify(match));match.homeScore=homeScore;match.awayScore=awayScore;if(match.status==='scheduled')match.status='live';
  if(!await saveOfficial()){if(!cloudEnabled)Object.assign(match,previous);return}
  render();toast('Placar salvo. Classificação atualizada automaticamente.');return;
}
if(f.matches('[data-goal-form]')){
  if(!cupActive())return toast('O campeonato precisa estar em andamento para registrar gols.');
  const match=state.matches.find(m=>m.id===f.dataset.matchId);if(!match||match.status==='finished')return toast('Esta partida não está disponível para novos gols.');
  const teamId=f.elements.teamId.value,playerId=f.elements.playerId.value,minuteRaw=f.elements.minute.value.trim();
  const assignment=(state.draw?.queue||[]).find(q=>q.player===playerId);
  if(![match.homeTeamId,match.awayTeamId].includes(teamId)||!assignment||assignment.team!==teamId)return toast('Selecione um jogador que pertença à equipe escolhida.');
  const minute=minuteRaw?Number(minuteRaw):null;if(minuteRaw&&(!Number.isInteger(minute)||minute<1||minute>130))return toast('O minuto deve estar entre 1 e 130.');
  const previous=JSON.parse(JSON.stringify(match));if(!Array.isArray(match.goals))match.goals=[];
  match.goals.push({id:uid(),teamId,playerId,minute,createdAt:new Date().toISOString()});
  if(match.homeScore==null)match.homeScore=0;if(match.awayScore==null)match.awayScore=0;
  if(teamId===match.homeTeamId)match.homeScore++;else match.awayScore++;
  match.status='live';
  if(!await saveOfficial()){if(!cloudEnabled)Object.assign(match,previous);return}
  render();toast('Gol registrado! Placar, classificação e artilharia atualizados.');return;
}
if(f.id==='editPlayerForm'){const p=state.players.find(p=>p.id===f.dataset.id),name=f.elements.name.value.trim();if(!p||!name||name.length>100||state.players.some(x=>x!==p&&normalized(x.name)===normalized(name)))return toast('Nome inválido ou já cadastrado.');p.name=name;if(await saveOfficial()){ $('playerDialog').close();render();toast('Nome atualizado.');}return;}if(f.id==='playerForm'&&!state.draw){const name=f.elements.name.value,photo=f.elements.photo.files[0];try{const data=photo?await uploadOfficialImage(photo):'';if(state.draw||cupEnded()||role!=='admin'||$('app').hidden||cloudPending)return;if(!addPlayer(name,data))return toast('Nome inválido ou já cadastrado.');if(!await saveOfficial())return;render();toast('Atleta cadastrado.')}catch(err){toast(err.message)}}else if(f.id==='nameForm'){state.name=f.elements.name.value.trim()||state.name;if(!await saveOfficial())return;render();toast('Nome atualizado.')}});
document.addEventListener('change',async e=>{if(['playerRating','playerStatus','playerSort'].includes(e.target.id)){applyPlayerFilters();return}const x=e.target;
if(x.name==='teamId'&&x.closest('[data-goal-form]')){
  const form=x.closest('[data-goal-form]'),players=form.elements.playerId,teamId=x.value;
  [...players.options].forEach(option=>{if(!option.value)return;option.hidden=option.dataset.team!==teamId;option.disabled=option.dataset.team!==teamId;});
  if(players.selectedOptions[0]?.disabled)players.value='';
  return;
}
if(x.id==='quickTeamCount'){state.quickTeamCount=Math.max(2,Math.min(16,Number(x.value)||2));state.quickResult=null;saveQuick();render();return}
if(x.dataset.groupMove){
  if(role!=='admin'||cloudPending||cupEnded())return;
  if(state.matches.length)return toast('A distribuição não pode ser alterada após a criação das partidas.');
  const teamId=x.dataset.groupMove,target=state.groups.find(g=>g.id===x.value);
  if(!target)return;
  const previous=JSON.parse(JSON.stringify(state.groups));
  state.groups.forEach(g=>g.teamIds=g.teamIds.filter(id=>id!==teamId));
  target.teamIds.push(teamId);
  if(!await saveOfficial()){if(!cloudEnabled)state.groups=previous;return}
  render();toast('Equipe movida para '+target.name+'.');return;
}
if(role!=='admin'||cupEnded()||cloudPending)return;try{if(x.id==='teamCount'){const n=Number(x.value);if(!Number.isInteger(n)||n<2||n>16||!canRestructure())return render();if(n===state.teams.length)return;if(!confirm('Alterar para '+n+' equipes?'+(n<state.teams.length?' As últimas equipes serão removidas.':'')+resetWarning()))return render();while(state.teams.length<n){let name='Time '+String.fromCharCode(65+state.teams.length),j=2,base=name;while(state.teams.some(t=>normalized(t.name)===normalized(name)))name=base+' '+j++;state.teams.push({id:uid(),name,crest:''});}state.teams.length=n;resetCompetition();if(!await saveOfficial())return;render();toast('Quantidade atualizada. Realize um novo sorteio oficial.');}else if(x.dataset.teamname){if(state.draw)return;const t=state.teams.find(t=>t.id===x.dataset.teamname),name=x.value.trim();if(!name||state.teams.some(a=>a!==t&&normalized(a.name)===normalized(name))){toast('Informe um nome distinto.');return render()}t.name=name;if(!await saveOfficial())return;render()}else if(x.dataset.photo||x.dataset.crest){if(x.dataset.crest&&state.draw)return;if(!x.files[0])return;const session=cloudSession,p=x.dataset.photo?state.players.find(p=>p.id===x.dataset.photo):state.teams.find(t=>t.id===x.dataset.crest);if(!p)return;const data=await uploadOfficialImage(x.files[0]);if(cupEnded()||role!=='admin'||$('app').hidden||cloudPending||session!==cloudSession||(x.dataset.crest&&state.draw)||!(x.dataset.photo?state.players:state.teams).includes(p))return;p[x.dataset.photo?'photo':'crest']=data;if(!await saveOfficial())return;render()}else if(x.id==='import'&&x.files[0]){if(state.draw)return;const file=x.files[0];if(file.size>1e6)return toast('Arquivo muito grande.');const raw=(await file.text()).replace(/^\ufeff/,'');if(state.draw||cupEnded()||role!=='admin'||$('app').hidden||cloudPending)return;let added=0,skipped=0;for(let line of raw.split(/\r?\n/)){line=line.trim();if(!line)continue;let names=line.split(/[;,]/);for(let name of names){name=name.trim().replace(/^"|"$/g,'');if(/^(nome|jogador|nome do jogador|atleta)$/i.test(name))continue;if(addPlayer(name))added++;else skipped++}}if(!await saveOfficial())return;render();toast(`${added} atleta(s) adicionado(s); ${skipped} ignorado(s).`)}}catch(err){toast(err.message)}});

function resetWarning(){return (state.draw||state.groups.length||state.matches.length||cupActive())?' O sorteio anterior, grupos e partidas serão descartados. Todos os demais atletas e avaliações serão mantidos. Será necessário refazer o sorteio'+(cupActive()?' e iniciar o campeonato novamente':'')+'.':'';}
function openPlayerEditor(el){if(role!=='admin'||cupEnded())return;const p=state.players.find(p=>p.id===el.dataset.id);if(!p)return;const f=$('editPlayerForm');f.dataset.id=p.id;f.elements.name.value=p.name;$('playerDialog').showModal();f.elements.name.focus();}
function openPhoto(el){const p=state.players.find(p=>p.id===el.dataset.id);const src=p&&officialImage(p.photo);if(!src)return;const d=$('photoDialog');$('photoDialogTitle').textContent=p.name;$('photoLarge').src=src;$('photoLarge').alt='Fotografia de '+p.name;d.showModal();}
$('photoDialog').addEventListener('click',e=>{if(e.target===$('photoDialog'))$('photoDialog').close()});
$('photoDialog').addEventListener('close',()=>{$('photoLarge').removeAttribute('src')});

// Invalidate previews on rule changes; search only filters visible rows.
document.addEventListener('change',e=>{const f=e.target.closest('#adjustForm');if(f&&e.target.id!=='adjustSearch')clearAdjustmentPreview(f);});
document.addEventListener('input',e=>{if(e.target.id==='adjustSearch'){const q=e.target.value.trim().toLocaleLowerCase('pt-BR');document.querySelectorAll('[data-adjust-row]').forEach(row=>row.hidden=!row.dataset.name.includes(q));}});

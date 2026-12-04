'use strict';
// Optional constraints for a new official draw. Rules stay in the organizer session.
const canAdjustDraw=()=>state.lifecycle.status==='preparation'&&!state.draw&&!state.matches.length;
function adjustedDrawStats(queue,players=state.players,teams=state.teams){
  const byPlayer=new Map(players.map(p=>[p.id,p])), byTeam=new Map(teams.map(t=>[t.id,[]]));
  for(const q of queue)if(byTeam.has(q.team)&&byPlayer.has(q.player))byTeam.get(q.team).push(byPlayer.get(q.player));
  const rows=teams.map(t=>{const roster=byTeam.get(t.id),sum=roster.reduce((s,p)=>s+Number(p.rating),0);return {team:t,roster,count:roster.length,average:roster.length?sum/roster.length:0};});
  return {rows,spread:Math.max(...rows.map(r=>r.average))-Math.min(...rows.map(r=>r.average))};
}
function planAdjustedDraw(players,teams,originalQueue,{fixed=[],captains=[],spreadOneStar=false}={}){
  const n=teams.length,N=players.length;
  if(n<2||n>16||N<n||players.some(p=>!Number.isInteger(p.rating)||p.rating<1||p.rating>5))throw Error('Confira os times e as avaliações de todos os jogadores.');
  const playerMap=new Map(players.map(p=>[p.id,p])), teamMap=new Map(teams.map((t,i)=>[t.id,i]));
  const pins=new Map(fixed.map(x=>[x.player,x.team])), capSet=new Set(captains), original=new Map(originalQueue.map(q=>[q.player,q.team]));
  if(pins.size!==fixed.length||[...pins].some(([p,t])=>!playerMap.has(p)||!teamMap.has(t))||[...capSet].some(p=>!playerMap.has(p)))throw Error('Seleção inválida. Confira jogadores e equipes.');
  if(capSet.size>n)throw Error(`Selecione até ${n} capitães para que não fiquem juntos.`);
  if(!pins.size&&!capSet.size&&!spreadOneStar)throw Error('Selecione ao menos uma regra de ajuste.');
  const category=p=>(capSet.has(p.id)?1:0)|(spreadOneStar&&p.rating===1?2:0);
  const entries=players.map(p=>({...p,cat:category(p)}));
  const floor=Math.floor(N/n),extra=N%n,ceil=floor+(extra?1:0);
  const stars=entries.filter(p=>p.cat&2).length, starMin=Math.floor(stars/n),starMax=Math.ceil(stars/n);
  const pinned=teams.map(()=>[]), free=[[],[],[],[]];
  for(const p of entries){if(pins.has(p.id))pinned[teamMap.get(pins.get(p.id))].push(p);else free[p.cat].push(p);}
  const countCategory=(ps,bit)=>ps.filter(p=>p.cat&bit).length;
  const caps=pinned.map(ps=>countCategory(ps,1)),ones=pinned.map(ps=>countCategory(ps,2));
  if(pinned.some(ps=>ps.length>ceil))throw Error('Há mais jogadores fixos em um time do que o limite de atletas permitido.');
  if(caps.some(v=>v>1))throw Error('Dois capitães selecionados foram fixados no mesmo time. Altere uma das escolhas.');
  if(ones.some(v=>v>starMax))throw Error('Há jogadores de 1 estrela demais fixados no mesmo time para cumprir a regra de distribuição.');
  // Exact feasibility: enumerate possible team-size and category counts, then solve the small count allocation with memoization.
  const options=teams.map((t,i)=>{
    const out=[];
    for(const target of new Set([floor,ceil]))for(let c=caps[i];c<=Math.min(1,capSet.size);c++)for(let s=starMin;s<=starMax;s++)for(let b=0;b<=1;b++){
      const nc=c-caps[i],ns=s-ones[i], slots=target-pinned[i].length;
      if(nc<0||ns<0||slots<0||b>nc||b>ns)continue;
      const need=[slots-nc-ns+b,nc-b,ns-b,b];
      if(need.some((v,j)=>v<0||v>free[j].length))continue;
      out.push({target,need,extra:target-floor});
    }
    return out;
  });
  function allocate(random){
    const memo=new Set(),order=options.map(x=>random?shuffle(x):x);
    function dfs(i,left,e){
      if(i===n)return e===0&&left.every(x=>x===0)?[]:null;
      if(e<0||e>n-i)return null;
      const key=[i,e,...left].join(',');if(memo.has(key))return null;
      for(const op of order[i]){
        if(op.extra>e||op.need.some((v,j)=>v>left[j]))continue;
        const rest=dfs(i+1,left.map((v,j)=>v-op.need[j]),e-op.extra);
        if(rest)return [op,...rest];
      }
      memo.add(key);return null;
    }
    return dfs(0,free.map(ps=>ps.length),extra);
  }
  const first=allocate(false);
  if(!first)throw Error('Não é possível cumprir todas as regras com elencos equilibrados em quantidade. Revise os jogadores fixos ou desative uma regra.');
  const global=entries.reduce((s,p)=>s+p.rating,0)/N;
  const valid=ps=>ps.length>=floor&&ps.length<=ceil&&countCategory(ps,1)<=1&&countCategory(ps,2)>=starMin&&countCategory(ps,2)<=starMax;
  const score=(sums,counts,moved)=>{const av=sums.map((s,i)=>s/counts[i]);return [Math.max(...av)-Math.min(...av),Math.max(...av.map(v=>Math.abs(v-global))),av.reduce((s,v)=>s+(v-global)**2,0)/n,moved];};
  const better=(a,b)=>{if(!b)return true;for(let i=0;i<a.length;i++){if(a[i]<b[i]-1e-9)return true;if(a[i]>b[i]+1e-9)return false;}return false;};
  const movedCount=bins=>bins.reduce((s,ps,i)=>s+ps.filter(p=>original.get(p.id)!==teams[i].id).length,0);
  let best=null,bestScore=null;
  function consider(bins){const sc=score(bins.map(ps=>ps.reduce((s,p)=>s+p.rating,0)),bins.map(ps=>ps.length),movedCount(bins));if(better(sc,bestScore)){bestScore=sc;best=bins.map(ps=>[...ps]);}}
  const initial=teams.map(t=>entries.filter(p=>original.get(p.id)===t.id));
  if(initial.flat().length===N&&initial.every(valid)&&[...pins].every(([p,t])=>original.get(p)===t))consider(initial);
  for(let attempt=0;attempt<12;attempt++){
    const allocation=attempt===0?first:allocate(true);if(!allocation)continue;
    const bins=pinned.map(ps=>[...ps]),slots=allocation.map(op=>[...op.need]),sums=bins.map(ps=>ps.reduce((s,p)=>s+p.rating,0)),counts=allocation.map(op=>op.target);
    for(const cat of [3,1,2,0]){
      const ps=shuffle(free[cat]).sort((a,b)=>b.rating-a.rating);
      for(const p of ps){
        const candidates=shuffle(teams.map((_,i)=>i).filter(i=>slots[i][cat]>0));
        const old=teamMap.get(original.get(p.id));
        let i=attempt===0&&candidates.includes(old)?old:candidates.sort((a,b)=>(global*counts[b]-sums[b])-(global*counts[a]-sums[a]))[0];
        bins[i].push(p);sums[i]+=p.rating;slots[i][cat]--;
      }
    }
    const cc=bins.map(ps=>countCategory(ps,1)),ss=bins.map(ps=>countCategory(ps,2));
    let moved=movedCount(bins);
    // Search valid pair swaps. Category counts may change only within the allowed bounds.
    for(let pass=0;pass<18;pass++){
      let chosen=null,chosenScore=score(sums,counts,moved);
      const reps=bins.map(ps=>{const map=new Map();ps.forEach((p,j)=>{if(!pins.has(p.id)){const key=p.cat+':'+p.rating;if(!map.has(key))map.set(key,j);}});return [...map.values()];});
      for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)for(const ia of reps[a])for(const ib of reps[b]){
        const x=bins[a][ia],y=bins[b][ib];if(x.rating===y.rating&&x.cat===y.cat)continue;
        const dc=(y.cat&1)-(x.cat&1),ds=((y.cat&2)-(x.cat&2))/2;
        if(cc[a]+dc>1||cc[b]-dc>1||ss[a]+ds<starMin||ss[a]+ds>starMax||ss[b]-ds<starMin||ss[b]-ds>starMax)continue;
        const delta=y.rating-x.rating;
        const dm=Number(original.get(x.id)!==teams[b].id)+Number(original.get(y.id)!==teams[a].id)-Number(original.get(x.id)!==teams[a].id)-Number(original.get(y.id)!==teams[b].id);
        sums[a]+=delta;sums[b]-=delta;const sc=score(sums,counts,moved+dm);sums[a]-=delta;sums[b]+=delta;
        if(better(sc,chosenScore)){chosenScore=sc;chosen={a,b,ia,ib,delta,dc,ds,dm};}
      }
      if(!chosen)break;
      const {a,b,ia,ib,delta,dc,ds,dm}=chosen;[bins[a][ia],bins[b][ib]]=[bins[b][ib],bins[a][ia]];sums[a]+=delta;sums[b]-=delta;cc[a]+=dc;cc[b]-=dc;ss[a]+=ds;ss[b]-=ds;moved+=dm;
    }
    consider(bins);
    if(bestScore[0]<1e-9&&bestScore[1]<1e-9&&bestScore[3]===0)break;
  }
  const target=new Map(best.flatMap((ps,i)=>ps.map(p=>[p.id,teams[i].id])));
  // Keep the original reveal order, updating only team assignments.
  const queue=originalQueue.map(q=>({player:q.player,team:target.get(q.player)}));
  if(queue.length!==N||new Set(queue.map(q=>q.player)).size!==N||queue.some(q=>!teamMap.has(q.team))||!best.every(valid)||[...pins].some(([p,t])=>target.get(p)!==t))throw Error('Não foi possível validar o ajuste. Nenhum dado foi alterado.');
  return {queue,changed:bestScore[3],...adjustedDrawStats(queue,players,teams)};
}

// Rules are deliberately not included in officialSnapshot, localStorage, or the public document.
const emptyDrawRules=()=>({fixed:[],captains:[],spreadOneStar:false});
let drawRules=emptyDrawRules();
let drawRulesScreenOpen=false;
const hasDrawRules=r=>Boolean(r.fixed.length||r.captains.length||r.spreadOneStar);
function resetDrawRules(){drawRules=emptyDrawRules();}
function drawRulesStale(){return drawRules.fixed.some(x=>!state.players.some(p=>p.id===x.player)||!state.teams.some(t=>t.id===x.team))||drawRules.captains.some(id=>!state.players.some(p=>p.id===id));}
function adjustmentRules(form){
  return {fixed:[...form.querySelectorAll('[data-adjust-team]')].filter(el=>el.value).map(el=>({player:el.dataset.adjustTeam,team:el.value})),captains:[...form.querySelectorAll('[data-adjust-captain]:checked')].map(el=>el.dataset.adjustCaptain),spreadOneStar:form.querySelector('#adjustOneStar').checked};
}
function plannedOfficialDraw(){
  if(drawRulesStale())throw Error('Os inscritos ou times mudaram. Limpe as regras e configure novamente.');
  const base=createDraw();
  if(!hasDrawRules(drawRules))return base;
  const plan=planAdjustedDraw(state.players,state.teams,base.queue,drawRules);
  // The reveal queue contains only player/team IDs, in random order; no rule metadata.
  return {index:0,queue:plan.queue};
}
function adjustmentPanel(){
  if(role!=='admin'||!canAdjustDraw())return '';
  const players=[...state.players].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const pins=new Map(drawRules.fixed.map(x=>[x.player,x.team])),caps=new Set(drawRules.captains);
  const oneStar=players.filter(p=>p.rating===1).length;
  const stale=drawRulesStale();
  return `<section class="panel adjust-panel adjust-settings-view">
    <div class="panel-head">
      <div><span class="kicker">CONFIGURAÇÃO ANTES DO SORTEIO</span><h3>REGRAS DE DISTRIBUIÇÃO</h3>
      <p>Defina as regras agora. Depois, volte à cerimônia e escolha o sorteio manual, automático ou instantâneo. Os jogadores direcionados serão revelados misturados aos demais, sem identificação especial.</p></div>
      <span class="pill">${hasDrawRules(drawRules)?'REGRAS SELECIONADAS':'SEM REGRAS'}</span>
    </div>
    <form id="adjustForm">
      ${stale?'<p class="adjust-error">OS INSCRITOS OU TIMES MUDARAM. LIMPE AS REGRAS ANTES DE CONFIGURAR NOVAMENTE.</p>':''}
      <fieldset ${stale?'disabled':''} class="draw-rule-fields">
        <label class="adjust-rule"><input type="checkbox" id="adjustOneStar" ${drawRules.spreadOneStar?'checked':''}>
          <span><b>DISTRIBUIR JOGADORES DE 1 ESTRELA</b><small>${oneStar} ATLETAS · ${state.teams.length} TIMES · ${oneStar===state.teams.length?'UM POR TIME':`DE ${Math.floor(oneStar/state.teams.length)} A ${Math.ceil(oneStar/state.teams.length)} POR TIME`}</small></span>
        </label>
        <p>Marque até ${state.teams.length} capitães para separá-los e escolha o time fixo de qualquer jogador, se desejar.</p>
        <label class="field-label">BUSCAR JOGADOR<input id="adjustSearch" type="search" placeholder="DIGITE O NOME" autocomplete="off"></label>
        <div class="adjust-table-wrap"><table class="adjust-table pre-draw-rules">
          <thead><tr><th>JOGADOR / NÍVEL</th><th>CAPITÃO</th><th>TIME FIXO</th></tr></thead>
          <tbody>${players.map(p=>`<tr data-adjust-row data-name="${esc(p.name.toLocaleLowerCase('pt-BR'))}">
            <td><div class="rule-player">${avatar(p)}<div><b>${esc(p.name)}</b><small>${'★'.repeat(p.rating)}${'☆'.repeat(5-p.rating)}</small></div></div></td>
            <td><input type="checkbox" data-adjust-captain="${esc(p.id)}" aria-label="Separar capitão ${esc(p.name)}" ${caps.has(p.id)?'checked':''}></td>
            <td><select data-adjust-team="${esc(p.id)}" aria-label="Time fixo de ${esc(p.name)}"><option value="">AUTOMÁTICO</option>${state.teams.map(t=>`<option value="${esc(t.id)}" ${pins.get(p.id)===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </fieldset>
      <p id="adjustCounter" class="adjust-note">${drawRules.captains.length}/${state.teams.length} CAPITÃES · ${drawRules.fixed.length} JOGADORES FIXOS${drawRules.spreadOneStar?' · 1 ESTRELA ATIVO':''}</p>
      <div class="actions adjust-settings-actions">
        <button type="button" class="primary" data-action="adjust-preview" ${stale?'disabled':''}>VALIDAR REGRAS</button>
        <button type="button" class="ghost" data-action="adjust-clear">LIMPAR REGRAS</button>
        <button type="button" class="primary adjust-return" data-action="adjust-back">SALVAR E VOLTAR AO SORTEIO ↗</button>
      </div>
      <div id="adjustPreview" aria-live="polite"></div>
      <small>CONFIGURAÇÃO PRIVADA DA ORGANIZAÇÃO. AS REGRAS NÃO SÃO PUBLICADAS PARA TORCEDORES. SEM REGRAS SELECIONADAS, O SORTEIO SERÁ NORMAL.</small>
    </form>
  </section>`;
}
function drawRulesEntry(){
  if(role!=='admin'||!canAdjustDraw())return '';
  return `<section class="panel draw-rules-entry">
    <div><span class="kicker">OPCIONAL · ANTES DE INICIAR</span><h3>REGRAS DE DISTRIBUIÇÃO</h3>
    <p>Escolha capitães, jogadores fixos e a distribuição dos atletas de 1 estrela. Depois, volte aqui para iniciar ou continuar o sorteio.</p>
    <small>${hasDrawRules(drawRules)?'REGRAS CONFIGURADAS NESTA SESSÃO':'NENHUMA REGRA CONFIGURADA · SORTEIO PADRÃO'}</small></div>
    <button type="button" class="ghost" data-action="adjust-open">${hasDrawRules(drawRules)?'REVISAR REGRAS':'CONFIGURAR REGRAS'} ↗</button>
  </section>`;
}
function clearAdjustmentPreview(form){
  if(role!=='admin'||!canAdjustDraw()||drawRulesStale())return;
  drawRules=adjustmentRules(form);
  const preview=form.querySelector('#adjustPreview');if(preview)preview.innerHTML='';
  form.querySelector('#adjustCounter').textContent=`${drawRules.captains.length}/${state.teams.length} CAPITÃES · ${drawRules.fixed.length} JOGADORES FIXOS${drawRules.spreadOneStar?' · 1 ESTRELA ATIVO':''}`;
  const pill=form.closest('.adjust-panel')?.querySelector('.pill');if(pill)pill.textContent=hasDrawRules(drawRules)?'REGRAS SELECIONADAS':'SEM REGRAS';
}
async function handleAdjustmentAction(action){
  if(role!=='admin'||!canAdjustDraw())return toast('As regras só podem ser definidas antes do sorteio oficial.');
  if(action==='adjust-open'){drawRulesScreenOpen=true;render();window.scrollTo(0,0);return;}
  const form=document.getElementById('adjustForm');
  if(action==='adjust-back'){
    if(!form)return;
    clearAdjustmentPreview(form);
    drawRulesScreenOpen=false;
    render();
    window.scrollTo(0,0);
    toast(hasDrawRules(drawRules)?'Regras salvas para este sorteio.':'Sorteio sem regras adicionais.');
    return;
  }
  if(action==='adjust-clear'){resetDrawRules();render();return;}
  if(!form)return;
  if(action==='adjust-preview'){
    clearAdjustmentPreview(form);
    try{
      if(rated()!==state.players.length||state.players.length<state.teams.length)throw Error('Conclua as avaliações e cadastre atletas suficientes antes de validar.');
      const plan=plannedOfficialDraw(),stats=adjustedDrawStats(plan.queue);
      form.querySelector('#adjustPreview').innerHTML=`<div class="adjust-preview"><b>REGRAS COMPATÍVEIS</b><p>Diferença técnica estimada: ${stats.spread.toFixed(2)} ★. Escolha um dos modos de sorteio para realizar a distribuição. A validação não publica nem revela nenhum jogador.</p></div>`;
    }catch(e){form.querySelector('#adjustPreview').innerHTML=`<p class="adjust-error" role="alert">${esc(e.message)}</p>`;}
  }
}

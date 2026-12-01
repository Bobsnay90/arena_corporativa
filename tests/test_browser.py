from pathlib import Path
from playwright.sync_api import sync_playwright
import json
BASE=Path(__file__).resolve().parent.parent
MOCK=r'''window.ARENA_CLOUD={url:'https://example.supabase.co',publishableKey:'sb_publishable_test'};window.supabase={createClient(){let admin=false;let revision=0;let doc={name:'Copa teste',players:[],teams:[{id:'a',name:'Time A',crest:''},{id:'b',name:'Time B',crest:''}],draw:null};window.commits=[];return {auth:{async signInWithPassword(x){admin=x.password==='test';return {error:admin?null:{message:'Senha inválida'}}},async signOut(){admin=false;return {}}},from(table){return {select(){return this},eq(){return this},async single(){if(table==='arena_private'&&!admin)return {error:{message:'negado'}};let copy=JSON.parse(JSON.stringify(doc));if(table==='arena_public'){copy.players.forEach(p=>p.rating=0);if(copy.draw)copy.draw.queue=copy.draw.queue.slice(0,copy.draw.index)}return {data:{revision,document:copy},error:null}}}},async rpc(n,args){if(n==='arena_is_admin')return {data:admin};if(!admin||args.expected_revision!==revision)return {error:{message:'conflito'}};doc=JSON.parse(JSON.stringify(args.payload));window.commits.push(doc);return {data:++revision}},channel(){return {on(){return this},subscribe(){return this}}},async removeChannel(){},storage:{from(){return {getPublicUrl(p){return {data:{publicUrl:'https://example.supabase.co/'+p}}}}}}}}};'''
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for cloud in (False,True):
  page=browser.new_page(reduced_motion='reduce');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  import re
  html=(BASE/'index.html').read_text()
  html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (BASE/m[1]).read_text()+'</style>',html)
  html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ ((MOCK if cloud else "window.ARENA_CLOUD={url:'',publishableKey:''};") if m[1]=='js/cloud-config.js' else (BASE/m[1]).read_text())+'</script>',html)
  html=html.replace('<body>','<body><script>const mem={};Object.defineProperty(window,"localStorage",{value:{getItem:k=>mem[k]||null,setItem:(k,v)=>mem[k]=v}})</script>')
  page.set_default_timeout(6000)
  page.set_content(html,wait_until='domcontentloaded')
  if cloud:
   page.locator('#cloud-email').fill('adm@example.com');page.locator('#cloud-password').fill('test')
  page.locator('#enter').click();page.locator('#app').wait_for(state='visible')
  page.locator('[data-go=players]').first.click();page.locator('[data-action=demo]').click();page.wait_for_function('state.players.length===16 && !cloudPending');assert page.locator('[data-player-row]').count()==16
  page.locator('#playerSearch').fill('01');assert page.locator('[data-player-row]:visible').count()==1
  page.locator('[data-go=draw]').first.click();page.locator('[data-tab="1"]').click();page.locator('[data-action=start]').click();page.locator('#overlay').wait_for(state='visible');assert page.evaluate('state.draw.index')==1;page.locator('#closeReveal').click()
  page.locator('[data-go=cup]').first.click();page.locator('[data-tab="1"]').click()
  assert page.locator('.direct-final-panel').count()==1
  assert page.locator('[data-action=generate-groups]').count()==0
  # Exercise the V0.6.2 group flow with a completed five-team draw.
  page.evaluate("""async()=>{
    state.teams=Array.from({length:5},(_,i)=>({id:'gteam'+i,name:'Equipe '+(i+1),crest:''}));
    state.draw={index:state.players.length,queue:state.players.map((p,i)=>({player:p.id,team:state.teams[i%5].id}))};
    state.groups=[];state.matches=[];state.knockout={rounds:[],championTeamId:null};
    const ok=await saveOfficial();render();return ok;
  }""")
  assert page.evaluate('state.teams.length')==5
  page.locator('[data-go=cup]').first.click();page.locator('[data-tab="1"]').click()
  assert page.locator('[data-action=generate-groups]').count()==1
  page.locator('[data-action=generate-groups]').click()
  assert page.evaluate('state.groups.length')==2
  assert page.evaluate('new Set(state.groups.flatMap(g=>g.teamIds)).size')==5
  assert page.locator('[data-group-move]').count()==5
  first_move=page.locator('[data-group-move]').first
  moved_team=first_move.get_attribute('data-group-move')
  current_group=first_move.input_value()
  target_group='group-b' if current_group=='group-a' else 'group-a'
  first_move.select_option(target_group)
  page.wait_for_function("x => state.groups.some(g => g.id === x.target && g.teamIds.includes(x.teamId))", arg={"teamId":moved_team,"target":target_group})
  page.locator('#logout').click();page.locator('#login').wait_for(state='visible');page.locator('[data-role=fan]').click();page.locator('#enter').click();page.locator('#app').wait_for(state='visible');assert page.locator('[data-go=org]').count()==0
  page.locator('[data-go=cup]').first.click();page.locator('[data-tab="1"]').click()
  assert page.locator('.competition-group-card').count()==2
  assert page.locator('[data-group-move]').count()==0
  page.locator('[data-go=quickdraw]').click();fields=page.locator('[data-quick-name]');fields.nth(0).fill('Ana');fields.nth(1).fill('Beto');page.locator('[data-quick-row]').nth(0).locator('[data-quick-rate="5"]').click();page.locator('[data-quick-row]').nth(1).locator('[data-quick-rate="3"]').click();page.locator('[data-action=quick-run]').click();page.locator('#quickResult').wait_for(state='visible');assert page.evaluate('state.quickResult.teams.length')==2;assert page.evaluate('state.draw.index')==16
  if cloud:
   assert page.evaluate('window.commits.every(d=>!("quickDraft" in d))');assert page.evaluate('state.draw.queue.length')==16;assert page.evaluate('state.players.every(p=>p.rating===0)')
  assert not errors,errors
  print('OK', 'Supabase simulado' if cloud else 'local')
  page.close()
 browser.close()

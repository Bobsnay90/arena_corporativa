from pathlib import Path
from playwright.sync_api import sync_playwright
import json
BASE=Path(__file__).resolve().parent.parent
MOCK=r'''window.ARENA_CLOUD={url:'https://example.supabase.co',publishableKey:'sb_publishable_test'};window.supabase={createClient(){let admin=false;let revision=0;let doc={name:'Copa teste',players:[],teams:[{id:'a',name:'Time A',crest:''},{id:'b',name:'Time B',crest:''}],draw:null};window.commits=[];return {auth:{async signInWithPassword(x){admin=x.password==='test';return {error:admin?null:{message:'Senha inválida'}}},async signOut(){admin=false;return {}}},from(table){return {select(){return this},eq(){return this},async single(){if(table==='arena_private'&&!admin)return {error:{message:'negado'}};let copy=JSON.parse(JSON.stringify(doc));if(table==='arena_public'){copy.players.forEach(p=>p.rating=0);if(copy.draw)copy.draw.queue=copy.draw.queue.slice(0,copy.draw.index)}return {data:{revision,document:copy},error:null}}}},async rpc(n,args){if(n==='arena_is_admin')return {data:admin};if(!admin||args.expected_revision!==revision)return {error:{message:'conflito'}};if(doc.lifecycle?.status==='ended')return {error:{message:'encerrado'}};doc=JSON.parse(JSON.stringify(args.payload));window.commits.push(doc);return {data:++revision}},channel(){return {on(){return this},subscribe(){return this}}},async removeChannel(){},storage:{from(){return {async upload(){return {error:null}},getPublicUrl(p){return {data:{publicUrl:'https://example.supabase.co/'+p}}}}}}}}};'''
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for cloud in (False,True):
  page=browser.new_page(reduced_motion='reduce',viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  import re,base64
  html=(BASE/'index.html').read_text()
  html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (BASE/m[1]).read_text()+'</style>',html)
  html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ ((MOCK if cloud else "window.ARENA_CLOUD={url:'',publishableKey:''};") if m[1]=='js/cloud-config.js' else (BASE/m[1]).read_text())+'</script>',html)
  html=html.replace('<body>','<body><script>const mem={};Object.defineProperty(window,"localStorage",{value:{getItem:k=>mem[k]||null,setItem:(k,v)=>mem[k]=v}})</script>')
  page.set_default_timeout(6000);page.set_content(html,wait_until='domcontentloaded')
  if cloud:
   page.locator('#cloud-email').fill('adm@example.com');page.locator('#cloud-password').fill('test')
  page.locator('#enter').click();page.locator('#app').wait_for(state='visible');assert page.locator('[data-action=cup-start]').is_disabled()
  page.locator('[data-go=players]').first.click();page.locator('[data-action=demo]').click();page.wait_for_function('state.players.length===16 && !cloudPending')
  # Complete a draw then edit name and photo without invalidating it.
  page.evaluate('async()=>{state.draw=createDraw();state.draw.index=state.draw.queue.length;await saveOfficial();render()}')
  pid=page.evaluate('state.players[0].id');old_draw=page.evaluate('JSON.stringify(state.draw)')
  page.locator(f'[data-action=edit-player][data-id="{pid}"]').click();page.locator('#editPlayerForm input').fill('Atleta Renomeado');page.locator('#editPlayerForm button').click();page.wait_for_function('state.players[0].name==="Atleta Renomeado" && !cloudPending');assert page.evaluate('JSON.stringify(state.draw)')==old_draw
  png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=')
  page.locator(f'[data-photo="{pid}"]').set_input_files({'name':'foto.png','mimeType':'image/png','buffer':png});page.wait_for_function('state.players[0].photo.length>0 && !cloudPending');assert page.evaluate('JSON.stringify(state.draw)')==old_draw
  page.locator(f'[data-action=view-photo][data-id="{pid}"]').click();assert page.locator('#photoDialog').is_visible();page.keyboard.press('Escape');assert not page.locator('#photoDialog').is_visible()
  # Change count after official draw; requires fresh draw and preserves ratings.
  page.locator('[data-go=teams]').first.click();page.locator('#teamCount').select_option('5');page.wait_for_function('state.teams.length===5 && !cloudPending');assert page.evaluate('state.draw===null && state.players.length===16 && rated()===16')
  page.locator('[data-go=home]').first.click();assert page.locator('[data-action=cup-start]').is_disabled()
  # New draw uses actual reveal button, with remaining players revealed in sequence.
  page.locator('[data-go=draw]').first.click();page.locator('[data-tab="1"]').click();page.locator('[data-action=start]').click();page.locator('#overlay').wait_for(state='visible');page.locator('#closeReveal').click()
  for i in range(15):
   page.locator('[data-action=next]').click();page.locator('#overlay').wait_for(state='visible');page.locator('#closeReveal').click()
  assert page.evaluate('officialDrawComplete()');assert page.evaluate('Math.max(...state.teams.map(t=>teamRoster(t.id).length))-Math.min(...state.teams.map(t=>teamRoster(t.id).length))<=1')
  # Delete after drawing, forcing reset; then re-draw and start.
  page.locator('[data-go=players]').first.click();page.locator('[data-action=remove][data-id="'+page.evaluate('state.players[1].id')+'"]').click();page.wait_for_function('state.players.length===15&&!cloudPending');assert page.evaluate('state.draw===null')
  page.evaluate('async()=>{state.draw=createDraw();state.draw.index=state.draw.queue.length;await saveOfficial();render()}')
  page.locator('[data-go=home]').first.click();page.locator('[data-action=cup-start]').click();page.wait_for_function('cupActive()&&!cloudPending');assert page.locator('.lifecycle-active').is_visible()
  # Preserve the exact sporting document at closing, including an existing score.
  page.evaluate('async()=>{state.matches=[{id:"m1",stage:"group",homeTeamId:state.teams[0].id,awayTeamId:state.teams[1].id,homeScore:2,awayScore:1}];await saveOfficial();render()}')
  before=page.evaluate('JSON.stringify([state.players,state.teams,state.draw,state.groups,state.matches,state.knockout])');page.locator('[data-action=cup-end]').click();page.wait_for_function('cupEnded()&&!cloudPending');assert page.evaluate('JSON.stringify([state.players,state.teams,state.draw,state.groups,state.matches,state.knockout])')==before
  page.locator('[data-go=players]').first.click();assert page.locator('[data-action=edit-player]').first.is_disabled();assert page.locator('[data-action=remove]').first.is_disabled();assert page.locator('[data-photo]').first.is_disabled();page.locator('[data-go=teams]').first.click();assert page.locator('#teamCount').is_disabled()
  page.locator('#logout').click();page.locator('#login').wait_for(state='visible');page.locator('[data-role=fan]').click();page.locator('#enter').click();page.locator('#app').wait_for(state='visible');assert page.locator('.lifecycle-ended').is_visible();page.locator('[data-go=players]').first.click();assert page.locator('[data-action=edit-player]').count()==0
  assert page.locator(f'[data-action=view-photo][data-id="{pid}"]').count()==1
  page.locator(f'[data-action=view-photo][data-id="{pid}"]').click();assert page.locator('#photoDialog').is_visible();page.locator('[data-action=close-photo]').click()
  page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  page.locator('#mobile').click();page.locator('[data-go=quickdraw]').click();assert page.locator('[data-action=quick-run]').is_enabled();assert not errors,errors
  print('OK: edição, foto, novo sorteio, exclusão, início e encerramento, torcedor, mobile e amistoso —', 'Supabase simulado' if cloud else 'local')
  page.close()
 browser.close()

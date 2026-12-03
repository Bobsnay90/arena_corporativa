from pathlib import Path
from playwright.sync_api import sync_playwright
import re

BASE=Path(__file__).resolve().parent.parent
MOCK=r"""window.ARENA_CLOUD={url:'https://example.supabase.co',publishableKey:'sb_publishable_test'};window.supabase={createClient(){let admin=false,revision=0,doc={name:'Copa teste',players:[],teams:[{id:'a',name:'Time A',crest:''},{id:'b',name:'Time B',crest:''}],draw:null};return {auth:{async signInWithPassword(x){admin=x.password==='test';return {error:admin?null:{message:'Senha inválida'}}},async signOut(){admin=false;return {}}},from(table){return {select(){return this},eq(){return this},async single(){if(table==='arena_private'&&!admin)return {error:{message:'negado'}};let copy=JSON.parse(JSON.stringify(doc));if(table==='arena_public'){copy.players.forEach(p=>p.rating=0);if(copy.draw)copy.draw.queue=copy.draw.queue.slice(0,copy.draw.index)}return {data:{revision,document:copy},error:null}}}},async rpc(n,args){if(n==='arena_is_admin')return {data:admin};if(!admin||args.expected_revision!==revision)return {error:{message:'conflito'}};doc=JSON.parse(JSON.stringify(args.payload));return {data:++revision}},channel(){return {on(){return this},subscribe(){return this}}},async removeChannel(){},storage:{from(){return {getPublicUrl(p){return {data:{publicUrl:'https://example.supabase.co/'+p}}}}}}}}};"""

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for cloud in (False,True):
        page=browser.new_page(reduced_motion='reduce')
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        html=(BASE/'index.html').read_text()
        html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (BASE/m[1]).read_text()+'</style>',html)
        def script(m):
            src=m[1]
            if src=='js/cloud-config.js':
                return '<script>'+ (MOCK if cloud else "window.ARENA_CLOUD={url:'',publishableKey:''};")+'</script>'
            code=(BASE/src).read_text()
            if src=='js/app.js':
                code=code.replace('waitAutoReveal(4000)','waitAutoReveal(120)')
            return '<script>'+code+'</script>'
        html=re.sub(r'<script src="([^"]+)"></script>',script,html)
        html=html.replace('<body>','<body><script>const mem={};Object.defineProperty(window,"localStorage",{value:{getItem:k=>mem[k]||null,setItem:(k,v)=>mem[k]=v}})</script>')
        page.set_default_timeout(10000)
        page.set_content(html,wait_until='domcontentloaded')
        if cloud:
            page.locator('#cloud-email').fill('adm@example.com')
            page.locator('#cloud-password').fill('test')
        page.locator('#enter').click()
        page.locator('#app').wait_for(state='visible')
        page.locator('[data-go=players]').first.click()
        page.locator('[data-action=demo]').click()
        page.wait_for_function('state.players.length===16 && !cloudPending')
        page.locator('[data-go=draw]').first.click()
        page.locator('[data-tab="1"]').click()
        # Automatic sequence with 4-second timer shortened only in this browser test.
        page.locator('[data-action=start-auto]').click()
        page.wait_for_function('state.draw && state.draw.index===state.players.length && !autoDrawRunning',timeout=15000)
        assert page.evaluate('officialDrawComplete()')
        assert page.locator('.draw-balance-panel').count()==1
        # Confirm the automatic sequence can be paused safely after a reveal.
        page.evaluate("""async()=>{
          state.draw.index=0;await saveOfficial();render();
          waitAutoReveal=ms=>new Promise(resolve=>setTimeout(resolve,1500));
        }""")
        page.locator('[data-go=draw]').first.click()
        page.locator('[data-tab="1"]').click()
        page.locator('[data-action=auto-draw]').click()
        page.locator('#overlay').wait_for(state='visible')
        page.locator('[data-action=stop-auto-draw]').click()
        page.wait_for_function('!autoDrawRunning',timeout=5000)
        assert page.evaluate('state.draw.index===1')
        # A second tournament setup verifies the instant option independently.
        page.evaluate("""async()=>{
          state.draw=null;state.groups=[];state.matches=[];state.knockout={rounds:[],championTeamId:null};
          await saveOfficial();render();
        }""")
        page.locator('[data-go=draw]').first.click()
        page.locator('[data-tab="1"]').click()
        page.locator('[data-action=start-all]').click()
        page.wait_for_function('state.draw && state.draw.index===state.players.length && !cloudPending')
        assert page.evaluate('officialDrawComplete()')
        assert page.locator('.draw-balance-panel').count()==1
        assert not errors,errors
        print('OK: sorteio automático e instantâneo —', 'Supabase simulado' if cloud else 'local')
        page.close()
    browser.close()

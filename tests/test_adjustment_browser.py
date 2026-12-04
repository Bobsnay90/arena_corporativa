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
        page.on('dialog',lambda d:d.accept())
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
        page.evaluate("""async()=>{
          state.teams=Array.from({length:4},(_,i)=>({id:'t'+i,name:'Time '+(i+1),crest:''}));
          state.players=Array.from({length:16},(_,i)=>({id:'p'+i,name:'Jogador '+String(i+1).padStart(2,'0'),rating:[1,5,4,2][Math.floor(i/4)],photo:i===4?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=':''}));
          state.draw=null;state.groups=[];await saveOfficial();render();navigate('draw',0);
        }""")
        # The rules must not appear in Preparation. They are opened from Sorteio oficial.
        assert page.locator('.adjust-panel, .draw-rules-entry').count()==0
        for mode in ('start','start-auto','start-all'):
            if mode!='start':
                page.evaluate("async()=>{resetCompetition();await saveOfficial();render();navigate('draw',0)}")
            page.locator('[data-tab="1"]').click()
            assert page.locator('.draw-rules-entry').is_visible()
            page.locator('[data-action=adjust-open]').click()
            assert page.locator('.adjust-settings-view').is_visible()
            assert page.locator('[data-adjust-row]').count()==16
            page.locator('#adjustOneStar').check()
            for i in range(4,8):page.locator(f'[data-adjust-captain=p{i}]').check()
            page.locator('[data-adjust-team=p4]').select_option('t2')
            page.locator('[data-adjust-team=p5]').select_option('t2')
            page.locator('[data-action=adjust-preview]').click()
            assert page.locator('.adjust-error').is_visible()
            assert page.evaluate('state.draw===null')
            page.locator('[data-action=adjust-back]').click()
            assert page.locator('.draw-rules-entry').is_visible()
            assert page.locator('.draw-rules-entry').inner_text().find('REGRAS CONFIGURADAS')>=0
            page.locator(f'[data-action={mode}]').click()
            assert page.evaluate('state.draw===null')
            page.locator('[data-action=adjust-open]').click()
            assert page.locator('[data-adjust-team=p4]').input_value()=='t2'
            assert page.locator('#adjustOneStar').is_checked()
            page.locator('[data-adjust-team=p5]').select_option('')
            page.locator('[data-action=adjust-preview]').click()
            assert page.locator('.adjust-preview').is_visible()
            assert page.evaluate('state.draw===null')
            page.locator('[data-action=adjust-back]').click()
            page.locator(f'[data-action={mode}]').click()
            if mode=='start':
                page.locator('#overlay').wait_for(state='visible')
                assert page.evaluate('state.draw.index===1')
                assert page.evaluate("state.draw.queue.find(q=>q.player==='p4').team==='t2'")
                page.locator('#closeReveal').click()
                page.locator('[data-tab="2"]').click()
                assert page.locator('.draw-roster-player').count()==1
                assert page.locator('#adjustForm').count()==0
                page.locator('[data-tab="1"]').click()
                page.locator('[data-action=draw-all]').click()
            page.wait_for_function('officialDrawComplete() && !autoDrawRunning && !cloudPending',timeout=15000)
            assert page.evaluate("state.draw.queue.find(q=>q.player==='p4').team==='t2'")
            assert page.evaluate("state.teams.every(t=>teamRoster(t.id).filter(p=>p.rating===1).length===1 && teamRoster(t.id).filter(p=>Number(p.id.slice(1))>=4&&Number(p.id.slice(1))<=7).length===1)")
            assert page.evaluate("state.draw.queue.every(q=>Object.keys(q).sort().join(',')==='player,team') && !('drawRules' in officialSnapshot())")
            assert page.locator('#adjustForm').count()==0
            assert page.locator('.draw-roster-player').count()==16
            page.locator('.draw-roster-player [data-action=view-photo]').click()
            assert page.locator('#photoDialog').is_visible()
            page.keyboard.press('Escape')
        page.locator('#logout').click();page.locator('#login').wait_for(state='visible')
        page.locator('[data-role=fan]').click();page.locator('#enter').click();page.locator('#app').wait_for(state='visible')
        page.locator('[data-go=draw]').first.click()
        page.locator('[data-tab="1"]').click()
        assert page.locator('.draw-rules-entry, .adjust-panel, [data-action=adjust-open]').count()==0
        page.locator('[data-tab="2"]').click()
        assert page.locator('.adjust-panel, .draw-balance-panel').count()==0
        assert page.locator('.draw-roster-player').count()==16
        assert page.locator('.draw-roster-player em').count()==0
        assert page.locator('.draw-roster-player [data-action=view-photo]').count()==1
        page.locator('[data-go=teams]').first.click();page.locator('[data-tab="1"]').click()
        assert page.locator('.teamcard .person').count()==16
        assert page.locator('.teamcard .person em').count()==0
        assert page.locator('.teamcard .person [data-action=view-photo]').count()==1
        page.locator('[data-go=players]').first.click()
        assert page.locator('[data-rating], [data-rate], #playerRating').count()==0
        assert not errors,errors
        print('OK: três modos, regras anteriores, conflitos, fotos e privacidade visual —', 'Supabase simulado' if cloud else 'local')
        page.close()
    browser.close()

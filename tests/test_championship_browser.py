from pathlib import Path
from playwright.sync_api import sync_playwright
import re

BASE=Path(__file__).resolve().parent.parent
MOCK=r"""window.ARENA_CLOUD={url:'https://example.supabase.co',publishableKey:'sb_publishable_test'};window.supabase={createClient(){let admin=false,revision=0,doc={name:'Copa teste',players:[],teams:[{id:'a',name:'Time A',crest:''},{id:'b',name:'Time B',crest:''}],draw:null,history:[]};return {auth:{async signInWithPassword(x){admin=x.password==='test';return {error:admin?null:{message:'Senha inválida'}}},async signOut(){admin=false;return {}}},from(table){return {select(){return this},eq(){return this},async single(){if(table==='arena_private'&&!admin)return {error:{message:'negado'}};let copy=JSON.parse(JSON.stringify(doc));if(table==='arena_public'){copy.players.forEach(p=>p.rating=0);if(copy.draw)copy.draw.queue=copy.draw.queue.slice(0,copy.draw.index)}return {data:{revision,document:copy},error:null}}}},async rpc(n,args){if(n==='arena_is_admin')return {data:admin};if(!admin||args.expected_revision!==revision)return {error:{message:'conflito'}};if(doc.lifecycle?.status==='ended'&&args.payload.lifecycle?.status!=='preparation')return {error:{message:'encerrado'}};doc=JSON.parse(JSON.stringify(args.payload));return {data:++revision}},channel(){return {on(){return this},subscribe(){return this}}},async removeChannel(){},storage:{from(){return {getPublicUrl(p){return {data:{publicUrl:'https://example.supabase.co/'+p}}}}}}}}};"""

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for cloud in (False,True):
        page=browser.new_page(reduced_motion='reduce',viewport={'width':1365,'height':1000})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('dialog',lambda d:d.accept())
        html=(BASE/'index.html').read_text()
        html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (BASE/m[1]).read_text()+'</style>',html)
        def script(m):
            src=m[1]
            if src=='js/cloud-config.js':
                return '<script>'+ (MOCK if cloud else "window.ARENA_CLOUD={url:'',publishableKey:''};")+'</script>'
            return '<script>'+ (BASE/src).read_text()+'</script>'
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
          state.name='Copa Teste de Gols';
          state.teams=Array.from({length:6},(_,i)=>({id:'t'+i,name:'Time '+(i+1),crest:''}));
          state.players=Array.from({length:12},(_,i)=>({id:'p'+i,name:'Jogador '+(i+1),rating:(i%5)+1,photo:''}));
          state.draw={index:12,queue:state.players.map((p,i)=>({player:p.id,team:state.teams[Math.floor(i/2)].id}))};
          state.groups=generateGroups();
          state.matches=generateGroupMatches();
          state.lifecycle={status:'active',startedAt:'2026-12-01T12:00:00.000Z',endedAt:null};
          await saveOfficial();render();navigate('cup',0);
        }""")
        assert page.locator('.match-card').count()==6
        # The Groups tab keeps every generated group visible.
        page.locator('[data-tab="1"]').click()
        assert page.locator('.competition-group-card').count()==2
        page.locator('[data-tab="0"]').click()
        # Record a goal for the home team. This increments the score and updates stats.
        match=page.evaluate('state.matches[0]')
        home_id=match['homeTeamId']
        scorer=page.evaluate("""homeId=>state.draw.queue.find(q=>q.team===homeId).player""",home_id)
        goal_form=page.locator('[data-goal-form]').first
        goal_form.locator('[name=teamId]').select_option(home_id)
        goal_form.locator('[name=playerId]').select_option(scorer)
        goal_form.locator('[name=minute]').fill('12')
        goal_form.locator('button[type=submit]').click()
        page.wait_for_function('state.matches[0].homeScore===1 && state.matches[0].goals.length===1 && !cloudPending')
        assert page.evaluate('topScorers()[0].goals')==1
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.set_viewport_size({'width':1365,'height':1000})
        # Classification table has all the requested columns and the new points.
        page.locator('[data-tab="2"]').click()
        assert page.locator('.standings-table').count()==2
        expected_headers=['POS','EQUIPE','PTS','J','V','E','D','GP','GC','SG']
        for i in range(2):
            headers=page.locator('.standings-table thead').nth(i).locator('th').all_inner_texts()
            assert headers==expected_headers,headers
        # The top scorer is visible in the artilharia tab.
        page.locator('[data-tab="4"]').click()
        assert page.locator('.scorer-table').inner_text().find('Jogador')>=0
        assert page.locator('.scorer-table').inner_text().find('1')>=0
        # Finish the match and close the championship; the full event data is archived.
        page.locator('[data-tab="0"]').click()
        page.locator('[data-action=finish-match]').first.click()
        page.wait_for_function("state.matches[0].status==='finished' && !cloudPending")
        page.locator('[data-action=cup-end]').click()
        page.wait_for_function("cupEnded() && state.history.length===1 && !cloudPending")
        assert page.evaluate('state.history[0].matches[0].goals.length')==1
        assert page.evaluate("state.history[0].players.every(p=>!('rating' in p)&&!('photo' in p))")
        # The historical edition is navigable and contains tables, scores and scorers.
        page.locator('[data-tab="6"]').click()
        # Ao encerrar, a edição recém-arquivada fica selecionada para consulta imediata.
        assert page.locator('.history-detail-head').count()==1
        page.locator('[data-action=history-back]').click()
        assert page.locator('.history-card').count()==1
        page.locator('[data-action=view-history]').click()
        assert page.locator('.history-detail-head').is_visible()
        assert page.locator('.history-detail-head').inner_text().find('Copa Teste de Gols')>=0
        assert page.locator('.history-detail-head').inner_text().find('ENCERRAMENTO')>=0
        assert page.locator('.history-detail-head').locator('..').count()==1
        assert page.locator('.match-status.status-finished').count()>=1
        assert page.locator('.scorer-table').count()==1
        # Start a new edition without deleting the previous archive.
        page.locator('[data-action=cup-new]').click()
        page.wait_for_function("state.lifecycle.status==='preparation' && state.history.length===1 && state.matches.length===0 && !cloudPending")
        if cloud:
            # Public profile can consult the archive, without receiving private player ratings.
            page.locator('#logout').click()
            page.locator('#login').wait_for(state='visible')
            page.locator('[data-role=fan]').click()
            page.locator('#enter').click()
            page.locator('#app').wait_for(state='visible')
            page.locator('[data-go=cup]').first.click()
            page.locator('[data-tab="6"]').click()
            assert page.locator('.history-card').count()==1
            page.locator('[data-action=view-history]').click()
            assert page.locator('.scorer-table').count()==1
            assert page.evaluate("state.players.every(p=>p.rating===0)")
            page.locator('[data-tab="4"]').click()
            assert page.locator('.scorer-table').count()==1
        assert not errors,errors
        print('OK: placar, gols, classificação, artilharia, histórico e nova edição —', 'Supabase simulado' if cloud else 'local')
        page.close()
    browser.close()

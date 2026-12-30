"""Captured HTML and native action smoke tests. Run with Python + Playwright + Chromium.
Pass the directory of private captures; these are intentionally not shipped.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
base=Path(__file__).resolve().parents[1]
fixtures=Path(sys.argv[1]) if len(sys.argv)>1 else None
checks=0
def check(value,message):
    global checks
    assert value,message
    checks+=1
    print('PASS',message)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1024,'height':600})
    page.route('**/*',lambda route:route.abort())
    def inject(rel):
        page.evaluate("source=>new Function('document','location','sessionStorage',source)(fixtureDocument,fixtureLocation,fixtureSession)",(base/rel).read_text())
    def setup(url,html):
        page.goto('about:blank');page.set_content(html,wait_until='domcontentloaded');page.evaluate('''url=>{window.fixtureLocation=new URL(url);window.fixtureDocument=new Proxy(document,{get(t,k){if(k==='location')return fixtureLocation;const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v}});const data={};window.fixtureSession={getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v};}''',url);inject('features/page-export/engine.js')
    def scan(): return page.evaluate('CuePageExport.scan({deep:false})')
    if fixtures:
        for name,url,expected in [('Favorite Playlist Html.txt','https://music.amazon.in/playlists/example',(62,1)),('Searched Song List.txt','https://music.amazon.in/search/test',(12,0)),('Searched Album List.txt','https://music.amazon.in/search/test',(0,10)),('Pasted text (3).txt','https://music.youtube.com/search?q=test',(8,3))]:
            setup(url,(fixtures/name).read_text(encoding='utf-8',errors='replace'));rows=scan()['rows'];count=(sum(r['type']=='song' for r in rows),sum(r['type']=='album' for r in rows));check(count==expected,f'{name}: {count}');
            if 'youtube' in url:
                check(len({r.get('songUrl') for r in rows if r['type']=='song'})==8,'YouTube unique song links');check(all(r['albumUrl'].startswith('https://music.youtube.com/') for r in rows if r['type']=='album'),'YouTube album URL provenance');check('href="https://music.youtube.com/' in page.evaluate('CuePageExport.html(CuePageExport.snapshot().map(x=>x.record),["songUrl","albumUrl"],"test")'),'YouTube HTML clickable links')
    row='''<ytmusic-responsive-list-item-renderer><yt-formatted-string class="title"><a href="watch?v=abcdefghijk">Example song</a></yt-formatted-string><div class="secondary-flex-columns"><yt-formatted-string><a href="channel/UCexample">Example artist</a></yt-formatted-string></div><ytmusic-menu-renderer><yt-button-shape><button aria-label="Action menu">Menu</button></yt-button-shape></ytmusic-menu-renderer></ytmusic-responsive-list-item-renderer>'''
    setup('https://music.youtube.com/search?q=example',row+'<div id="dialogs"></div>')
    inject('src/providers/youtube-actions.js')
    page.evaluate('''() => {window.saved=0;document.querySelector('button').onclick=()=>{document.getElementById('dialogs').innerHTML='<ytmusic-menu-popup-renderer><ytmusic-menu-navigation-item-renderer role="menuitem" aria-label="Save to playlist" style="display:block">Save to playlist</ytmusic-menu-navigation-item-renderer></ytmusic-menu-popup-renderer>';document.querySelector('[role=menuitem]').onclick=()=>{window.saved++;document.getElementById('dialogs').textContent='Picker opened';};};}''')
    check('Save dialog requested' in page.evaluate("CueProviderActions.get('youtube').openSave(CuePageExport.snapshot()[0].record)"),'Native menu then Save to playlist');check(page.evaluate('saved')==1,'One write-intent dialog only')
    inject('src/core/batch.js')
    check(page.evaluate("CueBatch.matching(CueBatch.parse('Abbey Road, The Beatles, 1969'),[{type:'album',title:'Abbey Road',artists:'The Beatles',year:'2019'}],'album').verified.length") == 0,'Wrong year cannot become matched')
    check(page.evaluate("CueBatch.matching(CueBatch.parse('Abbey Road, The Beatles, 1969'),[{type:'album',title:'Abbey Road',artists:'The Beatles',year:'1969'}],'album').verified.length") == 1,'Exact title, artist and year match')
    # Exercise real shared view and actual capture without account mutation.
    page.evaluate('''() => {window.chrome={storage:{local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){}}}};const h=document.createElement('div');h.id='cue-workspace';document.body.append(h);const r=h.attachShadow({mode:'open'});r.innerHTML='<div style="position:fixed;top:0;right:0;width:480px;height:580px;overflow:auto;background:#111b28;color:white"><header>Crate &amp; Cue</header><div><button role="tab" aria-controls="a">Album URLs</button><button role="tab" aria-controls="b">Playlist builder</button></div><section id="a">Existing album tool</section><section id="b">Existing playlist tool</section></div>'; }''')
    inject('features/page-export/appearance.js')
    page.wait_for_timeout(1000)
    check(page.locator('#cue-page-export-tab').count()==1,'Shared Page Export attached to YouTube workspace');check(page.locator('#cue-provider-batch-tab').count()==1,'Batch tools attached to same workspace')
    page.locator('#cue-page-export-tab').click();page.locator('#cue-page-export-host #depth').select_option('loaded');page.locator('#cue-page-export-host #scan').click();page.wait_for_timeout(500)
    check(page.locator('#cue-page-export-host #songs').inner_text()=='1','Shared export UI scans YouTube result')
    page.locator('#cue-provider-batch-tab').click();check(page.locator('#cue-provider-batch-panel').is_visible(),'Switch to integrated batch tab')
    check(page.evaluate("CueAlbumRunner.sameRoute('https://music.youtube.com/search?q=The+Beatles','https://music.youtube.com/search?q=The%20Beatles')"),'Equivalent encoded search routes')
    check(not page.evaluate("CueAlbumRunner.sameRoute('https://music.youtube.com/search?q=Other','https://music.youtube.com/search?q=The%20Beatles')"),'Unrelated navigation rejected')
    check(page.evaluate("""() => {const run=CueBatch.newRun('Example album, 1969\\nNext album','album'); const provider=CueProviders.get('music.youtube.com'); for(let i=0;i<8&&run.index===0;i++)CueAlbumRunner.recordOutcome(run,[],provider);return run.index===1&&run.rows[0].status==='no match';}"""),'Bounded search alternatives advance to next item')
    if fixtures:
        guide=(fixtures/'Pasted text(3).txt').read_text(encoding='utf-8',errors='replace')
        form=(fixtures/'Pasted text (4).txt').read_text(encoding='utf-8',errors='replace')
        setup('https://music.youtube.com/library',guide+'<div id="native-form"></div>')
        inject('src/providers/youtube-actions.js')
        page.evaluate("""form=>{window.created=0;document.querySelector('button[aria-label="New playlist"]').onclick=()=>{const host=document.querySelector('#native-form');host.innerHTML=form;const trigger=host.querySelector('[aria-label="Privacy, Public"]');trigger.onclick=()=>{host.querySelector('tp-yt-iron-dropdown').style.display='block';};host.querySelector('[aria-label^="Private,"]').onclick=()=>{trigger.setAttribute('aria-label','Privacy, Private');};host.querySelector('button[aria-label="Create"]').onclick=()=>window.created++;};}""",form)
        check('prepared' in page.evaluate("CueProviderActions.get('youtube').preparePlaylist('Example playlist','Example description')"),'Captured guide and playlist form preparation')
        check(page.locator('#title-input input').input_value()=='Example playlist','Native title populated')
        check(page.locator('textarea').input_value()=='Example description','Native description populated')
        check(page.locator('[aria-label="Privacy, Private"]').count()==1,'Private selection confirmed')
        check(page.evaluate('created')==0,'Create never submitted automatically')
    browser.close()
print(f'{checks} checks passed')

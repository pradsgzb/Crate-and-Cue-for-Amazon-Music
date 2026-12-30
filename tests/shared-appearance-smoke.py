"""Chromium fixture checks for shared themes, persistence, docking and export integration."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, shutil
ROOT=Path(__file__).resolve().parents[1]
F=ROOT/'features/page-export'
count=0
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':800},accept_downloads=True)
    def check(name,cond):
        global count
        assert cond,name
        count+=1;print('PASS',name,flush=True)
    def setup(native=False, unknown=False, route='https://music.amazon.in/playlists/test', settings=None):
        page.goto('about:blank');page.set_content('''<style>html,body{margin:0}#app{width:100%;height:100vh;background:#eee}#player{position:fixed;bottom:0;left:0;right:0;height:60px;background:#555}</style><main id="app"><div data-testid="ListItem"><span aria-label="Track 1">1</span><a href="/tracks/B000000001">Song One</a><a href="/artists/B000000002">Artist</a></div><div id="player">Player bar</div></main><div id="crate-cue"></div>''')
        body='''<header>Crate &amp; Cue</header><div id="bar" role="tablist"><button role="tab" aria-controls="a" aria-selected="true">Album URLs</button><button role="tab" aria-controls="b" aria-selected="false">Playlist Text</button></div><section id="a" role="tabpanel"><label>Album search<input id="album-input" value="Abbey Road"></label><button class="primary">Start</button><pre>Logs</pre></section><section id="b" role="tabpanel" style="display:none">Import controls</section>'''
        if native:body=body.replace('</header>','<select id="native-pos"><option>Float</option><option>Dock left</option><option>Dock right</option><option>Bottom</option></select></header>')
        if unknown:body='<header>Crate &amp; Cue</header><button>Other action</button>'
        page.evaluate('''({body,route,settings})=>{const h=document.querySelector('#crate-cue');h.style.cssText='position:fixed;right:25px;top:20px;width:450px;height:600px;z-index:1000;overflow:hidden';const r=h.attachShadow({mode:'open'});r.innerHTML=`<style>#shell{height:100%;overflow:auto;background:#131313;color:white;padding:8px;box-sizing:border-box} header{padding:6px} #bar{display:flex;flex-wrap:wrap;gap:4px}</style><div id="shell">${body}</div>`;r.querySelector('#native-pos')?.addEventListener('change',e=>{h.style.cssText='position:fixed;left:0;top:0;width:400px;height:100vh;z-index:1000;overflow:hidden';if(e.target.value==='Float')h.style.cssText='position:fixed;right:25px;top:20px;width:450px;height:600px;z-index:1000;overflow:hidden'});window.fixtureLocation=new URL(route);window.fixtureDocument=new Proxy(document,{get(t,k){if(k==='location')return fixtureLocation;const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v}});window.saved={...settings};window.chrome={storage:{local:{get:async keys=>Object.fromEntries(keys.map(k=>[k,saved[k]])),set:async data=>Object.assign(saved,data)}}};}''',{'body':body,'route':route,'settings':settings or {}})
        for name in ['appearance.js','engine.js','panel.js','integration.js']:
            page.evaluate("source=>new Function('document','location',source)(fixtureDocument,fixtureLocation)",(F/name).read_text())
        page.wait_for_timeout(100)
        if page.locator('.cue-appearance-trigger').count():page.locator('.cue-appearance-trigger').click()
    def color(selector):return page.locator(selector).evaluate('e=>getComputedStyle(e).color')
    def box(selector):return page.locator(selector).bounding_box()
    setup(settings={'cue.pageExport.theme':'light'})
    check('legacy theme migrated',page.locator('#cue-shared-theme').input_value()=='light' and page.evaluate("saved['cue.appearance.theme']")=='light')
    check('only one global theme picker',page.locator('#cue-shared-theme').count()==1 and page.locator('#theme').count()==0)
    check('all 12 choices offered',page.locator('#cue-shared-theme option').count()==12)
    page.locator('#cue-shared-theme').select_option('dracula')
    check('export uses shared palette',page.locator('#panel').evaluate("e=>getComputedStyle(e).backgroundColor")=='rgb(40, 42, 54)')
    page.keyboard.press('Escape');page.get_by_role('tab',name='Album URLs').click()
    check('theme visible across tabs',page.locator('.cue-appearance-trigger').is_visible() and color('#album-input')=='rgb(248, 248, 242)')
    check('existing input preserved',page.locator('#album-input').input_value()=='Abbey Road')
    page.locator('[data-cue-dock=right]').click();page.wait_for_timeout(600)
    a,h=box('#app'),box('#crate-cue');check('right dock reserves space',a['x']+a['width']<=h['x']+1)
    f=box('#player');check('fixed player bar follows reserved width',f['x']+f['width']<=h['x']+1)
    page.locator('[data-cue-dock=left]').click();page.wait_for_timeout(550)
    a,h=box('#app'),box('#crate-cue');check('left dock reserves space',a['x']>=h['x']+h['width']-1)
    page.locator('[data-cue-dock=bottom]').click();page.wait_for_timeout(550)
    a,h=box('#app'),box('#crate-cue');check('bottom dock reserves space',a['y']+a['height']<=h['y']+1)
    page.locator('[data-cue-dock=float]').click();page.wait_for_timeout(550)
    check('float restores page and original panel',box('#app')['width']==1280 and box('#crate-cue')['width']==450 and page.locator('#app').evaluate('e=>e.style.transform')=='')
    page.locator('[data-cue-dock=right]').click();page.locator('.cue-appearance-trigger').click();page.locator('#cue-reserve-space').uncheck();page.wait_for_timeout(550)
    check('reservation disabled restores page',box('#app')['width']==1280)
    page.locator('#cue-reserve-space').check();page.keyboard.press('Escape');page.locator('[data-cue-dock=right]').click();page.set_viewport_size({'width':600,'height':500});page.wait_for_timeout(650)
    check('small window releases reservation',box('#app')['width']==600)
    page.set_viewport_size({'width':1280,'height':800});page.wait_for_timeout(650)
    check('resize restores requested dock',box('#app')['width']<1280)
    page.evaluate("document.querySelector('#crate-cue').style.display='none'");page.wait_for_timeout(600)
    check('closed panel restores page',box('#app')['width']==1280)
    setup();page.keyboard.press('Escape')
    check('appearance controls in header',page.locator('header .cue-shared-settings').count()==1)
    check('four docking buttons',page.locator('[data-cue-dock]').count()==4)
    check('eight resize handles',page.locator('.cue-resize-handle').count()==8)
    for direction,dx,dy in [('n',0,-12),('ne',-12,-12),('e',-30,0),('se',-20,20),('s',0,20),('sw',-30,20),('w',-30,0),('nw',-30,-12)]:
        page.evaluate("document.querySelector('#crate-cue').style.cssText='position:fixed;left:300px;top:120px;width:450px;height:500px;z-index:1000;overflow:hidden'")
        before=box('#crate-cue');b=box('.cue-resize-'+direction);x=b['x']+b['width']/2;y=b['y']+b['height']/2
        page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y+dy,steps=4);page.mouse.up();after=box('#crate-cue')
        expected=(before['x']+(dx if 'w' in direction else 0),before['y']+(dy if 'n' in direction else 0),before['width']+(dx if 'e' in direction else -dx if 'w' in direction else 0),before['height']+(dy if 's' in direction else -dy if 'n' in direction else 0))
        check('pointer resize '+direction,all(abs(after[k]-v)<=2 for k,v in zip(['x','y','width','height'],expected)))
    page.locator('.cue-resize-e').focus();before=box('#crate-cue');page.keyboard.press('ArrowRight');check('keyboard resize',box('#crate-cue')['width']==before['width']+16)
    page.locator('[data-cue-dock=right]').click();check('docked handles removed',page.locator('.cue-resize-handle').count()==0)
    page.locator('[data-cue-dock=float]').click();check('floating handles restored',page.locator('.cue-resize-handle').count()==8)
    page.set_viewport_size({'width':340,'height':300});page.wait_for_timeout(650);b=box('#crate-cue');check('floating bounds constrained on viewport shrink',b['x']>=0 and b['y']>=0 and b['x']+b['width']<=341 and b['y']+b['height']<=301)
    page.set_viewport_size({'width':1280,'height':800})
    setup(native=True);page.keyboard.press('Escape');check('native position not duplicated',not page.locator('#native-pos').is_visible())
    page.locator('[data-cue-dock=left]').click();page.wait_for_timeout(600);check('native dock reserves page',box('#app')['x']>=400)
    page.locator('[data-cue-dock=float]').click();page.wait_for_timeout(600);check('native float restores page',box('#app')['width']==1280)
    setup(unknown=True);check('unknown UI untouched',page.locator('#cue-shared-theme').count()==0)
    setup(route='https://open.spotify.com/album/test');check('recognized non-Amazon shell has themes',page.locator('#cue-shared-theme').count()==1 and page.locator('#cue-page-export-tab').count()==0)
    setup(settings={'cue.appearance.theme':'contrastlight','cue.appearance.layout.music.amazon.in':'right'});check('restores global theme and dock choice',page.locator('#cue-shared-theme').input_value()=='contrastlight' and page.locator('[data-cue-dock=right]').get_attribute('aria-pressed')=='true')
    page.keyboard.press('Escape');page.locator('#depth').select_option('loaded');page.locator('#scan').click();page.wait_for_function('document.querySelector("#crate-cue").shadowRoot.querySelector("#cue-page-export-host").shadowRoot.querySelector("#selected").textContent === "1"');page.locator('#format').select_option('txt')
    with page.expect_download() as dl:page.locator('#download').click()
    check('export still downloads',Path(dl.value.path()).read_text()=='https://music.amazon.in/tracks/B000000001')
    browser.close()
print(f'{count} shared appearance checks passed')

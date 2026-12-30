"""Responsive regression against constrained native tab and docked shell fixtures.
Run: python tests/page-export-responsive-smoke.py (Playwright + Chromium).
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, shutil
ROOT=Path(__file__).resolve().parents[1]
FEATURE=ROOT/'features/page-export'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True)
    count=0
    def check(name, condition):
        global count
        assert condition, name
        count+=1
        print('PASS',name,flush=True)
    def setup(w,h,panelw,panelh,kind='native'):
        page.set_viewport_size({'width':w,'height':h})
        page.goto('about:blank')
        page.set_content('<main><div data-testid="ListItem"><span aria-label="Track 1">1</span><a href="/tracks/B000000001">Song One</a><a href="/artists/B000000002">Artist</a></div></main><div id="crate-cue"></div>')
        body='''<header>Crate &amp; Cue</header><div id="bar" role="tablist"><button role="tab" aria-controls="a" aria-selected="true">Album URLs</button><button role="tab" aria-controls="b" aria-selected="false">Playlist Text</button></div><section id="a" role="tabpanel">Album controls</section><section id="b" role="tabpanel" style="display:none">Import controls</section>''' if kind=='native' else '''<header>Crate &amp; Cue</header><div id="workspace"><section><h2>Album URLs</h2><textarea></textarea></section><section><h2>Playlist Text</h2></section></div>'''
        page.evaluate('''({body,panelw,panelh})=>{const host=document.querySelector('#crate-cue');host.style.cssText=`position:fixed;left:8px;top:18px;width:${panelw}px;height:${panelh}px;overflow:hidden`;const root=host.attachShadow({mode:'open'});root.innerHTML=`<style> #shell{box-sizing:border-box;height:100%;display:flex;flex-direction:column;overflow:hidden;padding:8px;border:1px solid} header{flex:none;padding:6px} #bar{display:flex;flex-wrap:wrap;gap:4px;flex:none} </style><div id="shell">${body}</div>`;window.fixtureLocation=new URL('https://music.amazon.in/playlists/test');window.fixtureDocument=new Proxy(document,{get(target,key){if(key==='location')return fixtureLocation;const val=Reflect.get(target,key,target);return typeof val==='function'?val.bind(target):val}});}''',{'body':body,'panelw':panelw,'panelh':panelh})
        for name in ['appearance.js','engine.js','panel.js','integration.js']:page.evaluate("source=>new Function('document','location',source)(fixtureDocument,fixtureLocation)",(FEATURE/name).read_text())
    def geometry():
        return page.evaluate('''()=>{const shell=document.querySelector('#crate-cue').shadowRoot.querySelector('#shell');const r=shell.querySelector('#cue-page-export-host').shadowRoot;const panel=r.querySelector('.panel'),body=r.querySelector('.body'),footer=r.querySelector('.footer');const b=e=>{const q=e.getBoundingClientRect();return {top:q.top,bottom:q.bottom,left:q.left,right:q.right,height:q.height}};return {shell:b(shell),panel:b(panel),body:b(body),footer:b(footer),short:panel.hasAttribute('data-short'),scroll:body.scrollHeight-body.clientHeight,panelScroll:panel.scrollHeight-panel.clientHeight,widthOverflow:panel.scrollWidth-panel.clientWidth,bodyOverflow:body.scrollWidth-body.clientWidth};}''')
    for w,h,pw,ph,kind in [(1366,768,680,650,'native'),(1024,600,520,540,'native'),(800,450,390,405,'workspace'),(360,640,340,580,'native'),(320,300,300,260,'native')]:
        setup(w,h,pw,ph,kind)
        tag=f'{w}x{h} ({kind})'
        g=geometry()
        check(tag+' panel fits clipping shell',g['panel']['bottom']<=g['shell']['bottom'] and g['panel']['bottom']<=h and g['panel']['height']>0)
        check(tag+' no horizontal overflow outside preview',g['widthOverflow']<=1 and g['bodyOverflow']<=1)
        check(tag+' scrollable content',g['panelScroll']>0 if g['short'] else g['scroll']>0)
        if not g['short']:
            check(tag+' footer visible before scrolling',g['footer']['bottom']<=g['panel']['bottom']+1)
        page.locator('#depth').select_option('loaded');page.locator('#scan').click()
        page.wait_for_function('document.querySelector("#crate-cue").shadowRoot.querySelector("#cue-page-export-host").shadowRoot.querySelector("#selected").textContent === "1"')
        page.locator('#columns-shortcut').click()
        check(tag+' columns shortcut opens settings',page.locator('#column-settings').get_attribute('open') is not None)
        page.locator('#checks input').last.scroll_into_view_if_needed()
        check(tag+' column controls reachable',page.locator('#checks input').last.evaluate('''e=>{const r=e.getRootNode(),p=r.querySelector('.panel'),b=(p.hasAttribute('data-short')?p:r.querySelector('.body')).getBoundingClientRect(),q=e.getBoundingClientRect();return q.top>=b.top-1&&q.bottom<=b.bottom+1&&q.bottom<=innerHeight}'''))
        page.locator('#format').select_option('txt')
        with page.expect_download() as dl: page.locator('#download').click()
        check(tag+' download works',Path(dl.value.path()).read_text()=='https://music.amazon.in/tracks/B000000001')
    setup(1024,768,500,650)
    page.evaluate("document.querySelector('#crate-cue').style.height='310px'")
    page.wait_for_timeout(900)
    g=geometry();check('recalculates on parent resize',g['panel']['bottom']<=g['shell']['bottom'] and g['panel']['height']<310)
    page.evaluate("document.querySelector('#crate-cue').style.height='650px'")
    page.wait_for_timeout(900)
    g=geometry();check('restores regular footer when enlarged',not g['short'] and g['footer']['bottom']<=g['panel']['bottom']+1)
    print(f'{count} responsive checks passed')
    browser.close()

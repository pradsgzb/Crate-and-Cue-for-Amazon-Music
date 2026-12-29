"""Run with Python Playwright and Chromium installed; uses synthetic extension shells."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, shutil
ROOT=Path(__file__).resolve().parents[1]
FEATURE=ROOT/'features/page-export'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True)
    def init(url,body):
        page.goto('about:blank')
        page.set_content('<main><div data-testid="ListItem"><span aria-label="Track 1">1</span><a href="/tracks/B000000001">Song One</a><a href="/artists/B000000002">Artist</a></div></main><div id="crate-cue"></div>')
        page.evaluate("""({body,url})=>{const root=document.querySelector('#crate-cue').attachShadow({mode:'open'});root.innerHTML=body;window.fixtureLocation=new URL(url);window.fixtureDocument=new Proxy(document,{get(target,key){if(key==='location')return fixtureLocation;const val=Reflect.get(target,key,target);return typeof val==='function'?val.bind(target):val}});}""",{'body':body,'url':url})
        for name in ['engine.js','panel.js','integration.js']:page.evaluate("source=>new Function('document','location',source)(fixtureDocument,fixtureLocation)",(FEATURE/name).read_text())
    def check(name,condition):
        assert condition,name
        print('PASS',name,flush=True)
    native='''<div><header>Crate &amp; Cue</header><div id="bar" role="tablist"><button role="tab" aria-controls="a" aria-selected="true">Album URLs</button><button role="tab" aria-controls="b" aria-selected="false">Playlist Text</button></div><section id="a" role="tabpanel">Album controls</section><section id="b" role="tabpanel" style="display:none">Import controls</section></div>'''
    init('https://music.amazon.in/playlists/test',native)
    check('playlist auto-select',page.locator('#cue-page-export-tab').get_attribute('aria-selected')=='true')
    check('original views hidden',not page.locator('#a').is_visible() and not page.locator('#b').is_visible())
    check('no separate launcher',page.locator('#launch').count()==0)
    page.locator('#depth').select_option('loaded');page.locator('#scan').click()
    page.wait_for_function('document.querySelector("#crate-cue").shadowRoot.querySelector("#cue-page-export-host").shadowRoot.querySelector("#selected").textContent === "1"')
    check('embedded scan',page.locator('#selected').inner_text()=='1')
    page.locator('#format').select_option('txt')
    with page.expect_download() as dl:page.locator('#download').click()
    check('real download',Path(dl.value.path()).read_text()=='https://music.amazon.in/tracks/B000000001')
    page.get_by_role('tab',name='Album URLs').click();check('return to original tab',page.locator('#a').is_visible() and not page.locator('#b').is_visible())
    page.wait_for_timeout(850);check('manual selection respected',page.locator('#cue-page-export-tab').get_attribute('aria-selected')=='false')
    page.evaluate("fixtureLocation.pathname = '/playlists/another'");page.wait_for_timeout(850);check('SPA playlist detection',page.locator('#cue-page-export-tab').get_attribute('aria-selected')=='true')
    check('stale export invalidated',page.locator('#download').is_disabled())
    init('https://music.amazon.in/search/test',native);check('search preserves original selection',page.locator('#a').is_visible() and not page.locator('#cue-page-export-tabpanel').is_visible())
    page.locator('#cue-page-export-tab').click();check('manual export on search',page.locator('#cue-page-export-tabpanel').is_visible())
    init('https://music.amazon.in/user-playlists/test','<div><header>Crate &amp; Cue</header><div id="workspace"><section><h2>Album URLs</h2><textarea></textarea></section><section><h2>Playlist Text</h2></section></div></div>')
    check('dockable workspace auto-select',page.locator('#cue-page-export-tabpanel').is_visible() and not page.locator('#workspace').is_visible())
    page.locator('#cue-existing-tools-tab').click();check('dockable workspace restore',page.locator('#workspace').is_visible())
    init('https://music.amazon.in/playlists/test','<div><header>Crate &amp; Cue</header><button>Other action</button></div>');check('unknown layout unchanged',page.locator('#cue-page-export-tab').count()==0 and page.get_by_role('button',name='Other action').is_visible())
    browser.close()

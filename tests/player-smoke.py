"""UI regression tests with simulated HTTPS players and extension APIs.
Pass a directory containing the extracted build. All page requests are intercepted.
Install Python Playwright and its Chromium browser, or set CHROMIUM_PATH.
"""
import os
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit,unquote
from pathlib import Path
from html import escape
import json,sys,re
folder=Path(sys.argv[1] if len(sys.argv)>1 else str(Path(__file__).resolve().parents[1]))
manifest=json.loads((folder/'manifest.json').read_text())
worker=(folder/'background.js').read_text()
worker=re.sub(r"importScripts\('([^']+)'\);",lambda m:(folder/m[1]).read_text(),worker)
def js(host):
    scripts='\n'.join((folder/f).read_text() for group in manifest['content_scripts'] if ('https://'+host+'/*') in group['matches'] for f in group['js'])
    return """(()=>{
const orig=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(opt){return orig.call(this,{mode:'open'})};
const storage=store=>({
 async get(keys){const out={}; for(const key of (keys==null?Object.keys(store).map(s=>s.slice(5)):[].concat(keys))) {const value=store.getItem('test.'+key); if(value!==null)out[key]=JSON.parse(value);}return out;},
 async set(values){for(const [key,value] of Object.entries(values))store.setItem('test.'+key,JSON.stringify(value));},
 async remove(keys){for(const key of [].concat(keys)) store.removeItem('test.'+key);}
});
let receive,show;
const noop={addListener(){}};
const shared={local:storage(localStorage),session:storage(sessionStorage),onChanged:noop};
const workerAPI={storage:shared,tabs:{onRemoved:noop},action:{onClicked:noop},runtime:{onMessage:{addListener:fn=>receive=fn}}};
const contentAPI={storage:shared,runtime:{getManifest:()=>(%s),onMessage:{addListener:fn=>{if(!show)show=fn}},sendMessage:msg=>new Promise(resolve=>receive(structuredClone(msg),{tab:{id:1},frameId:0,documentId:'document',url:location.href},response=>resolve(structuredClone(response))))}};
((chrome)=>{%s})(workerAPI);
addEventListener('DOMContentLoaded',()=>{((chrome)=>{%s})(contentAPI); window.testOpen=()=>new Promise(r=>show({op:'showPanel'},{},r));});
})();"""%(json.dumps(manifest),worker,scripts)
q='Thanda Thanda Pani, Baba Sehgal'
def handler(route):
    u=urlsplit(route.request.url)
    if u.hostname=='itunes.apple.com':
        return route.fulfill(json={'results':[{'collectionName':'Thanda Thanda Pani','artistName':'Baba Sehgal','collectionViewUrl':'https://music.apple.com/in/album/thanda/123?uo=4','releaseDate':'1992-10-01'}]})
    body=''
    if u.hostname.startswith('music.amazon') and u.path.startswith('/search/'):
        term=unquote(u.path[8:])
        body=f'<h1>Search results for “{escape(term)}”</h1><div data-testid="SearchResultsWidget_Albums"><article><a href="/albums/B000000001">Thanda Thanda Pani</a><p>Baba Sehgal</p></article></div>'
    elif u.path.startswith('/albums/'): body='<h1>Thanda Thanda Pani</h1><p>Baba Sehgal</p>'
    if u.hostname not in ['music.amazon.in','music.amazon.com','www.jiosaavn.com','music.apple.com','open.spotify.com','music.youtube.com']:return route.abort()
    route.fulfill(content_type='text/html',body='<!doctype html><meta charset=utf-8><style>body{background:#10151e;color:#ccc;font:14px system-ui}</style><main>'+body+'</main>')
sources={
 'music.amazon.in':('amazon','/albums/B000000001','/tracks/B000000002'),
 'open.spotify.com': ('spotify','/album/4aawyAB9vmqN3uQ7FjRGTy','/track/7ouMYWpwJ422jRcDASZB7P'),
 'music.apple.com':('apple','/in/album/thanda/123','/in/album/thanda/123?i=242'),
 'music.youtube.com':('youtube','/browse/MPREb_12345','/watch?v=AAAABBBBCCC'),
 'www.jiosaavn.com':('jio','/album/album-slug/123,AbCd_','/song/song-slug/idNum')
}
def run(host,tab,context):
    name,album,track=sources[host]
    origin='https://'+host
    errors=[]
    t=tab
    t.set_default_timeout(6000)
    t.on('pageerror',lambda exc: (print('PAGE ERROR',exc),errors.append(str(exc))))
    t.on('dialog',lambda d:d.dismiss())
    t.route('**/*',handler)
    t.add_init_script(script=js(host))
    t.goto(origin+('/in/' if name=='apple' else '/'))
    assert t.locator('#crate-cue-workspace').count()==0
    assert t.evaluate('testOpen()')['open']
    loc=lambda i:t.locator('#'+i)
    panel=loc('crate-cue-workspace')
    panel.wait_for()
    assert loc('support').get_attribute('href')=='https://paypal.me/archanain'
    def check():
        b=panel.bounding_box()
        assert b['x']>=0 and b['y']>=0 and b['x']+b['width']<=t.viewport_size['width'] and b['y']+b['height']<=t.viewport_size['height'],b
        assert t.locator('.shell').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    check()
    loc('minimize').click()
    assert panel.bounding_box()['height']==57
    loc('minimize').click()
    brand=t.locator('.brand').bounding_box()
    t.mouse.move(brand['x']+20,brand['y']+12);t.mouse.down();t.mouse.move(340,125,steps=12);t.mouse.up()
    t.wait_for_timeout(80)
    assert panel.get_attribute('data-dock')=='float'
    assert abs(panel.bounding_box()['x']-306)<3
    check()
    loc('corner').focus(); t.keyboard.press('ArrowRight')
    for side in ['bottom','left','right','float']:
        loc('dock-side').select_option(side); check()
    t.set_viewport_size({'width':344,'height':570}); t.wait_for_timeout(120);check()
    t.set_viewport_size({'width':1280,'height':800}); t.wait_for_timeout(100)
    loc('dock-side').select_option('reset')
    if name=='amazon' and (folder/'collector.js').exists():
        loc('albums').fill(q)
        loc('start').click()
        loc('status').filter(has_text='Finished').wait_for(timeout=15000)
        assert loc('urls').input_value()==origin+album+' — '+q
        assert t.locator('#am-album-collector-report').count()==0
        loc('playlists-tab').click()
        loc('playlist-json').fill('First Song, Artist\nSecond Song')
        loc('playlist-name').fill('Test')
        loc('import').click()
        assert len(context.pages)==1
        loc('guide-tab').click()
    else:
        loc('guide-album-input').fill(q+'\nMade in India\n'+q)
        loc('guide-album-build').click()
        assert loc('guide-album-progress').inner_text().strip()=='0/2 saved'
        loc('guide-album-link').fill('https://wrong.example/'+album);loc('guide-album-save').click()
        assert 'Open a specific' in loc('guide-album-message').inner_text()
        if name=='apple':
            loc('guide-album-lookup').click()
            t.locator('#guide-album-choices button').first.click()
        else:
            loc('guide-album-search').click()
            t.wait_for_url('**/search*',timeout=2500) if '/search?' in t.url else None
            assert q in unquote(t.url),t.url
            t.goto(origin+album)
            loc('guide-album-capture').click()
        assert loc('guide-album-progress').inner_text()=='1/2 saved'
        loc('guide-album-skip').click()
        with t.expect_download() as dl: loc('guide-album-csv').click()
        assert q in dl.value.path().read_text()
        loc('playlists-tab').click()
    loc('guide-track-name').fill('Evening mix')
    loc('guide-track-input').fill(origin+track+'\nSecond Song')
    loc('guide-track-build').click()
    assert loc('guide-track-progress').inner_text()=='1/2 saved'
    with t.expect_download() as dl:loc('guide-track-html').click()
    assert 'Evening mix' in dl.value.path().read_text()
    loc('dock-side').select_option('float')
    t.reload()
    assert loc('guide-track-progress').inner_text()=='1/2 saved'
    assert panel.get_attribute('data-dock')=='float'
    loc('data').click()
    assert loc('help').is_visible()
    assert not errors,errors
    print('PASS',host,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH'),args=['--disable-gpu'])
    for host in sources:
        ctx=browser.new_context(viewport={'width':1280,'height':800})
        t=ctx.new_page()
        try: run(host,t,ctx)
        except:
            t.screenshot(path='player-smoke-error.png')
            print(t.url,t.locator('.shell').inner_text()[:600] if t.locator('.shell').count() else '')
            raise
        ctx.close()
    browser.close()

"""Run the real manifest scripts in Chromium, retaining closed Shadow DOM.
No account/network requests; mock Chrome storage and native provider actions.
Optional argument is directory containing the supplied HTML captures.
"""
from pathlib import Path
import json, os, sys, shutil
from playwright.sync_api import sync_playwright
ROOT=Path(os.environ.get('CUE_BUILD',Path(__file__).resolve().parents[1]))
CAP=Path(sys.argv[1]) if len(sys.argv)>1 else None
MANIFEST=json.loads((ROOT/'manifest.json').read_text())

def capture(name,fallback):
    p=CAP/name if CAP else None
    return p.read_text(encoding='utf-8') if p and p.exists() else fallback

SONG='''<ytmusic-responsive-list-item-renderer><yt-formatted-string class="title"><a href="watch?v=8MGrTEUgBwY">Shree Hanuman Chalisa</a></yt-formatted-string><div class="secondary-flex-columns"><yt-formatted-string>Song • <a href="channel/UCGl1UY5uZMOYZ6LXIbK8nIw">Hariharan</a></yt-formatted-string></div><ytmusic-menu-renderer><button aria-label="Action menu">...</button></ytmusic-menu-renderer></ytmusic-responsive-list-item-renderer>'''
ALBUM='''<ytmusic-responsive-list-item-renderer><yt-formatted-string class="title"><a href="browse/MPREb_test">Abbey Road</a></yt-formatted-string><div class="secondary-flex-columns"><yt-formatted-string>Album • <a href="channel/UCtest">The Beatles</a> • 1969</yt-formatted-string></div></ytmusic-responsive-list-item-renderer>'''
GUIDE='''<ytmusic-guide-section-renderer><button aria-label="New playlist">New playlist</button></ytmusic-guide-section-renderer>'''
FORM='''<ytmusic-playlist-form><div id="title-input"><input></div><textarea></textarea><div role="button" aria-label="Privacy, Public">Privacy</div><div role="option" aria-label="Private, Only you can view">Private</div><button aria-label="Create">Create</button></ytmusic-playlist-form>'''

HARNESS=r'''({address,scripts,local,session})=>{
 const roots=new WeakMap();const native=Element.prototype.attachShadow;
 Element.prototype.attachShadow=function(options){const r=native.call(this,options);roots.set(this,r);return r;};
 window.outerRoot=()=>roots.get(document.querySelector('#crate-cue-workspace'));
 window.activeRoot=()=>{const page=outerRoot().querySelector('[role=tabpanel]:not([hidden])');return page.querySelector(":scope > div:not([hidden]) > div")?.shadowRoot||page.firstElementChild?.shadowRoot||page;};
 window.outer=id=>outerRoot().getElementById(id);window.inner=id=>activeRoot().getElementById?.(id)||activeRoot().querySelector('#'+id);
 window.fixtureLocation=new URL(address);window.navigateRequests=[];
 fixtureLocation.assign=url=>{navigateRequests.push(url);fixtureLocation.href=url;};fixtureLocation.reload=()=>{};
 window.fixtureDocument=new Proxy(document,{get(target,key){if(key==='location')return fixtureLocation;const v=Reflect.get(target,key,target);return typeof v==='function'?v.bind(target):v;}});
 const store={...local};window.savedSession={...session};let listeners=[];
 const area={async get(keys){return Object.fromEntries([].concat(keys??Object.keys(store)).map(k=>[k,store[k]]));},async set(v){Object.assign(store,v);},async remove(keys){for(const k of [].concat(keys))delete store[k];}};
 window.chrome={storage:{local:area,onChanged:{addListener(){}}},runtime:{getManifest:()=>({version:'1.1.0'}),onMessage:{addListener:fn=>listeners.push(fn)},async sendMessage(msg){if(msg.channel==='workspace'){if(msg.op==='load')return {value:[{},savedSession]};if(msg.op==='store'){Object.assign(savedSession,msg.values);return {value:true};}}if(msg.channel==='collector')return {value:{job:null,owner:'none'}};return {value:{}};}}};
 window.confirm=()=>true;
 const run=new Function('document','location','chrome',scripts+'\nreturn cueReady;');
 return run(fixtureDocument,fixtureLocation,chrome).then(()=>new Promise(resolve=>{for(const l of listeners)l({op:'showPanel'},{},resolve);}));
}'''

def scripts(host):
    return '\n;\n'.join((ROOT/f).read_text() for g in MANIFEST['content_scripts'] if 'https://'+host+'/*' in g['matches'] for f in g['js'])

count=0
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
    def setup(host,address,body,session=None):
        page=browser.new_page(viewport={'width':1280,'height':800},accept_downloads=True)
        page.route('**/*',lambda route: route.abort())
        page.set_content('<style>body{margin:0;background:#151515;color:white}main{min-height:100vh}ytmusic-responsive-list-item-renderer,ytmusic-guide-section-renderer,ytmusic-playlist-form{display:block}yt-formatted-string{display:block}button{padding:6px}</style>'+body,wait_until='domcontentloaded')
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        assert page.evaluate(HARNESS,{'address':address,'scripts':scripts(host),'local':{},'session':session or {}})['open']
        page.wait_for_timeout(150)
        return page,errors
    def check(name,condition):
        global count
        assert condition,name
        count+=1;print('PASS',name,flush=True)
    def click(id):page.evaluate('(id)=>inner(id).click()',id)
    def tab(id):page.evaluate('(id)=>outer(id+"-tab").click()',id);page.wait_for_timeout(100)
    def fill(id,v):page.evaluate('([id,v])=>{const e=inner(id);e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));}',[id,v])
    def wait(expr):page.wait_for_function(expr,timeout=12000)
    host='music.youtube.com';address='https://'+host+'/search?q=Hanuman'
    search=capture('Pasted text (3).txt',SONG+ALBUM)
    page,errors=setup(host,address,'<main>'+search+'</main>'+capture('Pasted text(3).txt',GUIDE))
    check('real closed shadow root',page.evaluate('document.querySelector("#crate-cue-workspace").shadowRoot===null&&outerRoot().mode==="closed"'))
    check('native YouTube tabs',page.evaluate('[...outerRoot().querySelectorAll("[role=tab]")].map(e=>e.textContent)')==['Album URLs','Playlist creator','Link queue','Page Export','Studio'])
    check('shared collector mounted',page.evaluate('!!inner("albums")&&!!inner("skipProcessed")&&!!inner("failedCard")&&!!inner("urls")'))
    check('native album cards inherit the chosen theme',page.evaluate('''()=>{const card=outer("albums-view").querySelector(".field-card");const palette=getComputedStyle(outerRoot().querySelector(".shell")).getPropertyValue("--cue-theme-surface").trim();const sample=document.createElement("div");sample.style.background=palette;document.body.append(sample);const match=getComputedStyle(sample).backgroundColor===getComputedStyle(card).backgroundColor;sample.remove();return match;}'''))
    click('guided-album')
    check('native album controller mounted',page.evaluate('inner("kind").value==="album"'))
    check('global appearance in native header',page.evaluate('!!outerRoot().querySelector("header .cue-appearance-trigger")'))
    tab('export');page.evaluate('inner("depth").value="loaded"');click('scan');wait('!inner("scan").disabled');
    counts=page.evaluate('[inner("songs").textContent,inner("albums").textContent]');check('captured YouTube songs and albums',counts==(['8','3'] if CAP else ['1','1']))
    page.evaluate('inner("format").value="txt";inner("format").dispatchEvent(new Event("change"))')
    with page.expect_download() as dl:click('download')
    check('actual TXT export','watch?v=8MGrTEUgBwY' in Path(dl.value.path()).read_text())
    tab('playlists')
    check('shared playlist creator mounted',page.evaluate('!!inner("playlist-json")&&!!inner("import")&&inner("yt-privacy").value==="public"'))
    fill('playlist-json','{"albumName":"Night","songs":[{"songName":"Song A"},{"songName":"Song B"}]}')
    check('destination and JSON preview',page.evaluate('inner("playlist-preview").textContent.includes("2 songs · Night")'))
    click('guided-song')
    check('native playlist controller mounted',page.evaluate('inner("kind").value==="song"'))
    fill('input','Shree Hanuman Chalisa, Hariharan');click('start');wait('!inner("read").disabled');click('read');wait('inner("results").querySelector("button")');
    check('exact song and artist matching',page.evaluate('inner("results").textContent.includes("Hariharan")&&!inner("results").textContent.includes("Sonu Nigam")'))
    # Simulate the actual popup appearing after the row-specific triple-dot click.
    page.evaluate('''()=>{for(const b of document.querySelectorAll('button[aria-label="Action menu"]'))b.addEventListener('click',()=>{document.querySelector('ytmusic-menu-popup-renderer')?.remove();const menu=document.createElement('ytmusic-menu-popup-renderer');menu.innerHTML='<ytmusic-menu-navigation-item-renderer role="menuitem" aria-label="Save to playlist">Save to playlist</ytmusic-menu-navigation-item-renderer>';document.body.append(menu);menu.firstElementChild.onclick=()=>{window.savedDialog=true;menu.remove();};});const b=document.querySelector('button[aria-label="Save to playlist"]');if(b)b.onclick=()=>{window.savedDialog=true;};}''')
    page.evaluate('inner("results").querySelector("button").click()');wait('window.savedDialog===true');wait('document.querySelector("#crate-cue-workspace").dataset.mini==="true"');
    check('save dialog opened and workspace minimized',True)
    page.evaluate('outer("minimize").click()');check('save not falsely marked complete',page.evaluate('JSON.parse(savedSession["provider.batch.v2.song"]).rows[0].status')=='awaiting native confirmation')
    page.evaluate('inner("results").querySelectorAll("button")[1].click()');wait('JSON.parse(savedSession["provider.batch.v2.song"]).index===1');check('explicit user confirmation',page.evaluate('JSON.parse(savedSession["provider.batch.v2.song"]).rows[0].status')=='confirmed by user')
    # Positive guided creation is exercised with real helper navigations in youtube-library-smoke.py.
    page.evaluate('activeRoot().querySelector("details:last-of-type").open=true')
    check('guided Public default',page.evaluate('inner("privacy").value==="public"'))
    page.evaluate('()=>{window.confirm=()=>false;window.open=()=>{window.unexpectedTab=true}}')
    fill('name','Regression playlist');fill('desc','Test description');click('create')
    wait('!inner("create").disabled')
    check('guided decline leaves account untouched',page.evaluate('!window.unexpectedTab'))
    page.evaluate('window.confirm=()=>true')
    tab('albums');fill('input','Abbey Road, The Beatles, 1969');click('start');wait('!inner("auto").disabled');check('separate album and song checkpoints',page.evaluate('JSON.parse(savedSession["provider.batch.v2.album"]).kind==="album"&&JSON.parse(savedSession["provider.batch.v2.song"]).index===1'))
    click('search');wait('fixtureLocation.searchParams.get("q")==="Abbey Road, The Beatles, 1969"');page.evaluate('html=>document.querySelector("main").innerHTML=html',ALBUM);click('read');wait('inner("results").textContent.includes("Abbey Road")');check('year-qualified album matching',page.evaluate('JSON.parse(savedSession["provider.batch.v2.album"]).rows[0].urls[0]')=='https://music.youtube.com/browse/MPREb_test')
    page.evaluate('outerRoot().querySelector("[data-cue-dock=float]").click()');page.wait_for_timeout(100);check('eight native floating handles',page.evaluate('outerRoot().querySelectorAll(".cue-resize-handle").length')==8)
    page.evaluate('outerRoot().querySelector(".cue-appearance-trigger").click();outer("cue-shared-theme").value="light";outer("cue-shared-theme").dispatchEvent(new Event("change"))');check('global theme reaches native shell',page.evaluate('outerRoot().querySelector(".shell").style.getPropertyValue("--cue-theme-ink")')=='#142334')
    page.evaluate('outerRoot().querySelector(".cue-appearance-trigger").click()');tab('export');page.set_viewport_size({'width':344,'height':420});page.wait_for_timeout(600);check('responsive native panel stays in viewport',page.evaluate('document.querySelector("#crate-cue-workspace").getBoundingClientRect().right<=innerWidth'))
    page.evaluate('inner("columns-shortcut").scrollIntoView({block:"nearest"})');check('column shortcut scroll-accessible',page.evaluate('inner("columns-shortcut").getBoundingClientRect().bottom<=innerHeight+1'))
    check('no YouTube script errors',not errors);page.close()
    # A new document receives the real stored checkpoint and performs automatic album collection.
    state={'version':1,'kind':'album','index':0,'active':True,'expected':'https://music.youtube.com/search?q=Abbey%20Road','rows':[{'query':'Abbey Road','title':'Abbey Road','artist':'The Beatles','year':'1969','status':'pending','urls':[]}]}
    page,errors=setup(host,state['expected'],'<main>'+ALBUM+'</main>',{'panel.open':'yes','amazonMusic.albumCollector.panel4.feature':'albums','provider.batch.v2.album':json.dumps(state),'youtube.manual.album':'yes'})
    wait('JSON.parse(savedSession["provider.batch.v2.album"]).active===false');check('automatic album checkpoint completes on new document',page.evaluate('JSON.parse(savedSession["provider.batch.v2.album"]).rows[0].status')=='matched');check('automatic collection has no script errors',not errors);page.close()
    page,errors=setup(host,'https://'+host+'/playlist?list=PLexample','<main>'+SONG+'</main>');check('playlist auto-select export',page.evaluate('outer("export-tab").getAttribute("aria-selected")')=='true');page.close()
    host='music.amazon.in';page,errors=setup(host,'https://'+host+'/search/test','<main>'+capture('Searched Album List.txt','<div data-testid="CarouselItem"><a href="/albums/B000000001">Album</a></div>')+'</main>');check('Amazon native tabs',page.evaluate('[...outerRoot().querySelectorAll("[role=tab]")].map(e=>e.textContent)')==['Album URLs','Playlist creator','Link queue','Page Export','Studio']);tab('export');page.evaluate('inner("depth").value="loaded"');click('scan');wait('!inner("scan").disabled');check('Amazon exporter still mounted',int(page.evaluate('inner("albums").textContent'))==(10 if CAP else 1));check('no Amazon script errors',not errors);page.close()
    host='open.spotify.com';page,errors=setup(host,'https://'+host+'/','<main></main>');check('other provider guided tabs preserved',page.evaluate('[...outerRoot().querySelectorAll("[role=tab]")].map(e=>e.textContent)')==['Album URLs','Playlist builder','Studio']);check('other provider global appearance',page.evaluate('!!outerRoot().querySelector("header .cue-appearance-trigger")'));page.close();browser.close()
print(f'{count} native workspace checks passed')

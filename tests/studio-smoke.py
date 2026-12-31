"""No account access. All navigation is intercepted by the fixture player."""
from pathlib import Path
import json, os, runpy, shutil
from playwright.sync_api import sync_playwright
from youtube_harness import ROOT, ORIGIN, BOOT, worker, src, manifest
fixture=runpy.run_path(str(Path(__file__).with_name('youtube-search-smoke.py')))
chrome=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')

def content(origin):
    return '\n;\n'.join((ROOT/f).read_text() for g in manifest['content_scripts'] if origin+'/*' in g['matches'] for f in g['js'])

def open_studio(page,script=src):
    assert page.evaluate(BOOT,[worker,script])['open']
    page.evaluate("""()=>{window.st=id=>$('st-'+id);window.mode=v=>{st('mode').value=v;st('mode').dispatchEvent(new Event('change'))};$('studio-tab').click()}""")

def click(page,key):
    page.evaluate("k=>st(k).click()",key)
    page.wait_for_function("!st('check').disabled",timeout=80000)
    return page.evaluate("st('message').textContent")

def add(page,groups):
    page.evaluate("groups=>fill('st-text',JSON.stringify(groups))",groups)
    msg=click(page,'add')
    assert 'in this batch' in msg,msg

def request_count(page):
    return page.evaluate("JSON.parse(localStorage.trace||'[]').filter(x=>x[0]==='input').length")

def test_youtube(browser,errors):
    ctx=browser.new_context(service_workers='block',viewport={'width':1340,'height':920})
    ctx.route('**/*',fixture['respond'])
    ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
    songs=fixture['SONGS'][:3]
    data=dict(mode='batch',songs=songs,menu=fixture['MENU'],chooser=fixture['CHOOSER'],name=fixture['NAME'],list=fixture['LIST'])
    ctx.add_init_script("document.addEventListener('DOMContentLoaded',()=>("+fixture['INIT']+")("+json.dumps(data)+"));")
    p=ctx.new_page()
    p.goto(ORIGIN+'/')
    p.evaluate("v=>localStorage.saved=JSON.stringify([v])",songs[0]['video'])
    open_studio(p)
    add(p,[dict(name=fixture['NAME'],songs=songs+[songs[1]])])
    msg=click(p,'check')
    assert '1 already present' in msg and '2 missing' in msg and '1 duplicate' in msg,msg
    assert not request_count(p)
    print('PASS review precedes all searches and saves',flush=True)
    msg=click(p,'resolve')
    assert '2 ready' in msg and p.evaluate('JSON.parse(localStorage.saved).length')==1,msg
    msg=click(p,'run')
    assert '2 verified added' in msg,msg
    initial=request_count(p)
    msg=click(p,'check')
    assert '3 already present' in msg and request_count(p)==initial and p.evaluate("st('run').hidden"),msg
    assert p.evaluate("JSON.parse(localStorage.saved).length")==3
    print('PASS lookup-only, approval, verification and idempotent repeat',flush=True)
    click(p,'clear')
    p.evaluate("mode('files')")
    add(p,[dict(name='Morning',songs=songs[:2]),dict(name='Evening',songs=songs[1:])])
    p.evaluate("fill('st-compare-text','Test 1, Artist')")
    msg=click(p,'check')
    assert '2 already present' in msg and '2 missing' in msg and p.evaluate("st('run').hidden"),msg
    assert request_count(p)==initial
    with p.expect_download(timeout=12000) as download:
        click(p,'xlsx')
    click(p,'clear')
    target=p.evaluate_handle("st('files')")
    target.as_element().set_input_files(dict(name='fixture.xlsx',mimeType='application/octet-stream',buffer=download.value.path().read_bytes()))
    click(p,'add')
    p.wait_for_function("st('groups').childElementCount===2",timeout=10000)
    assert 'Morning' in p.evaluate("st('groups').textContent")
    print('PASS multi-list local compare and Excel template round trip',flush=True)
    ctx.close()

def test_amazon(browser,errors):
    host='https://music.amazon.in'
    ctx=browser.new_context(service_workers='block')
    ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
    def handle(route):
        address=route.request.url
        if not address.startswith(host+'/user-playlists/'):return route.abort()
        name='Morning' if address.endswith('One') else 'Evening'
        route.fulfill(content_type='text/html',body=f"""<!doctype html><main><header><h1 data-testid="PageHeaderMetadata_Headline">{name}</h1>
        <div>1 song</div><button onclick="localStorage.wrote=1">Make public</button></header>
        <div role="grid"><div role="row" data-testid="Playlist_TrackRow">
        <a href="/tracks/B000000001" data-testid="Playlist_TrackTitle">Rain</a>
        <a href="/artists/B000000003">Asha Vale</a></div></div>
        <button data-testid="SearchBox_SearchIconButton">Search</button></main>""" + r"""<script>
 const id=location.pathname.endsWith('One')?'Morning':'Evening';
 const saved=()=>JSON.parse(localStorage.added||'[]');
 if(saved().includes(id)){
 document.querySelector('[role=grid]').insertAdjacentHTML('beforeend','<div role="row" data-testid="Playlist_TrackRow"><a href="/tracks/B000000002" data-testid="Playlist_TrackTitle">Tomorrow</a><a href="/artists/B000000003">Asha Vale</a></div>');
 document.querySelector('header div').textContent='2 songs';
 }
 // Collapsed header, click-to-edit replacement, then a controlled input.
 const icon=document.querySelector('[data-testid=SearchBox_SearchIconButton]');
 icon.onclick=()=>{
   const box=document.createElement('input');
   box.dataset.testid='SearchBox_TextInput';
   box.readOnly=true;
   icon.after(box);
   if(window.opener) icon.remove();
   box.onclick=()=>{
     const input=box.cloneNode();
     input.readOnly=false;
     setTimeout(()=>box.replaceWith(input),20);
     let active=false, query='';
     input.onmousedown=()=>active=false;
     input.onclick=()=>active=document.activeElement===input;
     input.oninput=e=>{
       localStorage.searched=1;
       if(!active || !e.composed || document.activeElement!==input) localStorage.badInput=1;
       else query=input.value;
     };
     input.onkeydown=e=>{if(e.key==='Enter')submit()};
     icon.onclick=()=>{
       if(!localStorage.ignoredIcon){localStorage.ignoredIcon=1;return}
       localStorage.iconAccepted=1;
       submit();
     };
     function submit(){
       if(!active || !query || query!==input.value){localStorage.badSubmission=1;return}
       active=false;
       showResults();
     }
   };
 };
 function showResults(){
 localStorage.searchCount=String(Number(localStorage.searchCount||0)+1);
 const main=document.querySelector('main');
 main.querySelector('[role=grid]')?.remove();
 main.querySelector('section')?.remove();
 main.insertAdjacentHTML('beforeend','<section data-testid="SearchResultsWidget_Track">'+['Wrong Artist','Asha Vale'].map((artist,i)=>'<div data-testid="SearchResults_TrackItem"><a data-testid="SearchResults_TrackTitle" href="/tracks/B00000000'+(3-i)+'">Tomorrow</a><a href="/artists/B000000003">'+artist+'</a><button data-testid="Track_OverflowMenu">More</button></div>').join('')+'</section>');
 const buttons=main.querySelectorAll('section button');
 buttons[0].onclick=()=>localStorage.wrong=1;
 buttons[1].onclick=()=>{
 document.body.insertAdjacentHTML('beforeend','<div role="menu"><button role="menuitem">Add to Playlist</button></div>');
 document.querySelector('[role=menuitem]').onclick=()=>{
 document.querySelector('[role=menu]').remove();
 document.body.insertAdjacentHTML('beforeend','<div data-testid="AddToPlaylistModal">'+['Morning','Evening'].map(title=>'<button><span data-testid="PlaylistItem_Title">'+title+'</span></button>').join('')+'</div>');
 const modal=document.querySelector('[data-testid=AddToPlaylistModal]');
 if(localStorage.filterRequired){
   modal.insertAdjacentHTML('afterbegin','<input type="search" placeholder="Search playlists">');
   const filter=modal.querySelector('input');
   const rows=[...modal.querySelectorAll('button')];
   rows.forEach(b=>b.hidden=true);
   filter.onclick=()=>filter.ready=document.activeElement===filter;
   filter.oninput=()=>{if(filter.ready)rows.forEach(b=>b.hidden=b.textContent!==filter.value)};
   filter.onkeydown=()=>localStorage.badSubmission=1;
 }
 modal.querySelectorAll('button').forEach(b=>b.onclick=()=>{
 localStorage.added=JSON.stringify([...saved(),b.textContent]);modal.remove()
 });
 }
 };
 };
 </script>
""")
    ctx.route('**/*',handle)
    p=ctx.new_page()
    p.goto(host+'/user-playlists/One')
    open_studio(p,content(host))
    msg=click(p,'capture')
    assert 'Captured 1' in msg,msg
    click(p,'clear')
    items=[dict(name=name,target=dict(playlistUrl=host+'/user-playlists/'+suffix),songs=[dict(title=t,artist='Asha Vale') for t in ['Rain','Tomorrow','Tomorrow']]) for name,suffix in [('Morning','One'),('Evening','Two')]]
    add(p,items)
    msg=click(p,'check')
    assert '2 already present' in msg and '2 missing' in msg and '2 duplicate' in msg,msg
    assert not p.evaluate('localStorage.wrote||localStorage.searched')
    print('PASS Amazon source capture and two destination scans without searches or visibility changes',flush=True)
    msg=click(p,'resolve')
    assert 'Lookup finished' in msg and p.evaluate('localStorage.searchCount')=='2',msg
    assert not p.evaluate('localStorage.added||localStorage.badInput||localStorage.badSubmission')
    print('PASS automatic activation of collapsed and replaced search inputs in the helper',flush=True)
    msg=click(p,'run')
    assert '2 verified added' in msg, (msg,p.evaluate("st('results').textContent")[:650])
    assert p.evaluate('JSON.parse(localStorage.added)')==['Morning','Evening']
    assert not p.evaluate('localStorage.wrong||localStorage.wrote')
    assert p.evaluate('localStorage.ignoredIcon && localStorage.iconAccepted && !localStorage.badInput && !localStorage.badSubmission')
    assert p.evaluate('localStorage.searchCount')=='4'
    msg=click(p,'check')
    assert '4 already present' in msg and p.evaluate('localStorage.searchCount')=='4',msg
    print('PASS two Amazon saves, correct artist below wrong first hit, idempotent rerun',flush=True)

    # The single-playlist creator uses a separate approval path. Leave logs
    # hidden for the entire import, then open them and check the actual report.
    p.evaluate("localStorage.removeItem('added'); localStorage.filterRequired=1")
    p.reload()
    assert p.evaluate(BOOT,[worker,content(host)])['open']
    p.evaluate(r"""()=>{
      $('playlists-tab').click();
      fill('playlist-name','Morning');
      fill('playlist-json','Rain, Asha Vale\nTomorrow, Asha Vale');
      $('import').click();
    }""")
    p.wait_for_function("!!$('approve-missing') || !$('import').disabled",timeout=30000)
    assert p.evaluate("!!$('approve-missing') && !$('approve-missing').disabled && localStorage.searchCount==='4'"),p.evaluate("$('import-message').textContent")
    p.evaluate("$('approve-missing').click()")
    p.wait_for_function("!$('import').disabled",timeout=48000)
    assert p.evaluate("localStorage.searchCount==='5' && localStorage.added===JSON.stringify(['Morning'])"),p.evaluate("$('import-log').value")[:500]
    assert not p.evaluate("localStorage.badSubmission")
    assert p.evaluate("!$('import-log').getClientRects().length && !!$('import-status').getClientRects().length")
    p.evaluate("panel.querySelector('.cue-appearance-trigger').click(); $('cue-show-import-log').click()")
    assert p.evaluate("$('import-log').getClientRects().length && $('import-log').value.includes('Tomorrow')")
    print('PASS creator approval, one missing-track search and a recoverable hidden import log',flush=True)
    ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=chrome,args=['--no-sandbox'])
    errors=[]
    if not os.environ.get('CUE_AMAZON_ONLY'):test_youtube(browser,errors)
    test_amazon(browser,errors)
    browser.close()
    assert not errors,errors

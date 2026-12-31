"""Offline import through YouTube Music's native search box and song menu.

Defaults to fictional rows. To exercise local data, pass the import log, Home,
Library, empty playlist and chooser HTML files in that order. Optional HTML
replay needs lxml. Set CUE_REPLAY_LOG to a later run against the same input
and CUE_SEARCH_CASES=retry to seed existing IDs and menu failures. Results,
handlers and server saves are simulated. No account traffic is allowed.
"""
import csv
import json
import os
from pathlib import Path
import re
import shutil
import sys
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
from youtube_harness import approve_review, BOOT, ORIGIN, STYLE, src, worker

NAME, LIST = 'Example list', 'PLdemo'
SONGS = [dict(title='Test '+str(i),artist='Artist',video='V'+str(i).zfill(10)) for i in range(int(os.getenv('CUE_SYNTHETIC_ROWS','4')))]
BOX = '''<ytmusic-search-box role="search"><div class="search-container" aria-label="Search">
  <div class="search-box"><yt-icon-button class="search-button"><button id="button" aria-label="Initiate search">Go</button></yt-icon-button>
  <input id="input" autocomplete="off" aria-controls="suggestion-list" role="combobox">
  <yt-icon-button id="clear-button"><button id="button" aria-label="Clear">Clear</button></yt-icon-button></div>
  <div id="suggestion-list" role="listbox"></div></div></ytmusic-search-box>'''
SHELL = BOX+'<ytmusic-search-page hidden></ytmusic-search-page><ytmusic-popup-container></ytmusic-popup-container>'
PAGES = {
    '/': SHELL,
    '/search': SHELL,
    '/playlist': SHELL+'''<ytmusic-browse-response>
      <ytmusic-editable-playlist-detail-header-renderer><ytmusic-responsive-header-renderer>
      <h1>Example list</h1><div class="subtitle">Playlist • Public</div><div class="second-subtitle">0 tracks</div>
      </ytmusic-responsive-header-renderer></ytmusic-editable-playlist-detail-header-renderer>
      <ytmusic-playlist-shelf-renderer is-empty><div id="empty-state-message">No tracks in this playlist yet</div>
      <div id="contents"></div></ytmusic-playlist-shelf-renderer></ytmusic-browse-response>''',
    '/library/playlists': SHELL+'''<ytmusic-grid-renderer grid-type="library"><div id="items">
      <ytmusic-two-row-item-renderer><a href="#" class="image-wrapper" title="New playlist">+</a></ytmusic-two-row-item-renderer>
      <ytmusic-two-row-item-renderer><span class="title"><a href="playlist?list=PLdemo">Example list</a></span></ytmusic-two-row-item-renderer>
      </div></ytmusic-grid-renderer>''',
}
MENU = '<ytmusic-menu-renderer><yt-button-shape id="button-shape"><button aria-label="Action menu">...</button></yt-button-shape></ytmusic-menu-renderer>'
CHOOSER = '''<ytmusic-add-to-playlist-renderer><div id="playlists"><ytmusic-playlist-add-to-option-renderer>
   <button aria-label="Example list 0 tracks"><span id="title">Example list</span></button>
   </ytmusic-playlist-add-to-option-renderer></div></ytmusic-add-to-playlist-renderer>'''

if len(sys.argv)==6:
    from lxml import html
    log=Path(sys.argv[1]).read_text(encoding='utf-8')
    meta=json.loads(log.splitlines()[1])
    NAME, LIST=meta['playlist'],parse_qs(urlparse(meta['url']).query)['list'][0]
    SONGS=[dict(title=r['title'],artist=r.get('artist',''),video='V'+str(i).zfill(10))
           for i,r in enumerate(meta['stillUnverified'])]
    first=re.search(r'Selected .*?watch\?v=([\w-]{11})',log)
    if first:
        SONGS[0]['video']=first[1]

    if os.getenv('CUE_REPLAY_LOG'):
        retry=Path(os.environ['CUE_REPLAY_LOG']).read_text(encoding='utf-8')
        summary=json.loads(retry.splitlines()[1])
        assert summary['url']==meta['url'] and summary['requested']==len(SONGS)
        selected={int(i):v for i,v in re.findall(r'\[(\d+)/\d+\].*? — Selected .*?watch\?v=([\w-]{11})',retry)}
        present=set(re.findall(r'verified present · ([\w-]{11})',retry))
        assert len(present)==summary['verified']
        for i,song in enumerate(SONGS,1):
            if i in selected:song['video']=selected[i]
            song.update(existing=song['video'] in present,miss=i not in selected)

    def clean(path):
        dom=html.fromstring(Path(path).read_text(encoding='utf-8'))
        for node in dom.xpath('//script|//object|//style|//iframe|//embed|//link|//meta|//base|//svg|//template|//aside|//video|//audio'):
            node.drop_tree()
        for el in dom.iter():
            for attr in list(el.attrib):
                if attr.lower().startswith('on') or attr in ('src','srcset','srcdoc','style','poster'):
                    del el.attrib[attr]
        return dom

    def serialize(el):
        return html.tostring(el,encoding='unicode',with_tail=False)

    for path,fn in zip(['/','/library/playlists','/playlist'],sys.argv[2:5]):
        doc=clean(fn)
        PAGES[path]=serialize(doc.xpath('//ytmusic-app')[0])
        if path=='/playlist':
            MENU=serialize(doc.xpath('//ytmusic-responsive-list-item-renderer//ytmusic-menu-renderer')[0])
            PAGES['/search']=serialize(doc.xpath('//ytmusic-search-box')[0])+'''<ytmusic-search-page hidden></ytmusic-search-page>
              <ytmusic-popup-container></ytmusic-popup-container>'''
    CHOOSER=serialize(clean(sys.argv[5]))
elif len(sys.argv)!=1:
    sys.exit(__doc__)

# Keep the captured DOM structure. Supply only the layout and events which
# are absent from a saved page. Recording IDs beyond the log are fictional.
CSS = '''<style>
[hidden],ytmusic-player-page,ytmusic-player-bar,ytmusic-carousel-shelf-renderer,ytmusic-shelf-renderer,
ytmusic-guide-renderer,ytmusic-logo,ytmusic-guide-section-renderer,ytmusic-multi-page-menu-renderer{display:none!important}
ytmusic-app,ytmusic-search-box,ytmusic-search-page,ytmusic-popup-container,ytmusic-menu-renderer,ytmusic-grid-renderer{display:block}
ytmusic-responsive-list-item-renderer{display:flex;align-items:center;gap:12px;height:20px}
ytmusic-grid-renderer #items{display:grid;grid-template-columns:repeat(5,1fr)}
button{min-height:12px;min-width:12px}
ytmusic-menu-navigation-item-renderer{display:contents}
ytmusic-menu-navigation-item-renderer a{display:block}
</style>'''

INIT=r"""({mode,songs,menu,chooser,name,list})=>{
  if(location.origin!=='https://music.youtube.com')return;
  const event=(kind,value)=>{const log=JSON.parse(localStorage.trace||'[]');log.push([kind,value]);localStorage.trace=JSON.stringify(log)};
  if(mode==='retry' && !localStorage.saved){
    localStorage.saved=JSON.stringify(songs.filter(s=>s.existing).map(s=>s.video));
  }
  const saved=()=>JSON.parse(localStorage.saved||'[]');
  const main=document.querySelector('ytmusic-search-page'),popup=document.querySelector('ytmusic-popup-container');
  const box=document.querySelector('ytmusic-search-box'),input=box.querySelector('input[role=combobox]');
  const button=box.querySelector('button[aria-label="Initiate search"]');
  const query=s=>[s.title,s.artist].filter(Boolean).join(' ');
  const row=s=>{
    const el=document.createElement('ytmusic-responsive-list-item-renderer');
    el.innerHTML='<yt-formatted-string class="title"><a href="watch?v='+s.video+'"></a></yt-formatted-string>'+
       '<div class="secondary-flex-columns"><yt-formatted-string>Song • <a href="channel/UCabc"></a></yt-formatted-string></div>'+menu;
    el.querySelector('.title a').textContent=s.title;
    el.querySelector('.secondary-flex-columns a').textContent=s.artist;
    return el;
  };
  function picker(s){
    event('picker',s.video);
    popup.innerHTML=chooser;
    popup.querySelector('ytmusic-add-to-playlist-renderer').onclick=e=>{
      const target=e.target.closest('#playlists button');
      if(!target || target.querySelector('#title')?.textContent.trim()!==name) throw Error('Incorrect playlist button');
      const prior=saved();
      if(prior.includes(s.video))throw Error('Duplicate submission');
      event('save',s.video);
      localStorage.saved=JSON.stringify([...prior,s.video]);
      popup.replaceChildren();
    };
  }
  function openMenu(s){
    const m=document.createElement('tp-yt-paper-listbox');
    m.className='style-scope ytmusic-menu-popup-renderer';m.id='items';m.setAttribute('role','menu');
    m.setAttribute('activate-event','ytmusic-menu-item-activated-internal');
    m.innerHTML='<ytmusic-menu-navigation-item-renderer role="menuitem" aria-label="Start mix"><a href="watch?v='+s.video+'&amp;list=RDAMVM'+s.video+'">Start mix</a></ytmusic-menu-navigation-item-renderer>'+
      '<ytmusic-menu-service-item-renderer role="menuitem">Add to queue</ytmusic-menu-service-item-renderer>'+
      '<ytmusic-menu-navigation-item-renderer role="menuitem" aria-label="Save to playlist" aria-disabled="false">'+
      '<a aria-hidden="true" id="navigation-endpoint" tabindex="-1"><yt-formatted-string class="text">Save to playlist</yt-formatted-string></a></ytmusic-menu-navigation-item-renderer>';
    m.querySelector('#navigation-endpoint').onclick=()=>picker(s);
    popup.replaceChildren(m);
  }
  function render(q){
    const i=songs.findIndex(s=>query(s)===q || (mode==='retry' && s.miss && s.title===q));
    if(i<0)throw Error('Unexpected query');
    const s=songs[i];
    let el=row(mode==='retry' && s.miss?{...s,artist:'Unrelated Singer'}:s);
    main.hidden=false;
    document.querySelectorAll('ytmusic-browse-response').forEach(e=>e.hidden=true);
    if(mode==='reused' && main.firstElementChild){
      main.firstElementChild.replaceChildren(...el.childNodes);
      el=main.firstElementChild;
      event('reused',i);
    }else main.replaceChildren(el);
    if(mode==='first' || mode==='lazy'){
      main.style.cssText='height:280px;overflow-y:auto';
      const other=Array.from({length:40},(_,n)=>row({...s,title:'Different '+n,video:'D'+String(n).padStart(10,'0')}));
      main.replaceChildren(...(mode==='first'?[el,...other]:other));
      main.onscroll=()=>{
        event('scroll',main.scrollTop);
        if(mode==='lazy'&&!el.isConnected)main.children[13].replaceWith(el);
      };
    }
    if(mode==='filter' || mode==='filter-other' || mode==='first'){
      const chip=document.createElement('ytmusic-chip-cloud-chip-renderer');
      chip.innerHTML='<button>Songs</button>';
      chip.firstChild.onclick=()=>{
        event('filter',i);
        const next=row(mode==='filter-other'?{...s,video:'WRONG000000'}:s);
        next.querySelector('button[aria-label="Action menu"]').onclick=()=>openMenu(s);
        main.replaceChildren(next);
        chip.firstChild.setAttribute('aria-pressed','true');
      };
      main.before(chip);
    }
    const trigger=el.querySelector('button[aria-label="Action menu"]');
    trigger.onclick=e=>{
      event('trigger',i);
      if(mode==='tap'||mode==='retry'||mode.startsWith('filter')||(mode==='assist' && !e.isTrusted))return;
      if((i===0 && (mode==='blocked'||mode==='batch')) || !e.detail)return;
      if(i===1)picker(s);
      else openMenu(s);
    };
    if(mode==='tap'||mode==='retry')trigger.addEventListener('tap',()=>{event('tap',i);openMenu(s)});
    el.oncontextmenu=e=>{
      e.preventDefault();event('context',i);
      if(mode==='assist'||mode.startsWith('filter')||(i===0 && mode==='blocked'))return;
      openMenu(s);
    };
  }
  if(location.pathname==='/playlist'){
    const shelf=document.querySelector('ytmusic-playlist-shelf-renderer');
    if(saved().length){
      const rows=songs.filter(s=>saved().includes(s.video)).map(row);
      shelf.removeAttribute('is-empty');
      shelf.replaceChildren(...rows);
      document.querySelector('ytmusic-responsive-header-renderer .second-subtitle').textContent=rows.length+' tracks';
    }
  }
  if(location.pathname==='/search'){
    const q=new URL(location).searchParams.get('q');
    event('url',q);render(q);
  }
  input.onfocus=()=>box.setAttribute('opened','');
  input.oninput=e=>{if(document.activeElement!==input || e.inputType!=='insertText' || !e.bubbles || !e.composed)throw Error('Invalid input event');event('input',input.value)};
  box.querySelector('button[aria-label="Clear"]').onclick=()=>{throw Error('Clicked Clear')};
  const submit=()=>{
    const q=input.value;
    event('submit',q);
    if(mode==='full-load'){location.assign('/search?q='+encodeURIComponent(q));return}
    history.pushState({},'', '/search?q='+encodeURIComponent(q));

    if(mode==='stale')return;
    setTimeout(()=>render(q),mode==='reused'?350:90);
  };
  button.onclick=()=>{if(mode!=='enter' && mode!=='assist')submit()};
  input.onkeydown=e=>{if((e.isTrusted || mode!=='assist') && mode!=='keypress' && mode!=='button' && e.key==='Enter' && e.keyCode===13)submit()};
  input.onkeypress=e=>{if(mode==='keypress' && e.key==='Enter' && e.charCode===13)submit()};
}"""


def respond(route):
    url=urlparse(route.request.url)
    if route.request.resource_type!='document' or url.hostname!='music.youtube.com' or url.path not in PAGES:
        return route.abort()
    route.fulfill(content_type='text/html',body='<!doctype html><base href="/">'+STYLE+CSS+'<body>'+PAGES[url.path]+'</body>',
                  headers={'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-eval'"})


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
        for mode in os.environ.get('CUE_SEARCH_CASES','batch,blocked,enter,stale,full-load,first,lazy,reused,tap,button,keypress,retry,assist,filter,filter-other').split(','):
            songs=SONGS if mode in ('batch','retry') else SONGS[:2] if mode in ('blocked','reused') else SONGS[:1]
            if mode=='retry' and not os.getenv('CUE_REPLAY_LOG'):
                songs=[dict(s,existing=i==1,miss=i==2) for i,s in enumerate(songs)]
            if mode=='keypress':
                songs=[dict(songs[0],title='नमस्ते + Café & Music',artist='An Artist')]
            context=browser.new_context(service_workers='block',viewport={'width':1600,'height':1800})
            context.route('**/*',respond)
            errors=[]
            context.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
            data=dict(mode=mode,songs=songs,menu=MENU,chooser=CHOOSER,name=NAME,list=LIST)
            context.add_init_script("document.addEventListener('DOMContentLoaded',()=>("+INIT+")("+json.dumps(data)+"));")
            page=context.new_page()
            page.goto(ORIGIN+'/')
            assert page.evaluate(BOOT,[worker,src])['open']
            page.evaluate("""([name,songs])=>{
                $('playlists-tab').click();fill('playlist-name',name);
                fill('playlist-json',JSON.stringify(songs));$('import').click();
            }""",[NAME,songs])
            approve_review(page)
            if mode=='assist':
                # Simulate a user only when the site's handlers ignore synthetic events.
                page.wait_for_function("$('import-log').value.includes('Waiting for Enter')",timeout=15000)
                helper=context.pages[-1]
                assert helper.locator('[role=status]').filter(has_text='Press Enter').is_visible()
                helper.keyboard.press('Enter')
                page.wait_for_function("$('import-log').value.includes('Waiting for the highlighted')",timeout=10000)
                helper.locator('ytmusic-search-page button[aria-label="Action menu"]').click()
            for _ in range(35+len(songs)*5):
                if not page.evaluate("$('import').disabled"):break
                page.wait_for_timeout(1000)
                if _%12==11:
                    print(mode,'after',_+1,'seconds, saves',page.evaluate("JSON.parse(localStorage.saved||'[]').length"),flush=True)
            log=page.evaluate("$('import-log').value")
            assert not errors,errors
            report=json.loads(log.splitlines()[1])
            trace=page.evaluate("JSON.parse(localStorage.trace||'[]')")
            events=lambda k:[s for t,s in trace if t==k]
            expected=[s['video'] for s in songs]
            queries=[' '.join(filter(None,[s['title'],s['artist']])) for s in songs]
            existing=0
            if mode=='retry':
                expected=[s['video'] for s in songs if not s['existing'] and not s['miss']]
                queries=[term for q,s in zip(queries,songs) if not s['existing']
                         for term in ([q,s['title']] if s['miss'] and q!=s['title'] else [q])]
                existing=sum(s['existing'] for s in songs)
                assert len(events('tap'))==len(expected),(log[-1200:],trace[-8:])
                assert [r['index'] for r in report['stillUnverified']]==[i for i,s in enumerate(songs,1) if s['miss']]
            if mode=='blocked':expected=expected[1:]
            if mode=='stale':
                expected=[]
                if songs[0]['artist']:queries.append(songs[0]['title'])
            if mode.startswith('filter'):
                assert events('filter')==[0]
                if mode=='filter-other':expected=[]
            if mode=='first':assert not events('filter') and not events('scroll') and 'initially loaded results' in log
            if mode=='lazy':assert len(events('scroll'))==1 and 'after 1 scroll' in log,trace[-10:]
            if mode=='reused':assert events('reused')==[1]
            if mode=='tap':assert events('tap')==[0] and not events('context')
            assert report['finished'] and not report['error'] and report['processed']==len(songs),log[-1600:]
            assert report['verified']==len(expected)+existing and report['submitted']==len(expected),(log[-1600:],trace[-8:])
            assert events('submit')==queries,(trace[-8:],log[-950:])
            assert events('input')==[q[:n] for q in queries for n in range(1,len(q)+1)],trace[-12:]
            assert events('save')==events('picker')==expected,trace[-8:]
            if mode=='batch':assert events('context')==[0] and not events('url')
            assert events('url')==(queries if mode=='full-load' else [])
            if mode=='blocked':
                assert len(report['stillUnverified'])==1 and report['stillUnverified'][0]['index']==1
                assert 'No playlist selection' in report['stillUnverified'][0]['reason']
                page.evaluate("$('prepare-retry').click()")
                retry=list(csv.reader(page.evaluate("$('playlist-json').value").splitlines()))
                assert retry==[['Song','Artist','Year'],[songs[0]['title'],songs[0]['artist'],'']]
            print('PASS',mode,len(songs),'rows,',len(queries),'typed searches,',existing,'existing,',len(expected),'saved once and verified,',len(report['stillUnverified']),'unresolved',flush=True)
            context.close()
        browser.close()

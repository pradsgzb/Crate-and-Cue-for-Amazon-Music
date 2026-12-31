"""Exercise the two-column playlist, native menu and Recent / All playlists chooser.

Run with no arguments for fictional fixtures. Optionally pass local chooser and
one-track playlist HTML fragments, in that order. All navigation is intercepted.
The search, menu event handlers and server persistence are simulated.
"""
import json
import os
from pathlib import Path
import shutil
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from youtube_harness import approve_review, BOOT, ORIGIN, STYLE, src, worker, install_search


def row(title, video):
    return f"""<ytmusic-responsive-list-item-renderer>
      <yt-formatted-string class="title"><a href="watch?v={video}">{title}</a></yt-formatted-string>
      <div class="secondary-flex-columns"><a href="channel/UCabc">Singer</a></div>
      <ytmusic-menu-renderer><button aria-label="Action menu">...</button></ytmusic-menu-renderer>
      <button aria-label="Save to playlist">+</button>
    </ytmusic-responsive-list-item-renderer>"""


def option(title):
    return f"""<ytmusic-playlist-add-to-option-renderer>
      <button aria-label="{title} 0 tracks"><yt-formatted-string id="title" title="{title}">{title}</yt-formatted-string>
      <span class="byline">0 tracks</span></button></ytmusic-playlist-add-to-option-renderer>"""


chooser = f"""<ytmusic-add-to-playlist-renderer>
  <div id="top-shelf">{option('My Mix')}</div>
  <div id="playlists">{option('My Mix 2')}{option('My Mix')}</div>
</ytmusic-add-to-playlist-renderer>"""
playlist = f"""<ytmusic-two-column-browse-results-renderer is-playlist-detail-page>
 <ytmusic-editable-playlist-detail-header-renderer>
  <ytmusic-responsive-header-renderer><h1>My Mix</h1>
   <div class="subtitle">Playlist • Public • 2026</div>
   <div class="second-subtitle">1 track • 4 minutes, 17 seconds</div>
  </ytmusic-responsive-header-renderer>
 </ytmusic-editable-playlist-detail-header-renderer>
 <ytmusic-playlist-shelf-renderer><div id="empty-state-message" hidden></div>
  <div id="contents">{row('Alpha', 'AAAAAAAAAAA&amp;list=PLmix')}</div>
 </ytmusic-playlist-shelf-renderer>
 <ytmusic-shelf-renderer>Suggestions{row('Beta','BBBBBBBBBBB')}</ytmusic-shelf-renderer>
</ytmusic-two-column-browse-results-renderer>"""
if len(sys.argv) == 3:
    chooser, playlist = [Path(f).read_text(encoding='utf-8') for f in sys.argv[1:]]
elif len(sys.argv) != 1:
    sys.exit(__doc__)

# Derive expectations directly from separate DOM sections, independently of the provider.
PREPARE = r"""([chooser,playlist])=>{
  const parse=s=>{
    const doc=new DOMParser().parseFromString(s,'text/html');
    doc.querySelectorAll('script,iframe,object,embed,base,link,meta,style').forEach(n=>n.remove());
    for (const n of doc.querySelectorAll('*')) for(const attr of [...n.attributes])
      if(/^on/i.test(attr.name)||/^(src|srcset)$/i.test(attr.name)) n.removeAttribute(attr.name);
    return doc;
  };
  const doc=parse(playlist), picker=parse(chooser);
  const name=doc.querySelector('ytmusic-responsive-header-renderer h1').textContent.trim();
  function info(row){
    const a=row.querySelector('.title a[href*="watch?"]');
    const params=new URL(a.getAttribute('href'),location.href).searchParams;
    return {title:a.textContent.trim(),video:params.get('v'),list:params.get('list'),
        artist:row.querySelector('.secondary-flex-columns a[href*="channel/"]').textContent.trim()};
  }
  const saved=info(doc.querySelector('ytmusic-playlist-shelf-renderer ytmusic-responsive-list-item-renderer'));
  const suggestions=doc.querySelectorAll('ytmusic-shelf-renderer ytmusic-responsive-list-item-renderer');
  const candidate=suggestions[0].cloneNode(true), next=info(candidate);
  return {name,saved,next,search:candidate.outerHTML,playlist:doc.body.innerHTML,
          chooser:picker.body.innerHTML,suggestions:suggestions.length};
}"""

# Use a standalone listbox, an initially selected Start mix, and a Save
# entry whose aria-hidden endpoint has no href. A click on its parent alone
# cannot trigger the simulated native handler.
INIT = r"""({mode,name,playlist,search,chooser,next})=>{
  if(location.origin!=='https://music.youtube.com') return;
  const video=next.video;
  if(location.pathname==='/playlist'){
    document.body.innerHTML=playlist;
    const count=document.querySelector('ytmusic-responsive-header-renderer .second-subtitle');
    const saved=document.querySelector('ytmusic-playlist-shelf-renderer ytmusic-responsive-list-item-renderer');
    const parent=saved.parentElement;
    if(mode==='empty'){saved.remove();count.textContent='0 tracks'}
    if(mode==='partial')count.textContent='2 tracks';
    if(mode==='conflict'){
      const link=saved.querySelector('.title a[href*="watch?"]');
      const url=new URL(link.getAttribute('href'),location.href);
      url.searchParams.set('list','PLother');
      link.href=url.href;
    }
    if(localStorage.saved===video){
      parent.insertAdjacentHTML('beforeend',search);
      count.textContent=mode==='empty'?'1 track':'2 tracks';
    }
    return;
  }
  if(location.pathname!=='/search')return;
  document.body.innerHTML='<main>'+search+'</main>';
  function openPicker(){
    localStorage.opens=Number(localStorage.opens||0)+1;
    document.querySelector('tp-yt-paper-listbox')?.remove();
    document.body.insertAdjacentHTML('beforeend',chooser);
    const popup=document.querySelector('ytmusic-add-to-playlist-renderer');
    popup.onclick=e=>{
      const button=e.target.closest('button');
      const title=button?.querySelector('#title')?.textContent.trim();
      if(!button?.closest('#playlists') || title!==name) localStorage.wrong='yes';
      localStorage.clicks=Number(localStorage.clicks||0)+1;
      if(!localStorage.wrong&&mode!=='no-effect')localStorage.saved=video;
      popup.remove();
    };
  }
  const direct=document.querySelector('button[aria-label="Save to playlist"]');
  if(mode==='direct') direct.onclick=openPicker;
  else direct?.remove();
  document.querySelector('ytmusic-menu-renderer button[aria-label="Action menu"]').onclick=()=>{
    localStorage.menus=Number(localStorage.menus||0)+1;
    const other=video==='ZZZZZZZZZZZ'?'YYYYYYYYYYY':'ZZZZZZZZZZZ';
    const id=mode==='stale'?other:video;
    const credits=mode==='credits'?other:video;
    const item=(text,href='',selected=false)=>
     '<ytmusic-menu-navigation-item-renderer role="menuitem" aria-disabled="false" aria-selected="'+selected+'" aria-label="'+text+'">'+
     '<a id="navigation-endpoint" tabindex="-1" aria-hidden="true" '+(href?'href="'+href+'"':'')+'>'+
     '<yt-formatted-string class="text">'+text+'</yt-formatted-string></a></ytmusic-menu-navigation-item-renderer>';
    const m=document.createElement('tp-yt-paper-listbox');
    m.id='items';
    m.setAttribute('role','menu');
    m.className='style-scope ytmusic-menu-popup-renderer';
    m.setAttribute('activate-event','ytmusic-menu-item-activated-internal');
    m.innerHTML=item('Start mix','watch?v='+id+'&amp;list=RDAMVM'+id,true)+
      '<ytmusic-menu-service-item-renderer role="menuitem">Play next</ytmusic-menu-service-item-renderer>'+
      '<ytmusic-toggle-menu-service-item-renderer role="menuitem">Save to library</ytmusic-toggle-menu-service-item-renderer>'+
      item('Save to playlist')+item('View song credits','browse/MPTC'+credits)+item('Share');
    m.querySelector('[aria-label="Save to playlist"] a').onclick=openPicker;
    document.body.append(m);
  };
}"""


def respond(route):
    u = urlparse(route.request.url)
    if u.hostname != 'music.youtube.com' or route.request.resource_type != 'document':
        return route.abort()
    # The site's external stylesheet normally sizes the icons. Without it each
    # 100%-height icon wrapper can occupy the entire viewport in quirks mode.
    css = '''<style>
      svg,img,yt-icon,.yt-icon-shape,.yt-icon-shape>div {max-height:24px;max-width:24px}
      button {min-height:12px;min-width:12px} [hidden] {display:none!important}
      ytmusic-responsive-list-item-renderer {display:flex;flex-wrap:wrap}
    </style>'''
    route.fulfill(content_type='text/html', body='<!doctype html>'+STYLE+css+'<body></body>',
                  headers={'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-eval'"})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'),
                                 args=['--no-sandbox'])
    page = browser.new_page()
    page.route('**/*', respond)
    page.goto(ORIGIN+'/')
    fixture = page.evaluate(PREPARE, [chooser, playlist])
    page.close()
    assert fixture['saved']['list'] and fixture['next']['video'] != fixture['saved']['video']
    print('Loaded one saved row and', fixture['suggestions'], 'suggestions', flush=True)
    blocked = {'stale': 'another recording', 'credits': 'another recording',
               'partial': 'scan is incomplete', 'conflict': 'another playlist'}
    for mode in ['direct', 'normal', 'no-effect', 'empty', *blocked]:
        context = browser.new_context(service_workers='block', viewport={'width':1440,'height':1500})
        install_search(context)
        context.route('**/*', respond)
        errors = []
        context.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
        context.add_init_script("document.addEventListener('DOMContentLoaded',()=>("+INIT+")("+
                                json.dumps(dict(fixture, mode=mode))+"));")
        page = context.new_page()
        page.goto(ORIGIN+'/playlist?list='+fixture['saved']['list'])
        assert page.evaluate(BOOT, [worker, src])['open']
        songs = [fixture['next']] if mode == 'empty' else [fixture['saved'], fixture['next']]
        lines = '\n'.join(s['title']+', '+s['artist'] for s in songs)
        page.evaluate("""([name,lines])=>{
          $('playlists-tab').click(); fill('playlist-name',name); fill('playlist-json',lines); $('import').click();
        }""", [fixture['name'],lines])
        approve_review(page)
        page.wait_for_function("!$('import').disabled", timeout=50000)
        data = page.evaluate("""()=>({menus:+(localStorage.menus||0),opens:+(localStorage.opens||0),
          wrong:localStorage.wrong,clicks:+(localStorage.clicks||0),log:$('import-log').value})""")
        assert not errors, errors
        report = json.loads(data['log'].splitlines()[1])
        assert not data['wrong'], data
        if mode in blocked:
            assert blocked[mode] in report['error'] and not data['opens'] and not data['clicks'], data
        else:
            assert data['menus'] == (0 if mode=='direct' else 1), data
            assert data['opens'] == data['clicks'] == report['submitted'] == 1, data
            assert not report['error'] and report['verified'] == (2 if mode in ('normal','direct') else 1), data
            assert len(report['stillUnverified']) == (1 if mode=='no-effect' else 0), data
        print('PASS', mode, flush=True)
        context.close()
    browser.close()

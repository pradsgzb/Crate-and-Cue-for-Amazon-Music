"""Offline replay of the Library tile, Create, Playlists filter and grid link.

Optional arguments are drawer, section header and contents HTML fragments.
The browser has no access to live pages. The native popup and persistence are
simulated, including delayed updates and a sidebar without playlist URLs.
"""
from pathlib import Path
import json
import os
import shutil
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from youtube_harness import approve_review, BOOT, ORIGIN, STYLE, src, worker, install_search

DRAWER = '''<ytmusic-guide-renderer><ytmusic-guide-section-renderer>
  <button aria-label="New playlist">New playlist</button>
  <ytmusic-guide-entry-renderer><span class="title">Other playlist</span></ytmusic-guide-entry-renderer>
</ytmusic-guide-section-renderer></ytmusic-guide-renderer>'''
HEADER = '''<div id="header" class="style-scope ytmusic-section-list-renderer">
  <ytmusic-chip-cloud-renderer><iron-selector id="chips">
  <ytmusic-chip-cloud-chip-renderer><a role="tab" title="Show playlists" aria-selected="false">
    <yt-formatted-string>Playlists</yt-formatted-string></a>
  </ytmusic-chip-cloud-chip-renderer><a role="tab" title="Show songs">Songs</a>
  </iron-selector></ytmusic-chip-cloud-renderer></div>'''
GRID = '''<div id="contents" class="style-scope ytmusic-section-list-renderer">
 <ytmusic-grid-renderer grid-type="library"><div id="items">
  <ytmusic-two-row-item-renderer><a href="#" title="New playlist" class="image-wrapper">+</a>
    <yt-formatted-string class="title"><a href="#">New playlist</a></yt-formatted-string></ytmusic-two-row-item-renderer>
  <ytmusic-two-row-item-renderer><a href="playlist?list=LM" title="Liked music" class="image-wrapper">♫</a>
    <yt-formatted-string class="title"><a href="playlist?list=LM">Liked music</a></yt-formatted-string></ytmusic-two-row-item-renderer>
  <ytmusic-two-row-item-renderer><a href="playlist?list=PLdemo" title="Test &amp; Mix" class="image-wrapper">♫</a>
    <yt-formatted-string class="title"><a href="playlist?list=PLdemo">Test &amp; Mix</a></yt-formatted-string></ytmusic-two-row-item-renderer>
 </div></ytmusic-grid-renderer></div>'''
if len(sys.argv)==4:
    DRAWER, HEADER, GRID = (Path(f).read_text(encoding='utf-8') for f in sys.argv[1:])
elif len(sys.argv)!=1:
    sys.exit(__doc__)

PREPARE = r"""([drawer,header,grid])=>{
  const doc=new DOMParser().parseFromString(drawer+'<ytmusic-section-list-renderer>'+header+grid+
    '</ytmusic-section-list-renderer>','text/html');
  doc.querySelectorAll('script,iframe,object,embed,base,link,meta,style').forEach(n=>n.remove());
  for(const n of doc.querySelectorAll('*')) for(const attr of [...n.attributes])
    if(/^on/i.test(attr.name)||/^(src|srcset)$/i.test(attr.name)) n.removeAttribute(attr.name);
  const rows=doc.querySelectorAll('ytmusic-grid-renderer #items ytmusic-two-row-item-renderer');
  const target=rows[2],link=target.querySelector('.title a');
  const name=link.textContent.trim(),id=new URL(link.getAttribute('href'),location.href).searchParams.get('list');
  // Reconstruct the Library before creation by removing one card and its drawer copy.
  const card=target.outerHTML;
  target.remove();
  for(const row of doc.querySelectorAll('ytmusic-guide-entry-renderer')){
    if(row.querySelector('.title')?.textContent.trim()===name) row.remove();
  }
  return {name,id,card,library:doc.body.innerHTML};
}"""

INIT = r"""({mode,name,id,card,library})=>{
  if(location.origin!=='https://music.youtube.com')return;
  const add=s=>localStorage.events=(localStorage.events||'')+s+'|';
  const song='<ytmusic-responsive-list-item-renderer><yt-formatted-string class="title"><a href="watch?v=ABCDEFGHIJK">Example</a></yt-formatted-string>'+
    '<div class="secondary-flex-columns"><a href="channel/UCxyz">Singer</a></div><button aria-label="Save to playlist">+</button></ytmusic-responsive-list-item-renderer>';
  const playlist=()=>{
    document.body.innerHTML='<ytmusic-editable-playlist-detail-header-renderer><ytmusic-responsive-header-renderer>'+
      '<h1></h1><div class="subtitle">Playlist • '+(mode==='privacy'||mode==='existing'?'Private':'Public')+
      ' • 2026</div><div class="second-subtitle">'+(localStorage.saved?'1 track':'0 tracks')+
      '</div></ytmusic-responsive-header-renderer></ytmusic-editable-playlist-detail-header-renderer>'+
      '<ytmusic-playlist-shelf-renderer>'+(localStorage.saved?song:'')+'</ytmusic-playlist-shelf-renderer>';
    document.querySelector('h1').textContent=name;
  };
  if(location.pathname==='/playlist'){
    if(mode==='redirect'&&!localStorage.saved)setTimeout(playlist,650);
    else playlist();
    return;
  }
  if(location.pathname==='/search'){
    add('search');document.body.innerHTML='<main>'+song+'</main>';
    document.querySelector('button').onclick=()=>{
      document.body.insertAdjacentHTML('beforeend','<ytmusic-add-to-playlist-renderer><div id="playlists"><ytmusic-playlist-add-to-option-renderer><button><span id="title"></span></button></ytmusic-playlist-add-to-option-renderer></div></ytmusic-add-to-playlist-renderer>');
      const t=document.querySelector('#playlists #title');t.textContent=name;
      t.parentElement.onclick=()=>{add('save');localStorage.saved='yes';t.closest('ytmusic-add-to-playlist-renderer').remove()};
    };return;
  }
  if(location.pathname!=='/library/playlists')return;
  add('library');
  document.body.innerHTML=library;
  const section=document.querySelector('ytmusic-section-list-renderer');
  const items=()=>section.querySelector('ytmusic-grid-renderer #items');
  const tab=section.querySelector('#header [title="Show playlists"]');
  const insert=()=>{
    items().insertAdjacentHTML('beforeend',card);
    if(mode==='ambiguous')items().insertAdjacentHTML('beforeend',card.replaceAll(id,'PLdifferent'));
  };
  const near=document.createElement('ytmusic-two-row-item-renderer');
  near.innerHTML='<span class="title"><a href="playlist?list=PLother"></a></span>';
  near.querySelector('a').textContent=name+' 2';
  items().append(near);
  if(mode==='existing'||(mode==='refresh'&&localStorage.created))insert();
  if(mode==='selected')tab.setAttribute('aria-selected','true');
  tab.onclick=e=>{
    e.preventDefault();add('filter');
    tab.setAttribute('aria-selected','true');
    if(mode!=='refresh' && mode!=='missing'){
      setTimeout(()=>{
        const changed=items().cloneNode(true);
        items().replaceWith(changed);
        insert();
      },mode==='delayed'?2000:150);
    }
  };
  document.querySelector('button[aria-label="New playlist"]').onclick=()=>add('sidebar');
  section.addEventListener('click',e=>{
    const a=e.target.closest('.title a[href]');
    if(!a || a.getAttribute('href')==='#')return;
    e.preventDefault();
    if(a.textContent.trim()!==name || !a.closest('#contents')){add('wrong');return}
    add('open');
    const href='/playlist?list='+(mode==='wrong-id'?'PLdifferent':id);
    if(mode==='guided'){history.pushState({},'',href);playlist()}
    else location.assign(href);
  });
  section.querySelector('a.image-wrapper[title="New playlist"]').onclick=e=>{
    e.preventDefault();add('tile');
    section.setAttribute('aria-hidden','true');
    const f=document.createElement('ytmusic-playlist-form');
    f.innerHTML='<div id="title-input"><input placeholder="Title"></div><textarea></textarea>'+
      '<div role="button" aria-label="Privacy, Private">Privacy</div><div role="listbox" aria-label="Privacy" hidden>'+
      '<ytmusic-dropdown-item-renderer role="option" aria-label="Public, Anyone can find and view">Public</ytmusic-dropdown-item-renderer></div>'+
      '<button aria-label="Create" disabled>Create</button>';
    document.body.append(f);
    const trigger=f.querySelector('[role=button]'),box=f.querySelector('[role=listbox]'),create=f.querySelector('button');
    f.querySelector('input').oninput=e=>{if(e.target.value===name){add('title');create.disabled=false}};
    trigger.onclick=()=>box.hidden=false;
    box.querySelector('[role=option]').onclick=()=>{add('public');trigger.setAttribute('aria-label','Privacy, Public');box.hidden=true};
    create.onclick=()=>{
      if(f.querySelector('input').value!==name || trigger.getAttribute('aria-label')!=='Privacy, Public' ||
         f.querySelector('textarea').value!=='Example description')throw Error('Wrong creation fields');
      add('create');localStorage.created='yes';f.remove();section.removeAttribute('aria-hidden');
      if(mode==='selected')insert();
      if(mode.startsWith('redirect')){
        const target=mode==='redirect-old'?'LM':id;
        const href='/playlist?list='+target+'&source=library';
        add('redirect');
        if(mode==='redirect')location.assign(href);
        else setTimeout(()=>{
          history.pushState({},'',href);
          // The header can arrive well after the single-page route changed.
          setTimeout(playlist,750);
        }, mode==='redirect-delayed'?1600:0);
      }
    };
  };
}"""


def respond(route):
    if route.request.resource_type!='document' or urlparse(route.request.url).hostname!='music.youtube.com':
        return route.abort()
    css = '''<style>
      [hidden]{display:none!important}
      svg,img,yt-icon,.yt-icon-shape,.yt-icon-shape>div{max-height:16px;max-width:16px}
      #items.ytmusic-grid-renderer{display:grid;grid-template-columns:repeat(5,1fr)}
      ytmusic-guide-entry-renderer{display:flex}
    </style>'''
    route.fulfill(content_type='text/html',body='<!doctype html>'+STYLE+css+'<body></body>',
                  headers={'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-eval'"})


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                               args=['--no-sandbox'])
    page=browser.new_page()
    page.route('**/*',respond)
    page.goto(ORIGIN+'/')
    fixture=page.evaluate(PREPARE,[DRAWER,HEADER,GRID])
    assert fixture['name'] and fixture['id']
    page.close()
    modes=['redirect','redirect-guided','redirect-delayed','redirect-old','normal','guided','selected','existing','ambiguous','wrong-id','privacy','delayed','refresh','missing']
    if os.getenv('CUE_LIBRARY_CASES'):
        modes=os.environ['CUE_LIBRARY_CASES'].split(',')
    for mode in modes:
        context=browser.new_context(service_workers='block',viewport={'width':1440,'height':1500})
        install_search(context)
        context.route('**/*',respond)
        errors=[]
        context.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
        context.add_init_script("document.addEventListener('DOMContentLoaded',()=>("+INIT+")("+
                                json.dumps(dict(fixture,mode=mode))+"));")
        page=context.new_page()
        page.goto(ORIGIN+'/')
        assert page.evaluate(BOOT,[worker,src])['open']
        page.evaluate("""([name,mode])=>{
          $('playlists-tab').click();
          if(mode.endsWith('guided')){
            $('guided-song').click();
            const host=panel.querySelector('#playlists-view > div:not([hidden]) > div');
            const root=host.shadowRoot;
            window.guided=id=>root.getElementById(id);
            guided('creation').open=true;
            guided('name').value=name;
            guided('desc').value='Example description';
            guided('create').click();
          }else{
            fill('playlist-name',name);
            fill('playlist-json','Example, Singer');
            fill('yt-desc','Example description');
            $('import').click();
          }
        }""",[fixture['name'],mode])
        if mode.endswith('guided'):
            page.wait_for_function("!guided('create').disabled",timeout=40000)
            assert 'Opened' in page.evaluate("guided('status').textContent"),page.evaluate("guided('status').textContent")
        else:
            approve_review(page)
            page.wait_for_function("!$('import').disabled",timeout=40000)
            log=page.evaluate("$('import-log').value")
            report=json.loads(log.splitlines()[1])
            blocked={'redirect-old':'pre-existing playlist','ambiguous':'Multiple playlists','wrong-id':'ID differs','privacy':'unexpected visibility',
                     'missing':'not appeared'}
            if mode in blocked:
                assert blocked[mode] in report['error'] and report['submitted']==0,(mode,log,errors)
            else:
                assert report['verified']==report['submitted']==1 and not report['error'],(mode,log,errors)
                assert report['url'].endswith('list='+fixture['id'])
        prompts=page.evaluate("window.prompts")
        assert len(prompts)==1 and fixture['name'] in prompts[0] and ('public' in prompts[0].lower() or (mode=='existing' and 'preserve' in prompts[0].lower())),prompts
        assert not errors,errors
        events=page.evaluate("localStorage.events")
        expected='library|tile|title|public|create|'
        if mode.startswith('redirect'):expected+='redirect|'
        elif mode=='existing':expected='library|'
        elif mode!='selected':expected+='filter|'
        if mode in ['refresh','missing']:expected+='library|'
        if not mode.startswith('redirect') and mode not in ['ambiguous','missing']:expected+='open|'
        if mode not in ['ambiguous','missing','wrong-id','privacy','guided','redirect-old','redirect-guided']:expected+='search|save|'
        if not mode.endswith('guided') and mode!='existing':expected='library|'+expected
        assert events==expected,(mode,events,expected)
        print('PASS',mode,events,flush=True)
        context.close()
    browser.close()

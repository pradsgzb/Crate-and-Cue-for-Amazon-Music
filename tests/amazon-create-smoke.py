"""Offline MV3 tests of Amazon creation, visibility, Save and follow-up import."""
import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from youtube_harness import BOOT, ROOT, manifest, worker

SITE = 'https://music.amazon.in'
HOME = SITE + '/'
LIBRARY = SITE + '/my/playlists/by-me'
TARGET = SITE + '/user-playlists/Created'
SOURCE = '\n;\n'.join((ROOT/f).read_text() for g in manifest['content_scripts']
                      if SITE+'/*' in g['matches'] for f in g['js'])
DIALOG = """<div role="dialog" aria-label="Create New Playlist" data-testid="CreatePlaylistModal">
<input data-testid="TextInput,CreatePlaylist_TextInput">
<div><div><span>Public</span></div>
<div data-testid="Toggle,CreatePlaylist_PrivacyToggle" tabindex="0" role="switch" aria-label="Public">
  <div style="position:relative;width:26px;height:16px">
    <div data-testid="Toggle_ActiveKnob" style="width:16px;height:16px;transform:translateX(0px)"></div>
  </div>
</div></div>
<button aria-label="Cancel" data-testid="Button,CreatePlaylist_CancelButton">Cancel</button>
<button aria-label="Save" data-testid="Button,CreatePlaylist_SaveButton">Save</button></div>"""
if os.getenv('CUE_AMAZON_MODAL'):
    from lxml import html
    dialog = html.fromstring(Path(os.environ['CUE_AMAZON_MODAL']).read_text(encoding='utf-8'))
    assert dialog.get('data-testid') == 'CreatePlaylistModal'
    for el in dialog.xpath('.//script|.//iframe|.//style|.//link|.//object|.//embed'):
        el.drop_tree()
    for el in dialog.iter():
        for attr in list(el.attrib):
            if attr.lower().startswith('on') or attr in ('src','srcdoc','srcset'):
                del el.attrib[attr]
    dialog.xpath('.//input')[0].set('value','')
    DIALOG=html.tostring(dialog,encoding='unicode')

PLAYER=r"""<!doctype html><meta charset="utf-8"><style>
[role="switch"] {display:block;position:relative;width:36px;height:26px}
[data-testid="CreatePlaylistModal"] {display:flex}
</style>
<nav><a href="/my/playlists/by-me">Library</a><input data-testid="SearchBox_TextInput"></nav>
<main></main>
<script>
let cfg=JSON.parse(localStorage.config||'{}'), main=document.querySelector('main');
const saved=()=>JSON.parse(localStorage.saved||'[]');
const count=k=>localStorage[k]=Number(localStorage[k]||0)+1;
const id=n=>'B'+String(n+1).padStart(9,'0');
function add(parent,tag,attrs,text) {
 const el=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
 el.textContent=text||'';
 parent.append(el);
 return el;
}
function create() {
 count('created');
 main.insertAdjacentHTML('beforeend',localStorage.dialog);
 const dialog=main.querySelector('[role=dialog]');
 const field=dialog.querySelector('input');
 const toggle=()=>dialog.querySelector('[role=switch]');
 const save=()=>dialog.querySelector('[data-testid$="CreatePlaylist_SaveButton"]');
 let active=cfg.on;
 function draw() {
   const knob=toggle().querySelector('[data-testid="Toggle_ActiveKnob"]');
   if(cfg.mode==='unknown')knob.style.transform='none';
   else if(cfg.mode==='aria')toggle().setAttribute('aria-checked',String(active));
   else if(cfg.mode==='data')toggle().setAttribute('data-state',active?'checked':'unchecked');
   else knob.style.transform='translateX('+(active?10:0)+'px)';
 }
 draw();
 save().disabled=true;
 field.oninput=()=>{
   localStorage.nameInput=field.value;
   if(cfg.mode==='replace')toggle().replaceWith(toggle().cloneNode(true));
   setTimeout(()=>{if(cfg.mode!=='disabled')save().disabled=!field.value;},60);
 };
 dialog.addEventListener('click',e=>{
   if(toggle().contains(e.target)){
     count('toggled');
     if(cfg.mode==='stuck')return;
     setTimeout(()=>{
       active=!active;
       if(cfg.mode==='replace'){
         toggle().replaceWith(toggle().cloneNode(true));
         save().replaceWith(save().cloneNode(true));
       }
       draw();
     },70);
   }else if(save().contains(e.target)){
     count('saves');
     localStorage.visibility=active?'public':'private';
     localStorage.playlist=field.value;
     if(cfg.mode==='slow')return;
     dialog.remove();
     if(cfg.mode==='library')add(main,'a',{href:'/user-playlists/Created'},field.value);
     else location.assign('/user-playlists/Created');
   }else if(e.target.closest('button'))count('wrong');
 });
}
if(location.pathname==='/my/playlists/by-me'){
 add(main,'a',{href:'/user-playlists/Other'},'Other list');
 if(localStorage.playlist)add(main,'a',{href:'/user-playlists/Created'},localStorage.playlist);
 add(main,'button',{},'Create New Playlist').onclick=create;
}else if(location.pathname==='/user-playlists/Created'){
 const head=add(main,'header',{});
 add(head,'h1',{'data-testid':'PageHeaderMetadata_Headline'},localStorage.playlist);
 add(head,'span',{'data-testid':'PageHeaderMetadata_TertiaryBox_TrackCount'},saved().length+' songs');
 for (const n of saved()) {
   const song=cfg.songs[n],row=add(main,'div',{'data-playback-engage-region':'true',id:'row'+n});
   const item=add(row,'div',{'data-testid':'ListItem'});
   add(item,'span',{'data-testid':'ItemMetadata_PrimaryText'},song.songName);
   add(item,'a',{href:'/artists/B000000001'},song.artistName);
   add(row,'button',{id:id(n),'data-testid':'Track_ContextMenu'},'More');
 }
}
const box=document.querySelector('input');
box.onkeydown=e=>{
 if(e.key!=='Enter')return;
 if(!localStorage.playlist)throw Error('Search before Save');
 count('searches');
 const n=cfg.songs.findIndex(s=>s.songName+' '+s.artistName===box.value || s.songName===box.value);
 const song=cfg.songs[n];
 main.replaceChildren();
 const section=add(main,'section',{'data-testid':'SearchResultsWidget_Track'});
 const row=add(section,'div',{'data-testid':'SearchResults_TrackItem'});
 add(row,'a',{'data-testid':'SearchResults_TrackTitle',href:'/tracks/'+id(n)},song.songName);
 add(row,'a',{href:'/artists/B000000001'},song.artistName);
 add(row,'button',{'data-testid':'Track_OverflowMenu'},'More').onclick=()=>{
   const menu=add(document.body,'div',{role:'menu'});
   add(menu,'button',{role:'menuitem'},'Add to Playlist').onclick=()=>{
     menu.remove();
     const modal=add(document.body,'div',{'data-testid':'AddToPlaylistModal'});
     const target=add(modal,'button',{});
     add(target,'span',{'data-testid':'PlaylistItem_Title'},localStorage.playlist);
     target.onclick=()=>{localStorage.saved=JSON.stringify([...saved(),n]);modal.remove();};
   };
 };
};
</script>"""

def exercise(browser,mode):
    ctx=browser.new_context(service_workers='block')
    errors=[]
    ctx.on('page',lambda page:page.on('pageerror',lambda e:errors.append(str(e))))
    ctx.route('**/*',lambda r:r.fulfill(content_type='text/html',body=PLAYER) if r.request.url in (HOME,LIBRARY,TARGET) else r.abort())
    page=ctx.new_page()
    page.goto(HOME)
    cfg={'mode':mode,'on':mode in ['already','private-on','aria'],'name':'Road trip (1964-1979) - Classics',
         'songs':[{'songName':'New tune','artistName':'One, Two'}]}
    if os.getenv('CUE_AMAZON_CREATE_INPUT'):
        cfg.update(json.loads(Path(os.environ['CUE_AMAZON_CREATE_INPUT']).read_text(encoding='utf-8')))
    requested='private' if mode.startswith('private') or mode=='aria' else 'public'
    page.evaluate("""([config,html])=>{
      localStorage.config=JSON.stringify(config);localStorage.dialog=html;cfg=config;
      const now=Date.now,start=now(),timer=window.setTimeout;
      Date.now=()=>start+(now()-start)*5;
      window.setTimeout=(f,ms,...args)=>timer(f,Math.max(5,ms/5),...args);
    }""",[cfg,DIALOG])
    assert page.evaluate(BOOT,[worker,SOURCE])['open']
    default=page.evaluate("$('am-privacy').value")
    page.evaluate("""([c,privacy])=>{
      $('playlists-tab').click();
      fill('playlist-json',JSON.stringify({albumName:c.name,songs:c.songs}));
      if(c.mode!=='default')fill('am-privacy',privacy);
      $('import').click();
    }""",[cfg,requested])
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled",timeout=16000)
    assert page.evaluate("!!$('approve-missing') && !$('approve-missing').disabled && !localStorage.created && !localStorage.saves && !localStorage.searches"),page.evaluate("$('import-log').value")[:370]
    if mode=='default':
        page.evaluate("window.decline=true; $('approve-missing').click()")
        assert page.evaluate("""prompts.at(-1).includes('Create a public playlist') &&
          $('destination-review').textContent.includes('Anyone can see') &&
          !localStorage.created && !localStorage.saves && !localStorage.searches""")
        page.evaluate("window.decline=false")
    page.evaluate("$('approve-missing').click()")
    page.wait_for_function("!$('import').disabled",timeout=28000+len(cfg['songs'])*2000)
    data=json.loads(page.evaluate("$('import-log').value").splitlines()[1])
    state=page.evaluate("""()=>({saves:+localStorage.saves||0,toggled:+localStorage.toggled||0,
       visibility:localStorage.visibility,typed:localStorage.nameInput,created:+localStorage.created,
       savedName:localStorage.playlist,searches:+localStorage.searches||0,wrong:localStorage.wrong})""")
    print(manifest['version'],mode,'default',default,'requested',requested,'switch clicks',state['toggled'],
          'saves',state['saves'],'actual',state.get('visibility'),'verified',data['verifiedAfterSubmit'],data.get('error'),flush=True)
    assert not errors,errors
    assert not state.get('wrong') and state['created']==1 and state['typed']==cfg['name']
    assert state['toggled']==(0 if mode=='unknown' else int(cfg['on']!=(requested=='public')))
    if mode in ['unknown','stuck','disabled']:
        assert not state['searches'] and not state['saves'] and not data['submitted']
        assert 'Save was not pressed' in data['error'] and data['visibilityChecks'][-1]['step']=='stopped before Save'
        assert any('Crate & Cue stopped' in msg for tab in ctx.pages if tab.url==LIBRARY
                   for msg in tab.locator('[role=dialog] [role=alert]').all_text_contents())
    else:
        assert state['saves']==1 and state['visibility']==requested and state['savedName']==cfg['name'],data.get('error')
        assert data['visibilityChecks'][-1]['observed']==requested and data['visibilityChecks'][-1]['saveEnabled']
        assert data['url']==TARGET and data['verifiedAfterSubmit']==len(cfg['songs']) and data['complete'],str(data)[:550]
        assert state['searches']==len(cfg['songs'])
    if mode=='default':assert default=='public'
    ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                               args=['--no-sandbox','--disable-background-timer-throttling'])
    for case in os.environ.get('CUE_CREATE_CASES','default already private private-on replace aria data library slow stuck disabled unknown').split():
        exercise(browser,case)
    browser.close()

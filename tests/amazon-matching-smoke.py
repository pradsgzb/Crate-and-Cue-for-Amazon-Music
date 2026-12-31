"""Exercise search, review, playlist picker and independent verification on an offline Amazon player."""
import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from youtube_harness import BOOT, ROOT, manifest, worker

SITE = 'https://music.amazon.in'
URL = SITE + '/user-playlists/TestList'
SOURCE = '\n;\n'.join((ROOT/f).read_text() for g in manifest['content_scripts']
                      if SITE+'/*' in g['matches'] for f in g['js'])
PLAYER = r"""<!doctype html><meta charset="utf-8">
<input data-testid="SearchBox_TextInput">
<main><header><h1 data-testid="PageHeaderMetadata_Headline">Test list</h1>
<span id="count" data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"></span></header>
<div data-testid="ListItem,add-songs-button"><span data-testid="ItemMetadata_PrimaryText">Add songs</span></div>
<a href="/tracks/B900000003">Unrelated song</a></main>
<script>
const songs = JSON.parse(localStorage.songs || '[]');
const mode = localStorage.mode;
const main = document.querySelector('main');
const input = document.querySelector('input');
const id = n => 'B'+String(n).padStart(9,'0');
const saved = () => JSON.parse(localStorage.saved || '[0]');
function add(p, tag, attrs={}, text='') {
 const el=document.createElement(tag);
 for(const [key,v] of Object.entries(attrs))el.setAttribute(key,v);
 el.textContent=text;
 p.append(el);
 return el;
}
function card(p,n,s,layout) {
 const row=add(p,'div',{'data-testid':layout==='classic'?'SearchResults_TrackItem':layout==='accessible'?'Wrapper':'SearchResultsWidget_Item'});
 const meta=layout==='classic'?row:add(row,'div',{'data-testid':'ListItem','aria-label':s.songName+' by '+s.artistName});
 if (layout==='classic') {
  add(meta,'a',{href:'/tracks/'+id(n),'aria-label':'Play song'},' ');
  add(meta,'a',{'data-testid':'SearchResults_TrackTitle',href:'/tracks/'+id(n)+'/track-name',
    'aria-label':'Navigate to '+s.songName},s.songName);
 } else if(layout!=='accessible') {
  add(meta,'span',{'data-testid':'ItemMetadata_PrimaryText'},s.songName);
 }
 if(layout!=='accessible') {
  for(const artist of s.artistName.split(/\s*[,&]\s*/))
    add(meta,'a',{href:'/artists/B111111111','aria-label':'Navigate to '+artist},artist);
 }
 add(meta,'a',{href:'/albums/B222222222'},'Album '+n);
 add(meta,'span',{'aria-label':'3:15'},'3:15');
 const wrapper=layout==='classic'?row:add(row,'div',{'data-testid':'Track_ContextMenu',id:id(n)});
 const menuButton=add(wrapper,'button',layout==='classic'?{'data-testid':'Track_OverflowMenu'}:{},'More');
 if(layout==='accessible' && p!==main) {
   wrapper.hidden=true;
   row.onmouseover=()=>wrapper.hidden=false;
 }
 menuButton.onclick=()=>{
   localStorage.opened=JSON.stringify([...JSON.parse(localStorage.opened||'[]'),n]);
   const menu=add(document.body,'div',{role:'menu'});
   add(menu,'button',{role:'menuitem',[layout==='classic'?'aria-label':'accessibilitylabel']:'Add '+s.songName+' to Playlist'},'Add to Playlist').onclick=()=>{
     menu.remove();
     const modal=add(document.body,'div',{'data-testid':'AddToPlaylistModal'});
     const action=add(modal,'button');
     add(action,'span',{'data-testid':'PlaylistItem_Title','aria-label':'Navigate to Test list'},'Test list');
     action.onclick=()=>{
       if(mode!=='lost') localStorage.saved=JSON.stringify([...saved(),n]);
       modal.remove();
     };
   };
 };
}
document.getElementById('count').textContent=saved().length+' songs';
const alternative={songName:'Other song',artistName:'Another performer'};
for(const n of saved()) if(songs.length)card(main,n,n===9001?alternative:songs[n]||songs[1],'list');
input.onclick=()=>input.ready=true;
input.onkeydown=e=>{
 if(e.key!=='Enter'||!input.ready)return;
 localStorage.searches=String(Number(localStorage.searches||0)+1);
 const n=songs.findIndex(s=>s.songName+' '+s.artistName===input.value || s.songName===input.value);
 if(n<=0)throw Error('Unexpected search');
 history.replaceState(null,'','/search/'+encodeURIComponent(input.value));
 main.replaceChildren();
 add(main,'h1',{},'Search results for “'+(mode==='stale'?'Previous search':input.value)+'”');
 const album=add(main,'section',{'data-testid':'SearchResultsWidget_Album'});
 card(album,9050,songs[n],'classic');
 const podcast=add(main,'section',{'data-testid':'SearchResultsWidget_PodcastEpisode'});
 card(podcast,9051,songs[n],'classic');
 if(mode==='empty'){
   add(main,'p',{},'No results');
   return;
 }
 const top=add(main,'section',{'data-testid':'SearchResultsWidget_TopResults'});
 card(top,9052,{...alternative,songName:'Top result'},'classic');
 const p=add(main,'section',{'data-testid':'SearchResultsWidget_Track'});
 const s=songs[n];
 card(p,9001,['save','reject','tie'].includes(mode)?{...s,artistName:'Another performer'}:alternative,'classic');
 card(p,9002,{...s,songName:s.songName+' (Live)'},'classic');
 // A stale menu on a recycled row must never associate another ID with the title.
 card(p,9003,s,'classic');
 add(p.lastElementChild,'span',{'data-testid':'Track_ContextMenu',id:id(9999)});
 if(['save','lost','tie','stale'].includes(mode))card(p,n,s,['accessible','classic','list'][n%3]);
 if(mode==='tie')card(p,9004,s,'list');
};
</script>"""

def exercise(browser, mode, songs):
    ctx = browser.new_context(service_workers='block')
    errors = []
    ctx.on('page', lambda tab: tab.on('pageerror', lambda e: errors.append(str(e))))
    ctx.route('**/*', lambda r: r.fulfill(content_type='text/html',body=PLAYER) if r.request.url==URL else r.abort())
    page = ctx.new_page()
    page.goto(URL)
    page.evaluate('([songs,mode])=>{localStorage.songs=JSON.stringify(songs);localStorage.mode=mode}',[songs,mode])
    if mode=='existing': page.evaluate("localStorage.saved='[0,9001]'")
    page.reload()
    # Synthetic player responses are synchronous. Shorten the importer's settling timers only.
    page.evaluate("""()=>{
      const clock=Date.now, start=clock(), timer=window.setTimeout;
      Date.now=()=>start+(clock()-start)*6;
      window.setTimeout=(f,ms,...args)=>timer(f,Math.max(5,ms/6),...args);
    }""")
    assert page.evaluate(BOOT,[worker,SOURCE])['open']
    if mode in ('strict','pinned','preview'):
        page.evaluate("""([song,mode])=>{
          $('studio-tab').click();
          if(mode==='pinned')Object.assign(song,{trackId:'B000009998',provider:'amazon',market:'in'});
          fill('st-text',JSON.stringify([{name:'Test list',target:{playlistUrl:location.href},
            matching:mode==='strict'?'strict':'balanced',songs:[song]}]));
          $('st-add').click();
        }""",[songs[1],mode])
        page.wait_for_function("!$('st-check').disabled")
        page.evaluate("$('st-check').click()")
        page.wait_for_function("!$('st-check').disabled && !$('st-resolve').hidden",timeout=12000)
        assert not page.evaluate('localStorage.searches || localStorage.opened')
        page.evaluate("$('st-resolve').click()")
        page.wait_for_function("!$('st-check').disabled",timeout=15000)
        assert not page.evaluate('localStorage.opened')
        if mode=='preview':
            assert page.evaluate("!$('st-run').hidden && $('st-results').textContent.includes('First song fallback · Other song')")
            page.evaluate("$('st-run').click()")
            page.wait_for_function("!$('st-check').disabled",timeout=15000)
            assert page.evaluate("localStorage.opened==='[9001]' && $('st-results').textContent.includes('Verified added')")
        else:
            assert page.evaluate("$('st-run').hidden && !$('st-results').querySelector('.amazon-first-song')")
        assert not errors,errors
        print('PASS Amazon Studio',mode,flush=True)
        ctx.close()
        return
    page.evaluate("""songs=>{
      $('playlists-tab').click();
      fill('playlist-json',JSON.stringify({albumName:'Test list',songs:[...songs,songs[1]]}));
      $('import').click();
    }""",songs)
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled")
    assert page.evaluate("!!$('approve-missing') && !$('approve-missing').disabled && !localStorage.searches && !localStorage.opened"),page.evaluate("$('import-log').value")[:550]
    assert page.evaluate("$('destination-review').querySelector('.amazon-first-song').checked")
    if mode in ('reject','tie'):
        page.evaluate("$('destination-review').querySelector('.amazon-first-song').click()")
    page.evaluate("$('approve-missing').click()")
    page.wait_for_function("!$('import').disabled",timeout=180000)
    log = page.evaluate("$('import-log').value")
    data = json.loads(log.splitlines()[1])
    opened = lambda: page.evaluate("JSON.parse(localStorage.opened||'[]')")
    assert not errors,errors
    assert data['duplicateInputs']==1 and data['playlistScans'][0]['observed']==(2 if mode=='existing' else 1),log[:550]
    if mode=='save':
        assert data['submitted']==data['verifiedAfterSubmit']==len(songs)-1,log[:1350]
        assert data['verified']==len(songs) and data['complete'],log[:800]
        assert opened()==list(range(1,len(songs)))
        assert page.evaluate("Number(localStorage.searches)")==len(songs)-1
        assert data['firstSongFallbacks']==0
    elif mode in ('fallback','existing'):
        assert data['firstSongFallbacks']==1 and data['firstSongPicks'][0]['track']=='B000009001'
        assert data['firstSongPicks'][0]['title']=='Other song' and 'First song fallback' in log
        assert page.evaluate("Number(localStorage.searches)===1 && prompts.at(-1).includes('first Amazon song')")
        assert data['verified']==2 and data['complete'],log[:700]
        assert opened()==([9001] if mode=='fallback' else [])
        assert data['verifiedAfterSubmit']==data['submitted']==(1 if mode=='fallback' else 0)
    elif mode in ('stale','empty'):
        assert not opened() and not data['submitted'] and not data['firstSongFallbacks']
        assert ('no fresh results' in log if mode=='stale' else 'no song result' in log)
    elif mode=='lost':
        assert data['submitted']==1 and data['verifiedAfterSubmit']==0 and not data['complete']
        assert opened()==[1]
    else:
        assert data['submitted']==0 and data['verified']==1 and len(data['playlistScans'])==1
        assert opened()==[] and '"Different artist"' in log and '"Different edition or part"' in log,log[:1000]
        if mode=='tie':
            assert 'Multiple close recordings' in log and data['byStatus'].get('needs review')==1
            assert page.evaluate("!$('review-matches').hidden")
            page.evaluate("$('review-matches').click()")
            page.wait_for_function("!$('st-check').disabled && $('st-results').textContent.includes('Choose this recording')",timeout=10000)
            assert page.evaluate("$('st-run').hidden && $('st-results').textContent.includes('Album 9004')")
            page.evaluate("""()=>{
              [...$('st-results').querySelectorAll('button')].filter(b=>b.textContent==='Choose this recording')[1].click();
            }""")
            assert not opened() and page.evaluate("!$('st-run').hidden")
            page.evaluate("$('st-run').click()")
            page.wait_for_function("!$('st-check').disabled",timeout=20000)
            assert opened()==[9004] and page.evaluate("$('st-results').textContent.includes('Verified added')"),page.evaluate("$('st-results').textContent")[:650]
        else:
            assert data['byStatus'].get('no song result')==1 and page.evaluate("$('review-matches').hidden")
    assert not errors,errors
    print('PASS Amazon',mode,'requested',data['requested'],'submitted',data['submitted'],'verified after submit',data['verifiedAfterSubmit'],flush=True)
    ctx.close()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                                args=['--no-sandbox','--disable-background-timer-throttling'])
    songs = [{'songName':'Existing song','artistName':'Example Artist'},
             {'songName':'Evening Lights (From "Sky")','artistName':'First, Second & Third'},
             {'songName':'Tomorrow','artistName':'Guest'},
             {'songName':'Across the Bridge','artistName':'Another guest'}]
    if os.environ.get('CUE_MATCH_INPUT'):
        songs = songs[:1]+json.loads(Path(os.environ['CUE_MATCH_INPUT']).read_text(encoding='utf-8'))
    for case in os.environ.get('CUE_MATCH_CASES','save fallback existing reject tie lost stale empty strict pinned preview').split():
        exercise(browser,case,songs if case=='save' else songs[:2])
    browser.close()

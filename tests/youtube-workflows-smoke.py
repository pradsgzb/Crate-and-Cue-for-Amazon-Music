"""Offline end-to-end flows. Real cross-document loads in Chromium, simulated
YouTube Music, chrome.runtime and worker storage. No account or external traffic.
Set CHROMIUM_PATH or use a Playwright-installed Chromium.
"""
import json, os, shutil
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

from youtube_harness import approve_review, BOOT, ORIGIN, STYLE, src, worker, install_search

GUIDE='<ytmusic-guide-entry-renderer><a href="/playlist?list=PLmix"><span class="title">My Mix</span></a></ytmusic-guide-entry-renderer>'
ALBUM='''<ytmusic-two-row-item-renderer><yt-formatted-string class="title"><a href="/browse/MPRE{0}">{1}</a></yt-formatted-string><yt-formatted-string class="subtitle">{2} • The Beatles • {3}</yt-formatted-string></ytmusic-two-row-item-renderer>'''
TRACKS={'AAAAAAAAAAA':('Alpha','Singer'),'BBBBBBBBBBB':('Beta','Artist'),'CCCCCCCCCCC':('Gamma','Artist'),'DDDDDDDDDDD':('Delta','Artist'),'EEEEEEEEEEE':('Beta','Other')}
def song(video,style='Song',year=''):
    title,credit=TRACKS[video]
    return f'''<ytmusic-responsive-list-item-renderer><yt-formatted-string class="title"><a href="/watch?v={video}&list=PLmix">{title}</a></yt-formatted-string>
    <div class="secondary-flex-columns"><yt-formatted-string>{style} • <a href="channel/UCabc">{credit}</a> {('• '+year) if year else ''}</yt-formatted-string></div>
    <ytmusic-menu-renderer><button aria-label="Action menu" onclick="menu('{video}')">...</button></ytmusic-menu-renderer></ytmusic-responsive-list-item-renderer>'''

PICKER=r"""<script>
 function menu(id){
 const m=document.createElement('ytmusic-menu-popup-renderer');
 m.innerHTML='<ytmusic-menu-navigation-item-renderer role="menuitem">Save to playlist</ytmusic-menu-navigation-item-renderer>';
 m.firstElementChild.onclick=()=>{
 m.remove();
 const popup=document.createElement('ytmusic-add-to-playlist-renderer');
 const option=(name,pid,checked=false)=>'<ytmusic-playlist-add-to-option-renderer '+(pid?'data-playlist-id="'+pid+'"':'')+'><button aria-checked="'+checked+'"><span id="title">'+name+'</span><small>Private</small></button></ytmusic-playlist-add-to-option-renderer>';
 const mode=localStorage.mode;
 popup.innerHTML='<div id="top-shelf"><ytmusic-two-row-item-renderer>My Mix</ytmusic-two-row-item-renderer></div>'+
  option('My Mix 2','PLother')+option('My Mix',mode==='wrong'?'PLother':mode==='ambiguous'?'':'PLmix',mode==='checked')+(mode==='ambiguous'?option('My Mix',''):'');
 for(const b of popup.querySelectorAll('button')) b.onclick=()=>{
    if(mode==='commit'&&!popup.querySelector('.done')){
      b.setAttribute('aria-checked','true');
      const done=document.createElement('button');done.className='done';done.textContent='Done';done.onclick=()=>b.click();
      popup.append(done);return;
    }
    localStorage.clicks=(localStorage.clicks||'')+id+':'+b.querySelector('#title').textContent+'|';
    popup.remove();
    if(mode==='duplicate'){
      const q=document.createElement('ytmusic-confirm-dialog-renderer');
      q.innerHTML='Already in playlist. Add again?<button>Add again</button><button>Skip</button>';
      q.querySelector('button').onclick=()=>localStorage.addAgain='yes';
      q.lastChild.onclick=()=>{localStorage.skipped='yes';q.remove()};
      document.body.append(q);
    } else if(mode!=='uncertain') localStorage.songs=(localStorage.songs||'')+id;
 };
 document.body.append(popup);
 };document.body.append(m);
 }
</script>"""
FORM=r"""<script>
function form(edit) {
 const f=document.createElement('ytmusic-playlist-form');
 f.innerHTML='<div id="title-input"><input value="'+(edit?'My Mix':'')+'"></div><textarea></textarea><div role="button" aria-label="Privacy, Private">Privacy</div><div role="option" aria-label="Public, Anyone">Public</div><button>'+(edit?'Save':'Create')+'</button>';
 f.querySelector('[role="option"]').onclick=()=>f.querySelector('[role="button"]').setAttribute('aria-label','Privacy, Public');
 f.querySelector('button').onclick=()=>{
 localStorage.privacy=f.querySelector('[role="button"]').getAttribute('aria-label').split(', ')[1];
 localStorage.edits=String(1+Number(localStorage.edits||0));
 if(f.querySelector('input').value!=='My Mix')throw Error('Wrong playlist');
 if(!edit)document.querySelector('#items').insertAdjacentHTML('beforeend','<ytmusic-two-row-item-renderer><div class="title"><a href="/playlist?list=PLmix">My Mix</a></div></ytmusic-two-row-item-renderer>');
 f.remove();
 };
 document.body.append(f);
}
</script>"""
def respond(r):
    url=urlparse(r.request.url)
    if url.netloc!='music.youtube.com' or r.request.resource_type!='document': r.abort();return
    body=''
    if url.path=='/library/playlists':
        body='''<div id="contents" class="ytmusic-section-list-renderer">
          <ytmusic-grid-renderer grid-type="library"><div id="items">
          <ytmusic-two-row-item-renderer><a title="New playlist" class="image-wrapper" href="#" onclick="window.form(false);return false">+</a></ytmusic-two-row-item-renderer>
          </div></ytmusic-grid-renderer></div>'''+FORM
    elif url.path=='/playlist':
        assert parse_qs(url.query)['list']==['PLmix']
        body='<main><ytmusic-responsive-header-renderer><h1>My Mix</h1><div class="subtitle">Private</div><button aria-label="Edit playlist" onclick="window.form(true)">Edit</button></ytmusic-responsive-header-renderer><ytmusic-playlist-shelf-renderer>'+song('AAAAAAAAAAA')+'</ytmusic-playlist-shelf-renderer><ytmusic-shelf-renderer>Suggestions'+song('BBBBBBBBBBB')+'</ytmusic-shelf-renderer></main>'+FORM
        body+='''<script>document.querySelector('.subtitle').textContent=localStorage.privacy||'Private';if(localStorage.mode==='create'&&!localStorage.songs)document.querySelector('ytmusic-playlist-shelf-renderer').textContent='0 songs';const songs='''+json.dumps({s:song(s) for s in TRACKS})+''';for(const [id,row] of Object.entries(songs))if((localStorage.songs||'').includes(id))document.querySelector('ytmusic-playlist-shelf-renderer').insertAdjacentHTML('beforeend',row);</script>'''
    elif url.path=='/watch':
        body='<ytmusic-player-bar><span class="title"><a href="/watch?v=BBBBBBBBBBB">Beta</a></span><ytmusic-menu-renderer><button aria-label="Action menu" onclick="menu(\'BBBBBBBBBBB\')">...</button></ytmusic-menu-renderer></ytmusic-player-bar>'+PICKER
    elif url.path=='/search':
        q=parse_qs(url.query)['q'][0]
        if q.startswith('Abbey'):
            body='<main>'+''.join([ALBUM.format('a','Abbey Road','Album',1969),ALBUM.format('b','Abbey Road (Remastered)','Album',2019),ALBUM.format('c','Abbey Road','Single',1969),ALBUM.format('d','Abbey Road','Album',1969)])+'</main>'
        elif q.startswith('Beta'):
            body='<main>'+song('EEEEEEEEEEE')+song('BBBBBBBBBBB','Song','1975')+'</main>'+PICKER
        else:
            body='<main>'+song('CCCCCCCCCCC')+'</main>'+PICKER
    elif url.path.startswith('/browse/'):
        assert url.path[-1] in 'abd'
        title='Abbey Road (Remastered)' if url.path[-1]=='b' else 'Abbey Road'
        year='2019 • Originally released 1969' if url.path[-1]=='b' else '1980' if url.path[-1]=='d' else '1969'
        body=f'<ytmusic-responsive-header-renderer><h1>{title}</h1><div class="subtitle">Album • The Beatles • {year}</div></ytmusic-responsive-header-renderer>'
    elif url.path=='/': body=GUIDE
    r.fulfill(content_type='text/html',body=STYLE+'<body>'+body+'</body>')

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
    def start(mode='normal'):
        ctx=browser.new_context()
        install_search(ctx)
        ctx.route('**/*',respond)
        errors=[]
        ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
        page=ctx.new_page()
        page.goto(ORIGIN+('/new' if mode=='create' else '/'))
        page.evaluate('mode=>localStorage.mode=mode',mode)
        assert page.evaluate(BOOT,[worker,src])['open']
        return ctx,page,errors

    ctx,page,errors=start()
    page.evaluate("""()=>{fill('albums','Abbey Road, The Beatles, 1969');$('start').click()}""")
    for path in ['/search','/browse/MPREa','/browse/MPREb','/browse/MPREd']:
        page.wait_for_url(ORIGIN+path+'*', timeout=10000)
        assert page.evaluate(BOOT,[worker,src])['open']
    page.wait_for_function("""$('status').textContent.startsWith('Finished')""",timeout=12000)
    links=page.evaluate("$('urls').value")
    assert 'MPREa' in links and 'MPREb' in links and 'MPREd' not in links,links
    page.evaluate("""()=>{$('skipProcessed').checked=true;$('start').click()}""")
    page.wait_for_function("""$('status').textContent.includes('1 reused')""",timeout=5000)
    assert not errors,errors
    print('PASS album navigation, original release, conflicting edition, single exclusion and history reuse',flush=True)
    ctx.close()

    for mode in ['normal','create','update','wrong','ambiguous','checked','duplicate','uncertain','stop','decline','watch','commit']:
        ctx,page,errors=start(mode)
        page.evaluate("""mode=>{
          $('playlists-tab').click();
          fill('playlist-name','My Mix');
          fill('playlist-json',mode==='normal'?'Alpha, Singer\\nBeta, Artist, 1975\\nBeta, Artist, 1975\\nGamma, Artist\\nMissing':'Beta, Artist, 1975');
          if(mode==='watch') fill('playlist-json','https://music.youtube.com/watch?v=BBBBBBBBBBB');
          if(mode==='update'){$('yt-privacy').value='public';$('yt-update').checked=mode==='update'}
          window.decline=mode==='decline';$('import').click()
        }""",mode)
        approve_review(page)
        if mode=='stop':
            page.wait_for_function("""$('import-log').value.includes('Search Beta')""",timeout=10000)
            page.evaluate("$('stop-import').click()")
        page.wait_for_function("""!$('import').disabled""",timeout=30000)
        data=page.evaluate("""()=>({clicks:localStorage.clicks||'',skipped:localStorage.skipped,again:localStorage.addAgain,edits:localStorage.edits,privacy:localStorage.privacy,log:$('import-log').value,message:$('import-message').textContent,marks:panel.querySelectorAll('mark.failed-song').length,href:$('destination').href})""")
        assert not errors,(mode,errors,data)
        if mode=='decline':
            assert not data['clicks'] and len(ctx.pages)==1 and not data['log'],data
        else:
            assert data['log'],data
            report=json.loads(data['log'].splitlines()[1])
            if mode=='normal':
                assert report['verified']==3 and report['duplicateInputs']==1 and data['marks']==1,data
                assert data['clicks']=='BBBBBBBBBBB:My Mix|CCCCCCCCCCC:My Mix|' and data['href'].endswith('list=PLmix'),data
                page.evaluate("$('last-import').click()")
                page.wait_for_function("panel.querySelectorAll('mark.failed-song').length===1")
                page.evaluate("$('prepare-retry').click()")
                assert page.evaluate("$('playlist-json').value").splitlines()==['Song,Artist,Year','"Missing","",""']
                assert page.evaluate("$('playlist-name').value")=='My Mix'
            elif mode in ['watch','commit']:
                assert report['verified']==1 and data['clicks']=='BBBBBBBBBBB:My Mix|',data
            elif mode in ['create','update']:
                assert data['edits']=='1' and data['privacy']=='Public' and report['verified']==1,data
            else:
                assert report['verified']==0 and data['marks']==1,data
                if mode in ['wrong','ambiguous','checked','stop']: assert not data['clicks'],data
                if mode=='duplicate':assert data['skipped']=='yes' and not data['again'],data
                if mode=='uncertain':assert data['clicks']=='BBBBBBBBBBB:My Mix|' and report['submitted']==1,data
        print('PASS',mode,flush=True)
        ctx.close()
    browser.close()

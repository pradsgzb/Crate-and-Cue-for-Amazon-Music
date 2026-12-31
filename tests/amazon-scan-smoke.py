"""Offline test of the real creator, Amazon helper, and post-approval rescans."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright
from youtube_harness import BOOT, ROOT, manifest, worker

SITE = 'https://music.amazon.in'
URL = SITE + '/user-playlists/Party6'
SOURCE = '\n;\n'.join((ROOT/f).read_text() for g in manifest['content_scripts']
                      if SITE+'/*' in g['matches'] for f in g['js'])
PLAYER = """<!doctype html><style>
#grid{height:400px;overflow-y:auto;position:relative;overflow-anchor:none}
.row{height:40px;position:absolute;left:0;right:0}
</style>
<main>
<header><h1 data-testid="PageHeaderMetadata_Headline">Party 6</h1>
<span id="count" data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"></span></header>
<div id="grid" role="grid"><div id="sizer"></div></div>
<section data-testid="Recommendations"><a href="/tracks/B000000074">Tune 74</a></section>
<input data-testid="SearchBox_TextInput">
</main><script>
const mode=localStorage.mode;
const saved=!!localStorage.saved;
const visibleCount=['blank','empty'].includes(mode)?0:mode==='partial'?(saved?3:2):mode==='short'?3:74;
const grid=document.getElementById('grid');
document.getElementById('count').textContent=(mode==='blank'?74:mode==='partial'?visibleCount+1:visibleCount)+' songs';
document.getElementById('sizer').style.height=(visibleCount*40)+'px';
const id=n=>'B'+String(n).padStart(9,'0');
const pool=Array.from({length:Math.min(visibleCount,11)},()=>{
 const el=document.createElement('div'); el.className='row';
 el.setAttribute('data-playback-engage-region','playlist');
 grid.append(el);
 return el;
});
function paint(){
 const first=Math.min(Math.floor(grid.scrollTop/40),visibleCount-pool.length);
 pool.forEach((el,i)=>{
   const pos=first+i+1;
   const n=pos===74 || (mode==='short' && pos===3)?1:pos;
   el.id='row-'+pos;
   if(mode!=='short')el.setAttribute('aria-posinset',pos);
   el.style.top=(pos-1)*40+'px';
   el.innerHTML='<div data-testid="ListItem" aria-label="Tune '+n+' by Singer">'+
      '<span data-testid="ItemMetadata_PrimaryText">Tune '+n+'</span>'+
      '<a href="/artists/B000000200">Singer</a></div>'+
      '<button id="'+id(n)+'" data-testid="Track_ContextMenu">Options</button>';
 });
}
paint();
let timer;
grid.onscroll=()=>{
 clearTimeout(timer);
 timer=setTimeout(paint,mode==='slow'?260:0);
};
const input=document.querySelector('input');
input.onclick=()=>input.ready=true;
input.onkeydown=e=>{
 if(e.key!=='Enter'||!input.ready)return;
 localStorage.searched=input.value;
 const result=document.createElement('section');
 result.dataset.testid='SearchResultsWidget_Track';
 result.innerHTML='<div data-testid="SearchResults_TrackItem">'+
   '<a href="/tracks/B000000003" data-testid="SearchResults_TrackTitle">Tune 3</a>'+
   '<a href="/artists/B000000200">Singer</a><button data-testid="Track_OverflowMenu">More</button></div>';
 grid.remove();
 document.querySelector('main').append(result);
 result.querySelector('button').onclick=()=>{
  const menu=document.createElement('div'); menu.setAttribute('role','menu');
  menu.innerHTML='<button role="menuitem">Add to Playlist</button>';
  document.body.append(menu);
  menu.querySelector('button').onclick=()=>{
   menu.remove();
   const modal=document.createElement('div'); modal.dataset.testid='AddToPlaylistModal';
   modal.innerHTML='<button><span data-testid="PlaylistItem_Title">Party 6</span></button>';
   document.body.append(modal);
   modal.querySelector('button').onclick=()=>{
    localStorage.saved=String(Number(localStorage.saved||0)+1);
    modal.remove();
   };
  };
 };
};
</script>"""


def exercise(browser, mode):
    ctx=browser.new_context(service_workers='block')
    errors=[]
    ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
    ctx.route('**/*',lambda r:r.fulfill(content_type='text/html',body=PLAYER) if r.request.url==URL else r.abort())
    page=ctx.new_page()
    page.goto(URL)
    scenario={'rescan':'partial','approve':'partial','recheck':'partial','studio':'partial'}.get(mode,mode)
    page.evaluate('s=>localStorage.mode=s',scenario)
    page.reload()
    assert page.evaluate(BOOT,[worker,SOURCE])['open']
    if mode=='studio':
        page.evaluate("""()=>{
          $('studio-tab').click();
          fill('st-text',JSON.stringify([{name:'Party 6',target:{playlistUrl:location.href},
            songs:[1,2,3].map(i=>({title:'Tune '+i,artist:'Singer'}))}]));
          $('st-add').click();
        }""")
        page.wait_for_function("!$('st-check').disabled")
        page.evaluate("$('st-check').click()")
        page.wait_for_function("!$('st-check').disabled",timeout=30000)
        assert page.evaluate("$('st-results').textContent.includes('1 unconfirmed') && $('st-run').hidden")
        page.evaluate("""()=>{
          [...$('st-results').querySelectorAll('button')].find(b=>b.textContent==='Select unconfirmed').click();
          window.decline=true; $('st-run').click()
        }""")
        assert page.evaluate("!$('st-run').hidden && prompts.at(-1).includes('duplicate risk')")
        assert not page.evaluate("localStorage.searched || localStorage.saved")
        assert not errors,errors
        ctx.close()
        print('PASS Amazon partial Studio comparison and declined approval',flush=True)
        return
    n=3 if scenario in ['partial','short'] else 74
    page.evaluate(r"""n=>{
      $('playlists-tab').click(); fill('playlist-name','Party 6');
      fill('playlist-json',Array.from({length:n},(_,i)=>'Tune '+(i+1)+', Singer').join('\n'));
      $('import').click()
    }""",n)
    def wait_review():
        page.wait_for_function("!!$('approve-missing') && !$('destination-review').hidden || !$('import').disabled",timeout=42000)
        assert not errors,errors
        assert not page.evaluate("localStorage.searched || localStorage.saved")
        return page.evaluate("$('import-log').value")
    log=wait_review()
    if mode=='blank':
        assert page.evaluate("!$('approve-missing') && !$('import').disabled && $('import').textContent==='Rescan playlist'")
        assert 'No tracks were readable' in log and '"observed":0' in log,log[:450]
    elif mode=='empty':
        assert page.evaluate("!$('approve-missing').disabled && $('approve-missing').textContent.includes('74 selected')")
        assert '74 missing' in log,log[:450]
    else:
        assert page.evaluate("!!$('approve-missing')"),log[:650]
        scan=json.loads(log.splitlines()[1])['playlistScans'][0]
        if scenario=='partial':
            assert scan['observed']==2 and scan['expectedCount']==3,scan
            assert page.evaluate("$('approve-missing').disabled && !$('rescan-playlist').hidden")
            assert page.evaluate("$('destination-review').textContent.includes('1 unconfirmed')")
            if mode=='rescan':
                page.evaluate("localStorage.mode='short';$('rescan-playlist').click()")
                log=wait_review()
                assert page.evaluate("$('rescan-playlist').hidden && !$('approve-missing').disabled"),log[:450]
            else:
                page.evaluate("""()=>{
                  const button=[...$('destination-review').querySelectorAll('button')].find(b=>b.textContent==='Select unconfirmed');
                  button.click(); window.decline=true; $('approve-missing').click();
                }""")
                assert page.evaluate("prompts.at(-1).includes('duplicate risk') && !localStorage.searched")
                if mode=='recheck':
                    page.evaluate("localStorage.mode='full'")
                page.evaluate("window.decline=false; $('approve-missing').click()")
                page.wait_for_function("!$('import').disabled",timeout=49000)
                report=page.evaluate("$('import-log').value")
                if mode=='recheck':
                    assert not page.evaluate("localStorage.searched || localStorage.saved"),report[:550]
                    assert json.loads(report.splitlines()[1])['verified']==3,report[:550]
                else:
                    assert page.evaluate("localStorage.searched==='Tune 3 Singer' && localStorage.saved==='1'"),report[:650]
                    assert json.loads(report.splitlines()[1])['verified']==3,report[:550]
        else:
            assert scan['observed']==n and scan['distinctRecordings']==n-1,scan
            assert scan['coverage']=='count agrees' and scan['withId']==n,scan
            if mode=='slow':
                assert scan['attempts']==2,scan
            assert page.evaluate("!$('approve-missing').disabled && $('approve-missing').textContent.includes('1 selected')")
            assert str(n-1)+' already present' in log,log[:500]
        if page.evaluate("!!$('cancel-plan') && !$('destination-review').hidden"):
            page.evaluate("$('cancel-plan').click()")
            page.wait_for_function("!$('import').disabled")
    assert not errors,errors
    ctx.close()
    print('PASS Amazon playlist scan',mode,flush=True)


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                               args=['--no-sandbox'])
    for case in os.environ.get('CUE_SCAN_CASES','short full slow rescan approve recheck blank empty studio').split():
        exercise(browser,case)
    browser.close()

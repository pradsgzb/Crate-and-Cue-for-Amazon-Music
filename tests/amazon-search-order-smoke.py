"""Offline Amazon Songs carousel. Optionally replay a saved search page, without its scripts or network."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright
from youtube_harness import BOOT, ROOT, manifest, worker

ORIGIN = 'https://music.amazon.in'
URL = ORIGIN+'/user-playlists/TestList'
SOURCE = '\n;\n'.join((ROOT/f).read_text() for group in manifest['content_scripts']
                      if ORIGIN+'/*' in group['matches'] for f in group['js'])

def carousel():
    if os.getenv('CUE_AMAZON_HTML'):
        from lxml import html
        page = html.parse(os.environ['CUE_AMAZON_HTML'], parser=html.HTMLParser(encoding='utf-8'))
        widget = page.xpath('//*[@data-testid="SearchResultsWidget_Track"]')[0]
        for el in widget.xpath('.//script|.//iframe|.//style|.//link|.//object|.//embed|.//img'):
            el.drop_tree()
        for el in widget.iter():
            for attr in list(el.attrib):
                if attr.lower().startswith('on') or attr in ('src','srcset','srcdoc'):
                    del el.attrib[attr]
        return html.tostring(widget,encoding='unicode')
    rows = []
    for i, artist in enumerate(['North [feat. East]']*3+['Another artist']):
        code = 'B'+str(i+1).zfill(9)
        rows.append(f"""<div data-testid="CarouselItem"><div data-testid="HorizontalItem,SearchResultsWidget_Item">
          <a data-testid="SearchResultsWidget_Item_Metadata_TrackTitle" href="/tracks/{code}?do=play"><span>Moonrise</span></a>
          <a href="/artists/B123456789/artist"><span>{artist}</span></a>
          <div style="opacity:0"><button aria-label="Like">Like</button><div aria-hidden="true">
          <div aria-haspopup="menu" data-state="closed"><button id="{code}" aria-label="More options for Moonrise"
            data-testid="IconButton,SearchResultsWidget_Item_OverflowMenu">More</button></div>
          </div></div></div></div>""")
    return '<section data-testid="SearchResultsWidget_Track">'+''.join(rows)+'</section>'

PLAYER = r"""<!doctype html><meta charset="utf-8">
<input data-testid="SearchBox_TextInput">
<div id="root"><header><h1 data-testid="PageHeaderMetadata_Headline">Test list</h1>
<span data-testid="PageHeaderMetadata_TertiaryBox_TrackCount" id="count">0 songs</span></header></div>
<script>
const root=document.getElementById('root'), box=document.querySelector('input');
function append(parent, tag, attrs, text) {
 const node=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
 node.textContent=text||'';
 parent.append(node);
 return node;
}
const saved=JSON.parse(localStorage.saved||'[]');
document.getElementById('count').textContent=saved.length+' songs';
for(const song of saved) {
 const row=append(root,'div',{'data-playback-engage-region':'true',id:'row-'+song.id});
 const line=append(row,'div',{'data-testid':'ListItem','aria-label':song.title+' by '+song.artist});
 append(line,'span',{'data-testid':'ItemMetadata_PrimaryText'},song.title);
 append(line,'a',{href:'/artists/B000000999'},song.artist);
 append(row,'button',{id:song.id,'data-testid':'Track_ContextMenu'},'More');
}
box.onclick=()=>box.active=true;
box.onkeydown=e=>{
 if(e.key!=='Enter'||!box.active)return;
 localStorage.tries=Number(localStorage.tries||0)+1;
 root.replaceChildren();
 append(root,'h4',{},'Search results for “'+box.value+'”');
 root.insertAdjacentHTML('beforeend',localStorage.carousel);
 append(root,'a',{href:'/tracks/B000009999'},'Player track');
};
root.addEventListener('pointerdown',e=>{
 const button=e.target.closest('button[data-testid$="_OverflowMenu"]');
 if(!button)return;
 const card=button.closest('[data-testid="CarouselItem"]');
 const title=card.querySelector('a[href*="/tracks/"]').textContent;
 const artist=card.querySelector('a[href*="/artists/"]').textContent;
 const id=button.id;
 localStorage.opened=JSON.stringify([...JSON.parse(localStorage.opened||'[]'),id]);
 button.closest('[aria-haspopup]').dataset.state='open';
 const menu=append(document.body,'div',{role:'menu'});
 const option=append(menu,'div',{'data-testid':'OverflowMenu_Option_AddToPlaylist'});
 append(option,'button',{role:'menuitem',accessibilitylabel:'Add '+title+' to Playlist'},'Add to Playlist').onclick=()=>{
   menu.remove();
   const modal=append(document.body,'div',{'data-testid':'AddToPlaylistModal'});
   const add=append(modal,'button',{});
   append(add,'span',{'data-testid':'PlaylistItem_Title'},'Test list');
   add.onclick=()=>{
     saved.push({id,title,artist});
     localStorage.saved=JSON.stringify(saved);
     modal.remove();
   };
 };
});
</script>"""

def check(browser):
    ctx = browser.new_context(service_workers='block')
    errors = []
    ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
    ctx.route('**/*',lambda r:r.fulfill(content_type='text/html',body=PLAYER) if r.request.url==URL else r.abort())
    page = ctx.new_page()
    page.goto(URL)
    page.evaluate('html=>{localStorage.carousel=html}',carousel())
    assert page.evaluate(BOOT,[worker,SOURCE])['open']
    actual=bool(os.getenv('CUE_AMAZON_HTML'))
    req=({'songName':'Dj Waley Babu (feat. Aastha Gill)','artistName':'Badshah'} if actual else
         {'songName':'Moonrise (feat. East)','artistName':'North'})
    expected='B07GJHNB7N' if actual else 'B000000001'
    page.evaluate("""song=>{
      $('playlists-tab').click();
      fill('playlist-json',JSON.stringify({albumName:'Test list',songs:[song]}));
      $('import').click();
    }""",req)
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled")
    assert page.evaluate("!!$('approve-missing') && !$('approve-missing').disabled && !localStorage.tries && !localStorage.opened")
    page.evaluate("$('approve-missing').click()")
    page.wait_for_function("!$('import').disabled",timeout=45000)
    log=page.evaluate("$('import-log').value")
    report=json.loads(log.splitlines()[1])
    opened=page.evaluate("JSON.parse(localStorage.opened||'[]')")
    searches=page.evaluate("Number(localStorage.tries)")
    trace=next(json.loads(line.split(' · ',1)[1])['lookups'][0]
               for line in log.splitlines() if ' · {' in line and '"lookups":[{' in line and '"outcome":' in line)
    print(manifest['version'],report['byStatus'],'searches',searches,'menus',opened,
          {k:trace.get(k) for k in ('rows','score','margin','reason','selection')},flush=True)
    assert not errors,errors
    assert opened==[expected] and searches==1 and report['verifiedAfterSubmit']==1 and report['complete']
    assert trace['score']==100 and trace['margin']==0 and trace.get('selectedId')==expected
    assert not trace.get('fallback')
    # The destination now credits the guest on the artist line. The same input
    # must be skipped at comparison, before any second search or submission.
    page.reload()
    assert page.evaluate(BOOT,[worker,SOURCE])['open']
    page.evaluate("""song=>{
      $('playlists-tab').click();
      fill('playlist-json',JSON.stringify({albumName:'Test list',songs:[song]}));
      $('import').click();
    }""",req)
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled")
    assert page.evaluate("""!!$('approve-missing') && $('approve-missing').disabled &&
        $('destination-review').textContent.includes('1 already present') &&
        Number(localStorage.tries)===1 && JSON.parse(localStorage.saved).length===1""")
    page.evaluate("$('cancel-plan').click()")
    page.wait_for_function("!$('import').disabled")
    assert not errors,errors
    print('PASS repeat scan recognized the credited guest and skipped the recording',flush=True)
    ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                               args=['--no-sandbox','--disable-background-timer-throttling'])
    check(browser)
    browser.close()

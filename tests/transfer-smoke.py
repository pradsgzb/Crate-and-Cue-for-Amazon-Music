"""Offline browser handoff tests. The harness emulates Chrome's worker-owned tab storage."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright
from youtube_harness import ROOT, BOOT, worker, manifest

AMAZON = 'https://music.amazon.in'
YOUTUBE = 'https://music.youtube.com'
SPOTIFY = 'https://open.spotify.com'
SOURCE_BOOT = BOOT.replace('tabs:{onRemoved:', """tabs:{
  create:async opts=>({id:2}),
  update:async (id,opts)=>{window.newTab={id,url:opts.url}},
  onRemoved:""")
DEST_BOOT = BOOT.replace('tab:{id:1}', 'tab:{id:2}')


def scripts(origin):
    return '\n;\n'.join((ROOT/file).read_text() for group in manifest['content_scripts']
                       if origin+'/*' in group['matches'] for file in group['js'])


def handoff(browser, source, target):
    ctx = browser.new_context(service_workers='block')
    ctx.route('**/*', lambda route: route.fulfill(content_type='text/html', body='<main></main>'))
    errors = []
    ctx.on('page', lambda p:p.on('pageerror', lambda e: errors.append(str(e))))
    p = ctx.new_page()
    p.goto(source)
    assert p.evaluate(SOURCE_BOOT,[worker,scripts(source)])['open']
    p.evaluate("""target=>{
        $('studio-tab').click();
        fill('st-text',JSON.stringify({name:'Evening',songs:[{title:'City Rain',artists:['Asha Vale'],year:2018}]}));
        $('st-add').click();
        fill('st-bookmark-name','Concert');
        $('st-bookmark').click();
        $('st-mode').value='transfer';
        $('st-mode').dispatchEvent(new Event('change'));
        $('st-target').value=target;
        $('st-send').click();
    }""",target)
    p.wait_for_function("window.newTab && $('st-bookmarks').textContent.includes('Concert')",timeout=5000)
    new_tab=p.evaluate("window.newTab")
    assert new_tab['id']==2 and new_tab['url'].startswith(target+'/')
    # The offline worker uses web storage as its fake session backend. Copy only the
    # destination's worker key so different fixture origins do not share page data.
    packet=p.evaluate("""target=>{
        const key='cue.2.'+target;
        return {[key]:JSON.parse(sessionStorage.db)[key]};
    }""",target)
    assert list(packet.values())[0].keys()=={'studio.inbox'}
    dest=ctx.new_page()
    dest.goto(new_tab['url'])
    dest.evaluate("obj=>sessionStorage.db=JSON.stringify(obj)",packet)
    assert dest.evaluate(DEST_BOOT,[worker,scripts(target)])['open']
    data=dest.evaluate("""()=>({tab:$('studio-tab').getAttribute('aria-selected'),groups:$('st-groups').textContent,
        message:$('st-message').textContent,disabled:$('st-run').hidden,
        hasPrevious:sessionStorage.db.includes('studio.inbox')})""")
    assert data['tab']=='true' and data['disabled'] and not data['hasPrevious'],data
    assert 'City Rain' in data['groups'] and 'Asha Vale' in data['groups'] and 'Evening' in data['groups'],data
    assert not errors,errors
    assert 'Received from' in data['message']
    print('PASS transfer',source,'to',target,'with explicit draft and no save',flush=True)
    ctx.close()


def generic(browser):
    ctx=browser.new_context(service_workers='block')
    ctx.route('**/*',lambda route: route.fulfill(content_type='text/html',body="""<html><body>
    <nav><div role="row"><a href="/song/sidebar">Ignore me</a></div></nav>
    <main><h1>Collection</h1><div role="row"><a href="/song/1">First Light</a>
    <a href="/artist/2">Asha Vale</a></div>
    <div hidden role="row"><a href="/song/3">Hidden</a></div>
    <div class="manual"><span class="t">Verses</span><span class="a">Mira Rao</span></div></main></body></html>"""))
    p=ctx.new_page()
    p.goto('https://music.example.org')
    p.evaluate("""()=>{
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return window.panel=attach.call(this,o)};
    }""")
    for f in ['discover','generic']:
        p.add_script_tag(content=(ROOT/'features/studio'/f'{f}.js').read_text())
    assert p.evaluate("panel.querySelector('ol').textContent")=='First Light · Asha Vale'
    p.evaluate("""()=>{
      for(const [id,sel] of Object.entries({row:'.manual',title:'.t',artist:'.a'}))panel.getElementById(id).value=sel;
      panel.getElementById('read').click();
    }""")
    assert p.evaluate("panel.querySelector('ol').textContent")=='Verses · Mira Rao'
    p.evaluate("""()=>{const ld=document.createElement('script');
      ld.type='application/ld+json';ld.textContent=JSON.stringify({'@type':'MusicPlaylist',name:'Demo',
      track:[{name:'Example',byArtist:[{name:'Singer'}]}]});document.head.append(ld)}""")
    assert p.evaluate("cueDiscover.read().songs[0].songName")=='Example'
    print('PASS generic rows, custom selectors and structured playlist',flush=True)
    ctx.close()


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox'])
    for direction in [(AMAZON,YOUTUBE),(YOUTUBE,AMAZON),(SPOTIFY,YOUTUBE),(AMAZON,SPOTIFY)]:
        handoff(browser,*direction)
    generic(browser)
    browser.close()

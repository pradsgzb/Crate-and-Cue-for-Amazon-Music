"""Run destination review offline. Optional local CSV + creator JSON stay outside the build."""
import csv
import io
import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from youtube_harness import ROOT, BOOT, manifest, worker

SITE = 'https://music.amazon.in'
URL = SITE + '/user-playlists/Comparison'
SOURCE = '\n;\n'.join((ROOT / f).read_text() for g in manifest['content_scripts']
                      if SITE+'/*' in g['matches'] for f in g['js'])
PLAYER = """<!doctype html><meta charset="utf-8"><input data-testid="SearchBox_TextInput">
<main><header><h1 data-testid="PageHeaderMetadata_Headline">Comparison</h1>
<span data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"></span></header>
<div id="grid" role="grid"></div></main><script>
const tracks = JSON.parse(localStorage.inventory || '[]');
document.querySelector('header span').textContent=tracks.length+' songs';
for (const [i,t] of tracks.entries()) {
  const el=document.createElement('div');
  el.setAttribute('data-playback-engage-region','playlist');
  el.setAttribute('aria-posinset',i+1);
  el.innerHTML='<div data-testid="ListItem"><span data-testid="ItemMetadata_PrimaryText"></span>'+
    '<a href="/artists/B000000001"></a><a href="/albums/B000000002"></a><span></span></div>'+
    '<button data-testid="Track_ContextMenu">Options</button>';
  [...el.firstChild.children].forEach((e,j)=>e.textContent=[t.title,t.artist,t.album,t.duration][j]||'');
  el.firstChild.lastChild.setAttribute('aria-label',t.duration||'');
  el.lastChild.id=t.id;
  document.querySelector('#grid').append(el);
}
document.querySelector('input').oninput=()=>localStorage.searched='1';
document.querySelector('main').onclick=()=>localStorage.clicked='1';
</script>"""


def fixtures():
    if os.environ.get('CUE_COMPARISON_CSV'):
        data = Path(os.environ['CUE_COMPARISON_CSV']).read_bytes()
        rows = csv.DictReader(io.StringIO(data.decode('utf-8-sig')))
        saved = [dict(title=r['Title'], artist=r['Artist / credit'], album=r['Album'], duration=r['Duration'],
                      id=urlsplit(r['Song URL']).path.split('/')[-1]) for r in rows]
        songs = json.loads(Path(os.environ['CUE_COMPARISON_JSON']).read_text(encoding='utf-8-sig'))['songs']
        return saved, songs, data
    return [
        dict(title='Evening Sky (From "A film")', artist='K. R. Rao & Guest', id='B100000001',
             album='A film', duration='3:12'),
        dict(title='Summer Nights', artist='Someone Else', id='B100000002'),
        dict(title='A New Light Radio Edit', artist='The Singer', id='B100000003'),
        dict(title='Extra', artist='An Artist', id='B100000004'),
    ], [
        dict(songName='Evening Sky', artistName='K.R. Rao'),
        dict(songName='Summer Nights', artistName='Original Singer'),
        dict(songName='A New Light', artistName='The Singer'),
    ], None


def exercise(browser):
    saved, songs, data = fixtures()
    ctx = browser.new_context(service_workers='block')
    errors = []
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    ctx.route('**/*', lambda r: r.fulfill(content_type='text/html', body=PLAYER)
              if r.request.url == URL else r.abort())
    page = ctx.new_page()
    page.goto(URL)
    page.evaluate('s=>localStorage.inventory=JSON.stringify(s)', saved)
    page.reload()
    assert page.evaluate(BOOT, [worker, SOURCE])['open']
    page.evaluate("""songs=>{
      $('playlists-tab').click();
      fill('playlist-json',JSON.stringify({albumName:'Comparison',songs}));
      $('import').click();
      window.review=$('destination-review');
      window.matchAction=label=>[...review.querySelectorAll('button')].find(b=>b.textContent===label).click();
    }""", songs)
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled", timeout=45000)

    def report():
        return json.loads(page.evaluate("$('import-log').value").splitlines()[1])

    initial = report()
    counts = initial['comparison']
    assert initial['playlistScans'][0]['observed'] == len(saved), initial
    assert counts['present']+counts['review'] == len(songs) and counts['missing'] == 0, counts
    assert page.evaluate("review.querySelector('select').value==='Review'")
    if not data:
        page.evaluate("""()=>{
          const filter=review.querySelector('select');
          filter.value='All'; filter.dispatchEvent(new Event('change'));
        }""")
        assert (counts['present'], counts['review']) == (1, 2)
        assert '3:12' in page.evaluate('review.textContent')
    print('PASS playlist scan', len(saved), 'requests', len(songs), counts, flush=True)
    assert page.evaluate("$('approve-missing').disabled")
    assert page.evaluate("$('import-log').value.includes('0 missing')")
    page.evaluate("""()=>{
      const filter=review.querySelector('select');
      filter.value='Review'; filter.dispatchEvent(new Event('change'));
      matchAction('Select missing');
    }""")
    assert page.evaluate("$('approve-missing').disabled")
    page.evaluate("""()=>{
      review.querySelector('.cc-list input').click();
      if ($('approve-missing').disabled) throw Error('Alternative lookup unavailable');
      window.decline=true; $('approve-missing').click();
      if (!window.prompts.length || window.prompts.at(-1).includes('first Amazon song')) throw Error('Unsafe fallback');
      matchAction('Count as present');
    }""")
    assert report()['comparison']['accepted'] == 1
    assert page.evaluate("$('approve-missing').disabled")
    page.evaluate("""()=>{
      const filter=review.querySelector('select');
      filter.value='All'; filter.dispatchEvent(new Event('change'));
      matchAction('Undo saved match');
    }""")
    assert report()['comparison'] == counts
    for _ in range(counts['review']):
        page.evaluate("matchAction('Count as present')")
    final = report()['comparison']
    assert final['present'] == len(songs) and final['review'] == 0 and final['accepted'] == counts['review']
    assert page.evaluate("$('approve-missing').disabled && $('approve-missing').textContent==='Nothing to add'")
    assert page.evaluate('count=>review.textContent.includes(count+" additional in destination")', len(saved)-len(songs))
    page.evaluate("$('cancel-plan').click()")
    page.wait_for_function("!$('import').disabled")
    print('PASS local acceptance, undo and no automatic search or save', final, flush=True)
    if data:
        page.evaluate("""songs=>{
          $('studio-tab').click();
          const mode=$('st-mode');mode.value='files';mode.dispatchEvent(new Event('change'));
          fill('st-text',JSON.stringify([{name:'Comparison',songs}]));
          $('st-add').click();
        }""", songs)
        page.wait_for_function("!$('st-check').disabled")
        el = page.evaluate_handle("$('st-compare-file')").as_element()
        el.set_input_files(dict(name='saved.csv', mimeType='text/csv', buffer=data))
        page.evaluate("$('st-check').click()")
        page.wait_for_function("!$('st-check').disabled")
        msg = page.evaluate("$('st-message').textContent")
        assert str(counts['present'])+' already present' in msg and str(counts['review'])+' review' in msg, msg
        assert page.evaluate("$('st-run').hidden")
        print('PASS Studio local CSV comparison', msg, flush=True)
    assert not page.evaluate("localStorage.searched || localStorage.clicked")
    assert not errors, errors
    ctx.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                                     args=['--no-sandbox','--disable-background-timer-throttling'])
        exercise(browser)
        browser.close()

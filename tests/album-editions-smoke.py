"""Test Amazon search DOM and album details offline, using Chromium.
Run: CHROMIUM_PATH=/usr/bin/chromium python tests/album-editions-smoke.py [search-html]
Optional HTML is the actual captured Amazon carousel, otherwise use a minimal fixture.
"""
import os
import sys
from pathlib import Path
from html import escape
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = (root / 'album-page.js').read_text()
origin = 'https://music.amazon.in'
entries = [
    ('B074QNYMNJ', 'Aashiqui', 'Super Cassettes Industries Private Limited'),
    ('B074QMC1Q2', 'Aashiqui: Super Jhankar Beat', 'Super Cassettes Industries Private Limited'),
    ('B075G8DSJG', 'Aashiqui', 'Bhushan Dua'),
    ('B075GHBKH8', 'Aashiqui', 'Super Cassettes Industries Private Limited'),
    ('B0HFDV6Q2Q', 'Aashiqui Ke Liye - Super Hindi Romantic Songs 90s', 'Other'),
    ('B075GK97LK', 'Aashiqui (Oriya)', 'Bhushan Dua'),
]
fixture = ''.join(f'''<div data-testid="SearchResultsWidget_Item">
<div aria-hidden="true"><a href="/albums/{id}" aria-label="Navigate to {escape(title)}">artwork</a></div>
<div data-testid="Box,ItemMetadata,SearchResultsWidget_Item"><a href="/albums/{id}" aria-label="{escape(title)}">{escape(title)}</a></div>
<a href="/artists/B07CTKG43S">{escape(credit)}</a></div>''' for id,title,credit in entries)
if len(sys.argv) > 1:
    fixture = Path(sys.argv[1]).read_text()

def install(page, address, content):
    # Use the real DOM and visibility APIs without requiring network navigation.
    page.set_content('<!doctype html><meta charset=utf-8><main>'+content+'</main>', wait_until='domcontentloaded')
    page.evaluate("""({source,address})=>{
      const location = new URL(address);
      const performance = {getEntriesByType:()=>[{name:address}]};
      window.testAlbumPage = new Function('location','performance',source+'\\nreturn albumPage;')(location,performance);
    }""", {'source':source, 'address':address})

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1280,'height':800})
    page.route('**/*', lambda route: route.abort())
    install(page, origin+'/search/Aashiqui%201990?type=album', '<h1>Search results for Aashiqui 1990</h1><div data-testid="SearchResultsWidget_Albums">'+fixture+'</div>')
    batch = page.evaluate("testAlbumPage.search('Aashiqui 1990',{query:'Aashiqui 1990'},()=>{})")
    expected = [origin+'/albums/'+i for i,_,_ in entries[:4]]
    assert [item['url'] for item in batch['items']] == expected, batch
    assert 'Super Cassettes' in batch['items'][0]['metadata'], batch['items'][0]
    for item in batch['items']:
        title = dict((i,t) for i,t,_ in entries)[item['url'].split('/')[-1]]
        install(page, item['url'], f'<h1>{escape(title)}</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">1990</div>')
        data = page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Aashiqui 1990"},()=>{})',item)
        assert data.get('coversQuery') and data['years']==[1990], data
    wrong = {'url':origin+'/albums/B000000005','actualTitle':'Aashiqui','years':[]}
    install(page, wrong['url'], '<h1>Aashiqui</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">2013</div>')
    data = page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Aashiqui 1990"},()=>{})',wrong)
    assert not data.get('coversQuery') and not data.get('exact'), data
    browser.close()
print('PASS: search DOM, four candidate editions, detail verification, wrong-year exclusion')

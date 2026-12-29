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
    # Synthetic Abbey Road results: the user's actual result HTML was not supplied.
    variants = [('B000000001','Abbey Road (Remastered 2009)'),
                ('B000000002','Abbey Road (2019 Mix)'),
                ('B000000003','Abbey Road (Super Deluxe Edition)'),
                ('B000000004','Abbey Road 2'),
                ('B000000005','Abbey Road (Tribute)')]
    cards = ''.join(f'<div data-testid="SearchResultsWidget_Item"><a href="/albums/{i}">{escape(t)}</a><a href="/artists/B000000000">The Beatles</a></div>' for i,t in variants)
    install(page, origin+'/search/Abbey%20Road?type=album', '<h1>Search results for Abbey Road</h1><div data-testid="SearchResultsWidget_Albums">'+cards+'</div>')
    batch = page.evaluate("testAlbumPage.search('Abbey Road',{query:'Abbey Road, 1969'},()=>{})")
    assert batch['observedCount']==5, batch
    assert [i['url'].split('/')[-1] for i in batch['items']]==[i for i,_ in variants[:3]], batch
    item = batch['items'][0]
    install(page, item['url'], '<h1>Abbey Road (Remastered 2009)</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">September 9, 2009</div><div>Originally released September 26, 1969</div>')
    data = page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Abbey Road, 1969"},()=>{})',item)
    assert data.get('coversQuery') and data['years']==[2009] and data['originalYears']==[1969], data
    item = batch['items'][1]
    install(page, item['url'], '<h1>Abbey Road (2019 Mix)</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">2019</div>')
    data = page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Abbey Road, 1969"},()=>{})',item)
    assert data.get('partial') and not data.get('coversQuery'), data
    item = batch['items'][2]
    install(page, item['url'], '<h1>Abbey Road (Super Deluxe Edition)</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">1969</div>')
    data = page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Abbey Road, 1969"},()=>{})',item)
    assert data.get('coversQuery'), data
    # Synthetic White Album and strict title/year search cases. No live Amazon
    # session or Beatles search HTML was supplied with the incident report.
    white = 'The Beatles (The White Album), 1968'
    variants = [('B000000001','The Beatles'), ('B000000002','The Beatles (White Album)'),
                ('B000000003','The White Album'), ('B000000004','The Beatles (White Album / Super Deluxe)'),
                ('B000000005','1968'), ('B000000006','The Beatles 1967–1970'),
                ('B000000007','White Album Tribute'), ('B000000008','The Beatles (White Album / Live)')]
    cards = ''.join(f'<div data-testid="SearchResultsWidget_Item"><a data-testid="ItemMetadata_PrimaryText" href="/albums/{i}">{escape(t)}</a><a href="/artists/B000000000">The Beatles</a></div>' for i,t in variants)
    install(page, origin+'/search/The%20Beatles%20(The%20White%20Album),%201968?type=album', '<h1>Search results for '+escape(white)+'</h1><div data-testid="SearchResultsWidget_Albums">'+cards+'</div>')
    batch = page.evaluate('(q)=>testAlbumPage.search(q,{query:q},()=>{})',white)
    assert batch['observedCount']==8, batch
    assert [i['url'].split('/')[-1] for i in batch['items']]==[i for i,_ in variants[:4]],batch
    for item in batch['items']:
        install(page,item['url'],'<h1>'+escape(item['actualTitle'])+'</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">1968</div>')
        data=page.evaluate('({item,q})=>testAlbumPage.detail(item,{query:q},()=>{})',{'item':item,'q':white})
        assert data.get('coversQuery'), data
    item = batch['items'][3]
    install(page,item['url'],'<h1>The Beatles (White Album / Super Deluxe)</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">2018</div><div>Originally released November 22, 1968</div>')
    data=page.evaluate('({item,q})=>testAlbumPage.detail(item,{query:q},()=>{})',{'item':item,'q':white})
    assert data.get('coversQuery') and data['years']==[2018] and data['originalYears']==[1968],data
    # The previous log shortlisted 1975, [H], and B R E A T H for Horses.
    variants = [('B000000001','1975'), ('B000000002','[H]'), ('B000000003','B R E A T H'),
                ('B000000004','Hungry Horse (Live, Bremen, 1975)'), ('B000000005','Horses')]
    cards = ''.join(f'<div data-testid="SearchResultsWidget_Item"><a data-testid="ItemMetadata_PrimaryText" href="/albums/{i}">{escape(t)}</a><a href="/artists/B000000000">Horses</a></div>' for i,t in variants)
    install(page,origin+'/search/Horses?type=album','<h1>Search results for Horses</h1><div data-testid="SearchResultsWidget_Albums">'+cards+'</div>')
    batch=page.evaluate("testAlbumPage.search('Horses',{query:'Horses, 1975'},()=>{})")
    assert batch['observedCount']==5 and [i['url'].split('/')[-1] for i in batch['items']]==['B000000005'],batch
    item=batch['items'][0]
    install(page,item['url'],'<h1>Horses</h1><div>Patti Smith</div><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">1975</div>')
    data=page.evaluate('(item)=>testAlbumPage.detail(item,{query:"Horses, Patti Smith, 1975"},()=>{})',item)
    assert data.get('coversQuery'),data
    # A wrong year cannot become a verified match simply due to an alias.
    install(page,item['url'],'<h1>The Beatles</h1><div data-testid="PageHeaderMetadata_TertiaryBox_ReleaseDate">2024</div>')
    data=page.evaluate('({item,q})=>testAlbumPage.detail(item,{query:q},()=>{})',{'item':item,'q':white})
    assert not data.get('coversQuery') and not data.get('exact'),data
    browser.close()
print('PASS: Aashiqui DOM regression, Abbey Road candidate discovery, original release date, conflicting edition date, unrelated titles, White Album aliases, and strict comma/year title matching')

"""Native creation regression tests; no network or real playlist writes."""
from pathlib import Path
import sys, os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
form=(Path(sys.argv[1])/'Pasted text (4).txt').read_text() if len(sys.argv)>1 else '''<ytmusic-playlist-form><div id="title-input"><input></div><textarea></textarea><div role="button" aria-label="Privacy, Public">Privacy</div><div role="listbox" aria-label="Privacy"><div role="option" aria-label="Public, Anyone can search for and view">Public</div><div role="option" aria-label="Unlisted, Anyone with the link can view">Unlisted</div><div role="option" aria-label="Private, Only you can view">Private</div></div><button aria-label="Create">Create</button></ytmusic-playlist-form>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.route('**/*',lambda r:r.abort())
    page.set_content('<style>ytmusic-guide-entry-renderer,ytmusic-playlist-form,ytmusic-dropdown-item-renderer{display:block}</style><ytmusic-guide-section-renderer></ytmusic-guide-section-renderer><a class="image-wrapper" title="New playlist" href="#">+</a><div id="forms"></div>')
    page.evaluate((root/'src/providers/youtube-actions.js').read_text())
    page.evaluate('''form=>{window.clicks=[];window.showResult=true;window.badPrivacy=false;window.initialPrivacy="Public";document.querySelector('.image-wrapper').onclick=()=>{const area=document.querySelector('#forms');area.innerHTML=form;const f=area.querySelector('ytmusic-playlist-form'),trigger=f.querySelector('[aria-label^="Privacy,"]');trigger.setAttribute('aria-label','Privacy, '+initialPrivacy);trigger.onclick=()=>{const d=f.querySelector('tp-yt-iron-dropdown');if(d)d.style.display='block';};for(const opt of f.querySelectorAll('[role=option]'))opt.onclick=()=>{if(!badPrivacy)trigger.setAttribute('aria-label','Privacy, '+opt.getAttribute('aria-label').split(',')[0]);};f.querySelector('button[aria-label="Create"]').onclick=()=>{const title=f.querySelector('#title-input input').value;clicks.push({title,privacy:trigger.getAttribute('aria-label'),description:f.querySelector('textarea').value});if(showResult){const entry=document.createElement('ytmusic-guide-entry-renderer');const t=document.createElement('span');t.className='title';t.textContent=title;entry.append(t);document.querySelector('ytmusic-guide-section-renderer').append(entry);}area.replaceChildren();};};}''',form)
    page.evaluate("""() => {
        window.submit=(name,description,privacy)=>CueProviderActions.get("youtube").createPlaylist({
           name,description,privacy,doc:document,check:()=>{},tile:document.querySelector('.image-wrapper'),
           async afterCreate(form){
             if(form.isConnected || !showResult) throw Error('No playlist was observed.');
             return {status:'observed'};
           }
        });
    }""")
    for privacy in ['private','unlisted','public']:
        page.evaluate('(v)=>window.initialPrivacy=v', 'Private' if privacy=='public' else 'Public')
        result=page.evaluate('([name,privacy])=>window.submit(name,"Description",privacy)',[f'Test {privacy}',privacy])
        assert result['status']=='observed',result
        assert page.evaluate('clicks.at(-1)')=={'title':f'Test {privacy}','privacy':'Privacy, '+privacy.title(),'description':'Description'}
        print('PASS',privacy,'submitted once with requested fields',flush=True)
    for title,privacy in [('Test public','public'),('Invalid','bad')]:
        result=page.evaluate('([name,privacy])=>window.submit(name,"",privacy).catch(e=>e.message)',[title,privacy])
        assert isinstance(result,str) and page.evaluate('clicks.length')==3
        print('PASS rejects',title,flush=True)
    page.evaluate('window.showResult=false')
    result=page.evaluate('window.submit("Uncertain","","public").catch(e=>e.message)')
    assert 'Create was clicked once' in result and page.evaluate('clicks.length')==4
    result=page.evaluate('window.submit("Uncertain","","public").catch(e=>e.message)')
    assert 'unverified' in result and page.evaluate('clicks.length')==4
    print('PASS uncertain creation not repeated',flush=True)
    page.evaluate('window.badPrivacy=true;window.initialPrivacy="Private"')
    result=page.evaluate('window.submit("Privacy blocked","","public").catch(e=>e.message)')
    assert isinstance(result,str) and page.evaluate('clicks.length')==4
    print('PASS privacy mismatch blocks Create',flush=True)
    browser.close()

/* Native YouTube Music action adapter. All account writes require an explicit user action. */
(() => {
  'use strict';
  if(globalThis.CueProviderActions?.has('youtube'))return;
  const clean=v=>String(v??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
  const visible=e=>!!e?.isConnected&&!!e.getClientRects().length&&!e.closest('[hidden],[inert]')&&getComputedStyle(e).visibility!=='hidden'&&!e.disabled&&e.getAttribute('aria-disabled')!=='true';
  const all=(r,s)=>[...r.querySelectorAll(s)].filter(visible);
  const unique=(r,s,description)=>{const a=all(r,s);if(a.length!==1)throw Error(`Expected one ${description}; found ${a.length}. No further action taken.`);return a[0];};
  const wait=async(fn,ms=6500)=>{const until=performance.now()+ms;while(performance.now()<until){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,100));}throw Error('The expected native control did not appear. Inspect the player and retry manually.');};
  const setInput=(input,value)=>{const proto=input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true,composed:true}));input.dispatchEvent(new Event('change',{bubbles:true,composed:true}));};
  const adapter=()=>globalThis.CueProviders.get('music.youtube.com');
  let busy=false;
  async function exclusive(fn){if(busy)throw Error('A native action is already in progress.');busy=true;try{return await fn();}finally{busy=false;}}
  async function openSave(record){return exclusive(async()=>{
    const matches=adapter().snapshot(document).filter(x=>x.record.type===record.type&&(record.type==='album'?x.record.albumId===record.albumId:x.record.trackId===record.trackId));
    const entry=matches.find(x=>visible(x.element));if(!entry)throw Error('The selected result is no longer on this page. Search again.');
    const row=entry.element, direct=all(row,'button[aria-label="Save to playlist" i]');
    if(direct.length===1){direct[0].click();return 'Save dialog requested. Choose the intended playlist in YouTube Music.';}
    if(all(document,'ytmusic-menu-popup-renderer [role="menuitem"]').length)throw Error('Close the existing native menu before retrying.');
    const menu=unique(row,'ytmusic-menu-renderer button[aria-label="Action menu" i]','action menu');menu.click();
    const save=await wait(()=>{const found=all(document,'ytmusic-menu-popup-renderer [role="menuitem"][aria-label="Save to playlist" i],ytmusic-menu-navigation-item-renderer[role="menuitem"][aria-label="Save to playlist" i]');if(found.length>1)throw Error('Multiple Save to playlist controls are open.');return found[0];});
    save.click();return 'Save dialog requested. Choose the intended playlist in YouTube Music.';
  });}
  const privacyValues=Object.freeze({private:'Private',unlisted:'Unlisted',public:'Public'});
  const nameKey=name=>clean(name).toLowerCase();
  const guideTitles=()=>all(document,'ytmusic-guide-entry-renderer .title');
  const matchingGuides=name=>guideTitles().filter(e=>nameKey(e.textContent)===nameKey(name));
  const pendingKey='provider.youtube.createPending.v1';
  // Keep uncertain writes across page navigation. Never automatically resubmit.
  const pending=new Set();
  function pendingNames(){
    if(typeof cueSession!=='undefined'&&cueSession){
      const raw=cueSession.getItem(pendingKey);
      if(raw){const values=JSON.parse(raw);if(!Array.isArray(values))throw Error('Invalid creation checkpoint. Review existing playlists before retrying.');for(const value of values)pending.add(value);}
    }
    return pending;
  }
  async function savePending(){if(typeof cueSession!=='undefined'&&cueSession){cueSession.setItem(pendingKey,JSON.stringify([...pending]));await cueStorage.flush();}}
  const formSelector='ytmusic-playlist-form';
  const privacyTrigger='[role="button"][aria-label^="Privacy,"]';
  function readPrivacy(form){return clean(unique(form,privacyTrigger,'privacy selector').getAttribute('aria-label')).split(',').slice(1).join(',').trim().toLowerCase();}
  async function prepareForm(name,description,privacy){
    name=clean(name);if(!name||name.length>150)throw Error('Playlist title must contain 1–150 characters.');
    if(typeof description!=='string'||description.length>5000)throw Error('Description must contain at most 5000 characters.');
    if(!Object.hasOwn(privacyValues,privacy))throw Error('Choose Private, Unlisted or Public.');
    if(all(document,formSelector).length)throw Error('Close the existing playlist form before creating another.');
    if(matchingGuides(name).length)throw Error('A playlist with this title is visible. Select the existing playlist instead.');
    if(pendingNames().has(nameKey(name)))throw Error('A previous Create attempt for this title is unverified. Check your library before making another playlist.');
    unique(document,'ytmusic-guide-section-renderer button[aria-label="New playlist" i]','New playlist button').click();
    const form=await wait(()=>{const forms=all(document,formSelector);if(forms.length>1)throw Error('Multiple playlist forms are open.');return forms[0];});
    const title=unique(form,'#title-input input','playlist title field');setInput(title,name);
    const desc=all(form,'textarea');if(description&&desc.length!==1)throw Error('Description field not recognized; complete the native form manually.');if(desc.length===1)setInput(desc[0],description);
    const trigger=unique(form,privacyTrigger,'privacy selector');
    if(readPrivacy(form)!==privacy){
      trigger.click();
      const choice=await wait(()=>{const found=all(document,'ytmusic-dropdown-item-renderer[role="option"], [role="listbox"][aria-label="Privacy"] [role="option"], ytmusic-playlist-form [role="option"]').filter(e=>clean(e.getAttribute('aria-label')).split(',')[0].toLowerCase()===privacy);if(found.length>1)throw Error('Multiple matching privacy options are open.');return found[0];});
      choice.click();
      await wait(()=>readPrivacy(form)===privacy);
    }
    return {form,title,name,description,desc,privacy};
  }
  async function preparePlaylist(name,description='',privacy='private'){return exclusive(async()=>{
    await prepareForm(name,description,privacy);
    return 'Playlist form prepared. Review privacy, title and description, then click Create in YouTube Music.';
  });}
  async function createPlaylist(name,description='',privacy='private'){return exclusive(async()=>{
    const f=await prepareForm(name,description,privacy);
    const button=await wait(()=>{const controls=all(f.form,'button[aria-label="Create" i]');if(controls.length>1)throw Error('Multiple Create buttons found.');return controls[0];});
    // Persist before the irreversible click; re-check the native form after the async write.
    pending.add(nameKey(f.name));await savePending();
    if(!visible(f.form)||!visible(button)||f.title.value!==f.name||readPrivacy(f.form)!==f.privacy||(f.desc.length===1&&f.desc[0].value!==f.description)||matchingGuides(f.name).length){pending.delete(nameKey(f.name));await savePending();throw Error('Playlist form changed before submission. Nothing was submitted.');}
    button.click();
    try{
      await wait(()=>!visible(f.form)&&matchingGuides(f.name).length===1,10000);
    }catch{
      return {status:'submitted-unverified',message:'Create was clicked once, but creation could not be verified. Check the native form and your library before retrying. No automatic retry was made.'};
    }
    pending.delete(nameKey(f.name));await savePending();
    return {status:'observed',message:`Playlist “${f.name}” appeared in the sidebar after Create. Requested visibility: ${privacyValues[f.privacy]}. Verify its privacy on the playlist page.`};
  });}
  async function filterAlbums(){const chip=all(document,'ytmusic-chip-cloud-chip-renderer a[title="Show album results"]');if(chip.length===1&&chip[0].getAttribute('aria-selected')!=='true'){chip[0].click();return true;}return false;}
  globalThis.CueProviderActions=globalThis.CueProviderActions||new Map();globalThis.CueProviderActions.set('youtube',Object.freeze({openSave,preparePlaylist,createPlaylist,filterAlbums}));
})();

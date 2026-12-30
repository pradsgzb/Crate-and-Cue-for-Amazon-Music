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
  async function preparePlaylist(name,description=''){return exclusive(async()=>{
    name=clean(name);if(!name||name.length>150)throw Error('Playlist title must contain 1–150 characters.');
    if(description.length>5000)throw Error('Description must contain at most 5000 characters.');
    if(all(document,'ytmusic-playlist-form').length)throw Error('Close the existing playlist form before creating another.');
    const existing=all(document,'ytmusic-guide-entry-renderer .title').filter(e=>clean(e.textContent).toLowerCase()===name.toLowerCase());if(existing.length)throw Error('A playlist with this title is visible. Select the existing playlist instead.');
    unique(document,'ytmusic-guide-section-renderer button[aria-label="New playlist" i]','New playlist button').click();
    const form=await wait(()=>all(document,'ytmusic-playlist-form').length===1?all(document,'ytmusic-playlist-form')[0]:null);
    const title=unique(form,'#title-input input','playlist title field');setInput(title,name);
    const desc=all(form,'textarea');if(description&&desc.length!==1)throw Error('Description field not recognized; complete the native form manually.');if(desc.length===1)setInput(desc[0],description);
    // The captured UI defaults to Public. Never submit or silently accept that default.
    const trigger=all(form,'[role="button"][aria-label^="Privacy,"]');if(trigger.length===1&&!/private/i.test(trigger[0].getAttribute('aria-label'))){trigger[0].click();const choice=await wait(()=>all(form,'[role="option"][aria-label^="Private,"]')[0]);choice.click();await wait(()=>/private/i.test(form.querySelector('[role="button"][aria-label^="Privacy,"]')?.getAttribute('aria-label')||''));}
    return 'Playlist form prepared. Review privacy, title and description, then click Create in YouTube Music.';
  });}
  async function filterAlbums(){const chip=all(document,'ytmusic-chip-cloud-chip-renderer a[title="Show album results"]');if(chip.length===1&&chip[0].getAttribute('aria-selected')!=='true'){chip[0].click();return true;}return false;}
  globalThis.CueProviderActions=globalThis.CueProviderActions||new Map();globalThis.CueProviderActions.set('youtube',Object.freeze({openSave,preparePlaylist,filterAlbums}));
})();

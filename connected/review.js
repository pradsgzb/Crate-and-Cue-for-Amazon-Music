'use strict';
(async () => {
  const el=id=>document.getElementById(id);
  const key='cue.review.'+location.hash.slice(1);
  const review=(await chrome.storage.session.get(key))[key];
  await chrome.storage.session.remove(key);
  history.replaceState(null,'',location.pathname);
  if (!review || review.expires<Date.now()) {el('status').textContent='This one-time review expired. Open the queue to start again.';return;}
  const yt=review.provider==='youtube', service=yt?'YouTube':'Spotify';
  el('title').textContent=review.name;
  el('status').textContent='Create a new private '+service+' playlist with '+review.links.length+' tracks in this order.';
  el('warning').textContent=yt?'Check your Chrome account. Only music content may appear in YouTube Music. YouTube requests permission to manage your account. This tool only creates this playlist and adds the videos below.':'Confirm the account in the Spotify sign-in window. This tool requests private playlist editing access.';
  el(yt?'google':'sp').hidden=false;
  for (const link of review.links) {
    const item=document.createElement('li'), a=document.createElement('a');
    a.href=link;a.target='_blank';a.rel='noreferrer';a.textContent=link;item.append(a);el('tracks').append(item);
  }
  const auth=el('auth'), submit=el('create'), stop=el('cancel');
  auth.hidden=false; auth.textContent='Connect '+service;
  let token;
  auth.onclick=async()=>{
    auth.disabled=true;
    try {
      token=await cueAPI.connect(review.provider);
      auth.hidden=true;submit.hidden=false;
      el('status').textContent='Connected. Confirm to create a new private playlist. No changes have been made yet.';
    } catch(e) {el('status').textContent=e.message;auth.disabled=false;}
  };
  submit.onclick=async()=>{
    if (submit.disabled) return;
    submit.disabled=true;stop.hidden=false;
    const controller=new AbortController();
    stop.onclick=()=>controller.abort();
    el('status').textContent='Creating playlist…';
    try {
      await cueAPI.create(review,token,(url,n)=>{
        el('result').href=url;el('result').hidden=false;
        el('progress').textContent=n+' of '+review.links.length+' accepted by '+service+'.';
      },controller.signal);
      el('status').textContent='Finished. Open the playlist to check it.';
    } catch(e) {el('status').textContent=e.message+' Check your library before trying again. A partial playlist may exist.';}
    finally {
      stop.hidden=true;
      if (yt && token) await chrome.identity.removeCachedAuthToken({token}).catch(()=>{});
      token=null;
    }
  };
})().catch(()=>{document.getElementById('status').textContent='Review unavailable. Start again from the player.';});

'use strict';

// Included only in a publisher-configured OAuth build. Never give tokens to a player.
const cueConnect = {
  async stage({name, links},sender) {
    const source = cueSources.detect(sender.url);
    if (!['spotify','youtube'].includes(source?.id) || !cueConfig[source.id]) throw Error('Connection unavailable.');
    if (typeof name !== 'string' || !name.trim() || name.length>100) throw Error('Use a playlist name up to 100 characters.');
    if (!Array.isArray(links) || !links.length || links.some(l=>!l || cueSources.result(l,sender.url,'track')!==l))
      throw Error('Save a valid track link for every song first.');
    const id = crypto.randomUUID(), key='cue.review.'+id;
    const reviews = await chrome.storage.session.get(null);
    const old = Object.keys(reviews).filter(k=>k.startsWith('cue.review.') && reviews[k].expires<Date.now());
    if (old.length) await chrome.storage.session.remove(old);
    await chrome.storage.session.set({[key]:{name:name.trim(),provider:source.id,links:[...new Set(links)],expires:Date.now()+600000}});
    await chrome.tabs.create({url:chrome.runtime.getURL('connected/review.html#'+id)});
    return true;
  }
};

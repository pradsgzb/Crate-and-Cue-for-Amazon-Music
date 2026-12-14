'use strict';

// The service worker owns session data. The sender determines the site and tab.
const cueWorker = (() => {
  const area = session => session ? chrome.storage.session : chrome.storage.local;
  const prefix = (origin, tab, session) => 'cue.' + (session ? tab : 'local') + '.' + origin;
  async function handle(msg, tab, origin) {
    const key = session => prefix(origin, tab, session);
    if (msg.op === 'load') {
      const read = async session => (await area(session).get(key(session)))[key(session)] || {};
      return Promise.all([read(false), read(true)]);
    }
    if (msg.op === 'store') {
      const session = msg.session === true, id = key(session);
      const values = (await area(session).get(id))[id] || {};
      for (const [k,v] of Object.entries(msg.values)) {
        if (k === '__proto__') continue;
        if (v === null) delete values[k];
        else if (typeof v === 'string') values[k] = v;
      }
      await area(session).set({[id]: values});
      return true;
    }
    if (msg.op === 'clear') {
      if (await activePlaylist(origin) || (await area(true).get(ownerKey(origin)))[ownerKey(origin)] != null)
        throw Error('Pause collection or finish your import first.');
      const keys = Object.keys(await area(false).get(null)).filter(k =>
        k === storageKey(origin) || k === key(false) || k.startsWith('collector.history.1.' + origin + '.'));
      if (keys.length) await area(false).remove(keys);
      await area(true).remove(key(true));
      return true;
    }
    throw Error('Unknown workspace operation.');
  }
  async function cleanup(tab) {
    const keys = [...cueSources.definitions.flatMap(s => s.origins)].map(o => prefix(o,tab,true));
    await area(true).remove(keys);
  }
  return {handle, cleanup};
})();

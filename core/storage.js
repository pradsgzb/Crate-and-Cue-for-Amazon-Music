'use strict';

let cuePrefs, cueSession;
const cueStorage = (() => {
  async function rpc(op, params = {}) {
    const answer = await chrome.runtime.sendMessage({channel:'workspace', op, ...params});
    if (!answer || answer.error) throw Error(answer?.error || 'Reload the player to reconnect.');
    return answer.value;
  }
  const writes = new Set();
  let failure = null;
  function mirror(values, session) {
    const entries = new Map(Object.entries(values));
    function update(key, value) {
      if (value === null) entries.delete(key);
      else if (entries.get(key) === value) return;
      else entries.set(key, value);
      const task = rpc('store', {session, values:{[key]:value}}).catch(error => {
        failure = error;
        window.dispatchEvent(new Event('cue-storage-error'));
      }).finally(() => writes.delete(task));
      writes.add(task);
    }
    return {getItem: k => entries.get(k) ?? null, setItem: (k,v) => update(k,String(v)), removeItem: k => update(k,null)};
  }
  async function flush() {
    while (writes.size) await Promise.all([...writes]);
    if (failure) { const error = failure; failure = null; throw error; }
  }
  async function load() {
    const [local, session] = await rpc('load');
    cuePrefs = mirror(local, false);
    cueSession = mirror(session, true);
  }
  return {load, flush, clear: async () => {await flush(); await rpc('clear');}};
})();

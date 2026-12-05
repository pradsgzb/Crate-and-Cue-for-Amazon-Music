'use strict';

const markets = ['https://music.amazon.in', 'https://music.amazon.com'];
const storageKey = origin => 'collector.4.' + origin;
const ownerKey = origin => 'owner.' + origin;
let operations = Promise.resolve();

function inOrder(fn) {
  const result = operations.then(fn);
  operations = result.catch(() => {});
  return result;
}

const playlistKey = origin => 'playlist.owner.' + origin;

async function activePlaylist(origin) {
  const key = playlistKey(origin);
  const owner = (await chrome.storage.session.get(key))[key];
  if (!owner) return null;
  // A worker can sleep during a long import. Check the actual initiating document
  // before using or discarding its saved lease after a reload or closed tab.
  try {
    const reply = await chrome.tabs.sendMessage(owner.tabId, {op: 'playlistAlive', token: owner.token}, {documentId: owner.documentId});
    if (reply?.alive) return owner;
  } catch { /* The initiating document no longer exists. */ }
  await chrome.storage.session.remove(key);
  return null;
}

async function handlePlaylist(msg, sender, origin) {
  const key = playlistKey(origin);
  if (msg.op === 'release') {
    const owner = (await chrome.storage.session.get(key))[key];
    if (owner?.token === msg.token && owner.documentId === sender.documentId && owner.tabId === sender.tab.id)
      await chrome.storage.session.remove(key);
    return {};
  }
  if (msg.op !== 'claim' || !sender.documentId || typeof msg.token !== 'string') throw Error('Invalid playlist operation.');
  const albumOwner = (await chrome.storage.session.get(ownerKey(origin)))[ownerKey(origin)];
  if (albumOwner != null) throw Error('Pause the album collection on this marketplace before importing a playlist.');
  if (await activePlaylist(origin)) throw Error('A playlist import is already running on this marketplace.');
  await chrome.storage.session.set({[key]: {tabId: sender.tab.id, documentId: sender.documentId, token: msg.token}});
  return {};
}

async function handle(msg, tabId, origin) {
  const key = storageKey(origin);
  const ownerName = ownerKey(origin);
  const owner = (await chrome.storage.session.get(ownerName))[ownerName];
  const saved = (await chrome.storage.local.get(key))[key] || null;
  const state = job => ({job, owner: owner === tabId ? 'here' : owner == null ? 'none' : 'other'});
  if (msg.op === 'get') return state(saved);
  if (owner != null && owner !== tabId) throw Error('A collection is active in another tab for this marketplace.');
  if ((saved?.id ?? null) !== msg.id || (saved?.revision ?? 0) !== msg.revision)
    throw Error('The saved run changed. Reopen the panel to load its latest progress.');

  if (['start', 'resume', 'retryErrors'].includes(msg.op)) {
    if (await activePlaylist(origin)) throw Error('Wait for the playlist import to finish on this marketplace.');
    if (msg.op === 'resume' && (!saved || saved.position >= saved.rows.length)) throw Error('No unfinished run to resume.');
    const job = msg.op === 'start' ? {
      id: crypto.randomUUID(), position: 0, rows: msg.rows.map(({title, year}) => ({title, year, status: 'pending'})),
      cache: {}, logs: [], revision: 0
    } : saved;
    let message = msg.op === 'start' ? 'Started ' + job.rows.length + ' albums.' : 'Resumed the saved run.';
    if (msg.op === 'retryErrors') {
      if (!job || owner != null || job.position < job.rows.length || job.active)
        throw Error('Finish the saved run before retrying its errors.');
      const first = job.rows.findIndex(row => row.status === 'error');
      if (first === -1) throw Error('This run has no errors to retry.');
      const errors = job.rows.filter(row => row.status === 'error');
      job.rows = job.rows.map(row => row.status === 'error'
        ? {title: row.title, year: row.year, status: 'pending'} : row);
      job.position = first;
      job.cache = {};
      message = 'Retrying ' + errors.length + ' failed album' + (errors.length === 1 ? '.' : 's.');
    }
    job.active = true;
    job.revision++;
    job.logs.push(new Date().toLocaleTimeString() + '  ' + message);
    await chrome.storage.local.set({[key]: job});
    await chrome.storage.session.set({[ownerName]: tabId});
    return {job, owner: 'here'};
  }
  if (msg.op !== 'save' || owner !== tabId || !saved?.active) throw Error('This tab no longer owns the active run.');
  const job = msg.job;
  job.revision = saved.revision + 1;
  await chrome.storage.local.set({[key]: job});
  if (!job.active) await chrome.storage.session.remove(ownerName);
  return {revision: job.revision};
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.tab?.id == null || !sender.url || sender.frameId !== 0 || !['collector', 'playlist'].includes(msg?.channel)) return;
  const origin = new URL(sender.url).origin;
  if (!markets.includes(origin)) return;
  inOrder(() => msg.channel === 'playlist' ? handlePlaylist(msg, sender, origin) : handle(msg, sender.tab.id, origin)).then(
    value => reply({value}), err => reply({error: err.message})
  );
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  inOrder(async () => {
    const stored = await chrome.storage.session.get(markets.flatMap(origin => [ownerKey(origin), playlistKey(origin)]));
    const keys = Object.keys(stored).filter(k => stored[k] === tabId || stored[k]?.tabId === tabId);
    if (keys.length) await chrome.storage.session.remove(keys);
  });
});

chrome.action.onClicked.addListener(async tab => {
  if (tab.id == null) return;
  if (markets.some(m => tab.url?.startsWith(m + '/'))) {
    try {
      await chrome.tabs.sendMessage(tab.id, {op: 'showPanel'}, {frameId: 0});
      await chrome.action.setBadgeText({tabId: tab.id, text: ''});
      return;
    } catch {
      await chrome.action.setTitle({tabId: tab.id, title: 'Refresh this Amazon Music tab once, then click the extension icon.'});
    }
  } else {
    await chrome.action.setTitle({tabId: tab.id, title: 'Open music.amazon.in or music.amazon.com, then click here.'});
  }
  await chrome.action.setBadgeText({tabId: tab.id, text: '!'});
});

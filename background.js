'use strict';
importScripts('features/albums/records.js');
importScripts('core/config.js');
importScripts('providers/registry.js');
importScripts('providers/apple.js');
importScripts('core/worker.js');
importScripts('vendor/xlsx.full.min.js');
importScripts('core/studio-worker.js');

const markets = cueSources.definitions.filter(s =>
  (s.id === 'amazon' && cueConfig.amazonTools) || (s.id === 'youtube' && cueConfig.youtubeTools)
).flatMap(s => s.origins);
const storageKey = origin => 'collector.4.' + origin;
const ownerKey = origin => 'owner.' + origin;
const historyKey = (origin, row) => 'collector.history.1.' + origin + '.' + albumRecords.key(row);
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
  if (msg.op === 'focusSearch') {
    const owner = (await chrome.storage.session.get(key))[key];
    if (cueSources.detect(origin)?.id !== 'amazon' || !owner || owner.token !== msg.token ||
        owner.documentId !== sender.documentId || owner.tabId !== sender.tab.id) return {};
    // Only switch back from the helper opened by this run, never another user's tab.
    const [active] = await chrome.tabs.query({windowId: sender.tab.windowId, active: true});
    if (active?.openerTabId === owner.tabId) await chrome.tabs.update(owner.tabId, {active: true});
    return {};
  }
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

function archiveResults(origin, rows) {
  const entries = {};
  for (const row of rows) {
    if (!albumRecords.label(row) || !(albumRecords.failed(row) || albumRecords.matchedUrls(row).length)) continue;
    const result = {status: row.status};
    const urls = albumRecords.matchedUrls(row);
    if (urls.length) { result.url = urls[0]; result.urls = urls; }
    if (row.detail) result.detail = row.detail;
    if (row.status === 'review' && row.candidates?.length) result.candidates = row.candidates;
    entries[historyKey(origin, row)] = result;
  }
  return entries;
}

async function newAlbumRun(msg, origin, archived) {
  const history = msg.skipProcessed === true
    ? {...await chrome.storage.local.get(msg.rows.map(row => historyKey(origin, row))), ...archived}
    : {};
  const rows = msg.rows.map(row => {
    const previous = history[historyKey(origin, row)];
    const input = albumRecords.input(row);
    return previous ? {...input, ...previous, reused: true} : {...input, status: 'pending'};
  });
  const reused = rows.filter(row => row.reused).length;
  const message = 'Started ' + rows.length + (rows.length === 1 ? ' album.' : ' albums.') + (msg.skipProcessed === true
    ? ' Reused ' + reused + ' previous results. Queued ' + (rows.length - reused) + ' searches.' : '');
  const logs = [new Date().toLocaleTimeString() + '  ' + message];
  for (const row of rows.filter(row => row.reused)) {
    logs.push('Reused ' + albumRecords.label(row) + ' — ' + row.status + (row.url ? ' ' + row.url : ''));
    for (const url of albumRecords.matchedUrls(row).slice(1)) logs.push('  Matched URL ' + url);
    for (const c of row.candidates || []) logs.push('  ' + c.actualTitle + ' · ' + (c.years?.join('/') || 'year unavailable') + ' · ' + c.url);
  }
  return {id: crypto.randomUUID(), position: 0, rows, cache: {}, logs, revision: 0};
}

async function handle(msg, tabId, origin) {
  const key = storageKey(origin);
  const ownerName = ownerKey(origin);
  const owner = (await chrome.storage.session.get(ownerName))[ownerName];
  const saved = (await chrome.storage.local.get(key))[key] || null;
  const state = job => ({job, owner: owner === tabId ? 'here' : owner == null ? 'none' : 'other'});
  if (msg.op === 'get') return state(saved);
  if (owner != null && owner !== tabId) throw Error('A collection is active in another tab for this marketplace.');
  if (msg.op === 'clearLog') {
    if (!saved || saved.id !== msg.id || !Number.isSafeInteger(msg.through) || msg.through < 0)
      throw Error('Select the saved run again before clearing its log.');
    const through = Math.max(saved.logOffset || 0, msg.through);
    saved.logs = saved.logs.slice(through - (saved.logOffset || 0));
    saved.logOffset = through;
    await chrome.storage.local.set({[key]: saved});
    return {through};
  }
  if ((saved?.id ?? null) !== msg.id || (saved?.revision ?? 0) !== msg.revision)
    throw Error('The saved run changed. Reopen the panel to load its latest progress.');

  if (['start', 'resume', 'retryErrors', 'retryFailed'].includes(msg.op)) {
    if (await activePlaylist(origin)) throw Error('Wait for the playlist import to finish on this marketplace.');
    if (owner != null && saved?.active && msg.op === 'start') throw Error('A collection is already in progress.');
    if (msg.op === 'resume' && (!saved || saved.position >= saved.rows.length)) throw Error('No unfinished run to resume.');
    // Archive outcomes before a replacement or retry can discard them. Store
    // the archive and new checkpoint together, including pre-upgrade runs.
    const archived = msg.op === 'resume' ? {} : archiveResults(origin, saved?.rows || []);
    const job = msg.op === 'start' ? await newAlbumRun(msg, origin, archived) : saved;
    let message = 'Resumed the saved run.';
    if (msg.op === 'retryErrors' || msg.op === 'retryFailed') {
      if (!job || owner != null || job.position < job.rows.length || job.active)
        throw Error('Finish the saved run before retrying failed albums.');
      const outcome = msg.op === 'retryErrors' ? 'error' : msg.outcome;
      const retry = row => albumRecords.failed(row, outcome);
      const first = job.rows.findIndex(retry);
      if (first === -1) throw Error('There are no failed albums in this selection.');
      const count = job.rows.filter(retry).length;
      job.rows = job.rows.map(row => retry(row)
        ? {...albumRecords.input(row), status: 'pending'} : row);
      job.position = first;
      job.cache = {};
      message = 'Retrying ' + count + ' failed album' + (count === 1 ? '.' : 's.');
    }
    job.active = true;
    job.revision++;
    if (msg.op !== 'start') job.logs.push(new Date().toLocaleTimeString() + '  ' + message);
    await chrome.storage.local.set({...archived, [key]: job});
    await chrome.storage.session.set({[ownerName]: tabId});
    return {job, owner: 'here'};
  }
  if (msg.op !== 'save' || owner !== tabId || !saved?.active) throw Error('This tab no longer owns the active run.');
  const job = msg.job;
  // A checkpoint queued before Clear can arrive afterwards. Keep only entries
  // beyond the cleared prefix without changing the collector's revision/lease.
  if ((saved.logOffset || 0) > (job.logOffset || 0)) {
    job.logs = job.logs.slice(saved.logOffset - (job.logOffset || 0));
    job.logOffset = saved.logOffset;
  }
  job.revision = saved.revision + 1;
  await chrome.storage.local.set({[key]: job});
  if (!job.active) await chrome.storage.session.remove(ownerName);
  return {revision: job.revision};
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.tab?.id == null || !sender.url || sender.frameId !== 0) return;
  const source = cueSources.detect(sender.url);
  if (!source) return;
  const origin = new URL(sender.url).origin;
  if (msg?.channel === 'workspace') {
    const work = msg.op === 'transfer' ? inOrder(() => cueStudioWorker.transfer(msg,sender)) :
      msg.op === 'workbook' ? Promise.resolve().then(() => cueStudioWorker.workbook(msg)) :
      msg.op === 'lookup' ? appleCatalog.lookup(msg, sender) :
      msg.op === 'guide' ? chrome.runtime.openOptionsPage() :
      msg.op === 'connect' && typeof cueConnect !== 'undefined' ? cueConnect.stage(msg, sender) :
      inOrder(() => cueWorker.handle(msg,sender.tab.id,origin));
    work.then(value => reply({value}), err => reply({error:err.message}));
    return true;
  }
  if (!['collector', 'playlist'].includes(msg?.channel)) return;
  if (!markets.includes(origin)) return;
  inOrder(() => msg.channel === 'playlist' ? handlePlaylist(msg, sender, origin) : handle(msg, sender.tab.id, origin)).then(
    value => reply({value}), err => reply({error: err.message})
  );
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  inOrder(async () => {
    await cueWorker.cleanup(tabId);
    const stored = await chrome.storage.session.get(markets.flatMap(origin => [ownerKey(origin), playlistKey(origin)]));
    const keys = Object.keys(stored).filter(k => stored[k] === tabId || stored[k]?.tabId === tabId);
    if (keys.length) await chrome.storage.session.remove(keys);
  });
});

chrome.action.onClicked.addListener(async tab => {
  if (tab.id == null) return;
  if (!cueSources.detect(tab.url)) {
    if (/^https?:\/\//.test(tab.url || '')) {
      try {
        await chrome.scripting.executeScript({target:{tabId:tab.id}, files:['features/studio/discover.js','features/studio/generic.js']});
        return;
      } catch { /* Chrome can restrict page access. Offer the user guide. */ }
    }
    await chrome.runtime.openOptionsPage();
    return;
  }
  try {
    const reply = await chrome.tabs.sendMessage(tab.id, {op:'showPanel'}, {frameId:0});
    if (!reply?.open) throw Error('Panel unavailable');
    await chrome.action.setBadgeText({tabId:tab.id, text:''});
    await chrome.action.setTitle({tabId:tab.id, title:'Open Crate & Cue'});
  } catch {
    await chrome.action.setTitle({tabId:tab.id, title:'Refresh this music tab once, then click the extension again.'});
    await chrome.action.setBadgeText({tabId:tab.id, text:'!'});
  }
});

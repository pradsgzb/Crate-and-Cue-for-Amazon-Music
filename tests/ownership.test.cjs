// Test the service worker without a browser or an Amazon account.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createContext, runInContext} = require('node:vm');
const {webcrypto} = require('node:crypto');
const worker = readFileSync(join(__dirname, '..', 'background.js'), 'utf8');

function storageArea() {
  const saved = new Map();
  return {
    async get(keys) { return Object.fromEntries([].concat(keys).filter(k => saved.has(k)).map(k => [k, structuredClone(saved.get(k))])); },
    async set(obj) { for (const [key, value] of Object.entries(obj)) saved.set(key, structuredClone(value)); },
    async remove(keys) { for (const key of [].concat(keys)) saved.delete(key); }
  };
}

function load() {
  let receive;
  const liveDocuments = new Set(['first', 'second']);
  const chrome = {
    storage: {local: storageArea(), session: storageArea()},
    runtime: {onMessage: {addListener: fn => { receive = fn; }}},
    action: {onClicked: {addListener() {}}},
    tabs: {
      onRemoved: {addListener() {}},
      async sendMessage(_tabId, _msg, {documentId}) { return {alive: liveDocuments.has(documentId)}; }
    }
  };
  const context = createContext({chrome, crypto: webcrypto, URL});
  context.importScripts = path => runInContext(readFileSync(join(__dirname, '..', path), 'utf8'), context);
  runInContext(worker, context);
  return {
    liveDocuments,
    tabs: chrome.tabs,
    send(msg, doc = 'first', host = 'in') {
      return new Promise(resolve => receive(msg, {
        tab: {id: doc === 'first' ? 1 : 2}, documentId: doc, frameId: 0, url: host === 'youtube' ? 'https://music.youtube.com/' : 'https://music.amazon.' + host + '/'
      }, resolve));
    }
  };
}

test('Amazon search can restore only the owner from its own helper', async () => {
  const env = load();
  const focused = [];
  let active = {id: 3, openerTabId: 1};
  env.tabs.query = async () => [active];
  env.tabs.update = async (tab, options) => { if (options.active) focused.push(tab); };
  const claim = {channel: 'playlist', op: 'claim', token: 'run'};
  const focus = {...claim, op: 'focusSearch'};
  await env.send(focus);
  await env.send(claim);
  await env.send({...focus, token: 'stale'});
  await env.send(focus, 'second');
  await env.send(claim, 'first', 'youtube');
  await env.send(focus, 'first', 'youtube');
  assert.deepEqual(focused, []);
  await env.send(focus);
  active = {id: 5, openerTabId: 4};
  await env.send(focus);
  assert.deepEqual(focused, [1]);
});

test('an active import excludes another import and an album run on the same marketplace', async () => {
  const env = load();
  const claim = {channel: 'playlist', op: 'claim', token: 'a'};
  const albums = {channel: 'collector', op: 'start', id: null, revision: 0, rows: [{title:'Example',year:2000}]};
  assert.ok((await env.send(claim)).value);
  assert.match((await env.send({...claim, token: 'b'}, 'second')).error, /already running/);
  await env.send({...claim, op: 'release'}, 'second');
  assert.match((await env.send(albums, 'second')).error, /playlist import/);
  assert.ok((await env.send(albums, 'second', 'com')).value);
  await env.send({...claim, op: 'release'});
  assert.ok((await env.send(albums, 'second')).value);
  assert.match((await env.send(claim)).error, /Pause the album/);
});

test('a closed or replaced playlist document cannot strand the next import', async () => {
  const env = load();
  assert.ok((await env.send({channel: 'playlist', op: 'claim', token: 'a'})).value);
  env.liveDocuments.delete('first');
  assert.ok((await env.send({channel: 'playlist', op: 'claim', token: 'b'}, 'second')).value);
});

test('retry requeues only errors from a finished run and preserves its history and order', async () => {
  const env = load();
  const op = (name, args = {}, doc) => env.send({channel: 'collector', op: name, ...args}, doc);
  const revision = job => ({id: job.id, revision: job.revision});
  const statuses = ['matched', 'error', 'review', 'no match', 'error', 'matched'];
  const rows = statuses.map((_, i) => ({title: 'Album ' + i, year: 2000 + i}));
  const {value: {job}} = await op('start', {id: null, revision: 0, rows});
  assert.match((await op('retryErrors', revision(job))).error, /Finish/);
  job.active = false;
  job.position = rows.length;
  job.rows.forEach((row, i) => {
    row.status = statuses[i];
    row.detail = 'Original decision ' + i;
    if (row.status === 'matched') row.url = 'https://music.amazon.in/albums/B00000000' + i;
  });
  job.logs.push('old log');
  job.cache = {old: true};
  const saved = await op('save', {...revision(job), job});
  job.revision = saved.value.revision;
  assert.ok((await env.send({channel: 'playlist', op: 'claim', token: 'test'})).value);
  assert.match((await op('retryErrors', revision(job))).error, /playlist import/);
  await env.send({channel: 'playlist', op: 'release', token: 'test'});
  const {value: {job: retried}} = await op('retryErrors', revision(job));
  assert.equal(retried.id, job.id);
  assert.equal(retried.position, 1);
  assert.equal(retried.revision, job.revision + 1);
  assert.equal(retried.active, true);
  assert.deepEqual(Object.keys(retried.cache), []);
  assert.deepEqual(Array.from(retried.logs).slice(0, -1), Array.from(job.logs));
  assert.match(retried.logs.at(-1), /Retrying 2 failed albums/);
  assert.deepEqual(structuredClone(retried.rows), structuredClone(job.rows).map((row, i) =>
    statuses[i] === 'error' ? {...rows[i], status: 'pending'} : row));
  assert.match((await op('retryErrors', revision(retried), 'second')).error, /another tab/);
});

test('new lists can reuse completed outcomes across replacements, scoped to title, year and marketplace', async () => {
  const env = load();
  let run = null;
  const revision = () => ({id: run?.id ?? null, revision: run?.revision ?? 0});
  const op = async (name, args = {}) => {
    const response = await env.send({channel: 'collector', op: name, ...revision(), ...args});
    assert.ifError(response.error);
    return response.value;
  };
  const start = async (rows, skipProcessed) => { run = (await op('start', {rows, skipProcessed})).job; };
  const checkpoint = async position => {
    run.active = false;
    run.position = position;
    run.revision = (await op('save', {job: run})).revision;
  };
  const titles = ['First Film', 'Don', 'Absent', 'Unreadable', 'Unfinished'];
  const rows = titles.map(title => ({title, year: 1978}));
  const url = 'https://music.amazon.in/albums/B000000001';
  await start(rows, false);
  Object.assign(run.rows[0], {status: 'matched', url});
  Object.assign(run.rows[1], {status: 'review', candidates: [{url, actualTitle: 'Don', years: [1978]}]});
  run.rows[2].status = 'no match';
  run.rows[3].status = 'error';
  await checkpoint(4);

  // Replace the paused list while filtering is off. Its completed outcomes must
  // still be available to a future list, even after a different list is saved.
  await start([rows[0]], false);
  assert.equal(run.rows[0].status, 'pending');
  await checkpoint(0);
  const more = [{title: 'ＦＩＲＳＴ   film', year: 1978}, {...rows[0], year: 2006}, ...rows.slice(1)];
  await start(more, true);
  assert.deepEqual(structuredClone(run.rows).map(r => r.status),
    ['matched', 'pending', 'review', 'no match', 'error', 'pending']);
  assert.equal(run.rows[0].url, url);
  assert.equal(run.rows[0].title, more[0].title);
  assert.equal(run.rows[2].candidates[0].url, url);
  assert.match(run.logs[0], /Reused 4 previous results/);
  run.rows.filter(r => r.status === 'pending').forEach(r => {r.status = 'no match';});
  await checkpoint(run.rows.length);
  run = (await op('retryFailed', {outcome: 'all'})).job;
  assert.deepEqual(structuredClone(run.rows).map(r => r.status), ['matched', ...Array(5).fill('pending')]);
  assert.equal(run.position, 1);
  Object.assign(run.rows[1], {status: 'matched', url});
  await checkpoint(2);
  await start(more, true);
  assert.equal(run.rows[1].status, 'matched');
  assert.equal(run.rows[2].status, 'review');
  assert.ok(run.rows.every(r => r.reused));
  const us = await env.send({channel: 'collector', op: 'start', id: null, revision: 0, rows, skipProcessed: true}, 'second', 'com');
  assert.ok(us.value.job.rows.every(r => r.status === 'pending'));
});

test('clearing the visible log preserves later checkpoints, matches, retries and ownership', async () => {
  const env = load(), rpc = (op, args) => env.send({channel:'collector',op,...args});
  const {value:{job}} = await rpc('start',{id:null,revision:0,rows:[{title:'Don',year:1978}]});
  const old = job.logs.length;
  const cut = await rpc('clearLog',{id:job.id,through:old});
  assert.equal(cut.value.through,old);
  job.logs.push('New event'); job.rows[0].status='matched'; job.rows[0].url='https://music.amazon.in/albums/B000000001';
  assert.ok((await rpc('save',{id:job.id,revision:job.revision,job})).value);
  const {value} = await rpc('get',{});
  assert.equal(value.owner,'here');assert.equal(value.job.rows[0].url,job.rows[0].url);
  assert.deepEqual(Array.from(value.job.logs),['New event']);
  assert.equal(value.job.logOffset,old);
});

test('archived multi-edition results retain every URL when reused', async () => {
  const env = load();
  const rows = [{query:'Aashiqui 1990'}];
  const urls = ['B074QNYMNJ','B074QMC1Q2','B075G8DSJG'].map(id => 'https://music.amazon.in/albums/'+id);
  const op = (name,args) => env.send({channel:'collector',op:name,...args});
  const {value:{job}} = await op('start',{id:null,revision:0,rows});
  Object.assign(job.rows[0],{status:'matched',url:urls[0],urls});
  job.active=false; job.position=1;
  const {value:{revision}} = await op('save',{id:job.id,revision:job.revision,job});
  const {value:{job:reused}} = await op('start',{id:job.id,revision,rows,skipProcessed:true});
  assert.deepEqual(Array.from(reused.rows[0].urls),urls);
  assert.equal(reused.rows[0].reused,true);
  assert.ok(reused.logs.some(line=>line.includes(urls[1])));
});

test('YouTube limits concurrent writes per origin without blocking Amazon',async()=>{
  const env=load();
  const claim={channel:'playlist',op:'claim',token:'yt'};
  const albums={channel:'collector',op:'start',id:null,revision:0,rows:[{query:'Abbey Road'}]};
  assert.ok((await env.send(claim,'first','youtube')).value);
  assert.match((await env.send({...claim,token:'other'},'second','youtube')).error,/already running/);
  assert.match((await env.send(albums,'second','youtube')).error,/playlist import/);
  assert.ok((await env.send(albums,'second','in')).value);
  await env.send({...claim,op:'release'},'first','youtube');
  assert.ok((await env.send(albums,'second','youtube')).value);
  assert.match((await env.send(claim,'first','youtube')).error,/Pause the album/);
});

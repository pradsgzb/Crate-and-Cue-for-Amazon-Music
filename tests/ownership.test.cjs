// Test the service worker without a browser or an Amazon account.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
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
  runInNewContext(worker, {chrome, crypto: webcrypto, URL});
  return {
    liveDocuments,
    send(msg, doc = 'first', host = 'in') {
      return new Promise(resolve => receive(msg, {
        tab: {id: doc === 'first' ? 1 : 2}, documentId: doc, frameId: 0, url: 'https://music.amazon.' + host + '/'
      }, resolve));
    }
  };
}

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

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const source = ['features/albums/records.js', 'collector.js']
  .map(path => readFileSync(join(__dirname, '..', path), 'utf8')).join('\n');
const origin = 'https://music.amazon.in';
const verified = origin + '/albums/B000000001';
const queries = ['Doctor Original Motion Picture Soundtrack 1941', 'Doctor 1941', 'Doctor'];

async function recover(respond) {
  // Each same-tab navigation destroys the old document. Only a saved checkpoint
  // and session storage are available to the next controller instance.
  let job = {id: 'old-run', revision: 8, position: 1, active: true, cache: {}, logs: ['previous run'],
    rows: [{title: 'Basant', year: 1942, status: 'matched', url: origin + '/albums/B000000002'},
      {title: 'Doctor', year: 1941, status: 'pending'}, {title: 'Don', year: 1978, status: 'review'}]};
  const storage = new Map([['amazonMusic.tools.albumRun', job.id]]);
  const reads = [];
  let done, fail;
  const finished = new Promise((resolve, reject) => { done = resolve; fail = reject; });
  class SearchReadError extends Error {}
  function load(href) {
    const env = {
      location: {origin, href, replace: url => queueMicrotask(() => load(url))},
      document: {createElement: () => ({}), documentElement: {append() {}}},
      console: {info() {}, log() {}}, setTimeout() {},
      sessionStorage: {getItem: key => storage.get(key), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)},
      chrome: {storage: {onChanged: {addListener() {}}}, runtime: {sendMessage: async msg => {
        if (msg.op === 'get') return {value: {job: structuredClone(job), owner: 'here'}};
        assert.equal(msg.op, 'save');
        assert.equal(msg.revision, job.revision);
        job = structuredClone(msg.job);
        job.revision++;
        if (!job.active) done();
        return {value: {revision: job.revision}};
      }}},
      albumPage: {samePage: url => href === url, searchUrl: q => origin + '/search/' + encodeURIComponent(q),
        SearchReadError, search: async q => {
          reads.push(q);
          if (reads.length > 6) { fail(Error('Exceeded the per-query retry budget')); throw Error('Too many reads'); }
          const result = respond(q, reads.length);
          if (result === 'unreadable') throw new SearchReadError('Results unavailable');
          return {tiles: 0, items: result === 'match' ? [{url: verified}] : []};
        },
        detail: async () => ({url: verified, exact: true, soundtrack: true, years: [1941]})},
      makeAlbumView: () => ({render() {}, message: reason => fail(Error(reason))})
    };
    runInNewContext(source + '\nmountAlbumCollector({});', env);
  }
  load(origin);
  await finished;
  return {job, reads};
}

test('a readable title-only fallback recovers the album after an exhausted search and an empty search', async () => {
  const {job, reads} = await recover(q => q === queries[0] ? 'unreadable' : q === queries[1] ? 'empty' : 'match');
  assert.deepEqual(reads, [queries[0], ...queries]);
  assert.deepEqual(job.rows.map(r => r.status), ['matched', 'matched', 'review']);
  assert.equal(job.rows[0].url, origin + '/albums/B000000002');
  assert.equal(job.rows[1].url, verified);
  assert.deepEqual(job.rows[1].queries, queries);
  assert.deepEqual(job.rows[1].failedQueries.map(r => r.query), [queries[0]]);
  assert.equal(job.rows[2].title, 'Don');
  assert.equal(job.logs[0], 'previous run');
  assert.equal(job.position, job.rows.length);
});

test('an unreadable query prevents a false no-match after all fallbacks', async () => {
  const {job, reads} = await recover(q => q === queries[1] ? 'unreadable' : 'empty');
  assert.deepEqual(reads, [queries[0], queries[1], queries[1], queries[2]]);
  assert.equal(job.rows[1].status, 'error');
  assert.deepEqual(job.rows[1].queries, queries);
  assert.match(job.logs.at(-1), /1 matched · 1 review · 0 no match · 1 error/);
});

test('a transient failure can still match on the retry of the first query', async () => {
  const {job, reads} = await recover((_, n) => n === 1 ? 'unreadable' : 'match');
  assert.deepEqual(reads, [queries[0], queries[0]]);
  assert.equal(job.rows[1].status, 'matched');
  assert.deepEqual(job.rows[1].failedQueries, []);
});

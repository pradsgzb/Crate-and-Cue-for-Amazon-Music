// Run with node --test from the extension folder. No Amazon account is needed.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const source = ['ui/activity.js', 'features/albums/records.js', 'features/albums/input.js', 'album-page.js', 'collector.js']
  .map(file => readFileSync(join(__dirname, '..', file), 'utf8')).join('\n');
const origin = 'https://music.amazon.in';
const query = 'Thanda Thanda Pani, Baba Sehgal';
const url = origin + '/albums/B000000001';
const pasted = query + '\\\r\n&#x20;\r\n';

function load(env = {}) {
  return runInNewContext(source + '\n;({parseAlbumList, albumRecords, albumPage, mountAlbumCollector})',
    {location: {origin}, URL, ...env});
}

test('each free-text search keeps punctuation, order, and the original highlight range', () => {
  const {parseAlbumList, albumRecords} = load();
  const expected = [query, 'Devdas, 2002', 'Made in India', 'Album (1992), Artist', 'A, B, C', 'शान | तन्हा', 'Artist, 99'];
  const text = pasted + expected.slice(1).join('\n') + '\n  THANDA   Thanda Pani, Baba Sehgal  ';
  const spans = [];
  const result = parseAlbumList(text, (key, span) => spans.push([key, text.slice(...span)]));
  assert.deepEqual(structuredClone(result), {rows: expected.map(query => ({query})), errors: [], duplicates: 1});
  assert.deepEqual(spans, expected.map(query => [albumRecords.key({query}), query]));
  assert.notEqual(albumRecords.key({query: 'Devdas, 2002'}), albumRecords.key({title: 'Devdas', year: 2002}));
  assert.equal(parseAlbumList('\n&#x20;\n ').rows.length, 0);
});

test('JSON album objects accept optional artist and year values', () => {
  const {parseAlbumList} = load();
  const parsed = parseAlbumList('[{"Album Name":"Thanda Thanda Pani","Artist":"Baba Sehgal"},' +
    '{"Album Name":"Don","Year":1978},{"Album Name":"Made in India"},]');
  assert.deepEqual(structuredClone(parsed.rows), [{query}, {query:'Don, 1978'}, {query:'Made in India'}]);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parseAlbumList('[{"Year":2002}]').errors.length, 1);
});

test('a new run sends the complete line once and matches the album and artist without a year', async () => {
  const requests = [];
  const schema = {'@type': 'MusicAlbum', name: 'Thanda Thanda Pani', byArtist: {name: 'Baba Sehgal'}, url};
  const document = {
    createElement: () => ({}), documentElement: {append() {}},
    body: {querySelector: () => null, querySelectorAll: () => []},
    querySelector: () => null,
    querySelectorAll: selector => selector.includes('ld+json') ? [{textContent: JSON.stringify(schema)}] : []
  };
  let actions, finish, fail;
  const finished = new Promise((resolve, reject) => {finish = resolve; fail = reject;});
  const api = load({
    document, console: {info() {}, log() {}}, sessionStorage: {setItem() {}, removeItem() {}},
    makeAlbumView(_root, handlers) {
      actions = handlers;
      return {render() {}, message: text => fail(Error(text))};
    },
    chrome: {storage: {onChanged: {addListener() {}}}, runtime: {sendMessage: async msg => {
      if (msg.op === 'get') return {value: {job: null, owner: 'none'}};
      if (msg.op === 'start') return {value: {owner: 'here', job: {
        id: 'new', rows: msg.rows, cache: {}, logs: [], position: 0, active: true, revision: 1
      }}};
      if (msg.op !== 'save') throw Error('Unexpected request');
      if (!msg.job.active) finish(structuredClone(msg.job));
      return {value: {revision: msg.revision + 1}};
    }}}
  });
  api.albumPage.samePage = address => {requests.push(address); return true;};
  api.albumPage.search = async () => ({tiles: 0, items: [{url, years: [], actualTitle: schema.name}]});
  api.mountAlbumCollector({});
  await assert.rejects(actions.start('  '), /at least one album search/);
  await actions.start(pasted);
  const job = await finished;
  assert.deepEqual(requests, [origin + '/search/Thanda%20Thanda%20Pani%2C%20Baba%20Sehgal?type=album', url]);
  assert.deepEqual(job.rows[0].queries, [query]);
  assert.equal(job.rows[0].status, 'matched');
  assert.equal(job.rows[0].url, url);
  assert.equal(api.albumRecords.matchedLines(job.rows)[0], url + ' — ' + query);
  assert.equal(api.albumRecords.matchedLines(job.rows, true)[0], url);
  assert.doesNotMatch(job.logs.join('\n'), /undefined|\(null\)|Original Motion Picture Soundtrack/);
});

test('a year-qualified search exports every verified edition, not just one, and excludes other years and singles', async () => {
  const ids = ['B074QNYMNJ','B074QMC1Q2','B075G8DSJG','B075GHBKH8','B000000005','B000000006','B000000007'];
  const names = ['Aashiqui','Aashiqui: Super Jhankar Beat','Aashiqui','Aashiqui','Aashiqui','Aashiqui','Aashiqui 2'];
  const urls = ids.map(id => origin + '/albums/' + id);
  let current = 0, actions, finish, fail;
  const finished = new Promise((resolve, reject) => {finish = resolve; fail = reject;});
  const document = {
    body: {querySelector: () => null, querySelectorAll: () => []}, querySelector: () => null,
    querySelectorAll: selector => selector.includes('ld+json') ? [{textContent: JSON.stringify({
      '@type': 'MusicAlbum', name: names[current], url: urls[current], datePublished: current === 4 ? '2013-01-01' : '1990-01-01'
    })}] : []
  };
  const api = load({document, sessionStorage: {setItem() {}, removeItem() {}},
    makeAlbumView(_root, handlers) {actions = handlers; return {render() {}, message: text => fail(Error(text))};},
    chrome: {storage: {onChanged: {addListener() {}}}, runtime: {sendMessage: async msg => {
      if (msg.op === 'get') return {value: {job: null, owner: 'none'}};
      if (msg.op === 'start') return {value: {owner: 'here', job: {id:'editions', rows:msg.rows, cache:{}, logs:[],position:0,active:true,revision:1}}};
      if (!msg.job.active) finish(structuredClone(msg.job));
      return {value: {revision: msg.revision + 1}};
    }}}});
  api.albumPage.samePage = address => {current = urls.indexOf(address); return true;};
  api.albumPage.search = async () => ({tiles:0, items: urls.map((url,i) => ({url, actualTitle:names[i], years:[],explicitSingle:i===5}))});
  api.mountAlbumCollector({});
  await actions.start('Aashiqui 1990');
  const job = await finished;
  assert.equal(job.rows[0].status, 'matched');
  assert.deepEqual(job.rows[0].urls, urls.slice(0,4));
  assert.equal(job.rows[0].url, urls[0]);
  assert.deepEqual(Array.from(api.albumRecords.matchedLines(job.rows,true)), urls.slice(0,4));
  assert.match(job.logs.join('\n'), /Matched 4 verified album URL/);
  assert.match(job.logs.at(-1), /1 matched · 0 review · 0 no match · 0 error/);
});

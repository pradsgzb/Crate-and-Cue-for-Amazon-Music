const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const source = file => readFileSync(join(__dirname,'..',file), 'utf8');
const api = runInNewContext(['ui/activity.js','features/albums/records.js','features/albums/input.js']
  .map(source).join('\n') + '\n;({musicArraySpans,parseAlbumList})');

test('song highlight follows array indexes and preserves original JSON text', () => {
  const song = {songName:'a "}],[" title',artistName:'Artist', extra:[{},[]]};
  const text = JSON.stringify({extra:{songs:[{}]},songs:[null,song,song],trailing:[4]}, null, 2);
  const spans = api.musicArraySpans(text, 'songs');
  assert.equal(spans.length,3);
  assert.deepEqual(Array.from(spans, span => JSON.parse(text.slice(...span))), [null,song,song]);
  assert.ok(spans[2][0] > spans[1][1]);
});

test('album source ranges distinguish years and ignore Markdown, separators and duplicates', () => {
  for (const [text,expected] of [
    ['## **Don (1978), Don (2006).**\r\nDon (1978)', ['Don (1978)','Don (2006)']],
    ['"Monica, O My Darling", 2022\nDon|1978\nDon; 2006',['"Monica, O My Darling", 2022','Don|1978','Don; 2006']],
    ['[ {"Year":"1978","Album Name":"Don"},\n {"Album Name":"Don","Year":"2006"}, ]',
      ['{"Year":"1978","Album Name":"Don"}','{"Album Name":"Don","Year":"2006"}']]
  ]) {
    const entries = [];
    const result = api.parseAlbumList(text, (_key, span) => entries.push(text.slice(...span)));
    assert.equal(result.errors.length,0); assert.deepEqual(entries,expected);
  }
});

test('clearing a running playlist starts a fresh chronological log and keeps progress', () => {
  let update;
  const store = new Map();
  const env = {chrome:{runtime:{getManifest:()=>({version:'0.0.0.2'})}},
    sessionStorage:{setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},console:{info(){}}};
  const diagnostics = runInNewContext(['input','failures','diagnostics'].map(name => source('features/playlists/' + name + '.js')).join('\n')+'\ncreatePlaylistDiagnostics',env);
  const rows = [{index:1,songName:'First',artistName:'A',status:'duplicate input',stage:'queued'},
    {index:2,songName:'Next',artistName:'B',status:'not processed',stage:'queued'}];
  const report = {complete:false};
  const d = diagnostics({report,rows,name:'Run',onProgress:p=>{update=p;}});
  d.current(rows[1]); d.stage(rows[1],'catalog search');
  assert.equal(update.activeIndex,2); assert.equal(update.summary.processed,1);
  update.clearLog();
  assert.equal(update.log,''); assert.equal(store.size,0); assert.equal(update.activeIndex,2);
  rows[1].status='no song result'; d.current(null); d.finish();
  assert.equal(update.summary.processed,2); assert.equal(update.summary.verified,0);
  assert.ok(!update.log.includes('Opened import'));assert.ok(!update.log.includes('catalog search'));
  assert.match(update.log.split('\n').at(-1),/^#2 Next — B — No matching song/);
  assert.equal(store.get('amazonMusic.import.latest'),update.log);
});

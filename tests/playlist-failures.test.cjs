const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const scripts = ['ui/activity.js', 'features/playlists/input.js', 'features/playlists/failures.js', 'features/playlists/diagnostics.js']
  .map(file => readFileSync(join(__dirname, '..', file), 'utf8')).join('\n');
const {playlistFailures: failures, playlistInput: parser} = runInNewContext(scripts + '\n;({playlistFailures, playlistInput})',
  {TextEncoder, crypto:require('node:crypto').webcrypto});
const plain = value => JSON.parse(JSON.stringify(value));

test('only unresolved unique rows appear, in input order, with terminal reasons', () => {
  const rows = [
    {status:'already present', verified:true}, {status:'duplicate input'},
    {status:'no song result', lookups:[{source:'catalog',outcome:'no song result',rows:4,rejected:['artist differs']}]},
    {status:'interrupted',stage:'open track menu',detail:'More options was unavailable.'},
    {status:'submitted; membership unverified',submitted:true}, {status:'not processed'},
    {status:'invalid input',detail:'Missing song title.'}
  ].map((row,i)=>({...row,index:i+1,songName:'Song '+(i+1),artistName:'Artist'}));
  const issues = failures.collect(rows,{error:'Verification tab closed.'});
  assert.deepEqual(Array.from(issues,i=>i.index),[3,4,5,6,7]);
  const text = failures.footer(issues);
  assert.match(text,/^Failed or unverified songs \(5\)\n#3 Song 3 — Artist — .*artist credits differed/);
  assert.match(text,/#4 .*open track menu — More options was unavailable/);
  assert.match(text,/#5 .*Submitted to Amazon.*unconfirmed/);
  assert.match(text,/#6 .*Not attempted.*Verification tab closed/);
  assert.match(text,/#7 .*Missing song title\.$/);
  assert.equal(failures.footer([]),'Failed or unverified songs (0)');
});

test('search reasons distinguish wrong year, ambiguous editions, empty and unreadable results', () => {
  for (const [status,rejected,count,expected] of [
    ['no song result',['release year differs'],1,/different release year/],
    ['no song result',['ambiguous year'],2,/Multiple matching recordings/],
    ['no song result',[],0,/no selectable song/],
    ['search results unreadable',[],0,/did not load readable/]
  ]) {
    const [result] = failures.collect([{status,index:1,lookups:[{source:'catalog',outcome:'no song result',rows:count,rejected}]}],{});
    assert.match(result.reason,expected);
  }
});

test('old logs recover the saved error and reject ambiguous or unrelated drafts', () => {
  const info = {requested:3,playlist:'Radio',finished:'then',stillUnverified:[{title:'Come',artist:'Jain',status:'interrupted'}]};
  const log = ['BEGIN',JSON.stringify(info),'10:00  [2/3] Come — Jain · '+JSON.stringify({status:'interrupted',stage:'open menu',detail:'Menu timed out.'})].join('\n');
  const old = failures.readLog(log);
  assert.match(old.log,/#2 Come — Jain — open menu — Menu timed out\.$/);
  assert.equal(failures.readLog(old.log).log,old.log);
  const input = {albumName:'Radio',songs:[{songName:'Next'}, {songName:'Come',artistName:'Jain'},{songName:'End'}]};
  assert.equal(failures.legacyIndices(old.info,old.issues,input)[0].index,2);
  assert.equal(failures.legacyIndices(old.info,old.issues,{...input,albumName:'Other'}),null);
  input.songs.reverse();
  input.songs[1].songName='Changed';
  assert.equal(failures.legacyIndices(old.info,old.issues,input),null);
  const repeated={...input,songs:[{songName:'Come',artistName:'Jain'},{songName:'Come',artistName:'Jain'},{}]};
  assert.equal(failures.legacyIndices(info,info.stillUnverified,repeated),null);
  assert.equal(failures.readLog('BEGIN\n{}\nProcessing').issues,undefined);
});

test('a retry draft preserves destination and per-song fields in text and JSON modes', async () => {
  const input = {albumName:'Radio', songs:[{songName:'First'},{songName:'Song, "Two"',artistName:'1975'},{songName:'Last',year:'2007'}]};
  const issues=[{index:2},{index:3}];
  for (const json of [false,true]) {
    const text=failures.retryText(input,issues,json);
    assert.deepEqual(plain(parser.parse(parser.inspect(text),{name:'Radio'}).input),{albumName:'Radio',songs:input.songs.slice(1)});
  }
  const sig=await failures.draftId('a',input);
  assert.equal(sig,await failures.draftId('a',input));
  assert.notEqual(sig,await failures.draftId('b',input));
  assert.notEqual(sig,await failures.draftId('a',{...input,albumName:'Other'}));
});

test('a full tab store keeps a compact final failure list', () => {
  let saved, displayed;
  const env = {chrome:{runtime:{getManifest:()=>({version:'0.0.0.2'})}},console:{info(){}},
    sessionStorage:{setItem:(_key,value)=>{if(value.length>1800)throw Error('quota');saved=value;},removeItem(){}}};
  const create = runInNewContext(scripts+'\ncreatePlaylistDiagnostics',env);
  const rows=[{index:1,songName:'Come',artistName:'Jain',stage:'catalog search',status:'no song result',lookups:[]}];
  const diagnostics=create({report:{playlistScans:['x'.repeat(3000)]},rows,name:'Radio',onProgress:p=>{displayed=p.log;}});
  diagnostics.finish();
  assert.match(saved,/detailed log exceeded tab storage/);
  assert.match(saved,/#1 Come — Jain — No matching song/);
  assert.ok(displayed.length>saved.length);
});

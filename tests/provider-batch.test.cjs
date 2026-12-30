'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
function load(){
  const values=new Map();
  const ctx={URL,location:new URL('https://music.youtube.com/search?q=Example'),cueSession:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},cueStorage:{flush:async()=>{}},setTimeout};
  const api=runInNewContext(read('src/core/batch.js')+'\n'+read('src/core/album-runner.js')+'\n({batch:CueBatch,runner:CueAlbumRunner})',ctx);
  return {...api,values};
}
test('album and song runs have independent checkpoints',async()=>{
  const {batch}=load();const album=batch.newRun('Abbey Road, The Beatles, 1969','album'),song=batch.newRun('Happy, Pharrell Williams','song');
  await batch.save(album);await batch.save(song);song.index=1;await batch.save(song);
  assert.equal((await batch.load('album')).rows[0].title,'Abbey Road');assert.equal((await batch.load('song')).index,1);
});
test('quoted title, artist and terminal year are preserved',()=>{
  const {batch}=load();const r=batch.parse('"Hello, Goodbye", "The Beatles", 1967');
  assert.equal(r.title,'Hello, Goodbye');assert.equal(r.artist,'The Beatles');assert.equal(r.year,'1967');
  assert.equal(batch.parse('The Beatles (The White Album), 1968').title,'The Beatles (The White Album)');
  assert.equal(batch.parse('Abbey Road (1969)').year,'1969');
});
test('JSON album and song inputs preserve title punctuation and order',()=>{
  const {batch}=load();const a=batch.newRun(JSON.stringify([{'Album Name':'Title, Part 1','Artist':'Example','Year':1969},{'Album Name':'Title, Part 1','Artist':'Example','Year':1969}]),'album');
  assert.equal(a.rows.length,1);assert.equal(a.rows[0].title,'Title, Part 1');
  const s=batch.newRun(JSON.stringify({albumName:'Playlist',songs:[{songName:'Same'},{songName:'Same'}]}),'song');assert.equal(s.rows.length,2);
});
test('strict year checks retain candidates without false success',()=>{
  const {batch}=load();const r=batch.parse('Abbey Road, The Beatles, 1969');
  const matches=batch.matching(r,[{type:'album',title:'Abbey Road',artists:'The Beatles',year:'1969'}, {type:'album',title:'Abbey Road',artists:'The Beatles',year:'2019'},{type:'album',title:'Abbey Road',artists:'Other',year:'1969'},{type:'album',title:'Abbey Road',artists:'The Beatles',year:'1969',releaseType:'Single'}],'album');
  assert.equal(matches.verified.length,1);assert.equal(matches.review.length,1);
});
test('navigation equivalence respects track ID and query encoding',()=>{
  const {runner}=load();assert.ok(runner.sameRoute('https://music.youtube.com/search?q=The+Beatles','https://music.youtube.com/search?q=The%20Beatles'));
  assert.ok(!runner.sameRoute('https://music.youtube.com/watch?v=AAAAAAAAAAA','https://music.youtube.com/watch?v=BBBBBBBBBBB'));
});
test('failed search alternatives eventually advance rather than loop',()=>{
  const {batch,runner}=load();const run=batch.newRun('Missing album, 1969\nNext album','album');const provider={route:()=>null};
  const limit=batch.searches(run.rows[0]).length;for(let i=0;i<limit;i++)runner.recordOutcome(run,[],provider);
  assert.equal(run.index,1);assert.equal(run.rows[0].status,'no match');
});
test('clean manifest loads shared modules exactly once and native startup last on YouTube',()=>{
  const m=JSON.parse(read('manifest.json'));const scripts=m.content_scripts.filter(g=>g.matches.includes('https://music.youtube.com/*')).flatMap(g=>g.js);
  for(const f of ['features/page-export/appearance.js','features/page-export/engine.js','features/page-export/panel.js','panel.js'])assert.equal(scripts.filter(x=>x===f).length,1);
  assert.equal(scripts.at(-1),'app.js');assert.ok(!scripts.some(x=>x.includes('integration.js')));
});

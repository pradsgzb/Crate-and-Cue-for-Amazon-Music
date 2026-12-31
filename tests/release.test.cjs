const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext,Script} = require('node:vm');
const path=file=>join(__dirname,'..',file);
const read=file=>readFileSync(path(file),'utf8');
const manifest=JSON.parse(read('manifest.json'));
const registry=runInNewContext(read('providers/registry.js')+'\ncueSources',{URL});
test('manifest matches the provider registry and injects only local, isolated top-frame code',()=>{
  assert.equal(manifest.manifest_version,3);
  assert.ok(manifest.description.length<=132 && manifest.name.length<=75);
  assert.deepEqual(manifest.permissions.sort(),['activeTab','scripting','storage']);
  assert.deepEqual(manifest.host_permissions,['https://itunes.apple.com/*']);
  const all=[...registry.definitions].flatMap(source=>Array.from(source.origins,x=>x+'/*')).sort();
  const groups=manifest.content_scripts;
  assert.deepEqual([...groups[0].matches].sort(),all);
  assert.deepEqual([...groups.at(-1).matches].sort(),all);
  for(const group of groups) {
    assert.ok(!group.all_frames && (!group.world || group.world==='ISOLATED'));
    assert.ok(group.matches.every(site=>all.includes(site)));
    assert.ok(group.js.every(file=>existsSync(path(file)) && file!=='console-results.js'));
  }
  for(const origin of all) {
    const scripts=groups.filter(g=>g.matches.includes(origin)).flatMap(g=>g.js);
    assert.equal(scripts.at(-1),'app.js');
    assert.equal(scripts.includes('collector.js'),origin.includes('music.amazon.')||origin.includes('music.youtube.com'));
    assert.equal(scripts.includes('features/playlists/importer.js'),origin.includes('music.amazon.'));
    assert.equal(scripts.includes('features/youtube/workflows.js'),origin.includes('music.youtube.com'));
    assert.equal(scripts.length,new Set(scripts).size);
    new Script(scripts.map(read).join('\n'));
  }
  assert.ok([manifest.background.service_worker,manifest.options_ui.page,...Object.values(manifest.icons)].every(file=>existsSync(path(file))));
});
test('review staging restricts provider links and creates a one-time extension URL',async()=>{
  const session={}, tabs=[];
  const stage=runInNewContext(read('connected/stage.js')+'\ncueConnect',{crypto:{randomUUID:()=> 'nonce'},cueConfig:{spotify:'test'},
    cueSources:registry,chrome:{runtime:{getURL:p=>'chrome-extension://demo/'+p},tabs:{create:opts=>tabs.push(opts)},
    storage:{session:{get:async()=>session,set:async obj=>Object.assign(session,obj)}}}});
  const sender={url:'https://open.spotify.com/'},song='https://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P';
  await assert.rejects(stage.stage({name:'Test',links:['https://evil.test/track/123']},sender));
  assert.equal(tabs.length,0);
  await stage.stage({name:'Test',links:[song,song]},sender);
  assert.equal(tabs[0].url,'chrome-extension://demo/connected/review.html#nonce');
  assert.equal(session['cue.review.nonce'].links.length,1);
});
test('workspace isolates tabs, hosts and persistent preferences and clears only the chosen data',async()=>{
  const data={},temporary={};
  function area(db) {return {
    get:async key=>key===null?structuredClone(db):{[key]:structuredClone(db[key])},
    set:async obj=>Object.assign(db,structuredClone(obj)),
    remove:async keys=>[].concat(keys).forEach(k=>delete db[k])
  };}
  const w=runInNewContext(read('core/worker.js')+'\ncueWorker',{cueSources:registry,activePlaylist:async()=>false,
    ownerKey:x=>'owner.'+x,storageKey:x=>'album.'+x,chrome:{storage:{local:area(data),session:area(temporary)}}});
  const first='https://music.apple.com',second='https://open.spotify.com';
  const put=(id,value,session=true)=>w.handle({op:'store',session,values:{test:value}},id,first);
  const get=(id,site)=>w.handle({op:'load'},id,site);
  await put(1,'queue');await put(1,'size',false);await put(2,'another');
  assert.equal((await get(1,first))[1].test,'queue');
  assert.equal((await get(2,first))[0].test,'size');
  assert.equal((await get(1,second))[1].test,undefined);
  await w.handle({op:'clear'},1,first);
  assert.equal((await get(1,first))[1].test,undefined);
  assert.equal((await get(2,first))[1].test,'another');
  await w.cleanup(2);
  assert.equal(Object.keys(temporary).length,0);
});

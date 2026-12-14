const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const {webcrypto} = require('node:crypto');
const load = (paths, expression, context={}) => runInNewContext(paths.map(path =>
  readFileSync(join(__dirname,'..',path),'utf8')).join('\n')+'\n;'+expression,
  {URL, URLSearchParams, AbortSignal, TextEncoder, btoa, crypto:webcrypto, ...context});
const api = load(['providers/registry.js','features/albums/records.js','features/albums/input.js',
  'features/playlists/input.js','ui/activity.js','features/guide/model.js'],'({cueSources,cueQueue})');
const {cueSources:s, cueQueue:q}=api;
const spotify='https://open.spotify.com', yt='https://music.youtube.com', apple='https://music.apple.com';
const song=spotify+'/track/7ouMYWpwJ422jRcDASZB7P';
const album=spotify+'/album/4aawyAB9vmqN3uQ7FjRGTy';
const examples=[
  ['https://music.amazon.in','/albums/B000000001','/albums/B000000001?trackAsin=B000000002'],
  ['https://music.amazon.com','/albums/B000000001','/tracks/B000000002'],
  [spotify,album.slice(spotify.length),song.slice(spotify.length)],
  [yt,'/browse/MPREb_1234','/watch?v=aaaBBB_C-05'],
  [apple,'/in/album/test/123','/in/album/test/123?i=456'],
  ['https://www.jiosaavn.com','/album/title/abcd,ef_','/song/track/id-12']
];
test('all adapters accept their own links and reject different media or hosts',()=>{
  for(const [origin,recording,track] of examples) {
    assert.equal(s.result(origin+recording,origin,'album'),origin+recording);
    assert.equal(s.result(origin+track,origin,'track'),origin+track);
    assert.equal(s.result(origin+track,origin,'album'),'');
    assert.equal(s.result(origin+recording,origin,'track'),'');
    assert.equal(s.result(origin+recording,origin===yt?spotify:yt,'album'),'');
    assert.equal(s.result(origin+'.example.org'+recording,origin,'album'),'');
  }
  assert.equal(s.detect('https://open.spotify.com@evil.example/'),undefined);
  assert.equal(s.detect('http://music.youtube.com/'),undefined);
  assert.equal(s.detect('https://x:pw@music.apple.com/'),undefined);
  assert.equal(s.result(spotify+'/intl-de'+song.slice(spotify.length)+'?si=secret',spotify,'track'),song);
  assert.equal(s.result(yt+'/playlist?list=PLordinary',yt,'album'),'');
  assert.equal(s.result(yt+'/playlist?list=OLAK5uy_title&si=remove',yt,'album'),yt+'/playlist?list=OLAK5uy_title');
});
test('each player preserves a full query in its own search route',()=>{
  const raw='Thanda Thanda Pani, Baba Sehgal & शान / #2?';
  for (const [here] of examples) for(const kind of ['album','track']) {
    const url=new URL(s.detect(here).search(new URL(here+'/in/'),raw,kind));
    assert.equal(url.origin,here);assert.ok(url.href.includes(encodeURIComponent(raw)));
    if(here===apple) assert.equal(url.pathname,'/in/search');
    if(here===spotify) assert.ok(url.pathname.endsWith(kind==='album'?'/albums':'/tracks'));
  }
});
test('queue advances, preserves labels, skips duplicates and distinguishes track IDs',()=>{
  const queue=q.create('First, Artist\nFirst, ARTIST\nSecond\n'+song+'?si=random\n'+song,'track',spotify,'Mix');
  assert.equal(queue.rows.length,3);
  assert.throws(()=>q.assign(queue,song,spotify),/already/);
  assert.throws(()=>q.assign(queue,album,spotify),/specific/);
  q.assign(queue,spotify+'/track/0123456789abcdefghijAB',spotify);
  assert.equal(queue.index,1);
  assert.equal(queue.rows[0].label,'First, Artist');
  assert.throws(()=>q.create('https://example.com/redirect','track',spotify),/full/);
  assert.throws(()=>q.create('javascript:bad','track',spotify),/full/);
});
test('case-sensitive service IDs stay distinct while tracking variants collapse',()=>{
  const other=song.slice(0,-1)+'p';
  const rows=q.create([song,other,other+'?si=test'].join('\n'),'track',spotify).rows;
  assert.deepEqual(Array.from(rows,r=>r.url),[song,other]);
});
test('the panel uses the active player typeface and falls back for generic or icon fonts',()=>{
  let family='"Player Sans", Arial';
  const resolve=load(['ui/theme.js'],'cuePlayerFont',{
    document:{querySelector:()=>null,body:{}}, getComputedStyle:()=>({fontFamily:family})});
  const source=s.detect(spotify);
  assert.equal(resolve(source),family+', '+source.font);
  for (family of ['system-ui','"Times New Roman"','"Material Icons"','']) assert.equal(resolve(source),source.font);
});
test('CSV formulas are neutralized and exported HTML is inert',()=>{
  const queue=q.create('=WEBSERVICE("https://example.com")\n<img src=x onerror=alert(1)>','track',spotify,'<script>evil()</script>');
  q.assign(queue,song,spotify);q.assign(queue,spotify+'/track/0123456789abcdefghijAB',spotify);
  assert.ok(q.csv(queue).includes("'=WEBSERVICE"));
  const html=q.playlist(queue,spotify);
  assert.doesNotMatch(html,/<script|<img|javascript:/i);
  assert.match(html,/&lt;img/);
  assert.ok(html.includes(song));
});
test('Apple catalog is called only for Apple and returns only clean links',async()=>{
  const calls=[];
  const catalog=load(['providers/registry.js','providers/apple.js'],'appleCatalog',{fetch:async(url,init)=>{
    calls.push({url,init});
    return {ok:true,json:async()=>({results:[
      {collectionViewUrl:apple+'/in/album/test/445?uo=4',collectionName:'Example'},
      {collectionViewUrl:'https://untrusted.example/album/test/445',collectionName:'Bad'}]})};
  }});
  const args={kind:'album',query:'Title, Artist'};
  await assert.rejects(catalog.lookup(args,{url:spotify}));
  const found=await catalog.lookup(args,{url:apple+'/in/browse'});
  assert.equal(found.length,1); assert.equal(found[0].url,apple+'/in/album/test/445');
  assert.equal(calls[0].init.credentials,'omit');assert.equal(new URL(calls[0].url).searchParams.get('country'),'in');
  await assert.rejects(catalog.lookup(args,{url:apple}),/wait/);
});
function mockApi(failAt=0, wrongVisibility=false) {
  const calls=[];
  const api=load(['providers/registry.js','connected/api.js'],'cueAPI',{fetch:async(url,init)=>{
    calls.push({url,body:JSON.parse(init.body)});
    return {ok:failAt!==calls.length,status:429,headers:{get:()=>null},
      json:async()=>({id:'abc',public:wrongVisibility,status:{privacyStatus:'private'}})};
  }});
  return {api,calls};
}
test('Spotify creates only a private playlist and batches up to 100 tracks',async()=>{
  const {api,calls}=mockApi();
  const links=Array.from({length:101},(_,i)=>spotify+'/track/'+String(i).padStart(22,'0'));
  const progress=[];
  await api.create({provider:'spotify',name:'Mix',links},'test',(_,n)=>progress.push(n),new AbortController().signal);
  assert.equal(calls[0].body.public,false);assert.ok(calls[0].url.endsWith('/me/playlists'));
  assert.equal(calls[1].body.uris.length,100);assert.equal(calls[2].body.uris.length,1);
  assert.deepEqual(progress,[0,100,101]);
});
test('YouTube preserves user order and stops after a failed insert without replaying writes',async()=>{
  const {api,calls}=mockApi(3);
  const links=['a','b','c'].map(c=>yt+'/watch?v='+c.repeat(11));
  await assert.rejects(api.create({provider:'youtube',name:'Mix',links},'test',()=>{},new AbortController().signal),/429/);
  assert.equal(calls.length,3);
  assert.equal(calls[0].body.status.privacyStatus,'private');
  assert.equal(calls[1].body.snippet.resourceId.videoId,'a'.repeat(11));
  assert.equal(calls[2].body.snippet.resourceId.videoId,'b'.repeat(11));
});
test('invalid input, cancellation and unverified visibility all stop additional writes',async()=>{
  const {api,calls}=mockApi(0,true);
  const spec={provider:'spotify',name:'Mix',links:[song]};
  const controller=new AbortController();
  await assert.rejects(api.create({...spec,links:[album]},'test',()=>{},controller.signal),/Invalid/);
  assert.equal(calls.length,0);
  await assert.rejects(api.create(spec,'test',()=>{},controller.signal),/private visibility/);
  assert.equal(calls.length,1);
  controller.abort();
  await assert.rejects(api.create(spec,'test',()=>{},controller.signal));
  assert.equal(calls.length,1);
});
test('Spotify PKCE rejects a mismatched state before token exchange',async()=>{
  const api=load(['connected/api.js'],'cueAPI',{cueConfig:{spotify:'demo'},chrome:{identity:{
    getRedirectURL:()=> 'https://abcd.chromiumapp.org/spotify',
    launchWebAuthFlow:async ({url})=>{
      const params=new URL(url).searchParams;
      assert.equal(params.get('code_challenge_method'),'S256');
      assert.equal(params.get('scope'),'playlist-modify-private');
      return 'https://abcd.chromiumapp.org/spotify?code=opaque&state=wrong';
    }
  }}});
  await assert.rejects(api.connect('spotify'),/canceled or invalid/);
});

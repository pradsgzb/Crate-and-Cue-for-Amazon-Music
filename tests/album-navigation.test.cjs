// Exercise full-document reinjection with persisted checkpoints, without Amazon credentials.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const source = ['features/albums/records.js', 'album-page.js', 'collector.js']
  .map(f => readFileSync(join(__dirname, '..', f), 'utf8')).join('\n');
const origin = 'https://music.amazon.in';
const white = 'The Beatles (The White Album), 1968';
const next = 'Aashiqui, 1990';
const album = origin+'/albums/B000000001';
function load(address) {
  return runInNewContext(source+'\n;({albumPage, mountAlbumCollector})', {URL, location:new URL(address)});
}
test('search navigation compares decoded routes, not raw percent-encoded paths', () => {
  const requested = origin+'/search/The%20Beatles%20%28The%20White%20Album%29%2C%201968?type=album';
  for (const actual of [requested, origin+'/search/The%20Beatles%20(The%20White%20Album),%201968', requested.replace('%2C','%2c'), requested.replace('?type=album','/?type=album')]) {
    const {albumPage} = load(actual);
    assert.equal(albumPage.samePage(requested), true, actual);
    assert.equal(albumPage.samePage(origin+'/search/The%20Beatles%201968?type=album'), false);
    assert.equal(albumPage.samePage('https://music.amazon.com/search/The%20Beatles%20%28The%20White%20Album%29%2C%201968'), false);
  }
  const {albumPage} = load(requested);
  assert.equal(albumPage.searchUrl(white),requested);
  assert.equal(load(origin+'/search/AC%2FDC').albumPage.samePage(origin+'/search/AC/DC'),true);
  assert.equal(load(origin+'/search/100%2520Hits').albumPage.samePage(origin+'/search/100%20Hits'),false);
  assert.equal(load(origin+'/search/Bad%ZZ').albumPage.samePage(origin+'/search/Bad%25ZZ'),false);
  assert.equal(load(album+'?ref=abc').albumPage.samePage(album),true);
});
test('parentheses produce deduplicated broader search alternatives without altering input', () => {
  const {albumPage} = load(origin);
  const queries = Array.from(albumPage.searchQueries(white));
  assert.deepEqual(queries,[white,'The Beatles (The White Album) 1968','The Beatles (The White Album)','The Beatles The White Album','The Beatles','The White Album']);
  assert.deepEqual(Array.from(albumPage.searchQueries('Abbey Road, 1969')),['Abbey Road, 1969','Abbey Road 1969','Abbey Road']);
  assert.deepEqual(Array.from(albumPage.searchQueries('1969')),['1969']);
});

// Each replace() creates a new VM document; sessionStorage and the background's
// committed job are retained. Old documents cannot run timers after unloading.
async function simulate({queries=[white,next], redirect, initial, noReload=false, resume=false, multipleEditions=false}) {
  const storage = new Map();
  let saved = initial ? structuredClone(initial) : null, owner = saved?.active?'here':'none', actions;
  const navigations = [], searches = [], pauses = [], messages = [];
  let resolve, reject, finished=false;
  const done = new Promise((r,j)=>{resolve=r;reject=j;});
  let documents = 0;
  const timer = setTimeout(()=>reject(Error('Simulation did not finish; possible navigation loop')),3000);
  if (saved) storage.set('amazonMusic.tools.albumRun',saved.id);
  function mount(address) {
    if (finished) return;
    if (++documents > 40) {reject(Error('Too many document reinjections'));return;}
    const here = new URL(address);
    let unloaded = false;
    here.replace = target => {
      navigations.push(target);
      if (noReload && decodeURIComponent(target).includes('White Album')) return;
      unloaded = true;
      setImmediate(()=>mount(redirect(target)));
    };
    const env = {URL,location:here, setTimeout(fn){if (!unloaded) setImmediate(()=>{if(!unloaded)fn();});},
      sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
      parseAlbumList:text=>({rows:text.split('\n').map(query=>({query,status:'pending'})),errors:[],duplicates:0}),
      makeAlbumView(_root,a){actions=a;return {render(){},message(text){messages.push(text);reject(Error(text));}};},
      chrome:{storage:{onChanged:{addListener(){}}},runtime:{async sendMessage(msg){
        if (msg.op==='get') return {value:{job:structuredClone(saved),owner}};
        if (msg.op==='start') {saved={id:'run',rows:msg.rows,position:0,active:true,cache:{},logs:[],revision:1};owner='here';return {value:{job:structuredClone(saved),owner}};}
        if (msg.op==='resume') {saved.active=true;saved.revision++;owner='here';return {value:{job:structuredClone(saved),owner}};}
        assert.equal(msg.op,'save');assert.equal(msg.revision,saved.revision,'checkpoint revision');
        saved=structuredClone(msg.job);saved.revision++;
        if(!saved.active){owner='none';if(saved.position<saved.rows.length)pauses.push(saved.position);finished=true;resolve(saved);}
        return {value:{revision:saved.revision}};
      }}}};
    const api=runInNewContext(source+'\n;({albumPage,mountAlbumCollector})',env);
    api.albumPage.search=async(q,row)=>{searches.push(q);const urls=multipleEditions&&row.query===white?[album,origin+'/albums/B000000002']:[album];return {tiles:0,items:urls.map(url=>({url,actualTitle:row.query,years:[]}))};};
    api.albumPage.detail=async(item,row)=>({url:item.url,actualTitle:row.query,years:[row.query===white?1968:1990],coversQuery:true});
    api.mountAlbumCollector({});
  }
  mount(origin+'/');
  if (!initial) await actions.start(queries.join('\n'));
  else if (resume) await actions.resume();
  try {const job=await done;return {job,navigations,searches,pauses,messages};} finally {clearTimeout(timer);}
}
test('URL encoding changes on reinjection no longer pause or retry the White Album',async()=>{
  const result=await simulate({redirect:url=>url.replace(/%28/g,'(').replace(/%29/g,')').replace(/%2C/g,',')});
  assert.deepEqual(result.job.rows.map(r=>r.status),['matched','matched']);
  assert.equal(result.job.position,2);assert.deepEqual(result.pauses,[]);
  assert.deepEqual(result.searches,[white,next]);
  assert.equal(result.navigations.length,4);
});
test('persistent same-origin search redirects exhaust each destination and continue to next album',async()=>{
  const result=await simulate({redirect:url=>url.includes('/search/')&&!url.includes('Aashiqui')?origin+'/search/redirected':url});
  assert.deepEqual(result.job.rows.map(r=>r.status),['error','matched']);assert.deepEqual(result.pauses,[]);
  const failures=result.navigations.filter(url=>url.includes('/search/')&&!url.includes('Aashiqui'));
  assert.equal(failures.length,12);for(const url of new Set(failures))assert.equal(failures.filter(x=>x===url).length,2);
  assert.match(result.job.logs.join('\n'),/Navigation redirected \(attempt 2\/2\)/);
  assert.equal(result.job.rows[0].failedQueries.length,6);
});
test('blocked same-document navigation also exhausts its budget instead of pausing',async()=>{
  const result=await simulate({noReload:true,redirect:url=>url});
  assert.deepEqual(result.job.rows.map(r=>r.status),['matched','matched']);
  assert.deepEqual(result.pauses,[]);
  assert.match(result.job.logs.join('\n'),/Navigation did not reach/);
  assert.match(result.job.logs.join('\n'),/Navigation failed after 2 attempts/);
});
test('resuming an existing V2 checkpoint preserves completed rows and continues',async()=>{
  // Old cache announced search 1/3 before pausing; its format is still supported.
  const initial={id:'old',rows:[{query:'Horses, 1975',status:'review'},{query:white,status:'pending'},{query:next,status:'pending'}],position:1,active:false,cache:{['announced search '+white]:true},logs:['Old log'],revision:7};
  const result=await simulate({initial,resume:true,redirect:url=>url});
  assert.deepEqual(result.job.rows.map(r=>r.status),['review','matched','matched']);
  assert.equal(result.job.position,3);assert.equal(result.job.logs[0],'Old log');
});

test('one transient redirect is retried and then the same album is verified',async()=>{
  let first=true;
  const result=await simulate({redirect:url=>{if(first&&url.includes('/search/')){first=false;return origin+'/search/redirected';}return url;}});
  assert.deepEqual(result.job.rows.map(r=>r.status),['matched','matched']);
  assert.equal(result.navigations[0],result.navigations[1]);
  assert.deepEqual(result.pauses,[]);
});
test('an edition redirect cannot discard another verified edition',async()=>{
  let attempts=0;
  const result=await simulate({multipleEditions:true,redirect:url=>url===album&&++attempts<=2?origin+'/search/redirected':url});
  assert.deepEqual(result.job.rows.map(r=>r.status),['matched','matched']);
  assert.deepEqual(result.job.rows[0].urls,[origin+'/albums/B000000002']);
  assert.equal(result.job.rows[0].failedEditions[0].url,album);
  assert.match(result.job.rows[0].failedEditions[0].reason,/Navigation failed after 2 attempts/);
});

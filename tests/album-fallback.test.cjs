// Self-contained tests for collector query fallback and edition matching.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const source = ['features/albums/records.js', 'album-page.js', 'collector.js']
  .map(file => readFileSync(join(__dirname, '..', file), 'utf8')).join('\n');
const origin = 'https://music.amazon.in';
const url = i => origin + '/albums/B00000000' + i;
const item = (i, title, year) => ({url: url(i), actualTitle: title, years: year ? [year] : []});
const edition = (i, title, year, flags = {}) => ({url:url(i),actualTitle:title,years:year?[year]:[], ...flags});
function load(env = {}) {
  return runInNewContext(source + '\n;({albumPage, albumRecords, mountAlbumCollector})', {URL, location:{origin}, ...env});
}
async function collect(query, batches, details) {
  let actions, finish, fail;
  const done = new Promise((resolve, reject) => {finish=resolve;fail=reject;});
  const searches = [], checked = [];
  const api = load({
    parseAlbumList: text => ({rows:[{query:text}], errors:[], duplicates:0}),
    sessionStorage:{setItem(){},removeItem(){}},
    makeAlbumView(_root, handlers){actions=handlers;return {render(){},message:msg=>fail(Error(msg))};},
    chrome:{storage:{onChanged:{addListener(){}}},runtime:{sendMessage:async msg => {
      if (msg.op==='get') return {value:{job:null,owner:'none'}};
      if (msg.op==='start') return {value:{owner:'here',job:{id:'test',rows:msg.rows,cache:{},logs:[],position:0,active:true,revision:1}}};
      if (msg.op!=='save') throw Error('Unexpected request '+msg.op);
      if (!msg.job.active) finish(structuredClone(msg.job));
      return {value:{revision:msg.revision+1}};
    }}}
  });
  api.albumPage.samePage=()=>true;
  api.albumPage.search=async (q,row)=>{searches.push(q);assert.equal(row.query,query);return {tiles:0,items:batches[q]||[],observedCount:(batches[q]||[]).length};};
  api.albumPage.detail=async (entry,row)=>{assert.equal(row.query,query);checked.push(entry.url);return details[entry.url];};
  api.mountAlbumCollector({});await actions.start(query);return {job:await done,searches,checked};
}
test('Abbey Road comma/year search falls back to normalized and title-only queries, preserving all verified URLs', async()=>{
  const entries=[item(1,'Abbey Road'),item(2,'Abbey Road (Remastered)'),item(3,'Abbey Road (2019 Mix)')];
  const details=Object.fromEntries(entries.map((e,i)=>[e.url,edition(i+1,e.actualTitle,1969,{coversQuery:true})]));
  const {job,searches}=await collect('Abbey Road, 1969',{'Abbey Road':entries},details);
  assert.deepEqual(searches,['Abbey Road, 1969','Abbey Road 1969','Abbey Road']);
  assert.equal(job.rows[0].status,'matched');assert.deepEqual(job.rows[0].urls,entries.map(e=>e.url));
  assert.match(job.logs.join('\n'),/Found 3 distinct album link\(s\); 3 title candidate/);
});
test('successful first search does not issue needless fallbacks',async()=>{
  const {job,searches}=await collect('Aashiqui 1990',{'Aashiqui 1990':[item(1,'Aashiqui')]},{[url(1)]:edition(1,'Aashiqui',1990,{coversQuery:true})});
  assert.deepEqual(searches,['Aashiqui 1990']);assert.equal(job.rows[0].status,'matched');
});
test('partial matches do not prevent fallback; previously checked URLs are reused',async()=>{
  const {job,searches,checked}=await collect('Abbey Road, 1969',{'Abbey Road, 1969':[item(1,'Abbey Road (2019 Mix)')],'Abbey Road 1969':[item(1,'Abbey Road (2019 Mix)'),item(2,'Abbey Road')]},{[url(1)]:edition(1,'Abbey Road (2019 Mix)',2019,{partial:true}),[url(2)]:edition(2,'Abbey Road',1969,{coversQuery:true})});
  assert.equal(job.rows[0].status,'matched');assert.deepEqual(job.rows[0].urls,[url(2)]);assert.deepEqual(checked,[url(1),url(2)]);assert.equal(searches.length,2);
  assert.match(job.logs.join('\n'),/Additional editions require review/);
});
test('unverified edition remains review after fallback exhaustion',async()=>{
  const {job,searches}=await collect('Abbey Road, 1969',{'Abbey Road':[item(1,'Abbey Road (2019 Mix)')]},{[url(1)]:edition(1,'Abbey Road (2019 Mix)',2019,{partial:true})});
  assert.equal(searches.length,3);assert.equal(job.rows[0].status,'review');assert.equal(job.rows[0].candidates[0].url,url(1));
});
test('leading year in a film title is retained while stripping trailing release-year qualifier',async()=>{
  const {searches}=await collect('1942: A Love Story, 1994',{},{});
  assert.deepEqual(searches,['1942: A Love Story, 1994','1942: A Love Story 1994','1942: A Love Story']);
  const bare=await collect('1969',{},{});assert.deepEqual(bare.searches,['1969']);
});
test('edition title normalization does not remove sequels or arbitrary subtitles',()=>{
  const {albumPage}=load();
  for(const name of ['Abbey Road (Remastered 2009)','Abbey Road (2019 Mix)','Abbey Road (Super Deluxe Edition)','Abbey Road - 50th Anniversary Edition','Abbey Road (Deluxe)','Abbey Road: 2019 Mix','Abbey Road (2009 Remaster)']) assert.equal(albumPage.titleKey(name),'abbeyroad',name);
  for(const name of ['Abbey Road 2','Abbey Road (Tribute)','Abbey Road (Oriya)','Abbey Road: Live at Wembley']) assert.notEqual(albumPage.titleKey(name),'abbeyroad',name);
});

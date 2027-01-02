const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const match = runInNewContext(readFileSync(join(__dirname,'../features/studio/identity.js'),'utf8') + ';cueMatch');
const amazon = {provider:'amazon', market:'in'};
const song = (title, artist, extra={}) => ({title,artist,...extra});
const check = (want, have, options=amazon) => match.compare([want],[].concat(have),options).rows[0];

test('Amazon membership handles initials, reordered credits, soundtrack labels and Latin accents',()=>{
  for (const [want, saved] of [
    [song('Evening Sky','K.R. Rao, M. N. Lee'), song('Evening Sky (From "The Film")','M.N. Lee, K. R. Rao & Another')],
    [song('Midnight Road','First Singer & Guest'),song('Midnight Road (Duet)','Guest, Composer & First Singer')],
    [song('Les Étoiles','A.B. Name'), song('Les Etoiles Title Song','A. B. Name')],
    [song('Evenings','Amit Kumar Roy'),song('Evenings','Amit Kumar Roy Khan & Other Name')],
    [song('Savera','Lead Singer & Laxmi'),song('Saveraa (Studio Recording)','Lead Singer, Laxmi')],
    [song('Long Road To The Sea','Lead Singer & Guest Singer'),song('Long Road','Guest Singer & Lead Singer')],
    [song('New Beginnings','Aamir Khan, Mira Singh'),song('New Beginnings','Aamir Kumar Khan & Mira Singh')],
    [song('New Beginnings','Akash Rao, Kavita'),song('New Beginnings','Akash Rao & Kavita Joshi')],
    [song('Song (feat. Guest)','Singer'),song('Song','Singer [feat. Guest]')],
  ]) {
    const row=check(want,saved);
    assert.equal(row.status,'Already present',want.title);
    assert.equal(row.record,saved);
    assert.equal(row.selected,false);
  }
});

test('Uncertain saved songs stay visible, out of automatic lookup and retain the candidate',()=>{
  for (const [want,saved] of [
    [song('Morning Rain','One Singer'),song('Morning Rain','Another Singer')],
    [song('Morning Rain','Same Artist'),song('Morning Rain Radio Edit','Same Artist')],
    [song('Morning Rain','Same Artist'),song('Morning Rain (Live)','Same Artist')],
    [song('Morning Rain','Same Artist'),song('Morning Rain (Remix)','Same Artist')],
    [song('Morning Rain (Duet)','Same Artist'),song('Morning Rain','Same Artist')],
    [song('Morning Rain','Same Artist, Second Singer'),song('Morning Rain','Same Artist')],
    [song('Morning Rain','Same Artist'),song('Morning','Same Artist')],
    [song('Morning Rain','Same Artist, Second Singer'),song('Morning Rain (Male)','Same Artist, Second Singer')],
    [song('Morning Rain (feat. Guest)','One Singer, Two Singer'),song('Morning Rain','One Singer & Two Singer')],
    [song('Morning Rain','Same Artist'),song('Morning Rain','Same Musician')],
  ]) {
    const r=check(want,saved);
    assert.equal(r.status,'Review',saved.title);
    assert.equal(r.selected,false);
    assert.equal(r.candidates[0].record,saved);
    assert.equal(r.candidates[0].savedCandidate,true);
    assert.ok(!r.record);
  }
});

test('Equal saved releases prove membership without relaxing catalog or Strict ranking',()=>{
  const request = song('Rain','One Singer');
  const many = [song('Rain','One Singer, Other',{id:'A'}),song('Rain','One Singer',{id:'B'})];
  assert.equal(check(request,many).record.id,'B');
  assert.equal(check(request,many.toReversed()).record.id,'B');
  assert.equal(check(request,many,{...amazon,strict:true}).status,'Review');
  assert.equal(check(request,many,{provider:'youtube'}).status,'Review');
  assert.equal(match.rank(request,many,amazon).record,null);
  assert.equal(check({...request,...amazon,trackId:'A'},many).record.id,'A');
  assert.equal(check({...request,...amazon,trackId:'C'},many).status,'Missing');
});

test('Alternate spelling never overrides explicit metadata, recording identity or media type',()=>{
  const request = song('Savera','One Singer'), saved = song('Saveraa','One Singer');
  assert.equal(match.rank(request,[saved],amazon).record,null);
  assert.equal(check(request,saved).status,'Already present');
  for (const [left,right] of [
    [{...amazon,trackId:'A'},{id:'B'}], [{isrc:'USABC2300001'},{isrc:'USABC2300002'}],
    [{year:1999},{year:2000}], [{language:'Hindi'},{language:'Tamil'}],
    [{duration:'03:18'},{duration:'05:19'}], [{album:'Long ago'},{album:'New music'}],
    [{explicit:'yes'},{explicit:'no'}], [{version:'demo'},{version:'studio'}],
    [{},{releaseType:'Video'}], [{},{type:'podcast'}],
  ]) assert.ok(!check({...request,...left},{...saved,...right}).record);
  assert.ok(!check(request,saved,{...amazon,strict:true}).record);
  assert.ok(!check(request,saved,{provider:'youtube'}).record);
});

test('Genuine absences, part numbers and a shared surname never become saved matches',()=>{
  const inventory = [song('Movement 1','Artist'),song('Blue Water','Mary King'),song('Rain','Artist')];
  const missing = [song('Movement 2','Artist'),song('Other work','Mary King'),song('Green River','Artist')];
  const before=JSON.stringify(inventory);
  for (const s of missing) {
    assert.equal(check(s,inventory).status,'Missing');
    assert.equal(check(s,inventory).selected,true);
    assert.equal(check(s,inventory,{...amazon,partial:true}).selected,false);
  }
  assert.ok(!check(song('Blue Water','Martin King'),inventory).record);
  assert.ok(!check(song('Blue Water',''),inventory).record);
  assert.equal(JSON.stringify(inventory),before);
});

test('One recording cannot satisfy multiple independent requests as new matches',()=>{
  const saved=song('Another Sky','A. B. Rao',{id:'B900000001'});
  const want=song('Another Sky','A.B. Rao');
  const result=match.compare([want,want,saved],[saved],amazon);
  assert.equal(result.rows.map(r=>r.status).join(','),'Already present,Duplicate,Duplicate');
  assert.equal(result.extras.length,0);
  assert.ok(result.rows.every(r=>!r.selected));
});

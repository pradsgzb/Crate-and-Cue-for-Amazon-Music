const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const scripts = ['ui/activity.js', 'features/playlists/input.js']
  .map(file => readFileSync(join(__dirname, '..', file), 'utf8'));
const api = runInNewContext([...scripts, 'playlistInput'].join('\n'));
function parse(text, options) {
  return JSON.parse(JSON.stringify(api.parse(api.inspect(text), options)));
}

test('mixed song rows retain optional artist and year independently', () => {
  const {input} = parse('Night Drive\n1. Happy, Pharrell Williams, 2013\r\n• Stay; Rihanna\n- Dreams | 1977\nYellow\nGo,,2001', {firstRow:true});
  assert.deepEqual(input, {albumName:'Night Drive', songs:[
    {songName:'Happy', artistName:'Pharrell Williams', year:'2013'},
    {songName:'Stay', artistName:'Rihanna'}, {songName:'Dreams', year:'1977'},
    {songName:'Yellow'}, {songName:'Go', year:'2001'}
  ]});
});

test('a Markdown name row is detected and comma-separated credits remain in one cell', () => {
  const text = '\uFEFF| Khushiyon Ka Safar | |\r\n| :--- | ---: |\r\n\r\n| Shape of You | Ed Sheeran |\r\n| Pipe\\|Organ | A, B & C |';
  assert.equal(api.inspect(text).suggestsName, true);
  const {input, spans} = parse(text, {firstRow:true});
  assert.equal(input.albumName, 'Khushiyon Ka Safar');
  assert.deepEqual(input.songs, [{songName:'Shape of You', artistName:'Ed Sheeran'}, {songName:'Pipe|Organ', artistName:'A, B & C'}]);
  assert.deepEqual(spans.map(pair => text.slice(...pair)), ['| Shape of You | Ed Sheeran |', '| Pipe\\|Organ | A, B & C |']);
});

test('title-list mode resolves the two-field ambiguity and highlights each original token', () => {
  const text = 'Happy, Yellow\n"One, Two", "She said ""Go"""';
  const {input, spans} = parse(text, {name:' Radio ', mode:'titles'});
  assert.deepEqual(input, {albumName:'Radio', songs:['Happy','Yellow','One, Two','She said "Go"'].map(songName => ({songName}))});
  assert.deepEqual(spans.map(pair => text.slice(...pair)), ['Happy','Yellow','"One, Two"','"She said ""Go"""']);
  assert.deepEqual(parse('Happy, Yellow').input.songs, [{songName:'Happy', artistName:'Yellow'}]);
});

test('reordered headings preserve empty spreadsheet cells and distinguish numeric artists', () => {
  const {input} = parse('Artist\tTitle\tRelease Year\n1975\tLights\t\n\tStay\t2012', {name:'Numeric'});
  assert.deepEqual(input.songs, [{songName:'Lights',artistName:'1975'}, {songName:'Stay',year:'2012'}]);
  assert.equal(api.inspect('| Song | Artist |\n|---|---|\n| Rise | A |').suggestsName, false);
  assert.deepEqual(parse('Title;Artist;Year\nOne, Two').input.songs, [{songName:'One, Two'}]);
});

test('the typed name never consumes a song, and the checked first row overrides it', () => {
  assert.equal(parse('Drift').input.albumName, '');
  const text = 'Night, Day\nFirst\nSecond';
  assert.deepEqual(parse(text, {firstRow:true, name:'Unused'}).input, {albumName:'Night, Day', songs:[{songName:'First'},{songName:'Second'}]});
  assert.equal(parse('First\nSecond', {name:'My Radio'}).input.songs.length, 2);
  assert.equal(parse('"Night, Day",,\nFirst', {firstRow:true}).input.albumName, 'Night, Day');
});

test('JSON keeps albumName and exact object ranges, even inside code fences', () => {
  const fence = String.fromCharCode(96).repeat(3);
  const text = '\n' + fence + 'json\r\n{"albumName":"Legacy","songs":[{ "songName":"Song", "artistName":"Artist" }]}\r\n' + fence;
  const {input, spans} = parse(text, {firstRow:true, name:'Ignored', mode:'titles'});
  assert.equal(input.albumName, 'Legacy');
  assert.deepEqual(JSON.parse(text.slice(...spans[0])), input.songs[0]);
  assert.equal(api.inspect(text).json, true);
  assert.throws(() => parse('{"albumName":'), /Invalid JSON/);
  assert.throws(() => parse('{"albumName":"Test","songs":[{"songName":"Test","year":[2014]}]}'), /four-digit release year/);
  const mixed = {albumName:'Test', songs:[null, {songName:'Valid'}]};
  assert.deepEqual(parse(JSON.stringify(mixed)).input, mixed);
});

test('malformed text identifies the physical line before import', () => {
  for (const [text, expected] of [
    ['OK\r\n\r\nNo, Artist, 21', /Line 3.*four-digit year/],
    ['OK\n"unfinished', /Line 2.*quote/],
    ['| Name | Extra |\nSong', /name row/],
    ['Song, Artist, 2020, Extra', /Line 1.*Comma-separated titles/],
    ['Song, Artist\n, Missing', /Line 2.*song title/]
  ]) assert.throws(() => parse(text, {firstRow:text.startsWith('|')}), expected);
  assert.throws(() => parse('First,,Second', {mode:'titles'}), /empty/);
});

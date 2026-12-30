'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const origin = 'https://music.youtube.com';
const scripts = JSON.parse(read('manifest.json'))
  .content_scripts.filter((g) => g.matches.includes(origin + '/*'))
  .flatMap((g) => g.js);
const code = scripts
  .filter((s) => s !== 'app.js' && !s.endsWith('appearance.js'))
  .map(read)
  .join('\n;\n');
const { yt, albums, service, provider, records, playlistInput } = vm.runInNewContext(
  code +
    '\n;({yt:youtubeImport,albums:youtubeAlbums,service:youtubePlaylistService,provider:CueProviders.get(),records:albumRecords,playlistInput})',
  { URL, location: new URL(origin), setTimeout }
);
const song = (id, artists = 'ABBA', year = '', title = 'Dancing Queen') => ({
  type: 'song',
  trackId: id,
  title,
  artists,
  year,
});
const row = { songName: 'Dancing Queen', artistName: 'ABBA', year: '1976' };
test('YouTube prefers the correct dated recording and rejects conflicting editions', () => {
  const list = [
    song('live', 'ABBA', '1976', 'Dancing Queen (Live)'),
    song('wrong', 'ABBA', '2015'),
    song('other', 'Cover', '1976'),
    song('undated'),
    song('right', 'ABBA', '1976'),
  ];
  assert.equal(yt.select(row, list, true).record.trackId, 'right');
  assert.equal(yt.select(row, list.slice(0, 3), true).record, undefined);
  assert.equal(yt.select(row, [song('a')], true).unlisted, true);
  assert.equal(yt.select(row, [song('a')], false).record, undefined);
  assert.equal(yt.select(row, [song('a'), song('b')], true).record, undefined);
});
test('YouTube filters explicit videos and preserves title-only search order', () => {
  const songs = [{ ...song('v'), releaseType: 'Video' }, song('first'), song('second')];
  assert.equal(yt.select({ songName: row.songName }, songs, false).record.trackId, 'first');
  assert.equal(yt.select({ ...row, artistName: 'Abb' }, songs, true).record, undefined);
});
test('playlist JSON preserves commas and spans, including unnamed lists', () => {
  for (const [body, named] of [
    ['[{"title":"Foo, bar","artist":"Example"}]', false],
    ['{"albumName":"Night","songs":[{"songName":"Foo, bar"}]}', true],
  ]) {
    const parsed = service.json(playlistInput.inspect(body));
    assert.equal(parsed.named, named);
    const result = parsed.parse('Morning');
    assert.equal(result.input.albumName, named ? 'Night' : 'Morning');
    assert.equal(result.input.songs[0].songName, 'Foo, bar');
    assert.match(body.slice(...result.spans[0]), /Foo, bar/);
  }
});
test('playlist URLs, albums and watch IDs preserve identity and enforce the player origin', () => {
  assert.equal(provider.route('browse/VLPLabC', origin).url, origin + '/playlist?list=PLabC');
  assert.equal(provider.route('/playlist?list=OLAK5uy_123', origin).type, 'albums');
  assert.equal(provider.route('https://music.youtube.com:8080/watch?v=abcdefghijk', origin), null);
  assert.equal(provider.route('https://other.example/playlist?list=PLx', origin), null);
  assert.equal(provider.route('https://test@music.youtube.com/playlist?list=PLx', origin), null);
  assert.equal(service.validDestination(new URL(origin + '/playlist?list=OLAK5uy_123')), false);
  assert.equal(yt.songKey({ songName: origin + '/watch?v=AbCdEFghijk&list=PLx' }), 'AbCdEFghijk');
  assert.notEqual(
    records.key({ query: origin + '/browse/MPREa' }),
    records.key({ query: origin + '/browse/MPREA' })
  );
});
test('album alternatives retain exact URLs and the original search first', () => {
  const url = origin + '/browse/MPREa';
  assert.deepEqual([...albums.searchQueries(url)], [url]);
  assert.throws(() => albums.searchQueries(origin + '/watch?v=abcdefghijk'), /album URL/);
  const q = 'The Beatles (The White Album), 1968';
  const options = albums.searchQueries(q);
  assert.equal(options[0], q);
  assert.ok(options.includes('The White Album'));
  assert.equal(options.length, new Set(options).size);
});
test('YouTube and Amazon share the form and collector but have separate write adapters', () => {
  const groups = JSON.parse(read('manifest.json')).content_scripts;
  const scriptsFor = (site) => groups.filter((g) => g.matches.includes(site + '/*')).flatMap((g) => g.js);
  const amazon = scriptsFor('https://music.amazon.com');
  for (const file of [
    'features/albums/view.js',
    'collector.js',
    'features/playlists/view.js',
    'features/playlists/failures.js',
  ]) {
    assert.ok(scripts.includes(file) && amazon.includes(file));
  }
  assert.ok(!amazon.includes('features/youtube/workflows.js'));
  assert.ok(!scripts.includes('features/playlists/importer.js'));
});

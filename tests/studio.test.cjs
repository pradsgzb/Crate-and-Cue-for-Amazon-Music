const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const sources = [
  'providers/registry.js',
  'features/studio/identity.js',
  'features/studio/formats.js',
  'core/studio-worker.js',
];
function load(extra = {}) {
  return vm.runInNewContext(
    sources.map(read).join('\n;\n') + '\n;({m:cueMatch,f:cueFormats,w:cueStudioWorker,registry:cueSources})',
    {
      URL,
      TextEncoder,
      Uint8Array,
      DataView,
      atob,
      crypto,
      XLSX: require('../vendor/xlsx.full.min.js'),
      ...extra,
    }
  );
}
const { m, f, w } = load();
const song = (title, artist = 'Asha Vale', extra = {}) => ({ title, artist, ...extra });
test('unique exact, reordered duet and Indic marks, original editions, artist identity and ties', () => {
  const req = song('संध्या गीत', 'आर्या & Sara');
  assert.equal(m.rank(req, [song('संध्या गीत', 'Sara; आर्या')]).score, 100);
  for (const bad of [
    song('संध्या गीत', 'Sara'),
    song('संध्या गीत (Live)', 'Sara & आर्या'),
    song('संध्या गीत', 'Sara & आर्य'),
  ])
    assert.ok(!m.rank(req, [bad]).record);
  assert.ok(!m.rank(song('Rain'), [song('Rain'), song('Rain')]).record);
  assert.ok(!m.rank(song('Rain', ''), [song('Rain')]).record);
  assert.ok(!m.rank({ ...song('Rain'), year: '1998' }, [song('Rain')]).record);
  assert.ok(
    !m.rank({ ...song('Rain'), durationMs: 180000 }, [{ ...song('Rain'), durationMs: 220000 }]).record
  );
  for (const suffix of [
    ' (Live)',
    ' [Cover]',
    ' - Karaoke',
    ' (Remix)',
    ' Part 2',
    ' - Acoustic',
    ' (Instrumental)',
  ])
    assert.equal(m.rank(song('Rain'), [song('Rain' + suffix)]).record, null);
});
test('recording IDs are case-sensitive and scoped to destination, including Amazon region', () => {
  const yt = { provider: 'youtube', trackId: 'AbC', title: 'Blue', artist: 'X' };
  assert.equal(m.rank(yt, [yt]).reason, 'Same recording ID');
  assert.equal(m.rank(yt, [{ ...yt, trackId: 'abc' }]).record, null);
  assert.ok(!m.rank(yt, [{ ...yt, provider: 'amazon', artist: 'Y' }]).record);
  assert.notEqual(
    m.identity({ ...yt, provider: 'amazon', market: 'in' }),
    m.identity({ ...yt, provider: 'amazon', market: 'com' })
  );
});
test('comparison is read only, scopes duplicates to one group and blocks partial negatives', () => {
  const a = song('A', 'Singer', { provider: 'youtube', trackId: 'abc' }),
    b = song('B'),
    x = song('X'),
    c = song('C');
  const inventory = [a, b, x],
    request = [a, b, c, c, song('D', ''), song('F')];
  const original = JSON.stringify(inventory);
  const d = m.compare(request, inventory);
  assert.equal(
    d.rows.map((r) => r.status).join(','),
    'Already present,Already present,Missing,Duplicate,Review,Missing'
  );
  assert.equal(d.extras.length, 1);
  assert.equal(d.extras[0].song, x);
  assert.equal(JSON.stringify(inventory), original);
  assert.equal(m.compare([c], inventory, { partial: true }).rows[0].status, 'Review');
  assert.equal(m.compare([c], inventory.concat(c)).rows[0].status, 'Already present');
  assert.equal(m.compare([c], []).rows[0].status, 'Missing');
});
test('legacy, grouped and v2 JSON, CSV, multiline fields and custom mapping', () => {
  assert.equal(
    f.parse('{"albumName":"Kitchen","songs":[{"songName":"First","artistName":"Name"}]}')[0].name,
    'Kitchen'
  );
  const list = f.parse(
    '[{"playlistName":"A","songs":["First"]},{"name":"B","tracks":[{"title":"City","artists":["A","B"]}]}]'
  );
  assert.equal(list.length, 2);
  assert.equal(list[1].songs[0].artistName, 'A, B');
  const batches = f.parse(
    'Playlist,Title,Artist,Year,Duration\nA,"Rain, Again","Doe, A",2022,03:23\nB,"two\nlines",X,,'
  );
  assert.equal(batches.length, 2);
  assert.equal(batches[0].songs[0].durationMs, 203000);
  assert.equal(batches[1].songs[0].songName, 'two\nlines');
  assert.equal(f.parse('A\tB', { mapping: 'Artist,Title', name: 'Test' })[0].songs[0].songName, 'B');
  assert.equal(f.parse('[Playlist: A]\nX, A\n[Playlist: B]\nY, B').length, 2);
  assert.equal(f.parse('| Title | Artist |\n| --- | --- |\n| Hello | X |')[0].songs[0].artistName, 'X');
  assert.equal(f.parse('Singer – Song', { order: 'artist' })[0].songs[0].songName, 'Song');
  assert.throws(() => f.parse('{"schemaVersion":7,"playlists":[]}'));
  assert.throws(() => f.parse('"unclosed,field'));
  assert.match(f.csv([['=SUM(1,2)']]), /^"'/);
});
test('Excel links playlist keys, keeps string IDs, rejects formula cells and invalid files', () => {
  const bytes = w.workbook({
    action: 'write',
    sheets: [
      {
        name: 'Playlists',
        rows: [
          ['PlaylistKey', 'Playlist'],
          ['abc', 'Kitchen'],
        ],
      },
      {
        name: 'Tracks',
        rows: [
          ['PlaylistKey', 'Title', 'Artist', 'TrackID'],
          ['abc', 'Rose', 'One', '000123'],
        ],
      },
    ],
  });
  const parsed = f.sheets(w.workbook({ bytes }));
  assert.equal(parsed[0].name, 'Kitchen');
  assert.equal(parsed[0].songs[0].trackId, '000123');
  const lib = require('../vendor/xlsx.full.min.js'),
    book = lib.utils.book_new();
  lib.utils.book_append_sheet(book, { A1: { f: '1+1', t: 'n', v: 2 }, '!ref': 'A1' }, 'Names');
  assert.throws(
    () => w.workbook({ bytes: lib.write(book, { type: 'base64', bookType: 'xlsx' }) }),
    /formula|Paste values/
  );
  const legacy = lib.utils.book_new();
  lib.utils.book_append_sheet(
    legacy,
    lib.utils.aoa_to_sheet([
      ['Title', 'Artist'],
      ['One', 'Singer'],
    ]),
    'Legacy'
  );
  const old = w.workbook({ bytes: lib.write(legacy, { type: 'base64', bookType: 'xls' }) });
  assert.equal(f.sheets(old)[0].songs[0].songName, 'One');
  assert.throws(() => w.workbook({ bytes: btoa('not valid') }));
});
test('versioned transfer plans require a selected snapshot and respect create/compare rules', () => {
  const src = f.group({ name: 'Source', key: 'saved', songs: ['Track'] });
  const data = {
    schemaVersion: 2,
    transfers: [
      {
        source: { fileKey: 'saved' },
        target: { provider: 'youtube', name: 'Destination' },
        mode: 'compareOnly',
      },
    ],
  };
  assert.throws(() => f.json(data));
  const job = f.json(data, { sources: [src] })[0];
  assert.equal(job.mode, 'compareOnly');
  assert.equal(job.target.provider, 'youtube');
});
test('20 directed transfer routes preserve metadata, isolate the destination and strip foreign fields', async () => {
  const staged = [],
    opened = [];
  const { w, registry } = load({
    chrome: { tabs: { create: async () => ({ id: 17 }), update: async (id, o) => opened.push(o) } },
    cueWorker: {
      handle: async (msg, id, origin) =>
        staged.push({ id, origin, packet: JSON.parse(msg.values['studio.inbox']) }),
    },
  });
  const sites = registry.definitions.map((p) => p.origins[0]);
  for (const src of sites)
    for (const dest of sites)
      if (src !== dest) {
        await w.transfer(
          { origin: dest, groups: [{ name: 'List', songs: [{ songName: 'Test', cookie: 'never' }] }] },
          { url: src }
        );
        const { id, origin, packet } = staged.at(-1);
        assert.equal(id, 17);
        assert.equal(origin, dest);
        assert.equal(new URL(opened.at(-1).url).origin, dest);
        assert.equal(packet.groups[0].target.provider, registry.detect(dest).id);
        assert.equal(packet.groups[0].songs[0].cookie, undefined);
      }
  assert.equal(staged.length, 20);
  await assert.rejects(
    w.transfer({ origin: 'https://music.youtube.com.invalid', groups: [{}] }, { url: sites[0] })
  );
});

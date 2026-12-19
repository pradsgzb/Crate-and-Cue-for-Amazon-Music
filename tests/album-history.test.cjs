// Run with node --test tests/album-history.test.cjs from the extension folder.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const controller = readFileSync(join(__dirname, '..', 'collector.js'), 'utf8');
const url = 'https://music.amazon.in/albums/B000000001';
const rows = [{title: 'Example', year: 2001, status: 'matched', url}];
const saved = {id: 'saved', revision: 8, active: false, rows, position: 1, logs: ['Finished']};
const tick = () => new Promise(resolve => setImmediate(resolve));

function load({job = null, oldRows = []} = {}) {
  const state = {display: null, reviewing: false, messages: [], requests: []};
  const env = {
    localStorage: {getItem: key => key.endsWith('.v3') ? JSON.stringify(oldRows) : null},
    chrome: {
      storage: {onChanged: {addListener() {}}},
      runtime: {sendMessage: async ({op}) => {
        state.requests.push(op);
        assert.equal(op, 'get');
        return {value: {job, owner: 'none'}};
      }}
    },
    albumPage: {albumUrl: s => s},
    makeAlbumView(_root, actions, draftChanged) {
      Object.assign(state, {actions, draftChanged});
      return {
        render(_saved, _owner, display, reviewing) { Object.assign(state, {display, reviewing}); },
        message(text) { state.messages.push(text); }
      };
    }
  };
  state.panel = runInNewContext(controller + '\nmountAlbumCollector({});', env);
  state.output = () => structuredClone(state.display?.rows || []);
  return state;
}

test('a saved job is displayed only after an explicit request', async () => {
  const ui = load({job: saved});
  ui.panel.onOpen(); await tick();
  assert.equal(ui.display, null);
  assert.deepEqual(ui.output(), []);
  await ui.actions.history();
  assert.deepEqual(ui.output(), rows);
  assert.equal(ui.reviewing, true);
  ui.draftChanged();
  assert.deepEqual(ui.output(), []);
  await ui.actions.history();
  ui.panel.onOpen(); await tick();
  assert.deepEqual(ui.output(), []);
  assert.ok(ui.requests.every(op => op === 'get'));
});

test('legacy matches are recoverable without seeding new runs', async () => {
  const ui = load({oldRows: rows});
  await tick();
  assert.deepEqual(ui.output(), []);
  await ui.actions.history();
  assert.deepEqual(ui.output(), rows);
  ui.draftChanged();
  assert.deepEqual(ui.output(), []);
});

test('explicit history with no saved data leaves the output empty', async () => {
  const ui = load();
  await ui.actions.history();
  assert.deepEqual(ui.output(), []);
  assert.match(ui.messages.at(-1), /No saved album results/);
});

test('matched exports label each album and keep bare URLs available for existing workflows', () => {
  const records = runInNewContext(readFileSync(join(__dirname, '..', 'features/albums/records.js'), 'utf8') + '\nalbumRecords');
  const other = {title: 'Another title', year: 2002, status: 'matched', url};
  const sample = [...rows, other, {title: 'Wrong edition', year: 1999, status: 'review', url}];
  assert.deepEqual(Array.from(records.matchedLines(sample)), [url + ' — Example (2001)', url + ' — Another title (2002)']);
  assert.deepEqual(Array.from(records.matchedLines(sample, true)), [url]);
  assert.deepEqual(Array.from(records.matchedLines([{status: 'matched', url}])), [url]);
});

test('multi-edition exports deduplicate URLs while retaining legacy results and input labels', () => {
  const records = runInNewContext(readFileSync(join(__dirname, '..', 'features/albums/records.js'), 'utf8') + '\nalbumRecords');
  const second = 'https://music.amazon.in/albums/B074QMC1Q2';
  const multi = {query:'Aashiqui 1990',status:'matched',url,urls:[url,second,url]};
  assert.deepEqual(Array.from(records.matchedLines([multi,...rows],true)),[url,second]);
  assert.deepEqual(Array.from(records.matchedLines([multi])),[url+' — Aashiqui 1990',second+' — Aashiqui 1990']);
});

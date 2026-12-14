'use strict';

function makeAlbumView(root, actions, onDraftChange) {
  root.innerHTML = `
    <div class="field-card album-input">
      <div class="field-heading">
        <label for="albums">Album search text</label>
        <button type="button" class="utility" id="formats" aria-expanded="false" aria-controls="format-help">Formats</button>
      </div>
      <p id="format-help" class="hint help" hidden>Enter one search per line. Use any text, including a title alone or a title with an artist or year. Commas stay in the search. Grouped Title (Year) lists and JSON arrays with “Album Name” also work.</p>
      <textarea id="albums" spellcheck="false" placeholder="Thanda Thanda Pani, Baba Sehgal&#10;Devdas, 2002&#10;Made in India"></textarea>
      <label class="check-option"><input type="checkbox" id="skipProcessed"> Skip previously processed albums</label>
      <div class="actions">
        <button class="primary" id="start">Start new list</button>
        <button class="primary" id="resume">Resume</button>
        <button id="pause">Pause</button>
        <button id="history">View saved results</button>
      </div>
      <div class="status-line"><div id="status" class="status" role="status"></div></div>
      <progress id="album-progress" aria-label="Album collection progress" hidden></progress>
      <small class="progress-label" id="album-percent" hidden></small>
      <div id="message" class="message" role="status"></div>
    </div>
    <div class="field-card album-results">
      <div class="field-heading"><label for="urls">Matched album URLs</label><button class="utility" id="copy">Copy list</button></div>
      <select id="matchFormat" aria-label="Matched list format"><option value="labeled">URL — Search text</option><option value="plain">URLs only</option></select>
      <textarea id="urls" readonly spellcheck="false" placeholder="Matched links appear here."></textarea>
    </div>
    <div class="field-card album-failed" id="failedCard" hidden>
      <div class="field-heading"><label for="failedAlbums">Failed albums</label><button class="utility" id="copyFailed">Copy list</button></div>
      <div class="actions"><select id="outcome" aria-label="Failed album outcome">
        <option value="all">All unresolved</option><option value="error">Errors</option>
        <option value="no match">No match</option><option value="review">Needs review</option>
      </select><button id="retryFailed" hidden>Retry listed</button></div>
      <textarea id="failedAlbums" readonly spellcheck="false" placeholder="No albums in this selection."></textarea>
    </div>
    <div class="field-card album-log">
      <div class="field-heading"><label for="logs">Detailed log</label><div class="actions"><button class="utility" id="copyLog">Copy log</button><button class="utility" id="clearLog">Clear log</button></div></div>
      <textarea id="logs" readonly spellcheck="false" placeholder="Searches and match decisions appear here."></textarea>
    </div>`;
  const el = id => root.querySelector('#' + id);
  const message = value => { el('message').textContent = value; };
  const showLog = followingLog(el('logs'));
  const highlight = activeInput(el('albums'));
  let source;
  function currentAlbum(job) {
    const row = job?.rows[job.position];
    if (!row || row.status !== 'pending') { highlight('', null); return; }
    const draft = el('albums').value;
    if (source?.id !== job.id || source.draft !== draft) {
      const spans = new Map();
      parseAlbumList(draft, (key, span) => spans.set(key, span));
      let text = draft;
      // A resumed job may belong to an older draft or a different tab.
      if (!job.rows.every(r => spans.has(albumRecords.key(r)))) {
        text = job.rows.map(albumRecords.label).join('\n');
        spans.clear();
        let offset = 0;
        for (const r of job.rows) {
          const end = offset + albumRecords.label(r).length;
          spans.set(albumRecords.key(r), [offset, end]); offset = end + 1;
        }
      }
      source = {id: job.id, draft, text, spans};
    }
    highlight(source.text, source.spans.get(albumRecords.key(row)));
  }
  el('formats').onclick = () => {
    const help = el('format-help');
    help.hidden = !help.hidden;
    el('formats').setAttribute('aria-expanded', String(!help.hidden));
  };
  const draft = 'amazonMusic.albumCollector.panel4.draft';
  const skipKey = 'amazonMusic.albumCollector.skipProcessed';
  el('skipProcessed').checked = localStorage.getItem(skipKey) === 'true';
  el('skipProcessed').onchange = () => localStorage.setItem(skipKey, String(el('skipProcessed').checked));
  el('albums').value = localStorage.getItem(draft) || '';
  el('albums').oninput = () => { localStorage.setItem(draft, el('albums').value); message(''); onDraftChange(); };
  const handlers = {...actions, start: () => actions.start(el('albums').value, el('skipProcessed').checked),
    retryFailed: () => actions.retryFailed(el('outcome').value)};
  for (const [id, fn] of Object.entries(handlers)) {
    el(id).onclick = async () => {
      try { message(''); await fn(); }
      catch (e) { message(e.message); }
    };
  }
  el('copy').onclick = () => copyMusicText(el('urls'), message);
  el('copyFailed').onclick = () => copyMusicText(el('failedAlbums'), message);
  el('copyLog').onclick = () => copyMusicText(el('logs'), message);
  const outcomes = Array.from(el('outcome').options, option => ({option, label: option.textContent}));
  let currentRows = [], canRetry = false;
  function showMatches() {
    const text = albumRecords.matchedLines(currentRows, el('matchFormat').value === 'plain').join('\n');
    if (el('urls').value !== text) el('urls').value = text;
    el('copy').disabled = !text;
  }
  function showFailures() {
    const failed = currentRows.filter(row => albumRecords.failed(row));
    el('failedCard').hidden = !failed.length;
    const select = el('outcome');
    for (const {option, label} of outcomes) {
      const count = failed.filter(row => albumRecords.failed(row, option.value)).length;
      const text = label + ' (' + count + ')';
      if (option.textContent !== text) option.textContent = text;
    }
    const listed = failed.filter(row => albumRecords.failed(row, select.value));
    const text = listed.map(albumRecords.label).join('\n');
    if (el('failedAlbums').value !== text) el('failedAlbums').value = text;
    el('copyFailed').disabled = !listed.length;
    const retry = el('retryFailed');
    retry.hidden = !canRetry || !listed.length;
    retry.textContent = 'Retry listed (' + listed.length + ')';
  }
  for (const [id, update] of [['matchFormat', showMatches], ['outcome', showFailures]]) {
    const select = el(id), key = 'amazonMusic.albumCollector.' + id;
    const previous = sessionStorage.getItem(key);
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
    select.onchange = () => { sessionStorage.setItem(key, select.value); update(); };
  }
  return {message, render(saved, owner, display, reviewing) {
    const rows = display?.rows || [];
    currentRows = rows;
    const urlCount = albumRecords.matchedLines(rows, true).length;
    const running = saved?.active && owner === 'here';
    const busy = running || owner === 'other';
    const canResume = saved && !busy && saved.position < saved.rows.length;
    el('start').hidden = Boolean(busy);
    el('start').classList.toggle('primary', !canResume);
    el('albums').readOnly = Boolean(busy);
    el('skipProcessed').disabled = Boolean(busy);
    el('pause').hidden = !running;
    el('resume').hidden = !canResume;
    el('history').hidden = Boolean(running);
    canRetry = display && display === saved && !busy && !saved.active && saved.position === rows.length;
    showMatches();
    showFailures();
    el('copyLog').disabled = !display?.logs?.length;
    el('clearLog').disabled = el('copyLog').disabled || owner === 'other';
    currentAlbum(running && display === saved ? saved : null);
    const mode = reviewing ? 'Saved results' : running ? 'Running' : display?.position === rows.length ? 'Finished' : 'Paused';
    const processed = rows.filter(row => row.status && row.status !== 'pending').length;
    const reused = rows.filter(row => row.reused).length;
    const status = display ? mode + ' · ' + processed + '/' + rows.length + ' processed · ' + urlCount + ' URLs' + (reused ? ' · ' + reused + ' reused' : '')
      : owner === 'other' ? 'Running in another tab' : 'Ready';
    if (el('status').textContent !== status) el('status').textContent = status;
    el('status').parentElement.dataset.active = String(Boolean(running));
    runProgress(el('album-progress'), el('album-percent'), processed, rows.length);
    showLog((display?.logs || []).join('\n'), display?.id || '');
  }};
}

'use strict';

function makeAlbumView(root, actions, onDraftChange) {
  root.innerHTML = `
    <div class="field-card album-input">
      <div class="field-heading">
        <label for="albums">Album names and years</label>
        <button type="button" class="utility" id="formats" aria-expanded="false" aria-controls="format-help">Formats</button>
      </div>
      <p id="format-help" class="hint help" hidden>Paste one title and year per line, separated by a comma, pipe, semicolon, or tab. Title (Year) lists, Markdown groups, and JSON arrays with “Album Name” and “Year” also work.</p>
      <textarea id="albums" spellcheck="false" placeholder="Devdas, 1955&#10;Devdas, 2002"></textarea>
      <div class="actions">
        <button class="primary" id="start">Start new list</button>
        <button class="primary" id="resume">Resume</button>
        <button id="retryErrors" hidden>Retry errors</button>
        <button id="pause">Pause</button>
        <button id="history">View saved results</button>
      </div>
      <div class="status-line"><div id="status" class="status" role="status"></div></div>
      <progress id="album-progress" aria-label="Album collection progress" hidden></progress>
      <div id="message" class="message" role="status"></div>
    </div>
    <div class="field-card album-results">
      <div class="field-heading"><label for="urls">Matched album URLs</label><button class="utility" id="copy">Copy URLs</button></div>
      <textarea id="urls" readonly spellcheck="false" placeholder="Matched links appear here."></textarea>
    </div>
    <div class="field-card album-log">
      <div class="field-heading"><label for="logs">Detailed log</label><button class="utility" id="copyLog">Copy log</button></div>
      <textarea id="logs" readonly spellcheck="false" placeholder="Searches and match decisions appear here."></textarea>
    </div>`;
  const el = id => root.querySelector('#' + id);
  const message = value => { el('message').textContent = value; };
  el('formats').onclick = () => {
    const help = el('format-help');
    help.hidden = !help.hidden;
    el('formats').setAttribute('aria-expanded', String(!help.hidden));
  };
  const draft = 'amazonMusic.albumCollector.panel4.draft';
  el('albums').value = localStorage.getItem(draft) || '';
  el('albums').oninput = () => { localStorage.setItem(draft, el('albums').value); message(''); onDraftChange(); };
  for (const [id, fn] of Object.entries(actions)) {
    el(id).onclick = async () => {
      try { message(''); await fn(el('albums').value); }
      catch (e) { message(e.message); }
    };
  }
  el('copy').onclick = () => copyMusicText(el('urls'), message);
  el('copyLog').onclick = () => copyMusicText(el('logs'), message);
  return {message, render(saved, owner, display, reviewing) {
    const rows = display?.rows || [];
    const urls = [...new Set(rows.filter(row => row.status === 'matched').map(row => row.url))];
    const running = saved?.active && owner === 'here';
    const busy = running || owner === 'other';
    const canResume = saved && !busy && saved.position < saved.rows.length;
    el('start').hidden = Boolean(busy);
    el('start').classList.toggle('primary', !canResume);
    el('albums').readOnly = Boolean(busy);
    el('pause').hidden = !running;
    el('resume').hidden = !canResume;
    el('history').hidden = Boolean(running);
    const errors = rows.filter(row => row.status === 'error').length;
    const retry = el('retryErrors');
    retry.hidden = !(display && display === saved && !busy && !saved.active && saved.position === rows.length && errors);
    if (!retry.hidden) retry.textContent = 'Retry errors (' + errors + ')';
    el('copy').disabled = !urls.length;
    el('copyLog').disabled = !display?.logs?.length;
    const mode = reviewing ? 'Saved results' : running ? 'Running' : display?.position === rows.length ? 'Finished' : 'Paused';
    const processed = rows.filter(row => row.status && row.status !== 'pending').length;
    const status = display ? mode + ' · ' + processed + '/' + rows.length + ' processed · ' + urls.length + ' URLs'
      : owner === 'other' ? 'Running in another tab' : 'Ready';
    if (el('status').textContent !== status) el('status').textContent = status;
    el('status').parentElement.dataset.active = String(Boolean(running));
    const progress = el('album-progress');
    progress.hidden = !display || !rows.length;
    if (!progress.hidden) {
      progress.max = rows.length;
      progress.value = processed;
    }
    const text = urls.join('\n');
    if (el('urls').value !== text) el('urls').value = text;
    const logs = el('logs'), lines = (display?.logs || []).join('\n');
    if (lines !== logs.value) {
      const follow = logs.scrollHeight - logs.scrollTop <= logs.clientHeight + 5;
      const previous = logs.scrollTop;
      logs.value = lines; logs.scrollTop = follow ? logs.scrollHeight : previous;
    }
  }};
}

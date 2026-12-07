'use strict';

function mountPlaylistCreator(root) {
  root.innerHTML = `
    <div class="field-card playlist-input">
      <div class="field-heading"><label for="playlist-json">Playlist Text</label></div>
      <p class="hint" id="playlist-format">Enter one song per row, with optional artist and year. You can also paste a list of titles, a spreadsheet, a Markdown table, or playlist JSON.</p>
      <textarea id="playlist-json" aria-describedby="playlist-format" spellcheck="false" placeholder="Shape of You, Ed Sheeran, 2017&#10;Happy, Pharrell Williams"></textarea>
      <div class="playlist-options" id="text-options">
        <label for="text-mode">Text format</label><select id="text-mode">
          <option value="rows">One song per row</option><option value="titles">Comma-separated titles</option>
        </select>
        <label class="check-option"><input type="checkbox" id="first-name"> First row contains the playlist name</label>
        <div id="name-field"><label for="playlist-name">Album / playlist name (required)</label>
          <input type="text" id="playlist-name" placeholder="Name on Amazon Music" required></div>
      </div>
      <details id="playlist-preview" hidden><summary></summary><ol aria-label="Parsed songs"></ol></details>
      <p class="hint" id="public-note">Import creates a public playlist or makes the named playlist public. Keep the player and verification tabs open.</p>
      <div class="actions">
        <button class="primary" id="import" aria-describedby="public-note">Import as public playlist</button>
        <a id="destination" target="_blank" rel="noopener" hidden>Open playlist</a>
      </div>
      <div class="status-line"><div id="import-status" class="status" role="status">Ready</div></div>
      <progress id="import-progress" aria-label="Playlist import progress" hidden></progress>
      <small class="progress-label" id="import-percent" hidden></small>
      <div id="import-message" class="message" role="status"></div>
    </div>
    <div class="field-card playlist-log">
      <div class="field-heading"><label for="import-log">Import log</label><div class="actions"><button class="utility" id="copy-import" disabled>Copy log</button><button class="utility" id="clear-import" disabled>Clear log</button></div></div>
      <textarea id="import-log" readonly spellcheck="false" placeholder="Song matches and verification details appear here."></textarea>
      <button id="last-import">View last import log</button>
    </div>`;
  const el = id => root.querySelector('#' + id);
  const field = el('playlist-json'), logArea = el('import-log'), start = el('import');
  const message = value => { el('import-message').textContent = value; };
  const draftKey = 'amazonMusic.tools.playlistDraft';
  field.value = sessionStorage.getItem(draftKey) || '';
  const first = el('first-name'), nameField = el('playlist-name'), mode = el('text-mode');
  const preview = el('playlist-preview');
  let firstChoice = sessionStorage.getItem(draftKey + '.first'), parsed, parseError, json;
  nameField.value = sessionStorage.getItem(draftKey + '.name') || '';
  mode.value = sessionStorage.getItem(draftKey + '.mode') === 'titles' ? 'titles' : 'rows';
  function previewRows() {
    const list = preview.querySelector('ol');
    list.replaceChildren();
    if (!preview.open || !parsed) return;
    const fragment = document.createDocumentFragment();
    for (const song of parsed.input.songs) {
      const li = document.createElement('li');
      li.textContent = playlistInput.label(song);
      fragment.append(li);
    }
    list.append(fragment);
  }
  function update() {
    const source = playlistInput.inspect(field.value);
    json = source.json;
    first.checked = firstChoice == null ? source.suggestsName : firstChoice === 'true';
    el('text-options').hidden = json;
    el('name-field').hidden = first.checked || json;
    nameField.required = !json && !first.checked;
    parsed = null; parseError = '';
    try { parsed = playlistInput.parse(source, {firstRow: first.checked, name: nameField.value, mode: mode.value}); }
    catch (error) { parseError = error.message; }
    preview.hidden = !parsed;
    if (parsed) {
      const {albumName, songs} = parsed.input;
      preview.querySelector('summary').textContent = 'Preview ' + songs.length + (songs.length === 1 ? ' song' : ' songs') +
        (albumName ? ' · ' + albumName : '');
    }
    previewRows();
    message(field.value.trim() ? parseError : '');
  }
  field.oninput = () => {
    update();
    try { sessionStorage.setItem(draftKey, field.value); } catch { /* An oversized draft still works in this tab. */ }
  };
  nameField.oninput = () => { sessionStorage.setItem(draftKey + '.name', nameField.value); update(); };
  first.onchange = () => { firstChoice = String(first.checked); sessionStorage.setItem(draftKey + '.first', firstChoice); update(); };
  mode.onchange = () => { sessionStorage.setItem(draftKey + '.mode', mode.value); update(); };
  preview.ontoggle = previewRows;
  update();
  let token = null, abort = null, clearCurrent = null;
  const highlight = activeInput(field), writeLog = followingLog(logArea);
  function showLog(log, run) {
    writeLog(log, run);
    el('copy-import').disabled = !log;
    el('clear-import').disabled = !log;
  }
  function showDestination(value) {
    const link = el('destination');
    link.hidden = true;
    link.removeAttribute('href');
    try {
      const url = new URL(value);
      if (url.origin === location.origin && /\/(?:user-playlists|playlists)\/[^/]+\/?$/.test(url.pathname)) {
        link.href = url.href;
        link.hidden = false;
      }
    } catch { /* No verified destination URL yet. */ }
  }
  el('copy-import').onclick = () => copyMusicText(logArea, message);
  el('clear-import').onclick = () => {
    if (clearCurrent) clearCurrent();
    else { sessionStorage.removeItem('amazonMusic.import.latest'); showLog('', ''); }
    message('Import log cleared.');
  };
  el('last-import').onclick = () => {
    const saved = sessionStorage.getItem('amazonMusic.import.latest');
    if (saved) {
      let info;
      try { info = JSON.parse(saved.split('\n')[1]); } catch { /* Older log format. */ }
      showLog(saved, info?.run || 'saved');
      showDestination(info?.url);
      if (Number.isInteger(info?.processed)) runProgress(el('import-progress'), el('import-percent'), info.processed, info.requested);
      message('Showing the last import log saved in this tab.');
    }
    else message('No saved import log in this tab.');
  };
  async function request(op, claim) {
    const r = await chrome.runtime.sendMessage({channel: 'playlist', op, token: claim});
    if (!r || r.error) throw Error(r?.error || 'Extension disconnected. Refresh the player tab.');
  }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.op === 'playlistAlive') reply({alive: Boolean(token && token === m.token && !abort?.signal.aborted)});
  });
  window.addEventListener('pagehide', () => abort?.abort());
  start.onclick = async () => {
    if (token) return;
    message('');
    update();
    if (!parsed) { message(parseError); return; }
    const {input, spans} = parsed;
    if (!input.albumName.trim()) {
      message(first.checked ? 'Enter the playlist name in the first row.' : 'Enter the album / playlist name before importing.');
      if (!first.checked) nameField.focus();
      return;
    }
    // Reserve the same-origin verification tab during the button's user gesture.
    const verifier = window.open('about:blank', '_blank');
    if (!verifier) { message('Allow one verification tab for Amazon Music, then import again.'); return; }
    token = crypto.randomUUID();
    const source = field.value;
    verifier.name = 'amazonMusicVerifier-' + token;
    abort = new AbortController();
    el('import-status').parentElement.dataset.active = 'true';
    start.disabled = true; field.readOnly = true; el('last-import').disabled = true;
    first.disabled = mode.disabled = nameField.disabled = true;
    let claimed = false;
    try {
      await request('claim', token);
      claimed = true;
      abort.signal.throwIfAborted();
      runProgress(el('import-progress'), el('import-percent'), 0, input.songs.length);
      showLog('', token);
      showDestination(null);
      const report = await importAmazonMusicPlaylist(input, {verifier, textInput: !json, signal: abort.signal, onProgress(p) {
        clearCurrent = p.clearLog;
        showLog(p.log, p.runId);
        runProgress(el('import-progress'), el('import-percent'), p.summary.processed, p.summary.requested);
        highlight(source, spans[p.activeIndex - 1]);
        el('import-status').textContent = p.phase + ' · ' + p.summary.verified + '/' +
          (p.summary.requested - p.summary.duplicateInputs) + ' verified · ' + p.summary.submitted + ' submitted';
      }});
      showDestination(report.url);
      if (report.error) message(report.error);
    } catch (e) {
      message(e.message);
      el('import-status').textContent = 'Import stopped';
    } finally {
      if (claimed) {
        try { await request('release', token); } catch (e) { console.warn('[Playlist creator]', e.message); }
      }
      // An unused blank tab can be closed. Leave a navigated playlist available to inspect.
      try { if (!verifier.closed && verifier.location.href === 'about:blank') verifier.close(); } catch { /* Sign-in can change origin. */ }
      token = null; abort = null; clearCurrent = null; highlight('', null);
      el('import-status').parentElement.dataset.active = 'false';
      start.disabled = false; field.readOnly = false; el('last-import').disabled = false;
      first.disabled = mode.disabled = nameField.disabled = false;
    }
  };
}

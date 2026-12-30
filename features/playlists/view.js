'use strict';

function mountPlaylistCreator(root, {service} = {}) {
  const playerName = service?.name || 'Amazon Music';
  root.innerHTML = `
    <div class="field-card playlist-input">
      <div class="field-heading"><label for="playlist-json">Playlist Text</label></div>
      <p class="hint" id="playlist-format">Enter one song per row, with optional artist and year. You can also paste a list of titles, a spreadsheet, a Markdown table, or playlist JSON.</p>
      <textarea id="playlist-json" aria-describedby="playlist-format" spellcheck="false" placeholder="Shape of You, Ed Sheeran, 2017&#10;Happy, Pharrell Williams"></textarea>
      <div id="failure-review" hidden>
        <p class="hint" id="failure-count" role="status"></p>
        <div class="actions"><button class="utility" id="edit-playlist-text">Edit text</button>
          <button class="utility" id="prepare-retry">Prepare retry</button></div>
      </div>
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
        <button id="stop-import" hidden>Stop import</button>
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
  const options = service?.setup(root);
  const field = el('playlist-json'), logArea = el('import-log'), start = el('import');
  const message = value => { el('import-message').textContent = value; };
  const draftKey = 'amazonMusic.tools.playlistDraft';
  field.value = cueSession.getItem(draftKey) || '';
  const first = el('first-name'), nameField = el('playlist-name'), mode = el('text-mode');
  const preview = el('playlist-preview');
  let firstChoice = cueSession.getItem(draftKey + '.first'), parsed, parseError, json;
  nameField.value = cueSession.getItem(draftKey + '.name') || '';
  mode.value = cueSession.getItem(draftKey + '.mode') === 'titles' ? 'titles' : 'rows';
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
  const highlight = activeInput(field), writeLog = followingLog(logArea);
  let review = null, reviewing = false;
  function showMarks(show) {
    reviewing = show;
    el('edit-playlist-text').textContent = show ? 'Edit text' : 'Show highlights';
    const marks = show ? review.map(issue => ({span: parsed.spans[issue.index - 1], reason: issue.reason})) : null;
    highlight(field.value, null, marks);
  }
  function clearReview() {
    review = null;
    el('failure-review').hidden = true;
    showMarks(false);
  }
  function showReview(issues) {
    if (!issues?.length || !parsed || issues.some(issue => !parsed.spans[issue.index - 1])) return;
    review = issues;
    el('failure-count').textContent = issues.length + (issues.length === 1 ? ' song needs' : ' songs need') +
      ' review. Red underlines mark these entries. See the end of the log for reasons.';
    el('failure-review').hidden = false;
    showMarks(true);
  }
  el('edit-playlist-text').onclick = () => {
    if (token || !review) return;
    const span = parsed.spans[review[0].index - 1];
    showMarks(!reviewing);
    if (!reviewing) { field.focus(); field.setSelectionRange(...span); }
  };
  el('prepare-retry').onclick = () => {
    if (token || !review) return;
    const {input} = parsed;
    const retry = playlistFailures.retryText(input, review, json);
    if (!json) {
      firstChoice = 'false'; nameField.value = input.albumName; mode.value = 'rows';
      cueSession.setItem(draftKey + '.first', firstChoice);
      cueSession.setItem(draftKey + '.name', nameField.value);
      cueSession.setItem(draftKey + '.mode', mode.value);
    }
    field.value = retry;
    field.dispatchEvent(new Event('input'));
    field.focus();
    message('Retry list prepared. Check the entries, then choose ' + start.textContent + '.');
  };
  function update() {
    clearReview();
    const source = playlistInput.inspect(field.value);
    const custom = service?.json(source);
    json = custom ? custom.named : source.json;
    first.checked = firstChoice == null ? source.suggestsName : firstChoice === 'true';
    el('text-options').hidden = json;
    el('name-field').hidden = first.checked || json;
    nameField.required = !json && !first.checked;
    parsed = null; parseError = '';
    if (custom) {
      el('text-mode').hidden = true;
      el('first-name').parentElement.hidden = true;
      el('text-options').querySelector('label[for="text-mode"]').hidden = true;
      el('name-field').hidden = json;
      nameField.required = !json;
    } else if (service) {
      el('text-mode').hidden = false;
      el('first-name').parentElement.hidden = false;
      el('text-options').querySelector('label[for="text-mode"]').hidden = false;
    }
    try { parsed = custom ? custom.parse(nameField.value) : playlistInput.parse(source, {firstRow: first.checked, name: nameField.value, mode: mode.value}); }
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
    try { cueSession.setItem(draftKey, field.value); } catch { /* An oversized draft still works in this tab. */ }
  };
  nameField.oninput = () => { cueSession.setItem(draftKey + '.name', nameField.value); update(); };
  first.onchange = () => { firstChoice = String(first.checked); cueSession.setItem(draftKey + '.first', firstChoice); update(); };
  mode.onchange = () => { cueSession.setItem(draftKey + '.mode', mode.value); update(); };
  preview.ontoggle = previewRows;
  update();
  let token = null, abort = null, clearCurrent = null;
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
      if (url.origin === location.origin && (service ? service.validDestination(url) : /\/(?:user-playlists|playlists)\/[^/]+\/?$/.test(url.pathname))) {
        link.href = url.href;
        link.hidden = false;
      }
    } catch { /* No verified destination URL yet. */ }
  }
  el('copy-import').onclick = () => copyMusicText(logArea, message);
  el('clear-import').onclick = () => {
    if (clearCurrent) clearCurrent();
    else { cueSession.removeItem('amazonMusic.import.latest'); showLog('', ''); }
    message('Import log cleared.');
  };
  el('last-import').onclick = async () => {
    const saved = cueSession.getItem('amazonMusic.import.latest');
    if (saved) {
      const {log, info, issues} = playlistFailures.readLog(saved);
      if (log !== saved) {
        try { cueSession.setItem('amazonMusic.import.latest', log); } catch { /* The panel has the formatted log. */ }
      }
      clearReview();
      showLog(log, info?.run || 'saved');
      showDestination(info?.url);
      if (Number.isInteger(info?.processed)) runProgress(el('import-progress'), el('import-percent'), info.processed, info.requested);
      message('Showing the last import log saved in this tab.');
      const draft = parsed;
      if (issues?.length && draft) {
        const matched = info.draftId
          ? (await playlistFailures.draftId(field.value, draft.input) === info.draftId ? issues : null)
          : playlistFailures.legacyIndices(info, issues, draft.input);
        if (parsed === draft && !token) showReview(matched);
      }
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
  const stop = el('stop-import');
  stop.onclick = () => {
    if (abort && confirm('Stop after the current action? Songs already added will remain on ' + playerName + '.')) {
      stop.disabled = true;
      abort.abort(new Error('Stopped by you. Check the playlist before retrying.'));
    }
  };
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
    const settings = options?.read();
    const prompt = service ? service.prompt(input, settings) :
      'Import ' + input.songs.length + ' song(s) into “' + input.albumName + '” on Amazon Music? If this playlist already exists, it may become public. Anyone could see it.';
    if (!confirm(prompt)) return;
    // Reserve the same-origin verification tab during the button's user gesture.
    const verifier = window.open('about:blank', '_blank');
    if (!verifier) { message('Allow one verification tab for ' + playerName + ', then import again.'); return; }
    token = crypto.randomUUID();
    const source = field.value;
    verifier.name = (service?.verifierPrefix || 'amazonMusicVerifier-') + token;
    abort = new AbortController();
    stop.hidden = false; stop.disabled = false; options?.lock(true);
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
      const draftId = await playlistFailures.draftId(source, input);
      const importer = service?.run || importAmazonMusicPlaylist;
      const report = await importer(input, {...settings, verifier, draftId, textInput: !json, signal: abort.signal, onProgress(p) {
        clearCurrent = p.clearLog;
        showLog(p.log, p.runId);
        runProgress(el('import-progress'), el('import-percent'), p.summary.processed, p.summary.requested);
        highlight(source, spans[p.activeIndex - 1]);
        el('import-status').textContent = p.phase + ' · ' + p.summary.verified + '/' +
          (p.summary.requested - p.summary.duplicateInputs) + ' verified · ' + p.summary.submitted + ' submitted';
      }});
      showDestination(report.url);
      showReview(report.failures);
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
      options?.lock(false); stop.hidden = true; token = null; abort = null; clearCurrent = null;
      if (!review) highlight('', null);
      el('import-status').parentElement.dataset.active = 'false';
      start.disabled = false; field.readOnly = false; el('last-import').disabled = false;
      first.disabled = mode.disabled = nameField.disabled = false;
    }
  };
  return {isActive: () => Boolean(token)};
}

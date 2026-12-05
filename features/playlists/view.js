'use strict';

function mountPlaylistCreator(root) {
  root.innerHTML = `
    <label for="playlist-json">Playlist JSON</label>
    <p class="hint">Use albumName for the destination name and songs for the list of songName and artistName pairs.</p>
    <textarea id="playlist-json" rows="7" spellcheck="false" placeholder='{"albumName":"My playlist","songs":[{"songName":"Title","artistName":"Artist"}]}'></textarea>
    <p class="hint">Import creates a public playlist or makes the named existing playlist public. Keep the player and the verification tab open until it finishes.</p>
    <div class="row"><button class="primary" id="import">Import as public playlist</button></div>
    <div id="import-status" class="status" role="status">Ready</div>
    <a id="destination" target="_blank" rel="noopener" hidden>Open playlist</a>
    <div id="import-message" class="message" role="status"></div>
    <div class="labelrow"><label for="import-log">Import log</label><button id="copy-import" disabled>Copy log</button></div>
    <textarea id="import-log" rows="12" readonly spellcheck="false"></textarea>
    <button id="last-import">View last import log</button>`;
  const el = id => root.querySelector('#' + id);
  const field = el('playlist-json'), logArea = el('import-log'), start = el('import');
  const message = value => { el('import-message').textContent = value; };
  const draftKey = 'amazonMusic.tools.playlistDraft';
  field.value = sessionStorage.getItem(draftKey) || '';
  field.oninput = () => { sessionStorage.setItem(draftKey, field.value); message(''); };
  let token = null, abort = null;
  function showLog(log) {
    const follow = logArea.scrollHeight - logArea.scrollTop <= logArea.clientHeight + 5;
    logArea.value = log;
    if (follow) logArea.scrollTop = logArea.scrollHeight;
    el('copy-import').disabled = !log;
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
  el('last-import').onclick = () => {
    const saved = sessionStorage.getItem('amazonMusic.import.latest');
    if (saved) {
      showLog(saved);
      let url;
      try { url = JSON.parse(saved.split('\n')[1]).url; } catch { /* Older log format. */ }
      showDestination(url);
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
    let input;
    try { input = JSON.parse(field.value); }
    catch { message('Paste valid JSON with albumName and songs.'); return; }
    if (typeof input?.albumName !== 'string' || !input.albumName.trim() || !Array.isArray(input.songs) ||
        !input.songs.some(s => typeof s?.songName === 'string' && s.songName.trim() && typeof s.artistName === 'string' && s.artistName.trim())) {
      message('Enter a playlist name and at least one song with songName and artistName.'); return;
    }
    // Reserve the same-origin verification tab during the button's user gesture.
    const verifier = window.open('about:blank', '_blank');
    if (!verifier) { message('Allow one verification tab for Amazon Music, then import again.'); return; }
    token = crypto.randomUUID();
    verifier.name = 'amazonMusicVerifier-' + token;
    abort = new AbortController();
    start.disabled = true; field.readOnly = true; el('last-import').disabled = true;
    let claimed = false;
    try {
      await request('claim', token);
      claimed = true;
      abort.signal.throwIfAborted();
      showLog('');
      showDestination(null);
      const report = await importAmazonMusicPlaylist(input, {verifier, signal: abort.signal, onProgress(p) {
        showLog(p.log);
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
      token = null; abort = null;
      start.disabled = false; field.readOnly = false; el('last-import').disabled = false;
    }
  };
}

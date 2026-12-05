'use strict';

function makeAlbumView(root, actions, onDraftChange) {
  root.innerHTML = `<label for="albums">Album names and years</label>
        <p class="hint">Paste a JSON array with “Album Name” and “Year”, or separate each title and year with a comma, pipe, semicolon, or tab. Lists of Title (Year) entries also work, including Markdown headings and bold text.</p>
        <textarea id="albums" rows="4" spellcheck="false" placeholder="Album name, YYYY"></textarea>
        <div class="row"><button class="primary" id="start">Start new list</button><button id="resume">Resume</button><button id="pause">Pause</button><button id="history">View saved results</button></div>
        <div id="status" class="status" role="status"></div><div id="message" class="message" role="status"></div>
        <div class="labelrow"><label for="urls">Matched album URLs</label><button id="copy">Copy URLs</button></div>
        <textarea id="urls" rows="3" readonly spellcheck="false" wrap="off"></textarea>
        <div class="labelrow"><label for="logs">Detailed log</label><button id="copyLog">Copy log</button></div>
        <textarea id="logs" rows="10" readonly spellcheck="false"></textarea>`;
  const el = id => root.querySelector('#' + id);
  const message = value => { el('message').textContent = value; };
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
    el('start').disabled = Boolean(busy);
    el('albums').readOnly = Boolean(busy);
    el('pause').disabled = !running;
    el('resume').disabled = !saved || busy || saved.position >= saved.rows.length;
    el('history').disabled = Boolean(running);
    el('copy').disabled = !urls.length;
    el('copyLog').disabled = !display?.logs?.length;
    const mode = reviewing ? 'Saved results' : running ? 'Running' : display?.position === rows.length ? 'Finished' : 'Paused';
    el('status').textContent = display ? mode + ' · ' + display.position + '/' + rows.length + ' processed · ' + urls.length + ' URLs'
      : owner === 'other' ? 'Running in another tab' : 'Ready';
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

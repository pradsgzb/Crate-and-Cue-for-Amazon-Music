'use strict';

function mountPlaylistCreator(root, {service} = {}) {
  const playerName = service?.name || 'Amazon Music';
  root.innerHTML = `
    <div class="field-card playlist-input">
      <div class="field-heading"><label for="playlist-json">Playlist text</label>
        <button class="utility" id="open-studio">Files, batches &amp; transfers</button></div>
      <p class="hint" id="playlist-format">Enter one song per row, with optional artist and year. You can also paste a list of titles, a spreadsheet, a Markdown table, or playlist JSON.</p>
      <textarea id="playlist-json" aria-describedby="playlist-format" spellcheck="false" placeholder="Shape of You, Ed Sheeran, 2017&#10;Happy, Pharrell Williams"></textarea>
      <div id="failure-review" hidden>
        <p class="hint" id="failure-count" role="status"></p>
        <div class="actions"><button class="utility" id="edit-playlist-text">Edit text</button>
          <button class="utility" id="prepare-retry">Prepare retry</button>
          <button class="utility" id="review-matches" hidden>Review recordings</button></div>
      </div>
      <div class="playlist-options" id="text-options">
        <label for="text-mode">Text format</label><select id="text-mode">
          <option value="rows">One song per row</option><option value="titles">Comma-separated titles</option>
        </select>
        <label class="check-option"><input type="checkbox" id="first-name"> First row contains the playlist name</label>
        <div id="name-field"><label for="playlist-name">Playlist name (required)</label>
          <input type="text" id="playlist-name" placeholder="Name on Amazon Music" required></div>
      </div>
      <details id="playlist-preview" hidden><summary></summary><ol aria-label="Parsed songs"></ol></details>
      <p class="hint" id="public-note">Check the destination before searching. Existing playlist visibility stays unchanged.</p>
      <label id="amazon-visibility">New playlist visibility <select id="am-privacy"><option value="public">Public</option><option value="private">Private</option></select></label>
      <div id="destination-review" hidden></div>
      <div class="actions">
        <button class="primary" id="import" aria-describedby="public-note">Check playlist</button>
        <button id="compare-list">Compare only</button>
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
  el('amazon-visibility').hidden=!!service;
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
    el('review-matches').hidden = true;
    el('review-matches').onclick = null;
    el('failure-review').hidden = true;
    showMarks(false);
  }
  function offerRecordings(report) {
    if (service || !report.url || !review) return;
    const matches = report.songs
      .filter(row => row.status === 'needs review' && !row.submitted && !row.verified && row.options?.length)
      .map(row => ({song: row.request, options: row.options, reason: row.matchReason}));
    if (!matches.length) return;
    const {url, playlist} = report;
    const button = el('review-matches');
    button.hidden = false;
    button.textContent = 'Review recordings · ' + matches.length;
    button.onclick = () => {
      if (token) return;
      musicPanel.select('studio');
      cueStudio.accept(field.value, playlist, false, null, {url, matches});
    };
  }
  function showReview(issues) {
    if (!issues?.length || !parsed || issues.some(issue => !parsed.spans[issue.index - 1])) return;
    review = issues;
    el('failure-count').textContent = issues.length + (issues.length === 1 ? ' song needs' : ' songs need') +
      ' review. Red underlines mark these entries. See View → Import log for details.';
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
    if (!service) start.textContent='Check playlist';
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
    if (m?.op === 'playlistAlive' && token && token === m.token) reply({alive:true});
  });
  window.addEventListener('pagehide', () => abort?.abort());
  const stop = el('stop-import');
  const planView=el('destination-review');
  function toStudio(compare=false){
    if(token)return;
    musicPanel.select('studio');
    const extended=/"(?:mode|schemaVersion|target|playlists|transfers|tracks|playlistName)"\s*:/i.test(field.value)||/^\s*[^,\n]+\s+[-–—]\s+[^,\n]+\s*$/m.test(field.value);
    cueStudio.accept(field.value,nameField.value,compare,extended?null:parsed?.input);
  }
  el('open-studio').onclick=()=>toStudio();
  el('compare-list').onclick=()=>toStudio(true);
  function logComparison(plan) {
    const scan = plan.binding.scan;
    if (!scan || cuePlans.level() === 'Off') return;
    const { rows, group, binding } = plan;
    const count = status => rows.filter(r => r.status === status).length;
    const comparison = {
      present: count('Already present'), accepted: rows.filter(r => r.accepted).length,
      review: count('Review'), missing: count('Missing'), unconfirmed: count('Unconfirmed')
    };
    const info = {run:token,stage:'destination review',requested:rows.length,playlistScans:[scan],submitted:0,comparison};
    const lines = [playerName+' · '+group.name, JSON.stringify(info),
      binding.warning || 'Read '+scan.observed+' playlist entries.'];
    const label = song => cuePlans.label(song).replace(/[\r\n]+/g,' ');
    for (const r of rows) {
      if (!['Missing','Review','Unconfirmed'].includes(r.status) && !r.accepted) continue;
      lines.push('#'+r.index+' '+r.status+' · '+label(r.song)+' · '+r.reason.replace(/[\r\n]+/g,' '));
      if (r.status === 'Review') {
        for (const c of (r.candidates || []).slice(0,3))
          lines.push('  Saved · '+label(c.record)+' · '+(c.record.id || c.record.trackId || 'ID unavailable'));
      }
    }
    lines.push(cuePlans.counts(rows) + (!binding.partial && !comparison.missing ? '  ·  0 missing' : ''));
    showLog(lines.join('\n'), token);
  }
  function decision(plan,settings,signal){
    planView.hidden=false;
    const next=document.createElement('button');
    next.className='primary';next.id='approve-missing';
    const back=document.createElement('button');back.textContent='Back to editing';back.id='cancel-plan';
    const retry=document.createElement('button');
    retry.id='rescan-playlist';retry.textContent='Rescan playlist';retry.hidden=!plan.binding.partial;
    const updateCount=action=>{
      if (action==='comparison') logComparison(plan);
      const covered = !plan.binding.partial && plan.rows.every(r=>['Already present','Duplicate'].includes(r.status));
      el('import-status').textContent=plan.binding.partial?'Partial scan · review required':
        covered?'All requested songs are already present':'Review before searching';
      const n=plan.rows.filter(r=>r.selected).length;
      next.disabled=!n;
      next.textContent=covered?'Nothing to add':(plan.binding.missing?'Create & search':'Search & save')+' · '+n+' selected';
    };
    cueStudio.renderPlan(planView,plan,updateCount);
    updateCount();
    if (!service && plan.binding.missing && settings.privacy === 'public') {
      const note = document.createElement('p');
      note.className = 'hint';
      note.textContent = 'Anyone can see this new public playlist. Choose Back to editing to make it private.';
      planView.append(note);
    }
    planView.append(next,retry,back);
    (plan.binding.partial ? planView : next).scrollIntoView({block:'nearest'});
    return new Promise(resolve=>{
      const finish=value=>{signal.removeEventListener('abort',cancel);resolve(value);};
      const cancel=()=>finish(false);
      signal.addEventListener('abort',cancel,{once:true});
      back.onclick=cancel;
      retry.onclick=()=>finish('rescan');
      next.onclick=()=>{
        if(next.disabled||signal.aborted)return;
        const summary=cuePlans.approve(plan);
        const warning=settings.updatePrivacy?' Apply '+settings.privacy+' visibility to the existing playlist.':'';
        if(!confirm((warning?summary.replace('Preserve all existing tracks and visibility.','Keep existing tracks.'):summary)+warning))return;
        finish(true);
      };
    });
  }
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
    if(/"(?:mode|schemaVersion|target|playlists|transfers|tracks|playlistName)"\s*:/i.test(field.value) || /^\s*[^,\n]+\s+[-–—]\s+[^,\n]+\s*$/m.test(field.value) || !parsed || /^\s*\[Playlist\s*:/im.test(field.value) || /"playlists?"\s*:|"transfers"\s*:|"(?:songs|tracks)"\s*:\s*\[/i.test(field.value)&&/^\s*\[/.test(field.value)){
      if(field.value.trim()){toStudio();return}
      message(parseError);return;
    }
    const {input, spans} = parsed;
    if (!input.albumName.trim()) {
      message(first.checked ? 'Enter the playlist name in the first row.' : 'Enter the album / playlist name before importing.');
      if (!first.checked) nameField.focus();
      return;
    }
    const settings = options?.read()||{privacy:el('am-privacy').value};
    let group;
    try{group=cueFormats.group({name:input.albumName,songs:input.songs,target:{provider:cuePlayer.id,newVisibility:settings.privacy}})}
    catch(e){message(e.message);return}
    const policy=cuePlans.policyFor(group);
    group.songs=cuePlans.normalizeLinks(group.songs,policy);
    if(group.songs.every(s=>s.invalid)){message(group.songs[0].invalid);return;}
    let verifier;
    token=crypto.randomUUID();
    try{verifier=cuePlans.helper(token)}catch(e){token=null;message(e.message);return}
    planView.hidden=true;
    const source=field.value;
    el('am-privacy').disabled=true;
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
      el('import-status').textContent='Reading destination…';
      cuePlans.note('Info','Check destination',{count:input.songs.length});
      let plan;
      while (true) {
        plan=await cuePlans.inspect(group,{verifier,signal:abort.signal,onProgress:p=>{el('import-status').textContent=p.phase;}});
        cuePlans.close(verifier);
        abort.signal.throwIfAborted();
        showDestination(plan.binding.url);
        cuePlans.note('Info','Review',{count:plan.rows.length,missing:plan.rows.filter(r=>r.status==='Missing').length});
        logComparison(plan);
        const action=await decision(plan,settings,abort.signal);
        if (!action) {el('import-status').textContent='No changes made';return;}
        if (action!=='rescan') break;
        abort.signal.throwIfAborted();
        planView.hidden=true;
        group.target.playlistUrl=plan.binding.url;
        showLog('',token);
        verifier=cuePlans.helper(token);
      }
      abort.signal.throwIfAborted();
      verifier=cuePlans.helper(token);
      // A manually accepted alternative must never be sent to the search queue.
      const included = r => !r.accepted && (r.selected || r.status === 'Already present');
      const includedKeys = new Set(plan.rows.filter(included).map(r => cueMatch.identity(r.song)));
      const selected = plan.rows.flatMap((r,i) =>
        included(r) || (r.status === 'Duplicate' && includedKeys.has(cueMatch.identity(r.song))) ? [i] : []);
      planView.hidden=true;
      cuePlans.note('Info','Approved playlist',{count:plan.rows.filter(r=>r.selected).length});
      const prepared=cuePlans.input(group);
      const report = await importer(prepared, {...settings, policy:cuePlans.policyFor(plan.group),binding:plan.binding,selected,intent:cuePlans.intent,verifier, ownerToken:token, draftId, textInput: !json, signal: abort.signal, onProgress(p) {
        clearCurrent = p.clearLog;
        if(cuePlans.level()!=='Off')showLog(p.log, p.runId);
        runProgress(el('import-progress'), el('import-percent'), p.summary.processed, p.summary.requested);
        highlight(source, spans[p.activeIndex - 1]);
        el('import-status').textContent = p.phase + ' · ' + p.summary.verified + '/' +
          (p.summary.requested - p.summary.duplicateInputs) + ' verified · ' + p.summary.submitted + ' submitted' +
          (p.summary.firstSongFallbacks ? ' · ' + p.summary.firstSongFallbacks + ' first-song picks' : '');
      }});
      if(report.url)cuePlans.reconcile(report.url,(report.rows||report.songs||[]).filter(r=>r.verified));
      cuePlans.note(report.error?'Error':'Info','Import finished',{matched:report.summary?.verified});
      showDestination(report.url);
      showReview(report.failures);
      offerRecordings(report);
      if (report.error) message(report.error);
    } catch (e) {
      message(e.message);
      cuePlans.note('Error','Check or import stopped',{reasonCode:e.name});
      if (e.scanInfo) {
        cuePlans.close(verifier);
        start.textContent='Rescan playlist';
      }
      if((e.scanInfo||!logArea.value)&&cuePlans.level()!=='Off'){
        const detail={run:token,playlist:input.albumName,error:e.message,requested:input.songs.length,verified:0,processed:0,submitted:0,finished:true,stillUnverified:[],failureReportVersion:1};
        if (e.scanInfo) detail.playlistScans=[e.scanInfo];
        const log=playerName+' · '+input.albumName+'\n'+JSON.stringify(detail)+'\n'+e.message;
        cueSession.setItem('amazonMusic.import.latest',log);showLog(log,token);
      }
      el('import-status').textContent = e.scanInfo ? 'Playlist unreadable · no changes made' : 'Import stopped';
    } finally {
      el('am-privacy').disabled=false;
      planView.hidden=true;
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

'use strict';
const cueStudio = (() => {
  const P = cuePlans,
    F = cueFormats;
  const node = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const button = (text, action) => {
    const b = node('button', text);
    b.type = 'button';
    b.onclick = action;
    return b;
  };
  const style = `.cc-studio,.cc-plan{display:grid;gap:10px;min-width:0;overflow-wrap:anywhere}
.cc-studio #st-source[open]{display:grid;gap:10px}.cc-studio .field-card{gap:9px;min-width:0}.cc-studio input:not([type=checkbox]),.cc-studio select,.cc-studio textarea{max-width:100%;width:100%;min-width:0}
.cc-studio textarea{min-height:100px;resize:vertical}.cc-studio label{display:block;min-width:0}
.cc-studio summary,.cc-plan summary{cursor:pointer;font-weight:600;padding:3px}
.cc-studio .cc-drop{padding:10px;border:1px dashed var(--muted);border-radius:9px}
.cc-studio .cc-drop:focus-within{outline:2px solid currentColor}
.cc-studio .cc-title{font-size:16px;font-weight:700;letter-spacing:-.3px;margin:0}
.cc-studio .cc-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(138px,100%),1fr));gap:8px}
.cc-studio .cc-message{padding:8px;border-inline-start:3px solid currentColor;white-space:pre-wrap;overflow-wrap:anywhere}
.cc-studio .cc-group{display:grid;gap:6px;border-top:1px solid var(--muted);padding-block:9px}
.cc-plan{margin-block:6px;padding:10px;border:1px solid var(--muted);border-radius:10px}
.cc-plan .cc-list{max-height:clamp(155px,34vh,450px);overflow:auto;overscroll-behavior:contain}
.cc-plan .cc-item{padding:7px 2px;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent);display:block;white-space:normal}
.cc-plan label.cc-item{cursor:pointer}.cc-plan input[type=checkbox]{margin:0 7px 0 0;vertical-align:middle;width:15px}
.cc-plan small,.cc-studio small{display:block;font-size:12px;line-height:1.45;color:var(--muted)}
.cc-plan .cc-item strong{display:block;font-weight:650;font-size:12px}
.cc-plan button,.cc-studio button{white-space:normal;overflow-wrap:anywhere}
.cc-studio .actions{display:flex;flex-wrap:wrap;gap:6px}.cc-plan .actions select{min-width:0;max-width:100%}
.cc-studio .cc-log{max-height:280px;overflow:auto;white-space:pre-wrap;font:12px/1.45 ui-monospace,monospace}
.cc-studio [hidden],.cc-plan [hidden]{display:none!important}`;
  function renderPlan(host, plan, onChange = () => {}) {
    const { group, binding, rows, extras } = plan;
    host.replaceChildren(node('style', style));
    const wrap = node('div', null, 'cc-plan');
    host.append(wrap);
    wrap.append(
      node(
        'b',
        group.name +
          ' · ' +
          (plan.local
            ? 'Local comparison'
            : binding.missing
              ? 'New · ' + group.target.newVisibility
              : 'Existing playlist')
      )
    );
    if (binding.url) {
      const a = node('a', 'Open destination');
      a.href = binding.url;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      wrap.append(a);
    }
    if (binding.partial) {
      const notice = node('div', binding.warning +
        ' Existing matches are skipped. Unconfirmed tracks may already be present. ' +
        (plan.readOnly ? 'Check the playlist again for a complete comparison.' :
          'Rescan or select the unconfirmed tracks you want to check.'), 'cc-message warning');
      notice.setAttribute('role', 'alert');
      wrap.append(notice);
    }
    const summary = node('div');
    summary.setAttribute('role', 'status');
    wrap.append(summary);
    const tools = node('div', null, 'actions'),
      filter = node('select'),
      list = node('div', null, 'cc-list');
    filter.setAttribute('aria-label', 'Filter comparison by status');
    let all;
    function summarize() {
      const current = filter.value;
      all = [...rows, ...extras];
      const fullReview = cuePlayer.id === 'amazon' && !plan.partial && !binding.partial &&
        rows.every(r => ['Already present', 'Duplicate', 'Review'].includes(r.status));
      summary.textContent = P.counts(rows) + (fullReview ? '  ·  0 missing' : '') +
        (extras.length ? '  ·  ' + extras.length + ' additional in destination' : '');
      filter.replaceChildren();
      for (const k of ['All', ...new Set(all.map(r => r.status))]) filter.add(new Option(k, k));
      if (all.some(r => r.status === current)) filter.value = current;
    }
    summarize();
    if (rows.some(r => r.status === 'Review' && r.candidates?.some(c => c.savedCandidate)) &&
        rows.every(r => ['Already present', 'Duplicate', 'Review'].includes(r.status))) filter.value = 'Review';
    const writable = !plan.readOnly && !plan.done && group.mode !== 'compareOnly';
    const shown = () => all.filter((r) => filter.value === 'All' || r.status === filter.value);
    let limit = 150;
    // This decision only changes this comparison. It is never a catalog choice or a save.
    function acceptSaved(r, candidate) {
      if (candidate) {
        const slot = extras.findIndex(x => x.song === candidate.record);
        if (slot < 0) return;
        r.accepted = { previous: r.reason, score: r.score, extra: extras.splice(slot, 1)[0], slot };
        r.status = 'Already present';
        r.record = candidate.record;
        r.score = candidate.score;
        r.reason = 'Accepted for this comparison · ' + P.label(r.record);
      } else {
        const { previous, score, extra, slot } = r.accepted;
        extras.splice(slot, 0, extra);
        r.status = 'Review';
        r.record = null;
        r.score = score;
        r.reason = previous;
        delete r.accepted;
      }
      r.selected = false;
      delete r.song.searchAlternative;
      summarize();
      draw();
      onChange('comparison');
    }
    function draw() {
      list.replaceChildren();
      const showing = shown();
      const available = new Set(extras.map(e => e.song));
      for (const r of showing.slice(0, limit)) {
        const savedReview = !plan.done && !r.catalog && r.status === 'Review' &&
          r.candidates?.some(c => c.savedCandidate);
        const maySelect =
          writable &&
          (r.status === 'Missing' || r.status === 'Unconfirmed' ||
            r.status === 'Ready' ||
            (r.status === 'Review' && !r.song.artistName && !r.candidates?.length && (!plan.partial || binding.partial)));
        const item = node(maySelect ? 'label' : 'div', null, 'cc-item');
        if (maySelect) {
          const check = node('input');
          check.type = 'checkbox';
          check.checked = !!r.selected;
          check.onchange = () => {
            r.selected = check.checked;
            if (r.status === 'Review') r.song.allowTitle = check.checked;
            onChange();
          };
          item.append(check);
        }
        item.append(document.createTextNode((r.index ? r.index + '. ' : '') + P.label(r.song)));
        item.append(node('strong', r.status + (r.score != null ? ' · ' + r.score + '/100' : '')));
        if (r.reason) item.append(node('small', r.reason));
        if (r.accepted && !plan.done) item.append(button('Undo saved match', () => acceptSaved(r)));
        if (savedReview && writable) {
          const option = node('label');
          const check = node('input');
          check.type = 'checkbox';
          check.checked = !!r.selected;
          check.onchange = () => {
            r.song.searchAlternative = r.selected = check.checked;
            onChange();
          };
          option.append(check, document.createTextNode('Search for the requested version instead'));
          item.append(option);
        }
        if (maySelect && r.status === 'Review')
          item.append(node('small', cuePlayer.id === 'amazon' ?
            'Artist missing. Check the first-song option before selecting this title.' :
            'Select only to accept a single exact title result without an artist.'));
        if (r.song.source) item.append(node('small', r.song.source));
        list.append(item);
        if (r.candidates?.length) {
          const details = node('details');
          details.append(node('summary', 'Match evidence'));
          details.open = !!savedReview && rows.length <= 150;
          for (const c of r.candidates) {
            const id = c.record.trackId || c.record.id;
            details.append(
              node('small', [P.label(c.record), c.record.duration, id, c.score, c.reason].filter((x) => x != null && x !== '').join(' · '))
            );
            if (c.fields)
              details.append(
                node(
                  'small',
                  Object.entries(c.fields)
                    .map(([k, v]) => k + ' ' + v)
                    .join(' · ')
                )
              );
            if (savedReview && c.savedCandidate && available.has(c.record)) {
              details.append(button('Count as present', () => acceptSaved(r, c)));
            }
            if (writable && r.catalog && id) {
              const b = button('Choose this recording', () => {
                if (!confirm('Use ' + P.label(c.record) + ' (' + id + ') for ' + P.label(r.song) + '?')) return;
                r.song.chosenId = id;
                r.record = c.record;
                delete r.firstSong;
                r.status = 'Ready';
                r.selected = true;
                r.reason = 'Chosen manually · ' + id;
                renderPlan(host, plan, onChange);
                onChange();
              });
              details.append(b);
            }
          }
          list.append(details);
        }
      }
      if (showing.length > limit)
        list.append(
          button('Show more', () => {
            limit += 150;
            draw();
          })
        );
    }
    filter.onchange = () => {
      limit = 150;
      draw();
    };
    tools.append(filter);
    if (writable) {
      for (const [name, value] of [
        [binding.partial ? 'Select unconfirmed' : 'Select missing', true],
        ['Clear selection', false],
      ])
        tools.append(
          button(name, () => {
            for (const r of shown())
              if (!value || (!r.pending && ['Ready', 'Missing', 'Unconfirmed'].includes(r.status))) {
                r.selected = value;
                if (!value && r.song.searchAlternative) delete r.song.searchAlternative;
              }
            draw();
            onChange();
          })
        );
    }
    wrap.append(tools, list);
    if (writable && cuePlayer.id === 'amazon' && group.matching !== 'strict' &&
        rows.some(r => ['Missing', 'Review', 'Unconfirmed'].includes(r.status) &&
          !r.candidates?.some(c => c.savedCandidate) &&
          P.useAmazonOrder(r.song, {...P.policyFor(group), amazonFirst: true}))) {
      const option = node('label', null, 'cc-item');
      const check = node('input');
      check.type = 'checkbox';
      check.className = 'amazon-first-song';
      check.checked = group.amazonFirst !== false;
      check.onchange = () => { group.amazonFirst = check.checked; };
      option.append(check, document.createTextNode('Use Amazon’s order for ties and the first song if no match is found'));
      wrap.append(option);
    }
    draw();
  }
  function download(name, content, type = 'application/json') {
    const a = node('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = 'Crate-and-Cue-' + name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function rpc(op, data) {
    const r = await chrome.runtime.sendMessage({ channel: 'workspace', op, ...data });
    if (!r || r.error) throw Error(r?.error || 'Extension offline. Reload the player.');
    return r.value;
  }
  async function excel(name, sheets) {
    const encoded = await rpc('workbook', { action: 'write', sheets });
    download(
      name + '.xlsx',
      Uint8Array.from(atob(encoded), (v) => v.charCodeAt(0)),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }
  async function readFile(file, opts) {
    if (file.size > 8 * 1024 * 1024) throw Error(file.name + ' exceeds 8 MiB.');
    if (/\.xlsx?$/i.test(file.name)) {
      const bytes = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(Error('Unreadable workbook'));
        reader.readAsDataURL(file);
      });
      return F.sheets(await rpc('workbook', { bytes }), opts, file.name);
    }
    if (!/\.(txt|md|csv|tsv|json)$/i.test(file.name))
      throw Error('Choose CSV, Excel, TSV, JSON, Markdown or plain text.');
    const buf = new Uint8Array(await file.arrayBuffer());
    const encoding =
      buf[0] === 255 && buf[1] === 254 ? 'utf-16le' : buf[0] === 254 && buf[1] === 255 ? 'utf-16be' : 'utf-8';
    return F.parse(
      new TextDecoder(encoding, { fatal: true }).decode(buf),
      { ...opts, name: opts.name || file.name.replace(/\.\w+$/, '') },
      file.name
    );
  }
  let accept = () => {};
  function mount(root, source, adapter) {
    const auto = !!(
      (source.id === 'amazon' && cueConfig.amazonTools) ||
      (source.id === 'youtube' && cueConfig.youtubeTools)
    );
    const box = node('div', null, 'cc-studio');
    root.append(box);
    box.innerHTML =
      `<style>` +
      style +
      `</style>
 <div class="field-card">
 <p class="cc-title">Playlist Studio</p>
 <div class="hint">Build a batch, compare two lists or copy a playlist between services.</div>
 <div class="cc-cols"><label>Workflow<select id="st-mode">
 <option value="addMissing">Add missing tracks</option><option value="compareOnly">Compare only</option><option value="createCopy">Create new copies</option><option value="files">Compare local lists</option><option value="transfer">Transfer playlists</option>
 </select></label><label>Matching<select id="st-match"><option value="balanced">Balanced</option><option value="strict">Strict</option></select></label></div>
 <details id="st-preferences"><summary>Defaults &amp; saved batches</summary>
 <label>Visibility for new Studio playlists<select id="st-default-privacy"><option value="private">Private</option><option value="public">Public</option></select></label>
 <small>Defaults apply to the next group you add on this site. Existing playlists keep their visibility.</small>
 <div class="actions"><button id="st-remember">Remember format &amp; matching</button><button id="st-reset">Reset defaults</button></div>
 <label>Batch name<input id="st-bookmark-name" type="text" maxlength="70" placeholder="e.g. Ceremony"></label>
 <button id="st-bookmark">Save batch on this device</button>
 <small>Saved batches include track details. Check the destination again when reopening a batch.</small>
 <div id="st-bookmarks"></div></details>
 <details id="st-source" open><summary>Add tracks or read a playlist</summary>
 <label>Playlist name for ungrouped input<input type="text" id="st-name" placeholder="e.g. Sunday Kitchen"></label>
 <label>Tracks or playlists<textarea id="st-text" spellcheck="false" placeholder="First Light, Asha Vale&#10;City Rain, Mira Rao"></textarea></label>
 <label class="cc-drop" id="st-drop">Drop files here or choose files<input type="file" multiple id="st-files" accept=".csv,.tsv,.txt,.md,.json,.xlsx,.xls"></label>
 <details><summary>Format, columns &amp; templates</summary>
 <label>Text format<select id="st-order"><option value="">Auto · rows or tables</option><option value="artist">Artist – Title</option><option value="title">Title – Artist</option><option value="titles">Comma-separated titles</option></select></label>
 <label><input type="checkbox" id="st-first"> First line is the playlist name</label>
 <label>Column order, comma separated<input type="text" id="st-map" placeholder="Title, Artist, Album, Year, Playlist"></label>
 <label><input type="checkbox" id="st-skip"> Skip custom header row</label>
 <p class="hint">Use [Playlist: Morning] headings, arrays of playlists, one group per Excel sheet or linked Playlists and Tracks sheets. Use text cells for IDs.</p>
 <div class="actions"><button id="st-csv">CSV template</button><button id="st-xlsx">Excel template</button><button id="st-json">JSON template</button></div>
 </details>
 <div class="actions"><button class="primary" id="st-add">Add to batch</button><button id="st-capture">Read open playlist</button><button id="st-restore">Restore draft</button></div>
 </details>
 <div id="st-groups"></div>
 <div class="actions" id="st-group-actions"><button id="st-merge">Merge groups</button><button id="st-backup">Export batch</button><button id="st-clear">Clear batch</button></div>
 </div>
 <div class="field-card" id="st-local" hidden><b>Destination list</b><label>Paste a second list<textarea id="st-compare-text"></textarea></label>
 <label>Or choose an export<input type="file" id="st-compare-file" accept=".csv,.tsv,.md,.txt,.json,.xlsx,.xls"></label></div>
 <div class="field-card" id="st-transfer" hidden><b>Send a copy to another player</b>
 <label>Destination<select id="st-target"></select></label><small>The source stays unchanged. Open a separate player tab to check the destination and approve the copy. Repeat for more destinations.</small>
 <div id="st-share"></div><button class="primary" id="st-send">Open transfer in new tab</button></div>
 <div class="field-card" id="st-control">
 <b id="st-heading"></b><small id="st-notice"></small>
 <label id="st-continue-label"><input type="checkbox" id="st-continue"> Continue independent playlists after a group error</label>
 <div class="actions"><button class="primary" id="st-check">Check destinations</button><button id="st-resolve" hidden>Find recordings</button><button class="primary" id="st-run" hidden>Approve &amp; save</button>
 <button id="st-pause" hidden>Pause</button><button id="st-stop" hidden>Stop</button></div>
 <progress id="st-progress" hidden aria-label="Batch progress"></progress>
 </div>
 <div id="st-message" class="cc-message" role="status" aria-live="polite">Start with a list or read a playlist on this page.</div>
 <div id="st-results"></div>
 <div id="st-exports" class="field-card" hidden><b>Comparison &amp; results</b><div class="actions"><button id="st-report-json">JSON</button><button id="st-report-csv">CSV</button><button id="st-report-xlsx">Excel</button><button id="st-retry">Prepare unresolved</button><button id="st-before">Export original destinations</button></div></div>
 <details class="field-card" id="st-diagnostics"><summary>Runs &amp; logs</summary>
 <label>Diagnostic detail<select id="st-level"></select></label>
 <small>Local events omit titles, URLs and identifiers. Detailed playlist logs in the creator can include music metadata. Off stops new logging.</small>
 <div class="actions"><button id="st-probe">Test page readers</button><button id="st-refresh">Refresh</button><button id="st-export-log">Export diagnostics</button><button id="st-clear-log">Clear logs</button></div><pre id="st-log" class="cc-log"></pre>
 </details>`;
    const $ = (name) => box.querySelector('#st-' + name);
    const mode = () => $('mode').value;
    const message = (s) => {
      $('message').textContent = s;
    };
    const stateKey = 'studio.draft';
    let groups = [],
      plans = [],
      busy = false,
      paused = false,
      abort,
      token,
      edit = -1,
      files = [],
      sequence = 0;
    function options() {
      return {
        name: $('name').value.trim(),
        first: $('first').checked,
        order: $('order').value,
        mapping: $('map').value.trim(),
        skipHeader: $('skip').checked,
        provider: source.id,
        newVisibility: $('default-privacy').value,
        matching: $('match').value,
        mode: 'addMissing',
        sources: groups,
      };
    }
    function logView() {
      $('log').textContent = P.events()
        .reverse()
        .map((e) => JSON.stringify(e))
        .join('\n');
    }
    function safe(fn) {
      return async (...args) => {
        try {
          await fn(...args);
        } catch (e) {
          P.note('Error', 'Studio', { reasonCode: e.name || 'Error' });
          message(e.message);
          logView();
        }
      };
    }
    if (source.id === 'youtube') $('default-privacy').add(new Option('Unlisted', 'unlisted'));
    const prefsKey = 'studio.preferences',
      bookmarksKey = 'studio.bookmarks';
    function restorePreferences() {
      const prefs = JSON.parse(cuePrefs.getItem(prefsKey) || '{}');
      for (const [k, v] of Object.entries({
        'default-privacy': 'private',
        match: 'balanced',
        map: '',
        order: '',
      }))
        $(k).value = prefs[k] ?? v;
      for (const k of ['skip', 'first']) $(k).checked = prefs[k] === true;
    }
    restorePreferences();
    $('remember').onclick = () => {
      const prefs = {};
      for (const k of ['default-privacy', 'match', 'map', 'order']) prefs[k] = $(k).value;
      for (const k of ['skip', 'first']) prefs[k] = $(k).checked;
      cuePrefs.setItem(prefsKey, JSON.stringify(prefs));
      message('Saved defaults for ' + source.name + '.');
    };
    $('reset').onclick = () => {
      cuePrefs.removeItem(prefsKey);
      restorePreferences();
      message('Restored defaults for new groups.');
    };
    const bookmarks = () => JSON.parse(cuePrefs.getItem(bookmarksKey) || '[]');
    function drawBookmarks() {
      const holder = $('bookmarks');
      holder.replaceChildren();
      for (const item of bookmarks()) {
        const row = node('div', null, 'actions');
        row.append(
          button('Open ' + item.name, () => {
            if (groups.length && !confirm('Replace the current draft with this saved batch?')) return;
            $('mode').value = item.mode;
            add(item.groups, true);
          }),
          button('Delete', () => {
            if (!confirm('Delete the saved batch “' + item.name + '” from this device?')) return;
            cuePrefs.setItem(bookmarksKey, JSON.stringify(bookmarks().filter((x) => x.name !== item.name)));
            drawBookmarks();
          })
        );
        holder.append(row);
      }
    }
    drawBookmarks();
    $('bookmark').onclick = safe(async () => {
      ensureGroups();
      const name = $('bookmark-name').value.trim();
      if (!name) throw Error('Enter a batch name to save.');
      const saved = bookmarks();
      if (saved.some((g) => g.name === name) && !confirm('Replace the saved batch with this name?')) return;
      const data = JSON.stringify([...saved.filter((g) => g.name !== name), { name, groups, mode: mode() }]);
      if (new TextEncoder().encode(data).length > 2600000)
        throw Error('Saved batches are full. Export a JSON backup instead.');
      cuePrefs.setItem(bookmarksKey, data);
      await cueStorage.flush();
      drawBookmarks();
      message('Saved “' + name + '” locally.');
    });
    function persist() {
      const data = JSON.stringify({ groups, mode: mode(), at: Date.now() });
      if (data.length < 2800000) cueSession.setItem(stateKey, data);
      else {
        cueSession.removeItem(stateKey);
        message('Draft is too large for tab storage. Export a backup.');
      }
    }
    function invalidate() {
      plans = [];
      $('results').replaceChildren();
      $('exports').hidden = true;
      $('run').hidden = $('resolve').hidden = true;
    }
    function queue(group, songs) {
      const shadow = root.getRootNode(),
        field = shadow.querySelector('#guide-track-input'),
        name = shadow.querySelector('#guide-track-name');
      if (!field) {
        message('Export the batch to open these tracks.');
        return;
      }
      if (field.value && !confirm('Replace the Link queue draft?')) return;
      if (name) {
        name.value = group.name;
        name.dispatchEvent(new Event('input', { bubbles: true }));
      }
      field.value = songs.map((s) => [s.songName, s.artistName, s.year].filter(Boolean).join(' ')).join('\n');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      musicPanel.select('guide');
    }
    function refresh() {
      $('local').hidden = mode() !== 'files';
      $('transfer').hidden = mode() !== 'transfer';
      $('control').hidden = mode() === 'transfer';
      $('heading').textContent =
        mode() === 'files' ? 'Compare locally' : source.name + (auto ? '' : ' · guided');
      $('check').textContent =
        mode() === 'files' ? 'Compare lists' : auto ? 'Check destinations' : 'Compare with open playlist';
      $('continue-label').hidden = !auto || mode() === 'files';
      $('notice').textContent =
        mode() === 'files'
          ? 'Files stay in the extension. No searches or playlist changes.'
          : auto
            ? 'Review missing tracks before any search or save. New playlists default to Private. Existing visibility stays unchanged.'
            : 'Open a playlist to compare visible tracks. Complete the saves in the player.';
      if (!groups.length) $('source').open = true;
      $('group-actions').hidden = !groups.length;
      $('merge').hidden = groups.length < 2;
      $('groups').replaceChildren();
      $('share').replaceChildren();
      groups.forEach((g, i) => {
        const share = node('label'),
          chosen = node('input');
        chosen.type = 'checkbox';
        chosen.checked = true;
        chosen.value = i;
        share.append(chosen, document.createTextNode(' ' + g.name + ' · ' + g.songs.length));
        $('share').append(share);
        const card = node('div', null, 'cc-group');
        card.append(node('b', i + 1 + '. ' + g.name + ' · ' + g.songs.length + ' tracks'));
        const invalid = g.songs.filter((s) => s.invalid).length;
        if (invalid) card.append(node('small', invalid + ' invalid row(s). Edit or exclude them.'));
        if (g.partial) card.append(node('small', 'Visible rows only. The source may be incomplete.'));
        const actions = node('div', null, 'actions');
        actions.append(
          button('Edit', () => {
            invalidate();
            edit = i;
            $('source').open = true;
            $('text').value = JSON.stringify(g, null, 2);
            $('add').textContent = 'Replace group';
            $('text').focus();
          }),
          button('Remove', () => {
            groups.splice(i, 1);
            edit = -1;
            $('add').textContent = 'Add to batch';
            invalidate();
            persist();
            refresh();
          })
        );
        if (i > 0)
          actions.append(
            button('Move up', () => {
              [groups[i - 1], groups[i]] = [groups[i], groups[i - 1]];
              invalidate();
              persist();
              refresh();
            })
          );
        if (!auto && mode() === 'createCopy' && g.mode !== 'compareOnly')
          actions.append(
            button('New list in Link queue', () =>
              queue(
                g,
                g.songs.filter((s) => !s.invalid)
              )
            )
          );
        const details = node('details');
        details.append(node('summary', 'Destination & tracks'));
        const targetName = node('input');
        targetName.type = 'text';
        targetName.value = g.name;
        targetName.setAttribute('aria-label', 'Destination name');
        targetName.onchange = () => {
          g.name = targetName.value.trim();
          invalidate();
          persist();
          refresh();
        };
        details.append(targetName);
        const url = node('input');
        url.type = 'text';
        url.value = g.target.playlistUrl || '';
        url.placeholder = 'Existing playlist URL (optional)';
        url.setAttribute('aria-label', url.placeholder);
        url.onchange = () => {
          g.target.playlistUrl = url.value.trim();
          g.target.playlistId = '';
          invalidate();
          persist();
        };
        details.append(url);
        const visibility = node('select');
        visibility.setAttribute('aria-label', 'New playlist visibility');
        for (const v of ['private', 'public', 'unlisted']) visibility.add(new Option('New · ' + v, v));
        visibility.value = g.target.newVisibility;
        visibility.onchange = () => {
          g.target.newVisibility = visibility.value;
          invalidate();
          persist();
        };
        details.append(
          visibility,
          node(
            'small',
            (g.target.provider || source.id) +
              ' · ' +
              g.mode +
              (g.target.playlistId ? ' · ' + g.target.playlistId : '')
          )
        );
        const preview = node('ol');
        for (const song of g.songs.slice(0, 80)) {
          const item = node('li'),
            label = node('span', [P.label(song), song.invalid].filter(Boolean).join(' — '));
          const editTrack = button('Edit track', () => {
            invalidate();
            const fields = node('div', null, 'cc-cols');
            const data = {};
            for (const [key, caption] of [
              ['songName', 'Title'],
              ['artistName', 'Artist'],
              ['year', 'Year'],
              ['album', 'Album'],
              ['version', 'Version'],
            ]) {
              const field = node('label', caption),
                input = node('input');
              input.type = 'text';
              input.value = song[key] || '';
              data[key] = input;
              field.append(input);
              fields.append(field);
            }
            const commit = button('Apply', () => {
              const updated = { ...song, invalid: '', trackId: '', songUrl: '', isrc: '', chosenId: '' };
              for (const [k, el] of Object.entries(data)) updated[k] = el.value;
              g.songs[g.songs.indexOf(song)] = F.track(updated, song.source);
              invalidate();
              persist();
              refresh();
            });
            item.replaceChildren(
              fields,
              commit,
              button('Cancel', () => item.replaceChildren(label, editTrack))
            );
            data.songName.focus();
          });
          editTrack.className = 'utility';
          item.append(label, editTrack);
          preview.append(item);
        }
        details.append(preview);
        if (g.songs.length > 80) details.append(node('small', 'First 80 shown. Edit to see the full list.'));
        card.append(actions, details);
        $('groups').append(card);
      });
    }
    function clearFields() {
      edit = -1;
      files = [];
      $('text').value = '';
      $('files').value = '';
      $('add').textContent = 'Add to batch';
    }
    function add(next, replace = false) {
      if (!next.length) throw Error('Supply tracks or choose a file.');
      if (next.some((g) => g.songs.length > 10000)) throw Error('Split the list into smaller groups.');
      if (next.some((g) => !g.name.trim())) throw Error('Enter a name for each playlist.');
      if (replace) groups = [];
      if (edit !== -1 && !replace) groups.splice(edit, 1, ...next);
      else groups.push(...next);
      invalidate();
      clearFields();
      $('source').open = false;
      persist();
      refresh();
      message(
        groups.length +
          ' playlist(s) · ' +
          groups.reduce((n, g) => n + g.songs.length, 0) +
          ' tracks in this batch.'
      );
    }
    async function parseInput() {
      const opts = options(),
        next = F.parse($('text').value, opts);
      for (const file of files)
        next.push(...(await readFile(file, { ...opts, sources: [...groups, ...next] })));
      if (!next.length) throw Error('Paste a list or select a file.');
      add(next);
    }
    function chooseFiles(list) {
      invalidate();
      files = Array.from(list);
      message(files.map((x) => x.name).join(' · ') + ' — choose Add to batch to preview.');
    }
    $('text').addEventListener('input', invalidate);
    $('files').onchange = (e) => chooseFiles(e.target.files);
    $('drop').ondragover = (e) => e.preventDefault();
    $('drop').ondrop = (e) => {
      e.preventDefault();
      if (!busy) chooseFiles(e.dataTransfer.files);
    };
    $('add').onclick = safe(parseInput);
    $('mode').onchange = () => {
      invalidate();
      refresh();
      if (groups.length) persist();
    };
    for (const k of ['compare-text', 'compare-file']) $(k).oninput = invalidate;
    $('match').onchange = () => {
      for (const g of groups) g.matching = $('match').value;
      invalidate();
      persist();
    };
    $('clear').onclick = () => {
      if (!confirm('Clear this batch and its saved draft?')) return;
      groups = [];
      clearFields();
      cueSession.removeItem(stateKey);
      invalidate();
      refresh();
      message('Batch cleared.');
    };
    $('restore').onclick = safe(() => {
      const saved = JSON.parse(cueSession.getItem(stateKey) || 'null');
      if (!saved?.groups.length) throw Error('No draft in this tab.');
      $('mode').value = saved.mode;
      add(saved.groups, true);
    });
    $('merge').onclick = safe(() => {
      const name = $('name').value.trim() || groups[0].name;
      if (
        !confirm(
          'Merge all groups into “' + name + '” in this order? Duplicate recordings will be counted once.'
        )
      )
        return;
      if (groups.some((g) => g.mode === 'compareOnly')) throw Error('Keep comparison-only groups separate.');
      add([F.group({ name, songs: groups.flatMap((g) => g.songs) }, options())], true);
    });
    $('backup').onclick = () =>
      download('Batch.json', JSON.stringify({ schemaVersion: 2, playlists: groups }, null, 2));
    const example = [
      ['Playlist', 'Title', 'Artist', 'Year', 'Album', 'Duration'],
      ['Morning', 'First Light', 'Asha Vale', '2021', 'North Road', '03:23'],
      ['Evening', 'City Rain', 'Mira Rao', '', '', ''],
    ];
    $('csv').onclick = () => download('Template.csv', F.csv(example), 'text/csv');
    $('xlsx').onclick = safe(() =>
      excel('Template', [
        {
          name: 'Playlists',
          rows: [
            ['PlaylistKey', 'Playlist', 'NewVisibility'],
            ['am', 'Morning', 'private'],
            ['pm', 'Evening', 'private'],
          ],
        },
        {
          name: 'Tracks',
          rows: [
            ['PlaylistKey', ...example[0].slice(1)],
            ['am', ...example[1].slice(1)],
            ['pm', ...example[2].slice(1)],
          ],
        },
      ])
    );
    $('json').onclick = () =>
      download(
        'Template.json',
        JSON.stringify({ schemaVersion: 2, playlists: F.parse(F.csv(example)) }, null, 2)
      );
    function display() {
      $('results').replaceChildren();
      $('exports').hidden = !plans.length;
      $('before').hidden = !plans.some((p) => p.binding.url && p.binding.inventory?.length);
      const selected = () =>
        plans
          .filter((p) => !p.readOnly && !p.done && p.group.mode !== 'compareOnly')
          .flatMap((p) => p.rows.filter((r) => r.selected));
      function update(action) {
        if (action === 'comparison') message(P.counts(plans.flatMap(p => p.rows)) + ' · Updated locally');
        const n = selected().length;
        $('run').hidden = $('resolve').hidden = !n || !auto || busy;
        $('run').textContent = 'Approve & save · ' + n;
      }
      for (const plan of plans) {
        const holder = node('div');
        $('results').append(holder);
        renderPlan(holder, plan, update);
        if (!auto && !plan.local && mode() !== 'compareOnly' && plan.group.mode !== 'compareOnly') {
          const remaining = plan.rows.filter((r) => ['Missing', 'Review'].includes(r.status));
          if (remaining.length)
            holder.append(
              button('Open remaining in Link queue', () => {
                queue(
                  plan.group,
                  remaining.map((r) => r.song)
                );
              })
            );
        }
      }
      update();
    }
    function lock(value) {
      busy = value;
      for (const k of [
        'preferences',
        'source',
        'groups',
        'group-actions',
        'local',
        'transfer',
        'results',
        'exports',
      ])
        $(k).inert = value;
      for (const k of ['mode', 'match', 'check', 'continue']) $(k).disabled = value;
      $('pause').hidden = $('stop').hidden = $('progress').hidden = !value;
      $('resolve').disabled = $('run').disabled = value;
      if (!value) {
        paused = false;
        $('pause').textContent = 'Pause';
        display();
        logView();
        if (plans.length) $('control').scrollIntoView({ block: 'nearest' });
      }
    }
    async function boundary() {
      while (paused && !abort.signal.aborted) await new Promise((r) => setTimeout(r, 200));
      abort.signal.throwIfAborted();
    }
    $('pause').onclick = () => {
      paused = !paused;
      $('pause').textContent = paused ? 'Resume' : 'Pause';
      message(paused ? 'Pausing before the next track.' : 'Resuming…');
    };
    $('stop').onclick = () => {
      abort?.abort(Error('Stopped. Compare again to reconcile prior saves.'));
      message('Stopping after the current action…');
    };
    async function lease(op) {
      const r = await chrome.runtime.sendMessage({ channel: 'playlist', op, token });
      if (!r || r.error) throw Error(r?.error || 'Could not claim the playlist workspace.');
    }
    chrome.runtime.onMessage.addListener((m, _, reply) => {
      if (m?.op === 'playlistAlive' && token && token === m.token) reply({ alive: true });
    });
    window.addEventListener('pagehide', () => abort?.abort());
    async function execute(kind, fn, helper = true) {
      if (busy) return;
      const start = Date.now(),
        run = crypto.randomUUID();
      sequence = 0;
      let verifier,
        claimed = false;
      abort = new AbortController();
      token = run;
      lock(true);
      try {
        P.note('Info', kind, { count: groups.length, run });
        if (helper) {
          verifier = P.helper(run);
          await lease('claim');
          claimed = true;
        }
        $('progress').max = Math.max(groups.length, 1);
        $('progress').value = 0;
        const context = {
          verifier,
          ownerToken: run,
          signal: abort.signal,
          boundary,
          intent: P.intent,
          textInput: true,
          onProgress: (p) => {
            message(
              'Group ' +
                (sequence + 1) +
                ' · ' +
                p.phase +
                ' · ' +
                p.summary.processed +
                '/' +
                p.summary.requested
            );
            if (p.phase !== context.last) {
              P.note('Debug', p.phase, { group: sequence + 1, row: p.activeIndex, run });
              context.last = p.phase;
            }
          },
        };
        await fn(context);
        P.note('Info', kind + ' finished', { elapsedMs: Date.now() - start, run });
      } finally {
        if (verifier) P.close(verifier);
        if (claimed) await lease('release').catch(() => {});
        token = null;
        abort = null;
        lock(false);
      }
    }
    async function snapshot(ctx) {
      const url = location.href;
      let name =
        adapter?.sourceTitle?.(document) || document.querySelector('main h1,h1')?.textContent?.trim();
      const market = source.id === 'amazon' ? location.hostname.split('.').at(-1) : '';
      if (auto) {
        if (!adapter?.isPlaylist(document) || !name)
          throw Error('Open the saved playlist in this tab first.');
        const ref = F.group({
          name,
          songs: ['Read only'],
          target: { provider: source.id, playlistUrl: url, ifMissing: 'stop' },
        });
        const plan = await P.inspect(ref, ctx);
        if (location.href !== url) throw Error('The source changed during capture.');
        return {
          name,
          songs: plan.binding.inventory.map((r, i) =>
            F.track(
              {
                title: r.title,
                artist: r.artist || r.artists,
                album: r.album,
                year: r.year || r.releaseYear,
                duration: r.duration,
                trackId: r.id || r.trackId,
                provider: source.id,
                market,
                position: i + 1,
              },
              'Source · ' + (i + 1)
            )
          ),
          url: plan.binding.url,
          partial: plan.partial,
        };
      }
      const d = cueDiscover.read();
      if (!d.songs.length) throw Error('No readable tracks. Use a playlist export instead.');
      return { ...d, url, partial: true };
    }
    $('capture').onclick = safe(() =>
      execute(
        'Read source',
        async (ctx) => {
          const snap = await snapshot(ctx);
          if (!snap.songs.length) throw Error('This playlist contains no saved tracks.');
          if (
            snap.partial &&
            !confirm('Only ' + snap.songs.length + ' visible rows were readable. Use this partial source?')
          )
            return;
          const g = F.group({ name: $('name').value.trim() || snap.name, songs: snap.songs }, options());
          g.sourceUrl = snap.url;
          g.sourceProvider = source.id;
          g.partial = snap.partial;
          g.key = 'source-' + (groups.length + 1);
          add([g]);
          message(
            'Captured ' +
              g.songs.length +
              ' tracks. Check the list, then choose Transfer playlists to copy it.'
          );
        },
        auto
      )
    );
    for (const service of cueSources.definitions)
      for (const origin of service.origins) {
        if (origin === location.origin || origin === 'https://jiosaavn.com') continue;
        $('target').add(
          new Option(
            service.name +
              (service.id === 'amazon' ? ' · ' + origin.split('.').at(-1).toUpperCase() : '') +
              (['youtube', 'amazon'].includes(service.id) ? '' : ' · guided'),
            origin
          )
        );
      }
    $('target').value = source.id === 'amazon' ? 'https://music.youtube.com' : 'https://music.amazon.in';
    function ensureGroups() {
      if ($('text').value.trim() || files.length)
        throw Error('Choose Add to batch to preview your changes first.');
      if (!groups.length) throw Error('Add a list or read the open playlist first.');
    }
    $('send').onclick = safe(async () => {
      ensureGroups();
      const origin = $('target').value;
      const sending = Array.from($('share').querySelectorAll(':checked'), (el) => groups[Number(el.value)]);
      if (!sending.length) throw Error('Select the source playlists to send.');
      if (
        !confirm(
          'Copy ' +
            sending.length +
            ' playlist draft(s) to ' +
            origin +
            ' in a separate tab? Songs stay in the source. Review the new tab before saving.'
        )
      )
        return;
      await rpc('transfer', { origin, groups: sending });
      message('Draft sent. Check the destination in the new tab.');
    });
    function prep(g) {
      const policy = P.policyFor(g);
      const normalized = { ...g, songs: P.normalizeLinks(g.songs, policy) };
      if (mode() === 'compareOnly' || (mode() === 'createCopy' && g.mode !== 'compareOnly'))
        normalized.mode = mode();
      return normalized;
    }
    async function compare(ctx) {
      const local = mode() === 'files';
      let dest;
      if (local) {
        const file = $('compare-file').files[0];
        dest = file
          ? await readFile(file, { name: 'Destination' })
          : F.parse($('compare-text').value, { name: 'Destination' });
        if (!dest.length) throw Error('Paste or choose a second list.');
      } else if (!auto) dest = [await snapshot(ctx)];
      const names = new Set();
      for (const g of groups) {
        const ref = g.name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!local && names.has(ref))
          throw Error('Duplicate destination name. Merge or rename these groups first.');
        names.add(ref);
      }
      for (const [i, raw] of groups.entries()) {
        sequence = i;
        await boundary();
        const group = prep(raw);
        try {
          let plan;
          if (local || !auto) {
            const matches = dest.filter((g) => cueMatch.norm(g.name) === cueMatch.norm(group.name));
            if (matches.length > 1) throw Error('More than one local destination has this name.');
            const target = dest.length === 1 ? dest[0] : matches[0];
            if (!target) throw Error('No matching destination group for ' + group.name);
            if (!local && cueMatch.norm(target.name) !== cueMatch.norm(group.name))
              throw Error('Open the matching destination or rename this group first.');
            const policy = P.policyFor(group);
            const localAmazon = local && policy.provider === 'amazon';
            const saved = localAmazon ? P.normalizeLinks(target.songs, policy) : target.songs;
            const partial = target.partial || saved.some(s => s.invalid);
            const diff = cueMatch.compare(group.songs, saved, {
              ...(localAmazon ? policy : { strict: group.matching === 'strict' }),
              partial,
            });
            plan = {
              group,
              local,
              partial,
              readOnly: true,
              binding: { url: local ? '' : target.url },
              ...diff,
            };
          } else {
            const invalid = group.songs.every((s) => s.invalid);
            if (invalid) throw Error('No valid tracks in ' + group.name + '. Edit the group first.');
            plan = await P.inspect(group, ctx);
            plan.readOnly = group.mode === 'compareOnly';
          }
          P.note('Info', 'Compared', {
            group: i + 1,
            count: plan.rows.length,
            missing: plan.rows.filter((r) => r.status === 'Missing').length,
          });
          plans.push(plan);
        } catch (e) {
          plans.push({
            group,
            readOnly: true,
            binding: {},
            rows: group.songs.map((song, j) => ({
              song,
              index: j + 1,
              status: 'Blocked',
              reason: e.message,
            })),
            extras: [],
          });
          if (!$('continue').checked || ctx.signal.aborted) throw e;
        }
        $('progress').value = i + 1;
      }
      message(
        P.counts(plans.flatMap((p) => p.rows)) + '\nNo searches or saves made. Review each playlist below.'
      );
    }
    function check() {
      ensureGroups();
      invalidate();
      return execute('Compare', compare, auto && mode() !== 'files');
    }
    $('check').onclick = safe(check);
    async function process(resolveOnly) {
      const active = plans.filter(
        (p) => !p.readOnly && !p.done && p.group.mode !== 'compareOnly' && p.rows.some((r) => r.selected)
      );
      if (!active.length) throw Error('Run a comparison and select missing tracks.');
      const question = resolveOnly
        ? 'Look up selected tracks on ' + source.name + ' without saving?'
        : active.map(P.approve).join('\n');
      if (!confirm(question)) return;
      await execute(resolveOnly ? 'Resolve' : 'Save', async (ctx) => {
        let errors = 0;
        for (const [i, plan] of active.entries()) {
          sequence = i;
          await boundary();
          const { group, binding, rows } = plan;
          const selected = rows.flatMap((r, i) => (r.selected ? [i] : []));
          const task = { ...ctx, ...P.settings(group), binding, selected, resolveOnly };
          try {
            P.note('Info', resolveOnly ? 'Lookup' : 'Approved', { group: i + 1, count: selected.length });
            const result = await P.run(P.input(group), task);
            const returned = result.rows || result.songs;
            if (result.url) plan.binding.url = result.url;
            if (!resolveOnly)
              P.reconcile(
                result.url,
                returned.filter((r) => r.verified)
              );
            for (const j of selected) {
              const out = returned[j],
                r = rows[j];
              r.selected = false;
              r.catalog = resolveOnly;
              r.candidates = out.options || [];
              r.score = r.candidates[0]?.score;
              r.reason = out.detail || out.status;
              if (resolveOnly && out.choice) {
                r.record = out.choice;
                r.song.chosenId = out.choice.id || out.choice.trackId;
                r.status = 'Ready';
                r.selected = true;
              } else if (out.verified) {
                r.status = out.submitted ? 'Verified added' : 'Verified present';
                r.id = out.track;
              } else if (out.status === 'already present') {
                r.status = 'Already present';
                r.id = out.track;
              } else if (out.status === 'duplicate input') r.status = 'Duplicate';
              else if (out.submitted) r.status = 'Unverified';
              else if (r.candidates.length && resolveOnly) r.status = 'Review';
              else r.status = out.status === 'no song result' ? 'No match' : 'Unresolved';
              const pick = out.choice || out.selected;
              if (source.id === 'amazon' && pick?.fallback) r.firstSong = pick;
              if (r.firstSong && r.firstSong.id === (out.track || out.choice?.id)) {
                r.reason = 'First song fallback · ' + P.label(r.firstSong) + ' · ' + r.firstSong.id +
                  (out.detail ? ' · ' + out.detail : '');
                r.score = undefined;
              }
              P.note(
                ['Unverified', 'Unresolved', 'No match'].includes(r.status) ? 'Warn' : 'Debug',
                'Row outcome',
                { row: j + 1, group: i + 1, status: r.status, score: r.score }
              );
            }
            plan.done = !resolveOnly;
            if (result.error) throw Error(result.error);
          } catch (e) {
            errors++;
            plan.done = true;
            for (const r of rows.filter((r) => r.selected)) {
              r.selected = false;
              r.status = 'Unresolved';
              r.reason = e.message;
            }
            if (
              ctx.signal.aborted ||
              !$('continue').checked ||
              /sign.in|redirect|lease|account|changed|closed|permission/i.test(e.message)
            )
              throw e;
          }
          $('progress').value = i + 1;
        }
        message(
          (resolveOnly
            ? 'Lookup finished. Review the recordings before saving.'
            : 'Finished. Check any unresolved saves before retrying.') +
            '\n' +
            P.counts(plans.flatMap((p) => p.rows)) +
            (errors ? '\n' + errors + ' group errors' : '')
        );
      });
    }
    $('resolve').onclick = safe(() => process(true));
    $('run').onclick = safe(() => process(false));
    $('retry').onclick = safe(() => {
      const pending = groups.slice(plans.length);
      const next = plans
        .map((p) => ({
          ...p.group,
          target: {
            ...p.group.target,
            ...(p.binding.url ? { playlistUrl: p.binding.url, ifMissing: 'stop' } : {}),
          },
          mode: p.group.mode === 'createCopy' && p.binding.url ? 'addMissing' : p.group.mode,
          songs: p.rows
            .filter(
              (r) =>
                !['Duplicate', 'Already present', 'Verified added', 'Verified present'].includes(r.status)
            )
            .map((r) => ({ ...r.song, allowTitle: false })),
        }))
        .filter((g) => g.songs.length);
      next.push(...pending);
      if (!next.length) throw Error('No unresolved tracks remain.');
      if (confirm('Replace the draft with unresolved tracks only? Check destinations again before saving.')) {
        if (mode() === 'createCopy') $('mode').value = 'addMissing';
        add(next, true);
      }
    });
    function report() {
      return plans.flatMap((p) =>
        [...p.rows, ...p.extras].map((r) => ({
          Playlist: p.group.name,
          Destination: p.binding.url || '',
          Row: r.index,
          Source: r.song.source,
          Title: r.song.songName || r.song.title,
          Artist: r.song.artistName || r.song.artists || r.song.artist,
          Year: r.song.year,
          Album: r.song.album,
          Version: r.song.version,
          Status: r.status,
          Reason: r.reason,
          Score: r.score,
          MatchedTitle: r.record?.title || r.record?.songName,
          MatchedArtist: r.record?.artists || r.record?.artist || r.record?.artistName,
          RecordingID: r.id || r.record?.trackId || r.record?.id,
          SongURL: r.record?.songUrl,
        }))
      );
    }
    function matrix() {
      const data = report();
      return [Object.keys(data[0]), ...data.map((r) => Object.values(r))];
    }
    $('before').onclick = safe(() => {
      const snapshots = plans
        .filter((p) => p.binding.url && p.binding.inventory?.length)
        .map((p) => ({
          name: p.group.name,
          key: 'backup-' + p.group.name,
          sourceUrl: p.binding.url,
          sourceProvider: source.id,
          songs: p.binding.inventory.map((s, i) =>
            F.track(
              {
                ...s,
                trackId: s.id || s.trackId,
                provider: source.id,
                market: P.policyFor(p.group).market,
                position: i + 1,
                year: s.releaseYear || s.year,
              },
              'Destination · ' + (i + 1)
            )
          ),
        }));
      if (!snapshots.length) throw Error('No nonempty destination inventory is available.');
      download('Before.json', JSON.stringify({ schemaVersion: 2, playlists: snapshots }, null, 2));
    });
    $('report-json').onclick = () => download('Results.json', JSON.stringify(report(), null, 2));
    $('report-csv').onclick = () => download('Results.csv', '\uFEFF' + F.csv(matrix()), 'text/csv');
    $('report-xlsx').onclick = safe(() => excel('Results', [{ name: 'Results', rows: matrix() }]));
    for (const v of P.levels) $('level').add(new Option(v, v));
    $('level').value = P.level();
    $('level').onchange = () => cuePrefs.setItem('studio.level', $('level').value);
    $('diagnostics').ontoggle = logView;
    $('refresh').onclick = logView;
    $('export-log').onclick = () => download('Diagnostics.json', JSON.stringify(P.events(), null, 2));
    $('clear-log').onclick = () => {
      cueSession.removeItem(P.history);
      cueSession.removeItem('amazonMusic.import.latest');
      logView();
    };
    $('probe').onclick = safe(() => {
      const selectors =
        source.id === 'youtube'
          ? [
              'ytmusic-search-box input#input',
              'ytmusic-playlist-shelf-renderer',
              'ytmusic-responsive-list-item-renderer',
              'ytmusic-menu-popup-renderer [role=menuitem]',
            ]
          : source.id === 'amazon'
            ? [
                '[data-testid="SearchBox_TextInput"]',
                '[data-testid$="_TrackTitle"]',
                '[data-testid="AddToPlaylistModal"]',
              ]
            : ['[role=row]', '[itemprop=name]', 'main h1'];
      const counts = Object.fromEntries(selectors.map((k) => [k, document.querySelectorAll(k).length]));
      P.note('Info', 'Page probe', { selectors: counts });
      logView();
      message(
        Object.entries(counts)
          .map(([s, n]) => n + ' × ' + s)
          .join('\n')
      );
    });
    accept = safe(async (text, name, compare, parsed, review) => {
      if (busy) throw Error('Finish the active batch first.');
      if (!text.trim()) {
        $('source').open = true;
        message('Add files or read the open playlist.');
        return;
      }
      if (groups.length && !confirm('Replace the Studio draft with this list?')) return;
      $('mode').value = compare ? 'compareOnly' : 'addMissing';
      $('name').value = name || parsed?.albumName || '';
      $('source').open = true;
      $('text').value = text;
      if (review && source.id === 'amazon') {
        const group = F.group({
          name, songs: review.matches.map(m => m.song),
          target: {provider: 'amazon', playlistUrl: review.url, ifMissing: 'stop'}
        }, options());
        add([group], true);
        // A choice is never a save. Check this exact playlist again first
        // and leave existing, conflicting and pending entries alone.
        await check();
        const plan = plans[0];
        if (!plan || plan.readOnly) return;
        let count = 0;
        for (const [i, row] of plan.rows.entries()) {
          row.selected = false;
          if (row.pending || !['Missing', 'Unconfirmed'].includes(row.status)) continue;
          row.catalog = true;
          row.status = 'Review';
          row.candidates = review.matches[i].options;
          row.reason = review.matches[i].reason;
          count++;
        }
        display();
        message(count ? 'Open Match evidence, choose a recording, then use Approve & save.' :
          'The destination check found no remaining recordings to choose. Review the results below.');
        $('results').scrollIntoView({block: 'nearest'});
        return;
      }
      const next =
        parsed && !/"(?:playlists|transfers|tracks)"\s*:|^\s*\[Playlist\s*:/im.test(text)
          ? [F.group(parsed, options())]
          : F.parse(text, options());
      add(next, true);
      if (compare) return check();
    });
    const inbox = cueSession.getItem('studio.inbox');
    if (inbox) {
      cueSession.removeItem('studio.inbox');
      try {
        const packet = JSON.parse(inbox);
        if (packet.expires > Date.now()) {
          add(F.json(packet.groups, options()), true);
          message(
            'Received from ' + packet.from + '. Check destinations to review missing tracks before searching.'
          );
        } else message('Transfer expired. Send the source again.');
      } catch (e) {
        message(e.message);
      }
    }
    refresh();
    return { isActive: () => busy, contextChanged: logView };
  }
  return { mount, renderPlan, accept: (...args) => accept(...args) };
})();

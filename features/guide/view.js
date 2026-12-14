'use strict';

function mountGuide(root, source, kind) {
  const album = kind === 'album';
  const key = 'guide.' + kind;
  const id = suffix => key.replace('.', '-') + '-' + suffix;
  const el = suffix => root.querySelector('#' + id(suffix));
  root.innerHTML = `
    <div class="field-card guide-input">
      <div class="field-heading"><label for="${id('input')}">${album ? 'Album search text' : 'Playlist builder'}</label>
        <button class="utility" id="${id('example')}">Try example</button>
        <button class="utility" id="${id('edit')}" aria-expanded="true" hidden>Edit list</button></div>
      <p class="hint">${album ? 'Paste one search or album link per line. Include an artist or year if you like.' :
      'Paste one song or track link per line. Save a local playlist or add songs in the player.'}</p>
      ${album ? '' : '<input type="text" aria-label="Playlist name" placeholder="Playlist name" maxlength="140" id="' + id('name') + '">'}
      <textarea spellcheck="false" id="${id('input')}" placeholder="${album ? 'Thanda Thanda Pani, Baba Sehgal&#10;Made in India&#10;Devdas, 2002' : 'Lovely Day, Bill Withers&#10;Happy, Pharrell Williams'}"></textarea>
      <div class="actions"><button class="primary" id="${id('build')}">Build queue</button>
        <button id="${id('clear')}">Clear</button><small class="hint" id="${id('count')}"></small></div>
      <div class="message" role="status" id="${id('notice')}"></div>
    </div>
    <div class="field-card guide-work">
      <div class="field-heading"><label for="${id('link')}">Search queue</label><small id="${id('progress')}" class="hint"></small></div>
      <div class="starter" id="${id('empty')}"><div class="mini-record" aria-hidden="true"></div>
        <strong>Your queue starts here</strong>
        <p class="hint">Search in the player, pick the right result and save the link here.</p></div>
      <div class="guide-flow" id="${id('flow')}" hidden>
        <progress aria-label="Links collected" id="${id('meter')}"></progress>
        <div class="now"><div class="eyebrow" id="${id('pos')}"></div><strong id="${id('title')}"></strong></div>
        <div class="actions"><button class="primary" id="${id('search')}">Search player</button>
          <button id="${id('text')}">Copy search</button>
          <button id="${id('skip')}">Skip</button></div>
        <div class="actions" id="${id('apple-actions')}" hidden><button id="${id('lookup')}">Find in Apple catalog</button>
          <span class="hint">Sends this row to Apple.</span></div>
        <div class="suggestions" id="${id('choices')}" hidden></div>
        <p class="hint" id="${id('how')}"></p>
        <div class="paste"><input id="${id('link')}" type="url" autocomplete="off" placeholder="Paste or drop ${album ? 'an album' : 'a track'} link">
          <button id="${id('save')}">Save link</button></div>
        <div class="actions"><button id="${id('capture')}">Save current page</button>
          <button id="${id('remove')}">Remove link</button></div>
        <div class="message" role="status" id="${id('message')}"></div>
        <div class="queue-list" id="${id('list')}" aria-label="Queue entries"></div>
        <div class="actions"><button id="${id('copy')}">Copy links</button><button id="${id('csv')}">Export CSV</button>
          <button id="${id('html')}">${album ? 'Save link list' : 'Save playlist'} (.html)</button></div>
        <button class="primary" hidden id="${id('connect')}">Review private playlist</button>
      </div>
    </div>`;
  const field = el('input'), paste = el('link'), notice = el('notice'), message = el('message');
  const name = el('name'), list = el('list');
  el('how').textContent = album
    ? 'Open an album in this tab and save the page, or paste an album link. Check the edition first.'
    : source.hint + ' Saving links here does not change your account.';
  el('apple-actions').hidden = source.id !== 'apple';
  el('connect').hidden = album || !cueConfig[source.id];
  if (!el('connect').hidden) el('how').textContent = 'Name your playlist and save each track link. Review the queue to create a private playlist in a separate tab.';
  field.value = cueSession.getItem(key + '.draft') || '';
  if (name) name.value = cueSession.getItem(key + '.name') || '';
  let queue, revision = 0;
  try { queue = JSON.parse(cueSession.getItem(key)); } catch { /* A draft can be rebuilt. */ }
  const save = () => cueSession.setItem(key, JSON.stringify(queue));
  const report = e => {message.textContent = e.message;};
  const current = () => queue.rows[queue.index];
  const editor = field.closest('.guide-input');
  function collapse(value) {
    const closed = Boolean(value && queue);
    editor.classList.toggle('collapsed',closed);
    el('edit').hidden = !queue;
    el('edit').textContent = closed ? 'Edit list' : 'Collapse';
    el('edit').setAttribute('aria-expanded',String(!closed));
    editor.querySelector('.field-heading label').textContent = closed ?
      (queue.name || (album ? 'Album list' : 'Playlist')) + ' · ' + queue.rows.length :
      (album ? 'Album search text' : 'Playlist builder');
  }
  el('edit').onclick = () => {
    collapse(!editor.classList.contains('collapsed'));
    if (!editor.classList.contains('collapsed')) field.focus();
  };
  function draft() {
    cueSession.setItem(key + '.draft',field.value);
    if (name) cueSession.setItem(key + '.name',name.value);
    const n = field.value.split(/\r?\n/).filter(t => t.trim()).length;
    el('count').textContent = n ? n + (n === 1 ? ' line' : ' lines') : '';
    el('build').disabled = !n;
    el('example').hidden = Boolean(n);
    notice.textContent = queue && queue.raw !== field.value ? 'Build again to apply edits. Your current queue is still available.' : '';
  }
  field.oninput = draft;
  if (name) name.oninput = () => {
    draft();
    if (queue) {
      queue.name=name.value.trim(); save();
      el('connect').disabled = !queue.name || queue.rows.some(r=>!r.url);
    }
  };
  el('example').onclick = () => {
    field.value = album ? 'Thanda Thanda Pani, Baba Sehgal\nMade in India\nDevdas, 2002' :
      'Lovely Day, Bill Withers\nHappy, Pharrell Williams\nDreams, Fleetwood Mac';
    draft(); field.focus();
  };
  function render() {
    revision++;
    message.textContent = ''; paste.value = '';
    el('choices').hidden = true; el('choices').replaceChildren();
    el('flow').hidden = Boolean(!queue);
    el('empty').hidden = Boolean(queue);
    el('progress').textContent = '';
    el('build').textContent = queue ? 'Rebuild queue' : 'Build queue';
    if (!queue) return;
    const {rows, index} = queue;
    const saved = rows.filter(r => r.url).length;
    const row = current();
    el('progress').textContent = saved + '/' + rows.length + ' saved';
    el('meter').max = rows.length; el('meter').value = saved;
    el('title').textContent = row.label;
    el('pos').textContent = (index+1) + ' of ' + rows.length + (row.url ? ' · Saved' : row.skipped ? ' · Skipped' : ' · Selected');
    el('search').textContent = row.url ? 'Open saved link' : 'Search player';
    el('skip').disabled = Boolean(row.url); el('skip').textContent = row.skipped ? 'Restore' : 'Skip';
    el('remove').hidden = !row.url;
    el('lookup').disabled = Boolean(row.url);
    el('copy').disabled = el('html').disabled = !saved;
    el('connect').disabled = saved !== rows.length || !queue.name;
    const fragment = document.createDocumentFragment();
    rows.forEach((r,i) => {
      const button = document.createElement('button');
      button.className = 'queue-row';
      button.setAttribute('aria-pressed',String(i===index));
      button.dataset.saved = String(Boolean(r.url));
      const pos = document.createElement('span'), label = document.createElement('span'), state = document.createElement('small');
      pos.textContent = String(i+1).padStart(2,'0'); label.textContent = r.label; state.textContent = r.url ? 'Saved' : r.skipped ? 'Skipped' : 'Pending';
      button.title = r.url || r.label;
      button.append(pos,label,state);
      button.onclick = () => {queue.index=i; save(); render(); list.children[i].focus({preventScroll:true});};
      fragment.append(button);
    });
    list.replaceChildren(fragment);
    const entry = list.children[index];
    list.scrollTop = entry.offsetTop - list.clientHeight/2 + entry.offsetHeight/2;
  }
  el('build').onclick = () => {
    try {
      const next = cueQueue.create(field.value,kind,location.href,name?.value);
      const old = new Map(queue?.rows.filter(r => r.url).map(r=>[r.label,r.url]) || []);
      const used = new Set(next.rows.map(r=>r.url));
      for (const row of next.rows) {
        const link = old.get(row.label);
        if (link && !used.has(link)) {row.url=link; used.add(link);}
      }
      if ([...old.values()].some(url=>!used.has(url)) && !confirm('This replaces the current queue and removes links for deleted rows. Continue?')) return;
      next.index = Math.max(0,next.rows.findIndex(r=>!r.url));
      queue = next; queue.raw=field.value;
      if (name) name.value=queue.name;
      save(); draft(); render(); collapse(root.clientWidth < 680);
      el('search').focus({preventScroll:true});
      notice.textContent = queue.rows.length + (queue.rows.length === 1 ? ' unique item' : ' unique items') + ' in the queue.';
    } catch(e) {notice.textContent=e.message;}
  };
  el('clear').onclick = () => {
    if (queue && !confirm('Clear this queue and its saved links?')) return;
    field.value=''; if (name) name.value=''; queue=null;
    cueSession.removeItem(key); collapse(false); draft(); render(); field.focus();
  };
  function assign(url) {
    try {
      cueQueue.assign(queue,url,location.href); save(); render();
      message.textContent = queue.rows.every(r=>r.url) ? 'All links saved. Copy or export your list.' : 'Link saved.';
    } catch(e) {report(e);}
  }
  el('save').onclick = () => assign(paste.value.trim());
  paste.onkeydown = e => {if (e.key==='Enter') assign(paste.value.trim());};
  paste.ondragover = e => e.preventDefault();
  paste.ondrop = e => {e.preventDefault(); paste.value = e.dataTransfer.getData('text/uri-list').split('\n')[0].trim() || e.dataTransfer.getData('text/plain').trim();};
  el('capture').onclick = () => assign(location.href);
  el('remove').onclick = () => {current().url=''; save(); render();};
  el('skip').onclick = () => {current().skipped=!current().skipped; if (current().skipped) cueQueue.advance(queue); save(); render();};
  el('search').onclick = async () => {
    try {
      const row = current(), target = row.url ? cueSources.result(row.url,location.href,kind) : source.search(new URL(location.href),row.label,kind);
      if (!target) throw Error('Invalid player link.');
      const stamp = revision;
      await cueStorage.flush();
      if (stamp === revision) location.assign(target);
    } catch(e) {report(e);}
  };
  async function copy(text) {
    try {await navigator.clipboard.writeText(text); message.textContent='Copied.';}
    catch {message.textContent='Clipboard unavailable. Export the list instead.';}
  }
  el('copy').onclick = () => copy(queue.rows.filter(r=>r.url).map(r=>r.url).join('\n'));
  el('text').onclick = () => copy(current().label);
  function download(ext, type, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data],{type}));
    a.download = (queue.name || 'Crate-and-Cue-' + kind).replace(/[^\p{L}\p{N} _.-]/gu,'_').slice(0,100) + '.' + ext;
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  el('csv').onclick = () => download('csv','text/csv;charset=utf-8','\ufeff'+cueQueue.csv(queue));
  el('html').onclick = () => download('html','text/html;charset=utf-8',cueQueue.playlist(queue,location.href));
  el('lookup').onclick = async () => {
    const stamp = revision, box = el('choices');
    el('lookup').disabled = true; message.textContent = 'Searching the Apple catalog…';
    try {
      const answer = await chrome.runtime.sendMessage({channel:'workspace',op:'lookup',query:current().label,kind});
      if (stamp !== revision) return;
      if (answer.error) throw Error(answer.error);
      box.replaceChildren(); box.hidden=false;
      for (const item of answer.value) {
        const button = document.createElement('button');
        button.textContent = [item.name,item.artist,item.year].filter(Boolean).join(' · ');
        button.onclick = () => assign(item.url);
        box.append(button);
      }
      message.textContent = box.childElementCount ? 'Select a result to save its link.' : 'No matches. Try the player search.';
    } catch(e) {if (stamp === revision) report(e);}
    finally {if (stamp === revision) el('lookup').disabled=false;}
  };
  el('connect').onclick = async () => {
    try {
      const result = await chrome.runtime.sendMessage({channel:'workspace',op:'connect',name:queue.name,links:queue.rows.map(r=>r.url)});
      if (!result || result.error) throw Error(result?.error || 'Connection unavailable.');
    } catch(e) {report(e);}
  };
  draft(); render(); collapse(queue && queue.raw === field.value);
  return {onOpen() {if (queue) render();}};
}

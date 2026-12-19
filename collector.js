'use strict';

function mountAlbumCollector(root, {sessionStorage, localStorage} = globalThis) {
  let job = null, owner = 'none', generation = 0, writes = Promise.resolve(), starting = false;
  const stopped = Symbol('stopped');
  const navKey = 'amazonMusic.albumCollector.navigation4';
  const activeKey = 'amazonMusic.tools.albumRun';
  let selectedId = null, historical = null, reviewing = false;

  async function viewSaved() {
    await ready;
    if (job?.active && owner === 'here') return;
    accept(await rpc('get'));
    if (job) {
      selectedId = job.id;
      historical = null;
    } else {
      // Older collectors kept reports in the site's storage. Read them on request only.
      const byUrl = new Map();
      for (const version of [3, 2, 1]) {
        try {
          const old = JSON.parse(localStorage.getItem('amazonMusic.albumUrlCollector.v' + version) || '[]');
          for (const r of old) {
            if (r.status === 'matched' && r.url && albumPage.albumUrl(r.url) === r.url && !byUrl.has(r.url)) byUrl.set(r.url, r);
          }
        } catch { /* An absent or unreadable legacy report has no recoverable rows. */ }
      }
      const rows = [...byUrl.values()];
      historical = rows.length ? {rows, position: rows.length, logs: []} : null;
      if (!historical) panel.message('No saved album results for this marketplace.');
    }
    reviewing = true;
    render();
  }
  function clearSelection() {
    if (job?.active && owner === 'here') return;
    selectedId = null;
    historical = null;
    reviewing = false;
    render();
  }
  const panel = makeAlbumView(root, {
    start, resume: () => continueRun('resume'), retryFailed: outcome => continueRun('retryFailed', outcome),
    pause: () => pauseRun(), history: viewSaved, clearLog
  }, clearSelection);
  function render() {
    const display = job && selectedId === job.id ? job : historical;
    panel.render(job, owner, display, reviewing);
  }
  class CheckpointError extends Error {}
  async function rpc(op, args = {}) {
    try {
      const result = await chrome.runtime.sendMessage({channel: 'collector', op, ...args});
      if (!result || result.error) throw Error(result?.error || 'Extension disconnected. Refresh this tab and reopen the collector.');
      return result.value;
    } catch (e) {
      throw new CheckpointError(e.message);
    }
  }
  function accept(state) { job = state.job; owner = state.owner; render(); }
  function selectRun(state) {
    historical = null;
    reviewing = false;
    selectedId = state.job.id;
    sessionStorage.setItem(activeKey, selectedId);
    accept(state);
  }
  const revision = () => ({id: job?.id ?? null, revision: job?.revision ?? 0});
  render();
  const ready = rpc('get').then(accept);
  async function clearLog() {
    await ready;
    if (!job || selectedId !== job.id) return;
    const id = job.id, through = (job.logOffset || 0) + job.logs.length;
    await rpc('clearLog', {id, through});
    if (job?.id === id && through > (job.logOffset || 0)) {
      job.logs = job.logs.slice(through - (job.logOffset || 0));
      job.logOffset = through;
      render();
    }
  }
  function log(j, message) {
    j.logs.push(new Date().toLocaleTimeString() + '  ' + message);
    render();
  }
  function save(j, check = () => {}) {
    const op = writes.then(async () => {
      check();
      const ending = !j.active;
      const result = await rpc('save', {id: j.id, revision: j.revision, job: j});
      j.revision = result.revision;
      if (ending && job === j) { owner = 'none'; sessionStorage.removeItem(activeKey); }
      render();
    });
    writes = op.catch(() => {});
    return op;
  }

  async function start(text, skipProcessed) {
    await ready;
    if (starting) return;
    const parsed = parseAlbumList(text);
    if (parsed.errors.length) throw Error(parsed.errors.join('\n'));
    if (!parsed.rows.length) throw Error('Enter at least one album search.');
    starting = true;
    try {
      accept(await rpc('get'));
      if (owner === 'other' || (owner === 'here' && job?.active)) throw Error('There is already a run in progress.');
      if (job && !confirm('Replace the saved list and its detailed log? Completed album outcomes will be kept for future searches.')) return;
      selectRun(await rpc('start', {...revision(), rows: parsed.rows, skipProcessed}));
      if (parsed.duplicates) log(job, 'Skipped ' + parsed.duplicates + (parsed.duplicates === 1 ? ' duplicate search.' : ' duplicate searches.'));
      sessionStorage.removeItem(navKey);
      launch();
    } finally { starting = false; }
  }

  async function continueRun(op, outcome) {
    await ready;
    if (starting) return;
    starting = true;
    try {
      await writes;
      accept(await rpc('get'));
      if (op === 'retryFailed' && selectedId !== job?.id) throw Error('Open the saved results again to select the run.');
      selectRun(await rpc(op, {...revision(), outcome}));
      sessionStorage.removeItem(navKey);
      launch();
    } finally { starting = false; }
  }

  async function pauseRun(reason) {
    await ready;
    if (!job?.active || owner !== 'here') return;
    generation++;
    job.active = false;
    sessionStorage.removeItem(navKey);
    log(job, typeof reason === 'string' && reason.startsWith('Navigation ') ? reason : 'Paused. Resume will continue the current album.');
    await save(job);
  }

  function launch() {
    const seq = ++generation, current = job;
    const check = () => { if (generation !== seq || current !== job || !current.active) throw stopped; };
    run(current, check).catch(async e => {
      if (e === stopped || generation !== seq) return;
      panel.message('Collection stopped: ' + e.message);
      // If persistence failed, leave the last committed record available for Resume.
      try { await pauseRun(); } catch { /* The last committed checkpoint is authoritative. */ }
    });
  }

  async function navigate(j, address, check, force = false) {
    check();
    if (!force && albumPage.samePage(address)) return;
    sessionStorage.setItem(navKey, JSON.stringify({id: j.id, address}));
    if (typeof cueStorage !== 'undefined') await cueStorage.flush();
    check();
    location.replace(address);
    // A full navigation reinjects this extension. A blocked navigation times out here.
    await new Promise(resolve => setTimeout(resolve, 12000));
    check();
    throw Error('The browser did not load ' + address);
  }

  async function lookup(j, row, check) {
    const cache = j.cache;
    const prefix = '[' + (j.position + 1) + '/' + j.rows.length + '] ' + albumRecords.label(row);
    const record = message => log(j, prefix + ' — ' + message);
    // Keep the original query sequence only for saved title/year checkpoints.
    const queries = row.query ? [row.query] :
      [row.title + ' Original Motion Picture Soundtrack ' + row.year, row.title + ' ' + row.year, row.title];
    const candidates = new Map();
    const attempted = [];
    const failedQueries = [];
    const failedEditions = new Map();

    async function readOnce(key, url, read) {
      if (Object.hasOwn(cache, key)) return cache[key];
      await navigate(j, url, check);
      let value;
      try { value = await read(); }
      catch (e) {
        check();
        if (cache['retry ' + key]) throw e;
        cache['retry ' + key] = true;
        record(e.message + ' Retrying the same page once.');
        await save(j, check);
        await navigate(j, url, check, true);
        throw e;
      }
      check();
      cache[key] = value;
      await save(j, check);
      return value;
    }

    async function resolveTile(batch, query, key) {
      if (batch.tiles !== 1) return;
      let address = cache.openingTile === key && albumPage.albumUrl(location.href);
      if (!address) {
        await navigate(j, albumPage.searchUrl(query), check);
        let tile = albumPage.tilesFor(row, batch.widgetOnly)[0];
        if (!tile) {
          await albumPage.search(query, row, check);
          tile = albumPage.tilesFor(row, batch.widgetOnly)[0];
        }
        if (!tile || tile.closest('[target="_blank" i]')) throw Error('The matching tile did not expose a same-tab album link.');
        cache.openingTile = key;
        await save(j, check);
        check();
        sessionStorage.removeItem(navKey);
        if (typeof cueStorage !== 'undefined') await cueStorage.flush();
        check();
        tile.click();
        address = await albumPage.waitFor(() => albumPage.albumUrl(location.href), 5000, 'The album tile did not open.', check);
      }
      if (!batch.items.some(item => item.url === address)) batch.items.push({url: address, actualTitle: row.title || '',
        metadata: batch.tileMetadata, years: [], explicitSingle: false});
      batch.tiles = 0;
      delete cache.openingTile;
      await save(j, check);
    }

    for (const [index, query] of queries.entries()) {
      check();
      attempted.push(query);
      const key = 'search ' + query;
      if (!cache['announced ' + key]) {
        cache['announced ' + key] = true;
        record('Search ' + (index + 1) + '/' + queries.length + ': ' + query);
        await save(j, check);
      }
      let batch;
      try {
        batch = await readOnce(key, albumPage.searchUrl(query), () => albumPage.search(query, row, check));
      } catch (e) {
        check();
        if (!(e instanceof albumPage.SearchReadError)) throw e;
        // The next navigation reconstructs this loop. Persist exhausted queries
        // just like readable results so a later fallback cannot revisit them.
        batch = cache[key] = {unavailable: e.message};
        record(e.message + (index + 1 < queries.length ? ' Continuing with the next search.' : ' All searches attempted.'));
        await save(j, check);
      }
      if (batch.unavailable) {
        failedQueries.push({query, reason: batch.unavailable});
        continue;
      }
      await resolveTile(batch, query, key);
      for (const item of batch.items) {
        const key = 'album ' + item.url;
        if (!cache['announced ' + key]) {
          cache['announced ' + key] = true;
          record('Checking edition ' + item.url);
          await save(j, check);
        }
        let edition;
        try {
          edition = await readOnce(key, item.url, () => albumPage.detail(item, row, check));
        } catch (e) {
          check();
          if (e instanceof CheckpointError) throw e;
          // Save the exhausted edition so a subsequent full navigation does not retry it forever.
          edition = cache[key] = {unavailable: e.message};
          record('Could not verify edition ' + item.url + ': ' + e.message);
          await save(j, check);
        }
        if (edition.unavailable) { failedEditions.set(item.url, edition.unavailable); continue; }
        candidates.set(item.url, edition);
        if (!cache['logged ' + key]) {
          cache['logged ' + key] = true;
          record('Edition "' + edition.actualTitle + '" · year ' + (edition.years.join('/') || 'unavailable') +
            (edition.explicitSingle ? ' · single' : '') + ' · ' + item.url);
          await save(j, check);
        }
      }
      const list = [...candidates.values()];
      const albums = list.filter(c => !c.explicitSingle);
      const best = row.query
        ? albums.filter(c => c.exact || c.coversQuery)
        : albums.filter(c => c.exact && c.years.length === 1 && c.years[0] === row.year);
      if (best.length) {
        // Search order is preserved; distinct album IDs are valid independent URLs.
        const urls = [...new Set(best.map(c => c.url))];
        record('Matched ' + urls.length + ' verified album URL(s).' +
          (failedEditions.size ? ' ' + failedEditions.size + ' edition(s) could not be verified; see log.' : '') +
          (batch.tiles > 1 ? ' Additional linkless tiles need review.' : ''));
        for (const url of urls) record('Matched URL ' + url);
        return {status: 'matched', url: urls[0], urls, candidates: list, queries: attempted, failedQueries,
          failedEditions: [...failedEditions].map(([url, reason]) => ({url, reason}))};
      }
      if (batch.tiles > 1 || (row.query && albums.some(c => c.partial))) return {status: 'review', candidates: list, queries: attempted,
        detail: batch.tiles > 1 ? 'Multiple linkless album tiles require review.' : 'Only part of the search text could be verified. Check the candidates in the log.'};
      if (!cache['miss ' + key]) {
        cache['miss ' + key] = true;
        record(batch.otherTypesOnly ? 'Amazon returned other result types and offered no Albums filter.' :
          'No matching album in these results.');
        await save(j, check);
      }
    }
    const list = [...candidates.values()];
    if (failedEditions.size) return {status: 'error', candidates: list, queries: attempted, failedQueries,
      failedEditions: [...failedEditions].map(([url, reason]) => ({url, reason})), detail: 'One or more album editions could not be verified.'};
    if (failedQueries.length) return {status: 'error', candidates: list, queries: attempted, failedQueries,
      detail: row.query ? 'The search results could not be read.' : failedQueries.length + ' of 3 searches could not be read. No verified match.'};
    const unresolved = !row.query && list.some(c => c.exact && !c.explicitSingle && c.years.length !== 1);
    return {status: unresolved ? 'review' : 'no match', candidates: list, queries: attempted,
      detail: unresolved ? 'Release year could not be verified.' : 'No matching album found.'};
  }

  async function run(j, check) {
    while (j.position < j.rows.length) {
      check();
      const row = j.rows[j.position];
      if (row.status && row.status !== 'pending') {
        j.position++;
        continue;
      }
      let result;
      try { result = await lookup(j, row, check); }
      catch (e) {
        check();
        if (e instanceof CheckpointError) throw e;
        result = {status: 'error', detail: e.message};
      }
      check();
      Object.assign(row, result);
      j.position++;
      j.cache = {};
      sessionStorage.removeItem(navKey);
      log(j, '[' + j.position + '/' + j.rows.length + '] ' + albumRecords.label(row) + ' — ' + row.status + ' ' + (row.url || row.detail));
      await save(j, check);
    }
    check();
    j.active = false;
    const counts = ['matched', 'review', 'no match', 'error'].map(status =>
      j.rows.filter(row => row.status === status).length + ' ' + status);
    log(j, 'Finished. ' + counts.join(' · ') + '.');
    await save(j);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (owner === 'here' || starting) return;
    if ((area === 'local' && changes['collector.4.' + location.origin]) || (area === 'session' && changes['owner.' + location.origin]))
      rpc('get').then(accept).catch(e => panel.message(e.message));
  });
  ready.then(async () => {
    if (!job?.active || owner !== 'here') return;
    if (sessionStorage.getItem(activeKey) !== job.id) {
      await pauseRun('Navigation requires an explicit Resume after the extension update.');
      return;
    }
    selectedId = job.id;
    render();
    const expected = JSON.parse(sessionStorage.getItem(navKey) || 'null');
    if (expected?.id === job.id && !albumPage.samePage(expected.address)) {
      await pauseRun('Navigation was interrupted. Resume to retry this album in this tab.');
      return;
    }
    launch();
  }).catch(e => panel.message(e.message));
  return {onOpen() {
    ready.then(async () => {
      if (job?.active && owner === 'here') return;
      clearSelection();
      accept(await rpc('get'));
    }).catch(e => panel.message(e.message));
  }};
}

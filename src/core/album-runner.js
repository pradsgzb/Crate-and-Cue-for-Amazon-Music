/* Read-only album batch state machine. One bounded search at a time. */
(() => {
  'use strict';
  if (globalThis.CueAlbumRunner) return;
  const batch = globalThis.CueBatch;
  const engine = globalThis.CuePageExport;
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const sameRoute = (actual, expected) => {
    try {
      const a = new URL(actual), b = new URL(expected);
      return a.origin === b.origin && a.pathname === b.pathname &&
        (a.searchParams.get('q') || '') === (b.searchParams.get('q') || '') &&
        (a.searchParams.get('list') || '') === (b.searchParams.get('list') || '') &&
        (a.searchParams.get('v') || '') === (b.searchParams.get('v') || '');
    } catch { return false; }
  };
  function destination(run, provider) {
    const row = run.rows[run.index];
    if (!row) return '';
    const direct=provider.route(row.query,location.href);
    if(direct&&direct.type!=='albums')throw Error('Album collection requires an album link, not a song or playlist link.');
    return direct?.url || provider.searchUrl(batch.searches(row)[row.attempt || 0]);
  }
  function recordOutcome(run, records, provider) {
    const row = run.rows[run.index];
    const direct = provider.route(row.query, location.href);
    const {verified, review} = direct ? {
      verified: records.filter(r => r.type === 'album' && r.albumUrl === direct.url), review: []
    } : batch.matching(row, records, 'album');
    row.candidates = [...new Set([...(row.candidates || []), ...review.map(r => r.albumUrl).filter(Boolean)])];
    row.urls = [...new Set(verified.map(r => r.albumUrl).filter(Boolean))];
    if (row.urls.length) row.status = 'matched';
    else if (direct?.type === 'albums' && sameRoute(location.href, direct.url)) {
      // A supplied link is not a title/year match. Preserve it separately.
      row.status = 'provided link'; row.urls = [direct.url];
    } else if (!direct && (row.attempt || 0) + 1 < batch.searches(row).length) {
      row.attempt = (row.attempt || 0) + 1;
      return;
    } else row.status = row.candidates.length ? 'review' : 'no match';
    run.index++;
  }
  async function step(run, provider, signal, onProgress = () => {}) {
    if (!run.active || run.kind !== 'album' || signal.aborted) return;
    if (!sameRoute(location.href, run.expected)) {
      run.active = false; run.note = 'Navigation changed. Resume automatic collection to retry.';
      await batch.save(run); return;
    }
    // Wait for the result DOM, with a finite deadline even for empty results.
    for (let i = 0; i < 20 && !signal.aborted; i++) {
      if (!sameRoute(location.href, run.expected)) return;
      if (provider.snapshot(document).some(x=>x.record.type==='album')) break;
      await delay(250);
    }
    if (signal.aborted) return;
    // Use the visible native album filter once per search attempt, if available.
    // It is a read-only filter; no playlist/account writes are performed.
    const action = globalThis.CueProviderActions?.get(provider.id);
    if (action?.filterAlbums && !run.rows[run.index].filterTried && !provider.route(run.rows[run.index].query, location.href)) {
      run.rows[run.index].filterTried = true;
      await batch.save(run);
      if(signal.aborted)return;
      if (await action.filterAlbums()) await delay(900);
    }
    if (signal.aborted || !sameRoute(location.href, run.expected)) return;
    const result = await engine.scan({deep:true, signal, maxSteps:36, waitMs:200, stablePasses:3,onProgress});
    if (signal.aborted || result.sourceUrl !== location.href || !sameRoute(location.href, run.expected)) return;
    const before = run.index;
    recordOutcome(run,result.rows,provider);
    if (before === run.index) run.rows[run.index].filterTried = false;
    if (run.index >= run.rows.length) { run.active = false; run.note = 'Automatic collection finished.'; }
    else run.expected = destination(run,provider);
    await batch.save(run);
    if (run.active && !signal.aborted) { location.assign(run.expected); return true; }
    return false;
  }
  globalThis.CueAlbumRunner = Object.freeze({sameRoute,destination,recordOutcome,step});
})();

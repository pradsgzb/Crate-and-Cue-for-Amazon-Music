'use strict';

function createPlaylistDiagnostics({report, rows, name, onProgress}) {
  const key = 'amazonMusic.import.latest';
  const run = { version: '4.7', extensionVersion: chrome.runtime.getManifest().version, run: Date.now().toString(36), started: new Date().toISOString(), phase: 'setup' };
  const events = [], seen = new Map();
  let activeIndex = null;
  function append(message) { events.push(new Date().toLocaleTimeString() + '  ' + message); }
  function summary() {
    const verified = rows.filter(s => s.verified === true).length;
    const duplicates = rows.filter(s => s.status === 'duplicate input').length;
    const byStatus = {};
    for (const s of rows) byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    return {
      requested: rows.length, processed: rows.filter(s => s.index !== activeIndex && s.status !== 'not processed').length, verified, duplicateInputs: duplicates, unresolved: rows.length - duplicates - verified,
      submitted: rows.filter(s => s.submitted).length, verifiedAfterSubmit: rows.filter(s => s.verified && s.submitted && s.status !== 'skipped duplicate').length, byStatus
    };
  }
  function text() {
    const lines = ['--- AMAZON MUSIC IMPORT LOG BEGIN ---', JSON.stringify({
      ...run, playlist: name, url: report.url, ...summary(), visibility: report.visibility, complete: report.complete,
      plannedSearches: report.missingSongs?.length, playlistScans: report.playlistScans, scanWarning: report.scanWarning, visibilityChecks: report.visibilityChecks,
      destinationChecks: report.destinationChecks, queuedSongs: report.missingSongs?.map(s => s.songName),
      stillUnverified: run.finished ? rows.filter(s => s.status !== 'duplicate input' && s.verified !== true)
        .map(s => ({ title: s.songName, artist: s.artistName, year: s.year, status: s.status })) : undefined, error: report.error
    })];
    return lines.concat(events).join('\n');
  }
  function recordChanges() {
    for (const row of rows) {
      if (row.status === 'not processed' && row.stage === 'queued' && !row.attempts) continue;
      const previous = seen.get(row.index) || {};
      const changes = {};
      for (const key of ['stage','status','attempts','submitted','verified','track','duplicateOf','selected','detail','searchQueries','actions','errors','lookups']) {
        const value = row[key];
        if (value == null || value === '' || (Array.isArray(value) && !value.length)) continue;
        if (Array.isArray(value)) {
          const signatures = value.map(item => JSON.stringify(item));
          const first = signatures.findIndex((signature, i) => signature !== previous[key]?.[i]);
          previous[key] = signatures;
          if (first >= 0) changes[key] = value.slice(first);
          continue;
        }
        const signature = JSON.stringify(value);
        if (previous[key] === signature) continue;
        previous[key] = signature;
        changes[key] = value;
      }
      seen.set(row.index, previous);
      if (Object.keys(changes).length) append('[' + row.index + '/' + rows.length + '] ' +
        playlistInput.label(row) + ' · ' + JSON.stringify(changes));
    }
  }
  function clearLog() {
    events.length = 0;
    sessionStorage.removeItem(key);
    onProgress({phase: run.phase, summary: summary(), activeIndex, log: '', clearLog, runId: run.run});
  }
  function checkpoint(message) {
    recordChanges();
    if (message) append(message);
    report.summary = summary();
    const log = events.length ? text() : '';
    try { if (log) sessionStorage.setItem(key, log); } catch { /* The panel still has the current log. */ }
    onProgress({phase: run.phase, summary: report.summary, activeIndex, log, clearLog, runId: run.run});
  }
  function phase(value) { activeIndex = null; run.phase = value; checkpoint(value); }
  function current(row) {
    activeIndex = row?.index ?? null;
    checkpoint(row ? 'Processing [' + row.index + '/' + rows.length + '] ' + playlistInput.label(row) : '');
  }
  function fail(message) {
    if (!run.failedDuring) run.failedDuring = run.phase;
    report.error = [report.error, message].filter(Boolean).join(' ');
    checkpoint(message);
  }
  function stage(song, value) { song.stage = value; checkpoint(); }
  function finish() {
    run.finished = new Date().toISOString();
    phase(report.complete ? 'complete' : 'incomplete');
    console.info(text());
    console.info('Use Copy log in Playlist creator.');
  }
  checkpoint('Opened import for ' + name);
  return { phase, current, stage, fail, checkpoint, finish };
}

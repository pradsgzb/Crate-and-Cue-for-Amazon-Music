'use strict';

function createPlaylistDiagnostics({report, rows, name, onProgress}) {
  const key = 'amazonMusic.import.latest';
  const run = { version: '4.7', extensionVersion: chrome.runtime.getManifest().version, run: Date.now().toString(36), started: new Date().toISOString(), phase: 'setup' };
  function summary() {
    const verified = rows.filter(s => s.verified === true).length;
    const duplicates = rows.filter(s => s.status === 'duplicate input').length;
    const byStatus = {};
    for (const s of rows) byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    return {
      requested: rows.length, verified, duplicateInputs: duplicates, unresolved: rows.length - duplicates - verified,
      submitted: rows.filter(s => s.submitted).length, verifiedAfterSubmit: rows.filter(s => s.verified && s.submitted && s.status !== 'skipped duplicate').length, byStatus
    };
  }
  function text() {
    const lines = ['--- AMAZON MUSIC IMPORT LOG BEGIN ---', JSON.stringify({
      ...run, playlist: name, url: report.url, ...summary(), visibility: report.visibility, complete: report.complete,
      plannedSearches: report.missingSongs?.length, playlistScans: report.playlistScans, scanWarning: report.scanWarning, visibilityChecks: report.visibilityChecks,
      destinationChecks: report.destinationChecks, queuedSongs: report.missingSongs?.map(s => s.songName),
      stillUnverified: run.finished ? rows.filter(s => s.status !== 'duplicate input' && s.verified !== true)
        .map(s => ({ title: s.songName, artist: s.artistName, status: s.status })) : undefined, error: report.error
    })];
    for (const s of rows) {
      const line = {
        n: s.index, title: s.songName, artist: s.artistName, status: s.status, stage: s.stage,
        verified: s.verified, attempts: s.attempts, submitted: s.submitted, trackId: s.track || undefined,
        duplicateOf: s.duplicateOf, queries: s.searchQueries, selected: s.selected, detail: s.detail || undefined
      };
      if (s.actions.length) line.actions = s.actions;
      if (s.errors.length) line.errors = s.errors;
      if (!s.verified && s.lookups.length) line.lookups = s.lookups;
      lines.push(JSON.stringify(line));
    }
    lines.push('--- AMAZON MUSIC IMPORT LOG END ---');
    return lines.join('\n');
  }
  function checkpoint() {
    report.summary = summary();
    const log = text();
    try { sessionStorage.setItem(key, log); } catch { /* The panel still has the current log. */ }
    onProgress({phase: run.phase, summary: report.summary, log, error: report.error});
  }
  function phase(value) { run.phase = value; checkpoint(); }
  function fail(message) {
    if (!run.failedDuring) run.failedDuring = run.phase;
    report.error = [report.error, message].filter(Boolean).join(' ');
    checkpoint();
  }
  function stage(song, value) { song.stage = value; checkpoint(); }
  function finish() {
    run.finished = new Date().toISOString();
    phase(report.complete ? 'complete' : 'incomplete');
    console.info(text());
    console.info('Use Copy log in Playlist creator.');
  }
  checkpoint();
  return { phase, stage, fail, checkpoint, finish };
}

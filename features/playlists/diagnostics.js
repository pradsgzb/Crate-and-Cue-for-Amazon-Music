'use strict';

function createPlaylistDiagnostics({report, rows, name, onProgress, draftId, sessionStorage = globalThis.sessionStorage}) {
  const key = 'amazonMusic.import.latest';
  const run = { version: '4.7', extensionVersion: chrome.runtime.getManifest().version, run: Date.now().toString(36), started: new Date().toISOString(), phase: 'setup' };
  const events = [], seen = new Map();
  let activeIndex = null;
  function append(message) { if(events.length>=1200)events.shift(); events.push(new Date().toLocaleTimeString() + '  ' + message); }
  function summary() {
    const verified = rows.filter(s => s.verified === true).length;
    const duplicates = rows.filter(s => s.status === 'duplicate input').length;
    const byStatus = {};
    for (const s of rows) byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    return {
      requested: rows.length, processed: rows.filter(s => s.index !== activeIndex && s.status !== 'not processed').length, verified, duplicateInputs: duplicates, unresolved: rows.length - duplicates - verified,
      submitted: rows.filter(s => s.submitted).length, verifiedAfterSubmit: rows.filter(s => s.verified && s.submitted && s.status !== 'skipped duplicate').length,
      firstSongFallbacks: rows.filter(s => s.selected?.fallback).length, byStatus
    };
  }
  function text(compact = false) {
    const lines = ['--- AMAZON MUSIC IMPORT LOG BEGIN ---', JSON.stringify({
      ...run, playlist: name, url: report.url, ...summary(), visibility: report.visibility, complete: report.complete,
      plannedSearches: report.missingSongs?.length, playlistScans: compact ? undefined : report.playlistScans, scanWarning: report.scanWarning,
      visibilityChecks: compact ? undefined : report.visibilityChecks, destinationChecks: compact ? undefined : report.destinationChecks,
      queuedSongs: compact ? undefined : report.missingSongs?.map(s => s.songName),
      firstSongPicks: compact ? undefined : rows.filter(r => r.selected?.fallback).map(r => ({
        index: r.index, requested: playlistInput.label(r), title: r.selected.title, artist: r.selected.artist,
        track: r.track, submitted: r.submitted, verified: r.verified
      })),
      stillUnverified: report.failures, failureReportVersion: 1, draftId, error: report.error
    })];
    const history = lines.concat(compact ? ['The detailed log exceeded tab storage. The final results are saved below.'] : events);
    if (report.failures) history.push('', playlistFailures.footer(report.failures));
    return history.join('\n');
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
    try { if (log) sessionStorage.setItem(key, log); } catch {
      if (run.finished) {
        try { sessionStorage.setItem(key, text(true)); } catch { /* The full log remains available in the panel. */ }
      }
    }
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
    report.failures = playlistFailures.collect(rows, report);
    phase(report.complete ? 'complete' : 'incomplete');
  }
  checkpoint('Opened import for ' + name);
  return { phase, current, stage, fail, checkpoint, finish };
}

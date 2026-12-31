'use strict';

const playlistFailures = (() => {
  function noMatchReason(lookups = []) {
    const searches = lookups.filter(p => p.source === 'catalog' && p.outcome === 'no song result');
    const rejected = new Set(searches.flatMap(p => p.rejected || []));
    if (rejected.has('ambiguous year')) return 'Multiple matching recordings had no listed release year.';
    if (rejected.has('release year differs')) return 'The dated matches had a different release year.';
    if (rejected.has('release year unlisted')) return 'The matching recordings did not show the requested release year.';
    if (rejected.has('artist differs')) return 'The title matched, but the artist credits differed.';
    if (rejected.has('metadata missing')) return 'The available song metadata was insufficient to confirm a match.';
    if (rejected.has('title/version differs')) return 'The returned titles or recording versions differed from the request.';
    if (searches.length && searches.every(p => p.rows === 0)) return 'Amazon returned no selectable song results for the searches.';
    return 'No matching song was found in the available search results.';
  }

  function reason(row, report) {
    const error = row.detail || (row.status === 'interrupted' && row.errors?.at(-1)?.message);
    if (row.submitted || row.status === 'awaiting verification' || row.status === 'submitted; membership unverified') {
      const prefix = row.submitted || row.status === 'submitted; membership unverified'
        ? 'Submitted to ' + (report.service || 'Amazon') + '. Playlist membership is unconfirmed.' : 'The selected recording could not be verified in the playlist.';
      return [prefix, error || report.error || report.scanWarning].filter(Boolean).join(' ');
    }
    if (row.status === 'not processed') return 'Not attempted. ' + (report.error || 'The import ended before this song was processed.');
    if (error) return row.status === 'interrupted' && row.stage ? row.stage + ' — ' + error : error;
    switch (row.status) {
      case 'no song result': return noMatchReason(row.lookups);
      case 'search results unreadable': return 'Amazon did not load readable results for the search.';
      case 'selected song unavailable': return 'The previously selected recording was absent when the importer reopened the results.';
      case 'invalid input': return 'The song entry failed input validation.';
      case 'present by title only': return 'The playlist contained the title, but its recording or artist could not be verified.';
      case 'skipped duplicate': return 'Amazon reported a duplicate. Final playlist membership could not be confirmed.';
      case 'already present':
      case 'verified present':
      case 'membership unverified': return 'Final playlist membership could not be confirmed. ' + (report.error || report.scanWarning || '');
      default: return report.error || report.scanWarning || 'The import ended without confirming this recording.';
    }
  }

  function collect(rows, report) {
    return rows.filter(row => !['duplicate input','excluded'].includes(row.status) && row.verified !== true).map(row => ({
      index: row.index, title: row.songName, artist: row.artistName, year: row.year, status: row.status,
      reason: reason(row, report).trim()
    }));
  }

  function label(issue) {
    return playlistInput.label({songName: issue.title, artistName: issue.artist, year: issue.year});
  }

  function footer(issues) {
    const rows = issues.map(issue => ((issue.index ? '#' + issue.index + ' ' : '') + label(issue) + ' — ' + issue.reason)
      .replace(/[\r\n]+/g, ' '));
    return ['Failed or unverified songs (' + issues.length + ')', ...rows].join('\n');
  }

  // Older logs have final statuses in the header and the detailed events in the body.
  function readLog(log) {
    const lines = log.split('\n');
    let info;
    try { info = JSON.parse(lines[1]); } catch { return {log}; }
    if (!info?.finished || !Array.isArray(info.stillUnverified)) return {info, log};
    if (info.failureReportVersion === 1) return {info, log, issues: info.stillUnverified};
    const events = new Map();
    for (const line of lines.slice(2)) {
      const event = line.match(/\[(\d+)\/\d+\] (.*?) · (\{.*\})$/);
      if (!event) continue;
      const index = Number(event[1]);
      try {
        const delta = JSON.parse(event[3]), row = events.get(index) || {index, label:event[2]};
        Object.assign(row, delta);
        events.set(index, row);
      } catch { /* Ignore messages without structured row details. */ }
    }
    const issues = info.stillUnverified.map(issue => {
      const matches = [...events.values()].filter(row => row.label === label(issue) && row.status === issue.status);
      const row = matches.length === 1 ? matches[0] : {};
      return {...issue, index: row.index, reason: reason({...row, status:issue.status}, info).trim()};
    });
    info.failureReportVersion = 1;
    info.stillUnverified = issues;
    lines[1] = JSON.stringify(info);
    return {info, log:lines.concat('', footer(issues)).join('\n'), issues};
  }

  async function draftId(text, input) {
    const bytes = new TextEncoder().encode(JSON.stringify([text, input.albumName.trim(), input.songs]));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  }

  function legacyIndices(info, issues, input) {
    if (input.albumName.trim() !== info.playlist || input.songs.length !== info.requested) return null;
    const labels = input.songs.map(playlistInput.label);
    const result = [];
    for (const issue of issues) {
      const name = label(issue);
      let index = issue.index;
      if (!index) {
        const at = labels.indexOf(name);
        if (at < 0 || labels.lastIndexOf(name) !== at) return null;
        index = at + 1;
      }
      if (labels[index - 1] !== name || result.some(r => r.index === index)) return null;
      result.push({...issue, index});
    }
    return result;
  }

  function retryText(input, issues, json) {
    const songs = issues.map(issue => input.songs[issue.index - 1]);
    if (json) return JSON.stringify({...input, songs}, null, 2);
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    return ['Song,Artist,Year', ...songs.map(s => [s.songName, s.artistName, s.year].map(quote).join(','))].join('\n');
  }
  return {collect, footer, readLog, draftId, legacyIndices, retryText};
})();

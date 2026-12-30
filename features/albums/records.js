'use strict';

const albumRecords = (() => {
  const unresolved = ['error', 'no match', 'review'];

  // Existing checkpoints and history use a separate title and year.
  function input(row) {
    return row.query ? {query: row.query} : {title: row.title, year: row.year};
  }

  function key(row) {
    if (/^https:\/\//i.test(row.query)) return JSON.stringify([row.query.trim(), null]);
    const text = (row.query || row.title).normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    return JSON.stringify([text, row.query ? null : Number(row.year)]);
  }

  function failed(row, outcome = 'all') {
    return unresolved.includes(row.status) && (outcome === 'all' || row.status === outcome);
  }

  function label(row) {
    if (row.query) return row.query;
    return row.title && row.year ? row.title.trim().replace(/\s+/gu, ' ') + ' (' + row.year + ')' : '';
  }

  function matchedUrls(row) {
    if (row.status !== 'matched') return [];
    // Read legacy single-URL checkpoints and new multi-edition results alike.
    return [...new Set([...(Array.isArray(row.urls) ? row.urls : []), row.url].filter(url => typeof url === 'string' && url))];
  }

  function matchedLines(rows, plain = false) {
    const lines = rows.flatMap(row => matchedUrls(row).map(url => {
      const name = label(row);
      return plain || !name ? url : url + ' — ' + name;
    }));
    return [...new Set(lines)];
  }

  return {input, key, failed, label, matchedUrls, matchedLines};
})();

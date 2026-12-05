'use strict';

const albumRecords = (() => {
  const unresolved = ['error', 'no match', 'review'];

  function key(title, year) {
    return JSON.stringify([title.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase(), Number(year)]);
  }

  function failed(row, outcome = 'all') {
    return unresolved.includes(row.status) && (outcome === 'all' || row.status === outcome);
  }

  function label(row) {
    return row.title && row.year ? row.title.trim().replace(/\s+/gu, ' ') + ' (' + row.year + ')' : '';
  }

  function matchedLines(rows, plain = false) {
    const lines = rows.filter(row => row.status === 'matched' && row.url).map(row => {
      const name = label(row);
      return plain || !name ? row.url : row.url + ' — ' + name;
    });
    return [...new Set(lines)];
  }

  return {key, failed, label, matchedLines};
})();

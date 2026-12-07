'use strict';

function parseAlbumList(text, onEntry) {
  const result = {rows: [], errors: [], duplicates: 0};
  const seen = new Set();

  function add(name, year, where, span) {
    const title = typeof name === 'string' ? name.trim() : '';
    if (!title || !['number', 'string'].includes(typeof year) || !/^(?:19|20)\d{2}$/.test(String(year).trim())) {
      result.errors.push(where + ' needs an album name and a four-digit year.');
      return;
    }
    const releaseYear = Number(year);
    const key = albumRecords.key(title, releaseYear);
    if (seen.has(key)) {
      result.duplicates++;
      return;
    }
    seen.add(key);
    result.rows.push({title, year: releaseYear});
    if (span) onEntry?.(key, span);
  }

  // Rich-text copies can include Markdown hard breaks and encoded leading spaces.
  const original = text.split(/\r\n?|\n/);
  const lines = original.map(line => line
    .replace(/\\[ \t]*$/, '')
    .replace(/^(?:[ \t]|&#x0*20;|&#0*32;|&nbsp;)+/i, ''));
  const source = lines.join('\n').trim();
  if (/^\[\s*(?:\{|\]|$)/.test(source)) {
    let entries;
    try {
      // The sample permits a trailing comma after the final object.
      entries = JSON.parse(source.replace(/,\s*\]$/, ']'));
    } catch {
      result.errors.push('Invalid JSON album list. Use an array of objects with "Album Name" and "Year".');
      return result;
    }
    const spans = onEntry ? musicArraySpans(text) : [];
    entries.forEach((entry, i) => {
      let span = spans[i];
      if (span) {
        // Rich-text copies may add a hard break immediately before the object.
        const start = text.indexOf('{', span[0]), end = text.lastIndexOf('}', span[1] - 1);
        span = start >= span[0] && end >= start && end < span[1] ? [start, end + 1] : null;
      }
      add(entry?.['Album Name'], entry?.Year, 'JSON item ' + (i + 1), span);
    });
    return result;
  }

  // Read the year at the end so punctuation within the album name stays intact.
  const delimited = /^(.*?)[,|;\t]\s*(?:"((?:19|20)\d{2})"|((?:19|20)\d{2}))$/;
  const parenthesized = /^(.*?)\s*\(\s*((?:19|20)\d{2})\s*\)$/;
  let nextLine = 0;
  for (const [i, raw] of lines.entries()) {
    const offset = nextLine;
    nextLine += original[i].length + (text.startsWith('\r\n', offset + original[i].length) ? 2 : 1);
    const line = raw.trim().replace(/^#{1,6}\s+/, '')
      .replace(/^(\*\*|__)(.+)\1\.?$/, '$2').trim();
    if (!line) continue;
    const quotedRow = /^"(?:[^"]|"")*"\s*[,|;\t]/.test(line);
    const entries = quotedRow ? [line] : line
      .replace(/(\(\s*(?:19|20)\d{2}\s*\))[.,]\s*$/, '$1')
      .split(/(?<=\(\s*(?:19|20)\d{2}\s*\))\s*,\s*/);
    let cursor = 0;
    for (const entry of entries) {
      const match = entry.match(delimited) || entry.match(parenthesized);
      const title = match?.[1].trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"');
      const start = original[i].indexOf(entry, cursor);
      cursor = start + entry.length;
      add(title, match?.[2] ?? match?.[3], 'Line ' + (i + 1), start >= 0 ? [offset + start, offset + cursor] : null);
    }
  }
  return result;
}

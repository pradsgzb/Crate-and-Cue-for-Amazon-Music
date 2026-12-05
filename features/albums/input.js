'use strict';

function parseAlbumList(text) {
  const result = {rows: [], errors: [], duplicates: 0};
  const seen = new Set();

  function add(name, year, where) {
    const title = typeof name === 'string' ? name.trim() : '';
    if (!title || !['number', 'string'].includes(typeof year) || !/^(?:19|20)\d{2}$/.test(String(year).trim())) {
      result.errors.push(where + ' needs an album name and a four-digit year.');
      return;
    }
    const releaseYear = Number(year);
    const key = JSON.stringify([title.normalize('NFKC').toLowerCase(), releaseYear]);
    if (seen.has(key)) {
      result.duplicates++;
      return;
    }
    seen.add(key);
    result.rows.push({title, year: releaseYear});
  }

  // Rich-text copies can include Markdown hard breaks and encoded leading spaces.
  const lines = text.split(/\r\n?|\n/).map(line => line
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
    entries.forEach((entry, i) => add(entry?.['Album Name'], entry?.Year, 'JSON item ' + (i + 1)));
    return result;
  }

  // Read the year at the end so punctuation within the album name stays intact.
  const delimited = /^(.*?)[,|;\t]\s*(?:"((?:19|20)\d{2})"|((?:19|20)\d{2}))$/;
  const parenthesized = /^(.*?)\s*\(\s*((?:19|20)\d{2})\s*\)$/;
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim().replace(/^#{1,6}\s+/, '')
      .replace(/^(\*\*|__)(.+)\1\.?$/, '$2').trim();
    if (!line) continue;
    const quotedRow = /^"(?:[^"]|"")*"\s*[,|;\t]/.test(line);
    const entries = quotedRow ? [line] : line
      .replace(/(\(\s*(?:19|20)\d{2}\s*\))[.,]\s*$/, '$1')
      .split(/(?<=\(\s*(?:19|20)\d{2}\s*\))\s*,\s*/);
    for (const entry of entries) {
      const match = entry.match(delimited) || entry.match(parenthesized);
      const title = match?.[1].trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"');
      add(title, match?.[2] ?? match?.[3], 'Line ' + (i + 1));
    }
  }
  return result;
}

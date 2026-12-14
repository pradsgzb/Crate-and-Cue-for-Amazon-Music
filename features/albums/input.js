'use strict';

function parseAlbumList(text, onEntry) {
  const result = {rows: [], errors: [], duplicates: 0};
  const seen = new Set();

  function add(query, span) {
    const row = {query};
    // Preserve opaque ID casing. The guide deduplicates canonical URLs after validation.
    const key = /^https:\/\//i.test(query) ? query : albumRecords.key(row);
    if (seen.has(key)) {
      result.duplicates++;
      return;
    }
    seen.add(key);
    result.rows.push(row);
    if (span) onEntry?.(albumRecords.key(row), span);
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
      result.errors.push('Invalid JSON album list. Use an array of objects with "Album Name".');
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
      const name = entry?.['Album Name'];
      if (typeof name !== 'string' || !name.trim()) {
        result.errors.push('JSON item ' + (i + 1) + ' needs an "Album Name".');
        return;
      }
      const parts = [name, entry['Album Artist'] ?? entry.Artist, entry.Year];
      add(parts.filter(value => typeof value === 'string' || typeof value === 'number')
        .map(value => String(value).trim()).filter(Boolean).join(', '), span);
    });
    return result;
  }

  // A line is one search. Only split the old grouped "Title (Year), Title (Year)" format.
  let nextLine = 0;
  for (const [i, raw] of lines.entries()) {
    const offset = nextLine;
    nextLine += original[i].length + (text.startsWith('\r\n', offset + original[i].length) ? 2 : 1);
    const line = raw.trim().replace(/^#{1,6}\s+/, '')
      .replace(/^(\*\*|__)(.+)\1\.?$/, '$2').trim();
    if (!line) continue;
    const grouped = !line.startsWith('"') && /\(\s*(?:19|20)\d{2}\s*\)\s*,.+\(\s*(?:19|20)\d{2}\s*\)[.,]?$/.test(line);
    const entries = grouped ? line.replace(/[.,]$/, '').split(/(?<=\(\s*(?:19|20)\d{2}\s*\))\s*,\s*/) : [line];
    let cursor = 0;
    for (const entry of entries) {
      const start = original[i].indexOf(entry, cursor);
      cursor = start + entry.length;
      add(entry, start >= 0 ? [offset + start, offset + cursor] : null);
    }
  }
  return result;
}

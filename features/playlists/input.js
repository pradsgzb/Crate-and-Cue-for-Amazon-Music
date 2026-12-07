'use strict';

const playlistInput = (() => {
  const yearPattern = /^(?:19|20)\d{2}$/;
  const separatorRow = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;
  const columnNames = new Map([
    ['song', 'songName'], ['song name', 'songName'], ['song title', 'songName'], ['title', 'songName'], ['track', 'songName'],
    ['artist', 'artistName'], ['artists', 'artistName'], ['artist name', 'artistName'], ['performer', 'artistName'],
    ['year', 'year'], ['release year', 'year']
  ]);

  function inspect(text) {
    const lines = [];
    let number = 0;
    for (const m of text.matchAll(/([^\r\n]*)(?:\r\n|[\r\n]|$)/g)) {
      number++;
      // Keep edge tabs: an empty spreadsheet cell still occupies a column.
      const value = m[1].replace(/^[^\S\t]+|[^\S\t]+$/g, '');
      if (value.trim()) lines.push({value, start: m.index + m[1].indexOf(value), number});
    }
    if (/^```(?:json|csv|tsv|markdown|md|text|txt)?$/i.test(lines[0]?.value) && lines.at(-1)?.value === '```') {
      lines.pop(); lines.shift();
    }
    const first = lines[0], last = lines.at(-1);
    const start = first?.start || 0, body = first ? text.slice(start, last.start + last.value.length) : '';
    const json = /^\s*(?:\{|\[\s*\{)/.test(body);
    const suggestsName = !json && !!lines[1] && separatorRow.test(lines[1].value) &&
      /^\|\s*[^|]+\|(?:\s*\|)*\s*$/.test(first.value) &&
      !columnNames.has(first.value.split('|')[1].trim().toLowerCase());
    return {lines, body, start, json, suggestsName};
  }

  function lineError(line, message) { throw Error('Line ' + line.number + ' — ' + message); }

  // Choose a structural delimiter outside CSV quotes; artist credits may contain commas.
  function delimiter(line) {
    const outside = line.replace(/"(?:[^"]|"")*"/g, '').replace(/\\\|/g, '');
    return ['\t', '|', ';', ','].find(ch => outside.includes(ch)) || ',';
  }

  function cells(line, sep) {
    const source = line.value;
    const framed = sep === '|' && source.startsWith('|');
    let i = framed ? 1 : 0;
    const end = framed && source.endsWith('|') && !source.endsWith('\\|') ? source.length - 1 : source.length;
    const result = [];
    for (;;) {
      const from = i;
      while (i < end && source[i] !== sep && /\s/.test(source[i])) i++;
      let value = '';
      if (i < end && source[i] === '"') {
        i++;
        let closed = false;
        while (i < end) {
          if (source[i] !== '"') { value += source[i++]; continue; }
          if (source[++i] !== '"') { closed = true; break; }
          value += '"'; i++;
        }
        if (!closed) lineError(line, 'Close the quoted field with a double quote.');
        while (i < end && source[i] !== sep && /\s/.test(source[i])) i++;
        if (i < end && source[i] !== sep) lineError(line, 'Expected a separator after the quoted field.');
      } else {
        while (i < end && source[i] !== sep) {
          if (sep === '|' && source[i] === '\\' && source[i + 1] === '|') i++;
          value += source[i++];
        }
      }
      const raw = source.slice(from, i), trimmed = raw.trim();
      const pos = line.start + from + raw.indexOf(trimmed);
      result.push({value: value.trim(), span: [pos, pos + trimmed.length]});
      if (i >= end) break;
      i++;
    }
    return result;
  }

  function playlistName(line) {
    if (!line) return '';
    // A plain name can itself contain commas. A table uses its first cell.
    const value = line.value;
    if (/^\||\t/.test(value)) {
      const parts = cells(line, value.startsWith('|') ? '|' : '\t');
      if (parts.slice(1).some(c => c.value)) lineError(line, 'The playlist-name row should contain only the name.');
      return parts[0].value;
    }
    if (/^"(?:[^"]|"")*"(?:\s*,\s*)*$/.test(value)) return cells(line, ',')[0].value;
    return value.replace(/^#{1,6}\s+/, '').replace(/(?:,\s*)+$/, '').trim();
  }

  function songFields(song, index) {
    const path = 'songs[' + index + ']';
    if (typeof song?.songName !== 'string' || !song.songName.trim())
      throw Error(path + '.songName must be a nonempty string.');
    const fields = {songName: song.songName.trim()};
    if (song.artistName != null && song.artistName !== '') {
      if (typeof song.artistName !== 'string' || !song.artistName.trim()) throw Error(path + '.artistName must contain an artist name.');
      fields.artistName = song.artistName.trim();
    }
    if (song.year != null && song.year !== '') {
      if (!['string', 'number'].includes(typeof song.year) || !yearPattern.test(String(song.year).trim()))
        throw Error(path + '.year must be a four-digit release year from 1900 through 2099.');
      fields.year = String(song.year).trim();
    }
    return fields;
  }

  function label(song) {
    return [song?.songName || '(missing title)', song?.artistName, song?.year]
      .filter(v => (typeof v === 'string' && v.trim()) || typeof v === 'number').join(' — ');
  }

  function parse(source, {firstRow = false, name = '', mode = 'rows'} = {}) {
    if (source.json) {
      let input;
      try { input = JSON.parse(source.body); } catch { throw Error('Invalid JSON. Check for a missing quote, comma, or closing bracket.'); }
      if (typeof input?.albumName !== 'string' || !input.albumName.trim() || !Array.isArray(input.songs) ||
          !input.songs.length)
        throw Error('JSON needs an albumName and a nonempty songs array.');
      let problem;
      const hasValidSong = input.songs.some((song, index) => {
        try { songFields(song, index); return true; }
        catch (error) { problem ??= error; return false; }
      });
      if (!hasValidSong) throw problem;
      const spans = musicArraySpans(source.body, 'songs').map(pair => pair.map(i => i + source.start));
      return {input, spans};
    }
    const lines = source.lines.filter(l => !separatorRow.test(l.value));
    const albumName = firstRow ? playlistName(lines.shift()) : name.trim();
    const songs = [], spans = [];
    let columns, headerDelimiter;
    for (const original of lines) {
      const prefix = original.value.match(/^(?:[-*•]|\d+[.)])\s+/)?.[0] || '';
      const line = {...original, value: original.value.slice(prefix.length), start: original.start + prefix.length};
      const sep = mode === 'titles' ? ',' : headerDelimiter || delimiter(line.value);
      const parts = cells(line, sep), values = parts.map(c => c.value);
      if (mode === 'titles') {
        for (const c of parts) {
          if (!c.value) lineError(line, 'A song title is empty.');
          songs.push({songName: c.value}); spans.push(c.span);
        }
        continue;
      }
      const labels = values.map(v => columnNames.get(v.toLowerCase()));
      if (!songs.length && !columns && labels.every(Boolean) && labels.includes('songName') &&
          new Set(labels).size === labels.length && (labels.length > 1 || line.value.startsWith('|'))) {
        columns = labels; headerDelimiter = sep; continue;
      }
      let songName, artistName, year;
      if (columns) {
        if (values.length > columns.length) lineError(line, 'The row has more fields than the column headings.');
        ({songName, artistName, year} = Object.fromEntries(columns.map((col, i) => [col, values[i]])));
      } else {
        if (values.length > 3) lineError(line, 'Choose “Comma-separated titles” for a list of songs, or quote a field containing commas.');
        [songName, artistName, year] = values;
        if (values.length === 2 && yearPattern.test(artistName)) { year = artistName; artistName = ''; }
      }
      if (!songName) lineError(line, 'Enter a song title.');
      if (year && !yearPattern.test(year)) lineError(line, 'Use a four-digit year, or choose “Comma-separated titles” if each field is a song.');
      const song = {songName};
      if (artistName) song.artistName = artistName;
      if (year) song.year = year;
      songs.push(song); spans.push([line.start, line.start + line.value.length]);
    }
    if (!songs.length) throw Error('Enter at least one song.');
    return {input: {albumName, songs}, spans};
  }
  return {inspect, parse, songFields, label};
})();

'use strict';
const cueFormats = (() => {
  const str = (v) => (v == null ? '' : String(v).trim());
  const header = (v) =>
    str(v)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const names = {
    playlist: 'name',
    playlistname: 'name',
    albumname: 'album',
    playlistkey: 'key',
    track: 'title',
    song: 'title',
    songname: 'title',
    songtitle: 'title',
    trackname: 'title',
    tracktitle: 'title',
    artistname: 'artist',
    artistnames: 'artist',
    artistcredit: 'artist',
    trackartist: 'artist',
    trackartists: 'artist',
    artistnamesong: 'artist',
    trackuri: 'songurl',
    performer: 'artist',
    artists: 'artist',
    singer: 'artist',
    singers: 'artist',
    releaseyear: 'year',
    length: 'duration',
    tracknumber: 'position',
    service: 'provider',
    platform: 'provider',
    targetprovider: 'provider',
    destination: 'name',
    targetname: 'name',
    playlisttitle: 'name',
    film: 'album',
    url: 'songurl',
    trackurl: 'songurl',
    recordingid: 'trackid',
    sourceplaylisturl: 'sourceurl',
    targetplaylisturl: 'playlisturl',
    targetmarket: 'market',
    transferkey: 'key',
  };
  const canon = (v) => (Object.hasOwn(names, header(v)) ? names[header(v)] : header(v));
  const serviceNames = new Map(
    Object.entries({
      amazonmusic: 'amazon',
      youtubemusic: 'youtube',
      applemusic: 'apple',
      jiosaavn: 'jio',
      ytmusic: 'youtube',
    })
  );
  const provider = (v) => serviceNames.get(header(v)) || header(v);
  function track(raw, source) {
    const s = typeof raw === 'string' ? { title: raw } : raw || {};
    const value = s.songName ?? s.title ?? s.song;
    const title = typeof value === 'string' ? str(value) : '';
    const artists = s.artists ?? s.artistName ?? s.artist;
    const song = {
      songName: title,
      artistName: Array.isArray(artists) ? artists.map(str).join(', ') : str(artists),
      year: str(s.year),
      album: str(s.album),
      version: str(s.version),
      language: str(s.language),
      explicit: str(s.explicit),
      isrc: str(s.isrc).replace(/-/g, '').toUpperCase(),
      trackId: str(s.trackId ?? s.trackid),
      provider: provider(s.sourceProvider || s.sourceprovider || s.provider),
      market: str(s.sourceMarket || s.sourcemarket || s.market),
      songUrl: str(s.songUrl || s.songurl),
      durationMs: Number(s.durationMs || s.durationms || 0) || cueMatch.duration(s.duration),
      position: Number(s.position || 0),
      source: str(s.source) || source,
    };
    if (!title || title.length > 512 || song.artistName.length > 512)
      song.invalid = 'Enter a title and keep each field under 513 characters';
    else if (song.year && !/^(19|20)\d\d$/.test(song.year)) song.invalid = 'Invalid release year';
    else if (!Number.isInteger(song.position) || song.position < 0) song.invalid = 'Invalid position';
    else if (!Number.isFinite(song.durationMs) || song.durationMs < 0) song.invalid = 'Invalid duration';
    else if (song.isrc && !/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(song.isrc)) song.invalid = 'Invalid ISRC';
    else if (s.invalid) song.invalid = str(s.invalid);
    return song;
  }
  function group(raw, defaults = {}, source = 'Input') {
    const t = { ...defaults, ...raw.target };
    const name = str(raw.target?.name || raw.name || raw.playlistName || raw.albumName || defaults.name);
    const songs = raw.tracks || raw.songs;
    if (!Array.isArray(songs) || !songs.length) throw Error(source + ' needs at least one track.');
    if (songs.length > 10000) throw Error('Split large playlists into groups of up to 10,000 rows.');
    const target = {
      provider: provider(raw.target?.provider || raw.provider || defaults.provider),
      market: str(t.market),
      playlistId: str(t.playlistId),
      playlistUrl: str(t.playlistUrl),
      ifMissing: str(t.ifMissing || 'create'),
      newVisibility: str(t.newVisibility || 'private'),
    };
    const mode = raw.mode || t.mode || 'addMissing';
    if (
      !['compareOnly', 'createCopy', 'addMissing'].includes(mode) ||
      !['create', 'stop'].includes(target.ifMissing) ||
      !['private', 'public', 'unlisted'].includes(target.newVisibility)
    )
      throw Error('Check playlist mode, visibility and missing-playlist policy.');
    if ((raw.duplicatePolicy || t.duplicatePolicy || 'skip') !== 'skip')
      throw Error('This release supports duplicatePolicy “skip” only.');
    const normalized = songs.map((s, i) => track(s, source + ' · ' + (i + 1)));
    if (normalized.every((s) => s.position > 0)) normalized.sort((a, b) => a.position - b.position);
    return {
      name,
      key: str(raw.key),
      description: str(raw.description),
      target,
      mode,
      matching: raw.matching || t.matching || 'balanced',
      songs: normalized,
    };
  }
  function json(value, defaults = {}, source = 'Input') {
    if (value?.schemaVersion != null && value.schemaVersion !== 2) throw Error('Use schemaVersion 2.');
    defaults = { ...defaults, ...value?.defaults };
    if (value?.transfers) {
      if (!Array.isArray(value.transfers) || !value.transfers.length) throw Error('Supply transfer entries.');
      return value.transfers.map((job, i) => {
        const ref = job.source || {},
          refUrl = str(ref.playlistUrl),
          fileKey = str(ref.fileKey || ref.sourceFileKey);
        const original = defaults.sources?.find(
          (g) => (fileKey && g.key === fileKey) || (refUrl && g.sourceUrl === refUrl)
        );
        if (!original)
          throw Error(
            'Transfer ' +
              (i + 1) +
              ' needs its source. Capture the playlist first or import a source with its file key.'
          );
        if (ref.provider && original.sourceProvider && provider(ref.provider) !== original.sourceProvider)
          throw Error('Transfer source provider differs.');
        return group(
          { ...job, name: job.target?.name || original.name, songs: original.songs },
          defaults,
          source
        );
      });
    }
    const list = value?.playlists ?? value;
    if (!Array.isArray(list)) return [group(list || {}, defaults, source)];
    if (!list.length) throw Error('The array is empty.');
    const grouped = list.filter((x) => x?.songs || x?.tracks);
    if (grouped.length && grouped.length !== list.length)
      throw Error('Use either a list of playlists or a list of tracks.');
    return (grouped.length ? list : [{ songs: list }]).map((g, i) => ({
      ...group(g, defaults, source + ' ' + (i + 1)),
      sourceUrl: str(g.sourceUrl),
      sourceProvider: provider(g.sourceProvider),
    }));
  }
  // CSV with escaped quotes, embedded newlines and stable physical row numbers.
  function cells(text, sep) {
    let rows = [],
      row = [],
      v = '',
      quoted = false,
      line = 1,
      start = 1;
    const push = () => {
      row.push(v.trim());
      v = '';
    };
    for (let i = 0; i <= text.length; i++) {
      const c = text[i] ?? '\n';
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            v += '"';
            i++;
          } else quoted = false;
        } else {
          if (c === '\n') line++;
          v += c;
        }
        continue;
      }
      if (c === '"' && !v.trim()) {
        quoted = true;
        continue;
      }
      if (sep === '|' && c === '\\' && text[i + 1] === '|') {
        v += '|';
        i++;
        continue;
      }
      if (c === sep) {
        push();
        continue;
      }
      if (c === '\n') {
        push();
        if (sep === '|') {
          if (!row[0]) row.shift();
          if (!row.at(-1)) row.pop();
        }
        if (row.some(Boolean) && !row.every((x) => /^:?-{2,}:?$/.test(x))) rows.push({ line: start, row });
        line++;
        start = line;
        row = [];
        continue;
      }
      v += c;
    }
    if (quoted) throw Error('Unclosed quotation mark on row ' + start);
    return rows;
  }
  function table(rows, options = {}, source = 'Table', meta = new Map()) {
    if (!rows.length) return [];
    const first = rows[0].row.map(canon),
      hasHeader =
        (first.includes('title') && (first.length > 1 || rows.length > 1)) ||
        first.includes('sourceurl') ||
        first.includes('sourcefilekey');
    const map = options.mapping
      ? options.mapping.split(',').map(canon)
      : hasHeader
        ? first
        : ['title', 'artist', 'year'];
    const body = rows.slice(hasHeader || options.skipHeader ? 1 : 0);
    const objects = body.map(({ line, row }) => {
      const o = Object.create(null);
      row.forEach((value, i) => {
        if (map[i]) o[map[i]] = str(value);
      });
      if (!hasHeader && !options.mapping && row.length === 2 && /^(?:19|20)\d\d$/.test(o.artist)) {
        o.year = o.artist;
        o.artist = '';
      }
      if (!hasHeader && !options.mapping && row.length > 2) {
        const tail = row.slice(1);
        o.year = /^(19|20)\d\d$/.test(tail.at(-1)) ? tail.pop() : '';
        o.artist = tail.join(', ');
      }
      o.source = source + ' · ' + line;
      return o;
    });
    if (map.includes('sourceurl') || map.includes('sourcefilekey'))
      return json(
        {
          transfers: objects.map((o) => ({
            key: o.key,
            source: { provider: o.sourceprovider, playlistUrl: o.sourceurl, fileKey: o.sourcefilekey },
            target: {
              provider: o.provider,
              market: o.market,
              name: o.name,
              playlistUrl: o.playlisturl,
              newVisibility: o.newvisibility || options.newVisibility,
            },
            mode: o.mode,
            duplicatePolicy: o.duplicatepolicy,
          })),
        },
        options,
        source
      );
    const groups = new Map();
    for (const row of objects) {
      if (row.type && /^(album|playlist|podcast|episode)$/i.test(row.type)) continue;
      if (!hasHeader && !options.mapping) row.title = row.title.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
      const info = meta.get(row.key);
      if (meta.size && !info) throw Error('Unknown PlaylistKey at ' + row.source);
      const o = { ...info, ...row },
        name = o.name || options.name,
        service = o.provider || options.provider;
      const id = JSON.stringify([o.key, name, service, o.playlisturl, o.playlistid]);
      if (!groups.has(id))
        groups.set(id, {
          name,
          key: o.key,
          description: o.description,
          mode: o.mode,
          matching: o.matching,
          duplicatePolicy: o.duplicatepolicy,
          target: {
            provider: service,
            playlistUrl: o.playlisturl,
            playlistId: o.playlistid,
            market: o.market,
            ifMissing: o.ifmissing || options.ifMissing,
            newVisibility: o.newvisibility || options.newVisibility,
          },
          songs: [],
        });
      groups
        .get(id)
        .songs.push({ ...row, provider: row.sourceprovider || (row.trackid ? row.provider : '') });
    }
    return [...groups.values()].map((g) => group(g, options, source));
  }
  function parse(text, options = {}, source = 'Paste') {
    let s = str(text)
      .replace(/^```(?:json|csv|tsv|markdown|md|text|txt)?\s*\n/i, '')
      .replace(/\n```$/, '')
      .replace(/\r\n?/g, '\n');
    if (!s) return [];
    if (/^(?:\{|\[\s*(?:\{|"|\]))/.test(s)) return json(JSON.parse(s), options, source);
    if (/^\[Playlist\s*:\s*[^\]]+\]/im.test(s)) {
      const sections = s.split(/^\[Playlist\s*:\s*([^\]]+)\]\s*$/gim);
      if (sections[0].trim()) throw Error('Start with a playlist heading.');
      const groups = [];
      for (let i = 1; i < sections.length; i += 2)
        groups.push(
          ...parse(sections[i + 1], { ...options, name: sections[i].trim(), first: false }, source)
        );
      return groups;
    }
    if (options.first) {
      const [name, ...rest] = s.split('\n');
      options = { ...options, name: str(name) };
      s = rest.join('\n');
    }
    const head = s.split('\n')[0].replace(/"(?:[^"]|"")*"/g, '');
    const sep = options.separator || ['\t', '|', ';', ','].find((x) => head.includes(x)) || ',';
    if (options.order === 'titles')
      return [group({ songs: cells(s, ',').flatMap((r) => r.row) }, options, source)];
    if (
      options.order === 'artist' ||
      options.order === 'title' ||
      (!head.includes(sep) && /\s+[-–—]\s+/.test(head))
    ) {
      const songs = s
        .split('\n')
        .filter((x) => x.trim())
        .map((line) => {
          const parts = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').split(/\s+[-–—]\s+/);
          if (options.order === 'artist' && parts.length > 1)
            return { artist: parts.shift(), title: parts.join(' - ') };
          return { title: parts.shift(), artist: parts.join(' - ') };
        });
      return [group({ songs }, options, source)];
    }
    return table(cells(s, sep), options, source);
  }
  function sheets(book, options = {}, source = 'Workbook') {
    const meta = new Map(),
      result = [];
    for (const sheet of book.filter((x) => /^playlists$/i.test(x.name))) {
      const [cols, ...rows] = sheet.rows;
      if (!cols || !cols.map(canon).includes('key')) continue;
      for (const r of rows) {
        const o = Object.fromEntries(cols.map((k, i) => [canon(k), r[i]]));
        if (!o.key || meta.has(o.key)) throw Error('Missing or repeated PlaylistKey');
        meta.set(o.key, o);
      }
    }
    for (const sheet of book) {
      if ((meta.size && /^playlists$/i.test(sheet.name)) || /^(instructions|readme)$/i.test(sheet.name))
        continue;
      const rows = sheet.rows
        .map((row, i) => ({ row, line: i + 1 }))
        .filter((x) => x.row.some((v) => str(v)));
      const groups = table(
        rows,
        {
          ...options,
          name: book.length === 1 && options.name ? options.name : sheet.name,
          sources: [...(options.sources || []), ...result],
        },
        source + ' / ' + sheet.name,
        /^tracks$/i.test(sheet.name) ? meta : new Map()
      );
      result.push(...groups);
    }
    return result;
  }
  function csv(rows) {
    return rows
      .map((row) =>
        row
          .map((v) => {
            const value = str(v);
            return '"' + (/^[=+\-@]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
          })
          .join(',')
      )
      .join('\r\n');
  }
  return { parse, group, json, track, sheets, csv, table };
})();

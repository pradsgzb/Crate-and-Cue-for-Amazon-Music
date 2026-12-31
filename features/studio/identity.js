'use strict';
// Pure comparisons. A row reference is an occurrence, a recording ID is provider scoped.
const cueMatch = (() => {
  const str = (s) => String(s ?? '').trim();
  const norm = (s) =>
    str(s)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/['’‘.]/gu, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  function duration(v) {
    if (!v) return 0;
    const parts = str(v).split(':');
    if (parts.length > 3 || parts.some((p, i) => !/^\d+(?:\.\d+)?$/.test(p) || (i && +p >= 60))) return NaN;
    return Math.round(parts.reduce((a, n) => a * 60 + Number(n), 0) * 1000);
  }
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
  const graphemes = (s) => Array.from(segmenter.segment(s), (x) => x.segment);
  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length > 300 || b.length > 300) return 0;
    const u = graphemes(a),
      v = graphemes(b);
    if (Math.min(u.length, v.length) < 5) return 0;
    const d = Array.from({ length: v.length + 1 }, (_, i) => i);
    for (let i = 1; i <= u.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= v.length; j++) {
        const old = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + Number(u[i - 1] !== v[j - 1]));
        prev = old;
      }
    }
    const s = a.split(' '),
      t = b.split(' '),
      total = s.length + t.length;
    let common = 0;
    for (const word of s) {
      const i = t.indexOf(word);
      if (i >= 0) {
        common++;
        t.splice(i, 1);
      }
    }
    return 0.6 * (1 - d.at(-1) / Math.max(u.length, v.length)) + (0.4 * 2 * common) / total;
  }
  const credits = (a) =>
    [
      ...new Set(
        (Array.isArray(a) ? a : [a])
          .flatMap((x) => str(x).split(/\s*(?:[,;&]|\s[×+]\s|\b(?:ft|feat|featuring)\.?\s+)\s*/iu))
          .map(norm)
          .filter(Boolean)
      ),
    ].sort();
  function profile(s, provider = '', market = '') {
    const title = str(s.songName || s.title),
      extras = [];
    const base = title
      .replace(/\s*[(\[]\s*(?:feat(?:uring)?|ft)\.?\s+([^\])]+)[)\]]/giu, (_, v) => {
        extras.push(v);
        return '';
      })
      .replace(/\s*[(\[]\s*(?:official audio|from\s+["“][^"”]+["”])\s*[\])]\s*$/iu, '');
    const a = s.artistName || s.artists || s.artist;
    const providerId = s.provider || s.sourceProvider || provider,
      region = s.market || market;
    const raw = str(s.trackId || s.id);
    const id =
      providerId && /^[\w-]{1,128}$/.test(raw)
        ? [providerId, providerId === 'amazon' ? region : '', raw].join(':')
        : '';
    const isrc = str(s.isrc).toUpperCase().replace(/-/g, '');
    const version = norm(s.version);
    const editions =
      norm(base + ' ' + version).match(
        /\b(?:live|cover|remix|karaoke|acoustic|instrumental|demo|remaster(?:ed)?|sped up|slowed|radio edit|extended|clean|explicit|reverb|mono|stereo|mashup|reprise|unplugged|nightcore|version|edit|mix)\b/gu
      ) || [];
    const key = norm(base);
    const content = str(s.explicit).toLowerCase();
    return {
      key,
      id,
      isrc: /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) ? isrc : '',
      artists: credits(a),
      guests: credits([...extras, ...[].concat(s.guests || [])]),
      album: norm(s.album || s.albumTitle),
      year: str(s.year || s.releaseYear),
      ms: Number(s.durationMs) || duration(s.duration),
      version,
      edition: [...new Set(editions)].sort().join(' '),
      numbers: (key.match(/\b(?:\d+|part [\w]+|vol(?:ume)? [\w]+|pt [\w]+)\b/g) || []).join(' '),
      language: norm(s.language),
      explicit: ['yes', 'true', 'explicit', '1'].includes(content)
        ? 'explicit'
        : ['no', 'false', 'clean', '0'].includes(content)
          ? 'clean'
          : '',
      invalidType:
        !!(s.type && s.type !== 'song' && s.type !== 'track') ||
        /video|podcast|episode/i.test(s.releaseType || ''),
    };
  }
  function identity(song, provider, market) {
    const p = profile(song, provider, market);
    return p.id || p.isrc || JSON.stringify(p);
  }
  function score(w, c, strict = false) {
    const reject = (reason) => ({ score: 0, reason, rejected: true });
    if (c.invalidType) return reject('Different media type');
    const comparable =
      w.id && c.id && w.id.slice(0, w.id.lastIndexOf(':')) === c.id.slice(0, c.id.lastIndexOf(':'));
    if (comparable && w.id !== c.id) return reject('Different recording ID');
    const byId = comparable && w.id === c.id,
      byIsrc = w.isrc && w.isrc === c.isrc;
    if (w.isrc && c.isrc && !byIsrc) return reject('Different ISRC');
    if (byId && /^https? /.test(w.key))
      return { score: 100, coverage: 1, verifiedId: true, auto: true, reason: 'Same recording ID' };
    if (w.edition !== c.edition || w.numbers !== c.numbers) return reject('Different edition or part');
    for (const k of ['year', 'language', 'explicit', 'version'])
      if (w[k] && c[k] && w[k] !== c[k]) return reject('Different ' + k);
    if (!byId && !byIsrc && w.key !== c.key && w.key.length < 5 && !/[^\x00-\x7f]/.test(w.key))
      return reject('Different short title');
    const titles = similarity(w.key, c.key);
    const all = new Set([...c.artists, ...c.guests]);
    const coverageOf = (a) => a.filter((x) => all.has(x)).length / Math.max(1, a.length);
    const artists = w.guests.length
      ? 0.8 * coverageOf(w.artists) + 0.2 * coverageOf(w.guests)
      : coverageOf(w.artists);
    const seconds = Math.abs(w.ms - c.ms) / 1000;
    const conflict = (w.artists.length && all.size && artists < 1) || (w.key && c.key && titles < 0.65);
    if ((byId || byIsrc) && conflict)
      return {
        score: 100,
        coverage: 1,
        auto: false,
        reason: 'Recording ID conflicts with the supplied title or artist',
      };
    if ((byId || byIsrc) && !conflict)
      return {
        score: 100,
        coverage: 1,
        auto: true,
        verifiedId: true,
        reason: byId ? 'Same recording ID' : 'Same ISRC',
      };
    if (w.artists.length && all.size && !artists) return reject('Different artist');
    if (titles < 0.55 && !byId && !byIsrc) return reject('Different title');
    const fields = {},
      missing = [];
    let weight = 0,
      earned = 0,
      known = 0;
    function add(label, n, requested, actual, value) {
      if (!requested) return;
      weight += n;
      if (!actual) {
        missing.push(label);
        fields[label] = 0;
        return;
      }
      known += n;
      fields[label] = +value.toFixed(3);
      earned += n * value;
    }
    add('title', 50, w.key, c.key, titles);
    add('artists', 30, w.artists.length, all.size, artists);
    add('version', 8, w.version, c.version || c.edition, 1);
    add('duration', 5, w.ms, c.ms, Math.min(1, Math.max(0, (12 - seconds) / 10)));
    add('album', 4, w.album, c.album, similarity(w.album, c.album));
    add('year', 3, w.year, c.year, 1);
    const value = weight ? (100 * earned) / weight : 0,
      coverage = weight ? known / weight : 0;
    const closeTime = w.ms && c.ms && seconds <= 2;
    const proof = closeTime || (w.album && w.album === c.album) || (w.year && w.year === c.year);
    const exact = titles === 1 && artists === 1 && w.artists.length > 0;
    const blocked =
      conflict ||
      !w.artists.length ||
      artists < 1 ||
      missing.includes('year') ||
      missing.includes('version') ||
      (w.language && !c.language) ||
      (w.explicit && !c.explicit) ||
      (w.ms && c.ms && seconds > Math.max(12, w.ms * 0.00008)) ||
      (w.album && c.album && fields.album < 0.65);
    const auto = !!(
      !blocked && (strict ? exact && value === 100 : (exact || proof) && value >= 94 && coverage >= 0.9)
    );
    const reason = auto
      ? exact
        ? 'Title and artist agree'
        : 'Corroborated close match'
      : !w.artists.length
        ? 'Artist needed'
        : missing.length
          ? 'Missing ' + missing.join(', ')
          : 'Check credits, version or timing';
    return { score: +value.toFixed(2), coverage, fields, reason, auto };
  }
  function rank(song, records, opts = {}) {
    const w = profile(song, opts.inputProvider, opts.market);
    const unique = new Map();
    for (const [i, record] of records.entries()) {
      const c = opts.profiles?.get(record) || profile(record, opts.provider, opts.market);
      const result = score(w, c, opts.strict);
      if (result.rejected) {
        if (opts.rejections) {
          const reason = result.reason;
          opts.rejections[reason] = (opts.rejections[reason] || 0) + 1;
        }
        continue;
      }
      const k = c.id || 'row' + i;
      if (!unique.has(k) || unique.get(k).score < result.score) unique.set(k, { ...result, record });
    }
    const candidates = [...unique.values()].sort(
      (a, b) => Number(!!b.verifiedId) - Number(!!a.verifiedId) || b.score - a.score
    );
    const [top, next] = candidates,
      margin = top ? top.score - (next?.score || 0) : 0;
    const clear = top?.verifiedId ? !next?.verifiedId : margin >= 8;
    return {
      record: clear && top?.auto ? top.record : null,
      reason: top && !clear ? 'Multiple close recordings' : top?.reason || 'No compatible recording',
      score: top?.score,
      margin,
      candidates: candidates.slice(0, 6),
    };
  }
  function compare(songs, inventory, opts = {}) {
    const indexed = new Map(),
      profiles = new Map(),
      seen = new Set(),
      used = new Set(),
      maybe = new Set();
    // Generate a small shortlist once for large libraries. Keep every duplicate occurrence.
    const keys = (p) =>
      [p.id && 'i' + p.id, p.isrc && 's' + p.isrc, 't' + p.key, ...p.artists.map((a) => 'a' + a)].filter(
        Boolean
      );
    for (const r of inventory) {
      const p = profile(r, opts.provider, opts.market);
      profiles.set(r, p);
      for (const k of keys(p)) {
        if (!indexed.has(k)) indexed.set(k, []);
        indexed.get(k).push(r);
      }
    }
    const rows = songs.map((song, i) => {
      const p = profile(song, opts.inputProvider, opts.market),
        key = identity(song, opts.inputProvider, opts.market);
      const row = { song, index: i + 1, selected: false };
      if (song.invalid || !p.key)
        return { ...row, status: 'Invalid', reason: song.invalid || 'Missing title' };
      if (seen.has(key)) return { ...row, status: 'Duplicate', reason: 'Repeated input in this playlist' };
      seen.add(key);
      const pool = [...new Set(keys(p).flatMap((k) => indexed.get(k) || []))];
      const match = rank(song, pool, { ...opts, profiles });
      const best = match.record;
      if (best) {
        if (used.has(best)) return { ...row, ...match, status: 'Duplicate', reason: 'Same saved recording' };
        used.add(best);
        return { ...row, ...match, status: 'Already present' };
      }
      const sameScope =
        p.id &&
        p.id.startsWith((opts.provider || '') + ':') &&
        (opts.provider !== 'amazon' || p.id.startsWith('amazon:' + (opts.market || '') + ':'));
      if (match.candidates.length || opts.partial || (!p.artists.length && !sameScope && !p.isrc)) {
        for (const c of match.candidates) maybe.add(c.record);
        return {
          ...row,
          ...match,
          status: 'Review',
          reason: opts.partial
            ? 'Incomplete destination scan'
            : match.candidates.length
              ? match.reason
              : 'Artist or recording link needed',
        };
      }
      return { ...row, status: 'Missing', reason: 'Absent from this inventory', selected: true };
    });
    return {
      rows,
      extras: inventory
        .filter((r) => !used.has(r))
        .map((song) => ({ song, status: maybe.has(song) ? 'Possibly related' : 'Extra' })),
    };
  }
  return { norm, duration, identity, profile, rank, compare, similarity };
})();

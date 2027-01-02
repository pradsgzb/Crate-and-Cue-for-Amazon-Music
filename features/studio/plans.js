'use strict';
const cuePlans = (() => {
  const levels = ['Off', 'Error', 'Warn', 'Info', 'Debug', 'Trace'];
  const level = () => cuePrefs.getItem('studio.level') || 'Info';
  const journal = 'studio.receipts',
    history = 'studio.events';
  function events() {
    return JSON.parse(cueSession.getItem(history) || '[]');
  }
  function note(severity, stage, details = {}) {
    if (levels.indexOf(severity) > levels.indexOf(level())) return;
    const entry = { at: new Date().toISOString(), severity, provider: cuePlayer.id, stage };
    for (const k of [
      'group',
      'row',
      'elapsedMs',
      'count',
      'expectedCount',
      'matched',
      'missing',
      'status',
      'reasonCode',
      'score',
      'margin',
      'attempt',
      'scope',
      'run',
      'candidates',
      'fields',
      'step',
      'selectors',
    ])
      if (details[k] != null) entry[k] = details[k];
    const items = events().slice(-399);
    items.push(entry);
    cueSession.setItem(history, JSON.stringify(items));
  }
  function receipts() {
    return JSON.parse(cueSession.getItem(journal) || '[]');
  }
  async function intent(url, id) {
    if (!url || !id) throw Error('Cannot submit without a verified destination and recording ID.');
    const key = url + '|' + id;
    const queue = receipts();
    if (
      queue.includes(key) &&
      !confirm(
        'A previous save of this recording is unverified. Check the destination before retrying. Try again?'
      )
    )
      throw Error('Unverified save paused.');
    if (!queue.includes(key)) queue.push(key);
    cueSession.setItem(journal, JSON.stringify(queue));
    await cueStorage.flush();
  }
  function reconcile(url, tracks) {
    const keys = new Set(tracks.map((r) => url + '|' + (r.trackId || r.id || r.track)));
    cueSession.setItem(journal, JSON.stringify(receipts().filter((k) => !keys.has(k))));
  }
  function policyFor(group) {
    return {
      provider: cuePlayer.id,
      market: cuePlayer.id === 'amazon' ? location.hostname.split('.').at(-1) : '',
      strict: group.matching === 'strict',
      amazonFirst: group.amazonFirst !== false,
    };
  }
  function requiredId(song, policy) {
    return song.chosenId || (song.provider === policy.provider &&
      (policy.provider !== 'amazon' || song.market === policy.market) && song.trackId);
  }
  function useAmazonOrder(song, policy) {
    return policy?.provider === 'amazon' && !policy.strict && policy.amazonFirst !== false &&
      !song.isrc && !song.searchAlternative && !requiredId(song, policy);
  }
  function choose(song, records, policy) {
    const ranked = cueMatch.rank(song, records, policy);
    const required = requiredId(song, policy);
    if (required) {
      const found = records.find(
        (r) =>
          (r.trackId || r.id) === required &&
          !/video|podcast|episode/i.test(r.releaseType || '') &&
          (song.chosenId || ranked.candidates.some((c) => c.record === r && c.verifiedId))
      );
      ranked.record = found;
      ranked.reason = found ? 'Selected recording ID' : 'The selected recording was absent';
    } else if (!ranked.record && song.allowTitle && !song.artistName) {
      const exact = ranked.candidates.filter(
        (c) => cueMatch.norm(c.record.title) === cueMatch.norm(song.songName)
      );
      if (exact.length === 1) {
        ranked.record = exact[0].record;
        ranked.reason = 'Unique title explicitly approved';
      }
    }
    // Rank is stable in display order. Several releases can have the same
    // perfect title and credits but different Amazon recording IDs.
    if (!ranked.record && useAmazonOrder(song, policy)) {
      const best = ranked.candidates.find(c => c.auto && c.score === ranked.score);
      if (best) {
        ranked.record = best.record;
        ranked.reason = 'First highest-scoring Amazon match';
      }
    }
    if (level() === 'Trace')
      note('Trace', 'catalog', {
        score: ranked.score,
        margin: ranked.margin,
        candidates: ranked.candidates.length,
        fields: ranked.candidates[0]?.fields,
      });
    return ranked;
  }
  function recheck(binding, inventory, policy) {
    const now = new Set(inventory.map((s) => cueMatch.identity(s, policy.provider, policy.market)));
    if (binding.inventory?.some((s) => !now.has(cueMatch.identity(s, policy.provider, policy.market))))
      throw Error('The destination changed after review. Compare again.');
  }
  function input(group) {
    return { albumName: group.name, songs: group.songs };
  }
  function settings(group) {
    const policy = policyFor(group),
      t = group.target;
    if (
      (t.provider && t.provider !== policy.provider) ||
      (policy.provider === 'amazon' && t.market && t.market !== policy.market)
    )
      throw Error('Open the target service and market, or send this group through Transfer.');
    if (!group.name?.trim()) throw Error('Enter the destination playlist name.');
    if (policy.provider === 'amazon' && t.newVisibility === 'unlisted')
      throw Error('Select Private or Public on Amazon Music.');
    let url = t.playlistUrl;
    if (!url && t.playlistId) {
      if (!/^[\w-]+$/.test(t.playlistId)) throw Error('Invalid playlist ID.');
      url =
        location.origin +
        (policy.provider === 'youtube' ? '/playlist?list=' : '/user-playlists/') +
        t.playlistId;
    }
    if (url) {
      const u = new URL(url);
      if (u.origin !== location.origin || u.username || u.password)
        throw Error('Playlist link belongs to a different site.');
      const id =
        policy.provider === 'youtube' && u.pathname === '/playlist'
          ? u.searchParams.get('list')
          : /\/(?:user-playlists|playlists)\/([\w-]+)\/?$/.exec(u.pathname)?.[1];
      if (!id || !/^[-\w]+$/.test(id) || (t.playlistId && t.playlistId !== id))
        throw Error('Invalid playlist link or conflicting ID.');
    }
    return {
      policy,
      privacy: t.newVisibility || 'private',
      description: group.description,
      binding: url ? { url, requireId: true } : undefined,
    };
  }
  const run = (data, context) =>
    cuePlayer.id === 'youtube' ? youtubeImport.run(data, context) : importAmazonMusicPlaylist(data, context);
  async function inspect(group, context) {
    const opts = settings(group);
    const data = input(group);
    const binding = await run(data, { ...context, ...opts, inspectOnly: true, updatePrivacy: false });
    if (binding.error) throw Error(binding.error);
    if (binding.missing && (opts.binding || group.target.ifMissing === 'stop'))
      throw Error('Destination not found. Creation is disabled.');
    if (!binding.missing && group.mode === 'createCopy')
      throw Error('A playlist with this name exists. Rename the new copy first.');
    if (binding.url) reconcile(binding.url, binding.inventory);
    const diff = cueMatch.compare(group.songs, binding.inventory, opts.policy);
    // A partial read proves presence but cannot prove absence. Require a
    // separate selection before permitting any lookups for unconfirmed rows.
    if (binding.partial) {
      for (const row of diff.rows) {
        if (row.status !== 'Missing') continue;
        row.status = 'Unconfirmed';
        row.reason = 'Not found in the readable part of the playlist.';
        row.selected = false;
      }
    }
    // Never preselect an operation that may already have reached the player.
    const pending = new Set(receipts());
    for (const row of diff.rows) {
      const id = row.song.chosenId || row.song.trackId;
      if (id && pending.has(binding.url + '|' + id) && ['Missing','Unconfirmed'].includes(row.status)) {
        row.selected = false;
        row.pending = true;
        row.reason = 'A previous save has not been verified. Check the playlist first.';
      }
    }
    return { group, binding, partial: !!binding.partial, ...diff };
  }
  function helper(token) {
    const verifier = window.open('about:blank', '_blank');
    if (!verifier) throw Error('Allow one verification tab on this player and try again.');
    verifier.name = (cuePlayer.id === 'youtube' ? 'youtubeMusicVerifier-' : 'amazonMusicVerifier-') + token;
    return verifier;
  }
  function close(verifier) {
    try {
      if (
        !verifier.closed &&
        (verifier.location.href === 'about:blank' || verifier.location.origin === location.origin) &&
        /^(?:amazon|youtube)MusicVerifier-/.test(verifier.name)
      )
        verifier.close();
    } catch {
      /* leave unrelated pages alone */
    }
  }
  const label = (s) =>
    [
      s.songName || s.title || '(untitled)',
      s.artistName || s.artists || s.artist,
      s.album,
      s.year || s.releaseYear,
      s.version,
    ]
      .filter(Boolean)
      .join(' · ');
  function counts(rows) {
    const tally = new Map();
    for (const r of rows) tally.set(r.status, (tally.get(r.status) || 0) + 1);
    return [...tally].map(([status, n]) => n + ' ' + status.toLowerCase()).join('  ·  ');
  }
  function normalizeLinks(songs, policy) {
    return songs.map((raw) => {
      const song = { ...raw };
      const value = /^https?:/i.test(song.songName) ? song.songName : song.songUrl;
      if (song.trackId && !song.provider && !value) {
        song.provider = policy.provider;
        song.market = policy.market;
      }
      if (song.provider === 'amazon' && !song.market && policy.provider === 'amazon')
        song.market = policy.market;
      if (value) {
        const service = cueSources.detect(value);
        const link = service?.read(new URL(value), 'track');
        if (!link) {
          song.invalid = 'Unsupported track URL';
          return song;
        }
        const url = new URL(link);
        song.provider = service.id;
        song.market = service.id === 'amazon' ? url.hostname.split('.').at(-1) : '';
        song.trackId =
          url.searchParams.get('v') ||
          url.searchParams.get('trackAsin') ||
          url.searchParams.get('i') ||
          url.pathname.split('/').at(-1);
        if (value === song.songName && service.id !== policy.provider)
          song.invalid = 'Supply source title and artist for cross-service links';
        if (value === song.songName && service.id === 'amazon')
          song.invalid = 'Enter the song title and artist with this Amazon URL in the SongURL column.';
      }
      return song;
    });
  }
  function approve(plan) {
    const selected = plan.rows.filter((r) => r.selected && ['Missing', 'Ready', 'Review', 'Unconfirmed'].includes(r.status));
    if (!selected.length) throw Error('Select at least one missing recording.');
    if (plan.group.mode === 'compareOnly' || plan.readOnly) throw Error('This is a read-only comparison.');
    return (
      'Continue with ' +
      selected.length +
      ' track(s) for “' +
      plan.group.name +
      '” on ' +
      cuePlayer.name +
      '? ' +
      (plan.binding.partial ? plan.binding.warning + ' Some selected songs may already be present. Continue despite the duplicate risk? ' : '') +
      (plan.binding.missing
        ? 'Create a ' + plan.group.target.newVisibility + ' playlist.'
        : 'Preserve all existing tracks and visibility.') +
      (selected.some(r => useAmazonOrder(r.song, policyFor(plan.group)))
        ? ' If no match qualifies, the first Amazon song will be used even if its title or artist differs.' : '') +
      (selected.some(r => r.song.searchAlternative)
        ? ' A similar song is already saved. Only a matching recording can be added for those review rows.' : '') +
      (selected.some(r => r.firstSong) ? ' Includes first-song choices shown in the review.' : '') +
      ' Selected song details may be sent to this service.'
    );
  }
  return {
    levels,
    level,
    note,
    events,
    history,
    intent,
    reconcile,
    policyFor,
    useAmazonOrder,
    choose,
    recheck,
    input,
    settings,
    run,
    inspect,
    helper,
    close,
    counts,
    label,
    normalizeLinks,
    approve,
  };
})();

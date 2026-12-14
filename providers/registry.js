'use strict';

// Pure URL adapters. Match complete HTTPS origins, never substrings of a hostname.
// Result identifiers are taken only from a link the user selects or supplies.
const cueSources = (() => {
  const code = /^[A-Za-z0-9_-]+$/;
  const number = /^\d+$/;
  const segment = q => {
    const value = q.trim();
    if (!value || value === '.' || value === '..') throw Error('Enter a searchable title or artist.');
    return encodeURIComponent(value);
  };
  const definitions = [
    {
      id: 'amazon', name: 'Amazon Music', hosts: ['music.amazon.in','music.amazon.com'],
      font: 'Arial, system-ui, sans-serif', accent: '#56d9fa', tint: '#173747',
      hint: 'Use Add to Playlist in the track menu.',
      search: (u, q, kind) => u.origin + '/search/' + segment(q) + '?type=' + (kind === 'album' ? 'album' : 'track'),
      read(u, kind) {
        const id = u.pathname.match(/^\/(albums|tracks)\/([a-z0-9]{10})\/?$/i);
        if (!id) return;
        const track = [...u.searchParams].find(([k]) => /^(trackAsin|trackId|songAsin)$/i.test(k))?.[1];
        if (kind === 'album' && id[1] === 'albums' && !track) return u.origin + '/albums/' + id[2].toUpperCase();
        if (kind === 'track' && id[1] === 'tracks') return u.origin + '/tracks/' + id[2].toUpperCase();
        if (kind === 'track' && id[1] === 'albums' && /^[a-z0-9]{10}$/i.test(track || ''))
          return u.origin + '/albums/' + id[2].toUpperCase() + '?trackAsin=' + track.toUpperCase();
      }
    },
    {
      id: 'spotify', name: 'Spotify', hosts: ['open.spotify.com'],
      font: 'system-ui, "Segoe UI", sans-serif', accent: '#7fe6ac', tint: '#193c36',
      hint: 'Open a song or paste its Share link. Use Add to playlist in Spotify to save it to your account.',
      search: (u,q,kind) => u.origin + '/search/' + segment(q) + (kind === 'album' ? '/albums' : '/tracks'),
      read(u,kind) {
        const id = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(album|track)\/([A-Za-z0-9]{22})\/?$/i);
        if (id?.[1] === kind) return u.origin + '/' + kind + '/' + id[2];
      }
    },
    {
      id: 'apple', name: 'Apple Music', hosts: ['music.apple.com'],
      font: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', accent: '#ff93ac', tint: '#4d253c',
      hint: 'Use the song menu to add it to your Apple Music playlist. A song link can include an album and a song ID.',
      search: (u,q) => u.origin + '/' + country(u) + '/search?term=' + segment(q),
      read(u,kind) {
        const path = u.pathname.match(/^\/([a-z]{2})\/(album|song)\/(?:[^/]+\/)?(\d+)\/?$/i);
        if (!path) return;
        const song = u.searchParams.get('i');
        if (kind === 'album' && path[2] === 'album' && !song) return u.origin + u.pathname;
        if (kind === 'track' && path[2] === 'song') return u.origin + u.pathname;
        if (kind === 'track' && path[2] === 'album' && number.test(song || '')) return u.origin + u.pathname + '?i=' + song;
      }
    },
    {
      id: 'youtube', name: 'YouTube Music', hosts: ['music.youtube.com'],
      font: 'Roboto, Arial, sans-serif', accent: '#ff927f', tint: '#50292b',
      hint: 'Choose a music video or song. Use Save to playlist in YouTube Music to add it to your account.',
      search: (u,q) => u.origin + '/search?q=' + segment(q),
      read(u,kind) {
        const list = u.searchParams.get('list') || '', video = u.searchParams.get('v') || '';
        if (kind === 'album' && /^\/browse\/MPRE[a-zA-Z0-9_-]+\/?$/.test(u.pathname)) return u.origin + u.pathname;
        if (kind === 'album' && u.pathname === '/playlist' && /^OLAK5uy_[\w-]+$/.test(list))
          return u.origin + '/playlist?list=' + list;
        if (kind === 'track' && u.pathname === '/watch' && code.test(video) && video.length === 11)
          return u.origin + '/watch?v=' + video;
      }
    },
    {
      id: 'jio', name: 'JioSaavn', hosts: ['www.jiosaavn.com','jiosaavn.com'],
      font: '"Segoe UI", Arial, sans-serif', accent: '#66e1d3', tint: '#183c45',
      hint: 'Use the song menu in JioSaavn to add it to a playlist, then paste the song link here.',
      search: (u,q) => u.origin + '/search/' + segment(q),
      read(u,kind) {
        const match = u.pathname.match(/^\/(?:s\/)?(song|album)\/(?:[^/]+\/){1,3}[^/]+\/?$/);
        if (match?.[1] === (kind === 'track' ? 'song' : 'album')) return u.origin + u.pathname;
      }
    }
  ];
  const byOrigin = new Map();
  for (const source of definitions) {
    source.origins = source.hosts.map(host => 'https://' + host);
    for (const origin of source.origins) {
      if (byOrigin.has(origin)) throw Error('Duplicate source: ' + origin);
      byOrigin.set(origin, source);
    }
  }
  function country(u) {
    return u.pathname.match(/^\/([a-z]{2})(?:\/|$)/i)?.[1]?.toLowerCase() ||
      globalThis.navigator?.language?.match(/-([a-z]{2})$/i)?.[1]?.toLowerCase() || 'us';
  }
  function detect(href) {
    try {
      const u = new URL(href);
      if (u.protocol === 'https:' && !u.username && !u.password) return byOrigin.get(u.origin);
    } catch { /* Unsupported tab or invalid paste. */ }
  }
  function result(href, current, kind) {
    try {
      const here = new URL(current), u = new URL(href);
      const source = detect(current);
      if (!source || source !== detect(href) || (source.id === 'amazon' && u.origin !== here.origin)) return '';
      if (!['album','track'].includes(kind)) return '';
      return source.read(u, kind) || '';
    } catch { return ''; }
  }
  return {definitions, detect, result, country};
})();

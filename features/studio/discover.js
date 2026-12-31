'use strict';
// Read-only fallbacks for pages that have no full playlist adapter.
(() => {
  if (globalThis.cueDiscover) return;
  function read(doc = document, selectors = {}) {
    const scope = doc.querySelector('main,[role=main],#main') || doc.body;
    const skip =
      'nav,aside,footer,[role=navigation],[hidden],[inert],[aria-hidden=true],[data-testid*="recommended" i],[data-testid*="queue" i],[class*="recommend" i],[class*="player-bar" i]';
    const songs = [];
    const push = (title, artists, album) => {
      if (typeof title !== 'string' || !title.trim() || songs.length >= 5000) return;
      songs.push({
        songName: title.trim().slice(0, 512),
        artistName: String(artists || '')
          .trim()
          .slice(0, 512),
        album: String(album || '')
          .trim()
          .slice(0, 512),
      });
    };
    const text = (el, selector) => el.querySelector(selector)?.textContent?.trim() || '';
    const name = text(scope, 'h1,[data-testid="playlist-title"]') || doc.title;
    if (!selectors.row)
      for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
        if (el.textContent.length > 2000000) continue;
        try {
          const data = JSON.parse(el.textContent);
          const roots = [].concat(data['@graph'] || data);
          for (const node of roots)
            if ([].concat(node['@type']).includes('MusicPlaylist')) {
              for (const item of [].concat(node.track?.itemListElement || node.track || [])) {
                const song = item.item || item;
                push(
                  song.name,
                  []
                    .concat(song.byArtist || [])
                    .map((a) => a.name || a)
                    .join(', '),
                  song.inAlbum?.name
                );
              }
              if (songs.length) return { name: node.name || name, songs, method: 'MusicPlaylist' };
            }
        } catch {
          /* A page may include unrelated JSON. */
        }
      }
    const row =
      selectors.row ||
      '[data-testid="tracklist-row"],[data-testid="track-row"],.songs-list-row,.song-row,.o-list__item,[itemtype$="/MusicRecording"],[role="row"],tr';
    const title =
      selectors.title ||
      'a[href*="/track/"],a[href*="/song/"],a[href*="?i="],.songs-list-row__song-name,.song-name,[data-testid="internal-track-link"],[data-testid="track-title"],[itemprop=name],.o-block__title';
    const artist =
      selectors.artist ||
      'a[href*="/artist/"],a[href*="/artists/"],.songs-list-row__by-line,[data-testid="artist-name"],[itemprop=byArtist],.o-block__subtitle';
    for (const el of scope.querySelectorAll(row)) {
      if (el.closest(skip) || !el.getClientRects().length) continue;
      const names = [
        ...new Set(Array.from(el.querySelectorAll(artist), (a) => a.textContent.trim()).filter(Boolean)),
      ];
      push(text(el, title), names.join(', '), text(el, 'a[href*="/album/"],[itemprop=inAlbum]'));
    }
    return { name, songs, method: 'Visible rows' };
  }
  globalThis.cueDiscover = { read };
})();

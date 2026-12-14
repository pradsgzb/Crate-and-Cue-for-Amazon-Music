'use strict';

// Only the Apple tab can query the public Apple catalog. No cookies or artwork.
const appleCatalog = (() => {
  let next = 0;
  async function lookup({query,kind}, sender) {
    if (cueSources.detect(sender.url)?.id !== 'apple' || !['album','track'].includes(kind) ||
        typeof query !== 'string' || !query.trim() || query.length > 300) throw Error('Check the Apple Music search text.');
    const wait = Math.ceil((next - Date.now())/1000);
    if (wait > 0) throw Error('Please wait ' + wait + ' seconds before another Apple lookup.');
    next = Date.now() + 3200;
    const country = cueSources.country(new URL(sender.url));
    const params = new URLSearchParams({term:query, country, media:'music', entity:kind === 'album' ? 'album' : 'song', limit:'8'});
    const result = await fetch('https://itunes.apple.com/search?' + params, {
      credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(12000), redirect:'error'
    });
    if (!result.ok) throw Error('Apple catalog unavailable. Use the player search instead.');
    const data = await result.json();
    const seen = new Set(), matches = [];
    for (const item of data.results || []) {
      const isAlbum = kind === 'album';
      const url = cueSources.result(isAlbum ? item.collectionViewUrl : item.trackViewUrl, sender.url, kind);
      const name = isAlbum ? item.collectionName : item.trackName;
      if (!url || !name || seen.has(url)) continue;
      seen.add(url);
      matches.push({url, name, artist:item.artistName || '', year:item.releaseDate?.slice(0,4) || ''});
    }
    return matches;
  }
  return {lookup};
})();

/* Read only links and metadata rendered by YouTube Music. */
(() => {
  'use strict';
  const registry = globalThis.CueProviders;
  if (registry.list().includes('youtube')) return;
  const itemSelector =
    'ytmusic-responsive-list-item-renderer,ytmusic-two-row-item-renderer,ytmusic-card-shelf-renderer,ytmusic-playlist-panel-video-renderer,ytmusic-playlist-panel-video-wrapper-renderer';
  const ignoreSelector =
    '[hidden],[inert],[aria-hidden="true"],ytmusic-search-box,ytmusic-guide-renderer,ytmusic-player-bar,ytmusic-player-page,ytmusic-popup-container,ytmusic-dialog,[role="dialog"],nav,footer';
  const headerSelector =
    'ytmusic-responsive-header-renderer,ytmusic-detail-header-renderer,ytmusic-editable-playlist-detail-header-renderer,ytmusic-immersive-header-renderer';
  const clean = (v) =>
    String(v ?? '')
      .replace(/\s+/gu, ' ')
      .trim();
  const text = (e) =>
    clean(e?.textContent) || clean(e?.getAttribute('title')) || clean(e?.getAttribute('aria-label'));
  const all = (r, s) => [...r.querySelectorAll(s)];
  const supports = (h) => h === 'music.youtube.com';
  function route(value, base) {
    try {
      if (!value) return null;
      const u = new URL(value, new URL('/', base));
      if (u.origin !== 'https://music.youtube.com' || u.username || u.password) return null;
      const origin = u.origin,
        path = u.pathname.replace(/\/$/, '');
      const v = u.searchParams.get('v'),
        list = u.searchParams.get('list');
      let m;
      if (path === '/watch' && /^[\w-]{11}$/.test(v || ''))
        return { type: 'tracks', id: v, url: origin + '/watch?v=' + v };
      if ((m = path.match(/^\/browse\/(MPRE[\w-]+)$/)))
        return { type: 'albums', id: m[1], url: origin + '/browse/' + m[1] };
      const id = path === '/playlist' ? list : path.match(/^\/browse\/VL([\w-]+)$/)?.[1];
      if (/^[\w-]+$/.test(id || ''))
        return {
          type: id.startsWith('OLAK5uy_') ? 'albums' : 'playlists',
          id,
          url: origin + '/playlist?list=' + id,
        };
      if ((m = path.match(/^\/(?:channel|browse)\/(UC[\w-]+)$/)))
        return { type: 'artists', id: m[1], url: origin + '/channel/' + m[1] };
      return null;
    } catch {
      return null;
    }
  }
  function visible(e) {
    if (!e || e.closest(ignoreSelector)) return false;
    for (let p = e; p?.nodeType === 1; p = p.parentElement) {
      const style = p.ownerDocument.defaultView.getComputedStyle(p);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }
  function scope(doc) {
    const roots = all(doc, 'ytmusic-browse-response,ytmusic-search-page,main,[role="main"]').filter(visible);
    const searching = doc.location?.pathname === '/search';
    return (
      roots.find(
        (e) =>
          e.matches(searching ? 'ytmusic-search-page' : 'ytmusic-browse-response') &&
          e.querySelector(itemSelector + ',' + headerSelector)
      ) ||
      roots.find((e) => e.querySelector(itemSelector)) ||
      doc.body
    );
  }
  function header(doc) {
    return all(doc, headerSelector).find((e) => visible(e) && e.querySelector('h1,.title,#title')) || null;
  }
  function sourceTitle(doc) {
    const h = header(doc);
    return text(h?.querySelector('h1') || h?.querySelector('yt-formatted-string.title,.title,#title'));
  }
  // Many playlist rows expose only a thumbnail, without a watch anchor.
  // Only accept the official per-video thumbnail path, never album artwork.
  function thumbnailId(row) {
    const ids = new Set();
    for (const img of row.querySelectorAll('img[src]')) {
      try {
        const u = new URL(img.getAttribute('src'));
        if (u.protocol !== 'https:' || !/^i(?:[1-4])?\.ytimg\.com$/.test(u.hostname)) continue;
        const id = u.pathname.match(/^\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
        if (id) ids.add(id);
      } catch {
        /* Non-URL placeholders */
      }
    }
    return ids.size === 1 ? [...ids][0] : '';
  }
  function watchEntry(doc, id) {
    if (route(doc.location.href, doc.location.href)?.id !== id) return null;
    const bar = doc.querySelector('ytmusic-player-bar');
    if (!bar || bar.closest('[hidden],[inert]') || !bar.getClientRects().length) return null;
    const titleNode = bar.querySelector('.title,#title');
    const title = text(titleNode);
    const info = route(titleNode?.querySelector('a[href]')?.getAttribute('href'), doc.location.href);
    const active = info?.type === 'tracks' ? info.id : thumbnailId(bar);
    if (!title || active !== id) return null;
    return {
      element: bar,
      record: {
        type: 'song',
        trackId: id,
        title,
        artists: text(bar.querySelector('.byline,.subtitle')),
        songUrl: 'https://music.youtube.com/watch?v=' + id,
      },
    };
  }
  function extract(row, base) {
    const owned = (sel) => all(row, sel).filter((el) => el.closest(itemSelector) === row);
    const titleNode = owned(
      'yt-formatted-string.title,.title-column .title,.title,#video-title,yt-formatted-string#title'
    )[0];
    const title = text(titleNode);
    if (!title) return null;
    const ls = owned('a[href]')
      .map((el) => ({ el, info: route(el.getAttribute('href'), base) }))
      .filter((x) => x.info);
    let primary =
      ls.find((x) => titleNode.contains(x.el) || x.el.contains(titleNode)) ||
      ls.find((x) => x.el.parentElement === row && clean(x.el.getAttribute('aria-label')) === title) ||
      ls.find((x) => x.el.matches('.thumbnail-link') && clean(x.el.title) === title);
    let thumbnail = false;
    if (!primary) {
      const tracks = ls.filter((x) => x.info.type === 'tracks');
      if (new Set(tracks.map((t) => t.info.id)).size === 1) primary = tracks[0];
      else {
        const explicit =
          row.getAttribute('video-id') ||
          row.getAttribute('data-video-id') ||
          owned('[video-id]')[0]?.getAttribute('video-id');
        const id =
          explicit ||
          (!tracks.length && !row.querySelector('ytmusic-responsive-list-item-renderer') && thumbnailId(row));
        thumbnail = Boolean(id && !explicit);
        if (/^[\w-]{11}$/.test(id || '')) primary = { info: route('/watch?v=' + id, base) };
      }
    }
    if (!primary || !['tracks', 'albums'].includes(primary.info.type)) return null;
    const cols = owned(
      '.secondary-flex-columns yt-formatted-string,yt-formatted-string.subtitle,.subtitle,#subtitle,.fixed-columns yt-formatted-string,.secondary-flex-columns .flex-column,.flex-column:not(.title),.duration'
    );
    const fields = [
      ...new Set(
        cols
          .filter((e) => !e.contains(titleNode))
          .map(text)
          .filter(Boolean)
      ),
    ];
    const parts = fields.flatMap((v) => v.split(/\s*[•·]\s*/)).filter(Boolean);
    const meta = parts.join(' • ');
    if (/^(?:episode|podcast)\b/i.test(meta)) return null;
    const isTrack = primary.info.type === 'tracks';
    const type = parts.find((p) => /^(song|video|album|single|ep|music video)$/i.test(p)) || '';
    const credits = ls.filter((x) => x.info.type === 'artists' && text(x.el));
    let artists = [...new Set(credits.map((x) => text(x.el)))].join('; ');
    const album = ls.find((x) => x.info.type === 'albums' && x.info.id !== primary.info.id);
    const stated = parts[0] === type ? parts[1] : parts[0];
    if (
      stated &&
      !/^(?:(?:19|20)\d\d$|\d+:|[\d.,]+[kmb]?\s+(?:plays?|views?|songs?|tracks?|likes?)|explicit$)/i.test(
        stated
      ) &&
      stated !== text(album?.el) &&
      (!artists || credits.every((c) => stated.includes(text(c.el))))
    )
      artists = stated;
    const years = [
      ...new Set(parts.filter((p) => /^(?:19|20)\d{2}$/.test(p) && p !== artists && p !== text(album?.el))),
    ];
    const year = years.length === 1 ? years[0] : '';
    const number =
      text(row.querySelector('.index,#index,yt-formatted-string.index')).match(/^\d+$/)?.[0] || '';
    const image =
      row.querySelector('ytmusic-thumbnail-renderer img[src],img[src]')?.getAttribute('src') || '';
    const result = {
      type: isTrack ? 'song' : 'album',
      releaseType: type,
      title,
      artists,
      artistUrls: [...new Set(credits.map((x) => x.info.url))].join('; '),
      imageUrl: /^https:\/\//.test(image) ? image : '',
      year,
      trackNumber: number,
      duration: parts.find((v) => /^\d{1,3}:\d{2}(?::\d{2})?$/.test(v)) || '',
      audioQuality: '',
    };
    if (isTrack) {
      Object.assign(result, {
        trackId: primary.info.id,
        songUrl: primary.info.url,
        songUrlSource: primary.el ? 'page link' : thumbnail ? 'video thumbnail' : 'row video ID',
        album: text(album?.el),
        albumId: album?.info.id || '',
        albumUrl: album?.info.url || '',
      });
      const page = route(base, base);
      if (!album && page?.type === 'albums')
        Object.assign(result, {
          albumId: page.id,
          albumUrl: page.url,
          album: sourceTitle(row.ownerDocument),
        });
    } else
      Object.assign(result, {
        albumId: primary.info.id,
        albumUrl: primary.info.url,
        trackCount: meta.match(/(\d+)\s+(?:songs|tracks)/i)?.[1] || '',
      });
    return result;
  }
  // The two-column layout contains the saved shelf and a separate
  // Suggestions shelf with fully playable rows and Save buttons.
  function memberShelf(el) {
    if (
      el.closest(
        'ytmusic-carousel-shelf-renderer,ytmusic-shelf-renderer,[data-section="recommendations"],ytmusic-playlist-filter-search-shelf'
      )
    )
      return null;
    return el.closest('ytmusic-playlist-shelf-renderer');
  }
  function playlistCount(doc) {
    const h = header(doc);
    if (!h) return null;
    const fields = all(h, '.second-subtitle,.subtitle,.metadata-line,#subtitle').filter(visible);
    for (const field of fields) {
      const value = clean(field.textContent);
      const count = value.match(/(?:^|[•·])\s*(\d{1,3}(?:,\d{3})+|\d+)\s+(?:tracks?|songs?|videos?)\b/i);
      if (count) return Number(count[1].replaceAll(',', ''));
      if (/(?:^|[•·])\s*no (?:songs?|tracks?|videos?)\b/i.test(value)) return 0;
    }
    return null;
  }
  function playlistContext(row, base) {
    const anchor = row.querySelector(
      '.title-column .title a[href],yt-formatted-string.title a[href],a.title[href]'
    );
    const href = anchor?.getAttribute('href');
    if (route(href, base)?.type !== 'tracks') return '';
    return new URL(href, new URL('/', base)).searchParams.get('list') || '';
  }
  function snapshot(doc = document, base = doc.location.href) {
    const root = scope(doc);
    const playlist =
      isPlaylist(doc) &&
      (all(root, 'ytmusic-playlist-shelf-renderer').some(visible) ||
        all(
          doc,
          'ytmusic-two-column-browse-results-renderer[is-playlist-detail-page],ytmusic-editable-playlist-detail-header-renderer'
        ).some(visible));
    return all(root, itemSelector)
      .filter((el) => visible(el) && (!playlist || memberShelf(el)))
      .map((element) => ({ element, record: extract(element, base) }))
      .filter((x) => x.record);
  }
  function isPlaylist(doc) {
    return route(doc.location.href, doc.location.href)?.type === 'playlists';
  }
  function warnings(doc) {
    return doc.querySelector(
      'ytmusic-continuation-item-renderer,ytmusic-shelf-renderer #more-button,ytmusic-carousel-shelf-renderer #next-button'
    )
      ? [
          'Additional results may be available in other search filters or sections. Open the desired filter and scan again.',
        ]
      : [];
  }
  registry.register({
    id: 'youtube',
    name: 'YouTube Music',
    supports,
    route,
    scope,
    snapshot,
    extract,
    itemSelector,
    ignoreSelector,
    header,
    sourceTitle,
    isPlaylist,
    warnings,
    visible,
    watchEntry,
    memberShelf,
    playlistCount,
    playlistContext,
    searchUrl: (q) => 'https://music.youtube.com/search?q=' + encodeURIComponent(q),
  });
})();

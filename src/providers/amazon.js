/* Crate & Cue — read-only Amazon Music page export. */
(() => {
  'use strict';
  if (globalThis.CueProviders.list().includes('amazon')) return;
  const ROW = '[data-playback-engage-region][id], [data-testid="ListItem"], [role="row"], [data-testid="TrackRow"], [data-testid="SongRow"], [data-testid="AlbumRow"]';
  const CARD = '[data-testid="CarouselItem"], [data-testid~="SearchResultsWidget_Item"], [data-testid$=",SearchResultsWidget_Item"], [data-testid="GridItem"], [data-testid="AlbumTile"], [data-testid="TrackTile"]';
  const ITEM = `${ROW}, ${CARD}`;
  const IGNORE = 'nav, footer, [role="navigation"], [hidden], [inert], [data-testid*="NowPlaying"], [data-testid*="PlayerBar"], [data-testid*="PlaybackBar"], [data-testid*="PlaybackQueue"], [data-testid*="MiniPlayer"]';
  const clean = v => String(v ?? '').replace(/\s+/gu, ' ').trim();
  const all = (r,s) => Array.from(r.querySelectorAll(s));
  const text = el => (clean(el?.textContent) || clean(el?.getAttribute('aria-label'))).replace(/^Navigate to\s+/i,'');
  const uniq = a => [...new Set(a.filter(Boolean))];
  const asin = /^[A-Z0-9]{10}$/i;
  const supported = host => /^(music\.amazon\.(in|com|co\.uk|de|fr|it|es|co\.jp|ca|com\.au|com\.br|com\.mx))$/i.test(host);
  function route(value, base) {
    if (!value) return null;
    try {
      const u = new URL(value, base);
      const b = new URL(base);
      if (u.origin !== b.origin || u.protocol !== 'https:' || !supported(u.hostname)) return null;
      const m = u.pathname.match(/^\/(albums|tracks|artists)\/([A-Z0-9]{10})(?:\/[^/?#]*)?\/?$/i);
      return m ? {type:m[1].toLowerCase(), id:m[2].toUpperCase(), url:`${u.origin}/${m[1].toLowerCase()}/${m[2].toUpperCase()}`} : null;
    } catch { return null; }
  }
  function anchors(r, type, base) {
    return all(r,'a[href]').map(el => ({el, info:route(el.getAttribute('href'),base)})).filter(x=>x.info?.type===type);
  }
  function bestLink(links) {
    return links.find(x => /PrimaryText|TrackTitle/i.test(x.el.getAttribute('data-testid') || '') && text(x.el)) ||
      links.find(x => clean(x.el.textContent)) || links.find(x=>text(x.el)) || links[0];
  }
  function visible(el) {
    if (el.closest(IGNORE) || el.closest('[aria-hidden="true"]')) return false;
    for (let p=el; p && p.nodeType===1; p=p.parentElement) {
      const s=p.ownerDocument.defaultView?.getComputedStyle(p);
      if (s && (s.display==='none' || s.visibility==='hidden' || s.visibility==='collapse')) return false;
    }
    return true; // Off-screen but mounted carousel items are valid.
  }
  function fields(el,base) {
    const artists=anchors(el,'artists',base);
    const quality=uniq(all(el,'[aria-label]').map(x=>clean(x.getAttribute('aria-label'))).filter(x=>/\baudio quality$/i.test(x)).map(x=>x.replace(/\s+audio quality$/i,''))).join('; ');
    const image=el.querySelector('img[src]');
    let imageUrl='';
    try {const u=new URL(image?.getAttribute('src')||'',base); if(image && u.protocol==='https:') imageUrl=u.href;}catch{}
    return {artists:uniq(artists.map(x=>text(x.el))).join('; '),artistUrls:uniq(artists.map(x=>x.info.url)).join('; '),audioQuality:quality,imageUrl};
  }
  function extractRow(el,base) {
    const tracks=anchors(el,'tracks',base), albums=anchors(el,'albums',base), track=bestLink(tracks), album=bestLink(albums);
    const num=all(el,'[aria-label]').map(x=>clean(x.getAttribute('aria-label'))).find(x=>/^(?:(?:Play|Pause)\s+)?Track\s+\d+$/i.test(x))?.match(/\d+/)?.[0] || '';
    const duration=all(el,'[aria-label]').map(x=>clean(x.getAttribute('aria-label'))).find(x=>/^\d{1,3}:\d{2}(?::\d{2})?$/.test(x)) || '';
    const context=el.querySelector('[data-testid*="Track_ContextMenu"][id]') || (el.matches('[data-testid="ListItem"]') && el.parentElement?.querySelectorAll('[data-testid="ListItem"]').length===1 ? el.parentElement.querySelector('[data-testid*="Track_ContextMenu"][id]') : null);
    const id=track?.info.id || (asin.test(context?.id||'') ? context.id.toUpperCase() : '');
    const typed=el.closest('[data-testid="SearchResultsWidget_Track"], [data-testid="TrackRow"], [data-testid="SongRow"], [data-testid="TrackTile"]');
    if (!(track || num || duration || id || typed)) return null;
    const metadata=fields(el,base);
    const label=clean(el.getAttribute('aria-label')||el.querySelector('[data-testid="ListItem"]')?.getAttribute('aria-label'));
    let title=text(track?.el) || text(el.querySelector('[data-testid*="TrackTitle"], [data-testid*="SongTitle"], [data-testid*="track-title"], [data-testid*="song-title"]')) || text(el.querySelector('[tabindex="-1"][aria-label]:not(button):not(a):not([aria-hidden="true"])'));
    const split=label.match(/^(.+)\s+by\s+(.+)$/i);
    if (!title && metadata.artists && label.toLowerCase().endsWith(' by '+metadata.artists.toLowerCase())) title=label.slice(0,-metadata.artists.length-4);
    if (!title && split) title=split[1];
    if (!metadata.artists && split) metadata.artists=split[2];
    if (!title || /^(play|pause|resume|more options|track\s+\d+)$/i.test(title)) return null;
    const pageAlbum=route(base,base);
    const parentAlbum=pageAlbum?.type==='albums' && (num || context) ? pageAlbum : null;
    const heading=el.ownerDocument.querySelector('[data-testid="PageHeaderMetadata_Headline"]');
    return {type:'song',title, ...metadata, trackNumber:num,duration,trackId:id,
      songUrl:track?.info.url || (id ? `${new URL(base).origin}/tracks/${id}` : ''),
      songUrlSource:track?'page link':id?'track context ID (derived)':'',
      album:text(album?.el) || (parentAlbum?text(heading):''),albumUrl:album?.info.url || parentAlbum?.url || '',albumId:album?.info.id || parentAlbum?.id || ''};
  }
  function extractAlbum(el,base) {
    const link=bestLink(anchors(el,'albums',base));
    if (!link || !text(link.el)) return null;
    const year=all(el,'[data-testid*="ReleaseYear"], [data-testid*="ReleaseDate"], [data-testid*="release-date"]').map(text).map(x=>x.match(/\b(?:19|20)\d{2}\b/)?.[0]).find(Boolean) || '';
    const count=all(el,'[data-testid*="TrackCount"]').map(text).map(x=>x.match(/\d+/)?.[0]).find(Boolean) || '';
    return {type:'album',title:text(link.el),...fields(el,base),albumId:link.info.id,albumUrl:link.info.url,year,trackCount:count};
  }
  function scope(doc) {
    const main=Array.from(doc.querySelectorAll('main, [role="main"]')).find(x=>x.querySelector(ITEM));
    return main||doc.body;
  }
  function snapshot(doc=document,base=doc.location.href) {
    const root=scope(doc); const result=[]; const used=new Set();
    if(!root) return result;
    const candidates=all(root,ITEM).filter(visible);
    // Prefer the outer item if its inner item is simply the same visual card.
    for(const el of candidates) {
      if (el.matches('[data-playback-engage-region][id]') && !el.querySelector('[data-testid="ListItem"]')) continue;
      let ancestor=el.parentElement;while(ancestor&&!used.has(ancestor))ancestor=ancestor.parentElement;if(ancestor)continue;
      // An album card may contain duration metadata; do not mistake that for a track.
      const albumWidget=el.closest('[data-testid="SearchResultsWidget_Album"]');
      const song=albumWidget?null:extractRow(el,base);
      const album=song?null:extractAlbum(el,base);
      if(song||album){result.push({record:song||album,element:el});used.add(el);}
    }
    // Fallback only for standalone primary music links, not secondary album/artist links in song rows.
    for(const a of all(root,'a[href]')) {
      if(!visible(a)||a.closest(ITEM)||!text(a)) continue;
      const info=route(a.getAttribute('href'),base);
      if (!info || !['tracks','albums'].includes(info.type)) continue;
      if(a.closest('[data-testid="PageHeaderMetadata"]')) continue;
      if(info.type==='albums' && result.some(x=>x.record.type==='song'&&x.record.albumId===info.id) && !a.matches('[data-testid="ItemMetadata_PrimaryText"]') && !a.closest('[data-testid="SearchResultsWidget_Album"]')) continue;
      const container=a.closest('[data-testid*="ItemMetadata"]') || a;
      const record=info.type==='tracks'?{type:'song',title:text(a),...fields(container,base),trackId:info.id,songUrl:info.url,songUrlSource:'page link'}:{type:'album',title:text(a),...fields(container,base),albumId:info.id,albumUrl:info.url};
      result.push({record,element:a});
    }
    return result.sort((a,b)=>a.element===b.element?0:a.element.compareDocumentPosition(b.element)&4?-1:1);
  }
  globalThis.CueProviders.register({id:'amazon',name:'Amazon Music',supports:supported,route,snapshot,scope,itemSelector:ITEM,ignoreSelector:IGNORE,
    isPlaylist(doc){const path=doc.location.pathname;return /^\/(?:playlists?|user-playlists|my\/playlists?|library\/playlists?)\/[^/]+/i.test(path)||!!doc.querySelector('[data-testid="ItemMetadata_Label_Playlist"]');},
    sourceTitle(doc){return text(doc.querySelector('[data-testid="PageHeaderMetadata_Headline"]'));},
    warnings(doc,rows){const out=[];const expected=clean(doc.querySelector('[data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"]')?.textContent).match(/([\d,]+)\s+(?:songs|tracks)/i);if(expected&&rows.filter(x=>x.type==='song').length<Number(expected[1].replace(/,/g,'')))out.push(`Page advertises ${expected[1]} songs; fewer were captured.`);if(all(doc,'button[aria-label="See More"],button[data-testid*="WidgetHeader_NextPageButton"]').some(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'))out.push('Some sections offer more results. Open See More and scan that page for additional items.');return out;}
  });
})();

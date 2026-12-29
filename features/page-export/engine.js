/* Crate & Cue — read-only Amazon Music page export. */
(() => {
  'use strict';
  if (globalThis.CuePageExport) return;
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
  function key(r,el) {
    if(r.type==='album') return 'album:'+r.albumId;
    // Numbered occurrences remain separate, even if the same track repeats.
    const section=el?.closest('[data-testid="SearchResultsWidget_Track"], [data-testid*="Disc"], [role="grid"]');
    const sectionId=section?.id || section?.getAttribute('aria-label') || '';
    return JSON.stringify(['song',r.trackNumber?sectionId:'',r.trackNumber||'',r.trackId||r.songUrl||[r.title,r.artists,r.album,r.duration].join('\u001f')]);
  }
  function merge(old,r) {const out={...old};for(const [k,v] of Object.entries(r)) if(v&&!out[k])out[k]=v;return out;}
  function add(map,items) {for(const {record,element} of items){const k=key(record,element);map.set(k,merge(map.get(k)||{},record));}}
  function referencedAlbums(rows){const map=new Map(); for(const r of rows){if(r.type==='album'){map.set(r.albumId,merge(map.get(r.albumId)||{},r));continue;}if(!r.albumId||!r.albumUrl)continue;const old=map.get(r.albumId)||{};map.set(r.albumId,merge(old,{type:'album',title:r.album,albumId:r.albumId,albumUrl:r.albumUrl,imageUrl:r.imageUrl}));}return [...map.values()];}
  function choose(rows,mode='auto') {if(mode==='referenced')return referencedAlbums(rows);if(mode==='songs')return rows.filter(r=>r.type==='song');if(mode==='albums')return rows.filter(r=>r.type==='album');return rows;}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function scan({doc=document,deep=true,signal,onProgress=()=>{},maxSteps=180,waitMs=400,stablePasses=4}={}) {
    const base=doc.location.href, map=new Map(), original=new Map(), done=new Set(), warnings=[];
    let steps=0, cancelled=false, changed=false, limited=false;
    const pageStill=()=>doc.location.href===base;
    const stop=()=>{if(signal?.aborted)cancelled=true;if(!pageStill())changed=true;return cancelled||changed;};
    const collect=()=>{if(stop())return [];const items=snapshot(doc,base);add(map,items);onProgress({songs:[...map.values()].filter(x=>x.type==='song').length,albums:[...map.values()].filter(x=>x.type==='album').length,steps});return items;};
    function axes(items){
      const result=new Map();const page=doc.scrollingElement;
      const check=el=>{if(!el||el.closest(IGNORE))return;const s=doc.defaultView.getComputedStyle(el);const list=[];if((el===page||/auto|scroll/.test(s.overflowY))&&el.clientHeight>0&&el.scrollHeight>el.clientHeight+4)list.push('y');if((el===page||/auto|scroll/.test(s.overflowX))&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+4)list.push('x');if(list.length)result.set(el,list);};
      check(page);for(const {element} of items)for(let p=element.parentElement;p;p=p.parentElement)check(p);
      for(const el of all(scope(doc),'[data-testid="Carousel"], main, [role="main"], [style*="overflow"]')){if(el.querySelector(ITEM)||el.querySelector('a[href*="/albums/"],a[href*="/tracks/"]'))check(el);}
      return result;
    }
    function save(el){if(!original.has(el))original.set(el,{top:el.scrollTop,left:el.scrollLeft,behavior:el.style.scrollBehavior});el.style.scrollBehavior='auto';}
    try {
      let items=snapshot(doc,base);const firstItems=items;
      if(deep&&!stop()){
        const initial=axes(items);let moved=false;
        for(const [el,list] of initial){if(list.includes('y') && el.scrollTop>0){save(el);el.scrollTop=0;moved=true;}}
        if(moved)await sleep(waitMs);
      }
      items=collect();
      if(stop() && !map.size)add(map,firstItems);
      if(!items.length&&!stop()&&deep){for(let i=0;i<4&&!items.length&&!stop();i++){await sleep(waitMs);items=collect();}}
      if(deep&&!stop()){
        // Vertical list first, from the beginning. Discover new nested containers after each sweep.
        while(!stop()&&steps<maxSteps){
          const candidates=axes(items);let job;
          for(const axis of ['y','x']){for(const [el,list] of candidates){if(list.includes(axis)&& ![...done].some(x=>x.el===el&&x.axis===axis)){job={el,axis};break;}}if(job)break;}
          if(!job)break;
          const {el,axis}=job;done.add(job);save(el);
          const pos=axis==='y'?'scrollTop':'scrollLeft', size=axis==='y'?'clientHeight':'clientWidth', total=axis==='y'?'scrollHeight':'scrollWidth';
          const rtl=axis==='x'&&doc.defaultView.getComputedStyle(el).direction==='rtl';const sign=rtl?-1:1;
          el[pos]=0;await sleep(waitMs);items=collect();let stable=0;
          while(!stop()&&steps<maxSteps&&el.isConnected){
            const before=map.size, extent=Math.max(0,el[total]-el[size]), target=Math.min(extent,Math.abs(el[pos])+Math.max(1,Math.floor(el[size]*.7)));
            el[pos]=sign*target;steps++;await sleep(waitMs);items=collect();
            const end=Math.abs(el[pos])>=Math.max(0,el[total]-el[size])-3;
            stable=end&&map.size===before?stable+1:0;
            if(stable>=stablePasses)break;
          }
          if(steps>=maxSteps)limited=true;
          // Keep vertical position while discovering other page sections; restore horizontal position here.
          if(!changed&&el.isConnected&&axis==='x')el[pos]=original.get(el).left;
          items=collect();
        }
      }
    } finally {if(!changed)for(const [el,old] of [...original].reverse()){if(el.isConnected){el.scrollTop=old.top;el.scrollLeft=old.left;el.style.scrollBehavior=old.behavior;}}else for(const [el,old] of original)if(el.isConnected)el.style.scrollBehavior=old.behavior;}
    const rows=[...map.values()];const expected=clean(doc.querySelector('[data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"]')?.textContent).match(/([\d,]+)\s+(?:songs|tracks)/i);
    if(expected&&!changed&&rows.filter(x=>x.type==='song').length<Number(expected[1].replace(/,/g,'')))warnings.push(`Page advertises ${expected[1]} songs; fewer were captured.`);
    if(cancelled)warnings.push('Scan stopped. Results may be partial.');if(changed)warnings.push('Page changed during scan. Only records from the original page are retained.');if(limited)warnings.push('Scroll limit reached. Results may be partial.');
    if(all(doc,'button[aria-label="See More"], button[data-testid*="WidgetHeader_NextPageButton"]').some(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'))warnings.push('Some sections offer more results. Open See More and scan that page for additional items.');
    if(!deep)warnings.push('Current loaded items only; lazy-loaded items were not requested.');
    if(!rows.length)warnings.push('No supported song or album entries detected. Open a music list and scan again.');
    return {rows,warnings,sourceUrl:base,sourceTitle:text(doc.querySelector('[data-testid="PageHeaderMetadata_Headline"]'))||doc.title||'Amazon Music',steps};
  }
  const columns={type:'Type',title:'Title',artists:'Artist / credit',trackNumber:'Track number',album:'Album',duration:'Duration',audioQuality:'Audio quality',songUrl:'Song URL',songUrlSource:'Song URL source',albumUrl:'Album URL',trackId:'Track ID',albumId:'Album ID',artistUrls:'Artist URLs',imageUrl:'Cover image URL',year:'Release year',trackCount:'Track count'};
  function csv(rows,keys){const quote=v=>{let s=String(v??'');if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return '\uFEFF'+[keys.map(k=>quote(columns[k])).join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\r\n');}
  function urls(rows){return uniq(rows.map(r=>r.type==='album'?r.albumUrl:r.songUrl)).join('\n');}
  function escape(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function html(rows,keys,title){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(title)}</title><style>body{font:15px system-ui;background:#f4f6f8;color:#172236;margin:0;padding:32px}main{max-width:1400px;margin:auto}h1{font-size:28px;margin:8px 0}p{color:#536277}.table{overflow:auto;background:white;border:1px solid #d9e0e8;border-radius:12px}table{border-collapse:collapse;width:100%}th,td{padding:12px 16px;text-align:left;border-bottom:1px solid #e6ebf0;vertical-align:top;overflow-wrap:anywhere}th{background:#eaf0f4;white-space:nowrap}a{color:#08666a}small{letter-spacing:.1em;color:#08666a}tr:nth-child(even){background:#f8fafc}</style><main><small>CRATE &amp; CUE / PAGE EXPORT</small><h1>${escape(title)}</h1><p>${rows.length} records · ${escape(new Date().toLocaleDateString())} · Local music catalog</p><div class="table"><table><thead><tr>${keys.map(k=>`<th scope="col">${escape(columns[k])}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${keys.map(k=>{const v=r[k]||'';return `<td>${/^(songUrl|albumUrl)$/.test(k)&&/^https:\/\/music\.amazon\./i.test(v)?`<a href="${escape(v)}" target="_blank" rel="noopener noreferrer">Open ${k==='songUrl'?'song':'album'}</a>`:escape(v)}</td>`;}).join('')}</tr>`).join('')}</tbody></table></div></main></html>`;}
  globalThis.CuePageExport=Object.freeze({supported,route,snapshot,scan,choose,referencedAlbums,columns,csv,urls,html});
})();

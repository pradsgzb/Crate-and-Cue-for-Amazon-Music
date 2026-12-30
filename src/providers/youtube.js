/* YouTube Music DOM adapter. No private API, network interception or credential access. */
(() => {
  'use strict';
  const registry=globalThis.CueProviders;
  if(registry.list().includes('youtube'))return;
  const itemSelector='ytmusic-responsive-list-item-renderer,ytmusic-two-row-item-renderer,ytmusic-card-shelf-renderer,ytmusic-playlist-panel-video-renderer,ytmusic-playlist-panel-video-wrapper-renderer';
  const ignoreSelector='[hidden],[inert],ytmusic-search-box,ytmusic-guide-renderer,ytmusic-player-bar,ytmusic-player-page,ytmusic-popup-container,ytmusic-dialog,[role="dialog"],nav,footer';
  const clean=v=>String(v??'').replace(/\s+/gu,' ').trim();
  const text=e=>clean(e?.textContent)||clean(e?.getAttribute('title'))||clean(e?.getAttribute('aria-label'));
  const all=(r,s)=>[...r.querySelectorAll(s)];
  const supports=h=>h==='music.youtube.com';
  function route(value,base){try{if(!value)return null;const u=new URL(value,new URL('/',base));if(u.protocol!=='https:'||u.username||u.password||!supports(u.hostname))return null;const origin=u.origin;const v=u.searchParams.get('v'),list=u.searchParams.get('list');let m;
    if(u.pathname==='/watch'&&/^[\w-]{11}$/.test(v||''))return {type:'tracks',id:v,url:`${origin}/watch?v=${v}`};
    if((m=u.pathname.match(/^\/browse\/(MPRE[\w-]+)$/)))return {type:'albums',id:m[1],url:`${origin}/browse/${m[1]}`};
    if(u.pathname==='/playlist'&&/^[\w-]+$/.test(list||''))return {type:list.startsWith('OLAK5uy_')?'albums':'playlists',id:list,url:`${origin}/playlist?list=${list}`};
    if((m=u.pathname.match(/^\/(?:channel|browse)\/(UC[\w-]+)$/)))return {type:'artists',id:m[1],url:`${origin}/channel/${m[1]}`};
    return null;}catch{return null;}}
  function visible(e){if(!e||e.closest(ignoreSelector))return false;for(let p=e;p?.nodeType===1;p=p.parentElement){const s=p.ownerDocument.defaultView.getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||p.getAttribute('aria-hidden')==='true')return false;}return true;}
  function scope(doc){return all(doc,'ytmusic-browse-response[page-type],ytmusic-search-page,main,[role="main"]').find(e=>visible(e)&&e.querySelector(itemSelector))||doc.body;}
  function links(row,base){return all(row,'a[href]').map(el=>({el,info:route(el.getAttribute('href'),base)})).filter(x=>x.info);}
  function extract(row,base){
    const titleNode=row.querySelector('yt-formatted-string.title,.title-column .title, .title, #video-title');if(!titleNode)return null;
    const title=text(titleNode);if(!title)return null;
    const ls=links(row,base);const primary=ls.find(x=>titleNode.contains(x.el))||ls.find(x=>x.el.parentElement===row&&clean(x.el.getAttribute('aria-label'))===title)||ls.find(x=>x.el.matches('.thumbnail-link')&&clean(x.el.title)===title);
    if(!primary||!['tracks','albums'].includes(primary.info.type))return null;
    const meta=all(row,'.secondary-flex-columns yt-formatted-string,yt-formatted-string.subtitle,.subtitle,#subtitle,.fixed-columns yt-formatted-string').map(text).filter(Boolean).join(' • ');
    if(/^(?:episode|podcast)\b/i.test(meta))return null;
    const credits=ls.filter(x=>x.info.type==='artists'&&x!==primary&&text(x.el));let artists=[...new Set(credits.map(x=>text(x.el)))].join('; ');const subtitle=all(row,'.secondary-flex-columns yt-formatted-string,yt-formatted-string.subtitle,.subtitle').map(text).find(t=>/^(?:Song|Video|Album|Single|EP)\s*•/i.test(t));const stated=subtitle?.split('•')[1]?.trim();if(stated&&!/^(?:\d|[\d.]+[kmb]\s)/i.test(stated))artists=stated;
    const album=ls.find(x=>x.info.type==='albums'&&x.info.id!==primary.info.id);
    const page=route(base,base), isTrack=primary.info.type==='tracks';
    const year=!isTrack?meta.match(/(?:^|[•\s])((?:19|20)\d{2})(?=\s*(?:•|$))/)?.[1]||'':'';
    const number=text(row.querySelector('.index,#index,yt-formatted-string.index')).match(/^\d+$/)?.[0]||'';
    const image=row.querySelector('ytmusic-thumbnail-renderer img[src],img[src]')?.getAttribute('src')||'';
    const result={type:isTrack?'song':'album',releaseType:!isTrack?(meta.match(/^(Album|Single|EP)\b/i)?.[1]||''):'',title,artists,artistUrls:[...new Set(credits.map(x=>x.info.url))].join('; '),imageUrl:/^https:\/\//.test(image)?image:'',year,trackNumber:number,duration:meta.match(/(?:^|\s|•)(\d{1,3}:\d{2}(?::\d{2})?)(?=\s|•|$)/)?.[1]||'',audioQuality:''};
    if(isTrack){Object.assign(result,{trackId:primary.info.id,songUrl:primary.info.url,songUrlSource:'page link',album:text(album?.el),albumId:album?.info.id||'',albumUrl:album?.info.url||''});if(!album&&page?.type==='albums'){result.albumId=page.id;result.albumUrl=page.url;result.album=sourceTitle(row.ownerDocument);}}
    else Object.assign(result,{albumId:primary.info.id,albumUrl:primary.info.url,trackCount:meta.match(/(\d+)\s+(?:songs|tracks)/i)?.[1]||''});
    return result;
  }
  function snapshot(doc=document,base=doc.location.href){const root=scope(doc);return all(root,itemSelector).filter(visible).map(element=>({element,record:extract(element,base)})).filter(x=>x.record);}
  function sourceTitle(doc){return text(doc.querySelector('ytmusic-responsive-header-renderer .title,ytmusic-detail-header-renderer .title,ytmusic-editable-playlist-detail-header-renderer .title'));}
  function isPlaylist(doc){const u=new URL(doc.location.href);return u.pathname==='/playlist'&&!String(u.searchParams.get('list')).startsWith('OLAK5uy_')||u.pathname.startsWith('/browse/VL');}
  function warnings(doc){const out=[];if(doc.querySelector('ytmusic-continuation-item-renderer,ytmusic-shelf-renderer #more-button,ytmusic-carousel-shelf-renderer #next-button'))out.push('Additional results may be available in other search filters or sections. Open the desired filter and scan again.');return out;}
  registry.register({id:'youtube',name:'YouTube Music',supports,route,scope,snapshot,extract,itemSelector,ignoreSelector,sourceTitle,isPlaylist,warnings,searchUrl:q=>`https://music.youtube.com/search?q=${encodeURIComponent(q)}`});
})();

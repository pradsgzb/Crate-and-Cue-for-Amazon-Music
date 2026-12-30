/* Shared read-only scanning and export engine. */
(() => {
  'use strict';
  if(globalThis.CuePageExport)return;
  const providerFor = base => {try{return globalThis.CueProviders.get(new URL(base).hostname);}catch{return null;}};
  const supported = host => !!globalThis.CueProviders.get(host);
  const route = (value,base) => providerFor(base)?.route(value,base)||null;
  const snapshot = (doc=document,base=doc.location.href) => providerFor(base)?.snapshot(doc,base)||[];
  const all=(root,selector)=>Array.from(root.querySelectorAll(selector));
  const uniq=values=>[...new Set(values.filter(Boolean))];
  const safeMusicUrl=value=>{try{return new URL(value).protocol==='https:'&&!!providerFor(value);}catch{return false;}};
  function key(r,el) {
    if(r.type==='album') return 'album:'+r.albumId;
    // Numbered occurrences remain separate, even if the same track repeats.
    const section=el?.closest('[data-testid="SearchResultsWidget_Track"], [data-testid*="Disc"], [role="grid"], ytmusic-playlist-shelf-renderer');
    const sectionId=section?.id || section?.getAttribute('aria-label') || '';
    return JSON.stringify(['song',r.trackNumber?sectionId:'',r.trackNumber||'',r.trackId||r.songUrl||[r.title,r.artists,r.album,r.duration].join('\u001f')]);
  }
  function merge(old,r) {const out={...old};for(const [k,v] of Object.entries(r)) if(v&&!out[k])out[k]=v;return out;}
  function add(map,items) {for(const {record,element} of items){const k=key(record,element);map.set(k,merge(map.get(k)||{},record));}}
  function referencedAlbums(rows){const map=new Map(); for(const r of rows){if(r.type==='album'){map.set(r.albumId,merge(map.get(r.albumId)||{},r));continue;}if(!r.albumId||!r.albumUrl)continue;const old=map.get(r.albumId)||{};map.set(r.albumId,merge(old,{type:'album',title:r.album,albumId:r.albumId,albumUrl:r.albumUrl,imageUrl:r.imageUrl}));}return [...map.values()];}
  function choose(rows,mode='auto') {if(mode==='referenced')return referencedAlbums(rows);if(mode==='songs')return rows.filter(r=>r.type==='song');if(mode==='albums')return rows.filter(r=>r.type==='album');return rows;}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function scan({doc=document,deep=true,signal,onProgress=()=>{},maxSteps=180,waitMs=400,stablePasses=4,include=()=>true}={}) {
    const base=doc.location.href, provider=providerFor(base);if(!provider)throw Error('Unsupported music provider');const ITEM=provider.itemSelector,IGNORE=provider.ignoreSelector;const map=new Map(), original=new Map(), done=new Set(), warnings=[];
    let steps=0, cancelled=false, changed=false, limited=false;
    const pageStill=()=>doc.location.href===base;
    const stop=()=>{if(signal?.aborted)cancelled=true;if(!pageStill())changed=true;return cancelled||changed;};
    const collect=()=>{if(stop())return [];const items=snapshot(doc,base).filter(include);add(map,items);onProgress({songs:[...map.values()].filter(x=>x.type==='song').length,albums:[...map.values()].filter(x=>x.type==='album').length,steps});return items;};
    function axes(items){
      const result=new Map();const page=doc.scrollingElement;
      const check=el=>{if(!el||el.closest(IGNORE))return;const s=doc.defaultView.getComputedStyle(el);const list=[];if((el===page||/auto|scroll/.test(s.overflowY))&&el.clientHeight>0&&el.scrollHeight>el.clientHeight+4)list.push('y');if((el===page||/auto|scroll/.test(s.overflowX))&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+4)list.push('x');if(list.length)result.set(el,list);};
      check(page);for(const {element} of items)for(let p=element.parentElement;p;p=p.parentElement)check(p);
      for(const el of all(provider.scope(doc),'[data-testid="Carousel"], ytmusic-carousel-shelf-renderer, #items, #contents, main, [role="main"], [style*="overflow"]')){if(el.querySelector(ITEM)||el.querySelector('a[href]'))check(el);}
      return result;
    }
    function save(el){if(!original.has(el))original.set(el,{top:el.scrollTop,left:el.scrollLeft,behavior:el.style.scrollBehavior});el.style.scrollBehavior='auto';}
    try {
      let items=snapshot(doc,base).filter(include);const firstItems=items;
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
    const rows=[...map.values()];if(!changed)warnings.push(...(provider.warnings?.(doc,rows)||[]));
    if(cancelled)warnings.push('Scan stopped. Results may be partial.');if(changed)warnings.push('Page changed during scan. Only records from the original page are retained.');if(limited)warnings.push('Scroll limit reached. Results may be partial.');
    if(!deep)warnings.push('Current loaded items only; lazy-loaded items were not requested.');
    if(!rows.length)warnings.push('No supported song or album entries detected. Open a music list and scan again.');
    return {rows,warnings,limited,changed,cancelled,sourceUrl:base,sourceTitle:provider.sourceTitle?.(doc)||doc.title||provider.name,steps};
  }
  const columns={type:'Type',releaseType:'Release type',title:'Title',artists:'Artist / credit',trackNumber:'Track number',album:'Album',duration:'Duration',audioQuality:'Audio quality',songUrl:'Song URL',songUrlSource:'Song URL source',albumUrl:'Album URL',trackId:'Track ID',albumId:'Album ID',artistUrls:'Artist URLs',imageUrl:'Cover image URL',year:'Release year',trackCount:'Track count'};
  function csv(rows,keys){const quote=v=>{let s=String(v??'');if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return '\uFEFF'+[keys.map(k=>quote(columns[k])).join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\r\n');}
  function urls(rows){return uniq(rows.map(r=>r.type==='album'?r.albumUrl:r.songUrl)).join('\n');}
  function escape(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function html(rows,keys,title){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(title)}</title><style>body{font:15px system-ui;background:#f4f6f8;color:#172236;margin:0;padding:32px}main{max-width:1400px;margin:auto}h1{font-size:28px;margin:8px 0}p{color:#536277}.table{overflow:auto;background:white;border:1px solid #d9e0e8;border-radius:12px}table{border-collapse:collapse;width:100%}th,td{padding:12px 16px;text-align:left;border-bottom:1px solid #e6ebf0;vertical-align:top;overflow-wrap:anywhere}th{background:#eaf0f4;white-space:nowrap}a{color:#08666a}small{letter-spacing:.1em;color:#08666a}tr:nth-child(even){background:#f8fafc}</style><main><small>CRATE &amp; CUE / PAGE EXPORT</small><h1>${escape(title)}</h1><p>${rows.length} records · ${escape(new Date().toLocaleDateString())} · Local music catalog</p><div class="table"><table><thead><tr>${keys.map(k=>`<th scope="col">${escape(columns[k])}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${keys.map(k=>{const v=r[k]||'';return `<td>${/^(songUrl|albumUrl)$/.test(k)&&safeMusicUrl(v)?`<a href="${escape(v)}" target="_blank" rel="noopener noreferrer">Open ${k==='songUrl'?'song':'album'}</a>`:escape(v)}</td>`;}).join('')}</tr>`).join('')}</tbody></table></div></main></html>`;}
  globalThis.CuePageExport=Object.freeze({supported,route,snapshot,scan,choose,referencedAlbums,columns,csv,urls,html});
})();

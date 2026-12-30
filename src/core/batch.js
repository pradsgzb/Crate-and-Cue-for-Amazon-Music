/* Shared batch domain: exact normalized matching, explicit review and per-tab checkpoint. */
(() => {
  'use strict';
  const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
  const albumTitle=s=>norm(String(s??'').replace(/\s*[([]\s*(?:(?:\d{4}\s+)?(?:remaster(?:ed)?|remix|mix|deluxe(?: edition)?|super deluxe(?: edition)?|(?:\d+(?:st|nd|rd|th)\s+)?anniversary(?: edition)?)(?:\s+\d{4})?)\s*[)\]]\s*$/i,''));
  const equivalent=(a,b,type)=>{if(type!=='album')return norm(a)===norm(b);a=albumTitle(a);b=albumTitle(b);return a===b||(['the beatles the white album','the beatles white album'].includes(a)&&['the beatles','the white album','white album','the beatles the white album','the beatles white album'].includes(b));};
  const trim=s=>String(s??'').trim();
  function parse(line){
    // Quoted fields allow commas inside titles and credits. Unquoted input uses
    // title, artist, year; preserve parentheses unless a terminal year is explicit.
    const raw=trim(line);const fields=[];let field='',quoted=false;
    for(let i=0;i<raw.length;i++){const c=raw[i];if(c==='"'&&(quoted||!field.trim())){if(quoted&&raw[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&/[,|;\t]/.test(c)){fields.push(trim(field));field='';}else field+=c;}
    if(quoted)throw Error('Unclosed quoted field: '+raw);fields.push(trim(field));
    let year='';if(fields.length>1&&/^(?:19|20)\d{2}$/.test(fields.at(-1)))year=fields.pop();
    let title=fields.shift();const suffix=title.match(/\s*\(((?:19|20)\d{2})\)\s*$/);
    if(suffix&&!year){year=suffix[1];title=title.slice(0,suffix.index).trim();}
    if(!title)throw Error('A music title or URL is required.');
    return {query:raw,title,artist:fields.join(', '),year,status:'pending',urls:[]};
  }
  function matching(row,records,type){const candidates=records.filter(r=>r.type===type&&equivalent(row.title,r.title,type)&&(type!=='album'||!/^single$/i.test(r.releaseType||''))&&(!row.artist||(' '+norm(r.artists)+' ').includes(' '+norm(row.artist)+' ')));return {verified:candidates.filter(r=>!row.year||r.year===row.year),review:candidates.filter(r=>row.year&&r.year!==row.year)};}
  function searches(row){return [...new Set([row.query,[row.title,row.artist,row.year].filter(Boolean).join(' '),[row.title,row.artist].filter(Boolean).join(' '),row.title].filter(Boolean))];}
  function newRun(input,kind){
    if(!['album','song'].includes(kind))throw Error('Unknown workflow.');
    const source=trim(input).replace(/^```(?:json|csv|tsv|markdown|text)?\s*\n/i,'').replace(/\n```$/,'');
    let rows;
    const fromFields=(title,artist,year)=>{
      if(typeof title!=='string'||!trim(title))throw Error('Each entry needs a title.');
      year=trim(year);if(year&&!/^(?:19|20)\d{2}$/.test(year))throw Error('Release year must be four digits.');
      title=trim(title);artist=trim(artist);
      return {query:[title,artist,year].filter(Boolean).join(', '),title,artist,year,status:'pending',urls:[]};
    };
    if(/^(?:\[\s*(?:\{|"|\])|\{)/.test(source)){
      let data;try{data=JSON.parse(source);}catch{throw Error('Invalid JSON list.');}
      if(kind==='album'){
        if(!Array.isArray(data))throw Error('Use a JSON array of album objects.');
        rows=data.map(x=>typeof x==='string'?parse(x):fromFields(x?.['Album Name']??x?.title,x?.['Album Artist']??x?.Artist??x?.artist,x?.Year??x?.year));
      }else{
        const songs=Array.isArray(data)?data:data?.songs;
        if(!Array.isArray(songs))throw Error('Use an array of songs or an object with a songs array.');
        rows=songs.map(x=>typeof x==='string'?parse(x):fromFields(x?.songName??x?.title,x?.artistName??x?.artist,x?.year));
      }
    }else if(kind==='song'&&typeof playlistInput!=='undefined'&&/^(?:\|?\s*)?(?:song(?: name| title)?|title|track)\s*[,|;\t]/i.test(source)){
      const parsed=playlistInput.parse(playlistInput.inspect(source));
      rows=parsed.input.songs.map(x=>fromFields(x.songName,x.artistName,x.year));
    }else rows=source.split(/\r?\n/).map(trim).filter(Boolean).map(parse);
    if(kind==='album'){
      const seen=new Set();rows=rows.filter(r=>{const k=/^https:\/\//i.test(r.title)?r.title:JSON.stringify([norm(r.title),norm(r.artist),r.year]);if(seen.has(k))return false;seen.add(k);return true;});
    }
    return {version:1,kind,index:0,input,rows};
  }
  const key=kind=>'provider.batch.v2.'+kind;
  async function load(kind){
    if(!['album','song'].includes(kind))return null;
    const raw=cueSession.getItem(key(kind));
    if(!raw)return null;
    const run=JSON.parse(raw);
    return run.version===1&&run.kind===kind&&Array.isArray(run.rows)&&Number.isInteger(run.index)&&run.index>=0&&run.index<=run.rows.length?run:null;
  }
  async function save(run){cueSession.setItem(key(run.kind),JSON.stringify(run));await cueStorage.flush();}
  globalThis.CueBatch=Object.freeze({parse,matching,searches,newRun,load,save});
})();

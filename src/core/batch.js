/* Shared batch domain: exact normalized matching, explicit review and per-tab checkpoint. */
(() => {
  'use strict';
  const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
  const albumTitle=s=>norm(String(s??'').replace(/\s*[([]\s*(?:(?:\d{4}\s+)?(?:remaster(?:ed)?|remix|mix|deluxe(?: edition)?|super deluxe(?: edition)?|(?:\d+(?:st|nd|rd|th)\s+)?anniversary(?: edition)?)(?:\s+\d{4})?)\s*[)\]]\s*$/i,''));
  const equivalent=(a,b,type)=>{if(type!=='album')return norm(a)===norm(b);a=albumTitle(a);b=albumTitle(b);return a===b||(['the beatles the white album','the beatles white album'].includes(a)&&['the beatles','the white album','white album','the beatles the white album','the beatles white album'].includes(b));};
  const trim=s=>String(s??'').trim();
  function parse(line){const parts=line.split(/\s*[,|;]\s*/);let year='';if(/^(?:19|20)\d{2}$/.test(parts.at(-1))&&parts.length>1)year=parts.pop();const title=trim(parts.shift());return {query:line,title,artist:parts.join(', '),year,status:'pending',urls:[]};}
  function matching(row,records,type){const candidates=records.filter(r=>r.type===type&&equivalent(row.title,r.title,type)&&(type!=='album'||!/^single$/i.test(r.releaseType||''))&&(!row.artist||(' '+norm(r.artists)+' ').includes(' '+norm(row.artist)+' ')));return {verified:candidates.filter(r=>!row.year||r.year===row.year),review:candidates.filter(r=>row.year&&r.year!==row.year)};}
  function searches(row){return [...new Set([row.query,[row.title,row.artist,row.year].filter(Boolean).join(' '),[row.title,row.artist].filter(Boolean).join(' '),row.title].filter(Boolean))];}
  function newRun(input,kind){return {version:1,kind,index:0,rows:input.split(/\r?\n/).map(trim).filter(Boolean).map(parse)};}
  function key(){let id=sessionStorage.getItem('cue.batch.tab');if(!id){id=crypto.randomUUID();sessionStorage.setItem('cue.batch.tab',id);}return `cue.batch.v1.${location.origin}.${id}`;}
  async function load(){const k=key();return (await chrome.storage.local.get(k))[k]||null;}
  async function save(run){await chrome.storage.local.set({[key()]:run});}
  globalThis.CueBatch=Object.freeze({parse,matching,searches,newRun,load,save});
})();

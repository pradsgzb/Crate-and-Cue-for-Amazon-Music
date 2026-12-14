'use strict';

const cueQueue = (() => {
  function create(text, kind, here, name = '') {
    let labels;
    if (kind === 'track' && playlistInput.inspect(text).json) {
      const {input} = playlistInput.parse(playlistInput.inspect(text));
      name = input.albumName;
      labels = input.songs.map((song,i) => playlistInput.label(playlistInput.songFields(song,i)));
    } else {
      const parsed = parseAlbumList(text);
      if (parsed.errors.length) throw Error(parsed.errors[0]);
      labels = parsed.rows.map(r => r.query);
    }
    const rows = [], seen = new Set();
    for (const label of labels) {
      const url = cueSources.result(label, here, kind);
      if (!url && /^(?:[a-z]+:\/\/|javascript:|data:)/i.test(label))
        throw Error('Use a full ' + kind + ' link from this player, or enter the title as text.');
      const key = url || albumRecords.key({query:label});
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({label:url || label, url, skipped:false});
    }
    if (!rows.length) throw Error('Enter one or more searches.');
    return {kind, name:name.trim(), rows, index:Math.max(0,rows.findIndex(row => !row.url))};
  }
  function assign(queue, href, here) {
    const url = cueSources.result(href,here,queue.kind);
    if (!url) throw Error('Open a specific ' + queue.kind + ' on this player or paste its full share link.');
    if (queue.rows.some((r,i) => i !== queue.index && r.url === url))
      throw Error('This link is already saved in another row.');
    Object.assign(queue.rows[queue.index], {url, skipped:false});
    advance(queue);
  }
  function advance(queue) {
    const {rows, index} = queue;
    for (let n=1; n<=rows.length; n++) {
      const next = (index+n) % rows.length;
      if (!rows[next].url && !rows[next].skipped) {queue.index=next; return;}
    }
  }
  function csv(queue) {
    const quote = value => {
      const s = String(value);
      return '"' + (/^[\s\u0000-\u001f]*[=@+\-]/.test(s) ? "'" : '') + s.replace(/"/g,'""') + '"';
    };
    return [['Search','URL','Status'], ...queue.rows.map(r => [r.label,r.url,r.url ? 'Saved' : r.skipped ? 'Skipped' : 'Pending'])]
      .map(row => row.map(quote).join(',')).join('\r\n');
  }
  function playlist(queue, here) {
    const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const name = esc(queue.name || (queue.kind === 'track' ? 'My playlist' : 'My albums'));
    const items = queue.rows.map(r => {
      const url = cueSources.result(r.url, here, queue.kind);
      return url ? '<li><a target="_blank" rel="noreferrer noopener" href="' + esc(url) + '">' + esc(r.label) + '</a></li>' : '';
    }).join('\n');
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + name + '</title><style>body{margin:8vh auto;padding:0 24px;max-width:680px;background:#0c1725;color:#f5faff;font:16px/1.6 system-ui}' +
      'b{color:#8fe0ed}a{color:inherit;display:block;padding:12px;text-underline-offset:5px;overflow-wrap:anywhere}li{border-bottom:1px solid #344552}</style>' +
      '<b>Crate &amp; Cue · ' + cueSources.detect(here).name + '</b><h1>' + name + '</h1><ol>' + items + '</ol></html>';
  }
  return {create, assign, advance, csv, playlist};
})();

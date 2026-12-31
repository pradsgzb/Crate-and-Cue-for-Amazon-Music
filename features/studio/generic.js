'use strict';
(() => {
  if (globalThis.cueReaderHost?.isConnected) {
    globalThis.cueReaderHost.remove();
    return;
  }
  const host = document.createElement('aside');
  globalThis.cueReaderHost = host;
  host.style.cssText =
    'all:initial;position:fixed;right:14px;top:14px;z-index:2147483647;width:min(380px,94vw)';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>*{box-sizing:border-box}section{border-radius:14px;padding:18px;box-shadow:0 8px 50px #0008;color:#eef6ff;background:#132334;font:14px/1.5 system-ui;max-height:88vh;overflow:auto}input,button{display:block;border:1px solid #557183;border-radius:6px;font:inherit;padding:6px;background:#21364a;color:inherit}button,summary{cursor:pointer;margin:6px 0}input{width:100%}#close{float:right}#save{background:#95ebda;color:#10232d}ol{padding-left:24px;overflow-wrap:anywhere}</style>
 <section><button id="close" aria-label="Close">×</button><strong>Crate &amp; Cue</strong><p>Read visible tracks from this page. Review the list before opening the JSON file in Studio on a supported player.</p>
 <details><summary>Custom CSS selectors</summary><label>Track row<input id="row"></label><label>Title within row<input id="title"></label><label>Artist within row<input id="artist"></label></details>
 <button id="read">Scan this page</button><p id="status" role="status"></p><button id="save" disabled>Export playlist JSON</button><ol></ol></section>`;
  document.documentElement.append(host);
  const $ = (id) => root.getElementById(id);
  $('close').onclick = () => host.remove();
  let snapshot;
  $('read').onclick = () => {
    $('save').disabled = true;
    const list = root.querySelector('ol');
    list.replaceChildren();
    try {
      const rules = Object.fromEntries(['row', 'title', 'artist'].map((k) => [k, $(k).value.trim()]));
      for (const v of Object.values(rules))
        if (v.length > 140 || /[{};@]|:has\(/i.test(v)) throw Error('Use a simple selector for each field.');
      snapshot = cueDiscover.read(document, rules);
      for (const s of snapshot.songs) {
        const li = document.createElement('li');
        li.textContent = [s.songName, s.artistName].filter(Boolean).join(' · ');
        list.append(li);
      }
      $('status').textContent =
        snapshot.method + ' · ' + snapshot.songs.length + ' tracks. Coverage may be partial.';
      $('save').disabled = !snapshot.songs.length;
    } catch (e) {
      $('status').textContent = e.message;
    }
  };
  $('save').onclick = () => {
    const a = document.createElement('a');
    a.download = 'Crate-and-Cue-Playlist.json';
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ name: snapshot.name, songs: snapshot.songs }, null, 2)], {
        type: 'application/json',
      })
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  $('read').click();
})();

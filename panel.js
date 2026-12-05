'use strict';

// Only the extension's isolated content scripts share these helpers and views.
async function copyMusicText(area, message) {
  if (!area.value) return;
  try {
    await navigator.clipboard.writeText(area.value);
    message('Copied.');
  } catch {
    area.focus(); area.select();
    message(document.execCommand('copy') ? 'Copied.' : 'Text selected. Press Ctrl+C or ⌘C to copy.');
  }
}

function createMusicPanel(features) {
  const pref = 'amazonMusic.albumCollector.panel4.';
  const host = document.createElement('aside');
  const shadow = host.attachShadow({mode: 'open'});
  host.id = 'amazon-album-collector-panel';
  host.style.cssText = 'all:initial;position:fixed;top:8px;right:8px;bottom:8px;max-width:calc(100vw - 16px);z-index:2147483647;color-scheme:dark';
  shadow.innerHTML = `
    <style>
      *{box-sizing:border-box}
      :host{font:14px/1.45 system-ui,sans-serif;color:#f7faff}
      section{height:100%;position:relative;display:flex;flex-direction:column;background:#111e2b;color:#f7faff;border:1px solid #485d70;border-radius:14px;box-shadow:0 8px 32px #0007;overflow:hidden;font:14px/1.45 system-ui,sans-serif}
      header{padding:14px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #34485b}
      h1{font-size:18px;line-height:1.25;margin:0} small{color:#acc6d9}
      main{overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:9px}
      label{font-weight:650} .hint{color:#bacbd8;font-size:12px;margin:0}
      textarea{resize:vertical;min-height:65px;width:100%;border:1px solid #486075;border-radius:7px;padding:8px 10px;background:#0a141e;color:#f5f8fb;font:13px/1.45 ui-monospace,monospace}
      #logs{min-height:105px} #urls{min-height:62px}
      textarea::placeholder{color:#92a5b3}
      button{border:1px solid #50697d;border-radius:7px;font:600 13px system-ui;background:#1b3042;color:#f4f9ff;padding:7px 12px;cursor:pointer}
      button:disabled{opacity:.48;cursor:default} button:hover:enabled{background:#294459}
      button:focus-visible,textarea:focus-visible,#rail:focus-visible{outline:2px solid #8cdcf0;outline-offset:1px}
      .primary{background:#9cdef0;color:#10212a;border-color:#9cdef0}
      #hide{padding:4px 9px} .row{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
      .labelrow{margin-top:6px;display:flex;align-items:center;justify-content:space-between;gap:8px}
      .labelrow button{padding:4px 8px}
      .status{color:#bfe6ee} .message:empty{display:none} .message{color:#ffe0a1;white-space:pre-wrap}
      #rail{position:absolute;left:0;top:0;bottom:0;width:9px;cursor:ew-resize;touch-action:none;z-index:1;border-radius:10px}
      #rail:hover,#rail:focus-visible{background:#94dcef44}
    
      a{color:#9cdef0}
      [hidden]{display:none!important}
      nav{display:flex;gap:5px;padding:7px 12px;border-bottom:1px solid #34485b}
      [role=tab]{flex:1;background:transparent;border-color:transparent}
      [role=tab][aria-selected=true]{background:#253d50;color:#bdeefa;border-color:#537184}
      [role=tabpanel]{display:flex;flex-direction:column;gap:9px}
    </style>
    <section role="region" aria-labelledby="extension-name">
      <div id="rail" role="separator" aria-label="Resize tools panel" aria-orientation="vertical" tabindex="0" title="Drag to resize, or use the arrow keys"></div>
      <header><div><h1 id="extension-name"></h1><small id="market"></small></div><button id="hide" title="Hide panel" aria-label="Hide panel">×</button></header>
      <nav role="tablist" aria-label="Features"></nav><main></main>
    </section>`;
  const el = id => shadow.getElementById(id);
  el('extension-name').textContent = chrome.runtime.getManifest().name;
  el('market').textContent = location.hostname;
  const views = features.map(feature => {
    const tab = document.createElement('button'), page = document.createElement('div');
    tab.type = 'button';
    tab.id = feature.id + '-tab';
    tab.textContent = feature.label;
    tab.setAttribute('role', 'tab');
    page.id = feature.id + '-view';
    page.setAttribute('role', 'tabpanel');
    tab.setAttribute('aria-controls', page.id);
    page.setAttribute('aria-labelledby', tab.id);
    shadow.querySelector('nav').append(tab);
    shadow.querySelector('main').append(page);
    return {id: feature.id, tab, page, controller: feature.mount(page)};
  });
  function select(id) {
    const current = views.find(view => view.id === id) || views[0];
    sessionStorage.setItem(pref + 'feature', current.id);
    for (const view of views) {
      const selected = view === current;
      view.page.hidden = !selected;
      view.tab.tabIndex = selected ? 0 : -1;
      view.tab.setAttribute('aria-selected', String(selected));
    }
  }
  for (const [i, view] of views.entries()) {
    view.tab.onclick = () => select(view.id);
    view.tab.onkeydown = event => {
      const key = event.key;
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
      event.preventDefault();
      const next = key === 'Home' ? 0 : key === 'End' ? views.length - 1 :
        (i + (key === 'ArrowLeft' ? -1 : 1) + views.length) % views.length;
      select(views[next].id); views[next].tab.focus();
    };
  }
  select(sessionStorage.getItem(pref + 'feature'));
  function open() {
    const wasClosed = !host.isConnected || host.style.display === 'none';
    if (!host.isConnected) document.documentElement.append(host);
    host.style.display = 'block';
    resize(Number(localStorage.getItem(pref + 'width')) || 392);
    sessionStorage.setItem(pref + 'open', 'yes');
    if (wasClosed) for (const {controller} of views) controller?.onOpen?.();
  }
  el('hide').onclick = () => { host.style.display = 'none'; sessionStorage.removeItem(pref + 'open'); };
  function resize(w) {
    const next = Math.round(Math.min(Math.max(275, w), 850, innerWidth - 16));
    host.style.width = next + 'px';
    el('rail').setAttribute('aria-valuenow', String(next));
    return next;
  }
  const rail = el('rail');
  rail.onpointerdown = e => { if (e.button === 0) { e.preventDefault(); rail.setPointerCapture(e.pointerId); } };
  rail.onpointermove = e => { if (rail.hasPointerCapture(e.pointerId)) resize(innerWidth - e.clientX - 8); };
  rail.onlostpointercapture = () => localStorage.setItem(pref + 'width', String(host.getBoundingClientRect().width));
  rail.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    localStorage.setItem(pref + 'width', String(resize(host.offsetWidth + (e.key === 'ArrowLeft' ? 24 : -24))));
  };
  if (!window.name.startsWith('amazonMusicVerifier-') && sessionStorage.getItem(pref + 'open') === 'yes') open();
  return {open};
}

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
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      .shell {
        --surface: #171f29;
        --field: #101720;
        --stroke: #334151;
        --muted: #b2bfce;
        --text: #edf3f8;
        --accent: #87e1d6;
        --space: clamp(9px, 1.15vh, 15px);
        position: relative;
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        container-type: inline-size;
        border: 1px solid #40505f;
        border-radius: 16px;
        background: #10161e;
        box-shadow: 0 12px 42px #0006;
        color: var(--text);
        font: 14px/1.4 Inter, system-ui, sans-serif;
        text-align: left;
        color-scheme: dark;
      }
      .brandbar, .brand, .field-heading, .actions, .status-line {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .brandbar { flex: none; justify-content: space-between; padding: 14px 15px 10px; }
      .brand { gap: 10px; min-width: 0; }
      .record {
        flex: none;
        width: 32px;
        height: 32px;
        border: 1px solid #44726e;
        border-radius: 10px;
        background: radial-gradient(circle, #16272b 0 2px, var(--accent) 2.5px 5px,
          #203b41 5.5px 8px, #679a9b 8.5px 9px, #213b41 9.5px 11px,
          #699899 11.5px 12px, #1d343a 12.5px);
      }
      h1 { margin: 0; color: var(--text); font-size: 16px; font-weight: 690; line-height: 1.2; letter-spacing: -.025em; }
      #market { color: var(--muted); font-size: 11.5px; }
      button, summary, a { font-family: inherit; }
      button {
        min-height: 32px;
        padding: 5px 10px;
        border: 1px solid var(--stroke);
        border-radius: 8px;
        background: #24313e;
        color: var(--text);
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.3;
        cursor: pointer;
      }
      button:hover:enabled { background: #304253; }
      button:disabled { background: transparent; color: #8c9ba9; border-color: #33404c; cursor: default; }
      button:focus-visible, a:focus-visible, textarea:focus-visible, select:focus-visible, input:focus-visible, summary:focus-visible, #rail:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      button.primary { background: var(--accent); border-color: transparent; color: #0e292b; }
      button.primary:hover:enabled { background: #b0f2e9; }
      #hide { flex: none; width: 32px; min-height: 32px; padding: 0; font-size: 20px; font-weight: 400; background: transparent; color: var(--muted); }
      nav {
        flex: none;
        display: flex;
        gap: 3px;
        margin: 0 12px 4px;
        padding: 3px;
        background: #0b1118;
        border: 1px solid #293644;
        border-radius: 10px;
      }
      [role=tab] { flex: 1; border-color: transparent; min-height: 30px; background: transparent; color: var(--muted); }
      [role=tab][aria-selected=true] { background: #25383c; border-color: #40625f; color: #b4f5ea; }
      main {
        flex: 1 1 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: auto;
        overscroll-behavior: contain;
        padding: var(--space) 12px 12px;
      }
      [role=tabpanel] {
        flex: 1 0 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space);
      }
      /* Share surplus height after labels, feedback and controls have taken their space. */
      .field-card {
        flex: var(--share, 1) 0 auto;
        display: flex;
        flex-direction: column;
        min-width: 0;
        padding: 11px;
        gap: 8px;
        border: 1px solid #2b3846;
        border-radius: 12px;
        background: var(--surface);
      }
      .album-input { --share: 3; }
      .album-results { --share: 2; }
      .album-failed { --share: 1.5; }
      .album-log { --share: 4; }
      .playlist-input { --share: 4; }
      .playlist-log { --share: 5; }
      .field-heading { flex: none; flex-wrap: wrap; justify-content: space-between; gap: 3px 8px; }
      label { font-size: 13.5px; font-weight: 650; letter-spacing: -.01em; }
      .check-option { display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; cursor: pointer; }
      .check-option input { margin: 0; accent-color: var(--accent); }
      select { align-self: flex-start; max-width: 100%; padding: 4px 7px; border-radius: 6px; border: 1px solid var(--stroke); background: var(--field); color: var(--text); font: inherit; font-size: 12px; }
      .utility { min-height: 26px; padding: 3px 7px; font-size: 11.5px; color: #c5e5e3; background: transparent; }
      textarea {
        flex: 1 0 0;
        display: block;
        width: 100%;
        min-width: 0;
        height: 0;
        min-height: 60px;
        margin: 0;
        padding: 9px 10px;
        resize: none;
        overflow: auto;
        scrollbar-width: thin;
        scrollbar-color: #465969 var(--field);
        border: 1px solid var(--stroke);
        border-radius: 8px;
        background: var(--field);
        color: var(--text);
        font: 12.5px/1.55 "IBM Plex Mono", ui-monospace, Consolas, monospace;
      }
      textarea::placeholder { color: #96a6b7; opacity: 1; }
      #urls { color: #b9ebe3; }
      #logs, #import-log { min-height: 76px; color: #d1dce7; font-size: 12px; }
      .hint, .message, .status { margin: 0; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }
      .hint, .status { color: var(--muted); }
      .help { padding: 7px 9px; border-left: 2px solid #59837f; background: #14252a; }
      .actions { flex-wrap: wrap; }
      .status-line { min-width: 0; gap: 7px; }
      .status-line::before { content: ''; flex: none; width: 6px; height: 6px; background: #8797a6; border-radius: 50%; }
      .status-line[data-active=true]::before { background: var(--accent); }
      .message { max-height: 6em; overflow: auto; white-space: pre-wrap; color: #f3ce94; }
      .message:empty { display: none; }
      progress { display: block; appearance: none; width: 100%; height: 4px; border: 0; border-radius: 4px; overflow: hidden; background: #253441; }
      progress::-webkit-progress-bar { background: #253441; }
      progress::-webkit-progress-value { background: var(--accent); }
      #destination { color: var(--accent); font-size: 12.5px; }
      #last-import { align-self: flex-start; }
      #rail { position: absolute; z-index: 1; inset: 0 auto 0 0; width: 7px; cursor: ew-resize; touch-action: none; }
      #rail:hover, #rail:focus-visible { background: #87e1d644; }
      @container (min-width: 680px) {
        [role=tabpanel] { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr); align-content: stretch; }
        #albums-view { grid-template-rows: minmax(min-content, 2fr) minmax(min-content, 3fr); }
        .album-input { grid-row: 1 / span 2; }
        .album-results, .album-log { grid-column: 2; }
        #albums-view:has(.album-failed:not([hidden])) { grid-template-rows: minmax(min-content, 2fr) minmax(min-content, 1.5fr) minmax(min-content, 3fr); }
        #albums-view:has(.album-failed:not([hidden])) .album-input { grid-row: 1 / span 3; }
        .album-failed { grid-column: 2; }
      }
      @media (max-height: 700px) {
        .brandbar { padding-block: 9px 7px; }
        main { padding-block: 7px; }
        .field-card { padding: 8px; gap: 6px; }
        [role=tabpanel] { gap: 7px; }
        textarea { min-height: 48px; }
        #logs, #import-log { min-height: 62px; }
      }
    </style>
    <section class="shell" role="region" aria-labelledby="extension-name">
      <div id="rail" role="separator" aria-label="Resize tools panel" aria-orientation="vertical" tabindex="0" title="Drag to resize, or use the arrow keys"></div>
      <header class="brandbar"><div class="brand"><span class="record" aria-hidden="true"></span><div><h1 id="extension-name"></h1><small id="market"></small></div></div><button id="hide" title="Hide panel" aria-label="Hide panel">×</button></header>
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
    const changed = current.tab.getAttribute('aria-selected') !== 'true';
    sessionStorage.setItem(pref + 'feature', current.id);
    for (const view of views) {
      const selected = view === current;
      view.page.hidden = !selected;
      view.tab.tabIndex = selected ? 0 : -1;
      view.tab.setAttribute('aria-selected', String(selected));
    }
    if (changed) shadow.querySelector('main').scrollTop = 0;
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

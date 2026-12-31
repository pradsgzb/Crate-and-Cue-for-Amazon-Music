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

function createMusicPanel(features,source,{isPlaylist=()=>false}={}) {
  const pref = 'amazonMusic.albumCollector.panel4.';
  const host = document.createElement('aside');
  const shadow = host.attachShadow({mode: 'closed'});
  host.id = 'crate-cue-workspace';
  host.dataset.player=source.id;
  host.style.cssText = 'all:initial;position:fixed;top:8px;right:8px;bottom:8px;max-width:calc(100vw - 16px);z-index:2147483647;color-scheme:dark';
  host.style.setProperty('--accent',source.accent);
  host.style.setProperty('--tint',source.tint);
  host.style.setProperty('--player-font',cuePlayerFont(source));
  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      :host([data-mini=true]) .cue-shared-settings { display:none!important; }
      :host([data-dock=float]) #corner { display:none; }
      .shell {
        --surface: #171f29;
        --field: #101720;
        --stroke: #334151;
        --muted: #b2bfce;
        --text: #edf3f8;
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
      .brandbar { flex: none; flex-wrap: wrap; justify-content: space-between; padding: 14px 15px 10px; }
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
        flex-wrap: wrap;
        gap: 3px;
        margin: 0 12px 4px;
        padding: 3px;
        background: #0b1118;
        border: 1px solid #293644;
        border-radius: 10px;
      }
      [role=tab] { flex: 1 1 auto; white-space: nowrap; border-color: transparent; min-height: 30px; background: transparent; color: var(--muted); }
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
      .playlist-options { display: flex; align-items: center; gap: 5px 8px; flex-wrap: wrap; }
      .playlist-options .check-option, #name-field { width: 100%; }
      #playlist-name { display: block; width: 100%; margin-top: 4px; padding: 6px 8px; background: var(--field); color: var(--text); border: 1px solid var(--stroke); border-radius: 6px; font: inherit; }
      #playlist-preview { font-size: 12px; color: var(--muted); }
      #playlist-preview summary { cursor: pointer; color: var(--accent); overflow-wrap: anywhere; }
      #playlist-preview ol { margin: 6px 0 0; padding-left: 2.5em; max-height: 9em; overflow: auto; overflow-wrap: anywhere; }
      .playlist-log { --share: 5; }
      .field-heading { flex: none; flex-wrap: wrap; justify-content: space-between; gap: 3px 8px; }
      label { font-size: 13.5px; font-weight: 650; letter-spacing: -.01em; }
      .check-option { display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; cursor: pointer; }
      .check-option input { margin: 0; accent-color: var(--accent); }
      select { align-self: flex-start; max-width: 100%; padding: 4px 7px; border-radius: 6px; border: 1px solid var(--stroke); background: var(--field); color: var(--text); font: inherit; font-size: 12px; }
      .utility { min-height: 26px; padding: 3px 7px; font-size: 11.5px; color: #c5e5e3; background: transparent; }
      textarea, .active-input {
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
      progress { display: block; appearance: none; width: 100%; height: 8px; border: 0; border-radius: 4px; overflow: hidden; background: #253441; }
      progress::-webkit-progress-bar { background: #253441; }
      progress::-webkit-progress-value { background: var(--accent); }
      #destination { color: var(--accent); font-size: 12.5px; }
      #last-import { align-self: flex-start; }
      #rail { position: absolute; z-index: 1; inset: 0 auto 0 0; width: 7px; cursor: ew-resize; touch-action: none; }
      #rail:hover, #rail:focus-visible { background: #87e1d644; }
      .active-input { white-space: pre-wrap; overflow-wrap: anywhere; overscroll-behavior: contain; }
      mark { background: #ffe09a; color: #231a07; border-radius: 3px; box-decoration-break: clone; }
      mark.failed-song { background: #652c39; color: #fff0f2; text-decoration: underline dotted; text-underline-offset: 2px; }
      #failure-count { color: #ffb8c4; }
      .progress-label { color: var(--muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
      .brand { cursor: grab; touch-action: none; user-select: none; }
      .brand:active { cursor: grabbing; }
      #dock-side { margin-left: auto; align-self: center; }
      :host([data-dock=left]) #rail { inset: 0 0 0 auto; }
      :host([data-dock=bottom]) #rail { inset: 0 0 auto; width: auto; height: 7px; cursor: ns-resize; }
      #dock-preview { position: fixed; pointer-events: none; border: 3px solid #87e1d6; background: #3e9b9c40; border-radius: 12px; }
      #dock-preview[data-edge=left] { inset: 8px auto 8px 8px; width: min(36vw,392px); }
      #dock-preview[data-edge=right] { inset: 8px 8px 8px auto; width: min(36vw,392px); }
      #dock-preview[data-edge=bottom] { inset: auto 8px 8px; height: min(40vh,370px); }
      .dock-stack { flex: 1 0 auto; display: flex; flex-direction: column; min-width: 0; gap: var(--space); }
      .dock-stack:not(:has(> .field-card:not([hidden]))) { display: none; }
      .column-divider { display: none; }
      .field-heading > label { flex: 1; }
      .pane-grip { touch-action: none; user-select: none; padding: 0 2px; min-height: 24px; border: 0; background: transparent; color: var(--muted); cursor: grab; font-size: 17px; }
      .pane-moves button { min-height: 26px; font-size: 11px; }
      :host(:not([data-pane-controls])) :is(.pane-grip,.pane-moves) { display: none !important; }
      .field-card[data-drop=before] { box-shadow: inset 0 3px var(--accent); }
      .field-card[data-drop=after] { box-shadow: inset 0 -3px var(--accent); }
      @container (min-width: 680px) {
        [role=tabpanel]:has(> .dock-stack:not(:last-child) > :not([hidden])):has(> .dock-stack:last-child > :not([hidden])) {
          display: grid; grid-template-columns: minmax(0,var(--left,47fr)) 7px minmax(0,var(--right,53fr)); gap: 3px;
        }
        .dock-stack:has(> :not([hidden])) + .column-divider:has(+ .dock-stack > :not([hidden])) {
          display: block; background: #35424b; border-radius: 4px; align-self: stretch; cursor: col-resize; touch-action: none;
        }
        .column-divider:hover, .column-divider:focus-visible { background: var(--accent); }
      }
      @media (max-height: 700px) {
        .brandbar { padding-block: 9px 7px; }
        main { padding-block: 7px; }
        .field-card { padding: 8px; gap: 6px; }
        [role=tabpanel] { gap: 7px; }
        textarea, .active-input { min-height: 48px; }
        #logs, #import-log { min-height: 62px; }
      }
      [role=tabpanel][data-manual] > :is(.dock-stack,.column-divider) { display:none!important; }
      [role=tabpanel][data-manual] { display:flex!important; }
      ${cueTheme}
    </style>
    <section class="shell" role="region" aria-labelledby="extension-name">
      <div id="rail" role="separator" aria-label="Resize tools panel" aria-orientation="vertical" tabindex="0" title="Drag to resize, or use the arrow keys"></div>
      <header class="brandbar">
        <div class="brand" tabindex="0" role="group" aria-label="Move panel with arrow keys" title="Drag to move. Drop at the left, right or bottom edge to dock.">
          <span class="record" aria-hidden="true"></span><div><h1 id="extension-name">Crate &amp; Cue</h1><small id="market"></small></div>
        </div>
        <select id="dock-side" aria-label="Workspace docking"><option value="float">Float</option><option value="right">Dock right</option><option value="left">Dock left</option><option value="bottom">Bottom</option><option value="reset">Reset layout</option></select>
        <button id="minimize" aria-label="Minimize">−</button><button id="hide" title="Hide panel" aria-label="Hide panel">×</button>
      </header>
      <nav role="tablist" aria-label="Features"></nav><main></main>
      <div role="alert" id="storage-issue" hidden>Changes could not be saved. Export your list before leaving this page.</div>
      <div id="data-box" class="data-box" hidden>
        <p class="hint">Drafts and logs stay in Chrome. Searches go to the selected service. A saved link is local until you share it. PayPal opens only when you choose Support.</p>
        <div class="actions"><button id="help">Help &amp; privacy</button><button id="erase">Clear local data</button></div>
        <div class="message" id="data-error" role="status"></div>
      </div>
      <footer class="cue-footer">
        <button id="data" aria-expanded="false" aria-controls="data-box"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>Data &amp; help</button>
        <a id="support" rel="noopener noreferrer" target="_blank" referrerpolicy="no-referrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.5 12.3C-2 5.5 6-1 12 6c6-7 14 0 8.5 6.3Z"/></svg>Support on PayPal</a>
      </footer>
      <button id="corner" aria-label="Resize floating window with arrow keys" title="Drag to resize"></button>
    </section><div id="dock-preview" hidden></div>`;
  const el = id => shadow.getElementById(id);
  el('market').textContent = source.name + (source.id==='amazon' ? (location.hostname.endsWith('.in')?' · India':' · US') : '');
  el('support').href=cueConfig.support;
  el('data').onclick = () => {
    el('data-box').hidden = !el('data-box').hidden;
    el('data').setAttribute('aria-expanded',String(!el('data-box').hidden));
  };
  el('help').onclick = () => chrome.runtime.sendMessage({channel:'workspace',op:'guide'});
  el('erase').onclick = async () => {
    if (!confirm('Clear this site’s saved results and preferences, plus this tab’s queues, drafts and logs? The player will reload. Other tabs may still have a copy.')) return;
    try { await cueStorage.clear(); location.reload(); }
    catch(e) {el('data-error').textContent=e.message;}
  };
  window.addEventListener('cue-storage-error',()=>{el('storage-issue').hidden=false;});
  for (const event of ['keydown','keyup','keypress','paste','copy','cut']) shadow.addEventListener(event,e=>e.stopPropagation());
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
    page.hidden = true;
    const controller = feature.mount(page,{onNativeDialog:()=>layout.minimize(true)});
    return {id:feature.id,tab,page,controller,reset:feature.embedded?()=>{}:dockPanes(page,pref+'panes.'+feature.id)};
  });
  function select(id) {
    const current = views.find(view => view.id === id) || views[0];
    const changed = current.tab.getAttribute('aria-selected') !== 'true';
    cueSession.setItem(pref + 'feature', current.id);
    for (const view of views) {
      const selected = view === current;
      view.page.hidden = !selected;
      view.tab.tabIndex = selected ? 0 : -1;
      view.tab.setAttribute('aria-selected', String(selected));
    }
    if (changed) {
      shadow.querySelector('main').scrollTop=0;
      for(const v of views) if(v!==current) v.controller?.onDeselect?.();
      current.controller?.contextChanged?.();
    }
    requestAnimationFrame(()=>current.controller?.refreshLayout?.());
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
  // Toggle visibility only. Keep the mounted controllers, logs and dock order
  // intact, including updates received while a panel is hidden.
  const viewOptions = document.createElement('fieldset');
  viewOptions.className = 'cue-view-options';
  const legend = document.createElement('legend');
  legend.textContent = 'Show in workspace';
  viewOptions.append(legend);
  function viewOption(id, caption, selector, display) {
    const target = shadow.querySelector(selector);
    if (!target) return;
    const key = pref + 'view.' + id;
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.id = 'cue-show-' + id;
    check.checked = cuePrefs.getItem(key) === 'true';
    const apply = () => {
      if (display) display(check.checked);
      else {
        target.hidden = !check.checked;
        if (target.localName === 'details') target.open = check.checked;
      }
    };
    check.onchange = () => {
      apply();
      cuePrefs.setItem(key, check.checked);
    };
    label.append(check, caption);
    viewOptions.append(label);
    apply();
  }
  viewOption('import-log', 'Import log', '.playlist-log');
  viewOption('album-log', 'Album search log', '.album-log');
  viewOption('diagnostics', 'Studio runs & logs', '#st-diagnostics');
  viewOption('tips', 'Playlist input tips', '#playlist-format');
  viewOption('handles', 'Pane move controls', '.pane-grip', show => host.toggleAttribute('data-pane-controls', show));
  let lastRoute=location.href;
  const hasExport=views.some(v=>v.id==='export');
  const initial=cueSession.getItem(pref+'feature');
  select(hasExport&&isPlaylist()?'export':initial);
  // Track SPA navigation without rediscovering or mutating arbitrary DOM tabs.
  const refresh=()=>{
    if(!host.isConnected||host.style.display==='none')return;
    if(location.href!==lastRoute){
      lastRoute=location.href;
      for(const v of views)v.controller?.contextChanged?.();
      if(hasExport&&isPlaylist()&&!views.some(v=>v.controller?.isActive?.()))select('export');
    }
    for(const v of views)if(!v.page.hidden)v.controller?.refreshLayout?.();
  };
  setInterval(refresh,400);
  window.addEventListener('resize',refresh);
  const layout = workspaceDock(host, shadow, pref, () => views.forEach(view => view.reset()));
  function open(restore=false) {
    const wasClosed = !host.isConnected || host.style.display === 'none';
    if (host.isConnected) host.style.setProperty('--player-font',cuePlayerFont(source));
    if (!host.isConnected) document.documentElement.append(host);
    host.style.display = 'block';
    layout(restore);
    cueSession.setItem('panel.open', 'yes');
    if(wasClosed){
      globalThis.CueAppearance?.attach(shadow,shadow.querySelector('nav'),{resizeFloating:layout.resizeFloating,viewOptions});
      for(const {controller} of views)controller?.onOpen?.();
      if(hasExport&&isPlaylist()&&!views.some(v=>v.controller?.isActive?.()))select('export');
    }
    refresh();
  }
  el('hide').onclick = () => { host.style.display = 'none'; cueSession.removeItem('panel.open'); for(const v of views)v.controller?.onHide?.(); };
  if (!window.name.startsWith('amazonMusicVerifier-') && cueSession.getItem('panel.open') === 'yes') open();
  return {open,select};
}

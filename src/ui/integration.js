/* Crate & Cue — attach Page Export to the existing extension workspace. */
(() => {
  'use strict';
  if (!globalThis.CuePageExportView || globalThis.CuePageExportIntegration) return;
  const clean = v => String(v || '').replace(/\s+/g,' ').trim().toLowerCase();
  const labels = new Set(['album urls','playlist text','playlist builder','link queue','album collector','playlist importer']);
  const albumLabels = new Set(['album urls','album collector']);
  const playlistLabels = new Set(['playlist text','playlist builder','playlist importer','link queue']);
  const text = e => clean(e.getAttribute('aria-label') || e.textContent);
  const all = (r,s) => [...r.querySelectorAll(s)];
  const shown = e => !!e?.isConnected && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden' && !e.closest('[hidden],[inert]');
  const provider=globalThis.CueProviders?.get();
  if(!provider)return;
  const isPlaylist = () => {
    if(provider.isPlaylist(document))return true;
    if(provider.id!=='amazon')return false;
    const p = location.pathname;
    if (/^\/(?:playlists?|user-playlists|my\/playlists?|library\/playlists?)(?:\/|$)/i.test(p) && !/^\/(?:playlists?|user-playlists|my\/playlists?|library\/playlists?)\/?$/i.test(p)) return true;
    return !!document.querySelector('[data-testid="ItemMetadata_Label_Playlist"], [data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"][aria-label*="playlist" i]');
  };
  function knownPair(els) {return els.some(e=>albumLabels.has(text(e))) && els.some(e=>playlistLabels.has(text(e)));}
  const roots = new Set(); let mounted = null, warned = false;
  function getRoots() {
    const anchor=globalThis.__cuePageExportAnchor;
    if(anchor?.getRootNode)roots.add(anchor.getRootNode());
    // Extension-owned shadow roots only; never attach to Amazon's ordinary controls.
    for(const el of document.querySelectorAll('body > *, html > *, [id*="cue" i], [id*="amazonMusic" i], [id*="amazon-music" i]'))if(el.shadowRoot)roots.add(el.shadowRoot);
    return [...roots].filter(r=>r===document || r.host?.isConnected);
  }
  function safeRoot(root) {
    if(root===document) return !!globalThis.__cuePageExportAnchor?.isConnected;
    const host=root.host;
    return !!host && (root===globalThis.__cuePageExportAnchor?.getRootNode() || /cue|amazon.?music.?tools|album.?collector/i.test(host.id+' '+host.className) || /crate\s*&\s*cue/i.test(root.textContent||''));
  }
  function common(a,b){for(let e=a;e;e=e.parentElement)if(e.contains(b))return e;return null;}
  function layout(root){
    if(!safeRoot(root))return null;
    const scope=root===document?globalThis.__cuePageExportAnchor?.parentElement?.parentElement?.parentElement:root;
    if(!scope)return null;
    const buttons=all(scope,'button,[role="tab"]').filter(e=>labels.has(text(e)));
    for(const a of buttons.filter(e=>albumLabels.has(text(e))))for(const b of buttons.filter(e=>playlistLabels.has(text(e)))){
      const bar=common(a,b); if(!bar || bar===scope || !bar.parentNode || bar.querySelector('textarea,input:not([type="hidden"]),[role="tabpanel"]'))continue;
      // Only a small, explicit navigation group is eligible; not the entire window.
      if(all(bar,'button,[role="tab"]').length>12)continue;
      const tabs=all(bar,'button,[role="tab"]').filter(e=>!e.closest('[data-cue-export-view]'));
      if(!knownPair(tabs))continue;
      const panes=[...new Set(tabs.map(t=>t.getAttribute('aria-controls')).filter(Boolean).map(id=>root.getElementById?.(id)).filter(Boolean))];
      // Prefer linked tab panels; otherwise hide the body siblings below the tab bar.
      const targets=panes.length>=2?panes:[...bar.parentElement?.children||[]].slice([...bar.parentElement?.children||[]].indexOf(bar)+1).filter(e=>e.matches('[role="tabpanel"],section,div') && !e.matches('header,footer,[role="status"]'));
      if(!targets.length || targets.some(e=>e.contains(bar)))continue;
      return {kind:'native',bar,tabs,targets,parent:bar.parentNode};
    }
    // Full builds may use a dockable multi-pane workspace rather than native tabs.
    // Add a two-tab view around that workspace, not around the title/close controls.
    const headings=all(scope,'h1,h2,h3,h4,h5,[role="heading"],legend,strong,span,div').filter(e=>labels.has(text(e)) && !e.closest('button,[role="tab"]') && ![...e.children].some(c=>labels.has(text(c))));
    for(const a of headings.filter(e=>albumLabels.has(text(e))))for(const b of headings.filter(e=>playlistLabels.has(text(e)))){
      const workspace=common(a,b);
      if(!workspace || workspace===scope || !workspace.parentNode || workspace.querySelector('button[aria-label*="minimize" i],button[aria-label="Close" i],button[title*="minimize" i],button[title="Close" i]'))continue;
      return {kind:'workspace',workspace,parent:workspace.parentNode};
    }
    return null;
  }
  function attach(l){
    const bar=l.kind==='native'?l.bar:document.createElement('div');
    if(l.kind==='workspace'){
      bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Crate & Cue tools');bar.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px;';l.parent.insertBefore(bar,l.workspace);
    }
    const view=document.createElement('div');view.id='cue-page-export-tabpanel';view.setAttribute('role','tabpanel');view.setAttribute('aria-labelledby','cue-page-export-tab');view.hidden=true;view.style.cssText='min-width:0;min-height:0;width:100%;max-width:100%;flex-shrink:0;';
    if(l.kind==='native')bar.after(view);else l.workspace.after(view);
    const instance=globalThis.CuePageExportView.mount(view);
    const button=(label,id)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=label;b.setAttribute('role','tab');b.setAttribute('aria-selected','false');b.style.cssText='font:inherit;cursor:pointer;padding:7px 10px;border:1px solid currentColor;border-radius:7px;background:transparent;color:inherit;white-space:nowrap;';return b;};
    let tools=null;
    if(l.kind==='workspace'){tools=button('Existing tools','cue-existing-tools-tab');tools.setAttribute('aria-selected','true');bar.append(tools);}
    const tab=button('Page Export','cue-page-export-tab');tab.setAttribute('aria-controls',view.id);bar.append(tab);
    const actions=globalThis.CueProviderActions?.get(provider.id);
    let batchTab=null,batchView=null,batchInstance=null;
    if(actions&&globalThis.CueBatchView){batchTab=button('Batch tools','cue-provider-batch-tab');batchView=document.createElement('div');batchView.id='cue-provider-batch-panel';batchView.setAttribute('role','tabpanel');batchView.setAttribute('aria-labelledby',batchTab.id);batchTab.setAttribute('aria-controls',batchView.id);batchView.hidden=true;batchView.style.cssText=view.style.cssText;view.after(batchView);bar.append(batchTab);batchInstance=globalThis.CueBatchView.mount(batchView,provider,actions);}
    let active=false, saved=new Map(), selected=new Map();
    const targets=l.kind==='native'?l.targets:[l.workspace];
    function select(focus=false,kind='export'){
      if(active){if(active===kind)return;restore();}active=kind;
      for(const e of targets){saved.set(e,[e.style.getPropertyValue('display'),e.style.getPropertyPriority('display')]);e.style.setProperty('display','none','important');}
      for(const e of l.tabs||[]){selected.set(e,e.getAttribute('aria-selected'));if(e.hasAttribute('aria-selected'))e.setAttribute('aria-selected','false');}
      if(tools)tools.setAttribute('aria-selected','false');tab.setAttribute('aria-selected','true');tab.style.fontWeight='700';tab.style.boxShadow='inset 0 -3px currentColor';view.hidden=kind!=='export';tab.setAttribute('aria-selected',String(kind==='export'));if(kind!=='export'){tab.style.fontWeight='';tab.style.boxShadow='';}if(batchTab){batchTab.setAttribute('aria-selected',String(kind==='batch'));batchView.hidden=kind!=='batch';}const target=kind==='batch'?batchInstance:instance;target.contextChanged();target.refreshLayout();if(focus)target.focus();
    }
    function restore(){if(!active)return;const previous=active;active=false;if(previous==='export')instance.stop();if(previous==='batch')batchInstance?.stop();view.hidden=true;if(batchView){batchView.hidden=true;batchTab.setAttribute('aria-selected','false');}for(const [e,[v,p]] of saved){if(v)e.style.setProperty('display',v,p);else e.style.removeProperty('display');}saved.clear();for(const [e,v] of selected){if(v===null)e.removeAttribute('aria-selected');else e.setAttribute('aria-selected',v);}selected.clear();if(tools)tools.setAttribute('aria-selected','true');tab.setAttribute('aria-selected','false');tab.style.fontWeight='';tab.style.boxShadow='';}
    tab.addEventListener('click',()=>select(true));
    if(batchTab)batchTab.addEventListener('click',()=>select(true,'batch'));
    if(tools)tools.addEventListener('click',restore);
    // Restore before existing handlers execute; never replace their behavior.
    const other=e=>{if(![tab,batchTab].includes(e.target.closest?.('button,[role="tab"]')))restore();};
    if(l.kind==='native')bar.addEventListener('click',other,true);
    let visible=false,lastPath='',lastRoute=location.href,wasPlaylist=false;
    const sync=()=>{
      if(!tab.isConnected)return false;
      if(location.href!==lastRoute){lastRoute=location.href;instance.contextChanged();batchInstance?.contextChanged();}
      const open=shown(bar), route=location.pathname, playlist=isPlaylist();
      if(open && (!visible || route!==lastPath || (playlist&&!wasPlaylist))){
        if(batchInstance?.isActive?.()&&active!=='batch')select(false,'batch');else if(playlist&&active!=='batch')select(false);else if(active==='export'&&route!==lastPath)restore();
      }
      if(open&&batchInstance?.isActive?.()&&active!=='batch')select(false,'batch');
      if(open&&active)(active==='batch'?batchInstance:instance).refreshLayout();
      visible=open;lastPath=route;wasPlaylist=playlist;return true;
    };
    globalThis.CueAppearance?.attach(bar.getRootNode(),bar);
    sync();return {sync,tab};
  }
  function tick(){
    if(mounted?.sync())return;
    mounted=null;
    for(const r of getRoots()){const l=layout(r);if(l){mounted=attach(l);return;}}
    if(!warned && globalThis.__cuePageExportAnchor){warned=true;console.warn('[Crate & Cue] Page Export: existing workspace layout not recognized. No controls changed.');}
  }
  globalThis.CuePageExportIntegration={refresh:tick};
  tick();setInterval(tick,750);
  window.addEventListener('resize',tick);window.visualViewport?.addEventListener('resize',tick);
})();

/* Crate & Cue — shared appearance and non-overlapping workspace docking. */
(() => {
  'use strict';
  if (globalThis.CueAppearance) return;
  const themes = {
    system: ['System', null],
    dark: ['Midnight', ['#111b28','#172536','#202f40','#34465b','#eff5fa','#a9b9cb','#75e4d4','#102322','#ffca89','#8ddfff','dark']],
    light: ['Daylight', ['#f7f9fb','#ffffff','#eaf0f5','#8393a4','#142334','#43586e','#076d68','#ffffff','#884804','#075ea7','light']],
    nord: ['Nord', ['#2e3440','#353d4c','#434c5e','#748399','#eceff4','#d8dee9','#9bd1df','#202631','#ebcb8b','#88c0d0','dark']],
    dracula: ['Dracula', ['#282a36','#303241','#3d4052','#72758c','#f8f8f2','#c8c9da','#cba5ff','#21192d','#ffb86c','#8be9fd','dark']],
    tokyo: ['Tokyo Night', ['#1a1b26','#222435','#2b2e42','#59617d','#e2e7fa','#b9c1e4','#7aa2f7','#10192c','#e0af68','#7dcfff','dark']],
    mocha: ['Catppuccin Mocha', ['#1e1e2e','#252538','#313244','#686a85','#cdd6f4','#bac2de','#cba6f7','#261c31','#fab387','#89dceb','dark']],
    onedark: ['One Dark', ['#282c34','#303641','#3b4351','#6d798b','#e8ebf1','#bbc2cf','#98c379','#182715','#e5c07b','#61afef','dark']],
    gruvbox: ['Gruvbox Dark', ['#282828','#32302f','#423d39','#827363','#fbf1c7','#d5c4a1','#b8bb26','#242500','#fabd2f','#83a598','dark']],
    solarized: ['Solarized Light', ['#fdf6e3','#fff9eb','#eee8d5','#8a887a','#29444b','#455c64','#006b69','#ffffff','#874700','#005a9e','light']],
    contrast: ['High contrast dark', ['#000000','#000000','#161616','#ffffff','#ffffff','#ffffff','#ffea00','#000000','#ffea00','#00eeff','dark']],
    contrastlight: ['High contrast light', ['#ffffff','#ffffff','#f1f1f1','#000000','#000000','#000000','#003b99','#ffffff','#7b2800','#003b99','light']]
  };
  const names=['bg','surface','surface2','line','ink','muted','accent','on','warn','focus','scheme'];
  const themeKey='cue.appearance.theme', oldKey='cue.pageExport.theme', dockKey='cue.appearance.reserve', layoutKey='cue.appearance.layout.'+location.hostname;
  const media=matchMedia('(prefers-color-scheme: light)');
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const shown=e=>!!e?.isConnected && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden' && !e.closest('[hidden],[inert]');
  const stored=globalThis.chrome?.storage?.local;
  let theme='system', reserve=true, preference='float', revision=0;
  const save=(key,value)=>{try{Promise.resolve(stored?.set({[key]:value})).catch(()=>{});}catch{}};
  const contexts=new Map();
  function palette(){return themes[theme][1] || themes[media.matches?'light':'dark'][1];}
  function applyPalette(c){
    const p=palette();names.forEach((n,i)=>c.scope.style.setProperty('--cue-theme-'+n,p[i]));
    if(c.theme.value!==theme)c.theme.value=theme; c.summary.title='Appearance & layout · '+themes[theme][0];
  }
  function setTheme(value){if(!Object.hasOwn(themes,value))return;revision++;theme=value;save(themeKey,theme);for(const c of contexts.values())applyPalette(c);}
  function modeOf(s){s=clean(s);if(/reset/.test(s))return '';if(/bottom/.test(s))return 'bottom';if(/left/.test(s))return 'left';if(/right/.test(s))return 'right';if(/float/.test(s))return 'float';return '';}
  function nativePosition(root){return [...root.querySelectorAll('select')].find(s=>{if(s.closest('.cue-shared-settings,.cue-settings-controls'))return false;const opts=[...s.options].map(o=>modeOf(o.textContent)||modeOf(o.value));return ['left','right','float'].every(x=>opts.includes(x));});}
  function parent(e){return e.parentElement||e.getRootNode()?.host||null;}
  function fixedAncestor(anchor){for(let e=anchor;e&&e!==document.body&&e!==document.documentElement;e=parent(e)){if(getComputedStyle(e).position==='fixed'&&shown(e))return e;}return null;}
  function snapshot(el,props){return new Map(props.map(k=>[k,[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]]));}
  function restore(el,values){if(!el||!values)return;for(const [k,[v,p]] of values){if(v)el.style.setProperty(k,v,p);else el.style.removeProperty(k);}}
  function put(el,k,v){if(el.style.getPropertyValue(k)!==v||el.style.getPropertyPriority(k)!=='important')el.style.setProperty(k,v,'important');}
  const geometryProps=['position','left','right','top','bottom','width','height','max-width','max-height','min-width','min-height','transform','box-sizing','overflow','margin'];
  const pageProps=['width','max-width','height','max-height','min-width','min-height','margin-left','margin-right','box-sizing','transform','overflow'];
  // Choose one independent page root, never body/html or an ancestor of the extension.
  // A transformed root also makes fixed player bars use the reserved content area.
  function pageRoot(host){
    const roots=[...document.body.children].filter(e=>e!==host && !e.contains(host) && !e.shadowRoot && shown(e) && !/^(SCRIPT|STYLE|LINK|IFRAME|NOSCRIPT)$/.test(e.tagName));
    const candidates=roots.filter(e=>e.matches('main,[role="main"],#root,#app,#__next,#app-root,#music-app,ytmusic-app')||e.querySelector('main,[role="main"]'));
    if(candidates.length!==1)return null;
    const r=candidates[0],b=r.getBoundingClientRect(),s=getComputedStyle(r);
    if(s.transform!=='none'||b.width<innerWidth*.65||b.height<innerHeight*.45)return null;
    // Do not pretend docking is non-overlapping if another substantial page surface sits outside this root.
    if(roots.some(e=>e!==r && (()=>{const b=e.getBoundingClientRect();return b.width>innerWidth*.45&&b.height>45;})()))return null;
    return r;
  }
  function release(c){if(c.page){restore(c.page,c.pageStyle);c.page=null;c.pageStyle=null;}}
  function releaseGeometry(c){if(c.fixed){restore(c.fixed,c.fixedStyle);c.fixed=null;c.fixedStyle=null;}}
  function status(c,msg){if(c.status.textContent!==msg)c.status.textContent=msg;}
  function actualMode(target){if(!target)return 'float';const b=target.getBoundingClientRect(),tol=12; if(b.height>=innerHeight*.65&&b.width<=innerWidth*.75){if(Math.abs(b.left)<=tol)return 'left';if(Math.abs(b.right-innerWidth)<=tol)return 'right';}if(b.width>=innerWidth*.75&&Math.abs(b.bottom-innerHeight)<=tol&&b.height<=innerHeight*.7)return 'bottom';return 'float';}
  function resizePage(c,target,mode){
    if(!reserve||mode==='float'||!target||!shown(target)){release(c);return false;}
    const b=target.getBoundingClientRect();const width=Math.ceil(mode==='left'?b.right:innerWidth-b.left),height=Math.ceil(innerHeight-b.top);
    if((mode==='bottom'?(innerHeight-height<240):(innerWidth-width<320))){release(c);status(c,'Not enough room for split view. Choose Float or enlarge the window.');return false;}
    if(c.page&&!c.page.isConnected)release(c);
    if(!c.page){const host=c.root.host||target;const r=pageRoot(host);if(!r){status(c,'Page layout not recognized. Docking remains overlay-only.');return false;}c.page=r;c.pageStyle=snapshot(r,pageProps);}
    const e=c.page;
    put(e,'box-sizing','border-box');put(e,'min-width','0');put(e,'min-height','0');put(e,'transform','translateZ(0)');put(e,'overflow','auto');
    put(e,'width',mode==='bottom'?'100%':`calc(100% - ${width}px)`);put(e,'max-width',mode==='bottom'?'100%':`calc(100% - ${width}px)`);
    put(e,'height',mode==='bottom'?`calc(100dvh - ${height}px)`:'100dvh');put(e,'max-height',mode==='bottom'?`calc(100dvh - ${height}px)`:'100dvh');
    put(e,'margin-left',mode==='left'?`${width}px`:'0px');put(e,'margin-right','0px');
    const r=e.getBoundingClientRect(); const fits=mode==='bottom'?r.bottom<=b.top+2:mode==='left'?r.left>=b.right-2:r.right<=b.left+2;
    if(!fits){release(c);status(c,'The page could not be resized safely. Use Float or turn off space reservation.');return false;}
    status(c,'Page space reserved.');return true;
  }
  const modes=[['float','Float'],['left','Dock left'],['right','Dock right'],['bottom','Dock bottom']];
  const directions=['n','ne','e','se','s','sw','w','nw'];
  function dockIcon(mode){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('width','18');svg.setAttribute('height','18');
    const rect=(x,y,w,h,fill)=>{const e=document.createElementNS(svg.namespaceURI,'rect');for(const [k,v] of Object.entries({x,y,width:w,height:h,rx:2,fill,stroke:'currentColor','stroke-width':1.5}))e.setAttribute(k,v);svg.append(e);};
    rect(3,4,18,16,'none');if(mode==='float')rect(9,8,10,10,'none');else if(mode==='left')rect(3,4,6,16,'currentColor');else if(mode==='right')rect(15,4,6,16,'currentColor');else rect(3,14,18,6,'currentColor');return svg;
  }
  function nativeOption(native,mode){return [...native.options].find(o=>(modeOf(o.textContent)||modeOf(o.value))===mode);}
  function activate(c,mode){
    c.popup.hidePopover?.();const native=nativePosition(c.root===document?c.scope:c.root);const opt=native&&nativeOption(native,mode);
    if(native&&!opt)return;
    if(native){native.value=opt.value;native.dispatchEvent(new Event('input',{bubbles:true,composed:true}));native.dispatchEvent(new Event('change',{bubbles:true,composed:true}));}
    else{revision++;preference=mode;save(layoutKey,preference);}
    sync(c);
  }
  function nativeLabel(native){const l=native?.closest('label');return l&&l.querySelectorAll('select,input,button,textarea').length===1?l:null;}
  function updateDock(c,native,target,mode){
    // Keep the original control alive for its own listeners. Only replace its visible UI if every option is represented.
    if(c.native&&c.native!==native){c.native.removeAttribute('data-cue-dock-replaced');c.nativeLabel?.removeAttribute('data-cue-dock-replaced');c.native=null;c.nativeLabel=null;}
    if(native){c.native=native;const known=[...native.options].every(o=>modeOf(o.textContent)||modeOf(o.value)||/reset/i.test(o.textContent));const l=nativeLabel(native);if(c.nativeLabel&&c.nativeLabel!==l)c.nativeLabel.removeAttribute('data-cue-dock-replaced');c.nativeLabel=l;if(known){native.setAttribute('data-cue-dock-replaced','');l?.setAttribute('data-cue-dock-replaced','');}else{native.removeAttribute('data-cue-dock-replaced');l?.removeAttribute('data-cue-dock-replaced');}}
    const reset=native&&[...native.options].find(o=>/reset/i.test(o.textContent));c.reset.hidden=!reset;
    for(const [key,button] of c.dockButtons){const opt=native&&nativeOption(native,key);button.disabled=!target||(native?(!opt||opt.disabled||native.disabled):false);button.setAttribute('aria-pressed',String(mode===key));}
  }
  function bounds(r){const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);const width=Math.min(w,Math.max(Math.min(320,w),r.width)),height=Math.min(h,Math.max(Math.min(240,h),r.height));return {left:Math.max(0,Math.min(w-width,r.left)),top:Math.max(0,Math.min(h-height,r.top)),width,height};}
  function resized(r,dir,dx,dy){
    const minW=Math.min(320,innerWidth),minH=Math.min(240,innerHeight);let l=r.left,t=r.top,right=r.left+r.width,bottom=r.top+r.height;
    if(dir.includes('w'))l=Math.max(0,Math.min(right-minW,l+dx));if(dir.includes('e'))right=Math.min(innerWidth,Math.max(l+minW,right+dx));
    if(dir.includes('n'))t=Math.max(0,Math.min(bottom-minH,t+dy));if(dir.includes('s'))bottom=Math.min(innerHeight,Math.max(t+minH,bottom+dy));return bounds({left:l,top:t,width:right-l,height:bottom-t});
  }
  function writeRect(target,r){for(const [k,v] of Object.entries({left:r.left+'px',top:r.top+'px',right:'auto',bottom:'auto',width:r.width+'px',height:r.height+'px','min-width':'0','min-height':'0','max-width':'100vw','max-height':'100dvh','box-sizing':'border-box',transform:'none',margin:'0'}))target.style.setProperty(k,v);}
  function removeHandles(c){if(c.handles){for(const e of c.handles){e.cueCancelResize?.();e.remove();}c.handles=null;c.resizeTarget=null;}}
  function installHandles(c,target,enabled){
    if(!enabled||!target||!shown(target)){removeHandles(c);return;}
    if(c.resizeTarget===target&&c.handles?.every(e=>e.isConnected))return;
    removeHandles(c);c.resizeTarget=target;c.handles=[];
    const mount=target===c.root.host?c.root:target;
    for(const dir of directions){const e=document.createElement('div');e.className='cue-resize-handle cue-resize-'+dir;e.setAttribute('aria-label','Resize window '+({n:'top',ne:'top right',e:'right',se:'bottom right',s:'bottom',sw:'bottom left',w:'left',nw:'top left'}[dir]));e.title=e.getAttribute('aria-label');e.tabIndex=dir.length===1?0:-1;e.setAttribute('role','button');
      let drag=null;
      const move=ev=>{if(!drag||ev.pointerId!==drag.id)return;ev.preventDefault();ev.stopImmediatePropagation();writeRect(target,resized(drag.r,dir,ev.clientX-drag.x,ev.clientY-drag.y));};
      const finish=ev=>{if(ev?.pointerId!==undefined&&drag&&ev.pointerId!==drag.id)return;drag=null;window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finish,true);window.removeEventListener('pointercancel',finish,true);window.removeEventListener('blur',finish);};
      e.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ev.preventDefault();ev.stopImmediatePropagation();finish();drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,r:bounds(target.getBoundingClientRect())};window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',finish,true);window.addEventListener('pointercancel',finish,true);window.addEventListener('blur',finish);});
      e.cueCancelResize=finish;
      e.addEventListener('keydown',ev=>{const delta={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[ev.key];if(!delta)return;ev.preventDefault();ev.stopPropagation();writeRect(target,resized(bounds(target.getBoundingClientRect()),dir,...delta));});
      mount.append(e);c.handles.push(e);
    }
  }
  function sync(c){
    if(!c.toolbar.isConnected){release(c);releaseGeometry(c);removeHandles(c);c.native?.removeAttribute('data-cue-dock-replaced');c.nativeLabel?.removeAttribute('data-cue-dock-replaced');window.removeEventListener('resize',c.onResize);c.style?.remove();contexts.delete(c.root);return;}
    if(!shown(c.anchor)){release(c);removeHandles(c);if(c.popup.matches(':popover-open'))c.popup.hidePopover();return;}
    if(c.reserve.checked!==reserve)c.reserve.checked=reserve;
    const native=nativePosition(c.root===document?c.scope:c.root);const target=fixedAncestor(c.anchor);
    // Existing docking controls continue to own docked geometry; icon buttons dispatch their original events.
    const requested=native?(modeOf(native.selectedOptions[0]?.textContent)||modeOf(native.value)||'float'):preference;
    updateDock(c,native,target,requested);
    const small=requested==='bottom'?innerHeight<500:innerWidth<700;
    if(native){releaseGeometry(c);const actual=actualMode(target);const mode=requested===actual?requested:'float';installHandles(c,target,requested==='float'&&!!target&&(target.getBoundingClientRect().width<innerWidth-2||target.getBoundingClientRect().height<innerHeight-2));if(!resizePage(c,target,mode)){if(!reserve)status(c,'Overlay mode.');else if(mode==='float')status(c,requested==='float'?'Floating window. Drag any edge or corner to resize.':'Waiting for the native dock layout.');}return;}
    if(!target){release(c);releaseGeometry(c);removeHandles(c);status(c,'Docking is unavailable for this window layout.');return;}
    if(requested==='float'||small){release(c);releaseGeometry(c);installHandles(c,target,true);status(c,requested==='float'?'Floating window. Drag any edge or corner to resize.':'Window too small for split view; floating until resized.');return;}
    removeHandles(c);
    if(c.fixed!==target){releaseGeometry(c);c.fixed=target;c.fixedStyle=snapshot(target,geometryProps);}
    const bottom=preference==='bottom';const sideWidth=Math.min(460,Math.max(300,Math.floor(innerWidth*.36)));
    put(target,'position','fixed');put(target,'box-sizing','border-box');put(target,'transform','none');put(target,'margin','0');put(target,'min-width','0');put(target,'min-height','0');
    put(target,'left',bottom||preference==='left'?'0px':'auto');put(target,'right',bottom||preference==='right'?'0px':'auto');put(target,'top',bottom?'auto':'0px');put(target,'bottom','0px');
    put(target,'width',bottom?'100vw':sideWidth+'px');put(target,'max-width','100vw');put(target,'height',bottom?'42dvh':'100dvh');put(target,'max-height','100dvh');put(target,'overflow','auto');
    if(!resizePage(c,target,preference)){if(!reserve)status(c,'Docked overlay; page reservation disabled.');else{releaseGeometry(c);installHandles(c,target,true);}}
  }
  const css=`
  [data-cue-appearance]{color-scheme:var(--cue-theme-scheme);color:var(--cue-theme-ink)!important;background:var(--cue-theme-bg)!important;--bg:var(--cue-theme-bg);--surface:var(--cue-theme-surface);--surface2:var(--cue-theme-surface2);--line:var(--cue-theme-line);--ink:var(--cue-theme-ink);--muted:var(--cue-theme-muted);--accent:var(--cue-theme-accent);--focus:var(--cue-theme-focus);--text:var(--cue-theme-ink);--border:var(--cue-theme-line);--panel-bg:var(--cue-theme-bg);--on:var(--cue-theme-on);min-width:0;scrollbar-color:var(--cue-theme-line) var(--cue-theme-bg)}
  [data-cue-appearance] :where(section,fieldset,article,[role=tabpanel],.pane,.card,.panel,.window,.workspace,.log,.logs,pre,table){background-color:var(--cue-theme-surface)!important;border-color:var(--cue-theme-line)!important;min-width:0}
  [data-cue-appearance] :where(h1,h2,h3,h4,h5,h6,legend,div,span,p,label,strong,small,th,td,summary,pre,code){color:var(--cue-theme-ink)!important}
  [data-cue-appearance] :where(label,small,.muted,.hint,.help,.caption,.subtitle){color:var(--cue-theme-muted)!important}
  [data-cue-appearance] :where(a){color:var(--cue-theme-accent)!important}
  [data-cue-appearance] :where(input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,select,button){background:var(--cue-theme-surface2)!important;color:var(--cue-theme-ink)!important;border-color:var(--cue-theme-line)!important;max-width:100%;box-sizing:border-box;accent-color:var(--cue-theme-accent)}
  [data-cue-appearance] :where(input,textarea)::placeholder{color:var(--cue-theme-muted)!important;opacity:1}
  [data-cue-appearance] :where(input[type=checkbox],input[type=radio],input[type=range],progress){accent-color:var(--cue-theme-accent)}
  [data-cue-appearance] :where(button.primary,button[data-primary],button[aria-selected=true],[role=tab][aria-selected=true]){background:var(--cue-theme-accent)!important;color:var(--cue-theme-on)!important;border-color:var(--cue-theme-accent)!important}
  [data-cue-appearance] :where(button.primary,button[data-primary],button[aria-selected=true]) :where(span,svg){color:var(--cue-theme-on)!important}
  [data-cue-appearance] :where([role=alert],.warn,.warning,.error,.danger){color:var(--cue-theme-warn)!important}
  [data-cue-appearance] :where(button:disabled,input:disabled,select:disabled){opacity:.55;cursor:not-allowed}
  [data-cue-appearance] :where(button,input,select,textarea,a,summary,[tabindex]):focus-visible{outline:2px solid var(--cue-theme-focus)!important;outline-offset:2px}
  [data-cue-appearance] :where(button,select){overflow-wrap:anywhere}
  [data-cue-appearance] :where(textarea,pre){max-width:100%;overflow:auto;box-sizing:border-box}
  [data-cue-dock-replaced]{display:none!important}
  .cue-shared-settings{box-sizing:border-box;display:inline-flex;align-items:center;gap:5px;flex:0 1 auto;min-width:0;max-width:100%;flex-wrap:wrap;font:12px/1.4 system-ui,sans-serif;cursor:default;vertical-align:middle}
  .cue-titlebar-actions{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;max-width:100%}
  .cue-dock-group{display:inline-flex;gap:2px;align-items:center;padding:2px;border:1px solid var(--cue-theme-line);border-radius:9px;background:var(--cue-theme-surface)!important;flex:0 0 auto}
  [data-cue-appearance] .cue-shared-settings button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:28px;width:auto;height:30px;padding:4px 6px;border:1px solid transparent!important;border-radius:6px;cursor:pointer;line-height:1;flex:none}
  [data-cue-appearance] .cue-dock-group button{width:30px;padding:4px;background:transparent!important}
  [data-cue-appearance] .cue-dock-group button[aria-pressed=true]{background:var(--cue-theme-accent)!important;color:var(--cue-theme-on)!important}
  [data-cue-appearance] .cue-dock-group button[aria-pressed=true] svg{color:var(--cue-theme-on)!important}
  [data-cue-appearance] .cue-shared-settings button:hover:not(:disabled){border-color:var(--cue-theme-accent)!important}
  .cue-appearance-trigger svg{width:18px;height:18px;flex:none}
  .cue-settings-controls{box-sizing:border-box;position:fixed;inset:auto;margin:0;padding:14px;width:280px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);overflow:auto;border:1px solid var(--cue-theme-line);border-radius:12px;background:var(--cue-theme-surface)!important;color:var(--cue-theme-ink)!important;box-shadow:0 12px 36px #0005;z-index:2147483647;font:13px/1.4 system-ui,sans-serif}
  .cue-settings-controls:not(:popover-open){display:none}
  .cue-settings-controls:popover-open{display:grid;gap:12px}
  .cue-settings-controls label{display:flex;align-items:center;gap:8px;min-width:0;font-weight:600;flex-wrap:wrap}
  .cue-settings-controls select{min-height:34px;min-width:0;width:100%;padding:5px 8px;border:1px solid var(--cue-theme-line);border-radius:7px;font:inherit}
  .cue-status{font-size:11px;line-height:1.4;color:var(--cue-theme-muted)!important;overflow-wrap:anywhere}
  .cue-shared-settings [hidden],.cue-settings-controls [hidden]{display:none!important}
  .cue-resize-handle{position:absolute!important;z-index:2147483646!important;touch-action:none;user-select:none;background:transparent!important;padding:0!important;margin:0!important;border:0!important;box-sizing:border-box!important}
  .cue-resize-n,.cue-resize-s{left:12px;right:12px;height:7px;cursor:ns-resize}.cue-resize-n{top:0}.cue-resize-s{bottom:0}
  .cue-resize-e,.cue-resize-w{top:12px;bottom:12px;width:7px;cursor:ew-resize}.cue-resize-e{right:0}.cue-resize-w{left:0}
  .cue-resize-ne,.cue-resize-nw,.cue-resize-se,.cue-resize-sw{width:12px;height:12px}.cue-resize-ne{top:0;right:0;cursor:nesw-resize}.cue-resize-nw{top:0;left:0;cursor:nwse-resize}.cue-resize-se{bottom:0;right:0;cursor:nwse-resize}.cue-resize-sw{bottom:0;left:0;cursor:nesw-resize}
  .cue-resize-handle:hover,.cue-resize-handle:focus-visible{background:var(--cue-theme-accent,#75e4d4)!important;opacity:.65;outline:1px solid var(--cue-theme-focus,#75e4d4)}
  `;
  function attach(root,anchor){
    if(!anchor?.parentNode||contexts.has(root))return;
    let scope=anchor.parentElement||root.host;
    // Prefer the ancestor containing the common app header, not just one tool's tab body.
    for(let e=scope;e&&e!==document.body&&e!==document.documentElement;e=e.parentElement){if(e.querySelector('header,[role=banner]')||[...e.children].some(x=>/crate\s*&\s*cue/i.test(x.textContent||'')&&(x.textContent||'').length<120)){scope=e;break;}}
    if(!scope||scope===document.body||scope===document.documentElement)return;
    scope.setAttribute('data-cue-appearance','');const style=document.createElement('style');style.textContent=scope===root.host?css.replaceAll('[data-cue-appearance]',':host([data-cue-appearance])').replace('background:var(--cue-theme-bg)!important;',''):css;(root===document?scope:root).append(style);
    const toolbar=document.createElement('div');toolbar.className='cue-shared-settings';toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Window and appearance controls');
    const group=document.createElement('div');group.className='cue-dock-group';group.setAttribute('role','group');group.setAttribute('aria-label','Window position');const dockButtons=new Map();
    for(const [mode,name] of modes){const b=document.createElement('button');b.type='button';b.title=name;b.setAttribute('aria-label',name);b.setAttribute('aria-pressed','false');b.dataset.cueDock=mode;b.append(dockIcon(mode));group.append(b);dockButtons.set(mode,b);}
    const summary=document.createElement('button');summary.type='button';summary.className='cue-appearance-trigger';summary.title='Appearance & layout';summary.setAttribute('aria-label','Appearance & layout');summary.setAttribute('aria-expanded','false');
    summary.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.2 2.2m9.8 9.8 2.2 2.2M4.9 19.1l2.2-2.2m9.8-9.8 2.2-2.2"/></svg>';
    const controls=document.createElement('div');controls.className='cue-settings-controls';controls.setAttribute('popover','auto');controls.setAttribute('aria-label','Appearance & layout');
    const label=(caption,el)=>{const l=document.createElement('label');l.append(document.createTextNode(caption),el);return l;};
    const themeSelect=document.createElement('select');for(const [k,[n]] of Object.entries(themes)){const o=document.createElement('option');o.value=k;o.textContent=n;themeSelect.append(o);}themeSelect.id='cue-shared-theme';
    const reserveCheck=document.createElement('input');reserveCheck.type='checkbox';reserveCheck.checked=reserve;reserveCheck.id='cue-reserve-space';const message=document.createElement('div');message.className='cue-status';message.setAttribute('role','status');
    const heading=document.createElement('strong');heading.textContent='Appearance & layout';const reset=document.createElement('button');reset.type='button';reset.textContent='Reset window position';reset.hidden=true;
    controls.append(heading,label('Theme',themeSelect),label('Reserve page space',reserveCheck),reset,message);toolbar.append(group,summary,controls);
    const native=nativePosition(root===document?scope:root);const header=scope.querySelector('header,[role=banner]');
    // Place beside the existing docking control; otherwise append to the recognized title bar. Fallback above tabs only when no header can be identified.
    const dockAnchor=nativeLabel(native)||native;
    if(dockAnchor?.parentNode)dockAnchor.parentNode.insertBefore(toolbar,dockAnchor);
    else if(header&&!header.contains(anchor))header.append(toolbar);
    else anchor.parentNode.insertBefore(toolbar,anchor);
    const c={root,scope,anchor,toolbar,summary,theme:themeSelect,dockButtons,popup:controls,reset,reserve:reserveCheck,status:message,page:null,fixed:null,style};contexts.set(root,c);
    // Do not start the native title-bar drag from interactive controls.
    for(const type of ['pointerdown','mousedown','touchstart','click','dblclick'])toolbar.addEventListener(type,e=>e.stopPropagation());
    for(const [mode,b] of dockButtons)b.addEventListener('click',()=>activate(c,mode));
    function positionPopup(){const b=summary.getBoundingClientRect(),width=Math.min(280,innerWidth-16);controls.style.left=Math.max(8,Math.min(innerWidth-width-8,b.right-width))+'px';const h=controls.getBoundingClientRect().height;controls.style.top=Math.max(8,Math.min(innerHeight-h-8,b.bottom+6))+'px';}
    summary.addEventListener('click',()=>{if(controls.matches(':popover-open'))controls.hidePopover();else{controls.showPopover();positionPopup();}});
    controls.addEventListener('toggle',()=>{const open=controls.matches(':popover-open');summary.setAttribute('aria-expanded',String(open));if(open)positionPopup();});
    c.onResize=()=>{if(controls.matches(':popover-open'))positionPopup();if(c.resizeTarget&&shown(c.resizeTarget)){const r=c.resizeTarget.getBoundingClientRect();if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)writeRect(c.resizeTarget,bounds(r));}};window.addEventListener('resize',c.onResize);
    reset.addEventListener('click',()=>{const n=nativePosition(root===document?scope:root),o=n&&[...n.options].find(o=>/reset/i.test(o.textContent));if(o){n.value=o.value;n.dispatchEvent(new Event('change',{bubbles:true,composed:true}));sync(c);}});
    themeSelect.addEventListener('change',()=>setTheme(themeSelect.value));reserveCheck.addEventListener('change',()=>{revision++;reserve=reserveCheck.checked;save(dockKey,reserve);sync(c);});
    applyPalette(c);sync(c);
  }
  function discover(){
    for(const c of [...contexts.values()])sync(c);
    // Only recognized extension-owned open shadow roots; never attach to ordinary page controls.
    for(const host of document.querySelectorAll('body > *,[id*="cue" i],[id*="amazon-music" i]')){
      const root=host.shadowRoot;if(!root||contexts.has(root)||!/crate\s*&\s*cue/i.test(root.textContent||''))continue;
      const ts=[...root.querySelectorAll('button,[role=tab]')];const a=ts.find(e=>/^(album urls|album collector)$/.test(clean(e.textContent))),b=ts.find(e=>/^(playlist text|playlist builder|playlist importer|link queue)$/.test(clean(e.textContent)));
      if(a&&b){let common=a.parentElement;while(common&&!common.contains(b))common=common.parentElement;if(common&&common.querySelectorAll('button,[role=tab]').length<=12){attach(root,common);continue;}}
      // Multi-pane layouts: find the common workspace without moving any original controls.
      const hs=[...root.querySelectorAll('h1,h2,h3,h4,h5,[role=heading],legend,strong,span,div')].filter(e=>!e.closest('button,[role=tab]')&&/^(album urls|album collector|playlist text|playlist builder|playlist importer|link queue)$/.test(clean(e.textContent)));
      const x=hs.find(e=>/album/.test(clean(e.textContent))),y=hs.find(e=>/playlist|link queue/.test(clean(e.textContent)));if(x&&y){let common=x.parentElement;while(common&&!common.contains(y))common=common.parentElement;if(common&&common.parentElement)attach(root,common);}
    }
  }
  globalThis.CueAppearance={attach,setTheme,themes};
  try{const v=revision;Promise.resolve(stored?.get([themeKey,oldKey,dockKey,layoutKey])).then(x=>{if(!x||revision!==v)return;const t=x[themeKey]||x[oldKey];if(Object.hasOwn(themes,t)){theme=t;if(!x[themeKey])save(themeKey,theme);}if(typeof x[dockKey]==='boolean')reserve=x[dockKey];if(['float','left','right','bottom'].includes(x[layoutKey]))preference=x[layoutKey];for(const c of contexts.values()){applyPalette(c);sync(c);}}).catch(()=>{});}catch{}
  try{chrome.storage?.onChanged?.addListener((changes,area)=>{if(area!=='local')return;if(Object.hasOwn(themes,changes[themeKey]?.newValue))theme=changes[themeKey].newValue;if(typeof changes[dockKey]?.newValue==='boolean')reserve=changes[dockKey].newValue;const l=changes[layoutKey]?.newValue;if(['float','left','right','bottom'].includes(l))preference=l;for(const c of contexts.values()){applyPalette(c);sync(c);}});}catch{}
  media.addEventListener?.('change',()=>{if(theme==='system')for(const c of contexts.values())applyPalette(c);});
  setInterval(discover,500);window.addEventListener('resize',discover);window.addEventListener('pagehide',()=>{for(const c of contexts.values()){release(c);releaseGeometry(c);removeHandles(c);}});
  discover();
})();

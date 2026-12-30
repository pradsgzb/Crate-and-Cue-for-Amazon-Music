'use strict';

function dockPanes(page, key) {
  const cards = [...page.querySelectorAll('.field-card')];
  const ids = new Map(cards.map(card => [card.querySelector('label').htmlFor, card]));
  const original = [...ids.keys()];
  const stacks = [0, 1].map(() => {
    const column = document.createElement('div');
    column.className = 'dock-stack';
    return column;
  });
  const divider = document.createElement('div');
  divider.className = 'column-divider';
  divider.tabIndex = 0;
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-label', 'Resize pane columns');
  divider.setAttribute('aria-orientation', 'vertical');
  divider.setAttribute('aria-valuemin', '25'); divider.setAttribute('aria-valuemax', '75');
  page.append(stacks[0], divider, stacks[1]);
  let ratio = 47;
  function split(value) {
    ratio = Math.max(25, Math.min(75, Math.round(value)));
    page.style.setProperty('--left', ratio + 'fr');
    page.style.setProperty('--right', (100 - ratio) + 'fr');
    divider.setAttribute('aria-valuenow', String(ratio));
  }
  function save() {
    const columns = stacks.map(stack => [...stack.children].map(card => card.dataset.pane));
    cuePrefs.setItem(key, JSON.stringify({columns, ratio}));
  }
  function reset() {
    original.forEach((id, i) => stacks[i === 0 ? 0 : 1].append(ids.get(id)));
    split(47); cuePrefs.removeItem(key);
  }
  for (const [id, card] of ids) {
    card.dataset.pane = id;
    const heading = card.querySelector('.field-heading');
    const title = heading.querySelector('label').textContent;
    const grip = document.createElement('button');
    grip.type = 'button'; grip.className = 'pane-grip';
    grip.textContent = '⠿'; grip.title = 'Drag to dock or click for pane options';
    grip.setAttribute('aria-label', 'Move ' + title);
    grip.setAttribute('aria-expanded', 'false');
    heading.prepend(grip);
    const tools = document.createElement('div');
    tools.className = 'actions pane-moves'; tools.hidden = true;
    heading.after(tools);
    function menu(show) { tools.hidden = !show; grip.setAttribute('aria-expanded', String(show)); }
    let start, target, moving = false, scroller, frame, pointer;
    grip.onclick = e => {
      if (moving && e.detail) { moving = false; return; }
      menu(tools.hidden);
    };
    tools.onkeydown = e => { if (e.key === 'Escape') { menu(false); grip.focus(); } };
    for (const name of ['Move up', 'Move down', 'Dock left', 'Dock right']) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = name;
      b.onclick = () => {
        const stack = card.parentElement;
        const visible = [...stack.children].filter(c => !c.hidden);
        const index = visible.indexOf(card);
        if (name === 'Move up') visible[index - 1]?.before(card);
        if (name === 'Move down') visible[index + 1]?.after(card);
        if (name === 'Dock left') stacks[0].append(card);
        if (name === 'Dock right') stacks[1].append(card);
        menu(false); grip.focus(); save();
      };
      tools.append(b);
    }
    function locate() {
      if (target) delete target.dataset.drop;
      const under = page.getRootNode().elementFromPoint(pointer.x, pointer.y)?.closest('.field-card');
      target = under && under !== card && page.contains(under) ? under : null;
      if (target) {
        const box = target.getBoundingClientRect();
        target.dataset.drop = pointer.y < box.top + box.height / 2 ? 'before' : 'after';
      }
    }
    function dragFrame() {
      const box = scroller.getBoundingClientRect();
      if (pointer.y < box.top + 24) scroller.scrollTop -= 10;
      else if (pointer.y > box.bottom - 24) scroller.scrollTop += 10;
      locate(); frame = requestAnimationFrame(dragFrame);
    }
    function release() {
      cancelAnimationFrame(frame);
      if (target) delete target.dataset.drop;
      target = null; start = null;
    }
    grip.onpointerdown = e => {
      if (e.button !== 0) return;
      moving = false; start = {x: e.clientX, y: e.clientY};
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove = e => {
      if (!start) return;
      pointer = {x: e.clientX, y: e.clientY};
      if (!moving && Math.hypot(pointer.x - start.x, pointer.y - start.y) >= 5) {
        moving = true; menu(false); scroller = page.parentElement; frame = requestAnimationFrame(dragFrame);
      }
      if (moving) locate();
    };
    grip.onpointerup = e => {
      if (moving) {
        pointer = {x: e.clientX, y: e.clientY}; locate();
        if (target) {
          if (target.dataset.drop === 'before') target.before(card); else target.after(card);
          save();
        }
      }
      release();
    };
    grip.onlostpointercapture = release;
  }
  let prefs;
  try { prefs = JSON.parse(cuePrefs.getItem(key)); } catch { /* Default layout. */ }
  const placed = new Set();
  for (const [i, stack] of stacks.entries()) {
    const column = prefs?.columns?.[i];
    if (!Array.isArray(column)) continue;
    for (const id of column) if (ids.has(id) && !placed.has(id)) { stack.append(ids.get(id)); placed.add(id); }
  }
  original.forEach((id, i) => { if (!placed.has(id)) stacks[i === 0 ? 0 : 1].append(ids.get(id)); });
  split(Number.isFinite(prefs?.ratio) ? prefs.ratio : 47);
  divider.onpointerdown = e => { if (e.button === 0) { e.preventDefault(); divider.setPointerCapture(e.pointerId); } };
  divider.onpointermove = e => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    const box = page.getBoundingClientRect();
    split(100 * (e.clientX - box.left) / box.width);
  };
  divider.onlostpointercapture = save;
  divider.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault(); split(ratio + (e.key === 'ArrowLeft' ? -3 : 3)); save();
  };
  return reset;
}

function workspaceDock(host, shadow, pref, resetPanes) {
  const el = id => shadow.getElementById(id);
  const select = el('dock-side'), rail = el('rail'), title = shadow.querySelector('.brand');
  const preview = el('dock-preview'), mini = el('minimize'), corner = el('corner');
  const sides = ['right','left','bottom','float'];
  const clamp = (n,min,max) => Math.min(Math.max(min,n),Math.max(1,max));
  let side = cuePrefs.getItem(pref+'side');
  if (!sides.includes(side)) side = 'right';
  const settings = {};
  for (const key of ['width','height','x','y','fw','fh']) {
    const value = cuePrefs.getItem(pref+key);
    if (value !== null && Number.isFinite(+value)) settings[key]=+value;
  }
  let minimized = cueSession.getItem('minimized') === 'yes';
  function save() {
    cuePrefs.setItem(pref+'side',side);
    for (const [k,v] of Object.entries(settings)) cuePrefs.setItem(pref+k,Math.round(v));
  }
  function layout() {
    const w = Math.max(1,innerWidth-16), h = Math.max(1,innerHeight-16);
    const bottom = side==='bottom', floating = side==='float';
    const width = minimized ? Math.min(270,w) : bottom ? w :
      clamp(floating ? settings.fw || 500 : settings.width || 428, 316, Math.min(1120,w));
    const height = minimized ? 57 : bottom ? clamp(settings.height || 415,220,h) :
      floating ? clamp(settings.fh || Math.min(730,Math.round(h*.86)),270,h) : h;
    let left = side==='right' ? w-width+8 : 8, top = bottom ? h-height+8 : 8;
    if (floating) {
      left = clamp(settings.x ?? (innerWidth-width)/2,8,w-width+8);
      top = clamp(settings.y ?? (innerHeight-height)/2,8,h-height+8);
    }
    Object.assign(host.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',right:'auto',bottom:'auto'});
    host.dataset.dock=side; host.dataset.mini=String(minimized);
    select.value=side;
    rail.hidden = minimized || floating; corner.hidden = minimized || !floating;
    rail.setAttribute('aria-orientation',bottom?'horizontal':'vertical');
    rail.setAttribute('aria-valuenow',String(bottom?height:width));
    rail.setAttribute('aria-valuemax',String(bottom?h:w));
    mini.title = minimized ? 'Restore' : 'Minimize';
    mini.setAttribute('aria-label',mini.title);
    mini.setAttribute('aria-expanded',String(!minimized));
    mini.textContent=minimized?'□':'−';
  }
  function minimize(value) {
    minimized=value;
    cueSession.setItem('minimized',value?'yes':'no');
    layout();
  }
  mini.onclick = () => minimize(!minimized);
  select.onchange = () => {
    if (select.value==='reset') {
      resetPanes();
      for (const k of Object.keys(settings)) {delete settings[k]; cuePrefs.removeItem(pref+k);}
      side='right';
    } else side=select.value;
    save(); layout();
  };
  function drag(handle, move, end = save) {
    let start;
    handle.onpointerdown = e => {
      if (e.button!==0 || start) return;
      e.preventDefault();
      start={x:e.clientX,y:e.clientY,rect:host.getBoundingClientRect(),side,pointer:e.pointerId};
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove = e => {
      if (!start || e.pointerId!==start.pointer) return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if (!start.moved && Math.hypot(dx,dy)<4) return;
      start.moved=true; move(start,dx,dy,e); layout();
    };
    handle.onlostpointercapture = () => {
      if (start?.moved) end();
      start=null;
    };
  }
  let edge;
  drag(title,(start,dx,dy,e)=>{
    const rect=start.rect;
    if (side!=='float' && !minimized) {
      settings.fw = side==='bottom'?Math.min(rect.width,660):rect.width;
      settings.fh = Math.min(rect.height,innerHeight*.85);
    }
    side='float';
    settings.x = e.clientX-Math.min(start.x-rect.left,(settings.fw||rect.width)-40);
    settings.y = rect.top + dy;
    const near=[['left',e.clientX],['right',innerWidth-e.clientX],['bottom',innerHeight-e.clientY]].sort((a,b)=>a[1]-b[1])[0];
    edge=near[1]<=28 && !minimized ? near[0] : null;
    preview.hidden=!edge;
    if (edge) preview.dataset.edge=edge;
  },()=>{
    if (edge) side=edge;
    edge=null; preview.hidden=true; save(); layout();
  });
  title.ondblclick = () => minimize(!minimized);
  drag(rail,({rect},dx,dy)=>{
    if (side==='bottom') settings.height=clamp(rect.height-dy,220,innerHeight-16);
    else settings.width=clamp(rect.width+(side==='left'?dx:-dx),316,innerWidth-16);
  });
  drag(corner,({rect},dx,dy)=>{
    settings.x=rect.left; settings.y=rect.top;
    settings.fw=clamp(rect.width+dx,316,innerWidth-8-rect.left);
    settings.fh=clamp(rect.height+dy,270,innerHeight-8-rect.top);
  });
  for (const handle of [title,rail,corner]) handle.onkeydown=e=>{
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const rect=host.getBoundingClientRect(), step=e.shiftKey?40:12;
    const dx=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0;
    const dy=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0;
    if (handle===title) {
      if (side!=='float') {settings.fw=Math.min(rect.width,620); settings.fh=Math.min(rect.height,innerHeight*.85);}
      side='float'; settings.x=rect.left+dx; settings.y=rect.top+dy;
    } else if (handle===corner) {settings.fw=rect.width+dx; settings.fh=rect.height+dy;}
    else if (side==='bottom') settings.height=rect.height-dy;
    else settings.width=rect.width+(side==='left'?dx:-dx);
    layout(); save();
  };
  window.addEventListener('resize',layout);
  layout();
  const open = restore => {if (restore && minimized) minimize(false); else layout();};
  open.minimize = minimize;
  open.resizeFloating = rect => {
    if(side!=='float'||minimized)return;
    Object.assign(settings,{x:rect.left,y:rect.top,fw:rect.width,fh:rect.height});
    layout();save();
  };
  return open;
}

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
    localStorage.setItem(key, JSON.stringify({columns, ratio}));
  }
  function reset() {
    original.forEach((id, i) => stacks[i === 0 ? 0 : 1].append(ids.get(id)));
    split(47); localStorage.removeItem(key);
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
  try { prefs = JSON.parse(localStorage.getItem(key)); } catch { /* Default layout. */ }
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
  const select = shadow.getElementById('dock-side'), rail = shadow.getElementById('rail');
  const title = shadow.querySelector('.brand'), preview = shadow.getElementById('dock-preview');
  const sides = ['right','left','bottom'];
  let side = localStorage.getItem(pref + 'side');
  if (!sides.includes(side)) side = 'right';
  function sizeKey() { return pref + (side === 'bottom' ? 'height' : 'width'); }
  function resize(size) {
    const bottom = side === 'bottom';
    const available = Math.max(1, (bottom ? innerHeight : innerWidth) - 16);
    const next = Math.min(available, bottom ? available : 1000, Math.max(bottom ? 200 : 275, Math.round(size)));
    host.style[bottom ? 'height' : 'width'] = next + 'px';
    rail.setAttribute('aria-valuenow', String(next));
    return next;
  }
  function layout() {
    host.dataset.dock = side;
    select.value = side;
    const bottom = side === 'bottom';
    Object.assign(host.style, {left: side === 'right' ? 'auto' : '8px', right: side === 'left' ? 'auto' : '8px',
      top: bottom ? 'auto' : '8px', bottom: '8px', width: 'auto', height: 'auto'});
    rail.setAttribute('aria-orientation', bottom ? 'horizontal' : 'vertical');
    resize(Number(localStorage.getItem(sizeKey())) || (bottom ? 370 : 392));
  }
  function dock(value) { side = value; localStorage.setItem(pref + 'side', side); layout(); }
  select.onchange = () => {
    if (select.value === 'reset') {
      resetPanes(); localStorage.removeItem(pref + 'width'); localStorage.removeItem(pref + 'height'); dock('right');
    } else dock(select.value);
  };
  rail.onpointerdown = e => { if (e.button === 0) { e.preventDefault(); rail.setPointerCapture(e.pointerId); } };
  rail.onpointermove = e => {
    if (rail.hasPointerCapture(e.pointerId)) resize(side === 'bottom' ? innerHeight - e.clientY - 8 :
      side === 'left' ? e.clientX - 8 : innerWidth - e.clientX - 8);
  };
  rail.onlostpointercapture = () => localStorage.setItem(sizeKey(), rail.getAttribute('aria-valuenow'));
  rail.onkeydown = e => {
    const keys = side === 'bottom' ? ['ArrowDown','ArrowUp'] : side === 'left' ? ['ArrowLeft','ArrowRight'] : ['ArrowRight','ArrowLeft'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    localStorage.setItem(sizeKey(), resize(Number(rail.getAttribute('aria-valuenow')) + (e.key === keys[1] ? 24 : -24)));
  };
  let start, edge;
  title.onpointerdown = e => {
    if (e.button !== 0) return;
    start = [e.clientX, e.clientY]; edge = null;
    title.setPointerCapture(e.pointerId);
  };
  title.onpointermove = e => {
    if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 6) return;
    const nearest = [['left', e.clientX], ['right', innerWidth - e.clientX], ['bottom', innerHeight - e.clientY]].sort((a,b) => a[1]-b[1])[0];
    edge = nearest[1] <= Math.max(60, Math.min(innerHeight, innerWidth) * .16) ? nearest[0] : null;
    preview.hidden = !edge;
    if (edge) preview.dataset.edge = edge;
  };
  title.onpointerup = () => { if (edge) dock(edge); };
  title.onlostpointercapture = () => { start = null; edge = null; preview.hidden = true; };
  window.addEventListener('resize', layout);
  layout();
  return layout;
}

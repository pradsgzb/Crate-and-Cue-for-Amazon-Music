'use strict';

// Walk JSON tokens so braces, commas and escaped quotes inside titles do not
// split an entry. A property selects an array on the root object.
function musicArraySpans(text, property) {
  const tokens = /"(?:\\[\s\S]|[^"\\])*"|[\[\]{},:]|[^\s\[\]{},:"]+/g;
  let depth = 0, target = -1, start = null, last, beforeLast;
  let spans = [];
  for (const m of text.matchAll(tokens)) {
    const token = m[0];
    if (target === depth && (token === ',' || token === ']')) {
      if (start !== null) spans.push([start, last.end]);
      start = null;
      if (token === ']') target = -1;
    } else if (target === depth && start === null) start = m.index;
    if (token === '[' || token === '{') {
      const rootArray = property === undefined && depth === 0;
      const propertyArray = property !== undefined && depth === 1 && last?.token === ':' &&
        beforeLast?.token.startsWith('"') && JSON.parse(beforeLast.token) === property;
      depth++;
      if (token === '[' && (rootArray || propertyArray)) { spans = []; target = depth; start = null; }
    } else if (token === ']' || token === '}') depth--;
    beforeLast = last;
    last = {token, end: m.index + token.length};
  }
  return spans;
}

function activeInput(field) {
  const preview = document.createElement('pre');
  preview.className = 'active-input';
  preview.tabIndex = 0;
  preview.setAttribute('role', 'textbox');
  preview.setAttribute('aria-readonly', 'true');
  preview.setAttribute('aria-multiline', 'true');
  preview.setAttribute('aria-label', field.labels?.[0]?.textContent || field.id);
  preview.hidden = true;
  field.after(preview);
  let previous, mark;
  function reveal() {
    if (!mark || !preview.clientHeight) return;
    const box = preview.getBoundingClientRect(), current = mark.getBoundingClientRect();
    if (current.top < box.top || current.bottom > box.bottom)
      preview.scrollTop += current.top - box.top - Math.max(0, (preview.clientHeight - current.height) / 2);
  }
  new ResizeObserver(reveal).observe(preview);
  return (text, range, failures) => {
    if (failures?.length) {
      const nodes = document.createDocumentFragment();
      let end = 0;
      for (const {span, reason} of failures) {
        const item = document.createElement('mark');
        item.className = 'failed-song';
        item.textContent = text.slice(...span);
        item.title = reason;
        item.setAttribute('aria-label', item.textContent + ' — ' + reason);
        nodes.append(text.slice(end, span[0]), item);
        end = span[1];
      }
      preview.replaceChildren(nodes, text.slice(end));
      field.hidden = true; preview.hidden = false;
      previous = null; mark = preview.querySelector('mark');
      reveal();
      return;
    }
    if (!range) {
      field.hidden = false; preview.hidden = true; previous = null; mark = null;
      if (preview.firstChild) preview.replaceChildren();
      return;
    }
    if (previous?.text === text && previous.start === range[0] && previous.end === range[1]) return;
    previous = {text, start: range[0], end: range[1]};
    mark = document.createElement('mark');
    mark.setAttribute('aria-current', 'step');
    mark.textContent = text.slice(...range);
    preview.replaceChildren(text.slice(0, range[0]), mark, text.slice(range[1]));
    field.hidden = true; preview.hidden = false;
    reveal();
  };
}

function runProgress(bar, label, done, total) {
  const hidden = !total;
  bar.hidden = label.hidden = hidden;
  if (hidden) return;
  bar.max = total;
  bar.value = done;
  const text = Math.round(100 * done / total) + '% · ' + done + ' of ' + total + ' processed';
  label.textContent = text;
  bar.setAttribute('aria-valuetext', text);
}

// Keep the reading position across the collector's same-tab page loads.
function followingLog(area) {
  const key = 'amazonMusic.logPosition.' + area.id;
  let run = '', pinned = null;
  function restore() {
    if (area.clientHeight && area.value) area.scrollTop = pinned ?? area.scrollHeight;
  }
  area.addEventListener('scroll', () => {
    if (!run || !area.clientHeight || !area.value) return;
    pinned = area.scrollHeight - area.clientHeight - area.scrollTop <= 4 ? null : area.scrollTop;
    if (pinned === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({run, top: pinned}));
  });
  new ResizeObserver(restore).observe(area);
  return (text, id) => {
    if (run !== id) {
      run = id; pinned = null;
      try {
        const old = JSON.parse(sessionStorage.getItem(key));
        if (old?.run === id && Number.isFinite(old.top)) pinned = old.top;
      } catch { /* Ignore invalid scroll preferences. */ }
    }
    if (!text && run) { pinned = null; sessionStorage.removeItem(key); }
    if (area.value !== text) { area.value = text; restore(); }
  };
}

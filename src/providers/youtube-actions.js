/* Native YouTube Music controls. All writes follow a confirmed user action.
   A helper document may belong to the separate, same-origin verification tab. */
(() => {
  'use strict';
  if (globalThis.CueProviderActions?.has('youtube')) return;
  const adapter = () => globalThis.CueProviders.get('music.youtube.com');
  const clean = (v) =>
    String(v ?? '')
      .normalize('NFKC')
      .replace(/\s+/gu, ' ')
      .trim();
  const key = (v) => clean(v).toLowerCase();
  const visible = (e) =>
    Boolean(
      e?.isConnected &&
      e.getClientRects().length &&
      !e.closest('[hidden],[inert],[aria-hidden="true"]') &&
      e.ownerDocument.defaultView.getComputedStyle(e).visibility !== 'hidden'
    );
  const enabled = (e) => visible(e) && !e.disabled && !e.closest('[disabled],[aria-disabled="true"]');
  const all = (r, s) => [...r.querySelectorAll(s)].filter(visible);
  const label = (e) => clean(e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent);
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const noop = () => {};
  const one = (list, what) => {
    if (list.length > 1) throw Error('Multiple ' + what + ' found. Resolve the ambiguity in YouTube Music.');
    return list[0];
  };
  const required = (list, what) => {
    const el = one(list, what);
    if (!el) throw Error('Missing ' + what + '. Check the YouTube Music page.');
    return el;
  };
  async function wait(fn, ms = 7000, check = noop, what = 'native control') {
    const until = Date.now() + ms;
    do {
      check();
      const value = fn();
      if (value) return value;
      await delay(125);
    } while (Date.now() < until);
    check();
    throw Error('YouTube Music did not show the expected ' + what + '.');
  }
  function click(e, check = noop) {
    check();
    if (!enabled(e)) throw Error('The requested control is unavailable. Check the player.');
    e.click();
  }
  function setInput(input, value) {
    const w = input.ownerDocument.defaultView;
    const proto =
      input.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
    for (const type of ['input', 'change'])
      input.dispatchEvent(new w.Event(type, { bubbles: true, composed: true }));
  }
  let busy = false;
  async function exclusive(fn) {
    if (busy) throw Error('Another YouTube Music action is in progress.');
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }
  function chip(doc, kind) {
    const title =
      kind === 'album' ? /^(?:albums|show albums? results)$/i : /^(?:songs|show songs? results)$/i;
    return all(
      doc,
      'ytmusic-chip-cloud-chip-renderer,yt-chip-cloud-chip-renderer,ytmusic-chip-cloud-renderer [role="tab"]'
    )
      .map((e) => e.querySelector('a,button,[role="tab"]') || e)
      .find((e) => enabled(e) && (title.test(label(e)) || title.test(clean(e.textContent))));
  }
  function filter(doc, kind, check = noop) {
    const el = chip(doc, kind);
    if (!el || el.closest('[aria-selected="true"],[aria-pressed="true"],[selected]')) return false;
    click(el, check);
    return true;
  }
  const emptyResults = (doc) =>
    all(doc, 'ytmusic-message-renderer,ytmusic-background-promo-renderer,[role="status"],.no-results').filter(
      (e) => /no (?:search )?results|couldn.t find|nothing found/i.test(e.textContent)
    );
  async function waitForResults(doc, kind, check = noop, afterClick = false) {
    const start = Date.now();
    if (afterClick) await delay(600);
    let last = '',
      stable = 0;
    try {
      await wait(
        () => {
          const rows = adapter()
            .snapshot(doc)
            .map((x) => x.record);
          const ready = rows.some((r) => r.type === kind);
          const empty = emptyResults(doc).length > 0;
          if (!empty && !ready && (!rows.length || Date.now() - start < 1800)) return false;
          const ids = JSON.stringify(rows.map((r) => [r.trackId || r.albumId, r.artists, r.year]));
          stable = ids === last ? stable + 1 : 0;
          last = ids;
          return stable >= 3;
        },
        10000,
        check,
        kind + ' results'
      );
    } catch (e) {
      check();
      if (kind === 'album' && typeof albumPage !== 'undefined')
        throw new albumPage.SearchReadError(e.message);
      throw e;
    }
  }

  const pickerSelector =
    'ytmusic-add-to-playlist-renderer,ytmusic-playlist-add-to-renderer,ytmusic-add-to-playlist-dialog-renderer';
  const optionSelector = 'ytmusic-playlist-add-to-option-renderer,ytmusic-add-to-playlist-option-renderer';
  function picker(doc) {
    const options = all(doc, optionSelector);
    const roots = new Set(
      options
        .map((e) => e.closest(pickerSelector) || e.closest('tp-yt-paper-dialog,[role="dialog"]'))
        .filter(Boolean)
    );
    return one([...roots], 'playlist choosers') || one(all(doc, pickerSelector), 'playlist choosers');
  }
  // A hint never handles input. If a browser requires user interaction,
  // the user can operate the actual control in the helper tab.
  function hint(doc, target, message) {
    const note = doc.createElement('div');
    note.setAttribute('role', 'status');
    note.textContent = 'Crate & Cue · ' + message;
    note.style.cssText =
      'position:fixed;z-index:2147483647;bottom:96px;left:50%;transform:translateX(-50%);max-width:75vw;padding:12px 18px;font:600 15px/1.4 system-ui;background:#fff;color:#161616;border-radius:12px;box-shadow:0 4px 20px #0008;pointer-events:none';
    const outline = target.style.outline;
    target.style.outline = '3px solid #38bdf8';
    doc.body.append(note);
    return () => {
      note.remove();
      target.style.outline = outline;
    };
  }

  // Restrict all edits to the music search control. Other dialogs also have
  // fields named #input and unrelated buttons named #button.
  async function prepareSearch(doc, query, check) {
    const w = doc.defaultView;
    const box = await wait(
      () => {
        if (picker(doc) || all(doc, popup).length) return false;
        return one(all(doc, 'ytmusic-search-box[role="search"],ytmusic-search-box[opened]'), 'search boxes');
      },
      4500,
      check,
      'search box with no open playlist menu'
    );
    const field = () =>
      all(box, 'input#input[role="combobox"],input[aria-controls="suggestion-list"]').find(
        (e) => enabled(e) && !e.readOnly
      );
    const initiate = () =>
      all(box, 'button[aria-label="Initiate search" i],.search-button button').find(enabled);
    if (!field() && !box.hasAttribute('opened') && initiate()) click(initiate(), check);
    const input = await wait(field, 3500, check, 'editable song search field');
    const current = () => enabled(input) && !input.readOnly && box.contains(input);
    const focus = () => {
      input.focus({ preventScroll: true });
      if (!current() || doc.activeElement !== input)
        throw Error('The YouTube Music search field could not receive focus.');
    };
    check();
    focus();
    input.click();
    await delay(70);
    check();
    focus();
    input.select();
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    let typed = '';
    const start = Date.now();
    // Native editing creates insertText events. Fall back to an incremental
    // input event only if the browser left the value unchanged.
    for (const char of query) {
      check();
      if (!current() || doc.activeElement !== input || (typed && input.value !== typed))
        throw Error('Search field changed during typing. Stopped before submitting.');
      const prior = input.value;
      if (typed) input.setSelectionRange(typed.length, typed.length);
      try {
        doc.execCommand('insertText', false, char);
      } catch {
        /* Use the input setter below. */
      }
      typed += char;
      if (input.value === prior && prior !== typed) {
        setter.call(input, typed);
        input.dispatchEvent(
          new w.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: char })
        );
      }
      if (input.value !== typed) throw Error('YouTube Music changed the typed query. Search cancelled.');
      // Background-tab timer throttling must not add a second per letter.
      const pause = start + typed.length * 14 - Date.now();
      if (typed !== query && pause > 0) await delay(Math.min(16, pause));
    }
    await delay(110);
    check();
    const ready = () => current() && input.value === query;
    if (!ready()) throw Error('YouTube Music did not keep the typed search text.');
    const submit = () => {
      focus();
      if (input.getAttribute('aria-activedescendant')) return;
      const from = doc.location.href;
      for (const type of ['keydown', 'keypress', 'keyup']) {
        if (!ready() || doc.location.href !== from) break;
        const event = new w.KeyboardEvent(type, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          charCode: type === 'keypress' ? 13 : 0,
          bubbles: true,
          cancelable: true,
          composed: true,
        });
        if (!input.dispatchEvent(event) && type === 'keydown') break;
      }
    };
    const retry = () => {
      const button = initiate();
      if (ready() && button) button.click();
    };
    const prompt = () => {
      if (!ready()) throw Error('The song search text changed before submission.');
      focus();
      return hint(doc, input, 'Press Enter in the highlighted search box to continue.');
    };
    return { submit, retry, prompt };
  }
  const popup =
    'ytmusic-menu-popup-renderer,tp-yt-paper-listbox[role="menu"],ytmusic-popup-container [role="menu"],ytmusic-popup-container [role="listbox"]';
  const menuItemSelector =
    '[role="menuitem"],ytmusic-menu-navigation-item-renderer,ytmusic-menu-service-item-renderer,ytmusic-toggle-menu-service-item-renderer,yt-list-item-view-model';
  const directSelector =
    'button[aria-label="Save to playlist" i],button[title="Save to playlist" i],[role="button"][aria-label="Save to playlist" i]';
  const triggerSelectorForRow =
    'ytmusic-menu-renderer button,ytmusic-menu-renderer [role="button"],button[aria-label="Action menu" i],button[aria-label="More actions" i],button[aria-label="More options" i]';
  class SaveUnavailable extends Error {}
  function menuItems(doc) {
    return [...doc.querySelectorAll(menuItemSelector)].filter((e) => {
      if (!e.closest(popup) || e.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
      // A custom element using display:contents can have no box of its own.
      // Its inner navigation endpoint is intentionally aria-hidden.
      const child = e.querySelector(
        'a#navigation-endpoint,yt-formatted-string,.yt-list-item-view-model__title'
      );
      return (
        visible(e) ||
        Boolean(
          child?.getClientRects().length && doc.defaultView.getComputedStyle(child).visibility !== 'hidden'
        )
      );
    });
  }
  function saveMenuItem(doc, trackId) {
    const controls = menuItems(doc).filter((e) =>
      [label(e), clean(e.textContent), clean(e.querySelector('yt-formatted-string.text')?.textContent)].some(
        (value) => /^save to (?:a )?playlist$/i.test(value)
      )
    );
    const item = one(
      controls.filter((e) => !controls.some((child) => child !== e && e.contains(child))),
      'Save to playlist items'
    );
    if (!item) return;
    const menu = item.closest(popup);
    // The Save item itself has no URL. Check the identifiers supplied by
    // neighboring music actions before opening a chooser for this recording.
    for (const link of menu.querySelectorAll('a[href]')) {
      const owner = link.closest(menuItemSelector);
      if (!owner) continue;
      const href = link.getAttribute('href');
      let id;
      if (/^(?:start mix|start radio)$/i.test(label(owner))) {
        const info = adapter().route(href, doc.location.href);
        if (info?.type === 'tracks') id = info.id;
      } else if (/^view song credits$/i.test(label(owner))) {
        id = href.match(/(?:^|\/)browse\/MPTC([\w-]{11})(?:[?#]|$)/)?.[1];
      }
      if (id && id !== trackId)
        throw Error('The open Action menu belongs to another recording. Save cancelled.');
    }
    return item;
  }
  function mouse(target, type, button = 0) {
    const view = target.ownerDocument.defaultView;
    const rect = target.getBoundingClientRect();
    const EventType = type.startsWith('pointer') ? view.PointerEvent : view.MouseEvent;
    target.dispatchEvent(
      new EventType(type, {
        view,
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: 1,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        button,
        buttons: type.endsWith('down') ? 1 : 0,
        pointerType: 'mouse',
        pointerId: 1,
        isPrimary: true,
      })
    );
  }
  async function requestSave(record, doc, check, log = noop, allowFilter = false) {
    if (record.type !== 'song' || !record.trackId) throw Error('Choose a song with a recording ID.');
    if (picker(doc) || all(doc, popup).length)
      throw Error('Close the existing YouTube Music menu or chooser first.');
    const mounted = () =>
      adapter()
        .snapshot(doc)
        .filter((x) => x.record.trackId === record.trackId && visible(x.element));
    const watch = adapter().watchEntry(doc, record.trackId);
    const matches = mounted();
    const owned = (row, selector) =>
      all(row, selector).filter((el) =>
        watch ? !el.closest(adapter().itemSelector) : el.closest(adapter().itemSelector) === row
      );
    const triggers = (row) =>
      owned(row, triggerSelectorForRow).filter(
        (e) =>
          /^(action menu|more actions|more options|show more actions)$/i.test(label(e)) &&
          !e.querySelector('button')
      );
    // The top card and the Songs shelf can show the same ID. Prefer the
    // row with a dedicated Save control, then an actionable song row.
    const rank = (row) =>
      (owned(row, directSelector).some(enabled) ? 8 : 0) +
      (triggers(row).some(enabled) ? 4 : 0) +
      (row.matches('ytmusic-responsive-list-item-renderer') ? 2 : 0);
    const row = watch?.element || matches.map((x) => x.element).sort((a, b) => rank(b) - rank(a))[0];
    if (!row) throw new SaveUnavailable('The selected recording is no longer on this page.');
    const verifyRow = () => {
      check();
      if (
        !row.isConnected ||
        (watch
          ? adapter().watchEntry(doc, record.trackId)?.element !== row
          : adapter().extract(row, doc.location.href)?.trackId !== record.trackId)
      )
        throw Error('Recording changed before opening Save to playlist.');
    };
    verifyRow();
    const rect = row.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > doc.defaultView.innerHeight)
      row.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    mouse(row, 'pointerover');
    mouse(row, 'mouseover');
    mouse(row, 'mouseenter');
    await delay(150);
    verifyRow();
    const direct = one(
      owned(row, directSelector)
        .filter(enabled)
        .filter((e) => !e.querySelector('button')),
      'Save buttons'
    );
    if (direct) {
      log('Opening the song’s Save to playlist button.');
      click(direct, verifyRow);
    } else {
      const trigger = one(triggers(row).filter(enabled), 'song action menus');
      const idle = () => !picker(doc) && !all(doc, popup).length && !menuItems(doc).length;
      if (trigger) {
        log('Opening the song’s Action menu.');
        mouse(trigger, 'mouseover');
        mouse(trigger, 'mousemove');
        trigger.focus({ preventScroll: true });
        if (idle()) click(trigger, verifyRow);
      }
      const start = Date.now();
      let save,
        step = 0,
        dismiss;
      try {
        while (Date.now() - start < 7500) {
          check();
          if (picker(doc)) {
            log('The playlist chooser opened directly.');
            return 'Save dialog requested. Choose the intended playlist in YouTube Music.';
          }
          save = saveMenuItem(doc, record.trackId);
          if (save) break;
          const elapsed = Date.now() - start;
          if (idle()) {
            verifyRow();
            if (step === 0 && enabled(trigger) && elapsed >= 380) {
              step++;
              // Some renderers anchor to pointer coordinates. Stop as soon
              // as the menu appears, including during the down event.
              for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
                if (!idle() || !enabled(trigger)) break;
                verifyRow();
                mouse(trigger, type);
              }
            } else if (step === 1 && enabled(trigger) && elapsed >= 850) {
              step++;
              log('Trying the same Action menu’s tap handler.');
              const w = doc.defaultView,
                r = trigger.getBoundingClientRect();
              const x = r.left + r.width / 2,
                y = r.top + r.height / 2;
              const sourceEvent = new w.MouseEvent('click', { view: w, clientX: x, clientY: y, detail: 1 });
              trigger.dispatchEvent(
                new w.CustomEvent('tap', {
                  bubbles: true,
                  composed: true,
                  cancelable: true,
                  detail: { x, y, sourceEvent },
                })
              );
            } else if (step < 3 && (!enabled(trigger) || elapsed >= 1400)) {
              step = 3;
              log('No popup appeared. Trying the same song’s context menu.');
              mouse(row, 'contextmenu', 2);
            } else if (step === 3 && elapsed >= 2250 && !dismiss) {
              // The top result and the filtered Songs list can expose
              // different controls. Retry only the original recording ID.
              if (allowFilter && doc.location.pathname === '/search' && filter(doc, 'song', verifyRow)) {
                log('Looking for the same recording’s menu in Songs.');
                try {
                  await waitForResults(doc, 'song', check, true);
                } catch (e) {
                  check();
                  if (e.message.includes('expected song results')) throw new SaveUnavailable(e.message);
                  throw e;
                }
                if (!mounted().length)
                  throw new SaveUnavailable('The same recording was missing from Songs.');
                return requestSave(record, doc, check, log, false);
              }
              if (!enabled(trigger)) break;
              log('Waiting for the highlighted Action menu in the helper tab.');
              dismiss = hint(
                doc,
                trigger,
                'Click the highlighted Action menu for “' + record.title.slice(0, 70) + '”.'
              );
            }
          }
          await delay(110);
        }
      } finally {
        dismiss?.();
      }
      verifyRow();
      if (!save) {
        const names = menuItems(doc)
          .map((e) => label(e).slice(0, 52))
          .filter(Boolean)
          .slice(0, 8);
        throw new SaveUnavailable(
          names.length
            ? 'Save to playlist was missing. Visible menu items included ' + names.join(', ') + '.'
            : 'YouTube Music did not display a readable song menu.'
        );
      }
      if (save.closest('[disabled],[aria-disabled="true"]') || saveMenuItem(doc, record.trackId) !== save)
        throw Error('The Save to playlist menu changed or is disabled.');
      log('Found Save to playlist. Opening the chooser.');
      const endpoint = save.querySelector('a#navigation-endpoint');
      if (
        endpoint &&
        (endpoint.hasAttribute('href') ||
          endpoint.closest('[hidden],[inert],[disabled],[aria-disabled="true"]'))
      )
        throw Error('Unexpected Save to playlist endpoint. No link was followed.');
      (endpoint || save).click();
    }
    return 'Save dialog requested. Choose the intended playlist in YouTube Music.';
  }
  const openSave = (record) => exclusive(() => requestSave(record, document, noop));
  function playlistId(el, doc) {
    const ids = new Set();
    for (const a of [el, ...el.querySelectorAll('a[href],[playlist-id],[data-playlist-id]')]) {
      const route = adapter().route(a.getAttribute('href'), doc.location.href);
      if (route?.type === 'playlists') ids.add(route.id);
      const id = a.getAttribute('playlist-id') || a.getAttribute('data-playlist-id');
      if (id && /^[\w-]+$/.test(id)) ids.add(id);
    }
    return one([...ids], 'playlist IDs for one entry') || '';
  }
  function chooseOption(root, dest, doc) {
    // #top-shelf repeats recent destinations. Only All playlists is
    // authoritative. In this layout the buttons expose titles and changing
    // counts, without a playlist ID or checked state.
    const list = one(all(root, '#playlists'), 'All playlists sections');
    const rows = all(list || root, optionSelector).filter(
      (e) => !e.closest('#top-shelf,ytmusic-carousel-shelf-renderer')
    );
    const named = rows.filter((e) => {
      const title =
        e.querySelector('yt-formatted-string#title,#title,.title') ||
        e.querySelector('#label,yt-formatted-string');
      const button = e.querySelector('button');
      const heading = clean(title?.textContent) || clean(title?.getAttribute('title'));
      if (heading) return key(heading) === key(dest.name);
      const byline = clean(e.querySelector('.byline')?.textContent);
      let accessible = clean(button?.getAttribute('aria-label') || e.getAttribute('aria-label'));
      if (byline && accessible.endsWith(' ' + byline)) accessible = accessible.slice(0, -byline.length - 1);
      return key(accessible || button?.innerText.split('\n')[0]) === key(dest.name);
    });
    const entries = named.map((e) => ({ e, id: playlistId(e, doc) }));
    const byId = entries.filter((o) => o.id === dest.id);
    if (byId.length === 1) return byId[0].e;
    if (entries.length > 1 || (dest.requireId && entries.length))
      throw Error('Ambiguous playlist name. The chooser must identify the intended playlist by ID.');
    if (entries[0]?.id) throw Error('The playlist ID in the chooser differs from the destination.');
    return entries[0]?.e;
  }
  function isSelected(el) {
    const s =
      '[aria-checked="true"],[aria-pressed="true"],[aria-selected="true"],[checked],[is-checked],input:checked';
    if (el.matches('[aria-checked="mixed"]') || el.querySelector('[aria-checked="mixed"]'))
      throw Error('The selected state is ambiguous.');
    return Boolean(el.matches(s) || el.querySelector(s));
  }
  function duplicatePrompt(doc) {
    return all(
      doc,
      'ytmusic-confirm-dialog-renderer,ytmusic-playlist-duplicate-dialog-renderer,[role="alertdialog"],tp-yt-paper-dialog,[role="dialog"]'
    ).find((e) => /already (?:exists|in|added)|duplicate song|add (?:it )?again/i.test(e.textContent));
  }
  async function addSong(record, dest, doc, check, beforeClick, log = noop) {
    return exclusive(async () => {
      await requestSave(record, doc, check, log, true);
      let root;
      try {
        root = await wait(() => picker(doc), 8000, check, 'Save to playlist chooser');
      } catch (e) {
        check();
        if (e.message.includes('expected Save to playlist chooser')) throw new SaveUnavailable(e.message);
        throw e;
      }
      log('Playlist chooser opened. Checking the destination.');
      const option = await wait(
        () => chooseOption(root, dest, doc),
        6000,
        check,
        'exact playlist “' + dest.name + '”'
      );
      await delay(350);
      const recheck = () => {
        check();
        if (picker(doc) !== root || chooseOption(root, dest, doc) !== option || !visible(option))
          throw Error('The playlist chooser changed. No selection made.');
      };
      recheck();
      // Never toggle off a checkbox, even after a late native state update.
      if (isSelected(option)) return 'already selected';
      option.scrollIntoView({ block: 'nearest' });
      const controls = all(option, 'button,[role="checkbox"],input[type="checkbox"],[role="button"]');
      const button =
        one(
          controls.filter((e) => !controls.some((c) => e !== c && e.contains(c))),
          'playlist buttons'
        ) || option;
      if (
        option.closest('#playlists') &&
        button === option &&
        !button.matches('button,[role="button"],[role="checkbox"]')
      )
        throw Error('The playlist button has not loaded. No selection made.');
      if (!enabled(button)) throw Error('The playlist is unavailable for editing.');
      await beforeClick();
      recheck();
      if (isSelected(option)) return 'already selected';
      if (!option.contains(button)) throw Error('Playlist option changed before saving.');
      click(button, recheck);
      let skipped = false;
      await wait(
        () => {
          const duplicate = duplicatePrompt(doc);
          if (duplicate) {
            if (!skipped) {
              const skip = required(
                all(duplicate, 'button,[role="button"]').filter((b) =>
                  /^(?:skip(?: duplicates?)?|cancel|don.t add)$/i.test(label(b))
                ),
                'Skip duplicate button'
              );
              skipped = true;
              click(skip, check);
            }
            return false;
          }
          return skipped || !visible(root) || !visible(option) || isSelected(option);
        },
        6500,
        check,
        'chooser to close or show a checked item'
      );
      // Allow a late duplicate dialog to appear. Never click “Add again”.
      await delay(550);
      check();
      const late = duplicatePrompt(doc);
      if (late && !skipped) {
        const cancel = required(
          all(late, 'button,[role="button"]').filter((b) =>
            /^(?:skip(?: duplicates?)?|cancel|don.t add)$/i.test(label(b))
          ),
          'Skip duplicate button'
        );
        click(cancel, check);
        skipped = true;
      }
      if (!skipped && visible(root) && visible(option) && isSelected(option)) {
        // Checkbox-based pickers can require a separate, explicit commit.
        const done = one(
          all(root, 'button').filter((e) => !e.closest(optionSelector) && /^(?:save|done)$/i.test(label(e))),
          'playlist confirmation buttons'
        );
        if (done) {
          recheck();
          click(done, check);
          await wait(() => !visible(root), 6000, check, 'playlist confirmation to close');
        }
      }
      return skipped ? 'duplicate skipped' : 'submitted';
    });
  }

  const privacyValues = Object.freeze({ private: 'Private', unlisted: 'Unlisted', public: 'Public' });
  const guideTitles = (doc) =>
    all(doc, 'ytmusic-guide-entry-renderer .title,ytmusic-guide-entry-renderer #title');
  const matchingGuides = (doc, name) => guideTitles(doc).filter((e) => key(e.textContent) === key(name));
  const pendingKey = 'provider.youtube.createPending.v1';
  const pending = new Set();
  function pendingNames() {
    if (typeof cueSession !== 'undefined') {
      const raw = cueSession.getItem(pendingKey);
      if (raw) for (const value of JSON.parse(raw)) pending.add(value);
    }
    return pending;
  }
  async function savePending() {
    if (typeof cueSession !== 'undefined') {
      cueSession.setItem(pendingKey, JSON.stringify([...pending]));
      await cueStorage.flush();
    }
  }
  const formSelector = 'ytmusic-playlist-form';
  const triggerSelector = '[role="button"][aria-label^="Privacy," i],button[aria-label^="Privacy," i]';
  const trigger = (form) => required(all(form, triggerSelector), 'privacy selector');
  const readPrivacy = (form) => key(trigger(form).getAttribute('aria-label').split(',')[1]);
  const titleSelector =
    '#title-input input,input#title-input,input[aria-label="Title" i],input[placeholder="Title" i]';
  const field = (form) => required(all(form, titleSelector), 'playlist title field');
  function validatePrivacy(privacy) {
    if (!Object.hasOwn(privacyValues, privacy)) throw Error('Choose Private, Unlisted or Public.');
  }
  async function selectPrivacy(form, privacy, check) {
    validatePrivacy(privacy);
    if (readPrivacy(form) === privacy) return;
    click(trigger(form), check);
    const choice = await wait(
      () =>
        one(
          all(
            form.ownerDocument,
            'ytmusic-dropdown-item-renderer[role="option"],[role="listbox"][aria-label="Privacy"] [role="option"],ytmusic-playlist-form [role="option"]'
          ).filter((e) => key(label(e).split(',')[0]) === privacy),
          'matching privacy options'
        ),
      5000,
      check,
      'privacy option'
    );
    click(choice, check);
    await wait(() => readPrivacy(form) === privacy, 4500, check, 'requested privacy setting');
  }
  const getForm = (doc, check) =>
    wait(
      () => {
        const form = one(all(doc, formSelector), 'playlist forms');
        if (form && all(form, titleSelector).length && all(form, triggerSelector).length) return form;
      },
      7000,
      check,
      'playlist form'
    );
  const formButton = (form, name, check) =>
    wait(
      () =>
        one(
          all(form, 'button').filter((e) => key(label(e)) === name && enabled(e)),
          name + ' buttons'
        ),
      6000,
      check,
      name + ' button'
    );
  async function prepareForm(name, description, privacy, doc, check, tile) {
    name = clean(name);
    if (!name || name.length > 150) throw Error('Playlist title must contain 1–150 characters.');
    if (typeof description !== 'string' || description.length > 5000)
      throw Error('Description must contain at most 5000 characters.');
    validatePrivacy(privacy);
    if (all(doc, formSelector).length) throw Error('Close the existing playlist form first.');
    if (matchingGuides(doc, name).length)
      throw Error('A playlist with this title is visible. Select the existing playlist instead.');
    if (pendingNames().has(key(name)))
      throw Error('A previous Create attempt for this title is unverified. Check your library first.');
    // The Library tile is a link with href="#", distinct from the sidebar button.
    // Only the legacy prepare-only command may use a button on the current page.
    const control =
      tile ||
      required(
        all(doc, 'button[aria-label="New playlist" i],button[title="New playlist" i]'),
        'New playlist button'
      );
    control.scrollIntoView({ block: 'center', inline: 'nearest' });
    click(control, check);
    const form = await getForm(doc, check),
      title = field(form);
    setInput(title, name);
    const desc = one(all(form, 'textarea'), 'description fields');
    if (description && !desc) throw Error('Missing description field.');
    if (desc) setInput(desc, description);
    await selectPrivacy(form, privacy, check);
    return { form, title, name, desc };
  }
  const preparePlaylist = (name, description = '', privacy = 'public') =>
    exclusive(async () => {
      await prepareForm(name, description, privacy, document, noop);
      return 'Playlist form prepared. Review privacy, title and description, then click Create in YouTube Music.';
    });
  const createPlaylist = ({ name, description = '', privacy = 'public', doc, check, tile, afterCreate }) =>
    exclusive(async () => {
      if (!tile || tile.ownerDocument !== doc || typeof afterCreate !== 'function')
        throw Error('Open the playlist library before creating a playlist.');
      const f = await prepareForm(name, description, privacy, doc, check, tile);
      const button = await formButton(f.form, 'create', check);
      pending.add(key(f.name));
      await savePending();
      try {
        check();
        if (
          !visible(f.form) ||
          !enabled(button) ||
          field(f.form) !== f.title ||
          f.title.value !== f.name ||
          readPrivacy(f.form) !== privacy ||
          (f.desc && f.desc.value !== description) ||
          matchingGuides(doc, f.name).length
        )
          throw Error('Playlist form changed before submission. Nothing was submitted.');
      } catch (e) {
        pending.delete(key(f.name));
        await savePending();
        throw e;
      }
      // Persist the pending title across every uncertain outcome. A closed
      // dialog or an updated sidebar alone cannot confirm a creation.
      button.click();
      let destination;
      try {
        destination = await afterCreate(f.form);
      } catch (error) {
        throw Error('Create was clicked once. ' + error.message + ' Check your library before retrying.');
      }
      pending.delete(key(f.name));
      await savePending();
      return destination;
    });
  const changePrivacy = (doc, name, privacy, check) =>
    exclusive(async () => {
      validatePrivacy(privacy);
      const header = adapter().header(doc);
      if (!header || key(adapter().sourceTitle(doc)) !== key(name) || all(doc, formSelector).length)
        throw Error('Cannot identify the playlist to edit.');
      const edit = required(
        all(header, 'button,[role="button"]').filter(
          (e) => /^edit playlist$/i.test(label(e)) && !e.querySelector('button')
        ),
        'Edit playlist button'
      );
      click(edit, check);
      const form = await getForm(doc, check);
      const title = field(form).value,
        description = form.querySelector('textarea')?.value;
      if (key(title) !== key(name)) throw Error('Playlist title changed before editing.');
      if (readPrivacy(form) === privacy) return false;
      await selectPrivacy(form, privacy, check);
      const save = await formButton(form, 'save', check);
      if (
        field(form).value !== title ||
        form.querySelector('textarea')?.value !== description ||
        readPrivacy(form) !== privacy ||
        key(adapter().sourceTitle(doc)) !== key(name)
      )
        throw Error('Playlist form changed. No update submitted.');
      click(save, check);
      await wait(() => !visible(form), 8000, check, 'edit form to close');
      return true;
    });
  globalThis.CueProviderActions = globalThis.CueProviderActions || new Map();
  globalThis.CueProviderActions.set(
    'youtube',
    Object.freeze({
      openSave,
      preparePlaylist,
      createPlaylist,
      changePrivacy,
      filterAlbums: (doc = document) => filter(doc, 'album'),
      filter,
      waitForResults,
      emptyResults,
      addSong,
      prepareSearch,
      hasOpenMenu: (doc) => Boolean(picker(doc) || all(doc, popup).length || menuItems(doc).length),
      SaveUnavailable,
      playlistId,
      chooseOption,
      isSelected,
      visible,
      enabled,
      click,
      one,
      all,
      wait,
      key,
      delay,
    })
  );
})();

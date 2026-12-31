'use strict';

// Shared by automatic imports and the guided Create playlist command. The
// controlling tab stays on the current player page while the helper navigates.
const youtubeLibrary = (() => {
  const provider = CueProviders.get('music.youtube.com');
  const actions = CueProviderActions.get('youtube');
  const { all, click, delay, enabled, key, one, visible, wait } = actions;
  const origin = 'https://music.youtube.com';
  const library = origin + '/library/playlists';
  const route = (doc) => provider.route(doc.location.href, origin);
  const onLibrary = (doc) =>
    doc.location.origin === origin && /^\/library(?:\/playlists)?\/?$/.test(doc.location.pathname);
  const gridSelector = 'ytmusic-grid-renderer[grid-type="library"]';
  const section = '#contents.ytmusic-section-list-renderer,ytmusic-section-list-renderer > #contents';
  const rowSelector = 'ytmusic-two-row-item-renderer';

  function grid(doc) {
    const grids = all(doc, gridSelector);
    const scoped = grids.filter((e) => e.closest(section));
    return one(scoped.length ? scoped : grids, 'playlist library grids');
  }
  function playlistsTab(doc) {
    return one(
      all(
        doc,
        '#header.ytmusic-section-list-renderer [role="tab"],ytmusic-section-list-renderer #header [role="tab"]'
      ).filter((e) => key(e.title) === 'show playlists' || key(e.textContent) === 'playlists'),
      'Playlists tabs'
    );
  }
  function newTile(root) {
    // Both the image and its title are clickable. Use exactly one per card.
    return one(
      all(root, rowSelector)
        .map((row) => {
          const link = row.querySelector('a.image-wrapper[title="New playlist" i][href="#"]');
          if (enabled(link)) return link;
          const title = row.querySelector('.title a[href="#"]');
          return enabled(title) && key(title.textContent) === 'new playlist' ? title : null;
        })
        .filter(Boolean),
      'New playlist tiles'
    );
  }
  function card(root, name, existingIds) {
    const matches = [];
    for (const row of all(root, rowSelector)) {
      const link = row.querySelector('.title a[href],a.title[href]');
      if (!link || link.getAttribute('href') === '#') continue;
      const info = provider.route(link.getAttribute('href'), origin);
      if (info?.type === 'playlists') existingIds?.add(info.id);
      if (key(link.textContent) !== key(name)) continue;
      if (info?.type !== 'playlists' || actions.playlistId(row, root.ownerDocument) !== info.id)
        throw Error('The matching playlist card has no consistent playlist link.');
      matches.push({ name, id: info.id, url: info.url, link });
    }
    return one(matches, 'playlists with this title');
  }
  function privacyOf(doc) {
    const header = provider.header(doc);
    if (!header) return '';
    return (
      all(header, '.subtitle,.second-subtitle,.privacy,[aria-label^="Privacy," i]')
        .map((e) => key(e.getAttribute('aria-label') || e.textContent))
        .join(' ')
        .match(/\b(private|unlisted|public)\b/)?.[1] || ''
    );
  }

  async function resolve({
    verifier,
    name,
    description,
    privacy,
    check,
    createOnly = false,
    inspectOnly = false,
    expectedNew = false,
    onStatus = () => {},
    unresolved = false,
  }) {
    const ensure = () => {
      check();
      if (verifier.closed) throw Error('The playlist tab was closed.');
    };
    const current = () => {
      ensure();
      const doc = verifier.document;
      return doc.readyState === 'loading' ? null : doc;
    };
    async function visitLibrary() {
      ensure();
      const old = verifier.document;
      verifier.location.replace(library);
      return wait(
        () => {
          const doc = current();
          if (!doc || doc === old) return;
          if (!onLibrary(doc)) throw Error('YouTube Music left the playlist library. Check sign-in.');
          return doc;
        },
        18000,
        ensure,
        'playlist library'
      );
    }
    const guard = (doc) => {
      ensure();
      if (doc !== verifier.document || !onLibrary(doc))
        throw Error('The playlist library changed unexpectedly.');
    };
    async function selectPlaylists(doc) {
      const tab = playlistsTab(doc);
      // The filter is a toggle in some layouts. A second click deselects it.
      if (
        !tab ||
        tab.getAttribute('aria-selected') === 'true' ||
        (!tab.hasAttribute('aria-selected') && tab.closest('[is-selected]'))
      )
        return;
      click(tab, () => guard(doc));
      await delay(450);
    }
    const readyGrid = () =>
      wait(
        () => {
          const doc = current();
          if (!doc || !onLibrary(doc)) return;
          const root = grid(doc);
          if (root && newTile(root)) return root;
        },
        12000,
        ensure,
        'Library grid with + New playlist'
      );

    // Collect IDs across a lazy-loaded grid. An incomplete scan must never
    // cause us to create another copy of an existing playlist.
    const priorIds = new Set();
    async function scan(root, existingIds) {
      let scroller = root;
      const doc = root.ownerDocument;
      const checkGrid = () => {
        guard(doc);
        if (grid(doc) !== root) throw Error('The playlist grid changed while reading it.');
      };
      while (
        scroller &&
        !(
          scroller.clientHeight &&
          scroller.scrollHeight > scroller.clientHeight + 4 &&
          /auto|scroll/.test(doc.defaultView.getComputedStyle(scroller).overflowY)
        )
      )
        scroller = scroller.parentElement;
      scroller = scroller || doc.scrollingElement;
      scroller.scrollTop = 0;
      let stable = 0,
        match,
        previous = -1;
      for (let n = 0; n < 80 && stable < 3; n++) {
        await delay(260);
        checkGrid();
        const found = card(root, name, existingIds);
        if (found && match && match.id !== found.id) throw Error('Multiple playlists have this title.');
        if (found) match = found;
        const before = scroller.scrollTop,
          size = scroller.scrollHeight;
        scroller.scrollTop += Math.max(300, scroller.clientHeight * 0.8);
        stable = before === scroller.scrollTop && previous === size ? stable + 1 : 0;
        previous = size;
      }
      if (stable < 3)
        throw Error('Playlist library scan was incomplete. Open the intended playlist and retry.');
      scroller.scrollTop = 0;
      await delay(300);
      checkGrid();
      return card(root, name, existingIds) || match;
    }

    async function openCard(found, created) {
      const { link, id, url } = found;
      const doc = link.ownerDocument;
      guard(doc);
      if (
        !enabled(link) ||
        card(grid(doc), name)?.link !== link ||
        provider.route(link.getAttribute('href'), origin)?.id !== id
      )
        throw Error('Playlist link changed before opening. No songs were added.');
      onStatus('Opening “' + name + '” from the Playlists grid.');
      link.scrollIntoView({ block: 'center' });
      click(link, () => guard(doc));
      return verifyOpened(url, created);
    }

    // A native redirect may update the URL before the header renders, and
    // may use pushState or replace the entire helper document. Keep the
    // first playlist ID fixed throughout verification and the import.
    async function verifyOpened(url, created) {
      let identity;
      const opened = await wait(
        () => {
          const next = current();
          if (!next || onLibrary(next)) return;
          const target = route(next);
          if (target?.type !== 'playlists') throw Error('YouTube Music did not open a playlist.');
          if (target.url !== url) throw Error('The playlist ID differs from the selected destination.');
          if (created && priorIds.has(target.id))
            throw Error('YouTube Music opened a pre-existing playlist.');
          identity = target;
          if (key(provider.sourceTitle(next)) === key(name)) return next;
        },
        15000,
        ensure,
        'matching playlist title and ID'
      );
      const visibility = privacyOf(opened);
      if (created && visibility && visibility !== privacy)
        throw Error('The new playlist has unexpected visibility.');
      onStatus('Opened “' + name + '” and checked its title and playlist ID.');
      return { name, id: identity.id, url: identity.url, created, opened };
    }

    function acceptRedirect(page) {
      const target = route(page);
      if (target?.type !== 'playlists') throw Error('Unexpected page after Create.');
      onStatus('YouTube Music opened the playlist. Checking its details.');
      return verifyOpened(target.url, true);
    }

    async function afterCreate(form) {
      onStatus('Create submitted. Waiting for YouTube Music to open the playlist.', 'Checking new playlist');
      await wait(
        () => verifier.document !== doc || !onLibrary(doc) || !visible(form),
        12000,
        ensure,
        'Create dialog to close'
      );
      // Leave the helper alone during the native transition. Only fall back
      // to the filter after a stable Library view with no redirect.
      let stableSince = 0,
        lastDoc;
      const page = await wait(
        () => {
          const next = current();
          if (!next) {
            stableSince = 0;
            return;
          }
          if (!onLibrary(next)) return next;
          if (!grid(next) && !playlistsTab(next)) {
            stableSince = 0;
            return;
          }
          if (next !== lastDoc || !stableSince) {
            lastDoc = next;
            stableSince = Date.now();
          }
          if (Date.now() - stableSince >= 3000) return next;
        },
        15000,
        ensure,
        'playlist or library after Create'
      );
      if (!onLibrary(page)) return acceptRedirect(page);
      onStatus('Still in the Library. Checking the Playlists grid.');
      await selectPlaylists(page);
      for (let attempt = 0; attempt < 2; attempt++) {
        // The redirect can also arrive during a slow filter or grid update.
        const next = await wait(
          () => {
            const active = current();
            if (active && (!onLibrary(active) || grid(active))) return active;
          },
          10000,
          ensure,
          'updated playlist grid'
        );
        if (!onLibrary(next)) return acceptRedirect(next);
        let found;
        try {
          found = await scan(grid(next));
        } catch (error) {
          const active = current();
          if (active && !onLibrary(active)) return acceptRedirect(active);
          throw error;
        }
        for (let step = 0; step < 12 && !found; step++) {
          await delay(200);
          const active = current();
          if (!active) continue;
          if (!onLibrary(active)) return acceptRedirect(active);
          const refreshed = grid(active);
          if (refreshed) found = card(refreshed, name);
        }
        if (found) return openCard(found, true);
        if (!attempt) {
          const active = await wait(current, 10000, ensure, 'playlist library');
          if (!onLibrary(active)) return acceptRedirect(active);
          onStatus('Refreshing the playlist library to check for the new title.');
          await visitLibrary();
        }
      }
      throw Error('The new playlist has not appeared in the Playlists grid.');
    }

    onStatus('Opening YouTube Music Library → Playlists.');
    let doc = await visitLibrary();
    await wait(
      () => grid(doc) || playlistsTab(doc),
      12000,
      () => guard(doc),
      'library controls'
    );
    // At /library/playlists, the header can arrive before the grid.
    // Do not toggle the filter while that playlist view is still mounting.
    if (!grid(doc) && doc.location.pathname.replace(/\/$/, '') === '/library') await selectPlaylists(doc);
    const root = await readyGrid();
    doc = root.ownerDocument;
    const existing = await scan(root, priorIds);
    if (existing) {
      if (createOnly || expectedNew)
        throw Error('A playlist with this name already exists. Choose another title.');
      return openCard(existing, false);
    }
    if (unresolved)
      throw Error(
        'A matching sidebar title has no readable playlist link. Open the playlist before importing.'
      );
    if (inspectOnly) return { missing: true, opened: doc, name };
    const beforeCreate = () => {
      guard(doc);
      // A modal can temporarily mark its background aria-hidden or inert.
      if (!root.isConnected || (visible(root) && (grid(doc) !== root || card(root, name))))
        throw Error('The playlist grid changed. Check the destination before creating.');
    };
    // The foreground Import or guided Create prompt has already confirmed
    // this title and visibility before the helper tab opened.
    beforeCreate();
    onStatus('Creating “' + name + '” as ' + privacy + '.', 'Creating playlist');
    return actions.createPlaylist({
      name,
      description,
      privacy,
      doc,
      check: beforeCreate,
      tile: newTile(root),
      afterCreate,
    });
  }

  async function standalone(name, description, privacy = 'public') {
    if (!name.trim()) throw Error('Enter a playlist title.');
    const verifier = window.open('about:blank', '_blank');
    if (!verifier) throw Error('Allow one YouTube Music tab to open, then try again.');
    verifier.name = 'youtubeMusicVerifier-' + crypto.randomUUID();
    const result = await resolve({ verifier, name, description, privacy, check: () => {}, createOnly: true });
    return {
      status: 'observed',
      message: 'Opened “' + result.name + '” in YouTube Music. Requested visibility is ' + privacy + '.',
    };
  }
  return { resolve, standalone, privacyOf };
})();

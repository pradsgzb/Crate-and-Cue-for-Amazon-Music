'use strict';

// Keep the controlling document (and the service-worker lease) alive. Only
// the second tab navigates. Never treat a successful click as membership.
const youtubeImport = (() => {
  const provider = CueProviders.get('music.youtube.com');
  const actions = CueProviderActions.get('youtube');
  const { all, key, wait, delay } = actions;
  const origin = 'https://music.youtube.com';
  const route = (value) => provider.route(value, origin);
  const norm = (s) =>
    key(s)
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .trim();
  const artist = (s) =>
    norm(s)
      .replace(/\b(?:and|feat|featuring|ft)\b/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
  function creditMatches(wanted, actual) {
    if (!wanted) return true;
    const credits = ' ' + artist(actual) + ' ';
    const contains = (name) => Boolean(name && credits.includes(' ' + name + ' '));
    if (contains(artist(wanted))) return true;
    // Multiple requested singers can be credited in a different order.
    const names = String(wanted)
      .split(/\s*(?:[,;&]|\b(?:feat\.?|featuring|ft\.?)\s+)\s*/iu)
      .map(artist);
    return names.length > 1 && names.every(contains);
  }
  // Only strip explicit soundtrack attribution and audio labels, never an
  // edition, remix, cover, live performance or volume number.
  const titleKey = (title) =>
    norm(
      String(title || '').replace(
        /\s*(?:\(|\[)\s*(?:from\s+["“'‘][^"”'’]+["”'’]|official audio)\s*(?:\)|\])\s*$/iu,
        ''
      )
    )
      .replace(/\bshree\b/gu, 'shri')
      .replace(/ /gu, '');
  function select(row, records, yearSearch) {
    const id = direct(row)?.id;
    const title = norm(row.songName),
      variant = titleKey(row.songName);
    let wrongArtist = '',
      wrongTitle = '';
    const exact = new Map(),
      alternates = new Map();
    for (const r of records) {
      if (r.type !== 'song' || !r.trackId) continue;
      if (id) {
        if (r.trackId === id) return { record: r };
        continue;
      }
      if (!title || /^(?:music )?video$/i.test(r.releaseType || '')) continue;
      const same = norm(r.title) === title;
      const equivalent = !!row.artistName && variant.length >= 8 && titleKey(r.title) === variant;
      if (!same && !equivalent) {
        if (!wrongTitle && row.artistName && creditMatches(row.artistName, r.artists)) wrongTitle = r.title;
        continue;
      }
      if (!creditMatches(row.artistName, r.artists)) {
        if (same && !wrongArtist) wrongArtist = r.artists || 'no visible credit';
        continue;
      }
      (same ? exact : alternates).set(r.trackId, r);
    }
    const candidates = [...exact.values()];
    if (!candidates.length && alternates.size > 1)
      return { reason: 'Multiple recordings match a title variant. Review in guided mode.' };
    if (!candidates.length) candidates.push(...alternates.values());
    const preferred = candidates.find((r) => !row.year || r.year === row.year);
    if (preferred) return { record: preferred, variant: !exact.size };
    const unknown = candidates.filter((r) => !r.year);
    if (row.year && yearSearch && unknown.length === 1)
      return { record: unknown[0], unlisted: true, variant: !exact.size };
    if (unknown.length > 1)
      return { reason: 'Multiple recordings have no listed year. Choose one in guided mode.' };
    if (candidates.length) return { reason: 'The requested release year could not be verified.' };
    if (wrongArtist)
      return { reason: 'Title matched, but the credit differed (' + wrongArtist.slice(0, 95) + ').' };
    if (wrongTitle)
      return { reason: 'Artist matched, but the title differed (e.g. “' + wrongTitle.slice(0, 95) + '”).' };
    return { reason: 'No song matched the requested title and artist.' };
  }
  const direct = (row) => (route(row.songName)?.type === 'tracks' ? route(row.songName) : null);
  function songKey(row) {
    return direct(row)?.id || JSON.stringify([norm(row.songName), artist(row.artistName), row.year || '']);
  }
  function searches(row) {
    if (direct(row)) return [direct(row).url];
    const terms = [row.songName, row.artistName].filter(Boolean).join(' ');
    return [...new Set([[terms, row.year].filter(Boolean).join(' '), terms, row.songName])];
  }
  function destinations(doc, name) {
    const selector = 'ytmusic-guide-entry-renderer';
    const found = new Map();
    let unresolved = false;
    for (const entry of all(doc, selector)) {
      if (entry.closest('ytmusic-menu-popup-renderer,ytmusic-player-page,[role="dialog"]')) continue;
      const title =
        entry.querySelector('.title,#title')?.textContent || entry.querySelector('a[title]')?.title;
      if (key(title) !== key(name)) continue;
      const id = actions.playlistId(entry, doc);
      if (!id) {
        unresolved = true;
        continue;
      }
      found.set(id, { name, id, url: origin + '/playlist?list=' + id });
    }
    return { found, unresolved };
  }
  const inPlaylist = ({ element, record }) =>
    record.type === 'song' && Boolean(provider.memberShelf(element));
  function emptyPlaylist(doc) {
    const count = provider.playlistCount(doc);
    if (count !== null) return count === 0;
    // Avoid interpreting a song title, a description or a hidden placeholder as an empty playlist.
    return all(
      doc,
      'ytmusic-playlist-shelf-renderer #empty-state-message,ytmusic-message-renderer,ytmusic-background-promo-renderer,ytmusic-playlist-shelf-renderer'
    ).some(
      (el) =>
        !el.closest('ytmusic-shelf-renderer,ytmusic-carousel-shelf-renderer') &&
        !el.querySelector(provider.itemSelector) &&
        /^(?:(?:0|no) (?:songs?|tracks?|videos?)\b|(?:this |your )?playlist is empty|add songs to (?:this|your) playlist)/i.test(
          key(el.textContent)
        )
    );
  }

  async function run(
    input,
    {
      verifier,
      draftId,
      signal,
      onProgress,
      privacy = 'public',
      updatePrivacy = false,
      description = '',
      inspectOnly = false,
      resolveOnly = false,
      binding,
      policy,
      boundary,
      intent,
      selected,
    }
  ) {
    const name = input.albumName.trim(),
      runId = crypto.randomUUID(),
      events = [],
      rows = [];
    const seen = new Set(),
      chosen = new Set();
    let dest,
      error = '',
      activeIndex = 0,
      phase = 'Checking playlist',
      finished = false;
    let protectedDoc = null;
    const pendingKey = 'provider.youtube.pendingSongs.v1';
    const pending = new Set(JSON.parse(cueSession.getItem(pendingKey) || '[]'));
    const receipt = (row) => dest.id + '|' + row.track;
    const savePending = async () => {
      cueSession.setItem(pendingKey, JSON.stringify([...pending]));
      await cueStorage.flush();
    };
    for (const [i, song] of input.songs.entries()) {
      const row = { index: i + 1, songName: String(song?.songName || ''), status: 'not processed' };
      try {
        Object.assign(row, playlistInput.songFields(song, i));
        row.request = song;
        if (selected && !selected.includes(i)) row.status = 'excluded';
        if (/^https?:/i.test(row.songName) && !direct(row))
          throw Error('Use a YouTube Music watch link or a song title.');
        if (!direct(row) && !norm(row.songName)) throw Error('A searchable title is required.');
        const identity = policy ? cueMatch.identity(song) : songKey(row);
        if (row.status !== 'excluded' && seen.has(identity)) row.status = 'duplicate input';
        else if (row.status !== 'excluded') seen.add(identity);
      } catch (e) {
        row.status = 'invalid input';
        row.detail = e.message;
      }
      rows.push(row);
    }
    function publish(message = '') {
      if (message && events.length >= 1200) events.shift();
      if (message) events.push(new Date().toLocaleTimeString() + '  ' + message);
      const count = (fn) => rows.filter(fn).length;
      const summary = {
        requested: rows.length,
        processed: count((r) => r.status !== 'not processed'),
        duplicateInputs: count((r) => r.status === 'duplicate input'),
        submitted: count((r) => r.submitted),
        verified: count((r) => r.verified),
      };
      const issues = finished ? playlistFailures.collect(rows, { error, service: 'YouTube Music' }) : [];
      const info = {
        run: runId,
        playlist: name,
        url: dest?.url,
        draftId,
        ...summary,
        finished,
        error,
        failureReportVersion: 1,
        stillUnverified: issues,
      };
      const log = [
        'YouTube Music · ' + name,
        JSON.stringify(info),
        ...events,
        ...(finished ? ['', playlistFailures.footer(issues)] : []),
      ].join('\n');
      if (!inspectOnly && !resolveOnly && cuePrefs.getItem('studio.level') !== 'Off')
        cueSession.setItem('amazonMusic.import.latest', log);
      onProgress({
        runId,
        log,
        phase,
        summary,
        activeIndex,
        clearLog: () => {
          events.length = 0;
          publish();
        },
      });
      return { url: dest?.url, failures: issues, error, rows, summary };
    }
    const logRow = (r, msg) =>
      publish('[' + r.index + '/' + rows.length + '] ' + playlistInput.label(r) + ' — ' + msg);
    function check() {
      signal.throwIfAborted();
      if (verifier.closed) throw Error('The verification tab was closed.');
      if (protectedDoc && verifier.document !== protectedDoc)
        throw Error('The verification tab changed unexpectedly.');
    }
    async function visit(url) {
      check();
      if (!['tracks', 'playlists'].includes(route(url)?.type)) throw Error('Invalid verification address.');
      const previous = verifier.document;
      protectedDoc = null;
      verifier.location.replace(url);
      const doc = await wait(
        () => {
          const next = verifier.document;
          if (!next || next === previous || next.readyState === 'loading') return false;
          const here = next.location.href;
          if (
            !CueAlbumRunner.sameRoute(here, url) &&
            !(route(url)?.id && route(url)?.url === route(here)?.url)
          )
            throw Error('The verification tab was redirected. Check sign-in and the requested page.');
          return next;
        },
        18000,
        check,
        'requested page'
      );
      protectedDoc = doc;
      return doc;
    }
    function guardPage(url) {
      check();
      const here = protectedDoc.location.href;
      if (!CueAlbumRunner.sameRoute(here, url) && !(route(url)?.id && route(here)?.url === route(url)?.url))
        throw Error('The verification tab left the requested page.');
    }
    async function locate() {
      if (binding?.url) {
        const ref = route(binding.url);
        if (ref?.type !== 'playlists') throw Error('Invalid playlist binding.');
        return { ...ref, name, requireId: !!binding.requireId };
      }
      const current = route(location.href);
      const opened = current?.type === 'playlists' && key(provider.sourceTitle(document)) === key(name);
      const original = destinations(document, name);
      if (binding?.missing && (opened || original.found.size))
        throw Error('The playlist now exists. Compare again.');
      if (opened)
        return {
          ...current,
          name,
          requireId: original.found.size > 1 || [...original.found.keys()].some((id) => id !== current.id),
        };
      if (original.found.size > 1)
        throw Error('Multiple playlists share this name. Open the intended playlist before importing.');
      if (original.found.size === 1 && !original.unresolved) return [...original.found.values()][0];
      phase = 'Checking playlist library';
      const result = await youtubeLibrary.resolve({
        verifier,
        name,
        description,
        privacy,
        check,
        unresolved: original.unresolved,
        inspectOnly: inspectOnly || resolveOnly,
        expectedNew: !!binding?.missing,
        onStatus(message, nextPhase) {
          if (nextPhase) phase = nextPhase;
          publish(message);
        },
      });
      protectedDoc = result.opened;
      return result;
    }
    function playlistGuard() {
      guardPage(dest.url);
      if (key(provider.sourceTitle(protectedDoc)) !== key(name))
        throw Error('The playlist header does not match “' + name + '”.');
    }
    async function readPlaylist({ edit = false } = {}) {
      const doc = edit && dest.opened ? dest.opened : await visit(dest.url);
      delete dest.opened;
      await wait(
        () => provider.sourceTitle(doc),
        10000,
        () => guardPage(dest.url),
        'playlist title'
      );
      playlistGuard();
      if ((!edit && !inspectOnly && !resolveOnly && updatePrivacy) || dest.created) {
        const value = youtubeLibrary.privacyOf(doc);
        if (value && value !== privacy)
          throw Error('Playlist visibility differs from the requested setting. Check the native playlist.');
        if (!value) publish('Visibility is not displayed in the header. Check it in YouTube Music.');
      }
      await wait(
        () => provider.snapshot(doc).some(inPlaylist) || emptyPlaylist(doc),
        12000,
        playlistGuard,
        'playlist tracks or an explicit empty playlist'
      );
      const total = provider.playlistCount(doc);
      const mountedSongs = provider.snapshot(doc).filter(inPlaylist);
      const complete =
        total !== null && total === mountedSongs.length && mountedSongs.every((x) => x.record.trackId);
      const result = await CuePageExport.scan({
        doc,
        deep: !complete,
        signal,
        include: (item) => {
          if (!inPlaylist(item)) return false;
          const list = provider.playlistContext(item.element, doc.location.href);
          if (list && list !== dest.id)
            throw Error('A saved song points to another playlist. Refresh the destination and retry.');
          return true;
        },
        waitMs: 260,
        stablePasses: 4,
        maxSteps: 240,
      });
      playlistGuard();
      const records = result.rows.filter((r) => r.type === 'song' && r.trackId);
      const count = provider.playlistCount(doc);
      const mounted = all(
        doc,
        'ytmusic-playlist-shelf-renderer ytmusic-responsive-list-item-renderer'
      ).filter((el) => provider.memberShelf(el));
      const observed = Math.max(records.length, mounted.length);
      if (count !== null && count !== observed)
        throw Error(
          'Playlist scan is incomplete. The header shows ' +
            count +
            ' tracks and the saved playlist yielded ' +
            observed +
            '. Check the playlist before retrying.'
        );
      const unreadable = mounted.some((el) => !provider.extract(el, doc.location.href)?.trackId);
      if (result.changed || result.limited || unreadable || (!records.length && !emptyPlaylist(doc)))
        throw Error('Playlist scan is incomplete. Check for unlisted or unavailable songs before retrying.');
      // Use mounted occurrences when the complete saved shelf fits on screen.
      dest.inventory =
        count !== null && mounted.length === count
          ? mounted.map((el) => provider.extract(el, doc.location.href))
          : records;
      return new Map(records.map((r) => [r.trackId, r]));
    }
    // YouTube Music can recycle the same elements for multiple queries.
    // Check both row identity and content before trusting an in-place update.
    function searchRows(doc) {
      const page = doc.querySelector('ytmusic-search-page');
      return provider
        .snapshot(doc)
        .filter(
          ({ element }) =>
            !element.closest('ytmusic-playlist-shelf-renderer') &&
            (!page || element.closest('ytmusic-search-page'))
        );
    }
    const fingerprint = ({ record: r }) => JSON.stringify([r.trackId, r.albumId, r.title, r.artists, r.year]);
    let lastSearchDoc, lastQueryUrl;
    async function openSearch(row, query, url) {
      check();
      if (actions.hasOpenMenu(protectedDoc)) {
        // A checked option or obscured pop-up can remain on the page.
        // Leave it without ever toggling the playlist or clicking Save twice.
        logRow(row, 'Leaving the previous menu and reopening the destination.');
        await visit(dest.url);
        await wait(
          () => provider.sourceTitle(protectedDoc),
          10000,
          () => guardPage(dest.url),
          'playlist title'
        );
        playlistGuard();
      }
      const doc = protectedDoc,
        from = doc.location.href;
      if (
        CueAlbumRunner.sameRoute(from, url) &&
        searchRows(doc).length &&
        doc === lastSearchDoc &&
        url === lastQueryUrl
      )
        return doc;
      logRow(row, 'Typing into the YouTube Music search box.');
      const controls = await actions.prepareSearch(doc, query, () => guardPage(from));
      guardPage(from);
      const prior = new Map(searchRows(doc).map((x) => [x.element, fingerprint(x)]));
      const oldMessages = new Set(actions.emptyResults(doc));
      lastSearchDoc = null;
      protectedDoc = null;
      controls.submit();
      const start = Date.now();
      let retried = false,
        dismiss;
      try {
        while (Date.now() - start < 14000) {
          check();
          const next = verifier.document,
            here = next.location.href;
          if (CueAlbumRunner.sameRoute(here, url)) {
            if (
              next.readyState !== 'loading' &&
              (next !== doc ||
                searchRows(next).some((x) => prior.get(x.element) !== fingerprint(x)) ||
                actions.emptyResults(next).some((e) => !oldMessages.has(e)))
            ) {
              protectedDoc = lastSearchDoc = next;
              lastQueryUrl = url;
              logRow(row, 'Search box submitted. Results opened for the requested query.');
              return next;
            }
          } else if (next === doc && here === from) {
            if (!retried && Date.now() - start >= 850) {
              retried = true;
              logRow(row, 'Trying the search box’s Initiate search button.');
              controls.retry();
            } else if (!dismiss && Date.now() - start >= 2600) {
              logRow(row, 'Waiting for Enter in the helper tab’s search box.');
              dismiss = controls.prompt();
            }
          } else throw Error('The search tab left the requested query. No selection was made.');
          await delay(100);
        }
        if (CueAlbumRunner.sameRoute(verifier.document.location.href, url)) {
          protectedDoc = verifier.document;
          logRow(row, 'The results did not refresh for the typed query. No stale result was selected.');
          return null;
        }
        throw Error(
          'The search box did not submit. Keep the helper tab active and press Enter when prompted.'
        );
      } finally {
        dismiss?.();
      }
    }
    // Search results are not a playlist export. Check the mounted list
    // before filtering or moving the page and stop on the first valid hit.
    async function matchResults(row, doc, query, guard) {
      const candidates = new Map();
      let rows = [],
        steps = 0,
        filtered = false;
      function choose(dated) {
        const list = [...candidates.values()];
        if (!policy) return select(row, list, dated);
        const ranked = cuePlans.choose(row.request, list, policy);
        if (ranked.candidates.length || !row.options) row.options = ranked.candidates;
        if (ranked.record) return ranked;
        return { reason: ranked.reason };
      }
      function inspect() {
        guard();
        rows = searchRows(doc).filter(({ record }) => record.type === 'song' && record.trackId);
        for (const { record } of rows) candidates.set(record.trackId, record);
        const matched = choose(false);
        if (matched.record && !rows.some((x) => x.record.trackId === matched.record.trackId)) return null;
        return matched.record ? matched : null;
      }
      function report(match) {
        const where = steps
          ? 'after ' + steps + ' scroll step(s)'
          : filtered
            ? 'in loaded Songs results'
            : 'in initially loaded results';
        logRow(row, 'Checked ' + candidates.size + ' song(s) · ' + where + '.');
        if (match.variant) logRow(row, 'Matched a title variant with the requested artist credit.');
        return match;
      }
      await actions.waitForResults(doc, 'song', guard);
      let matched = inspect();
      if (matched) return report(matched);
      if (actions.filter(doc, 'song', guard)) {
        filtered = true;
        await actions.waitForResults(doc, 'song', guard, true);
        matched = inspect();
        if (matched) return report(matched);
      }
      // Only the vertical results container is relevant. Ignore page
      // carousels and stop when further motion cannot reveal new songs.
      let scroller = rows[0]?.element.parentElement;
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
      for (let i = 0; i < 5 && rows.length && scroller?.isConnected; i++) {
        guard();
        const top = scroller.scrollTop,
          extent = scroller.scrollHeight - scroller.clientHeight;
        if (extent - top < 4) break;
        scroller.scrollTop = Math.min(extent, top + Math.max(200, Math.floor(scroller.clientHeight * 0.85)));
        steps++;
        await delay(230);
        matched = inspect();
        if (matched) return report(matched);
        if (scroller.scrollTop <= top) break;
        if (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 4) {
          await delay(260);
          matched = inspect();
          if (matched) return report(matched);
        }
      }
      const result = choose(Boolean(row.year && query.endsWith(' ' + row.year)));
      if (result.record && !rows.some((x) => x.record.trackId === result.record.trackId))
        return report({ reason: 'The dated result left the visible song list. Review in guided mode.' });
      return report(result);
    }
    async function find(row) {
      let reason = '';
      for (const query of searches(row)) {
        const url = direct(row)?.url || provider.searchUrl(query);
        phase = direct(row) ? 'Opening recording' : 'Searching YouTube Music';
        logRow(row, 'Search ' + query);
        const doc = direct(row) ? await visit(url) : await openSearch(row, query, url);
        if (!doc) {
          reason = 'The search results did not refresh.';
          continue;
        }
        const guard = () => guardPage(url);
        if (direct(row)) {
          const id = direct(row).id;
          const entry = await wait(
            () => provider.watchEntry(doc, id) || provider.snapshot(doc).find((x) => x.record.trackId === id),
            8000,
            guard,
            'song row for this link'
          );
          return { record: entry.record, doc, guard };
        }
        try {
          const match = await matchResults(row, doc, query, guard);
          if (match.record) return { ...match, doc, guard };
          if (!reason || match.reason.startsWith('Multiple')) reason = match.reason;
        } catch (e) {
          guard();
          if (!e.message.includes('expected song results')) throw e;
          reason = e.message;
        }
      }
      return { reason };
    }
    try {
      publish('Starting import. New playlist visibility is ' + privacy + '.');
      for (const row of rows) if (row.status !== 'not processed') logRow(row, row.detail || row.status);
      if (!seen.size) throw Error('No valid songs to import.');
      dest = await locate();
      publish(dest.missing ? 'New destination · no changes made' : 'Checking destination ' + dest.url);
      let members = dest.missing ? new Map() : await readPlaylist({ edit: true });
      if (inspectOnly)
        return {
          url: dest.url,
          requireId: dest.requireId,
          missing: !!dest.missing,
          inventory: dest.inventory || [],
        };
      if (binding?.url && policy) cuePlans.recheck(binding, dest.inventory, policy);
      if (!resolveOnly && !dest.created && updatePrivacy) {
        const changed = await actions.changePrivacy(protectedDoc, name, privacy, playlistGuard);
        publish(
          changed ? 'Visibility update submitted. Rechecking the playlist.' : 'Visibility already matches.'
        );
        members = await readPlaylist();
      }

      const decisions = policy ? cueMatch.compare(input.songs, dest.inventory || [], policy).rows : null;
      publish('Read ' + members.size + ' distinct recordings from the playlist.');
      for (const row of rows) {
        check();
        if (row.status !== 'not processed') continue;
        await boundary?.(row.index);
        check();
        activeIndex = row.index;
        phase = 'Matching songs';
        const decision = decisions?.[row.index - 1];
        if (decision?.status === 'Duplicate') {
          row.status = 'duplicate input';
          continue;
        }
        if (decision?.status === 'Review' && decision.candidates?.length && !row.request.chosenId) {
          row.status = 'needs review';
          row.detail = decision.reason;
          logRow(row, row.detail);
          continue;
        }
        const existing =
          policy && !direct(row)
            ? decision.record
            : direct(row)
              ? members.get(direct(row).id)
              : row.artistName && !row.year
                ? select(row, [...members.values()], false).record
                : null;
        if (existing) {
          row.track = existing.trackId;
          row.status = 'already present';
          logRow(row, 'Already present · ' + row.track);
          continue;
        }
        let match;
        try {
          match = await find(row);
        } catch (e) {
          check();
          if (!/did not show the expected (?:song results|song row)/.test(e.message)) throw e;
          row.detail = e.message;
          row.status = 'search results unreadable';
          logRow(row, e.message);
          continue;
        }
        if (!match.record) {
          row.status = 'no song result';
          row.detail = match.reason;
          logRow(row, match.reason);
          continue;
        }
        const r = match.record;
        row.track = r.trackId;
        logRow(
          row,
          'Selected ' +
            r.title +
            ' · ' +
            r.artists +
            ' · ' +
            r.songUrl +
            (match.unlisted ? ' · year unlisted' : r.year ? ' · ' + r.year : '')
        );
        if (members.has(row.track)) {
          row.status = 'already present';
          logRow(row, row.status);
          continue;
        }
        if (chosen.has(row.track)) {
          row.status = 'duplicate input';
          logRow(row, 'Same recording already selected.');
          continue;
        }
        chosen.add(row.track);
        if (resolveOnly) {
          row.status = 'ready';
          row.choice = r;
          continue;
        }
        if (
          pending.has(receipt(row)) &&
          !confirm(
            'A previous save of “' +
              r.title +
              '” is unverified. It was absent from the playlist scan. Try this recording again?'
          )
        ) {
          row.status = 'awaiting verification';
          row.detail = 'Retry declined.';
          logRow(row, row.detail);
          continue;
        }
        phase = 'Saving songs';
        const save = () =>
          actions.addSong(
            r,
            dest,
            match.doc,
            match.guard,
            async () => {
              if (!pending.has(receipt(row))) await intent?.(dest.url, row.track);
              check();
              pending.add(receipt(row));
              row.status = 'awaiting verification';
              logRow(row, 'Saving to “' + name + '”.');
              await savePending();
            },
            (message) => logRow(row, message)
          );
        let result;
        try {
          result = await save();
        } catch (e) {
          check();
          // Only an unavailable menu/chooser *before* the playlist button
          // is clicked is recoverable. Never replay a playlist submission.
          if (!(e instanceof actions.SaveUnavailable) || row.status === 'awaiting verification') throw e;
          row.status = 'save unavailable';
          row.detail = e.message + ' No playlist selection was made.';
          chosen.delete(row.track);
          logRow(row, row.detail + ' Continuing with the next song.');
          continue;
        }
        row.submitted = result === 'submitted';
        row.status = row.submitted ? 'awaiting verification' : result;
        logRow(row, result + ' · pending playlist scan');
      }
      activeIndex = 0;
      if (resolveOnly) return { rows, url: dest.url };
      phase = 'Verifying playlist';
      publish('Reopening the playlist to check recording IDs.');
      members = await readPlaylist();
      if (rows.some((r) => r.submitted && !members.has(r.track))) {
        await delay(1400);
        check();
        members = await readPlaylist();
      }
      for (const row of rows) {
        if (!row.track || row.status === 'duplicate input') continue;
        row.verified = members.has(row.track);
        if (row.verified) {
          pending.delete(receipt(row));
          row.status = 'verified present';
        } else if (row.status === 'save unavailable') {
          logRow(row, 'Not saved. Included in Prepare retry.');
          continue;
        } else {
          row.status = 'membership unverified';
          row.detail = 'Recording ID ' + row.track + ' was absent from the final playlist scan.';
        }
        logRow(row, row.status + ' · ' + row.track);
      }
      await savePending();
    } catch (e) {
      if (inspectOnly || resolveOnly) throw e;
      error = e.message || String(e);
      const row = rows[activeIndex - 1];
      if (row && !row.verified && row.status !== 'duplicate input') {
        row.status = 'interrupted';
        row.detail = error;
      }
      publish('Stopped · ' + error);
    }
    activeIndex = 0;
    phase = error ? 'Import stopped' : 'Finished';
    finished = true;
    const report = publish(phase + '. ' + rows.filter((r) => r.verified).length + ' verified.');
    await cueStorage.flush();
    return report;
  }
  return { run, select, searches, songKey, destinations, inPlaylist };
})();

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
  const creditMatches = (wanted, actual) =>
    !wanted || (artist(wanted) !== '' && (' ' + artist(actual) + ' ').includes(' ' + artist(wanted) + ' '));
  const direct = (row) => (route(row.songName)?.type === 'tracks' ? route(row.songName) : null);
  function songKey(row) {
    return direct(row)?.id || JSON.stringify([norm(row.songName), artist(row.artistName), row.year || '']);
  }
  function select(row, records, yearSearch) {
    const id = direct(row)?.id;
    const candidates = [
      ...new Map(
        records
          .filter(
            (r) =>
              r.type === 'song' &&
              r.trackId &&
              (id
                ? r.trackId === id
                : !/^((music )?video)$/i.test(r.releaseType || '') &&
                  norm(row.songName) &&
                  norm(r.title) === norm(row.songName) &&
                  creditMatches(row.artistName, r.artists))
          )
          .map((r) => [r.trackId, r])
      ).values(),
    ];
    const preferred = candidates.find((r) => !row.year || r.year === row.year);
    if (preferred) return { record: preferred };
    const unknown = candidates.filter((r) => !r.year);
    if (row.year && yearSearch && unknown.length === 1) return { record: unknown[0], unlisted: true };
    if (unknown.length > 1)
      return { reason: 'Multiple recordings have no listed year. Choose one in guided mode.' };
    if (candidates.length) return { reason: 'The requested release year could not be verified.' };
    return { reason: 'No song matched the requested title and artist.' };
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
    { verifier, draftId, signal, onProgress, privacy = 'public', updatePrivacy = false, description = '' }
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
        if (/^https?:/i.test(row.songName) && !direct(row))
          throw Error('Use a YouTube Music watch link or a song title.');
        if (!direct(row) && !norm(row.songName)) throw Error('A searchable title is required.');
        if (seen.has(songKey(row))) row.status = 'duplicate input';
        else seen.add(songKey(row));
      } catch (e) {
        row.status = 'invalid input';
        row.detail = e.message;
      }
      rows.push(row);
    }
    function publish(message = '') {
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
      if (new URL(url).origin !== origin) throw Error('Invalid verification address.');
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
      const current = route(location.href);
      const opened = current?.type === 'playlists' && key(provider.sourceTitle(document)) === key(name);
      const original = destinations(document, name);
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
      if (edit && !dest.created && updatePrivacy) {
        const changed = await actions.changePrivacy(doc, name, privacy, playlistGuard);
        publish(
          changed ? 'Visibility update submitted. Rechecking the playlist.' : 'Visibility already matches.'
        );
        return readPlaylist();
      }
      if (updatePrivacy || dest.created) {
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
      const result = await CuePageExport.scan({
        doc,
        deep: true,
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
      return new Map(records.map((r) => [r.trackId, r]));
    }
    async function find(row) {
      let reason = '';
      for (const query of searches(row)) {
        const url = direct(row)?.url || provider.searchUrl(query);
        logRow(row, 'Search ' + query);
        const doc = await visit(url);
        const guard = () => guardPage(url);
        if (!direct(row)) {
          try {
            await actions.waitForResults(doc, 'song', guard);
            if (actions.filter(doc, 'song', guard)) await actions.waitForResults(doc, 'song', guard, true);
          } catch (e) {
            guard();
            if (!e.message.includes('expected song results')) throw e;
            reason = e.message;
            continue;
          }
        } else {
          const id = direct(row).id;
          const entry = await wait(
            () => provider.watchEntry(doc, id) || provider.snapshot(doc).find((x) => x.record.trackId === id),
            8000,
            guard,
            'song row for this link'
          );
          return { record: entry.record, doc, guard };
        }
        const scan = await CuePageExport.scan({
          doc,
          deep: true,
          signal,
          maxSteps: 28,
          waitMs: 200,
          stablePasses: 3,
        });
        guard();
        if (scan.changed) throw Error('Search changed while selecting a recording.');
        const match = select(row, scan.rows, Boolean(row.year && query.endsWith(' ' + row.year)));
        if (match.record) return { ...match, doc, guard };
        if (!reason || match.reason.startsWith('Multiple')) reason = match.reason;
      }
      return { reason };
    }
    try {
      publish('Starting import. New playlist visibility is ' + privacy + '.');
      for (const row of rows) if (row.status !== 'not processed') logRow(row, row.detail || row.status);
      if (!seen.size) throw Error('No valid songs to import.');
      dest = await locate();
      publish('Checking destination ' + dest.url);
      let members = await readPlaylist({ edit: true });
      publish('Read ' + members.size + ' distinct recordings from the playlist.');
      for (const row of rows) {
        check();
        if (row.status !== 'not processed') continue;
        activeIndex = row.index;
        phase = 'Matching songs';
        const existing = direct(row)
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
        const result = await actions.addSong(r, dest, match.doc, match.guard, async () => {
          pending.add(receipt(row));
          row.status = 'awaiting verification';
          logRow(row, 'Saving to “' + name + '”.');
          await savePending();
        });
        row.submitted = result === 'submitted';
        row.status = row.submitted ? 'awaiting verification' : result;
        logRow(row, result + ' · pending playlist scan');
      }
      activeIndex = 0;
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
        } else {
          row.status = 'membership unverified';
          row.detail = 'Recording ID ' + row.track + ' was absent from the final playlist scan.';
        }
        logRow(row, row.status + ' · ' + row.track);
      }
      await savePending();
    } catch (e) {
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

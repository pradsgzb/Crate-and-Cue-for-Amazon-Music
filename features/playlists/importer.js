'use strict';

// Adapted from the supplied v4.7 desktop-player importer.
// The view supplies the input and verification tab after an explicit user action.
async function importAmazonMusicPlaylist(input, {verifier, ownerToken, signal, onProgress, textInput = false, draftId, inspectOnly = false, resolveOnly = false,
  privacy: visibility = 'private', binding, policy, boundary, intent, selected}) {

  if (!['private','public'].includes(visibility)) throw Error('Amazon Music supports Private or Public.');
  const $ = (root, selector) => root.querySelector(selector);
  const $$ = (root, selector) => Array.from(root.querySelectorAll(selector));
  const byId = value => '[data-testid="' + value + '"]';
  const norm = value => String(value ?? '').normalize('NFKC')
    .replace(/[‘’]/g, "'").replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
  const songKey = (title, artist) => catalog.key(title, artist);
  function hasSong(members, song) {
    if (song.track && members.has(song.track)) return true;
    if (policy) return false;
    if (song.year) return false;
    return Boolean(song.artistName && members.has(songKey(song.songName, song.artistName))) ||
      Boolean(knownRelease(song)?.releases.some(release => members.has(release.id))) ||
      Boolean(song.selected?.artist && members.has(songKey(song.selected.title, song.selected.artist)));
  }
  const label = el => el?.getAttribute('aria-label') || el?.textContent?.trim() || '';
  // A navigation label describes the link action. The text rendered inside
  // that link is the title or credit we should compare with the input.
  const musicText = el => (el?.textContent?.trim() || (el?.getAttribute('title') ||
    el?.getAttribute('aria-label') || '').replace(/^navigate to\s+/i, '')).replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const visible = el => Boolean(el?.isConnected && el.getClientRects().length &&
    el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden');
  const enabled = el => el && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  const shown = (root, selector) => $$(root, selector).filter(visible);
  const trackRow = '[data-testid$="_TrackItem"], [data-testid$="_TrackRow"], ' +
    '[data-testid*="SearchResults"][data-testid$="_SongItem"]';
  const searchWidget = '[data-testid="SearchResultsWidget_TopResults"],[data-testid="SearchResultsWidget_Track"]';
  const horizontalItem = '[data-testid~="HorizontalItem"],[data-testid^="HorizontalItem,"]';
  const trackMenu = '[data-testid*="Track_ContextMenu" i]';
  const trackAction = trackMenu + '[id],button[data-testid$="SearchResultsWidget_Item_OverflowMenu"][id]';
  const optionButton = 'button[data-testid$="_OverflowMenu"],button[aria-label^="More options" i],button[aria-label="More" i],' +
    'button[data-testid*="Track_ContextMenu" i],[data-testid*="Track_ContextMenu" i] button,' +
    '[role="button"][data-testid*="Track_ContextMenu" i],[data-testid*="Track_ContextMenu" i] [role="button"]';
  const outsideCollection = 'nav,aside,footer,[role="navigation"],[inert],[aria-hidden="true"],' +
    '[data-testid*="recommend" i],[data-testid*="similar" i],[data-testid*="queue" i],' +
    '[data-testid*="playerbar" i],[data-testid*="playbackbar" i],[data-testid*="nowplaying" i]';
  const pickerSelector = byId('AddToPlaylistModal');
  const dialogSelector = '[role="dialog"],[role="alertdialog"]';
  const skipSelector = 'button[data-testid$="AddToPlaylist_SkipDuplicateButton"],button[aria-label="Skip Duplicate" i]';
  const listContent = '[data-testid="AddToPlaylist_RecentsList"],[data-testid="PlaylistItem_Title"],[data-testid$="AddToPlaylist_CreatePlaylistButton"]';
  const createSelector = byId('CreatePlaylistModal');
  const buttonSelector = 'button, [role="button"]';
  const lock = Symbol.for('amazonMusic.playlistImporter.running');

  function required(value, path) {
    if (typeof value !== 'string' || !value.trim()) throw new Error(path + ' must be a nonempty string.');
    return value.trim();
  }

  const name = typeof input?.albumName === 'string' ? input.albumName.trim() : '';
  const entries = Array.isArray(input?.songs) ? input.songs : [];
  const rows = entries.map((song, index) => {
    const row = {
      index: index + 1, songName: '', artistName: '', status: 'not processed', stage: 'queued',
      track: null, detail: '', attempts: 0, submitted: false, verified: null, searchQueries: [], lookups: [], errors: [], actions: []
    };
    try {
      Object.assign(row, playlistInput.songFields(song, index));
      row.request=song;
      if(selected&&!selected.includes(index))row.status='excluded';
    } catch (error) {
      row.songName = typeof song?.songName === 'string' ? song.songName.trim() : '';
      row.artistName = typeof song?.artistName === 'string' ? song.artistName.trim() : '';
      row.status = 'invalid input'; row.detail = error.message;
    }
    return row;
  });

  class Timeout extends Error { }
  async function wait(read, description, ms = 12000) {
    const deadline = Date.now() + ms;
    do {
      signal.throwIfAborted();
      const value = read();
      if (value) return value;
      await sleep(150);
    } while (Date.now() < deadline);
    throw new Timeout('Timed out waiting for ' + description + '.');
  }

  function unique(items, description) {
    if (items.length > 1) throw new Error('Multiple ' + description + ' found. Resolve the ambiguity and rerun.');
    return items[0];
  }

  function named(root, selector, names) {
    return unique(shown(root, selector).filter(el => names.includes(norm(label(el)))), names.join(' / '));
  }

  function click(el) {
    signal.throwIfAborted();
    if (!el?.isConnected || !enabled(el)) throw new Error('The selected control disappeared or is disabled.');
    el.click();
  }

  function setInput(el, value) {
    const w = el.ownerDocument.defaultView;
    el.focus();
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  }

  function openMenu(button) {
    // Radix listens for primary pointerdown on its menu trigger. Other builds use click.
    const w = button.ownerDocument.defaultView;
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    for (const type of ['pointerdown', 'pointerup']) {
      button.dispatchEvent(new w.PointerEvent(type, {
        bubbles: true, cancelable: true, pointerType: 'mouse', isPrimary: true,
        button: 0, buttons: type === 'pointerdown' ? 1 : 0
      }));
    }
    if (button.isConnected && !button.closest('[aria-haspopup="menu"][data-state="open"]') &&
      !shown(button.ownerDocument, '[role="menu"]').length) click(button);
  }

  // Catalog matching is independent of menus, navigation, and playlist writes.
  function trackMetadata(row) {
    const album = musicText($(row, '[data-testid$="_AlbumTitle"],a[href*="/albums/"]:not([href*="trackAsin="])'));
    const duration = $$(row, '[aria-label]').map(el => el.getAttribute('aria-label'))
      .find(value => /^\d{1,3}:\d\d(?::\d\d)?$/.test(value));
    const date = $(row, 'time[datetime],[itemprop="datePublished"],[data-testid*="ReleaseYear" i],[data-testid*="ReleaseDate" i]');
    const releaseYear = (date?.getAttribute('datetime') || date?.getAttribute('content') || date?.textContent || '')
      .match(/\b(?:19|20)\d{2}\b/)?.[0];
    return { album, duration, releaseYear };
  }

  const catalog = (() => {
    const creditNode = 'a[href*="/artists/"],[data-testid$="_ArtistName"],[data-testid$="_TrackArtists"],[data-testid$="_ArtistText"]';
    const titleNode = '[data-testid$="_TrackTitle"],[data-testid="TrackTitle"],[data-testid$="_SongTitle"]';
    const itemTitle = '[data-testid="ItemMetadata_PrimaryText"],[data-testid$="_PrimaryText"]';
    const cardBoundary = '[data-testid~="SearchResultsWidget_Item"],[data-testid$=",SearchResultsWidget_Item"],' +
      '[data-testid="CarouselItem"],[data-testid="TrackTile"],[data-playback-engage-region][id]';
    const songCard = '[data-testid="ListItem"],' + cardBoundary;
    const rowNode = '[data-testid$="TrackRow" i],[data-testid$="TrackItem" i],[data-testid$="TrackListItem" i],' +
      '[data-testid$="SongItem" i],[role="row"],[role="listitem"],tr,li';
    const clean = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/['.]/g, '').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
    const feat = /\s+(?:feat\.?|ft\.?|featuring)\s+/i;
    const people = text => Array.from(new Set(clean(text).replace(/[(\[]((?:feat(?:uring)?|ft)\s+[^)\]]+)[)\]]/g, ' $1')
      .split(/\s*(?:,|;|&|\s[+×x]\s|\band\b|\bfeat(?:uring)?\b|\bft\b)\s*/i)
      .map(s => s.trim()).filter(Boolean))).sort().join('|');
    const remaster = /(?:\s*[(\[]|\s+[-–—]\s+)((?:\d{4}\s+)?(?:digitally\s+)?remaster(?:ed)?(?:\s+(?:in\s+)?\d{4})?(?:\s+version)?)[)\]]?$/i;

    function workTitle(title, credits) {
      // Some classical releases prefix the work with the credited composer's surname.
      let value = clean(title).replace(/^([^:]+):\s+/, (prefix, composer) =>
        credits.split('|').some(person => person === composer || person.endsWith(' ' + composer)) ? '' : prefix);
      value = value.replace(/\b(no|op|cd|l|k|bwv)\s*(?=\d)/g, '$1 ')
        .replace(/,?\s+\b(?:part|pt)\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/g, (_, n) =>
          ' part ' + (/^\d+$/.test(n) ? n : 'one two three four five six seven eight nine ten'.split(' ').indexOf(n) + 1));
      // Aliases are scoped to the credited artist and the complete work title.
      // https://marconiunion.bandcamp.com/album/weightless-ambient-transmissions-vol-2
      if (credits === 'marconi union' && value === 'weightless') return 'weightless part 1';
      // https://imslp.org/wiki/R%C3%AAverie_(Debussy,_Claude)
      if (credits.split('|').includes('claude debussy') && /^reverie(?:,? (?:l 68|cd 76)){1,2}$/.test(value)) return 'reverie';
      if (credits === 'joe hisaishi' && value === 'one summers day') return 'one summer day';
      return value;
    }

    function identity(title, artist) {
      const titleCredits = [];
      const plain = norm(title).replace(/\s*[([](?:feat\.?|ft\.?|featuring)\s+([^\])]+)[\])]/gi, (_, names) => {
        titleCredits.push(names);
        return '';
      }).trim();
      const artistParts = norm(artist).split(feat);
      let credits = people([artist, ...titleCredits].filter(Boolean).join(','));
      // Amazon also bills the pianist alone on its L. 68 release. Keep this
      // alias specific to the full work and this performer.
      const thibaudetReverie = credits === 'jean-yves thibaudet' &&
        /^(?:debussy: )*(?:reverie,? (?:l\s*68|cd\s*76))(?:: reverie)?$/.test(clean(plain));
      if (thibaudetReverie) credits = people('Claude Debussy & Jean-Yves Thibaudet');
      const guestNames = new Set(people([...artistParts.slice(1), ...titleCredits].join(',')).split('|'));
      const lead = people(artistParts[0]).split('|').filter(person => !guestNames.has(person)).join('|');
      const edition = plain.match(remaster);
      return {
        title: thibaudetReverie ? 'reverie' : workTitle(plain, credits),
        base: thibaudetReverie ? 'reverie' : workTitle(plain.replace(remaster, ''), credits), remaster: Boolean(edition),
        year: edition?.[1].match(/\d{4}/)?.[0], credits, lead, guests: titleCredits.length > 0 || artistParts.length > 1
      };
    }

    function record(row) {
      const titleEl = $(row, titleNode) || $(row, itemTitle);
      const links = $$(row, trackLink);
      const textLink = links.find(a => !a.closest('[aria-hidden="true"],[hidden]') && a.textContent.trim());
      const link = titleEl?.closest(trackLink) || textLink || links[0];
      const context = $(row, trackAction);
      const contextId = /^[A-Z0-9]{10}$/i.test(context?.id || '') ? context.id.toUpperCase() : '';
      const id = trackId(link) || contextId;
      const creditLinks = [...new Set($$(row, 'a[href*="/artists/"]').map(musicText).filter(Boolean))];
      const accessible = ($(row, '[data-testid="ListItem"][aria-label]') || row).getAttribute('aria-label');
      const parts = accessible?.match(/^(.+)\s+by\s+(.+)$/i);
      const title = musicText(titleEl?.textContent.trim() ? titleEl : textLink) ||
        parts?.[1] || musicText(titleEl) || musicText(link);
      const secondary = $(row, '[data-testid="ItemMetadata_SecondaryText"],[data-testid$="_SecondaryText"]');
      const artist = creditLinks.join(' & ') || musicText($(row, creditNode)) || parts?.[2] ||
        row.getAttribute('secondary-text') || musicText(secondary).replace(/^(?:song|track)\s*[•·]\s*/i, '');
      return { row, title, artist, id, ...trackMetadata(row) };
    }

    // Recognize a track from its own title link and artist in layouts without
    // a track-row test ID. Never borrow credits from a collection of tracks.
    function enclosingRow(el, root) {
      const typed = el.closest(rowNode + ',' + horizontalItem + ',' + songCard);
      if (typed && root.contains(typed)) {
        // The menu may be a sibling of the metadata, inside the same card.
        for (let p = typed; p && p !== root; p = p.parentElement) {
          if ($$(p, '[data-testid="ListItem"]').length > 1 || $$(p, optionButton).length > 1 ||
              new Set($$(p, trackLink).map(trackId).filter(Boolean)).size > 1) break;
          if ($(p, optionButton) || $(p, trackMenu + '[id]')) return p;
          if (p.matches(cardBoundary)) break;
        }
        return typed;
      }
      const id = trackId(el.closest('a[href]')) || el.id;
      let metadata = null;
      for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
        if (el.matches(trackMenu) && $(p, '[data-testid="ListItem"]')) {
          if ($$(p, '[data-testid="ListItem"]').length !== 1 || $$(p, trackMenu + '[id]').length !== 1) break;
          return p;
        }
        if (!$(p, creditNode)) continue;
        const ids = new Set($$(p, trackLink).map(trackId).filter(Boolean));
        if (ids.size !== 1 || !ids.has(id)) break;
        if (!metadata) metadata = p;
        if ($(p, optionButton)) return p;
      }
      return metadata;
    }

    function records(root) {
      const widgets = shown(root, searchWidget);
      const scopedSearch = widgets.length || searchHeading(root) !== null ||
        $(root, '[data-testid^="SearchResultsWidget_"]');
      const scopes = widgets.length ? widgets : [root];
      const items = [];
      for (const scope of scopes) {
        const seen = new Set();
        // A visible ListItem can have no song link and a hover-only menu.
        // Use the ID in that same card, then reveal the control on selection.
        for (const link of contentLinks(scope, trackLink + ',' + trackMenu + '[id],[data-testid="ListItem"]')) {
          if (link.closest('[data-testid="SearchResultsWidget_Album"],[data-testid="SearchResultsWidget_Playlist"],' +
              '[data-testid="SearchResultsWidget_PodcastEpisode"],[data-testid="SearchResultsWidget_Artist"],' +
              '[data-testid="SearchResultsWidget_Station"],[data-testid="SearchResultsWidget_Video"]')) continue;
          const row = enclosingRow(link, scope);
          if (!row || seen.has(row)) continue;
          seen.add(row);
          if (scope === root && scopedSearch && !row.matches(trackRow + ',' + songCard) &&
            !link.matches('a[data-testid*="SearchResults"][data-testid$="_TrackTitle"]')) continue;
          const entity = $(row, '[data-testid$="_EntityLabel"]');
          if (entity && !['song', 'track'].includes(norm(entity.textContent))) continue;
          if (/(?:Album|Artist|Playlist|Station|Podcast(?:Episode|Show)?)Item(?:,|$)/i.test(row.dataset.testid || '')) continue;
          const item = record(row);
          // A list wrapper or an album with embedded previews is not a song card.
          if (!item.id || !item.title || $$(row, '[data-testid="ListItem"]').length > 1 ||
              $$(row, trackLink).some(a => trackId(a) !== item.id) ||
              $$(row, trackAction).some(m => /^[A-Z0-9]{10}$/i.test(m.id) && m.id.toUpperCase() !== item.id)) continue;
          const section = scope.dataset.testid === 'SearchResultsWidget_TopResults' ? 'Top Results' :
            scope.dataset.testid === 'SearchResultsWidget_Track' ? 'Songs' : 'track results';
          items.push({ ...item, section });
        }
      }
      return items;
    }

    function evaluate(want, c, optionalCredits = false) {
      if (!c.title || (!c.artist && (!optionalCredits || want.credits)) || !c.id) return 'metadata missing';
      const got = identity(c.title, c.artist);
      const equivalentMaster = !want.remaster && got.remaster && want.title === got.base;
      const sameMaster = want.remaster && got.remaster && want.base === got.base && want.year && want.year === got.year;
      if (want.title !== got.title && !sameMaster && !equivalentMaster) return 'title/version differs';
      if (optionalCredits && !want.credits) return equivalentMaster ? 2 : 0;
      const sameCredits = want.credits === got.credits;
      if (!sameCredits && !(got.guests && !want.guests && want.credits === got.lead)) {
        if (optionalCredits && want.credits.split('|').every(name => got.credits.split('|').includes(name))) return equivalentMaster ? 5 : 4;
        return 'artist differs';
      }
      return (equivalentMaster ? 2 : 0) + (sameCredits ? 0 : 1);
    }

    function match(song, candidates, expectedId) {
      const want = identity(song.songName, song.artistName);
      const reasons = {};
      const samples = [];
      const ranked = new Map();
      for (const c of candidates) {
        const rank = evaluate(want, c);
        const reason = typeof rank === 'number' ? ['exact', 'featured credit', 'remaster', 'remaster with guest'][rank] : rank;
        reasons[reason] = (reasons[reason] || 0) + 1;
        samples.push([c.title.slice(0, 90), c.artist.slice(0, 90), reason]);
        if (typeof rank === 'number' && (!expectedId || expectedId === c.id) &&
          (!ranked.has(c.id) || rank < ranked.get(c.id).rank)) ranked.set(c.id, { ...c, rank });
      }
      // Keep a same-title wrong-artist result in a short diagnostic sample even
      // when several unrelated results precede it.
      const priority = sample => sample[2] === 'title/version differs' ? 2 : sample[2] === 'metadata missing' ? 1 : 0;
      samples.sort((a, b) => priority(a) - priority(b));
      const sectionRank = candidate => candidate.section === 'Top Results' ? 0 : 1;
      const ordered = [...ranked.values()].sort((a, b) => a.rank - b.rank || sectionRank(a) - sectionRank(b));
      const best = ordered[0];
      const peers = ordered.filter(c => c.rank === best?.rank);
      // Different releases of the requested title often have different catalog IDs.
      // Retain meaningful version information and reject conflicting guest credits.
      const creditSets = new Set(peers.map(c => identity(c.title, c.artist).credits));
      const ambiguous = creditSets.size > 1;
      const tied = peers.length > 1 ? peers.map(c => c.id) : [];
      const found = best && !ambiguous ? { ...best, releaseIds: tied } : null;
      return { found, rank: best?.rank, ambiguous, reasons, samples: samples.slice(0, 3), tied };
    }
    // Only fully equivalent titles and complete credits can suppress a search at preflight.
    function key(title, artist) {
      const id = identity(title, artist);
      return JSON.stringify([id.title, artist ? id.credits : null]);
    }
    const bucket = (title, artist) => identity(title, artist).base;
    function choose(song, candidates, yearQuery, rejected) {
      const want = identity(song.songName, song.artistName);
      const ranked = [];
      for (const c of candidates) {
        const rank = evaluate(want, c, true);
        if (typeof rank !== 'number') { rejected?.add(rank); continue; }
        if (song.year && (c.releaseYear ? c.releaseYear !== song.year : !yearQuery)) {
          rejected?.add(c.releaseYear ? 'release year differs' : 'release year unlisted');
          continue;
        }
        ranked.push({candidate: c, rank: rank + (song.year && !c.releaseYear ? 10 : 0)});
      }
      ranked.sort((a, b) => a.rank - b.rank);
      const best = ranked[0];
      if (!best) return null;
      if (song.year && !best.candidate.releaseYear && ranked.some(r => r.rank === best.rank && r.candidate.id !== best.candidate.id)) {
        rejected?.add('ambiguous year');
        return null;
      }
      let selection = song.artistName ? 'matching title and artist' : 'first matching title';
      if (song.year) selection = best.candidate.releaseYear ? 'matching release year' : 'year in query; release year unlisted';
      return {...best.candidate, selection};
    }
    return { titleNode, record, records, match, key, bucket, choose };
  })();

  // Amazon catalog releases verified against the track pages. Every link is
  // resolved on the current storefront and checked again against visible metadata.
  const releaseIndex = new Map([
    [songKey('Rêverie, CD 76', 'Claude Debussy & Jean-Yves Thibaudet'), {
      releases: [{ id: 'B0BB54HLG3', album: 'World of Classical Music: Debussy' },
      { id: 'B09ZSKMMWP', album: 'Debussy: Rainy Day Classical' },
      { id: 'B08346TLWC', album: 'Relaxing Debussy' }],
      queries: ['Debussy Rêverie CD 76 Thibaudet', 'Rêverie L. 68 Jean-Yves Thibaudet']
    }],
    [songKey('Kong', 'Bonobo'), {
      releases: [{ id: 'B073S7HKRH', album: 'Black Sands', albumId: 'B073LPXC7R' }],
      queries: ['Kong Bonobo Black Sands']
    }]
  ]);
  const knownRelease = song => song.year ? undefined : releaseIndex.get(songKey(song.songName, song.artistName));

  function pressEnter(field) {
    const w = field.ownerDocument.defaultView;
    for (const type of ['keydown', 'keyup']) field.dispatchEvent(new w.KeyboardEvent(type, {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, composed: true, cancelable: true
    }));
  }

  // Amazon can replace the collapsed input with a controlled, editable field
  // on click. Use events from that field's window, including in the helper.
  function activateSearch(field) {
    const w = field.ownerDocument.defaultView;
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      signal.throwIfAborted();
      if (!field.isConnected) return;
      const EventType = type.startsWith('pointer') ? w.PointerEvent : w.MouseEvent;
      field.dispatchEvent(new EventType(type, {
        bubbles: true, composed: true, cancelable: true, pointerType: 'mouse',
        isPrimary: true, button: 0, buttons: type.endsWith('down') ? 1 : 0, view: w
      }));
      if (type === 'mousedown' && field.isConnected) field.focus({preventScroll: true});
    }
    if (field.isConnected) click(field);
  }

  async function submitSearch(locate, query, icon, retry = false) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const field = await wait(locate, 'the Amazon Music song search field', attempt ? 1800 : 10000);
      activateSearch(field);
      await sleep(80);
      signal.throwIfAborted();
      if (field !== locate() || field.readOnly) continue;
      const doc = field.ownerDocument, w = doc.defaultView;
      if (doc.activeElement !== field) field.focus({preventScroll: true});
      if (doc.activeElement !== field || field !== locate()) continue;
      const event = {bubbles: true, composed: true, inputType: 'insertText', data: query};
      if (!field.dispatchEvent(new w.InputEvent('beforeinput', {...event, cancelable: true}))) continue;
      if (field !== locate() || field.readOnly) continue;
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(field, query);
      field.dispatchEvent(new w.InputEvent('input', event));
      field.dispatchEvent(new w.Event('change', {bubbles: true, composed: true}));
      // Wait out the player's render before submitting or using a detached field.
      await sleep(100);
      signal.throwIfAborted();
      if (field !== locate() || field.value !== query || doc.activeElement !== field) continue;
      const button = !retry && icon?.();
      if (button) click(button);
      else pressEnter(field);
      if (retry) return;
      return async () => {
        const live = locate();
        if (live?.value && live.value !== query) return;
        if (!live) {
          const opener = icon?.();
          if (!opener) return;
          click(opener);
        }
        await submitSearch(locate, query, null, true);
      };
    }
    throw new Error('Amazon Music did not keep the search field active. Close any player dialogs and retry.');
  }

  function searchHeading(root) {
    for (const el of shown(root, 'h1,h2,h3,h4,[role="heading"]')) {
      const match = el.textContent.trim().match(/^search results for\s+(.+)$/i);
      if (match) return norm(match[1].replace(/^[“"‘]|[”"’]$/g, ''));
    }
    return null;
  }

  function songsFilter(root) {
    const controls = shown(root, 'button,[role="tab"],[role="button"]').filter(el =>
      enabled(el) && !el.closest('a[href]') && el.getAttribute('aria-selected') !== 'true');
    const pill = controls.find(el => el.dataset.testid?.endsWith('SearchResultsTypeFilter_Pill_song'));
    const more = controls.find(el => norm(label(el)) === 'see more' && el.closest('[data-testid="SearchResultsWidget_Track"]'));
    return pill || more || controls.find(el => ['see all songs', 'show all songs', 'view all songs'].includes(norm(label(el)))) ||
      controls.find(el => norm(label(el)) === 'songs' && el.closest('[role="tablist"],[data-testid*="Search" i]'));
  }

  async function findRecording(song, submit, surface, expectedId = null, inPlaylist = false) {
    function read() {
      const root = surface();
      const candidates = catalog.records(root);
      const results = shown(root, '[data-testid="CarouselItem"]')[0];
      const empty = !candidates.length && /\bno (?:search )?results\b/i.test(root.innerText);
      const busy = root.matches('[aria-busy="true"]') || shown(root, '[aria-busy="true"]').length > 0;
      const signature = JSON.stringify(candidates.map(c => [c.id, c.title, c.artist, c.releaseYear, c.album, c.duration]));
      const marker = candidates[0]?.row || results || (empty && $(root, 'p,[role="status"],[data-testid*="NoResults" i]'));
      return { candidates, empty, busy, signature, marker, results, heading: inPlaylist ? null : searchHeading(root) };
    }
    async function attempt(query, mode, issue) {
      const before = read();
      let previous = before;
      let fresh = false;
      let sawLoading = false;
      const started = Date.now();
      const trace = { source: inPlaylist ? 'playlist search' : 'catalog', mode, query };
      song.lookups.push(trace);
      let retryIfIdle = await issue();
      const submitted = Date.now();
      let stableSince = submitted;
      let state, found, ready, settled, ranked, rejections;
      do {
        signal.throwIfAborted();
        state = read();
        if (previous.marker !== state.marker || previous.signature !== state.signature ||
          previous.empty !== state.empty || previous.busy !== state.busy || previous.heading !== state.heading) {
          fresh = true;
          stableSince = Date.now();
        }
        previous = state;
        // A previously selected ID is binding when reopening the menu or using
        // the destination playlist's own Add songs screen.
        if (expectedId) found = state.candidates.find(c => c.id === expectedId);
        else if (policy) {
          rejections = {};
          ranked = cuePlans.choose(song.request, state.candidates, {...policy, rejections});
          found = ranked.record;
        }
        else if (textInput || song.year || !song.artistName) found = catalog.choose(song, state.candidates, mode.includes('year'));
        else found = state.candidates[0];
        const rowsChanged = before.marker !== state.marker || before.signature !== state.signature;
        const sameQuery = state.heading === norm(query) && before.heading === state.heading;
        const headingOK = state.heading === null ? before.heading === null : state.heading === norm(query);
        sawLoading = sawLoading || state.busy || (!state.marker && Boolean(before.marker));
        ready = headingOK && !state.busy && (rowsChanged || sameQuery || sawLoading || (inPlaylist && found));
        settled = Date.now() - stableSince >= (found ? 650 : 1450);
        if (ready && settled && (found || state.candidates.length || state.empty || state.results)) break;
        if (retryIfIdle && !ready && !fresh && !state.busy && Date.now() - submitted > 2200) {
          trace.idleRetry = true;
          await retryIfIdle();
          retryIfIdle = null;
        }
        if (Date.now() - submitted >= 12000) break;
        await sleep(180);
      } while (true);
      const readable = Boolean(ready && settled && (state.candidates.length || state.empty || state.results));
      // Apply the fallback to this query's settled Songs list, before a
      // broader title-only query can replace it with a different first hit.
      if (readable && !found && !expectedId && !inPlaylist && ranked &&
          cuePlans.useAmazonOrder(song.request, policy)) {
        const first = state.candidates.find(c => c.section === 'Songs') ||
          state.candidates.find(c => c.section === 'Top Results' || c.row.matches(trackRow) ||
            $(c.row, '[data-testid*="SearchResults"][data-testid$="_TrackTitle"]'));
        if (first) {
          found = first;
          trace.fallback = true;
          trace.rejections = rejections;
        }
      }
      Object.assign(trace, {
        ms: Date.now() - started, rows: state.candidates.length, fresh, busy: state.busy, heading: state.heading,
        outcome: !readable ? 'no fresh results' : found ? 'selected' : expectedId ? 'selected track ID absent' :
          ranked?.candidates.length ? 'needs review' : 'no song result'
      });
      if (readable && ranked) {
        // Keep evidence from settled results only. Do not offer stale rows
        // from the preceding search while the new page is still loading.
        trace.reason = ranked.reason;
        trace.score = trace.fallback ? ranked.candidates.find(c => c.record === found)?.score ?? 0 : ranked.score;
        trace.margin = ranked.margin;
        if (!found && state.candidates.length) {
          trace.rejections = rejections;
          const sample = ranked.candidates.length ? ranked.candidates.map(c => c.record) : state.candidates;
          trace.sample = sample.slice(0, 3).map(c => [c.title.slice(0, 120), c.artist.slice(0, 160), c.id]);
        }
        if (ranked.candidates.length && (!song.options?.length || found || ranked.score >= song.options[0].score)) {
          song.options = ranked.candidates.map(c => ({...c, record: {...c.record, row: undefined}}));
          song.matchReason = ranked.reason;
        }
      } else if (readable && !found && !expectedId && state.candidates.length && (textInput || song.year || !song.artistName)) {
        const rejected = new Set();
        catalog.choose(song, state.candidates, mode.includes('year'), rejected);
        trace.rejected = [...rejected];
      }
      if (readable && found) {
        trace.selectedId = found.id;
        trace.section = found.section;
        trace.selection = expectedId ? 'selected track ID' : trace.fallback ? 'First song fallback' :
          ranked?.reason || found.selection || 'first song result';
        if (song.year) { trace.requestedYear = song.year; trace.catalogYear = found.releaseYear || null; }
        trace.sample = [found.title, found.artist];
      } else if (!state.candidates.length) {
        const root = surface();
        trace.layout = {
          trackLinks: $$(root, trackLink).length, artistLinks: $$(root, 'a[href*="/artists/"]').length,
          widgets: [...new Set($$(root, '[data-testid^="SearchResultsWidget_"]').map(el => el.dataset.testid))].slice(0, 6)
        };
      }
      diagnostics.checkpoint();
      return { found: readable && found ? { ...found, selection: trace.selection, fallback: !!trace.fallback } : null, readable };
    }

    let readable = false;
    const queries = [];
    if (song.artistName && song.year) queries.push([[song.songName, song.artistName, song.year].join(' '), 'title + artist + year']);
    if (song.year) queries.push([song.songName + ' ' + song.year, 'title + year']);
    if (song.artistName) queries.push([song.songName + ' ' + song.artistName, 'title + artist']);
    queries.push([song.songName, 'title'], [song.songName, 'Songs filter']);
    const work = song.songName.match(/^(.+?),\s*(?:CD|L\.|K\.|BWV|Op\.)\s*\d+/i);
    if (work && song.artistName) {
      const performers = song.artistName.split(/\s*(?:,|&)\s*/);
      queries.push([work[1] + ' ' + performers[performers.length - 1], 'work + performer']);
    }
    for (const query of knownRelease(song)?.queries || []) queries.push([query, 'recording-specific query']);
    for (const [query, mode] of queries) {
      let issue;
      if (mode === 'Songs filter') {
        const filter = !inPlaylist && songsFilter(surface());
        if (!filter) continue;
        issue = () => click(filter);
      } else {
        issue = () => { song.searchQueries.push(query); return submit(query); };
      }
      const result = await attempt(query, mode, issue);
      readable = readable || result.readable;
      if (result.found) return result;
    }
    return { found: null, readable };
  }

  let requestedForeground = false;
  async function search(song, getDocument = () => document, expectedId = null) {
    if (!requestedForeground && ownerToken && getDocument() === document && document.hidden &&
        !verifier.closed && verifier.document.hasFocus()) {
      requestedForeground = true;
      // The verification tab can take focus just before the first search.
      await chrome.runtime.sendMessage({channel: 'playlist', op: 'focusSearch', token: ownerToken})
        .catch(() => {}); // Field activation still works in many background players.
    }
    const available = el => enabled(el) && !el.closest(dialogSelector + ',[inert],[aria-hidden="true"]');
    const locate = () => {
      const doc = getDocument();
      const box = shown(doc, 'input[data-testid="SearchBox_TextInput"],[data-testid="SearchBox_TextInput"] input')
        .find(available);
      return box || shown(doc, 'header [role="search"] input,header input[type="search"],nav input[type="search"],' +
        'header input[role="searchbox"],input[aria-label="Search Amazon Music" i],input[placeholder="Search Amazon Music" i]')
        .find(el => available(el) && ['search', 'text'].includes(el.type));
    };
    const icon = () => shown(getDocument(), byId('SearchBox_SearchIconButton')).find(available);
    return findRecording(song, async query => {
      const control = await wait(() => locate() || icon() ||
        shown(getDocument(), 'header button[aria-label="Search" i],nav button[aria-label="Search" i]').find(available),
        'the Amazon Music search box');
      if (control.localName !== 'input') click(control);
      return submitSearch(locate, query, icon);
    }, () => main(getDocument()), expectedId);
  }

  async function openPicker(expectedId, doc = document) {
    let current;
    const hovered = new WeakSet();
    const button = await wait(() => {
      const candidates = catalog.records(main(doc)).filter(c => c.id === expectedId);
      for (const candidate of candidates) {
        const row = candidate.row;
        if (!hovered.has(row)) {
          hovered.add(row);
          row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
          row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        }
        const exact = $$(row, trackAction).find(m => m.id.toUpperCase() === expectedId);
        const control = (exact?.matches(optionButton) ? exact : exact && $(exact, optionButton)) ||
          $(row, optionButton);
        if (control?.matches(trackAction) && /^[A-Z0-9]{10}$/i.test(control.id) &&
            control.id.toUpperCase() !== expectedId) continue;
        if (enabled(control) && row.isConnected) {
          current = candidate;
          return control;
        }
      }
      return null;
    }, 'the options button on the selected recording');
    await openAddMenu(doc, button, current.title);
    return wait(() => playlistList(doc), 'the playlist picker');
  }

  async function openAddMenu(doc, button, title) {
    openMenu(button);
    const item = await wait(() => {
      const menu = unique(shown(doc, '[role="menu"]'), 'open track menus');
      if (!menu) return null;
      const typed = $(menu, '[data-testid="OverflowMenu_Option_AddToPlaylist"] [role="menuitem"]');
      if (typed) return typed;
      const choices = shown(menu, '[role="menuitem"],button').filter(button =>
        norm(musicText(button)) === 'add to playlist' ||
        ['add to playlist', norm('Add ' + title + ' to Playlist')].includes(norm(label(button))));
      return unique(choices.filter(button => !choices.some(other => other !== button && button.contains(other))),
        'Add to Playlist commands');
    }, 'Add to Playlist');
    const aria = item.getAttribute('aria-label') || '';
    const command = item.getAttribute('accessibilitylabel') || (/^add .+ to playlist$/i.test(aria) && aria);
    if (command && norm(command) !== norm('Add ' + title + ' to Playlist')) {
      throw new Error('The menu belongs to another recording.');
    }
    click(item);
  }

  // Verify the on-screen identity before opening any menu. Album redirects
  // require an identified track row, since the album header has its own menu.
  function releaseControl(doc, song, release) {
    const root = main(doc);
    const { id, album } = release;
    const excluded = outsideCollection + ',[data-testid*="related" i]';
    const head = contentLinks(root, 'h1,[role="heading"][aria-level="1"]').find(el => !el.closest(excluded));
    const ownTrackPage = /\/tracks\/[^/]+\/?$/.test(doc.location.pathname) && trackIdFromUrl(doc.location.href) === id;
    function select(title, artist) {
      const match = catalog.match(song, [{ id, title, artist, section: 'catalog link' }], id).found;
      return match?.rank === 0 ? match : null;
    }
    const getControls = parts => parts.flatMap(el => [el, ...$$(el, buttonSelector)])
      .filter(el => el.matches(buttonSelector) && visible(el) && enabled(el) && !el.closest(excluded));
    function action(parts, candidate) {
      if (!candidate) return null;
      const controls = [...new Set(getControls(parts))];
      const menuLabel = norm('More options for ' + candidate.title);
      const specific = controls.find(el => norm(label(el)) === menuLabel);
      if (specific) return { candidate, button: specific, opensPicker: false };
      if (controls.some(el => norm(label(el)).startsWith('more options for '))) return null;
      const add = controls.filter(el => ['add to playlist', norm('Add ' + candidate.title + ' to playlist')].includes(norm(label(el))));
      if (add.length === 1) return { candidate, button: add[0], opensPicker: true };
      const menus = controls.filter(el => ['more', 'more options'].includes(norm(label(el))) ||
        (!el.getAttribute('aria-label') && /overflowmenu|moreoptions/i.test(el.dataset.testid || '')));
      return menus.length === 1 ? { candidate, button: menus[0], opensPicker: false } : null;
    }
    const creditSelector = 'a[href*="/artists/"],[data-testid$="_ArtistName"],[data-testid$="_TrackArtists"]';
    let albumArtist = '';
    if (head) {
      // Siblings up to the next content section belong to the title block.
      // Never use credits from Related Artists or from the album track list.
      let branch = head;
      for (let parent = branch.parentElement; parent; branch = parent, parent = parent.parentElement) {
        const parts = [];
        for (let part = branch; part; part = part.nextElementSibling) {
          const boundary = 'h1,h2,h3,h4,[role="heading"],' + trackLink + ',[role="row"],[role="list"]';
          if (part.closest(excluded) || (part !== branch && (part.matches(boundary) || $(part, boundary)))) break;
          if (part === branch && $$(part, boundary).some(el => el !== head && !head.contains(el))) break;
          parts.push(part);
        }
        const credits = parts.flatMap(el => [el, ...$$(el, creditSelector)])
          .filter(el => el.matches(creditSelector) && !el.closest(excluded)).map(label).filter(Boolean);
        const artist = [...new Set(credits)].join(' & ');
        if (artist && norm(label(head)) === norm(album)) albumArtist = artist;
        if (ownTrackPage) {
          const found = action(parts, select(label(head), artist));
          if (found) return found;
        }
        if (parent === root || !root.contains(parent)) break;
      }
    }
    const anchors = contentLinks(root, trackLink + ',[data-track-id],[data-track-asin],[primary-href]')
      .filter(el => !el.closest(excluded) && (trackId(el) === id || el.getAttribute('data-track-id') === id ||
        el.getAttribute('data-track-asin') === id || trackIdFromUrl(el.getAttribute('primary-href')) === id));
    for (const anchor of anchors) {
      for (let row = anchor; row && row !== root; row = row.parentElement) {
        if ($(row, 'h1,h2,[aria-level="1"],[role="list"]') || row.matches('[role="list"],[role="grid"],table,ul,ol')) break;
        if ($$(row, trackLink).some(link => trackId(link) !== id)) break;
        const c = catalog.record(row);
        const title = c.title || row.getAttribute('primary-text') || label(anchor);
        const artist = c.artist || row.getAttribute('secondary-text') || albumArtist;
        const found = action([row], select(title, artist));
        if (found) return found;
      }
    }
    return null;
  }

  async function pickerFromRelease(song, info) {
    for (const release of info.releases) {
      const paths = ['/tracks/' + release.id];
      if (release.albumId) paths.push('/albums/' + release.albumId + '?trackAsin=' + release.id);
      for (const path of paths) {
        const trace = { source: 'catalog link', path, trackId: release.id };
        song.lookups.push(trace);
        try {
          const doc = await visit(new URL(path, location.origin).href);
          const selected = await wait(() => releaseControl(doc, song, release), 'the matching recording and its Add control', 4500);
          if (selected.opensPicker) click(selected.button);
          else await openAddMenu(doc, selected.button, selected.candidate.title);
          const picker = await wait(() => playlistList(doc), 'the playlist picker for the catalog link', 4500);
          trace.outcome = 'opened picker';
          return { picker, recording: selected.candidate };
        } catch (error) {
          if (error instanceof RunError || audit.closed) throw error;
          trace.outcome = 'could not use catalog link';
          trace.detail = error.message;
          const doc = audit.document;
          trace.page = doc.location.pathname;
          trace.heading = label(shown(main(doc), 'h1,[role="heading"][aria-level="1"]')[0]).slice(0, 120);
          trace.emptyAlbum = /\b0 (?:songs|tracks)\b/i.test(main(doc).innerText);
        }
      }
    }
    // Opening the picker is read-only. A write happens only in choosePlaylist.
    return null;
  }

  function pickerRow(picker) {
    const matches = shown(picker, byId('PlaylistItem_Title')).filter(el => norm(musicText(el)) === norm(name));
    const title = unique(matches, 'playlist picker entries named "' + name + '"');
    return title?.closest('[data-testid^="AddToPlaylist_Item_"], [role="option"], [role="button"], button');
  }

  function duplicateDialog(doc) {
    return shown(doc, dialogSelector).filter(el => !el.closest('[aria-hidden="true"],[inert]')).find(dialog => {
      const heading = $(dialog, '[role="heading"],h1,h2,h3,h4');
      return norm(dialog.getAttribute('aria-label')) === 'duplicate song' ||
        norm(heading?.textContent) === 'duplicate song' || shown(dialog, skipSelector).length ||
        /already (?:in|on) (?:this |the |your )?playlist/i.test(dialog.textContent);
    });
  }

  function playlistList(doc) {
    return shown(doc, pickerSelector).filter(el => !el.closest('[aria-hidden="true"],[inert]')).find(el => $(el, listContent) ||
      ['recents', 'all playlists', 'add to playlist'].includes(norm(el.getAttribute('aria-label'))));
  }

  function listCloseButton(list) {
    // Some pickers have TWO Close buttons. Prefer the footer action, then the header.
    return shown(list, '[data-testid$="AddToPlaylist_CancelButton"]').find(enabled) ||
      shown(list, 'button[aria-label="Close" i]').find(enabled) ||
      shown(list, buttonSelector).find(el => enabled(el) && ['close', 'cancel'].includes(norm(label(el))));
  }

  async function finishAdd(doc, song) {
    let skipped = false;
    let closed = false;
    let idleSince = 0;
    // Both views use AddToPlaylistModal. React can reuse the node, replace it,
    // or briefly unmount both views, so read the current contents on each poll.
    await wait(() => {
      const duplicate = duplicateDialog(doc);
      if (duplicate) {
        idleSince = 0;
        if (!skipped) {
          const skip = shown(duplicate, skipSelector)[0] ||
            named(duplicate, buttonSelector, ['skip duplicate', 'skip']);
          if (enabled(skip)) {
            click(skip);
            skipped = true;
            song.actions.push('clicked Skip Duplicate');
            song.status = 'skipped duplicate';
            song.detail = 'Amazon reported that this song was already in the playlist.';
          }
        }
        return false;
      }
      const list = playlistList(doc);
      if (list) {
        idleSince = 0;
        if (skipped && !closed) {
          const close = listCloseButton(list);
          if (close) {
            click(close);
            closed = true;
            song.actions.push('closed playlist list');
          }
        }
        return false;
      }
      if (!idleSince) idleSince = Date.now();
      // On some builds Skip closes both views; allow the list to remount
      // before advancing. Ordinary adds can also briefly hide the picker.
      const settledMs = closed ? 450 : (skipped ? 8000 : 4000);
      return Date.now() - idleSince >= settledMs;
    }, 'the duplicate prompt and playlist list to finish', 20000);
  }

  async function addFromPlaylistPage(song, beforeSubmit) {
    // A playlist can exist outside Recents. Some layouts offer a song search
    // launched from the target playlist itself, which binds the Add action to it.
    const d = await visit(targetUrl);
    await wait(() => samePlaylist(playlistOn(d), targetUrl), 'the requested playlist ID and title before opening Add songs');
    const browse = named(main(d), buttonSelector, ['explore & add', 'add songs', 'add music', 'find songs']);
    if (!browse) throw new Error('The existing playlist is outside Recents and its page has no recognized Add songs control. Add one requested track to it manually to bring it into Recents, then rerun.');
    click(browse);
    const getSurface = () => shown(d, '[role="dialog"]')[0] || main(d);
    const locate = () => unique(shown(getSurface(), 'input').filter(el => enabled(el) &&
        !el.closest(byId('SearchBox_TextInput') + ',[inert],[aria-hidden="true"]') &&
        /search|find (?:music|songs)/i.test([el.type, el.placeholder, el.getAttribute('aria-label')].join(' '))),
        'playlist song search fields');
    await wait(locate, 'the playlist’s own song search');
    const result = await findRecording(song, query => submitSearch(locate, query), getSurface, song.track, true);
    const candidate = result.found;
    if (!candidate) throw new Error('The playlist’s song search did not return the selected recording.');
    const add = named(candidate.row, buttonSelector, ['add', 'add song', 'add to playlist',
      norm('Add ' + candidate.title), norm('Add ' + candidate.title + ' to playlist'),
      norm('Add ' + song.songName), norm('Add ' + song.songName + ' to playlist')]);
    if (!add) throw new Error('The selected song has no recognized Add control on the playlist page.');
    await beforeSubmit('playlist page', d);
    click(add);
    await finishAdd(d, song);
  }

  async function choosePlaylist(picker, song, beforeSubmit) {
    const doc = picker.ownerDocument;
    // Switching to All Playlists or typing a filter may replace the whole
    // dialog. Keep following the active picker in the original document.
    const livePicker = () => playlistList(doc);
    const liveRow = () => {
      const list = livePicker();
      return list && pickerRow(list);
    };
    if (!pickerRow(picker)) {
      const all = named(picker, buttonSelector, ['all playlists', 'see all playlists', 'show all playlists']);
      if (all) click(all);
    }
    let target;
    try {
      target = await wait(() => {
        const list = livePicker();
        if (!list) return null;
        const row = pickerRow(list);
        if (row) return row;
        const field = shown(list, 'input[type="search"],input[placeholder*="search" i]')[0];
        // The picker filters as we type. Enter here could save the first row.
        if (enabled(field) && field.value !== name) {
          activateSearch(field);
          if (field.isConnected && !field.readOnly) setInput(field, name);
        }
        return null;
      }, 'the named playlist in the picker', 9000);
    } catch (error) {
      if (!(error instanceof Timeout)) throw error;
      if (!targetUrl) throw new RunError('Save was submitted, but "' + name +
        '" is not visible in the playlist picker yet. Open the saved playlist and resume the import there.');
      const list = livePicker();
      if (list) click(await wait(() => livePicker() && listCloseButton(livePicker()), 'the playlist picker Close button'));
      await wait(() => !livePicker(), 'the playlist picker to close');
      await addFromPlaylistPage(song, beforeSubmit);
      return;
    }
    // Some Recents rows expose the detail link before My Playlists is indexed.
    if (savePending && !targetUrl && picker.ownerDocument !== audit.document) {
      const url = cardUrl(target) || playlistUrl(target.closest('a[href]')?.href);
      if (url && await bindTarget(url, 'from playlist picker') && hasSong(existing, song)) {
        click(await wait(() => livePicker() && listCloseButton(livePicker()), 'the playlist picker Close button'));
        await wait(() => !livePicker(), 'the playlist picker to close');
        song.status = 'already present';
        return;
      }
    }
    target = await wait(liveRow, 'the selected playlist entry');
    const linked = cardUrl(target);
    if (targetUrl && linked && !samePlaylist(linked, targetUrl)) {
      throw new RunError('The picker entry has the right title but links to a different playlist. No add was sent.');
    }
    await beforeSubmit('playlist picker', doc);
    click(target);
    await finishAdd(doc, song);
  }

  // Amazon's "Public" text labels the switch even while it is off.
  // Prefer semantic state. Some desktop builds expose only a translated knob.
  function creationVisibility(toggle) {
    if (!toggle) return null;
    const isPrivate = norm(toggle.getAttribute('aria-label')) === 'private';
    const state = (on, source, offset) => ({
      value: on !== isPrivate ? 'public' : 'private', source, offset
    });
    if (toggle.matches('input[type="checkbox"]'))
      return toggle.indeterminate ? null : state(toggle.checked, 'checkbox');
    for (const attr of ['aria-checked', 'aria-pressed', 'data-checked', 'data-state']) {
      const value = toggle.getAttribute(attr);
      if (['true', 'checked', 'on'].includes(value)) return state(true, attr);
      if (['false', 'unchecked', 'off'].includes(value)) return state(false, attr);
      if (value === 'mixed') return null;
    }
    const knob = $(toggle, byId('Toggle_ActiveKnob'));
    if (!visible(knob)) return null;
    const win = toggle.ownerDocument.defaultView;
    const transform = win.getComputedStyle(knob).transform;
    if (!transform || transform === 'none') return null;
    const offset = new win.DOMMatrixReadOnly(transform).m41;
    if (!Number.isFinite(offset) || offset < 0 || (offset > 0 && offset < 1)) return null;
    return state(offset >= 1, 'knob', offset);
  }

  async function fillCreate(doc) {
    const owner = doc.defaultView;
    diagnostics.phase('Entering playlist name');
    // The text field, switch and Save button may all be replaced by React.
    const controls = () => {
      if (owner.closed || owner.document !== doc) throw new RunError('The creation tab changed before Save.');
      const dialog = unique(shown(doc, createSelector), 'Create New Playlist dialogs');
      if (!dialog) return {};
      const field = $(dialog, 'input[data-testid$="CreatePlaylist_TextInput"]');
      const host = $(dialog, '[data-testid$="CreatePlaylist_PrivacyToggle"]');
      const switchControl = '[role="switch"],input[type="checkbox"]';
      const toggle = (host?.matches(switchControl) ? host : host && $(host, switchControl)) || host ||
        $(dialog, '[role="switch"][aria-label="Public" i]');
      const save = $(dialog, '[data-testid$="CreatePlaylist_SaveButton"]');
      return {dialog, field, toggle, save, state: creationVisibility(toggle)};
    };
    const ready = el => visible(el) && enabled(el) && !el.closest('[inert],[aria-disabled="true"]');
    const trace = (step, c) => {
      report.visibilityChecks.push({step, requested: visibility, observed: c.state?.value || 'unknown',
        source: c.state?.source, offset: c.state?.offset, nameMatches: c.field?.value === name,
        saveEnabled: !!ready(c.save)});
      diagnostics.checkpoint();
    };
    const field = await wait(() => {
      const {field} = controls();
      return ready(field) && !field.readOnly && field;
    }, 'the Create New Playlist name field', 6000);
    setInput(field, name);
    const canSave = c => c.field?.value === name && c.state?.value === visibility &&
      visible(c.toggle) && ready(c.save);

    // Wait for two consistent observations so animation or a remount cannot
    // make a switch look settled just as the form is about to change.
    async function stable(check, description, timeout) {
      let previous;
      try {
        return await wait(() => {
          const c = controls();
          const same = previous && previous.toggle === c.toggle &&
            previous.state?.value === c.state?.value && previous.state?.offset === c.state?.offset;
          previous = check(c) ? c : null;
          return same && previous;
        }, description, timeout);
      } catch (error) {
        if (!(error instanceof Timeout)) throw error;
        const last = controls();
        trace('stopped before Save', last);
        const issue = last.field?.value !== name ? 'The playlist name did not stay in the field.' :
          !last.state ? 'Amazon did not expose the Public switch state.' :
          last.state.value !== visibility ? 'The switch stayed ' + last.state.value + ' instead of ' + visibility + '.' :
          'The Save button or visibility setting did not settle.';
        const message = issue + ' Save was not pressed. Close the dialog and retry.';
        // The user may still be looking at the helper tab, not the import log.
        if (last.dialog) {
          const alert = doc.createElement('div');
          alert.setAttribute('role', 'alert');
          alert.style.cssText = 'background:#fff4d3;color:#452d00;padding:12px 16px;font:14px/1.4 sans-serif';
          alert.textContent = 'Crate & Cue stopped. ' + message;
          last.dialog.prepend(alert);
        }
        throw new RunError(message);
      }
    }

    diagnostics.phase('Checking playlist visibility');
    const initial = await stable(c => c.field?.value === name && ready(c.toggle) && c.state,
      'the name and Public switch', 4500);
    trace('initial state', initial);
    if (initial.state.value !== visibility) {
      diagnostics.phase('Setting playlist visibility to ' + visibility);
      click(initial.toggle);
    }
    const confirmed = await stable(canSave, 'the requested visibility and enabled Save button', 5000);
    trace('ready to save', confirmed);
    diagnostics.phase('Saving playlist');
    markSavePending(true);
    let submitted = false;
    try {
      await cueStorage.flush();
      signal.throwIfAborted();
      const live = controls();
      if (!canSave(live) || live.state.offset !== confirmed.state.offset) {
        trace('changed before Save', live);
        throw new RunError('Playlist details changed before Save. Check the playlist and retry.');
      }
      // Keep the pending marker after dispatch, even if acknowledgement is slow.
      submitted = true;
      click(live.save);
    } finally {
      if (!submitted) markSavePending(false);
    }
    report.visibility = visibility + ' selected at creation';
    traceDestination('Save submitted', doc);
    try {
      await wait(() => owner.closed || owner.document !== doc || !shown(doc, createSelector).length || playlistOn(doc),
        'the create dialog to close or the playlist to open', 6000);
    } catch (error) {
      if (!(error instanceof Timeout)) throw error;
      traceDestination('Save acknowledgement delayed', doc, error.message);
    }
  }

  function localUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin ? url : null;
    } catch { return null; }
  }

  // Amazon also uses playlists/by-me for the collection itself. Classify
  // collection paths first, before interpreting the last segment as an ID.
  const libraryPath = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:my|library)\/playlists(?:\/by-me)?\/?$/i;
  function playlistUrl(value) {
    const url = localUrl(value);
    if (!url || libraryPath.test(url.pathname) || !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:(?:my|library)\/)?(?:user-playlists|playlists)\/[^/]+\/?$/i.test(url.pathname)) return null;
    return url.origin + url.pathname.replace(/\/$/, '');
  }

  function samePlaylist(a, b) {
    const left = playlistUrl(a);
    const right = playlistUrl(b);
    return Boolean(left && right && left.split('/').pop() === right.split('/').pop());
  }

  function trackIdFromUrl(value) {
    const url = localUrl(value);
    const id = url?.pathname.match(/\/tracks\/([a-z0-9]{10})(?:\/[^/]+)?\/?$/i)?.[1] ||
      url?.pathname.match(/\/tracks\/([^/]+)\/?$/i)?.[1] || url?.searchParams.get('trackAsin') || null;
    return /^[a-z0-9]{10}$/i.test(id || '') ? id.toUpperCase() : id;
  }

  const trackId = anchor => trackIdFromUrl(anchor?.getAttribute('href'));

  const main = doc => shown(doc, 'main,[role="main"]')[0] || doc.body;
  const heading = doc => shown(main(doc), 'h1,h2,[role="heading"],[data-testid$="PlaylistTitle"]')
    .find(el => !el.closest(outsideCollection + ',[role="listitem"],[role="row"],[data-testid*="PlaylistCard" i]') &&
      (norm(label(el)) === norm(name) || norm(el.textContent) === norm(name)));
  const collectionLink = 'a[href*="/playlists/"],a[href*="/user-playlists/"]';
  const trackLink = 'a[href*="/tracks/"],a[href*="trackAsin="]';
  const playlistEmpty = /\b(?:no playlists(?: yet)?|create your first playlist|you (?:do not|don.t) have any playlists)\b/i;
  const tracksEmpty = /\b(?:0 (?:songs|tracks)|no (?:songs|tracks)(?: yet)?|playlist is empty|add your first (?:song|track))\b/i;

  function collectionRoot(doc) {
    const root = main(doc);
    return shown(root, '[data-testid*="Playlist" i][role="list"],[data-testid*="Playlist" i][role="grid"]')[0] || root;
  }

  function contentLinks(root, selector) {
    // Recommendations, navigation and the player do not establish playlist membership.
    return shown(root, selector).filter(a => !a.closest(outsideCollection));
  }

  function scrollHost(first, doc) {
    for (let el = first?.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll|overlay/.test(doc.defaultView.getComputedStyle(el).overflowY)) return el;
    }
    return doc.scrollingElement || doc.documentElement;
  }

  async function scrollList(host, position) {
    const doc = host.ownerDocument;
    const source = host === doc.scrollingElement ? doc : host;
    let delivered = false;
    const onScroll = () => { delivered = true; };
    const previous = host.scrollTop;
    source.addEventListener('scroll', onScroll, { once: true });
    try {
      host.scrollTop = position;
      await sleep(180);
      // An inactive verification tab may defer native scroll events. Let a
      // virtual list mount its rows before advancing beyond this viewport.
      if (!delivered && host.scrollTop !== previous) {
        source.dispatchEvent(new doc.defaultView.Event('scroll'));
        await sleep(150);
      }
    } finally {
      source.removeEventListener('scroll', onScroll);
    }
  }

  async function scan(doc, selector, visitEntry, {
    getRoot = collectionRoot, waitForRows = () => false, readEntries = area => contentLinks(area, selector),
    onViewport = () => {}, fullyMounted = () => false, slow = false
  } = {}) {
    let root = getRoot(doc);
    const entries = () => readEntries(root);
    const anchor = () => entries()[0];
    const first = anchor();
    if (!first) return;
    let host = scrollHost(first, doc);
    await scrollList(host, 0);
    let stable = 0, stalled = 0, previous = '';
    const signature = items => items.map(el => [el.href, label(el)]).map(pair => pair.join(' ')).join('\n');
    for (let step = 0; step < 240; step++) {
      signal.throwIfAborted();
      if (!root.isConnected || !host.isConnected) {
        root = getRoot(doc);
        host = scrollHost(anchor(), doc);
        stable = 0;
      }
      let items = entries();
      if (items.length) {
        // A delayed first page can make a nested virtual list scrollable.
        const current = scrollHost(items[0], doc);
        if (current !== host) {
          host = current;
          await scrollList(host, 0);
          items = entries();
          stable = 0;
        }
      }
      items.forEach(visitEntry);
      const pending = root.matches('[aria-busy="true"]') ||
        shown(root, '[aria-busy="true"],[role="progressbar"]').some(el => !el.closest(outsideCollection));
      onViewport();
      // A fully mounted list can be counted directly, including off-screen
      // rows. Do not scroll past it into unrelated recommendations.
      if (!pending && fullyMounted(items)) return;
      const bottom = host.scrollTop + host.clientHeight >= host.scrollHeight - 3;
      if (bottom) {
        const state = signature(items) + '|' + host.scrollHeight;
        if (state !== previous) { stable = stalled = 0; previous = state; }
        if (pending && ++stalled > 30) throw new Timeout('The player is still loading playlist rows.');
        if (pending) stable = 0;
        if (!pending && ++stable >= (waitForRows() ? 10 : 4)) {
          const pageControls = ['load more', 'show more playlists', 'next page', 'show more songs',
            'load more songs', 'load more tracks', 'show more tracks'];
          const more = named(root, buttonSelector, pageControls) || unique(contentLinks(main(doc), buttonSelector)
            .filter(el => pageControls.includes(norm(label(el))) && enabled(el)), 'collection pagination controls');
          if (!enabled(more)) { host.scrollTop = 0; return; }
          const before = signature(items);
          click(more);
          // A disappearing Next button does not mean that the next page has arrived.
          // Read through the current collection even if React replaced the old root.
          await wait(() => {
            root = getRoot(doc);
            const next = entries();
            return next.length && !shown(root, '[aria-busy="true"]').length && signature(next) !== before;
          }, 'new collection rows after pagination');
          host = scrollHost(anchor(), doc);
          await scrollList(host, 0);
          stable = 0;
          continue;
        }
      } else stable = 0;
      await scrollList(host, host.scrollTop + Math.max(1, Math.floor(host.clientHeight * (slow ? 0.45 : 0.75))));
      if (slow && !bottom) await sleep(180);
    }
    throw new Timeout('The full collection could not be scanned.');
  }

  const libraryNames = ['my playlists', 'your playlists', 'library playlists'];
  const libraryTitles = 'h1,[role="heading"][aria-level="1"],[data-testid$="PageTitle"]';
  function libraryScreen(doc) {
    if (!doc?.body || !localUrl(doc.location.href)) return false;
    if (libraryPath.test(doc.location.pathname)) return true;
    if (playlistUrl(doc.location.href)) return false;
    return shown(main(doc), libraryTitles).some(el => libraryNames.includes(norm(label(el))));
  }

  function playlistOn(doc) {
    if (!doc?.body || libraryScreen(doc)) return null;
    const url = playlistUrl(doc.location.href) || playlistUrl($(doc, 'link[rel="canonical"]')?.href);
    return url && heading(doc) ? url : null;
  }

  function libraryAddress() {
    const anchors = [audit.document, document].flatMap(doc => $$(doc, 'a[href]'))
      .filter(a => libraryPath.test(localUrl(a.href)?.pathname || ''));
    return anchors.find(a => /\/by-me\/?$/i.test(localUrl(a.href).pathname))?.href ||
      anchors[0]?.href ||
      new URL('/my/playlists', location.origin).href;
  }

  const cardSelector = collectionLink + ',[role="link"],[primary-href],[data-href],[data-testid*="PlaylistCard" i],[data-testid*="PlaylistTile" i]';
  const cardUrl = el => [el.getAttribute('href'), el.getAttribute('primary-href'),
  el.getAttribute('data-href'), $(el, collectionLink)?.href].map(playlistUrl).find(Boolean);
  function cardNamed(el) {
    const titles = $$(el, '[data-testid*="title" i],[data-testid$="PrimaryText" i],h2,h3,h4');
    return [el.getAttribute('aria-label'), el.textContent, ...titles.map(label), el.getAttribute('title'),
    el.getAttribute('primary-text'), $(el, 'img')?.alt].some(v => norm(v) === norm(name));
  }

  class ViewChanged extends Error { }
  class UnlinkedPlaylist extends Error { }
  async function libraryLookup(doc) {
    const check = () => {
      if (audit.document !== doc || !libraryScreen(doc)) throw new ViewChanged('The playlist library changed pages.');
    };
    const ready = () => {
      check();
      return contentLinks(collectionRoot(doc), cardSelector).some(el => cardUrl(el) || cardNamed(el)) ||
        playlistEmpty.test(main(doc).innerText);
    };
    await wait(ready, 'the playlist library to show its entries or empty state', 15000);
    const destinations = new Set();
    const navigationCards = new Set();
    await scan(doc, cardSelector, el => {
      check();
      if (!cardNamed(el)) return;
      const url = cardUrl(el);
      if (url) destinations.add(url);
      else if (el.matches('[role="link"],[data-testid*="PlaylistCard" i],[data-testid*="PlaylistTile" i]')) navigationCards.add(el);
    });
    check();
    const found = unique([...destinations], 'library playlists named "' + name + '"');
    if (found) return found;
    if (navigationCards.size) {
      const cards = [...navigationCards];
      const card = unique(cards.filter(el => !cards.some(other => other !== el && el.contains(other))), 'library cards named "' + name + '"');
      if (visible(card) && enabled(card)) {
        click(card);
        const url = await wait(() => playlistOn(audit.document), 'the selected playlist card to open', 6000);
        return url;
      }
    }
    const area = collectionRoot(doc);
    if (navigationCards.size || shown(area, '[aria-label],[data-testid*="title" i],h2,h3')
      .some(el => norm(label(el)) === norm(name))) {
      throw new UnlinkedPlaylist('The library shows "' + name + '" without a usable playlist link. Open that playlist and resume there.');
    }
    return null;
  }

  async function visit(url) {
    signal.throwIfAborted();
    if (audit.closed) throw new RunError('The verification tab was closed.');
    let before;
    try { before = audit.document; } catch { throw new RunError('The verification tab left the music player. Check whether sign-in is required.'); }
    const from = before.location.href;
    const wanted = localUrl(url);
    if (!wanted) throw new RunError('The requested page is outside this Amazon Music player.');
    audit.location.assign(wanted.href);
    return wait(() => {
      if (audit.closed) throw new RunError('The verification tab was closed.');
      let d;
      try { d = audit.document; } catch { throw new RunError('The verification tab left the music player. Check whether sign-in is required.'); }
      if (/\/(?:ap\/signin|signin|login)(?:\/|$)/i.test(d.location.pathname)) throw new RunError('Sign-in is required in the verification tab.');
      const arrivedInPlace = d.location.href !== from &&
        (d.location.pathname === wanted.pathname ||
          (libraryPath.test(wanted.pathname) && libraryPath.test(d.location.pathname)));
      return (d !== before || arrivedInPlace) && d.readyState !== 'loading' && d.body && d;
    }, 'the verification tab to load', 20000);
  }

  // Resolve each seed to the smallest subtree containing one track and its
  // credit line. A list wrapper can carry a row role and a single playable ID.
  const playlistReader = (() => {
    const rows = '[role="row"],[role="listitem"],tr,li,music-image-row,music-text-row,' + horizontalItem +
      ',[data-testid="ListItem"],[data-playback-engage-region][id],[aria-rowindex],[aria-posinset],' +
      '[data-testid="TrackTile"],[data-testid="SongTile"]' +
      ',[data-track-id],[data-track-asin],[primary-text],[data-testid$="TrackRow" i],[data-testid$="TrackItem" i],' +
      '[data-testid$="SongRow" i],[data-testid$="TrackListItem" i],[data-testid$="SongItem" i]';
    const artistLink = 'a[href*="/artists/"]';
    const secondary = '[data-testid$="_ArtistName" i],[data-testid$="_Artists" i],[data-testid$="_Artist" i],' +
      '[data-testid$="_ArtistText" i],[data-testid$="_TrackArtists" i],[data-testid$="_SecondaryText" i]';
    const primary = catalog.titleNode + ',[data-testid$="_PrimaryText" i],[data-testid$="_Title" i],[data-testid="PrimaryText" i]';
    const action = '[aria-label^="More options for " i],[aria-label^="Play " i]';
    const entries = [artistLink, secondary, primary, trackLink, action, rows].join(',');
    const containers = '[role="grid"],[role="table"],[role="list"],ul,ol,tbody,table';
    const addControl = '[data-testid*="add-songs-button" i],[data-testid*="add-tracks-button" i]';
    const excluded = 'header,[data-testid*="PlaylistHeader" i],[data-testid*="PageHeader" i],' +
      '[data-testid*="suggest" i],[aria-label*="recommended" i],[aria-label*="suggested songs" i],' +
      '[role="dialog"],[role="menu"],[hidden],' + addControl;
    const creditSeparator = /^(?:[\s,&+;/·×]|\b(?:and|with|feat\.?|ft\.?|featuring)\b)*$/i;
    const within = (node, selector) => node.matches(selector) ? [node, ...$$(node, selector)] : $$(node, selector);
    const namedValues = els => [...new Set(els.map(musicText).filter(Boolean))];
    const requested = Array.isArray(input?.songs) ? input.songs.filter(s => typeof s?.songName === 'string') : [];
    const requestedTitles = new Set(requested.map(s => norm(s.songName)));
    const requestedWorks = new Set(requested.map(s => catalog.bucket(s.songName, s.artistName)));
    function root(doc) {
      const area = main(doc);
      const lists = shown(area, '[data-testid*="TrackList" i],[data-testid*="SongList" i],[aria-label="Playlist tracks" i],[aria-label="Playlist songs" i]')
        .filter(el => !el.closest(outsideCollection) && !el.matches(rows) && $(el, entries) &&
          (el.matches(containers) || /(?:TrackList|SongList|TrackListContainer|TrackList_Items)$/i.test(el.dataset.testid || '')));
      const tracks = lists.find(el => lists.every(other => el.contains(other)));
      if (tracks) return tracks;
      const grids = contentLinks(area, '[role="grid"],[role="table"],[data-testid="PlaylistTracks"]')
        .filter(el => !el.closest(excluded) && $(el, entries));
      return grids.length === 1 ? grids[0] : area;
    }
    function separateCredits(links) {
      // Punctuation between links can join featured artists. A song title,
      // album or track number between them starts a different recording.
      for (let i = 1; i < links.length; i++) {
        const range = links[i].ownerDocument.createRange();
        range.setStartAfter(links[i - 1]);
        range.setEndBefore(links[i]);
        const separator = range.toString();
        if (!creditSeparator.test(separator)) return true;
        if (!separator.trim() && links[i - 1].parentElement !== links[i].parentElement) {
          const line = links[i].closest(secondary);
          if (!line || !line.contains(links[i - 1])) return true;
        }
      }
      return false;
    }
    function artistText(node, links) {
      const labels = namedValues(links);
      return labels.join(' & ') || label($(node, secondary)) || node.getAttribute('secondary-text') || '';
    }
    function plainTitle(node, artists) {
      // Some layouts expose only artist anchors. Recognize a requested title
      // in the adjacent text of this item, including an explicitly named remaster.
      if (!artists.length) return '';
      const matches = new Set();
      const credits = artistText(node, artists);
      const walker = node.ownerDocument.createTreeWalker(node, 4);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        const parent = text.parentElement;
        if (parent.closest(artistLink + ',script,style,[aria-hidden="true"],[data-testid*="AlbumTitle" i]')) continue;
        // Plain album links in the secondary metadata cell can share a song's title.
        // Prefer text preceding the first artist, where the primary label is rendered.
        if (parent.closest('a,button') && !(parent.compareDocumentPosition(artists[0]) & 4)) continue;
        const value = text.nodeValue.trim();
        if (!value) continue;
        if (requestedTitles.has(norm(value)) || requestedWorks.has(catalog.bucket(value, credits))) matches.add(value);
      }
      return matches.size === 1 ? [...matches][0] : '';
    }
    function describe(node) {
      if (node.matches(containers)) return null;
      const nested = $$(node, rows).filter(el => el.hasAttribute('primary-text') || $(el, artistLink));
      if (nested.some((el, i) => i > 0 && !nested[i - 1].contains(el))) return null;
      const artists = within(node, artistLink);
      if (separateCredits(artists)) return null;
      const primaries = namedValues(within(node, primary));
      const links = within(node, trackLink);
      const ids = [...new Set(links.map(trackId).filter(Boolean))];
      const actions = [...new Set(within(node, action).map(el => el.getAttribute('aria-label')
        .replace(/^(?:More options for|Play)\s+/i, '').trim()).filter(value => value && norm(value) !== norm(name)))];
      if (ids.length > 1 || primaries.length > 1 || actions.length > 1 ||
        within(node, '[primary-text]').length > 1 || namedValues(within(node, secondary)).length > 1) return null;
      const title = primaries[0] || node.getAttribute('primary-text') || label(links.find(link => label(link))) ||
        actions[0] || plainTitle(node, artists);
      const id = ids[0] || node.getAttribute('data-track-id') || node.getAttribute('data-track-asin') ||
        trackIdFromUrl(node.getAttribute('primary-href')) || (node.matches(rows) && node.getAttribute('data-asin')) || null;
      return { title, id, artist: artistText(node, artists) };
    }
    // Read one recording per rendered row. Some Amazon layouts put the ID on
    // a sibling of ListItem, and expose the only credit in its accessible name.
    function readRow(row) {
      const links = within(row, trackLink);
      const ids = new Set(links.map(trackId).filter(Boolean));
      const scope = row.matches('[data-testid="ListItem"]') && row.parentElement &&
        $$(row.parentElement, '[data-testid="ListItem"]').length === 1 ? row.parentElement : row;
      const menus = $$(scope, trackMenu + '[id]');
      if (ids.size > 1 || menus.length > 1) return null;
      const menuId = /^[a-z0-9]{10}$/i.test(menus[0]?.id || '') ? menus[0].id.toUpperCase() : null;
      if (menuId && ids.size && !ids.has(menuId)) return null;
      const id = [...ids][0] || row.getAttribute('data-track-id') || row.getAttribute('data-track-asin') ||
        trackIdFromUrl(row.getAttribute('primary-href')) || menuId ||
        row.getAttribute('data-asin') || null;
      const titles = within(row, primary).filter(el => !el.closest('[aria-hidden="true"]'));
      const values = namedValues(titles);
      if (values.length > 1) return null;
      const artists = within(row, artistLink);
      const credit = row.querySelector('[data-testid="ListItem"][aria-label]') || row;
      const parts = credit.getAttribute('aria-label')?.match(/^(.+)\s+by\s+(.+)$/i);
      const title = values[0] || row.getAttribute('primary-text') || musicText(links.find(a => a.textContent.trim())) ||
        parts?.[1] || musicText(links[0]) || plainTitle(row, artists);
      if (!title && !id) return null;
      const artist = namedValues(artists).join(' & ') || parts?.[2] || musicText($(row, secondary)) ||
        row.getAttribute('secondary-text') || '';
      return {title, artist, id, ...trackMetadata(row)};
    }
    function position(row, area) {
      for (let el = row; el && el !== area; el = el.parentElement) {
        for (const field of ['aria-posinset', 'aria-rowindex', 'data-index', 'data-item-index']) {
          const value = el.getAttribute(field);
          if (/^\d+$/.test(value)) return Number(value) + (field.startsWith('data-') ? 1 : 0);
        }
      }
      const label = $(row, '[aria-label^="Track " i],[aria-label^="Play Track " i],[aria-label^="Pause Track " i]');
      const number = label?.getAttribute('aria-label').match(/^(?:(?:Play|Pause)\s+)?Track\s+(\d+)$/i);
      return number ? Number(number[1]) : null;
    }
    // Cache only one DOM pass. Virtual lists can reuse their nodes on scroll.
    function pass(area) {
      const cache = new Map();
      const result = new Map();
      const covered = new Set();
      const coveredByRow = el => {
        for (; el && el !== area; el = el.parentElement) if (covered.has(el)) return true;
        return false;
      };
      for (const row of contentLinks(area, rows)) {
        if (row.closest(excluded) || coveredByRow(row) || row.matches(containers) || $(row, addControl)) continue;
        if ($$(row, '[role="row"],[data-testid="ListItem"],[aria-posinset]').length > 1) continue;
        const c = readRow(row);
        if (!c) continue;
        covered.add(row);
        result.set(row, c);
      }
      // A loose link outside Amazon's ListItems can point to the current
      // player track. It is not another entry in the playlist.
      const nativeRows = [...covered].some(row => row.matches('[data-testid="ListItem"]') ||
        $(row, '[data-testid="ListItem"]'));
      for (const seed of contentLinks(area, entries)) {
        if (seed.closest(excluded) || coveredByRow(seed) || $(seed, rows + ',' + addControl)) continue;
        if (nativeRows && !seed.closest(rows)) continue;
        let partial;
        for (let node = seed; node && node !== area; node = node.parentElement) {
          if (!cache.has(node)) cache.set(node, describe(node));
          const c = cache.get(node);
          if (!c) break;
          if (!c.title && !c.id) continue;
          if (!partial || (!partial.c.id && c.id)) partial = { node, c };
          if (c.title && c.artist) { partial = { node, c }; break; }
        }
        if (partial) result.set(partial.node, partial.c);
      }
      return result;
    }
    function expectedCount(doc) {
      const metadata = contentLinks(main(doc), '[data-testid="PageHeaderMetadata_TertiaryBox_TrackCount"],' +
        '[data-testid*="PageHeader" i][data-testid$="TrackCount" i],header [data-testid$="TrackCount" i]');
      const count = el => {
        const value = (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ');
        const m = value.match(/(?:^|[^\d,.])(\d[\d,]*)\s+(?:songs?|tracks?)\b/i);
        return m ? Number(m[1].replace(/,/g, '')) : null;
      };
      for (const el of metadata) {
        const n = count(el);
        if (n !== null) return n;
      }
      const title = heading(doc);
      for (let el = title?.parentElement; el && el !== main(doc); el = el.parentElement) {
        if ($(el, '[role="grid"],[role="table"],[data-testid="ListItem"]')) break;
        const n = count(el);
        if (n !== null) return n;
      }
      return null;
    }
    return { root, pass, expectedCount, position };
  })();

  async function membership(doc, { visibleOnly = false, members = new Set(), recordings } = {}) {
    await wait(() => samePlaylist(playlistOn(doc), targetUrl), 'the requested playlist ID and title');
    let expectedCount = playlistReader.expectedCount(doc);
    // Coverage counts playlist entries, including legitimate repeats. Membership
    // uses recording IDs and normalized credits, independently of the row count.
    const observed = new Map();
    let items, area;
    const checkDestination = () => {
      signal.throwIfAborted();
      const current = playlistUrl(doc.location.href) || playlistOn(doc);
      if (audit.closed || audit.document !== doc || !samePlaylist(current, targetUrl))
        throw new RunError('The destination changed while reading it. Open the intended playlist and check again.');
    };
    const read = root => {
      checkDestination();
      area = root;
      items = playlistReader.pass(root);
      return [...items.keys()];
    };
    const occurrences = new Map();
    function index(el, i) {
      if (!i) occurrences.clear();
      const c = items.get(el);
      const key = songKey(c.title, c.artist);
      const recording = c.id || key;
      const position = playlistReader.position(el, area);
      // Unnumbered lists can mount all copies at once. Count each occurrence
      // once across overlapping viewports, even when the DOM nodes are recycled.
      const occurrence = (occurrences.get(recording) || 0) + 1;
      occurrences.set(recording, occurrence);
      const slot = JSON.stringify([recording, position, position === null ? occurrence : 0]);
      const prior = observed.get(slot);
      if (!prior || (!prior.artist && c.artist) || (!prior.id && c.id) || (!prior.title && c.title))
        observed.set(slot, {...c, position});
      if (c.id) members.add(c.id);
      if (!c.title) return;
      members.add(key);
      if (recordings && c.artist) {
        const bucket = catalog.bucket(c.title, c.artist);
        if (!recordings.has(bucket)) recordings.set(bucket, new Map());
        recordings.get(bucket).set(recording, c);
      }
    }
    if (visibleOnly) {
      read(playlistReader.root(doc)).forEach(index);
      return members;
    }
    let attempts = 0, warning = '', lastProgress = -1;
    const total = () => expectedCount === null ? '' : ' of ' + expectedCount;
    const progress = () => {
      if (observed.size === lastProgress) return;
      lastProgress = observed.size;
      diagnostics.phase((attempts > 1 ? 'Rechecking' : 'Reading') + ' playlist · ' + observed.size + total() + ' entries');
    };
    const ready = () => {
      expectedCount = playlistReader.expectedCount(doc) ?? expectedCount;
      return read(playlistReader.root(doc)).length || expectedCount === 0 ||
        (expectedCount === null && tracksEmpty.test(main(doc).innerText));
    };
    // A slower second pass fills holes left by delayed virtual rows. Never
    // restart the playlist writer or issue a search while scanning.
    for (let pass = 0; pass < 2; pass++) {
      attempts++;
      lastProgress = -1;
      progress();
      try {
        await wait(ready, 'playlist rows', pass ? 3500 : 6500);
        if (!items.size) {
          // Player shells can briefly say "0 songs" while loading the real header.
          await sleep(650);
          await wait(ready, 'playlist rows after loading', 3500);
        }
        await scan(doc, '', index, {
          getRoot: playlistReader.root, readEntries: read, slow: pass > 0,
          waitForRows: () => expectedCount !== null && observed.size < expectedCount,
          onViewport: progress,
          fullyMounted: rows => rows.length === expectedCount && observed.size === expectedCount
        });
        warning = '';
      } catch (error) {
        if (!(error instanceof Timeout)) throw error;
        warning = error.message;
      }
      expectedCount = playlistReader.expectedCount(doc) ?? expectedCount;
      if (!warning && (expectedCount === null || expectedCount === observed.size)) break;
      if (expectedCount !== null && observed.size > expectedCount) break;
    }
    checkDestination();
    const all = [...observed.values()];
    if (all.every(row => row.position !== null)) all.sort((a, b) => a.position - b.position);
    const empty = expectedCount === 0 || (expectedCount === null && tracksEmpty.test(main(doc).innerText));
    const snapshot = {
      expectedCount, observed: all.length, attempts,
      distinctRecordings: new Set(all.map(c => c.id || songKey(c.title, c.artist))).size,
      coverage: !all.length && !empty ? 'rows unreadable' : warning ? 'scan timed out' :
        expectedCount === null ? 'total unavailable' : all.length === expectedCount ? 'count agrees' : 'count differs',
      withId: all.filter(c => c.id).length, withArtist: all.filter(c => c.artist).length,
      sample: all.slice(0, 5).map(c => [c.title, c.artist, c.id])
    };
    const partial = Boolean(warning) || ['rows unreadable', 'count differs'].includes(snapshot.coverage);
    if (partial) {
      const root = playlistReader.root(doc);
      snapshot.layout = {
        artistLinks: $$(root, 'a[href*="/artists/"]').length, trackLinks: $$(root, trackLink).length,
        rowTypes: [...new Set($$(root, '[data-testid]').map(el => el.dataset.testid)
          .filter(id => /track|song|metadata|primarytext|horizontalitem|listitem/i.test(id)))].slice(0, 12)
      };
      report.scanWarning = 'Read ' + all.length + total() + ' playlist entries. ' +
        (warning || 'The count differs from Amazon Music.');
    }
    report.playlistScans.push(snapshot);
    if (report.playlistScans.length > 4) report.playlistScans.splice(1, 1);
    if (recordings) {
      report.inventory = all;
      report.partial = partial;
      const {sample, ...scanInfo} = snapshot;
      report.scanInfo = scanInfo;
      cuePlans.note(partial ? 'Warn' : 'Info', 'Destination scan', {
        count: all.length, attempt: attempts, status: snapshot.coverage, expectedCount,
        matched: snapshot.distinctRecordings
      });
      if (partial && (!all.length || (!inspectOnly && !(binding?.partial && binding.url && selected?.length)))) {
        const message = report.scanWarning + (!all.length
          ? ' No tracks were readable. Check that the playlist has loaded, then rescan.'
          : ' Check the playlist again to review the partial results before continuing.');
        throw Object.assign(new RunError(message), {scanInfo});
      }
    }
    return members;
  }

  function creationWasSubmitted() {
    try {
      if (cueSession.getItem(pendingKey)) return true;
      // Recover the previous importer's interrupted Save before its log is replaced.
      const line = cueSession.getItem('amazonMusic.import.latest')?.split('\n')[1];
      if (!line) return false;
      const previous = JSON.parse(line);
      return norm(previous.playlist) === norm(name) && ['public selected at creation', 'private selected at creation'].includes(norm(previous.visibility)) &&
        previous.complete === false && !previous.playlistScans?.length;
    } catch { return false; }
  }

  function markSavePending(pending) {
    savePending = pending;
    try {
      if (pending) cueSession.setItem(pendingKey, '1');
      else cueSession.removeItem(pendingKey);
    } catch { /* The in-memory marker still protects this run. */ }
  }

  function traceDestination(step, doc, detail) {
    const entry = { step, path: doc?.location.pathname, detail };
    if (doc?.body) {
      entry.screen = libraryScreen(doc) ? 'library' : playlistUrl(doc.location.href) ? 'playlist detail' : 'other';
      entry.readyState = doc.readyState;
      entry.headings = shown(main(doc), 'h1,h2,[role="heading"]').slice(0, 4).map(el => label(el).slice(0, 100));
      entry.playlistCards = contentLinks(collectionRoot(doc), cardSelector).filter(el => cardUrl(el)).length;
    }
    report.destinationChecks.push(entry);
    if (report.destinationChecks.length > 18) report.destinationChecks.splice(1, 1);
    diagnostics.checkpoint();
  }

  function successLink(doc) {
    if (!doc.body) return null;
    const notices = '[role="status"],[role="alert"],[data-testid*="Toast" i]';
    const links = shown(doc, notices).flatMap(notice => shown(notice, 'a[href]').filter(a =>
      playlistUrl(a.href) && (cardNamed(a) || norm(notice.textContent).includes(norm(name)))));
    return unique([...new Set(links.map(a => playlistUrl(a.href)))], 'new playlist links');
  }

  async function findTarget(afterSave) {
    // React may replace the page or change only its URL. Inspect the live tabs
    // on every poll so a late redirect cannot turn into a missing playlist.
    const current = () => {
      if (audit.closed) throw new RunError('The verification tab was closed.');
      return playlistOn(audit.document) || playlistOn(document);
    };
    const savedLink = () => current() || successLink(audit.document) || successLink(document);
    if (afterSave) {
      try {
        const url = await wait(savedLink, 'the saved playlist or its confirmation link', 2200);
        traceDestination('found after Save', audit.document, new URL(url).pathname);
        return url;
      } catch (error) { if (!(error instanceof Timeout)) throw error; }
    }
    let lastIssue;
    for (let n = 0; n < (afterSave ? 3 : 2); n++) {
      if (n) await sleep(n * 750);
      try {
        const alreadyOpen = current();
        if (alreadyOpen) return alreadyOpen;
        const library = libraryAddress();
        const ownsFilter = /\/by-me\/?$/i.test(new URL(library).pathname);
        const onOverview = libraryPath.test(audit.document.location.pathname) &&
          !/\/by-me\/?$/i.test(audit.document.location.pathname);
        if (n || !libraryScreen(audit.document) || (ownsFilter && onOverview)) await visit(library);
        const screen = await wait(() => {
          const url = afterSave ? savedLink() : current();
          if (url) return { url };
          const doc = audit.document;
          if (libraryScreen(doc)) return { doc };
          return null;
        }, 'the named playlist or My Playlists', 10000);
        if (screen.url) return screen.url;
        const url = await libraryLookup(screen.doc);
        traceDestination(url ? 'matched library entry' : 'library scanned', screen.doc);
        if (url || !afterSave) return url;
      } catch (error) {
        if (afterSave && error instanceof UnlinkedPlaylist) {
          traceDestination('named card has no link', audit.document, error.message);
          return savedLink();
        }
        if (!(error instanceof Timeout || error instanceof ViewChanged)) throw error;
        lastIssue = error.message;
        traceDestination('retry navigation', audit.document, lastIssue);
      }
    }
    const late = afterSave ? savedLink() : current();
    if (late) return late;
    if (!afterSave) throw new RunError((lastIssue || 'The playlist library could not be identified.') +
      ' Last page: ' + audit.document.location.pathname + '. Open the target playlist itself and rerun to resume.');
    traceDestination('awaiting named picker entry', audit.document, lastIssue);
    return null;
  }

  async function bindTarget(url, phase) {
    if (!url) return false;
    let actual;
    try {
      if (playlistOn(audit.document) !== url) await visit(url);
      actual = await wait(() => {
        const current = playlistOn(audit.document);
        return samePlaylist(current, url) && current;
      }, 'the matching ID and title for "' + name + '"', 15000);
    } catch (error) {
      if (!savePending || !(error instanceof Timeout)) throw error;
      traceDestination('saved link still loading', audit.document, error.message);
      return false;
    }
    targetUrl = actual;
    report.url = actual;
    markSavePending(false);
    traceDestination('verified playlist title', audit.document);
    if (report.visibility === 'unverified') report.visibility = binding?.missing ? visibility + ' requested' : 'unchanged';
    existing = await membership(audit.document, { recordings: initialRecordings });
    return true;
  }

  async function verifiedMembers() {
    const doc = await visit(targetUrl);
    return membership(doc);
  }

  class RunError extends Error { }

  async function clearImportControls(song) {
    // A write might already have reached Amazon. Resolve only known import
    // controls. An unrelated dialog, sign-in wall, or lost tab needs attention.
    if (!audit || audit.closed) throw new RunError('The verification tab was closed.');
    for (const doc of [document, audit.document]) {
      if (duplicateDialog(doc)) await finishAdd(doc, song);
      const list = playlistList(doc);
      if (list) {
        click(await wait(() => listCloseButton(list), 'the playlist Close button', 3000));
        await wait(() => !playlistList(doc), 'the playlist list to close', 3000);
      }
      const menu = shown(doc, '[role="menu"]')[0];
      if (menu) {
        menu.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await wait(() => !visible(menu), 'the options menu to close', 3000);
      }
      // The verification tab can be navigated away from its own song-search
      // surface. The controller must have no blocking dialogs before continuing.
      if (doc === document && shown(doc, dialogSelector).length) {
        throw new RunError('An unrecognized dialog is blocking the main tab.');
      }
    }
  }

  function uiState() {
    const visibleDialogs = shown(document, dialogSelector);
    return {
      menu: shown(document, '[role="menu"]').length, dialogs: visibleDialogs.length,
      picker: Boolean(playlistList(document)), duplicate: Boolean(duplicateDialog(document)),
      searchBox: Boolean(shown(document, byId('SearchBox_TextInput'))[0])
    };
  }

  if (window[lock]) throw new Error('An import is already running in this tab. Use Copy log in Playlist creator.');
  const pendingKey = 'amazonMusic.import.pendingCreate.' + norm(name);
  let savePending = creationWasSubmitted();
  if (savePending) markSavePending(true);
  let targetUrl = binding?.url ? playlistUrl(binding.url) : playlistOn(document);
  if(binding?.url&&!targetUrl)throw Error('Invalid Amazon playlist link.');
  const report = {
    playlist: name, url: targetUrl, visibility: 'unverified', visibilityChecks: [],
    destinationChecks: [], complete: false, playlistScans: [], missingSongs: null, songs: rows, error: null
  };
  const diagnostics = createPlaylistDiagnostics({report, rows, name, onProgress, draftId, sessionStorage:inspectOnly||resolveOnly||cuePrefs.getItem("studio.level")==="Off"?{setItem(){},removeItem(){}}:cueSession});
  const seenInputs = new Map();
  const requestedIds = new Set();
  const eligible = [];
  const titleCounts = new Map();
  for (const [i, row] of rows.entries()) {
    if (['invalid input','excluded'].includes(row.status)) continue;
    const key = policy?cueMatch.identity(row.request):JSON.stringify([songKey(row.songName, row.artistName), row.year || '']);
    if (seenInputs.has(key)) {
      row.status = 'duplicate input';
      row.duplicateOf = seenInputs.get(key) + 1;
    } else {
      seenInputs.set(key, i);
      eligible.push(row);
      const title = norm(row.songName);
      titleCounts.set(title, (titleCounts.get(title) || 0) + 1);
    }
  }

  const audit = verifier;
  let existing = new Set();
  const initialRecordings = new Map();
  let lastSubmission;

  async function finishLateDialog() {
    if (!lastSubmission) return;
    const { doc, song } = lastSubmission;
    if (duplicateDialog(doc)) await finishAdd(doc, song);
    else if (song.status === 'skipped duplicate' && playlistList(doc)) {
      const list = playlistList(doc);
      click(await wait(() => listCloseButton(list), 'the returned playlist list Close button'));
      await wait(() => !playlistList(doc), 'the returned playlist list to close');
      song.actions.push('closed delayed playlist list');
    }
  }

  async function openTarget() {
    required(name, 'albumName');
    if (!rows.length) throw new RunError('songs must be a nonempty array.');
    if (!eligible.length) throw new RunError('The input contains no valid songs.');
    if (!/^music\.amazon\./i.test(location.hostname)) throw new RunError('Run the importer in the signed-in Amazon Music desktop web player.');
    if (shown(document, dialogSelector + ',[role="menu"]').length) throw new RunError('Dismiss the open menu or dialog before starting the import.');
    if (!audit) throw new Error('Allow the Amazon Music tab to open one verification tab, then rerun.');
    let url = targetUrl || await findTarget(savePending);
    if(!url && savePending)throw new RunError('A previous creation may still be pending. Open the saved playlist before retrying.');
    if(binding?.missing&&url)throw new RunError('The playlist now exists. Compare again.');
    if (!url && !savePending && !inspectOnly && !resolveOnly) {
      const doc = audit.document;
      if (!libraryScreen(doc)) throw new RunError('The playlist library changed before creation.');
      const create = named(main(doc), buttonSelector, ['create playlist', 'create new playlist', 'new playlist', '+ new playlist']);
      if (create) {
        click(create);
        await fillCreate(doc);
        url = await findTarget(true);
      }
    }
    await bindTarget(url, 'before import');
  }

  function planMissing() {
    const decisions=policy?cueMatch.compare(input.songs,report.inventory||[],policy).rows:null;
    const missing = eligible.filter(row => {
      if(policy){
        const d=decisions[row.index-1];
        if(d.status==='Duplicate'){row.status='duplicate input';return false;}
        if(d.record){row.status='already present';row.track=d.record.id;row.verified=true;return false;}
        const alternative = row.request.searchAlternative && d.candidates?.some(c => c.savedCandidate);
        if(d.status==='Review'&&d.candidates?.length&&!row.request.chosenId&&!alternative){
          row.status='needs review';row.detail=d.reason;return false;
        }
        return true;
      }
      // A title without credits, or a request for a particular year, needs a
      // catalog binding before playlist membership can settle it.
      if (row.year || !row.artistName) return true;
      if (hasSong(existing, row)) {
        row.status = 'already present';
        return false;
      }
      // An equivalent recording already in the playlist can satisfy this
      // request before searching, including an accepted remaster.
      const variants = initialRecordings.get(catalog.bucket(row.songName, row.artistName));
      if (variants) {
        const matches = [...variants.entries()].map(([lookupKey, c]) => ({ ...c, id: lookupKey, catalogId: c.id }));
        const match = catalog.match(row, matches).found;
        if (match) {
          selectRecording(row, { ...match, id: match.catalogId, releaseIds: match.releaseIds.filter(id => variants.get(id)?.id) });
          row.status = 'already present';
          return false;
        }
      }
      // A displayed title without an artist can save a search. Keep that
      // weaker evidence visible in the report and out of verified completion.
      if (!knownRelease(row) && titleCounts.get(norm(row.songName)) === 1 && existing.has(songKey(row.songName, ''))) {
        row.status = 'present by title only';
        row.detail = 'Playlist title matched. Artist was unavailable for verification.';
        return false;
      }
      return true;
    });
    report.missingSongs = missing.map(({ songName, artistName, year }) => ({ songName, artistName, year }));
    if (savePending && !targetUrl) {
      report.scanWarning = 'The saved playlist page is still being indexed. Each addition requires its exact name in the picker.';
    }

    return missing;
  }

  function selectRecording(row, recording) {
    row.track = recording.id;
    const fallback = recording.fallback || (row.selected?.fallback && row.selected.id === recording.id);
    row.selected = {
      id: recording.id, title: recording.title, artist: recording.artist, fallback: fallback || undefined,
      section: recording.section, equivalentReleaseIds: recording.releaseIds?.length ? recording.releaseIds : undefined,
      match: fallback ? 'First song fallback' :
        recording.selection || ['exact', 'featured credit', 'remaster', 'remaster with guest'][recording.rank]
    };
  }

  async function processSong(row) {
    if (hasSong(existing, row)) {
      row.status = 'already present';
      return;
    }
    const info = knownRelease(row);
    if (targetUrl && info && !policy) {
      diagnostics.stage(row, 'check membership');
      await membership(await visit(targetUrl), { visibleOnly: true, members: existing });
      if (hasSong(existing, row)) { row.status = 'already present'; return; }
      diagnostics.stage(row, 'open catalog link');
      const direct = await pickerFromRelease(row, info);
      if (direct) {
        selectRecording(row, direct.recording);
        if (requestedIds.has(row.track)) { row.status = 'awaiting verification'; await visit(targetUrl); return; }
        await submitSelection(direct.picker, row);
        return;
      }
    }
    diagnostics.stage(row, 'catalog search');
    // Save may do a full-page navigation. Keep the controlling console alive
    // by running both creation flows in the verification tab.
    const getSearchDoc = !targetUrl && !savePending ? () => audit.document : () => document;
    const result = await search(row, getSearchDoc, row.track);
    if (!result.found) {
      row.status = !result.readable ? 'search results unreadable' : row.track ? 'selected song unavailable' :
        row.options?.length ? 'needs review' : 'no song result';
      if (row.status === 'needs review') {
        row.detail = (row.matchReason || 'Several recordings are possible') + '. Review the available recordings in Studio.';
      } else if (row.status === 'no song result') {
        const reasons = [...new Set(row.lookups.flatMap(p => Object.keys(p.rejections || {})))];
        if (reasons.length) row.detail = 'Amazon returned results. None qualified for automatic saving. ' + reasons.join(', ') + '.';
      }
      if (info) {
        const empty = row.lookups.some(probe => probe.source === 'catalog link' && probe.emptyAlbum);
        row.detail = (empty ? 'The album page displayed zero tracks. ' : '') +
          'The player did not expose a matching addable recording. Track page: ' +
          new URL('/tracks/' + info.releases[0].id, location.origin).href;
      }
      return;
    }
    selectRecording(row, result.found);
    diagnostics.stage(row, 'check membership');
    if (targetUrl && !hasSong(existing, row)) {
      // Catch recent edits without scrolling through every playlist page again.
      await membership(await visit(targetUrl), { visibleOnly: true, members: existing });
    }
    if (hasSong(existing, row)) {
      row.status = 'already present';
      return;
    }
    if (requestedIds.has(row.track)) { row.status = 'awaiting verification'; return; }
    await finishLateDialog();
    diagnostics.stage(row, 'open track menu');
    let picker = await openPicker(row.track, getSearchDoc());
    if (!targetUrl && !savePending) {
      diagnostics.stage(row, 'create playlist');
      const recent = pickerRow(picker);
      if (recent) throw new RunError('A same-name playlist is already in Recents. Open it and rerun to verify its identity.');
      const create = $(picker, '[data-testid$="AddToPlaylist_CreatePlaylistButton"]');
      click(create);
      await fillCreate(picker.ownerDocument);
      const afterSave = audit.document;
      if (duplicateDialog(afterSave)) await finishAdd(afterSave, row);
      const bound = await bindTarget(await findTarget(true), 'after creation');
      if (row.status === 'skipped duplicate') return;
      // Some players seed the playlist with the selected track on Save.
      if (bound) {
        if (!hasSong(existing, row)) {
          await sleep(1500);
          existing = await verifiedMembers();
        }
        if (hasSong(existing, row)) {
          row.status = 'verified present';
          return;
        }
      }
      picker = await restorePicker(row);
    }
    await submitSelection(picker, row);
  }

  async function restorePicker(row) {
    // Return to the same recording in the console tab after the create flow.
    if (!catalog.records(main(document)).some(candidate => candidate.id === row.track)) {
      const result = await search(row, () => document, row.track);
      if (result.found?.id !== row.track) throw new Error('Could not restore the selected recording after playlist creation.');
    }
    return openPicker(row.track);
  }

  async function submitSelection(picker, row) {
    diagnostics.stage(row, 'choose playlist');
    await choosePlaylist(picker, row, async (source, doc) => {
      await intent?.(targetUrl,row.track);
      signal.throwIfAborted();
      lastSubmission = { song: row, doc };
      row.submitted = true;
      row.actions.push('submitted via ' + source);
      requestedIds.add(row.track);
      row.status = 'awaiting verification';
      diagnostics.stage(row, 'submit track');
    });
  }

  async function runSong(row) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      row.attempts = attempt;
      if (attempt > 1) row.detail = '';
      try {
        await processSong(row);
        return;
      } catch (error) {
        row.errors.push({ stage: row.stage, message: error.message, ...uiState() });
        row.detail = error.message;
        if (!audit || audit.closed || row.stage === 'create playlist' || error instanceof RunError) throw error;
        await clearImportControls(row);
        // Repeat a transient, pre-write UI operation once. Never replay an
        // uncertain write; final verification reads the saved playlist.
        if (attempt === 1 && !row.submitted && (error instanceof Timeout || /changed|disappeared/i.test(error.message))) {
          diagnostics.stage(row, 'retry before write');
          await sleep(500);
          continue;
        }
        if (!row.submitted) row.status = 'interrupted';
        return;
      } finally {
        diagnostics.checkpoint();
      }
    }
  }

  async function verifyResults() {
    if (!audit || audit.closed) throw new RunError('Verification tab unavailable.');
    // With no submissions, the initial scan is the evidence for existing
    // matches. A short background reread must not erase those matches.
    const submitted = eligible.some(row => row.submitted);
    let actual = submitted ? await verifiedMembers() : existing;

    const expected = eligible.filter(row => row.track || row.status === 'already present');
    if (submitted && expected.some(row => !hasSong(actual, row))) {
      await sleep(1600);
      actual = await verifiedMembers();
    }
    for (const row of eligible) {
      row.verified = hasSong(actual, row) || (policy && !row.track && row.status==='already present' && row.verified===true);
      if (row.verified) {
        if (row.status === 'present by title only') { row.status = 'already present'; row.detail = ''; }
        else if (!['already present', 'skipped duplicate'].includes(row.status)) row.status = 'verified present';
      } else if (row.status === 'skipped duplicate') {
        row.detail += ' Final playlist membership could not be verified.';
      } else if (row.status === 'present by title only' && !actual.has(songKey(row.songName, ''))) {
        row.status = 'membership unverified';
        row.detail = 'The final playlist scan did not find the title seen in the initial scan.';
      } else if (['awaiting verification', 'already present', 'verified present'].includes(row.status)) {
        row.status = row.submitted ? 'submitted; membership unverified' : 'membership unverified';
        row.detail = actual.has(songKey(row.selected?.title || row.songName, ''))
          ? 'Found the saved title without a matching ID or readable artist.'
          : 'The final playlist scan could not confirm this recording by ID or title and artist.';
      }
    }
    report.complete = !report.error && !rows.some(row => row.status === 'invalid input') &&

      eligible.every(row => ['already present', 'verified present', 'skipped duplicate'].includes(row.status) && hasSong(actual, row));
  }

  window[lock] = true;
  let active;
  try {
    diagnostics.phase('open playlist');
    await openTarget();
    if (inspectOnly) return {
      inventory: report.inventory || [], url: targetUrl, missing: !targetUrl,
      partial: Boolean(report.partial), scan: report.scanInfo, warning: report.scanWarning
    };
    if(binding?.url&&policy)cuePlans.recheck(binding,report.inventory||[],policy);
    const missing = planMissing();
    diagnostics.phase('import');
    for (const [i, row] of missing.entries()) {
      await boundary?.(row.index);
      signal.throwIfAborted();
      if(resolveOnly){
        const match=await search(row,()=>audit.document);
        row.status=match.found?'ready':'no song result';
        if(match.found)row.choice={...match.found,row:undefined};
        continue;
      }
      await finishLateDialog();
      active = row;
      diagnostics.current(row);
      if (savePending && !targetUrl && (i === 1 || (i > 0 && i % 10 === 0))) {
        // When indexing catches up, resume membership checks for the rest of the queue.
        const url = playlistOn(audit.document) || playlistOn(document) ||
          (libraryScreen(audit.document) && contentLinks(collectionRoot(audit.document), cardSelector).some(cardNamed)
            ? await findTarget(true) : null);
        if (url) await bindTarget(url, 'during import');
      }
      await runSong(row);
      active = null;
      diagnostics.current(null);
    }
  } catch (error) {
    if(inspectOnly||resolveOnly)throw error;
    diagnostics.fail(error.message);
    if (active) {
      if (active.status === 'not processed') active.status = 'interrupted';
      active.detail = error.message;
    }
  } finally {
    try {
      if (!inspectOnly && !resolveOnly && !signal.aborted && !targetUrl && savePending && audit && !audit.closed && !report.error) {
        await bindTarget(await findTarget(true), 'final check');
        if (!targetUrl) {
          for (const row of eligible) {
            if (row.submitted && row.status === 'awaiting verification') row.status = 'submitted; membership unverified';
          }
          report.scanWarning = 'The named destination was selected in the picker. Its saved playlist page is still unavailable for verification.';
        }
      }
      if (!inspectOnly && !resolveOnly && targetUrl && !signal.aborted) {
        diagnostics.phase('final verification');
        try { await finishLateDialog(); }
        finally { await verifyResults(); }
      }
    } catch (error) {
      report.complete = false;
      diagnostics.fail('Final verification failed. ' + error.message);
    } finally {
      delete window[lock];
      diagnostics.finish();
    }
  }
  return report;
}

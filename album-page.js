'use strict';
const albumPage = (() => {
  const origin = location.origin;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const all = (root, selector) => Array.from(root.querySelectorAll(selector));
  const shown = el => el?.isConnected && el.getClientRects().length > 0 &&
    !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
    el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden';
  const main = doc => doc.querySelector('main, [role="main"]') || doc.body;
  const pillSelector = '[data-testid$="SearchResultsTypeFilter_Pill_album"]';
  const links = 'a[href*="/albums/"],[primary-href*="/albums/"],[data-href*="/albums/"],[role="link"][href*="/albums/"]';
  const exclude = 'nav,aside,footer,[role="navigation"],[role="dialog"],[role="listbox"],[data-testid*="NowPlaying" i],[data-testid*="PlayQueue" i]';
  const noResults = /^(?:no (?:search )?results|no (?:matching )?albums(?: found)?|(?:we )?(?:could(?:n.t| not) find|did(?:n.t| not) (?:find|match)) (?:any|results))\b/i;
  const albumWidget = '[data-testid$="SearchResultsWidget_Album" i],[data-testid$="SearchResultsWidget_Albums" i]';
  const nonAlbumTypes = ['Track', 'Song', 'Artist', 'Playlist', 'Station', 'Podcast']
    .map(type => '[data-testid$="SearchResultsWidget_' + type + '" i]').join(',');
  const otherWidget = nonAlbumTypes + ',[data-testid$="SearchResultsWidget_TopResults" i]';
  const month = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const datePattern = new RegExp('\\b(?:' + month + '\\.?\\s+(?:\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+)?|\\d{1,2}\\s+' + month + '\\.?[,]?\\s+)((?:19|20)\\d{2})\\b', 'ig');

  function albumUrl(value) {
    if (!value) return '';
    try {
      const u = new URL(value, origin);
      const id = u.pathname.match(/^\/albums\/([a-z\d]{10})\/?$/i)?.[1];
      if (u.origin !== origin || !id || [...u.searchParams.keys()].some(k => /^(?:trackAsin|trackId|songAsin)$/i.test(k))) return '';
      return origin + '/albums/' + id.toUpperCase();
    } catch { return ''; }
  }

  // Only explicit, delimited edition descriptors are removable. A bare
  // sequel number or arbitrary subtitle is never treated as an edition.
  const reissueDescriptor = /^(?:(?:19|20)\d{2}\s+)?(?:\d+(?:st|nd|rd|th)\s+anniversary(?:\s+(?:deluxe|super deluxe))?(?:\s+(?:edition|mix|remaster(?:ed)?))?|(?:super\s+)?deluxe(?:\s+(?:edition|version|remaster(?:ed)?|mix))?|(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+(?:edition|version))?|(?:stereo\s+|mono\s+)?(?:re)?mix(?:ed)?(?:\s+(?:edition|version))?|anniversary(?:\s+(?:edition|version|mix))?|expanded(?:\s+(?:edition|version))?|special edition|stereo(?:\s+version)?|mono(?:\s+version)?)(?:\s*[,/-]?\s*(?:19|20)\d{2})?$/i;
  function reissueSuffix(title) {
    const bracket = title.match(/\s*[([]\s*([^()[\]]+)\s*[)\]]\s*$/);
    if (bracket && reissueDescriptor.test(bracket[1].trim())) return bracket;
    // Amazon sometimes combines the White Album alias and edition descriptor
    // in one parenthetical: The Beatles (White Album / Super Deluxe).
    const aliasEdition = bracket && /^the beatles$/i.test(title.slice(0, bracket.index).trim()) &&
      bracket[1].trim().match(/^(?:the )?white album\s*[/,:-]\s*(.+)$/i);
    if (aliasEdition && reissueDescriptor.test(aliasEdition[1].trim())) return bracket;
    // Work from the last delimiter, so a title containing a dash is preserved.
    const separators = [...title.matchAll(/\s*[:–—]\s*|\s+-\s+/g)];
    for (const separator of separators.reverse()) {
      if (reissueDescriptor.test(title.slice(separator.index + separator[0].length).trim())) return separator;
    }
    return null;
  }
  function isReissue(value) {
    const title = String(value || '').trim().replace(/\s*[([]\s*(?:19|20)\d{2}\s*[)\]]\s*$/, '');
    return Boolean(reissueSuffix(title));
  }
  function baseTitle(value) {
    // Remove edition labels only when they are complete suffixes. Keep sequels and subtitles.
    let title = String(value || '').trim();
    const suffix = /(?:\s*[([]\s*(?:(?:(?:original|hindi|bollywood)\s+)*(?:(?:motion picture|film|movie)\s+)?sound\s*track|hindi|(?:19|20)\d{2})\s*[)\]]|(?:\s*[-–—:]\s*|\s+(?=original\s))(?:(?:original|hindi|bollywood)\s+)*(?:(?:motion picture|film|movie)\s+)?sound\s*track)\s*$/i;
    const jhankar = /(?:\s*[([]\s*(?:super\s+)?jhankar\s+beats?\s*[)\]]|\s*[-–—:]\s*(?:super\s+)?jhankar\s+beats?)\s*$/i;
    for (;;) {
      const reduced = title.replace(suffix, '').replace(jhankar, '').trim();
      const edition = reissueSuffix(reduced);
      const next = edition ? reduced.slice(0, edition.index).trim() : reduced;
      if (!next || next === title) break;
      title = next;
    }
    return title;
  }

  function titleKey(value) {
    return baseTitle(String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase())
      .replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
  }

  // Normalize only for comparing Amazon's results. The search URL uses the original query.
  const words = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const cleanLabel = value => String(value || '').replace(/^(?:go to album|open album|navigate to|album:)\s+/i, '').trim();
  // Explicit comma/year input is a title (optionally followed by a comma-separated
  // artist), not a bag of search tokens. Known aliases are deliberately scoped.
  const whiteAlbumNames = new Set(['the beatles the white album', 'the beatles white album', 'the beatles', 'the white album', 'white album']);
  function titleEquivalent(wanted, actual) {
    const a = words(baseTitle(cleanLabel(wanted))), b = words(baseTitle(cleanLabel(actual)));
    if (!a || !b) return false;
    if (a === b) return true;
    // Only the distinctive combined alias activates equivalence. A bare artist
    // name such as The Beatles does not automatically imply The White Album.
    return (a === 'the beatles the white album' || a === 'the beatles white album') && whiteAlbumNames.has(b);
  }
  function qualifiedQuery(query) {
    const match = String(query).trim().match(/^(.+?)\s*[,;|]\s*((?:19|20)\d{2})\s*$/u);
    return match ? {name: match[1].trim(), year: Number(match[2])} : null;
  }
  function searchQueries(query) {
    const original = String(query).trim();
    const normalized = original.replace(/[,;|]+/g, ' ').replace(/\s+/gu, ' ').trim();
    const withoutYear = original.replace(/(?:\s*[,;|]\s*|\s+|\s*(?=[([]))(?:(?:[([]\s*(?:19|20)\d{2}\s*[)\]])|(?:19|20)\d{2})\s*$/u, '').trim();
    const noBrackets = withoutYear.replace(/[()[\]]/g, ' ').replace(/\s+/gu, ' ').trim();
    const parenthetical = withoutYear.match(/^(.+?)\s*\(([^()]+)\)\s*$/u);
    const fallback = parenthetical ? [parenthetical[1].trim(), parenthetical[2].trim()] : [];
    return [...new Set([original, normalized, withoutYear, noBrackets, ...fallback].filter(Boolean))];
  }
  function yearMatch(year, title, verifiedYears, originalYears) {
    const matches = ys => ys?.length === 1 && ys[0] === year;
    if (matches(verifiedYears) || matches(originalYears)) return {coversQuery: true};
    if (!verifiedYears?.length || isReissue(title)) return {partial: true,
      matchReason: verifiedYears?.length ? 'Edition date differs; original release year not verified' : 'Release year not verified'};
    return null;
  }
  function queryMatch(query, title, metadata, verifiedYears, originalYears = []) {
    const qualified = qualifiedQuery(query);
    if (qualified) {
      if (titleEquivalent(qualified.name, title)) return yearMatch(qualified.year, title, verifiedYears, originalYears);
      // Preserve title, artist, year input without treating an isolated word or
      // a release year as the title. Artist text must be in the metadata.
      const fields = qualified.name.split(/[,;|]/).map(x => x.trim()).filter(Boolean);
      for (let i = fields.length - 1; i > 0; i--) {
        if (!titleEquivalent(fields.slice(0, i).join(', '), title)) continue;
        const credit = words(fields.slice(i).join(' '));
        const available = ' ' + words(String(metadata || '')) + ' ';
        if (credit && available.includes(' ' + credit + ' ')) return yearMatch(qualified.year, title, verifiedYears, originalYears);
      }
      return null;
    }
    const wanted = words(query), raw = words(cleanLabel(title)), base = words(baseTitle(cleanLabel(title)));
    if (!wanted || !raw) return null;
    // Require the complete album title (or a recognized edition's base title),
    // not a bag of words that can also match compilations and unrelated songs.
    const names = /[([]\s*(?:19|20)\d{2}\s*[)\]]\s*$/.test(title) ? [base, raw] : [raw, base];
    for (const name of new Set(names)) {
      if (!name) continue;
      const padded = ' ' + wanted + ' ', needle = ' ' + name + ' ';
      const at = padded.indexOf(needle);
      if (at < 0) continue;
      const rest = (padded.slice(0, at) + ' ' + padded.slice(at + needle.length)).trim();
      if (!rest) return {exact: true};
      const terms = rest.split(/\s+/);
      const requestedYears = terms.filter(word => /^(?:19|20)\d{2}$/.test(word)).map(Number);
      const credits = terms.filter(word => !/^(?:19|20)\d{2}$/.test(word));
      const available = new Set(words(String(metadata || '')).split(' '));
      // Search cards can omit dates; only the detail reader supplies verifiedYears.
      if (requestedYears.length) {
        const matches = ys => ys?.length === 1 && requestedYears.every(y => y === ys[0]);
        if (!matches(verifiedYears) && !matches(originalYears)) {
          // A remaster's publication date may differ from the original album.
          // Do not assert an original year based only on a matching title.
          if (!verifiedYears?.length || isReissue(title)) return {partial: true,
            matchReason: verifiedYears?.length ? 'Edition date differs; original release year not verified' : 'Release year not verified'};
          return null;
        }
      }
      if (credits.every(word => available.has(word))) return {coversQuery: true};
      return {partial: true};
    }
    return null;
  }

  function metadataText(el) {
    return [el.innerText || el.textContent, el.getAttribute('secondary-text'), el.getAttribute('tertiary-text')].filter(Boolean).join('\n');
  }

  function searchMetadata(el) {
    return [el.getAttribute('primary-text'), el.getAttribute('aria-label'), metadataText(el)]
      .filter(Boolean).join('\n').split('\n').filter(line => !/©|℗|copyright/i.test(line)).join('\n');
  }

  function displayTitles(el) {
    const values = [el.getAttribute('primary-text'), el.getAttribute('title'), el.getAttribute('aria-label'),
      el.getAttribute('alt'), el.innerText, el.querySelector('img[alt]')?.alt];
    return values.filter(Boolean).flatMap(v => v.split('\n')).map(v => v.trim()).filter(Boolean);
  }

  function searchLinks(doc) {
    return all(main(doc), links).filter(el => shown(el) && !el.closest(exclude) && !el.closest(otherWidget) && linkUrl(el));
  }

  function unlinkedAlbumControls(doc) {
    // Some player builds render a navigable tile without a public href until it opens.
    const root = main(doc);
    return all(root, '[role="link"]:not([href]):not([data-href]):not([primary-href])').filter(el =>
      shown(el) && !el.closest(exclude) && !el.closest(otherWidget) && !el.closest(links) && !el.querySelector(links));
  }

  function hasTitle(labels, title) {
    const wanted = titleKey(title);
    return labels.some(label => titleKey(label.replace(/^(?:go to album|open album|navigate to|album:)\s+/i, '')) === wanted);
  }

  function linkUrl(el) {
    return albumUrl(el.getAttribute('primary-href') || el.getAttribute('href') || el.getAttribute('data-href'));
  }

  function matchingCard(el, url) {
    const selector = '[role="listitem"],article,li,[data-testid$="_AlbumItem"],[data-testid$="SearchResultsWidget_Item"],[data-testid*="AlbumCard"],music-vertical-item,music-horizontal-item';
    // The metadata sub-box also ends in SearchResultsWidget_Item, but
    // the outer item contains the artist credit and both album anchors.
    const card = el.closest('[data-testid="SearchResultsWidget_Item"]') || el.closest(selector);
    if (card && all(card, links).every(a => !linkUrl(a) || linkUrl(a) === url)) return card;
    return el;
  }

  function matchesOnPage(doc, row, candidates, widgetOnly, observed) {
    for (const el of searchLinks(doc)) {
      if (widgetOnly && !el.closest(albumWidget)) continue;
      const url = linkUrl(el);
      if (!url) continue;
      const card = matchingCard(el, url);
      const primary = card.querySelector('[data-testid="ItemMetadata_PrimaryText"]');
      const primaryTitles = primary && linkUrl(primary) === url ? displayTitles(primary) : [];
      const labels = [...primaryTitles, ...displayTitles(el)].map(cleanLabel);
      if (!labels.length) labels.push(...displayTitles(card).map(cleanLabel));
      if (observed && !observed.has(url)) observed.set(url, labels[0] || "(unlabelled album)");
      const metadata = row.query ? searchMetadata(card) : '';
      const label = labels.find(value => row.query
        ? queryMatch(row.query, value, metadata)
        : hasTitle([value], row.title));
      if (!label) continue;
      const previous = candidates.get(url);
      const years = new Set([...(previous?.years || []), ...yearsInHeader(card)]);
      for (const m of label.matchAll(/[([]\s*((?:19|20)\d{2})\s*[)\]]/g)) years.add(Number(m[1]));
      candidates.set(url, { url, actualTitle: label, years: [...years],
        metadata: (previous?.metadata || '').length > metadata.length ? previous.metadata : metadata,
        explicitSingle: /(?:^|[\n•·|])\s*single\s*(?=$|[\n•·|])/i.test(card.innerText || '') });
    }
  }

  const originalRelease = /\b(?:original(?:ly)?\s+release(?:d|\s+(?:date|year))?|first\s+release(?:d|\s+(?:date|year))?)\b/i;
  function originalYearsInHeader(scope) {
    const years = new Set();
    for (const line of metadataText(scope).split(/[\n•·|]/)) {
      if (!originalRelease.test(line) || /©|℗|copyright/i.test(line)) continue;
      for (const y of line.matchAll(/\b(?:19|20)\d{2}\b/g)) years.add(Number(y[0]));
    }
    return [...years];
  }
  function yearsInHeader(scope) {
    const years = new Set();
    const findYears = s => (String(s).match(/\b(?:19|20)\d{2}\b/g) || []).forEach(y => years.add(Number(y)));
    const dateFields = 'time[datetime],[itemprop="datePublished"],[data-testid*="ReleaseDate" i],[data-testid*="ReleaseYear" i]';
    for (const d of [scope, ...all(scope, dateFields)].filter(el => el.matches(dateFields))) {
      findYears(d.getAttribute('datetime') || d.getAttribute('content') || d.textContent);
    }
    const text = metadataText(scope);
    for (const line of text.split(/\n/)) {
      if (/©|℗|copyright/i.test(line)) continue;
      for (const token of line.split(/[•·|]/).map(s => s.trim())) {
        if (originalRelease.test(token)) continue;
        if (/^(?:(?:released?|release date|year)\s*[:\-]?\s*)?(?:19|20)\d{2}$/i.test(token)) findYears(token);
        for (const m of token.matchAll(datePattern)) years.add(Number(m[1]));
        const numeric = token.match(/^(?:released?\s*[:\-]?\s*)?(?:(\d{4})[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](\d{4}))$/i);
        if (numeric) years.add(Number(numeric[1] || numeric[2]));
      }
    }
    return [...years];
  }

  function readAlbum(doc, {title, query}, item) {
    const root = main(doc);
    const selector = 'h1,[role="heading"][aria-level="1"],[data-testid$="AlbumHeader_Title"],[data-testid$="AlbumDetailHeader_Title"],music-detail-header[headline]';
    const heading = root.querySelector('[data-testid$="PageHeaderMetadata_Headline"]') ||
      all(root, selector).find(el => doc !== document || shown(el));
    const name = heading?.getAttribute('headline') || (heading?.innerText || heading?.textContent || '').trim();
    const matching = name && (query || titleKey(name) === titleKey(title));
    const metadata = [];
    const years = new Set();
    const originalYears = new Set();
    let explicitSingle = false;
    if (matching) {
      const date = root.querySelector('[data-testid$="PageHeaderMetadata_TertiaryBox_ReleaseDate"]');
      if (date) yearsInHeader(date).forEach(y => years.add(y));
      // Read the header only. Track titles, related albums and copyright dates are not release dates.
      const boundary = 'a[href*="/tracks/"],[data-testid$="_TrackItem"],[data-testid$="_TrackRow"],h2,h3,[role="heading"][aria-level="2"],[role="list"],table,footer';
      function readHeaderBlock(block) {
        if (block.matches(boundary)) return false;
        if (block.querySelector(boundary)) {
          for (const child of block.children) if (!readHeaderBlock(child)) return false;
        } else {
          if (query) metadata.push(searchMetadata(block));
          yearsInHeader(block).forEach(y => years.add(y));
          originalYearsInHeader(block).forEach(y => originalYears.add(y));
          explicitSingle ||= /(?:^|[\n•·|])\s*single\s*(?=$|[\n•·|])/i.test(block.innerText || block.textContent || '');
        }
        return true;
      }
      // A four-digit film title alone is not a release date.
      // Stop as soon as we enter the track list or the next section, including
      // layouts where the title and release information are siblings under main.
      header: for (let block = heading; block && block !== root; block = block.parentElement) {
        for (let next = block.nextElementSibling; next; next = next.nextElementSibling) {
          if (!readHeaderBlock(next)) break header;
        }
      }
    }

    // Public album pages can instead expose Schema.org MusicAlbum data.
    let schemaName = '';
    function inspect(data) {
      if (Array.isArray(data)) { data.forEach(inspect); return; }
      if (!data || typeof data !== 'object') return;
      if (data['@graph']) inspect(data['@graph']);
      const types = [].concat(data['@type'] || []);
      if (!types.some(t => /(?:^|\/)MusicAlbum$/.test(t)) || !data.name) return;
      if ((!query || name) && titleKey(data.name) !== titleKey(query ? name : title)) return;
      if (data.url && albumUrl(data.url) !== albumUrl(item.url)) return;
      schemaName = String(data.name);
      if (query) for (const artist of [].concat(data.byArtist || [])) metadata.push(artist?.name || artist);
      const y = String(data.datePublished || '').match(/^((?:19|20)\d{2})(?:\D|$)/);
      if (y) years.add(Number(y[1]));
    }
    for (const script of all(doc, 'script[type="application/ld+json"]')) {
      try { inspect(JSON.parse(script.textContent)); } catch { /* Some pages include unrelated non-JSON markup. */ }
    }
    if (matching || schemaName) {
      const date = doc.querySelector('meta[property="music:release_date"]')?.content || '';
      const release = date.match(/^((?:19|20)\d{2})(?:\D|$)/);
      if (release) years.add(Number(release[1]));
    }
    const actual = name || schemaName;
    const exact = Boolean(!query && actual && titleKey(actual) === titleKey(title));
    // A bracketed year in the album title is edition metadata. A leading year such as
    // "1942: A Love Story" is part of the name and never establishes the release year.
    if (exact || query) {
      for (const m of actual.matchAll(/[([]\s*((?:19|20)\d{2})\s*[)\]]/g)) years.add(Number(m[1]));
    }
    if (query) {
      // Do not carry credits from a search card onto a different album after a redirect.
      const cardTitle = words(baseTitle(actual));
      if (cardTitle && cardTitle === words(baseTitle(cleanLabel(item.actualTitle)))) {
        if (item.metadata) metadata.push(item.metadata);
        if (!years.size) for (const year of item.years || []) years.add(year);
      }
      const match = queryMatch(query, actual, metadata.join(' '), [...years], [...originalYears]);
      return {actualTitle: actual, years: [...years], originalYears: [...originalYears], explicitSingle, ...match};
    }
    return { actualTitle: actual, exact, years: [...years], originalYears: [...originalYears], explicitSingle };
  }

  function pill(doc) {
    const exact = all(doc, pillSelector).find(shown);
    if (exact) return exact;
    const root = main(doc);
    if (root && all(root, 'button[aria-label="All results" i],button[aria-label="Songs" i]').some(shown)) {
      return all(root, 'button[aria-label="Albums" i]').find(el => shown(el) && !el.closest(exclude));
    }
  }
  function albumFilterState(el) {
    const semantic = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected');
    if (semantic != null) return semantic === 'true';
    if (el.dataset.state) return ['on', 'active', 'checked', 'selected'].includes(el.dataset.state);
    // The supplied player uses white for the active pill and translucent white for the others.
    const bg = el.ownerDocument.defaultView.getComputedStyle(el).backgroundColor;
    if (bg === 'rgb(255, 255, 255)') return true;
    if (/^rgba\(255, 255, 255,/.test(bg)) return false;
    return null;
  }
  const clean = value => String(value ?? '').replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();
  const searchUrl = query => origin + '/search/' + encodeURIComponent(query).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + '?type=album';
  const path = () => location.pathname.replace(/\/$/, '');
  function searchRoute(pathname) {
    const match = String(pathname || '').match(/^\/search\/(.+?)\/?$/u);
    if (!match) return null;
    try { return clean(decodeURIComponent(match[1]).normalize('NFC')); } catch { return null; }
  }
  const searchPath = q => searchRoute(location.pathname) === clean(String(q).normalize('NFC'));
  const headingSelector = 'h1,h2,h3,h4,[role="heading"]';
  const unquote = s => clean(s).replace(/^["“](.*)["”]$/, '$1');
  function namesQuery(el, query) {
    const label = clean(el.textContent);
    const match = label.match(/\bfor\s+(.+)$/);
    const value = match ? match[1] : /\bfor$/.test(label) && el.nextElementSibling?.textContent;
    return clean(value) === query || unquote(value) === query;
  }
  function queryPage(query) {
    if (!searchPath(query)) return null;
    const root = main(document);
    if (!root) return null;
    const messages = headingSelector + ',p,[dir="auto"],[role="status"],[data-testid*="NoResults" i],[data-testid*="EmptyState" i]';
    const headings = all(root, messages).filter(el =>
      /^(?:search results for\b|no\b|we\b|could|did)/i.test(el.textContent.trim()) && shown(el) &&
      !el.closest(exclude) && !el.closest(otherWidget) && !el.closest('a,button,article,[role="link"],[role="listitem"]'));
    const wanted = clean(query);
    const searchTitles = headings.filter(el => /^search results for\b/.test(clean(el.textContent)));
    const confirmed = searchTitles.some(el => namesQuery(el, wanted));
    if (searchTitles.length && !confirmed) return null;
    // A full navigation to this exact query also identifies a result widget when
    // the player omits the heading. A changed SPA address alone is insufficient.
    const documentUrl = performance.getEntriesByType('navigation')[0]?.name;
    const fresh = documentUrl && samePage(documentUrl);
    const empty = headings.some(el => {
      const label = clean(el.textContent);
      if (!noResults.test(label)) return false;
      if (/\bfor\b/.test(label)) return namesQuery(el, wanted);
      return confirmed || fresh;
    });
    if (empty) return {root, empty: true};
    const albumCards = () => new URL(location.href).searchParams.get('type') === 'album' &&
      searchLinks(document).some(el => el.closest('[data-testid*="SearchResultsWidget"]'));
    if (confirmed || (fresh && (pill(document) || all(root, albumWidget).some(shown) || albumCards()))) return {root, confirmed, empty: false};
    return null;
  }

  function onlyOtherTypes(root) {
    // A missing Albums button by itself also occurs while Amazon is loading.
    // Require the result filters and populated results for another type together.
    const filters = '[data-testid*="SearchResultsTypeFilter_Pill_"],button[aria-label="Songs" i],button[aria-label="Artists" i]';
    return all(root, filters).some(shown) && !all(root, albumWidget).some(shown) &&
      all(root, nonAlbumTypes).some(section => shown(section) && all(section, 'a[href],[role="link"],[primary-href]').some(shown));
  }

  class SearchReadError extends Error {}
  async function waitFor(fn, ms, description, check, ErrorType = Error) {
    const end = Date.now() + ms;
    do {
      check();
      const value = fn();
      if (value) return value;
      await pause(150);
    } while (Date.now() < end);
    throw new ErrorType(typeof description === 'function' ? description() : description);
  }

  function samePage(address) {
    const u = new URL(address);
    if (u.origin !== origin) return false;
    if (albumUrl(address)) return albumUrl(location.href) === albumUrl(address);
    const requested = searchRoute(u.pathname);
    if (requested !== null) return requested === searchRoute(location.pathname);
    return u.pathname.replace(/\/$/, '') === path();
  }

  function tilesFor(row, widgetOnly) {
    const controls = unlinkedAlbumControls(document).filter(el =>
      (!widgetOnly || el.closest(albumWidget)) && (row.query
        ? displayTitles(el).some(label => queryMatch(row.query, label, searchMetadata(el)))
        : hasTitle(displayTitles(el), row.title)));
    return controls.filter(el => !controls.some(other => other !== el && el.contains(other)));
  }

  async function search(query, row, check) {
    let signature, since, clicked;
    let issue = 'The player did not identify results for this query.';
    const ready = await waitFor(() => {
      const page = queryPage(query);
      if (!page) {
        issue = 'The player did not identify results for this query.';
        signature = null;
        return;
      }
      if (all(page.root, '[aria-busy="true"],[role="progressbar"]').some(el => shown(el) && !el.closest(exclude))) {
        issue = 'The search results were still loading.';
        signature = null;
        return;
      }
      const btn = pill(document);
      const selected = btn ? albumFilterState(btn) : null;
      const albumRoute = new URL(location.href).searchParams.get('type') === 'album';
      if (!page.empty && btn && !(selected ?? albumRoute)) {
        if (clicked !== btn) { clicked = btn; btn.click(); }
        signature = null;
        issue = 'The player did not switch to Albums.';
        return;
      }
      const filtered = selected ?? (albumRoute && !all(page.root, otherWidget).some(shown));
      const visibleCards = page.empty ? [] : [...searchLinks(document), ...unlinkedAlbumControls(document)];
      const controls = visibleCards.filter(el => filtered || el.closest(albumWidget));
      const otherTypesOnly = !page.empty && !btn && page.confirmed && !visibleCards.length && onlyOtherTypes(page.root);
      if (!page.empty && !controls.length && !otherTypesOnly) {
        issue = 'The player showed neither album results nor an empty-results message.';
        signature = null;
        return;
      }
      const value = otherTypesOnly ? 'other types' : JSON.stringify(controls.map(el => [linkUrl(el), el.getAttribute('aria-label'), el.innerText]));
      if (signature !== value) { signature = value; since = Date.now(); }
      return Date.now() - since >= (otherTypesOnly ? 1500 : 600) &&
        {empty: page.empty || otherTypesOnly, otherTypesOnly, first: controls[0], widgetOnly: !filtered};
    }, 17000, () => issue, check, SearchReadError);
    if (ready.empty) return {items: [], tiles: 0, otherTypesOnly: ready.otherTypesOnly};

    const items = new Map(), observed = new Map();
    let tiles = 0;
    let scroller = ready.first.parentElement;
    while (scroller && !(scroller.clientHeight && scroller.scrollHeight > scroller.clientHeight + 2 &&
      /scroll|auto/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    scroller ||= document.scrollingElement;
    if (scroller) scroller.scrollTop = 0;
    await pause(150);
    for (let i = 0; i < 9; i++) {
      check();
      matchesOnPage(document, row, items, ready.widgetOnly, observed);
      // Capture a currently rendered href-less tile before it scrolls out of view.
      tiles = tilesFor(row, ready.widgetOnly).length;
      if (tiles || !scroller || i === 8) break;
      const previous = scroller.scrollTop;
      scroller.scrollTop += Math.max(300, Math.floor(scroller.clientHeight * .85));
      if (scroller.scrollTop <= previous + 1) break;
      await pause(350);
    }
    const tile = row.query && tiles === 1 ? tilesFor(row, ready.widgetOnly)[0] : null;
    return {items: [...items.values()], observedCount: observed.size, observedTitles: [...observed.values()].slice(0, 12), tiles, widgetOnly: ready.widgetOnly, tileMetadata: tile ? searchMetadata(tile) : ''};
  }

  async function detail(item, row, check) {
    const read = () => readAlbum(document, row, item);
    await waitFor(() => read().actualTitle, 15000, 'The album page did not show an album title.', check);
    let data = read();
    if (row.query && data.partial) {
      try { data = await waitFor(() => { const d = read(); return !d.partial && d; }, 3000, 'Album details unavailable.', check); }
      catch { check(); data = read(); }
    } else if (!row.query && data.exact && !data.years.length) {
      try { data = await waitFor(() => { const d = read(); return d.years.length && d; }, 5000, 'Release year unavailable.', check); }
      catch { check(); data = read(); }
    }
    // A year printed on a matching card is useful when the full album header omits it.
    if (!row.query && data.exact && !data.years.length && !/^(?:19|20)\d{2}$/.test(row.title)) data.years = item.years;
    return {...data, explicitSingle: item.explicitSingle || data.explicitSingle,
      soundtrack: /\boriginal\s+(?:(?:motion\s+picture|film|movie)\s+)?sound\s*track\b/i.test(data.actualTitle + ' ' + item.actualTitle), url: item.url};
  }

  return {albumUrl, titleKey, titleEquivalent, queryMatch, searchUrl, searchQueries, samePage, search, detail, tilesFor, waitFor, SearchReadError};
})();

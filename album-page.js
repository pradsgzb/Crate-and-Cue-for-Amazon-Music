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
  const noResults = /\b(?:no (?:search )?results|no albums found|could(?:n.t| not) find (?:any |results)|did(?:n.t| not) (?:find|match) any)\b/i;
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

  function titleKey(value) {
    // Remove edition labels only when they are complete suffixes. Keep sequels and subtitles.
    let title = String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
    const suffix = /(?:\s*[([]\s*(?:(?:(?:original|hindi|bollywood)\s+)*(?:(?:motion picture|film|movie)\s+)?sound\s*track|hindi|(?:19|20)\d{2})\s*[)\]]|(?:\s*[-–—:]\s*|\s+(?=original\s))(?:(?:original|hindi|bollywood)\s+)*(?:(?:motion picture|film|movie)\s+)?sound\s*track)\s*$/i;
    while (suffix.test(title)) title = title.replace(suffix, '').trim();
    return title.replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
  }

  function displayTitles(el) {
    const values = [el.getAttribute('primary-text'), el.getAttribute('title'), el.getAttribute('aria-label'),
      el.getAttribute('alt'), el.innerText, el.querySelector('img[alt]')?.alt];
    return values.filter(Boolean).flatMap(v => v.split('\n')).map(v => v.trim()).filter(Boolean);
  }

  function searchLinks(doc) {
    return all(main(doc), links).filter(el => shown(el) && !el.closest(exclude));
  }

  function unlinkedAlbumControls(doc) {
    // Some player builds render a navigable tile without a public href until it opens.
    const root = main(doc);
    return all(root, '[role="link"]:not([href]):not([data-href]):not([primary-href])').filter(el =>
      shown(el) && !el.closest(exclude) && !el.closest(links) && !el.querySelector(links));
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
    const card = el.closest(selector);
    if (card && all(card, links).every(a => !linkUrl(a) || linkUrl(a) === url)) return card;
    return el;
  }

  function matchesOnPage(doc, title, candidates) {
    for (const el of searchLinks(doc)) {
      const url = linkUrl(el);
      if (!url) continue;
      const card = matchingCard(el, url);
      const labels = [...displayTitles(el), ...displayTitles(card)];
      const label = labels.find(value => hasTitle([value], title));
      if (!label) continue;
      const previous = candidates.get(url);
      const years = new Set([...(previous?.years || []), ...yearsInHeader(card)]);
      for (const m of label.matchAll(/[([]\s*((?:19|20)\d{2})\s*[)\]]/g)) years.add(Number(m[1]));
      candidates.set(url, { url, actualTitle: label, years: [...years],
        explicitSingle: /(?:^|[\n•·|])\s*single\s*(?=$|[\n•·|])/i.test(card.innerText || '') });
    }
  }

  function yearsInHeader(scope) {
    const years = new Set();
    const findYears = s => (String(s).match(/\b(?:19|20)\d{2}\b/g) || []).forEach(y => years.add(Number(y)));
    const dateFields = 'time[datetime],[itemprop="datePublished"],[data-testid*="ReleaseDate" i],[data-testid*="ReleaseYear" i]';
    for (const d of [scope, ...all(scope, dateFields)].filter(el => el.matches(dateFields))) {
      findYears(d.getAttribute('datetime') || d.getAttribute('content') || d.textContent);
    }
    const text = [scope.innerText || scope.textContent, scope.getAttribute('secondary-text'), scope.getAttribute('tertiary-text')].filter(Boolean).join('\n');
    for (const line of text.split(/\n/)) {
      if (/©|℗|copyright/i.test(line)) continue;
      for (const token of line.split(/[•·|]/).map(s => s.trim())) {
        if (/^(?:(?:released?|release date|year)\s*[:\-]?\s*)?(?:19|20)\d{2}$/i.test(token)) findYears(token);
        for (const m of token.matchAll(datePattern)) years.add(Number(m[1]));
        const numeric = token.match(/^(?:released?\s*[:\-]?\s*)?(?:(\d{4})[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](\d{4}))$/i);
        if (numeric) years.add(Number(numeric[1] || numeric[2]));
      }
    }
    return [...years];
  }

  function readAlbum(doc, title, address) {
    const root = main(doc);
    const selector = 'h1,[role="heading"][aria-level="1"],[data-testid$="AlbumHeader_Title"],[data-testid$="AlbumDetailHeader_Title"],music-detail-header[headline]';
    const heading = root.querySelector('[data-testid$="PageHeaderMetadata_Headline"]') ||
      all(root, selector).find(el => doc !== document || shown(el));
    const name = heading?.getAttribute('headline') || (heading?.innerText || heading?.textContent || '').trim();
    const matching = name && titleKey(name) === titleKey(title);
    const years = new Set();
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
          yearsInHeader(block).forEach(y => years.add(y));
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
      if (!types.some(t => /(?:^|\/)MusicAlbum$/.test(t)) || titleKey(data.name) !== titleKey(title)) return;
      if (data.url && albumUrl(data.url) !== albumUrl(address)) return;
      schemaName = String(data.name);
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
    const exact = Boolean(actual && titleKey(actual) === titleKey(title));
    // A bracketed year in the album title is edition metadata. A leading year such as
    // "1942: A Love Story" is part of the name and never establishes the release year.
    if (exact) {
      for (const m of actual.matchAll(/[([]\s*((?:19|20)\d{2})\s*[)\]]/g)) years.add(Number(m[1]));
    }
    return { actualTitle: actual, exact, years: [...years], explicitSingle };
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
  const searchUrl = query => origin + '/search/' + encodeURIComponent(query) + '?type=album';
  const path = () => location.pathname.replace(/\/$/, '');
  const searchPath = q => { try { return clean(decodeURIComponent(path())) === clean('/search/' + q); } catch { return false; } };
  const headingSelector = 'h1,h2,h3,h4,[role="heading"]';
  function queryPage(query) {
    if (!searchPath(query)) return null;
    const root = main(document);
    if (!root) return null;
    const headings = all(root, headingSelector).filter(shown);
    const wanted = clean(query);
    for (const h of headings) {
      const label = clean(h.innerText).replace(/[“”]/g, '"');
      if (label === 'search results for "' + wanted + '"' || label === 'search results for ' + wanted)
        return {root, empty:false};
      if (noResults.test(label)) {
        const text = clean(h.parentElement?.innerText).replace(/[“”"]/g,'');
        if (text.endsWith('for ' + wanted) || label.replace(/["“”]/g, '').endsWith('for ' + wanted) || clean(h.nextElementSibling?.textContent) === wanted)
          return {root, empty:true};
      }
    }
    return null;
  }

  async function waitFor(fn, ms, description, check) {
    const end = Date.now() + ms;
    do {
      check();
      const value = fn();
      if (value) return value;
      await pause(150);
    } while (Date.now() < end);
    throw Error(description);
  }

  function samePage(address) {
    const u = new URL(address);
    if (u.origin !== origin) return false;
    if (albumUrl(address)) return albumUrl(location.href) === albumUrl(address);
    return u.pathname.replace(/\/$/, '') === path();
  }

  function tilesFor(title) {
    const controls = unlinkedAlbumControls(document).filter(el => hasTitle(displayTitles(el), title));
    return controls.filter(el => !controls.some(other => other !== el && el.contains(other)));
  }

  async function search(query, title, check) {
    const page = await waitFor(() => queryPage(query), 17000, 'The search results heading did not load.', check);
    if (page.empty) return {items: [], tiles: 0};
    const button = await waitFor(() => pill(document) ||
      (new URL(location.href).searchParams.get('type') === 'album' && searchLinks(document).length && true),
      8000, 'The Albums filter did not load.', check);
    if (button !== true && (albumFilterState(button) === false ||
        (albumFilterState(button) === null && new URL(location.href).searchParams.get('type') !== 'album'))) button.click();
    let signature, since;
    const ready = await waitFor(() => {
      const page = queryPage(query);
      if (!page) return;
      if (page.empty) return {empty: true};
      const btn = pill(document), selected = btn && albumFilterState(btn);
      const filtered = selected ?? (new URL(location.href).searchParams.get('type') === 'album');
      if (!filtered || all(page.root, '[aria-busy="true"],[role="progressbar"]').some(shown)) return;
      const els = [...searchLinks(document), ...unlinkedAlbumControls(document)];
      const value = JSON.stringify(els.map(el => [linkUrl(el), el.getAttribute('aria-label'), el.innerText]));
      if (signature !== value) { signature = value; since = Date.now(); }
      return els.length && Date.now() - since >= 600 && {first: els[0]};
    }, 13000, 'The filtered album results did not finish loading.', check);
    if (ready.empty) return {items: [], tiles: 0};

    const items = new Map();
    let tiles = 0;
    let scroller = ready.first.parentElement;
    while (scroller && !(scroller.clientHeight && scroller.scrollHeight > scroller.clientHeight + 2 &&
      /scroll|auto/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    scroller ||= document.scrollingElement;
    if (scroller) scroller.scrollTop = 0;
    await pause(150);
    for (let i = 0; i < 9; i++) {
      check();
      matchesOnPage(document, title, items);
      // Capture a currently rendered href-less tile before it scrolls out of view.
      tiles = tilesFor(title).length;
      if (tiles || !scroller || i === 8) break;
      const previous = scroller.scrollTop;
      scroller.scrollTop += Math.max(300, Math.floor(scroller.clientHeight * .85));
      if (scroller.scrollTop <= previous + 1) break;
      await pause(350);
    }
    return {items: [...items.values()], tiles};
  }

  async function detail(item, title, check) {
    const read = () => readAlbum(document, title, item.url);
    await waitFor(() => read().actualTitle, 15000, 'The album page did not show an album title.', check);
    let data = read();
    if (data.exact && !data.years.length) {
      try { data = await waitFor(() => { const d = read(); return d.years.length && d; }, 5000, 'Release year unavailable.', check); }
      catch { check(); data = read(); }
    }
    // A year printed on a matching card is useful when the full album header omits it.
    if (data.exact && !data.years.length && !/^(?:19|20)\d{2}$/.test(title)) data.years = item.years;
    return {...data, explicitSingle: item.explicitSingle || data.explicitSingle,
      soundtrack: /\boriginal\s+(?:(?:motion\s+picture|film|movie)\s+)?sound\s*track\b/i.test(data.actualTitle + ' ' + item.actualTitle), url: item.url};
  }

  return {albumUrl, titleKey, searchUrl, samePage, search, detail, tilesFor, waitFor};
})();

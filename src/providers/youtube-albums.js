'use strict';

// Contract consumed by the same checkpointed collector as Amazon Music.
const youtubeAlbums = (() => {
  const provider = CueProviders.get('music.youtube.com');
  const actions = CueProviderActions.get('youtube');
  const { waitFor, SearchReadError, queryMatch, titleEquivalent } = albumPage;
  const route = (s) => provider.route(s, location.href);
  const albumUrl = (s) => (route(s)?.type === 'albums' ? route(s).url : '');
  function samePage(address) {
    return albumUrl(address)
      ? albumUrl(location.href) === albumUrl(address)
      : CueAlbumRunner.sameRoute(location.href, address);
  }
  function searchQueries(query) {
    if (/^https?:/i.test(query)) {
      if (!albumUrl(query)) throw Error('Use a YouTube Music album URL or an album title.');
      return [query];
    }
    const row = CueBatch.parse(query);
    return [...new Set([...albumPage.searchQueries(query), ...CueBatch.searches(row)])];
  }
  const searchUrl = (q) => albumUrl(q) || provider.searchUrl(q);
  const clean = (s) =>
    String(s || '')
      .replace(/\s+/gu, ' ')
      .trim();
  const yearNumbers = (s) => [...new Set([...s.matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => Number(m[0])))];
  const creditKey = (s) =>
    clean(s)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  function match(query, title, credits, years, originals) {
    const row = CueBatch.parse(query);
    // Preserve quoted commas, and check the full entered credit on structured input.
    if (titleEquivalent(row.title, title)) {
      const artist = creditKey(row.artist);
      if (artist && !(' ' + creditKey(credits) + ' ').includes(' ' + artist + ' ')) {
        return { partial: true, matchReason: 'Artist credit not verified' };
      }
      if (!row.year) return { exact: true };
      return (
        queryMatch(row.title + ', ' + row.year, title, credits, years, originals) || {
          partial: true,
          matchReason: 'Release year differs',
        }
      );
    }
    // Free-form queries can place artist/year before or after the title.
    return queryMatch(query, title, credits, years, originals);
  }
  async function search(q, row, check) {
    if (albumUrl(q)) return { items: [{ url: albumUrl(q), direct: true }], tiles: 0, observedCount: 1 };
    const guard = () => {
      check();
      if (!samePage(searchUrl(q))) throw new SearchReadError('YouTube Music left the requested search.');
    };
    await actions.waitForResults(document, 'album', guard);
    if (await actions.filterAlbums(document)) await actions.waitForResults(document, 'album', guard, true);
    guard();
    const result = await CuePageExport.scan({
      doc: document,
      deep: true,
      maxSteps: 40,
      waitMs: 240,
      stablePasses: 3,
      signal: {
        get aborted() {
          guard();
          return false;
        },
      },
    });
    guard();
    if (result.changed) throw new SearchReadError('Results changed during the scan.');
    const albums = result.rows.filter((r) => r.type === 'album'),
      items = [];
    for (const r of albums) {
      if (/^single$/i.test(r.releaseType)) continue;
      const years = r.year ? [Number(r.year)] : [];
      const candidate = match(row.query, r.title, r.artists, years, []);
      if (!candidate) continue;
      items.push({ url: r.albumUrl, actualTitle: r.title, metadata: r.artists, years });
    }
    return {
      items,
      tiles: 0,
      observedCount: albums.length,
      observedTitles: albums.slice(0, 12).map((r) => r.title),
    };
  }
  async function detail(item, row, check) {
    const guard = () => {
      check();
      if (!samePage(item.url)) throw Error('The album changed while its details were loading.');
    };
    await waitFor(() => provider.sourceTitle(document), 10000, 'Missing YouTube Music album header.', guard);
    await new Promise((r) => setTimeout(r, 350));
    guard();
    const h = provider.header(document),
      actualTitle = provider.sourceTitle(document);
    if (!h || !actualTitle) throw Error('The album header disappeared.');
    const fields = [
      ...h.querySelectorAll(
        '.subtitle,#subtitle,.second-subtitle,.strapline,.strapline-text,.metadata-line,.year,time,[itemprop="datePublished"]'
      ),
    ]
      .filter(provider.visible)
      .map((e) => clean(e.getAttribute('datetime') || e.textContent))
      .filter(Boolean);
    const parts = fields.flatMap((f) => f.split(/\s*[•·]\s*/));
    const originals = parts.filter((p) => /^(?:original(?:ly)?|first)\s+release/i.test(p));
    const originalYears = yearNumbers(originals.join(' '));
    const dates = parts.filter((p) =>
      /^(?:(?:released?|year)\s*[:\-]?\s*)?(?:(?:19|20)\d\d(?:-\d\d-\d\d)?|[A-Za-z]{3,9}\.? \d{1,2},? (?:19|20)\d\d)$/i.test(
        p
      )
    );
    let years = yearNumbers(dates.join(' '));
    const explicitSingle = parts.some((p) => /^single$/i.test(p));
    const sameTitle = titleEquivalent(item.actualTitle || '', actualTitle);
    if (!years.length && sameTitle) years = item.years || [];
    const linked = [...h.querySelectorAll('a[href]')]
      .filter((e) => route(e.getAttribute('href'))?.type === 'artists')
      .map((e) => clean(e.textContent))
      .filter(Boolean);
    const credits =
      linked.join(' ') ||
      parts
        .filter(
          (p) => !dates.includes(p) && !originals.includes(p) && !/^((?:album|single|ep)$|\d+\s)/i.test(p)
        )
        .join(' ') ||
      (sameTitle ? item.metadata : '');
    const decision = item.direct
      ? { exact: true, matchReason: 'Supplied album page opened' }
      : match(row.query, actualTitle, credits, years, originalYears);
    return { url: item.url, actualTitle, years, originalYears, explicitSingle, ...decision };
  }
  return { albumUrl, searchUrl, searchQueries, samePage, search, detail, SearchReadError, waitFor };
})();

'use strict';

const youtubePlaylistService = {
  name: 'YouTube Music',
  verifierPrefix: 'youtubeMusicVerifier-',
  run: youtubeImport.run,
  validDestination: (url) =>
    CueProviders.get('music.youtube.com').route(url.href, location.href)?.type === 'playlists',
  setup(root) {
    const $ = (id) => root.querySelector('#' + id);
    $('playlist-name').placeholder = 'Name on YouTube Music';
    $('import').textContent = 'Check playlist';
    $('playlist-format').textContent =
      'Paste songs with optional artist and year, a spreadsheet, a Markdown table or playlist JSON.';
    $('public-note').textContent =
      'Keep both tabs open and the search tab active. Follow any highlighted prompts there. New playlists default to Public. Existing visibility changes only if checked below.';
    const settings = document.createElement('div');
    settings.className = 'playlist-options';
    settings.innerHTML = `
      <label for="yt-privacy">Visibility</label>
      <select id="yt-privacy">
        <option value="private">Private</option>
        <option value="unlisted">Unlisted</option>
        <option value="public" selected>Public</option>
      </select>
      <label class="check-option"><input type="checkbox" id="yt-update"> Apply visibility to an existing playlist</label>
      <details style="width:100%"><summary class="hint" style="cursor:pointer">Description for a new playlist</summary>
        <textarea id="yt-desc" maxlength="5000" aria-label="New playlist description"></textarea>
      </details>`;
    $('public-note').after(settings);
    const privacy = $('yt-privacy'),
      update = $('yt-update'),
      description = $('yt-desc');
    const refresh = () => {
      $('import').textContent = 'Check playlist';
    };
    privacy.onchange = update.onchange = refresh;
    return {
      read: () => ({ privacy: privacy.value, updatePrivacy: update.checked, description: description.value }),
      lock: (busy) => {
        privacy.disabled = update.disabled = description.disabled = busy;
      },
    };
  },
  prompt(input, settings) {
    const action = settings.updatePrivacy
      ? 'Apply ' + settings.privacy + ' visibility to new and existing playlists.'
      : 'Create as ' +
        settings.privacy +
        ' if missing. Existing visibility will stay unchanged, including on public playlists.';
    const note =
      settings.privacy === 'public'
        ? ' Anyone can find and view public playlists.'
        : settings.privacy === 'unlisted'
          ? ' Anyone with the link can view an unlisted playlist.'
          : '';
    return (
      'Import ' +
      input.songs.length +
      ' song(s) into “' +
      input.albumName +
      '” on YouTube Music?\n\n' +
      action +
      note +
      '\n\nA second tab will search and save songs, then verify playlist membership. Already added songs remain if you stop.'
    );
  },
  json(source) {
    if (!source.json && !/^\[\s*(?:"|\])/.test(source.body)) return null;
    let data;
    try {
      data = JSON.parse(source.body);
    } catch {
      return null;
    }
    const array = Array.isArray(data),
      named = !array && typeof data?.albumName === 'string' && Boolean(data.albumName.trim());
    return {
      named,
      parse(name) {
        const entries = array ? data : data?.songs;
        if (!Array.isArray(entries) || !entries.length)
          throw Error('Use a nonempty song array or a playlist object containing songs.');
        const songs = entries.map((s) => {
          if (typeof s === 'string') {
            const r = CueBatch.parse(s);
            return { songName: r.title, artistName: r.artist, year: r.year };
          }
          return {
            ...s,
            songName: s?.songName ?? s?.title,
            artistName: s?.artistName ?? s?.artist ?? s?.artists?.join?.(', '),
            year: s?.year,
          };
        });
        const spans = musicArraySpans(source.body, array ? undefined : 'songs').map((pair) =>
          pair.map((i) => i + source.start)
        );
        if (
          !songs.some((song, i) => {
            try {
              playlistInput.songFields(song, i);
              return true;
            } catch {
              return false;
            }
          })
        )
          throw Error('Enter at least one valid song with a title.');
        return { input: { albumName: (named ? data.albumName : name).trim(), songs }, spans };
      },
    };
  },
};

// Default to the shared Amazon-style panels. Retain the manual native tools
// as an explicit mode for alternate recordings and unsupported player layouts.
function mountYouTubeTool(root, kind, context) {
  const albums = kind === 'album',
    pref = 'youtube.manual.' + kind;
  const main = albums
    ? mountAlbumCollector(root, { localStorage: cuePrefs, sessionStorage: cueSession, page: youtubeAlbums })
    : mountPlaylistCreator(root, { service: youtubePlaylistService });
  const bar = document.createElement('div'),
    toggle = document.createElement('button'),
    holder = document.createElement('div');
  bar.className = 'actions';
  bar.style.gridColumn = '1 / -1';
  toggle.id = 'guided-' + kind;
  toggle.className = 'utility';
  const heading = root.querySelector('.field-heading');
  root.prepend(bar, holder);
  let manual,
    showing = false;
  function switchMode(show) {
    if (main.isActive() || manual?.isActive?.()) return;
    showing = show;
    if (show && !manual)
      manual = CueBatchView.mount(
        holder,
        CueProviders.get('music.youtube.com'),
        {
          ...CueProviderActions.get('youtube'),
          createPlaylist: youtubeLibrary.standalone,
          defaultPrivacy: 'public',
        },
        { kind, ...context }
      );
    bar.hidden = holder.hidden = !show;
    (show ? bar : heading).append(toggle);
    root.toggleAttribute('data-manual', show);
    toggle.textContent = show ? 'Back to automatic ' + (albums ? 'collection' : 'import') : 'Guided mode';
    toggle.title = show
      ? toggle.textContent
      : albums
        ? 'Guided album search'
        : 'Guided song search and playlist creation';
    if (show) cueSession.setItem(pref, 'yes');
    else cueSession.removeItem(pref);
    requestAnimationFrame(() => manual?.refreshLayout?.());
  }
  switchMode(cueSession.getItem(pref) === 'yes' && !cueSession.getItem('amazonMusic.tools.albumRun'));
  toggle.onclick = () => switchMode(!showing);
  return {
    isActive: () => main.isActive() || Boolean(manual?.isActive?.()),
    onOpen: () => main.onOpen?.(),
    onHide: () => manual?.onHide?.(),
    onDeselect: () => manual?.onDeselect?.(),
    contextChanged: () => manual?.contextChanged?.(),
    refreshLayout() {
      toggle.disabled = main.isActive() || Boolean(manual?.isActive?.());
      if (showing) manual.refreshLayout?.();
    },
  };
}

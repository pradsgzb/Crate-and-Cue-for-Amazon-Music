# Crate & Cue — Album Finder & Playlist Builder

**Version 1.2.4 · Amazon Music and YouTube Music**

Collect album links, import songs into a playlist and export music metadata from the desktop web player. Amazon Music and YouTube Music now share the same four tabs, input controls, progress displays and recovery tools. The extension uses the signed-in player's controls. It does not download audio.

## Install or upgrade

1. Copy any important results, logs and queues before reloading. Keep a backup of the existing extension folder. Uninstalling can remove saved history. Reloading clears Chrome session data.
2. For the **1.2.3 → 1.2.4 patch**, extract the changed files into your existing extension root, beside `manifest.json`. Keep folder paths and overwrite matching files. The patch relies on the unchanged files from 1.2.3. The runtime bundles are included, so no build is required.
3. For an existing unpacked installation, replace its files in the same folder and click **Reload** on its card in `chrome://extensions/`. For a new installation, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Disable other copies.
4. Verify version **1.2.4**. Refresh all open music tabs. Open [YouTube Music](https://music.youtube.com/) in English and click the toolbar icon or press **Alt+Shift+M**.
5. Look for **Album URLs**, **Playlist creator**, **Link queue** and **Page Export**. A playlist page opens Page Export initially. Select Playlist creator to import songs.

New YouTube Music playlists default to **Public**. Select **Private** if you want a private test playlist. Native UI changes, alternate languages and account-specific layouts can affect recognition. No new Chrome permissions, publisher API keys or OAuth setup are required.

## Album URLs

Paste one search per line and choose **Start new list**. The collector automatically opens searches and checks album detail pages in the current tab. It can return several URLs for one search.

```text
Abbey Road, The Beatles, 1969
The Beatles (The White Album), 1968
Aashiqui, 1990
"Hello, Goodbye", The Beatles, 1967
```

Grouped lists such as `Doctor (1941), Basant (1942)` and JSON arrays of objects with `Album Name`, optional `Artist` or `Album Artist`, and `Year` also work. YouTube Music album links can be supplied directly. The automatic reader checks the album page. Guided mode can retain a supplied link even when the page metadata is missing.

- Searches try the original query and bounded alternatives. The original title, credit and year still govern the decision. Explicit singles are excluded. Recognized soundtrack, deluxe, remastered and anniversary editions can match. An explicitly listed original release year can establish a reissue's year.
- **Pause** and **Resume** preserve the active row. Keep the tab open while the collector navigates. Pause before using that tab for unrelated browsing.
- **Matched album URLs** supports labeled output and unique URLs only. **Detailed log** shows attempted searches, editions, URLs and decisions.
- **View saved results** reopens the last saved list on this service. **Skip previously processed albums** reuses completed outcomes, including previous failures. Disable it for fresh lookups.
- **Failed albums** separates errors, missing matches and items needing review. **Retry listed** rechecks just the selected outcomes after a run finishes.
- **Guided mode** on YouTube Music keeps the older manual searches, scans, URL copying and JSON reports available. The automatic collector and guided queue keep separate drafts.

## Playlist creator

1. Sign into the intended account. For an existing destination, opening that playlist first is the clearest way to identify it. Choose **Playlist creator**.
2. Enter the destination in **Album / playlist name**, or select **First row contains the playlist name**. Paste songs and expand **Preview** to check the destination, count and credits. For the example below, select the first-row option.

```text
Sunday Kitchen Radio
Lovely Day, Bill Withers, 1977
Dancing Queen, ABBA
Shape of You, 2017
Happy
"Signed, Sealed, Delivered (I'm Yours)", Stevie Wonder
```

3. Choose the visibility and confirm the import. Keep both the original tab and the verification tab open. The confirmation includes the name and the visibility to use if the playlist is missing.
4. Watch the highlighted input and **Import log**. **Stop import** prevents further actions. Earlier changes remain in the account.
5. Open the destination with **Open playlist**. At the end of the log, inspect **Failed or unverified songs**. The editor underlines these entries. **Edit text** lets you correct them. **Prepare retry** loads just those entries and keeps the playlist name. Check the preview before importing again. **View last import log** recovers a report in the same tab.

### How YouTube Music creates a playlist

When the destination is missing, the helper tab opens [Library → Playlists](https://music.youtube.com/library/playlists). It clicks the **+ New playlist** tile, enters the playlist name as the **Title**, fills the optional description, selects **Public** or your chosen visibility and clicks **Create** once.

When YouTube Music opens the new playlist automatically, the helper stays on that page. It waits for the title, checks the playlist ID and compares the displayed visibility with your choice. Import starts from that page.

If YouTube Music stays in the Library, the helper selects **Playlists** unless it is already active and opens the matching title from the contents grid. It may refresh a stale grid once. It never submits **Create** a second time automatically. If the playlist remains missing or ambiguous, check the Library before retrying. **Guided mode → Create playlist** uses the same flow and leaves the new playlist open without adding songs.

### Visibility

| Service | New playlist | Existing playlist |
| --- | --- | --- |
| Amazon Music | Public after confirmation | The existing public importer can make the named playlist public. |
| YouTube Music | Public by default, with Unlisted and Private options | Retains its visibility unless **Apply visibility to an existing playlist** is selected. |

To make an existing YouTube Music playlist public, choose **Public**, select **Apply visibility to an existing playlist** and review the confirmation. This can expose all existing songs. Visibility edits require a recognized Edit playlist form. Check the native playlist when the log reports that its visibility is unavailable.

### Matching and verification on YouTube Music

- The importer reads the open playlist, visible sidebar or playlist library. It checks the destination title and URL. If the chooser supplies playlist IDs, the intended ID must match. When the chooser shows **Recent** and **All playlists**, it uses **All playlists**. With no ID, a single exact visible title is required. The changing track count is separate from the name. Rename duplicate playlists if the chooser cannot distinguish them.
- The importer reads the saved tracks before saving and excludes Suggestions. If the displayed track count disagrees with the saved rows, the import stops. It skips duplicate input, known recordings and already-selected choices. It never chooses **Add again** in a duplicate prompt.
- Keep the helper tab active. The importer types each text query into the YouTube Music search box, presses Enter and tries **Initiate search** if needed. YouTube Music can change the address as it displays results. The importer never navigates directly to a song search URL. Supplied recording links still open directly.
- If YouTube Music ignores an action, follow the highlighted prompt in the helper tab. Press Enter in the search box or click the highlighted **Action menu** once, then let the importer continue. If the box cannot submit, the import stops. Stale results are skipped.
- The importer checks loaded results first. If needed, it tries the **Songs** filter and up to five incremental scrolls, checking after each. The log reports where it found the match. Playlist membership checks still scan the whole saved list when required.
- The importer uses **Save to playlist** or the matching recording’s **Action menu**. It can retry the menu on that row, open its context menu, or look for the same recording ID in **Songs**. When available, the IDs from **Start mix** and **View song credits** must agree with the selected song.
- Matching requires all supplied artist names. Multiple singers can be listed in a different order. Exact titles take priority. A unique longer title with a matching artist can also match across word spacing, Shri/Shree spelling, or a trailing official audio or quoted soundtrack label. Remix, live and cover labels remain significant. Ambiguous variants go to review.
- The first matching song wins when no year is supplied. A dated search prefers the requested year and excludes conflicting dates. A single matching undated recording may be used on a year-qualified search, with **year unlisted** in the log. Tied undated candidates remain unresolved.
- Search, native saving and verification take place in a second tab. A submitted song counts as verified only after its recording ID appears on a fresh read of the destination. The importer can repeat a read to allow the page to update. A missing confirmation never triggers a second automatic save. Check the playlist before approving a retry.
- If a song has no usable Save menu or the chooser never opens, the importer logs the problem, keeps the entry in **Prepare retry** and continues. This applies only before a destination button is clicked. The plugin never repeats a playlist submission automatically.
- If the destination is ambiguous, the recording changes, or the initial playlist scan appears incomplete, the importer stops and records the problem. If interrupted, review the account, reopen the intended playlist and run the input again. Each run checks existing membership.
- **Guided mode** offers individual recording selection and standalone playlist creation. Select the recording, complete the native save, restore the panel and choose **Confirm saved & next**. Manual confirmation is recorded separately. The guided and automatic queues are independent.

### Input formats

Use **One song per row** with commas, tabs, semicolons or pipes. Quote fields containing their separator. **Comma-separated titles** treats each field as a song. Spreadsheet and Markdown tables can use Song, Artist and Year headings. Both services support this JSON format.

```json
{
  "albumName": "Sunday Kitchen Radio",
  "songs": [
    {"songName": "Lovely Day", "artistName": "Bill Withers", "year": 1977},
    {"songName": "Dancing Queen", "artistName": "ABBA"}
  ]
}
```

YouTube Music also accepts unnamed song arrays with the destination entered separately, and full YouTube Music watch links. Opening a watch link can start playback. Saving requires a visible row or player control that identifies the same recording. Use the Link queue if the player omits it.

## Other tools and data

**Link queue** keeps a local list of canonical links. **Page Export** scans loaded or scroll-accessible records and exports CSV, JSON, TXT or HTML. Choose songs, displayed albums or referenced albums, then review the columns. Missing metadata stays blank. Search filters may require separate scans. Spotify, Apple Music and JioSaavn retain their guided tools. See `README.txt` for the original Amazon-specific behavior and additional input examples.

Use the header to float, dock, resize or minimize the panel. The appearance menu includes system, light, dark and high-contrast themes. Drag the pane grips to rearrange cards. Larger widths support two columns.

Chrome stores album jobs, history and preferences locally by site. Playlist drafts, logs, pending confirmations and guided queues are scoped to a tab and service. Closing the tab, restarting Chrome or reloading the extension can clear session records. **Data & help → Clear local data** removes saved site data and this tab's session entries. Account playlists and downloaded files are separate. Search terms and requested playlist changes go to the player. No extra credentials are collected.

## Development and validation

`app.js` selects the tools for each provider. Amazon and YouTube share `collector.js`, the album and playlist views, and the worker's per-origin locks. The Amazon playlist importer remains in `features/playlists/importer.js`. YouTube readers and actions are under `src/providers/youtube*.js`, with UI options in `src/ui/youtube-tools.js`. Edit source and regenerate the committed runtime bundles using Node.js 20 or newer.

```sh
node build-release.cjs
node --test tests/*.test.cjs
python tests/native-workspace-smoke.py
python tests/youtube-workflows-smoke.py
python tests/youtube-chooser-smoke.py
python tests/youtube-create-smoke.py
python tests/youtube-library-smoke.py
python tests/youtube-search-smoke.py
python tests/browser-smoke.py
python tests/album-editions-smoke.py
python tests/album-edition-fallback-smoke.py
python scripts/package.py --output dist/Crate-and-Cue-1.2.4-Extension.zip
```

The Python browser tests need Playwright. Set `CHROMIUM_PATH` to the Chromium executable for all suites. The tests use manifest-ordered code, synthetic pages, intercepted navigation and simulated Chrome storage. They exercise real document changes and popup tabs without sending account requests. The chooser test runs with fictional examples. To replay local HTML, pass the chooser fragment and then a one-track playlist fragment with suggestions as the two file arguments. Native menu handlers and playlist persistence are simulated. The Library test optionally accepts local drawer, section header and contents fragments in that order. The search test can also read a local import log followed by Home, Library, playlist and chooser HTML captures. This optional replay uses lxml and simulates search results and saves. For a retry simulation, supply the original all-unverified input log, set `CUE_REPLAY_LOG` to the subsequent import log and use `CUE_SEARCH_CASES=retry`. This seeds verified memberships and simulates blocked menus and mismatched artists. Account captures stay outside the archive. No live signed-in account or Chrome Web Store deployment was tested for this release.

See `ARCHITECTURE.md` for development boundaries, optional publisher integrations and the guided-only packaging profile. Review store disclosures separately before distributing an automated build.

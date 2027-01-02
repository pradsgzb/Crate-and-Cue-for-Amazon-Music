# Crate & Cue — Album Finder & Playlist Builder

**Version 2.0.6 · Playlist Studio**

Build a playlist from text or a spreadsheet, compare it with a saved playlist, or copy tracks across services. The extension checks what is already saved before it searches for anything.

## Install or upgrade

1. Copy any important results, logs and queues before reloading. Keep a backup of the existing extension folder. Uninstalling can remove saved history. Reloading clears Chrome session data.
2. Extract the **2.0.5 → 2.0.6** changes ZIP into your existing 2.0.5 folder containing `manifest.json`. Preserve the folders and replace matching files. Apply earlier changes in order if you have an older version.
3. For an existing unpacked installation, replace its files in the same folder and click **Reload** on its card in `chrome://extensions/`. For a new installation, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Disable other copies.
4. Verify version **2.0.6**. This update adds no permissions. Refresh every open player tab. Open the extension on the English desktop web player with **Alt+Shift+M**.
5. Choose **Playlist creator** or **Studio**. On a playlist page, **Page Export** may open first.

Playlist creator defaults to **Public** for new Amazon Music and YouTube Music playlists. Anyone can see a public playlist. Studio defaults to **Private** unless you change its settings. Select **Private** if you want a private test playlist. Native UI changes, alternate languages and account-specific layouts can affect recognition. The native workflows use the signed-in web player without separate API keys or OAuth setup.

## Playlist Studio

Use **Playlist creator → Check playlist** for one list. Choose **Studio** for batches, spreadsheets, comparisons, cross-service copies and diagnostics. A read-only comparison checks the destination before any song search, playlist creation, visibility change or save.

| Workflow | What happens |
| --- | --- |
| Add missing tracks | Read each destination. Review existing, missing, duplicate and uncertain tracks. Choose **Find recordings** for a separate lookup pass, or **Approve & save** to search and add selected rows. |
| Compare only | Read the destination without searching or changing it. Export the result as CSV, JSON or Excel. |
| Compare local lists | Load a desired list, then paste or upload a destination list. There are no player lookups. This compares only the supplied inventories. |
| Create new copies | Require a fresh name. An existing name blocks creation. |
| Transfer playlists | Freeze a source snapshot. Choose groups and a target player. The extension opens a separate tab with an editable draft. It leaves the source unchanged. |

### Copy between services

1. Open a saved playlist on Amazon Music or YouTube Music. Select **Studio → Read open playlist** and wait for the track count. If the list contains suggestions, check that they are absent from the snapshot.
2. Select **Transfer playlists**, choose the destination and click **Open transfer in new tab**. Each transfer copies recording information. Music files, account access, likes, comments, followers and artwork stay with the source.
3. In the target tab, verify the account, playlist name and market under **Destination & tracks**. Choose a new name to create a copy. Paste a target playlist URL to bind a specific existing destination. An explicit link must match its title. The target service can have a different catalog or edition.
4. Select **Check destinations**. Review every group. Missing means absent from the readable list. Availability in the target catalog still requires a search. Review rows stay unselected. An artist-free title requires an explicit choice and a unique exact title before saving.
5. Use **Find recordings** to preview possible matches. Open **Match evidence** to review available metadata and alternatives. Use **Approve & save** to apply the checked tracks, then review verified results. Repeat the transfer from the same source tab for a second destination.
6. **Export original destinations** saves a local metadata backup for nonempty inventories read during comparison. It cannot undo changes to an account. Existing songs stay in place. The service controls final ordering and may put new songs at the top.

| Player | Source | Destination |
| --- | --- | --- |
| Amazon Music India and US | Saved playlist scan | Native creation and additions with review |
| YouTube Music | Saved shelf scan | Native creation and additions with review |
| Spotify, Apple Music and JioSaavn | Visible rows when identifiable, or a file | Guided queue and manual saves. Use **Create new copies → New list in Link queue** when there is no open destination. |
| Other web players | Click the toolbar icon for a read-only preview. Try custom row, title and artist selectors or import a file. | Use the JSON export and a supported player. Account actions on unknown sites are disabled. |

### Enter one or many lists

Paste text, choose several files or drag them to **Studio**. Set a playlist name for ungrouped text. Select **Add to batch**. For dash-separated pairs choose the title or artist order explicitly. Column names, a header skip option and the CSV, Excel and JSON templates are under **Format, columns & templates**. A saved column mapping applies to later files until reset.

```text
[Playlist: Morning]
"Rain, Again", Asha Vale, 2021
First Light, Asha Vale

[Playlist: Evening]
City Rain, Mira Rao
```

```json
[
  {"playlistName": "Morning", "songs": ["First Light", {"title": "City Rain", "artist": "Mira Rao"}]},
  {"name": "Evening", "tracks": [{"title": "City Rain", "artists": ["Mira Rao"]}]}
]
```

- Accepts TXT, Markdown tables, CSV, TSV, JSON, XLS and XLSX. Use plain values and text-formatted IDs. The local workbook parser rejects detected formulas. Files are limited to 8 MiB each. A playlist can have up to 10,000 rows. Split larger jobs into batches.
- Use one Excel sheet per playlist, a **Playlist** column, or the **Playlists** and **Tracks** template linked by **PlaylistKey**. Optional columns include Artist, Album, Year, Duration, Position, Language, ISRC, TrackURL and Version. Duration accepts seconds or a clock time. Set **Position** on every row to sort by it.
- JSON accepts the original `albumName` and `songs` format, a song array with a supplied name, and `{"schemaVersion":2,"playlists":[...]}`. Each playlist can include `key`, `description`, `mode` and `target` with `provider`, `market`, `playlistId` or `playlistUrl`, `ifMissing` set to `stop` or `create`, and `newVisibility`. Use `amazon` with `in` or `com`, or `youtube`. Use one destination service and market per native run. Transfer selected groups separately for other services.
- A version 2 `transfers` array can reference a previously loaded source through `source.fileKey` or an already captured `source.playlistUrl`. A **Transfers** sheet accepts TransferKey, SourceProvider, SourcePlaylistURL, SourceFileKey, TargetProvider, TargetMarket, TargetPlaylistURL, TargetName, Mode and NewVisibility. Capture or load the referenced source first. The tool does not open arbitrary spreadsheet paths.
- Edit tracks under **Destination & tracks**. **Edit** opens the full group as JSON, including rows beyond the first 80. **Move up** changes batch order. **Merge groups** requires confirmation. Each destination skips repeated requests independently. Join groups with the same name or give them distinct names.
- New Studio playlists default to **Private**. Use **Defaults & saved batches** to retain site-specific settings and named batches on this device. **Restore draft** restores the current tab's last batch. After restoring, always check destinations again.

### Matching, controls and diagnostics

Matching uses recording IDs within a service and market, ISRC where supplied, normalized Unicode titles, full artist names, edition, duration, album and year. Scores give title 50, artist 30, version 8, duration 5, album 4 and year 3 points, normalized for supplied fields. Balanced mode normally requires 94 points out of 100, at least 90% evidence coverage, a lead of 8 points and corroboration for approximate titles. Amazon Music can break close scores by display order and fall back to the first song as described below. Strict mode requires exact supplied evidence or a verified identifier. Missing requested years, competing recordings and conflicting versions can require manual review.

**Amazon Music destination checks.** In Balanced mode, a request with a title and artists can match a saved song across releases. Crate & Cue checks initials, longer or shorter artist names, common spelling variants, additional credits, soundtrack labels and longer titles supported by multiple artists. A strong match can include a majority of requested credits when the title agrees. Several qualifying releases can prove the song is present. Use Strict or supply a specific recording link with the title and artist in Studio when the release matters. Studio uses the same comparison for local destination files when opened on Amazon Music.

**Review** opens automatically when the remaining Amazon suggestions need your decision and nothing is missing. Expand **Match evidence** to compare the saved title, artists and ID. Choose **Count as present** beside the correct saved song to skip it for this comparison. Choose **All** or **Already present** and **Undo saved match** to reverse the decision. A new scan starts fresh. To look for another version in an editable plan, select **Search for the requested version instead** and approve the selection. This lookup skips the first-song fallback. **Select missing** leaves the review rows alone. With nothing selected, the extension sends no search or save. The creator’s **View → Import log** shows each unresolved request, the reason and up to three saved candidates.

**Pause** takes effect between tracks. **Stop** cancels further work. A save already sent can still complete. If a tab was closed or an attempt was interrupted, restore the batch or open a saved plan, check the destination and review unresolved saves. **Prepare unresolved** keeps unfinished rows for another check. Confirm the destination before retrying. For ordinary group errors, choose whether to continue independent groups. A login, lost tab or unexpected navigation can stop the run.

Turn on **View → Studio runs & logs** and open **Studio**. The **Diagnostic detail** selector provides Off, Error, Warn, Info, Debug and Trace. Use **Test page readers** to inspect selector counts, **Refresh** to view events and **Export diagnostics** to download the most recent 400 structured events without titles or account links. Diagnostic levels apply to the Studio event stream. Off also suppresses new detailed playlist logs. Creator logs, backups and result exports may contain titles, artists, IDs and playlist links. Inspect those files before sharing.

**Permissions and local files.** The new `scripting` permission works with the existing `activeTab` access when you invoke the generic reader. The manifest adds no new host origins. Workbook data is processed by the packaged SheetJS Community Edition 0.20.3 distribution from `@e965/xlsx`. License details are in `vendor/LICENSE`. Draft handoffs are scoped to the destination tab and origin and expire after 30 minutes if unopened. The selected player receives search terms and approved account actions. No external matching service is required.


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
- **Matched album URLs** supports labeled output and unique URLs only. Enable **View → Album search log** for attempted searches, editions, URLs and decisions.
- **View saved results** reopens the last saved list on this service. **Skip previously processed albums** reuses completed outcomes, including previous failures. Disable it for fresh lookups.
- **Failed albums** separates errors, missing matches and items needing review. **Retry listed** rechecks just the selected outcomes after a run finishes.
- **Guided mode** on YouTube Music keeps the older manual searches, scans, URL copying and JSON reports available. The automatic collector and guided queue keep separate drafts.

## Playlist creator

1. Sign into the intended account. For an existing destination, opening that playlist first is the clearest way to identify it. Choose **Playlist creator**.
2. Enter the destination in **Playlist name**, or select **First row contains the playlist name**. Paste songs and expand **Preview** to check the destination, count and credits. For the example below, select the first-row option.

```text
Sunday Kitchen Radio
Lovely Day, Bill Withers, 1977
Dancing Queen, ABBA
Shape of You, 2017
Happy
"Signed, Sealed, Delivered (I'm Yours)", Stevie Wonder
```

3. Choose the visibility for a new playlist. Click **Check playlist** and allow the helper tab. It closes after reading. Review the results in the original tab. Approve selected tracks to start the search and save operation in a new helper. Keep both tabs open while it runs.
4. Watch the highlighted input and progress. For details, turn on **View → Import log**. **Stop import** prevents further actions. Earlier changes remain in the account.
5. Open the destination with **Open playlist**. At the end of the log, inspect **Failed or unverified songs**. The editor underlines these entries. **Edit text** lets you correct them. **Prepare retry** loads just those entries and keeps the playlist name. Check the preview before importing again. **View last import log** recovers a report in the same tab.

### Reviewing Amazon Music playlists

**Check playlist** displays how many entries the reader has seen. The reader counts repeated playlist entries separately and skips songs already matched. If the first pass falls short, it retries with smaller scroll steps. Keep both player tabs open.

- **Complete comparison** — Review the missing songs, then choose **Search & save**. No track search or save happens during the comparison.
- **Partial comparison** — The warning shows how many entries were readable. Try **Rescan playlist** or use **Check destinations** in Studio. Unmatched songs appear as **Unconfirmed** because they might already be present. To proceed, select individual rows or **Select unconfirmed**, review the duplicate warning and confirm. The extension rechecks the same playlist before acting. Existing matches and duplicate inputs stay excluded.
- **No readable rows** — If Amazon reports tracks but none can be read, saving remains blocked. Check the signed-in account, let the playlist finish loading and choose **Rescan playlist**. A confirmed empty playlist can proceed normally.

For troubleshooting, enable **View → Import log**. The `playlistScans` entry includes the displayed count, entries read, distinct recordings, scan attempts and coverage. The requested song count describes the input list and may differ from the playlist size.

### Creating an Amazon Music playlist

In **Playlist creator**, choose **New playlist visibility** before checking a playlist. If no matching destination exists, the review shows the proposed visibility. To change it, choose **Back to editing**. Confirm only after checking the name and visibility. Existing playlists retain their settings.

Once approved, Crate & Cue enters the name and checks Amazon’s Public switch. The word “Public” can stay visible in either position. The extension reads the actual switch setting or the slider position, toggles once if needed, and confirms that the name, visibility and enabled Save button are stable. It presses **Save** once, then looks for the playlist in the redirect, confirmation link or library before importing.

If the setting cannot be confirmed, creation stops before Save. An explanation appears in the open Amazon dialog and in the extension. **View → Import log** includes `visibilityChecks` for the requested and observed states, how the state was read and whether Save was enabled. If Save was sent but the destination still cannot be found, check the library and open the saved playlist before retrying.

### Amazon Music search

After approval, Crate & Cue expands the player’s search control if needed, activates the textbox and checks that the query stayed in the current field. It can return focus from its verification tab to the original search tab. Keep both tabs open. If the search stays idle, it retries once using Enter. The playlist picker uses a separate filter and selects the matching playlist by name.

**Amazon Music selection order** applies to approved searches in Playlist creator and Studio’s Balanced mode.

1. Compare the returned songs using recording IDs, normalized titles and artist credits. A guest in the title can match a featured artist on Amazon’s artist line. A clear match wins even if it appears lower in the list.
2. When several candidates qualify at the highest score, choose the first one in Amazon’s result order. For example, three releases of a song with the same title and artist can have different recording IDs.
3. If no candidate qualifies, choose the first song in the current **Songs** section. A song from **Top Results** can be used when there is no Songs section. This can add a different title, artist or version. Empty or stale results do not trigger a save. Explicit recording choices, same-market track IDs and ISRC requests keep their identity checks.
4. Check that the recording ID is absent from the destination, open the selected row’s menu and verify the submitted ID against the saved playlist.

The first-song option is checked by default for each comparison. Clear it on the review screen to send uncertain results to review. Studio’s **Strict** mode also disables the fallback. With the option off, **Review recordings** opens available alternatives in Studio. Compare **Match evidence**, select **Choose this recording**, then **Approve & save**. To preview the actual selections before saving, use **Studio → Find recordings**.

In **View → Import log**, `firstSongPicks` lists the requested text, actual title, artist, recording ID and verification status of each fallback. A first-place match on equal scores is logged separately as a match. A submission means the extension sent an add action. Only a recording found on the saved playlist counts toward `verifiedAfterSubmit`. Check the destination before retrying unverified submissions.

### How YouTube Music creates a playlist

When the destination is missing, the helper tab opens [Library → Playlists](https://music.youtube.com/library/playlists). It clicks the **+ New playlist** tile, enters the playlist name as the **Title**, fills the optional description, selects **Public** or your chosen visibility and clicks **Create** once.

When YouTube Music opens the new playlist automatically, the helper stays on that page. It waits for the title, checks the playlist ID and compares the displayed visibility with your choice. Import starts from that page.

If YouTube Music stays in the Library, the helper selects **Playlists** unless it is already active and opens the matching title from the contents grid. It may refresh a stale grid once. It never submits **Create** a second time automatically. If the playlist remains missing or ambiguous, check the Library before retrying. **Guided mode → Create playlist** uses the same flow and leaves the new playlist open without adding songs.

### Visibility

| Service | New playlist | Existing playlist |
| --- | --- | --- |
| Amazon Music | Public in Playlist creator, Private in Studio. Both support Public and Private. | Keeps existing visibility. |
| YouTube Music | Public in the original creator, Private in Studio by default. Unlisted is also available. | Preserved unless you explicitly apply a visibility change in Playlist creator. |

To make an existing YouTube Music playlist public, choose **Public**, select **Apply visibility to an existing playlist** and review the confirmation. This can expose all existing songs. Visibility edits require a recognized Edit playlist form. Check the native playlist when the log reports that its visibility is unavailable.

### Matching and verification on YouTube Music

- The importer reads the open playlist, visible sidebar or playlist library. It checks the destination title and URL. If the chooser supplies playlist IDs, the intended ID must match. When the chooser shows **Recent** and **All playlists**, it uses **All playlists**. With no ID, a single exact visible title is required. The changing track count is separate from the name. Rename duplicate playlists if the chooser cannot distinguish them.
- The importer reads the saved tracks before saving and excludes Suggestions. If the displayed track count disagrees with the saved rows, the import stops. It skips duplicate input, known recordings and already-selected choices. It never chooses **Add again** in a duplicate prompt.
- Keep the helper tab active. The importer types each text query into the YouTube Music search box, presses Enter and tries **Initiate search** if needed. YouTube Music can change the address as it displays results. The importer never navigates directly to a song search URL. Supplied recording links still open directly.
- If YouTube Music ignores an action, follow the highlighted prompt in the helper tab. Press Enter in the search box or click the highlighted **Action menu** once, then let the importer continue. If the box cannot submit, the import stops. Stale results are skipped.
- The importer checks loaded results first. If needed, it tries the **Songs** filter and up to five incremental scrolls, checking after each. The log reports where it found the match. Playlist membership checks still scan the whole saved list when required.
- The importer uses **Save to playlist** or the matching recording’s **Action menu**. It can retry the menu on that row, open its context menu, or look for the same recording ID in **Songs**. When available, the IDs from **Start mix** and **View song credits** must agree with the selected song.
- The matching engine compares normalized titles and complete credits, including multiple singers in a different order. It distinguishes live, cover and remix versions. Ambiguous results require review.
- Try **Studio → Find recordings** to review alternatives before saving. A requested year with no matching evidence needs review.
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

Open **View** in the title bar to show the import log, album search log, Studio runs and logs, playlist input tips or pane move controls. These start hidden. Choices are saved for each music site. Hiding a log keeps its contents and the current logging level. Progress, review and error messages remain available.

**View** also includes window position, theme, page space and reset controls. Turn on **Pane move controls** to rearrange cards by their grips. Wider layouts support two columns. Press Escape or click outside to close the menu.

Chrome stores album jobs, history and preferences locally by site. Playlist drafts, logs, pending confirmations and guided queues are scoped to a tab and service. Closing the tab, restarting Chrome or reloading the extension can clear session records. **Data & help → Clear local data** removes saved site data and this tab's session entries. Account playlists and downloaded files are separate. Search terms and requested playlist changes go to the player. No extra credentials are collected.

## Development and validation

`app.js` selects the tools for each provider. Amazon and YouTube share `collector.js`, the album and playlist views, and the worker's per-origin locks. The Amazon playlist importer remains in `features/playlists/importer.js`. YouTube readers and actions are under `src/providers/youtube*.js`, with UI options in `src/ui/youtube-tools.js`. Edit source and regenerate the committed runtime bundles using Node.js 20 or newer.

```sh
node build-release.cjs
node --test tests/*.test.cjs
python tests/native-workspace-smoke.py
python tests/view-menu-smoke.py
python tests/youtube-workflows-smoke.py
python tests/youtube-chooser-smoke.py
python tests/youtube-create-smoke.py
python tests/youtube-library-smoke.py
python tests/youtube-search-smoke.py
python tests/browser-smoke.py
python tests/album-editions-smoke.py
python tests/album-edition-fallback-smoke.py
python tests/studio-smoke.py
python tests/amazon-comparison-smoke.py
python tests/amazon-scan-smoke.py
python tests/amazon-create-smoke.py
python tests/amazon-matching-smoke.py
python tests/amazon-search-order-smoke.py
python tests/transfer-smoke.py
# Optional 51-song test on a simulated web player, using a POSIX shell
CUE_SEARCH_CASES=batch CUE_SYNTHETIC_ROWS=51 python tests/youtube-search-smoke.py
python scripts/package.py --output dist/Crate-and-Cue-2.0.6-Extension.zip
```

The Python browser tests need Playwright. The comparison test uses fictional songs by default. To replay a complete list with multiple ambiguous rows, extra saved tracks and no missing songs, set `CUE_COMPARISON_CSV` to a Page Export CSV and `CUE_COMPARISON_JSON` to the corresponding creator JSON. Keep both outside the extension folder. The Amazon creation test can replay a local dialog fragment using lxml and the CUE_AMAZON_MODAL environment variable. An optional local CUE_AMAZON_CREATE_INPUT JSON file supplies a name and songs for a simulated batch. The Amazon search order test uses fictional songs by default. To replay the Dj Waley Babu example, install lxml and set CUE_AMAZON_HTML to a saved copy of that search page. The test uses the captured Songs section with simulated menu actions, saves and verification. Set `CHROMIUM_PATH` to the Chromium executable for all suites. The tests use manifest-ordered code, synthetic pages, intercepted navigation and simulated Chrome storage. They exercise real document changes and popup tabs without sending account requests. The chooser test runs with fictional examples. To replay local HTML, pass the chooser fragment and then a one-track playlist fragment with suggestions as the two file arguments. Native menu handlers and playlist persistence are simulated. The Library test optionally accepts local drawer, section header and contents fragments in that order. The search test can also read a local import log followed by Home, Library, playlist and chooser HTML captures. This optional replay uses lxml and simulates search results and saves. For a retry simulation, supply the original all-unverified input log, set `CUE_REPLAY_LOG` to the subsequent import log and use `CUE_SEARCH_CASES=retry`. This seeds verified memberships and simulates blocked menus and mismatched artists. Account captures stay outside the archive. No live signed-in account or Chrome Web Store deployment was tested for this release.

See `ARCHITECTURE.md` for development boundaries, optional publisher integrations and the guided-only packaging profile. Review store disclosures separately before distributing an automated build.

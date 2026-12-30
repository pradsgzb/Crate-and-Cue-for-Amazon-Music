# Crate & Cue — Album Finder & Playlist Builder

**Version 1.1.1 — Native playlist creation and visibility controls**

Crate & Cue is a Chrome Manifest V3 extension for collecting album URLs, building playlists from text, and exporting music metadata. It uses the current web player rather than downloading audio. The full source distribution contains everything needed to load the extension unpacked. No installer, previous patch, package-manager install, or build command is needed.

## Clean installation (Chrome 120 or newer)

1. Export important queues and reports before removing an older installation. Back up your existing source separately. Uninstalling an extension can remove its stored preferences/history; Chrome reloads also clear its session storage.
2. Extract the **complete release ZIP into an empty directory**. `manifest.json`, `background.js`, `app.js`, `panel.js`, `features/`, and `icons/` must be in that directory, not one level higher.
3. Open `chrome://extensions/`, enable Developer mode, and disable or remove the previous Crate & Cue installation to prevent two panels running at once. Click **Load unpacked** and select the extracted directory containing `manifest.json`.
4. Verify that Chrome displays **version 1.1.1**. Refresh every previously open music-player tab. Open YouTube Music (`https://music.youtube.com/`), then click the extension toolbar icon or press `Alt+Shift+M`.
5. YouTube Music must show **Album URLs · Playlist builder · Link queue · Page Export**. Amazon Music must show **Album URLs · Playlist creator · Link queue · Page Export**. All four use the native shared workspace. If the old two-tab YouTube UI remains, check that the previous installation is disabled, the selected unpacked directory is correct, and the tab was refreshed.

For future updates, either replace the files in the same unpacked directory and reload the extension, or extract the complete release into a new empty directory and load it. Do not run old patch installers. Using the same installed extension ID/path helps preserve local history and appearance preferences; export important work before any upgrade. The source and generated runtime files are both included.

## Supported providers and features

| Capability | Amazon Music (IN/US) | YouTube Music | Spotify / Apple Music / JioSaavn |
| --- | --- | --- | --- |
| Shared native workspace, themes, docking, window controls | Yes | Yes | Yes |
| Automatic album URL collection | Existing collector | Native batch collector | Guided link queues |
| Album/title/artist/year verification and review | Existing collector | Yes, when metadata is available | Guided |
| Playlist input and queue | Existing importer | Native guided builder | Guided |
| Native save/create actions | Existing importer | Native creation with visibility selection; song destination and save confirmation guided | Provider UI manually |
| Page Export (CSV, JSON, TXT, HTML) | Yes | Yes | Not implemented |
| Link queue and local exports | Yes | Yes | Yes |

YouTube Music is not advertised as unattended, server-confirmed playlist automation. The supplied captures document search rows, Action menu, Save to playlist menu item, guide/sidebar and New playlist form, but not the final playlist chooser or server success response. Playlist creation is explicitly initiated in the extension; song saves are still user-confirmed. No login data, private API tokens or music files are captured. The optional publisher-only OAuth build remains separate; no OAuth configuration is required for this release.

## YouTube Music workflows

### Album URLs

Enter a title, artist and optional release year per line. Examples:

```text
Abbey Road, The Beatles, 1969
The Beatles (The White Album), 1968
Aashiqui, 1990
"Hello, Goodbye", The Beatles, 1967
```

Use **Start new list** to prepare the queue. **Run albums automatically** executes bounded searches, uses the native Albums filter when available, scans scroll-accessible result rows and stores verified album URLs. Each item can produce multiple distinct album URLs. Missing or conflicting release years are review candidates rather than assumed matches; explicit singles are excluded from automatic album matching. A supplied album URL is kept as a provided link if its metadata cannot be independently verified. Search alternatives are bounded. Unexpected navigation pauses rather than blindly continuing; resume the saved list and restart automatic collection or skip the current row. Switching tools or closing the workspace pauses automatic YouTube collection.

Manual controls: **Search current**, **Broaden search**, **Show albums**, **Read current results** (fast loaded-only scan), **Scan all loaded sections** (bounded scrolling), and **Skip / next**. Review collected links in the batch-progress section, copy matched URLs, or download a JSON report. Resume restores a per-tab, per-workflow Chrome session checkpoint across ordinary page navigation. Extension reload, uninstall, tab close or browser restart may clear it. Export first.

Album JSON arrays with `Album Name`, optional `Album Artist`/`Artist`, and `Year` are accepted. Quoted titles/credits can contain delimiters. Duplicate album queries are removed; distinct versions and years remain separate. Use an exact title and artist where possible.

### Playlist builder

1. Paste one song title, optional artist and optional year per line (or JSON). Click **Start new list**.
2. Click **Search current**. After the search results load, click **Read current results**. If needed, use **Broaden search** or **Scan all loaded sections**.
3. Choose the correct recording. **Save to playlist** opens the selected song's native direct Save button or its row-specific triple-dot Action menu, then the native Save to playlist item. When the requested release year is not verified, **Review & save** requires explicit approval instead of silently accepting the candidate.
4. The extension minimizes to make room for the native dialog. Select the intended destination in YouTube Music, verify that it was saved, then restore Crate & Cue with its restore button or toolbar icon. Click **Confirm saved & next**. This is a user-confirmed result, not a server-verified write. The next search is a separate action.
5. Expand **Create playlist**, enter the title and optional description, select Private (default), Unlisted or Public, and click **Create playlist**. Public and Unlisted require an explicit confirmation. The provider adapter opens New playlist, fills the native fields, selects and verifies the requested visibility, and clicks the native Create button once. It reports a new exact title appearing in the sidebar as UI evidence, not a server verification of privacy. If that evidence is missing, the submission is marked unverified and is never automatically retried. Review the library before attempting another creation. A visible duplicate title is rejected; this is not a complete library-wide duplicate check. If a required native control is missing, the operation stops before submission.

The song queue accepts JSON arrays of objects (`songName`, `artistName`, `year`) or an object containing `songs`. Header-based song CSV/TSV/Markdown tables use the existing common input parser. Song occurrences are preserved. Direct watch links can navigate to playback; if no supported row is rendered, use the native playback-page Save control manually. Do not treat a found track as a saved track. The final destination picker has not been independently validated and is not auto-clicked.

### Link queue

The original guided link queue remains available for collecting canonical links, exporting local CSV/HTML lists, and optional publisher-configured OAuth flows. It is independent of the new native album and playlist checkpoints.

## Page Export (Amazon Music and YouTube Music)

Open a playlist, album, search, or supported list page. **Page Export** is a native tab and is automatically selected on playlist detail pages. It does not depend on discovering the native panel through DOM inspection. Choose Auto, Songs, Displayed albums or Unique referenced albums. Scan currently loaded records or scroll-accessible content. Filter the preview, customize columns and download CSV, JSON, TXT or HTML. Missing metadata stays blank. Export does not download music. Search filters and See More sections may require separate scans. The CSV writer guards against spreadsheet formula injection; HTML output escapes metadata and limits music links to supported HTTPS origins.

## Amazon Music

The uploaded baseline's `collector.js`, `album-page.js`, album view, playlist importer, ownership and history code remain intact. Prior multi-edition, title/year, fallback and navigation retry fixes are retained. See `README.txt` for the original detailed Amazon workflow and restrictions. The Amazon importer may create or change public playlists; review native destination and visibility before starting.

## Appearance and window management

The shared header contains Float, Dock left, Dock right and Dock bottom buttons, plus Appearance & layout. Select one of 12 global system/light/dark/developer-inspired/high-contrast themes. The same shell applies across all providers. Floating windows have eight resize handles backed by the native geometry manager; resizing is saved in the site's layout preferences. Use the native title drag to move and snap, minimize to make room, and reset layout from the appearance popover. Reserve page space is best-effort: unsupported provider layouts remain overlay-only and show a warning. On small screens, the tab strip wraps and the export area remains scrollable, with a Columns shortcut and a persistent export footer when height permits.

## Architecture and development

The manifest loads local scripts in order: common shell and input/storage modules, generated provider and view modules, Amazon-only legacy actions, then `app.js`. **`app.js` is the composition root**. It passes feature descriptors and the active provider's adapter/action capabilities into `createMusicPanel()`; the panel directly mounts native tabs in its closed Shadow DOM. No discovery script or installer is used. `CueAppearance.attach()` receives the actual root; the native window manager owns geometry. The same exporter and batch controller are used wherever their provider capabilities are registered.

```text
manifest.json                  MV3 registration
app.js                         Provider detection and feature composition
panel.js                       Native closed-shadow workspace and lifecycle
core/                          Worker-validated storage and configuration
ui/                            Native layout, theme defaults, pane arrangement
providers/registry.js           Existing exact-origin URL and guide registry
src/core/registry.js            Normalized metadata-provider registry
src/core/export-engine.js       Shared scanning, normalization, exports
src/core/batch.js               Structured input, matching, session checkpoint
src/core/album-runner.js        Bounded read-only album state machine
src/providers/amazon.js         Amazon metadata adapter
src/providers/youtube.js        YouTube metadata adapter
src/providers/youtube-actions.js Native YouTube action adapter
src/ui/appearance.js           Global themes, dock toolbar, resize handles
src/ui/export-panel.js         Shared export presentation
src/ui/batch-panel.js          Shared native batch presentation
features/page-export/          Generated runtime bundles
features/albums/, collector.js  Existing Amazon album collector
features/playlists/             Existing Amazon playlist importer/input parser
features/guide/                 Existing guided queues
connected/                      Optional publisher-only account connection
build-release.cjs               Deterministic dependency-free source bundler
scripts/package.py              Allowlisted browser-store package utility
tests/                          Automated regressions
```

The Amazon write workflows remain legacy implementations rather than being completely rewritten behind the new action contract. This is an intentional compatibility boundary. The metadata adapter interface includes exact host matching, route normalization, page scope, snapshot extraction, playlist detection, optional warnings, and search routing for batch-capable providers. `snapshot()` emits `{element, record}` pairs with normalized song/album metadata. Register a provider in both the exact-origin URL registry and metadata registry, then add a tested action adapter and appropriate manifest matches. Shared UI does not need site-specific selectors. Add fixture tests for native operations and capability handling; never guess destination account actions or log secrets.

Edit `src/` for shared feature changes and regenerate the committed runtime files:

```bash
node build-release.cjs
node --test tests/*.test.cjs
python tests/native-workspace-smoke.py
```

For the full captured-HTML browser suite, supply the directory of original page captures (not included in the public source ZIP):

```bash
python tests/native-workspace-smoke.py /path/to/captures
python tests/browser-smoke.py /path/to/captures
python tests/album-editions-smoke.py
python tests/album-edition-fallback-smoke.py
```

The Python browser checks require Playwright and Chromium (set `CHROMIUM_PATH` where supported). Use `scripts/package.py` for a separate allowlisted runtime/store ZIP. See `ARCHITECTURE.md` for optional publisher builds and provider expansion. The full source ZIP is intentionally not a store-ready OAuth distribution; review provider terms and store disclosures before publishing.

## Validation and known limitations

- Tests exercise actual manifest-ordered script sources in Chromium with the native **closed** shadow root preserved. Chrome storage and navigation/account interactions are mocked; captured DOM is genuine. A live authenticated YouTube Music/Amazon Music account was not used.
- The system Chromium did not expose the extension service worker in a separate unpacked-load attempt. Actual Chrome installation on the user's machine remains the final verification step. The manifest and every referenced runtime file are statically checked.
- Playlist chooser selection and native server confirmation remain manual. English native menu/form labels were tested against the supplied captures; alternate localization or changed provider layouts may require adapter changes.
- Audio quality, release year, album references and song IDs may not be present in all provider layouts. Year verification is deliberately strict; a mismatched edition is not silently marked verified.
- The favorite Amazon playlist capture yielded 62 songs and one separately displayed album record with this baseline extractor; song-only mode exports the 62 tracks. The current captured searches yielded 12 Amazon songs, 10 Amazon albums, 8 YouTube song/video records and 3 YouTube album/single records.
- Retired patch-installer and discovery-shim tests were replaced with real native-workspace regression coverage. Older patch files are not required or shipped as runtime entry points.

## Privacy and data

All new batch/session data stays in Chrome storage, scoped by site and tab. Page Export reads the visible/mounted music DOM and does not send it to an external server. Native searches and playlist actions are requests to the music provider itself. Global appearance preferences are shared locally across sites. Data & help clears the selected site's existing storage; global theme preferences are independent. Exported files and native account playlists are separate. Support opens PayPal only on user request. No new Chrome permissions are introduced by 1.1.1.

## Remaining YouTube Music parity work

Full automated song importing requires captures of the open Save to playlist destination chooser (including its entries and selected state), the result after saving, the duplicate-song response if any, and a populated destination playlist page including its header and song rows. Existing playlist visibility changes also require the native edit form and confirmation. No unattended bulk writes or existing-playlist visibility changes are claimed in this release.

Creation regressions: `python tests/youtube-create-smoke.py` (synthetic form) or pass the local capture directory. The tests simulate native events and do not make real account writes.

# Crate & Cue — Amazon Music + YouTube Music

Crate & Cue is a local Chrome music-workspace extension for collecting album links, managing guided music lists and exporting metadata. The provider-adapter update consolidates the Page Export, appearance and workspace integration layers and adds YouTube Music native-action and batch tooling. The installed extension's existing Amazon collector, importer, link queue, launcher and other provider integrations are retained.

## Update your existing installation

1. Commit or back up your current extension directory and export important active runs.
2. Extract this archive **into the existing extension root** (the directory containing `manifest.json`), retaining subdirectories and overwriting matching files.
3. Open `chrome://extensions`, click **Reload** on the existing Crate & Cue card, and refresh Amazon Music or YouTube Music.
4. Open the extension using its existing toolbar action or shortcut.

No installer, manifest edits, new permissions or build step is required for the **previously installed Shared Themes & Docking / Titlebar release**, whose manifest already loads `features/page-export/appearance.js` on both music domains. Keep the same extension ID to retain local settings. The generated JavaScript is already in this archive. This is an extract-overwrite release update, **not a standalone installation**; the full original repository and manifest were not available in the build filesystem. If the previous appearance release was never installed on YouTube Music, this archive alone cannot register the entry point. Do not uninstall the existing extension or replace its manifest with a guessed one.

## Workflows

### Page Export — shared on Amazon Music and YouTube Music

Open a music page, then choose Page Export (playlist detail pages select it automatically when the recognized workspace opens). Choose Auto, Songs, Albums or Unique album links. Scan loaded entries or use deep scrolling. Filter the preview, choose columns and download CSV, JSON, TXT or HTML. CSV protects against spreadsheet formula injection. HTML escapes metadata and permits supported HTTPS music links. The export contains metadata and links only, not music/audio. Missing provider metadata remains blank. YouTube album and single releases are distinguished by the optional Release type field. Song/video watch links are classified as playable track records; playlist, artist/profile and podcast links are not treated as songs or albums. Deep scan is bounded and only collects scroll-accessible entries; open additional native search filters separately if necessary.

### YouTube Music — Batch tools

The new Batch tools tab uses the common provider-aware workspace. Select Album URL collection or Playlist import (guided), paste one title, optional artist and optional year per line, then Start new list to save the batch. For albums, Run albums automatically searches one item at a time and advances through bounded alternatives. A route mismatch pauses the run. Use Pause auto collection to stop. Resume saved list restores the per-tab checkpoint; Run albums automatically restarts an unfinished album run. The automatic loop resumes when the recognized workspace is mounted on the expected search page. If the extension is hidden after a document reload, reopen it. Direct album links are retained as supplied links, not independently verified title/year matches. Year-qualified queries remain strict; unverified years go to review. Explicit singles are excluded from album-title matching but remain exportable in Page Export.

For guided import, use Search current, Read current results, and choose the exact result. Save to playlist clicks that result's native action menu (or the direct Save button), then opens the native chooser. Choose the target playlist yourself and confirm the result before recording Confirm saved & next. Finding a match is not the same as saving a track. Search current opens the next item. Broaden search tries a finite sequence of alternate search strings. The complete batch can be exported as a JSON report, and matched links copied. Direct watch links may navigate to playback; a direct link without a supported visible result row cannot be saved by the new row adapter. Use native playback-page controls for that case. The supplied HTML did not contain the playlist chooser or server success feedback, so the extension deliberately does not select a target playlist or claim server verification.

Create playlist opens YouTube Music's native form, fills title and optional description, and attempts to select Private. The source capture defaults to Public. Verify the native privacy choice and submit Create yourself. If the privacy selector or form is not recognized, complete the form manually. Duplicate visible playlist names are rejected. No account writes are performed automatically by the new adapter.

### Amazon Music

The existing Amazon collector and playlist importer retain their installed behavior, including the previous multi-edition search, title/year validation, fallback and navigation retry fixes. Their files are not overwritten by this update. The shared export engine retains the Amazon DOM adapter. Refer to the existing `README.txt` and original repository documentation for detailed Amazon collector controls, checkpoint history and guided tools.

### Global appearance

All 12 previous theme choices, compact icon docking, reserve page space on recognized layouts, floating resize handles, keyboard controls and responsive export footer are retained. Docking is guarded: when a page root cannot be resized safely, a warning is displayed instead of claiming non-overlapping docking. Unknown extension layouts remain untouched.

## Architecture and extension points

The new source uses a provider registry, adapter/strategy boundary, shared workflow state, and presentation components. No separate provider-specific exporter UI is copied. The original native shell and Amazon-specific action handlers are legacy integration points, not fully refactored in this release because their source was unavailable. Other existing music providers retain their original behavior; Page Export adapters for Spotify, Apple Music and JioSaavn are not implemented here.

```
src/
  core/
    registry.js         Provider contract and lookup
    export-engine.js    Shared scanning, deduplication and serializers
    batch.js            Query parsing, matching and checkpoint storage
    album-runner.js     Read-only album batch state machine
  providers/
    amazon.js           Amazon DOM metadata adapter
    youtube.js          YouTube DOM metadata adapter
    youtube-actions.js  YouTube native menu/form actions
  ui/
    appearance.js       Shared themes, docking and resizing
    export-panel.js     Shared export workspace
    batch-panel.js      Shared batch workspace with injected actions
    integration.js      Guarded attachment to existing shell
features/page-export/  Generated runtime files loaded by installed manifest
build-release.cjs      Deterministic local bundler (development only)
tests/                 Offline browser and palette checks
```

Register a new provider with a stable `id`, `name`, `supports(host)`, `route(value,base)`, `scope(doc)`, `snapshot(doc,base)`, `isPlaylist(doc)`, `itemSelector` and `ignoreSelector`. Snapshot returns `{element, record}` pairs using normalized `type`, `title`, `artists`, IDs and URLs. Optional `sourceTitle` and `warnings` enrich the shared export. The batch workflow additionally needs `searchUrl(query)` and a registered action adapter implementing available operations (`openSave`, `preparePlaylist`, `filterAlbums`). Keep DOM selectors and native mutations in the provider adapter. Register only tested hostnames. Add a fixture test and update the manifest through the original repository when supporting a new service.

The existing `appearance.js` entry point includes a generated, guarded bundle so earlier installations can load the new provider registry, shared export and batch views on both providers without an installer. Standalone engine/panel/integration runtime files remain for backwards compatibility with the already-registered scripts. Edit files in `src/`, not the generated copies. To regenerate:

```sh
node build-release.cjs
```

No third-party runtime libraries or external services are introduced. Preferences/checkpoints are stored locally; the new batch uses a per-tab opaque session identifier and extension storage. Do not duplicate a tab with an active batch. Complete or pause the batch before starting other music tools. The extension never reads passwords, cookies or private API tokens. Private captured HTML is not included in this release.

## Validation

Tested using Chromium and real captured HTML with simulated native interactions, not authenticated live accounts. 23 browser checks passed (including 62 Amazon favorite songs + one displayed album, 12 Amazon search songs, 10 Amazon search albums, 8 YouTube playable records and 3 album/single records; native menu, private form preparation, integration and bounded fallback). The previous 37 appearance/window checks, 36 responsive checks and 11 palette contrast checks also passed. Browser fixtures simulate the original shell; the exact installed shell, full Chrome extension manifest/background integration, complete original repository tests, native playlist chooser, account writes and full multi-page automatic batch navigation were not verified. The captured YouTube search box itself is excluded from ordinary page exports; the captured main result section supplies the export rows.

To reproduce development checks (Python Playwright + Chromium installed):

```sh
node build-release.cjs
python tests/browser-smoke.py
python tests/browser-smoke.py /path/to/private/captures
python tests/shared-appearance-smoke.py
python tests/shared-appearance-responsive-smoke.py
node --test tests/shared-appearance-contrast.test.cjs
```

The browser-smoke capture option expects the original attachment filenames. Other tests use synthetic fixtures. Run on a disposable browser profile for authenticated smoke tests and verify target playlist and privacy before any account change.

## Release scope

This is a source-level refactor of the shared exporter and its new YouTube workflows, plus a backward-compatible integration with the installed native UI. It does not claim complete feature parity for automatic playlist account writes, nor a complete migration of legacy Amazon-specific functionality. A future full-repository refactor should move both Amazon and YouTube native import/collector actions behind the same contract, replace the guarded shell adapter with direct component composition, and add live end-to-end validation for each provider.

# Crate & Cue 2.0.1

## Native composition and boundaries

The View menu applies per-origin preferences through `cuePrefs`. The controller keeps cards mounted while hidden, preserving in-progress reports. The generated appearance runtime comes from `src/ui/appearance.js`.

When the Amazon verifier has focus and the original search document is hidden, the importer may request `focusSearch`. The worker checks the active playlist lease, token, document, tab, provider and active tab’s opener before selecting the original tab. No extra permissions are needed.

`app.js` is the native composition root. It selects feature descriptors using provider capabilities, and `panel.js` mounts them directly inside the closed shadow root. `src/` contains the shared metadata/action adapter registry, scanning/export, batch and appearance modules. `build-release.cjs` generates the four runtime bundles loaded before `app.js`. No installer or DOM-discovery integration is used. Existing Amazon action modules remain compatibility implementations. See the current `README.md` for the supported capabilities and clean installation.

The toolbar targets an allowlisted HTTPS player or, through a deliberate toolbar click, a temporary read-only reader on other HTTP(S) pages. Restricted pages fall back to the user guide. The worker accepts workspace messages only from a known top-level player origin.

| Component | Responsibility |
| --- | --- |
| `providers/registry.js` | Host matching, canonical album and track links, search routes, typography, accents and per-player instructions. |
| `core/storage.js` and `core/worker.js` | Mirror selected preferences and per-tab session values. The worker takes the origin and tab ID from Chrome. Writes are serialized. Navigation waits for a checkpoint. |
| `features/guide/` | Prepare, deduplicate, select and resume rows. Copy URLs, export spreadsheet-safe CSV and create a script-free HTML link list. No access to a player's private APIs. |
| `providers/apple.js` | On a user's click, request up to eight album or song suggestions from the Apple Search API. Restrict caller, type and hostname. Discard artwork and previews. |
| `panel.js`, `ui/theme.js`, `ui/docking.js` | One panel with a service-specific palette, the player's computed font family and local fallbacks, keyboard movement, free positioning, snapping, minimize and restorable panes. |
| `collector.js`, `album-page.js`, `features/albums/` | Shared album controller, candidate review and saved jobs. Amazon and YouTube implement separate search and detail readers. The free-text parser and labels are also used by guided queues. |
| `features/playlists/` | Shared creator, Amazon reader and writer, highlights and retries. Both native players expose read-only inspection, optional catalog resolution, and approved execution. |
| `features/youtube/workflows.js` | Generated YouTube album reader, playlist importer and controls. Loaded only on YouTube Music in the full build. |
| `features/studio/` | Input normalization, recording evidence, read-only planning, rendering, diagnostics, guided discovery and orchestration. No site-specific write selector lives in the comparison engine. |
| `core/studio-worker.js` | Local XLS / XLSX conversion via the vendored SheetJS script. An allowlisted metadata handoff is scoped to a newly reserved destination tab, origin and 30-minute lifetime. |
| `connected/` | Optional publisher builds. The worker stages validated links for a separate provider authorization and review page. |
| `scripts/package.py` | Builds an allowlisted ZIP. Excludes tests, documentation, development utilities and unconfigured account integrations. |

## Adding a source

1. Add a definition to `providers/registry.js` (URL and guide registry) and, if implementing native metadata extraction, `src/core/registry.js` via a separate provider adapter. Add a definition to the registry with a unique ID, exact host list, player name, accent, tint, font stack, playlist guidance and search and read functions. Return a canonical HTTPS link only for the requested media type. Reject login pages, redirects, short links and unrelated domains.
2. Add its explicit HTTPS origins to the shared and startup content script groups in manifest.json. Leave the Amazon script group unchanged. Add a test fixture in tests/providers.test.cjs. Run the manifest parity test and the rest of the suite.
3. The guide lists the first host automatically. Use a separate extension-worker module for catalog lookups. Allowlist the sender, operation and destination. Treat every result as untrusted data. Never embed service credentials or send login cookies.
4. Keep account changes in a separate, opt-in provider flow with a review step, a clear visibility choice, a stop action and a partial-completion report. Review vendor terms and change store disclosures before adding any new data path.

## Build profiles

| Output | Account writes | Required setup |
| --- | --- | --- |
| Guided | Manual saves and guided queues. | Build with `--guided-amazon` and use copy that describes guided saves. |
| Full | Amazon and YouTube native imports after a destination scan and explicit review. | Default source build. Test with owner-authorized accounts before publication. |
| Connected | Optional Spotify or YouTube private playlist creation from selected track links. | Separate publisher registration, production approval, revised disclosures, authorization tests and a new build. |

Chrome's tab-specific session area contains draft text and progress. The worker removes those keys when a tab closes. Chrome clears session storage on extension reload and browser restart. Persistent extension storage holds layout settings and, for Amazon and YouTube automation, album drafts, jobs and history. Clearing data acts on the current origin and this tab. Older copies left in the music website's own storage are not silently imported. Different marketplaces and different player tabs stay separate.

## Optional account connections

The public build works without OAuth. Client IDs below are public application identifiers. Never add client secrets, Apple signing keys or bearer tokens to the repository, ZIP or store listing. Keep the final extension ID stable. For an unpacked OAuth test, use the publisher dashboard's public extension key to match the registered ID.

### Spotify

Register an approved app with the exact redirect URI `https://EXTENSION_ID.chromiumapp.org/spotify`. Use the callback returned by the extension's identity API. The client uses Authorization Code with PKCE, checks state and redirect, and requests only `playlist-modify-private`. Tokens stay in review-page memory. The client creates a new private playlist and sends track URIs in ordered batches of at most 100. It does not query private libraries or play audio.

### YouTube

Enable the YouTube Data API in a Google Cloud project. Register a Chrome extension OAuth client for the release ID. Review the consent screen and verification requirements for `youtube.force-ssl`. The signed-in Chrome account can differ from the visible music player account. The review page uses Chrome Identity, creates a private YouTube playlist, then inserts one video ID at a time. Music eligibility in YouTube Music is determined by YouTube. Check the account, grant revocation, quota and partial failure behavior before release.

### Build command

Supply either flag independently or both. Replace the variable names with registered public client IDs. The script adds the appropriate domains, identity permission, optional provider code and Google OAuth manifest entry only in these builds.

```sh
python scripts/package.py --guided-amazon --spotify-client SPOTIFY_CLIENT_ID --youtube-client GOOGLE_CHROME_CLIENT_ID --output dist/connected.zip
```

Save a link for every track and supply a playlist name. Review the ordered URLs in a separate extension tab, connect and explicitly confirm private creation. Review records expire after ten minutes and are consumed when opened. Unopened expired records are swept on the next review or when Chrome clears session storage. The client stops on authorization, visibility, quota, timeout or network errors. A failed write is never retried automatically. Inspect any partial playlist before starting another run.

Before any connected rollout, publish a separate privacy policy covering OAuth data, account deletion and revocation, provider terms and the scope of writes. Confirm the provider permits your specific product and donation model. Complete the relevant production and brand reviews. Include verified account flows in reviewer instructions. The provided Store notice covers only the guided profile.

## Other services

Apple account writes require MusicKit authorization and developer-token infrastructure. The public version offers user-selected catalog lookup and direct player links. Do not embed an Apple private key or import remote MusicKit JavaScript into an extension page. Use an approved external authorization architecture before adding account writes. JioSaavn stays user-directed. Do not build against an unofficial playback API.

## Release tests

Run `node --test`, package the intended profile, and load a fresh extraction of that exact ZIP. Test signed-out and signed-in player navigation, marketplace and country paths, redirected share links, search punctuation, aliases, keyboard-only use, zoom and short viewports. Test storage clearing, closing a tab and starting a fresh profile. On Amazon, check interrupted navigation, public visibility confirmation, cancellation, retries and duplicate prevention on a disposable playlist. Check other tabs remain unchanged. For OAuth builds use provider test accounts and inspect private visibility after each write.

See store/Code-review-and-research.md in the source for release evidence and policy references. YouTube API clients must address interface restrictions before any public rollout. Keep the connected build in development until the user interface is approved or the provider flow is moved entirely off the player page.

## YouTube Music workflows

The full build uses `mountAlbumCollector` with `youtubeAlbums`. The worker keeps one collector lease per origin and validates the job revision on every checkpoint. The shared controller owns retries, history and pause/resume. The reader uses the existing album title and edition rules with YouTube Music routes and headers. A full navigation resumes only the same tab’s album job.

The shared playlist creator takes a service object containing provider settings, input extensions, a confirmation prompt and the import function. Amazon uses its original importer. YouTube runs in the initiating content script and opens one same-origin tab for searches, the native chooser and playlist reads. The worker identifies a live playlist owner by tab, document and run token. There is no cross-origin tab bridge or background account API.

The importer checks an open playlist first, then sidebar matches and the playlist library. Automatic import and guided creation share `src/providers/youtube-library.js`. The helper opens `/library/playlists`, scans the contents grid, and uses the New playlist tile. The foreground confirmation covers the title and visibility. Public is the default for new playlists. After Create, the helper uses the playlist opened by native navigation, including same-document route changes. It waits for the expected title and rejects a changing ID, an ID already observed before creation or a conflicting visibility label. If the Library remains open, the helper selects the Playlists filter if inactive, finds the exact card in the grid and checks the opened ID and title. A stale grid permits one read-only refresh. The sidebar can lack playlist URLs and is never used as proof of creation.

Name matching normalizes Unicode, whitespace and case. Where the chooser exposes IDs it checks the exact ID. It rejects ambiguous names, conflicting IDs, multiple controls, stale searches and incomplete initial playlist scans. A known selected option is never toggled off. An opt-in visibility edit requires the expected title and unchanged form fields before Save.

The helper types into the native YouTube Music song search field and submits with Enter or its search button. The expected search route is used only for validation. The importer accepts fresh results after full navigation, row replacement or a change in recording metadata on recycled rows. A stale query cannot authorize a save. The search loop checks the initial list, then the Songs filter and at most five vertical steps. A complete mounted playlist with a matching track count needs no further scrolling.

The adapter prefers the recording’s Save button, then its Action menu. Additional attempts can target only the same row or a filtered row with the same recording ID. If the player ignores simulated input, a temporary prompt identifies the native control in the helper tab. No new extension permission is needed. Only a `SaveUnavailable` error raised before a playlist selection is recoverable per save. Identity conflicts, interrupted navigation and uncertain writes stop the import.

Before a song selection or Create submission, the initiating tab stores a pending marker. A repeated uncertain save prompts for review. Missing picker evidence never causes an automatic second click. Final verification reads recording IDs from the destination song shelf, excluding recommendations. One delayed read is allowed for pending membership. Closing or navigating the controlling document stops further actions. The guided tools have separate checkpoints and retain manual row selection.

The development tests use synthetic account controls and intercepted page fixtures. The unpacked extension still needs a signed-in smoke test whenever YouTube changes its player.

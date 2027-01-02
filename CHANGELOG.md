# Changelog

## 2.0.6 · Amazon Music playlist comparison · 2027-01-02

- Compare saved songs using normalized initials, artist credits, alternate spellings and soundtrack labels. Read album and timing details where available.
- Recognize qualifying releases of the same song in Balanced mode. Keep uncertain artists and versions out of automatic additions.
- Show the saved candidates and the reason for review. Accept a saved version for the current check, undo it or explicitly request a separate lookup without first-song fallback.
- Report missing, unconfirmed and review rows in the creator log. Use the same Amazon comparison for local files in Studio.
- Add offline comparison tests for matches, conflicts, corrections, duplicate prevention and a local CSV replay.

## 2.0.5 · Amazon Music playlist creation · 2027-01-02

- Read the Public switch state or slider position even when Amazon always displays the same label.
- Default new Amazon Music playlists to Public in Playlist creator and display the visibility before approval. Honor Private, Studio preferences and existing playlist settings.
- Follow replaced dialog controls and confirm the name, visibility and enabled Save button before a single submission.
- Show a specific warning when creation stalls and include visibility checks in the import log.
- Add offline creation tests covering both switch positions, delayed controls, rejected approvals, redirects and interrupted saves.

## 2.0.4 · Amazon Music search order · 2026-12-31

- Break ties among qualifying Amazon matches using result order, including identical song and artist credits on different releases.
- Default to the first song when no match qualifies. The review checkbox and Studio’s Strict mode allow manual review instead. Keep explicit recording IDs, destination comparisons and other services separate.
- Check the Amazon overflow menu ID against the selected song and report fallback choices alongside their verification status.
- Test the Songs carousel, optional saved HTML replay, lower-ranked exact results, missing matches, stale pages and duplicate prevention.

## 2.0.3 · Amazon Music recording matches · 2026-12-31

- Compare song titles and artist credits using Amazon Music’s displayed metadata. Recognize track menus next to the song details and check the recording ID before opening the picker.
- Offer **Review recordings** for uncertain matches. Studio rechecks the playlist and requires approval before saving a choice.
- Ignore add controls and unrelated links in playlist scans. Retry short verification reads and keep the initial matches when no add was submitted.
- Include sample candidates and rejection reasons in detailed import logs. Add offline browser coverage for selection, rejection, duplicate prevention, manual review and unverified saves.

## 2.0.2 · Amazon playlist scans · 2026-12-31

- Count repeated playlist entries separately from unique recordings and recognize nested Amazon Music rows and track menu IDs.
- Retry delayed rows automatically and report progress, counts, attempts and coverage.
- Show a partial comparison with a rescan option and explicit selection for unconfirmed songs. Keep unreadable destinations blocked and recheck before saving.

## 2.0.1 · Amazon search and workspace controls · 2026-12-31

- Activate Amazon Music search before entering a query, follow replaced textboxes and retry an idle lookup once. Activate the playlist filter without submitting a selection.
- Use the title-bar View menu to show logs, input tips and pane move controls. Save these choices by site and keep the current progress and warnings visible.
- Group theme and docking controls under View, improve header contrast and simplify the playlist form.

## 2.0.0 · Playlist Studio · 2026-12-31

- Check destinations first. Existing songs and duplicates stay out of the search queue. Review uncertain recordings separately.
- Import files or grouped text, check multiple playlists, compare local lists, search before saving and export the results.
- Copy playlist metadata between services using a separate destination draft. Keep guided saves for Spotify, Apple Music and JioSaavn.
- Save named batches and formats locally. Inspect bounded diagnostics and retry unresolved songs.
- Keep Amazon playlist visibility unchanged. Choose visibility for new playlists. Use a toolbar-triggered, read-only reader on additional sites.


## 1.2.4 — YouTube Music playlist imports (2026-12-30)

- Type song queries in the native search box. Remove direct search URL fallback and check for fresh results when rows are reused.
- Match loaded songs before filtering or scrolling. Limit scrolling to five steps per query and stop on a match.
- Recover missing song menus on the same recording and highlight controls when YouTube Music needs user input.
- Preserve multiple artist credits, recognize limited title variants and explain mismatches in the retry log.
- Test first-screen matches, lazy loading, blocked menus, repeated imports and stale results in Chromium.

## 1.2.3 — YouTube Music song search and saving (2026-12-30)

- Use the search box in the helper tab. Verify the query and wait for fresh results. Keep direct URL search as a fallback.
- Prefer a direct Save control or a song row with an Action menu, then try the same recording’s context menu if needed. Recognize nested menu labels and choosers that open directly.
- Keep going after an unavailable Save menu or missing chooser before playlist selection. Preserve the affected song and reason for retry.
- Log search, selection, menu and chooser steps separately. Test single-page and full-page searches, stale results and failure recovery in Chromium.

## 1.2.2 — YouTube Music Library creation (2026-12-30)

- Create from the Library grid in both automatic and guided modes. Default new playlists to Public and confirm the title and visibility in the original tab.
- Use the automatic redirect after Create and check the new playlist ID and title. Fall back to the Playlists grid when YouTube stays in the Library.
- Recheck a delayed grid without submitting Create twice. Stop on ambiguous titles, conflicting IDs or conflicting visibility.
- Cover native navigation, delayed updates and failure cases in offline Chromium tests.

## 1.2.1 — YouTube Music playlist saves (2026-12-30)

- Support the standalone Action menu and the Save to playlist entry with an inner link that has no URL. Check available recording IDs before opening the chooser.
- Match one destination in All playlists even when the same playlist appears in Recent. Ignore the changing count next to the name.
- Recognize track, song and video counts, including zero. Keep Suggestions out of membership checks and exports. Stop when the saved rows conflict with the playlist ID or total.
- Add offline Chromium checks for direct and menu saves, unconfirmed changes, empty playlists, stale menus, incomplete scans and conflicting playlist links.

## 1.2.0 — YouTube Music album and playlist workflows (2026-12-30)

- Share the Amazon-style album collector and playlist creator across both players.
- Read YouTube Music search rows and album headers, retain multiple editions and support saved results, pauses, history reuse and targeted retries.
- Add confirmed playlist imports with destination lookup, optional creation and visibility updates, duplicate checks, native saving and final recording-ID verification.
- Reuse the text and JSON preview, progress, activity logs, failure highlights and retry editor.
- Keep guided controls for manual selection. Keep private creation as the default and make changes to existing visibility opt-in.
- Cover the workflows with offline Chromium tests. Keep the existing Chrome permissions.

## 1.1.1 — Native YouTube playlist creation (2026-12-30)

- Submit the native Create button with validated title, description and explicit privacy.
- Provide Private, Unlisted and Public in the shared playlist builder; confirm shared visibility before submission.
- Check for an exact newly visible sidebar title; distinguish observed creation from unverified submission.
- Persist uncertain attempts and prevent repeated submissions within a tab session.
- Preserve existing Amazon workflows and guided YouTube destination selection.
- Update documentation and creation regression tests.

## 1.1.0 — Native workspace integration (2026-12-30)

- Clean full-source distribution with the corrected Manifest V3 registration, no installer or discovery shim.
- Register YouTube Album URLs, Playlist builder, Link queue and Page Export directly in the native closed-shadow workspace.
- Attach the shared appearance toolbar to the actual root and use native geometry persistence for floating resize.
- Use separate, worker-backed session checkpoints for album and song workflows; validate year-qualified matches and distinguish found tracks from confirmed saves.
- Support quoted fields, structured JSON inputs, common header-based song tables and duplicate album query handling.
- Open native YouTube Save to playlist and New playlist actions; minimize the workspace while the native dialog is open. Destination selection and final creation remain user-confirmed.
- Preserve Amazon collector, importer, history and other providers' guided workflows.
- Remove obsolete runtime integration and installer tests; add native closed-root regressions and updated README.

## 1.0.0

Original multi-provider guide, Amazon album and playlist automation, and subsequent album navigation, page export and appearance improvements.

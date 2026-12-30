# Changelog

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

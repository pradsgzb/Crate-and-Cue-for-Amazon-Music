# Crate & Cue 2.0.0 · Publication checklist

This draft covers the default native build. Use the installable ZIP from the packaging script. The changes-only overlay depends on the original source tree. Guided and connected builds need their own listing and disclosures.

## Before uploading

1. Extract a copy of the packaged extension ZIP and load it unpacked in a clean Chrome profile. Keep the ZIP itself intact for upload. Check each service in a real browser and your target regions using the test plan below.
2. Publish `privacy.html` at a stable, publicly readable HTTPS URL under your control. Verify it while signed out. Configure a monitored public developer contact on the Chrome Web Store listing. The notice uses that contact instead of embedding a personal email address.
3. Confirm that the PayPal link opens the intended recipient's profile. Check receiving eligibility for your country and account. No transaction is required to test the extension.
4. From the Chrome Web Store Developer Dashboard, upload the packaged extension ZIP. Choose Entertainment and English. Use the detailed description in Listing.txt. The manifest supplies the title, version and summary.
5. Add the 128 px icon and the 440 × 280 promotional tile. Upload the five 1280 × 800 screenshots in filename order. The 1400 × 560 marquee is optional. The screenshots use the actual Store panel with illustrative entries on a branded backdrop. No streaming provider has endorsed the extension.
6. Add the published privacy URL, complete privacy practices and reviewer instructions, check distribution regions, then submit for review when ready. An upload alone is not approval.

## Suggested single purpose

Build, compare, transfer and export playlists on supported web players using the music metadata selected by the user.

## Permission explanations

| Permission or match | Text for the reviewer |
| --- | --- |
| storage | Keeps per-tab queues, selected entries and session drafts in Chrome session storage. Remembers panel layout and docking preferences locally. No browser sync. |
| activeTab | Detect the current player on invocation and provide temporary access for a page the user selects. |
| scripting | Inject the packaged, read-only playlist preview on other sites when the user clicks the toolbar. No automatic writes on unknown origins. |
| music.amazon.in and music.amazon.com | Read playlist membership, search music and submit user-approved playlist changes using visible controls. |
| open.spotify.com | Display a guided queue and validate Spotify album and track links selected by the user. |
| music.apple.com | Display an Apple Music queue, preserve the storefront country and validate user-selected album and song URLs. |
| music.youtube.com | Compare saved tracks, search with the native search box and submit approved playlist changes. |
| jiosaavn.com and www.jiosaavn.com | Display the panel, route searches and validate user-selected JioSaavn links. |
| itunes.apple.com | On a user's explicit Apple catalog lookup, send the selected search text and storefront to Apple's public Search API. Display textual choices and save a selected link. |
| Remote code | No. All executable code is packaged locally. Catalog responses are treated as data. The support link opens an external PayPal page on a user click. |

## Privacy practices

Declare handling of music lists, playlist names, search queries, chosen music page URLs, the current site and panel preferences. Review the current dashboard categories for website content and web history, including user-selected page URLs. Describe the limited routing and user-triggered searches even when no data goes to the publisher. Do not claim that nothing leaves the browser. If the questionnaire asks about user activity, distinguish saved queue state from tracking clicks, mouse movements or browsing outside these functions. Review the current definitions before certifying them.

The default build supports account writes through the signed-in Amazon and YouTube Music players. Disclose user-selected file processing, site content, music metadata, local storage, optional external links and cross-tab handoffs according to the submission dashboard. Confirm the final shipped permissions and test with authorized accounts. The guided build requires its own listing.

## Reviewer instructions to paste

Open a supported player, such as music.apple.com or open.spotify.com. Click the toolbar icon. Choose Album URLs and Try example, then Build queue. Select a row, click Search player, open an album in the same tab and click Save current page. Alternatively, paste a full album URL from the player. Repeat for a song in Playlist builder. Use Copy links or export a CSV. Click the minus sign to minimize and use the square button to restore. Drag the title or choose a docking position. Data & help opens the privacy controls. No developer login, donation or service account is required to build or export a queue. A music service may request sign-in to open particular content. The package does not write to streaming accounts.

## Live release checklist

- In a test account, compare a disposable playlist with one existing track, one new track, two versions of the same title and one unavailable song. Confirm that Compare performs zero searches or writes. Check visibility, approve the missing recording and repeat the scan. Test both native transfer directions before listing them.
- Test on the actual release Chrome build at 100% and 150% zoom. Confirm no panel appears before invocation. On an ordinary unrelated test page, verify that the toolbar opens only the temporary reader. Try the guide on a restricted page.
- Check a title, title with artist, title with year, non-Latin text, duplicates, a short share link, an unavailable track and a link from a different service. Verify URL encoding, album versus track detection and the fallback Copy search action.
- Compare at least one saved link from every player to its real destination. Verify the Apple lookup in the intended storefront. Full links must use the supported player domain. Resolve mobile or shortened links in the browser first.
- Build a three-entry queue. Select a later item, skip and restore a row, rebuild after editing, and verify that the right links survive a navigation. Export and inspect CSV and HTML. Confirm no audio is embedded.
- Check keyboard movement, resize, minimize, restore, docking, narrow screens and a fresh profile. Clear local data on a disposable queue and confirm that another player's state is unaffected.
- Check network traffic for unexpected third parties. Confirm that PayPal opens only on request and receives no music data from the extension. Verify the published privacy link and the developer support contact.
- Record player, locale, Chrome version, observed behavior and date before submission. Check again after changes to player routes or terms.

## Discovery choices

Use the title, summary and listing for the matching build. Confirm brand usage and service terms before release.

## References

- [Publishing a new extension](https://developer.chrome.com/docs/webstore/publish)
- [Creating a listing](https://developer.chrome.com/docs/webstore/best-listing)
- [Category and quality guidelines](https://developer.chrome.com/docs/webstore/best-practices)
- [Program policies](https://developer.chrome.com/docs/webstore/program-policies/policies)
- [User data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)

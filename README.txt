LEGACY AMAZON WORKFLOW REFERENCE — see README.md for current 1.2.2 clean installation and YouTube Music features.

Crate & Cue 1.0.0
=================

Crate & Cue turns music lists into links and local playlists in a desktop Chrome panel.
Supported web players are Amazon Music India and US, Spotify, Apple Music, YouTube Music and JioSaavn.

Choose a package
----------------
The source folder and Full ZIP include the original Amazon collector and public playlist importer.
The Store ZIP uses guided album and track selection on every service. It omits Amazon automation.
The listing, permission explanations and public privacy notice in the launch kit describe the Store ZIP only.
Both ZIPs omit OAuth account connections by default. Optional publisher builds are described in ARCHITECTURE.md.
Install only one variant in a given browser profile.

Install or update
-----------------
For an unpacked install, extract a complete ZIP and select the folder containing manifest.json at
chrome://extensions with Developer mode enabled. For the changed-files ZIP, extract into the existing
source folder and keep the subfolders. Click Reload on the extension card, then refresh the player.
Export important old drafts before updating. The old page-owned drafts, console report and playlist logs
are no longer used. Existing extension-owned Amazon checkpoints remain available in the Full build.
The prior version may have left copies of drafts in the site's storage. Removing site data clears those
copies and can sign you out of that player.

Open the toolbar action or press Alt+Shift+M. On other pages the action opens the player launcher.
Chrome may reserve the shortcut. Change it in chrome://extensions/shortcuts if needed.

Guided search and playlists
---------------------------
1. Open Album URLs or Playlist builder. On Amazon in the Full build, use Link queue for guided tracks.
2. Enter one search or full link from the current player per line. Keep commas within each search.
   Search examples include Thanda Thanda Pani, Baba Sehgal and Devdas, 2002.
3. Build the queue. Click Search player to open a native search in this tab. Open the exact album
   or track, then select Save current page. A full link can also be pasted or dropped into Save link.
   Use Copy search if a player redirects the search or changes its URL format.
4. Apple Music can ask Apple's public catalog for a short list. Each lookup requires your click.
5. Skip an entry or select it again to return to it. Edit list and rebuild to retain identical rows.
6. Copy links, export the full queue as CSV or save selected links to a local HTML file. The HTML file
   works as a list of links. Following a link requires the corresponding music service and internet.
   To create a playlist in your account in guided mode, use the player's own Add to playlist controls.

Session queues are specific to a player origin and tab. Export before closing the tab, restarting Chrome
or updating the extension. Use Data & help to remove local data and open the privacy overview.
Support on PayPal opens only on request. Payment is voluntary and unlocks no features.

Window controls
---------------
Drag the title to move freely. Drop within 28 pixels of the left, right or bottom edge to dock.
The position menu also offers Float, Dock left, Dock right, Bottom and Reset layout. Drag the corner
of a floating window or the inner edge of a docked one. Focus the title or handle and use arrow keys.
Hold Shift for larger steps. The minus button minimizes the panel without stopping work. Restore it
with the square button or the extension shortcut. The close button hides it.

Drag a pane's dotted grip onto the upper or lower half of another pane to place it above or below that pane in its column. Click the grip for Move up, Move down, Dock left and Dock right. Wide workspaces display two columns with a draggable divider. Narrow workspaces stack the columns. The divider also supports the Left and Right arrow keys. Layouts are saved on each marketplace. Choose Reset layout in the docking dropdown to restore the original pane order, sizes and right-side dock.

Full build · Amazon Music tools
-------------------------------
Use these existing page-driven tools only where permitted. They depend on the signed-in English
desktop player and can change account data. Retest them after site changes.

Progress and logs
Each feature displays a progress bar, percentage and processed count. During a lookup, the input highlights the active album or song and scrolls it into view. The original input is editable again when the operation ends. If an album run resumes with a different draft, the highlighted view uses the saved run's search text. For playlists, the processed count includes duplicate, invalid and already-present entries as they are identified. Final playlist verification is reported separately.

New events appear at the bottom of each log. Scroll up to read earlier events. Scroll back to the bottom to follow new activity again. Clear log removes the displayed history from that run's saved log. New events continue to appear during an active run. Clearing keeps the input, results, counts and retry information.

Album URLs
Paste one search per line into Album search text, then click Start new list. Each line goes to Amazon Music's Albums search as written first. A title alone works. You can add an artist, a year or other search terms in any order. If no verified album is found, the collector tries a punctuation-normalized query and, when a trailing year is supplied, a query without that year. Parenthetical titles can additionally try a bracket-free query and the main title or parenthetical alias separately. These broader queries change discovery only. The original text remains the matching requirement; fallback changes discovery only. For example, Abbey Road, 1969 can try Abbey Road 1969 and Abbey Road. Duplicate queries are skipped.

Thanda Thanda Pani, Baba Sehgal
Devdas, 2002
Made in India

The collector checks the album titles and details shown by Amazon Music. It collects all verified matching album URLs in search-result order, including recognized soundtrack, Jhankar Beat, remaster, mix, deluxe and anniversary editions. It excludes explicit singles, unrelated titles and conflicting release years for ordinary albums. Reissues can match a requested original year when explicitly identified by album-header metadata, even if the edition publication year differs. A reissue with a different edition date and no verified original year is a review candidate, not a confirmed URL. Partial matches do not stop fallback searches. Logs show the count and titles of discovered links, verification candidates, edition URLs and available dates. An unreadable edition is logged without discarding other verified links. Search routes are compared using decoded URL paths, so encoded punctuation does not interrupt navigation. A navigation destination gets at most two attempts before it is logged as unavailable, then the collector tries the next search or edition and continues the batch. This applies to same-origin redirects and navigation timeouts; if the browser leaves the supported Amazon Music origin entirely, return to the original marketplace and Resume. Explicit title, year searches compare the full title, rather than matching unrelated album or artist words. Title, artist, year searches are also supported; the artist credit must be present. The known combined White Album alias (The Beatles / The White Album) recognizes the corresponding title variants, while arbitrary parenthetical subtitles are not treated as equivalent. All normal year checks still apply. Existing checkpoints remain readable; Resume continues the unfinished row under the new rules. To recompute previously completed rows, start a new list with reuse disabled or retry failed outcomes after the run completes.

A fresh panel has an empty Matched album URLs field. Editing the input clears the displayed results. Each verified URL appears in input and search-result order with the original search text, for example
  https://music.amazon.in/albums/B07568LHWF — Patanga (1949)
Copy list copies the displayed format. Choose URLs only for a plain list of unique links. Use the panel to copy results. This version no longer exposes the report to page scripts.

Copy log includes the attempted queries, candidate URLs, years and outcomes. Pause saves the current album. Resume continues an unfinished list on the same marketplace in the same browser profile. Keep the collector tab open while it works.

Use View saved results to recover the last list's results and log without running any searches. If the current extension has no saved list, the button can recover matched links from the older collector on that marketplace. Start new list asks before replacing a saved run. India and US each keep their own saved list.

Failed albums appears when a row finishes without a verified URL. All unresolved includes Errors (the lookup failed), No match (no matching album found) and Needs review (partial or ambiguous match). Select an outcome to see its search text. Copy list exports that selection in a format you can paste into a new list. In a finished run, Retry listed rechecks exactly those rows. Open View saved results first when returning to a previous run. Matches, other outcomes, input order and the earlier log are preserved. Pause and Resume also work during a retry.

To skip repeat lookups, select Skip previously processed albums before Start new list. The checkbox starts off and remembers your choice on that marketplace. When enabled, the collector reuses the latest completed outcome for each matching search, including previous failures. Your new report includes the reused results in input order. A list made entirely of previously processed albums finishes without a search. Retry listed always performs a fresh lookup. Clear the checkbox to search every entry in a new list again.

The extension keeps completed outcomes when you replace a list or retry it. On upgrade, history starts with the list still saved in this browser profile. Lists replaced before this update cannot be recovered from the extension. Pending rows supply no history. Repeat detection ignores case and extra whitespace and keeps punctuation distinct. New searches are stored separately from older title and year pairs. Use Retry listed or disable Skip previously processed albums to recheck results after a matching update. India and US maintain separate histories.

Album input formats
Enter one search per line. Commas, semicolons, pipes and tabs within a line stay in the search. Blank lines and duplicate searches are skipped. Choose Formats beside the input for a reminder.

Grouped lists of the form Title (Year), Title (Year) still work. The following line runs three searches. Markdown heading and bold markers are removed.

## **Doctor (1941), Basant (1942), Kismet (1943).**

For JSON arrays, supply "Album Name" in each object. Optional "Album Artist" (or "Artist") and "Year" values are appended to the search with commas. A trailing comma after the last object is accepted.

[
  {"Album Name": "Thanda Thanda Pani", "Artist": "Baba Sehgal"},
  {"Album Name": "Aap Ki Kasam", "Year": 1974},
  {"Album Name": "Made in India"}
]

Playlist creator
Use Playlist Text in the signed-in English desktop player. For text input, choose whether the first nonblank row contains the album / playlist name. If it does, that row names the destination and the songs start below it. Otherwise enter the destination in the required Album / playlist name box. Expand Preview to check the song count, credits, years and destination before importing.

One song per row accepts a title alone, title and artist, title and year, or all three. You can mix these forms. Use commas, tabs, pipes or semicolons. Quote a field that contains its separator. For example, with “First row contains the playlist name” checked:

Sunday Kitchen Radio
Lovely Day, Bill Withers, 1977
Dancing Queen, ABBA
Shape of You, 2017
Happy
"Signed, Sealed, Delivered (I'm Yours)", Stevie Wonder

To paste just song titles separated by commas, choose “Comma-separated titles”. For example:

Lovely Day, Dancing Queen, Happy

That setting reads “Happy, Yellow” as two songs. “One song per row” reads the same line as the song Happy by the artist Yellow. Quote a song title containing a comma in either mode. A four-digit second field in row mode is interpreted as a year. For an artist whose name is a four-digit number, use an explicit Artist column heading. Supported years are 1900 through 2099.

You can paste spreadsheet columns, a Markdown table, or a bulleted or numbered list. Optional column headings such as Song, Artist and Year can appear in any order. This Markdown example automatically suggests using the first row as the playlist name unless you have already chosen the setting:

| Khushiyon Ka Safar |        |
| ----------------- | ------ |
| Shape of You       | Ed Sheeran |
| Kala Chashma       | Amar Arshi, Badshah & Neha Kakkar |

Existing playlist JSON uses albumName for the destination and songs for the recordings. Pasting it hides the text-format and naming controls. For example:

{
  "albumName": "Sunday Kitchen Radio",
  "songs": [
    {"songName": "Lovely Day", "artistName": "Bill Withers"},
    {"songName": "Dancing Queen", "artistName": "ABBA"}
  ]
}

Click Import as public playlist and confirm the destination and public visibility. Stop import prevents further actions without undoing earlier changes. The importer selects Public on creation and can make a matching private playlist public. It opens one verification tab. Keep that tab and the original tab open. If two playlists have the same name, open the intended playlist in the original tab before starting. If the playlist picker still cannot distinguish them, use a unique name.

The importer scans the destination, skips recognized recordings and duplicate input, and searches for missing songs. With text, it matches the track title and any supplied artist. For a title alone, Amazon's result order breaks ties. A year in the input prioritizes results with that release year and excludes visibly conflicting dates. If Amazon omits the release year, a year-qualified search can select a single best title/credit match. The log marks its year as unlisted. Tied unlisted recordings stay unresolved. The original JSON title-and-artist workflow retains its first-song-result behavior. Each log identifies the selected recording and distinguishes submission from verified playlist membership.

Open playlist takes you to the destination after the importer identifies it. At the bottom of the completed Import log, “Failed or unverified songs” lists each affected input number, song, artist, optional year and reason. A track submitted to Amazon can still be awaiting confirmation. The log distinguishes that outcome from a failed search, invalid input or a song the importer never reached. Verified songs and duplicate input rows are excluded.

The same entries are underlined in red in Playlist Text. Hover over an underline for the reason, or read the closing list in the log. Choose Edit text to correct the source. Prepare retry loads only the listed entries into the editor and keeps the playlist name. Review the list, then choose Import as public playlist to run it. Each import checks existing playlist membership.

Copy log exports the full displayed log. View last import log recovers the latest log saved in the original tab after a refresh and restores highlights when the draft matches. For completed logs saved before failure highlighting was introduced, this button builds the closing list from the recorded statuses and available details. If the draft has changed, the log remains available. To continue an interrupted import without a final report, submit the same input with the same destination and text format. Each marketplace runs one collection or import at a time.

Development and troubleshooting
-------------------------------
Node.js 20+ runs the dependency-free tests from this source folder.
  node --test

Build with Python 3.9 or later from the source folder.
  python scripts/package.py --guided-amazon --output dist/Crate-and-Cue-Store.zip
  python scripts/package.py --output dist/Crate-and-Cue-Full.zip

The packager includes only the runtime files used by your chosen variant. Keep tests, the launch kit,
development files and OAuth credentials out of the upload. See ARCHITECTURE.md for provider changes,
account integration setup and release checks.

Optional browser checks use Python Playwright and intercepted fixtures. From the source directory,
run these commands with a separate extraction of each ZIP.
  python -m pip install playwright
  python -m playwright install chromium
  python tests/native-workspace-smoke.py
  python tests/youtube-workflows-smoke.py
For a local Chromium binary, set CHROMIUM_PATH to its absolute path.

Crate & Cue for Amazon Music 0.0.0.2
====================================

Repository: crate-and-cue

Open the extension on music.amazon.in or music.amazon.com. Choose Album URLs to collect soundtrack links or Playlist creator to import songs into a named public playlist. Switch views using the two tabs at the top. Switching views preserves your input and any running operation.

Install or update in Chrome
1. For a first install, extract the full ZIP into a folder. Open chrome://extensions, enable Developer mode, choose Load unpacked, and select the folder containing manifest.json.
2. To update an unpacked installation, extract the full package or changed-files patch into the existing extension folder. Preserve the subfolders. Click Reload on the extension card, then refresh each open Amazon Music tab.
3. Click Crate & Cue for Amazon Music in the Extensions menu or pin its toolbar icon. Drag the panel's left edge to resize. You can also focus the edge and use the Left and Right arrow keys. The input, results and logs share the available height. Widen the dock for a two-column view. Use × to hide the panel and the toolbar icon to reopen it.

Album URLs
A fresh panel has an empty Matched album URLs field. Editing the input for your next list also clears the displayed results. Paste your albums and click Start new list. Choose Formats beside the input for a quick format guide. The extension searches one album at a time in the current tab. For each title it tries these queries, stopping at a verified match.

1. Album name Original Motion Picture Soundtrack year
2. Album name year
3. Album name

The collector checks the title and release year, prefers an explicitly labeled original soundtrack among equally dated matches, and excludes singles. Tied editions go into the log for review. On the album search page, the collector can read album cards and tiles even when Amazon omits the Albums button. The collector advances when Amazon explicitly reports an empty result, or when the current search has loaded other result types and offers no Albums filter. If search results fail to render, the collector retries the page once and then tries the next query in order. If any search remained unreadable and the lookup ends without a verified match or tie, the row is recorded as an error. Catalog spelling, edition dates and the cards loaded in Amazon's Albums view affect the results.

Copy URLs gives you one matched URL per line in input order, including during a run. Copy log includes the attempted queries, candidate URLs, years and outcomes. Pause saves the current album. Resume continues an unfinished list on the same marketplace in the same browser profile. Keep the collector tab open while it works.

Use View saved results to recover the last list's results and log without running any searches. If the current extension has no saved list, the button can recover matched links from the older collector on that marketplace. Start new list asks before replacing a saved run. India and US each keep their own saved list.

To recover from search errors in a finished run, open Album URLs, choose View saved results, then Retry errors. The count on the button is the number of albums to retry. The collector processes only those rows and keeps the original order, previous log and all other results. Pause and Resume also work during a retry. At completion the log lists counts for matched, review, no match and error.

Album input formats
Paste any one of the following examples into "Album names and years". Use a four-digit film year from 1900 through 2099. For plain text or spreadsheet rows, omit column headers.

1. JSON array
Use the keys "Album Name" and "Year". The year can be a string or a number. The collector also accepts a trailing comma after the last object.

[
  {"Album Name": "Aap Ki Kasam", "Year": "1974"},
  {"Album Name": "Aar Paar", "Year": 1954},
  {"Album Name": "Aarzoo", "Year": "1965"}
]

2. Comma-separated rows

Aap Ki Kasam, 1974
Monica, O My Darling, 2022
"Monica, O My Darling", 2022

3. Pipe-separated rows

Aap Ki Kasam | 1974
Aar Paar | 1954

4. Semicolon-separated rows
Spaces around the separator are optional.

Aap Ki Kasam; 1974
Aar Paar;1954
Aarzoo;  1965

5. Title (Year) lists
Paste one entry per line or several separated by commas. Markdown heading and bold markers around a line are accepted.

## **Doctor (1941), Basant (1942), Kismet (1943).**

**Awaara (1951), Albela (1951), Devdas (1955).**

You can also paste two tab-separated columns directly from a spreadsheet. The collector keeps the input order, skips repeated title/year pairs, and searches remakes such as Devdas (1955) and Devdas (2002) separately. If an entry is invalid, the panel displays the error before starting the run.

Playlist creator
Use the signed-in English desktop player. Paste a JSON object with the destination playlist name in albumName and the requested recordings in songs. Each song has a songName and an artistName.

{
  "albumName": "Sunday Kitchen Radio",
  "songs": [
    {"songName": "Lovely Day", "artistName": "Bill Withers"},
    {"songName": "Dancing Queen", "artistName": "ABBA"}
  ]
}

Click Import as public playlist when you want to create the playlist or update an existing one. The importer selects Public on creation and can make a matching private playlist public. It opens one verification tab. Keep that tab and the original tab open. If two playlists have the same name, open the intended playlist in the original tab before starting. If the playlist picker still cannot distinguish them, use a unique name.

The importer scans the destination, skips recognized recordings and duplicate input, and searches for missing songs by title and artist. The source importer selects the first Song result in display order. Amazon may rank a cover or different version first. The log identifies the selected recording and distinguishes submitted songs from membership verified in the destination. A run marked complete also verifies public visibility.

Open playlist takes you to the destination after the importer identifies it. Copy log exports the diagnostic summary and per-song records. View last import log recovers the latest import log saved in the original tab after a refresh. To continue an interrupted import, submit the same JSON again. The importer rescans playlist membership before adding missing songs. Each marketplace runs one collection or import at a time.

Development and troubleshooting
This is a Manifest V3 extension built from local JavaScript files. Load the extracted folder directly. The content scripts run in Chrome's isolated world, and console-results.js is the page-console adapter. Account changes are initiated only from the Playlist creator view.

manifest.json                      Permissions, toolbar action and ordered content scripts
background.js                      Service worker, album checkpoints and marketplace ownership
app.js                             Feature registry, startup and toolbar message handling
panel.js                           Shared dock, keyboard navigation, resizing and clipboard
features/albums/input.js, view.js   Album parsing and display
collector.js, album-page.js         Sequential lookup and Amazon album-page reading
features/playlists/view.js          Playlist input, import action and progress
features/playlists/importer.js      Supplied v4.7 importer adapted for explicit invocation
features/playlists/diagnostics.js   Per-song reports and import log checkpoints

To add a view, define a mount(root) function, list its script before app.js in manifest.json, and register its id, label and mount function in app.js. The mount function can return an onOpen hook. The shell handles navigation, visibility and resizing.

Run the included regression tests from the extension folder with Node.js 20 or later.
  node --test

For browser debugging, open the Amazon Music tab's DevTools, expand Sources > Content scripts and select Crate & Cue for Amazon Music. For ownership or storage errors, use the service worker inspection link on the extension's chrome://extensions card. After editing files, reload the extension and refresh the player tab.

The default page-console context also supports these commands.
  copy(window.amazonAlbumUrlText)   Copy links from the selected album run
  window.amazonAlbumReport         Inspect its rows and candidate editions
  copy(amazonMusicImportLog())     Copy the latest playlist import log in this tab

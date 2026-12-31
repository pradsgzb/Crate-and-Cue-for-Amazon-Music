# Crate & Cue window controls

## View

Open **View** in the title bar. Press Escape or click outside to dismiss it. Each music site remembers which optional panels to show. Only controls that apply to the current site appear.

| Option | Where to find it |
| --- | --- |
| Import log | Playlist creator, including Copy log and View last import log |
| Album search log | Album URLs, under Detailed log |
| Studio runs & logs | Studio, including Diagnostic detail and Export diagnostics |
| Playlist input tips | Above the playlist text editor |
| Pane move controls | The grips on movable cards. Drag a grip or click it for keyboard-accessible actions. |

These options start off. Hiding a panel preserves its data. Change the diagnostic level in Studio to control logging. Approval prompts, progress, errors and retry controls remain in the main workflow.

## Position and resizing

- In **View → Position**, choose Float, Dock left, Dock right or Dock bottom. The selected button is highlighted. The same menu holds Theme, Reserve page space and Reset window position.
- Drag the title bar to move the window. Drop it at the left, right or bottom edge to dock. Where the page cannot reserve space, the panel overlays the player.
- Drag a floating window by any edge or corner to resize. A focused resize handle responds to arrow keys in 16-pixel steps. Floating windows respect the viewport and a minimum size of 320 by 240 pixels where space permits.

## Development

Edit `src/ui/appearance.js` for menu presentation and `panel.js` for the optional panel settings. Run `node build-release.cjs` to update the checked-in runtime. See the README for Playwright setup.

```sh
python tests/view-menu-smoke.py
python tests/native-workspace-smoke.py
node --test tests/shared-appearance-contrast.test.cjs
```

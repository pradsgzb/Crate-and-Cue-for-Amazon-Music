# Crate & Cue — title-bar controls and floating-window resizing

## Apply
Requires the installed Shared Themes & Docking patch (including its manifest registration). Extract at the extension root, overwrite `features/page-export/appearance.js`, reload in `chrome://extensions/`, then refresh the music page. No installer or manifest change needed. The tests and this document are development-only.

## Usage
- The four icon buttons near the original position control select Float, Dock left, Dock right, and Dock bottom. Hover for labels; keyboard users can Tab and press Enter/Space. The active position has a theme accent and `aria-pressed` state.
- The adjacent appearance icon opens a viewport-clamped native popover. Choose a global theme or toggle Reserve page space. Escape/outside click dismisses the popover. Reset remains available when the original dropdown provides it.
- Drag any of the four edges or four corners while floating. Edge handles also support Arrow keys (16 pixels per step). The resize controller enforces a minimum of 320×240 where the viewport permits and clamps the window to the viewport. Docked windows do not receive floating resize handles. Native dragging and native docking are not replaced.

## Compatibility
The original recognized position select remains in the DOM; the icon controls dispatch its input/change events. A select with unrepresented options stays visible. In non-native fixtures, the existing fallback docking controller is reused. When a header or dock control cannot be identified, the toolbar is placed before the tools. A page that cannot safely be resized continues to use overlay or fallback floating behavior as before. Exact native geometry persistence and current live provider behavior depend on the installed extension's own handlers. The current patch has not been validated against the full installed native UI.

## Regression checks
Run with the previously installed Page Export engine, panel and integration modules, Python Playwright and Chromium:

```
python tests/shared-appearance-smoke.py
python tests/shared-appearance-responsive-smoke.py
node --test tests/shared-appearance-contrast.test.cjs
```

The Chromium fixtures cover all eight mouse-drag directions, keyboard resizing, docking/undocking, viewport clamping, native position forwarding, themes, page reservation and exports. The responsive suite checks five viewport sizes, including 320×300. No external runtime libraries are introduced.

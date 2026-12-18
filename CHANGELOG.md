# Changelog

## Unreleased

## 0.5.0-rc.2 · Local candidate

- Show both panes by default. In narrow workspaces the tabs sit below the sheet. Pen and Eraser keep your current tab and respect collapsed panes.

## 0.5.0-rc.1 · Local candidate

- Use `newDocument()` to reset the sheet, view, tool and history while keeping brush settings and the panel layout.
- Set an optional `inputGuard` to lock drawing before an edit or a continuous spray sample.
- Show panels on demand in workspaces under 1200 px wide. Choose Done or press Escape to return to drawing. On small screens, find zoom, rotation and flip controls in Navigator.
- Select, move and transform pixels. Clipped strokes and region edits use document version 7. New drawings start with a white Paper layer. Earlier documents still load.
- Keep drawings reloadable after undoing the first layer edit, even when imported history explicitly names Layer 1.
- Honor independent size, opacity and flow pressure in Photoshop brushes. Preserve the orientation of Clip Studio Paint tips with an empty thickness control.
- Sample translucent ink with the current Paper opacity. Keep unfinished hex colors and brush test strokes through editor updates.
- Reuse preset previews and shared brush masks, allocate layer buffers only for visible content, and stabilize rotated ellipse replay.
- Manage up to 32 layers with visibility, opacity, names, ordering, thumbnails, layer locks and transparent pixel locks. Layer edits use document version 6 and the new `layer` change reason. Older drawings remain readable.
- Pan in the Navigator and follow the red outline of the current view as you zoom, rotate and flip the canvas.
- Toggle transparent ink with C and lock a preset to restore its settings when switching brushes.

## 0.4.0-rc.1 · Local candidate

- Pan with horizontal and vertical scrollbars or the wheel. Zoom around the pointer with Ctrl + wheel or Ctrl +/−.
- Preview the tip outline at the current zoom. Tiny brushes switch to a crosshair.
- Import and edit independent pressure and tilt curves for size, opacity and density. Adjust thickness with pressure and keep narrow calligraphy strokes smooth.
- Open Sub Tool Detail from the wrench or by double-clicking a preset. Test strokes, edit a pressure curve, pin settings and save per-preset defaults for the session.
- Add brush dynamics, multi-tip sequences, ink mixing, jitter, spray, texture, dual brushes, watercolor edges, taper and anti-overflow.
- Import more Clip Studio Paint settings and embedded previews, with notes for recognized approximations. CSP rendering and proprietary material data have compatibility limits.
- Advanced strokes use document and change-event version 5. Older documents still load. Hosts that check the version must accept 5 to handle advanced drawings.

## 0.3.0-rc.2 · Local candidate

- Drag an entire docked or floating pane above, below or between other panels. Its panel order and selected tabs stay intact.
- The color wheel shrinks before scrolling. Tabs stand out against darker headers, and the stepper arrows sit closer together.

## 0.3.0-rc.1 · Local candidate

- Fixed the oversized logo flash during startup. The playground header now has its final dimensions before JavaScript runs.
- **Breaking change** — Studio is the only interface. Removed the compact playground, toolbar and theme options. Remove the `workspace` and `fit` attributes from embeds and use CSS to size the element. Existing version 1–4 drawings still load.

## 0.2.0-rc.5 · Local candidate

- Made resize grips uniform at fractional display scales. Removed the panel toggle and its divider from the tools strip. On narrow screens, selecting a drawing tool opens its subtools.

## 0.2.0-rc.4 · Local candidate

- Added independent collapse arrows and three-line resize grips to pane headers. Drag the middle to move the pane. The tools pane also supports resizing from all four edges when floating.

## 0.2.0-rc.3 · Local candidate

- Separate zoom and rotation resets. Drag horizontally with Zoom to change magnification.
- Added Fill and Enclose and fill with per-tool settings. Version 4 saves the selected areas for undo, replay and PNG export.
- Added adjustable stabilization per pen and eraser preset and editable sliders with stepper buttons.
- Replaced the panel movement menu with draggable headers and pane grips. Resize docked or floating panes and widen the tool strip to wrap icons.

## 0.2.0-rc.2 · Local candidate

- Added precise insertion markers for tabs, stacked panels and toolbar groups. Reset panels also restores tool order.
- Added vertical flip and placed the redesigned Reset view control after both flip controls.
- Added a context menu to duplicate, rename, delete and reset pen and eraser presets.
- Added a Figure tool with lines, curves, closed shapes and lasso fill. Outlines remain version 2 strokes. Drawings with filled paths use version 3.

## 0.2.0-rc.1 · Local candidate

- Added an opt-in Studio workspace with dockable panels, tabs, view controls, a color wheel and a 40-size grid. Studio opens by default in the playground.
- Added editable presets, local Photoshop ABR and Clip Studio Paint SUT import, and version 2 stroke documents with shared sampled tips. See the README for supported variants and limits.
- Kept the compact layout and version 1 reader for existing sites. Version 2 drawings need this reader or newer.

## 0.1.0-rc.3 · Local candidate

- Added optional fit-to-panel sizing for fixed-height hosts and tightened the toolbar on narrow screens.

## 0.1.0-rc.2 · Local candidate

- Added standalone PNG export for saved documents with optional blank-image detection. The element API and document format are unchanged.

## 0.1.0-rc.1 · Local candidate

- Added a responsive 4:3 drawing canvas with pen pressure, fixed-width fallback, eraser, independent sizes, palette and custom colors.
- Added undoable clear, in-memory stroke history, version 1 document validation, PNG export and a host-controlled lock.
- Provided a framework-neutral custom element, TypeScript declarations, a Vite playground and plain HTML embedding.

Package versions follow semantic versioning. Document versions are independent. A future incompatible document format will need a new version and explicit migration guidance.

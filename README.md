# Sketchlet

A framework-neutral drawing surface for the browser. One custom element with a dockable Studio workspace, Shadow DOM and Canvas 2D. No runtime dependencies. Drawings stay in memory until the host retrieves them. There is no account, upload, network request, tracking or default storage.

## Develop locally

Use Node 24 and npm 11. From the repository root run the following commands.

```sh
npm ci
npx playwright install chromium firefox webkit
npm run dev
```

Open the local Vite URL. The playground consumes the built entry. Restart the dev command after library edits. Run individual checks with `npm run lint`, `npm run typecheck`, `npm test` (Vitest) and `npm run test:browser` (Playwright). `npm run build` generates ESM and declarations. `npm run build:demo` also creates a static playground in demo/dist. `npm run verify` runs all checks and builds. Check the package entry point and archive allowlist with `npm run check:package`. Inspect the release with `npm pack --dry-run`. The archive allowlist is package.json, README.md, LICENSE, dist/index.js (including styles), dist/index.d.ts and dist/contract.d.ts.

## Embed

This is a local MIT release candidate. To try it in a separate project, run `npm pack` here, then `npm install /path/to/sketchlet-0.4.0-rc.1.tgz` in the consumer. The unscoped npm identifier is provisional.

```html
<sketchlet-canvas label="Sketch your idea"></sketchlet-canvas>
<script type="module">
  import { registerSketchlet } from 'sketchlet'
  registerSketchlet()
  const pad = document.querySelector('sketchlet-canvas')
  pad.addEventListener('sketchlet-change', ({ detail }) => console.log(detail))
</script>
```

A bundler or import map resolves the bare package name. Call registerSketchlet() in a browser before using properties or methods. Repeated calls are safe.

## Studio

Every `<sketchlet-canvas>` opens in Studio. See `/plain.html` on the local Vite server for a minimal example. The element keeps brush files, layout preferences and drawings in memory only.

### Arrange the workspace

- Drag a panel tab over the left or right half of another tab. The red vertical line shows exactly where it will go, including within its own group. Drop on a shaded panel body to make the dragged tab first.
- Drag to the top or bottom edge of a panel. A red horizontal line shows where the new panel will go. Drop over the canvas to float, or at the outer left or right edge to dock. Escape cancels a drag.
- Grab the empty part of a tab header to move the whole tab group. Drag the empty middle of the top bar to move the entire pane. Drop on the red line to insert the entire stack into a dock or floating pane, keeping its order and active tabs. Dropping one dock onto the opposite outer edge swaps the two stacks. Dropping a floating pane on that edge adds it above the other panels.
- Click the double arrows on the left of a pane’s top bar to collapse it. Click again to restore its width. Drag the three vertical lines on the right to resize the pane, or focus the lines and use the left and right arrow keys.
- Drag the inner edge of a dock to change its width. Drag the divider between two panels to adjust their heights. Switching tabs keeps the panels in place. Each tab scrolls independently when its content overflows. Floating panes have four resize edges and a bottom-right corner grip. The brush size grid wraps with the pane. Shortening the Color panel shrinks the wheel down to 155 px before the panel scrolls.
- On desktop, drag the middle of the bar above the tools to float them or dock them beside either side of the drawing area. Drag the tool strip's inner edge to make room for multiple columns. In a wide strip, insert tools to the left or right of an icon.
- Drag a vertical toolbar icon above or below another tool. A thin line inserts it in that group. The thicker line on a separator or beyond the first or last tool creates a separate group. On a scrollable touch toolbar, hold a tool briefly before dragging. With a tool focused, use Alt + ↑/↓ to move it or Alt + Shift + ↑/↓ to create a group.
- Reset panels restores the initial layout and tool order. On narrow screens, select Pen, Eraser, Fill or Line and shape to open the pane. Use the tabs to reach Color, Sub Tool, Tool Property and Brush Size. Collapse the pane with its double arrows to return to the drawing.

### Navigator and layers

The right dock holds **Navigator** above **Layers**. On a phone, tap the stacked sheets in the canvas toolbar to open that dock. Tap again to dismiss it.

The Navigator shows the whole paper. When part of the paper is offscreen, a red outline follows the visible area, including rotation and flips. Drag inside the outline to pan or click elsewhere on the thumbnail to center that point. With the overview focused, use the arrow keys to pan or Home to center. The two sliders adjust zoom and rotation.

Blank drawings open with **Layer 1** selected above a white **Paper** layer. Draw on Layer 1 or add another drawing layer. Paper stays at the bottom and cannot receive brush strokes. Hide or delete it to see transparency on the canvas and in the Navigator. You can also rename Paper, lock it, or adjust its opacity. Reset restores both starting layers.

- Use the plus and trash buttons to add or delete a layer. New layers appear above the selection, up to 32 layers including Paper. One drawing layer always remains. Drag a drawing layer by its name or thumbnail and release at the red line to move it in one undo step. Hold near an edge to scroll a long list. On touchscreens, hold briefly before dragging a scrollable list. Escape or dropping outside the list cancels the move. The up and down buttons also reorder layers.
- Double-click a name or press F2 to rename it. Enter saves and Escape cancels. With a row focused, the arrow keys change selection, Alt + ↑/↓ moves that layer, and Delete removes it.
- Click the eye to toggle visibility. Drag **Opacity** to preview the layer at 0–100% and release to commit a single undo step. Press Escape during a drag to cancel.
- **Lock layer** protects the artwork from painting, erasing, clearing and deletion. **Lock transparent pixels** preserves the existing alpha, including partially transparent edges. You can recolor existing marks. Erasing and clearing are disabled while alpha is locked.
- Brushes, erasers, figures, fill boundaries and Clear operate on the selected layer. The eyedropper samples visible ink over Paper at its current opacity. Picking a fully transparent pixel leaves the current color unchanged. Undo and redo follow the drawing and layer edits together.

### Brush presets

With **Pen** or **Eraser** selected, choose **Sub Tool → New brush**, enter a name and click **Create**. Sketchlet selects a fresh round brush and opens **Sub Tool Detail**. Pens start at 6 px and erasers at 36 px, both with size controlled by pressure. Use **Duplicate** to start from an existing brush instead. Custom presets last for the current workspace session.

**Hard eraser** and **Soft eraser** start with pen pressure controlling size. **Marker** starts with pressure controlling both size and opacity, with a base opacity of 55%.

Select the checkerboard below the foreground and secondary colors, or press **C** on the canvas, to toggle **Transparent ink**. The current pen erases with its own tip, dynamics and texture. Choosing a color returns to painting. Your regular eraser keeps its own settings.

Click the padlock beside the brush editor or choose **Lock brush settings** from a preset's menu to remember the current settings for this session. You can still experiment. Switching to a different preset or between pen and eraser restores the locked settings. Unlock before switching to keep your changes. A duplicate starts unlocked.

Choose a preset in **Sub Tool**, then edit **Tool Property**. The size grid has 40 stops from 0.7 to 2000 px. Each preset remembers its size and settings while the workspace stays open. Opacity caps the whole stroke. Flow controls each dab. Hardness, spacing, roundness, angle and pressure change the tip and stroke. Right-click a pen or eraser preset, or focus it and press Shift + F10, to duplicate, rename, delete or reset it. A duplicate starts with independent copies of the current settings. Reset keeps the name. Deleting the selected preset selects a neighbor. The last pen and eraser are protected. Use the hue ring and inner saturation/brightness square, or paste a hex color. The arrow keys adjust the focused color control.

Drag a slider, edit its number, or use the stepper arrows. **Stabilization** smooths pen and eraser movement from 0 (off) to 100 (strongest). It preserves pressure and the stroke endpoint. Each preset remembers its own setting. The document stores the resulting coordinates so a saved sketch needs no input filter on replay.

### Sub Tool Detail

Double-click a pen or eraser preset, or select the wrench in **Sub Tool** or **Tool Property**. Drag the title bar to move the editor. Changes apply immediately to the selected preset. Draw on the preview strip to test a setting without changing the drawing or its undo history. **Reset preview** returns to the sample stroke. Large brushes are scaled to fit the strip.

Point to a setting or focus it for help. Toggle the eye beside a setting to show it in **Tool Property**. **Save as default** remembers the current preset settings and visible controls for this session. **Reset to default** restores that snapshot, or the starting preset if you haven't saved one. Escape closes the editor. To keep two variants, duplicate a preset before editing. Saving a drawing preserves the strokes, while the preset list and editor preferences last only until the workspace closes.

Use the button beside **Brush size** or **Opacity** in **Tool Property** or **Sub Tool Detail** to open its dynamics menu. The **Brush Size** panel has the same button. Check **Pen pressure**, **Tilt**, **Velocity** or **Random** to enable an input. Set a minimum as a percentage of the slider value. For example, a 60% minimum on a 50 px brush gives a 30 px diameter at zero curve output. Turning an input off preserves its limits and curve for later. Click outside or press Escape to close the menu.

Click the curve or an empty part of the graph to add a control point. Drag it in either direction to bend the smooth response line. Interior points stay between their neighbors. Drag a point outside the graph and release to remove it, or bring it back inside before releasing to keep it. The two endpoints move vertically and stay on the graph.

With a point focused, use the arrow keys to move it, Shift for larger steps, Insert to add a point, or Delete or Backspace to remove it. **Linear** resets the graph to two endpoints. **Soft** and **Firm** give you a starting bend.

In the dynamics menu, tilt runs from horizontal on the left to vertical on the right. Tilt can increase the maximum size or opacity up to 200% of its base value. Final opacity is capped at 100%. Density and thickness curves remain in **Brush tip**.

For a flat nib, set **Brush tip → Angle dynamics** to **Direction of line**. **Angle** offsets the tip from the stroke direction. **Random angle** adds variation around that angle, with 100% corresponding to ±180°. The cursor shows the base orientation. Sketchlet converts CSP horizontal thickness to its vertical scaling convention, so an imported nib can show −90° even when CSP shows 0°.

Choose **Ink → Compare density** to replace a pixel only when the incoming stroke is more opaque. **Stroke → Blend brush tips with Darken** controls overlap within the stroke. For a single ink color, overlapping impressions keep the strongest coverage. To vary texture with pen pressure, choose a texture, set its density above zero and enable **Apply by each plot**. A descending texture pressure curve reduces the grain as pressure rises.

The 19 categories follow the [Clip Studio Paint brush manual](https://help.clip-studio.com/en-us/manual_en/240_brushes/Customizing_brush_tools.htm). The links below open the corresponding CELSYS glossary pages. The controls and rendering described here are Sketchlet's.

| Category | What you can adjust in Sketchlet |
| --- | --- |
| [Brush Size][brush-b] | Diameter in drawing or screen space, a one-pixel floor, minimum pressure size, tilt, speed and random size. Linear, Soft and Firm are starting pressure curves. |
| [Ink][brush-i] | Opacity, blend mode, pressure, tilt, speed and random opacity. Choose Blend, Running or Blur to pick up existing color, then tune amount, density and stretch. |
| [Color Jitter][brush-c] | Random hue, saturation and brightness per impression or per stroke. |
| [Anti-aliasing][brush-a] | None, weak, medium or strong edge smoothing. |
| [Brush shape][brush-b] | Round, square, diamond or material. Copy shape settings from another preset independently of ink and correction. |
| [Brush tip][brush-b] | Load and reorder PNG masks, rotate or flip the tip, align it to movement or pen direction, and adjust hardness, thickness, flow and density dynamics. |
| [Spraying effect][brush-s] | Turn on spray, then adjust particle size, count, deviation and rotation. |
| [Stroke][brush-s] | Spacing and variation, continuous spraying while stationary, tip sequence, ribbon and darkening. |
| [Texture][brush-t] | Choose paper, canvas, noise or an image. Adjust density, scale, rotation, inversion, brightness, contrast, mode and anchoring. |
| [2 - Brush shape, Brush tip, Spraying effect, Stroke and Texture][brush-2] | Enable Dual brush in the first of these five sections. Combine a second mask with its own size, shape, hardness, angle, thickness, flow, scatter, spacing and grain. |
| [Watercolor edge][brush-w] | Raise the width above zero, then adjust rim opacity, darkness and blur. |
| [Erase][brush-e] | Switch to an eraser and tune opacity, hardness and flow on the selected layer. |
| [Correction][brush-c] | Stabilization strength and mode, speed adjustment, corner preservation and post-correction on release. |
| [Starting and ending][brush-s] | Set taper lengths as percentages of the completed stroke. Adjust the minimum diameter and optional opacity fade. |
| [Anti-overflow][brush-a] | Keep ink inside the connected region where the stroke begins. The boundary uses existing pixels, a color tolerance and area scaling. |

[brush-b]: https://help.clip-studio.com/en-us/manual_en/810_subtools/B.htm
[brush-i]: https://help.clip-studio.com/en-us/manual_en/810_subtools/I.htm
[brush-c]: https://help.clip-studio.com/en-us/manual_en/810_subtools/C.htm
[brush-a]: https://help.clip-studio.com/en-us/manual_en/810_subtools/A.htm
[brush-s]: https://help.clip-studio.com/en-us/manual_en/810_subtools/S.htm
[brush-t]: https://help.clip-studio.com/en-us/manual_en/810_subtools/T.htm
[brush-2]: https://help.clip-studio.com/en-us/manual_en/810_subtools/Number.htm
[brush-w]: https://help.clip-studio.com/en-us/manual_en/810_subtools/W.htm
[brush-e]: https://help.clip-studio.com/en-us/manual_en/810_subtools/E.htm

### Fill

Press **G** with the canvas focused or choose the bucket on the tools strip. Choose a mode in **Sub Tool** and adjust it in **Tool Property**.

- **Fill** paints the connected pixels matching the clicked color and transparency. Uncheck **Apply to connected pixels only** to match across the sheet.
- **Enclose and fill** uses a freehand loop. Draw around one or more closed areas and release. Regions crossing the loop stay untouched. Choose transparent pixels, include translucent pixels, or match all enclosed colors. Escape cancels the loop. Use **Lasso fill** under Line and shape when you want the loop itself painted.
- **Close gap** bridges small breaks in boundaries, with five levels in drawing pixels. **Tolerance** controls color and alpha matching. **Area scaling** grows or shrinks the mask by up to 10 pixels. Adjust opacity and anti-aliasing independently for each mode.

Both modes sample the single drawing surface at 1200 × 900, including previous fills and erasures. The display background is excluded. A fill is one undo step. Small gaps, very thin lines and soft edges can change the selected area. Undo and adjust the settings if a color spills.

### Lines and shapes

Select **Line and shape** on the vertical toolbar or press **U** with the canvas focused. Choose a figure in Sub Tool. Figures use the foreground color, the pen size for outlines and their own opacity in Tool Property. Preview a figure before committing. Escape discards the preview. Each completed figure counts as one stroke and one undo step.

- Drag a straight line, rectangle, ellipse or polygon. Hold Shift for 45° line steps or equal width and height. Closed shapes offer Fill, and polygons support 3–12 sides.
- For a curve, drag between endpoints and then click to set the bend. Bézier curves take two control points.
- Click points for a polyline or continuous curve. Double-click or press Enter to finish.
- Drag freehand with Lasso fill. Releasing closes and fills the path.

Changing tools, disabling drawing or disconnecting the widget discards unfinished figures. PNG exports and document snapshots contain completed figures only.

### Selections and Move

Choose **Selection area** (S) and pick a shape in **Sub Tool**. In **Tool Property**, choose Replace, Add, Subtract or Intersect and toggle anti-aliasing. A selection stays active when you switch tools or layers. It limits painting, erasing, shapes and fills. Press **Ctrl+D** to deselect, or click outside the outline with a selection tool in Replace mode.

| Subtool | Gesture in Sketchlet | Clip Studio Paint settings reference |
| --- | --- | --- |
| Lasso | Drag a freehand loop. Releasing closes the gap to the first point. | [Lasso input and snapping](https://help.clip-studio.com/en-us/manual_en/810_subtools/L.htm) |
| Rectangle | Drag from corner to corner. Hold Shift for a square. | [Figure settings](https://help.clip-studio.com/en-us/manual_en/810_subtools/F.htm) |
| Ellipse | Drag across the enclosing rectangle. Hold Shift for a circle. | [Shape operation and selection modes](https://help.clip-studio.com/en-us/manual_en/810_subtools/S.htm) |
| Polyline | Click corners. Double-click or return to the first corner to close. Delete backs up one point and Escape cancels the draft. | [Selection area tools](https://help.clip-studio.com/en-us/manual_en/330_selection/Selection_area.htm) |

The [selection launcher](https://help.clip-studio.com/en-us/manual_en/330_selection/Selection_Launcher.htm) follows the outline. Its eight buttons, from left to right, are **Deselect**, **Invert selected area**, **Delete**, **Delete outside selection**, **Cut and paste**, **Copy and paste**, **Scale and rotate**, and **Fill selection**. Fill uses the foreground color. Each paste puts selected content on a new active layer directly above its source, in the same position. Cut also clears that area on the source. Both actions stay inside the drawing and take one undo step.

Choose **Move layer** (V) and drag anywhere on the sheet to move the active layer. With a selection, only the selected pixels and the outline travel. Release to commit. Committed moves and transformations clip pixels beyond the sheet edges. Undo restores them. Locked or hidden layers cannot be edited, and transparent-pixel lock prevents moves, cuts and deletion. See CELSYS’s [layer operations](https://help.clip-studio.com/en-us/manual_en/180_layers/Basic_operations.htm) for the reference behavior.

**Scale and rotate** opens a box with eight handles. Drag inside to move, outside to rotate around the cross, or on a handle to resize. Proportions are preserved by default. Hold Shift to resize freely or to snap rotation to 45° increments. Ctrl-drag a corner to warp it independently or an edge handle to move both adjacent corners. Sketchlet keeps the four corners convex. The [transformation guide](https://help.clip-studio.com/en-us/manual_en/360_transform/Types_of_transformations.htm) and [Tool Settings palette](https://help.clip-studio.com/en-us/manual_en/360_transform/Transform_using_the_Tool_Settings_palette.htm) describe the corresponding CSP modes and settings.

Choose **OK** or press Enter to apply. Choose **Cancel** or press Escape to discard the preview. When you switch tools mid-transform, **Yes** applies the edit, **No** discards it, and **Cancel** keeps the current tool and preview. Until you apply, snapshots and exports keep the last committed pixels. Outlines and handles stay out of exported images.

### Studio shortcuts

Click the canvas, its gray surround or any panel to use drawing shortcuts. Clicking the Sketchlet site header returns shortcuts to the page. While editing text or a number, typing and undo/redo stay in the field. Use Command in place of Ctrl on Mac.

Pan, zoom and rotation can start on the sheet or its gray surround. Drawing, erasing, filling and sampling colors must start on the sheet. Zoom, pan, rotation and flipping affect the view only. Downloaded images retain the original orientation and dimensions.

Drag either scrollbar to pan, click the track to move a page, or focus a scrollbar and use the arrow keys, Page Up, Page Down, Home or End. Once the canvas has focus, the wheel pans vertically and Shift + wheel pans horizontally. Ctrl + wheel and the zoom shortcuts keep the point under the pointer in place until you reach the pan limits. A zoom drag anchors at its start. The toolbar buttons zoom around the center of the view.

The pen and eraser cursor shows the tip's nominal outline at the current zoom, including the angle and visible contours of imported masks. It switches to a thin crosshair when the on-screen diameter rounds to fewer than five CSS pixels. Rectangle, Ellipse and Polyline selection use that crosshair at every zoom. The parts of the tip outline or crosshair beyond the paper turn white without gaining a border. Lasso uses the loop icon with its tail at the pointer. Screen-size brushes keep a fixed on-screen diameter within the brush size limits.

| Action | Keys |
| --- | --- |
| Pen, eraser, eyedropper | B or P, E, I |
| Selection area, Move layer | S, V |
| Deselect, delete selected pixels | Ctrl D, Delete |
| Invert selection, transform selection | Ctrl Shift I, Ctrl T where the browser allows |
| Line and shape | U |
| Fill | G |
| Pan, zoom, rotate | H, Z, R. Drag horizontally to zoom or rotate. Right zooms in, left zooms out. |
| Reset zoom or rotation | Use the button next to the corresponding controls. Each preserves flips and the other setting. |
| Temporary pan or color sample | Hold Space and drag or drag with the middle mouse button. Alt-click to sample. |
| Zoom in, zoom out, reset view | Ctrl +, Ctrl −, Ctrl 0 or Escape to reset |
| Rotate by 15° | Comma or period |
| Mirror horizontally or vertically | M or Shift M |
| Decrease or increase brush size | [ or ] |
| Swap foreground and secondary colors | X |
| Toggle transparent ink | C |
| Undo drawing or layer edit | Ctrl Z |
| Redo the last undone edit | Ctrl Shift Z or Ctrl Y |
| Open the shortcut guide | ? |

### Import a brush

Use **Sub Tool → Import brush** to open a local file. Successful imports appear at the top of the pen list. Select a preset to draw with it. The importer accepts up to 32 MiB per file and 64 imported presets per workspace. It reads compatible shapes and settings. Proprietary brush engines can give different results.

- Photoshop `.abr` versions 1 and 2 and versions 6, 7, 9, and 10 with subversion 1 or 2 support computed shapes and sampled tips. Samples may be raw or PackBits grayscale at 8 or 16 bits. For supported descriptors, Sketchlet imports pen pressure for size, opacity and flow independently. When descriptors are unsupported the reader can fall back to the available tips. Mixed collections may yield only compatible entries.
- Clip Studio Paint `.sut` support reads compatible Node and Variant data, including size and pressure controls, ink, jitter, tip dynamics, spray, spacing, texture, dual brush, watercolor edges, correction, taper and boundary settings where recognized. Look for notes after import and at the bottom of the selected preset's detail sections. To replace missing or low-resolution artwork, load your own PNG in Brush tip, Texture or 2 - Brush tip.
- Sketchlet can read up to 16 primary tip previews, one secondary tip and one texture. Each mask uses up to 256 × 256 pixels. Some files reference CSP library assets or lack usable embedded PNG previews. Such brushes may use a substitute or fail to import. The reader limits decoding to 96 attempts and 24 million source pixels per file. Physical dimensions assume 350 dpi. Sketchlet preserves supported pressure and tilt control points and tightens automatic spacing for narrow tips.

**Compatibility limits.** The importer uses [public observations of the SUT format](https://github.com/CanderFlower/brush-bridge/blob/main/docs/formats/csp.md) and [additional field notes](https://github.com/sandyseacastle/brush-converters/blob/main/docs/csp-internals.md). Unknown fields may be skipped. Canvas 2D approximates CSP mixing, pressure response, ribbon deformation, particle placement, dual masks and edge effects. Fine material detail and color can be lost when using preview masks. Long segments or very dense strokes may use wider spacing. Sketchlet has no vector paths for eraser intersections, separate reference layers, multi-layer erasing, rulers or vector magnets. Compare a sample stroke in both applications before relying on an imported brush.

### Plain HTML

With the dev server running, open `/plain.html` for an example without a framework. Alternatively, run `npm run build:demo` and serve `demo/dist` as a static directory over HTTP, keeping the adjacent assets folder. For a single-file library integration in your own page use the snippet above with `import { registerSketchlet } from './index.js'` and serve the built library file next to the page.

### React and Next.js

In a client component such as `app/page.jsx`, register in an effect. The package imports without touching browser globals. No wrapper is required. Listen on the element and clean up the same listener when it unmounts.

```jsx
'use client'
import { useEffect, useRef, useState } from 'react'
import { registerSketchlet } from 'sketchlet'

export default function Page() {
  const pad = useRef(null)
  const [status, setStatus] = useState('Waiting for client')

  useEffect(() => {
    registerSketchlet()
    const element = pad.current
    element.penSize = 16
    const update = ({ detail }) => setStatus(detail.empty ? 'Empty' : 'Drawing')
    element.addEventListener('sketchlet-change', update)
    setStatus('Ready')
    return () => element.removeEventListener('sketchlet-change', update)
  }, [])

  return <main>
    <output>{status}</output>
    <button onClick={() => pad.current.setDisabled(!pad.current.disabled)}>
      Toggle lock
    </button>
    <sketchlet-canvas ref={pad} label="Sketch your idea" />
  </main>
}
```

### Theme

Studio fills the available width and defaults to 90vh in height. Set a CSS height on the element or use `--sketchlet-height`. The 4:3 sheet fits the area left by the panels and controls. Set the mat color for the space around the sheet. For histories that started without Paper, `--sketchlet-surface` sets the display background. New drawings use the white Paper layer and show a checkerboard wherever it is transparent.

```css
sketchlet-canvas {
  --sketchlet-height: 80vh;
  --sketchlet-mat: #24262a;
  --sketchlet-font: system-ui, sans-serif;
}
```

## Host API

The tag is typed as `SketchletCanvas`. Boolean `disabled` reflects attribute presence. `label` is the accessible name (default “Drawing canvas”). Both are reflected properties. Configure other settings through properties after registration.

| Property | Initial value | Accepted values |
| --- | --- | --- |
| tool | pen | pen or eraser |
| color | #202532 | #RRGGBB, normalized to lowercase |
| penSize | 6 | 0.7–2000 |
| eraserSize | 36 | 0.7–2000 |

Sizes are diameters in document units. The entire sketch scales with its container. Changes affect future strokes only. Invalid property assignments for these settings throw TypeError or RangeError. In **Color**, use the wheel, color picker, hex field or individual RGB values. Click a channel to enter a value from 0 to 255. Press Enter to apply it or Escape to cancel.

- `setDisabled(boolean)` locks or unlocks user controls and drawing. Host methods still work. Locking or disconnecting completes any active stroke. Reattaching the same instance retains state.
- `getDocument(): SketchDocument` returns an independent plain snapshot. `loadDocument(value: unknown): void` validates and replaces history atomically. Invalid documents throw and preserve the drawing. A valid load replaces any active stroke. Snapshots and PNGs include any active samples.
- `undo(): boolean` reverses one operation. `redo(): boolean` restores it. `clear(): boolean` adds an undoable boundary. These methods return false for a no-op. A new edit or a successful document load discards pending redos. The redo stack stays in memory and is excluded from snapshots. When undo or clear finishes an active stroke, a change listener that replaces or edits the history cancels the pending command. Load a document with empty operations for a hard reset.
- `exportPng({ width, height, background } = {}): Promise<Blob>` defaults to 1200 × 900 and includes Paper at its current visibility and opacity. With Paper hidden or absent, the background is transparent. Override Paper with `background: 'transparent'` or a #RRGGBB color. Supply a pair of positive integer pixel dimensions in 4:3, up to 2× intrinsic resolution and 4,000,000 pixels. Errors including bad options, missing context or failed encoding reject the promise. The display also caps DPR at 2 and area at 4,000,000 pixels.
- `sketchlet-change` bubbles and crosses shadow boundaries once per completed stroke, layer edit, active layer change, successful undo, redo, clear or valid load. Its `ChangeDetail` is `{ version: 1 | 2 | 3 | 4 | 5 | 6 | 7, reason: 'stroke' | 'layer' | 'undo' | 'redo' | 'clear' | 'load', empty: boolean }`. Bucket fills emit the stroke reason. Launcher edits and moves emit the layer reason. Changing just the selection outline emits no event. Empty means that no visible layer with positive opacity has painting operations since its last clear. For a pixel check after erasing use `skipEmpty` on snapshot export.

### Export a saved document

Use the browser function `exportDocumentPng(value, options)` without registering or mounting a canvas. This lets a page render a snapshot after the original element has been removed. It validates the same versioned input as `loadDocument` and accepts the dimensions and background from `exportPng`. A failed validation or encoding rejects the promise.

```js
import { exportDocumentPng } from 'sketchlet'

const snapshot = pad.getDocument()
const png = await exportDocumentPng(snapshot, {
  background: '#ffffff',
  skipEmpty: true,
})
if (png) console.log(png.size)
```

By default the result is a PNG Blob, including for a blank sheet. With `skipEmpty: true` the result is `null` if no ink remains at the requested resolution. This check runs before applying the background and can require reading pixels, so use it when exporting rather than during pointer input.

## Version 1

Empty documents and drawings saved with the original pen and eraser can use version 1. New freehand strokes include brush settings and use at least version 2.

```json
{
  "version": 1, "width": 1200, "height": 900,
  "operations": [
    { "type": "stroke", "tool": "pen", "size": 6, "color": "#202532",
      "samples": [[0.25, 0.25, 0.5], [0.75, 0.75, 0.5]] },
    { "type": "clear" }
  ]
}
```

Dimensions are fixed. Each stroke has at least one [x, y, pressure] triple of finite values in [0, 1], stored at float32 precision. Coordinates start at the upper left. The eraser ignores color. A pen stroke with a pressure spread of at least 0.05 uses diameter × (0.5 + pressure). Steady pens, mouse, touch and erasers use the selected diameter. Mouse, touch and unusable input use 0.5. History accepts up to 10,000 operations and 1,000,000 total samples. At capacity the widget stops accepting new strokes and shows a notice. Clear also needs one free operation. Undo to free space or export and reset. No history is silently evicted.

## Version 2

A document containing basic Studio strokes without advanced settings, filled paths or area fills uses version 2, including when those strokes precede a clear. Figure outlines use ordinary samples. Version 1 strokes and clear operations can coexist with Studio strokes. Undoing the last Studio stroke returns the drawing to version 1. Older version 1 readers need an upgrade to open version 2. Snapshots contain every setting needed to replay used brushes without the original brush files.

```json
{
  "version": 2, "width": 1200, "height": 900,
  "tips": [{ "width": 2, "height": 1, "alpha": "/wA=" }],
  "operations": [
    { "type": "stroke", "tool": "pen", "size": 75, "color": "#2855d9",
      "brush": { "opacity": 85, "flow": 60, "hardness": 90, "spacing": 25,
        "roundness": 80, "angle": -15, "pressure": true, "tip": 0 },
      "samples": [[0.25, 0.25, 0.5], [0.75, 0.75, 0.5]] }
  ]
}
```

A Studio stroke adds a `brush` object. Opacity, flow and roundness range from 1 to 100, hardness from 0 to 100, spacing from 1 to 500 percent of the nominal size, and angle from −180° to 180°. Pressure uses the same variation threshold as version 1 when enabled. A missing tip means an elliptical brush. Otherwise the tip is a zero-based index into the document’s shared `tips` array. Each entry stores row-major 8-bit alpha as canonical base64 with integer dimensions from 1 to 256. Total decoded tip data is capped at 4 MiB. Version 1 sample and history limits still apply.

## Version 3

A document with filled paths and no advanced strokes or area fills in history uses version 3. It retains the version 2 fields and adds optional `fill: true` on pen strokes with brush settings, no sampled tip, and at least three points. The renderer closes the path, uses the even-odd fill rule and applies brush opacity once. Older Sketchlet releases cannot read version 3. Undoing the last filled path returns the document to the earliest version that represents the remaining history.

## Version 4

A drawing with a bucket or enclosure fill and no advanced strokes in its history uses version 4. Earlier operations remain valid. Each `AreaFill` has `type: 'fill'`, a six-digit hex `color`, `opacity` from 1 to 100 and a nonempty `runs` array of flattened integer triples. Each triple stores a zero-based row-major starting pixel, a positive horizontal length and coverage from 1 to 255 on the intrinsic grid. Spans are ordered, disjoint and stay inside one row. Each span costs one sample against the document limit. Keeping the mask makes replay independent of zoom and later edits.

## Version 5

Drawings with advanced strokes use version 5. A stroke can include sparse `brush.detail` overrides (the exported TypeScript type `BrushDetail`), an unsigned 32-bit `brush.seed` for repeatable randomness, and optional `brush.extraTips`, `brush.textureTip` and `brush.dualTip` indices into the same mask table as `brush.tip`. The 4 MiB budget covers all masks together. The saved stroke includes the material data it needs for replay, independent of the source preset.

When a stroke uses motion, `stroke.motion` stores one flattened triple per sample in order — normalized tilt and speed (0 to 1 each), then pen azimuth in degrees (−180 to 180). Pen tilt and direction depend on device support. Constant-pressure input keeps a steady pressure response. Speed effects, random variation and taper can still change the width.

Mouse and touch strokes with tilt settings use `brush.detail.ignoreTilt` to bypass tilt response on replay. Older version 5 strokes that used the size pressure curve for opacity or density retain that response when loaded. New strokes store independent ink curves when needed.

Edited curves use flat arrays of input and output percentages, such as `[0, 0, 50, 75, 100, 100]`. Each curve holds 2 to 256 points with strictly increasing inputs from 0 to 100. The editor and renderer use quadratic Bézier segments joined at the midpoints between neighboring interior controls. Tilt data starts at upright. Existing five-value arrays keep their original piecewise linear response on replay.

### Version 6

New snapshots record `paper: true` to start replay with white Paper (id 0) below Layer 1 (id 1). This flag describes the starting stack even if a later operation removes Paper. Paper consumes no undo step and does not count as ink for `skipEmpty`. Without the flag, empty documents start with Paper and existing histories keep their original layer indices. Use `paper: false` to start with Layer 1 alone.

Layer edits add an `activeLayer` id to the document and `LayerChange` entries to its chronological operations. Each `add` allocates the next integer id and inserts the new layer above the referenced id. A `move` records the final position in `to`, counting from zero at the bottom. Other layer actions are `up`, `down`, `remove` and `set`. A `set` changes one of `name`, `opacity`, `visible`, `locked` or `alphaLock`. Selection is saved without consuming an undo step. Strokes, fills and clear operations target their `layer` id, defaulting to 1. Locking transparent pixels affects subsequent painting. Saved history retains deleted layers so deletion can be undone.

### Version 7

Selection edits add `RegionEdit` operations with `type: 'region'`, an optional layer id, an action of `erase`, `cut`, `copy` or `transform`, and coverage spans in the version 4 `runs` format. Delete outside stores the inverted mask. Cut and copy allocate a layer using the next id. A transform maps the mask’s bounding rectangle to four `quad` points in sheet pixels, starting at the top left and proceeding clockwise. Strokes can also record coverage spans in `clip`. Spans count toward the sample limit. The current marquee and unfinished gestures are transient.

This reader loads versions 1–7. Sketchlet writes the earliest version that can represent the remaining history after undo. Hosts that validate documents or change events should accept version 7 and the `layer` reason. Use PNG export for viewers with older readers.

## Browser and access targets

Minimum targets are Chrome and Edge 105, Android Chrome 105, Firefox 110, Safari and iOS Safari 16.4. These are design targets for native custom elements, Pointer Events, ResizeObserver and modern CSS. Coalesced events are optional. Browser automation covers current Playwright Chromium, Firefox and WebKit engines. Real mobile and pen hardware require separate checks.

Toolbar actions and settings support the keyboard. Moving panes and adjusting their height requires a pointer. Canvas shortcuts stay within the focused Sketchlet instance. Drawing needs a pointing device. Hosts should provide an alternate workflow where needed.

## License

MIT © 2026 Sketchlet contributors.

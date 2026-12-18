# Using Sketchlet Studio

[Sketchlet](../README.md) · [Studio](studio.md) · [Integration](integration.md) · [Document format](document-format.md)

[Workspace](#arrange-the-workspace) · [Layers](#navigator-and-layers) · [Brushes](#brush-presets) · [Selection](#selections-and-move) · [Shortcuts](#studio-shortcuts) · [Import](#import-a-brush)

Every `<sketchlet-canvas>` opens in Studio. See `/plain.html` on the local Vite server for a minimal example. The element keeps brush files, layout preferences and drawings in memory only.

## Arrange the workspace

- Drag a panel tab over the left or right half of another tab. The red vertical line shows exactly where it will go, including within its own group. Drop on a shaded panel body to make the dragged tab first.
- Drag to the top or bottom edge of a panel. A red horizontal line shows where the new panel will go. Drop over the canvas to float, or at the outer left or right edge to dock. Escape cancels a drag.
- Grab the empty part of a tab header to move the whole tab group. Drag the empty middle of the top bar to move the entire pane. Drop on the red line to insert the entire stack into a dock or floating pane, keeping its order and active tabs. Dropping one dock onto the opposite outer edge swaps the two stacks. Dropping a floating pane on that edge adds it above the other panels.
- Click the double arrows on the left of a pane’s top bar to collapse it. Click again to restore its width. Drag the three vertical lines on the right to resize the pane, or focus the lines and use the left and right arrow keys.
- Drag the inner edge of a dock to change its width. Drag the divider between two panels to adjust their heights. Switching tabs keeps the panels in place. Each tab scrolls independently when its content overflows. Floating panes have four resize edges and a bottom-right corner grip. The brush size grid wraps with the pane. Shortening the Color panel shrinks the wheel down to 155 px before the panel scrolls.
- On desktop, drag the middle of the bar above the tools to float them or dock them beside either side of the drawing area. Drag the tool strip's inner edge to make room for multiple columns. In a wide strip, insert tools to the left or right of an icon.
- Drag a vertical toolbar icon above or below another tool. A thin line inserts it in that group. The thicker line on a separator or beyond the first or last tool creates a separate group. On a scrollable touch toolbar, hold a tool briefly before dragging. With a tool focused, use Alt + ↑/↓ to move it or Alt + Shift + ↑/↓ to create a group.
- Reset panels restores the initial layout and tool order. Below 1080 px of workspace width, panels open over the sheet. Select Pen, Eraser, Fill, Selection area or Line and shape for tool settings. Select Navigator and layers to control the view or edit layers. Choose Done or press Escape to return to the sheet. Below 660 px the zoom, rotation and flip buttons live in Navigator.

## Navigator and layers

The right dock holds **Navigator** above **Layers**. On a phone, tap the stacked sheets in the canvas toolbar to open that dock. Tap again to dismiss it.

The Navigator shows the whole paper. When part of the paper is offscreen, a red outline follows the visible area, including rotation and flips. Drag inside the outline to pan or click elsewhere on the thumbnail to center that point. With the overview focused, use the arrow keys to pan or Home to center. The two sliders adjust zoom and rotation.

Blank drawings open with **Layer 1** selected above a white **Paper** layer. Draw on Layer 1 or add another drawing layer. Paper stays at the bottom and cannot receive brush strokes. Hide or delete it to see transparency on the canvas and in the Navigator. You can also rename Paper, lock it, or adjust its opacity. Reset restores both starting layers.

- Use the plus and trash buttons to add or delete a layer. New layers appear above the selection, up to 32 layers including Paper. One drawing layer always remains. Drag a drawing layer by its name or thumbnail and release at the red line to move it in one undo step. Hold near an edge to scroll a long list. On touchscreens, hold briefly before dragging a scrollable list. Escape or dropping outside the list cancels the move. The up and down buttons also reorder layers.
- Double-click a name or press F2 to rename it. Enter saves and Escape cancels. With a row focused, the arrow keys change selection, Alt + ↑/↓ moves that layer, and Delete removes it.
- Click the eye to toggle visibility. Drag **Opacity** to preview the layer at 0–100% and release to commit a single undo step. Press Escape during a drag to cancel.
- **Lock layer** protects the artwork from painting, erasing, clearing and deletion. **Lock transparent pixels** preserves the existing alpha, including partially transparent edges. You can recolor existing marks. Erasing and clearing are disabled while alpha is locked.
- Brushes, erasers, figures, fill boundaries and Clear operate on the selected layer. The eyedropper samples visible ink over Paper at its current opacity. Picking a fully transparent pixel leaves the current color unchanged. Undo and redo follow the drawing and layer edits together.

## Brush presets

With **Pen** or **Eraser** selected, choose **Sub Tool → New brush**, enter a name and click **Create**. Sketchlet selects a fresh round brush and opens **Sub Tool Detail**. Pens start at 6 px and erasers at 36 px, both with size controlled by pressure. Use **Duplicate** to start from an existing brush instead. Custom presets last for the current workspace session.

**Hard eraser** and **Soft eraser** start with pen pressure controlling size. **Marker** starts with pressure controlling both size and opacity, with a base opacity of 55%.

Select the checkerboard below the foreground and secondary colors, or press **C** on the canvas, to toggle **Transparent ink**. The current pen erases with its own tip, dynamics and texture. Choosing a color returns to painting. Your regular eraser keeps its own settings.

Click the padlock beside the brush editor or choose **Lock brush settings** from a preset's menu to remember the current settings for this session. You can still experiment. Switching to a different preset or between pen and eraser restores the locked settings. Unlock before switching to keep your changes. A duplicate starts unlocked.

Choose a preset in **Sub Tool**, then edit **Tool Property**. The size grid has 40 stops from 0.7 to 2000 px. Each preset remembers its size and settings while the workspace stays open. Opacity caps the whole stroke. Flow controls each dab. Hardness, spacing, roundness, angle and pressure change the tip and stroke. Right-click a pen or eraser preset, or focus it and press Shift + F10, to duplicate, rename, delete or reset it. A duplicate starts with independent copies of the current settings. Reset keeps the name. Deleting the selected preset selects a neighbor. The last pen and eraser are protected. Use the hue ring and inner saturation/brightness square, or paste a hex color. The arrow keys adjust the focused color control.

Drag a slider, edit its number, or use the stepper arrows. **Stabilization** smooths pen and eraser movement from 0 (off) to 100 (strongest). It preserves pressure and the stroke endpoint. Each preset remembers its own setting. The document stores the resulting coordinates so a saved sketch needs no input filter on replay.

## Sub Tool Detail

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

## Fill

Press **G** with the canvas focused or choose the bucket on the tools strip. Choose a mode in **Sub Tool** and adjust it in **Tool Property**.

- **Fill** paints the connected pixels matching the clicked color and transparency. Uncheck **Apply to connected pixels only** to match across the sheet.
- **Enclose and fill** uses a freehand loop. Draw around one or more closed areas and release. Regions crossing the loop stay untouched. Choose transparent pixels, include translucent pixels, or match all enclosed colors. Escape cancels the loop. Use **Lasso fill** under Line and shape when you want the loop itself painted.
- **Close gap** bridges small breaks in boundaries, with five levels in drawing pixels. **Tolerance** controls color and alpha matching. **Area scaling** grows or shrinks the mask by up to 10 pixels. Adjust opacity and anti-aliasing independently for each mode.

Both modes sample the single drawing surface at 1200 × 900, including previous fills and erasures. The display background is excluded. A fill is one undo step. Small gaps, very thin lines and soft edges can change the selected area. Undo and adjust the settings if a color spills.

## Lines and shapes

Select **Line and shape** on the vertical toolbar or press **U** with the canvas focused. Choose a figure in Sub Tool. Figures use the foreground color, the pen size for outlines and their own opacity in Tool Property. Preview a figure before committing. Escape discards the preview. Each completed figure counts as one stroke and one undo step.

- Drag a straight line, rectangle, ellipse or polygon. Hold Shift for 45° line steps or equal width and height. Closed shapes offer Fill, and polygons support 3–12 sides.
- For a curve, drag between endpoints and then click to set the bend. Bézier curves take two control points.
- Click points for a polyline or continuous curve. Double-click or press Enter to finish.
- Drag freehand with Lasso fill. Releasing closes and fills the path.

Changing tools, disabling drawing or disconnecting the widget discards unfinished figures. PNG exports and document snapshots contain completed figures only.

## Selections and Move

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

## Studio shortcuts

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

## Import a brush

Use **Sub Tool → Import brush** to open a local file. Successful imports appear at the top of the pen list. Select a preset to draw with it. The importer accepts up to 32 MiB per file and 64 imported presets per workspace. It reads compatible shapes and settings. Proprietary brush engines can give different results.

- Photoshop `.abr` versions 1 and 2 and versions 6, 7, 9, and 10 with subversion 1 or 2 support computed shapes and sampled tips. Samples may be raw or PackBits grayscale at 8 or 16 bits. For supported descriptors, Sketchlet imports pen pressure for size, opacity and flow independently. When descriptors are unsupported the reader can fall back to the available tips. Mixed collections may yield only compatible entries.
- Clip Studio Paint `.sut` support reads compatible Node and Variant data, including size and pressure controls, ink, jitter, tip dynamics, spray, spacing, texture, dual brush, watercolor edges, correction, taper and boundary settings where recognized. Look for notes after import and at the bottom of the selected preset's detail sections. To replace missing or low-resolution artwork, load your own PNG in Brush tip, Texture or 2 - Brush tip.
- Sketchlet can read up to 16 primary tip previews, one secondary tip and one texture. Each mask uses up to 256 × 256 pixels. Some files reference CSP library assets or lack usable embedded PNG previews. Such brushes may use a substitute or fail to import. The reader limits decoding to 96 attempts and 24 million source pixels per file. Physical dimensions assume 350 dpi. Sketchlet preserves supported pressure and tilt control points and tightens automatic spacing for narrow tips.

**Compatibility limits.** The importer uses [public observations of the SUT format](https://github.com/CanderFlower/brush-bridge/blob/main/docs/formats/csp.md) and [additional field notes](https://github.com/sandyseacastle/brush-converters/blob/main/docs/csp-internals.md). Unknown fields may be skipped. Canvas 2D approximates CSP mixing, pressure response, ribbon deformation, particle placement, dual masks and edge effects. Fine material detail and color can be lost when using preview masks. Long segments or very dense strokes may use wider spacing. Sketchlet has no vector paths for eraser intersections, separate reference layers, multi-layer erasing, rulers or vector magnets. Compare a sample stroke in both applications before relying on an imported brush.

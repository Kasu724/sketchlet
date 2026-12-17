# Drawing document format

[Sketchlet](../README.md) · [Studio](studio.md) · [Integration](integration.md) · [Document format](document-format.md)

A [SketchDocument](../src/contract.ts) contains the sheet dimensions and a chronological list of operations. Use [getDocument and loadDocument](integration.md#host-api) to save and restore a drawing. Store the whole snapshot, including any shared brush tips. The version describes the features the drawing uses, independent of the package version.

| Version | Adds |
| --- | --- |
| [1](#version-1) | Basic pen, eraser and clear |
| [2](#version-2) | Studio brushes and imported tips |
| [3](#version-3) | Filled paths |
| [4](#version-4) | Area fills |
| [5](#version-5) | Advanced brush settings and motion |
| [6](#version-6) | Layers |
| [7](#version-7) | Selections and transforms |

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

## Version 6

New snapshots record `paper: true` to start replay with white Paper (id 0) below Layer 1 (id 1). This flag describes the starting stack even if a later operation removes Paper. Paper consumes no undo step and does not count as ink for `skipEmpty`. Without the flag, empty documents start with Paper and existing histories keep their original layer indices. Use `paper: false` to start with Layer 1 alone.

Layer edits add an `activeLayer` id to the document and `LayerChange` entries to its chronological operations. Each `add` allocates the next integer id and inserts the new layer above the referenced id. A `move` records the final position in `to`, counting from zero at the bottom. Other layer actions are `up`, `down`, `remove` and `set`. A `set` changes one of `name`, `opacity`, `visible`, `locked` or `alphaLock`. Selection is saved without consuming an undo step. Strokes, fills and clear operations target their `layer` id, defaulting to 1. Locking transparent pixels affects subsequent painting. Saved history retains deleted layers so deletion can be undone.

## Version 7

Selection edits add `RegionEdit` operations with `type: 'region'`, an optional layer id, an action of `erase`, `cut`, `copy` or `transform`, and coverage spans in the version 4 `runs` format. Delete outside stores the inverted mask. Cut and copy allocate a layer using the next id. A transform maps the mask’s bounding rectangle to four `quad` points in sheet pixels, starting at the top left and proceeding clockwise. Strokes can also record coverage spans in `clip`. Spans count toward the sample limit. The current marquee and unfinished gestures are transient.

This reader loads versions 1–7. Sketchlet writes the earliest version that can represent the remaining history after undo. Hosts that validate documents or change events should accept version 7 and the `layer` reason. Use PNG export for viewers with older readers.

# Embed Sketchlet

[Sketchlet](../README.md) · [Studio](studio.md) · [Integration](integration.md) · [Document format](document-format.md)

## Install from a checkout

After [setting up the repository](../README.md#run-locally), run `npm pack` in its root. Install the resulting archive in your app with `npm install /path/to/sketchlet-0.5.0-rc.1.tgz`, substituting the filename printed by npm. The registry name is provisional.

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

## Plain HTML

With the dev server running, open `/plain.html` for an example without a framework. Alternatively, run `npm run build:demo` and serve `demo/dist` as a static directory over HTTP, keeping the adjacent assets folder. For a single-file library integration in your own page use the snippet above with `import { registerSketchlet } from './index.js'` and serve the built library file next to the page.

## React and Next.js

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

## Theme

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
- `inputGuard` is an optional synchronous function. Return `false` to lock the element before the next user edit or stationary spray sample. For example, set `pad.inputGuard = () => performance.now() < endTime` for an expiring edit window. Keep the check fast and free of side effects. The host still decides when to take a snapshot. Set a new guard or clear it with `undefined` before unlocking.
- `getDocument(): SketchDocument` returns an independent plain snapshot. `loadDocument(value: unknown): void` validates and replaces history atomically. Invalid documents throw and preserve the drawing. A valid load replaces any active stroke. Snapshots and PNGs include any active samples.
- `newDocument(): void` starts a blank sheet with white Paper and a writable Layer 1. It discards active strokes and selections, clears undo and redo, closes temporary panels and dialogs, fits the view and selects the pen with transparent ink turned off. The foreground color, brush presets, panel layout and lock state carry over. Switching from a locked eraser preset restores its saved settings as usual. This emits one `load` change. Use `loadDocument` to replace history while keeping the current view and tool.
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

## Browser and access targets

Minimum targets are Chrome and Edge 105, Android Chrome 105, Firefox 110, Safari and iOS Safari 16.4. These are design targets for native custom elements, Pointer Events, ResizeObserver and modern CSS. Coalesced events are optional. Browser automation covers current Playwright Chromium, Firefox and WebKit engines. Real mobile and pen hardware require separate checks.

Toolbar actions and settings support the keyboard. Moving panes and adjusting their height requires a pointer. Canvas shortcuts stay within the focused Sketchlet instance. Drawing needs a pointing device. Hosts should provide an alternate workflow where needed.

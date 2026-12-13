# Sketchlet

A framework-neutral drawing surface for the browser. One custom element, a Shadow DOM toolbar and Canvas 2D. No runtime dependencies. Drawings stay in memory until the host retrieves them. There is no account, upload, network request, tracking or default storage.

## Develop locally

Use Node 24 and npm 11. From the repository root run the following commands.

```sh
npm ci
npx playwright install chromium firefox webkit
npm run dev
```

Open the local Vite URL. The playground consumes the built entry. Restart the dev command after library edits. Run individual checks with `npm run lint`, `npm run typecheck`, `npm test` (Vitest) and `npm run test:browser` (Playwright). `npm run build` generates ESM and declarations. `npm run build:demo` also creates a static playground in demo/dist. `npm run verify` runs all checks and builds. Check the package entry point and archive allowlist with `npm run check:package`. Inspect the release with `npm pack --dry-run`. The archive allowlist is package.json, README.md, LICENSE, dist/index.js (including styles), dist/index.d.ts and dist/contract.d.ts.

## Embed

This is a local MIT release candidate. To try it in a separate project, run `npm pack` here, then `npm install /path/to/sketchlet-0.1.0-rc.3.tgz` in the consumer. The unscoped npm identifier is provisional.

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

By default the canvas fills the available width. In a fixed-height panel, set a definite height on the element and use `<sketchlet-canvas fit="contain" style="height: 480px"></sketchlet-canvas>`. The toolbar takes the space it needs and the 4:3 canvas fits the remaining area. Allow enough room for the controls to wrap. Set `--sketchlet-mat` to style the margins outside the drawing area. Constrain its parent to set a maximum. Inherited custom properties can theme the open Shadow DOM. Keep text and focus indicators legible. Surface color is a display preference and never becomes an export background automatically.

```css
sketchlet-canvas {
  --sketchlet-accent: #00675e;
  --sketchlet-border: #d8d9d3;
  --sketchlet-radius: 12px;
  --sketchlet-gap: 10px;
  --sketchlet-font: system-ui, sans-serif;
  --sketchlet-surface: #fffefa;
}
```

## Host API

The tag is typed as `SketchletCanvas`. Boolean `disabled` reflects attribute presence. `label` is the accessible name (default “Drawing canvas”). Both are reflected properties. Configure other settings through properties after registration.

| Property | Initial value | Accepted values |
| --- | --- | --- |
| tool | pen | pen or eraser |
| color | #202532 | #RRGGBB, normalized to lowercase |
| penSize | 6 | integer 1–48 |
| eraserSize | 36 | integer 4–120 |

Sizes are diameters in document units. The entire sketch scales with its container. Changes affect future strokes only. Invalid property assignments for these settings throw TypeError or RangeError. The palette offers Ink, Blue, Teal, Red, Amber and Violet plus a custom picker.

- `setDisabled(boolean)` locks or unlocks user controls and drawing. Host methods still work. Locking or disconnecting completes any active stroke. Reattaching the same instance retains state.
- `getDocument(): SketchDocument` returns an independent plain snapshot. `loadDocument(value: unknown): void` validates and replaces history atomically. Invalid documents throw and preserve the drawing. A valid load replaces any active stroke. Snapshots and PNGs include any active samples.
- `undo(): boolean` removes the last stroke or clear. `clear(): boolean` adds an undoable boundary. Both return false for a no-op. When either finishes an active stroke, a change listener that replaces or edits the history cancels the pending command. Load a document with empty operations for a hard reset.
- `exportPng({ width, height, background } = {}): Promise<Blob>` defaults to transparent 1200 × 900. Supply a pair of positive integer pixel dimensions in 4:3, up to 2× intrinsic resolution and 4,000,000 pixels. Use 'transparent' or a #RRGGBB background. Errors including bad options, missing context or failed encoding reject the promise. The display also caps DPR at 2 and area at 4,000,000 pixels.
- `sketchlet-change` bubbles and crosses shadow boundaries once per completed stroke, successful undo, clear or valid load. Its `ChangeDetail` is `{ version: 1, reason: 'stroke' | 'undo' | 'clear' | 'load', empty: boolean }`. Empty means no pen operations since the last clear, independent of how much ink was erased.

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

## Browser and access targets

Minimum targets are Chrome and Edge 105, Android Chrome 105, Firefox 110, Safari and iOS Safari 16.4. These are design targets for native custom elements, Pointer Events, ResizeObserver and modern CSS. Coalesced events are optional. Browser automation covers current Playwright Chromium, Firefox and WebKit engines. Real mobile and pen hardware require separate checks.

Controls support the keyboard. Ctrl/Cmd+Z is scoped to widget focus outside editable controls. Drawing needs a pointing device. Hosts should provide an alternate workflow where needed.

## License

MIT © 2026 Sketchlet contributors.

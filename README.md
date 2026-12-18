# Sketchlet

[![CI](https://github.com/Kasu724/sketchlet/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Kasu724/sketchlet/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Sketchlet is a drawing studio you can embed in a web page with one custom element. Draw with a mouse, touch, or a pressure-sensitive pen. Save an editable drawing as JSON or export the visible artwork as a PNG.

![Sketchlet Studio showing a layered mountain lake illustration, brush controls, Navigator and Layers](guides/assets/studio.png)

[Run locally](#run-locally) · [Embed Sketchlet](#embed-sketchlet) · [Studio guide](guides/studio.md) · [Contribute](CONTRIBUTING.md)

## What you can do

- **Draw and tune brushes.** Adjust pressure and tilt curves, stabilization, texture, and spacing. Import compatible Clip Studio Paint `.sut` and Photoshop `.abr` brushes. [Import limits](guides/studio.md#import-a-brush) explain how settings and previews translate.
- **Work in layers.** Draw over white Paper, hide it for transparency, lock pixels, change opacity, or drag layers to reorder them.
- **Edit a region.** Select with a lasso, rectangle, ellipse, or polyline. Move, fill, copy, scale, rotate, or warp the selection.
- **Navigate the sheet.** Zoom around the pointer, rotate or flip the view, and drag the Navigator outline to pan.

Sketchlet uses TypeScript, Canvas 2D, and Shadow DOM. The library has **zero runtime dependencies**. Drawing and brush processing happen in the browser. The playground keeps work in memory, so download your PNG before closing or reloading the tab. An embedding app can also save the editable history.

## Run locally

Use Node.js 24 and npm 11. No accounts, API keys, or backend services are required.

```sh
git clone https://github.com/Kasu724/sketchlet.git
cd sketchlet
npm ci
npm run dev
```

Open the URL printed by Vite. Visit `/plain.html` on the same server for a minimal embed. The demo uses the built library, so restart the dev command or run `npm run build` after editing `src/`.

## Embed Sketchlet

From the repository root, run `npm pack`. In your app, install the resulting archive with `npm install /path/to/sketchlet-0.5.0-rc.2.tgz`. Use the filename npm printed. This release candidate uses a provisional package name.

With a bundler such as Vite, register the element in the browser and listen for edits.

```html
<sketchlet-canvas label="Sketch a landscape"></sketchlet-canvas>
<output id="status">Ready</output>

<script type="module">
  import { registerSketchlet } from 'sketchlet'

  registerSketchlet()
  const pad = document.querySelector('sketchlet-canvas')
  const status = document.querySelector('#status')
  pad.addEventListener('sketchlet-change', ({ detail }) => {
    status.textContent = detail.empty ? 'Empty drawing' : 'Drawing changed'
  })
</script>
```

| I want to… | Start here |
| --- | --- |
| Learn the tools and shortcuts | [Studio guide](guides/studio.md) |
| Integrate with plain HTML, React, or Next.js | [Embedding guide and API](guides/integration.md) |
| Save and restore drawings across versions | [Document format](guides/document-format.md) |
| See what changed | [Changelog](CHANGELOG.md) |

## Run the checks

```sh
npx playwright install chromium firefox webkit
npm run verify
```

For individual checks, use `npm run lint`, `npm run typecheck`, `npm test`, or `npm run test:browser`. On Linux, use `npx playwright install --with-deps chromium firefox webkit` to install browser system dependencies.

| Command | Result |
| --- | --- |
| `npm run build` | ESM library and TypeScript declarations in `dist/` |
| `npm run build:demo` | Static playground and plain HTML example in `demo/dist/` |
| `npm run check:package` | Build, check the package file list and public exports, and report bundle size |
| `npm pack --dry-run` | Preview the npm archive |

## Contribute

[Report a bug or suggest a feature](https://github.com/Kasu724/sketchlet/issues/new/choose), improve a guide, or send a focused pull request. The [contribution guide](CONTRIBUTING.md) maps the source tree and explains how to test a change.

[Code of conduct](CODE_OF_CONDUCT.md) · [Security reporting](SECURITY.md) · [Maintainer guide](guides/maintaining.md)

## License

[MIT](LICENSE) © 2026 Sketchlet contributors.

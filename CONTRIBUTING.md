# Contributing to Sketchlet

Bug reports, documentation edits, and small fixes are welcome. If you’re new to the project, try the playground and look for an issue you can reproduce. For a substantial feature or a change to the public API or drawing format, open an issue to discuss the proposed behavior before investing in the implementation.

Report bugs through [GitHub Issues](https://github.com/Kasu724/sketchlet/issues). Include the browser and OS, steps to reproduce, and what you expected to happen. For drawing or brush issues, mention the tool, relevant settings, and input device. Include a small example you have permission to share. Send security reports through the process in [SECURITY.md](SECURITY.md). The [code of conduct](CODE_OF_CONDUCT.md) applies to project conversations and contributions.

## Set up the playground

Install Node.js 24 and npm 11. Fork [Kasu724/sketchlet](https://github.com/Kasu724/sketchlet), then replace `YOUR_GITHUB_NAME` with your account name in the clone URL.

```sh
git clone https://github.com/YOUR_GITHUB_NAME/sketchlet.git
cd sketchlet
git switch -c describe-your-change
npm ci
npm run dev
```

Open the local URL printed by Vite. The playground imports the built library from `dist`, so restart `npm run dev` or run `npm run build` after editing `src/`. Use `/plain.html` on the same server to check the component embedded in a minimal host page.

Install the Playwright browsers before running browser tests. On Linux, add `--with-deps` if the required system libraries are missing.

```sh
npx playwright install chromium firefox webkit
```

## Find the code you need

| Path | What belongs here |
| --- | --- |
| [`src/index.ts`](src/index.ts), [`src/contract.ts`](src/contract.ts) | Registration, export helpers, public types, and the drawing document contract |
| [`src/core/`](src/core/) | Input samples, brush rendering, selections, history, layers, and PNG export |
| [`src/element/`](src/element/) | The custom element, Shadow DOM controls, canvas navigation, and Studio panels |
| [`src/brushes/`](src/brushes/) | Photoshop ABR and Clip Studio Paint SUT importers |
| [`demo/`](demo/) | The playground and plain HTML example, both using the public package interface |
| [`tests/`](tests/), [`tests/browser/`](tests/browser/) | Vitest unit tests and Playwright browser tests |

For behavior and compatibility details, see the [Studio guide](guides/studio.md), [integration guide](guides/integration.md), and [drawing document format](guides/document-format.md).

## Make and check a change

- Keep changes focused and follow the surrounding TypeScript and CSS style. Sketchlet uses Canvas 2D and native web components, with zero runtime dependencies. If a change affects package size, memory, or input latency, explain the tradeoff and include a small measurement where practical.
- Preserve saved drawing compatibility. For changes to input, brushes, or rendering, check that live drawing, undo and redo, resize, save and reload, and PNG export agree where applicable. For pen-sensitive changes, identify the hardware and browser you used for manual testing. Simulated pointer tests cover application behavior, and a physical stylus can verify pressure and tilt from the device.
- For UI changes, check keyboard access, visible focus, accessible control names, a narrow viewport, and interaction with the surrounding host page.
- Prefer synthetic brush files or drawings for fixtures. Include third-party material only if its license permits redistribution and include any required attribution. Keep personal drawings, credentials, and generated build output out of the pull request.

Run focused tests while you work. These commands use the drawing tests as examples.

```sh
npm run test -- tests/drawing.test.ts
npm run test:browser -- --project=chromium tests/browser/drawing.spec.ts
```

Run `npm run verify` for lint, TypeScript checks, unit tests, production builds, the Chromium, Firefox, and WebKit browser suites, and a package-content check. CI checks pull requests and pushes to `main`.

## Open a pull request

Push your branch to your fork and open a pull request against `main` in [Kasu724/sketchlet](https://github.com/Kasu724/sketchlet). Explain what changed and why, link the related issue if there is one, and list the checks you ran. Include a screenshot or short recording for visible changes where it helps explain the behavior. Mention any manual checks still needed so reviewers can reproduce them.

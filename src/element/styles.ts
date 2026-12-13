export const styles = `
  :host {
    --accent: var(--sketchlet-accent, #00675e);
    --border: var(--sketchlet-border, #d5dbd8);
    --radius: var(--sketchlet-radius, 10px);
    --gap: var(--sketchlet-gap, 12px);
    --surface: var(--sketchlet-surface, #fff);
    --tint: #eaf4f1;
    display: block;
    min-inline-size: 0;
    color: #252f2c;
    font-family: var(--sketchlet-font, inherit);
  }

  .pad {
    container-type: inline-size;
    border-radius: var(--radius);
    overflow: clip;
    position: relative;
  }

  .pad::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    border: 1px solid var(--border);
    border-radius: inherit;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px var(--gap);
    padding: 6px 9px;
    border-block-end: 1px solid var(--border);
    background: #f9faf9;

    font-size: 14px;
    line-height: 1.3;
  }

  @supports (color: color-mix(in srgb, black, white)) {
    :host { --tint: color-mix(in srgb, var(--accent) 9%, #fff) }
    .toolbar { background: color-mix(in srgb, var(--surface) 92%, #bfc8c3) }
  }

  .tools, .size, .colors, .actions {
    display: flex;
    align-items: center;
  }

  .tools, .actions {
    flex-wrap: wrap;
    gap: 2px;
  }

  .size {
    flex: 0 1 206px;
    min-inline-size: 0;
    gap: 8px;
    min-block-size: 40px;
  }

  .size > span:first-child {
    font-weight: 550;
    color: #43524d;
  }

  .colors {
    flex-wrap: wrap;
    min-inline-size: 0;
  }

  .actions { margin-inline-start: auto }

  button, input {
    box-sizing: border-box;
    margin: 0;
    font: inherit;
    color: inherit;
  }

  button {
    min-block-size: 40px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 0 7px;
    font-weight: 550;
    cursor: pointer;
  }

  svg {
    inline-size: 17px;
    block-size: 17px;
    flex: none;
  }

  button[data-tool][aria-pressed="true"] {
    background: var(--tint);
    border-color: var(--accent);
    color: var(--accent);
  }

  @media (hover: hover) {
    button[aria-pressed="true"]:enabled:hover { border-color: var(--accent) }
    button:not([aria-pressed="true"]):enabled:hover { background: #eaf0ed }
  }

  button:focus-visible, input:focus-visible, canvas:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  button:disabled, input:disabled {
    opacity: .58;
    cursor: default;
  }

  input[type="range"] {
    flex: 1 1 0;
    min-inline-size: 20px;
    block-size: 40px;
    accent-color: var(--accent);
    cursor: pointer;
  }

  input[type="number"] {
    inline-size: 3.25em;
    min-block-size: 32px;
    padding-inline: 4px;
    text-align: center;
    border: 1px solid #9ca9a3;
    border-radius: 5px;
    background: #fff;
    font-variant-numeric: tabular-nums;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  input[type="number"]::-webkit-inner-spin-button,
  input[type="number"]::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .preview {
    display: grid;
    place-items: center;
    inline-size: 28px;
    block-size: 28px;
    flex: none;
  }

  .preview span {
    box-sizing: border-box;
    inline-size: var(--diameter);
    block-size: var(--diameter);
    border-radius: 50%;
    background: var(--ink);
  }

  .preview[data-tool="eraser"] span {
    background: transparent;
    border: 1px solid #495a53;
  }

  .swatch, input[type="color"] {
    inline-size: 34px;
    block-size: 40px;
    border: 1px solid transparent;
    border-radius: 6px;
  }

  .swatch { padding: 0 }

  .swatch span {
    display: grid;
    place-items: center;
    inline-size: 21px;
    block-size: 21px;
    border-radius: 50%;
    background: var(--ink);
    color: #fff;
  }

  .swatch[aria-label="Amber"] span { color: #211a13 }
  .swatch:not([aria-pressed="true"]) svg { visibility: hidden }

  .swatch[aria-pressed="true"], input[type="color"].is-custom {
    border-color: var(--accent);
  }

  input[type="color"] {
    appearance: none;
    background: transparent;
    cursor: pointer;
    padding: 8px 4px;
  }

  input[type="color"]::-webkit-color-swatch-wrapper { padding: 0 }
  input[type="color"]::-webkit-color-swatch { border: 1px solid #495a53; border-radius: 4px }
  input[type="color"]::-moz-color-swatch { border: 1px solid #495a53; border-radius: 4px }

  .paper {
    overflow: clip;
    position: relative;
    display: grid;
    place-items: center;
    grid-template-columns: minmax(0, 1fr);
    background: var(--surface);
  }

  canvas {
    display: block;
    inline-size: 100%;
    min-inline-size: 0;
    aspect-ratio: 4 / 3;
    touch-action: none;
    cursor: crosshair;
  }

  /* A bounded host can reserve the toolbar's actual height, even when it wraps. */
  :host([fit="contain"]) .pad {
    display: grid;
    block-size: 100%;
    grid-template-rows: auto minmax(0, 1fr);
  }

  :host([fit="contain"]) .paper {
    container-type: size;
    background: var(--sketchlet-mat, #edf0ee);
    grid-template-rows: minmax(0, 1fr);
  }

  :host([fit="contain"]) canvas {
    inline-size: min(100cqw, 100cqh * 4 / 3);
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--border);
  }

  :host([fit="contain"]) .hint {
    max-inline-size: calc(min(100cqw, 100cqh * 4 / 3) - 16px);
  }

  canvas[aria-disabled="true"] {
    touch-action: auto;
    cursor: default;
  }

  canvas:focus-visible { outline-offset: -4px }

  .hint, .locked {
    position: absolute;
    box-sizing: border-box;
    max-inline-size: calc(100% - 24px);
    margin: 0;
    color: #495a53;
    text-align: center;
    font-size: 14px;
    line-height: 1.4;
    pointer-events: none;
  }

  .locked {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    inset-block-start: 10px;
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface);
  }

  [hidden] { display: none }

  @media (pointer: coarse) {
    button, input[type="color"], input[type="range"], input[type="number"] { min-block-size: 44px }
    .swatch, input[type="color"] { inline-size: 40px }
  }

  /* Fit two rows on phones without changing keyboard order. */
  @container (max-width: 480px) {
    .toolbar { column-gap: 6px; padding-inline: 6px }
    .tools button { padding-inline: 5px }
    .size { flex: 1 1 128px; gap: 5px }
    .colors { flex: 1 1 68%; justify-content: space-between }
    .swatch, input[type="color"] { inline-size: clamp(28px, 9cqi, 40px) }
    .actions button { padding: 0; font-size: 0; gap: 0; inline-size: clamp(34px, 11cqi, 44px) }
    .actions svg { inline-size: 19px; block-size: 19px }
  }

  @container (max-width: 350px) {
    .size > span:first-child { display: none }
    .tools button { padding-inline: 3px }
  }

  @container (min-width: 250px) and (max-width: 295px) {
    .toolbar { column-gap: 4px; padding-inline: 4px }
    .size { flex-basis: 104px }
    .swatch, input[type="color"] { inline-size: 24px }
    .actions button { inline-size: 32px }
  }

  @media (forced-colors: active) {
    .swatch span { forced-color-adjust: none }
    .swatch[aria-pressed="true"], button[data-tool][aria-pressed="true"],
    input[type="color"].is-custom { border-color: Highlight }
    .preview span { border: 1px solid CanvasText }
  }
`

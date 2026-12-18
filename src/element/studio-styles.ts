import { dockWidth } from './pane-bar.js'

export const studioStyles = `
:host {
  display:block; min-width:0; height:var(--sketchlet-height, 90vh);
  font:12px/1.35 var(--sketchlet-font, "Segoe UI", system-ui, sans-serif);
  color:#e3e5e8; color-scheme:dark;
}
* { box-sizing:border-box; scrollbar-width:thin; scrollbar-color:#666970 transparent }
[hidden] { display:none!important }
.studio {
  --base:#393b40; --surface:#46484e; --line:#25262a; --active:#536887; --blue:#a8caff;
  background:var(--base); height:100%; container-type:size; isolation:isolate;
}
button, input, select { color:inherit; font:inherit; padding:0; margin:0; min-width:0; accent-color:#9bbef1 }
button, select { background:none; border:1px solid transparent; border-radius:3px; cursor:pointer; min-height:26px }
button:hover, select:hover { background:#ffffff18; color:white }
button[aria-pressed=true] { background:var(--active); border-color:#89a5cc; color:white }
button:disabled { opacity:.43; cursor:default }
:focus-visible { outline:2px solid var(--blue); outline-offset:-2px }
svg { width:20px; height:20px; stroke:currentColor; stroke-width:1.6; fill:none; stroke-linecap:round; stroke-linejoin:round; vertical-align:middle }
input:not([type=range],[type=color],[type=checkbox]) { background:#303237; border:1px solid #24252a; border-radius:3px; padding:3px 5px; font-variant-numeric:tabular-nums }
input[type=range] { cursor:pointer; height:22px }
input[type=number] { width:61px }
.workspace { display:flex; height:100%; overflow:hidden; position:relative; user-select:none; --side:clamp(250px, 32cqh, 320px) }
.stage { flex:1; display:grid; grid-template-rows:auto minmax(0,1fr) auto; min-width:0 }
.bar, .view-actions, footer, .rail { display:flex; align-items:center; gap:2px; background:var(--base) }
.bar [data-id=layout] svg, .pane-bar .done { display:none }
.bar { padding:4px 8px; border-bottom:1px solid var(--line); overflow:auto; scrollbar-width:none }
.bar button { flex:none; padding:0 6px; height:29px; white-space:nowrap }
.bar svg { width:17px; height:17px }
.bar .space { flex:1 }
.bar .angle, [data-id=percent] { font-variant-numeric:tabular-nums; text-align:center; min-width:38px }
[data-id=help] { border-radius:50%; border-color:#787b82; min-width:22px; height:22px!important; min-height:22px; margin:0 3px 0 8px }
hr { border:0; background:#26282b; width:1px; height:20px; margin:0 5px; flex:none }
footer { font-size:11px; padding:4px 11px; gap:8px; border-top:1px solid var(--line); color:#c7c9cf; justify-content:space-between; white-space:pre }
.active { text-overflow:ellipsis; white-space:pre; overflow:hidden }
.rail { flex-direction:column; flex:none; padding:5px 4px; border-inline:1px solid var(--line); overflow:auto; scrollbar-width:none; z-index:3 }
.rail button { width:34px; height:34px; flex:none }
.rail hr { width:26px; height:1px; margin:3px 0 }
.viewport { display:grid; place-items:center; grid-template:100% / 100%; position:relative; overflow:clip; container-type:size; touch-action:none; background:var(--sketchlet-mat, #24262a) }
canvas { display:block; min-width:0; width:min(94cqw, 125.3333cqh); aspect-ratio:4 / 3; background:var(--sketchlet-surface, white);
  box-shadow:0 1px 7px #0007; touch-action:none }
.viewport > canvas:focus { outline:none }
.studio[data-paper] .viewport > canvas { background:white }
.studio[data-transparency] .viewport > canvas, .studio[data-transparency] .navigator-preview::before {
  background:repeating-conic-gradient(white 0 25%, var(--paper-shade) 25% 50%) 0 0 / 12px 12px;
}
.brush-cursor, .cursor-mat { position:absolute; inset:0; display:none; width:100%; height:100%;
  pointer-events:none; stroke:white; stroke-width:1px; stroke-linecap:round; z-index:2 }
.brush-cursor { mix-blend-mode:difference }
.brush-cursor[data-shape=lasso] { clip-path:none!important; mix-blend-mode:normal; stroke:#141518 }
.cursor-mat[data-shape=lasso] { clip-path:none!important; stroke-width:2.4px; opacity:.8 }
.notice { position:absolute; top:14px; padding:6px 14px; background:#202127ed; border-radius:4px; pointer-events:none }
.dock, .floating { flex:none; background:var(--base) }
.dock:empty { display:none }
.dock.right { border-left:1px solid var(--line) }
.panel { background:var(--surface); border-bottom:2px solid var(--line); overflow:clip }
.floating { z-index:5; border:1px solid #1a1b1d; border-radius:4px; box-shadow:0 6px 24px #0005 }
.drop { position:absolute; z-index:10; pointer-events:none; background:#749ae34d; border:2px solid #a9caff; display:grid; place-items:center; color:white; text-shadow:1px 1px 3px black; font-weight:600 }
.panel header { display:flex; background:#292b30; padding-top:3px; align-items:stretch; justify-content:space-between; position:relative; z-index:2 }
[role=tablist] { min-width:0; display:flex; gap:1px }
[role=tab] { border-radius:0; border:0; border-top:1px solid #55585f; background:#3c3f45; padding:0 8px; min-height:24px; height:24px; font-size:11.5px; color:#cdd0d6; cursor:grab; touch-action:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
[role=tab]:hover { background:#50535b; color:white }
[role=tab][aria-selected=true] { color:white; background:var(--surface); border-top-color:#9eb9df }
.color-panel { display:flex; flex-direction:column }
.wheel-space { width:min(95%, max(155px, 31cqh)); aspect-ratio:1; min-height:155px; margin:7px auto 0;
  container-type:size; display:grid; place-items:center; overflow:clip; overflow-clip-margin:2px }
.wheel { width:min(100cqw, 100cqh); aspect-ratio:1; position:relative; border-radius:50%;
  background:conic-gradient(from -60deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red); box-shadow:0 0 0 1px #24262a }
.wheel::before { content:""; position:absolute; inset:8%; background:var(--surface); border-radius:50%; box-shadow:0 0 0 1px #24262a }
.hue, .sv { position:absolute; touch-action:none; cursor:crosshair }
.hue { inset:0; border-radius:50%; clip-path:circle(50%) }
.hue i { position:absolute; inset:0; pointer-events:none }
.hue i::before { content:""; box-sizing:border-box; position:absolute; left:48.5%; top:0; width:3%; height:8%; border:2px solid white; box-shadow:0 0 0 1px black,inset 0 0 0 1px black }
.sv { inset:22.5%; background:linear-gradient(transparent,#000),linear-gradient(90deg,#fff,transparent); box-shadow:0 0 0 1px #252629 }
.sv i { position:absolute; width:9px; height:9px; border:1.5px solid white; box-shadow:0 0 0 1px black; border-radius:50%; transform:translate(-50%,-50%) }
.back, input[type=color] { position:absolute; width:24px; height:24px; min-height:24px; border-radius:3px; border:2px solid #71737a; cursor:pointer; bottom:0; right:0 }
input[type=color] { font-size:0; left:0; border-color:#abc8f4; appearance:none }
input[type=color]::-webkit-color-swatch-wrapper { padding:0 }
input[type=color]::-webkit-color-swatch { border:none }
.readout, .size-control, .imports, .properties div { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:4px 9px }
.readout { flex:none; flex-wrap:wrap; font-size:11px }
.readout input { min-height:24px }
.color-value, .rgb, .rgb label { display:flex; align-items:center; gap:4px }
.color-value input { width:60px }
.rgb input { width:calc(3ch + 8px); padding-inline:3px; text-align:center; appearance:textfield }
.rgb input::-webkit-inner-spin-button, .rgb input::-webkit-outer-spin-button { appearance:none; margin:0 }
.readout .transparent-ink {
  flex:none; min-height:24px; width:28px; border:1px solid #24262a;
  background:repeating-conic-gradient(#fff 0 25%,#999ca3 25% 50%) 0 0/8px 8px;
}
.transparent-ink:hover { outline:1px solid white }
.transparent-ink[aria-pressed=true] { box-shadow:0 0 0 2px var(--blue) }
[data-id=layers] { display:none }
.presets { min-height:100% }
.list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) }
.list button { height:clamp(32px, 5cqh, 48px); display:block; border-radius:0; border-right-color:#292a2e; border-bottom-color:#292a2e;
  font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding:1px 5px }
.list img { display:block; width:100%; height:55%; object-fit:fill; pointer-events:none }
.imports { flex-wrap:wrap; gap:2px; padding:2px 4px; font-size:11px }
.imports button { color:#dfeaff; padding:0 3px; white-space:nowrap }
[role=status]:not(:empty) { padding:5px 10px; background:#34373e; overflow-wrap:anywhere }
.size-control { padding:5px 9px }
.size-control input[type=range] { flex:1 }
.size-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(29px,1fr)); gap:1px; background:#303136 }
.size-grid button { height:clamp(31px, 4.6cqh, 46px); background:#43454b; border-radius:0; display:flex; flex-direction:column; align-items:center; justify-content:end; overflow:hidden }
.size-grid button:hover { background:#585c63 }
.size-grid button[aria-pressed=true] { background:#60779b; border-color:#aacaff }
.size-grid i { display:block; aspect-ratio:1; max-width:min(92%, clamp(14px, 4.6cqh - 17px, 29px)); border-radius:100%; background:#fff; margin:auto; flex:none }
.size-grid span { font-size:10.5px; line-height:13px; text-shadow:0 1px 2px #222 }
.properties { padding:8px 10px }
.properties strong { display:block; margin-bottom:4px; overflow-wrap:anywhere }
.properties > label { display:grid; grid-template-columns:68px 1fr 40px; align-items:center; gap:6px; text-transform:capitalize }
.properties output { text-align:right }
.properties div { padding-inline:0 }
.properties button { padding:0 5px; background:#34363c }
dialog { max-width:min(95%, 360px); background:#34363b; color:#eee; padding:20px; border:1px solid #727680; border-radius:6px }
dialog::backdrop { background:#0006 }
dialog strong { font-size:16px }
dialog p { color:#ccd1dc; line-height:1.55 }
dialog button { float:right; font-size:20px; width:26px }
dl { display:grid; grid-template-columns:1fr auto; gap:7px 15px }
dd { text-align:right; margin:0; color:#bbd6ff }
@container (width < ${dockWidth}px) {
  [data-id=layers] { display:block }
  .workspace:not([data-panels=show]) :is(.dock.left,.floating),
  .workspace:not([data-panels=right]) .dock.right { display:none }
  .dock { position:absolute; top:0; bottom:0; left:44px; z-index:4; box-shadow:4px 2px 14px #0004 }
  .dock.right { left:auto; right:0 }
  .dock:not([data-collapsed]) .pane-bar { flex-basis:34px }
  .dock:not([data-collapsed]) .pane-bar .done {
    display:block; color:#e2edff; background:var(--active); margin-inline:8px; padding-inline:10px
  }
  .dock .pane-grip { order:1 }
  .bar { padding-inline:5px }
  .bar button { padding:0 5px }
  [data-id=help] { margin:0 4px }
  .bar hr { margin:0 1px }
  footer span:last-child { display:none }
}
/* The same view controls are in Navigator, including on very short screens. */
@container (width < 660px) {
  .bar .view-actions { display:none }
  .bar button:not([data-id=help]) { min-width:32px; height:32px }
  .bar { gap:clamp(2px,1cqw,8px) }
}
@container (width < 390px) {
  .bar [data-id=layout] span { display:none }
  .bar [data-id=layout] svg { display:inline }
}
@container (height < 330px) {
  .rail button { height:28px }
  .rail { gap:1px; padding-block:2px }
  footer { display:none }
}
`

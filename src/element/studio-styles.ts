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
.bar, footer, .rail { display:flex; align-items:center; gap:2px; background:#393b40 }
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
.rail i { display:block; width:21px; height:21px; margin:0 auto 4px 3px; border:2px solid #a4bade; background:var(--ink); box-shadow:5px 5px 0 -1px white, 5px 5px 0 0 #191a1c; border-radius:2px }
.viewport { display:grid; place-items:center; grid-template:100% / 100%; position:relative; overflow:clip; container-type:size; background:var(--sketchlet-mat, #24262a) }
canvas { display:block; min-width:0; width:min(94cqw, 125.3333cqh); aspect-ratio:4 / 3; background:var(--sketchlet-surface, white);
  box-shadow:0 1px 7px #0007; touch-action:none }
canvas:focus-visible { outline-offset:2px }
.notice { position:absolute; top:14px; padding:6px 14px; background:#202127ed; border-radius:4px; pointer-events:none }
.dock, .floating { width:min(var(--side), 100cqw - 50px); flex:none; overflow:auto; background:var(--base); scrollbar-gutter:auto }
.dock:empty, [data-panels=hide] .dock, [data-panels=hide] .floating { display:none }
.dock.right { border-left:1px solid var(--line) }
.panel { background:var(--surface); border-bottom:2px solid var(--line); overflow:hidden }
.floating { position:absolute; z-index:5;
  left:min(var(--x), 100% - min(var(--side), 100cqw - 50px)); top:min(var(--y), 100% - 90px);
  max-height:min(95%, 100% - min(var(--y), 100% - 90px)); margin:0; overflow:auto; border:1px solid #1a1b1d; border-radius:4px; box-shadow:0 6px 24px #0005 }
.drop { position:absolute; z-index:10; pointer-events:none; background:#749ae34d; border:2px solid #a9caff; display:grid; place-items:center; color:white; text-shadow:1px 1px 3px black; font-weight:600 }
.panel header { display:flex; background:#323439; align-items:stretch; justify-content:space-between; position:sticky; top:0; z-index:2 }
[role=tablist] { min-width:0; display:flex }
[role=tab] { border-radius:0; padding:0 8px; height:27px; font-size:11.5px; color:#c2c5cb; cursor:grab; touch-action:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
[role=tab]::before { content:""; display:inline-block; width:7px; height:10px; margin-right:5px; vertical-align:-1px;
 background:radial-gradient(circle,#b4b6bc 1px,transparent 1px) 0 0/3.5px 3.5px }
[role=tab][aria-selected=true] { color:white; background:var(--surface); border-top-color:#9eb9df }
.panel select { appearance:none; width:28px; text-align:center; background:linear-gradient(90deg,#323439,#323439); font-size:11px; flex:none }
.panel select option { background:#34363c; font-size:13px }
.wheel { width:min(95%, max(155px, 31cqh)); margin:7px auto 0; aspect-ratio:1; position:relative; border-radius:50%;
  background:conic-gradient(from -60deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red); box-shadow:0 0 0 1px #24262a }
.wheel::before { content:""; position:absolute; inset:8%; background:var(--surface); border-radius:50%; box-shadow:0 0 0 1px #24262a }
.hue, .sv { position:absolute; touch-action:none; cursor:crosshair }
.hue { inset:0; border-radius:50%; clip-path:circle(50%) }
.hue i { position:absolute; left:48.5%; top:0; width:3%; height:8%; border:2px solid white; box-shadow:0 0 0 1px black,inset 0 0 0 1px black }
.sv { inset:22.5%; background:linear-gradient(transparent,#000),linear-gradient(90deg,#fff,transparent); box-shadow:0 0 0 1px #252629 }
.sv i { position:absolute; width:9px; height:9px; border:1.5px solid white; box-shadow:0 0 0 1px black; border-radius:50%; transform:translate(-50%,-50%) }
.back, input[type=color] { position:absolute; width:12%; height:12%; min-height:19px; border-radius:3px; border:2px solid #71737a; cursor:pointer; bottom:0; left:5% }
input[type=color] { left:0; bottom:5%; border-color:#abc8f4; appearance:none }
input[type=color]::-webkit-color-swatch-wrapper { padding:0 }
input[type=color]::-webkit-color-swatch { border:none }
.readout, .swatches, .size-control, .imports, .properties div { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:4px 9px }
.readout { font-size:11px; white-space:pre; font-variant-numeric:tabular-nums }
.readout input { width:67px }
.swatches { padding:0 9px 6px; gap:4px }
.swatches button { flex:1; min-height:17px; border-color:#25262977 }
.swatches button[aria-pressed=true] { box-shadow:0 0 0 1px #fff }
.list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); max-height:clamp(82px, 15cqh, 174px); overflow:auto }
.list button { height:clamp(32px, 5cqh, 48px); display:block; border-radius:0; border-right-color:#292a2e; border-bottom-color:#292a2e;
  font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding:1px 5px }
.list img { display:block; width:100%; height:55%; object-fit:fill; pointer-events:none }
.imports { color:#c8cbd2; padding:2px 8px; font-size:11px }
.imports button { color:#dfeaff; padding:0 5px }
[role=status]:not(:empty) { padding:5px 10px; background:#34373e; overflow-wrap:anywhere }
.size-control { padding:5px 9px }
.size-control input[type=range] { flex:1 }
.size-grid { display:grid; grid-template-columns:repeat(8, minmax(0,1fr)); gap:1px; background:#303136 }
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
@container (max-width:719px) {
  .workspace:not([data-panels=show]) :is(.dock,.floating) { display:none }
  .dock { position:absolute; top:0; bottom:0; left:44px; z-index:4; box-shadow:4px 2px 14px #0004 }
  .dock.right { left:auto; right:0 }
  .bar { padding-inline:2px; flex-wrap:wrap; justify-content:center }
  .bar button { padding:0 4px }
  [data-id=help] { margin:0 4px }
  .bar hr { margin:0 1px }
  footer span:last-child { display:none }
}
`

export const editorStyles = `
.studio { position:relative }
.brush-quick { background:var(--surface) }
.brush-quick .quick-title { display:flex; align-items:center; gap:4px; background:#3a3c42; padding:2px 5px }
.quick-title strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; font-weight:500 }
.quick-title button { width:26px; padding:0 }
.quick-title svg, .edit-preset svg { width:16px; height:16px }
.quick-sample { width:100%; display:block; height:42px; background:linear-gradient(90deg,#c6c8cb 50%,#82858b 50%) }
.quick-fields { padding:1px 6px 2px }
.brush-quick .quick-title button:hover { background:#536887 }
.brush-quick .quick-title button:focus-visible { outline-offset:0 }
.brush-editor {
  --ew:min(638px,100cqw - 12px); --eh:min(696px,100cqh - 12px);
  position:absolute; left:clamp(0px,var(--ex,52%),100% - var(--ew) - 6px);
  top:clamp(0px,var(--ey,6%),100% - var(--eh) - 6px);
  z-index:30; width:var(--ew); height:var(--eh); max-width:none; max-height:none;
  margin:0; padding:0; border:1px solid #1a1b1f; border-radius:4px;
  color:#eaebef; background:#42444a; font:inherit; box-shadow:0 12px 46px #0008,0 0 0 1px #696c75;
  overflow:hidden; user-select:none
}
.brush-editor[open] { display:grid; grid-template-rows:29px min(105px,17cqh) minmax(0,1fr) auto }
.brush-editor .editor-head { position:relative; text-align:center; line-height:28px; touch-action:none;
  background:#303238; color:#d8dbe2; cursor:grab; font-size:12px; letter-spacing:.02em }
.brush-editor .editor-head:active { cursor:grabbing }
.editor-head button { position:absolute; top:0; right:1px; height:28px; width:30px; border-radius:0; font-size:19px }
.editor-head button:hover { background:#a64147 }
.test-band { position:relative; overflow:hidden; background:linear-gradient(90deg,#d1d2d4 50%,#868990 50%); border-block:1px solid var(--line) }
.test-band img { display:block; width:100%; height:100%; cursor:crosshair; touch-action:none }
.test-band strong, .test-band button { position:absolute; top:4px; padding:2px 6px; background:#282a30bb; font-size:11px; font-weight:500; border-radius:2px; color:white }
.test-band strong { max-width:63%; text-overflow:ellipsis; overflow:hidden; white-space:nowrap; left:4px; pointer-events:none }
.test-band button { right:5px; min-height:21px }
.editor-main { display:grid; grid-template-columns:166px minmax(0,1fr); min-height:0 }
.editor-nav { padding:4px; overflow:auto; background:#36383e; border-right:1px solid var(--line); scrollbar-width:thin }
.editor-nav button { display:block; text-align:left; padding:2px 3px; width:100%; border-radius:2px; font-size:12px; min-height:23px; white-space:nowrap }
.editor-nav button:where(.subsection) { padding-inline-start:10px }
.editor-nav button[aria-pressed=true] { background:#596e8c; color:white; border-color:transparent }
.editor-right { display:flex; flex-direction:column; min-width:0; min-height:0 }
.editor-body { overflow:auto; flex:1; padding:6px 7px; overscroll-behavior:contain }
.editor-body h3 { margin:0 0 4px; font-size:12px; font-weight:600; color:white }
.editor-help { min-height:63px; background:#393b41; border-top:1px solid #292a2e; padding:7px 12px; font-size:11.5px; color:#ccced4 }
.editor-help b { display:block; color:#f0f1f4; font-weight:500; margin-bottom:2px }
.editor-foot { border-top:1px solid #222429; padding:6px; display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:flex-end; background:#383a40 }
.editor-foot output { flex:1; min-width:0; color:#c3d8fa; padding-left:5px; font-size:11px }
.editor-foot button, .editor-body .aux, .curve-actions button { border-color:#646771; background:#4c4f56; padding:2px 8px; min-height:26px }
.editor-foot button:hover, .editor-body .aux:hover, .curve-actions button:hover { background:#60646e }
.editor-foot .save-defaults { background:#526886; border-color:#8299b9 }
.brush-line { display:grid; grid-template-columns:minmax(0,1fr); min-height:26px; align-items:center; column-gap:6px }
.editor-body .brush-line { grid-template-columns:23px minmax(0,1fr) }
.brush-line .pin { width:23px; min-height:23px; border:1px solid #696c75; border-radius:2px; display:grid; place-items:center; color:#c7d9f0 }
.pin svg { width:16px; height:16px }
.pin[aria-pressed=false]:not(:hover) svg { visibility:hidden }
.pin[aria-pressed=true] { background:#556985; border-color:#778caa }
.brush-line .range-setting { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:4px; overflow:clip }
.brush-line .range-setting label { grid-template-rows:auto 12px }
.brush-line .range-setting label > span { font-size:11.5px }
/* Keep keyboard focus on the track, clear of the label above the padded hit area. */
@media (forced-colors:none) {
  .brush-line input[type=range]:focus-visible { outline:none }
  .brush-line input[type=range]:focus-visible::-webkit-slider-runnable-track { outline:2px solid var(--blue); outline-offset:-1px }
  .brush-line input[type=range]:focus-visible::-moz-range-track { outline:2px solid var(--blue); outline-offset:-1px }
}
.brush-line .slider-value { gap:0 }
.brush-line .slider-steps { grid-template-rows:repeat(2,13px) }
.brush-line .slider-value input[type=number] { width:49px; height:26px; font-variant-numeric:tabular-nums }
.brush-line .picker, .brush-line .flag { display:flex; gap:6px; align-items:center }
.brush-line .picker { justify-content:space-between }
.brush-line select, .editor-body select { color:inherit; background:#37393e; border-color:#676970; padding:2px 5px; max-width:53%; border-radius:2px }
.brush-line .flag input { margin:0 3px 0 0 }
.editor-body .explain { font-size:11.5px; color:#cdd0d8; margin:5px 0; line-height:1.4 }
.editor-body .aux { margin:6px 4px 2px 0 }
.editor-body .note { display:block; margin-top:6px; color:#e8c797; overflow-wrap:anywhere }
.editor-body .mask-tools { display:flex; flex-wrap:wrap; align-items:center; gap:4px; padding:4px 0 }
.curve { margin:2px 0 4px 29px }
.curve summary { padding:3px 5px; min-height:24px; border-radius:2px; cursor:pointer; color:#dce8fc }
.curve summary:hover, .curve[open] summary { background:#37393f }
.curve-layout { display:grid; grid-template-columns:max-content minmax(0,1fr); font-size:11px; color:#d6d9e0 }
.curve-layout[inert] { opacity:.55 }
.curve-output { display:flex; flex-direction:column; justify-content:space-between; padding:5px 5px 5px 0; text-align:right }
.curve .chart { position:relative; height:88px; touch-action:none; cursor:crosshair;
  border:1px solid #727681; border-radius:2px; background:#2a2c31 }
.curve-plot { position:absolute; inset:11px; --grid-line:#ffffff27; box-shadow:inset -1px -1px var(--grid-line);
  background-image:linear-gradient(to right,var(--grid-line) 1px,transparent 1px),linear-gradient(to bottom,var(--grid-line) 1px,transparent 1px);
  background-size:25% 25% }
.curve-plot svg { display:block; width:100%; height:100%; overflow:visible }
.curve-plot :is(polyline,path) { fill:none; vector-effect:non-scaling-stroke; stroke-linejoin:round }
.curve-guides { stroke:#a998e1; stroke-width:1px }
.curve-line { stroke:#b0cfff; stroke-width:1.5 }
.curve-point { position:absolute; width:22px; height:22px; transform:translate(-50%,-50%); border-radius:50%;
  display:grid; place-items:center; cursor:move }
.curve-point.endpoint { cursor:ns-resize }
.chart.removing { cursor:not-allowed }
.chart.removing .curve-plot { outline:1px dashed #f69a9a }
.curve-point::after { content:''; width:8px; height:8px; border-radius:50%; background:#dae6fc; border:1px solid #354961 }
.curve-point:focus-visible { outline:2px solid var(--blue); outline-offset:-3px }
.curve-plot .curve-point:is(:hover,:focus)::after { background:#f2a4c1; box-shadow:0 0 0 1px #392741 }
.curve-axis { grid-column:2; display:flex; flex-wrap:wrap; justify-content:space-between; column-gap:4px; padding:2px 3px }
.curve-actions { grid-column:2; display:flex; flex-wrap:wrap; gap:4px }
.curve-actions button { min-height:24px }
.mask-list { display:flex; flex-wrap:wrap; gap:4px; margin:6px 0 }
.mask-list button { min-width:40px; padding:2px; background:#35383e; border-color:#676971 }
.mask-list img { display:block; height:30px; width:36px; object-fit:contain; margin:auto }
.mask-list button:hover { background:#546781 }
@media (pointer:coarse) {
  /* Leave room for the pane resize handle beside the steppers. */
  .quick-fields { padding-right:10px }
  .brush-line .slider-steps { grid-template-rows:repeat(2,15px) }
  .brush-line { min-height:30px }
  .curve summary, .curve-actions button { min-height:30px }
}
@container (max-width:600px) {
  .editor-main { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr) }
  .editor-nav { display:flex; gap:3px; border-bottom:1px solid #292a2e }
  .editor-nav button { width:auto; flex:none; padding-inline:7px; border:1px solid #52555d }
  .editor-foot button { font-size:11px; padding:2px 4px }
  .editor-foot output:empty { display:none }
  .editor-help { min-height:50px; font-size:11px; padding:5px 8px }
  .editor-body { padding:6px }
  .editor-body .brush-line { column-gap:5px }
  .curve { margin-inline-start:28px }
}
@container (max-height:480px) {
  .editor-help { display:none }
  .brush-editor[open] { grid-template-rows:27px 48px minmax(0,1fr) auto }
}
`

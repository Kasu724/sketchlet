import { dynamicsGraphStyles } from './dynamics-graph-styles.js'

export const dynamicsStyles = `
.brush-line.with-dynamics { grid-template-columns:minmax(0,1fr) auto; column-gap:4px }
.editor-body .brush-line.with-dynamics { grid-template-columns:23px minmax(0,1fr) auto }
.size-control.range-setting { grid-template-columns:minmax(0,1fr) auto auto; gap:4px }
.dynamics-button {
  display:grid; place-items:center; width:21px; min-height:24px; color:#dce6f8;
  background:#52657e; border:1px solid #7389a3; border-radius:2px
}
.dynamics-button[data-active="-1"] { color:#c0c2ca; background:#ffffff0a; border-color:#ffffff32 }
.dynamics-button:is(:hover,[aria-expanded=true]) { background:#667d9c; color:white; border-color:#9ab0d3 }
.dynamics-button svg, .dynamics-row svg { width:14px; height:14px; stroke-width:1.45 }
.dynamics {
  position:absolute; z-index:40; width:min(444px,100% - 8px); max-height:calc(100% - 8px);
  overflow:auto; overscroll-behavior:contain; container-type:inline-size; user-select:none;
  color:#eeeef0; background:#494b51; border:1px solid #292b30; border-radius:3px;
  box-shadow:0 5px 18px #0007; padding:0 10px 10px; font-size:11.5px
}
.dynamics-title {
  position:sticky; top:0; z-index:1; background:inherit;
  text-align:center; padding:3px 0 2px; font-size:12px
}
.dynamics-title button { position:absolute; top:0; right:-9px; width:24px; min-height:21px; font-size:15px; color:#cdd0d8 }
.dynamics-heading { display:flex; align-items:center; gap:7px; margin-bottom:2px }
.dynamics-heading::after { content:''; height:1px; flex:1; background:#777a81 }
.dynamics-row { display:grid; grid-template-columns:37% 1fr; align-items:start }
.dynamics-row > label { display:flex; align-items:center; gap:5px; height:24px; cursor:pointer }
.dynamics-row input[type=checkbox] { width:15px; height:15px; cursor:pointer; accent-color:#93b3db }
.dynamics-row svg { color:#c6c9d0 }
.dynamics-row .brush-line { min-height:24px }
.dynamics-row .range-setting label { grid-template-columns:84px minmax(0,1fr); grid-template-rows:24px }
.dynamics-row .slider-value input[type=number] { width:32px; height:23px; padding:0 2px }
.dynamics-row .slider-steps { grid-template-rows:repeat(2,12px) }
.dynamics-row .slider-steps button { width:16px }
.dynamics-row .is-disabled { opacity:.47 }
.dynamics-row .is-disabled .slider-value { visibility:hidden }
.dynamics-row .is-disabled input[type=range] { --track:#3e4046 }
.dynamics-row .is-disabled input::-webkit-slider-thumb { visibility:hidden }
.dynamics-row .is-disabled input::-moz-range-thumb { visibility:hidden }
.dynamics-graphs { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:11px }
${dynamicsGraphStyles}
@container (max-width:389px) {
  .dynamics-title { padding:7px 0 }
  .dynamics-title button { width:34px; min-height:30px; font-size:19px }
  .dynamics-row { grid-template-columns:120px minmax(0,1fr) }
  .dynamics-row .range-setting label { grid-template-rows:auto 16px; grid-template-columns:1fr }
  .dynamics-graphs { grid-template-columns:1fr }
  .dynamics-graph .curve-layout { grid-template-columns:43px 160px }
}
@container (max-width:278px) {
  .dynamics-row { grid-template-columns:minmax(0,1fr) }
  .dynamics-graph .curve-layout { grid-template-columns:40px minmax(0,160px) }
}
@media (pointer:coarse) {
  .dynamics-row > label, .dynamics-row .brush-line { min-height:32px }
  .dynamics-graph .curve-actions button { min-height:30px }
}
`

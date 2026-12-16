export const dynamicsGraphStyles = `
.dynamics-graph-heading {
  display:flex; align-items:center; gap:7px; margin:0 0 8px; color:#eeeef0; white-space:nowrap
}
.dynamics-graph-heading::after { content:''; flex:1; border-top:1px solid #787a80 }
.dynamics-graph .curve-layout { grid-template-columns:max-content minmax(0,153px); justify-content:center }
.dynamics-graph .curve-output { min-width:43px; padding:0 5px 0 0 }
.dynamics-graph .chart {
  position:relative; height:160px; border:1px solid #82848b; background:#3b3d42;
  touch-action:none; cursor:crosshair
}
.dynamics-graph .curve-plot {
  inset:4px; border-color:#ffffff52;
  background-image:linear-gradient(to right,#ffffff52 1px,transparent 1px),linear-gradient(to bottom,#ffffff52 1px,transparent 1px)
}
.dynamics-graph .curve-line { stroke:#f5f5f7; stroke-width:1px }
.dynamics-graph .curve-point { border-radius:0 }
.dynamics-graph .curve-point::after { width:7px; height:7px; border:0; border-radius:0; background:#aa8af4 }
.dynamics-graph .curve-axis {
  display:grid; grid-template-columns:1fr auto 1fr; align-items:center;
  column-gap:3px; padding:2px 0 0; white-space:nowrap
}
.dynamics-graph .curve-axis span:last-child { text-align:right }
.dynamics-graph .curve-actions { margin-top:5px; justify-content:center }
.dynamics-graph .curve-actions button { min-height:21px; padding:1px 5px; font-size:10px }
.dynamics-graph.is-disabled .dynamics-graph-heading,
.dynamics-graph.is-disabled .curve-layout { color:#9a9ba1 }
.dynamics-graph.is-disabled .chart { background:transparent; border-color:#72747a; cursor:default }
.dynamics-graph.is-disabled .curve-plot,
.dynamics-graph.is-disabled .curve-actions { visibility:hidden }
`

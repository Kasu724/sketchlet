// Leave at least 500px for the sheet between two 320px docks and the tool rail.
export const dockWidth = 1200

// Round both dimensions to device pixels. At fractional scaling a repeating
// CSS gradient can otherwise rasterize adjacent lines at different weights.
export function alignGrips(root: ParentNode, ratio: number) {
  const step = Math.max(2, Math.round(3 * ratio)) / ratio
  const weight = Math.max(1, Math.round(ratio)) / ratio
  for (const path of root.querySelectorAll<SVGPathElement>('.pane-grip path')) {
    path.setAttribute('d', `M${6 - step} 0v12M6 0v12M${6 + step} 0v12`)
    path.style.strokeWidth = String(weight)
  }
}

// The center is a move target. The controls own their pointer sequences
// so that an expand click or a width adjustment can never start docking.
export function paneBar(pane: HTMLElement, name: string, resizeBy: (dx: number) => void) {
  const bar = pane.ownerDocument.createElement('div')
  bar.className = 'pane-bar'
  bar.tabIndex = -1
  bar.title = 'Drag entire ' + name
  bar.innerHTML = `<button type="button" class="pane-collapse">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m7 4-4 4 4 4m5-8-4 4 4 4"/></svg>
  </button><div class="pane-grip" role="separator" aria-orientation="vertical" tabindex="0">
    <svg aria-hidden="true"><path/></svg>
  </div>`
  alignGrips(bar, pane.ownerDocument.defaultView?.devicePixelRatio || 1)
  pane.prepend(bar)
  const toggle = bar.querySelector('button')!
  const grip = bar.querySelector<HTMLElement>('.pane-grip')!
  grip.title = 'Resize ' + name + ' · Drag or use arrow keys'
  grip.setAttribute('aria-label', 'Resize ' + name)
  const updateWidth = () => {
    grip.setAttribute('aria-valuemax', String(pane.parentElement?.clientWidth ?? pane.offsetWidth))
    grip.setAttribute('aria-valuenow', String(pane.offsetWidth))
    grip.setAttribute('aria-valuetext', pane.offsetWidth + ' pixels')
  }
  // Measure after the pane is inserted and its initial layout is set.
  queueMicrotask(updateWidth)
  grip.onfocus = updateWidth
  grip.addEventListener('pointerup', updateWidth)
  grip.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    resizeBy((event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 32 : 8))
    updateWidth()
  })
  toggle.onclick = () => collapsePane(pane, !pane.hasAttribute('data-collapsed'))
  toggle.dataset.name = name
  collapsePane(pane, false)
  return { bar, grip }
}

export function collapsePane(pane: HTMLElement, collapsed: boolean) {
  pane.toggleAttribute('data-collapsed', collapsed)
  const button = pane.querySelector<HTMLButtonElement>('.pane-collapse')!
  button.setAttribute('aria-expanded', String(!collapsed))
  button.title = (collapsed ? 'Expand ' : 'Collapse ') + button.dataset.name
  button.setAttribute('aria-label', button.title)
}

export const paneBarStyles = `
.pane-bar {
  background:#35373c; color:#9ca2ab; cursor:grab; flex:0 0 21px; touch-action:none;
  border-bottom:1px solid #242529; box-shadow:inset -1px 0 var(--line); display:flex; align-items:center; justify-content:space-between
}
.pane-bar:hover { background-color:#3c3f46; color:#d8dfeb }
.pane-bar:active, .panel header:active { cursor:grabbing }
.pane-collapse, .pane-grip { display:grid; place-items:center; width:18px; height:100%; min-height:0; border:0; border-radius:0 }
.pane-collapse svg { width:14px; height:14px; stroke-width:1.3; pointer-events:none }
.pane-grip { cursor:ew-resize; touch-action:none }
.pane-grip:hover, .pane-grip:focus-visible { background:#ffffff18; color:white }
.pane-grip svg { width:12px; height:12px; pointer-events:none; stroke-linecap:butt; shape-rendering:crispEdges }
[data-collapsed] .pane-collapse svg { transform:scaleX(-1) }
:is(.dock.right,.tools-pane[data-side=right]) .pane-collapse { transform:scaleX(-1) }
.workspace [data-collapsed] { width:24px }
.workspace :is(.floating,.tools-pane[data-side=free])[data-collapsed] { height:23px }
.workspace [data-collapsed] :is(.pane-grip,.pane-body,.rail,.resize) { display:none }
[data-collapsed] .pane-collapse { width:100% }
`

import { surface } from '../contract.js'
import type { Action, Navigation } from './navigation.js'

export const navigatorStyles = `
.navigator {
  display:grid; grid-template-rows:minmax(32px,1fr) auto; grid-template-columns:minmax(0,1fr);
  min-width:0; background:var(--surface); container-type:inline-size;
}
.navigator-preview {
  display:grid; place-items:center; container-type:size; min-height:0; overflow:hidden;
  margin:3px 3px 2px; background:#2d2f34; border:1px solid #25262a; touch-action:none;
}
.navigator-paper, .navigator-preview::before {
  grid-area:1/1; width:min(100cqw, 133.333333cqh); aspect-ratio:4/3;
}
.studio[data-transparency] .navigator-preview::before { content:""; pointer-events:none }
.studio[data-transparency] .navigator-paper { background-color:transparent }
.navigator-paper {
  position:relative;
  background:white center / 100% 100% no-repeat; cursor:crosshair; overflow:hidden;
}
.navigator-preview[data-panning] .navigator-paper { cursor:grabbing }
.navigator-preview:focus-visible { outline-offset:0 }
.navigator-paper svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
.navigator-viewport { stroke:#ee1825; stroke-width:1px; fill:transparent; pointer-events:fill }
.navigator-controls { display:grid; padding:0 3px 3px; gap:1px }
.navigator-row {
  --target:24px; display:grid; grid-template-columns:minmax(0,1fr) 43px repeat(5,var(--target));
  align-items:center;
}
.navigator-row:first-child button:last-child { grid-column:7 }
.navigator-row button { width:var(--target); height:var(--target); min-height:0 }
.navigator-row svg { width:16px; height:16px }
.navigator-row span { text-align:right; padding-inline:2px; font-size:11px; font-variant-numeric:tabular-nums }
.navigator-row input { width:100%; height:var(--target); background:transparent }
@media (forced-colors:none) {
  .navigator-row input { appearance:none; -webkit-appearance:none }
  .navigator-row input::-webkit-slider-runnable-track { height:7px; background:#292b30; border:1px solid #858890 }
  .navigator-row input::-moz-range-track { height:5px; background:#292b30; border:1px solid #858890 }
  .navigator-row input::-webkit-slider-thumb {
    appearance:none; -webkit-appearance:none; height:13px; width:4px; margin-top:-4px; background:#c2c7d1;
  }
  .navigator-row input::-moz-range-thumb { width:4px; height:13px; border:0; border-radius:0; background:#c2c7d1 }
}
@media (pointer:coarse) { .navigator-row { --target:26px } }
@container (width < 198px) {
  .navigator-row { grid-template-columns:repeat(5,minmax(0,1fr)); justify-items:center }
  .navigator-row input { grid-column:1 / 4 }
  .navigator-row span { grid-column:4 / 6; justify-self:end }
  .navigator-row button { width:min(100%,var(--target)) }
  .navigator-row:first-child button:last-child { grid-column:5 }
}
`

export const viewIcons = {
  out: 'M5 12h14',
  in: 'M5 12h14M12 5v14',
  resetRotation: 'M5 6.5A9.5 9.5 0 1 0 12 3H10m3-2.25L10 3l3 2.5M12 11.25a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 1 0 0-2.5Z',
}

const actions = {
  out: ['Navigator zoom out', viewIcons.out],
  in: ['Navigator zoom in', viewIcons.in],
  resetZoom: ['Navigator reset zoom', 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 8h8v8H8z'],
  reset: ['Navigator reset view', 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M8 12h8M12 8v8'],
  left: ['Navigator rotate left', 'M4 10a8 8 0 1 1 1 7M4 4v6h6'],
  right: ['Navigator rotate right', 'M20 10a8 8 0 1 0-1 7M20 4v6h-6'],
  resetRotation: ['Navigator reset rotation', viewIcons.resetRotation],
  mirror: ['Navigator flip horizontally', 'M12 2v20M8 5v14H2zM16 5v14h6z'],
  vertical: ['Navigator flip vertically', 'M2 12h20M5 8h14V2zM5 16h14v6z'],
} satisfies Record<Action, [string, string]>

const button = (action: Action) => {
  const [name, path] = actions[action]
  return `<button type="button" data-action="${action}" aria-label="${name}" title="${name}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`
}

// Clip in document space so an edge coincident with the paper is visible
// even when the viewport extends into the gray area outside the drawing.
function visiblePolygon(points: number[][]) {
  for (const [axis, edge, sign] of [[0, 0, 1], [1, 0, 1], [0, surface.width, -1], [1, surface.height, -1]]) {
    const clipped: number[][] = []
    let previous = points.at(-1)!
    for (const point of points) {
      const inside = (point[axis] - edge) * sign >= 0
      if (inside !== ((previous[axis] - edge) * sign >= 0)) {
        const fraction = (edge - previous[axis]) / (point[axis] - previous[axis])
        clipped.push(point.map((value, i) => previous[i] + (value - previous[i]) * fraction))
      }
      if (inside) clipped.push(point)
      previous = point
    }
    points = clipped
  }
  return points.map(point => point.join(',')).join(' ')
}

export function navigatorPanel(nav: Navigation, canvas: HTMLCanvasElement) {
  const document = canvas.ownerDocument
  const content = document.createElement('div')
  content.className = 'navigator'
  content.innerHTML = `<div class="navigator-preview" role="group" tabindex="0" aria-label="Canvas overview"
    aria-description="Use arrow keys to pan and Home to center."><div class="navigator-paper">
    <svg viewBox="0 0 ${surface.width} ${surface.height}" aria-hidden="true" focusable="false">
      <polygon class="navigator-viewport" vector-effect="non-scaling-stroke"/>
    </svg>
    </div></div>
    <div class="navigator-controls" role="group" aria-label="Navigator controls">
      <div class="navigator-row"><input type="range" class="navigator-zoom" min="-3" max="3" step=".01" aria-label="Navigator zoom">
        <span class="navigator-percent" aria-hidden="true"></span>${button('out')}${button('in')}${button('resetZoom')}${button('reset')}</div>
      <div class="navigator-row"><input type="range" class="navigator-angle" min="-180" max="180" step="1" aria-label="Navigator rotation">
        <span class="navigator-degrees" aria-hidden="true"></span>${button('left')}${button('right')}${button('resetRotation')}${button('mirror')}${button('vertical')}</div>
    </div>`
  const preview = content.querySelector<HTMLElement>('.navigator-preview')!
  const paper = content.querySelector<HTMLElement>('.navigator-paper')!
  const outline = content.querySelector<SVGPolygonElement>('.navigator-viewport')!
  const zoom = content.querySelector<HTMLInputElement>('.navigator-zoom')!
  const angle = content.querySelector<HTMLInputElement>('.navigator-angle')!
  const percent = content.querySelector<HTMLElement>('.navigator-percent')!
  const degrees = content.querySelector<HTMLElement>('.navigator-degrees')!
  const controls = Array.from(content.querySelectorAll<HTMLButtonElement>('button[data-action]'))
  const mirror = controls.find(control => control.dataset.action === 'mirror')!
  const vertical = controls.find(control => control.dataset.action === 'vertical')!
  zoom.oninput = () => nav.adjust('zoom', 2 ** zoom.valueAsNumber)
  angle.oninput = () => nav.adjust('angle', angle.valueAsNumber)
  for (const control of controls) control.onclick = () => nav.act(control.dataset.action as Action)

  const copy = document.createElement('canvas')
  copy.width = 320
  copy.height = 240
  const context = copy.getContext('2d')
  function refresh() {
    if (!context || !canvas.width || !canvas.height) return
    context.clearRect(0, 0, copy.width, copy.height)
    context.drawImage(canvas, 0, 0, copy.width, copy.height)
    paper.style.backgroundImage = `url("${copy.toDataURL()}")`
  }

  const viewport = () => canvas.parentElement!.getBoundingClientRect()
  function center() {
    const { left, top, width, height } = viewport()
    const bounds = nav.bounds()
    const [x, y] = bounds.local(left + width / 2, top + height / 2)
    return { x: x / bounds.width, y: y / bounds.height }
  }

  function sync() {
    zoom.value = String(Math.log2(nav.zoom))
    angle.value = String(nav.angle > 180 ? nav.angle - 360 : nav.angle < -180 ? nav.angle + 360 : nav.angle)
    zoom.setAttribute('aria-valuetext', percent.textContent = `${(nav.zoom * 100).toFixed(1)}%`)
    angle.setAttribute('aria-valuetext', degrees.textContent = `${angle.value}°`)
    mirror.setAttribute('aria-pressed', String(nav.mirror))
    vertical.setAttribute('aria-pressed', String(nav.vertical))

    const { left, top, right, bottom, width, height } = viewport()
    const sheet = canvas.getBoundingClientRect()
    // Ignore rounding at the edges when the whole sheet is on screen.
    const cropped = width && height && sheet.width && sheet.height &&
      (sheet.left < left - .5 || sheet.top < top - .5 || sheet.right > right + .5 || sheet.bottom > bottom + .5)
    if (!cropped) {
      outline.removeAttribute('points')
      return
    }
    const bounds = nav.bounds()
    const points = [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => {
      const [u, v] = bounds.local(x, y)
      return [u / bounds.width * surface.width, v / bounds.height * surface.height]
    })
    outline.setAttribute('points', visiblePolygon(points))
  }

  let drag: { id: number; x: number; y: number } | undefined
  const position = (event: PointerEvent) => {
    const { left, top, width, height } = paper.getBoundingClientRect()
    return { x: (event.clientX - left) / width, y: (event.clientY - top) / height }
  }
  function pan(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const { x, y } = position(event)
    nav.centerOn(x + drag.x, y + drag.y)
  }
  function cancel() {
    const id = drag?.id
    drag = undefined
    delete preview.dataset.panning
    if (id !== undefined && preview.hasPointerCapture(id)) preview.releasePointerCapture(id)
  }
  preview.onpointerdown = event => {
    if (drag || event.button || !event.isPrimary || !paper.contains(event.target as Node)) return
    const point = position(event)
    // Keep the grabbed point under the pointer when dragging within the view.
    const anchor = event.target === outline ? center() : point
    try { preview.setPointerCapture(event.pointerId) } catch { return }
    event.preventDefault()
    preview.focus({ preventScroll: true })
    drag = { id: event.pointerId, x: anchor.x - point.x, y: anchor.y - point.y }
    preview.dataset.panning = ''
    pan(event)
  }
  preview.onpointermove = pan
  preview.onpointerup = event => { if (drag?.id === event.pointerId) { pan(event); cancel() } }
  preview.onpointercancel = preview.onlostpointercapture = event => { if (drag?.id === event.pointerId) cancel() }
  preview.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const move = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }
    if (event.key === 'Home') nav.centerOn(.5, .5)
    else if (Object.hasOwn(move, event.key)) {
      const [dx, dy] = move[event.key as keyof typeof move]
      const { x, y } = center()
      nav.centerOn(x + dx, y + dy)
    } else return
    event.preventDefault()
  }

  return { label: 'Navigator', content, sync, refresh, cancel }
}

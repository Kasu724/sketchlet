import { surface, type SketchletCanvas } from '../contract.js'
import type { Point } from '../core/region.js'
import type { Navigation } from './navigation.js'

const { width, height } = surface
export const lassoPath = 'M5 13C-1 9 6 3 13 3s11 4 7 9c-3 4-11 6-15 4-3-2 0-6 3-4 3 2-1 6-5 8'
const icons = {
  Lasso: lassoPath,
  Rectangle: 'M4 4H20V20H4Z',
  Ellipse: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
  Polyline: 'M3 12 12 3 12 9 21 8 19 17 10 21Z',
}
type Shape = keyof typeof icons
type Operation = 'replace' | 'add' | 'subtract' | 'intersect'
type Pointer = { id: number; x: number; y: number }
type SelectionActions = {
  get: () => Uint8Array | undefined
  set: (mask?: Uint8Array) => void
  busy: () => boolean
  guard: (action: () => void) => void
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n))
const box = (a: Point, b: Point) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]),
  Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])] as const

function constraint(start: Point, end: Point): Point {
  const [x, y] = start
  const left = end[0] < x, up = end[1] < y
  const side = Math.min(Math.max(Math.abs(end[0] - x), Math.abs(end[1] - y)),
    left ? x : width - x, up ? y : height - y)
  return [x + (left ? -side : side), y + (up ? -side : side)]
}

const combine = {
  add: (previous: number, next: number) => Math.max(previous, next),
  subtract: (previous: number, next: number) => Math.max(0, previous - next),
  intersect: (previous: number, next: number) => Math.min(previous, next),
}

function maskFromPath(document: Document, path: string, antialias: boolean,
  operation: Operation, previous: Uint8Array | undefined) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  try {
    const context = sheet.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Could not create a selection mask')
    context.fill(new Path2D(path), 'evenodd')
    const { data } = context.getImageData(0, 0, width, height)
    const next = new Uint8Array(width * height)
    for (let i = 0; i < next.length; i++) {
      const alpha = data[i * 4 + 3]
      next[i] = antialias ? alpha : alpha >= 128 ? 255 : 0
    }
    if (operation === 'replace' || (!previous && operation === 'add')) return next
    if (!previous) return
    const apply = combine[operation]
    for (let i = 0; i < next.length; i++) next[i] = apply(previous[i], next[i])
    return next
  } finally {
    sheet.width = sheet.height = 0
  }
}

// Trace closed contours, including holes. Each directed edge keeps selected pixels on its right.
// Merge consecutive edges so large selections stay cheap to animate and reposition.
export function outlinePath(mask: Uint8Array, contours?: Point[][], threshold = 128): string {
  const stride = width + 1
  const edges = new Uint8Array(stride * (height + 1))
  const starts: number[] = []
  function mark(vertex: number, direction: number) {
    if (!edges[vertex]) starts.push(vertex)
    edges[vertex] |= 1 << direction
  }
  let covered = false
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x
      covered ||= mask[pixel] > 0
      if (mask[pixel] < threshold) continue
      const vertex = y * stride + x
      if (!y || mask[pixel - width] < threshold) mark(vertex, 0)
      if (x === width - 1 || mask[pixel + 1] < threshold) mark(vertex + 1, 1)
      if (y === height - 1 || mask[pixel + width] < threshold) mark(vertex + stride + 1, 2)
      if (!x || mask[pixel - 1] < threshold) mark(vertex + stride, 3)
    }
  }
  if (!starts.length && covered && threshold > 1) return outlinePath(mask, contours, 1)
  const step = [1, stride, -1, -stride]
  const path: string[] = []
  for (const start of starts) {
    while (edges[start]) {
      let vertex = start
      let direction = 31 - Math.clz32(edges[start] & -edges[start])
      const contour: Point[] = [[start % stride, Math.floor(start / stride)]]
      contours?.push(contour)
      path.push('M' + start % stride + ' ' + Math.floor(start / stride))
      do {
        edges[vertex] &= ~(1 << direction)
        vertex += step[direction]
        if (vertex === start) break
        const right = (direction + 1) % 4
        const next = edges[vertex] & (1 << right) ? right : edges[vertex] & (1 << direction) ? direction : (direction + 3) % 4
        if (next !== direction) {
          contour.push([vertex % stride, Math.floor(vertex / stride)])
          path.push(direction % 2 ? 'V' + Math.floor(vertex / stride) : 'H' + vertex % stride)
        }
        direction = next
      } while (edges[vertex])
      path.push('Z')
    }
  }
  return path.join('')
}


export const selectionStyles = `
.selection-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) }
.selection-list button { display:flex; align-items:center; gap:6px; min-height:36px; padding:3px 6px;
  border-radius:0; border-right-color:var(--line); border-bottom-color:var(--line); font-size:11px }
.selection-list svg { flex:none; width:19px; height:19px; stroke-width:1.25 }
.selection-settings > label { display:flex; justify-content:space-between; min-height:28px }
.selection-settings select { flex:1; background:#33353b; padding:2px 4px }
.selection-help { margin:0; font-size:11px; color:#e0e5ed }
.selection-overlay { position:absolute; inset:0; width:100%; height:100%; z-index:1; pointer-events:none }
.selection-overlay path { fill:none; stroke-width:1px; stroke-linecap:butt; stroke-linejoin:round }
.selection-edge { stroke:black }
.selection-ants { stroke:white; stroke-dasharray:4 4; animation:selection-march .65s linear infinite }
.selection-draft { stroke:#25436b; stroke-dasharray:3 3 }
.selection-draft-base { stroke:white }
.selection-overlay circle { fill:white; stroke:#25436b; stroke-width:1px }
@keyframes selection-march { to { stroke-dashoffset:-8px } }
@media (prefers-reduced-motion:reduce) { .selection-ants { animation:none } }
`

export function selectionTools(host: SketchletCanvas, nav: Navigation, canvas: HTMLCanvasElement,
  viewport: HTMLElement, actions: SelectionActions, dismiss: () => void) {
  const document = canvas.ownerDocument
  const content = document.createElement('div')
  const shapes = Object.keys(icons) as Shape[]
  content.innerHTML = `<div class="selection-list" role="group" aria-label="Selection shapes">${shapes.map(shape => `
    <button type="button" aria-label="${shape} selection"><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="${icons[shape]}"${shape === 'Lasso' ? '' : ' stroke-dasharray="2 2"'}/></svg>${shape}</button>`).join('')}</div>
    <p class="selection-help" role="status"></p>`
  const properties = document.createElement('div')
  properties.className = 'properties selection-settings'
  properties.innerHTML = `<strong></strong>
    <label><span>Mode</span><select aria-label="Selection mode">
      <option value="replace">Replace</option><option value="add">Add</option>
      <option value="subtract">Subtract</option><option value="intersect">Intersect</option>
    </select></label>
    <label>Anti-aliasing <input type="checkbox" aria-label="Selection anti-aliasing" checked></label>`
  const help = content.querySelector('p')!
  const buttons = content.querySelectorAll('button')
  const mode = properties.querySelector('select')!
  const antialias = properties.querySelector('input')!

  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'selection-overlay')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('hidden', '')
  const group = document.createElementNS(ns, 'g')
  function svgPath(style: string) {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('class', style)
    path.setAttribute('vector-effect', 'non-scaling-stroke')
    group.append(path)
    return path
  }
  const edge = svgPath('selection-edge')
  const ants = svgPath('selection-ants')
  const draftBase = svgPath('selection-draft-base')
  const draftLine = svgPath('selection-draft')
  const startMarker = document.createElementNS(ns, 'circle')
  startMarker.setAttribute('r', '3.5')
  svg.append(group, startMarker)
  viewport.append(svg)

  let selected: Shape = 'Lasso'
  let pointer: Pointer | undefined
  let nodes: Point[] = []
  let end: Point | undefined
  let constrained = false
  let mask: Uint8Array | undefined
  let outline = ''
  const contours: Point[][] = []
  let projecting = false

  function preview(project?: (point: Point) => Point) {
    projecting = !!project
    const path = project ? contours.map(points => 'M' + points.map(p => project(p).join(' ')).join('L') + 'Z').join('') : outline
    edge.setAttribute('d', path)
    ants.setAttribute('d', path)
  }
  let moving = false

  const active = () => !host.disabled && nav.mode === 'selection' && !actions.busy()
  const multi = () => selected === 'Polyline'
  const polygon = () => multi() || selected === 'Lasso'
  function guidance() {
    if (multi()) return 'Click corners. Double-click or click the first corner to close. Delete removes the last corner. Esc cancels.'
    if (selected === 'Lasso') return 'Drag a loop around the area to select.'
    return 'Drag to select. Hold Shift for equal width and height.'
  }

  function release() {
    const id = pointer?.id
    pointer = undefined
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function cancel() {
    release()
    nodes = []
    end = undefined
    constrained = false
    moving = false
    renderDraft()
  }

  function select(shape: Shape) {
    selected = shape
    properties.querySelector('strong')!.textContent = shape
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(shapes[i] === shape)))
    help.textContent = guidance()
    cancel()
  }
  shapes.forEach((shape, i) => {
    buttons[i].onclick = () => {
      if (host.disabled) return
      actions.guard(() => {
        select(shape)
        nav.update()
        dismiss()
        canvas.focus({ preventScroll: true })
      })
    }
  })

  function location(event: PointerEvent, bounds = nav.bounds()): Point {
    const [x, y] = bounds.local(event.clientX, event.clientY)
    return [clamp(x * width / bounds.width, width), clamp(y * height / bounds.height, height)]
  }

  function outside(point: Point) {
    const current = actions.get()
    return !!current && !current[Math.min(height - 1, Math.floor(point[1])) * width +
      Math.min(width - 1, Math.floor(point[0]))]
  }

  function drawPath(closed: boolean) {
    if (!nodes.length) return ''
    if (polygon()) {
      const points = !closed && end ? [...nodes, end] : nodes
      if (points.length < (closed ? 3 : 2)) return ''
      return 'M' + points.map(point => point.map(n => Math.round(n * 100) / 100).join(' ')).join('L') + (closed ? 'Z' : '')
    }
    if (!end) return ''
    const [x, y, w, h] = box(nodes[0], constrained ? constraint(nodes[0], end) : end)
    if (!w || !h) return ''
    if (selected === 'Rectangle') return `M${x} ${y}h${w}v${h}h${-w}Z`
    return `M${x} ${y + h / 2}a${w / 2} ${h / 2} 0 1 0 ${w} 0a${w / 2} ${h / 2} 0 1 0 ${-w} 0Z`
  }

  function renderDraft() {
    const path = drawPath(false)
    draftBase.setAttribute('d', path)
    draftLine.setAttribute('d', path)
    const marker = multi() && nodes.length > 0
    startMarker.toggleAttribute('hidden', !marker)
    if (marker) {
      const [x, y] = nav.project(nodes[0])
      startMarker.setAttribute('cx', String(x))
      startMarker.setAttribute('cy', String(y))
    }
    svg.toggleAttribute('hidden', !outline && !path && !marker)
  }

  function sync(shown: boolean) {
    content.hidden = properties.hidden = !shown
    const busy = actions.busy()
    if ((!shown || busy || host.disabled) && (pointer || nodes.length)) cancel()
    const current = actions.get()
    if (current !== mask) {
      mask = current
      contours.length = 0
      outline = mask ? outlinePath(mask, contours) : ''
      preview()
    } else if (!busy && projecting) preview()
    if (!mask && !shown && !nodes.length) {
      svg.setAttribute('hidden', '')
      return
    }
    const [x, y] = nav.project([0, 0])
    const right = nav.project([1, 0])
    const down = nav.project([0, 1])
    group.setAttribute('transform', `matrix(${right[0] - x} ${right[1] - y} ${down[0] - x} ${down[1] - y} ${x} ${y})`)
    renderDraft()
  }

  function append(point: Point, spacing: number) {
    const previous = nodes[nodes.length - 1]
    if (previous && distance(previous, point) < spacing) return
    if (nodes.length >= 8192) nodes[nodes.length - 1] = point
    else nodes.push(point)
  }

  function finish() {
    const path = drawPath(true)
    cancel()
    if (!path) return
    actions.set(maskFromPath(document, path, antialias.checked, mode.value as Operation, actions.get()))
  }

  viewport.addEventListener('pointerdown', event => {
    if (!active() || event.altKey || event.button !== 0 || !event.isPrimary || pointer) return
    if (event.target !== canvas) {
      if (event.target === viewport && !nodes.length && actions.get()) actions.set()
      return
    }
    if (event.defaultPrevented) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    end = location(event)
    constrained = event.shiftKey
    if (!multi()) nodes.push(end)
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    moving = false
    try { canvas.setPointerCapture(event.pointerId) } catch { /* Synthetic pointer input. */ }
    renderDraft()
  })
  viewport.addEventListener('pointermove', event => {
    if (!active()) return
    if (pointer?.id === event.pointerId) {
      moving ||= Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= 3
      const bounds = nav.bounds()
      end = location(event, bounds)
      constrained = event.shiftKey
      if (selected === 'Lasso') {
        const coalesced = event.getCoalescedEvents?.()
        for (const sample of coalesced ?? []) append(location(sample, bounds), 1)
        append(end, 1)
      }
      renderDraft()
    } else if (!pointer && multi() && nodes.length && event.isPrimary) {
      end = event.target === canvas ? location(event) : undefined
      renderDraft()
    }
  })
  viewport.addEventListener('pointerleave', () => {
    if (pointer || !multi() || !nodes.length) return
    end = undefined
    renderDraft()
  })
  viewport.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return
    if (!active()) { cancel(); return }
    moving ||= Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= 3
    end = location(event)
    constrained = event.shiftKey
    release()
    if (multi()) {
      if (!nodes.length && outside(end) && mode.value === 'replace') {
        cancel()
        actions.set()
      } else if (nodes.length >= 3 && distance(nav.project(nodes[0]), nav.project(end)) <= 8) finish()
      else {
        append(end, 1)
        renderDraft()
      }
    } else if (moving) {
      if (selected === 'Lasso') append(end, .1)
      finish()
    } else {
      const clear = outside(nodes[0])
      cancel()
      if (clear) actions.set()
    }
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    viewport.addEventListener(type, event => { if (pointer?.id === event.pointerId) cancel() })
  }
  viewport.addEventListener('dblclick', event => {
    if (active() && event.target === canvas && multi() && nodes.length >= 3) finish()
  })
  viewport.addEventListener('keydown', event => {
    if (event.target !== canvas || !active() || event.isComposing || event.defaultPrevented) return
    if (event.key === 'Shift' && pointer && !polygon()) {
      constrained = true
      renderDraft()
    } else if (event.key === 'Escape' && (nodes.length || pointer)) {
      event.preventDefault()
      cancel()
    } else if (event.key === 'Delete' && multi() && nodes.length) {
      event.preventDefault()
      nodes.pop()
      renderDraft()
    }
  }, true)
  viewport.addEventListener('keyup', event => {
    if (event.key === 'Shift' && pointer && !polygon()) {
      constrained = false
      renderDraft()
    }
  })

  select('Lasso')
  return { content, properties, get name() { return selected }, sync, cancel, preview }
}

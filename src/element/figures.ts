import { surface, type Sample, type SketchletCanvas } from '../contract.js'
import type { Navigation } from './navigation.js'

const icons = {
  'Straight line': 'M7 22L87 5',
  Curve: 'M7 23Q29 -7 87 10',
  Polyline: 'M7 21L25 5L52 20L87 7',
  'Continuous curve': 'M6 20C36 -22 53 50 88 6',
  'Bézier curve': 'M6 22C6 -8 84 37 87 4',
  'Lasso fill': 'M14 20C-4 11 34 0 58 6S96 6 74 19S35 30 14 20Z',
  Rectangle: 'M12 4H82V24H12Z',
  Ellipse: 'M12 14a35 11 0 1 0 70 0a35 11 0 1 0-70 0',
  Polygon: 'M8 11L42 3L84 9L73 24L18 22Z',
}
type Shape = keyof typeof icons
type Point = [number, number]
const { width, height } = surface
const bound = (value: number, max: number) => Math.max(0, Math.min(value, max))
const point = (x: number, y: number): Point => [bound(x, width), bound(y, height)]
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

function curve(a: Point, b: Point, c: Point, d?: Point, count = 80) {
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count, u = 1 - t
    const at = (k: number) => d
      ? u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]
      : u * u * a[k] + 2 * t * u * b[k] + t * t * c[k]
    return point(at(0), at(1))
  })
}

function smooth(points: Point[]) {
  const result = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1]
    const end: Point = i === points.length - 2 ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    result.push(...curve(result[result.length - 1], a, end, undefined, 24).slice(1))
  }
  return result
}

function geometry(shape: Shape, nodes: Point[], end: Point, sides: number, constrain: boolean): Point[] {
  const [x, y] = nodes[0]
  let [right, bottom] = end
  if (shape === 'Polyline' || shape === 'Continuous curve' || shape === 'Lasso fill') {
    const points = [...nodes, end]
    return shape === 'Continuous curve' && points.length > 2 ? smooth(points) : points
  }
  if (nodes.length > 1) {
    return nodes[2] ? curve(nodes[0], nodes[2], end, nodes[1]) : curve(nodes[0], end, nodes[1])
  }
  if (shape === 'Straight line' || shape === 'Curve' || shape === 'Bézier curve') {
    if (!constrain) return [nodes[0], end]
    const angle = Math.round(Math.atan2(bottom - y, right - x) / (Math.PI / 4)) * Math.PI / 4
    const length = distance(nodes[0], end)
    return [nodes[0], point(x + length * Math.cos(angle), y + length * Math.sin(angle))]
  }
  if (constrain) {
    const side = Math.min(Math.max(Math.abs(right - x), Math.abs(bottom - y)),
      right < x ? x : width - x, bottom < y ? y : height - y)
    right = x + (right < x ? -side : side)
    bottom = y + (bottom < y ? -side : side)
  }
  if (shape === 'Rectangle') return [[x, y], [right, y], [right, bottom], [x, bottom], [x, y]]
  const count = shape === 'Ellipse' ? 144 : sides
  const rx = (right - x) / 2, ry = (bottom - y) / 2
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = 2 * Math.PI * (i % count) / count
    return point(x + rx * (1 + Math.sin(angle)), y + ry * (1 - Math.cos(angle)))
  })
}

export const figureStyles = `
.figure-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); max-height:clamp(140px,26cqh,260px); overflow:auto }
.figure-list button { border-radius:0; border-right-color:#292a2e; border-bottom-color:#292a2e; font-size:11px; padding:2px; min-height:40px }
.figure-list svg { width:100%; height:22px; display:block; stroke-width:2.2 }
.figure-options { display:flex; align-items:center; gap:12px; padding:6px 10px }
.figure-options input { vertical-align:middle; margin-right:4px }
.figure-help { margin:0; padding:5px 10px; font-size:11px; color:#e0e5ed; background:#373a40 }
.viewport canvas, .figure-preview { grid-area:1 / 1 }
.figure-preview { width:min(94cqw, 125.3333cqh); height:auto; aspect-ratio:4/3; pointer-events:none; position:relative; z-index:1 }
`

export type CommitFigure = (points: Sample[], color: string, size: number, opacity: number, fill: boolean) => boolean

export function figureTools(
  host: SketchletCanvas, nav: Navigation, canvas: HTMLCanvasElement, viewport: HTMLElement,
  commit: CommitFigure, dismiss: () => void,
) {
  const content = document.createElement('div')
  const shapes = Object.keys(icons) as Shape[]
  content.innerHTML = `<div class="figure-list">${shapes.map(name => `<button type="button">
    <svg viewBox="0 0 94 28" aria-hidden="true"><path d="${icons[name]}" fill="${name === 'Lasso fill' ? 'currentColor' : 'none'}"/></svg>${name}</button>`).join('')}</div>
    <div class="figure-options"><label><input type="checkbox">Fill</label>
      <label>Sides <input type="number" min="3" max="12" step="1" value="5"></label></div>
    <p class="figure-help" role="status"></p>`
  const properties = document.createElement('div')
  properties.className = 'properties'
  properties.innerHTML = `<strong></strong>
    <label><span>Opacity</span><input type="range" aria-label="Figure opacity" min="1" max="100" value="100"><output>100%</output></label>
    <p>Use Brush Size to set the outline width.</p>`
  const opacity = properties.querySelector('input')!
  opacity.oninput = () => { properties.querySelector('output')!.textContent = opacity.value + '%' }
  const buttons = content.querySelectorAll('button')
  const fill = content.querySelector('input')!
  const sides = content.querySelectorAll('input')[1]
  const help = content.querySelector('p')!
  const options = content.querySelector<HTMLElement>('.figure-options')!
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'figure-preview')
  svg.setAttribute('viewBox', '0 0 1200 900')
  svg.setAttribute('aria-hidden', 'true')
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
  line.setAttribute('stroke-linejoin', 'round')
  line.setAttribute('stroke-linecap', 'round')
  line.setAttribute('fill-rule', 'evenodd')
  svg.append(line)
  let selected: Shape = 'Straight line'
  let pointer: number | undefined
  let nodes: Point[] = []
  let path: Point[] = []
  let ink = '', size = 0, alpha = 100, solid = false

  function guidance() {
    if (selected === 'Curve' || selected === 'Bézier curve') {
      if (nodes.length < 2) return 'Drag between endpoints, then click to set the bend.'
      if (selected === 'Curve') return 'Click to set the bend. Esc cancels.'
      return 'Click to set control point ' + (nodes.length - 1) + ' of 2. Esc cancels.'
    }
    if (selected === 'Polyline' || selected === 'Continuous curve') return 'Click points. Double-click or Enter finishes. Esc cancels.'
    if (selected === 'Lasso fill') return 'Draw a freehand loop and release to fill.'
    if (selected === 'Straight line') return 'Drag to draw. Hold Shift for 45° steps.'
    return 'Drag to draw. Hold Shift for equal width and height.'
  }

  function cancel() {
    const id = pointer
    pointer = undefined
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    nodes = []
    path = []
    svg.remove()
    help.textContent = guidance()
  }
  function select(shape: Shape) {
    selected = shape
    properties.querySelector('strong')!.textContent = shape
    cancel()
    shapes.forEach((name, i) => buttons[i].setAttribute('aria-pressed', String(name === shape)))
    options.hidden = !['Rectangle', 'Ellipse', 'Polygon'].includes(shape)
    sides.parentElement!.hidden = shape !== 'Polygon'
    nav.update()
  }
  shapes.forEach((name, i) => {
    buttons[i].onclick = () => { select(name); dismiss(); canvas.focus({ preventScroll: true }) }
  })
  const sideCount = () => Math.min(12, Math.max(3, Math.round(sides.valueAsNumber || 5)))
  sides.onchange = () => { sides.value = String(sideCount()) }
  select('Straight line')

  function location(event: PointerEvent): Point {
    const bounds = nav.bounds()
    const [x, y] = bounds.local(event.clientX, event.clientY)
    return point(x * width / bounds.width, y * height / bounds.height)
  }

  function preview(event: PointerEvent) {
    const end = location(event)
    if (selected === 'Lasso fill' && distance(nodes[nodes.length - 1], end) >= 2 && nodes.length < 4096) nodes.push(end)
    path = geometry(selected, nodes, end, sideCount(), event.shiftKey)
    line.setAttribute('points', path.map(p => p.join(',')).join(' '))
    line.setAttribute('stroke', solid ? 'none' : ink)
    line.setAttribute('stroke-width', String(size))
    line.setAttribute('fill', solid ? ink : 'none')
    line.setAttribute('opacity', String(alpha / 100))
    svg.style.transform = canvas.style.transform
    if (!svg.isConnected) viewport.append(svg)
  }

  function finish(points: Point[]) {
    cancel()
    if (points.length < (solid ? 3 : 2) || points.every(p => distance(p, points[0]) < .1)) return
    const samples: Sample[] = []
    for (const [i, p] of points.entries()) {
      // Translucent outlines use the stamp renderer. Subdivide long edges
      // to stay within its per-segment limit even for a hairline figure.
      if (i && !solid && alpha < 100) {
        const previous = points[i - 1]
        const steps = Math.ceil(distance(previous, p) / 20)
        for (let j = 1; j < steps; j++) {
          const t = j / steps
          samples.push([(previous[0] + (p[0] - previous[0]) * t) / width,
            (previous[1] + (p[1] - previous[1]) * t) / height, .5])
        }
      }
      samples.push([p[0] / width, p[1] / height, .5])
    }
    if (!commit(samples, ink, size, alpha, solid)) help.textContent = 'History full. Undo to make space.'
  }
  const multi = () => selected === 'Polyline' || selected === 'Continuous curve'
  function finishMulti() {
    finish(selected === 'Continuous curve' && nodes.length > 2 ? smooth(nodes) : nodes)
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.target !== canvas || event.defaultPrevented || host.disabled || nav.mode !== 'figure' ||
      event.button !== 0 || !event.isPrimary || pointer !== undefined) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    if (!nodes.length) {
      nodes.push(location(event))
      ink = host.color
      size = host.penSize
      alpha = opacity.valueAsNumber
      solid = selected === 'Lasso fill' || (!options.hidden && fill.checked)
    }
    pointer = event.pointerId
    try { canvas.setPointerCapture(pointer) } catch { /* Synthetic input has no pointer capture. */ }
    preview(event)
  })
  viewport.addEventListener('pointermove', event => {
    if (nodes.length && (event.pointerId === pointer || (pointer === undefined && event.target === canvas && nav.mode === 'figure'))) preview(event)
  })
  viewport.addEventListener('pointerup', event => {
    if (pointer !== event.pointerId) return
    preview(event)
    pointer = undefined
    const end = location(event)
    if (multi()) {
      if (distance(nodes[nodes.length - 1], end) > .1) nodes.push(end)
      if (nodes.length >= 256) finishMulti()
    } else if ((selected === 'Curve' && nodes.length === 1) || (selected === 'Bézier curve' && nodes.length < 3)) {
      nodes.push(nodes.length === 1 ? path[1] : end)
      help.textContent = guidance()
    } else finish(path)
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    viewport.addEventListener(type, event => { if (pointer === event.pointerId) cancel() })
  }
  viewport.addEventListener('dblclick', () => { if (multi() && nodes.length) finishMulti() })
  viewport.addEventListener('keydown', event => {
    if (!nodes.length || event.target !== canvas) return
    if (event.key === 'Escape') cancel()
    else if (event.key === 'Enter' && multi()) finishMulti()
    else return
    event.preventDefault()
  }, true)
  return {
    content, properties, cancel,
    get name() { return selected },
    sync(active: boolean) {
      content.hidden = properties.hidden = !active
      if (!active && nodes.length) cancel()
      svg.style.transform = canvas.style.transform
    },
  }
}

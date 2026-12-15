import { surface, type SketchletCanvas } from '../contract.js'
import { corners, type Box, type Point, type Quad } from '../core/region.js'
import type { Navigation } from './navigation.js'

const handles = ['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left']
const resizeCursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize']
const rotateCursor = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M6 8a7 7 0 1 1-1 8M6 3v5h5' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M6 8a7 7 0 1 1-1 8M6 3v5h5' fill='none' stroke='%23202532' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\") 12 12, crosshair"

export const transformStyles = `
.viewport[data-transform] { cursor:var(--transform-cursor, move)!important }
.viewport[data-transform] > canvas { cursor:inherit!important }
.viewport[data-transform] > :is(.brush-cursor,.cursor-center,.cursor-mat) { display:none!important }
.transform-overlay { position:absolute; inset:0; width:100%; height:100%; overflow:visible; z-index:2; pointer-events:none }
.transform-overlay .backline, .transform-overlay .outline { fill:none; stroke-width:2.5px; stroke:#fff }
.transform-overlay .outline { stroke-width:1px; stroke:#373940 }
.transform-overlay rect { fill:#fff; stroke:#373940; stroke-width:1px; pointer-events:all }
.transform-controls { position:absolute; z-index:3; display:flex; width:min(190px, calc(100% - 16px));
  height:30px; transform:translateX(-50%); border-radius:3px; color:#fff; background:#494b50ed;
  box-shadow:0 1px 3px #0004; cursor:default }
.transform-controls button { display:flex; flex:1; align-items:center; justify-content:center; gap:8px; min-width:0 }
.transform-controls button + button { border-left-color:#ffffff26 }
.transform-controls svg { width:16px; height:16px; flex:none }
`

const plus = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const times = ([x, y]: Point, value: number): Point => [x * value, y * value]
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]
const midpoint = (a: Point, b: Point) => times(plus(a, b), .5)
const mapQuad = (q: Quad, fn: (point: Point, index: number) => Point): Quad =>
  [fn(q[0], 0), fn(q[1], 1), fn(q[2], 2), fn(q[3], 3)]
const handleAt = (q: Quad, index: number) => {
  const vertex = Math.floor(index / 2)
  return index % 2 ? midpoint(q[vertex], q[(vertex + 1) % 4]) : q[vertex]
}
const center = (q: Quad) => midpoint(midpoint(q[0], q[2]), midpoint(q[1], q[3]))
const edgeSide = (q: Quad, p: Point, i: number) => cross(minus(q[(i + 1) % 4], q[i]), minus(p, q[i]))
const horizontalOrVertical = ([x, y]: Point): Point => Math.abs(x) >= Math.abs(y) ? [x, 0] : [0, y]

type Target = number | 'inside' | 'outside'
type Modifiers = { constrain?: boolean; warp?: boolean }

function scale(quad: Quad, index: number, delta: Point, uniform: boolean) {
  const anchor = handleAt(quad, (index + 4) % 8)
  const across = minus(handleAt(quad, 3), handleAt(quad, 7))
  const down = minus(handleAt(quad, 5), handleAt(quad, 1))
  const area = cross(across, down)
  const toBasis = (p: Point): Point => [cross(p, down) / area, cross(across, p) / area]
  const direction = minus(handleAt(quad, index), anchor)
  const [u, v] = toBasis(direction)
  const [du, dv] = toBasis(delta)
  const minimumX = Math.min(1, 1 / Math.hypot(...across))
  const minimumY = Math.min(1, 1 / Math.hypot(...down))
  let sx = Math.abs(u) > .001 ? Math.max(minimumX, 1 + du / u) : 1
  let sy = Math.abs(v) > .001 ? Math.max(minimumY, 1 + dv / v) : 1
  if (uniform) sx = sy = Math.max(minimumX, minimumY, 1 + dot(delta, direction) / dot(direction, direction))
  return mapQuad(quad, point => {
    const [x, y] = toBasis(minus(point, anchor))
    return plus(anchor, plus(times(across, x * sx), times(down, y * sy)))
  })
}

function warp(quad: Quad, index: number, delta: Point) {
  const vertex = Math.floor(index / 2)
  const adjacent = index % 2 ? (vertex + 1) % 4 : vertex
  const candidate = (t: number) => mapQuad(quad, (p, i) => i === vertex || i === adjacent ? plus(p, times(delta, t)) : p)
  const turn = (q: Quad, i: number) => edgeSide(q, q[(i + 2) % 4], i)
  const minTurn = Math.min(1, ...quad.map((_, i) => turn(quad, i))) / 2
  const convex = (q: Quad) => q.every((_, i) => turn(q, i) >= minTurn)
  const target = candidate(1)
  if (convex(target)) return target

  // Stop at the last convex quad as the dragged edge or corner approaches its neighbor.
  let low = 0, high = 1
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2
    if (convex(candidate(middle))) low = middle
    else high = middle
  }
  return candidate(low)
}

export function transformQuad(quad: Quad, target: Target, from: Point, to: Point, { constrain = false, warp: distort = false }: Modifiers = {}): Quad {
  const delta = minus(to, from)
  if (delta[0] === 0 && delta[1] === 0) return quad
  if (target === 'inside') return mapQuad(quad, point => plus(point, constrain ? horizontalOrVertical(delta) : delta))
  if (target === 'outside') {
    const pivot = center(quad)
    const angle = ([x, y]: Point) => Math.atan2(y, x)
    let rotation = angle(minus(to, pivot)) - angle(minus(from, pivot))
    if (constrain) {
      const step = Math.PI / 4
      rotation = Math.round(rotation / step) * step
    }
    const cos = Math.cos(rotation), sin = Math.sin(rotation)
    return mapQuad(quad, point => {
      const [x, y] = minus(point, pivot)
      return plus(pivot, [x * cos - y * sin, x * sin + y * cos])
    })
  }
  if (distort) return warp(quad, target, constrain ? horizontalOrVertical(delta) : delta)
  return scale(quad, target, delta, !constrain)
}

function targetAt(quad: Quad, p: Point, radius: number): Target {
  let nearest: Target = 'outside'
  let distance = radius ** 2
  for (let i = 0; i < handles.length; i++) {
    const offset = minus(handleAt(quad, i), p)
    const square = dot(offset, offset)
    if (square < distance) { nearest = i; distance = square }
  }
  if (nearest !== 'outside') return nearest
  const sides = quad.map((_, i) => edgeSide(quad, p, i))
  return sides.every(value => value >= 0) || sides.every(value => value <= 0) ? 'inside' : 'outside'
}

function cursor(quad: Quad, target: Target, distort: boolean) {
  if (target === 'inside') return 'move'
  if (target === 'outside') return rotateCursor
  if (distort) return 'crosshair'
  const [x, y] = minus(handleAt(quad, target), handleAt(quad, (target + 4) % 8))
  return resizeCursors[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 4) % 4]
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

type Actions = {
  begin: (move: boolean) => Box | undefined
  preview: (quad: Quad) => void
  finish: (quad?: Quad) => void
}
type Drag = { pointer: number; origin: Point; quad: Quad; target: Target; last: PointerEvent }

export function transformTool(host: SketchletCanvas, nav: Navigation, canvas: HTMLCanvasElement, viewport: HTMLElement, actions: Actions) {
  const document = canvas.ownerDocument
  const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  overlay.setAttribute('class', 'transform-overlay')
  overlay.setAttribute('aria-hidden', 'true')
  overlay.innerHTML = '<polygon class="backline"/><polygon class="outline"/><path class="backline"/><path class="outline"/>' +
    handles.map(name => '<rect width="8" height="8" data-handle="' + name + '"/>').join('')
  const outlines = overlay.querySelectorAll('polygon')
  const marker = overlay.querySelectorAll('path')
  const grips = overlay.querySelectorAll('rect')
  const controls = document.createElement('div')
  controls.className = 'transform-controls'
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', 'Transform controls')
  controls.innerHTML = '<button type="button"><svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/></svg>OK</button>' +
    '<button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 16 16M4 20 20 4"/></svg>Cancel</button>'
  const [ok, cancelButton] = controls.querySelectorAll('button')

  let session: { quad: Quad; move: boolean } | undefined
  let drag: Drag | undefined
  let projected: Quad | undefined
  let hover: PointerEvent | undefined
  const active = () => !!session

  function focus() { canvas.focus({ preventScroll: true }) }
  function location(event: PointerEvent): Point {
    const bounds = nav.bounds()
    const [x, y] = bounds.local(event.clientX, event.clientY)
    return [x * surface.width / bounds.width, y * surface.height / bounds.height]
  }
  function hit(quad: Quad, event: PointerEvent) {
    const rect = viewport.getBoundingClientRect()
    return targetAt(quad, [event.clientX - rect.left, event.clientY - rect.top], event.pointerType === 'touch' ? 15 : 8)
  }
  function updateCursor(distort = hover?.ctrlKey || hover?.metaKey || false) {
    const target = projected && (drag?.target ?? (hover ? hit(projected, hover) : 'inside'))
    if (projected && target !== undefined) viewport.style.setProperty('--transform-cursor', cursor(projected, target, distort))
  }
  function sync() {
    if (!session || session.move) return
    const quad = projected = mapQuad(session.quad, point => nav.project(point))
    const points = quad.map(point => point.join(',')).join(' ')
    outlines.forEach(line => line.setAttribute('points', points))
    const [x, y] = center(quad)
    const plusPath = 'M' + (x - 4) + ' ' + y + 'h8M' + x + ' ' + (y - 4) + 'v8'
    marker.forEach(path => path.setAttribute('d', plusPath))
    grips.forEach((grip, i) => {
      const [left, top] = handleAt(quad, i)
      grip.setAttribute('x', String(left - 4))
      grip.setAttribute('y', String(top - 4))
    })
    const halfWidth = Math.min(95, Math.max(0, (viewport.clientWidth - 16) / 2))
    const top = Math.min(...quad.map(point => point[1]))
    const bottom = Math.max(...quad.map(point => point[1]))
    const bottomLimit = Math.max(0, viewport.clientHeight - 38)
    controls.style.left = clamp(x, halfWidth + 8, viewport.clientWidth - halfWidth - 8) + 'px'
    controls.style.top = clamp(bottom + 16 <= bottomLimit ? bottom + 16 : top - 46 < 0 ? bottomLimit : top - 46, 0, bottomLimit) + 'px'
    updateCursor()
  }

  function begin(move: boolean) {
    if (host.disabled || session) return false
    const box = actions.begin(move)
    if (!box) return false
    session = { quad: corners(box), move }
    viewport.dataset.transform = move ? 'move' : 'edit'
    if (!move) { viewport.append(overlay, controls); sync() }
    focus()
    return true
  }
  function release() {
    const pointer = drag?.pointer
    drag = undefined
    if (pointer !== undefined && viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer)
  }
  function finish(apply: boolean) {
    const current = session
    if (!current) return
    const refocus = controls.matches(':focus-within')
    session = projected = hover = undefined
    release()
    delete viewport.dataset.transform
    viewport.style.removeProperty('--transform-cursor')
    overlay.remove()
    controls.remove()
    actions.finish(apply ? current.quad : undefined)
    if (refocus && !host.disabled) focus()
  }
  const apply = () => finish(true)
  const cancel = () => finish(false)
  ok.onclick = apply
  cancelButton.onclick = cancel

  function change(event: PointerEvent, modifiers: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean } = event) {
    if (!session || !drag) return
    drag.last = event
    const p = location(event)
    if (!p.every(Number.isFinite)) return
    const { ctrlKey, metaKey, shiftKey } = modifiers
    const quad = transformQuad(drag.quad, drag.target, drag.origin, p, { constrain: shiftKey, warp: ctrlKey || metaKey })
    if (quad.every((point, i) => point.every((value, axis) => value === session!.quad[i][axis]))) return
    session.quad = quad
    actions.preview(quad)
    sync()
  }

  function endDrag() {
    release()
    if (session?.move) apply()
    else updateCursor()
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.defaultPrevented || host.disabled || !event.isPrimary) return
    if (controls.contains(event.target as Node)) { event.stopImmediatePropagation(); return }
    if (event.button !== 0) return
    if (!session && (nav.mode !== 'move' || event.altKey || event.target !== canvas)) return
    const p = location(event)
    if (!p.every(Number.isFinite)) return
    if (!session) {
      if (p[0] < 0 || p[0] > surface.width || p[1] < 0 || p[1] > surface.height || !begin(true)) return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    if (drag) return
    hover = event
    const target = projected ? hit(projected, event) : 'inside'
    drag = { pointer: event.pointerId, origin: p, quad: session!.quad, target, last: event }
    focus()
    try { viewport.setPointerCapture(event.pointerId) } catch { /* Synthetic input has no active pointer. */ }
    updateCursor()
  }, true)
  viewport.addEventListener('pointermove', event => {
    if (!session || !event.isPrimary) return
    hover = event
    if (drag?.pointer === event.pointerId) {
      event.stopImmediatePropagation()
      change(event)
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) endDrag()
    }
    updateCursor()
  }, true)
  viewport.addEventListener('pointerup', event => {
    if (drag?.pointer !== event.pointerId) return
    hover = event
    event.stopImmediatePropagation()
    change(event)
    endDrag()
  }, true)
  function interrupt(event: PointerEvent) {
    if (!session || drag?.pointer !== event.pointerId) return
    const quad = drag.quad
    release()
    if (session.move) cancel()
    else {
      session.quad = quad
      actions.preview(quad)
      sync()
    }
  }
  viewport.addEventListener('pointercancel', interrupt, true)
  viewport.addEventListener('lostpointercapture', interrupt, true)
  viewport.addEventListener('pointerleave', event => {
    hover = undefined
    if (drag && !viewport.hasPointerCapture(drag.pointer)) interrupt(event)
  })

  viewport.addEventListener('keydown', event => {
    if (!session || event.isComposing) return
    if (event.key === 'Escape') cancel()
    else if (event.key === 'Enter' && !controls.contains(event.target as Node)) apply()
    else return
    event.preventDefault()
    event.stopImmediatePropagation()
  }, true)
  function modifiers(event: KeyboardEvent) {
    if (!session || !['Control', 'Meta', 'Shift'].includes(event.key)) return
    if (drag) change(drag.last, event)
    updateCursor(event.ctrlKey || event.metaKey)
  }
  viewport.addEventListener('keydown', modifiers, true)
  viewport.addEventListener('keyup', modifiers, true)

  return { start() { begin(false) }, active, apply, cancel, sync }
}

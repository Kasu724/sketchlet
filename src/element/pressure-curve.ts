import { detailDefaults, type BrushPreset } from '../contract.js'
import { curveSegments, curveValue, legacyCurveSamples, maxCurvePoints } from '../core/curves.js'
import { setDetail, type ResponseCurve } from './brush-fields.js'

const tenth = (n: number) => Math.round(n * 10) / 10
const percent = (n: number) => Math.max(0, Math.min(100, tenth(n)))

// The document reader still understands legacy five-sample strokes. New
// brushes start with two endpoints, including old linear preset defaults.
function controls(values: number[]) {
  if (values.length !== legacyCurveSamples) return values
  const line = values.every((y, i) => y === values[0] + (values[4] - values[0]) * i / 4)
  return line ? [0, values[0], 100, values[4]] : values.flatMap((y, i) => [25 * i, y])
}

function move(points: number[], i: number, x: number, y: number) {
  const next = points.slice()
  if (i > 0 && i < points.length - 2) {
    const left = points[i - 2], right = points[i + 2]
    const gap = Math.min(0.1, (right - left) / 3)
    const bounded = Math.max(left + gap, Math.min(right - gap, percent(x)))
    if (bounded > left && bounded < right) next[i] = bounded
  }
  next[i + 1] = percent(y)
  return next
}

function remove(points: number[], i: number) {
  return [...points.slice(0, i), ...points.slice(i + 2)]
}

export function responseCurve(brush: BrushPreset, { key, title, strength }: ResponseCurve,
  update: () => void, commit: () => void, embedded = false): HTMLElement {
  const block = document.createElement(embedded ? 'div' : 'details')
  if (block instanceof HTMLDetailsElement) block.className = 'curve'
  const tilt = key.endsWith('TiltCurve')
  // Tilt samples start upright. Only the CSP-style popup displays them right to left.
  const reverse = embedded && tilt
  const mirror = (x: number) => reverse ? 100 - x : x
  const baseline = controls(detailDefaults[key])
  let points = controls(brush.detail?.[key] ?? baseline)
  const vertex = (x: number, y: number) => `${mirror(x)},${100 - y}`
  const inputName = (x: number) => {
    if (!tilt) return `${tenth(x)}% pressure`
    if (x === 0) return 'upright tilt (0°)'
    if (x === 100) return 'horizontal tilt (90°)'
    return `${tenth(x * .9)}° tilt`
  }
  const heading = embedded
    ? `<div class="dynamics-graph-heading">${tilt ? 'Tilt settings' : 'Pen pressure settings'}</div>`
    : `<summary>${title}</summary>`
  const axis = embedded
    ? (tilt ? ['Horizontal', 'Tilt', 'Vertical'] : ['0%', 'Pen pressure', '100%'])
    : (tilt ? ['Upright (0°)', 'Horizontal (90°)'] : ['0% pressure', '100% pressure'])
  block.innerHTML = `${heading}
    <div class="curve-layout" role="group" aria-label="${title}" dir="ltr">
      <div class="curve-output" aria-hidden="true"><span>100%</span>${embedded ? '<span>Output</span>' : ''}<span>0%</span></div>
      <div class="chart">
        <div class="curve-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline class="curve-guides"/>
            <path class="curve-line"/>
          </svg>
        </div>
      </div>
      <div class="curve-axis" aria-hidden="true">${axis.map(label => `<span>${label}</span>`).join('')}</div>
      <div class="curve-actions">
        <button type="button">Linear</button>
        ${tilt && !embedded ? '' : '<button type="button">Soft</button><button type="button">Firm</button>'}
      </div>
    </div>`
  const chart = block.querySelector<HTMLElement>('.chart')!
  const plot = chart.querySelector<HTMLElement>('.curve-plot')!
  const line = plot.querySelector('.curve-line')!
  const guides = plot.querySelector('.curve-guides')!
  const handles: HTMLElement[] = []
  // Keep handles in visual tab order and preserve focus during a drag.
  const offset = (index: number) => reverse ? points.length - 2 - index * 2 : index * 2
  const focus = (i: number) => handles[reverse ? handles.length - 1 - i / 2 : i / 2]?.focus({ preventScroll: true })
  function render() {
    let path = 'M' + vertex(points[0], points[1])
    for (const [x, y, endX, endY] of curveSegments(points)) {
      path += ' Q' + vertex(x, y) + ' ' + vertex(endX, endY)
    }
    line.setAttribute('d', path)
    const count = points.length / 2
    while (handles.length > count) handles.pop()!.remove()
    const vertices = []
    for (let j = 0; j < count; j++) {
      const i = offset(j)
      const x = points[i], y = points[i + 1]
      vertices.push(vertex(x, y))
      if (!handles[j]) {
        const point = document.createElement('div')
        point.className = 'curve-point'
        point.tabIndex = 0
        point.setAttribute('role', 'slider')
        point.setAttribute('aria-valuemin', '0')
        point.setAttribute('aria-valuemax', '100')
        point.setAttribute('aria-orientation', 'vertical')
        point.setAttribute('aria-description', 'Use arrows to move. Insert adds a point. Delete removes an interior point.')
        point.onkeydown = event => onKey(event, offset(j))
        handles.push(point)
        plot.append(point)
      }
      const point = handles[j]
      point.style.left = mirror(x) + '%'
      point.style.top = 100 - y + '%'
      point.classList.toggle('endpoint', j === 0 || j === count - 1)
      point.setAttribute('aria-label', 'Output at ' + inputName(x))
      point.setAttribute('aria-valuenow', String(y))
      point.setAttribute('aria-valuetext', tenth(y) + '% output')
    }
    guides.setAttribute('points', vertices.join(' '))
  }

  function apply(next: number[]) {
    points = next
    if (!embedded && strength !== 'pressure' && !brush.detail?.[strength]) setDetail(brush, strength, 100)
    setDetail(brush, key, points)
    render()
    update()
  }

  function insert(x: number, y: number) {
    if (points.length >= maxCurvePoints * 2) return
    let i = 2
    while (i < points.length - 2 && points[i] < x) i += 2
    if (points[i - 2] >= points[i]) return
    const next = points.slice()
    next.splice(i, 0, x, y)
    const result = move(next, i, x, y)
    if (result[i] <= result[i - 2] || result[i] >= result[i + 2]) return
    apply(result)
    return i
  }

  function onKey(event: KeyboardEvent, i: number) {
    if (drag || event.altKey || event.ctrlKey || event.metaKey) return
    const step = event.shiftKey ? 10 : 1
    const dx = reverse ? -step : step
    const x = points[i], y = points[i + 1]
    switch (event.key) {
      case 'ArrowUp': apply(move(points, i, x, y + step)); break
      case 'ArrowDown': apply(move(points, i, x, y - step)); break
      case 'ArrowLeft': apply(move(points, i, x - dx, y)); break
      case 'ArrowRight': apply(move(points, i, x + dx, y)); break
      case 'Home': apply(move(points, i, x, 0)); break
      case 'End': apply(move(points, i, x, 100)); break
      case 'Insert': {
        const neighbor = i === points.length - 2 ? i - 2 : i + 2
        const middle = (x + points[neighbor]) / 2
        const added = insert(middle, curveValue(points, middle / 100) * 100)
        if (added !== undefined) focus(added)
        break
      }
      case 'Backspace':
      case 'Delete':
        if (i > 0 && i < points.length - 2) {
          apply(remove(points, i))
          focus(i)
        }
        break
      default: return
    }
    event.preventDefault()
    commit()
  }

  type Drag = {
    id: number; i: number; start: number[]; x: number; y: number; added: boolean
    original: number[]; previous: BrushPreset['detail']
  }
  let drag: Drag | undefined
  chart.onpointerdown = event => {
    if (drag || !event.isPrimary || event.button) return
    event.preventDefault()
    const rect = plot.getBoundingClientRect()
    const px = event.clientX - rect.left, py = rect.bottom - event.clientY
    let nearest = event.pointerType === 'touch' ? 15 : 9
    let selected: number | undefined
    for (let i = 0; i < points.length; i += 2) {
      const distance = Math.hypot(px - mirror(points[i]) * rect.width / 100, py - points[i + 1] * rect.height / 100)
      if (distance < nearest) { selected = i; nearest = distance }
    }
    const original = points
    const previous = brush.detail && { ...brush.detail }
    const i = selected ?? insert(mirror(px * 100 / rect.width), py * 100 / rect.height)
    if (i === undefined) return
    drag = { id: event.pointerId, i, start: points, x: event.clientX, y: event.clientY, added: selected === undefined,
      original, previous }
    chart.setPointerCapture(event.pointerId)
    focus(i)
  }

  function track(event: PointerEvent, state: Drag) {
    const { start, i, x, y } = state
    const rect = plot.getBoundingClientRect()
    const dx = event.clientX - x, dy = event.clientY - y
    const outside = event.clientX < rect.left - 5 || event.clientX > rect.right + 5 ||
      event.clientY < rect.top - 5 || event.clientY > rect.bottom + 5
    const removing = outside && i > 0 && i < start.length - 2
    chart.classList.toggle('removing', removing)
    if (removing) {
      if (points.length === start.length) apply(remove(start, i))
      return
    }
    if (dx === 0 && dy === 0 && points === start) return
    const next = move(start, i, start[i] + (reverse ? -dx : dx) * 100 / rect.width, start[i + 1] - dy * 100 / rect.height)
    if (points.length === next.length && points[i] === next[i] && points[i + 1] === next[i + 1]) return
    apply(next)
    focus(i)
  }
  chart.onpointermove = event => {
    if (drag?.id === event.pointerId) track(event, drag)
  }
  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const state = drag
    drag = undefined
    if (event.type === 'pointerup') track(event, state)
    const removed = chart.classList.contains('removing')
    chart.classList.remove('removing')
    if (event.type !== 'pointerup' || (removed && state.added)) {
      // A cancelled gesture must also undo automatic channel activation.
      if (state.previous) brush.detail = state.previous
      else delete brush.detail
      points = state.original
      render()
      update()
    }
    if (removed) focus(state.i)
    if (points !== state.original) commit()
  }
  chart.onpointerup = chart.onpointercancel = chart.onlostpointercapture = finish
  const bend = (y: number) => [0, baseline[1], 50, y, 100, baseline[3]]
  const presets = [baseline, bend(75), bend(25)]
  block.querySelectorAll('button').forEach((button, i) => { button.onclick = () => { apply(presets[i]); commit() } })
  render()
  return block
}

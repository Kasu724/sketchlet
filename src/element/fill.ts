import { surface, type SketchletCanvas } from '../contract.js'
import { region, type RegionOptions } from '../core/regions.js'
import type { Navigation } from './navigation.js'

const { width, height } = surface
type Point = [number, number]
export interface FillActions {
  pixels(): Uint8ClampedArray
  apply(mask: Uint8Array, color: string, opacity: number): boolean
}

export const fillStyles = `
.fill-list { display:grid; grid-template-columns:1fr 1fr }
.fill-list button { height:58px; font-size:11.5px; border-radius:0; border-right-color:var(--line) }
.fill-list svg { display:block; margin:0 auto 4px; width:24px; height:24px }
.fill-settings > .fill-row { display:flex; gap:6px; align-items:center; min-height:30px;
  border-bottom:1px solid #ffffff20; text-transform:none; font-size:11.5px }
.fill-row select { flex:1; min-width:0; width:0; background:#33353b; padding:2px }
.fill-row input { flex:none }
.fill-settings .gap-levels { display:flex; gap:2px; flex:1; padding:0 }
.gap-levels button { flex:1; min-width:12px; min-height:19px; border-radius:1px; border-color:#2c2c30; padding:0 }
.gap-levels button.filled { background:#7387a8 }
.fill-preview { stroke:#20232d; fill:#a2c5ff25; stroke-width:2; stroke-dasharray:5 4;
  filter:drop-shadow(0 0 1px white) }
`

function enclosure(points: Point[]) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  try {
    const context = sheet.getContext('2d')
    if (!context) throw new Error('Could not create a selection mask')
    context.beginPath()
    for (const [x, y] of points) context.lineTo(x, y)
    context.closePath()
    context.fill('evenodd')
    const { data } = context.getImageData(0, 0, width, height)
    const inside = new Uint8Array(width * height)
    for (let i = 0; i < inside.length; i++) inside[i] = Number(data[i * 4 + 3] >= 128)
    return inside
  } finally {
    sheet.width = sheet.height = 0
  }
}

function settings(enclose: boolean) {
  const root = document.createElement('div')
  root.className = 'properties fill-settings'
  const slider = (name: string, min: number, max: number, value: number, unit = '') =>
    `<label><span>${name}</span><input type="range" aria-label="${name}" min="${min}" max="${max}" value="${value}"><output data-unit="${unit}"></output></label>`
  root.innerHTML = `<strong>${enclose ? 'Enclose and fill' : 'Fill'}</strong>
    ${enclose ? `<label class="fill-row">Target color<select>
      <option value="transparent">Transparent only</option>
      <option value="translucent">Include translucent</option>
      <option value="all">All enclosed colors</option></select></label>` :
      '<label class="fill-row"><input type="checkbox" checked>Apply to connected pixels only</label>'}
    <div class="fill-row"><label><input type="checkbox" data-gap checked> Close gap</label>
      <span class="gap-levels">${[1,2,3,4,5].map(n => `<button aria-label="Close gaps of ${n} px" title="${n} px"></button>`).join('')}</span></div>
    ${slider('Tolerance', 0, 100, enclose ? 30 : 10, '%')}
    ${slider('Area scaling', -10, 10, 0, 'px')}
    ${slider('Opacity', 1, 100, 100, '%')}
    <label class="fill-row"><input type="checkbox" data-aa checked>Anti-aliasing</label>`
  const [tolerance, expand, opacity] = root.querySelectorAll<HTMLInputElement>('input[type=range]')
  const close = root.querySelector<HTMLInputElement>('[data-gap]')!
  const aa = root.querySelector<HTMLInputElement>('[data-aa]')!
  const target = root.querySelector('select')
  const levels = root.querySelectorAll('button')
  let gap = 2
  const update = () => levels.forEach((level, i) => {
    level.classList.toggle('filled', close.checked && i < gap)
    level.setAttribute('aria-pressed', String(close.checked && i + 1 === gap))
  })
  levels.forEach((level, i) => {
    level.onclick = () => { close.checked = true; gap = i + 1; update() }
  })
  close.onchange = update
  update()
  function read(): RegionOptions & { opacity: number } {
    return {
      connected: !target && root.querySelector('input')!.checked,
      target: (target?.value ?? 'transparent') as RegionOptions['target'],
      antialias: aa.checked, tolerance: tolerance.valueAsNumber, gap: close.checked ? gap : 0,
      expand: expand.valueAsNumber, opacity: opacity.valueAsNumber,
    }
  }
  return { root, read }
}

export function fillTools(host: SketchletCanvas, nav: Navigation, canvas: HTMLCanvasElement,
  viewport: HTMLElement, actions: FillActions, dismiss: () => void) {
  const content = document.createElement('div')
  content.innerHTML = `<div class="fill-list">
    <button><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 12 9-9 8 8-9 9zM4 12h15M5 2l8 8M20 15q-5 7 0 7t0-7" /></svg>Fill</button>
    <button><svg viewBox="0 0 24 24" aria-hidden="true"><path stroke-dasharray="3 3" d="M3 12a9 8 0 1 0 18 0 9 8 0 1 0-18 0"/><path fill="currentColor" d="M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0"/></svg>Enclose and fill</button>
    </div><p class="figure-help" role="status"></p>`
  const properties = document.createElement('div')
  const options = [settings(false), settings(true)]
  properties.append(...options.map(option => option.root))
  const buttons = content.querySelectorAll('button')
  const help = content.querySelector('p')!
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'figure-preview')
  svg.setAttribute('viewBox', '0 0 1200 900')
  svg.setAttribute('aria-hidden', 'true')
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
  line.setAttribute('class', 'fill-preview')
  line.setAttribute('vector-effect', 'non-scaling-stroke')
  svg.append(line)
  let selected = 0
  let pointer: number | undefined
  let points: Point[] = []
  const guidance = () => selected ? 'Draw around closed areas, then release to fill them.' : 'Click an area to fill it with the foreground color.'
  function cancel() {
    const id = pointer
    pointer = undefined
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    svg.remove()
    line.points.clear()
    points = []
    help.textContent = guidance()
  }
  function select(index: number) {
    selected = index
    cancel()
    options.forEach(({ root }, i) => {
      root.hidden = i !== index
      buttons[i].setAttribute('aria-pressed', String(i === index))
    })
  }
  buttons.forEach((button, i) => {
    button.onclick = () => { select(i); nav.update(); dismiss(); canvas.focus({ preventScroll: true }) }
  })
  select(0)

  function point(event: PointerEvent): Point {
    const bounds = nav.bounds()
    const [x, y] = bounds.local(event.clientX, event.clientY)
    return [Math.max(0, Math.min(width, x * width / bounds.width)), Math.max(0, Math.min(height, y * height / bounds.height))]
  }
  function paint(seed: number | Uint8Array) {
    const config = options[selected].read()
    const mask = region(actions.pixels(), width, height, seed, config)
    if (!mask.some(Boolean)) help.textContent = 'No matching area. Try a wider loop or adjust the gap.'
    else if (!actions.apply(mask, host.color, config.opacity)) help.textContent = 'Not enough history space. Undo and try again.'
    else help.textContent = guidance()
  }
  function append(event: PointerEvent) {
    const p = point(event)
    const last = points[points.length - 1]
    if (last && (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1 || points.length >= 8192)) return
    points.push(p)
    const vertex = svg.createSVGPoint()
    vertex.x = p[0]
    vertex.y = p[1]
    line.points.appendItem(vertex)
  }
  viewport.addEventListener('pointerdown', event => {
    if (event.target !== canvas || event.defaultPrevented || host.disabled || nav.mode !== 'fill' ||
      event.button !== 0 || !event.isPrimary || pointer !== undefined) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    if (!selected) {
      const [x, y] = point(event)
      paint(Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x)))
      return
    }
    pointer = event.pointerId
    try { canvas.setPointerCapture(pointer) } catch { /* Synthetic pointer. */ }
    append(event)
    viewport.append(svg)
  })
  viewport.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) append(event)
  })
  viewport.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return
    append(event)
    const path = points
    cancel()
    if (path.length >= 3) paint(enclosure(path))
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    viewport.addEventListener(type, event => { if (event.pointerId === pointer) cancel() })
  }
  viewport.addEventListener('keydown', event => {
    if (pointer !== undefined && event.key === 'Escape') { event.preventDefault(); cancel() }
  }, true)
  return {
    content, properties, cancel,
    get name() { return selected ? 'Enclose and fill' : 'Fill' },
    sync(active: boolean) {
      content.hidden = properties.hidden = !active
      if (!active && pointer !== undefined) cancel()
      svg.style.transform = canvas.style.transform
    },
  }
}

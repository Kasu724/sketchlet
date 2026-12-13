import type { BrushPreset, BrushSettings, SketchletCanvas } from '../contract.js'
import { Renderer } from '../core/render.js'
import { readAbr } from '../brushes/abr.js'
import { readSut } from '../brushes/sut.js'

const sizes = [.7, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 100,
  120, 150, 170, 200, 250, 300, 400, 500, 600, 700, 800, 1000, 1200, 1500, 1700, 2000]
const fields = [
  ['opacity', 1, 100], ['flow', 1, 100], ['hardness', 0, 100], ['spacing', 1, 500],
  ['roundness', 1, 100], ['angle', -180, 180],
] as const
function preset(name: string, size: number, settings: Partial<BrushSettings> = {}): BrushPreset {
  return { name, size, opacity: 100, flow: 100, hardness: 100, spacing: 10, roundness: 100,
    angle: 0, pressure: true, ...settings }
}

// Draw a small sample with the same engine used for the artwork, independent
// of the current ink color. Crop the center strip for the preset button.
function preview(brush: BrushPreset) {
  const sheet = document.createElement('canvas')
  sheet.width = 240
  sheet.height = 180
  const strip = document.createElement('canvas')
  strip.width = 240
  strip.height = 44
  const context = sheet.getContext('2d')
  const crop = strip.getContext('2d')
  const image = new Image()
  image.alt = ''
  if (!context || !crop) return image
  const samples = new Float32Array(81 * 3)
  for (let i = 0; i <= 80; i++) {
    const t = i / 80
    samples.set([.06 + .88 * t, .5 - .055 * Math.sin(2 * Math.PI * t), Math.sin(t * Math.PI)], i * 3)
  }
  new Renderer(context).replay([{
    type: 'stroke', tool: 'pen', brush, size: Math.min(98, Math.sqrt(brush.size) * 17),
    color: '#ffffff', samples, used: samples.length, pressureSensitive: brush.pressure,
  }])
  crop.drawImage(sheet, 0, -68)
  image.src = strip.toDataURL()
  sheet.width = strip.width = 0
  return image
}

export function brushPanels(host: SketchletCanvas) {
  const presets = {
    pen: [preset('G-pen', 6), preset('Turnip pen', 15, { hardness: 78, roundness: 78 }),
      preset('Calligraphy', 30, { angle: -40, roundness: 24, spacing: 5 }),
      preset('Fine liner', 2, { pressure: false }), preset('Marker', 50, { roundness: 52, angle: 35, opacity: 55, pressure: false }),
      preset('Airbrush', 100, { hardness: 0, flow: 12, spacing: 8 })],
    eraser: [preset('Hard eraser', 36, { pressure: false }), preset('Soft eraser', 80, { pressure: false, hardness: 0, flow: 32 })],
  }
  const chosen = { pen: presets.pen[0], eraser: presets.eraser[0] }
  const original = new WeakMap<BrushPreset, BrushPreset>()
  const content = document.createElement('div')
  content.className = 'presets'
  content.innerHTML = `<div class="list"></div><div class="imports">
    <button title="Import Photoshop ABR or Clip Studio Paint SUT">＋ Import brush</button>
    <input type="file" accept=".abr,.sut" hidden><span>.abr / .sut</span></div>
    <div role="status"></div>`
  const list = content.querySelector<HTMLElement>('.list')!
  const status = content.querySelector<HTMLElement>('[role=status]')!
  const file = content.querySelector('input')!
  const importButton = content.querySelector('button')!
  const settings = document.createElement('div')
  settings.className = 'properties'
  settings.innerHTML = `<strong></strong>
    ${fields.map(([key, min, max]) => `<label><span>${key}</span><input type="range" min="${min}" max="${max}" data-key="${key}"><output></output></label>`).join('')}
    <div><label><input type="checkbox"> Size by pressure</label> <button>Reset brush</button></div>`
  const sliders = settings.querySelectorAll<HTMLInputElement>('input[type=range]')
  const pressure = settings.querySelector<HTMLInputElement>('input[type=checkbox]')!
  const size = document.createElement('div')
  size.className = 'size-panel'
  size.innerHTML = `<div class="size-control"><input type="range" min="0" max="1000" aria-label="Brush size">
    <input type="number" min="0.7" max="2000" step="0.1" aria-label="Brush size value">px</div>
    <div class="size-grid">${sizes.map(n => `<button title="${n} px" aria-label="${n} px" data-size="${n}">
      <i style="width:${Math.min(25, Math.max(1, n * .86))}px"></i><span>${n}</span></button>`).join('')}</div>`
  const slider = size.querySelector('input')!
  const value = size.querySelectorAll('input')[1]
  const grid = size.querySelectorAll<HTMLButtonElement>('button')
  const current = () => chosen[host.tool]
  const setSize = (n: number) => {
    const bounded = Math.min(2000, Math.max(.7, n))
    if (host.tool === 'pen') host.penSize = bounded
    else host.eraserSize = bounded
  }
  const factor = Math.log(2000 / .7)
  slider.oninput = () => setSize(Math.round(7 * Math.exp(slider.valueAsNumber / 1000 * factor)) / 10)
  value.onchange = () => {
    setSize(Number.isFinite(value.valueAsNumber) ? value.valueAsNumber : current().size)
    updatePreview()
  }
  slider.onchange = updatePreview
  value.onkeydown = event => { if (event.key === 'Enter') value.blur() }
  for (const button of grid) button.onclick = () => { setSize(Number(button.dataset.size)); updatePreview() }

  function choose(item: BrushPreset) {
    const size = item.size
    chosen[host.tool] = item
    // Return from a temporary navigation tool to the selected brush.
    host.tool = presets.pen.includes(item) ? 'pen' : 'eraser'
    setSize(size)
  }

  let visible: BrushPreset[] | undefined
  function renderChoices() {
    visible = presets[host.tool]
    list.replaceChildren()
    for (const item of visible) {
      if (!original.has(item)) original.set(item, { ...item })
      const button = document.createElement('button')
      button.title = item.name
      button.append(preview(item), item.name)
      button.onclick = () => choose(item)
      list.append(button)
    }
  }
  function updatePreview() {
    const index = presets[host.tool].indexOf(current())
    list.children[index].firstElementChild?.replaceWith(preview(current()))
  }
  for (const [i, [key]] of fields.entries()) {
    sliders[i].onchange = updatePreview
    sliders[i].oninput = () => {
      current()[key] = sliders[i].valueAsNumber
      sync()
    }
  }
  pressure.onchange = () => { current().pressure = pressure.checked; updatePreview() }
  settings.querySelector('button')!.onclick = () => {
    const brush = current()
    Object.assign(brush, original.get(brush))
    setSize(brush.size)
    updatePreview()
  }

  importButton.onclick = () => file.click()
  let busy = false
  file.onchange = async () => {
    const source = file.files?.[0]
    file.value = ''
    if (!source || busy || host.disabled) return
    busy = true
    importButton.disabled = true
    status.textContent = 'Reading brush…'
    try {
      if (source.size > 32 * 1024 ** 2) throw new Error('Choose a file under 32 MiB.')
      const extension = source.name.split('.').pop()?.toLowerCase()
      const parse = extension === 'sut' ? readSut : extension === 'abr' ? readAbr : null
      if (!parse) throw new Error('Choose a .sut or .abr brush file.')
      const items = await parse(new Uint8Array(await source.arrayBuffer()), source.name.slice(0, -4))
      if (!items.length) throw new Error('No compatible brushes found.')
      if (items.length + presets.pen.length > 70) throw new Error('This workspace holds up to 64 imported brushes.')
      if (host.disabled || !content.isConnected) { status.textContent = 'Import cancelled.'; return }
      presets.pen.unshift(...items)
      visible = undefined
      host.tool = 'pen'
      choose(items[0])
      list.scrollTop = 0
      status.textContent = 'Imported ' + items.length + (extension === 'sut' && items.some(item => item.tip) ? '. Uses the first tip preview.' : '. Effects may differ.')
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Could not read this brush.'
    } finally {
      busy = false
      importButton.disabled = host.disabled
    }
  }

  function sync() {
    if (visible !== presets[host.tool]) renderChoices()
    const item = current()
    const n = host.tool === 'pen' ? host.penSize : host.eraserSize
    item.size = n
    slider.value = String(Math.log(n / .7) / factor * 1000)
    value.value = String(n)
    for (const button of grid) button.setAttribute('aria-pressed', String(Number(button.dataset.size) === n))
    presets[host.tool].forEach((brush, i) => list.children[i].setAttribute('aria-pressed', String(brush === item)))
    settings.querySelector('strong')!.textContent = item.name
    for (const [i, [key]] of fields.entries()) {
      sliders[i].value = String(item[key])
      sliders[i].nextElementSibling!.textContent = Math.round(item[key]) + (key === 'angle' ? '°' : '%')
    }
    pressure.checked = item.pressure
    importButton.disabled = busy || host.disabled
  }

  return { brushes: { label: 'Sub Tool', content }, properties: { label: 'Tool Property', content: settings },
    size: { label: 'Brush Size', content: size }, current, sync }
}

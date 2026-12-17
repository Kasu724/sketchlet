import { detailDefaults, type BrushDetail, type BrushPreset, type BrushTip, type SketchletCanvas } from '../contract.js'
import { curveFor, fields, quickKeys, readField, sections, setDetail, type Field, type Key } from './brush-fields.js'
import { imageMask, renderSample, testSurface } from './brush-sample.js'
import { responseCurve } from './pressure-curve.js'
import { brushDynamics } from './brush-dynamics.js'
import { enhanceSliders, syncSlider } from './sliders.js'

export const wrench = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 7l3 3 5-5a6 6 0 0 1-7.5 8L6 21.5a2.5 2.5 0 0 1-3.5-3.5L11 9.5A6 6 0 0 1 19 2z"/></svg>'
const eye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
const labels: Record<string,string> = { 'source-over':'Normal', 'destination-out':'Erase', 'destination-over':'Behind', lighter:'Add', pen:'Pen direction', direction:'Direction of line' }
const optionName = (s: string) => labels[s] ?? s[0].toUpperCase() + s.slice(1).replaceAll('-', ' ')
const maskKey = { shape: 'tip', texture: 'textureTip', dualShape: 'dualTip' } as const
const degreesPerPercent = 1.8
const presetFields = sections.slice(4,14).flatMap(s => s.fields.flatMap(({ key }) => {
  const curve = curveFor(key)
  return curve ? [key, curve.key] : [key]
}))

function draggable(box: HTMLElement, bar: HTMLElement) {
  let start: { x: number; y: number; left: number; top: number } | undefined
  bar.onpointerdown = event => {
    if (event.button || !event.isPrimary || event.target !== bar) return
    bar.setPointerCapture(event.pointerId)
    start = { x: event.clientX, y: event.clientY, left: box.offsetLeft, top: box.offsetTop }
  }
  bar.onpointermove = event => {
    if (!start || !bar.hasPointerCapture(event.pointerId)) return
    box.style.setProperty('--ex', start.left + event.clientX - start.x + 'px')
    box.style.setProperty('--ey', start.top + event.clientY - start.y + 'px')
  }
  bar.onlostpointercapture = () => { start = undefined }
}

export function brushEditor(host: SketchletCanvas, quick: HTMLElement, current: () => BrushPreset,
  library: () => BrushPreset[], setSize: (n: number) => void, updatePreview: (item?: BrushPreset) => void,
  reset: () => void, save: () => void) {
  const win = document.createElement('div')
  win.className = 'brush-editor'
  win.hidden = true
  win.tabIndex = -1
  // WebKit leaves focus outside the window when a pointer activates a button.
  win.addEventListener('click', () => {
    if (!win.hidden && !dynamics.isOpen() && !win.contains(host.shadowRoot!.activeElement)) win.focus({ preventScroll: true })
  })
  win.setAttribute('role', 'dialog')
  win.setAttribute('aria-label', 'Sub Tool Detail')
  win.innerHTML = `<div class="editor-head">Sub Tool Detail<button aria-label="Close brush editor">×</button></div>
    <div class="test-band"><img draggable="false" alt="Brush preview" title="Draw here to test the brush"><strong></strong><button>Reset preview</button></div>
    <div class="editor-main">
      <nav class="editor-nav" aria-label="Brush categories"></nav>
      <div class="editor-right">
        <div class="editor-body"></div>
        <div class="editor-help"><b></b><span></span></div>
      </div>
    </div>
    <div class="editor-foot"><output role="status"></output>
      <button class="reset-defaults">Reset to default</button>
      <button class="save-defaults">Save as default</button>
    </div>`
  host.shadowRoot!.querySelector('.studio')!.append(win)
  const nav = win.querySelector('nav')!
  const body = win.querySelector<HTMLElement>('.editor-body')!
  const help = win.querySelector<HTMLElement>('.editor-help')!
  const status = win.querySelector('output')!
  const sample = win.querySelector('img')!
  const title = win.querySelector('strong')!
  draggable(win, win.querySelector('.editor-head')!)
  quick.className = 'brush-quick'
  quick.innerHTML = `<div class="quick-title"><strong></strong>
    <button aria-label="Reset brush" title="Reset brush"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 6M4 4v6h6"/></svg></button>
    <button aria-label="Sub Tool Detail" title="Sub Tool Detail">${wrench}</button></div>
    <img class="quick-sample" alt="" draggable="false">
    <div class="quick-fields"></div>`
  const quickFields = quick.querySelector<HTMLElement>('.quick-fields')!
  const small = quick.querySelector('img')!
  const pins = new WeakMap<BrushPreset, Key[]>()
  const savedPins = new WeakMap<BrushPreset, Key[]>()
  const pinned = (item = current()) => pins.get(item) ?? quickKeys
  let section = sections[0]
  let previous: BrushPreset | undefined
  let returnTo: HTMLElement | null
  let renderId = 0
  let lastSettings = ''
  let exampleDirty = true
  function refresh(settingsChanged = false) {
    exampleDirty ||= settingsChanged
    if (renderId || !host.isConnected) return
    renderId = requestAnimationFrame(() => {
      renderId = 0
      if (!host.isConnected) return
      const item = current()
      if (exampleDirty) {
        small.src = renderSample(item, host.color, host.tool)
        exampleDirty = false
      }
      if (!win.hidden) {
        const path = scratch.path()
        sample.src = path ? renderSample(item, host.color, host.tool, path) : small.src
      }
    })
  }
  const scratch = testSurface(sample, refresh)
  win.querySelector<HTMLButtonElement>('.test-band button')!.onclick = scratch.reset
  const helpText = (name: string, text: string) => {
    help.querySelector('b')!.textContent = name
    help.querySelector('span')!.textContent = text
  }
  function changed() {
    status.textContent = ''
    syncValues()
    refresh(true)
  }
  const dynamics = brushDynamics(host, current, changed, () => updatePreview())
  function apply(field: Field, value: string | number | boolean) {
    if (host.disabled) return
    const item = current()
    const key = field.key
    if (key === 'size') setSize(Number(value))
    else if (key in detailDefaults) setDetail(item, key as keyof BrushDetail, value as BrushDetail[keyof BrushDetail])
    else Object.assign(item, { [key]: value })
    changed()
  }
  function fieldRow(field: Field, full: boolean) {
    const row = document.createElement('div')
    row.className = 'brush-line'
    const { key, title, options, range } = field
    const label = document.createElement('label')
    if (full) {
      const pin = document.createElement('button')
      pin.className = 'pin'
      pin.innerHTML = eye
      pin.title = 'Show ' + title + ' in Tool Property'
      pin.setAttribute('aria-label', pin.title)
      pin.setAttribute('aria-pressed', String(pinned().includes(key)))
      pin.onclick = () => {
        const old = pinned()
        const on = !old.includes(key)
        pins.set(current(), on ? [...old, key] : old.filter(k => k !== key))
        pin.setAttribute('aria-pressed', String(on))
        buildQuick()
      }
      row.append(pin)
      const describe = () => helpText(title, field.help)
      row.onmouseenter = describe
      row.addEventListener('focusin', describe)
    }
    if (range) {
      const [min,max,unit] = range
      const step = key === 'size' || key === 'spacing' || key === 'dualSpacing' || key === 'angleRandom' ? .1 : 1
      label.innerHTML = `<span>${title}</span><input type="range" min="${min}" max="${max}" step="${step}"><output data-unit="${unit}"></output>`
      const slider = label.querySelector('input')!
      slider.oninput = () => {
        const value = slider.valueAsNumber
        apply(field, key === 'angleRandom' ? Math.round(value * degreesPerPercent * 100) / 100 : value)
      }
      slider.onchange = () => updatePreview()
    } else if (options) {
      label.className = 'picker'
      label.append(title)
      const picker = document.createElement('select')
      for (const option of options) {
        if (option === 'material' && !current()[maskKey[key as keyof typeof maskKey]]) continue
        picker.add(new Option(optionName(option), option))
      }
      picker.onchange = () => { apply(field, picker.value); updatePreview() }
      label.append(picker)
    } else {
      label.className = 'flag'
      const flag = document.createElement('input')
      flag.type = 'checkbox'
      flag.onchange = () => { apply(field, flag.checked); updatePreview() }
      label.append(flag, title)
    }
    const input = label.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!
    input.setAttribute('aria-label', !full && key === 'size' ? 'Tool size' : title)
    input.dataset.key = key
    input.disabled = host.disabled
    row.append(label)
    if (key === 'size' || key === 'opacity') {
      row.classList.add('with-dynamics')
      row.append(dynamics.trigger(key))
    }
    return row
  }

  function syncValues() {
    dynamics.sync()
    const item = current()
    const texturePressureEnabled = !host.disabled && !!item.detail?.textureEach && readField(item, 'texture') !== 'none' &&
      (item.detail.textureDensity ?? detailDefaults.textureDensity) > 0
    const textureCurve = body.querySelector<HTMLElement>('[data-texture-pressure-curve]')
    if (textureCurve) textureCurve.inert = !texturePressureEnabled
    for (const root of [quickFields,body]) {
      for (const el of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
        const key = el.dataset.key as Key
        const value = readField(item, key)
        if (key === 'texturePressure') el.disabled = !texturePressureEnabled
        if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(value)
        else {
          el.value = String(key === 'angleRandom' ? Math.round(Number(value) / degreesPerPercent * 10) / 10 : value)
          if (el instanceof HTMLInputElement) syncSlider(el)
        }
      }
    }
  }
  function buildQuick() {
    const rows = pinned().map(key => fieldRow(fields.find(f => f.key === key)!, false))
    quickFields.replaceChildren(...rows)
    enhanceSliders(quickFields)
    syncValues()
  }
  function aux(name: string, action: () => void) {
    const button = document.createElement('button')
    button.className = 'aux'
    button.textContent = name
    button.onclick = action
    return button
  }
  function explain(message: string, warning = false) {
    const p = document.createElement('p')
    p.className = warning ? 'note' : 'explain'
    p.textContent = message
    body.append(p)
  }
  function tipList(item: BrushPreset, first: BrushTip) {
    const tips = [first, ...(item.extraTips ?? [])]
    const list = document.createElement('div')
    list.className = 'mask-list'
    let index = 0
    function select(i: number) {
      index = i
      list.querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', String(i === n)))
    }
    for (const [i, tip] of tips.entries()) {
      const button = document.createElement('button')
      button.setAttribute('aria-label', 'Select tip ' + (i+1))
      button.onclick = () => select(i)
      const canvas = document.createElement('canvas')
      canvas.width = tip.width
      canvas.height = tip.height
      const ctx = canvas.getContext('2d')!
      const image = ctx.createImageData(tip.width, tip.height)
      const pixels = atob(tip.alpha)
      image.data.fill(255)
      for (let j = 0; j < pixels.length; j++) image.data[4*j + 3] = pixels.charCodeAt(j)
      ctx.putImageData(image, 0, 0)
      const img = new Image()
      img.alt = ''
      img.src = canvas.toDataURL()
      button.append(img)
      list.append(button)
    }
    select(0)
    body.append(list)
    function commit() {
      item.tip = tips[0]
      if (tips.length > 1) item.extraTips = tips.slice(1)
      else delete item.extraTips
      rebuild()
    }
    if (tips.length > 1) {
      body.append(aux('Move to front', () => { tips.unshift(...tips.splice(index,1)); commit() }),
        aux('Delete selected tip', () => { tips.splice(index,1); commit() }))
    }
    explain('Load up to 16 PNG tips. Choose their repeat order under Stroke.')
  }
  function material(key: keyof typeof maskKey) {
    const item = current()
    const target = maskKey[key]
    const tip = item[target]
    const kind = key === 'texture' ? 'texture' : key === 'shape' ? 'tip' : 'second tip'
    const group = document.createElement('div')
    group.className = 'mask-tools'
    const file = document.createElement('input')
    file.type = 'file'
    file.hidden = true
    file.accept = 'image/png'
    file.setAttribute('aria-label', 'PNG ' + kind)
    file.onchange = async () => {
      const source = file.files?.[0]
      if (!source) return
      file.value = ''
      try {
        const mask = await imageMask(source, key === 'texture')
        if (item !== current() || host.disabled || !file.isConnected) return
        if (target === 'tip' && item.tip) {
          if ((item.extraTips?.length ?? 0) >= 15) throw Error('Limit of 16 tips per brush.')
          ;(item.extraTips ??= []).push(mask)
        } else item[target] = mask
        setDetail(item, key, 'material')
        rebuild()
      } catch (e) {
        if (file.isConnected) status.textContent = e instanceof Error ? e.message : 'Cannot read image.'
      }
    }
    group.append(file, aux('Load ' + kind + ' PNG', () => file.click()))
    if (tip) group.append(aux(key === 'shape' ? 'Clear tips' : 'Remove ' + kind, () => {
      delete item[target]
      if (key === 'shape') delete item.extraTips
      setDetail(item, key, detailDefaults[key])
      rebuild()
    }), tip.width + ' × ' + tip.height)
    body.append(group)
    if (key === 'shape' && tip) tipList(item, tip)
  }
  function copyShape() {
    const source = document.createElement('select')
    source.setAttribute('aria-label', 'Brush shape preset')
    const choices = library().filter(item => item !== current())
    if (!choices.length) return
    for (const item of choices) source.add(new Option(item.name))
    body.append(source, aux('Apply brush shape', () => {
      const from = structuredClone(choices[source.selectedIndex])
      const item = current()
      for (const key of presetFields) {
        if (key in detailDefaults) {
          const k = key as keyof BrushDetail
          if (item.detail) delete item.detail[k]
          if (from.detail?.[k] !== undefined) setDetail(item, k, from.detail[k])
        } else Object.assign(item, { [key]: readField(from, key as Key) })
      }
      if (from.extraTips) item.extraTips = from.extraTips
      else delete item.extraTips
      for (const key of ['tip','textureTip','dualTip'] as const) {
        if (from[key]) item[key] = from[key]
        else delete item[key]
      }
      rebuild()
    }))
  }
  function showSection() {
    dynamics.close()
    nav.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(section === sections[i])))
    const heading = document.createElement('h3')
    heading.textContent = section.name
    body.replaceChildren(heading)
    body.scrollTop = 0
    if (section.note) explain(section.note)
    if (section.name.startsWith('2 - ') && !current().detail?.dual && section.name !== '2 - Brush shape') {
      body.append(aux('Enable dual brush', () => { setDetail(current(), 'dual', true); rebuild() }))
    }
    for (const field of section.fields) {
      body.append(fieldRow(field, true))
      const curve = curveFor(field.key)
      if (!curve) continue
      const item = current()
      const editor = responseCurve(item, curve, changed, () => updatePreview(item))
      const textureCurve = field.key === 'texturePressure' ? editor.querySelector<HTMLElement>('.curve-layout') : null
      if (textureCurve) textureCurve.dataset.texturePressureCurve = ''
      const describe = () => helpText(curve.title, textureCurve?.inert ? field.help :
        'Click to add a point. Drag it to shape the curve or pull it outside to remove it. Arrow keys move a point, Insert adds one and Delete removes it.')
      editor.onmouseenter = describe
      editor.addEventListener('focusin', describe)
      body.append(editor)
    }
    switch (section.name) {
      case 'Brush shape': material('shape'); copyShape(); break
      case 'Brush tip': material('shape'); break
      case '2 - Brush tip': material('dualShape'); break
      case 'Texture': material('texture'); break
      case 'Erase':
        if (host.tool === 'eraser') {
          for (const key of ['opacity','hardness','flow']) body.append(fieldRow(fields.find(f => f.key === key)!, true))
        } else body.append(aux('Use eraser', () => { host.tool = 'eraser' }))
        break
    }
    for (const note of current().importNotes ?? []) explain(note, true)
    enhanceSliders(body)
    syncValues()
    helpText('Parameter help', 'Point to a control or focus it for details. Use the eye to show a setting in Tool Property.')
  }
  for (const entry of sections) {
    const button = document.createElement('button')
    if (entry.subsection) button.className = 'subsection'
    button.textContent = entry.name
    button.onclick = () => { section = entry; showSection() }
    nav.append(button)
  }
  function rebuild() {
    buildQuick()
    if (!win.hidden) showSection()
    updatePreview()
    changed()
  }
  function sync() {
    const item = current()
    if (previous !== item) {
      dynamics.close()
      previous = item
      buildQuick()
      if (!win.hidden) showSection()
      scratch.reset()
      refresh(true)
      status.textContent = ''
    }
    title.textContent = quick.querySelector('strong')!.textContent = item.name
    const signature = host.color + ':' + item.size + ':' + host.disabled
    if (lastSettings !== signature) {
      lastSettings = signature
      syncValues()
      refresh(true)
    }
  }
  function close() {
    dynamics.close()
    if (win.hidden) return
    win.hidden = true
    win.removeAttribute('open')
    if (scratch.path()) scratch.reset()
    body.replaceChildren()
    if (!host.disabled && returnTo?.isConnected) returnTo.focus({ preventScroll: true })
  }
  function open() {
    if (host.disabled) return
    if (!win.hidden) {
      win.focus({ preventScroll: true })
      return
    }
    returnTo = host.shadowRoot!.activeElement as HTMLElement | null
    win.hidden = false
    win.setAttribute('open', '')
    showSection()
    scratch.reset()
    const selected = nav.querySelector<HTMLButtonElement>('[aria-pressed=true]')!
    selected.focus({ preventScroll: true })
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  quick.querySelectorAll('button')[0].onclick = reset
  quick.querySelectorAll('button')[1].onclick = open
  win.querySelector('button')!.onclick = close
  win.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }
  win.querySelector<HTMLButtonElement>('.reset-defaults')!.onclick = () => {
    reset()
    status.textContent = 'Defaults restored'
  }
  win.querySelector<HTMLButtonElement>('.save-defaults')!.onclick = () => {
    save()
    savedPins.set(current(), [...pinned()])
    status.textContent = 'Saved for this session'
  }
  return { open, close, sync, sizeDynamics: dynamics.trigger('size'),
    duplicate(item: BrushPreset, copy: BrushPreset) {
      pins.set(copy, [...pinned(item)])
      savedPins.set(copy, [...pinned(item)])
    },
    restore(item: BrushPreset) {
      pins.set(item, savedPins.get(item) ?? quickKeys)
      if (item === current()) rebuild()
    },
  }
}

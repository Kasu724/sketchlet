import { sizes as toolSizes, type BrushPreset, type SketchletCanvas, type Tool } from '../contract.js'
import { Renderer } from '../core/render.js'
import { supportsPressure } from '../core/model.js'
import { brushEditor, wrench } from './brush-editor.js'
import { editorStyles } from './brush-editor-styles.js'
import { copyDynamics } from './brush-dynamics.js'
import { dynamicsStyles } from './dynamics-styles.js'
import { readAbr } from '../brushes/abr.js'
import { readSut } from '../brushes/sut.js'
import { sliderStyles, syncSlider } from './sliders.js'

const sizes = [.7, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 100,
  120, 150, 170, 200, 250, 300, 400, 500, 600, 700, 800, 1000, 1200, 1500, 1700, 2000]
export const presetStyles = `
.preset-popup {
  --blue:#a8caff; position:fixed; inset:auto; z-index:11; margin:0;
  max-width:calc(100vw - 16px); max-height:calc(100vh - 16px);
  padding:4px; background:#34363b; color:#eee; font:inherit; border:1px solid #727680;
  border-radius:4px; box-shadow:0 4px 16px #0008; overflow:auto;
}
.preset-menu { min-width:132px }
.preset-menu button { display:block; width:100%; text-align:left; padding:2px 9px }
.preset-menu button:is(:hover,:focus-visible) { background:#536887 }
.preset-menu button[aria-disabled=true] { opacity:.5; cursor:default }
.preset-rename { width:216px; max-width:100%; padding:6px }
.preset-rename label { display:grid; gap:4px }
.preset-rename input { width:100% }
.preset-rename [role=alert] { margin-block:4px; color:#ffc9c9; overflow-wrap:anywhere }
.preset-rename [role=alert]:empty { display:none }
.preset-rename div { display:flex; justify-content:flex-end; gap:4px; margin-top:6px }
.preset-rename button { padding:2px 8px; border-color:#727680 }
.preset-actions { display:flex; gap:2px }
.lock-preset svg { width:16px; height:16px }
.lock-preset[aria-pressed=false] .shackle-closed, .lock-preset[aria-pressed=true] .shackle-open { display:none }
${sliderStyles}
${editorStyles}
${dynamicsStyles}
`

function preset(name: string, size: number, settings: Partial<BrushPreset> = {}): BrushPreset {
  return { name, size, opacity: 100, flow: 100, hardness: 100, spacing: 10, roundness: 100,
    angle: 0, pressure: true, ...settings }
}

function copyPreset(brush: BrushPreset): BrushPreset {
  const copy = structuredClone(brush)
  copyDynamics(brush, copy)
  return copy
}

function restorePreset(item: BrushPreset, settings: BrushPreset) {
  for (const key of ['tip', 'textureTip', 'dualTip', 'extraTips', 'detail', 'stabilization', 'seed', 'importNotes'] as const) {
    delete item[key]
  }
  Object.assign(item, structuredClone(settings), { name: item.name })
  copyDynamics(settings, item)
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
    color: '#ffffff', samples, used: samples.length,
    pressureSensitive: supportsPressure({ tool: 'pen', brush, color: '#ffffff', size: brush.size }),
  }])
  crop.drawImage(sheet, 0, -68)
  image.src = strip.toDataURL()
  sheet.width = strip.width = 0
  return image
}

export function brushPanels(host: SketchletCanvas) {
  const presets = {
    pen: [preset('G-pen', 6), preset('Turnip pen', 15, { hardness: 78, roundness: 78 }),
      preset('Calligraphy', 50, { angle: -30, roundness: 18, spacing: 1.8, pressure: false, stabilization: 4 }),
      preset('Fine liner', 2, { pressure: false }),
      preset('Marker', 50, { roundness: 52, angle: 35, opacity: 55, detail: { opacityPressure: 100 } }),
      preset('Airbrush', 100, { hardness: 0, flow: 12, spacing: 8 })],
    eraser: [preset('Hard eraser', 36), preset('Soft eraser', 80, { hardness: 0, flow: 32 })],
  }
  const chosen = { pen: presets.pen[0], eraser: presets.eraser[0] }
  const original = new WeakMap<BrushPreset, BrushPreset>()
  const locked = new WeakMap<BrushPreset, BrushPreset>()
  const imported = new WeakSet<BrushPreset>()
  let lastTool = host.tool
  const content = document.createElement('div')
  content.className = 'presets'
  content.innerHTML = `<div class="list"></div><div class="imports">
    <button type="button" class="new-preset" aria-expanded="false"><span aria-hidden="true">＋</span> New brush</button>
    <button type="button" class="import-preset" title="Import Photoshop ABR or Clip Studio Paint SUT">Import brush</button>
    <input type="file" accept=".abr,.sut" hidden>
    <div class="preset-actions">
      <button class="lock-preset" type="button" aria-label="Lock brush settings"
        aria-description="Temporary edits reset when you switch brushes. Unlock to keep your current edits." aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/>
          <path class="shackle-open" d="M8 10V7a4 4 0 0 1 7.5-2"/>
          <path class="shackle-closed" d="M8 10V7a4 4 0 0 1 8 0v3"/>
        </svg>
      </button>
      <button class="edit-preset" title="Brush editor" aria-label="Brush editor">${wrench}</button>
    </div></div>
    <div role="status"></div>
    <div class="preset-popup" popover="manual" hidden>
      <div class="preset-menu" role="menu" aria-label="Brush preset actions">
        <button type="button" role="menuitem" tabindex="-1">Duplicate</button>
        <button type="button" role="menuitem" tabindex="-1">Rename</button>
        <button type="button" role="menuitem" tabindex="-1">Lock brush settings</button>
        <button type="button" role="menuitem" tabindex="-1">Delete</button>
        <button type="button" role="menuitem" tabindex="-1">Reset</button>
      </div>
      <form class="preset-rename" aria-label="Rename preset" hidden>
        <label>Preset name <input type="text" aria-describedby="preset-rename-error"></label>
        <p id="preset-rename-error" role="alert"></p>
        <div><button type="button">Cancel</button><button type="submit">Save</button></div>
      </form>
    </div>`
  const list = content.querySelector<HTMLElement>('.list')!
  const status = content.querySelector<HTMLElement>('[role=status]')!
  const file = content.querySelector<HTMLInputElement>('input[type=file]')!
  const newButton = content.querySelector<HTMLButtonElement>('.new-preset')!
  const importButton = content.querySelector<HTMLButtonElement>('.import-preset')!
  const lockButton = content.querySelector<HTMLButtonElement>('.lock-preset')!
  const popup = content.querySelector<HTMLElement>('.preset-popup')!
  const nativePopover = typeof popup.showPopover === 'function' && typeof popup.hidePopover === 'function'
  if (!nativePopover) popup.removeAttribute('popover')
  const menu = popup.querySelector<HTMLElement>('.preset-menu')!
  const menuItems = [...menu.querySelectorAll('button')]
  const [duplicate, rename, menuLock, remove, reset] = menuItems
  const form = popup.querySelector('form')!
  const nameInput = form.querySelector('input')!
  const error = form.querySelector<HTMLElement>('[role=alert]')!
  const settings = document.createElement('div')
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
  const stabilization = () => current().stabilization ?? 0
  const sizeFor = (tool: Tool) => tool === 'pen' ? host.penSize : host.eraserSize
  const setSize = (n: number, tool = host.tool) => {
    const bounded = Math.min(2000, Math.max(.7, n))
    if (tool === 'pen') host.penSize = bounded
    else host.eraserSize = bounded
  }
  const editor = brushEditor(host, settings, current, () => presets[host.tool], setSize, updatePreview,
    () => resetBrush(current()), () => original.set(current(), copyPreset(current())))
  size.querySelector('.size-control')!.append(editor.sizeDynamics)
  content.querySelector<HTMLButtonElement>('.edit-preset')!.onclick = editor.open
  lockButton.onclick = () => { if (!host.disabled) toggleLock(current()) }
  const factor = Math.log(2000 / .7)
  slider.oninput = () => setSize(Math.round(7 * Math.exp(slider.valueAsNumber / 1000 * factor)) / 10)
  value.onchange = () => {
    setSize(Number.isFinite(value.valueAsNumber) ? value.valueAsNumber : current().size)
    updatePreview()
  }
  slider.onchange = () => updatePreview()
  for (const button of grid) button.onclick = () => { setSize(Number(button.dataset.size)); updatePreview() }

  function updateLock() {
    const on = locked.has(current())
    lockButton.setAttribute('aria-pressed', String(on))
    lockButton.title = on ? 'Unlock brush settings and keep current edits' : 'Lock brush settings'
  }

  function toggleLock(item: BrushPreset) {
    if (!locked.delete(item)) locked.set(item, copyPreset(item))
    updateLock()
  }

  function choose(tool: Tool, item: BrushPreset) {
    if (host.disabled) return
    const previous = chosen[tool]
    const snapshot = locked.get(previous)
    if (item !== previous && snapshot) {
      restorePreset(previous, snapshot)
      updatePreview(previous)
    }
    chosen[tool] = item
    setSize(item.size, tool)
    // Return from a temporary navigation tool to the selected brush.
    host.tool = tool
  }

  const buttons = new Map<BrushPreset, HTMLButtonElement>()
  let visible: BrushPreset[] | undefined
  function renderChoices() {
    cancel()
    const tool = host.tool
    visible = presets[tool]
    const choices = visible.map(item => buttons.get(item) ?? createChoice(tool, item))
    for (const button of choices) button.disabled = host.disabled
    list.replaceChildren(...choices)
  }

  function createChoice(tool: Tool, item: BrushPreset) {
    if (!original.has(item)) original.set(item, copyPreset(item))
    const button = document.createElement('button')
    button.type = 'button'
    button.disabled = host.disabled
    button.setAttribute('aria-haspopup', 'menu')
    button.setAttribute('aria-expanded', 'false')
    button.setAttribute('aria-keyshortcuts', 'Shift+F10')
    button.append(preview(item), document.createTextNode(''))
    showName(item, button)
    button.onclick = () => choose(tool, item)
    button.ondblclick = editor.open
    button.oncontextmenu = event => {
      if (host.disabled) return
      event.preventDefault()
      const point = event.clientX || event.clientY ? event : undefined
      openPopup(tool, button, item, point)
    }
    button.onkeydown = event => {
      if (host.disabled || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return
      event.preventDefault()
      openPopup(tool, button, item)
    }
    buttons.set(item, button)
    return button
  }

  function showName(item: BrushPreset, button: HTMLButtonElement) {
    button.title = item.name
    button.lastChild!.textContent = item.name
  }

  let target: { tool: Tool; item?: BrushPreset; button: HTMLButtonElement; x: number; y: number } | undefined
  let outside: AbortController | undefined

  function cancel() {
    target?.button.setAttribute('aria-expanded', 'false')
    target = undefined
    outside?.abort()
    outside = undefined
    if (nativePopover && popup.matches(':popover-open')) popup.hidePopover()
    popup.hidden = true
    if (popup.parentElement !== content) content.append(popup)
  }

  function closeAndFocus(button = target?.button) {
    cancel()
    if (!host.disabled) button?.focus({ preventScroll: true })
  }

  function position(x: number, y: number) {
    const { clientWidth, clientHeight } = popup.ownerDocument.documentElement
    popup.style.left = `${Math.max(8, Math.min(x, clientWidth - popup.offsetWidth - 8))}px`
    popup.style.top = `${Math.max(8, Math.min(y, clientHeight - popup.offsetHeight - 8))}px`
  }

  newButton.onclick = () => openPopup(host.tool, newButton)

  function openPopup(tool: Tool, button: HTMLButtonElement, item?: BrushPreset, point?: MouseEvent) {
    if (host.disabled || !button.isConnected) return
    cancel()
    const rect = button.getBoundingClientRect()
    target = { tool, button, ...(item && { item }), x: point?.clientX ?? rect.left, y: point?.clientY ?? rect.bottom }
    form.hidden = true
    menu.hidden = false
    if (!nativePopover) host.shadowRoot!.append(popup)
    popup.hidden = false
    if (nativePopover) popup.showPopover()
    button.setAttribute('aria-expanded', 'true')
    if (item) {
      menuLock.textContent = locked.has(item) ? 'Unlock brush settings' : 'Lock brush settings'
      remove.setAttribute('aria-disabled', String(presets[tool].length === 1))
      position(target.x, target.y)
      duplicate.focus()
    } else showNameForm()
    outside = new AbortController()
    // WebKit can clear focus on mousedown before the menu button's click.
    // Dismiss on an actual outside target, not a transient loss of focus.
    for (const type of ['pointerdown', 'focusin'] as const) {
      popup.ownerDocument.addEventListener(type, event => {
        if (!event.composedPath().includes(popup)) cancel()
      }, { capture: true, signal: outside.signal })
    }
  }

  popup.onkeydown = event => {
    if (event.key === 'Escape' || (event.key === 'Tab' && !menu.hidden)) {
      if (event.key === 'Escape') event.preventDefault()
      closeAndFocus()
    }
    if (menu.hidden) return
    const index = menuItems.indexOf(event.target as HTMLButtonElement)
    if (event.key === 'Home') menuItems[0].focus()
    else if (event.key === 'End') menuItems.at(-1)?.focus()
    else if (event.key === 'ArrowDown') menuItems[(index + 1) % menuItems.length].focus()
    else if (event.key === 'ArrowUp') menuItems[(index + menuItems.length - 1) % menuItems.length].focus()
    else return
    event.preventDefault()
  }

  function hasName(tool: Tool, name: string, except?: BrushPreset) {
    return presets[tool].some(item => item !== except && item.name.toLowerCase() === name.toLowerCase())
  }

  function unusedName(tool: Tool, base: string) {
    let name = base
    for (let n = 2; hasName(tool, name); n++) name = `${base} ${n}`
    return name
  }

  duplicate.onclick = () => {
    if (!target?.item || host.disabled) return
    const { tool, item, button } = target
    const copy = copyPreset(item)
    editor.duplicate(item, copy)
    copy.name = unusedName(tool, `${item.name} copy`)
    presets[tool].splice(presets[tool].indexOf(item) + 1, 0, copy)
    const choice = createChoice(tool, copy)
    button.after(choice)
    choose(tool, copy)
    closeAndFocus(choice)
    choice.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  rename.onclick = showNameForm
  function showNameForm() {
    if (!target || host.disabled) return
    const { tool, item } = target
    form.setAttribute('aria-label', item ? 'Rename preset' : 'New brush')
    form.querySelector('button[type=submit]')!.textContent = item ? 'Save' : 'Create'
    nameInput.value = item?.name ?? unusedName(tool, tool === 'pen' ? 'Custom brush' : 'Custom eraser')
    nameInput.removeAttribute('aria-invalid')
    error.textContent = ''
    menu.hidden = true
    form.hidden = false
    position(target.x, target.y)
    nameInput.focus()
    nameInput.select()
  }
  form.querySelector('button')!.onclick = () => closeAndFocus()
  form.onsubmit = event => {
    event.preventDefault()
    if (!target || host.disabled) return
    const { tool, item, button } = target
    const name = nameInput.value.trim()
    error.textContent = !name ? 'Enter a preset name.' : hasName(tool, name, item) ? 'That preset name is already in use.' : ''
    if (error.textContent) {
      nameInput.setAttribute('aria-invalid', 'true')
      nameInput.focus()
      return
    }
    if (!item) {
      const brush = preset(name, toolSizes[tool].initial)
      presets[tool].push(brush)
      const choice = createChoice(tool, brush)
      list.append(choice)
      choose(tool, brush)
      closeAndFocus(choice)
      choice.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      editor.open()
      return
    }
    item.name = name
    showName(item, button)
    if (item === current()) setSize(item.size)
    closeAndFocus()
  }

  remove.onclick = () => {
    if (!target?.item || host.disabled) return
    const { tool, item, button } = target
    const items = presets[tool]
    if (items.length === 1) return
    const index = items.indexOf(item)
    items.splice(index, 1)
    const next = items[index] ?? items[index - 1]
    closeAndFocus(buttons.get(next))
    button.remove()
    buttons.delete(item)
    if (item === current()) choose(tool, next)
  }

  reset.onclick = () => {
    if (!target?.item || host.disabled) return
    resetBrush(target.item)
    closeAndFocus()
  }

  menuLock.onclick = () => {
    if (!target?.item || host.disabled) return
    toggleLock(target.item)
    closeAndFocus()
  }

  function resetBrush(item: BrushPreset) {
    const defaults = original.get(item)
    if (!defaults || host.disabled) return
    restorePreset(item, defaults)
    editor.restore(item)
    if (item === current()) setSize(item.size)
    updatePreview(item)
  }

  function updatePreview(item = current()) {
    buttons.get(item)?.firstElementChild?.replaceWith(preview(item))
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
      if (items.length + presets.pen.filter(item => imported.has(item)).length > 64) {
        throw new Error('This workspace holds up to 64 imported brushes.')
      }
      if (host.disabled || !content.isConnected) { status.textContent = 'Import cancelled.'; return }
      for (const item of items) {
        imported.add(item)
      }
      presets.pen.unshift(...items)
      visible = undefined
      choose('pen', items[0])
      if (content.parentElement) content.parentElement.scrollTop = 0
      const notes = items.flatMap(item => item.importNotes ?? [])
      status.textContent = 'Imported ' + items.length + '. ' + (notes.length ? notes[0] + ' See brush details.' : 'Effects may differ.')
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Could not read this brush.'
    } finally {
      busy = false
      importButton.disabled = host.disabled
    }
  }

  function sync() {
    const tool = host.tool
    if (tool !== lastTool) {
      const previousTool = lastTool
      lastTool = tool
      const previous = chosen[previousTool]
      const snapshot = locked.get(previous)
      if (snapshot) restorePreset(previous, snapshot)
      updatePreview(previous)
      // The size setter synchronously runs sync again with the new tool.
      if (snapshot && sizeFor(previousTool) !== previous.size) {
        setSize(previous.size, previousTool)
        return
      }
    }
    if (visible !== presets[tool]) renderChoices()
    const item = current()
    const n = sizeFor(tool)
    item.size = n
    slider.value = String(Math.log(n / .7) / factor * 1000)
    value.value = String(n)
    syncSlider(slider)
    for (const button of grid) button.setAttribute('aria-pressed', String(Number(button.dataset.size) === n))
    for (const brush of presets[tool]) buttons.get(brush)?.setAttribute('aria-pressed', String(brush === item))
    updateLock()
    editor.sync()
    importButton.disabled = busy || host.disabled
  }

  return { brushes: { label: 'Sub Tool', content }, properties: { label: 'Tool Property', content: settings },
    size: { label: 'Brush Size', content: size }, current, stabilization, sync, cancel() { cancel(); editor.close() } }
}

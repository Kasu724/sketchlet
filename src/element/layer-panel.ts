import { maxLayers, type Layer, type LayerEdit } from '../core/layers.js'
import { layerDrag } from './layer-drag.js'

const icons = {
  visible: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8Z"/><circle cx="8" cy="8" r="1.8"/>',
  hidden: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8ZM2 14 14 2"/>',
  lock: '<rect x="3.5" y="7" width="9" height="7" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2M8 10v1"/>',
  alpha: '<path d="M2.5 6V2.5H6m4 0h3.5V6M2.5 10v3.5H6M10 13.5h3.5V10M6 6h2v2H6zm2 2h2v2H8z"/>',
  paper: '<path d="M4 2h5l3 3v9H4zM9 2v3h3"/>',
  up: '<path d="M8 13V3m-4 4 4-4 4 4"/>',
  down: '<path d="M8 3v10m-4-4 4 4 4-4"/>',
  add: '<path d="M8 3v10M3 8h10"/>',
  remove: '<path d="M3 4.5h10M6 4.5V2.5h4v2M4.5 4.5l.5 9h6l.5-9M7 7v4m2-4v4"/>',
}

const icon = (key: keyof typeof icons) =>
  `<svg viewBox="0 0 16 16" aria-hidden="true">${icons[key]}</svg>`

export const layerStyles = `
.layer-panel { background:var(--base); display:flex; flex-direction:column }
.layer-opacity, .layer-actions {
  display:flex; align-items:center; padding:2px 5px; gap:4px; background:var(--surface);
}
.layer-opacity { padding-inline:8px; gap:8px }
.layer-opacity label {
  display:flex; align-items:center; flex:1; min-width:0; gap:8px; font-size:11px; color:#e3e5e8;
}
.layer-opacity input { flex:1; width:0 }
@media (forced-colors:none) {
  .layer-opacity input { appearance:none; -webkit-appearance:none; background:none }
  .layer-opacity input::-webkit-slider-runnable-track {
    height:9px; border:1px solid #868a92; background:linear-gradient(to right,#a4b9d6 var(--amount),#33353b var(--amount));
  }
  .layer-opacity input::-webkit-slider-thumb {
    appearance:none; -webkit-appearance:none; width:4px; height:13px; margin-top:-3px; background:#dce6f1;
  }
  .layer-opacity input::-moz-range-track { height:7px; border:1px solid #868a92; background:#33353b }
  .layer-opacity input::-moz-range-progress { height:7px; background:#a4b9d6 }
  .layer-opacity input::-moz-range-thumb { border:0; border-radius:0; width:4px; height:13px; background:#dce6f1 }
}
.layer-opacity input:disabled { cursor:default }
.layer-opacity span { min-width:4ch; text-align:right; font-variant-numeric:tabular-nums }
.layer-actions { border-bottom:1px solid var(--line) }
.layer-actions > span { flex:1 }
.layer-icon { display:grid; place-items:center; width:26px; min-height:26px }
.layer-panel svg { width:16px; height:16px; stroke-width:1.2 }
.layer-stack { margin:0; padding:0; list-style:none; overflow:auto; overscroll-behavior:contain; flex:1; min-height:40px }
.layer-ghost, .layer-insertion { position:absolute; z-index:12; pointer-events:none }
.layer-ghost {
  display:flex; align-items:center; gap:8px; padding-right:7px; white-space:nowrap;
  background:var(--surface); opacity:.65; box-shadow:0 1px 3px #0008;
}
.layer-insertion { height:3px; background:#ff3038 }
.layer-select[data-dragging] { opacity:.55; cursor:grabbing }
.layer-row {
  display:grid; grid-template-columns:30px minmax(0,1fr); align-items:stretch; min-height:40px;
  border-bottom:1px solid var(--line);
}
.layer-row > .layer-icon {
  width:100%; border:0; border-radius:0; border-inline-end:1px solid var(--line); color:#c9ced7;
}
.layer-row > .layer-icon[aria-pressed=true] { background:none }
.layer-row > .layer-icon[aria-pressed=false] { color:#b4b8c1 }
.layer-row > .layer-icon:hover:not(:disabled) { background:#ffffff18; color:white }
.layer-select {
  display:flex; align-items:center; gap:8px; padding:4px 7px; text-align:start; border-radius:0;
  grid-area:1 / 2; white-space:nowrap; cursor:grab; touch-action:none;
}
.layer-row[data-paper] .layer-select { cursor:pointer; touch-action:pan-y }
.layer-select[aria-pressed=true] {
  background:#526683; border-color:transparent; border-inline-start-color:#adc8ef;
}
.layer-thumb {
  width:33px; height:29px; flex:none; border:1px solid #2a2d33;
  background:#f1f2f5 conic-gradient(#bfc3ca 25%, #f1f2f5 0 50%, #bfc3ca 0 75%, #f1f2f5 0) 0 0 / 8px 8px;
}
.layer-row[data-paper] .layer-thumb { background:#fff }
.layer-thumb img { display:block; width:100%; height:100%; object-fit:contain; pointer-events:none }
.layer-name { overflow:hidden; text-overflow:ellipsis; flex:1 }
.layer-flags { display:flex; align-items:center; gap:2px; color:#e0e5ec }
.layer-flags svg { width:13px; height:13px }
.layer-row > input {
  grid-area:1 / 2; align-self:center; z-index:1; margin-inline:49px 6px; user-select:text;
}
@media (pointer:coarse) {
  .layer-actions { gap:1px }
  .layer-icon { width:31px; min-height:32px }
  .layer-row { grid-template-columns:34px minmax(0,1fr); min-height:44px }
}
`

function iconButton(label: string, symbol: keyof typeof icons) {
  const button = document.createElement('button')
  button.className = 'layer-icon'
  button.type = 'button'
  button.title = label
  button.setAttribute('aria-label', label)
  button.innerHTML = icon(symbol)
  return button
}

interface Row {
  item: HTMLLIElement
  eye: HTMLButtonElement
  select: HTMLButtonElement
  name: HTMLSpanElement
  image: HTMLImageElement
  lock: HTMLSpanElement
  alpha: HTMLSpanElement
  paper: HTMLSpanElement
  field: HTMLInputElement
}

export function layerPanel(edit: (change: LayerEdit) => void, previewOpacity: (value?: number) => void) {
  const content = document.createElement('div')
  content.className = 'layer-panel'
  const opacity = document.createElement('div')
  opacity.className = 'layer-opacity'
  const label = document.createElement('label')
  label.textContent = 'Opacity'
  const range = document.createElement('input')
  range.type = 'range'
  range.min = '0'
  range.max = '100'
  range.step = '1'
  range.setAttribute('aria-label', 'Layer opacity')
  const percent = document.createElement('span')
  percent.setAttribute('aria-hidden', 'true')
  label.append(range)
  opacity.append(label, percent)

  const actions = document.createElement('div')
  actions.className = 'layer-actions'
  actions.setAttribute('role', 'group')
  actions.setAttribute('aria-label', 'Layer controls')
  const lock = iconButton('Lock layer', 'lock')
  const alpha = iconButton('Lock transparent pixels', 'alpha')
  const up = iconButton('Move layer up', 'up')
  const down = iconButton('Move layer down', 'down')
  const add = iconButton('Add layer', 'add')
  const remove = iconButton('Delete layer', 'remove')
  actions.append(lock, alpha, document.createElement('span'), up, down, add, remove)

  const stack = document.createElement('ul')
  stack.className = 'layer-stack'
  stack.setAttribute('role', 'list')
  stack.setAttribute('aria-label', 'Layer stack')
  content.append(opacity, actions, stack)
  const rows = new Map<number, Row>()
  let layers: readonly Layer[] = []
  let active: Layer | undefined
  let disabled = false
  let renaming: { id: number; row: Row } | undefined
  let opacityEdit: { id: number; initial: number; cancelled: boolean } | undefined
  const firstMovableIndex = () => layers[0]?.paper ? 1 : 0
  const drag = layerDrag(stack, firstMovableIndex, (id, to) => edit({ action: 'move', id, to }))

  function canRemove(layer: Layer | undefined) {
    return !!layer && !layer.locked && (layer.paper || layers.length > firstMovableIndex() + 1)
  }

  function canMove(index: number, direction: number) {
    const first = firstMovableIndex()
    const to = index + direction
    return index >= first && to >= first && to < layers.length
  }

  const focused = () => (content.getRootNode() as Document | ShadowRoot).activeElement
  const focusLayer = (id = active?.id) => {
    if (id !== undefined) rows.get(id)?.select.focus()
  }
  function setOpacity(value: number) {
    if (range.valueAsNumber !== value) range.value = String(value)
    percent.textContent = range.value + '%'
    range.style.setProperty('--amount', percent.textContent)
    range.setAttribute('aria-valuetext', percent.textContent)
  }
  function cancelOpacity() {
    if (opacityEdit) {
      opacityEdit.cancelled = true
      previewOpacity()
    }
    setOpacity(active?.opacity ?? 100)
  }
  range.onpointerdown = () => {
    if (!disabled && active) opacityEdit = { id: active.id, initial: active.opacity, cancelled: false }
  }
  // WebKit blurs a range after mousedown. Keep Escape local to this drag.
  range.onmousedown = () => {
    const draft = opacityEdit
    if (draft) setTimeout(() => {
      if (draft === opacityEdit && !draft.cancelled && range.isConnected && !focused()) range.focus({ preventScroll: true })
    }, 0)
  }
  range.onpointercancel = cancelOpacity
  range.onkeydown = event => {
    if (event.key === 'Escape' && opacityEdit) {
      event.preventDefault()
      cancelOpacity()
    } else if (opacityEdit?.cancelled) opacityEdit = undefined
  }
  range.oninput = () => {
    if (!active || disabled || opacityEdit?.cancelled) {
      cancelOpacity()
      return
    }
    opacityEdit ??= { id: active.id, initial: active.opacity, cancelled: false }
    setOpacity(range.valueAsNumber)
    previewOpacity(range.valueAsNumber)
  }
  range.onchange = () => {
    const value = range.valueAsNumber
    const draft = opacityEdit
    opacityEdit = undefined
    previewOpacity()
    if (active && !disabled && (!draft || (draft.id === active.id && !draft.cancelled)) && value !== active.opacity) {
      edit({ action: 'set', id: active.id, key: 'opacity', value })
    }
    setOpacity(active?.opacity ?? 100)
  }
  lock.onclick = () => {
    if (active && !disabled) edit({ action: 'set', id: active.id, key: 'locked', value: !active.locked })
  }
  alpha.onclick = () => {
    if (active && !alpha.disabled) edit({ action: 'set', id: active.id, key: 'alphaLock', value: !active.alphaLock })
  }
  for (const [button, action] of [[up, 'up'], [down, 'down'], [add, 'add'], [remove, 'remove']] as const) {
    button.onclick = () => {
      if (!active || button.disabled) return
      const wasFocused = focused() === button
      edit({ action, id: active.id })
      if (wasFocused && button.disabled) focusLayer()
    }
  }

  function finishRename(save: boolean, restoreFocus: boolean) {
    if (!renaming) return
    const { id, row } = renaming
    renaming = undefined
    const value = row.field.value.trim().slice(0, 64).trimEnd()
    row.name.style.visibility = ''
    row.field.hidden = true
    if (restoreFocus) focusLayer(id)
    if (save && active?.id === id && !disabled && value && value !== active.name) {
      edit({ action: 'set', id, key: 'name', value })
    }
  }

  function startRename(id: number, row: Row) {
    if (disabled || renaming?.id === id) return
    if (active?.id !== id) edit({ action: 'select', id })
    if (active?.id !== id) return
    renaming = { id, row }
    row.field.value = active.name
    row.name.style.visibility = 'hidden'
    row.field.hidden = false
    row.field.focus()
    row.field.select()
  }

  function rowKeys(event: KeyboardEvent, id: number, row: Row) {
    if (disabled || event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'F2' && !event.altKey) {
      event.preventDefault()
      startRename(id, row)
      return
    }
    const index = layers.findIndex(layer => layer.id === id)
    if (event.key === 'Delete' && !event.altKey) {
      event.preventDefault()
      if (canRemove(layers[index])) {
        edit({ action: 'remove', id })
        focusLayer()
      }
      return
    }
    const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
    if (!direction) return
    event.preventDefault()
    if (event.altKey) {
      if (canMove(index, direction)) edit({ action: direction > 0 ? 'up' : 'down', id })
    } else if (layers[index + direction]) {
      const neighbor = layers[index + direction]
      edit({ action: 'select', id: neighbor.id })
      focusLayer(neighbor.id)
    }
  }

  function makeRow(id: number): Row {
    const item = document.createElement('li')
    item.className = 'layer-row'
    const eye = iconButton('Show layer', 'visible')
    eye.onclick = () => {
      const layer = layers.find(entry => entry.id === id)
      if (layer && !disabled) edit({ action: 'set', id, key: 'visible', value: !layer.visible })
    }
    const select = document.createElement('button')
    select.type = 'button'
    select.className = 'layer-select'
    select.onpointerdown = event => {
      if (!disabled && !renaming && !item.hasAttribute('data-paper')) drag.begin(event, id, select)
    }
    select.onclick = () => { if (!disabled && active?.id !== id) edit({ action: 'select', id }) }
    const thumb = document.createElement('span')
    thumb.className = 'layer-thumb'
    thumb.setAttribute('aria-hidden', 'true')
    const image = document.createElement('img')
    image.alt = ''
    image.draggable = false
    thumb.append(image)
    const name = document.createElement('span')
    name.className = 'layer-name'
    const flags = document.createElement('span')
    flags.className = 'layer-flags'
    flags.setAttribute('aria-hidden', 'true')
    flags.innerHTML = `<span>${icon('paper')}</span><span>${icon('lock')}</span><span>${icon('alpha')}</span>`
    select.append(thumb, name, flags)
    const field = document.createElement('input')
    field.type = 'text'
    field.hidden = true
    field.maxLength = 64
    field.setAttribute('aria-label', 'Layer name')
    field.onblur = () => { if (renaming?.id === id) finishRename(true, false) }
    field.onkeydown = event => {
      if (event.isComposing || (event.key !== 'Escape' && event.key !== 'Enter')) return
      event.preventDefault()
      event.stopPropagation()
      finishRename(event.key === 'Enter', true)
    }
    const [paper, lock, alpha] = Array.from(flags.children) as HTMLSpanElement[]
    const row = { item, eye, select, name, image, paper, lock, alpha, field }
    select.ondblclick = () => startRename(id, row)
    select.onkeydown = event => rowKeys(event, id, row)
    item.append(eye, select, field)
    return row
  }

  function syncRow(row: Row, layer: Layer, preview: string) {
    const paper = layer.paper === true
    row.item.toggleAttribute('data-paper', paper)
    row.eye.disabled = row.select.disabled = row.field.disabled = disabled
    if (row.eye.getAttribute('aria-pressed') !== String(layer.visible)) {
      row.eye.innerHTML = icon(layer.visible ? 'visible' : 'hidden')
      row.eye.setAttribute('aria-pressed', String(layer.visible))
    }
    row.eye.setAttribute('aria-label', 'Show ' + layer.name)
    row.eye.title = layer.visible ? 'Hide ' + layer.name : 'Show ' + layer.name
    row.select.setAttribute('aria-label', layer.name)
    row.select.setAttribute('aria-pressed', String(active?.id === layer.id))
    row.select.setAttribute('aria-keyshortcuts',
      'F2 Delete ArrowUp ArrowDown' + (paper ? '' : ' Alt+ArrowUp Alt+ArrowDown'))
    row.select.title = layer.name + (paper ? '' : ' · Drag to reorder') + ' · Double-click or press F2 to rename'
    if (row.name.textContent !== layer.name) row.name.textContent = layer.name
    row.paper.hidden = !paper
    row.lock.hidden = !layer.locked
    row.alpha.hidden = paper || !layer.alphaLock
    const details = [paper && 'paper background', !layer.visible && 'hidden', layer.locked && 'locked',
      !paper && layer.alphaLock && 'transparent pixels locked'].filter(Boolean).join(', ')
    row.select.setAttribute('aria-description', details)
    if (preview && row.image.getAttribute('src') !== preview) row.image.src = preview
    if (!preview && row.image.hasAttribute('src')) row.image.removeAttribute('src')
    row.image.hidden = !preview
  }

  return {
    label: 'Layers',
    content,
    sync(next: readonly Layer[], activeId: number, locked: boolean, preview: (id: number) => string) {
      const nextActive = next.find(layer => layer.id === activeId)
      if (opacityEdit && (locked || opacityEdit.id !== nextActive?.id || opacityEdit.initial !== nextActive?.opacity)) {
        cancelOpacity()
      }
      disabled = locked
      active = nextActive
      layers = next
      if (renaming && (disabled || renaming.id !== active?.id)) finishRename(false, false)
      const index = layers.findIndex(layer => layer.id === activeId)
      const unavailable = disabled || !active
      range.disabled = lock.disabled = unavailable
      alpha.disabled = unavailable || !!active?.paper
      if (!opacityEdit || opacityEdit.cancelled) setOpacity(active?.opacity ?? 100)
      lock.setAttribute('aria-pressed', String(!!active?.locked))
      alpha.setAttribute('aria-pressed', String(!active?.paper && !!active?.alphaLock))
      add.disabled = unavailable || layers.length >= maxLayers
      remove.disabled = unavailable || !canRemove(active)
      up.disabled = unavailable || !canMove(index, 1)
      down.disabled = unavailable || !canMove(index, -1)

      const focus = focused()
      const remaining = new Set(layers.map(layer => layer.id))
      for (const [id, row] of rows) {
        if (remaining.has(id)) continue
        row.item.remove()
        rows.delete(id)
      }
      let position = stack.firstElementChild
      for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i]
        const row = rows.get(layer.id) ?? makeRow(layer.id)
        rows.set(layer.id, row)
        syncRow(row, layer, layer.paper ? '' : preview(layer.id))
        if (row.item !== position) stack.insertBefore(row.item, position)
        else position = position.nextElementSibling
      }
      if (focus instanceof HTMLElement && stack.contains(focus) && focus !== focused()) {
        focus.focus({ preventScroll: true })
      }
    },
    cancel() {
      drag.cancel()
      finishRename(false, !!renaming && focused() === renaming.row.field)
      cancelOpacity()
    },
  }
}

import type { SketchletCanvas } from '../contract.js'
import type { Drawing } from '../core/drawing.js'
import type { Navigation, Action, Mode } from './navigation.js'
import { colorPanel } from './color.js'
import { brushPanels } from './brushes.js'
import { panels } from './panels.js'
import { studioStyles } from './studio-styles.js'

const paths = {
  pen: 'M15 3l6 6-4 4-3 6-11 2 2-11 6-3zM3 21l7-7m-1-1a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0M11 7l6 6',
  eraser: 'M4 17l-1-1a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8zM7 9l8 8M9 21h12',
  hand: 'M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-13 4l-4-7c-1-2 1-3 3-1z',
  picker: 'M14 7l4-4a2 2 0 1 1 3 3l-4 4m-5-5 7 7M13 6 4 15l-1 5 5-1 9-9M8 12h6',
  zoom: 'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M7 10.5h7M10.5 7v7',
  rotate: 'M3 11a9 9 0 1 1 3 8M3 5v6h6M12 7v5l3 2',
  undo: 'M9 5l-6 6 6 6M3 11h12q6 0 6 6v2',
  clear: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  mirror: 'M12 2v20M8 5v14H2zM16 5v14h6z',
  reset: 'M8 4H4v4M16 4h4v4M8 20H4v-4m12 0v4h-4M8 8h8v8H8z',
  panels: 'M3 4h18v16H3zM10 4v16M3 11h7',
  settings: 'M4 5h16M4 12h16M4 19h16M8 3v4M16 10v4M10 17v4',
  size: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  in: 'M5 12h14M12 5v14',
  out: 'M5 12h14',
  left: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  right: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
}
function button(key: keyof typeof paths, text: string, shortcut = '') {
  return `<button data-id="${key}" aria-label="${text}" title="${text} ${shortcut}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg></button>`
}

export function studio(root: ShadowRoot, host: SketchletCanvas, canvas: HTMLCanvasElement, nav: Navigation) {
  root.innerHTML = `<style>${studioStyles}</style>
  <div class="studio">
    <div class="workspace">
      <aside class="dock left"></aside>
      <div class="rail" role="group" aria-label="Tools">
        ${button('panels', 'Toggle panels')}
        <hr>
        ${button('zoom', 'Zoom', '(Z)')}${button('hand', 'Pan', '(H)')}${button('rotate', 'Rotate', '(R)')}
        <hr>
        ${button('pen', 'Pen', '(B)')}${button('eraser', 'Eraser', '(E)')}${button('picker', 'Eyedropper', '(I)')}
        <hr>
        ${button('settings', 'Brush settings')}${button('size', 'Brush size')}
        <button data-id="color" aria-label="Color wheel" title="Color wheel"><i></i></button>
      </div>
      <div class="stage">
        <div class="bar" role="group" aria-label="Canvas controls">
          ${button('undo', 'Undo', '(Ctrl Z)')}${button('clear', 'Clear')}<hr>
          ${button('out', 'Zoom out', '(Ctrl −)')}<button data-id="percent" title="Reset view"></button>${button('in', 'Zoom in', '(Ctrl +)')}
          ${button('reset', 'Reset view', '(Ctrl 0)')}<hr>
          ${button('left', 'Rotate left', '(,)')}<span class="angle"></span>${button('right', 'Rotate right', '(.)')}
          ${button('mirror', 'Flip horizontally', '(M)')}
          <span class="space"></span><button data-id="layout">Reset panels</button>
          <button data-id="help" aria-label="Shortcuts" title="Shortcuts">?</button>
        </div>
        <div class="viewport"><span class="notice" hidden></span></div>
        <footer><span class="active"></span><span>1200 × 900 px</span></footer>
      </div>
      <aside class="dock right"></aside>
      <div class="drop" hidden></div>
    </div>
    <dialog><button data-id="close" aria-label="Close">×</button><strong>Canvas shortcuts</strong>
      <p>Click the canvas first. Use ⌘ on Mac.</p>
      <dl><dt>Pen · Eraser · Eyedropper</dt><dd>B · E · I</dd>
      <dt>Pan · Zoom · Rotate</dt><dd>H · Z · R</dd>
      <dt>Temporary pan</dt><dd>Hold Space</dd>
      <dt>Sample color</dt><dd>Alt + click</dd>
      <dt>Zoom in / out</dt><dd>Ctrl + / −</dd>
      <dt>Reset view</dt><dd>Ctrl 0</dd>
      <dt>Rotate 15°</dt><dd>, / .</dd>
      <dt>Flip horizontal / vertical</dt><dd>M / Shift M</dd>
      <dt>Brush size</dt><dd>[ / ]</dd>
      <dt>Swap colors</dt><dd>X</dd>
      <dt>Undo</dt><dd>Ctrl Z</dd></dl>
      <p>Drag a panel tab onto the canvas to float it, onto another panel to group them, or to either edge to dock. Use the ••• menu for the same controls.</p>
    </dialog>
  </div>`
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const control = (name: string) => root.querySelector<HTMLButtonElement>('[data-id="' + name + '"]')!
  const workspace = get('.workspace')
  const viewport = get('.viewport')
  viewport.prepend(canvas)
  const colors = colorPanel(host)
  const brushes = brushPanels(host)
  const windows = panels(workspace, [[colors], [brushes.brushes, brushes.properties], [brushes.size]])
  const modes: Mode[] = ['zoom', 'hand', 'rotate', 'pen', 'eraser', 'picker']
  const actions: Action[] = ['in', 'out', 'left', 'right', 'reset', 'mirror']
  const notice = get('.notice')
  const dialog = root.querySelector('dialog')!
  control('help').onclick = () => dialog.showModal()
  control('close').onclick = () => dialog.close()

  function focus() { canvas.focus({ preventScroll: true }) }
  function toggle(show?: boolean) {
    const narrow = workspace.clientWidth < 720
    if (show ?? !get('.panel').getClientRects().length) workspace.dataset.panels = 'show'
    else workspace.dataset.panels = 'hide'
    if (narrow && !show && workspace.dataset.panels === 'hide') focus()
  }
  control('panels').onclick = () => toggle()
  const shortcut = (event: KeyboardEvent) => {
    if (event.target === canvas && !host.disabled && event.key === '?' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      dialog.showModal()
    }
  }
  workspace.addEventListener('keydown', shortcut)
  control('layout').onclick = () => { windows.reset(); delete workspace.dataset.panels }
  for (const [key, panel] of [['color', colors], ['size', brushes.size], ['settings', brushes.properties]] as const) {
    control(key).onclick = () => { toggle(true); windows.reveal(panel) }
  }
  function dismiss() {
    if (workspace.clientWidth < 720) delete workspace.dataset.panels
  }
  viewport.addEventListener('pointerdown', dismiss)
  for (const mode of modes) {
    control(mode).onclick = () => {
      nav.select(mode)
      if (mode === 'pen' || mode === 'eraser') windows.reveal(brushes.brushes)
      dismiss()
      focus()
    }
  }
  for (const action of actions) control(action).onclick = () => { nav.act(action); focus() }
  control('percent').onclick = () => { nav.act('reset'); focus() }
  control('undo').onclick = () => { host.undo(); focus() }
  control('clear').onclick = () => { host.clear(); focus() }

  nav.swap = colors.swap
  nav.update = () => {
    for (const mode of modes) control(mode).setAttribute('aria-pressed', String(nav.mode === mode))
    control('percent').textContent = Math.round(nav.zoom * 100) + '%'
    get('.angle').textContent = nav.angle + '°'
    control('mirror').setAttribute('aria-pressed', String(nav.mirror))
    get('.active').textContent = (nav.auxiliary ? control(nav.auxiliary).getAttribute('aria-label') : brushes.current().name)
      + '   /   ' + brushes.current().size + ' px   /   ' + host.color.toUpperCase()
  }
  workspace.addEventListener('keydown', event => {
    if (host.disabled || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
      !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' ||
      event.target !== canvas) return
    if (host.undo()) event.preventDefault()
  })

  let locked: boolean | undefined
  return {
    cancel: windows.cancel,
    brush: brushes.current,
    sync(drawing: Drawing) {
      const disabled = host.disabled
      if (locked !== disabled) {
        locked = disabled
        if (disabled) { windows.cancel(); dialog.close() }
        workspace.inert = disabled
        for (const button of workspace.querySelectorAll('button, input, select')) button.toggleAttribute('disabled', disabled)
      }
      canvas.tabIndex = disabled ? -1 : 0
      canvas.setAttribute('aria-label', host.label)
      canvas.setAttribute('aria-disabled', String(disabled || drawing.full))
      canvas.removeAttribute('aria-describedby')
      notice.hidden = !disabled && !drawing.full
      notice.textContent = disabled ? 'Drawing locked' : 'History full. Undo to continue.'
      control('undo').disabled = disabled || !drawing.canUndo
      control('clear').disabled = disabled || !drawing.canClear
      control('color').style.setProperty('--ink', host.color)
      colors.sync()
      brushes.sync()
      nav.update()
    },
  }
}

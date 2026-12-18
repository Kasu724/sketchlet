import { selectionUI, selectionUIStyles } from './selection.js'
import { lassoPath } from './selection-tool.js'
import type { SketchletCanvas } from '../contract.js'
import type { Drawing } from '../core/drawing.js'
import type { Navigation, Action, Mode } from './navigation.js'
import { colorPanel } from './color.js'
import { fillTools, fillStyles, type FillActions } from './fill.js'
import { figureTools, figureStyles, type CommitFigure } from './figures.js'
import { toolRail, railStyles } from './rail.js'
import { brushPanels, presetStyles } from './brushes.js'
import { enhanceSliders } from './sliders.js'
import { panels, panelStyles } from './panels.js'
import { dockWidth } from './pane-bar.js'
import { studioStyles } from './studio-styles.js'
import { scrollStyles } from './scrollbars.js'
import { navigatorPanel, navigatorStyles, viewIcons } from './navigator.js'
import { layerPanel, layerStyles } from './layer-panel.js'
import type { LayerEdit } from '../core/layers.js'

const paths = {
  move: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
  selection: lassoPath,
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  pen: 'M15 3l6 6-4 4-3 6-11 2 2-11 6-3zM3 21l7-7m-1-1a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0M11 7l6 6',
  eraser: 'M4 17l-1-1a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8zM7 9l8 8M9 21h12',
  hand: 'M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-13 4l-4-7c-1-2 1-3 3-1z',
  picker: 'M14 7l4-4a2 2 0 1 1 3 3l-4 4m-5-5 7 7M13 6 4 15l-1 5 5-1 9-9M8 12h6',
  zoom: 'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0',
  rotate: 'M3 11a9 9 0 1 1 3 8M3 5v6h6M12 7v5l3 2',
  undo: 'M9 5l-6 6 6 6M3 11h12q6 0 6 6v2',
  redo: 'M15 5l6 6-6 6M21 11H9q-6 0-6 6v2',
  clear: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  mirror: 'M12 2v20M8 5v14H2zM16 5v14h6z',
  vertical: 'M2 12h20M5 8h14V2zM5 16h14v6z',
  resetZoom: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 7.5h9v9h-9z',
  ...viewIcons,
  fill: 'm3 12 9-9 8 8-9 9zM4 12h15M5 2l8 8M20 15q-5 7 0 7t0-7',
  figure: 'M3 8V4h14v10h-4M3 8v6h4M6 21 21 6M14 18a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  left: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  right: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
}
function button(key: keyof typeof paths, text: string, shortcut = '') {
  return `<button data-id="${key}" aria-label="${text}" title="${text} ${shortcut}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg></button>`
}

export function studio(root: ShadowRoot, host: SketchletCanvas, canvas: HTMLCanvasElement, nav: Navigation,
  commit: CommitFigure, area: FillActions, edit: (change: LayerEdit) => void, drawing: Drawing, changed: () => void) {
  root.innerHTML = `<style>${studioStyles}${scrollStyles}${panelStyles}${railStyles}${presetStyles}${figureStyles}${fillStyles}${navigatorStyles}${layerStyles}${selectionUIStyles}</style>
  <div class="studio">
    <div class="workspace">
      <aside class="dock left"></aside>
      <aside class="tools-pane" data-side="left">
      <div class="rail" role="group" aria-label="Tools">
        ${button('zoom', 'Zoom', '(Z) · Drag left or right')}${button('hand', 'Pan', '(H)')}${button('rotate', 'Rotate', '(R)')}
        ${button('move', 'Move layer', '(V)')}${button('selection', 'Selection area', '(S)')}
        <hr>
        ${button('pen', 'Pen', '(B)')}${button('eraser', 'Eraser', '(E)')}${button('picker', 'Eyedropper', '(I)')}
        ${button('fill', 'Fill', '(G)')}${button('figure', 'Line and shape', '(U)')}
      </div>
        <div class="resize" data-edge="e" title="Resize tools pane" tabindex="-1"></div>
      </aside>
      <div class="stage">
        <div class="bar" role="group" aria-label="Canvas controls">
          ${button('undo', 'Undo', '(Ctrl Z)')}${button('redo', 'Redo', '(Ctrl Shift Z or Ctrl Y)')}${button('clear', 'Clear')}
          <div class="view-actions">
            ${button('out', 'Zoom out', '(Ctrl −)')}<span data-id="percent"></span>${button('in', 'Zoom in', '(Ctrl +)')}${button('resetZoom', 'Reset zoom')}
            ${button('left', 'Rotate left', '(,)')}<span class="angle"></span>${button('right', 'Rotate right', '(.)')}${button('resetRotation', 'Reset rotation')}
            ${button('mirror', 'Flip horizontally', '(M)')}${button('vertical', 'Flip vertically', '(Shift M)')}
          </div>
          ${button('layers', 'Navigator and layers')}
          <span class="space"></span><button data-id="layout" aria-label="Reset panels" title="Reset panels">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/></svg>
            <span>Reset panels</span>
          </button>
          <button data-id="help" aria-label="Shortcuts" title="Shortcuts">?</button>
        </div>
        <div class="view-frame">
          <div class="viewport" id="drawing-view"><span class="notice" hidden></span></div>
        </div>
        <footer><span class="active"></span><span>1200 × 900 px</span></footer>
      </div>
      <aside class="dock right"></aside>
      <div class="drop" hidden></div>
    </div>
    <dialog><button data-id="close" aria-label="Close">×</button><strong>Canvas shortcuts</strong>
      <p>Click the canvas or any panel to use shortcuts. Use ⌘ on Mac.</p>
      <dl><dt>Pen · Eraser · Eyedropper</dt><dd>B · E · I</dd>
      <dt>Fill · Line and shape</dt><dd>G · U</dd>
      <dt>Selection area · Move layer</dt><dd>S · V</dd>
      <dt>Deselect · Invert</dt><dd>Ctrl D · Ctrl Shift I</dd>
      <dt>Transform · Warp</dt><dd>Ctrl T · Ctrl + drag handle</dd>
      <dt>Pan · Zoom · Rotate</dt><dd>H · Z · R</dd>
      <dt>Temporary pan</dt><dd>Hold Space</dd>
      <dt>Sample color</dt><dd>Alt + click</dd>
      <dt>Scroll vertically / horizontally</dt><dd>Wheel / Shift + wheel</dd>
      <dt>Zoom at pointer</dt><dd>Ctrl + / − or Ctrl + wheel</dd>
      <dt>Reset view</dt><dd>Ctrl 0</dd>
      <dt>Rotate 15°</dt><dd>, / .</dd>
      <dt>Flip horizontal / vertical</dt><dd>M / Shift M</dd>
      <dt>Brush size</dt><dd>[ / ]</dd>
      <dt>Swap colors</dt><dd>X</dd>
      <dt>Transparent ink</dt><dd>C</dd>
      <dt>Undo</dt><dd>Ctrl Z</dd>
      <dt>Redo</dt><dd>Ctrl Shift Z or Ctrl Y</dd></dl>
      <p>Drag a tab to a header gap to order it, a panel body to make it first, or a panel edge to stack it. Drag empty header space for the whole panel or the top bar for the entire pane. Use the double arrows to collapse or expand a pane. Drag the three lines or an edge to resize.</p>
      <p>Right-click a brush to manage it. Drag a tool to reorder. Drop on a separator or at either end to create a group. With a tool focused, use Alt + ↑/↓ to move it or add Shift to make a group.</p>
    </dialog>
  </div>`
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const control = (name: string) => root.querySelector<HTMLButtonElement>('[data-id="' + name + '"]')!
  const studio = get('.studio')
  const workspace = get('.workspace')
  const viewport = get('.viewport')
  viewport.prepend(canvas)
  const colors = colorPanel(host)
  const overview = navigatorPanel(nav, canvas)
  const selection = selectionUI(host, nav, canvas, viewport, drawing, changed, overview.refresh, dismiss)
  function showPaper(preview?: number) {
    const stack = drawing.stack
    const opacity = stack.layers[0].visible ? preview ?? stack.paperOpacity : 0
    nav.paperOpacity = stack.startsWithPaper ? opacity / 100 : 1
    studio.toggleAttribute('data-paper', stack.startsWithPaper)
    studio.toggleAttribute('data-transparency', stack.startsWithPaper && opacity < 100)
    if (stack.startsWithPaper && opacity < 100) {
      const shade = Math.round(185 + .7 * opacity)
      studio.style.setProperty('--paper-shade', `rgb(${shade} ${shade} ${shade})`)
    }
  }
  const layers = layerPanel(change => selection.guard(() => edit(change)), value => {
    if (drawing.stack.current.paper) showPaper(value)
    else drawing.previewOpacity(value)
  })
  const brushes = brushPanels(host)
  nav.bindViewport(viewport, brushes.current, () => selection.name === 'Lasso')
  const rail = toolRail(get('.rail'))
  const figures = figureTools(host, nav, canvas, viewport, commit, dismiss)
  const fills = fillTools(host, nav, canvas, viewport, area, dismiss)
  const subtools = { label: brushes.brushes.label, content: document.createElement('div') }
  subtools.content.append(brushes.brushes.content, figures.content, fills.content, selection.content)
  const properties = { label: brushes.properties.label, content: document.createElement('div') }
  properties.content.append(brushes.properties.content, figures.properties, fills.properties, selection.properties)
  const windows = panels(workspace, [
    { tabs: [colors], weight: 43 },
    { tabs: [subtools, properties], weight: 26 },
    { tabs: [brushes.size], weight: 31 },
    { tabs: [overview], weight: 46, side: 'right' },
    { tabs: [layers], weight: 54, side: 'right' },
  ])
  enhanceSliders(workspace)
  const modes: Mode[] = ['zoom', 'hand', 'rotate', 'selection', 'move', 'pen', 'eraser', 'picker', 'figure', 'fill']
  const actions: Action[] = ['in', 'out', 'left', 'right', 'resetZoom', 'resetRotation', 'mirror', 'vertical']
  const notice = get('.notice')
  const dialog = root.querySelector('dialog')!
  control('help').onclick = () => dialog.showModal()
  control('close').onclick = () => dialog.close()

  function focus() { canvas.focus({ preventScroll: true }) }
  for (const bar of workspace.querySelectorAll('.dock > .pane-bar')) {
    const done = document.createElement('button')
    done.className = 'done'
    done.textContent = 'Done'
    done.onclick = () => { dismiss(); focus() }
    bar.append(done)
  }
  function toggleInk() { selection.guard(toggleInkNow) }
  function toggleInkNow() {
    if (host.disabled) return
    colors.toggle()
    if (nav.mode !== 'pen') nav.select('pen')
    nav.update()
    dismiss()
    focus()
  }
  colors.ink.onclick = toggleInk
  // Pointer actions return to drawing. Leave keyboard navigation and controls
  // with their own editing or popup focus alone.
  const editing = 'input[type=text], input:not([type]), input[type=number], textarea, [contenteditable=true]'
  // Disabled buttons receive pointer events but never send a click.
  workspace.addEventListener('pointerdown', event => {
    if (event.isPrimary && !event.button && !host.disabled && (event.target as Element).closest(':disabled')) {
      event.preventDefault()
      focus()
    }
  })
  workspace.addEventListener('click', event => {
    if (!event.detail || host.disabled || event.defaultPrevented) return
    const target = event.target as Element
    if (target.closest('.viewport, .preset-popup, select')) return
    const active = root.activeElement
    if (active && (!workspace.contains(active) || active.matches(editing) ||
      active.matches('input, select, [role=slider], [role=scrollbar], [role=tab]'))) return
    focus()
  })
  studio.addEventListener('keyup', event => nav.releaseKeys(event))
  studio.addEventListener('focusout', () => nav.releaseKeys())
  studio.addEventListener('keydown', event => {
    if (host.disabled || event.isComposing) return
    const target = event.target as Element
    if (target.closest('dialog, .preset-popup')) return
    const command = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (target.matches(editing)) {
      // Keep native editing (including undo) while the field has the caret.
      if ((key === 'enter' || key === 'escape') && !root.activeElement) focus()
      if (command && !event.defaultPrevented) nav.keyDown(event)
      return
    }
    if (event.defaultPrevented) return
    if (key === 'escape' && workspace.dataset.panels && workspace.clientWidth < dockWidth) {
      dismiss()
      focus()
      event.preventDefault()
      return
    }
    if (target !== canvas && !command && (key === 'escape' || target.matches('select') ||
        (key === ' ' && target.matches('button, input[type=checkbox], input[type=color]')))) return
    nav.keyDown(event)
    // A tool switch may remove the panel control that handled the key.
    if (event.defaultPrevented && !command && key !== ' ' && workspace.contains(target)) focus()
    if (event.defaultPrevented || event.altKey) return
    selection.shortcut(event)
    if (event.defaultPrevented) return
    if (command) {
      if (key === 'z' && !event.shiftKey) {
        if (host.undo()) event.preventDefault()
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)) {
        if (host.redo()) event.preventDefault()
      }
    } else if (key === 'c' && !event.repeat) {
      event.preventDefault()
      toggleInk()
    } else if (key === '?') {
      event.preventDefault()
      dialog.showModal()
    }
  })
  control('layout').onclick = () => { cancel(); windows.reset(); rail.reset(); delete workspace.dataset.panels }
  control('layers').onclick = () => {
    if (workspace.dataset.panels === 'right') dismiss()
    else {
      windows.reveal(layers)
      workspace.dataset.panels = 'right'
    }
    focus()
  }
  function dismiss() {
    delete workspace.dataset.panels
  }
  viewport.addEventListener('pointerdown', dismiss)
  for (const mode of modes) {
    control(mode).onclick = () => selection.guard(() => {
      nav.select(mode)
      if (mode === 'selection' || mode === 'figure' || mode === 'fill' || mode === 'pen' || mode === 'eraser') {
        if (workspace.clientWidth < dockWidth) workspace.dataset.panels = 'show'
        windows.reveal(subtools)
      } else dismiss()
      focus()
    })
  }
  for (const action of actions) control(action).onclick = () => { nav.act(action); focus() }
  control('undo').onclick = () => { host.undo(); focus() }
  control('redo').onclick = () => { host.redo(); focus() }
  control('clear').onclick = () => { host.clear(); focus() }

  nav.swap = colors.swap
  let shown: 'fill' | 'figure' | 'selection' | undefined
  nav.update = () => {
    overview.sync()
    for (const mode of modes) control(mode).setAttribute('aria-pressed', String(nav.mode === mode))
    control('percent').textContent = Math.round(nav.zoom * 100) + '%'
    get('.angle').textContent = nav.angle + '°'
    control('mirror').setAttribute('aria-pressed', String(nav.mirror))
    control('vertical').setAttribute('aria-pressed', String(nav.vertical))
    const figure = nav.auxiliary === 'figure'
    const fill = nav.auxiliary === 'fill'
    figures.sync(figure)
    fills.sync(fill)
    const selecting = nav.auxiliary === 'selection'
    selection.sync(selecting)
    const next = selecting ? 'selection' : figure ? 'figure' : fill ? 'fill' : undefined
    if (shown !== next) {
      shown = next
      brushes.brushes.content.hidden = brushes.properties.content.hidden = !!next
      if (next) {
        brushes.cancel()
        windows.reveal(subtools)
      }
    }
    get('.active').textContent = selection.active() ? 'Drag inside to move · Outside to rotate · Ctrl + handle to warp'
      : selecting ? 'Selection area   /   ' + selection.name
      : nav.auxiliary === 'move' ? drawing.selection ? 'Move selected pixels' : 'Move layer'
      : fill ? fills.name + '   /   ' + host.color.toUpperCase() : (figure ? figures.name : nav.auxiliary ? control(nav.auxiliary).getAttribute('aria-label') : brushes.current().name)
      + '   /   ' + brushes.current().size + ' px   /   ' + (nav.mode === 'pen' && colors.transparent() ? 'Transparent ink' : host.color.toUpperCase())
  }

  function cancel() {
    selection.cancel()
    layers.cancel()
    overview.cancel()
    windows.cancel()
    figures.cancel()
    fills.cancel()
    rail.cancel()
    brushes.cancel()
  }
  let locked: boolean | undefined
  return {
    cancel,
    resetDocument() {
      cancel()
      dialog.close()
      dismiss()
      colors.useColor()
    },
    refresh: overview.refresh,
    cancelShapes() { figures.cancel(); fills.cancel() },
    transparent: colors.transparent,
    useColor: colors.useColor,
    brush: brushes.current,
    stabilization: brushes.stabilization,
    sync() {
      const disabled = host.disabled
      if (locked !== disabled) {
        locked = disabled
        if (disabled) { cancel(); dialog.close() }
        workspace.inert = disabled
        for (const button of workspace.querySelectorAll('button, input, select')) button.toggleAttribute('disabled', disabled)
      }
      canvas.tabIndex = disabled ? -1 : 0
      canvas.setAttribute('aria-label', host.label)
      const stack = drawing.stack
      layers.sync(stack.layers, stack.active, disabled, id => drawing.preview(id))
      showPaper()
      canvas.setAttribute('aria-disabled', String(disabled || drawing.full || !stack.writable))
      notice.hidden = !disabled && !drawing.full && stack.writable
      notice.textContent = disabled ? 'Drawing locked' : drawing.full ? 'History full. Undo to continue.'
        : stack.current.paper ? 'Select a drawing layer to paint' : !stack.current.visible ? 'Layer hidden' : 'Layer locked'
      control('undo').disabled = disabled || !drawing.canUndo
      control('redo').disabled = disabled || !drawing.canRedo
      control('clear').disabled = disabled || !drawing.canClear
      colors.sync()
      brushes.sync()
      nav.cursor()
      nav.update()
    },
  }
}

import type { SketchletCanvas } from '../contract.js'
import type { Drawing } from '../core/drawing.js'
import { maxLayers } from '../core/layers.js'
import { corners, type Quad } from '../core/region.js'
import { projectSelection } from '../core/warp.js'
import type { Navigation } from './navigation.js'
import { selectionStyles, selectionTools } from './selection-tool.js'
import { transformStyles, transformTool } from './transform.js'

const items = [
  ['Deselect', 'M4 4h16v16H4Z M2 2l20 20'],
  ['Invert selected area', 'M3 3h18v18H3Z M3 21 21 3 M8 20 20 8m-7 12 7-7m-2 7 2-2'],
  ['Delete', 'M3 3l4 4m10 10 4 4M12 2v5m0 10v5M2 12h5m10 0h5M3 21l4-4M17 7l4-4M3 8l3 1m12 6 3 1M8 3l1 3m6 12 1 3M3 16l3-1m12-6 3-1M8 21l1-3m6-12 1-3'],
  ['Delete outside selection', 'M3 3h13v13H3Z M20 6l2-1m-2 5h2m-2 4 2 1m-4 3 2 2m-6 0 1 2m-5-2v2m-4-2-1 2'],
  ['Cut and paste', 'M4 3 17 17M17 3 7 15M8 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M14 8h7v5'],
  ['Copy and paste', 'M3 3h11v13H3ZM6 7h5M6 10h5M17 8h4v13H10v-2M17 12h1M17 15h1'],
  ['Scale and rotate', 'M5 5h14v14H5ZM3 3h4v4H3ZM17 3h4v4h-4ZM3 17h4v4H3ZM17 17h4v4h-4ZM12 3v4m0 10v4M3 12h4m10 0h4'],
  ['Fill selection', 'M3 12 12 3l8 8-9 9ZM4 12h15M5 2l8 8M20 15q-5 7 0 7t0-7'],
] as const

export const selectionUIStyles = selectionStyles + transformStyles + `
.selection-launcher { position:absolute; display:flex; width:min(228px, 100%); padding:1px; z-index:3; cursor:default;
  border:1px solid #33363b; background:#505258ef; color:#f0f0f2; box-shadow:0 1px 3px #0003; border-radius:2px }
.selection-launcher button { flex:1; height:26px; display:grid; place-items:center }
.selection-launcher svg { width:18px; height:18px; stroke-width:1.55 }
.selection-launcher button:first-child path:first-child { stroke-dasharray:2 3 }
.selection-launcher button:nth-child(4) svg { stroke-dasharray:2 2 }
.viewport[data-transform] .selection-launcher { display:none }
.transform-prompt { width:min(290px, 95%); padding:14px; border-radius:3px; box-shadow:0 6px 28px #0005 }
.transform-prompt p { display:flex; align-items:center; gap:12px; margin:0 0 15px; font-size:13px; color:inherit }
.transform-prompt p::before { content:'?'; font-weight:bold; font-size:19px; text-align:center;
  color:#373940; background:#ccc; border-radius:50%; width:27px; line-height:27px }
.transform-prompt div { display:flex; gap:9px }
.transform-prompt button { float:none; flex:1; font-size:12px; background:#55585f; border-color:#797d85 }
.transform-prompt button:first-child { background:var(--active) }
.transform-prompt button:hover { background:#697faa }
`

export function selectionUI(host: SketchletCanvas, nav: Navigation, canvas: HTMLCanvasElement,
  viewport: HTMLElement, drawing: Drawing, changed: () => void, refresh: () => void, dismiss: () => void) {
  const doc = canvas.ownerDocument
  const launcher = doc.createElement('div')
  launcher.className = 'selection-launcher'
  launcher.setAttribute('role', 'group')
  launcher.setAttribute('aria-label', 'Selection launcher')
  launcher.hidden = true
  viewport.append(launcher)
  const prompt = doc.createElement('dialog')
  prompt.className = 'transform-prompt'
  prompt.setAttribute('aria-label', 'Apply transformation?')
  prompt.innerHTML = '<p>Apply transformation?</p><div><button autofocus>Yes</button><button>No</button><button>Cancel</button></div>'
  viewport.closest('.studio')!.append(prompt)
  let pending: (() => void) | undefined
  let frame = 0
  let next: Quad
  const transform = transformTool(host, nav, canvas, viewport, {
    begin: () => drawing.beginTransform(),
    preview(quad) {
      next = quad
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        drawing.previewTransform(next)
        if (drawing.selectionBounds) tools.preview(projectSelection(drawing.selectionBounds, next))
        refresh()
      })
    },
    finish(quad) {
      cancelAnimationFrame(frame)
      frame = 0
      if (drawing.finishTransform(quad)) changed()
      else { nav.update(); refresh() }
    },
  })

  function guard(action: () => void) {
    if (!transform.active()) { action(); return }
    if (prompt.open) return
    pending = action
    prompt.showModal()
  }
  function answer(choice: number) {
    const action = pending
    pending = undefined
    prompt.close()
    if (choice === 0) transform.apply()
    if (choice === 1) transform.cancel()
    if (choice !== 2 && !host.disabled) action?.()
    if (!host.disabled) canvas.focus({ preventScroll: true })
  }
  prompt.querySelectorAll('button').forEach((button, index) => { button.onclick = () => answer(index) })
  prompt.oncancel = event => { event.preventDefault(); answer(2) }
  nav.guard = guard

  function select(mask?: Uint8Array) {
    drawing.select(mask)
    nav.update()
  }
  const tools = selectionTools(host, nav, canvas, viewport, {
    get: () => drawing.selection, set: select, busy: transform.active, guard,
  }, dismiss)

  function run(index: number) {
    const mask = drawing.selection
    if (!mask || host.disabled || transform.active() || buttons[index].disabled) return
    tools.cancel()
    nav.endStroke()
    if (drawing.selection !== mask || host.disabled) return
    canvas.focus({ preventScroll: true })
    if (index === 0) select()
    else if (index === 1) select(mask.map(a => 255 - a))
    else if (index === 6) { transform.start(); nav.update() }
    else if (index === 7 ? drawing.area(mask, host.color, 100)
      : drawing.editSelection(index === 4 ? 'cut' : index === 5 ? 'copy' : 'erase', index === 3)) changed()
  }
  const buttons = items.map(([name, path], i) => {
    const button = doc.createElement('button')
    button.title = name
    button.setAttribute('aria-label', name)
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>'
    button.onclick = () => run(i)
    launcher.append(button)
    return button
  })
  viewport.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || !drawing.selection || host.disabled) return
    const key = event.key.toLowerCase()
    const cmd = event.ctrlKey || event.metaKey
    const index = cmd ? key === 'd' ? 0 : key === 'i' && event.shiftKey ? 1 : key === 't' ? 6 : -1
      : key === 'delete' ? 2 : -1
    if (index < 0) return
    event.preventDefault()
    guard(() => run(index))
  })

  function sync(shown: boolean) {
    tools.sync(shown)
    transform.sync()
    const bounds = drawing.selectionBounds
    launcher.hidden = !bounds || transform.active() || host.disabled
    if (!bounds || launcher.hidden) return
    const { stack } = drawing
    const paste = stack.layers.length < maxLayers
    buttons[6].disabled = !drawing.canTransform
    buttons[2].disabled = buttons[3].disabled = !drawing.canTransform || !stack.hasInk
    buttons[4].disabled = buttons[2].disabled || !paste
    buttons[5].disabled = !paste || !stack.writable || !stack.hasInk || drawing.full
    buttons[7].disabled = !stack.writable || drawing.full || (stack.current.alphaLock && !stack.hasInk)
    const points = corners(bounds).map(p => nav.project(p))
    const center = points.reduce((sum, point) => sum + point[0] / 4, 0)
    const bottom = Math.max(...points.map(p => p[1]))
    const width = launcher.offsetWidth
    launcher.style.left = Math.max(0, Math.min(viewport.clientWidth - width, center - width / 2)) + 'px'
    launcher.style.top = Math.max(0, Math.min(viewport.clientHeight - launcher.offsetHeight, bottom + 16)) + 'px'
  }

  return {
    content: tools.content, properties: tools.properties, get name() { return tools.name },
    sync, guard, active: transform.active,
    cancel() {
      pending = undefined
      if (prompt.open) prompt.close()
      tools.cancel()
      transform.cancel()
    },
  }
}

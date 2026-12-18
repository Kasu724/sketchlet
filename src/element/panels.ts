import { collapsePane, dockWidth, paneBar, paneBarStyles } from './pane-bar.js'

type Side = 'left' | 'right'
interface Panel { label: string; content: HTMLElement }
interface Group { frame: HTMLElement; list: HTMLElement; panels: Panel[]; active: Panel }
type Drop = { group: Group; index: number } | { group: Group; position: 'before' | 'after' } |
  { side: Side } | { rect: DOMRect }
interface Drag {
  pointer: number
  group: Group
  panel: Panel
  kind: 'tab' | 'group' | 'pane'
  tab: HTMLElement
  x: number
  y: number
  dragging: boolean
}

const minPanelHeight = 64
const floatingTrim = 21 + 4 + 2 // Pane bar, bottom drop seam and outer borders.

export const panelStyles = `
.pane {
  display:flex; flex-direction:column; position:relative; overflow:visible;
  width:min(var(--pane-width, var(--side)), 100cqw - 50px);
}
.pane-body {
  display:flex; flex-direction:column; flex:1; min-height:0; overflow:clip;
  /* Keep the last drop seam reachable inside the workspace. */
  padding-bottom:4px;
}
${paneBarStyles}
.panel header { cursor:grab; touch-action:none; flex:none }
.panel [role=tablist] { max-width:calc(100% - 22px) }
.pane .panel {
  position:relative; display:flex; flex-direction:column; flex-basis:0;
  min-height:min(${minPanelHeight}px, 100% / var(--panel-count));
}
.pane .panel > :not(header,.resize) { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain }
.pane .panel:last-child > .resize { display:none }
.pane.floating {
  --fit-height:min(100%, max(var(--pane-height), ${floatingTrim}px + var(--panel-count) * ${minPanelHeight}px));
  position:absolute; height:var(--fit-height);
  left:clamp(0px,var(--x),100% - min(var(--pane-width, var(--side)), 100cqw - 50px));
  top:clamp(0px,var(--y),100% - var(--fit-height));
}
.resize { position:absolute; touch-action:none; z-index:4 }
.resize:hover, .resize:active { background:#a8caff70 }
.resize[data-edge=e], .resize[data-edge=w] { top:0; bottom:0; width:6px; cursor:ew-resize }
.resize[data-edge=e] { right:-3px }
.resize[data-edge=w] { left:-3px }
.resize[data-edge=n], .resize[data-edge=s], .panel > .resize {
  left:0; right:0; height:6px; bottom:-3px; cursor:ns-resize
}
.resize[data-edge=n] { top:-3px; bottom:auto }
.resize[data-edge=se] { right:-3px; bottom:-3px; width:12px; height:12px; cursor:nwse-resize }
.panel > .resize { bottom:0; height:4px }
@container (min-width:${dockWidth}px) {
  .dock { max-width:min(100cqw - 300px, 58cqw) }
  .workspace[data-split] .dock { max-width:min(50cqw - 130px, 30cqw) }
}
@container (width < ${dockWidth}px) {
  .workspace {
    display:grid; grid-template-columns:auto auto minmax(0,1fr);
    grid-template-rows:minmax(0,1fr) clamp(76px, 100cqh - 145px, min(52cqh, 360px));
  }
  .stage { grid-area:1 / 2 / 2 / 4; min-height:0 }
  .pane.dock { min-width:0; min-height:0; border-top:1px solid var(--line) }
  .dock:where(.left) {
    grid-area:2 / 2; --available:calc(100cqw - var(--mobile-rail));
    width:clamp(96px, var(--lower-width, var(--available) * .54), var(--available) - 96px);
  }
  .dock:where(.right) { grid-area:2 / 3; width:auto }
  .workspace:has(.right:is([hidden],[data-collapsed])) { grid-template-columns:auto minmax(0,1fr) auto }
  .workspace:has(.right:is([hidden],[data-collapsed])) .left:not([data-collapsed]) { width:auto }
  .workspace:not(:has(.dock:not([hidden],[data-collapsed]))) { grid-template-rows:minmax(0,1fr) 22px }
  .workspace:has(.dock:is([hidden],[data-collapsed])) :is(.dock > .resize,.dock .pane-grip) { display:none }
  .dock .panel [role=tablist] { max-width:calc(100% - 4px) }
  .dock .panel [role=tablist]:has(:nth-child(3)) {
    display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:100%
  }
  .dock [role=tab] { padding-inline:3px; font-size:11px }
  .dock .wheel-space { min-height:78px; margin-top:4px }
  .dock .readout { padding:4px; gap:3px }
  .dock .layer-actions { gap:0; padding-inline:1px }
  .dock .layer-actions button { min-width:22px; width:24px }
  .dock .layer-opacity { padding-inline:4px }
}
.drop:is([data-target=tab], [data-target=seam], [data-target=body]) { border:0 }
.drop:is([data-target=tab], [data-target=seam]) { background:#ff3038 }
.drop[data-target=body] { background:rgb(255 48 56 / 30%) }
.pane.floating[data-dragging] { pointer-events:none }
.panel-ghost {
  position:absolute; z-index:11; pointer-events:none; display:grid; place-items:center;
  background:#50535c; border:1px solid #868a95; border-radius:3px; opacity:.75;
  color:white; font-size:11.5px; white-space:nowrap; overflow:hidden;
}
`

const line = 3
const seamRange = 7
const dockRange = 26
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

function place(element: HTMLElement, area: DOMRect, rect: DOMRect) {
  Object.assign(element.style, { left: rect.left - area.left + 'px', top: rect.top - area.top + 'px',
    width: rect.width + 'px', height: rect.height + 'px' })
}

export function panels(root: HTMLElement, initial: { tabs: Panel[]; weight: number; side?: Side }[]) {
  const left = root.querySelector<HTMLElement>('.dock.left')!
  const right = root.querySelector<HTMLElement>('.dock.right')!
  const preview = root.querySelector<HTMLElement>('.drop')!
  const shadow = root.getRootNode() as ShadowRoot
  const ghost = document.createElement('div')
  ghost.className = 'panel-ghost'
  ghost.hidden = true
  ghost.setAttribute('aria-hidden', 'true')
  preview.setAttribute('aria-hidden', 'true')
  root.append(ghost)

  const groups = new Set<Group>()
  let stacked = false
  let customized = false
  let moving: Drag | undefined
  const dock = (side: Side) => side === 'left' ? left : right

  function activate(group: Group, panel: Panel) {
    group.active = panel
    group.panels.forEach((p, i) => {
      p.content.hidden = p !== panel
      group.list.children[i].setAttribute('aria-selected', String(p === panel))
    })
  }

  const body = (pane: HTMLElement) => pane.querySelector<HTMLElement>('.pane-body')!
  const paneOf = (group: Group) => group.frame.closest<HTMLElement>('.pane')!
  const entries = (pane: HTMLElement) => [...body(pane).children] as HTMLElement[]
  const floating = (pane: HTMLElement) => pane.classList.contains('floating')
  let sizing: { pointer: number; handle: HTMLElement; update(x: number, y: number): void; restore(): void } | undefined

  function clean() {
    for (const pane of root.querySelectorAll<HTMLElement>('.pane')) {
      const count = body(pane).childElementCount
      if (!count && floating(pane)) pane.remove()
      else {
        pane.hidden = !count
        pane.style.setProperty('--panel-count', String(count))
      }
    }
    root.toggleAttribute('data-split', !left.hidden && !right.hidden)
  }

  function resizeWidth(element: HTMLElement, west: boolean, rect: DOMRect, area: DOMRect, dx: number) {
    const x = rect.left - area.left
    const free = floating(element)
    if (!free && root.clientWidth < dockWidth) {
      // The inner edges of the two lower panes control the same divider.
      const tools = root.querySelector<HTMLElement>('.tools-pane')!.offsetWidth
      const divider = (west ? x - tools : rect.width) + dx
      left.style.setProperty('--lower-width', clamp(divider, 96, area.width - tools - 96) + 'px')
      return
    }
    const max = root.hasAttribute('data-split') ? Math.min(area.width / 2 - 130, area.width * .3) : Math.min(area.width - 300, area.width * .58)
    const limit = free ? (west ? x + rect.width : area.width - x) : max
    const width = clamp(rect.width + (west ? -dx : dx), free ? 205 : 120, limit)
    element.style.setProperty('--pane-width', width + 'px')
    if (free && west) element.style.setProperty('--x', x + rect.width - width + 'px')
  }

  function resizeHandle(element: HTMLElement, edge: string) {
    const handle = document.createElement('div')
    handle.className = 'resize'
    handle.dataset.edge = edge
    handle.title = edge === 'panel' ? 'Resize panel' : 'Resize pane'
    element.append(handle)
    handle.tabIndex = -1
    bindResize(element, edge, handle)
  }

  // A splitter redistributes only its neighbors' shares. The same shares
  // remain valid when the pane moves, changes height or shows a different tab.
  function split(upper: HTMLElement, lower: HTMLElement, startY: number) {
    const wasCustomized = customized
    const upperGrow = upper.style.flexGrow, lowerGrow = lower.style.flexGrow
    const weight = Number(upperGrow) + Number(lowerGrow)
    const height = upper.getBoundingClientRect().height
    const total = height + lower.getBoundingClientRect().height
    // The divider borders are outside the space distributed by flex-grow.
    const border = upper.offsetHeight - upper.clientHeight
    return {
      restore() {
        customized = wasCustomized
        upper.style.flexGrow = upperGrow
        lower.style.flexGrow = lowerGrow
      },
      update(_x: number, y: number) {
        if (total <= 2 * minPanelHeight) return
        customized = true
        const next = clamp(height + y - startY, minPanelHeight, total - minPanelHeight)
        const share = weight * (next - border) / (total - 2 * border)
        upper.style.flexGrow = String(share)
        lower.style.flexGrow = String(weight - share)
      },
    }
  }

  function bindResize(element: HTMLElement, edge: string, handle: HTMLElement) {
    handle.onpointerdown = event => {
      if (!event.isPrimary || event.button || moving || sizing) return
      event.preventDefault()
      handle.focus({ preventScroll: true })
      const { clientX, clientY, pointerId } = event
      handle.setPointerCapture(pointerId)
      if (edge === 'panel') {
        const lower = element.nextElementSibling
        if (lower instanceof HTMLElement) sizing = { pointer: pointerId, handle, ...split(element, lower, clientY) }
        return
      }
      const initial = element.style.cssText
      const lowerWidth = left.style.getPropertyValue('--lower-width')
      const area = root.getBoundingClientRect()
      const rect = element.getBoundingClientRect()
      const y = rect.top - area.top
      sizing = {
        pointer: pointerId, handle,
        restore() {
          element.style.cssText = initial
          left.style.setProperty('--lower-width', lowerWidth)
        },
        update(cx, cy) {
          const dx = cx - clientX, dy = cy - clientY
          if (edge.includes('e') || edge === 'w') {
            resizeWidth(element, edge === 'w', rect, area, dx)
          }
          if (edge.includes('s') || edge === 'n') {
            const north = edge === 'n'
            const minimum = floatingTrim + body(element).childElementCount * minPanelHeight
            const height = clamp(rect.height + (north ? -dy : dy), minimum, north ? y + rect.height : area.height - y)
            element.style.setProperty('--pane-height', height + 'px')
            if (north) element.style.setProperty('--y', y + rect.height - height + 'px')
          }
        },
      }
    }
  }

  function start(event: PointerEvent, group: Group, kind: Drag['kind'], panel = group.active) {
    if (!event.isPrimary || event.button || moving || sizing) return
    event.preventDefault()
    const tab = event.currentTarget as HTMLElement
    tab.focus({ preventScroll: true })
    if (kind === 'tab') activate(group, panel)
    moving = { pointer: event.pointerId, group, panel, kind, tab, x: event.clientX, y: event.clientY, dragging: false }
    tab.setPointerCapture(event.pointerId)
  }

  function prepare(pane: HTMLElement) {
    pane.classList.add('pane')
    pane.innerHTML = '<div class="pane-body"></div>'
    const name = pane === left ? 'left pane' : pane === right ? 'right pane' : 'floating pane'
    const { bar, grip } = paneBar(pane, name, dx => {
      resizeWidth(pane, pane === right, pane.getBoundingClientRect(), root.getBoundingClientRect(), dx)
    })
    bindResize(pane, pane === right ? 'w' : 'e', grip)
    bar.onpointerdown = event => {
      if (event.target !== bar) return
      const group = [...groups].find(g => g.frame === body(pane).firstElementChild)
      if (group) start(event, group, 'pane')
    }
    if (floating(pane)) {
      pane.onpointerdown = () => {
        for (const item of root.querySelectorAll<HTMLElement>('.floating')) item.style.zIndex = ''
        pane.style.zIndex = '6'
      }
      for (const edge of ['e','s','w','n','se']) resizeHandle(pane, edge)
    } else resizeHandle(pane, pane === left ? 'e' : 'w')
  }
  prepare(left)
  prepare(right)

  function float(frames: HTMLElement[], rect: DOMRect) {
    const pane = document.createElement('aside')
    pane.className = 'floating'
    prepare(pane)
    root.append(pane)
    body(pane).append(...frames)
    pane.style.setProperty('--pane-width', rect.width + 'px')
    pane.style.setProperty('--pane-height', rect.height + 'px')
    pane.style.setProperty('--x', rect.x + 'px')
    pane.style.setProperty('--y', rect.y + 'px')
  }

  function move(drag: Drag, target: Drop) {
    customized = true
    const { group, panel, kind } = drag
    const source = paneOf(group)
    if (kind === 'pane') {
      if ('position' in target) {
        target.group.frame[target.position](...entries(source))
      } else if ('side' in target) {
        const destination = dock(target.side)
        if (destination === source) return
        collapsePane(destination, false)
        if (floating(source)) {
          body(destination).prepend(...entries(source))
          return
        }
        const previous = entries(destination)
        const width = destination.style.getPropertyValue('--pane-width')
        body(destination).append(...entries(source))
        body(source).append(...previous)
        destination.style.setProperty('--pane-width', source.offsetWidth + 'px')
        source.style.setProperty('--pane-width', width)
      } else if ('rect' in target) {
        if (floating(source)) {
          source.style.setProperty('--x', target.rect.x + 'px')
          source.style.setProperty('--y', target.rect.y + 'px')
        } else float(entries(source), target.rect)
      }
      return
    }
    const whole = kind === 'group' || group.panels.length === 1
    if ('group' in target && target.group === group) {
      if (whole) return
      if ('index' in target) {
        const from = group.panels.indexOf(panel)
        const to = target.index > from ? target.index - 1 : target.index
        group.panels.splice(from, 1)
        group.panels.splice(to, 0, panel)
        tabs(group, panel)
        return
      }
    }
    const items = whole ? group.panels : [panel]
    if (!whole) {
      group.panels = group.panels.filter(p => p !== panel)
      panel.content.remove()
      tabs(group, group.panels[0])
    }
    if ('index' in target) {
      if (whole) {
        group.frame.remove()
        groups.delete(group)
      }
      target.group.panels.splice(target.index, 0, ...items)
      target.group.frame.append(...items.map(p => p.content))
      tabs(target.group, panel)
    } else {
      const frame = whole ? group.frame : make(items).frame
      if ('position' in target) target.group.frame[target.position](frame)
      else if ('side' in target) {
        const destination = dock(target.side)
        collapsePane(destination, false)
        body(destination).append(frame)
      } else float([frame], target.rect)
    }
  }

  function tabs(group: Group, selected: Panel) {
    group.list.replaceChildren()
    group.panels.forEach((panel, index) => {
      const tab = document.createElement('button')
      tab.type = 'button'
      tab.setAttribute('role', 'tab')
      tab.textContent = panel.label
      tab.title = 'Drag ' + panel.label + ' to float, dock or group'
      tab.addEventListener('click', () => activate(group, panel))
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
        event.preventDefault()
        const i = (index + (event.key === 'ArrowRight' ? 1 : -1) + group.panels.length) % group.panels.length
        activate(group, group.panels[i])
        ;(group.list.children[i] as HTMLElement).focus()
      })
      tab.addEventListener('pointerdown', event => start(event, group, 'tab', panel))
      group.list.append(tab)
    })
    activate(group, selected)
  }

  function make(items: Panel[], weight = 30): Group {
    const frame = document.createElement('section')
    frame.className = 'panel'
    frame.style.flexGrow = String(weight)
    frame.innerHTML = '<header tabindex="-1" title="Drag empty space to move panel"><div role="tablist"></div></header>'
    const list = frame.querySelector<HTMLElement>('[role=tablist]')!
    const group = { frame, list, panels: items, active: items[0] }
    frame.querySelector('header')!.onpointerdown = event => {
      if (!(event.target as Element).closest('[role=tab]')) start(event, group, 'group')
    }
    tabs(group, items[0])
    frame.append(...items.map(p => p.content))
    resizeHandle(frame, 'panel')
    groups.add(group)
    return group
  }

  function show(area: DOMRect, rect: DOMRect, kind: string, label = '') {
    preview.dataset.target = kind
    preview.textContent = label
    place(preview, area, rect)
    preview.hidden = false
  }

  function seam(column: Element, y: number) {
    const bounds = column.getBoundingClientRect()
    let nearest: { group: Group; position: 'before' | 'after'; rect: DOMRect; edge: number } | undefined
    let distance = seamRange
    for (const group of groups) {
      if (group.frame.parentElement !== column) continue
      const rect = group.frame.getBoundingClientRect()
      for (const position of ['before', 'after'] as const) {
        const edge = position === 'before' ? rect.top : rect.bottom
        const delta = Math.abs(y - edge)
        if (edge < bounds.top || edge > bounds.bottom || delta >= distance) continue
        nearest = { group, position, rect, edge }
        distance = delta
      }
    }
    return nearest
  }

  function tabBoundary(area: DOMRect, rect: DOMRect, after: boolean) {
    const edge = after ? rect.right : rect.left
    const left = clamp(edge - line / 2, area.left, area.right - line)
    show(area, new DOMRect(left, rect.top, line, rect.height), 'tab')
  }

  function drop(area: DOMRect, x: number, y: number, drag: Drag): Drop | undefined {
    if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) {
      preview.hidden = true
      return
    }

    const source = drag.group
    const pane = paneOf(source)
    const stack = drag.kind === 'pane'
    const hit = shadow.elementFromPoint(x, y)
    // The outer resize handles can cover the first or last few pixels of a panel.
    const destination = hit?.closest<HTMLElement>('.pane')
    const column = destination && !(stack && destination === pane) ? body(destination) : null
    const boundary = column && seam(column, y)
    if (boundary) {
      const { group, position, rect, edge } = boundary
      const top = clamp(edge - line / 2, column!.getBoundingClientRect().top, area.bottom - line)
      show(area, new DOMRect(rect.left, top, rect.width, line), 'seam')
      return { group, position }
    }

    const frame = stack ? null : hit?.closest('.panel')
    const group = [...groups].find(entry => entry.frame === frame)
    const tab = hit?.closest('[role=tab]')
    if (group && tab?.parentElement === group.list) {
      const rect = tab.getBoundingClientRect()
      const after = x >= rect.left + rect.width / 2
      tabBoundary(area, rect, after)
      return { group, index: Array.from(group.list.children).indexOf(tab) + Number(after) }
    }

    const width = Math.max(1, Math.min(pane.offsetWidth, area.width - 50))
    if (x < area.left + dockRange || x > area.right - dockRange) {
      const side = x < area.left + dockRange ? 'left' : 'right'
      show(area, new DOMRect(side === 'left' ? area.left : area.right - width, area.top, width, area.height),
        'dock', 'Dock ' + side)
      return { side }
    }

    if (group && !(group === source && (drag.kind === 'group' || (group.panels.length === 1 && floating(pane))))) {
      const header = group.list.parentElement!
      if (header.contains(hit ?? null)) {
        tabBoundary(area, group.list.lastElementChild!.getBoundingClientRect(), true)
        return { group, index: group.panels.length }
      }
      const content = group.active.content.getBoundingClientRect()
      const top = Math.max(content.top, header.getBoundingClientRect().bottom, area.top)
      const bottom = Math.min(content.bottom, (column ?? group.frame).getBoundingClientRect().bottom, area.bottom)
      show(area, new DOMRect(content.left, top, content.width, Math.max(0, bottom - top)), 'body')
      return { group, index: 0 }
    }

    const origin = (stack ? pane : source.frame).getBoundingClientRect()
    const height = Math.min(area.height, Math.max(120, stack ? origin.height : origin.height + 22))
    const fx = clamp(x - area.left - (drag.x - origin.left), 0, area.width - width)
    const fy = clamp(y - area.top - (drag.y - origin.top), 0, area.height - height)
    show(area, new DOMRect(area.left + fx, area.top + fy, width, height), 'float', stack ? 'Float pane' : 'Float panel')
    return { rect: new DOMRect(fx, fy, width, height) }
  }

  function cancel() {
    const resize = sizing
    sizing = undefined
    resize?.restore()
    if (resize?.handle.hasPointerCapture(resize.pointer)) resize.handle.releasePointerCapture(resize.pointer)
    const drag = moving
    moving = undefined
    preview.hidden = true
    ghost.hidden = true
    if (drag?.kind === 'pane') delete paneOf(drag.group).dataset.dragging
    if (drag?.tab.hasPointerCapture(drag.pointer)) drag.tab.releasePointerCapture(drag.pointer)
  }
  root.addEventListener('pointermove', event => {
    if (sizing?.pointer === event.pointerId) sizing.update(event.clientX, event.clientY)
    if (!moving || event.pointerId !== moving.pointer) return
    const { clientX: x, clientY: y } = event
    if (!moving.dragging && Math.hypot(x - moving.x, y - moving.y) < 6) return

    const area = root.getBoundingClientRect()
    const tab = moving.tab.getBoundingClientRect()
    const ghostX = clamp(x + 10, area.left, area.right - tab.width)
    const ghostY = clamp(y + 10, area.top, area.bottom - tab.height)
    place(ghost, area, new DOMRect(ghostX, ghostY, tab.width, tab.height))
    if (!moving.dragging) {
      if (moving.kind === 'pane') paneOf(moving.group).dataset.dragging = ''
      ghost.textContent = moving.kind === 'pane' ? 'Move pane' : moving.panel.label
      ghost.hidden = false
      moving.dragging = true
    }
    drop(area, x, y, moving)
  })
  root.addEventListener('pointerup', event => {
    if (sizing?.pointer === event.pointerId) sizing = undefined
    if (!moving || event.pointerId !== moving.pointer) return
    const drag = moving
    const target = drag.dragging ? drop(root.getBoundingClientRect(), event.clientX, event.clientY, drag) : undefined
    cancel()
    if (target) {
      move(drag, target)
      clean()
    }
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    root.addEventListener(type, event => {
      if (moving?.pointer === event.pointerId || sizing?.pointer === event.pointerId) cancel()
    })
  }
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel()
  })

  // Keep the full list of tabs on short dock rows. Never rebuild a layout
  // after the user has moved a panel or customized a vertical split.
  function arrange(reset = false) {
    const width = root.clientWidth
    if (!reset && (moving || sizing || customized || !width)) return
    const narrow = width > 0 && width < dockWidth
    if (!reset && narrow === stacked) return
    stacked = narrow
    const previous = reset ? [] : [...groups].map(group => group.active)
    for (const group of groups) group.frame.remove()
    groups.clear()
    const layout = stacked ? (['left', 'right'] as const).map(side => ({
      side, weight: 1, tabs: initial.filter(group => (group.side ?? 'left') === side).flatMap(group => group.tabs),
    })) : initial
    for (const { tabs, weight, side = 'left' } of layout) {
      if (reset) for (const tab of tabs) tab.content.scrollTop = 0
      const group = make([...tabs], weight)
      body(dock(side)).append(group.frame)
      const active = tabs.find(tab => previous.includes(tab))
      if (active) activate(group, active)
    }
    clean()
  }

  function reset() {
    cancel()
    customized = false
    left.style.removeProperty('--lower-width')
    for (const pane of [left, right]) {
      collapsePane(pane, false)
      pane.style.removeProperty('--pane-width')
    }
    arrange(true)
  }
  reset()
  return { reset, cancel, arrange, activate(panel: Panel) {
    for (const group of groups) {
      if (group.panels.includes(panel)) {
        activate(group, panel)
        return
      }
    }
  } }
}

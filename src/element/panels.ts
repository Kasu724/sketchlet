type Side = 'left' | 'right'
interface Panel { label: string; content: HTMLElement }
interface Group { frame: HTMLElement; list: HTMLElement; panels: Panel[]; active: Panel }
type Drop = { group: Group; index: number } | { group: Group; position: 'before' | 'after' } |
  { side: Side } | { x: number; y: number }
interface Drag {
  pointer: number
  group: Group
  panel: Panel
  tab: HTMLButtonElement
  x: number
  y: number
  dragging: boolean
}

export const panelStyles = `
.drop:is([data-target=tab], [data-target=seam], [data-target=body]) { border:0 }
.drop:is([data-target=tab], [data-target=seam]) { background:#ff3038 }
.drop[data-target=body] { background:rgb(255 48 56 / 30%) }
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

export function panels(root: HTMLElement, initial: Panel[][]) {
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
  let moving: Drag | undefined
  const dock = (side: Side) => side === 'left' ? left : right

  function activate(group: Group, panel: Panel) {
    group.active = panel
    group.panels.forEach((p, i) => {
      p.content.hidden = p !== panel
      group.list.children[i].setAttribute('aria-selected', String(p === panel))
    })
  }

  function float(group: Group, x: number, y: number) {
    const frame = group.frame
    root.append(frame)
    frame.classList.add('floating')
    frame.style.setProperty('--x', clamp(x, 0, root.clientWidth - frame.offsetWidth) + 'px')
    frame.style.setProperty('--y', clamp(y, 0, root.clientHeight - frame.offsetHeight) + 'px')
  }

  function move(group: Group, panel: Panel, target: Drop) {
    if ('group' in target && target.group === group) {
      if ('index' in target) {
        const from = group.panels.indexOf(panel)
        const to = target.index > from ? target.index - 1 : target.index
        if (from !== to) {
          group.panels.splice(from, 1)
          group.panels.splice(to, 0, panel)
          tabs(group, panel)
        }
        return
      }
      if (group.panels.length === 1) return
    }

    const rest = group.panels.filter(p => p !== panel)
    if (!rest.length) {
      group.frame.remove()
      groups.delete(group)
    } else {
      panel.content.remove()
      group.panels = rest
      tabs(group, rest[0])
    }
    if ('index' in target) {
      target.group.panels.splice(target.index, 0, panel)
      target.group.frame.append(panel.content)
      tabs(target.group, panel)
    } else if ('position' in target) {
      target.group.frame[target.position](make([panel]).frame)
    } else if ('side' in target) dock(target.side).append(make([panel]).frame)
    else float(make([panel]), target.x, target.y)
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
      tab.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button || moving) return
        event.preventDefault()
        activate(group, panel)
        tab.focus({ preventScroll: true })
        moving = { pointer: event.pointerId, group, panel, tab, x: event.clientX, y: event.clientY, dragging: false }
        tab.setPointerCapture(event.pointerId)
      })
      group.list.append(tab)
    })
    activate(group, selected)
  }

  function make(items: Panel[]): Group {
    const frame = document.createElement('section')
    frame.className = 'panel'
    frame.innerHTML = '<header><div role="tablist"></div><select title="Move panel"><option value="">•••</option></select></header>'
    const list = frame.querySelector<HTMLElement>('[role=tablist]')!
    const menu = frame.querySelector('select')!
    const group = { frame, list, panels: items, active: items[0] }
    const choices = new Map<string, Drop>()
    const fill = () => {
      menu.length = 1
      choices.clear()
      function option(label: string, target: Drop) {
        choices.set(label, target)
        menu.add(new Option(label, label))
      }
      option('Float panel', { x: root.clientWidth / 2 - 80, y: 20 })
      option('Dock left', { side: 'left' })
      option('Dock right', { side: 'right' })
      for (const other of groups) {
        if (group !== other) option('Tab with ' + other.active.label, { group: other, index: other.panels.length })
      }
    }
    menu.addEventListener('focus', fill)
    menu.addEventListener('pointerdown', fill)
    menu.addEventListener('change', () => {
      const target = choices.get(menu.value)
      menu.selectedIndex = 0
      if (target && (!('group' in target) || groups.has(target.group))) move(group, group.active, target)
    })
    menu.setAttribute('aria-label', 'Move panel')
    tabs(group, items[0])
    frame.append(...items.map(p => p.content))
    frame.addEventListener('pointerdown', () => {
      if (frame.classList.contains('floating')) {
        for (const entry of groups) entry.frame.style.zIndex = ''
        frame.style.zIndex = '6'
      }
    })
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

  function drop(area: DOMRect, x: number, y: number, source: Group): Drop | undefined {
    if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) {
      preview.hidden = true
      return
    }

    const hit = shadow.elementFromPoint(x, y)
    const column = hit?.closest('.dock')
    const boundary = column && seam(column, y)
    if (boundary) {
      const { group, position, rect, edge } = boundary
      const top = clamp(edge - line / 2, area.top, area.bottom - line)
      show(area, new DOMRect(rect.left, top, rect.width, line), 'seam')
      return { group, position }
    }

    const frame = hit?.closest('.panel')
    const group = [...groups].find(entry => entry.frame === frame)
    const tab = hit?.closest('[role=tab]')
    if (group && tab?.parentElement === group.list) {
      const rect = tab.getBoundingClientRect()
      const after = x >= rect.left + rect.width / 2
      tabBoundary(area, rect, after)
      return { group, index: Array.from(group.list.children).indexOf(tab) + Number(after) }
    }

    const width = Math.min(282, area.width)
    if (x < area.left + dockRange || x > area.right - dockRange) {
      const side = x < area.left + dockRange ? 'left' : 'right'
      show(area, new DOMRect(side === 'left' ? area.left : area.right - width, area.top, width, area.height),
        'dock', 'Dock ' + side)
      return { side }
    }

    if (group && !(group === source && group.panels.length === 1 && group.frame.classList.contains('floating'))) {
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

    const fx = clamp(x - area.left - 58, 0, area.width - width)
    const fy = clamp(y - area.top - 14, 0, area.height - 48)
    show(area, new DOMRect(area.left + fx, area.top + fy, width, Math.min(180, area.height - fy)), 'float', 'Float panel')
    return { x: fx, y: fy }
  }

  function cancel() {
    const drag = moving
    moving = undefined
    preview.hidden = true
    ghost.hidden = true
    if (drag?.tab.hasPointerCapture(drag.pointer)) drag.tab.releasePointerCapture(drag.pointer)
  }
  root.addEventListener('pointermove', event => {
    if (!moving || event.pointerId !== moving.pointer) return
    const { clientX: x, clientY: y } = event
    if (!moving.dragging && Math.hypot(x - moving.x, y - moving.y) < 6) return

    const area = root.getBoundingClientRect()
    const tab = moving.tab.getBoundingClientRect()
    const ghostX = clamp(x + 10, area.left, area.right - tab.width)
    const ghostY = clamp(y + 10, area.top, area.bottom - tab.height)
    place(ghost, area, new DOMRect(ghostX, ghostY, tab.width, tab.height))
    if (!moving.dragging) {
      ghost.textContent = moving.panel.label
      ghost.hidden = false
      moving.dragging = true
    }
    drop(area, x, y, moving.group)
  })
  root.addEventListener('pointerup', event => {
    if (!moving || event.pointerId !== moving.pointer) return
    const { group, panel, dragging } = moving
    const target = dragging ? drop(root.getBoundingClientRect(), event.clientX, event.clientY, group) : undefined
    cancel()
    if (target) move(group, panel, target)
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    root.addEventListener(type, event => {
      if (moving?.pointer === event.pointerId) cancel()
    })
  }
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel()
  })

  function reset() {
    cancel()
    for (const group of groups) group.frame.remove()
    groups.clear()
    for (const items of initial) left.append(make([...items]).frame)
  }
  reset()
  return { reset, cancel, reveal(panel: Panel) {
    for (const group of groups) {
      if (group.panels.includes(panel)) {
        activate(group, panel)
        group.frame.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
  } }
}

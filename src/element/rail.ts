export const railStyles = `
.rail { position:relative; overscroll-behavior:contain }
.rail > button { touch-action:none }
.rail > button[data-rail-dragging] { opacity:.55; cursor:grabbing }
.rail-insertion { position:absolute; z-index:1; left:50%; width:26px; height:2px;
  transform:translate(-50%, -50%); background:#f77a80; pointer-events:none }
.rail-insertion[data-section] { width:38px; height:4px; background:#ff424b }
.rail-status { position:absolute; top:0; left:0; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
`

type Position = 'before' | 'after' | 'top' | 'bottom' | 'divider'
type Placement = { anchor: Element; position: Position }
type Drop = Placement & { y: number }
type Pointer = {
  id: number
  tool: HTMLButtonElement
  startX: number
  startY: number
  started: number
  x: number
  y: number
  mode: 'pending' | 'scroll' | 'drag'
}

const buttonSelector = 'button[data-id]'
const isDivider = (node: Element | null) => node?.localName === 'hr'

export function toolRail(rail: HTMLElement): { reset(): void; cancel(): void } {
  const items = () => [...rail.children].filter(node => node.matches(`${buttonSelector}, hr`))
  const initial = items()
  const create = (tag: string) => rail.ownerDocument.createElement(tag)
  const indicator = create('span')
  indicator.className = 'rail-insertion'
  indicator.hidden = true
  indicator.setAttribute('aria-hidden', 'true')
  const status = create('span')
  status.className = 'rail-status'
  status.setAttribute('aria-live', 'polite')
  status.setAttribute('aria-atomic', 'true')
  rail.append(indicator, status)
  for (const tool of initial.filter(node => node.matches(buttonSelector))) {
    tool.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown Alt+Shift+ArrowUp Alt+Shift+ArrowDown')
  }

  let pointer: Pointer | undefined
  let suppressClick = false
  let frame = 0

  function toolOf(target: EventTarget | null) {
    const tool = (target as Element | null)?.closest<HTMLButtonElement>(buttonSelector)
    return tool?.parentElement === rail && !tool.disabled ? tool : undefined
  }

  function targetAt(x: number, y: number, tool: HTMLButtonElement, area: DOMRect): Drop | undefined {
    if (x < area.left || x > area.right || y < area.top || y > area.bottom) return
    const rows = items().map(anchor => ({ anchor, rect: anchor.getBoundingClientRect() }))
    const first = rows[0], last = rows[rows.length - 1]
    if (y < first.rect.top) return { anchor: first.anchor, position: 'top', y: first.rect.top - 3 }
    if (y > last.rect.bottom) return { anchor: last.anchor, position: 'bottom', y: last.rect.bottom + 3 }
    for (const { anchor, rect } of rows) {
      if (isDivider(anchor)) {
        if (y >= rect.top - 3 && y <= rect.bottom + 3) return { anchor, position: 'divider', y: rect.top + rect.height / 2 }
      } else if (y <= rect.bottom + 2) {
        if (anchor === tool) return
        return y < rect.top + rect.height / 2 ? { anchor, position: 'before', y: rect.top - 1 }
          : { anchor, position: 'after', y: rect.bottom + 1 }
      }
    }
  }

  function place(tool: HTMLButtonElement, { anchor, position }: Placement) {
    if (position === 'before') {
      if (tool.nextElementSibling === anchor) return
      anchor.before(tool)
    } else if (position === 'after') {
      if (tool.previousElementSibling === anchor) return
      anchor.after(tool)
    } else if (position === 'top') {
      if (tool !== anchor) anchor.before(tool)
      if (tool.nextElementSibling?.matches(buttonSelector)) tool.after(create('hr'))
    } else if (position === 'bottom') {
      if (tool !== anchor) anchor.after(tool)
      if (tool.previousElementSibling?.matches(buttonSelector)) tool.before(create('hr'))
    } else {
      anchor.before(create('hr'), tool)
    }
    let previous: Element | null = null
    for (const item of items()) {
      if (isDivider(item) && (!previous || isDivider(previous))) item.remove()
      else previous = item
    }
    if (isDivider(previous)) previous?.remove()

    const layout = items()
    const preceding = layout.slice(0, layout.indexOf(tool))
    const section = preceding.filter(isDivider).length + 1
    const rank = preceding.length - section + 2
    status.textContent = `${tool.getAttribute('aria-label')} moved to position ${rank} overall, section ${section}.`
    tool.focus({ preventScroll: true })
    const area = rail.getBoundingClientRect()
    const box = tool.getBoundingClientRect()
    if (box.top < area.top) rail.scrollTop += box.top - area.top
    else if (box.bottom > area.bottom) rail.scrollTop += box.bottom - area.bottom
  }

  function preview(area: DOMRect) {
    if (!pointer) return
    const drop = targetAt(pointer.x, pointer.y, pointer.tool, area)
    indicator.hidden = !drop
    if (!drop) return
    indicator.toggleAttribute('data-section', drop.position !== 'before' && drop.position !== 'after')
    indicator.style.top = `${drop.y - area.top - rail.clientTop + rail.scrollTop}px`
  }

  function updateDrag() {
    frame = 0
    if (!pointer || pointer.mode !== 'drag') return
    const area = rail.getBoundingClientRect()
    if (pointer.x >= area.left && pointer.x <= area.right && pointer.y >= area.top && pointer.y <= area.bottom) {
      const edge = Math.min(20, area.height / 4)
      const speed = pointer.y < area.top + edge ? -6 : pointer.y > area.bottom - edge ? 6 : 0
      const before = rail.scrollTop
      rail.scrollTop += speed
      if (rail.scrollTop !== before) frame = requestAnimationFrame(updateDrag)
    }
    preview(area)
  }

  function release() {
    if (!pointer) return
    const { id, tool } = pointer
    pointer = undefined
    tool.removeAttribute('data-rail-dragging')
    indicator.hidden = true
    cancelAnimationFrame(frame)
    frame = 0
    if (tool.hasPointerCapture(id)) tool.releasePointerCapture(id)
  }

  function cancel() {
    if (!pointer) return
    suppressClick = true
    release()
  }

  rail.addEventListener('pointerdown', event => {
    const tool = toolOf(event.target)
    if (!tool || pointer || !event.isPrimary || event.button !== 0) return
    suppressClick = false
    const { pointerId: id, clientX: x, clientY: y, timeStamp: started } = event
    pointer = { id, tool, x, y, startX: x, startY: y, started, mode: 'pending' }
    tool.setPointerCapture(id)
  })
  rail.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return
    const { clientX: x, clientY: y } = event
    if (pointer.mode === 'pending') {
      if (Math.hypot(x - pointer.startX, y - pointer.startY) < 5) return
      // On short rails, an immediate touch swipe scrolls. Holding the tool first starts a drag.
      const scroll = event.pointerType === 'touch' && rail.scrollHeight > rail.clientHeight && event.timeStamp - pointer.started < 300
      pointer.mode = scroll ? 'scroll' : 'drag'
      if (!scroll) {
        pointer.tool.setAttribute('data-rail-dragging', '')
        pointer.tool.focus({ preventScroll: true })
      }
    }
    if (pointer.mode === 'scroll') rail.scrollTop += pointer.y - y
    pointer.x = x
    pointer.y = y
    if (pointer.mode === 'drag' && !frame) updateDrag()
  })
  rail.addEventListener('pointerup', event => {
    if (!pointer || event.pointerId !== pointer.id) return
    const { tool, mode } = pointer
    const area = rail.getBoundingClientRect()
    const drop = mode === 'drag' ? targetAt(event.clientX, event.clientY, tool, area) : undefined
    const box = tool.getBoundingClientRect()
    suppressClick = mode !== 'pending' || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
    release()
    if (drop) place(tool, drop)
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    rail.addEventListener(type, event => {
      if (event.pointerId === pointer?.id) cancel()
    })
  }
  rail.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return
    suppressClick = false
    event.preventDefault()
    event.stopImmediatePropagation()
  }, true)
  rail.addEventListener('contextmenu', event => {
    if (pointer) event.preventDefault()
  })
  rail.addEventListener('scroll', () => {
    if (pointer?.mode === 'drag') preview(rail.getBoundingClientRect())
  })

  rail.addEventListener('keydown', event => {
    if (event.key === 'Escape' && pointer) {
      cancel()
      event.preventDefault()
      return
    }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || !event.altKey || pointer) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    const tool = toolOf(event.target)
    if (!tool) return
    event.preventDefault()
    const up = event.key === 'ArrowUp'
    const next = (element: Element) => up ? element.previousElementSibling : element.nextElementSibling
    let anchor = next(tool)
    if (event.shiftKey) {
      while (anchor?.matches(buttonSelector)) anchor = next(anchor)
      if (anchor && isDivider(anchor)) place(tool, { anchor, position: 'divider' })
      else {
        const order = items()
        place(tool, { anchor: up ? order[0] : order[order.length - 1], position: up ? 'top' : 'bottom' })
      }
    } else {
      const across = isDivider(anchor)
      if (anchor && across) anchor = next(anchor)
      if (anchor?.matches(buttonSelector)) place(tool, { anchor, position: up !== across ? 'before' : 'after' })
    }
  })

  return { cancel, reset() {
    cancel()
    rail.replaceChildren(...initial, indicator, status)
    rail.scrollTop = 0
    status.textContent = 'Default tool order restored.'
  } }
}

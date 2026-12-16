interface Drag {
  pointer: number
  id: number
  source: HTMLButtonElement
  start: PointerEvent
  mode: 'pending' | 'scroll' | 'drag'
  x: number
  y: number
  offsetY: number
}

export function layerDrag(stack: HTMLElement, firstMovableIndex: () => number, move: (id: number, to: number) => void) {
  const ghost = document.createElement('div')
  const marker = document.createElement('div')
  ghost.className = 'layer-ghost'
  marker.className = 'layer-insertion'
  for (const el of [ghost, marker]) el.setAttribute('aria-hidden', 'true')
  let drag: Drag | undefined
  let suppressClick = false
  let frame = 0

  function begin(event: PointerEvent, id: number, source: HTMLButtonElement) {
    if (drag || !event.isPrimary || event.button || source.disabled || stack.childElementCount < 2) return
    source.setPointerCapture(event.pointerId)
    drag = { id, pointer: event.pointerId, start: event, source, mode: 'pending',
      x: event.clientX, y: event.clientY, offsetY: event.clientY - source.getBoundingClientRect().top }
  }

  function target({ x, y, source }: Drag, area: DOMRect) {
    if (x < area.left || x >= area.right || y < area.top || y >= area.bottom) return
    const rows = Array.from(stack.children)
    const from = rows.indexOf(source.parentElement!)
    if (from < 0) return
    // A gap is indexed before removal. The document stores the final position
    // after removal, and counts up from the bottom of the visible stack.
    const boxes = rows.map(row => row.getBoundingClientRect())
    let gap = boxes.findIndex(box => y < box.top + box.height / 2)
    if (gap < 0) gap = boxes.length
    gap = Math.min(gap, boxes.length - firstMovableIndex())
    const index = gap > from ? gap - 1 : gap
    if (index === from) return
    return { to: rows.length - 1 - index, edge: boxes[gap]?.top ?? boxes.at(-1)!.bottom }
  }

  function preview() {
    frame = 0
    if (!drag || drag.mode !== 'drag') return
    const area = stack.getBoundingClientRect()
    const { x, y } = drag
    if (x >= area.left && x < area.right && y >= area.top && y < area.bottom) {
      const edge = Math.min(22, area.height / 4)
      const before = stack.scrollTop
      if (y < area.top + edge) stack.scrollTop -= 6
      if (y > area.bottom - edge) stack.scrollTop += 6
      if (before !== stack.scrollTop) frame = requestAnimationFrame(preview)
    }
    const root = ghost.parentElement!.getBoundingClientRect()
    ghost.style.left = area.left - root.left + x - drag.start.clientX + 'px'
    ghost.style.top = y - drag.offsetY - root.top + 'px'
    const drop = target(drag, area)
    marker.hidden = !drop
    if (drop) {
      marker.style.left = area.left - root.left + 'px'
      marker.style.top = Math.min(area.bottom, Math.max(area.top, drop.edge)) - root.top - 1.5 + 'px'
    }
  }

  function cancel() {
    if (!drag) return
    const { pointer, source, mode } = drag
    drag = undefined
    suppressClick = mode !== 'pending'
    cancelAnimationFrame(frame)
    frame = 0
    marker.remove()
    ghost.remove()
    source.removeAttribute('data-dragging')
    if (source.hasPointerCapture(pointer)) source.releasePointerCapture(pointer)
  }

  stack.addEventListener('pointerdown', () => { if (!drag) suppressClick = false }, true)
  stack.onpointermove = event => {
    if (!drag || drag.pointer !== event.pointerId) return
    const { source, start } = drag
    const x = event.clientX, y = event.clientY
    if (drag.mode === 'pending') {
      if (Math.hypot(x - start.clientX, y - start.clientY) < 5) return
      const swipe = event.pointerType === 'touch' && stack.scrollHeight > stack.clientHeight && event.timeStamp - start.timeStamp < 300
      drag.mode = swipe ? 'scroll' : 'drag'
      if (!swipe) {
        source.focus({ preventScroll: true })
        source.setAttribute('data-dragging', '')
        ghost.replaceChildren(...Array.from(source.children, child => child.cloneNode(true)))
        ghost.style.paddingLeft = source.offsetLeft - source.parentElement!.offsetLeft + 8 + 'px'
        ghost.style.height = source.offsetHeight + 'px'
        marker.style.width = ghost.style.width = stack.clientWidth + 'px'
        stack.closest('.workspace')!.append(ghost, marker)
      }
    }
    if (drag.mode === 'scroll') stack.scrollTop += drag.y - y
    drag.x = x
    drag.y = y
    if (drag.mode === 'drag' && !frame) preview()
  }
  stack.onpointerup = event => {
    if (!drag || drag.pointer !== event.pointerId) return
    const { id, source, mode } = drag
    drag.x = event.clientX
    drag.y = event.clientY
    const drop = mode === 'drag' && target(drag, stack.getBoundingClientRect())
    cancel()
    if (drop) {
      move(id, drop.to)
      source.focus({ preventScroll: true })
    }
  }
  stack.onpointercancel = stack.onlostpointercapture = event => {
    if (event.pointerId === drag?.pointer) cancel()
  }
  stack.addEventListener('keydown', event => {
    if (!drag) return
    if (event.key !== 'Escape') {
      if (event.key === 'Tab') cancel()
      return
    }
    cancel()
    event.preventDefault()
    event.stopPropagation()
  }, true)
  stack.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }, true)
  stack.oncontextmenu = event => { if (drag) event.preventDefault() }
  stack.onscroll = () => { if (drag?.mode === 'drag' && !frame) frame = requestAnimationFrame(preview) }
  return { begin, cancel }
}

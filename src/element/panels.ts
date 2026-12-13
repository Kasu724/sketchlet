type Side = 'left' | 'right'
interface Panel { label: string; content: HTMLElement }
interface Group { frame: HTMLElement; list: HTMLElement; panels: Panel[]; active: Panel }
type Drop = { group: Group; position: 'before' | 'after' | 'tab' } | { side: Side } | { x: number; y: number }

export function panels(root: HTMLElement, initial: Panel[][]) {
  const left = root.querySelector<HTMLElement>('.dock.left')!
  const right = root.querySelector<HTMLElement>('.dock.right')!
  const preview = root.querySelector<HTMLElement>('.drop')!
  const groups = new Set<Group>()
  let moving: { pointer: number; group: Group; panel: Panel; x: number; y: number; target?: Drop } | undefined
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
    frame.style.setProperty('--x', Math.max(0, Math.min(x, root.clientWidth - frame.offsetWidth)) + 'px')
    frame.style.setProperty('--y', Math.max(0, Math.min(y, root.clientHeight - frame.offsetHeight)) + 'px')
  }

  function move(group: Group, panel: Panel, target: Drop) {
    if ('group' in target && target.group === group && (target.position === 'tab' || group.panels.length === 1)) return
    const rest = group.panels.filter(p => p !== panel)
    if (!rest.length) {
      group.frame.remove()
      groups.delete(group)
    } else {
      panel.content.remove()
      group.panels = rest
      tabs(group, rest[0])
    }
    if ('group' in target) {
      const other = target.group
      if (target.position === 'tab') {
        other.panels.push(panel)
        other.frame.append(panel.content)
        tabs(other, panel)
      } else {
        other.frame[target.position](make([panel]).frame)
      }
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
        activate(group, panel)
        moving = { pointer: event.pointerId, group, panel, x: event.clientX, y: event.clientY }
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
        if (group !== other) option('Tab with ' + other.active.label, { group: other, position: 'tab' })
      }
    }
    menu.addEventListener('focus', fill)
    menu.addEventListener('pointerdown', fill)
    menu.addEventListener('change', () => {
      const target = choices.get(menu.value)
      menu.selectedIndex = 0
      if (target) move(group, group.active, target)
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

  function show(rect: DOMRect, label: string) {
    const bounds = root.getBoundingClientRect()
    preview.hidden = false
    preview.textContent = label
    Object.assign(preview.style, { left: rect.left - bounds.left + 'px', top: rect.top - bounds.top + 'px',
      width: rect.width + 'px', height: rect.height + 'px' })
  }

  function drop(x: number, y: number, source: Group): Drop {
    const area = root.getBoundingClientRect()
    const width = Math.min(282, area.width - 8)
    if (x < area.left + 26 || x > area.right - 26) {
      const side = x < area.left + 26 ? 'left' : 'right'
      show(new DOMRect(side === 'left' ? area.left : area.right - width, area.top, width, area.height), 'Dock ' + side)
      return { side }
    }
    const hit = (root.getRootNode() as ShadowRoot).elementsFromPoint(x, y)
      .map(item => item.closest('.panel')).find(frame => frame && frame !== source.frame)
    for (const group of groups) {
      if (group.frame !== hit || group === source) continue
      const rect = group.frame.getBoundingClientRect()
      const edge = group.frame.classList.contains('floating') ? 0 : 14
      const position = y < rect.top + edge ? 'before' : y > rect.bottom - edge ? 'after' : 'tab'
      show(position === 'tab' ? rect : new DOMRect(rect.left, position === 'before' ? rect.top : rect.bottom - 28,
        rect.width, 28), position === 'tab' ? 'Group as tabs' : 'Insert here')
      return { group, position }
    }
    const fx = Math.max(0, Math.min(area.width - width, x - area.left - 58))
    const fy = Math.max(0, Math.min(area.height - 48, y - area.top - 14))
    show(new DOMRect(area.left + fx, area.top + fy, width, Math.min(180, area.height - fy)), 'Float panel')
    return { x: fx, y: fy }
  }

  function cancel() {
    moving = undefined
    preview.hidden = true
  }
  root.addEventListener('pointermove', event => {
    if (!moving || event.pointerId !== moving.pointer) return
    if (!moving.target && Math.hypot(event.clientX - moving.x, event.clientY - moving.y) < 6) return
    moving.target = drop(event.clientX, event.clientY, moving.group)
  })
  root.addEventListener('pointerup', event => {
    if (!moving || event.pointerId !== moving.pointer) return
    const { group, panel, target } = moving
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

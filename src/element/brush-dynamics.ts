import type { BrushPreset, SketchletCanvas } from '../contract.js'
import { curveFor, setDetail } from './brush-fields.js'
import { responseCurve } from './pressure-curve.js'
import { enhanceSliders } from './sliders.js'

type Target = 'size' | 'opacity'
const titles = { size: 'Brush Size', opacity: 'Opacity' }
const inputs = ['Pen pressure', 'Tilt', 'Velocity', 'Random'] as const
const paths = [
  'M8 1v9m-3-3 3 3 3-3M2 10q6 8 12 0',
  'M2 13 8 3l6 10Z',
  'M2 13 8 3m-3 6h7M2 13h12',
  'M3 4c-5 14 8 10 5 3S4 17 14 11',
]
const icon = (index: number) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${paths[index]}"/></svg>`
const channels = {
  size: ['pressure', 'sizeTilt', 'sizeSpeed', 'sizeRandom'],
  opacity: ['opacityPressure', 'opacityTilt', 'opacitySpeed', 'opacityRandom'],
} as const
type Channel = typeof channels[Target][number]
type Setting = { enabled: boolean; minimum: number; maximum: number }

// An inactive input and a 100% minimum can produce the same stroke. Keep the
// distinction and the last limits with the preset, out of drawing documents.
const remembered = new WeakMap<BrushPreset, Partial<Record<Channel, Setting>>>()
export function copyDynamics(from: BrushPreset, to: BrushPreset) {
  const state = remembered.get(from)
  if (state) remembered.set(to, structuredClone(state))
  else remembered.delete(to)
}

function setting(brush: BrushPreset, key: Channel): Setting {
  const saved = remembered.get(brush)?.[key]
  if (saved) return saved
  const d = brush.detail
  if (key === 'pressure') return { enabled: brush.pressure, minimum: d?.minSize ?? 0, maximum: 100 }
  const strength = d?.[key] ?? 0
  const maximum = (key === 'sizeTilt' ? d?.sizeTiltMax : key === 'opacityTilt' ? d?.opacityTiltMax : undefined) ?? 100
  const enabled = strength > 0 || maximum > 100
  return { enabled, minimum: enabled ? 100 - strength : 0, maximum }
}

function write(brush: BrushPreset, key: Channel, value: Setting) {
  const state = remembered.get(brush) ?? {}
  state[key] = value
  remembered.set(brush, state)
  if (key === 'pressure') {
    brush.pressure = value.enabled
    setDetail(brush, 'minSize', value.enabled ? value.minimum : 0)
  } else {
    setDetail(brush, key, value.enabled ? 100 - value.minimum : 0)
    if (key === 'sizeTilt' || key === 'opacityTilt') {
      setDetail(brush, key === 'sizeTilt' ? 'sizeTiltMax' : 'opacityTiltMax', value.enabled ? value.maximum : 100)
    }
  }
}

export function brushDynamics(host: SketchletCanvas, current: () => BrushPreset,
  changed: () => void, commit: () => void) {
  const studio = host.shadowRoot!.querySelector<HTMLElement>('.studio')!
  const panel = document.createElement('div')
  panel.className = 'dynamics'
  panel.setAttribute('role', 'dialog')
  panel.tabIndex = -1
  panel.addEventListener('click', () => {
    if (!panel.hidden && !host.shadowRoot!.activeElement) panel.focus({ preventScroll: true })
  })
  panel.hidden = true
  studio.append(panel)
  let anchor: HTMLButtonElement | undefined
  let outside: AbortController | undefined
  let observer: ResizeObserver | undefined

  function close(refocus = false) {
    if (!anchor) return
    const old = anchor
    anchor = undefined
    outside?.abort()
    observer?.disconnect()
    old.setAttribute('aria-expanded', 'false')
    panel.hidden = true
    panel.replaceChildren()
    if (refocus && !host.disabled) old.focus({ preventScroll: true })
  }

  function position() {
    if (!anchor) return
    if (!anchor.getClientRects().length) return close()
    const base = studio.getBoundingClientRect()
    const rect = anchor.getBoundingClientRect()
    let x = rect.left - base.left - 26
    const below = rect.bottom - base.top + 2
    const above = rect.top - base.top - panel.offsetHeight - 2
    const fitsBelow = below + panel.offsetHeight <= base.height - 4
    const top = fitsBelow || above < 4 ? below : above
    if (!fitsBelow && above < 4) {
      x = rect.right - base.left + 5
      if (x + panel.offsetWidth > base.width - 4) x = rect.left - base.left - panel.offsetWidth - 5
    }
    panel.style.left = Math.max(4, Math.min(x, base.width - panel.offsetWidth - 4)) + 'px'
    panel.style.top = Math.max(4, Math.min(top, base.height - panel.offsetHeight - 4)) + 'px'
  }

  function sync() {
    for (const button of studio.querySelectorAll<HTMLButtonElement>('[data-dynamics]')) {
      const keys = channels[button.dataset.dynamics as Target]
      const active = keys.findIndex(key => setting(current(), key).enabled)
      if (button.dataset.active === String(active)) continue
      button.dataset.active = String(active)
      button.innerHTML = active < 0 ? '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2"/><path d="M2 14 14 2"/></svg>' : icon(active)
    }
  }

  function open(target: Target, button: HTMLButtonElement) {
    const brush = current()
    anchor = button
    button.setAttribute('aria-expanded', 'true')
    panel.setAttribute('aria-label', button.title)
    panel.innerHTML = `<div class="dynamics-title">${button.title}<button type="button" aria-label="Close dynamics">×</button></div>
      <div class="dynamics-heading">Input affecting ${titles[target]}</div>
      <div class="dynamics-inputs"></div><div class="dynamics-graphs"></div>`
    panel.querySelector('button')!.onclick = () => close(true)
    const rows = panel.querySelector<HTMLElement>('.dynamics-inputs')!
    const graphs = panel.querySelector<HTMLElement>('.dynamics-graphs')!
    channels[target].forEach((key, i) => {
      const value = setting(brush, key)
      const row = document.createElement('div')
      row.className = 'dynamics-row'
      row.innerHTML = `<label>${icon(i)}<input type="checkbox">${inputs[i]}</label><div></div>`
      const flag = row.querySelector('input')!
      flag.checked = value.enabled
      const limits = row.querySelector('div')!
      const curve = curveFor(key)
      const graph = document.createElement('div')
      if (curve) {
        graph.className = 'dynamics-graph'
        graph.append(responseCurve(brush, curve, changed, commit, true))
        graphs.append(graph)
      }
      const update = () => {
        write(brush, key, value)
        changed()
      }
      function limit(which: 'minimum' | 'maximum') {
        const line = document.createElement('div')
        line.className = 'brush-line'
        const min = which === 'minimum'
        line.innerHTML = `<label><span>${min ? 'Minimum' : 'Maximum'} value</span>
          <input type="range" min="${min ? 0 : 100}" max="${min ? 100 : 200}" aria-label="${inputs[i]} ${which}"><output></output></label>`
        const range = line.querySelector('input')!
        range.value = String(value[which])
        range.oninput = () => {
          value[which] = range.valueAsNumber
          // Keep an explicit zero minimum on the curve renderer. Without a
          // curve, removing the last override restores the legacy 50–150% range.
          if (key === 'pressure' && value.minimum === 0 && !brush.detail?.pressureCurve) {
            setDetail(brush, 'pressureCurve', [0, 0, 100, 100])
          }
          update()
        }
        range.onchange = commit
        limits.append(line)
      }
      limit('minimum')
      if (key === 'sizeTilt' || key === 'opacityTilt') limit('maximum')
      enhanceSliders(limits)
      const enable = () => {
        for (const field of limits.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button')) field.disabled = !flag.checked
        limits.classList.toggle('is-disabled', !flag.checked)
        graph.inert = !flag.checked
        graph.classList.toggle('is-disabled', !flag.checked)
      }
      flag.onchange = () => {
        value.enabled = flag.checked
        enable()
        update()
        commit()
      }
      enable()
      rows.append(row)
    })
    panel.hidden = false
    panel.scrollTop = 0
    position()
    panel.querySelector('input')!.focus({ preventScroll: true })
    outside = new AbortController()
    const options = { signal: outside.signal, capture: true }
    const dismiss = (event: Event) => {
      const path = event.composedPath()
      if (path.includes(panel) || path.includes(button)) return
      // Commit a typed limit before removing the input on an outside press.
      panel.querySelector<HTMLInputElement>('input[type=number]:focus')?.blur()
      close()
    }
    panel.ownerDocument.addEventListener('pointerdown', dismiss, options)
    panel.ownerDocument.addEventListener('focusin', dismiss, options)
    // Focus changes within a shadow root don't reach its owner document.
    studio.addEventListener('focusin', dismiss, options)
    panel.ownerDocument.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }, options)
    observer = new ResizeObserver(position)
    observer.observe(studio)
    observer.observe(button)
  }

  function trigger(target: Target) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'dynamics-button'
    button.title = titles[target] + ' Dynamics'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-expanded', 'false')
    button.dataset.dynamics = target
    button.onclick = () => {
      const toggle = anchor === button
      close()
      if (!toggle && !host.disabled) open(target, button)
    }
    return button
  }
  return { trigger, sync, close, isOpen: () => !!anchor }
}

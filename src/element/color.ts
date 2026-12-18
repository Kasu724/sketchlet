import type { SketchletCanvas } from '../contract.js'

function rgb(hex: string) {
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))
}

function hsv(h: number, s: number, v: number) {
  return '#' + [5, 3, 1].map(n => {
    const k = (n + h / 60) % 6
    const value = v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }).join('')
}

const clamp = (x: number) => Math.max(0, Math.min(x, 1))

export function colorPanel(host: SketchletCanvas) {
  const content = document.createElement('div')
  content.className = 'color-panel'
  content.innerHTML = `
    <div class="wheel-space">
      <div class="wheel">
        <div class="hue" role="slider" tabindex="0" aria-label="Hue" aria-valuemin="0" aria-valuemax="359"><i></i></div>
        <div class="sv" tabindex="0" role="group" aria-label="Saturation and brightness. Use arrow keys."><i></i></div>
        <button class="back" title="Swap colors (X)" aria-label="Swap colors"></button>
        <input type="color" aria-label="Custom pen color" title="Foreground color">
      </div>
    </div>
    <div class="readout">
      <div class="color-value">
        <button type="button" class="transparent-ink" title="Transparent ink (C)" aria-label="Transparent ink" aria-pressed="false"></button>
        <input type="text" maxlength="7" spellcheck="false" aria-label="Hex color">
      </div>
      <div class="rgb">
        <label>R <input type="number" min="0" max="255" step="1" aria-label="Red"></label>
        <label>G <input type="number" min="0" max="255" step="1" aria-label="Green"></label>
        <label>B <input type="number" min="0" max="255" step="1" aria-label="Blue"></label>
      </div>
    </div>`
  const hue = content.querySelector<HTMLElement>('.hue')!
  const marker = hue.querySelector('i')!
  const square = content.querySelector<HTMLElement>('.sv')!
  const pointer = square.querySelector('i')!
  const input = content.querySelector<HTMLInputElement>('input[type=color]')!
  const hex = content.querySelector<HTMLInputElement>('input[type=text]')!
  const channels = content.querySelectorAll<HTMLInputElement>('.rgb input')
  const back = content.querySelector<HTMLButtonElement>('.back')!
  const ink = content.querySelector<HTMLButtonElement>('.transparent-ink')!
  const transparent = () => ink.getAttribute('aria-pressed') === 'true'
  const useColor = () => ink.setAttribute('aria-pressed', 'false')
  const toggle = () => { ink.setAttribute('aria-pressed', String(!transparent())); sync() }
  let editing: HTMLInputElement | undefined
  let editingHex = false
  let h = 0, s = 0, v = 0, last = '', secondary = '#ffffff'

  function sync() {
    const color = host.color
    const values = rgb(color)
    const [r, g, b] = values
    if (last !== color) {
      const max = Math.max(r, g, b)
      const diff = max - Math.min(r, g, b)
      if (diff) {
        const channel = max === r ? (g - b) / diff : max === g ? 2 + (b - r) / diff : 4 + (r - g) / diff
        h = (channel * 60 + 360) % 360
      }
      s = max ? diff / max : 0
      v = max / 255
      last = color
    }
    marker.style.transform = 'rotate(' + (h - 60) + 'deg)'
    hue.setAttribute('aria-valuenow', String(Math.floor(h)))
    square.style.backgroundColor = hsv(h, 1, 1)
    square.title = 'Saturation ' + Math.round(s * 100) + '%, brightness ' + Math.round(v * 100) + '%'
    pointer.style.left = s * 100 + '%'
    pointer.style.top = (1 - v) * 100 + '%'
    input.value = color
    if (host.disabled || !hex.matches(':focus')) editingHex = false
    if (!editingHex) hex.value = color
    if (host.disabled || !editing?.matches(':focus')) editing = undefined
    channels.forEach((field, index) => {
      const value = String(values[index])
      if (field !== editing && field.value !== value) field.value = value
    })
    back.style.background = secondary
  }

  function commit() {
    if (host.disabled) return
    last = hsv(h, s, v)
    host.color = last
  }

  const wheel = content.querySelector<HTMLElement>('.wheel')!
  for (const target of [hue, square]) {
    const set = (event: PointerEvent) => {
      const rect = (target === hue ? wheel : target).getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      if (target === hue) h = (Math.atan2(y - .5, x - .5) * 180 / Math.PI + 510) % 360
      else { s = clamp(x); v = 1 - clamp(y) }
      commit()
    }
    target.onpointerdown = event => {
      if (host.disabled || !event.isPrimary || event.button) return
      target.setPointerCapture(event.pointerId)
      set(event)
    }
    target.onpointermove = event => { if (target.hasPointerCapture(event.pointerId)) set(event) }
    target.onkeydown = event => {
      if (!event.key.startsWith('Arrow') || host.disabled) return
      event.preventDefault()
      const delta = (event.shiftKey ? 10 : 1) * (['ArrowUp', 'ArrowRight'].includes(event.key) ? 1 : -1)
      if (target === hue) h = (h + delta + 360) % 360
      else if (['ArrowUp', 'ArrowDown'].includes(event.key)) v = clamp(v + delta / 100)
      else s = clamp(s + delta / 100)
      commit()
    }
  }
  const swap = () => {
    const temp = secondary
    secondary = host.color
    host.color = temp
  }
  input.oninput = () => { host.color = input.value }
  back.onclick = swap
  hex.oninput = () => { editingHex = true }
  hex.onblur = () => {
    if (!editingHex) return
    editingHex = false
    const value = hex.value.replace(/^#/, '')
    if (!host.disabled && /^[a-f0-9]{6}$/i.test(value)) host.color = '#' + value
    else hex.value = host.color
  }
  hex.onkeydown = event => {
    if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
    event.preventDefault()
    if (event.key === 'Escape') {
      editingHex = false
      hex.value = host.color
    }
    hex.blur()
  }
  channels.forEach((field, index) => {
    field.onfocus = () => field.select()
    // Keep the first click from placing the caret inside the selected number.
    field.onpointerdown = event => {
      if (event.button || !event.isPrimary || field.matches(':focus')) return
      event.preventDefault()
      field.focus()
    }
    field.oninput = () => { editing = field }
    field.onblur = () => {
      if (editing !== field) return
      editing = undefined
      const value = field.valueAsNumber
      const values = rgb(host.color)
      if (host.disabled || !Number.isFinite(value)) {
        field.value = String(values[index])
        return
      }
      values[index] = Math.min(255, Math.max(0, Math.round(value)))
      host.color = '#' + values.map(channel => channel.toString(16).padStart(2, '0')).join('')
    }
    field.onkeydown = event => {
      if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
      event.preventDefault()
      if (event.key === 'Escape') {
        editing = undefined
        field.value = String(rgb(host.color)[index])
      }
      field.blur()
    }
  })
  host.addEventListener('pointerdown', event => {
    // Begin the next drawing or wheel gesture with the color from the pending field.
    if (editingHex && !event.composedPath().includes(hex)) hex.blur()
    else if (editing && !event.composedPath().includes(editing.parentElement!)) editing.blur()
  }, { capture: true })
  return { label: 'Color', content, sync, swap, ink, transparent, toggle, useColor }
}

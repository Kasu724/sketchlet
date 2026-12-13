import type { Drawing } from '../core/drawing.js'
import { palette, sizes, type SketchletCanvas, type Tool } from '../contract.js'
import { styles } from './styles.js'

const icons = {
  pen: '<path d="m11.5 4.5 4 4M4 16l4.4-1 7.8-7.8a1.4 1.4 0 0 0 0-2l-1.4-1.4a1.4 1.4 0 0 0-2 0L5 11.6 4 16Z"/>',
  eraser: '<path d="m8 8 6 6m-5.5 2.5L4 12a1.4 1.4 0 0 1 0-2l6-6a1.4 1.4 0 0 1 2 0l4 4a1.4 1.4 0 0 1 0 2l-6.5 6.5H8.5Zm1 0H17"/>',
  undo: '<path d="m7 4-4 4 4 4M3 8h9a4.5 4.5 0 0 1 0 9h-2"/>',
  clear: '<path d="M4 6h12M8 6V3.5h4V6m2.5 0-.8 10.5H6.3L5.5 6M8.5 9v4m3-4v4"/>',
  check: '<path d="m5 10 3.2 3.2L15 6.5"/>',
  lock: '<rect x="5" y="9" width="10" height="8" rx="1.5"/><path d="M7 9V6a3 3 0 0 1 6 0v3"/>',
} as const

function icon(name: keyof typeof icons) {
  return `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}

export function createView(root: ShadowRoot, host: SketchletCanvas, existing?: HTMLCanvasElement) {
  // The template contains only fixed interface text and package constants.
  root.innerHTML = `
    <style>${styles}</style>
    <div class="pad">
      <div class="toolbar" role="group" aria-label="Drawing controls">
        <div class="tools" role="group" aria-label="Tool">
          <button type="button" data-tool="pen">${icon('pen')}Pen</button>
          <button type="button" data-tool="eraser">${icon('eraser')}Eraser</button>
        </div>
        <div class="size" role="group" aria-label="Brush size">
          <span aria-hidden="true">Size</span>
          <input type="range" step="1">
          <input type="number" step="1">
          <span class="preview" aria-hidden="true"><span></span></span>
        </div>
        <div class="colors" role="group" aria-label="Pen color">
          ${Object.entries(palette).map(([name, color]) => `
            <button type="button" class="swatch" aria-label="${name}" title="${name}" data-color="${color}">
              <span style="--ink:${color}">${icon('check')}</span>
            </button>`).join('')}
          <input type="color" aria-label="Custom pen color" title="Custom pen color">
        </div>
        <div class="actions">
          <button type="button" data-action="undo" title="Undo" aria-label="Undo">${icon('undo')}Undo</button>
          <button type="button" data-action="clear" title="Clear" aria-label="Clear">${icon('clear')}Clear</button>
        </div>
      </div>
      <div class="paper">
        <canvas tabindex="0" width="4" height="3" aria-describedby="hint"></canvas>
        <p class="hint" id="hint">Draw here with your pen, mouse, or finger.</p>
        <p class="locked" id="limit" hidden>History full. Undo to continue.</p>
        <p class="locked" id="locked" hidden>${icon('lock')}Drawing locked</p>
      </div>
    </div>`
  const pad = root.querySelector<HTMLDivElement>('.pad')!
  const placeholder = root.querySelector('canvas')!
  if (existing) placeholder.replaceWith(existing)
  const canvas = existing ?? placeholder
  const toolButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-tool]')]
  const swatches = [...root.querySelectorAll<HTMLButtonElement>('[data-color]')]
  const range = root.querySelector<HTMLInputElement>('input[type="range"]')!
  const number = root.querySelector<HTMLInputElement>('input[type="number"]')!
  const color = root.querySelector<HTMLInputElement>('input[type="color"]')!
  const preview = root.querySelector<HTMLElement>('.preview')!
  const undo = root.querySelector<HTMLButtonElement>('[data-action="undo"]')!
  const clear = root.querySelector<HTMLButtonElement>('[data-action="clear"]')!
  const hint = root.querySelector<HTMLElement>('#hint')!
  const limit = root.querySelector<HTMLElement>('#limit')!
  const locked = root.querySelector<HTMLElement>('#locked')!
  const settings = [...toolButtons, ...swatches, range, number, color]

  for (const button of toolButtons) {
    button.addEventListener('click', () => { host.tool = button.dataset.tool as Tool })
  }
  for (const swatch of swatches) {
    swatch.addEventListener('click', () => { host.color = swatch.dataset.color! })
  }
  function updateColor() {
    if (!host.disabled) host.color = color.value
  }

  color.addEventListener('input', updateColor)
  color.addEventListener('change', updateColor)

  function setSize(value: number) {
    if (host.tool === 'pen') host.penSize = value
    else host.eraserSize = value
  }

  range.addEventListener('input', () => setSize(range.valueAsNumber))
  number.addEventListener('input', () => {
    const { min, max } = sizes[host.tool]
    const value = number.valueAsNumber
    if (Number.isInteger(value) && value >= min && value <= max) setSize(value)
  })

  function commitNumber() {
    const { min, max } = sizes[host.tool]
    const draft = number.valueAsNumber
    if (Number.isFinite(draft)) setSize(Math.min(max, Math.max(min, Math.round(draft))))
    number.value = String(host.tool === 'pen' ? host.penSize : host.eraserSize)
  }

  number.addEventListener('change', commitNumber)
  number.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      commitNumber()
    }
  })

  for (const [button, apply] of [[undo, () => host.undo()], [clear, () => host.clear()]] as const) {
    button.addEventListener('click', () => {
      const hadFocus = root.activeElement === button
      apply()
      if (hadFocus && button.disabled && !host.disabled) canvas.focus({ preventScroll: true })
    })
  }

  pad.addEventListener('keydown', (event) => {
    const active = root.activeElement
    if (host.disabled || !active || event.target !== active || [range, number, color].some(input => input === active)) return
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
      !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
    if (host.undo()) {
      event.preventDefault()
      if (active === undo && undo.disabled) canvas.focus({ preventScroll: true })
    }
  })

  let syncedTool: Tool | undefined
  let syncedSize: number | undefined
  return {
    canvas,
    sync({ empty, canUndo, canClear, full }: Drawing) {
      const { disabled, tool } = host
      const size = tool === 'pen' ? host.penSize : host.eraserSize
      const { min, max } = sizes[tool]
      const toolName = tool === 'pen' ? 'Pen' : 'Eraser'
      for (const button of toolButtons) button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
      for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch.dataset.color === host.color))
      for (const input of [range, number]) {
        input.min = String(min)
        input.max = String(max)
      }
      range.setAttribute('aria-label', toolName + ' size')
      number.setAttribute('aria-label', toolName + ' size value')
      range.value = String(size)
      if (disabled || tool !== syncedTool || (size !== syncedSize && number.valueAsNumber !== size)) {
        number.value = String(size)
      }
      syncedTool = tool
      syncedSize = size
      preview.dataset.tool = tool
      preview.style.setProperty('--diameter', Math.min(28, 2.5 * Math.sqrt(size)) + 'px')
      preview.style.setProperty('--ink', host.color)
      color.value = host.color
      color.classList.toggle('is-custom', !swatches.some(swatch => swatch.dataset.color === host.color))
      for (const control of settings) control.disabled = disabled
      undo.disabled = disabled || !canUndo
      clear.disabled = disabled || !canClear
      canvas.setAttribute('aria-label', host.label)
      canvas.setAttribute('aria-disabled', String(disabled || full))
      canvas.setAttribute('aria-describedby', disabled ? 'locked' : full ? 'limit' : 'hint')
      canvas.tabIndex = disabled ? -1 : 0
      limit.hidden = disabled || !full
      hint.hidden = disabled || full || !empty
      locked.hidden = !disabled
    },
  }
}

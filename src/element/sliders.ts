export const sliderStyles = `
.properties > .range-setting, .size-control.range-setting {
  display:grid; grid-template-columns:minmax(0,1fr) auto; column-gap:12px; align-items:center;
  min-height:33px; padding:1px 0; border-bottom:1px solid #ffffff20;
}
.size-control.range-setting { padding-inline:9px }
.range-setting label { display:grid; min-width:0; grid-template-rows:auto 24px; align-items:center }
.range-setting label > span { line-height:1.2 }
.range-setting input[type=range] {
  appearance:none; -webkit-appearance:none; width:100%; height:24px;
  background:none; border:0; border-radius:2px;
  --track:linear-gradient(to right, #7888a0 0 var(--slider-fill), #383a40 var(--slider-fill) 100%);
}
.range-setting input[type=range]::-webkit-slider-runnable-track {
  height:8px; border:1px solid #9298a3; border-radius:1px; background:var(--track);
}
.range-setting input[type=range]::-moz-range-track {
  height:6px; border:1px solid #9298a3; border-radius:1px; background:var(--track);
}
.range-setting input[type=range]::-webkit-slider-thumb {
  appearance:none; -webkit-appearance:none; width:3px; height:6px; border:0; background:#d4e2f7;
}
.range-setting input[type=range]::-moz-range-thumb {
  width:3px; height:6px; border:0; border-radius:0; background:#d4e2f7;
}
.range-setting input[type=range]:disabled { opacity:.55; cursor:default }
.slider-value { display:flex; align-items:center; gap:2px; position:relative }
.slider-value input[type=number] {
  appearance:textfield; -moz-appearance:textfield; width:54px; height:27px; background:none;
  border-color:transparent; padding:2px 4px; text-align:right;
}
.slider-value input[type=number]:enabled:is(:hover,:focus) {
  background:#303237; border-color:#9298a3;
}
.slider-value input[type=number]:disabled { opacity:.55 }
.size-control .slider-value input[type=number] { width:64px }
.slider-value input[type=number]::-webkit-inner-spin-button,
.slider-value input[type=number]::-webkit-outer-spin-button { -webkit-appearance:none; margin:0 }
.slider-unit { color:#bec4cc; font-size:11px }
.slider-steps { display:grid; grid-template-rows:repeat(2,14px) }
.slider-steps button {
  display:grid; grid-template-rows:10px; place-items:center; align-content:end;
  width:20px; min-height:0; padding:0; border:0; background:transparent; color:#c5cbd5;
}
.slider-steps button:last-child { align-content:start }
/* Center each highlight and chevron in the same cell, keeping the entire button clickable. */
.slider-steps button::before, .slider-steps button::after { content:""; grid-area:1 / 1 }
.slider-steps button::before { width:14px; height:10px; border-radius:2px }
.slider-steps button:hover { background:transparent; color:white }
.slider-steps button:hover::before { background:#ffffff20 }
.slider-steps button::after {
  width:5px; height:5px; border:solid currentColor; border-width:1px 1px 0 0;
  transform:translateY(1.5px) rotate(-45deg);
}
.slider-steps button:last-child::after { transform:translateY(-1.5px) rotate(135deg) }
@media (pointer:coarse) {
  .range-setting label { grid-template-rows:auto 27px }
  .range-setting input[type=range] { height:28px }
  .slider-steps { grid-template-rows:repeat(2,20px) }
  .slider-steps button { width:26px }
}
@media (forced-colors:active) {
  .range-setting input[type=range] { appearance:auto; -webkit-appearance:auto }
}
`

const readouts = new WeakMap<HTMLInputElement, { number: HTMLInputElement; steps: HTMLButtonElement[]; unit: string; size: boolean }>()

export function syncSlider(range: HTMLInputElement) {
  const { min, max, valueAsNumber } = range
  const low = Number(min)
  const high = Number(max || 100)
  range.style.setProperty('--slider-fill', `${high > low ? 100 * (valueAsNumber - low) / (high - low) : 0}%`)
  const readout = readouts.get(range)
  if (!readout) return
  const { number, steps, unit, size } = readout
  number.disabled = range.disabled
  for (const button of steps) button.disabled = range.disabled
  if (!size) number.value = range.value
  if (unit) range.setAttribute('aria-valuetext', number.value + unit)
}

export function enhanceSliders(container: HTMLElement): void {
  for (const label of container.querySelectorAll<HTMLLabelElement>('.properties > label, .brush-line > label')) {
    const range = label.querySelector<HTMLInputElement>('input[type=range]')
    const output = label.querySelector('output')
    const name = range?.getAttribute('aria-label') || label.querySelector('span')?.textContent?.trim()
    if (!range || !output || !name || readouts.has(range)) continue
    const document = label.ownerDocument
    const row = document.createElement('div')
    row.className = 'range-setting'
    label.replaceWith(row)
    row.append(label)
    output.hidden = true
    const number = document.createElement('input')
    number.type = 'number'
    number.min = range.min || '0'
    number.max = range.max || '100'
    number.step = range.step || '1'
    number.setAttribute('aria-label', name + ' value')
    number.onchange = () => {
      if (Number.isFinite(number.valueAsNumber)) range.value = number.value
      range.dispatchEvent(new Event('input', { bubbles: true }))
      range.dispatchEvent(new Event('change', { bubbles: true }))
    }
    addReadout(row, range, number, name, output.dataset.unit ?? output.textContent.replace(/^[+\-\d.\s]+/, ''))
  }
  for (const row of container.querySelectorAll<HTMLElement>('.size-control')) {
    const range = row.querySelector<HTMLInputElement>('input[type=range]')
    const number = row.querySelector<HTMLInputElement>('input[type=number]')
    if (!range || !number || readouts.has(range)) continue
    const label = row.ownerDocument.createElement('label')
    const title = row.ownerDocument.createElement('span')
    title.textContent = 'Size'
    label.append(title, range)
    row.classList.add('range-setting')
    const dynamics = row.querySelector('.dynamics-button')
    row.replaceChildren(label)
    addReadout(row, range, number, 'Brush size', 'px', true)
    if (dynamics) row.append(dynamics)
  }
}

function addReadout(row: HTMLElement, range: HTMLInputElement, number: HTMLInputElement, name: string, unit: string, size = false) {
  const document = row.ownerDocument
  const value = document.createElement('span')
  const suffix = document.createElement('span')
  const steps = document.createElement('span')
  value.className = 'slider-value'
  suffix.className = 'slider-unit'
  suffix.setAttribute('aria-hidden', 'true')
  suffix.textContent = unit
  steps.className = 'slider-steps'
  value.append(number, suffix, steps)
  row.append(value)
  const stepBy = (direction: number) => {
    if (direction > 0) number.stepUp()
    else number.stepDown()
    number.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const buttons = []
  for (const [direction, action] of [[1, 'Increase'], [-1, 'Decrease']] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.setAttribute('aria-label', action + ' ' + name.toLowerCase())
    button.onclick = () => stepBy(direction)
    steps.append(button)
    buttons.push(button)
  }
  number.addEventListener('keydown', event => {
    if (event.key === 'Enter') number.blur()
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    stepBy(event.key === 'ArrowUp' ? 1 : -1)
  })
  range.addEventListener('input', () => syncSlider(range))
  readouts.set(range, { number, steps: buttons, unit, size })
  syncSlider(range)
}

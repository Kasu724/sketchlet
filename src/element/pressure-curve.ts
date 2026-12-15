import { detailDefaults, type BrushPreset } from '../contract.js'
import { setDetail, type ResponseCurve } from './brush-fields.js'

const soft = [0, 50, 73, 90, 100]
const firm = [0, 8, 26, 58, 100]

export function responseCurve(brush: BrushPreset, { key, title, strength }: ResponseCurve,
  update: () => void, commit: () => void) {
  const block = document.createElement('details')
  block.className = 'curve'
  block.open = key === 'pressureCurve'
  const tilt = key.endsWith('TiltCurve')
  const baseline = detailDefaults[key]
  const values = () => brush.detail?.[key] ?? baseline
  const vertex = (value: number, index: number) => `${index * 25},${100 - value}`
  const inputName = (index: number) => {
    if (!tilt) return `${index * 25}% pressure`
    if (index === 0) return 'upright tilt (0°)'
    if (index === 4) return 'horizontal tilt (90°)'
    return `${index * 22.5}° tilt`
  }
  block.innerHTML = `<summary>${title}</summary>
    <div class="curve-layout" role="group" aria-label="${title}" dir="ltr">
      <div class="curve-output" aria-hidden="true"><span>100%</span><span>0%</span></div>
      <div class="chart">
        <div class="curve-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline class="curve-baseline" points="${baseline.map(vertex).join(' ')}"/>
            <polyline class="curve-line"/>
          </svg>
          ${baseline.map((_, i) => `<div class="curve-point" tabindex="0" role="slider"
            aria-label="Output at ${inputName(i)}" aria-valuemin="0" aria-valuemax="100"
            aria-orientation="vertical" style="left:${i * 25}%"></div>`).join('')}
        </div>
      </div>
      <div class="curve-axis" aria-hidden="true">
        ${tilt ? '<span>Upright (0°)</span><span>Horizontal (90°)</span>' : '<span>0% pressure</span><span>100% pressure</span>'}
      </div>
      <div class="curve-actions">
        <button type="button">Linear</button>
        ${tilt ? '' : '<button type="button">Soft</button><button type="button">Firm</button>'}
      </div>
    </div>`
  const chart = block.querySelector<HTMLElement>('.chart')!
  const plot = chart.querySelector<HTMLElement>('.curve-plot')!
  const line = plot.querySelector('.curve-line')!
  const points = [...plot.querySelectorAll<HTMLElement>('.curve-point')]
  const render = () => {
    const curve = values()
    line.setAttribute('points', curve.map(vertex).join(' '))
    points.forEach((point, i) => {
      point.style.top = `${100 - curve[i]}%`
      point.setAttribute('aria-valuenow', String(curve[i]))
      point.setAttribute('aria-valuetext', curve[i] + '% output')
    })
  }
  function apply(curve: number[]) {
    if (strength === 'pressure') brush.pressure = true
    else {
      const expandsWithTilt = strength === 'sizeTilt' && (brush.detail?.sizeTiltMax ?? 100) > 100
      if (!brush.detail?.[strength] && !expandsWithTilt) setDetail(brush, strength, 100)
    }
    setDetail(brush, key, [...curve])
    render()
    update()
  }
  function adjust(index: number, value: number) {
    const next = [...values()]
    next[index] = Math.max(0, Math.min(100, Math.round(value)))
    apply(next)
  }
  points.forEach((point, index) => {
    point.onkeydown = event => {
      const value = values()[index]
      const step = event.shiftKey ? 10 : 1
      const next = {
        ArrowUp: value + step, ArrowDown: value - step, ArrowLeft: value - step, ArrowRight: value + step,
        Home: 0, End: 100,
      } as Record<string, number>
      if (!Object.hasOwn(next, event.key) || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      adjust(index, next[event.key])
      commit()
    }
  })
  let selected = 0
  const plotValue = (event: PointerEvent, rect: DOMRect) => (rect.bottom - event.clientY) / rect.height * 100
  chart.onpointerdown = event => {
    if (!event.isPrimary || event.button) return
    event.preventDefault()
    const rect = plot.getBoundingClientRect()
    selected = Math.max(0, Math.min(4, Math.round(4 * (event.clientX - rect.left) / rect.width)))
    chart.setPointerCapture(event.pointerId)
    points[selected].focus({ preventScroll: true })
    adjust(selected, plotValue(event, rect))
  }
  chart.onpointermove = event => {
    if (!chart.hasPointerCapture(event.pointerId)) return
    adjust(selected, plotValue(event, plot.getBoundingClientRect()))
  }
  chart.onlostpointercapture = commit
  const presets = [baseline, soft, firm]
  block.querySelectorAll('button').forEach((button, i) => { button.onclick = () => { apply(presets[i]); commit() } })
  render()
  return block
}

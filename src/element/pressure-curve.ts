import { detailDefaults, type BrushPreset } from '../contract.js'
import { setDetail } from './brush-fields.js'

export function pressureCurve(brush: BrushPreset, update: () => void) {
  const block = document.createElement('div')
  block.className = 'curve'
  const values = () => brush.detail?.pressureCurve ?? detailDefaults.pressureCurve
  block.innerHTML = `<svg class="chart" viewBox="0 0 200 100" preserveAspectRatio="none" aria-label="Pen pressure curve">
    <path d="M0 100L200 0" stroke="#ffffff45" stroke-dasharray="3 3"/>
    <polyline/>
    ${values().map((_, i) => `<circle tabindex="0" role="slider" aria-label="Output at ${i * 25}% pressure"
      aria-valuemin="0" aria-valuemax="100" aria-orientation="vertical" cx="${i * 50}" r="3.6"/>`).join('')}
    </svg><div class="curve-actions"><button>Linear</button><button>Soft</button><button>Firm</button></div>`
  const chart = block.querySelector('svg')!
  const points = [...chart.querySelectorAll('circle')]
  const render = () => {
    chart.querySelector('polyline')!.setAttribute('points', values().map((v,i) => i * 50 + ',' + (100-v)).join(' '))
    points.forEach((p,i) => {
      p.setAttribute('cy', String(100 - values()[i]))
      p.setAttribute('aria-valuenow', String(values()[i]))
    })
  }
  function apply(curve: number[]) {
    brush.pressure = true
    setDetail(brush, 'pressureCurve', [...curve])
    render()
    update()
  }
  function adjust(i: number, value: number) {
    const next = [...values()]
    next[i] = Math.max(0, Math.min(100, Math.round(value)))
    apply(next)
  }
  points.forEach((p,i) => {
    p.onkeydown = event => {
      const step = event.shiftKey ? 10 : 1
      const delta = ({ ArrowUp: step, ArrowDown: -step, ArrowLeft: -step, ArrowRight: step } as Record<string, number>)[event.key]
      if (!delta) return
      event.preventDefault()
      adjust(i, values()[i] + delta)
    }
  })
  let selected = 0
  chart.onpointerdown = event => {
    if (!event.isPrimary || event.button) return
    event.preventDefault()
    const rect = chart.getBoundingClientRect()
    selected = Math.max(0, Math.min(4, Math.round(4 * (event.clientX - rect.left) / rect.width)))
    chart.setPointerCapture(event.pointerId)
    adjust(selected, (rect.bottom - event.clientY) / rect.height * 100)
  }
  chart.onpointermove = event => {
    if (!chart.hasPointerCapture(event.pointerId)) return
    const rect = chart.getBoundingClientRect()
    adjust(selected, (rect.bottom - event.clientY) / rect.height * 100)
  }
  const curves = [detailDefaults.pressureCurve, [0,50,73,90,100], [0,8,26,58,100]]
  block.querySelectorAll('button').forEach((button, i) => { button.onclick = () => apply(curves[i]) })
  render()
  return block
}

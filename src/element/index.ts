import { palette, sizes, type ChangeDetail, type ExportOptions, type SketchletCanvas, type Tool } from '../contract.js'
import { Drawing } from '../core/drawing.js'
import { hexColor } from '../core/model.js'
import { Input } from '../core/input.js'
import { alignGrips } from './pane-bar.js'
import { Navigation } from './navigation.js'
import { studio } from './studio.js'
import { createView } from './view.js'

function validateSize(tool: Tool, size: number, enhanced: boolean) {
  if (enhanced) {
    if (!Number.isFinite(size) || size < .7 || size > 2000) throw new RangeError('Expected 0.7–2000 px')
    return size
  }
  const { min, max } = sizes[tool]
  if (!Number.isInteger(size) || size < min || size > max) {
    throw new RangeError(`${tool} size must be an integer from ${min} to ${max}`)
  }
  return size
}

export function createElementClass(): CustomElementConstructor {
  return class SketchletElement extends HTMLElement implements SketchletCanvas {
    static observedAttributes = ['disabled', 'label', 'workspace']

    #historyRevision = 0
    #tool: Tool = 'pen'
    #color: string = palette.Ink
    #penSize: number = sizes.pen.initial
    #eraserSize: number = sizes.eraser.initial
    #view = createView(this.attachShadow({ mode: 'open' }), this)
    #drawing = new Drawing(this.#view.canvas)
    #navigation = new Navigation(this.#view.canvas, this, () => this.#input.finish(), () => this.#input.refresh())
    #studio?: ReturnType<typeof studio>
    #input = new Input(this.#view.canvas, this.#drawing, () => {
      if (this.disabled || this.#navigation.auxiliary) return null
      return {
        tool: this.tool,
        color: this.color,
        brush: this.#studio?.brush(),
        size: this.tool === 'pen' ? this.penSize : this.eraserSize,
      }
    }, () => this.#changed('stroke'), () => this.#sync(), () => this.#navigation.bounds(),
    () => this.#studio?.stabilization() ?? 0, ratio => {
      if (this.#studio) alignGrips(this.shadowRoot!, ratio)
    })

    connectedCallback() {
      this.#sync()
      this.#input.connect()
    }

    disconnectedCallback() {
      this.#navigation.cancel()
      this.#studio?.cancel()
      this.#input.disconnect()
    }

    attributeChangedCallback() {
      if (this.disabled) {
        this.#navigation.cancel()
        this.#input.finish()
      }
      this.#sync()
    }

    #sync() {
      const enhanced = this.getAttribute('workspace') === 'studio'
      if (enhanced !== !!this.#studio) {
        this.#input.finish()
        this.#studio?.cancel()
        this.#navigation.cancel()
        this.#navigation.auxiliary = undefined
        const canvas = this.#view.canvas
        if (enhanced) {
          this.#studio = studio(this.shadowRoot!, this, canvas, this.#navigation, (...args) => {
            if (this.disabled || !this.#drawing.figure(...args)) return false
            this.#changed('stroke')
            return true
          }, {
            pixels: () => this.#drawing.pixels(),
            apply: (...args) => {
              if (this.disabled || !this.#drawing.area(...args)) return false
              this.#changed('stroke')
              return true
            },
          })
        } else {
          this.#studio = undefined
          this.#navigation.update = this.#navigation.swap = () => {}
          this.#penSize = Math.max(1, Math.min(48, Math.round(this.#penSize)))
          this.#eraserSize = Math.max(4, Math.min(120, Math.round(this.#eraserSize)))
          this.#view = createView(this.shadowRoot!, this, canvas)
        }
        this.#navigation.act('reset')
      }
      this.#navigation.cursor()
      ;(this.#studio ?? this.#view).sync(this.#drawing)
    }

    #changed(reason: ChangeDetail['reason']) {
      if (reason !== 'stroke') this.#historyRevision++
      this.#sync()
      this.dispatchEvent(new CustomEvent<ChangeDetail>('sketchlet-change', {
        bubbles: true,
        composed: true,
        detail: { version: this.#drawing.version, reason, empty: this.#drawing.empty },
      }))
    }

    get label() { return this.getAttribute('label')?.trim() || 'Drawing canvas' }
    set label(value: string) { this.setAttribute('label', value) }
    get disabled() { return this.hasAttribute('disabled') }
    set disabled(value: boolean) { this.toggleAttribute('disabled', Boolean(value)) }
    setDisabled(value: boolean) { this.disabled = value }

    get tool() { return this.#tool }
    set tool(value: Tool) {
      if (value !== 'pen' && value !== 'eraser') throw new TypeError('Invalid tool')
      this.#navigation.auxiliary = undefined
      this.#tool = value
      this.#sync()
    }

    get color() { return this.#color }
    set color(value: string) {
      const color = hexColor(value)
      if (!color) throw new TypeError('Expected #RRGGBB')
      this.#color = color
      this.#sync()
    }

    get penSize() { return this.#penSize }
    set penSize(value: number) {
      this.#penSize = validateSize('pen', value, this.getAttribute('workspace') === 'studio')
      this.#sync()
    }

    get eraserSize() { return this.#eraserSize }
    set eraserSize(value: number) {
      this.#eraserSize = validateSize('eraser', value, this.getAttribute('workspace') === 'studio')
      this.#sync()
    }

    getDocument() { return this.#drawing.getDocument() }

    loadDocument(value: unknown) {
      this.#drawing.loadDocument(value)
      this.#studio?.cancel()
      this.#input.discard()
      this.#changed('load')
    }

    #edit(action: 'undo' | 'clear') {
      // Finishing can synchronously notify a host that replaces or edits history.
      this.#studio?.cancel()
      const revision = this.#historyRevision
      this.#input.finish()
      if (revision !== this.#historyRevision || !this.#drawing[action]()) return false
      this.#changed(action)
      return true
    }

    undo() { return this.#edit('undo') }
    clear() { return this.#edit('clear') }

    exportPng(options?: ExportOptions) { return this.#drawing.exportPng(options) }
  }
}

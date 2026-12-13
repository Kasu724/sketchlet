import { palette, sizes, type ChangeDetail, type ExportOptions, type SketchletCanvas, type Tool } from '../contract.js'
import { Drawing } from '../core/drawing.js'
import { hexColor } from '../core/model.js'
import { Input } from '../core/input.js'
import { createView } from './view.js'

function validateSize(tool: Tool, size: number) {
  const { min, max } = sizes[tool]
  if (!Number.isInteger(size) || size < min || size > max) {
    throw new RangeError(`${tool} size must be an integer from ${min} to ${max}`)
  }
  return size
}

export function createElementClass(): CustomElementConstructor {
  return class SketchletElement extends HTMLElement implements SketchletCanvas {
    static observedAttributes = ['disabled', 'label']

    #tool: Tool = 'pen'
    #color: string = palette.Ink
    #penSize: number = sizes.pen.initial
    #eraserSize: number = sizes.eraser.initial
    #view = createView(this.attachShadow({ mode: 'open' }), this)
    #drawing = new Drawing(this.#view.canvas)
    #input = new Input(this.#view.canvas, this.#drawing, () => {
      if (this.disabled) return null
      return {
        tool: this.tool,
        color: this.color,
        size: this.tool === 'pen' ? this.penSize : this.eraserSize,
      }
    }, () => this.#changed('stroke'), () => this.#sync())

    connectedCallback() {
      this.#sync()
      this.#input.connect()
    }

    disconnectedCallback() {
      this.#input.disconnect()
    }

    attributeChangedCallback() {
      if (this.disabled) this.#input.finish()
      this.#sync()
    }

    #sync() {
      this.#view.sync(this.#drawing.empty, this.#drawing.canUndo)
    }

    #changed(reason: ChangeDetail['reason']) {
      this.#sync()
      this.dispatchEvent(new CustomEvent<ChangeDetail>('sketchlet-change', {
        bubbles: true,
        composed: true,
        detail: { version: 1, reason, empty: this.#drawing.empty },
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
      this.#penSize = validateSize('pen', value)
      this.#sync()
    }

    get eraserSize() { return this.#eraserSize }
    set eraserSize(value: number) {
      this.#eraserSize = validateSize('eraser', value)
      this.#sync()
    }

    getDocument() { return this.#drawing.getDocument() }

    loadDocument(value: unknown) {
      this.#drawing.loadDocument(value)
      this.#input.discard()
      this.#changed('load')
    }

    undo() {
      this.#input.finish()
      if (!this.#drawing.undo()) return false
      this.#changed('undo')
      return true
    }

    clear() {
      this.#input.finish()
      if (!this.#drawing.clear()) return false
      this.#changed('clear')
      return true
    }

    exportPng(options?: ExportOptions) { return this.#drawing.exportPng(options) }
  }
}

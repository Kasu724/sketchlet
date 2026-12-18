import { defaultColor, sizes, surface, type ChangeDetail, type ExportOptions, type SketchletCanvas, type Tool } from '../contract.js'
import { Drawing } from '../core/drawing.js'
import { hexColor } from '../core/model.js'
import { Input } from '../core/input.js'
import { alignGrips } from './pane-bar.js'
import { Navigation } from './navigation.js'
import { studio } from './studio.js'

function validateSize(size: number) {
  if (!Number.isFinite(size) || size < .7 || size > 2000) throw new RangeError('Expected 0.7–2000 px')
  return size
}

export function createElementClass(): CustomElementConstructor {
  return class SketchletElement extends HTMLElement implements SketchletCanvas {
    static observedAttributes = ['disabled', 'label']
    inputGuard?: () => boolean

    #historyRevision = 0
    #tool: Tool = 'pen'
    #color: string = defaultColor
    #penSize: number = sizes.pen.initial
    #eraserSize: number = sizes.eraser.initial
    #canvas = this.ownerDocument.createElement('canvas')
    #drawing = new Drawing(this.#canvas, true)
    #navigation = new Navigation(this.#canvas, this, () => this.#input.finish(), () => this.#input.refresh())
    #input = new Input(this.#canvas, this.#drawing, () => {
      if (this.disabled || this.#navigation.auxiliary) return null
      const brush = this.#studio.brush()
      const diameter = this.tool === 'pen' ? this.penSize : this.eraserSize
      const scale = brush.detail?.screenSize ? this.#navigation.bounds().width / 1200 : 1
      return {
        tool: this.#studio.transparent() ? 'eraser' : this.tool,
        color: this.color,
        brush,
        size: Math.max(.7, Math.min(2000, diameter / (scale || 1))),
      }
    }, () => this.#changed('stroke'), () => this.#sync(), () => this.#navigation.bounds(),
    () => this.#studio.stabilization(), ratio => alignGrips(this.shadowRoot!, ratio), () => this.#allowInput())
    #studio = studio(this.attachShadow({ mode: 'open' }), this, this.#canvas, this.#navigation, (...args) => {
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
    }, edit => {
      if (this.disabled) return
      const revision = this.#historyRevision
      this.#input.finish()
      if (this.disabled || revision !== this.#historyRevision) return
      this.#studio.cancelShapes()
      if (this.#drawing.editLayer(edit)) this.#changed('layer')
      else this.#sync()
    }, this.#drawing, () => this.#changed('layer'))

    constructor() {
      super()
      // Native events such as a layer opacity change may never cross the
      // shadow boundary. Check them before Studio can commit their edits.
      const guard = (event: Event) => {
        if (this.inputGuard && !this.#allowInput()) event.stopPropagation()
      }
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup', 'click',
        'dblclick', 'input', 'change', 'blur', 'wheel']) {
        this.shadowRoot!.addEventListener(type, guard, true)
      }
    }

    #allowInput() {
      if (!this.disabled && this.inputGuard?.() === false) this.setDisabled(true)
      return !this.disabled
    }

    connectedCallback() {
      this.#sync()
      this.#navigation.connect()
      this.#input.connect()
      this.#studio.refresh()
    }

    disconnectedCallback() {
      this.#navigation.disconnect()
      this.#studio.cancel()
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
      this.#studio.sync()
    }

    #changed(reason: ChangeDetail['reason']) {
      if (reason !== 'stroke') this.#historyRevision++
      this.#sync()
      this.#studio.refresh()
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
      this.#navigation.guard(() => {
        this.#navigation.auxiliary = undefined
        this.#tool = value
        this.#sync()
      })
    }

    get color() { return this.#color }
    set color(value: string) {
      const color = hexColor(value)
      if (!color) throw new TypeError('Expected #RRGGBB')
      this.#color = color
      this.#studio.useColor()
      this.#sync()
    }

    get penSize() { return this.#penSize }
    set penSize(value: number) {
      this.#penSize = validateSize(value)
      this.#sync()
    }

    get eraserSize() { return this.#eraserSize }
    set eraserSize(value: number) {
      this.#eraserSize = validateSize(value)
      this.#sync()
    }

    getDocument() { return this.#drawing.getDocument() }

    loadDocument(value: unknown) {
      this.#drawing.loadDocument(value)
      this.#studio.cancel()
      this.#input.discard()
      this.#changed('load')
    }

    newDocument() {
      this.#drawing.loadDocument({ version: 1, ...surface, paper: true, operations: [] })
      this.#input.discard()
      this.#navigation.cancel()
      this.#studio.resetDocument()
      this.tool = 'pen'
      this.#navigation.act('reset')
      this.#changed('load')
    }

    #edit(action: 'undo' | 'redo' | 'clear') {
      if (action === 'redo' && !this.#drawing.canRedo) return false
      // Finishing can synchronously notify a host that replaces or edits history.
      this.#studio.cancel()
      const revision = this.#historyRevision
      this.#input.finish()
      if (revision !== this.#historyRevision || !this.#drawing[action]()) return false
      this.#changed(action)
      return true
    }

    undo() { return this.#edit('undo') }
    redo() { return this.#edit('redo') }
    clear() { return this.#edit('clear') }

    exportPng(options?: ExportOptions) { return this.#drawing.exportPng(options) }
  }
}

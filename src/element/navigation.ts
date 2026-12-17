import type { Point } from '../core/region.js'
import type { BrushPreset, SketchletCanvas, Tool } from '../contract.js'
import { brushCursor } from './brush-cursor.js'
import type { Coordinates } from '../core/input.js'
import { scrollbar } from './scrollbars.js'

type Anchor = { clientX: number; clientY: number }

export type Mode = Tool | 'selection' | 'move' | 'fill' | 'figure' | 'hand' | 'picker' | 'zoom' | 'rotate'
export type Action = 'in' | 'out' | 'resetZoom' | 'resetRotation' | 'reset' | 'left' | 'right' | 'mirror' | 'vertical'
const shortcuts: Record<string, Mode> = { s: 'selection', v: 'move', g: 'fill', u: 'figure', b: 'pen', p: 'pen', e: 'eraser', h: 'hand', i: 'picker', z: 'zoom', r: 'rotate' }
const cursors = { selection: 'crosshair', move: 'move', fill: 'crosshair', figure: 'crosshair', pen: 'crosshair', eraser: 'crosshair', hand: 'grab', picker: 'copy', zoom: 'ew-resize', rotate: 'move' }

// A view transform never changes the samples or the exported image.
export class Navigation {
  zoom = 1
  sheetWidth = 0
  paperOpacity = 1
  angle = 0
  mirror = false
  vertical = false
  x = 0
  y = 0
  auxiliary?: Exclude<Mode, Tool>
  update = () => {}
  swap = () => {}
  #space = false
  #alt = false
  #pointer?: PointerEvent
  #outline!: ReturnType<typeof brushCursor>
  #observer?: ResizeObserver
  #bars!: Record<'x' | 'y', ReturnType<typeof scrollbar>>
  #drag?: { id: number; x: number; y: number; angle: number; zoom: number; mode: 'rotate' | 'hand' | 'zoom' }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly host: SketchletCanvas,
    private readonly finish: () => void,
    private readonly resize: () => void,
  ) {
    canvas.addEventListener('pointermove', event => {
      const drag = this.#drag
      if (!drag || drag.id !== event.pointerId) return
      if (drag.mode === 'zoom') {
        this.#zoom(drag.zoom * 2 ** ((event.clientX - drag.x) / 160), { clientX: drag.x, clientY: drag.y })
      } else if (drag.mode === 'rotate') {
        this.angle = Math.round(drag.angle + (event.clientX - drag.x) / 2) % 360
      } else {
        this.x = event.clientX - drag.x
        this.y = event.clientY - drag.y
      }
      this.#apply()
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, event => {
        if (this.#drag?.id === event.pointerId) this.#endDrag()
      })
    }
  }

  bindViewport(viewport: HTMLElement, current: () => BrushPreset, lasso: () => boolean) {
    // Navigation can start on either surface. Only the sheet receives drawing input.
    // Give touch hit testing a target here so nearby resize handles don't steal taps.
    viewport.tabIndex = -1
    this.#outline = brushCursor(viewport, this, current, lasso)
    const frame = viewport.parentElement!
    const bind = (axis: 'x' | 'y') => scrollbar(frame, axis, offset => {
      if (this.host.disabled || this.#drag) return
      this.finish()
      this[axis] = offset
      this.#apply()
    })
    this.#bars = { y: bind('y'), x: bind('x') }
    const track = (event: PointerEvent) => {
      if (!event.isPrimary) return
      this.#alt = event.altKey
      this.#pointer = event.pointerType === 'touch' || (event.target !== viewport && event.target !== this.canvas)
        ? undefined : event
      this.cursor()
    }
    viewport.addEventListener('pointermove', track)
    viewport.addEventListener('pointerenter', track)
    const leave = () => {
      this.#alt = false
      this.#pointer = undefined
      this.cursor()
    }
    viewport.addEventListener('pointerleave', leave)
    viewport.addEventListener('pointercancel', leave)
    viewport.addEventListener('wheel', event => this.#wheel(event), { passive: false })
    viewport.addEventListener('pointerdown', event => this.#down(event), true)
  }

  connect() {
    const Observer = this.canvas.ownerDocument.defaultView?.ResizeObserver
    if (Observer) {
      this.#observer = new Observer(() => this.#apply())
      this.#observer.observe(this.canvas.parentElement!)
    }
    this.#apply()
  }

  disconnect() {
    this.#observer?.disconnect()
    this.cancel()
  }

  #wheel(event: WheelEvent) {
    if (this.host.disabled || this.#drag || event.defaultPrevented || event.buttons ||
        (!event.deltaX && !event.deltaY)) return
    const zooming = event.ctrlKey || event.metaKey
    // Panel controls share the drawing surface's keyboard and wheel scope.
    if (!zooming && !this.host.matches(':focus-within')) return
    event.preventDefault()
    this.finish()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.parentElement!.clientHeight : 1
    if (zooming) {
      this.#zoom(this.zoom * 1.25 ** (-event.deltaY * unit / 100), event)
    } else if (event.shiftKey) {
      this.x -= (event.deltaX || event.deltaY) * unit
    } else {
      this.x -= event.deltaX * unit
      this.y -= event.deltaY * unit
    }
    this.#apply()
    if (zooming) this.resize()
  }

  get mode(): Mode { return this.#space ? 'hand' : this.auxiliary ?? this.host.tool }

  cancel() {
    this.#alt = false
    this.#pointer = undefined
    this.#bars.x.cancel()
    this.#bars.y.cancel()
    this.#space = false
    this.#endDrag()
  }

  #endDrag() {
    const drag = this.#drag
    const id = drag?.id
    this.#drag = undefined
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    // During the drag CSS scales the sheet. Replay once at the final resolution.
    if (drag?.mode === 'zoom') this.resize()
    this.cursor()
  }

  #temporary(space: boolean) {
    this.#space = space
    this.cursor()
  }

  cursor() {
    const drawing = !this.host.disabled && !this.#drag &&
      (this.mode === 'pen' || this.mode === 'eraser' || this.mode === 'selection')
    const pointer = drawing ? this.#pointer : undefined
    this.#outline.draw(this.#alt ? undefined : pointer)
    this.canvas.style.cursor = this.host.disabled ? 'default' : pointer ? (this.#alt ? 'copy' : 'none')
      : this.#drag?.mode === 'hand' ? 'grabbing' : cursors[this.mode]
    const viewport = this.canvas.parentElement
    if (viewport) viewport.style.cursor = pointer || this.#drag || ['hand', 'rotate', 'zoom'].includes(this.mode)
      ? this.canvas.style.cursor : 'default'
  }

  guard = (action: () => void) => action()
  endStroke() { this.finish() }

  select(mode: Mode) {
    this.guard(() => this.#select(mode))
  }

  #select(mode: Mode) {
    this.finish()
    if (mode === 'pen' || mode === 'eraser') this.host.tool = mode
    else {
      if (mode === 'figure' && this.host.tool === 'eraser') this.host.tool = 'pen'
      this.auxiliary = mode
    }
    this.cursor()
    this.update()
  }

  #zoom(value: number, anchor?: Anchor) {
    const zoom = Math.min(8, Math.max(.125, value))
    const rect = this.canvas.parentElement!.getBoundingClientRect()
    const x = anchor ? anchor.clientX - rect.left - rect.width / 2 : 0
    const y = anchor ? anchor.clientY - rect.top - rect.height / 2 : 0
    this.x = x + (this.x - x) * zoom / this.zoom
    this.y = y + (this.y - y) * zoom / this.zoom
    this.zoom = zoom
  }

  act(action: Action, anchor?: Anchor) {
    this.finish()
    switch (action) {
      case 'in':
      case 'out': this.#zoom(this.zoom * (action === 'in' ? 1.25 : .8), anchor); break
      case 'resetZoom': this.#zoom(1); break
      case 'resetRotation': this.angle = 0; break
      case 'reset':
        this.zoom = 1
        this.x = this.y = this.angle = 0
        this.mirror = this.vertical = false
        break
      case 'left': this.angle = (this.angle - 15) % 360; break
      case 'right': this.angle = (this.angle + 15) % 360; break
      case 'mirror': this.mirror = !this.mirror; break
      case 'vertical': this.vertical = !this.vertical; break
    }
    this.#apply()
    this.resize()
  }

  adjust(setting: 'zoom' | 'angle', value: number) {
    if (!Number.isFinite(value) || this.host.disabled || this.#drag) return
    this.finish()
    if (this.host.disabled) return
    if (setting === 'zoom') this.#zoom(value)
    else this.angle = Math.round(value) % 360
    this.#apply()
    this.resize()
  }

  centerOn(x: number, y: number) {
    if (this.host.disabled || this.#drag) return
    this.finish()
    if (this.host.disabled) return
    const { width, height } = this.bounds()
    const radians = this.angle * Math.PI / 180
    const cos = Math.cos(radians), sin = Math.sin(radians)
    const dx = (x - .5) * width * (this.mirror ? -1 : 1)
    const dy = (y - .5) * height * (this.vertical ? -1 : 1)
    this.x = dy * sin - dx * cos
    this.y = -dx * sin - dy * cos
    this.#apply()
  }

  #apply() {
    const parent = this.canvas.parentElement!
    const width = parent.clientWidth, height = parent.clientHeight
    if (!width || !height) return
    const cos = Math.abs(Math.cos(this.angle * Math.PI / 180))
    const sin = Math.abs(Math.sin(this.angle * Math.PI / 180))
    const w = this.canvas.clientWidth * this.zoom, h = this.canvas.clientHeight * this.zoom
    this.sheetWidth = w
    // At either end CSP leaves a quarter viewport between the near edge
    // of the rotated paper's bounding box and the edge of the viewport.
    const maxX = (w * cos + h * sin) / 2 + width / 4
    const maxY = (w * sin + h * cos) / 2 + height / 4
    this.x = Math.max(-maxX, Math.min(maxX, this.x))
    this.y = Math.max(-maxY, Math.min(maxY, this.y))
    this.#bars.x.sync(this.x, maxX, width)
    this.#bars.y.sync(this.y, maxY, height)
    this.canvas.style.transform = 'translate(' + this.x + 'px,' + this.y + 'px) rotate(' + this.angle +
      'deg) scale(' + (this.mirror ? -this.zoom : this.zoom) + ',' + (this.vertical ? -this.zoom : this.zoom) + ')'
    this.#outline.projectPaper()
    this.cursor()
    this.update()
  }

  project([x, y]: Point): Point {
    const { width, height } = this.bounds()
    const rect = this.canvas.getBoundingClientRect()
    const viewport = this.canvas.parentElement!.getBoundingClientRect()
    const dx = (x / 1200 - .5) * width * (this.mirror ? -1 : 1)
    const dy = (y / 900 - .5) * height * (this.vertical ? -1 : 1)
    const radians = this.angle * Math.PI / 180
    return [
      rect.left + rect.width / 2 - viewport.left + dx * Math.cos(radians) - dy * Math.sin(radians),
      rect.top + rect.height / 2 - viewport.top + dx * Math.sin(radians) + dy * Math.cos(radians),
    ]
  }

  bounds(): Coordinates {
    const rect = this.canvas.getBoundingClientRect()
    const radians = this.angle * Math.PI / 180
    const cosine = Math.cos(radians)
    const sine = Math.sin(radians)
    // A rotated bounding box includes corners outside the sheet. Undo the
    // rotation around its center before mapping into the backing store.
    const style = this.angle ? getComputedStyle(this.canvas) : null
    const width = style ? parseFloat(style.width) * this.zoom : rect.width
    const height = style ? parseFloat(style.height) * this.zoom : rect.height
    return {
      width, height,
      local: (x, y) => {
        const dx = x - rect.left - rect.width / 2
        const dy = y - rect.top - rect.height / 2
        return [
          width / 2 + (this.mirror ? -1 : 1) * (dx * cosine + dy * sine),
          height / 2 + (this.vertical ? -1 : 1) * (dy * cosine - dx * sine),
        ]
      },
    }
  }

  #onSheet(event: PointerEvent) {
    if (event.target !== this.canvas) return false
    // Browsers can retarget a nearby touch to the sheet even when it landed on the mat.
    if (event.pointerType !== 'touch') return true
    const bounds = this.bounds()
    const [x, y] = bounds.local(event.clientX, event.clientY)
    return x >= 0 && x < bounds.width && y >= 0 && y < bounds.height
  }

  #down(event: PointerEvent) {
    if ((event.target as Element).closest('.selection-launcher')) return
    if (!event.isPrimary || this.host.disabled || event.button > 1) return
    const mode = event.button === 1 ? 'hand' : event.altKey ? 'picker' : this.mode
    const onSheet = this.#onSheet(event)
    const navigating = mode === 'hand' || mode === 'rotate' || mode === 'zoom'
    if (onSheet && !navigating && mode !== 'picker') return
    event.preventDefault()
    this.canvas.focus({ preventScroll: true })
    if (onSheet && mode === 'picker') {
      const bounds = this.bounds()
      const [x, y] = bounds.local(event.clientX, event.clientY)
      const context = this.canvas.getContext('2d')
      if (!context) return
      const pixel = context.getImageData(Math.floor(x / bounds.width * this.canvas.width),
        Math.floor(y / bounds.height * this.canvas.height), 1, 1).data
      // Paper is displayed behind the ink canvas. Sample the same composite
      // as PNG export, excluding the checkerboard behind transparent pixels.
      const ink = pixel[3]
      const paper = (255 - ink) * this.paperOpacity
      if (ink + paper > 0) {
        const toHex = (n: number) => Math.round((n * ink + 255 * paper) / (ink + paper)).toString(16).padStart(2, '0')
        this.host.color = '#' + toHex(pixel[0]) + toHex(pixel[1]) + toHex(pixel[2])
      }
      if (!event.altKey) this.select('pen')
    } else if (navigating) {
      this.#drag = { id: event.pointerId, mode, angle: this.angle, zoom: this.zoom,
        x: event.clientX - (mode === 'hand' ? this.x : 0), y: event.clientY - (mode === 'hand' ? this.y : 0) }
      try { this.canvas.setPointerCapture(event.pointerId) } catch { this.#endDrag() }
      this.cursor()
    }
  }

  releaseKeys(event?: KeyboardEvent) {
    if (this.#alt && (!event || event.key === 'Alt')) {
      this.#alt = false
      this.cursor()
    }
    if ((!event || event.code === 'Space') && this.#space) this.#temporary(false)
  }

  keyDown(event: KeyboardEvent) {
    if (event.key === 'Alt') {
      this.#alt = true
      this.cursor()
      return
    }
    if (event.altKey) return
    const key = event.key.toLowerCase()
    const command = event.ctrlKey || event.metaKey
    if (command) {
      if (key === '=' || key === '+') this.act('in', this.#pointer)
      else if (key === '-' || key === '_') this.act('out', this.#pointer)
      else if (key === '0') this.act('reset')
      else return
    } else if (key === ' ') this.#temporary(true)
    else if (key === 'm') this.act(event.shiftKey ? 'vertical' : 'mirror')
    else if (key === ',' || key === '<') this.act('left')
    else if (key === '.' || key === '>') this.act('right')
    else if (key === 'escape') this.act('reset')
    else if (key === 'x') this.swap()
    else if (shortcuts[key]) this.select(shortcuts[key])
    else if (key === '[' || key === ']') {
      const name = this.host.tool === 'pen' ? 'penSize' : 'eraserSize'
      const size = this.host[name]
      const step = size < 3 ? .1 : Math.ceil(size / 10)
      this.host[name] = Math.min(2000, Math.max(.7, Math.round((size + (key === ']' ? step : -step)) * 10) / 10))
    } else return
    event.preventDefault()
  }
}

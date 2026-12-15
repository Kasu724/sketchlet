import type { SketchletCanvas, Tool } from '../contract.js'
import type { Coordinates } from '../core/input.js'

export type Mode = Tool | 'fill' | 'figure' | 'hand' | 'picker' | 'zoom' | 'rotate'
export type Action = 'in' | 'out' | 'resetZoom' | 'resetRotation' | 'reset' | 'left' | 'right' | 'mirror' | 'vertical'
const shortcuts: Record<string, Mode> = { g: 'fill', u: 'figure', b: 'pen', p: 'pen', e: 'eraser', h: 'hand', i: 'picker', z: 'zoom', r: 'rotate' }
const cursors = { fill: 'crosshair', figure: 'crosshair', pen: 'crosshair', eraser: 'crosshair', hand: 'grab', picker: 'copy', zoom: 'ew-resize', rotate: 'move' }

// A view transform never changes the samples or the exported image.
export class Navigation {
  zoom = 1
  angle = 0
  mirror = false
  vertical = false
  x = 0
  y = 0
  auxiliary?: Exclude<Mode, Tool>
  update = () => {}
  swap = () => {}
  #space = false
  #drag?: { id: number; x: number; y: number; angle: number; zoom: number; mode: 'rotate' | 'hand' | 'zoom' }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly host: SketchletCanvas,
    private readonly finish: () => void,
    private readonly resize: () => void,
  ) {
    canvas.addEventListener('keydown', event => this.#key(event))
    canvas.addEventListener('keyup', event => {
      if (event.code === 'Space' && this.#space) this.#temporary(false)
    })
    canvas.addEventListener('blur', () => this.#temporary(false))
    canvas.addEventListener('pointermove', event => {
      const drag = this.#drag
      if (!drag || drag.id !== event.pointerId) return
      if (drag.mode === 'zoom') {
        this.#zoom(drag.zoom * 2 ** ((event.clientX - drag.x) / 160))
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

  bindViewport(viewport: HTMLElement) {
    // Navigation can start on either surface. Only the sheet receives drawing input.
    // Give touch hit testing a target here so nearby resize handles don't steal taps.
    viewport.tabIndex = -1
    viewport.addEventListener('pointerdown', event => this.#down(event), true)
  }

  get mode(): Mode { return this.#space ? 'hand' : this.auxiliary ?? this.host.tool }

  cancel() {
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
    this.canvas.style.cursor = this.host.disabled ? 'default'
      : this.#drag?.mode === 'hand' ? 'grabbing' : cursors[this.mode]
    const viewport = this.canvas.parentElement
    if (viewport) viewport.style.cursor = this.#drag || ['hand', 'rotate', 'zoom'].includes(this.mode)
      ? this.canvas.style.cursor : 'default'
  }

  select(mode: Mode) {
    this.finish()
    if (mode === 'pen' || mode === 'eraser') this.host.tool = mode
    else {
      if (mode === 'figure' && this.host.tool === 'eraser') this.host.tool = 'pen'
      this.auxiliary = mode
    }
    this.cursor()
    this.update()
  }

  #zoom(value: number) {
    const zoom = Math.min(8, Math.max(.125, value))
    this.x *= zoom / this.zoom
    this.y *= zoom / this.zoom
    this.zoom = zoom
  }

  act(action: Action) {
    this.finish()
    switch (action) {
      case 'in':
      case 'out': this.#zoom(this.zoom * (action === 'in' ? 1.25 : .8)); break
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

  #apply() {
    // Leave the sheet center reachable, including when zoomed far out.
    const parent = this.canvas.parentElement!
    const maxX = parent.clientWidth / 2 + Math.max(0, (this.canvas.clientWidth * this.zoom - parent.clientWidth) / 2) - 12
    const maxY = parent.clientHeight / 2 + Math.max(0, (this.canvas.clientHeight * this.zoom - parent.clientHeight) / 2) - 12
    this.x = Math.max(-maxX, Math.min(maxX, this.x))
    this.y = Math.max(-maxY, Math.min(maxY, this.y))
    this.canvas.style.transform = 'translate(' + this.x + 'px,' + this.y + 'px) rotate(' + this.angle +
      'deg) scale(' + (this.mirror ? -this.zoom : this.zoom) + ',' + (this.vertical ? -this.zoom : this.zoom) + ')'
    this.cursor()
    this.update()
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
      const toHex = (n: number) => Math.round(255 + (n - 255) * pixel[3] / 255).toString(16).padStart(2, '0')
      this.host.color = '#' + toHex(pixel[0]) + toHex(pixel[1]) + toHex(pixel[2])
      if (!event.altKey) this.select('pen')
    } else if (navigating) {
      this.#drag = { id: event.pointerId, mode, angle: this.angle, zoom: this.zoom,
        x: event.clientX - (mode === 'hand' ? this.x : 0), y: event.clientY - this.y }
      try { this.canvas.setPointerCapture(event.pointerId) } catch { this.#endDrag() }
      this.cursor()
    }
  }

  #key(event: KeyboardEvent) {
    if (this.host.disabled || event.defaultPrevented || event.isComposing || event.altKey) return
    const key = event.key.toLowerCase()
    const command = event.ctrlKey || event.metaKey
    if (command) {
      if (key === '=' || key === '+') this.act('in')
      else if (key === '-' || key === '_') this.act('out')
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

import { detailDefaults, surface } from '../contract.js'
import type { BrushSettings, BrushTip } from '../contract.js'
import { curveValue } from './curves.js'
import type { PackedStroke } from './model.js'
import { region } from './regions.js'
import { allocate, clamp, grain, scratch, Stamp, texture } from './stamp.js'
import type { Grain, StampOptions } from './stamp.js'

type Detail = typeof detailDefaults
type Rgb = [number, number, number]

interface Point {
  x: number
  y: number
  pressure: number
  tilt: number
  speed: number
  azimuth: number
}

interface Projection {
  scale: number
  x: number
  y: number
}

interface Lane {
  next: number
  count: number
  spacing: number
  segmentDabs: number
  random: () => number
}

const radians = Math.PI / 180
const inputOnly = new Set(['screenSize', 'sharp', 'adjustSpeed', 'stabilizationMode', 'postCorrection'])
const needsMixing = new Set(['paint', 'paintDensity', 'stretch'])
const needsSpray = new Set(['particleSize', 'particles', 'deviation', 'particleAngle'])

export function brushDetail(brush: BrushSettings): Detail | undefined {
  const detail = brush.detail ?? {}
  const shape = detail.shape ?? (brush.tip || brush.extraTips?.length ? 'material' : 'round')
  const multiTip = shape === 'material' && !!brush.extraTips?.length
  const units = Object.keys(detail) as (keyof Detail)[]
  if (!multiTip && !units.some((key) => {
    if (inputOnly.has(key)) return false
    if ((!detail.spray && needsSpray.has(key)) || ((!detail.mixing || detail.mixing === 'off') && needsMixing.has(key))) return false
    if (!detail.dual && key !== 'dual' && key.startsWith('dual')) return false
    if ((!detail.texture || detail.texture === 'none') && key !== 'texture' && key.startsWith('texture')) return false
    if (!detail.edge && key !== 'edge' && key.startsWith('edge')) return false
    if (!detail.antiOverflow && (key === 'areaScale' || key === 'tolerance')) return false
    if (!detail.taperStart && !detail.taperEnd && (key === 'taperMin' || key === 'taperOpacity')) return false
    if (key === 'perStroke' && !detail.hue && !detail.saturation && !detail.brightness) return false
    if (key === 'repeat') return false
    if (key === 'pressureCurve') return true
    if (key.endsWith('Curve')) return false
    if (key === 'shape' && brush.tip) return detail.shape !== undefined && detail.shape !== 'material'
    return detail[key] !== undefined && detail[key] !== detailDefaults[key]
  })) return
  return {
    ...detailDefaults,
    ...detail,
    ...(detail.ignoreTilt && { sizeTilt: 0, sizeTiltMax: 100, opacityTilt: 0, opacityTiltMax: 100, densityTilt: 0 }),
    shape,
    dualShape: detail.dualShape ?? (brush.dualTip ? 'material' : 'round'),
  }
}

function randomGenerator(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function lane(size: number, spacing: number, particles: number, seed: number, maxScale = 1): Lane {
  const footprint = (size * maxScale) ** 2 * particles
  return {
    next: 0, count: 0, spacing: Math.max(0.35, size * spacing / 100),
    segmentDabs: Math.max(1, Math.min(64, Math.floor(4_000_000 / footprint))),
    random: randomGenerator(seed),
  }
}

function lerp(start: number, end: number, weight: number): number {
  return start + (end - start) * weight
}

function dynamics(strength: number, input: number): number {
  return lerp(1, input, strength / 100)
}

function response(strength: number, curve: readonly number[], input: number): number {
  return strength ? dynamics(strength, curveValue(curve, input)) : 1
}

function tiltResponse(strength: number, maximum: number, curve: readonly number[], input: number): number {
  if (maximum === 100) return response(strength, curve, input)
  return lerp(1 - strength / 100, maximum / 100, curveValue(curve, input))
}

function rgb(color: string): Rgb {
  const value = Number.parseInt(color.slice(1), 16)
  return [value >>> 16, (value >>> 8) & 255, value & 255]
}

function css([r, g, b]: Rgb): string {
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [lerp(from[0], to[0], amount), lerp(from[1], to[1], amount), lerp(from[2], to[2], amount)]
}

function jitter(color: Rgb, detail: Detail, random: () => number): Rgb {
  const [r, g, b] = color.map((channel) => channel / 255)
  const high = Math.max(r, g, b)
  const low = Math.min(r, g, b)
  const delta = high - low
  let hue = delta ? (high === r ? (g - b) / delta : high === g ? 2 + (b - r) / delta : 4 + (r - g) / delta) / 6 : 0
  hue += detail.hue * (random() - 0.5) / 100
  hue -= Math.floor(hue)
  const saturation = clamp((high ? delta / high : 0) + detail.saturation * (2 * random() - 1) / 100)
  const brightness = clamp(high + detail.brightness * (2 * random() - 1) / 100)
  const channel = (shift: number) => {
    const position = (shift + hue * 6) % 6
    return brightness * (1 - saturation * Math.max(0, Math.min(position, 4 - position, 1))) * 255
  }
  return [channel(5), channel(3), channel(1)]
}

function pathLength({ samples, used }: PackedStroke): number {
  let distance = 0
  for (let offset = 3; offset < used; offset += 3) {
    distance += Math.hypot(
      (samples[offset] - samples[offset - 3]) * surface.width,
      (samples[offset + 1] - samples[offset - 2]) * surface.height,
    )
  }
  return distance
}

interface Underlay {
  data: Uint8ClampedArray
  width: number
  height: number
}

function underlay(context: CanvasRenderingContext2D, view: Projection, size: number): Underlay {
  const width = size
  const height = size * surface.height / surface.width
  const sample = scratch(context.canvas.ownerDocument, width, height, true)
  sample.drawImage(context.canvas, view.x, view.y, surface.width * view.scale, surface.height * view.scale, 0, 0, width, height)
  const { data } = sample.getImageData(0, 0, width, height)
  sample.canvas.width = 0
  return { data, width, height }
}

function maskBoundary(owner: Document, { data, width, height }: Underlay, first: Point, detail: Detail): HTMLCanvasElement {
  const x = clamp(Math.floor(first.x * width / surface.width), 0, width - 1)
  const y = clamp(Math.floor(first.y * height / surface.height), 0, height - 1)
  const coverage = region(data, width, height, y * width + x, {
    tolerance: detail.tolerance, gap: 0, expand: Math.round(detail.areaScale * width / surface.width),
    antialias: detail.aa !== 'none', connected: true, target: 'all',
  })
  const context = scratch(owner, width, height)
  const image = context.createImageData(width, height)
  for (let i = 0; i < coverage.length; i++) image.data[4 * i + 3] = coverage[i]
  context.putImageData(image, 0, 0)
  return context.canvas
}

export class AdvancedStroke {
  readonly #tips: (BrushTip | undefined)[]
  readonly #stamps: (Stamp | undefined)[] = []
  readonly #edgeStamps: (Stamp | undefined)[] = []
  readonly #stampOptions: StampOptions
  readonly #tipRandom: () => number
  readonly #dualStamp?: Stamp
  readonly #grain?: Grain
  readonly #dabGrain?: Grain
  readonly #dualGrain?: Grain
  readonly #color: Rgb
  readonly #varyColor: boolean
  readonly #colorRandom: () => number
  readonly #primary: Lane
  readonly #secondary?: Lane
  readonly #target: CanvasRenderingContext2D
  readonly #layer?: CanvasRenderingContext2D
  readonly #baseline?: CanvasRenderingContext2D
  readonly #edgeLayer?: CanvasRenderingContext2D
  readonly #dualLayer?: CanvasRenderingContext2D
  readonly #buffer?: CanvasRenderingContext2D
  readonly #underlay?: Underlay
  readonly #boundary?: HTMLCanvasElement
  readonly #taperStart: number
  readonly #taperEnd: number
  readonly #total: number
  readonly #mode: GlobalCompositeOperation | 'compare-density'
  readonly #coverage: boolean
  readonly #usesOpacityTilt: boolean
  readonly #compositeOpacity: number
  readonly #opacityScale: number
  #carried?: Rgb
  #distance = 0
  #heading = 0
  #tipIndex = 0
  #left = Infinity
  #top = Infinity
  #right = -Infinity
  #bottom = -Infinity

  constructor(
    private readonly output: CanvasRenderingContext2D,
    private readonly view: Projection,
    private readonly settings: BrushSettings,
    private readonly detail: Detail,
    stroke: PackedStroke,
    live: boolean,
  ) {
    const { width, height, ownerDocument: owner } = output.canvas
    const size = stroke.size
    const tapering = detail.taperStart || detail.taperEnd
    this.#total = live || !tapering ? 0 : pathLength(stroke)
    this.#taperStart = detail.taperStart / 100 * (live ? Math.max(12, size * 4) : this.#total)
    this.#taperEnd = detail.taperEnd / 100 * this.#total
    this.#varyColor = !!(detail.hue || detail.saturation || detail.brightness)
    const first = this.#point(stroke, 0)
    const seed = settings.seed ?? (Math.floor(first.x * 4096) ^ Math.imul(Math.floor(first.y * 4096), 31))
    // Interval is measured against the entire spray footprint, independently of particle size.
    this.#primary = lane(size, settings.spacing,
      detail.spray ? detail.particles : 1, seed, detail.sizeTiltMax / 100)
    this.#colorRandom = randomGenerator(seed ^ 0x27d4eb2d)
    this.#tipRandom = randomGenerator(seed ^ 0x165667b1)
    this.#color = rgb(stroke.color)
    if (this.#varyColor && detail.perStroke) this.#color = jitter(this.#color, detail, this.#colorRandom)
    this.#mode = stroke.alphaLock ? 'source-atop' : stroke.tool === 'eraser' ? 'destination-out' : detail.blend

    const pattern = grain(owner, detail, settings.textureTip)
    if (detail.textureEach) this.#dabGrain = pattern
    else this.#grain = pattern
    // For one pigment, Darken is a maximum-coverage mask. Keep the
    // regular color blend for changing pigments and watercolor edges.
    this.#coverage = detail.darkenTips && (!this.#varyColor || detail.perStroke) && detail.mixing === 'off' && !detail.edge
    this.#tips = detail.shape === 'material' ?
      [settings.tip, ...(settings.extraTips ?? [])].filter((tip) => tip !== undefined) : []
    if (!this.#tips.length) this.#tips = [undefined]
    this.#stampOptions = {
      shape: detail.shape, aa: detail.aa, hardness: settings.hardness, roundness: settings.roundness,
      diameter: size * detail.sizeTiltMax / 100 * (detail.spray ? detail.particleSize / 100 : 1), grain: this.#dabGrain,
      dynamicGrain: !!(stroke.pressureSensitive && detail.texturePressure && this.#dabGrain),
      coverage: this.#coverage,
    }

    const newLayer = (read = false) => {
      const layer = scratch(owner, width, height, read)
      layer.setTransform(view.scale, 0, 0, view.scale, view.x, view.y)
      if (width * surface.height !== height * surface.width) {
        layer.beginPath()
        layer.rect(0, 0, surface.width, surface.height)
        layer.clip()
      }
      return layer
    }
    if (detail.edge && detail.edgeOpacity) {
      this.#edgeLayer = newLayer()
    }
    if (detail.dual) {
      const diameter = size * detail.dualSize / 100
      this.#dualGrain = grain(owner, detail, settings.textureTip, true)
      this.#dualStamp = new Stamp(owner, {
        shape: detail.dualShape, hardness: detail.dualHardness, roundness: detail.dualRoundness,
        aa: detail.aa, tip: detail.dualShape === 'material' ? settings.dualTip ?? settings.tip : undefined,
        diameter, grain: this.#dualGrain,
      })
      this.#secondary = lane(diameter, detail.dualSpacing, 1, seed ^ 0x85ebca77)
      this.#dualLayer = newLayer()
    }
    if (detail.antiOverflow || detail.mixing !== 'off') {
      const pixels = underlay(output, view, detail.antiOverflow ? surface.width : 300)
      if (detail.antiOverflow) this.#boundary = maskBoundary(owner, pixels, first, detail)
      if (detail.mixing !== 'off' && stroke.tool !== 'eraser') this.#underlay = pixels
    }
    if (this.#grain || this.#edgeLayer || this.#dualLayer || this.#boundary ||
        this.#coverage || this.#mode === 'compare-density') this.#buffer = scratch(owner)
    this.#usesOpacityTilt = !!(detail.opacityTilt || detail.opacityTiltMax > 100)
    // Give the isolated layer headroom for tilt to amplify the base stroke opacity.
    const opacity = settings.opacity / 100
    this.#compositeOpacity = clamp(opacity * (detail.opacityTiltMax / 100))
    this.#opacityScale = opacity / this.#compositeOpacity
    const varyingOpacity = (stroke.pressureSensitive && detail.opacityPressure) || this.#usesOpacityTilt ||
      detail.opacitySpeed || detail.opacityRandom || detail.taperOpacity
    if (this.#buffer || varyingOpacity || detail.darkenTips || settings.opacity < 100 ||
      (this.#mode !== 'source-over' && this.#mode !== 'destination-out')) {
      this.#layer = newLayer(this.#coverage || this.#mode === 'compare-density')
      if (live) {
        this.#baseline = scratch(owner, width, height, this.#mode === 'compare-density')
        this.#baseline.drawImage(output.canvas, 0, 0)
      }
    }
    this.#target = this.#layer ?? output
    if (detail.darkenTips) this.#target.globalCompositeOperation = this.#coverage ? 'lighten' : 'darken'
    else if (!this.#layer && this.#mode !== 'compare-density') this.#target.globalCompositeOperation = this.#mode
  }

  get hasComposite(): boolean {
    return this.#layer !== undefined && this.#left !== Infinity
  }

  #nextTip(): number {
    const count = this.#tips.length
    if (count === 1) return 0
    const index = this.#tipIndex++
    switch (this.detail.repeat) {
      case 'reverse': return count - 1 - index % count
      case 'alternate': return count - 1 - Math.abs(index % ((count - 1) * 2) - (count - 1))
      case 'random': return Math.floor(this.#tipRandom() * count)
      default: return index % count
    }
  }

  #stamp(index: number, edge = false): Stamp {
    const stamps = edge ? this.#edgeStamps : this.#stamps
    if (stamps[index]) return stamps[index]
    const options = { ...this.#stampOptions, tip: this.#tips[index] }
    if (edge) {
      options.diameter += 2 * this.detail.edge
      options.hardness = 100 - this.detail.edgeBlur
      options.grain = undefined
    }
    return stamps[index] = new Stamp(this.output.canvas.ownerDocument, options)
  }

  #point(stroke: PackedStroke, offset: number): Point {
    return {
      x: stroke.samples[offset] * surface.width, y: stroke.samples[offset + 1] * surface.height,
      pressure: stroke.pressureSensitive ? stroke.samples[offset + 2] : 0.5,
      tilt: stroke.motion?.[offset] ?? 0, speed: stroke.motion?.[offset + 1] ?? 0,
      azimuth: stroke.motion?.[offset + 2] ?? 0,
    }
  }

  #progress(position: number): number {
    const start = this.#taperStart > 0 ? clamp(position / this.#taperStart) : 1
    const end = this.#taperEnd > 0 ? clamp((this.#total - position) / this.#taperEnd) : 1
    return lerp(this.detail.taperMin / 100, 1, Math.min(start, end))
  }

  #sizeScale(stroke: PackedStroke, lane: Lane, point: Point, progress: number): number {
    const { detail } = this
    const pressure = stroke.pressureSensitive && this.settings.pressure ?
      response(100 - detail.minSize, detail.pressureCurve, point.pressure) : 1
    const base = pressure * progress
    if (lane !== this.#primary) return base
    const tilt = detail.sizeTilt || detail.sizeTiltMax !== 100 ?
      lerp(1 - detail.sizeTilt / 100, detail.sizeTiltMax / 100, curveValue(detail.sizeTiltCurve, point.tilt)) : 1
    return base * tilt * dynamics(detail.sizeSpeed, 1 - point.speed)
  }

  #thickness(stroke: PackedStroke, point: Point): number {
    return stroke.pressureSensitive ?
      response(this.detail.thicknessPressure, this.detail.thicknessPressureCurve, point.pressure) : 1
  }

  #spacing(stroke: PackedStroke, lane: Lane, point: Point, position: number): number {
    const primary = lane === this.#primary
    const gapJitter = primary && this.detail.gapRandom ?
      dynamics(this.detail.gapRandom, 0.5 + lane.random()) : 1
    const scale = this.#sizeScale(stroke, lane, point, this.#progress(position))
    // Dense tips must also overlap when pressure compresses just the short axis.
    const thickness = primary && this.settings.spacing <= 10 && !this.detail.spray ? this.#thickness(stroke, point) : 1
    const size = primary && this.detail.minPixel ? Math.max(1 / stroke.size, scale * thickness) : scale * thickness
    return Math.max(0.35, lane.spacing * size * gapJitter) * Math.max(1, lane.count / 8192)
  }

  #wetColor(color: Rgb, point: Point, diameter: number): { color: Rgb, opacity: number } {
    const underlay = this.#underlay
    if (!underlay) return { color, opacity: 1 }
    const { data, width, height } = underlay
    const { mixing, paint, paintDensity, stretch } = this.detail
    const force = 1 - paint / 100
    const radius = (mixing === 'blur' ? diameter * 0.3 : diameter * 0.12)
    let r = 0, g = 0, b = 0, alpha = 0
    for (const [dx, dy] of [[0, 0], [-radius, 0], [radius, 0], [0, -radius], [0, radius]]) {
      const x = clamp(Math.floor((point.x + dx) / surface.width * width), 0, width - 1)
      const y = clamp(Math.floor((point.y + dy) / surface.height * height), 0, height - 1)
      const at = 4 * (y * width + x)
      const amount = data[at + 3] / 255
      r += data[at] * amount
      g += data[at + 1] * amount
      b += data[at + 2] * amount
      alpha += amount
    }
    const retention = (stretch / 100) ** 0.35
    const pickup: Rgb | undefined = alpha > 0 ? [r / alpha, g / alpha, b / alpha] : undefined
    if (pickup) this.#carried = mix(pickup, this.#carried ?? pickup, retention)
    else if (this.#carried) this.#carried = mix(color, this.#carried, retention)
    const carried = this.#carried ?? color
    const opacity = paintDensity / 100
    if (mixing === 'blur') return { color: mix(carried, color, 0.2 * (1 - force)), opacity: opacity * alpha / 5 }
    if (mixing === 'running') return { color: mix(color, carried, Math.max(force, retention) * 0.9), opacity }
    return { color: mix(color, carried, force * Math.max(alpha / 5, retention)), opacity }
  }

  #mark(x: number, y: number, radius: number): void {
    this.#left = Math.min(this.#left, x - radius)
    this.#top = Math.min(this.#top, y - radius)
    this.#right = Math.max(this.#right, x + radius)
    this.#bottom = Math.max(this.#bottom, y + radius)
  }

  #primaryDab(stroke: PackedStroke, point: Point, heading: number, position: number): void {
    const { detail, settings } = this
    const { random } = this.#primary
    const progress = this.#progress(position)
    const sizeScale = this.#sizeScale(stroke, this.#primary, point, progress)
    let diameter = stroke.size * sizeScale * dynamics(detail.sizeRandom, random())
    if (detail.minPixel) diameter = Math.max(1, diameter)
    if (diameter <= 0) return
    let flow = settings.flow / 100 * dynamics(detail.densityRandom, random()) *
      response(detail.densityTilt, detail.densityTiltCurve, point.tilt) * dynamics(detail.densitySpeed, 1 - point.speed)
    let opacity = dynamics(detail.opacityRandom, random()) *
      tiltResponse(detail.opacityTilt, detail.opacityTiltMax, detail.opacityTiltCurve, point.tilt) *
      dynamics(detail.opacitySpeed, 1 - point.speed)
    if (stroke.pressureSensitive) {
      flow *= response(detail.densityPressure, detail.densityPressureCurve, point.pressure)
      opacity *= response(detail.opacityPressure, detail.opacityPressureCurve, point.pressure)
    }
    // Gap compensation applies to accumulating dabs only. The interval
    // contracts with the brush as pressure, speed and taper change.
    if (detail.densityGap && !this.#coverage) {
      const gap = Math.max(0.35, this.#primary.spacing * sizeScale)
      flow *= Math.min(1, Math.sqrt(gap / diameter) * 1.5)
    }
    const textureStrength = this.#stampOptions.dynamicGrain
      ? response(detail.texturePressure, detail.texturePressureCurve, point.pressure) : 1
    if (detail.taperOpacity) opacity *= progress
    opacity = clamp(opacity * this.#opacityScale)
    const pigment = this.#varyColor && !detail.perStroke ? jitter(this.#color, detail, this.#colorRandom) : this.#color
    const wet = this.#wetColor(pigment, point, diameter)
    flow *= wet.opacity
    const alpha = flow * opacity
    if (flow <= 0) return
    const color = css(wet.color)
    const edgeColor = this.#edgeLayer ? css(mix(wet.color, [0, 0, 0], detail.edgeDarkness / 100)) : color
    let angle = settings.angle * radians
    if (detail.ribbon || detail.angleMode === 'direction') angle += heading
    else if (detail.angleMode === 'pen') angle += point.azimuth * radians
    else if (detail.angleMode === 'random') angle += random() * Math.PI * 2
    if (detail.angleRandom) angle += (2 * random() - 1) * detail.angleRandom * radians
    const sprayed = detail.spray
    const particleDiameter = diameter * detail.particleSize / 100
    const count = sprayed ? Math.min(detail.particles, Math.max(1, Math.floor(4_000_000 / particleDiameter ** 2))) : 1
    const thickness = this.#thickness(stroke, point)
    for (let i = 0; i < count; i++) {
      const tip = this.#nextTip()
      const brush = this.#stamp(tip)
      const spread = sprayed ? random() ** (0.25 + detail.deviation / 50) * diameter / 2 : 0
      const bearing = sprayed ? random() * Math.PI * 2 : 0
      let x = point.x + spread * Math.cos(bearing)
      let y = point.y + spread * Math.sin(bearing)
      if (detail.aa === 'none') {
        x = Math.round(x)
        y = Math.round(y)
      }
      let size = sprayed ? particleDiameter * lerp(0.65, 1.35, random()) : diameter
      if (detail.minPixel) size = Math.max(1, size)
      const width = detail.ribbon ? Math.max(brush.width * size, this.#primary.spacing * sizeScale * 1.25) : brush.width * size
      const height = brush.height * size * thickness
      const rotation = angle + (sprayed ? detail.particleAngle * radians : 0)
      if (this.#edgeLayer) this.#stamp(tip, true).draw(this.#edgeLayer, edgeColor, alpha,
        x, y, width + 2 * detail.edge, height + 2 * detail.edge, rotation, detail.flipX, detail.flipY)
      // Replace only the fraction covered by this dab. With f = flow * mask
      // the isolated stroke approaches oldAlpha * (1 - f) + opacity * f.
      if (this.#layer && opacity < 1 && !this.#coverage) {
        const mode = this.#layer.globalCompositeOperation
        this.#layer.globalCompositeOperation = 'destination-out'
        brush.draw(this.#layer, color, flow, x, y, width, height, rotation, detail.flipX, detail.flipY, textureStrength)
        this.#layer.globalCompositeOperation = 'lighter'
        brush.draw(this.#layer, color, alpha, x, y, width, height, rotation, detail.flipX, detail.flipY, textureStrength)
        this.#layer.globalCompositeOperation = mode
      } else {
        brush.draw(this.#target, color, alpha, x, y, width, height, rotation, detail.flipX, detail.flipY, textureStrength)
      }
      if (this.#layer) this.#mark(x, y, Math.hypot(width, height) / 2 + detail.edge * 1.5)
    }
  }

  #secondaryDab(stroke: PackedStroke, point: Point, position: number): void {
    const brush = this.#dualStamp!
    const target = this.#dualLayer!
    const lane = this.#secondary!
    const { random } = lane
    const { detail } = this
    const progress = this.#progress(position)
    const diameter = stroke.size * detail.dualSize * this.#sizeScale(stroke, lane, point, progress) / 100
    const offset = detail.dualSpray ? Math.sqrt(random()) * diameter * detail.dualSpray / 100 : 0
    const bearing = offset ? random() * Math.PI * 2 : 0
    const x = point.x + Math.cos(bearing) * offset
    const y = point.y + Math.sin(bearing) * offset
    const color = detail.dualMode === 'darken' ? css(mix(this.#color, [0, 0, 0], 0.38)) : css(this.#color)
    const width = diameter * brush.width
    const height = diameter * brush.height
    const alpha = detail.dualFlow / 100 * (detail.taperOpacity ? progress : 1)
    brush.draw(target, color, alpha, x, y, width, height, detail.dualAngle * radians)
    if (alpha > 0 && diameter > 0) this.#mark(x, y, Math.hypot(width, height) / 2)
  }

  #segment(stroke: PackedStroke, lane: Lane, a: Point, b: Point, distance: number): void {
    const tail = this.#distance + distance
    const constrained = distance / lane.segmentDabs
    const rotation = (b.azimuth - a.azimuth + 540) % 360 - 180
    while (lane.next <= tail) {
      const t = clamp((lane.next - this.#distance) / distance)
      const point = {
        x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), pressure: lerp(a.pressure, b.pressure, t),
        tilt: lerp(a.tilt, b.tilt, t), speed: lerp(a.speed, b.speed, t), azimuth: a.azimuth + rotation * t,
      }
      if (lane === this.#primary) this.#primaryDab(stroke, point, this.#heading, lane.next)
      else this.#secondaryDab(stroke, point, lane.next)
      lane.count++
      lane.next += Math.max(constrained, this.#spacing(stroke, lane, point, lane.next))
    }
  }

  paint(stroke: PackedStroke, offset: number, initialHeading = 0): void {
    const point = this.#point(stroke, offset)
    const secondary = this.#secondary
    if (offset === 0) {
      this.#heading = initialHeading
      this.#primaryDab(stroke, point, initialHeading, 0)
      this.#primary.count++
      this.#primary.next = this.#spacing(stroke, this.#primary, point, 0)
      if (secondary) {
        this.#secondaryDab(stroke, point, 0)
        secondary.count++
        secondary.next = this.#spacing(stroke, secondary, point, 0)
      }
      return
    }
    const previous = this.#point(stroke, offset - 3)
    const distance = Math.hypot(point.x - previous.x, point.y - previous.y)
    if (distance === 0) {
      // Keep the last direction and leave the spatial interval untouched for stationary dabs.
      const { detail } = this
      const hasPressure = stroke.pressureSensitive && point.pressure !== previous.pressure
      const inkChanged = (hasPressure && (detail.opacityPressure || detail.densityPressure)) ||
        (point.tilt !== previous.tilt && (this.#usesOpacityTilt || detail.densityTilt)) ||
        (point.azimuth !== previous.azimuth && detail.angleMode === 'pen')
      const tipGrew = this.#sizeScale(stroke, this.#primary, point, 1) > this.#sizeScale(stroke, this.#primary, previous, 1) ||
        (hasPressure && this.#thickness(stroke, point) > this.#thickness(stroke, previous))
      if (this.#primary.count < 16_384 && (detail.continuous || inkChanged || tipGrew ||
          (hasPressure && this.#stampOptions.dynamicGrain))) {
        this.#primaryDab(stroke, point, this.#heading, this.#distance)
        this.#primary.count++
        if (secondary && this.detail.continuous) {
          this.#secondaryDab(stroke, point, this.#distance)
          secondary.count++
        }
      }
      return
    }
    this.#heading = Math.atan2(point.y - previous.y, point.x - previous.x)
    this.#segment(stroke, this.#primary, previous, point, distance)
    if (secondary) this.#segment(stroke, secondary, previous, point, distance)
    this.#distance += distance
  }

  composite(): void {
    const layer = this.#layer
    if (!layer || this.#left === Infinity) return
    const { x, y, scale } = this.view
    const { output } = this
    const left = Math.max(0, Math.floor(x + this.#left * scale) - 2)
    const top = Math.max(0, Math.floor(y + this.#top * scale) - 2)
    const width = Math.min(output.canvas.width, Math.ceil(x + this.#right * scale) + 2) - left
    const height = Math.min(output.canvas.height, Math.ceil(y + this.#bottom * scale) + 2) - top
    this.#left = this.#top = Infinity
    this.#right = this.#bottom = -Infinity
    if (width <= 0 || height <= 0) return
    const crop = [left, top, width, height] as const
    const part = [0, 0, width, height] as const
    const buffer = this.#buffer
    if (buffer) {
      const dimension = (size: number, maximum: number) => Math.min(maximum, Math.max(1, 2 ** Math.ceil(Math.log2(size))))
      if (buffer.canvas.width < width || buffer.canvas.height < height) {
        allocate(buffer, dimension(Math.max(width, buffer.canvas.width), output.canvas.width),
          dimension(Math.max(height, buffer.canvas.height), output.canvas.height))
      } else buffer.clearRect(...part)
      if (this.#edgeLayer) {
        buffer.globalAlpha = this.detail.edgeOpacity / 100
        buffer.drawImage(this.#edgeLayer.canvas, ...crop, ...part)
        buffer.globalAlpha = 1
        buffer.globalCompositeOperation = 'destination-out'
        buffer.drawImage(layer.canvas, ...crop, ...part)
        buffer.globalCompositeOperation = 'source-over'
      }
      // Read only the changed rectangle once per composite, never per dab.
      const compare = this.#mode === 'compare-density'
      const effects = this.#dualLayer || this.#grain || this.#boundary
      const direct = compare && !effects && !this.#edgeLayer
      const resolve = (image: ImageData, coverage: boolean, compareAlpha: boolean) => {
        const { data } = image
        const previous = compareAlpha ? (this.#baseline ?? output).getImageData(...crop).data : undefined
        const [red, green, blue] = this.#color
        for (let i = 0; i < data.length; i += 4) {
          if (coverage) {
            data[i + 3] = data[i] * data[i + 3] / 255
            data[i] = red
            data[i + 1] = green
            data[i + 2] = blue
          }
          if (!previous) continue
          data[i + 3] *= this.#compositeOpacity
          if (data[i + 3] <= previous[i + 3]) {
            data[i] = previous[i]
            data[i + 1] = previous[i + 1]
            data[i + 2] = previous[i + 2]
            data[i + 3] = previous[i + 3]
          }
        }
        buffer.putImageData(image, 0, 0)
      }
      if (this.#coverage || direct) resolve(layer.getImageData(...crop), this.#coverage, direct)
      else buffer.drawImage(layer.canvas, ...crop, ...part)
      if (this.#dualLayer) {
        const modes = { multiply: 'destination-in', subtract: 'destination-out', add: 'source-over', darken: 'source-atop' } as const
        buffer.globalCompositeOperation = modes[this.detail.dualMode]
        buffer.drawImage(this.#dualLayer.canvas, ...crop, ...part)
        buffer.globalCompositeOperation = 'source-over'
      }
      if (this.#grain) texture(buffer, this.#grain, scale, x - left, y - top, width, height)
      if (this.#boundary) {
        buffer.globalCompositeOperation = 'destination-in'
        buffer.imageSmoothingEnabled = this.detail.aa !== 'none'
        buffer.drawImage(this.#boundary, x - left, y - top, surface.width * scale, surface.height * scale)
        buffer.globalCompositeOperation = 'source-over'
      }
      if (compare && !direct) resolve(buffer.getImageData(...part), false, true)
    }
    output.save()
    output.resetTransform()
    if (this.#mode === 'compare-density') {
      // putImageData would bypass the active selection clip.
      output.globalCompositeOperation = 'source-over'
      output.globalAlpha = 1
      output.clearRect(...crop)
      output.drawImage(buffer!.canvas, ...part, ...crop)
      output.restore()
      return
    }
    if (this.#baseline) {
      output.globalCompositeOperation = 'source-over'
      output.globalAlpha = 1
      output.clearRect(...crop)
      output.drawImage(this.#baseline.canvas, ...crop, ...crop)
    }
    output.globalCompositeOperation = this.#mode
    output.globalAlpha = this.#compositeOpacity
    if (buffer) output.drawImage(buffer.canvas, ...part, ...crop)
    else output.drawImage(layer.canvas, ...crop, ...crop)
    output.restore()
  }

  release(): void {
    for (const stamp of [...this.#stamps, ...this.#edgeStamps]) stamp?.release()
    this.#dualStamp?.release()
    for (const context of [this.#layer, this.#baseline, this.#edgeLayer, this.#dualLayer, this.#buffer]) {
      if (context) allocate(context, 0, 0)
    }
    for (const canvas of [this.#grain?.canvas, this.#dabGrain?.canvas, this.#dualGrain?.canvas, this.#boundary]) {
      if (canvas) canvas.width = 0
    }
  }
}

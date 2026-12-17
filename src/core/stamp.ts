import type { BrushTip, detailDefaults } from '../contract.js'

type Detail = typeof detailDefaults

export function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(value, max))
}

export function allocate(context: CanvasRenderingContext2D, width: number, height: number): void {
  const { canvas } = context
  if (width < canvas.width) canvas.width = width
  if (height !== canvas.height) canvas.height = height
  if (width !== canvas.width) canvas.width = width
}

export function scratch(owner: Document, width = 1, height = 1, read = false): CanvasRenderingContext2D {
  const canvas = owner.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', read ? { willReadFrequently: true } : undefined)
  if (!context) throw new Error('Could not create a brush surface')
  return context
}

const radians = Math.PI / 180

export interface Grain {
  canvas: HTMLCanvasElement
  scale: number
  angle: number
}

function noise(x: number, y: number): number {
  let n = Math.imul(x + 137, 0x9e3779b1) ^ Math.imul(y + 413, 0x85ebca77)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae3d)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

export function grain(owner: Document, detail: Detail, material?: BrushTip, dual = false): Grain | undefined {
  const kind = dual && detail.texture === 'none' ? 'paper' : detail.texture
  const density = (dual ? detail.dualTexture : detail.textureDensity) / 100
  if (kind === 'none' || !density) return
  const tip = kind === 'material' ? material : undefined
  const width = tip?.width ?? 64
  const height = tip?.height ?? 64
  const context = scratch(owner, width, height)
  const image = context.createImageData(width, height)
  const alpha = tip && atob(tip.alpha)
  const contrast = detail.textureContrast > 0 ? 1 + detail.textureContrast / 25 : 1 + detail.textureContrast / 100
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const fine = noise(x, y)
      let value = fine
      if (alpha) value = alpha.charCodeAt(index) / 255
      else if (kind === 'canvas') value = 0.3 * fine + 0.35 * (x % 4 > 0 ? 1 : 0) + 0.35 * (y % 4 > 0 ? 1 : 0)
      else if (kind !== 'noise') value = 0.6 * fine + 0.4 * noise(Math.floor(x / 3), Math.floor(y / 3))
      if (detail.textureInvert) value = 1 - value
      value = clamp((value - 0.5) * contrast + 0.5 + detail.textureBrightness / 100)
      switch (detail.textureMode) {
        case 'height': value = value ** 2; break
        case 'overlay': value = value < 0.5 ? 2 * value ** 2 : 1 - 2 * (1 - value) ** 2; break
        case 'subtract': value = Math.max(0, value * 1.5 - 0.5); break
      }
      // Store the amount removed, so a dab can scale it with pressure.
      image.data[index * 4 + 3] = density * (1 - value) * 255
    }
  }
  context.putImageData(image, 0, 0)
  return { canvas: context.canvas, scale: detail.textureScale / 100, angle: detail.textureAngle * radians }
}

export function texture(
  target: CanvasRenderingContext2D, grain: Grain, scale: number, x: number, y: number, width: number, height: number,
  mask = false,
): void {
  const pattern = target.createPattern(grain.canvas, 'repeat')
  if (!pattern) return
  const cos = Math.cos(grain.angle) * scale * grain.scale
  const sin = Math.sin(grain.angle) * scale * grain.scale
  pattern.setTransform({ a: cos, b: sin, c: -sin, d: cos, e: x, f: y })
  target.save()
  target.globalCompositeOperation = mask ? 'source-over' : 'destination-out'
  target.fillStyle = pattern
  target.fillRect(0, 0, width, height)
  target.restore()
}

export interface StampOptions {
  shape: Detail['shape']
  hardness: number
  roundness: number
  aa: Detail['aa']
  tip?: BrushTip
  grain?: Grain
  dynamicGrain?: boolean
  coverage?: boolean
  diameter: number
}

export class Stamp {
  readonly width: number
  readonly height: number
  readonly #vector?: StampOptions['shape']
  readonly #mask?: HTMLCanvasElement
  readonly #tint?: CanvasRenderingContext2D
  readonly #smooth: boolean
  readonly #grainMask?: HTMLCanvasElement
  readonly #coverage: boolean
  #strength = 1
  #color?: string

  constructor(owner: Document, { shape, hardness, roundness, aa, tip, grain, diameter, dynamicGrain, coverage }: StampOptions) {
    const longestSide = tip ? Math.max(tip.width, tip.height) : 1
    this.#smooth = aa !== 'none'
    this.#coverage = !!coverage
    this.width = tip ? tip.width / longestSide : 1
    this.height = (tip ? tip.height / longestSide : 1) * roundness / 100
    // Solid geometric tips can be painted directly. Tinting a bitmap on each
    // jittered dab otherwise forces expensive copies between canvas surfaces.
    if (!tip && shape !== 'material' && !grain && hardness === 100 && aa === 'medium') {
      this.#vector = shape
      return
    }
    const size = Math.round(clamp(diameter * (aa === 'none' ? 1 : 2), 2, 256))
    const width = tip?.width ?? size
    const height = tip?.height ?? size
    const mask = scratch(owner, width, height)
    const image = mask.createImageData(width, height)
    const edge = { none: 0, weak: 0.6, medium: 1.3, strong: 2.6 }[aa] / Math.max(1, diameter)
    const soft = 1 - hardness / 100
    const alpha = tip && atob(tip.alpha)
    for (let y = 0; y < height; y++) {
      const v = Math.abs(2 * (y + 0.5) / height - 1)
      for (let x = 0; x < width; x++) {
        const index = y * width + x
        const u = Math.abs(2 * (x + 0.5) / width - 1)
        const distance = shape === 'square' ? Math.max(u, v) : shape === 'diamond' ? u + v : Math.hypot(u, v)
        const value = alpha ? (alpha.charCodeAt(index) / 255) ** (1 + soft * 2) :
          edge || soft ? clamp((1 - distance) / (edge + soft)) : Number(distance <= 1)
        image.data[index * 4 + 3] = value * 255
      }
    }
    mask.putImageData(image, 0, 0)
    if (grain) {
      const scale = Math.max(width, height) / Math.max(1, diameter)
      if (dynamicGrain) {
        // Resample the tile once, even when each stamp has a unique pressure.
        const pattern = scratch(owner, width, height)
        texture(pattern, grain, scale, 0, 0, width, height, true)
        this.#grainMask = pattern.canvas
      } else texture(mask, grain, scale, 0, 0, width, height)
    }
    this.#mask = mask.canvas
    this.#tint = scratch(owner, width, height, this.#coverage)
  }

  draw(
    context: CanvasRenderingContext2D, color: string, alpha: number, x: number, y: number,
    width: number, height: number, angle: number, flipX = false, flipY = false, strength = 1,
  ): void {
    if (alpha <= 0 || width <= 0 || height <= 0) return
    if (this.#coverage) {
      // On the Lighten layer, red stores coverage. Draw opaque masks so
      // repeated translucent marks keep the maximum instead of piling up.
      color = `rgb(${Math.round(clamp(alpha) * 255)},0,0)`
      alpha = 1
    }
    if (this.#vector) {
      context.save()
      context.globalAlpha = clamp(alpha)
      context.fillStyle = color
      // Keep the path local to the dab. Chromium can rasterize a rotated
      // ellipse at sheet coordinates differently across canvas flushes.
      context.translate(x, y)
      if (angle) context.rotate(angle)
      context.beginPath()
      if (this.#vector === 'round') {
        context.ellipse(0, 0, width / 2, height / 2, 0, 0, 2 * Math.PI)
      } else if (this.#vector === 'diamond') {
        context.moveTo(0, -height / 2)
        context.lineTo(width / 2, 0)
        context.lineTo(0, height / 2)
        context.lineTo(-width / 2, 0)
        context.closePath()
      } else context.rect(-width / 2, -height / 2, width, height)
      context.fill()
      context.restore()
      return
    }
    if (!this.#tint || !this.#mask) return
    if (color !== this.#color || strength !== this.#strength) {
      const tint = this.#tint
      tint.clearRect(0, 0, tint.canvas.width, tint.canvas.height)
      tint.globalCompositeOperation = 'source-over'
      tint.drawImage(this.#mask, 0, 0)
      tint.globalCompositeOperation = 'source-in'
      tint.fillStyle = color
      tint.fillRect(0, 0, tint.canvas.width, tint.canvas.height)
      if (this.#grainMask) {
        tint.globalCompositeOperation = 'destination-out'
        tint.globalAlpha = strength
        tint.drawImage(this.#grainMask, 0, 0)
        tint.globalAlpha = 1
      }
      if (this.#coverage) {
        tint.globalCompositeOperation = 'destination-over'
        tint.fillStyle = '#000'
        tint.fillRect(0, 0, tint.canvas.width, tint.canvas.height)
      }
      this.#strength = strength
      this.#color = color
    }
    context.save()
    context.globalAlpha = clamp(alpha)
    context.imageSmoothingEnabled = this.#smooth
    context.translate(x, y)
    context.rotate(angle)
    if (flipX || flipY) context.scale(flipX ? -1 : 1, flipY ? -1 : 1)
    context.drawImage(this.#tint.canvas, -width / 2, -height / 2, width, height)
    context.restore()
  }

  release(): void {
    if (this.#mask) this.#mask.width = 0
    if (this.#grainMask) this.#grainMask.width = 0
    if (this.#tint) this.#tint.canvas.width = 0
  }
}

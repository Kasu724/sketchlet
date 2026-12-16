import { surface } from '../contract.js'
import type { ExportOptions } from '../contract.js'
import { hexColor, isRecord } from './model.js'
import type { LayerStack } from './layers.js'
import { Compositor } from './compositor.js'
import type { PackedStroke } from './model.js'
import { resizeCanvas } from './render.js'

const maxPixels = 4_000_000

interface PngOptions {
  width: number
  height: number
  background: string | undefined
}

export function readExportOptions(options: ExportOptions): PngOptions {
  if (!isRecord(options)) throw new TypeError('Invalid Sketchlet PNG options')
  const { width: requestedWidth, height: requestedHeight, background } = options
  const useDefaultSize = requestedWidth === undefined && requestedHeight === undefined
  const width = useDefaultSize ? surface.width : requestedWidth
  const height = useDefaultSize ? surface.height : requestedHeight
  if (typeof width !== 'number' || typeof height !== 'number'
    || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0
    || width > surface.width * 2 || height > surface.height * 2
    || width * 3 !== height * 4 || width * height > maxPixels) {
    throw new RangeError('Sketchlet PNG dimensions must be 4:3 and within the pixel limit')
  }

  if (background === undefined || background === 'transparent') return { width, height, background }
  const color = hexColor(background)
  if (!color) throw new TypeError('Sketchlet PNG background must be transparent or a six-digit hex color')
  return { width, height, background: color }
}

function hasVisibleInk(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height)
  for (let offset = 3; offset < data.length; offset += 4) {
    if (data[offset] !== 0) return true
  }
  return false
}

export function renderPng(
  owner: Document, stack: LayerStack, active: PackedStroke | undefined, options: PngOptions,
): Promise<Blob>
export function renderPng(
  owner: Document, stack: LayerStack, active: PackedStroke | undefined, options: PngOptions,
  skipEmpty: boolean,
): Promise<Blob | null>
export async function renderPng(
  owner: Document, stack: LayerStack, active: PackedStroke | undefined,
  { width, height, background }: PngOptions, skipEmpty = false,
): Promise<Blob | null> {
  const canvas = owner.createElement('canvas')
  try {
    resizeCanvas(canvas, width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Sketchlet could not create a 2D context for PNG export')
    const renderer = new Compositor(context)
    try { renderer.replay(stack, active) } finally { renderer.release() }
    if (skipEmpty && !hasVisibleInk(context, width, height)) return null
    const color = background ?? (stack.paperOpacity ? '#ffffff' : undefined)
    if (color && color !== 'transparent') {
      context.globalAlpha = background === undefined ? stack.paperOpacity / 100 : 1
      context.globalCompositeOperation = 'destination-over'
      context.fillStyle = color
      context.fillRect(0, 0, surface.width, surface.height)
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Sketchlet could not encode a PNG'))
      }, 'image/png')
    })
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

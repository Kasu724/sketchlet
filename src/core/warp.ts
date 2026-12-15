import { surface } from '../contract.js'
import type { Box, Point, Quad } from './region.js'
import { resizeCanvas } from './render.js'

interface Projection {
  x: number
  y: number
  scale: number
  width: number
  height: number
}

interface Mapping {
  // Forward linear terms, followed by the projective denominator.
  a: number
  b: number
  c: number
  d: number
  g: number
  h: number
  // Inverse terms in coordinates relative to the first destination corner.
  uX: number
  uY: number
  vX: number
  vY: number
  wX: number
  wY: number
  translation?: [number, number]
}

const intrinsic: Projection = { ...surface, x: 0, y: 0, scale: 1 }

function mapping(box: Box, [first, second, third, fourth]: Quad): Mapping | undefined {
  const [x, y] = first
  const rightX = second[0] - x
  const rightY = second[1] - y
  const bottomX = fourth[0] - x
  const bottomY = fourth[1] - y
  const oppositeX = third[0] - x
  const oppositeY = third[1] - y
  const size = Math.max(Math.abs(rightX), Math.abs(rightY), Math.abs(bottomX), Math.abs(bottomY),
    Math.abs(oppositeX), Math.abs(oppositeY))
  if (!Number.isFinite(size) || !size || !(box.width > 0 && box.height > 0)
    || !Number.isFinite(box.x + box.y + box.width + box.height)) return

  // Map the unit square (u, v) to the destination quad, with its top-left corner as the origin.
  const deltaX = oppositeX - rightX - bottomX
  const deltaY = oppositeY - rightY - bottomY
  const tolerance = 1e-10 * size
  const areaTolerance = 1e-10 * size ** 2
  let g = 0
  let h = 0
  if (Math.abs(deltaX) > tolerance || Math.abs(deltaY) > tolerance) {
    const x1 = rightX - oppositeX
    const y1 = rightY - oppositeY
    const x2 = bottomX - oppositeX
    const y2 = bottomY - oppositeY
    const determinant = x1 * y2 - x2 * y1
    if (Math.abs(determinant) <= areaTolerance) return
    g = (deltaX * y2 - x2 * deltaY) / determinant
    h = (x1 * deltaY - deltaX * y1) / determinant
    // A pole inside the square means the quad folded over itself.
    if (Math.min(1 + g, 1 + h, 1 + g + h) <= 0) return
  }
  const a = rightX * (1 + g)
  const b = rightY * (1 + g)
  const c = bottomX * (1 + h)
  const d = bottomY * (1 + h)
  const determinant = a * d - b * c
  if (!Number.isFinite(determinant) || Math.abs(determinant) <= areaTolerance) return
  const uX = d / determinant
  const uY = -c / determinant
  const vX = -b / determinant
  const vY = a / determinant
  const wX = -g * uX - h * vX
  const wY = -g * uY - h * vY
  const translation = !g && !h && Math.abs(a - box.width) <= tolerance && Math.abs(b) <= tolerance
    && Math.abs(c) <= tolerance && Math.abs(d - box.height) <= tolerance
    ? [x - box.x, y - box.y] satisfies [number, number] : undefined
  return { a, b, c, d, g, h, uX, uY, vX, vY, wX, wY, translation }
}

// Project the contour with the same homography used to resample its pixels.
export function projectSelection(box: Box, quad: Quad) {
  const map = mapping(box, quad)
  return ([x, y]: Point): Point => {
    if (!map) return [x, y]
    const u = (x - box.x) / box.width
    const v = (y - box.y) / box.height
    const w = 1 + map.g * u + map.h * v
    return [
      quad[0][0] + (map.a * u + map.c * v) / w,
      quad[0][1] + (map.b * u + map.d * v) / w,
    ]
  }
}

function clippedBounds(left: number, top: number, right: number, bottom: number, fit: Projection): Box {
  const x = Math.floor(fit.x + Math.max(0, left) * fit.scale)
  const y = Math.floor(fit.y + Math.max(0, top) * fit.scale)
  const width = Math.min(fit.width, Math.ceil(fit.x + Math.min(surface.width, right) * fit.scale)) - x
  const height = Math.min(fit.height, Math.ceil(fit.y + Math.min(surface.height, bottom) * fit.scale)) - y
  return { x, y, width, height }
}

function sourceBounds(box: Box, fit = intrinsic): Box {
  return clippedBounds(box.x, box.y, box.x + box.width, box.y + box.height, fit)
}

function targetBounds(quad: Quad, fit = intrinsic): Box {
  const xs = quad.map(([x]) => x)
  const ys = quad.map(([, y]) => y)
  return clippedBounds(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), fit)
}

function copyMask(mask: Uint8Array, result: Uint8Array, bounds: Box, dx: number, dy: number): void {
  const left = Math.max(bounds.x, -dx)
  const right = Math.min(bounds.x + bounds.width, surface.width - dx)
  const top = Math.max(bounds.y, -dy)
  const bottom = Math.min(bounds.y + bounds.height, surface.height - dy)
  if (right <= left) return
  const delta = dx + dy * surface.width
  for (let y = top; y < bottom; y++) {
    const start = y * surface.width + left
    result.set(mask.subarray(start, start + right - left), start + delta)
  }
}

function coverageEdges(quad: Quad, orientation: number) {
  return quad.map(([x, y], i) => {
    const [nextX, nextY] = quad[(i + 1) % 4]
    const dx = nextX - x
    const dy = nextY - y
    const scale = orientation / (Math.abs(dx) + Math.abs(dy))
    const nx = -dy * scale
    const ny = dx * scale
    return { nx, ny, constant: 0.5 - nx * x - ny * y }
  })
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function warpMask(mask: Uint8Array, box: Box, quad: Quad): Uint8Array {
  const map = mapping(box, quad)
  if (!map || (map.translation?.[0] === 0 && map.translation[1] === 0)) return mask.slice()
  const result = new Uint8Array(mask.length)
  const bounds = sourceBounds(box)
  if (bounds.width <= 0 || bounds.height <= 0) return result
  const shift = map.translation
  if (shift && shift.every(Number.isInteger)) {
    copyMask(mask, result, bounds, shift[0], shift[1])
    return result
  }

  const target = targetBounds(quad)
  const [originX, originY] = quad[0]
  const { uX, uY, vX, vY, wX, wY } = map
  const right = bounds.x + bounds.width
  const bottom = bounds.y + bounds.height
  const [first, second, third, fourth] = coverageEdges(quad, Math.sign(map.a * map.d - map.b * map.c))
  const minX = Math.floor(box.x)
  const minY = Math.floor(box.y)
  const maxX = Math.ceil(box.x + box.width) - 1
  const maxY = Math.ceil(box.y + box.height) - 1
  for (let y = target.y; y < target.y + target.height; y++) {
    const centerY = y + 0.5
    const dy = centerY - originY
    const uBase = uY * dy
    const vBase = vY * dy
    const wBase = 1 + wY * dy
    const firstBase = first.ny * centerY + first.constant
    const secondBase = second.ny * centerY + second.constant
    const thirdBase = third.ny * centerY + third.constant
    const fourthBase = fourth.ny * centerY + fourth.constant
    for (let x = target.x; x < target.x + target.width; x++) {
      const centerX = x + 0.5
      const dx = centerX - originX
      const w = wBase + wX * dx
      if (w <= 0) continue
      // Antialias in destination pixels so magnification doesn't feather the quad's edges.
      const coverage = clamp(firstBase + first.nx * centerX, 0, 1) * clamp(secondBase + second.nx * centerX, 0, 1)
        * clamp(thirdBase + third.nx * centerX, 0, 1) * clamp(fourthBase + fourth.nx * centerX, 0, 1)
      if (!coverage) continue
      const px = clamp(box.x + box.width * (uBase + uX * dx) / w - 0.5, minX, maxX)
      const py = clamp(box.y + box.height * (vBase + vX * dx) / w - 0.5, minY, maxY)
      const ix = Math.floor(px)
      const iy = Math.floor(py)
      if (ix < bounds.x - 1 || ix >= right || iy < bounds.y - 1 || iy >= bottom) continue
      const fx = px - ix
      const fy = py - iy
      const row = iy * surface.width + ix
      const nextRow = row + surface.width
      const west = ix >= bounds.x
      const east = ix + 1 < right
      const north = iy >= bounds.y
      const south = iy + 1 < bottom
      const a = west && north ? mask[row] : 0
      const b = east && north ? mask[row + 1] : 0
      const c = west && south ? mask[nextRow] : 0
      const d = east && south ? mask[nextRow + 1] : 0
      const alpha = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
      result[y * surface.width + x] = Math.round(alpha * coverage)
    }
  }
  return result
}

function drawingPlane(source: HTMLCanvasElement, width: number, height: number, willReadFrequently = false) {
  const canvas = source.ownerDocument.createElement('canvas')
  resizeCanvas(canvas, width, height)
  const context = canvas.getContext('2d', { willReadFrequently })
  if (!context) throw new Error('Could not create a transform surface')
  return context
}

function selectionPlane(
  source: HTMLCanvasElement, mask: Uint8Array, bounds: Box, fit: Projection, perspective: boolean,
) {
  const plane = drawingPlane(source, bounds.width, bounds.height, perspective && fit.scale === 1)
  const pixels = plane.createImageData(bounds.width, bounds.height)
  let alpha = 3
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    const start = y * surface.width + bounds.x
    for (let x = start; x < start + bounds.width; x++, alpha += 4) pixels.data[alpha] = mask[x]
  }
  plane.putImageData(pixels, 0, 0)
  const x = fit.x + bounds.x * fit.scale
  const y = fit.y + bounds.y * fit.scale
  const width = bounds.width * fit.scale
  const height = bounds.height * fit.scale
  const crop = sourceBounds(bounds, fit)
  if (fit.scale === 1 && x === crop.x && y === crop.y) return { context: plane, crop }
  const context = drawingPlane(source, crop.width, crop.height, perspective)
  context.drawImage(plane.canvas, x - crop.x, y - crop.y, width, height)
  resizeCanvas(plane.canvas, 0, 0)
  return { context, crop }
}

function drawPerspective(
  output: CanvasRenderingContext2D, selected: CanvasRenderingContext2D, crop: Box,
  box: Box, quad: Quad, fit: Projection, map: Mapping, preview: boolean,
): void {
  const target = targetBounds(quad, fit)
  if (target.width <= 0 || target.height <= 0) return
  // Bound CPU resampling during a drag. Commits and exports always use all pixels.
  const ratio = preview ? Math.min(1, Math.sqrt(480000 / (target.width * target.height))) : 1
  const columns = Math.ceil(target.width * ratio), rows = Math.ceil(target.height * ratio)
  const stepX = target.width / columns, stepY = target.height / rows
  const layer = drawingPlane(output.canvas, columns, rows)
  const data = selected.getImageData(0, 0, crop.width, crop.height).data
  const image = layer.createImageData(columns, rows)
  const { uX, uY, vX, vY, wX, wY } = map
  const originX = fit.x + quad[0][0] * fit.scale
  const originY = fit.y + quad[0][1] * fit.scale
  const sourceX = fit.x + box.x * fit.scale - crop.x - 0.5
  const sourceY = fit.y + box.y * fit.scale - crop.y - 0.5
  const width = box.width * fit.scale
  const height = box.height * fit.scale
  let offset = 0
  for (let y = 0; y < rows; y++) {
    const dy = target.y + (y + 0.5) * stepY - originY
    const uBase = uY * dy
    const vBase = vY * dy
    const wBase = fit.scale + wY * dy
    for (let x = 0; x < columns; x++, offset += 4) {
      const dx = target.x + (x + 0.5) * stepX - originX
      const w = wBase + wX * dx
      if (w <= 0) continue
      const u = (uBase + uX * dx) / w
      const v = (vBase + vX * dx) / w
      // The canvas clip supplies coverage at the quad edge. Clamp to the cutout's edge texels.
      const sx = clamp(sourceX + width * u, 0, crop.width - 1)
      const sy = clamp(sourceY + height * v, 0, crop.height - 1)
      const ix = Math.floor(sx)
      const iy = Math.floor(sy)
      const fx = sx - ix
      const fy = sy - iy
      const a = 4 * (iy * crop.width + ix)
      const b = fx ? a + 4 : a
      const c = fy ? a + 4 * crop.width : a
      const d = fx ? c + 4 : c
      // Interpolate premultiplied colors so transparent edges keep the ink's color.
      const wa = data[a + 3] * (1 - fx) * (1 - fy)
      const wb = data[b + 3] * fx * (1 - fy)
      const wc = data[c + 3] * (1 - fx) * fy
      const wd = data[d + 3] * fx * fy
      const alpha = wa + wb + wc + wd
      if (!alpha) continue
      image.data[offset + 3] = alpha
      for (let channel = 0; channel < 3; channel++) {
        image.data[offset + channel] =
          (data[a + channel] * wa + data[b + channel] * wb + data[c + channel] * wc + data[d + channel] * wd) / alpha
      }
    }
  }
  layer.putImageData(image, 0, 0)
  output.beginPath()
  for (const [x, y] of quad) output.lineTo(fit.x + x * fit.scale, fit.y + y * fit.scale)
  output.closePath()
  output.clip()
  output.drawImage(layer.canvas, target.x, target.y, target.width, target.height)
  resizeCanvas(layer.canvas, 0, 0)
}

export function warp(source: HTMLCanvasElement, mask: Uint8Array, box: Box, quad: Quad, preview = false): HTMLCanvasElement {
  const { width, height } = source
  const output = drawingPlane(source, width, height)
  if (!width || !height) return output.canvas
  output.drawImage(source, 0, 0)

  const map = mapping(box, quad)
  if (!map || (map.translation?.[0] === 0 && map.translation[1] === 0)) return output.canvas
  const bounds = sourceBounds(box)
  if (bounds.width <= 0 || bounds.height <= 0) return output.canvas
  // Match the renderer's centered, uniform fit into the canvas backing store.
  const scale = Math.min(width / surface.width, height / surface.height)
  const fit = { width, height, scale, x: (width - surface.width * scale) / 2, y: (height - surface.height * scale) / 2 }

  const perspective = !!(map.g || map.h)
  const { context: selected, crop } = selectionPlane(source, mask, bounds, fit, perspective)
  output.globalCompositeOperation = 'destination-out'
  output.drawImage(selected.canvas, crop.x, crop.y)
  output.globalCompositeOperation = 'source-over'
  selected.globalCompositeOperation = 'source-in'
  selected.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height)

  output.save()
  if (width * surface.height !== height * surface.width) {
    output.beginPath()
    output.rect(fit.x, fit.y, surface.width * scale, surface.height * scale)
    output.clip()
  }
  if (map.translation) {
    output.drawImage(selected.canvas, crop.x + map.translation[0] * scale, crop.y + map.translation[1] * scale)
  } else if (!perspective) {
    const a = map.a / box.width
    const b = map.b / box.width
    const c = map.c / box.height
    const d = map.d / box.height
    const x = fit.x + box.x * scale
    const y = fit.y + box.y * scale
    output.setTransform(a, b, c, d, fit.x + quad[0][0] * scale - a * x - c * y,
      fit.y + quad[0][1] * scale - b * x - d * y)
    output.drawImage(selected.canvas, crop.x, crop.y)
  } else {
    drawPerspective(output, selected, crop, box, quad, fit, map, preview)
  }
  output.restore()
  resizeCanvas(selected.canvas, 0, 0)
  return output.canvas
}

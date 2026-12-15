import { surface } from '../contract.js'

export type Point = [number, number]
export type Quad = [Point, Point, Point, Point]
export type Box = { x: number; y: number; width: number; height: number }

export function corners({ x, y, width, height }: Box): Quad {
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
}

export function maskBounds(mask: Uint8Array): Box | undefined {
  let left: number = surface.width, right = -1
  const first = mask.findIndex(alpha => alpha !== 0)
  if (first < 0) return
  const top = Math.floor(first / surface.width)
  let last = mask.length - 1
  while (!mask[last]) last--
  const bottom = Math.floor(last / surface.width)
  for (let y = top; y <= bottom; y++) {
    const row = y * surface.width
    for (let x = 0; x < left; x++) if (mask[row + x]) { left = x; break }
    for (let x = surface.width - 1; x > right; x--) if (mask[row + x]) { right = x; break }
  }
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

export function packMask(mask: Uint8Array, budget: number): Uint32Array | undefined {
  const runs: number[] = []
  for (let i = 0; i < mask.length;) {
    const start = i, alpha = mask[i++]
    if (!alpha) continue
    if (runs.length >= budget * 3) return
    while (i % surface.width && mask[i] === alpha) i++
    runs.push(start, i - start, alpha)
  }
  if (runs.length) return new Uint32Array(runs)
}

export function unpackMask(runs: Uint32Array) {
  const mask = new Uint8Array(surface.width * surface.height)
  for (let i = 0; i < runs.length; i += 3) mask.fill(runs[i + 2], runs[i], runs[i] + runs[i + 1])
  return mask
}

export interface RegionOptions {
  tolerance: number
  gap: number
  expand: number
  antialias: boolean
  connected: boolean
  target: 'transparent' | 'translucent' | 'all'
}

const solid = 0
const open = 1
const bridge = 2

const enclosed = 1
const escaped = 2
const outline = 3

function setting(value: number, minimum: number, maximum: number): number {
  return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, Math.round(value))) : 0
}

function matcher(data: Uint8ClampedArray, tolerance: number): (first: number, second: number) => boolean {
  if (tolerance === 0) {
    return (first, second) => {
      const a = first * 4
      const b = second * 4
      return data[a + 3] === data[b + 3] && (data[a + 3] === 0 || (
        data[a] === data[b] && data[a + 1] === data[b + 1] && data[a + 2] === data[b + 2]
      ))
    }
  }
  if (tolerance === 255) return () => true

  // Compare visible premultiplied colors so hidden RGB in transparent pixels has no effect.
  const colorTolerance = tolerance * 255
  return (first, second) => {
    const a = first * 4
    const b = second * 4
    const alphaA = data[a + 3]
    const alphaB = data[b + 3]
    return Math.abs(alphaA - alphaB) <= tolerance && (
      Math.abs(data[a] * alphaA - data[b] * alphaB) <= colorTolerance &&
      Math.abs(data[a + 1] * alphaA - data[b + 1] * alphaB) <= colorTolerance &&
      Math.abs(data[a + 2] * alphaA - data[b + 2] * alphaB) <= colorTolerance
    )
  }
}

function closeGaps(area: Uint8Array, width: number, height: number, gap: number): void {
  const scan = (start: number, step: number, length: number) => {
    let run = 0
    for (let offset = 0, index = start; offset < length; offset++, index += step) {
      if (area[index] !== solid) {
        run++
        continue
      }
      // Require the bounding ink to continue on both sides. A short space between
      // isolated pixels or the opposite edges of a thin contour is still a region.
      if (run > 0 && run <= gap && offset > run + 1 && offset + 1 < length &&
          area[index - (run + 2) * step] === solid && area[index + step] === solid) {
        for (let i = 1; i <= run; i++) area[index - i * step] = bridge
      }
      run = 0
    }
  }
  for (let y = 0; y < height; y++) scan(y * width, 1, width)
  for (let x = 0; x < width; x++) scan(x, width, height)
  for (let x = 0; x < width; x++) {
    scan(x, width + 1, Math.min(width - x, height))
    scan(x, width - 1, Math.min(x + 1, height))
  }
  for (let y = 1; y < height; y++) {
    scan(y * width, width + 1, Math.min(width, height - y))
    scan(y * width + width - 1, width - 1, Math.min(width, height - y))
  }
}

function bucket(
  data: Uint8ClampedArray, width: number, height: number, seed: number,
  mask: Uint8Array, tolerance: number, gap: number, connected: boolean,
): void {
  const matches = matcher(data, tolerance)
  if (!connected) {
    for (let i = 0; i < mask.length; i++) {
      if (matches(seed, i)) mask[i] = 255
    }
    return
  }

  const area = new Uint8Array(mask.length)
  for (let i = 0; i < area.length; i++) {
    if (matches(seed, i)) area[i] = open
  }
  if (gap > 0) closeGaps(area, width, height, gap)
  const queue = new Uint32Array(mask.length)
  let end = 1
  const visit = (index: number) => {
    if (area[index] !== open || mask[index]) return
    queue[end++] = index
    mask[index] = 255
  }
  queue[0] = seed
  mask[seed] = 255
  for (let head = 0; head < end; head++) {
    const index = queue[head]
    const x = index % width
    if (x > 0) visit(index - 1)
    if (x + 1 < width) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index + width < mask.length) visit(index + width)
  }
}

function enclose(
  data: Uint8ClampedArray, width: number, height: number, lasso: Uint8Array,
  mask: Uint8Array, tolerance: number, gap: number, target: RegionOptions['target'],
): (index: number) => boolean {
  const all = target === 'all'
  const threshold = target === 'translucent' ? 254 : Math.min(254, tolerance)
  const area = new Uint8Array(mask.length)
  for (let i = 0; i < area.length; i++) {
    if (data[4 * i + 3] <= threshold) area[i] = open
  }
  if (gap > 0) closeGaps(area, width, height, gap)

  const matches = matcher(data, tolerance)
  const labels = new Uint32Array(mask.length)
  const states = new Uint8Array(mask.length + 1)
  const queue = new Uint32Array(mask.length)
  // Bounds distinguish an ink component surrounding a cavity from an ordinary solid patch.
  const upper = all ? new Uint32Array(mask.length + 1) : null
  const lower = all ? new Uint32Array(mask.length + 1) : null
  let end = 0
  let label = 0
  let current = 0
  let crossesLasso = false
  const eligible = (index: number) => all ? area[index] !== bridge : area[index] === open
  const visit = (index: number) => {
    if (labels[index] || !eligible(index) || (all && !matches(current, index))) return
    if (!lasso[index]) {
      crossesLasso = true
      return
    }
    labels[index] = label
    queue[end++] = index
  }
  for (let start = 0; start < mask.length; start++) {
    if (!lasso[start] || labels[start] || !eligible(start)) continue
    label++
    end = 1
    crossesLasso = false
    labels[start] = label
    queue[0] = start
    let left = width
    let top = height
    let right = 0
    let bottom = 0
    for (let head = 0; head < end; head++) {
      current = queue[head]
      const x = current % width
      if (x > 0) visit(current - 1)
      if (x + 1 < width) visit(current + 1)
      if (current >= width) visit(current - width)
      if (current + width < mask.length) visit(current + width)
      if (all) {
        const y = (current - x) / width
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
    }
    states[label] = crossesLasso ? escaped : enclosed
    if (upper && lower) {
      upper[label] = top * width + left
      lower[label] = bottom * width + right
    }
  }

  if (upper && lower) {
    const wraps = (outer: number, inner: number) => states[inner] !== escaped && inner !== 0 && (
      upper[outer] % width < upper[inner] % width && lower[outer] % width > lower[inner] % width &&
      upper[outer] < upper[inner] && lower[outer] > lower[inner]
    )
    for (let i = 0; i < labels.length; i++) {
      const outer = labels[i]
      if (states[outer] !== enclosed || data[4 * i + 3] === 0) continue
      const x = i % width
      if ((x > 0 && wraps(outer, labels[i - 1])) || (x + 1 < width && wraps(outer, labels[i + 1])) ||
          (i >= width && wraps(outer, labels[i - width])) || (i + width < mask.length && wraps(outer, labels[i + width]))) {
        states[outer] = outline
      }
    }
  }

  for (let i = 0; i < mask.length; i++) {
    if (states[labels[i]] === enclosed) mask[i] = 255
  }
  // Keep lasso edges and the original ink barriers intact while growing or smoothing the fill.
  return (index) => lasso[index] !== 0 && states[labels[index]] !== outline && (
    all || area[index] !== solid || data[4 * index + 3] < 255
  )
}

function resizeMask(
  mask: Uint8Array, width: number, amount: number, canAdd: (index: number) => boolean,
): void {
  const grow = amount > 0
  const limit = Math.abs(amount) * 3
  const distance = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) distance[i] = Boolean(mask[i]) === grow ? 0 : 255

  // A two-pass chamfer distance gives circular growth/shrink with bounded work at any radius.
  for (let i = 0; i < distance.length; i++) {
    if (distance[i] === 0) continue
    const x = i % width
    let value = distance[i]
    if (x > 0) value = Math.min(value, distance[i - 1] + 3)
    else if (!grow) value = Math.min(value, 3)
    if (i >= width) {
      const above = i - width
      value = Math.min(value, distance[above] + 3)
      if (x > 0) value = Math.min(value, distance[above - 1] + 4)
      if (x + 1 < width) value = Math.min(value, distance[above + 1] + 4)
    } else if (!grow) value = Math.min(value, 3)
    distance[i] = value
  }
  for (let i = distance.length - 1; i >= 0; i--) {
    if (distance[i] === 0) continue
    const x = i % width
    let value = distance[i]
    if (x + 1 < width) value = Math.min(value, distance[i + 1] + 3)
    else if (!grow) value = Math.min(value, 3)
    if (i + width < distance.length) {
      const below = i + width
      value = Math.min(value, distance[below] + 3)
      if (x > 0) value = Math.min(value, distance[below - 1] + 4)
      if (x + 1 < width) value = Math.min(value, distance[below + 1] + 4)
    } else if (!grow) value = Math.min(value, 3)
    distance[i] = value
  }

  for (let i = 0; i < mask.length; i++) {
    if (distance[i] <= limit && (!grow || canAdd(i))) mask[i] = grow ? 255 : 0
  }
}

function smooth(mask: Uint8Array, width: number, canAdd: (index: number) => boolean): Uint8Array {
  const result = mask.slice()
  for (let i = 0; i < mask.length; i++) {
    const x = i % width
    const value = mask[i]
    // A pixel on both a horizontal and a vertical edge has fractional corner coverage.
    if (((x > 0 && mask[i - 1] !== value) || (x + 1 < width && mask[i + 1] !== value)) &&
        ((i >= width && mask[i - width] !== value) || (i + width < mask.length && mask[i + width] !== value))) {
      if (value) result[i] = 207
      else if (canAdd(i)) result[i] = 48
    }
  }
  return result
}

export function region(
  data: Uint8ClampedArray, width: number, height: number, seed: number | Uint8Array, options: RegionOptions,
): Uint8Array {
  const size = width * height
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
      !Number.isSafeInteger(size) || size * 4 !== data.length) throw new RangeError('Invalid region dimensions')
  if (typeof seed !== 'number' && seed.length !== size) throw new RangeError('Invalid enclosure mask dimensions')

  const mask = new Uint8Array(size)
  const tolerance = Math.floor(setting(options.tolerance, 0, 100) * 255 / 100)
  const gap = setting(options.gap, 0, 5)
  const expand = setting(options.expand, -10, 10)
  let canAdd = (_index: number) => true
  if (typeof seed === 'number') {
    if (!Number.isInteger(seed) || seed < 0 || seed >= size) return mask
    bucket(data, width, height, seed, mask, tolerance, gap, options.connected)
  } else {
    canAdd = enclose(data, width, height, seed, mask, tolerance, gap, options.target)
  }
  if (expand !== 0) resizeMask(mask, width, expand, canAdd)
  return options.antialias ? smooth(mask, width, canAdd) : mask
}

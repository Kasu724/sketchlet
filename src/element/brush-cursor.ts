import { surface, type BrushPreset, type BrushTip } from '../contract.js'
import { orientation } from '../core/input.js'
import { lassoPath } from './selection-tool.js'
import type { Navigation } from './navigation.js'

const contours = new WeakMap<BrushTip, string>()
const ellipse = 'M-50 0a50 50 0 1 0 100 0a50 50 0 1 0 -100 0'
const shapes = {
  round: ellipse, square: 'M-50 -50h100v100h-100Z', diamond: 'M0 -50L50 0 0 50 -50 0Z',
}

// Trace a bounded grid once per mask. Marching squares keeps holes and
// detached islands visible without reading back pixels from the drawing.
function contour(tip: BrushTip) {
  const cached = contours.get(tip)
  if (cached) return cached
  const alpha = atob(tip.alpha)
  const { width, height } = tip
  const cols = Math.min(64, width), rows = Math.min(64, height)
  const ink = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return 0
    const i = Math.floor((y + .5) * height / rows) * width + Math.floor((x + .5) * width / cols)
    return Number(alpha.charCodeAt(i) >= 64)
  }
  let path = ''
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const a = ink(x - 1, y - 1), b = ink(x, y - 1), c = ink(x, y), d = ink(x - 1, y)
      if (a === b && b === c && c === d) continue
      const edges = []
      if (a !== b) edges.push([x, y - .5])
      if (b !== c) edges.push([x + .5, y])
      if (c !== d) edges.push([x, y + .5])
      if (d !== a) edges.push([x - .5, y])
      for (const [index, [u, v]] of edges.entries()) {
        path += (index % 2 ? 'L' : 'M') + (100 * u / cols - 50).toFixed(2) + ' ' + (100 * v / rows - 50).toFixed(2)
      }
    }
  }
  contours.set(tip, path || ellipse)
  return path || ellipse
}

const crosshair = 'M-11 0h5M6 0h5M0 -11v5M0 6v5M-1 0h2'
const centerMark = 'M-7 0h4M3 0h4M0 -7v4M0 3v4'

export function brushCursor(viewport: HTMLElement, nav: Navigation, current: () => BrushPreset, lasso: () => boolean) {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  root.setAttribute('class', 'brush-cursor')
  root.setAttribute('aria-hidden', 'true')
  root.innerHTML = `<g><path vector-effect="non-scaling-stroke"/>
    <path d="${centerMark}" transform="translate(.5 .5)"/></g>`
  // Draw the same geometry through complementary clips. This keeps even
  // antialiased tip edges one stroke wide where they cross the paper.
  const mat = root.cloneNode(true) as SVGSVGElement
  mat.setAttribute('class', 'cursor-mat')
  const layers = [mat, root].map(svg => ({
    svg, position: svg.querySelector('g')!, outline: svg.querySelector('path')!,
    center: svg.querySelector<SVGPathElement>('path:last-child')!,
  }))
  viewport.append(mat, root)

  function projectPaper() {
    const points = [[0, 0], [surface.width, 0], [surface.width, surface.height], [0, surface.height]]
      .map(([x, y]) => nav.project([x, y]).map(n => n + 'px').join(' '))
    const polygon = points.join(',')
    root.style.clipPath = `polygon(${polygon})`
    mat.style.clipPath = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${polygon},${points[0]})`
  }
  let lastPath = ''
  let lastTransform = ''
  let heading = 0
  let previous: { x: number; y: number } | undefined
  function draw(pointer?: PointerEvent) {
    if (!pointer) {
      previous = undefined
      root.style.display = mat.style.display = 'none'
      return
    }
    const rect = viewport.getBoundingClientRect()
    const x = pointer.clientX - rect.left, y = pointer.clientY - rect.top
    if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) {
      root.style.display = mat.style.display = 'none'
      return
    }
    const brush = current()
    const { detail } = brush
    const scale = nav.sheetWidth / surface.width
    const nominal = detail?.screenSize ? Math.max(.7, Math.min(2000, brush.size / scale)) : brush.size
    const diameter = nominal * scale
    const shape = detail?.spray ? 'round' : detail?.shape ?? (brush.tip ? 'material' : 'round')
    const tip = shape === 'material' ? brush.tip : undefined
    const longest = tip ? Math.max(tip.width, tip.height) : 1
    const width = diameter * (tip?.width ?? 1) / longest
    const height = diameter * (tip?.height ?? 1) / longest * (detail?.spray ? 1 : brush.roundness / 100)
    const selecting = nav.mode === 'selection'
    const loop = selecting && lasso()
    const tiny = !loop && (selecting || Math.round(diameter) < 5)
    const path = loop ? lassoPath : tiny ? crosshair :
      shape === 'material' ? (tip ? contour(tip) : ellipse) : shapes[shape]
    if (previous && (x !== previous.x || y !== previous.y)) {
      heading = Math.atan2(y - previous.y, x - previous.x) * 180 / Math.PI
    }
    previous = { x, y }
    const sx = nav.mirror ? -1 : 1, sy = nav.vertical ? -1 : 1
    const direction = detail?.angleMode === 'direction' || detail?.ribbon
      ? (heading - nav.angle) * sx * sy + (nav.mirror ? 180 : 0)
      : detail?.angleMode === 'pen' ? orientation(pointer, pointer.pointerType === 'pen').azimuth : 0
    const angle = brush.angle + direction
    const w = width / 100 * (detail?.flipX ? -1 : 1)
    const h = height / 100 * (detail?.flipY ? -1 : 1)
    const kind = loop ? 'lasso' : tiny ? 'crosshair' : shape
    const large = !selecting && Math.max(width, height) > Math.min(rect.width, rect.height)
    const position = tiny || large ? `translate(${Math.floor(pointer.clientX) - rect.left} ${Math.floor(pointer.clientY) - rect.top})`
      : `translate(${x} ${y})`
    // The tail of the loop is the point where the selection starts.
    const transform = loop ? 'translate(-3 -20)' : tiny ? 'translate(.5 .5)' :
      `rotate(${nav.angle}) scale(${sx} ${sy}) rotate(${angle}) scale(${w} ${h})`
    for (const layer of layers) {
      layer.svg.style.display = 'block'
      if (layer.svg.dataset.shape !== kind) layer.svg.dataset.shape = kind
      layer.position.setAttribute('transform', position)
      layer.center.style.display = large ? 'block' : 'none'
      if (lastPath !== path) layer.outline.setAttribute('d', path)
      if (lastTransform !== transform) layer.outline.setAttribute('transform', transform)
    }
    lastPath = path
    lastTransform = transform
  }
  return { draw, projectPaper }
}

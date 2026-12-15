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
  // Keep a contrasting rim on full-size brush outlines and the lasso only.
  root.innerHTML = `<path vector-effect="non-scaling-stroke" stroke="white" stroke-width="2.4" opacity=".8"/>
    <path vector-effect="non-scaling-stroke"/>`
  const outlines = root.querySelectorAll('path')
  const center = root.cloneNode(false) as SVGSVGElement
  center.setAttribute('class', 'cursor-center')
  center.innerHTML = '<path d="' + centerMark + '" transform="translate(.5 .5)"/>'
  // Difference keeps the thin mark visible over ink. Paint the same single
  // stroke in pure white on the mat, clipped around the projected paper.
  const mat = root.cloneNode(false) as SVGSVGElement
  mat.setAttribute('class', 'cursor-mat')
  const mark = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  mat.append(mark)
  viewport.append(root, center, mat)

  function projectPaper() {
    const polygon = [[0, 0], [surface.width, 0], [surface.width, surface.height], [0, surface.height], [0, 0]]
      .map(([x, y]) => nav.project([x, y]).map(n => n + 'px').join(' ')).join(',')
    mat.style.clipPath = 'polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,' + polygon + ')'
  }
  let lastPath = ''
  let lastTransform = ''
  let heading = 0
  let previous: { x: number; y: number } | undefined
  function draw(pointer?: PointerEvent) {
    if (!pointer) {
      previous = undefined
      root.style.display = center.style.display = mat.style.display = 'none'
      return
    }
    const rect = viewport.getBoundingClientRect()
    const x = pointer.clientX - rect.left, y = pointer.clientY - rect.top
    if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) {
      root.style.display = center.style.display = mat.style.display = 'none'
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
    if (lastPath !== path) {
      lastPath = path
      outlines.forEach(outline => outline.setAttribute('d', path))
    }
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
    root.style.display = 'block'
    const kind = loop ? 'lasso' : tiny ? 'crosshair' : shape
    if (root.dataset.shape !== kind) root.dataset.shape = kind
    const large = !selecting && Math.max(width, height) > Math.min(rect.width, rect.height)
    const px = Math.floor(pointer.clientX) - rect.left, py = Math.floor(pointer.clientY) - rect.top
    root.style.transform = 'translate(' + (tiny ? px : x) + 'px,' + (tiny ? py : y) + 'px)'
    center.style.display = large ? 'block' : 'none'
    if (large) center.style.transform = 'translate(' + px + 'px,' + py + 'px)'
    mat.style.display = tiny || large ? 'block' : 'none'
    if (tiny || large) {
      mark.setAttribute('d', tiny ? crosshair : centerMark)
      mark.setAttribute('transform', `translate(${px + .5} ${py + .5})`)
    }
    // The tail of the loop is the point where the selection starts.
    const transform = loop ? 'translate(-3 -20)' : tiny ? 'translate(.5 .5)' :
      `rotate(${nav.angle}) scale(${sx} ${sy}) rotate(${angle}) scale(${w} ${h})`
    if (lastTransform !== transform) {
      lastTransform = transform
      outlines.forEach(outline => outline.setAttribute('transform', transform))
    }
  }
  return { draw, projectPaper }
}

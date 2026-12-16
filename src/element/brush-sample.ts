import { surface, type BrushPreset, type BrushTip, type Sample, type Tool } from '../contract.js'
import { usesMotion, correctStroke } from '../core/detail.js'
import { orientation } from '../core/input.js'
import { Renderer } from '../core/render.js'
import { supportsPressure, variesPressure, type PackedStroke } from '../core/model.js'

interface TestPath { points: Sample[]; motion: number[]; pen: boolean }
const example: Sample[] = Array.from({ length: 101 }, (_, i) => {
  const t = i / 100
  return [.07 + .86 * t, .5 - .065 * Math.sin(2 * Math.PI * t), Math.sin(t * Math.PI)]
})

// Project a 4:3 sheet through the production renderer, then crop the preview band.
// Keep its seed constant so a slider changes one property at a time.
export function renderSample(brush: BrushPreset, color: string, tool: Tool, test?: TestPath) {
  const sheet = document.createElement('canvas')
  sheet.width = 720
  sheet.height = 540
  const strip = document.createElement('canvas')
  strip.width = 720
  strip.height = 144
  const context = sheet.getContext('2d')!
  const path = test?.points ?? example
  const samples = new Float32Array(path.flat())
  const { detail } = brush
  if (detail?.postCorrection) correctStroke(samples, detail.postCorrection)
  const pressures = path.map(p => p[2])
  const sensitive = variesPressure(Math.min(...pressures), Math.max(...pressures))
  const motion = usesMotion(detail) ? new Float32Array(test?.motion ?? path.flatMap((_,i) => {
    const t = i / (path.length - 1)
    return [t, Math.sin(Math.PI * t), 180 * t - 90]
  })) : undefined
  const stroke: PackedStroke = {
    type: 'stroke', tool, brush: { ...brush, seed: 173 }, color,
    size: Math.min(135, Math.sqrt(brush.size) * 9),
    samples, motion, used: samples.length,
    pressureSensitive: false,
  }
  stroke.pressureSensitive = sensitive && supportsPressure(stroke)
  if (test && !test.pen && motion) stroke.brush!.detail = { ...detail, ignoreTilt: true }
  const renderer = new Renderer(context)
  const blend = detail?.blend
  if (tool === 'eraser' || blend === 'destination-out') {
    renderer.replay([{ type: 'stroke', tool: 'pen', size: 300, color: '#526887',
      samples: new Float32Array([0,.5,.5,1,.5,.5]), used: 6, pressureSensitive: false }, stroke])
  } else if (detail?.antiOverflow || (blend && blend !== 'source-over' && blend !== 'compare-density') || (detail?.mixing && detail.mixing !== 'off')) {
    renderer.replay([{ type: 'stroke', tool: 'pen', size: detail.antiOverflow ? 12 : 165, color: '#cf845e',
      samples: new Float32Array([.58,.3,.5,.45,.7,.5]), used: 6, pressureSensitive: false }, stroke])
  } else renderer.replay([stroke])
  strip.getContext('2d')!.drawImage(sheet, 0, -198)
  const url = strip.toDataURL()
  sheet.width = strip.width = 0
  return url
}

export function testSurface(image: HTMLImageElement, refresh: () => void) {
  let path: TestPath | undefined
  let lastTime = 0
  let pointer: number | undefined
  const add = (e: PointerEvent) => {
    if (pointer !== e.pointerId || !path || path.points.length >= 512) return
    const rect = image.getBoundingClientRect()
    const clamp = (value: number) => Math.max(0, Math.min(1, value))
    const previous = path.points.at(-1)
    const pen = e.pointerType === 'pen'
    path.points.push([clamp((e.clientX - rect.x) / rect.width), .5 + (clamp((e.clientY - rect.y) / rect.height) - .5) * 144 / 540,
      pen && e.pressure > 0 ? clamp(e.pressure) : .5])
    const [x,y] = path.points.at(-1)!
    const distance = previous ? Math.hypot((x-previous[0]) * surface.width, (y-previous[1]) * surface.height) : 0
    const elapsed = e.timeStamp - lastTime
    const speed = distance ? clamp(distance / (elapsed > 0 ? elapsed : 16) / 2) : path.motion.at(-2) ?? 0
    const { tilt, azimuth } = orientation(e, pen)
    path.motion.push(tilt, speed, azimuth)
    lastTime = e.timeStamp
  }
  image.onpointerdown = event => {
    if (pointer !== undefined || event.button || !event.isPrimary) return
    event.preventDefault()
    image.setPointerCapture(event.pointerId)
    pointer = event.pointerId
    path = { points: [], motion: [], pen: event.pointerType === 'pen' }
    add(event)
    refresh()
  }
  image.onpointermove = event => {
    if (event.pointerId !== pointer) return
    const coalesced = event.getCoalescedEvents?.()
    for (const sample of coalesced?.length ? coalesced : [event]) add(sample)
    refresh()
  }
  image.onlostpointercapture = event => { if (pointer === event.pointerId) pointer = undefined }
  return {
    path: () => path,
    reset() {
      if (pointer !== undefined && image.hasPointerCapture(pointer)) image.releasePointerCapture(pointer)
      path = undefined
      pointer = undefined
      refresh()
    },
  }
}

export async function imageMask(file: File, texture: boolean): Promise<BrushTip> {
  if (file.size > 8 * 1024 ** 2 || file.type !== 'image/png') throw Error('Choose a PNG under 8 MiB.')
  const header = new DataView(await file.slice(0, 24).arrayBuffer())
  if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(12) !== 0x49484452 || header.getUint32(16) * header.getUint32(20) > 4_000_000) {
    throw Error('Choose a valid PNG up to 4 million pixels.')
  }
  const bitmap = await createImageBitmap(file)
  const sheet = document.createElement('canvas')
  try {
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height))
    const width = sheet.width = Math.max(1, Math.round(bitmap.width * scale))
    const height = sheet.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = sheet.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, width, height)
    const { data } = ctx.getImageData(0, 0, width, height)
    const alphaOnly = !texture && data.some((x, i) => i % 4 === 3 && x < 255)
    let mask = ''
    let ink = false
    for (let i = 0; i < data.length; i += 4) {
      const luminance = (.299 * data[i] + .587 * data[i+1] + .114 * data[i+2]) / 255
      const a = Math.round(data[i+3] * (alphaOnly ? 1 : 1 - luminance))
      ink ||= a > 0
      mask += String.fromCharCode(a)
    }
    if (!ink) throw Error('The mask has no visible ink.')
    return { width, height, alpha: btoa(mask) }
  } finally {
    bitmap.close()
    sheet.width = 0
  }
}

import type { Box, Quad } from './region.js'
import { warp } from './warp.js'
import type { LayerStack } from './layers.js'
import type { PackedStroke } from './model.js'
import { Renderer, resizeCanvas } from './render.js'

function plane(target: HTMLCanvasElement) {
  const canvas = target.ownerDocument.createElement('canvas')
  resizeCanvas(canvas, target.width, target.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create a layer surface')
  return context
}

function blit(target: CanvasRenderingContext2D, source: HTMLCanvasElement, opacity: number) {
  if (!opacity || !source.width || !source.height) return
  target.globalAlpha = opacity / 100
  target.drawImage(source, 0, 0)
  target.globalAlpha = 1
}

// Keep only the selected layer and flattened neighbors at display resolution.
// The live brush always samples and erases its own isolated surface.
export class Compositor {
  readonly direct: Renderer
  #planes?: {
    below?: CanvasRenderingContext2D
    active: CanvasRenderingContext2D
    above?: CanvasRenderingContext2D
    renderer: Renderer
  }
  #previews = new Map<number, string>()
  #selected = 1
  #opacity = 100

  constructor(private readonly target: CanvasRenderingContext2D, private readonly thumbnails = false) {
    this.direct = new Renderer(target)
  }

  get brush() { return this.#planes?.renderer ?? this.direct }

  preview(id: number) {
    return this.#previews.get(id) ?? ''
  }

  #capture(id: number, source: HTMLCanvasElement) {
    if (!this.thumbnails || !source.width || !source.height) return
    const thumbnail = source.ownerDocument.createElement('canvas')
    thumbnail.width = 80
    thumbnail.height = 60
    const context = thumbnail.getContext('2d')
    if (!context) return
    context.drawImage(source, 0, 0, 80, 60)
    this.#previews.set(id, thumbnail.toDataURL())
    resizeCanvas(thumbnail, 0, 0)
  }

  previewOpacity(stack: LayerStack, value?: number) {
    if (!this.#planes && value !== undefined) this.replay(stack, undefined, false, false, true)
    this.present(false, stack.current.visible ? value : 0)
  }

  transform(stack: LayerStack, mask: Uint8Array, box: Box, quad: Quad) {
    if (!this.#planes) this.replay(stack, undefined, false, false, true)
    const result = warp(this.#planes!.active.canvas, mask, box, quad, true)
    this.present(false, this.#opacity, result)
    resizeCanvas(result, 0, 0)
  }

  present(commit = false, opacity = this.#opacity, preview?: HTMLCanvasElement) {
    const planes = this.#planes
    const target = this.target
    if (planes) {
      target.save()
      target.setTransform(1, 0, 0, 1, 0, 0)
      target.globalCompositeOperation = 'source-over'
      target.clearRect(0, 0, target.canvas.width, target.canvas.height)
      if (planes.below) blit(target, planes.below.canvas, 100)
      blit(target, preview ?? planes.active.canvas, opacity)
      if (planes.above) blit(target, planes.above.canvas, 100)
      target.restore()
    }
    if (commit) this.#capture(this.#selected, planes?.active.canvas ?? target.canvas)
  }

  release() {
    if (this.#planes) {
      this.#planes.renderer.finish()
      const { below, active, above } = this.#planes
      for (const context of [below, active, above]) {
        if (context) resizeCanvas(context.canvas, 0, 0)
      }
      this.#planes = undefined
    }
  }

  replay(stack: LayerStack, active?: PackedStroke, resized = false, live = false, isolate = stack.edited) {
    this.#previews.clear()
    this.#selected = stack.active
    if (!isolate) {
      this.release()
      this.direct.replay(stack.marks.get(1)!, active, resized, live)
      if (stack.hasInk) this.#capture(1, this.target.canvas)
      return
    }

    const canvas = this.target.canvas
    if (resized) this.release()
    if (!this.#planes) {
      this.direct.finish()
      const active = plane(canvas)
      this.#planes = { active, renderer: new Renderer(active) }
    }
    const planes = this.#planes
    this.#opacity = stack.current.visible ? stack.current.opacity : 0
    let side: 'below' | 'above' = 'below'
    const used = { below: false, above: false }
    // Reuse the active surface for all siblings before replaying the selected layer.
    const renderer = planes.renderer
    for (const layer of stack.layers) {
      if (layer.id === stack.active) {
        side = 'above'
        continue
      }
      const marks = stack.marks.get(layer.id)!
      const visible = layer.visible && layer.opacity > 0
      if (!marks.length || (!this.thumbnails && !visible)) continue
      renderer.replay(marks)
      this.#capture(layer.id, planes.active.canvas)
      if (visible) {
        const destination = planes[side] ??= plane(canvas)
        if (!used[side]) {
          destination.clearRect(0, 0, canvas.width, canvas.height)
          used[side] = true
        }
        blit(destination, planes.active.canvas, layer.opacity)
      }
    }
    for (const side of ['below', 'above'] as const) {
      const destination = planes[side]
      if (!used[side] && destination) {
        resizeCanvas(destination.canvas, 0, 0)
        delete planes[side]
      }
    }
    renderer.replay(stack.marks.get(stack.active)!, active, false, live)
    this.present(stack.hasInk)
  }
}

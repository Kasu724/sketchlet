import { maxOperations, maxSamples, surface } from '../contract.js'
import type { ExportOptions, Sample, SketchDocument } from '../contract.js'
import { readBrush, readDocument, snapshot, variesPressure, writeLiveSample } from './model.js'
import type { Brush, PackedOperation, PackedStroke } from './model.js'
import { readExportOptions, Renderer, resizeCanvas } from './render.js'

export class Drawing {
  readonly #renderer?: Renderer
  #operations: PackedOperation[] = []
  #sampleCount = 0
  #penCount = 0
  #active?: PackedStroke
  #minPressure = 0
  #maxPressure = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (context) this.#renderer = new Renderer(context)
  }

  get empty(): boolean {
    return this.#penCount === 0 && this.#active?.tool !== 'pen'
  }

  get canUndo(): boolean {
    return this.#operations.length > 0 || this.#active !== undefined
  }

  get canClear(): boolean {
    return !this.empty && this.#operations.length + Number(!!this.#active) < maxOperations
  }

  get full(): boolean {
    return !this.#active && (this.#operations.length >= maxOperations || this.#sampleCount >= maxSamples)
  }

  resize(width: number, height: number): void {
    if (width === this.canvas.width && height === this.canvas.height) return
    resizeCanvas(this.canvas, width, height)
    this.#renderer?.replay(this.#operations, this.#active, true)
  }

  begin(brush: Brush, sample: Sample): boolean {
    if (this.#active || this.full
      || (brush.tool === 'eraser' && this.empty)) {
      return false
    }

    const settings = readBrush(brush.tool, brush.size, brush.color)
    if (!settings) return false
    const samples = new Float32Array(Math.min(16, maxSamples - this.#sampleCount) * 3)
    writeLiveSample(samples, 0, sample)
    this.#minPressure = this.#maxPressure = samples[2]
    this.#active = { type: 'stroke', ...settings, samples, used: 3, pressureSensitive: false }
    this.#renderer?.start(this.#active)
    return true
  }

  append(sample: Sample): void {
    const stroke = this.#active
    if (!stroke) return
    const offset = stroke.used
    const nextLength = offset + 3
    const limit = (maxSamples - this.#sampleCount) * 3
    if (nextLength > limit) return
    if (nextLength > stroke.samples.length) {
      const expanded = new Float32Array(Math.min(limit, stroke.samples.length * 2))
      expanded.set(stroke.samples)
      stroke.samples = expanded
    }
    writeLiveSample(stroke.samples, offset, sample)
    stroke.used = nextLength

    if (stroke.tool === 'pen' && !stroke.pressureSensitive) {
      const pressure = stroke.samples[offset + 2]
      this.#minPressure = Math.min(this.#minPressure, pressure)
      this.#maxPressure = Math.max(this.#maxPressure, pressure)
      if (variesPressure(this.#minPressure, this.#maxPressure)) {
        stroke.pressureSensitive = true
        // Earlier marks now have different widths. Apply the transition once per stroke.
        this.#renderer?.replay(this.#operations, stroke)
        return
      }
    }

    this.#renderer?.extend(stroke)
  }

  finish(): boolean {
    const stroke = this.#active
    if (!stroke) return false
    if (stroke.samples.length !== stroke.used) stroke.samples = stroke.samples.slice(0, stroke.used)
    this.#operations.push(stroke)
    this.#sampleCount += stroke.used / 3
    if (stroke.tool === 'pen') this.#penCount++
    this.#active = undefined
    return true
  }

  undo(): boolean {
    this.finish()
    const removed = this.#operations.pop()
    if (!removed) return false

    if (removed.type === 'stroke') {
      this.#sampleCount -= removed.used / 3
      if (removed.tool === 'pen') this.#penCount--
    } else {
      for (let index = this.#operations.length - 1; index >= 0; index--) {
        const operation = this.#operations[index]
        if (operation.type === 'clear') break
        if (operation.tool === 'pen') this.#penCount++
      }
    }

    this.#renderer?.replay(this.#operations)
    return true
  }

  clear(): boolean {
    this.finish()
    if (!this.canClear) return false
    this.#operations.push({ type: 'clear' })
    this.#penCount = 0
    this.#renderer?.replay(this.#operations)
    return true
  }

  getDocument(): SketchDocument {
    const operations = this.#operations.map(snapshot)
    if (this.#active) operations.push(snapshot(this.#active))
    return { version: 1, ...surface, operations }
  }

  loadDocument(value: unknown): void {
    const { operations, sampleCount, penCount } = readDocument(value)
    this.#operations = operations
    this.#sampleCount = sampleCount
    this.#penCount = penCount
    this.#active = undefined
    this.#renderer?.replay(operations)
  }

  async exportPng(options: ExportOptions = {}): Promise<Blob> {
    const { width, height, background } = readExportOptions(options)
    const canvas = this.canvas.ownerDocument.createElement('canvas')
    try {
      resizeCanvas(canvas, width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Sketchlet could not create a 2D context for PNG export')
      const renderer = new Renderer(context)
      renderer.replay(this.#operations, this.#active)
      if (background) {
        context.globalCompositeOperation = 'destination-over'
        context.fillStyle = background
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
}

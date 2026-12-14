import { maxOperations, maxSamples, surface } from '../contract.js'
import type { ExportOptions, Sample, SketchDocument } from '../contract.js'
import { readExportOptions, renderPng } from './export.js'
import { readBrush, readDocument, snapshot, supportsPressure, TipBudget, TipTable, variesPressure, writeLiveSample } from './model.js'
import type { Brush, PackedOperation, PackedStroke } from './model.js'
import { Renderer, resizeCanvas } from './render.js'

export class Drawing {
  readonly #renderer?: Renderer
  #operations: PackedOperation[] = []
  #sampleCount = 0
  #penCount = 0
  #brushCount = 0
  #fillCount = 0
  #tips = new TipBudget()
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

  get version(): SketchDocument['version'] {
    if (this.#fillCount) return 3
    return this.#brushCount || this.#active?.brush ? 2 : 1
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
    this.#renderer?.replay(this.#operations, this.#active, true, true)
  }

  begin(brush: Brush, sample: Sample): boolean {
    if (this.#active || this.full
      || (brush.tool === 'eraser' && this.empty)) {
      return false
    }

    const settings = readBrush(brush.tool, brush.size, brush.color, brush.brush)
    if (!settings || !this.#tips.add(settings.brush?.tip)) return false
    const samples = new Float32Array(Math.min(16, maxSamples - this.#sampleCount) * 3)
    writeLiveSample(samples, 0, sample)
    this.#minPressure = this.#maxPressure = samples[2]
    this.#active = { type: 'stroke', ...settings, samples, used: 3, pressureSensitive: false }
    this.#renderer?.start(this.#active)
    return true
  }

  // Commit the entire figure or none of it. Preview geometry lives outside
  // the document, so pointer motion never fills the undo stack.
  figure(points: Sample[], color: string, size: number, opacity: number, fill: boolean): boolean {
    if (this.#active || this.full || this.#sampleCount + points.length > maxSamples || points.length < (fill ? 3 : 2)) return false
    const settings = readBrush('pen', size, color, {
      opacity, flow: 100, hardness: 100, roundness: 100, spacing: 10, angle: 0, pressure: false,
    })
    if (!settings) return false
    const samples = new Float32Array(points.length * 3)
    points.forEach((point, i) => writeLiveSample(samples, i * 3, point))
    const stroke: PackedStroke = {
      type: 'stroke', ...settings, samples, used: samples.length, pressureSensitive: false,
      ...(fill && { fill: true }),
    }
    this.#renderer?.complete(stroke)
    this.#operations.push(stroke)
    this.#sampleCount += points.length
    this.#penCount++
    this.#brushCount++
    if (fill) this.#fillCount++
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

    if (supportsPressure(stroke) && !stroke.pressureSensitive) {
      const pressure = stroke.samples[offset + 2]
      this.#minPressure = Math.min(this.#minPressure, pressure)
      this.#maxPressure = Math.max(this.#maxPressure, pressure)
      if (variesPressure(this.#minPressure, this.#maxPressure)) {
        stroke.pressureSensitive = true
        // Earlier marks now have different widths. Apply the transition once per stroke.
        this.#renderer?.replay(this.#operations, stroke, false, true)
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
    if (stroke.brush) this.#brushCount++
    this.#active = undefined
    this.#renderer?.finish()
    return true
  }

  undo(): boolean {
    this.finish()
    const removed = this.#operations.pop()
    if (!removed) return false

    if (removed.type === 'stroke') {
      this.#sampleCount -= removed.used / 3
      if (removed.tool === 'pen') this.#penCount--
      if (removed.brush) this.#brushCount--
      if (removed.fill) this.#fillCount--
      this.#tips.delete(removed.brush?.tip)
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
    const table = new TipTable()
    const operations = this.#operations.map(operation => snapshot(operation, table))
    if (this.#active) operations.push(snapshot(this.#active, table))
    return { version: this.version, ...surface, operations, ...(table.tips.length && { tips: table.tips }) }
  }

  loadDocument(value: unknown): void {
    const { operations, sampleCount, penCount, brushCount, fillCount, tips } = readDocument(value)
    this.#operations = operations
    this.#sampleCount = sampleCount
    this.#penCount = penCount
    this.#brushCount = brushCount
    this.#fillCount = fillCount
    this.#tips = tips
    this.#active = undefined
    this.#renderer?.replay(operations)
  }

  async exportPng(options: ExportOptions = {}): Promise<Blob> {
    const output = readExportOptions(options)
    return renderPng(this.canvas.ownerDocument, this.#operations, this.#active, output)
  }
}
